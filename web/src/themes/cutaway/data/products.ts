import PROJECTS from '@/data/projects'

export type PlateArt =
  | 'services'
  | 'syntax-tree'
  | 'table'
  | 'tuning'
  | 'codecs'
  | 'device'
  | 'core'
  | 'ports'
  | 'sources'

export interface Layer {
  name: string
  tech: string
  /** What the layer does, restated from the project's description. */
  note: string
  /** The first layer shows the project's own screenshot instead. */
  art?: PlateArt
}

interface ProductLayers {
  project: string
  summary: string
  layers: [Layer, Layer, Layer, Layer]
}

/** Rifki's own products, whose layers `@/data/projects` describes in full. */
const LAYERS: ProductLayers[] = [
  {
    project: 'Typefn',
    summary:
      'A typing trainer for software engineers, built on real open-source functions.',
    layers: [
      {
        name: 'Interface',
        tech: 'TanStack Start',
        note: 'Keeps auto-indent and marks errors without forcing a correction.',
      },
      {
        name: 'API',
        tech: 'Go',
        note: 'Timed runs feed history, leaderboards, and weak-symbol drills.',
        art: 'services',
      },
      {
        name: 'Code corpus',
        tech: 'Tree-sitter',
        note: 'Extracts functions from TypeScript, JavaScript, Go, PHP, and Python.',
        art: 'syntax-tree',
      },
      {
        name: 'Data',
        tech: 'PostgreSQL',
        note: 'Stores what the trainer and its leaderboards read back.',
        art: 'table',
      },
    ],
  },
  {
    project: 'Comprimage',
    summary:
      'An image toolkit that resizes, compresses, and converts entirely in the browser.',
    layers: [
      {
        name: 'Interface',
        tech: 'Astro',
        note: 'Resize, compress, and convert images in one place.',
      },
      {
        name: 'Tuning',
        tech: 'TypeScript',
        note: 'Progressive resizing and auto-quality keep files small and sharp.',
        art: 'tuning',
      },
      {
        name: 'Codecs',
        tech: 'WebAssembly',
        note: 'MozJPEG, WebP, AVIF, and JPEG XL.',
        art: 'codecs',
      },
      {
        name: 'Your device',
        tech: 'PWA',
        note: 'Nothing is uploaded, and no server processes the image.',
        art: 'device',
      },
    ],
  },
  {
    project: 'aibar',
    summary: 'A Waybar usage monitor for AI coding tools.',
    layers: [
      {
        name: 'Tray icon',
        tech: 'Waybar',
        note: 'Shows usage bars, percentages, and reset countdowns.',
      },
      {
        name: 'Core',
        tech: 'Go',
        note: 'Depends only on the standard library.',
        art: 'core',
      },
      {
        name: 'Ports',
        tech: 'Clean Architecture',
        note: 'Every external source lives behind one.',
        art: 'ports',
      },
      {
        name: 'Sources',
        tech: 'Codex and Claude',
        note: 'Local Codex sessions and Claude’s usage endpoint.',
        art: 'sources',
      },
    ],
  },
]

export const PRODUCTS = LAYERS.map(({ project: name, ...product }) => {
  const project = PROJECTS.find((candidate) => candidate.name === name)
  if (!project) throw new Error(`No project named "${name}" in @/data/projects.`)
  return {
    ...product,
    id: name.toLowerCase(),
    name,
    previewImage: project.previewImage,
    url: project.liveLink || project.repoUrl,
    action: project.liveLink
      ? `Open ${new URL(project.liveLink).hostname.replace(/^www\./, '')}`
      : 'View the source',
  }
})
