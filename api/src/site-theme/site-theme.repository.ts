import { Injectable } from '@nestjs/common'
import { Database } from '../database/database'

const KEY = 'site_theme'

export interface SiteTheme {
  /** Null until the owner first chooses one; the web app then uses its default. */
  theme: string | null
  updatedAt: string | null
}

/** The theme visitors see, kept as one row of the `settings` table. */
@Injectable()
export class SiteThemeRepository {
  constructor(private readonly database: Database) {}

  get(): SiteTheme {
    const row = this.database.connection
      .query<{ value: string; updated_at: string }, { key: string }>(
        'SELECT value, updated_at FROM settings WHERE key = $key',
      )
      .get({ key: KEY })
    return { theme: row?.value ?? null, updatedAt: row?.updated_at ?? null }
  }

  set(theme: string): SiteTheme {
    const updatedAt = new Date().toISOString()
    this.database.connection
      .query<unknown, { key: string; value: string; updatedAt: string }>(
        `INSERT INTO settings (key, value, updated_at)
         VALUES ($key, $value, $updatedAt)
         ON CONFLICT (key) DO UPDATE
         SET value = excluded.value, updated_at = excluded.updated_at`,
      )
      .run({ key: KEY, value: theme, updatedAt })
    return { theme, updatedAt }
  }
}
