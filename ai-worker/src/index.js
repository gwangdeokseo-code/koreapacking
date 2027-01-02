import Anthropic from '@anthropic-ai/sdk';
import { PROMPT, ITEM_IDS } from './prompt.js';

const SITES = ['https://koreapacking.com', 'https://www.koreapacking.com'];
const MAX_BODY = 20000;

const SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string' },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: { id: { type: 'string', enum: ITEM_IDS }, why: { type: 'string' } },
        required: ['id', 'why'],
        additionalProperties: false
      }
    }
  },
  required: ['reply', 'items'],
  additionalProperties: false
};

/* 손님 화면에서 온 대화를 검사합니다. 손님 글로 시작하고 끝나며 번갈아 나와야 합니다. */
export function readTalk(body) {
  const list = body && body.messages;
  if (!Array.isArray(list) || !list.length || list.length > 7 || list.length % 2 === 0) return null;
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const m = list[i], role = i % 2 ? 'assistant' : 'user';
    if (!m || m.role !== role || typeof m.content !== 'string' || !m.content.trim()) return null;
    if (m.content.length > (role === 'user' ? 300 : 1000)) return null;
    out.push({ role, content: m.content });
  }
  return out;
}

export async function handle(request, env, client) {
  const origin = request.headers.get('origin') || '';
  const ok = SITES.includes(origin);
  const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', vary: 'Origin' };
  if (ok) headers['access-control-allow-origin'] = origin;
  const send = (status, data) => new Response(data === null ? null : JSON.stringify(data), { status, headers });

  if (!ok) return send(403, { error: 'origin' });
  if (request.method === 'OPTIONS') {
    headers['access-control-allow-methods'] = 'POST';
    headers['access-control-allow-headers'] = 'content-type';
    headers['access-control-max-age'] = '86400';
    return send(204, null);
  }
  if (request.method !== 'POST') return send(405, { error: 'method' });

  const ip = request.headers.get('cf-connecting-ip') || 'none';
  if (!(await env.PER_IP.limit({ key: ip })).success) return send(429, { error: 'busy' });
  if (!(await env.TOTAL.limit({ key: 'all' })).success) return send(429, { error: 'busy' });

  let talk = null;
  try {
    const text = await request.text();
    if (text.length <= MAX_BODY) talk = readTalk(JSON.parse(text));
  } catch (e) { /* 아래에서 400 으로 답합니다 */ }
  if (!talk) return send(400, { error: 'input' });

  if (!client && !env.ANTHROPIC_API_KEY) {
    console.error('ANTHROPIC_API_KEY 가 없습니다');
    return send(503, { error: 'setup' });
  }
  try {
    const api = client || new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: 15000, maxRetries: 1 });
    const res = await api.messages.create({
      model: 'claude-haiku-5-5',
      max_tokens: 3000,
      output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } },
      system: [{ type: 'text', text: PROMPT, cache_control: { type: 'ephemeral' } }],
      messages: talk
    });
    if (res.stop_reason !== 'end_turn') throw new Error('stop_reason ' + res.stop_reason);
    const block = res.content.find((b) => b.type === 'text');
    const answer = JSON.parse(block ? block.text : '');
    return send(200, { reply: answer.reply, items: answer.items });
  } catch (e) {
    /* 손님 글은 기록하지 않고 원인만 남깁니다 */
    if (e instanceof Anthropic.AuthenticationError) console.error('API 키가 맞지 않습니다');
    else if (e instanceof Anthropic.RateLimitError) console.error('API 사용 한도에 걸렸습니다');
    else if (e instanceof Anthropic.APIConnectionError) console.error('API 에 연결하지 못했습니다');
    else if (e instanceof Anthropic.APIError) console.error('API 오류', e.status, e.type);
    else console.error('답을 읽지 못했습니다', e.message);
    return send(502, { error: 'ai' });
  }
}

export default { fetch: (request, env) => handle(request, env) };
