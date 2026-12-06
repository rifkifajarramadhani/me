/**
 * Replaces every post in the perf database with generated published posts.
 * Runs inside the perf `api` container against its own volume, never prod:
 *
 *   docker compose -f perf/compose.yml exec -e SEED_POSTS=30 api bun perf-seed.ts
 */
import 'reflect-metadata'
import { Database } from './dist/database/database'
import { renderPostContent } from './dist/posts/post-content'
import { PostsRepository } from './dist/posts/posts.repository'

if (!process.env.CMS_DATABASE_PATH?.startsWith('/data/')) {
  throw new Error('Refusing to seed outside the perf container volume.')
}

const count = Number(process.env.SEED_POSTS ?? 30)
const paragraphsPerPost = Number(process.env.SEED_PARAGRAPHS ?? 24)
const WORDS =
  'request latency cache queue throughput server client database index query render stream worker deploy container memory budget percentile tail retry timeout backoff proxy origin edge'.split(
    ' ',
  )

let state = 42
function random() {
  state = (state * 1_103_515_245 + 12_345) % 2 ** 31
  return state / 2 ** 31
}
const word = () => WORDS[Math.floor(random() * WORDS.length)]
const sentence = (n: number) => {
  const text = Array.from({ length: n }, word).join(' ')
  return `${text[0].toUpperCase()}${text.slice(1)}.`
}
const text = (value: string) => ({ type: 'text', text: value })

// ~50 words per paragraph, a heading every fourth block, plus code and lists,
// so rendering and payload size resemble a real technical post.
function document() {
  const content: unknown[] = []
  for (let i = 0; i < paragraphsPerPost; i++) {
    if (i % 4 === 0) {
      content.push({
        type: 'heading',
        attrs: { level: 2 },
        content: [text(sentence(4))],
      })
    }
    content.push({
      type: 'paragraph',
      content: [
        text(`${sentence(12)} ${sentence(14)} `),
        { type: 'text', marks: [{ type: 'bold' }], text: sentence(6) },
        text(` ${sentence(16)}`),
      ],
    })
    if (i % 8 === 5) {
      content.push({
        type: 'codeBlock',
        attrs: { language: 'ts' },
        content: [
          text(`const ${word()} = await ${word()}(${word()})\n`.repeat(6)),
        ],
      })
      content.push({
        type: 'bulletList',
        content: [1, 2, 3].map(() => ({
          type: 'listItem',
          content: [{ type: 'paragraph', content: [text(sentence(8))] }],
        })),
      })
    }
  }
  return { type: 'doc', content }
}

const database = new Database()
const posts = new PostsRepository(database)
database.connection.exec('DELETE FROM posts')

const DAY = 86_400_000
const start = Date.now() - count * 7 * DAY
for (let i = 0; i < count; i++) {
  const rendered = renderPostContent(document())
  const at = new Date(start + i * 7 * DAY).toISOString()
  posts.insert({
    slug: `perf-post-${String(i + 1).padStart(3, '0')}`,
    title: sentence(6).slice(0, -1),
    // Empty, like most real posts, so the list endpoint derives the excerpt.
    excerpt: '',
    content: rendered.json,
    html: rendered.html,
    wordCount: rendered.wordCount,
    status: 'published',
    publishedAt: at,
    firstPublishedAt: at,
    createdAt: at,
    updatedAt: at,
  })
}

const sample = posts.findBySlug('perf-post-001')
console.log(
  `Seeded ${count} published posts, ~${sample?.wordCount} words and ${Math.round((sample?.html.length ?? 0) / 1024)} KiB HTML each.`,
)
database.onModuleDestroy()
