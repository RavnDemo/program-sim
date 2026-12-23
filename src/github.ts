import type { Config } from './config.ts'
import { activeHackers } from './config.ts'
import type { Rating, State } from './corpus.ts'
import { CLOSED } from './corpus.ts'
import type { H1, NewReport } from './h1.ts'

const API = process.env.GH_API_BASE ?? 'https://api.github.com'

/**
 * Works a repository's private vulnerability reports, behind the same surface as HackerOne. Report ids are GHSA ids.
 *
 * GitHub knows only triage, draft, published and closed, so the corpus's states map onto fewer:
 *   triaged                                   → draft (the maintainer accepted the report)
 *   resolved                                  → stays in draft, with the closing message as a comment
 *   informative, not-applicable, duplicate, spam → closed (GitHub records no reason; the comment says it)
 *   new, needs-more-info                      → a comment only
 *
 * NOTHING HERE PUBLISHES. GitHub reviews every published advisory for its global database, and these are made up.
 */
export class LiveGithub implements H1 {
  private cfg: Config
  constructor(cfg: Config) { this.cfg = cfg }

  private token(who: string): string {
    const name = `GH_${who.toUpperCase()}_TOKEN`
    const t = process.env[name]
    if (!t) throw new Error(`${name} is not set`)
    return t
  }

  private async call<T = any>(who: string, method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${API}/repos/${this.cfg.program.program.handle}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${this.token(who)}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'program-sim',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    const text = await res.text()
    if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${text.slice(0, 300)}`)
    return (text ? JSON.parse(text) : {}) as T
  }

  async file(persona: string, r: NewReport): Promise<string> {
    const res = await this.call(persona, 'POST', '/security-advisories/reports', {
      summary: r.title,
      description: r.impact ? `${r.vulnerability_information.trimEnd()}\n\n## Impact\n\n${r.impact}` : r.vulnerability_information,
      ...(r.severity_rating !== 'none' ? { severity: r.severity_rating } : {}),
      ...(r.weakness ? { cwe_ids: [r.weakness.toUpperCase()] } : {}),
    })
    if (!res.ghsa_id) throw new Error('GitHub accepted the report but returned no GHSA id')
    return res.ghsa_id
  }

  private async comment(who: string, id: string, body: string) {
    const r = await this.call(who, 'POST', `/security-advisories/${id}/comments`, { body })
    return r.id ? `comment ${r.id}` : undefined
  }

  async reporterComment(persona: string, id: string, message: string) { return this.comment(persona, id, message) }

  async teamComment(id: string, message: string, internal: boolean) {
    // Never risk showing the reporter a note meant for the team.
    if (internal) return 'skipped: internal note'
    return this.comment('team', id, message)
  }

  async state(id: string, state: State, message: string) {
    const want = state === 'triaged' ? 'draft' : CLOSED.has(state) && state !== 'resolved' ? 'closed' : undefined
    if (want) {
      // Read first, so a retry after a failed comment doesn't repeat the state change.
      const now = await this.call('team', 'GET', `/security-advisories/${id}`)
      if (now.state !== want) await this.call('team', 'PATCH', `/security-advisories/${id}`, { state: want })
    }
    if (message) await this.comment('team', id, message)
    return want ?? 'state unchanged on GitHub'
  }

  async severity(id: string, rating: Rating) {
    if (rating === 'none') return 'skipped: GitHub has no "none" severity'
    await this.call('team', 'PATCH', `/security-advisories/${id}`, { severity: rating })
    return undefined
  }

  async bounty() { return 'skipped: GitHub has no bounties' }

  async check() {
    const out: Record<string, unknown> = {}
    try {
      const pvr = await this.call('team', 'GET', '/private-vulnerability-reporting')
      const list = await this.call<unknown[]>('team', 'GET', '/security-advisories?per_page=1')
      out.team = { ok: true, private_reporting: pvr.enabled, can_read_reports: Array.isArray(list) }
    } catch (e) { out.team = { ok: false, error: (e as Error).message } }
    for (const persona of activeHackers(this.cfg)) {
      try {
        const repo = await this.call(persona, 'GET', '')
        out[persona] = repo.permissions?.admin ? { ok: false, error: 'administers the repository, so GitHub refuses its reports' } : { ok: true }
      } catch (e) { out[persona] = { ok: false, error: (e as Error).message } }
    }
    return out
  }
}
