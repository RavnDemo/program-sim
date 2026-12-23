import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Config } from '../src/config.ts'
import { LiveGithub } from '../src/github.ts'
import { render } from '../src/render.ts'
import { emptyLedger } from '../src/ledger.ts'

const cfg = { program: { provider: 'github', program: { handle: 'o/r', name: 'R', base_url: '', source_url: '' }, assets: {}, team: { api_identifier: 't' } }, personas: { hackers: { demo: {} }, team: {} } } as unknown as Config

/** Runs `fn` against a scripted GitHub whose one advisory is in `state`; returns the calls made. */
async function against(state: string, fn: (g: LiveGithub) => Promise<unknown>) {
  const calls: { who: string; call: string; body?: any }[] = []
  const real = globalThis.fetch
  process.env.GH_TEAM_TOKEN = 'team'
  process.env.GH_DEMO_TOKEN = 'demo'
  globalThis.fetch = (async (url: string, init: any) => {
    const body = init.body ? JSON.parse(init.body) : undefined
    calls.push({ who: init.headers.Authorization.slice(7), call: `${init.method} ${String(url).split('/repos/o/r')[1]}`, body })
    return Response.json({ ghsa_id: 'GHSA-aaaa-bbbb-cccc', id: 1, state })
  }) as typeof fetch
  try { await fn(new LiveGithub(cfg)) } finally { globalThis.fetch = real }
  return calls
}
const A = '/security-advisories/GHSA-aaaa-bbbb-cccc'
const id = 'GHSA-aaaa-bbbb-cccc'

test('the reporter files, with severity, CWE and impact', async () => {
  const [c] = await against('triage', (g) => g.file('demo', { title: 'T', vulnerability_information: 'body', impact: 'bad', severity_rating: 'high', weakness: 'cwe-79' }))
  assert.equal(c.who, 'demo')
  assert.equal(c.call, 'POST /security-advisories/reports')
  assert.deepEqual(c.body, { summary: 'T', description: 'body\n\n## Impact\n\nbad', severity: 'high', cwe_ids: ['CWE-79'] })
})

test('accepting moves to draft; every other close closes; both as the team', async () => {
  for (const [state, want] of [['triaged', 'draft'], ['informative', 'closed'], ['not-applicable', 'closed'], ['duplicate', 'closed'], ['spam', 'closed']] as const) {
    const calls = await against('triage', (g) => g.state(id, state, 'why'))
    assert.deepEqual(calls.map((c) => c.call), [`GET ${A}`, `PATCH ${A}`, `POST ${A}/comments`])
    assert.deepEqual(calls[1].body, { state: want })
    assert.ok(calls.every((c) => c.who === 'team'))
  }
})

test('resolved only comments, and nothing ever publishes', async () => {
  for (const s of ['resolved', 'new', 'needs-more-info'] as const) {
    assert.deepEqual((await against('draft', (g) => g.state(id, s, 'm'))).map((c) => c.call), [`POST ${A}/comments`])
  }
})

test('a retry does not repeat a state change that landed', async () => {
  const calls = await against('closed', (g) => g.state(id, 'spam', 'm'))
  assert.deepEqual(calls.map((c) => c.call), [`GET ${A}`, `POST ${A}/comments`])
})

test('an internal note is never sent', async () => {
  assert.deepEqual(await against('triage', (g) => g.teamComment(id, 'secret', true)), [])
})

test('a report reference is the bare GHSA id on GitHub and # on HackerOne', () => {
  const l = emptyLedger('o/r')
  const e = { filed_at: '', speed: 1, next_step: 0, last_at: '' }
  l.scenarios = { 'SDK-001': { ...e, report_id: id }, 'BRM-001': { ...e, report_id: '42' } }
  assert.equal(render('{{report:SDK-001}} {{report:BRM-001}}', cfg, l), `${id} #42`)
})
