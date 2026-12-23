import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Put,
  Res,
} from '@nestjs/common'
import type { Response } from 'express'
import { PublicRoute } from '../admin/owner.guard'
import { SiteThemeRepository } from './site-theme.repository'

/**
 * Matches the theme folder names in `web/src/themes`. The web app owns the list
 * of themes and falls back to its default for a name it does not have. nginx
 * puts this value in a file path, so nothing but a plain slug may be stored.
 */
const THEME_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const THEME_ID_MAX_LENGTH = 40

function parseThemeId(body: unknown) {
  const theme = (body as { theme?: unknown } | null | undefined)?.theme
  if (
    typeof theme !== 'string' ||
    theme.length > THEME_ID_MAX_LENGTH ||
    !THEME_ID.test(theme)
  ) {
    throw new BadRequestException(
      `Theme must use lowercase letters, numbers, and single hyphens, up to ${THEME_ID_MAX_LENGTH} characters.`,
    )
  }
  return theme
}

@Controller()
export class SiteThemeController {
  constructor(private readonly siteTheme: SiteThemeRepository) {}

  /**
   * Read by nginx and the blog server over the internal network; Traefik does
   * not route it. nginx can only read response headers, hence `X-Site-Theme`.
   */
  @Get('api/site-theme')
  @PublicRoute()
  @Header('Cache-Control', 'no-store')
  live(@Res({ passthrough: true }) response: Response) {
    const { theme } = this.siteTheme.get()
    if (theme) response.set('X-Site-Theme', theme)
    return { theme }
  }

  @Get('admin/api/site-theme')
  get() {
    return this.siteTheme.get()
  }

  @Put('admin/api/site-theme')
  update(@Body() body: unknown) {
    return this.siteTheme.set(parseThemeId(body))
  }
}
