// Run with: npm test
// The unread-chat badge, driven through the REAL src/services/messages.ts against a fake Supabase
// that behaves like PRODUCTION on 2026-11-30 (checked read-only):
//   * messages RLS: SELECT for participants of an active match (and admins with messages:manage),
//     INSERT for senders, NO UPDATE policy -> a direct update matches 0 rows and returns NO error;
//   * mark_messages_read: missing until supabase-migration-chat-read-receipts.sql is applied.
// Simulated: no real database is involved (the migration itself is checked in a PGlite sandbox).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { register } from 'node:module'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
register('./helpers/alias-hooks.mjs', import.meta.url)
const stubs = {
  '@/lib/supabase/client':
    'export const createClient = () => globalThis.__fakeSupabase',
  '@/types/db': 'export const Message = undefined',
}
const hooks = encodeURIComponent(
  `const s = ${JSON.stringify(stubs)}; export async function resolve(spec, c, next) { if (s[spec]) return { url: 'data:text/javascript,' + encodeURIComponent(s[spec]), shortCircuit: true }; return next(spec, c) }`,
)
register(`data:text/javascript,${hooks}`)

const ME = 'me'
const db = { matches: [], messages: [], fnInstalled: false, admin: false }

// rows the signed-in member may SELECT (production policy)
function visible(table) {
  if (table === 'matches')
    return db.matches.filter((m) => m.user1_id === ME || m.user2_id === ME)
  return db.messages.filter((msg) => {
    const m = db.matches.find((x) => x.id === msg.match_id)
    const participant =
      m && m.status === 'matched' && (m.user1_id === ME || m.user2_id === ME)
    return participant || db.admin // admins with messages:manage read everything
  })
}

function builder(table) {
  const filters = []
  let update = null
  let head = false
  let wantRows = true
  const q = {
    select(_cols, opts = {}) {
      head = opts.head === true
      wantRows = true
      return q
    },
    update(values) {
      update = values
      wantRows = false
      return q
    },
    eq: (c, v) => (filters.push((r) => r[c] === v), q),
    neq: (c, v) => (filters.push((r) => r[c] !== null && r[c] !== v), q),
    is: (c, v) => (filters.push((r) => r[c] === v), q),
    in: (c, vs) => (filters.push((r) => vs.includes(r[c])), q),
    or: (expr) => {
      const parts = expr.split(',').map((p) => p.split('.eq.'))
      filters.push((r) => parts.some(([c, v]) => r[c] === v))
      return q
    },
    then(resolve) {
      const rows = visible(table).filter((r) => filters.every((f) => f(r)))
      if (update) {
        // NO UPDATE policy: RLS lets nothing through, and PostgREST reports no error
        return resolve({ data: [], error: null })
      }
      void wantRows
      return resolve(
        head
          ? { count: rows.length, data: null, error: null }
          : { data: rows, error: null },
      )
    },
  }
  return q
}

globalThis.__fakeSupabase = {
  from: (table) => builder(table),
  rpc: async (name, args) => {
    if (name !== 'mark_messages_read' || !db.fnInstalled)
      return { data: null, error: { code: 'PGRST202', message: 'not found' } }
    // the function from supabase-migration-chat-read-receipts.sql
    const m = db.matches.find((x) => x.id === args.p_match_id)
    if (
      !m ||
      m.status !== 'matched' ||
      (m.user1_id !== ME && m.user2_id !== ME)
    )
      return { data: 0, error: null }
    let n = 0
    for (const msg of db.messages)
      if (
        msg.match_id === m.id &&
        msg.read_at === null &&
        msg.sender_id !== ME
      ) {
        msg.read_at = new Date().toISOString()
        n++
      }
    return { data: n, error: null }
  },
}

const { markConversationRead, countUnreadMessages } =
  await import('../src/services/messages.ts')

let seq = 0
const msg = (match_id, sender_id, read_at = null) =>
  db.messages.push({ id: `m${++seq}`, match_id, sender_id, read_at })

function seed({ fnInstalled }) {
  seq = 0
  db.fnInstalled = fnInstalled
  db.admin = false
  db.matches = [
    { id: 'chef-a', user1_id: ME, user2_id: 'chef-a-user', status: 'matched' },
    { id: 'chef-b', user1_id: 'chef-b-user', user2_id: ME, status: 'matched' },
    { id: 'old', user1_id: ME, user2_id: 'gone', status: 'unmatched' },
    { id: 'others', user1_id: 'x', user2_id: 'y', status: 'matched' },
  ]
  db.messages = []
  for (let i = 0; i < 2; i++) msg('chef-a', 'chef-a-user')
  for (let i = 0; i < 4; i++) msg('chef-b', 'chef-b-user')
  msg('chef-a', ME) // my own message never counts
  msg('old', 'gone') // an inactive conversation never counts
  msg('others', 'x') // someone else's conversation never counts
}

test('PRODUCTION TODAY (function missing, no update policy): opening a chat is NOT reported as saved', async () => {
  seed({ fnInstalled: false })
  assert.equal(await countUnreadMessages(ME), 6)
  assert.equal(
    await markConversationRead('chef-a', ME),
    false,
    'the 0-row update used to count as success',
  )
  assert.equal(
    await countUnreadMessages(ME),
    6,
    'nothing was stored, so nothing is hidden',
  )
})

test('after the migration: 6 -> read two -> 4 -> read the rest -> 0 -> new message -> 1', async () => {
  seed({ fnInstalled: true })
  assert.equal(await countUnreadMessages(ME), 6)
  assert.equal(await markConversationRead('chef-a', ME), true)
  assert.equal(await countUnreadMessages(ME), 4)
  assert.equal(await markConversationRead('chef-b', ME), true)
  assert.equal(await countUnreadMessages(ME), 0)
  msg('chef-b', 'chef-b-user')
  assert.equal(await countUnreadMessages(ME), 1)
  // a page refresh re-counts from the database: the same number comes back
  assert.equal(await countUnreadMessages(ME), 1)
})

test('only messages the member received are marked; their own and other chats are untouched', async () => {
  seed({ fnInstalled: true })
  await markConversationRead('chef-a', ME)
  assert.equal(db.messages.find((m) => m.sender_id === ME).read_at, null)
  assert.equal(db.messages.find((m) => m.match_id === 'others').read_at, null)
  assert.equal(
    await markConversationRead('others', ME),
    false,
    'not a participant: nothing stored',
  )
})

test("an admin moderator never sees other people's conversations in their own badge", async () => {
  seed({ fnInstalled: true })
  db.admin = true
  assert.equal(await countUnreadMessages(ME), 6)
})

test('a conversation with nothing unread reports nothing stored (no fake "Read")', async () => {
  seed({ fnInstalled: true })
  await markConversationRead('chef-a', ME)
  assert.equal(await markConversationRead('chef-a', ME), false)
})

test('the open conversation is marked read only while it is on screen', () => {
  const hook = readFileSync(join(root, 'src/hooks/useMessages.ts'), 'utf8')
  assert.match(hook, /document\.visibilityState === 'visible'/)
  assert.match(hook, /if \(!userId \|\| !stored \|\| !onScreen\) return/)
  assert.match(
    hook,
    /\}, \[stored, onScreen, userId, matchId, messagesKey, queryClient\]\)/,
  )
  // a failed save is retried later instead of showing "Read"
  assert.match(hook, /if \(!saved\) \{\s*markedRef\.current = ''/)
})

test('the inbox and the navigation badge use the same rule', () => {
  const nav = readFileSync(join(root, 'src/hooks/useNavCounts.ts'), 'utf8')
  assert.match(nav, /countUnreadMessages\(userId!\)/)
  const inbox = readFileSync(join(root, 'src/hooks/useMatches.ts'), 'utf8')
  assert.match(inbox, /\.eq\('status', 'matched'\)/)
  assert.match(
    inbox,
    /\.neq\('sender_id', user\.id\)\s*\.is\('read_at', null\)/,
  )
})

test('the read-receipt migration only adds the narrow function', () => {
  const sql = readFileSync(
    join(root, 'supabase-migration-chat-read-receipts.sql'),
    'utf8',
  )
  const body = sql.replace(/--.*$/gm, '')
  assert.match(
    body,
    /create or replace function public\.mark_messages_read\(p_match_id uuid\)/,
  )
  assert.match(body, /security definer/)
  assert.match(body, /set read_at = now\(\)/)
  assert.match(body, /m\.read_at is null/)
  assert.match(body, /m\.sender_id is distinct from v_uid/)
  assert.match(body, /mt\.status = 'matched'/)
  assert.match(
    body,
    /revoke all on function public\.mark_messages_read\(uuid\) from public, anon/,
  )
  assert.doesNotMatch(
    body,
    /create policy|alter policy|drop policy|notifications|delete from|truncate/i,
  )
  assert.match(body, /^begin;[\s\S]*^commit;/m)
})
