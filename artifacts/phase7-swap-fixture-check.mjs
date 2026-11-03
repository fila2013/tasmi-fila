// Disposable loopback fixture only. Never run this against hosted data.
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import { listSwapCandidates, swapTasmiSchedules, truncateTasmiRecords } from '../src/lib/admin/schedule-management.ts';
const client = createClient('http://127.0.0.1:54330', 'sb_publishable_admin_fixture_only', { auth: { persistSession: false, autoRefreshToken: false } });
const login = await client.auth.signInWithPassword({ email: 'admin.fixture@example.test', password: 'Fixture-only-123' });
assert.equal(login.error, null);
const deps = { client, actor: { id: login.data.user.id, role: 'admin', is_active: true } };
async function read(table) { const result = await client.from(table).select('*').order('id'); assert.equal(result.error, null); return result.data; }
const before = await read('tasmi_records');
assert.equal(before.length, 28);
const masters = await Promise.all(['classes', 'users_profiles', 'system_settings'].map(read));
const first = before.find(row => row.id === '90000000-0000-4000-8000-000000000001');
const second = before.find(row => row.id === '90000000-0000-4000-8000-000000000002');
const choices = await listSwapCandidates({ date: second.tasmi_date, exclude_id: first.id }, deps);
assert.equal(choices.total, 1); assert.equal(choices.records[0].id, second.id);
const input = { first_id: first.id, second_id: second.id, first_updated_at: first.updated_at, second_updated_at: second.updated_at };
assert.ok((await swapTasmiSchedules({ ...input, first_updated_at: '2000-01-01T00:00:00Z' }, deps)).error);
assert.deepEqual(await read('tasmi_records'), before);
assert.equal((await swapTasmiSchedules(input, deps)).affectedCount, 2);
const swapped = await read('tasmi_records');
function withoutRevision(row) { const { updated_at, ...rest } = row; void updated_at; return rest; }
for (const [oldRow, oldOther] of [[first, second], [second, first]]) {
  const current = swapped.find(row=>row.id===oldRow.id);
  assert.deepEqual(withoutRevision(current), { ...withoutRevision(oldRow), tasmi_date: oldOther.tasmi_date, tasmi_time: oldOther.tasmi_time });
}
assert.deepEqual(swapped.filter(row=>![first.id,second.id].includes(row.id)), before.filter(row=>![first.id,second.id].includes(row.id)));
assert.ok((await swapTasmiSchedules(input, deps)).error);
assert.ok((await truncateTasmiRecords({ confirmation: 'hapus semua' }, deps)).error);
assert.equal((await read('tasmi_records')).length, 28);
assert.equal((await truncateTasmiRecords({ confirmation: 'HAPUS SEMUA' }, deps)).affectedCount, 28);
assert.deepEqual(await read('tasmi_records'), []);
assert.deepEqual(await Promise.all(['classes', 'users_profiles', 'system_settings'].map(read)), masters);
assert.equal((await client.auth.getUser()).error, null);
console.log('Fixture SDK checks passed: stale rejected; swap=2 with audit/other rows preserved; reset=28; master data and Auth intact.');
