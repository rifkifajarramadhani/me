#!/usr/bin/env bash
# Runs a k6 scenario against the perf stack (or BASE_URL) and saves results.
#
#   perf/run.sh smoke
#   RATE=20 DURATION=3m perf/run.sh load
#   perf/run.sh capacity blog-index [rate ...]
#
# Results land in perf/results/<time>-<name>/. When BASE_URL is the local
# stack, container CPU and memory are sampled alongside the test.
set -euo pipefail

perf_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
compose=(docker compose -f "$perf_dir/compose.yml")
export BASE_URL=${BASE_URL:-http://127.0.0.1:${PERF_PORT:-8080}}
# Keep the load generator off the CPUs the stack is pinned to.
k6_cpuset=${K6_CPUSET:-4-15}
trend_stats='avg,med,p(90),p(95),p(99),max'

fail() {
  printf '%s\n' "$*" >&2
  exit 1
}

usage() {
  fail "Usage: $0 smoke | load | capacity <home|home-visit|blog-index|blog-post|contributions> [rate ...]"
}

command -v k6 >/dev/null || fail 'Install k6: https://grafana.com/docs/k6/latest/set-up/install-k6/'
command -v jq >/dev/null || fail 'Install jq to summarize results.'
curl -fsS -o /dev/null --max-time 5 "$BASE_URL/" ||
  fail "Nothing answers at $BASE_URL. Start the stack: bun run perf:up"

local_target=false
[[ $BASE_URL =~ ^http://(127\.0\.0\.1|localhost) ]] && local_target=true

# Samples `docker stats` until killed. CPU% is per core: 200% = both vCPUs.
sample_stats() {
  local out=$1
  echo 'time,container,cpu_percent,mem_mib' >"$out"
  while true; do
    docker stats --no-stream --format '{{.Name}},{{.CPUPerc}},{{.MemUsage}}' \
      $("${compose[@]}" ps -q) 2>/dev/null |
      awk -F, -v t="$(date +%s)" '{
        sub(/%/, "", $2); split($3, m, " ")
        mem = m[1]; unit = mem; gsub(/[0-9.]/, "", unit); gsub(/[^0-9.]/, "", mem)
        if (unit == "GiB") mem *= 1024; else if (unit == "KiB") mem /= 1024
        sub(/^me-perf-/, "", $1); sub(/-1$/, "", $1)
        printf "%s,%s,%s,%.1f\n", t, $1, $2, mem
      }' >>"$out" || true
  done
}

# Prints avg/max CPU and peak memory per container, plus the stack total.
stats_report() {
  awk -F, 'NR > 1 {
      cpu[$2] += $3; n[$2]++; if ($3 > maxcpu[$2]) maxcpu[$2] = $3
      if ($4 > mem[$2]) mem[$2] = $4; total[$1] += $3
    }
    END {
      printf "  %-6s %8s %8s %9s\n", "svc", "cpu avg", "cpu max", "mem max"
      for (c in cpu) printf "  %-6s %7.0f%% %7.0f%% %6.0f MiB\n", c, cpu[c] / n[c], maxcpu[c], mem[c]
      for (t in total) { s += total[t]; k++; if (total[t] > m) m = total[t] }
      if (k) printf "  %-6s %7.0f%% %7.0f%%   (200%% = both vCPUs busy)\n", "stack", s / k, m
    }' "$1"
}

# One k6 run. Writes summary.json (and stats.csv) into $2; returns k6's code.
run_k6() {
  local script=$1 dir=$2
  shift 2
  mkdir -p "$dir"
  local sampler=
  if $local_target; then
    sample_stats "$dir/stats.csv" &
    sampler=$!
  fi
  local code=0
  taskset -c "$k6_cpuset" k6 run --quiet \
    --summary-trend-stats "$trend_stats" \
    --summary-export "$dir/summary.json" \
    "$@" "$perf_dir/scenarios/$script" >"$dir/k6.log" 2>&1 || code=$?
  if [[ -n $sampler ]]; then
    kill "$sampler" 2>/dev/null || true
    wait "$sampler" 2>/dev/null || true
  fi
  return "$code"
}

# One table row per tier from a summary: throughput, latency, errors.
summarize() {
  jq -r --arg label "$2" '
    .metrics as $m
    | ($m | keys[] | select(startswith("http_req_duration{tier:"))
        | capture("tier:(?<t>[a-z]+)").t) as $tier
    | $m["http_req_duration{tier:\($tier)}"] as $d
    | [$label, $tier,
       ($m.http_reqs.rate | floor),
       ($d.med * 10 | round / 10), ($d["p(95)"] * 10 | round / 10),
       ($d["p(99)"] * 10 | round / 10),
       (($m["http_req_failed{tier:\($tier)}"].value // 0) * 1000 | round / 10),
       ($m.dropped_iterations.count // 0),
       ($m.data_received.rate / 1048576 * 10 | round / 10)]
    | @tsv' "$1"
}

header() {
  printf 'step\ttier\treq/s\tp50ms\tp95ms\tp99ms\terr%%\tdropped\tMiB/s\n'
}

results=$perf_dir/results/$(date +%Y%m%d-%H%M%S)-$1
case ${1:-} in
  smoke)
    run_k6 smoke.js "$results" && status=passed || status=failed
    { header; summarize "$results/summary.json" smoke; } | column -t -s $'\t'
    grep -E '✗|thresholds.*crossed' "$results/k6.log" | head -20 || true
    echo "Smoke test $status. Results: $results"
    [[ $status == passed ]]
    ;;
  load)
    run_k6 load.js "$results" && status=passed || status=failed
    { header; summarize "$results/summary.json" "load@${RATE:-20}"; } | column -t -s $'\t'
    $local_target && stats_report "$results/stats.csv"
    echo "Load test $status (SLO thresholds). Results: $results"
    ;;
  capacity)
    target=${2:-}
    [[ -n $target ]] || usage
    shift 2
    rates=("$@")
    if [[ ${#rates[@]} -eq 0 ]]; then
      case $target in
        home | contributions) rates=(250 500 1000 2000 4000 8000) ;;
        home-visit) rates=(25 50 100 200 400) ;;
        *) rates=(25 50 100 200 400 800) ;;
      esac
    fi
    results=$results-$target
    rows=$(header)
    for rate in "${rates[@]}"; do
      step=$results/$rate
      code=0
      run_k6 capacity.js "$step" -e "TARGET=$target" -e "RATE=$rate" || code=$?
      [[ -f $step/summary.json ]] || fail "k6 failed at $rate/s; see $step/k6.log"
      rows+=$'\n'$(summarize "$step/summary.json" "$rate/s")
      printf '%s\n' "$rows" | tail -1 | column -t -s $'\t'
      $local_target && stats_report "$step/stats.csv"
      # Stop after the first step that misses its SLO; one step past the knee
      # is enough to see the shape of the failure.
      [[ $code -eq 0 ]] || break
    done
    echo
    printf '%s\n' "$rows" | column -t -s $'\t'
    echo "Results: $results"
    ;;
  *) usage ;;
esac
