import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'

export interface ProgramConfig {
  /** Where reports are filed. Absent = hackerone. */
  provider?: 'hackerone' | 'github'
  program: { handle: string; name: string; base_url: string; source_url: string }
  assets: Record<string, string>
  team: { api_identifier: string }
}
export interface Persona { h1_username?: string; github_login?: string; email?: string; /** false = the account exists but can't file yet (no program seat); roles fall back. */ active?: boolean }
/** A reporter role the corpus names instead of an account: who files it, and who stands in until that account can. */
export interface Role { account?: string | null; fallback: string }
export interface Personas { hackers: Record<string, Persona>; team: Record<string, Persona>; roles?: Record<string, Role> }
export interface Cadence {
  arrivals: { enabled: boolean; per_week: number; jitter: number; max_per_tick: number; catch_up?: string; /** When every scenario has been filed, start again from the oldest finished one. */ repeat?: boolean }
  steps: { enabled: boolean; speed: number; max_per_tick: number; lag?: boolean }
  backfill: { count: number; speed: number; gap: string; max_per_tick?: number }
  bounties?: { enabled: boolean }
}
export interface Config { root: string; program: ProgramConfig; personas: Personas; cadence: Cadence }

const load = <T>(root: string, f: string): T => parse(readFileSync(join(root, 'config', f), 'utf8')) as T

export function loadConfig(root: string): Config {
  return {
    root,
    program: load<ProgramConfig>(root, 'program.yml'),
    personas: load<Personas>(root, 'personas.yml'),
    cadence: load<Cadence>(root, 'cadence.yml'),
  }
}

/** Hacker personas that can file now (`active` unset or true). */
export const activeHackers = (cfg: Config): string[] =>
  Object.entries(cfg.personas.hackers).filter(([, p]) => p.active !== false).map(([k]) => k)

/** Every name the corpus may use as `reporter`: an active persona or a role. */
export const reporterNames = (cfg: Config): string[] => [...activeHackers(cfg), ...Object.keys(cfg.personas.roles ?? {})]

/**
 * The persona that files for `name`. A persona files as itself. A role files as its `account` when that account
 * is active, else as its `fallback`. Resolved once at filing and stored on the ledger entry (`as`), so changing a
 * role's account later never moves a report that's already filed.
 */
export function resolveReporter(cfg: Config, name: string): string {
  const active = new Set(activeHackers(cfg))
  if (active.has(name)) return name
  const role = cfg.personas.roles?.[name]
  if (!role) throw new Error(`unknown reporter ${name}: not an active persona or a role in config/personas.yml`)
  if (role.account && active.has(role.account)) return role.account
  if (!active.has(role.fallback)) throw new Error(`role ${name}: fallback ${role.fallback} is not an active persona`)
  return role.fallback
}

/** Problems with the roles block: unknown accounts or fallbacks. */
export function checkRoles(cfg: Config): string[] {
  const out: string[] = []
  const all = new Set(Object.keys(cfg.personas.hackers))
  for (const [name, r] of Object.entries(cfg.personas.roles ?? {})) {
    if (all.has(name)) out.push(`role ${name} has the same name as a persona`)
    if (r.account && !all.has(r.account)) out.push(`role ${name}: account ${r.account} is not in hackers`)
    if (!activeHackers(cfg).includes(r.fallback)) out.push(`role ${name}: fallback ${r.fallback} must be an active persona`)
  }
  return out
}
