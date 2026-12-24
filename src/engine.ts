import type { Config } from './config.ts'
import { resolveReporter } from './config.ts'
import type { Corpus, Scenario, Step } from './corpus.ts'
import { CLOSED } from './corpus.ts'
import type { Ledger, LedgerEntry } from './ledger.ts'
import type { H1 } from './h1.ts'
import { render } from './render.ts'
import { parseDuration, unit, iso } from './util.ts'

const WEEK = 7 * 86_400_000
/** A step that keeps failing is parked after this many tries (backed off over ~2 days). */
export const PARK_AFTER = 10
/** 15m, 30m, 1h, 2h, 4h, then 6h. */
export const backoff = (failures: number) => Math.min(15 * 60_000 * 2 ** Math.max(0, failures - 1), 6 * 3_600_000)

export type Action =
  | { kind: 'file'; id: string; at: number; backfill: boolean }
  | { kind: 'step'; id: string; index: number; step: Step; at: number }

/**
 * The next scenario to file, or undefined when there is none. With `arrivals.repeat`, a used-up corpus goes round
 * again: the finished scenario filed longest ago is filed as a new report. One still in progress never repeats.
 */
export function nextUnfiled(c: Corpus, l: Ledger, cfg?: Config): string | undefined {
  const fresh = c.order.find((id) => !l.scenarios[id])
  if (fresh || !cfg?.cadence.arrivals.repeat) return fresh
  return c.order
    .filter((id) => l.scenarios[id].done)
    .sort((a, b) => Date.parse(l.scenarios[a].filed_at) - Date.parse(l.scenarios[b].filed_at))[0]
}

/** Gap before `id` arrives in steady state: per_week average, jittered by a hash of the id. */
export function arrivalGap(cfg: Config, id: string): number {
  const a = cfg.cadence.arrivals
  const avg = WEEK / a.per_week
  return avg * (1 - a.jitter + 2 * a.jitter * unit(`arrival:${id}`))
}

/**
 * How slowly the team gets to one scenario, from a hash of its id: 30% quick (×0.3), 45% as written (×1),
 * 20% slow (×3) and 5% stale (×10, weeks). Fixed at filing and stored on the ledger entry, so a report
 * filed before this existed keeps its timing.
 */
export function lagFor(id: string): number {
  const u = unit(`lag:${id}`)
  if (u < 0.3) return 0.3
  if (u < 0.75) return 1
  if (u < 0.95) return 3
  return 10
}

export function stepDue(cfg: Config, e: LedgerEntry, step: Step): number {
  return Date.parse(e.last_at) + parseDuration(step.after) * e.speed * (e.lag ?? 1) * cfg.cadence.steps.speed
}

/**
 * Run everything due at `now`, in time order, against `h1`. Mutates and returns the ledger.
 * Times chain virtually (each action's clock is when it was due, not when the tick ran), so hourly ticks
 * still produce a timeline with the corpus's own spacing.
 */
export async function tick(now: number, c: Corpus, cfg: Config, l: Ledger, h1: H1, opts: { dryRun: boolean; log?: (s: string) => void; save?: () => void }): Promise<Ledger> {
  const say = opts.log ?? (() => {})
  const record = (id: string, action: string, ok: boolean, detail?: string) =>
    l.log.push({ at: iso(now), id, action, ok, detail, ...(opts.dryRun ? { dry_run: true } : {}) })

  // 1. Arrivals.
  let filed = 0
  const backfilling = () => (l.backfill?.remaining ?? 0) > 0
  const maxFiles = backfilling() ? (cfg.cadence.backfill.max_per_tick ?? 3) : cfg.cadence.arrivals.max_per_tick
  while (filed < maxFiles && (backfilling() || cfg.cadence.arrivals.enabled)) {
    const id = nextUnfiled(c, l, cfg)
    if (!id) break
    const s = c.scenarios.get(id)
    if (!s) { say(`arrivals: ${id} has no scenario file yet; holding`); break }
    const gap = backfilling() ? parseDuration(cfg.cadence.backfill.gap) : arrivalGap(cfg, id)
    const due = l.last_arrival_at ? Date.parse(l.last_arrival_at) + gap : now
    if (due > now) break
    // Never chain from further back than `arrivals.catch_up` (default 24h): GitHub drops scheduled runs for up to ~14h,
    // and a 6h window lost every arrival in the gap. Older than that, a long outage restarts the chain instead of flooding.
    const at = Math.max(due, now - parseDuration(cfg.cadence.arrivals.catch_up ?? '24h'))
    try {
      const as = resolveReporter(cfg, s.row.reporter)
      const reportId = await fileScenario(s, cfg, l, h1, as)
      const speed = backfilling() ? cfg.cadence.backfill.speed : 1
      l.scenarios[id] = { report_id: reportId, filed_at: iso(at), speed, lag: cfg.cadence.steps.lag === false ? 1 : lagFor(id), as, next_step: 0, last_at: iso(at) }
      l.last_arrival_at = iso(at)
      if (backfilling()) l.backfill!.remaining -= 1
      if (l.backfill && l.backfill.remaining <= 0) delete l.backfill
      record(id, 'file', true, `#${reportId} as ${as}${as !== s.row.reporter ? ` (${s.row.reporter})` : ''}`)
      say(`filed ${id} as ${as} → #${reportId}${speed !== 1 ? ` (backfill, ×${speed})` : ''}`)
      filed++
      opts.save?.()
    } catch (e) {
      record(id, 'file', false, (e as Error).message)
      say(`FAILED to file ${id}: ${(e as Error).message}`)
      break
    }
  }

  // 2. Timeline steps, earliest due first, chaining within a scenario.
  if (!cfg.cadence.steps.enabled) return l
  let ran = 0
  for (;;) {
    let best: { id: string; e: LedgerEntry; s: Scenario; step: Step; due: number } | undefined
    for (const [id, e] of Object.entries(l.scenarios)) {
      if (e.done || (e.failures ?? 0) >= PARK_AFTER) continue
      if (e.retry_after && Date.parse(e.retry_after) > now) continue
      const s = c.scenarios.get(id)
      const step = s?.timeline[e.next_step]
      if (!s || !step) continue
      const due = stepDue(cfg, e, step)
      if (due <= now && (!best || due < best.due)) best = { id, e, s, step, due }
    }
    if (!best || ran >= cfg.cadence.steps.max_per_tick) break
    const { id, e, s, step, due } = best
    const label = `${step.by} ${step.do}${step.do === 'state' ? ` → ${step.state}` : ''}${step.do === 'severity' ? ` → ${step.rating}` : ''}${step.do === 'bounty' ? ` $${step.amount}` : ''}`
    try {
      const detail = await runStep(s, step, e, cfg, l, h1)
      e.next_step += 1
      e.last_at = iso(Math.min(due, now))
      e.failures = 0
      delete e.last_error
      delete e.retry_after
      if (e.next_step >= s.timeline.length) e.done = true
      record(id, label, true, detail)
      say(`${id} #${e.report_id}: ${label}${detail ? ` (${detail})` : ''}`)
      opts.save?.()
      if (!opts.dryRun) await new Promise((r) => setTimeout(r, 1500)) // pace writes; HackerOne allows 25 per 20s, we stay far below
    } catch (err) {
      e.failures = (e.failures ?? 0) + 1
      e.last_error = (err as Error).message
      e.retry_after = iso(now + backoff(e.failures))
      record(id, label, false, e.last_error)
      say(`FAILED ${id} ${label}: ${e.last_error}${e.failures >= PARK_AFTER ? ` — parked after ${PARK_AFTER} failures (sim retry)` : ` — retry after ${e.retry_after}`}`)
      opts.save?.()
    }
    ran++
  }
  return l
}

async function fileScenario(s: Scenario, cfg: Config, l: Ledger, h1: H1, as: string = resolveReporter(cfg, s.row.reporter)): Promise<string> {
  const r = s.row
  return h1.file(as, {
    title: render(s.title, cfg, l),
    vulnerability_information: render(s.vulnerability_information, cfg, l),
    impact: render(s.impact, cfg, l),
    severity_rating: r.claimed_severity,
    weakness: r.weakness,
    asset: r.asset ? cfg.program.assets[r.asset] : undefined,
  })
}

async function runStep(s: Scenario, step: Step, e: LedgerEntry, cfg: Config, l: Ledger, h1: H1): Promise<string | undefined> {
  const id = e.report_id!
  switch (step.do) {
    case 'comment':
      if (step.by === 'reporter') return h1.reporterComment(e.as ?? resolveReporter(cfg, s.row.reporter), id, render(step.message, cfg, l))
      return h1.teamComment(id, render(step.message, cfg, l), step.internal ?? false)
    case 'state': {
      const original = step.state === 'duplicate' && s.row.duplicate_of ? l.scenarios[s.row.duplicate_of]?.report_id : undefined
      if (step.state === 'duplicate' && !original) throw new Error(`original ${s.row.duplicate_of} not filed`)
      return h1.state(id, step.state, render(step.message, cfg, l), original)
    }
    case 'severity':
      return h1.severity(id, step.rating)
    case 'bounty':
      if (!cfg.cadence.bounties?.enabled) return `skipped: bounties disabled in config/cadence.yml ($${step.amount})`
      return h1.bounty(id, step.amount, render(step.message, cfg, l))
  }
}

/** Human summary of where the program stands. */
export function status(now: number, c: Corpus, cfg: Config, l: Ledger) {
  const entries = Object.entries(l.scenarios)
  const open = entries.filter(([, e]) => !e.done)
  const stuck = entries.filter(([, e]) => (e.failures ?? 0) >= PARK_AFTER)
  const retrying = entries.filter(([, e]) => (e.failures ?? 0) > 0 && (e.failures ?? 0) < PARK_AFTER)
  const next = nextUnfiled(c, l, cfg)
  const nextDue = next && l.last_arrival_at ? Date.parse(l.last_arrival_at) + ((l.backfill?.remaining ?? 0) > 0 ? parseDuration(cfg.cadence.backfill.gap) : arrivalGap(cfg, next)) : undefined
  return {
    program: l.program,
    filed: entries.length,
    of: c.order.length,
    timelines_running: open.length,
    stuck: stuck.map(([id, e]) => `${id}: ${e.last_error}`),
    retrying: retrying.map(([id, e]) => `${id} (${e.failures}× until ${e.retry_after}): ${e.last_error?.slice(0, 80)}`),
    backfill_remaining: l.backfill?.remaining ?? 0,
    next_arrival: next ? { id: next, due: nextDue ? iso(nextDue) : 'next tick' } : 'corpus used up',
    closed_by_outcome: Object.fromEntries(
      [...CLOSED].map((st) => [st, entries.filter(([id, e]) => e.done && c.scenarios.get(id)?.row.outcome === st).length]),
    ),
  }
}

/** File one scenario immediately, out of the arrival schedule (manual dispatch). */
export async function fileNow(now: number, id: string, c: Corpus, cfg: Config, l: Ledger, h1: H1, dryRun: boolean): Promise<string> {
  const s = c.scenarios.get(id)
  if (!s) throw new Error(`no scenario ${id}`)
  if (l.scenarios[id] && !(cfg.cadence.arrivals.repeat && l.scenarios[id].done)) throw new Error(`${id} is already filed as #${l.scenarios[id].report_id}`)
  const as = resolveReporter(cfg, s.row.reporter)
  const reportId = await fileScenario(s, cfg, l, h1, as)
  l.scenarios[id] = { report_id: reportId, filed_at: iso(now), speed: 1, lag: cfg.cadence.steps.lag === false ? 1 : lagFor(id), as, next_step: 0, last_at: iso(now) }
  l.log.push({ at: iso(now), id, action: 'file (manual)', ok: true, detail: `#${reportId}`, ...(dryRun ? { dry_run: true } : {}) })
  return reportId
}

/** Run one scenario's next step immediately, whatever its due time (manual dispatch). */
export async function stepNow(now: number, id: string, c: Corpus, cfg: Config, l: Ledger, h1: H1, dryRun: boolean): Promise<string> {
  const s = c.scenarios.get(id)
  const e = l.scenarios[id]
  if (!s || !e) throw new Error(`${id} is not filed`)
  const step = s.timeline[e.next_step]
  if (!step) throw new Error(`${id} has no steps left`)
  const detail = await runStep(s, step, e, cfg, l, h1)
  e.next_step += 1
  e.last_at = iso(now)
  if (e.next_step >= s.timeline.length) e.done = true
  const label = `${step.by} ${step.do} (manual)`
  l.log.push({ at: iso(now), id, action: label, ok: true, detail, ...(dryRun ? { dry_run: true } : {}) })
  return `${label}${detail ? ` — ${detail}` : ''}`
}

/**
 * Fast-forward (manual, for demos): run every remaining step of each open timeline now, then file the next `more`
 * scenarios and run theirs straight through. Outcomes are the corpus's own, so the program stays truthful; only the
 * pacing is skipped. Writes are 1.5s apart.
 */
export async function finishNow(now: number, more: number, c: Corpus, cfg: Config, l: Ledger, h1: H1, dryRun: boolean, say: (s: string) => void, save?: () => void) {
  const pace = () => (dryRun ? Promise.resolve() : new Promise((r) => setTimeout(r, 1500)))
  const runAll = async (id: string) => {
    const s = c.scenarios.get(id)!
    const e = l.scenarios[id]
    while (!e.done && s.timeline[e.next_step]) {
      const step = s.timeline[e.next_step]
      try {
        const detail = await runStep(s, step, e, cfg, l, h1)
        e.next_step += 1
        e.last_at = iso(now)
        if (e.next_step >= s.timeline.length) e.done = true
        l.log.push({ at: iso(now), id, action: `${step.by} ${step.do} (finish)`, ok: true, detail, ...(dryRun ? { dry_run: true } : {}) })
        say(`${id} #${e.report_id}: ${step.by} ${step.do}${step.do === 'state' ? ` → ${step.state}` : ''}${detail ? ` (${detail})` : ''}`)
      } catch (err) {
        l.log.push({ at: iso(now), id, action: `${step.by} ${step.do} (finish)`, ok: false, detail: (err as Error).message })
        say(`FAILED ${id}: ${(err as Error).message}`)
        break
      }
      save?.()
      await pace()
    }
  }
  for (const id of Object.keys(l.scenarios).filter((id) => !l.scenarios[id].done).sort()) await runAll(id)
  for (let i = 0; i < more; i++) {
    const id = nextUnfiled(c, l, cfg)
    if (!id) break
    const as = resolveReporter(cfg, c.scenarios.get(id)!.row.reporter)
    const reportId = await fileScenario(c.scenarios.get(id)!, cfg, l, h1, as)
    l.scenarios[id] = { report_id: reportId, filed_at: iso(now), speed: 1, as, next_step: 0, last_at: iso(now) }
    l.last_arrival_at = iso(now)
    say(`filed ${id} → #${reportId}`)
    save?.()
    await pace()
    // Give Ravn's agent a moment to see the report before the team closes it (Classify waits up to 1h; it'll still be judged).
    await runAll(id)
  }
}
