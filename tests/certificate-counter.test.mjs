import assert from 'node:assert/strict';
import test from 'node:test';
import { resetCertificateCounter } from '../src/lib/certificates/counter.ts';
const actor = { id: '10000000-0000-4000-8000-000000000001', role: 'admin', is_active: true };
const input = { expectedSequence: 10, sequenceEpoch: '60000000-0000-4000-8000-000000000001', confirmation: 'RESET NOMOR' };
function fixture(response = { data: 0, error: null }, profile = actor) {
  const calls = [];
  return { calls, deps: { actor: profile, client: { async rpc(name, args) { calls.push([name, args]); if (response instanceof Error) throw response; return response; } } } };
}
test('reset denies inactive/missing/Guru and validates exact confirmation before any RPC', async () => {
  for (const profile of [null, {}, { ...actor, role: 'guru' }, { ...actor, is_active: false }]) {
    const f = fixture(undefined, profile); assert.ok((await resetCertificateCounter(input, f.deps)).error); assert.equal(f.calls.length,0);
  }
  for (const bad of [{ ...input, confirmation: 'reset nomor' }, { ...input, expectedSequence: -1 }, { ...input, sequenceEpoch: 'bad' }, { ...input, user: actor.id }]) {
    const f = fixture(); assert.ok((await resetCertificateCounter(bad, f.deps)).error); assert.equal(f.calls.length,0);
  }
});
test('reset success requires exact zero and forwards expected counter/epoch with confirmation', async () => {
  const f = fixture(); assert.ok((await resetCertificateCounter(input, f.deps)).success);
  assert.deepEqual(f.calls, [['reset_tasmi_certificate_sequence', { p_expected_sequence:10,p_sequence_epoch:input.sequenceEpoch,p_confirmation:'RESET NOMOR' }]]);
  for (const response of [{ data:1,error:null }, {data:0,error:{code:'40001'}}, new Error('private credentials')]) {
    const result = await resetCertificateCounter(input,fixture(response).deps); assert.ok(result.error); assert.equal(result.success,undefined); assert.doesNotMatch(result.error,/private credentials/);
  }
});
