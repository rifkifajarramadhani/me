import { createSitePublishing } from '@/lib/site-publishing'

const publishing = createSitePublishing()

/** The WebP copy beside a project's PNG screenshot, at a tenth of the size. */
export function screenshotUrl(previewImage: string) {
  return publishing.publicPath(previewImage.replace(/\.png$/, '.webp'))
}
