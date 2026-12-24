import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Config } from '../src/config.ts'
import type { Corpus, IndexRow, Scenario } from '../src/corpus.ts'
import { validate } from '../src/corpus.ts'
import { emptyLedger } from '../src/ledger.ts'
import { tick, nextUnfiled, fileNow, arrivalGap, lagFor, stepDue, PARK_AFTER } from '../src/engine.ts'
import type { H1 } from '../src/h1.ts'
import { parseDuration, unit } from '../src/util.ts'

const H = 3_600_000
const cfg: Config = {
  root: '.',
  program: { program: { handle: 'p', name: 'P', base_url: 'https://b.example', source_url: 'https://g/x' }, assets: { web: 'https://b.example' }, team: { api_identifier: 't' } },
  personas: { hackers: { a: { h1_username: 'a', email: 'a@x' } }, team: {} },
  cadence: { arrivals: { enabled: true, per_week: 7, jitter: 0, max_per_tick: 1 }, steps: { enabled: true, speed: 1, max_per_tick: 50, lag: false }, backfill: { count: 2, speed: 0.5, gap: '1h' }, bounties: { enabled: true } },
}

function corpus(): Corpus {
  const rows: IndexRow[] = [
    { id: 'T-001', reporter: 'a', asset: 'web', weakness: 'cwe-79', claimed_severity: 'high', outcome: 'resolved', severity: 'high', bounty: 100 },
    { id: 'T-002', reporter: 'a', claimed_severity: 'low', outcome: 'duplicate', severity: 'high', bounty: 0, duplicate_of: 'T-001' },
  ]
  const s = (row: IndexRow, timeline: Scenario['timeline']): Scenario => ({ id: row.id, title: `t ${row.id}`, vulnerability_information: 'see {{base_url}}', timeline, row })
  return {
    rows,
    order: rows.map((r) => r.id),
    scenarios: new Map([
      ['T-001', s(rows[0], [
        { after: '1h', by: 'team', do: 'state', state: 'triaged', message: 'ok' },
        { after: '2h', by: 'team', do: 'state', state: 'resolved', message: 'fixed' },
        { after: '1h', by: 'team', do: 'bounty', amount: 100 },
      ])],
      ['T-002', s(rows[1], [{ after: '1h', by: 'team', do: 'state', state: 'duplicate', message: 'dup of {{report:T-001}}' }])],
    ]),
  }
}

function recorder() {
  const calls: string[] = []
  let n = 100
  const h1: H1 = {
    async file(p, r) { calls.push(`file ${p} ${r.title} ${r.vulnerability_information}`); return String(++n) },
    async reporterComment() { calls.push('rc'); return undefined },
    async teamComment(id, m) { calls.push(`comment ${id} ${m}`); return undefined },
    async state(id, s, m, o) { calls.push(`state ${id} ${s} ${m}${o ? ` orig=${o}` : ''}`); return undefined },
    async severity(id, r) { calls.push(`sev ${id} ${r}`); return undefined },
    async bounty(id, a) { calls.push(`bounty ${id} ${a}`); return undefined },
    async check() { return {} },
  }
  return { h1, calls }
}

test('durations and jitter are deterministic', () => {
  assert.equal(parseDuration('90m'), 90 * 60_000)
  assert.equal(parseDuration('2d'), 48 * H)
  assert.throws(() => parseDuration('2 days'))
  assert.equal(unit('BRM-001'), unit('BRM-001'))
  assert.notEqual(unit('BRM-001'), unit('BRM-002'))
})

test('the test corpus is valid', () => {
  assert.deepEqual(validate(corpus(), cfg.program.assets, ['a']), [])
})

test('validate catches a timeline that ends in the wrong state', () => {
  const c = corpus()
  c.scenarios.get('T-001')!.timeline.splice(1)
  const problems = validate(c, cfg.program.assets, ['a'])
  assert.ok(problems.some((p) => p.includes('ends in triaged')), problems.join('\n'))
})

test('a reopen is allowed (closed → triaged/new), any other state after a close is not', () => {
  const ok = corpus()
  ok.scenarios.get('T-001')!.timeline.push(
    { after: '2d', by: 'reporter', do: 'comment', message: 'It is back.' },
    { after: '1h', by: 'team', do: 'state', state: 'triaged', message: 'Reopening.' },
    { after: '1d', by: 'team', do: 'state', state: 'resolved', message: 'Fixed again.' },
  )
  assert.deepEqual(validate(ok, cfg.program.assets, ['a']), [])
  const bad = corpus()
  bad.scenarios.get('T-001')!.timeline.push({ after: '1h', by: 'team', do: 'state', state: 'needs-more-info', message: 'More?' })
  const problems = validate(bad, cfg.program.assets, ['a'])
  assert.ok(problems.some((p) => p.includes('a reopen goes to new or triaged')), problems.join('\n'))
})

test('a program runs: arrival, steps in order, duplicate points at its original', async () => {
  const c = corpus()
  const l = emptyLedger('p')
  const { h1, calls } = recorder()
  const t0 = Date.parse('2026-11-10T00:00:00Z')
  for (let t = t0; t <= t0 + 3 * 24 * H; t += H) await tick(t, c, cfg, l, h1, { dryRun: true })
  assert.equal(calls[0], 'file a t T-001 see https://b.example')
  assert.deepEqual(calls.filter((x) => x.startsWith('state 101') || x.startsWith('bounty')), ['state 101 triaged ok', 'state 101 resolved fixed', 'bounty 101 100'])
  assert.ok(calls.includes('state 102 duplicate dup of #101 orig=101'), calls.join('\n'))
  assert.ok(l.scenarios['T-001'].done && l.scenarios['T-002'].done)
  // T-002 arrives one average gap (1d at 7/week, no jitter) after T-001
  assert.equal(Date.parse(l.scenarios['T-002'].filed_at) - Date.parse(l.scenarios['T-001'].filed_at), arrivalGap(cfg, 'T-002'))
})

test('a failing step backs off (one try per tick at most), then parks', async () => {
  const c = corpus()
  const l = emptyLedger('p')
  const { h1 } = recorder()
  let tries = 0
  h1.state = async () => { tries++; throw new Error('boom') }
  const t0 = Date.parse('2026-11-10T00:00:00Z')
  await tick(t0, c, cfg, l, h1, { dryRun: true })
  await tick(t0 + H + 1, c, cfg, l, h1, { dryRun: true })
  assert.equal(tries, 1, 'one try in the first tick that reaches the step; none while backing off')
  for (let t = t0 + 2 * H; t <= t0 + 4 * 24 * H; t += H) await tick(t, c, cfg, l, h1, { dryRun: true })
  assert.equal(l.scenarios['T-001'].failures, PARK_AFTER)
  assert.equal(l.scenarios['T-001'].next_step, 0)
})

test('a step that fails, then succeeds, carries on', async () => {
  const c = corpus()
  const l = emptyLedger('p')
  const { h1, calls } = recorder()
  const ok = h1.state
  let n = 0
  h1.state = async (...a) => { if (n++ < 2) throw new Error('403'); return ok(...a) }
  const t0 = Date.parse('2026-11-10T00:00:00Z')
  for (let t = t0; t <= t0 + 3 * 24 * H; t += H) await tick(t, c, cfg, l, h1, { dryRun: true })
  assert.ok(l.scenarios['T-001'].done, JSON.stringify(l.scenarios['T-001']))
  assert.ok(calls.includes('bounty 101 100'))
})

test('backfill files on the backfill gap and runs timelines faster', async () => {
  const c = corpus()
  const l = emptyLedger('p')
  l.backfill = { remaining: 2 }
  const { h1 } = recorder()
  const t0 = Date.parse('2026-11-10T00:00:00Z')
  for (let t = t0; t <= t0 + 2 * H; t += H) await tick(t, c, cfg, l, h1, { dryRun: true })
  assert.equal(Object.keys(l.scenarios).length, 2)
  assert.equal(l.scenarios['T-001'].speed, 0.5)
  assert.equal(l.backfill, undefined)
})

test('bounties are skipped, not sent, when disabled', async () => {
  const c = corpus()
  const l = emptyLedger('p')
  const { h1, calls } = recorder()
  const off = { ...cfg, cadence: { ...cfg.cadence, bounties: { enabled: false } } }
  const t0 = Date.parse('2026-11-10T00:00:00Z')
  for (let t = t0; t <= t0 + 10 * H; t += H) await tick(t, c, off, l, h1, { dryRun: true })
  assert.ok(!calls.some((x) => x.startsWith('bounty')))
  assert.ok(l.scenarios['T-001'].done)
  assert.ok(l.log.some((x) => x.detail?.startsWith('skipped: bounties disabled')))
})

test('lag: deterministic per id, the documented mix, and only on entries that carry it', () => {
  assert.equal(lagFor('BRM-200'), lagFor('BRM-200'))
  const ids = Array.from({ length: 4000 }, (_, i) => `BRM-${i}`)
  const share = (v: number) => ids.filter((id) => lagFor(id) === v).length / ids.length
  assert.ok(Math.abs(share(0.3) - 0.3) < 0.03, `×0.3 share ${share(0.3)}`)
  assert.ok(Math.abs(share(1) - 0.45) < 0.03, `×1 share ${share(1)}`)
  assert.ok(Math.abs(share(3) - 0.2) < 0.03, `×3 share ${share(3)}`)
  assert.ok(Math.abs(share(10) - 0.05) < 0.02, `×10 share ${share(10)}`)
  const step = { after: '2h', by: 'team', do: 'comment', message: 'x' } as const
  const base = { filed_at: '2026-11-10T00:00:00Z', speed: 1, next_step: 0, last_at: '2026-11-10T00:00:00Z' }
  const t0 = Date.parse(base.last_at)
  assert.equal(stepDue(cfg, base, step) - t0, 2 * H, 'an entry filed before lag existed keeps its timing')
  assert.equal(stepDue(cfg, { ...base, lag: 3 }, step) - t0, 6 * H)
})

test('a filed scenario carries its lag', async () => {
  const c = corpus()
  const l = emptyLedger('p')
  const { h1 } = recorder()
  const on = { ...cfg, cadence: { ...cfg.cadence, steps: { ...cfg.cadence.steps, lag: true } } }
  await tick(Date.parse('2026-11-10T00:00:00Z'), c, on, l, h1, { dryRun: true })
  assert.equal(l.scenarios['T-001'].lag, lagFor('T-001'))
  const off = emptyLedger('p')
  await tick(Date.parse('2026-11-10T00:00:00Z'), c, cfg, off, h1, { dryRun: true })
  assert.equal(off.scenarios['T-001'].lag, 1)
})

test('roles: a role files as its account when active, else its fallback, and the filer is fixed at filing', async () => {
  const { resolveReporter, checkRoles } = await import('../src/config.ts')
  const withRoles = (active: boolean): Config => ({
    ...cfg,
    personas: {
      hackers: { a: { h1_username: 'a', email: 'a@x' }, b: { h1_username: 'b', email: 'b@x', active } },
      team: {},
      roles: { pro: { account: 'b', fallback: 'a' } },
    },
  })
  assert.equal(resolveReporter(withRoles(false), 'pro'), 'a')
  assert.equal(resolveReporter(withRoles(true), 'pro'), 'b')
  assert.equal(resolveReporter(withRoles(false), 'a'), 'a')
  assert.throws(() => resolveReporter(withRoles(false), 'nobody'))
  assert.deepEqual(checkRoles(withRoles(false)), [])

  const c = corpus()
  c.rows[0].reporter = 'pro'
  const l = emptyLedger('p')
  const { h1, calls } = recorder()
  await tick(Date.parse('2026-11-10T00:00:00Z'), c, withRoles(false), l, h1, { dryRun: true })
  assert.equal(l.scenarios['T-001'].as, 'a')
  assert.ok(calls[0].startsWith('file a '))
  // switching the role's account on later doesn't move the report already filed
  assert.equal(l.scenarios['T-001'].as ?? resolveReporter(withRoles(true), 'pro'), 'a')
})

test('a used-up corpus stops, or repeats its oldest finished scenario when told to', async () => {
  const c = corpus()
  const l = emptyLedger('p')
  const entry = (filed_at: string, done?: boolean) => ({ report_id: '1', filed_at, speed: 1, next_step: 0, last_at: filed_at, done })
  const again: Config = { ...cfg, cadence: { ...cfg.cadence, arrivals: { ...cfg.cadence.arrivals, repeat: true } } }
  l.scenarios['T-001'] = entry('2026-01-02T00:00:00Z', true)
  assert.equal(nextUnfiled(c, l, again), 'T-002') // unfiled ones first
  l.scenarios['T-002'] = entry('2026-01-01T00:00:00Z')
  assert.equal(nextUnfiled(c, l, cfg), undefined)
  assert.equal(nextUnfiled(c, l, again), 'T-001') // T-002 is older, but still in progress
  l.scenarios['T-002'].done = true
  assert.equal(nextUnfiled(c, l, again), 'T-002')

  const { h1, calls } = recorder()
  const now = Date.parse('2026-02-01T00:00:00Z')
  await assert.rejects(fileNow(now, 'T-002', c, cfg, l, h1, false), /already filed/)
  assert.equal(await fileNow(now, 'T-002', c, again, l, h1, false), '101')
  assert.equal(calls.length, 1)
  assert.equal(l.scenarios['T-002'].next_step, 0)
  assert.equal(l.scenarios['T-002'].done, undefined)
  await assert.rejects(fileNow(now, 'T-002', c, again, l, h1, false), /already filed/)
})
