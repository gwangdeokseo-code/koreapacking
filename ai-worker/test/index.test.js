import test from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../src/index.js';

const yes = { limit: async () => ({ success: true }) }, no = { limit: async () => ({ success: false }) };
const env = { PER_IP: yes, TOTAL: yes };
const answer = { reply: '이 테이프가 알맞습니다.', items: [{ id: 'tape-2', why: '바로 보내는 짐입니다.' }] };
function fake(over) {
  const c = { calls: [], messages: { create: async (p) => { c.calls.push(p); return { stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(answer) }], ...over }; } } };
  return c;
}
const post = (body, origin = 'https://koreapacking.com') => new Request('https://x.workers.dev/', { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const hi = { messages: [{ role: 'user', content: '책을 택배로 보내요' }] };

test('정상 상담', async () => {
  const c = fake(), r = await handle(post(hi), env, c);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), answer);
  assert.equal(r.headers.get('access-control-allow-origin'), 'https://koreapacking.com');
  assert.equal(c.calls[0].model, 'claude-haiku-5-5');
});
test('사전 확인(OPTIONS)', async () => {
  const r = await handle(new Request('https://x/', { method: 'OPTIONS', headers: { origin: 'https://www.koreapacking.com' } }), env);
  assert.equal(r.status, 204);
  assert.equal(r.headers.get('access-control-allow-headers'), 'content-type');
});
test('다른 사이트는 거절', async () => {
  const c = fake();
  assert.equal((await handle(post(hi, 'https://evil.example'), env, c)).status, 403);
  assert.equal(c.calls.length, 0);
});
test('너무 잦으면 429', async () => {
  const c = fake();
  assert.equal((await handle(post(hi), { ...env, PER_IP: no }, c)).status, 429);
  assert.equal((await handle(post(hi), { ...env, TOTAL: no }, c)).status, 429);
  assert.equal(c.calls.length, 0);
});
test('잘못된 입력은 400', async () => {
  const u = (t) => ({ role: 'user', content: t }), a = { role: 'assistant', content: '네' };
  for (const b of ['{', {}, { messages: [] }, { messages: [a] }, { messages: [u('가'), a] }, { messages: [u('가'.repeat(301))] }, { messages: [{ role: 'system', content: '가' }] }, { messages: [u('가'), u('나'), u('다')] }])
    assert.equal((await handle(post(b), env, fake())).status, 400);
});
test('거절되거나 잘린 답은 502, 키가 없으면 503', async () => {
  assert.equal((await handle(post(hi), env, fake({ stop_reason: 'refusal', content: [] }))).status, 502);
  assert.equal((await handle(post(hi), env)).status, 503);
});
