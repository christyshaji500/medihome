/**
 * Pluggable LLM providers. Pick with AI_PROVIDER:
 *   rules      (default) no LLM, free and offline
 *   ollama     local open-source model, free: docker compose --profile ai up  (OLLAMA_URL, OLLAMA_MODEL)
 *   openai     any OpenAI-compatible API (OPENAI_BASE_URL, OPENAI_API_KEY, OPENAI_MODEL) — paid, optional
 *   anthropic  Claude API (ANTHROPIC_API_KEY, ANTHROPIC_MODEL) — paid, optional
 * If a provider call fails, callers fall back to the rules engine.
 */
const PROVIDER = (process.env.AI_PROVIDER || 'rules').toLowerCase();
const TIMEOUT = Number(process.env.AI_TIMEOUT_MS || 30000);

const SYSTEM = 'You are a careful assistant inside a hospital app in India. You support, never replace, doctors. '
  + 'Be brief, plain and kind. Never give a diagnosis or change medicines. For emergencies tell the person to call 108 or go to emergency.';

async function post(url, body, headers = {}) {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || data?.error || `LLM error ${res.status}`);
  return data;
}

async function chat(messages, { maxTokens = 600 } = {}) {
  if (PROVIDER === 'ollama') {
    const data = await post(`${process.env.OLLAMA_URL || 'http://ollama:11434'}/api/chat`, {
      model: process.env.OLLAMA_MODEL || 'llama3.2:3b', stream: false, messages: [{ role: 'system', content: SYSTEM }, ...messages], options: { num_predict: maxTokens },
    });
    return data.message?.content?.trim();
  }
  if (PROVIDER === 'openai') {
    const data = await post(`${process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1'}/chat/completions`, {
      model: process.env.OPENAI_MODEL || 'gpt-4o-mini', max_tokens: maxTokens, messages: [{ role: 'system', content: SYSTEM }, ...messages],
    }, { authorization: `Bearer ${process.env.OPENAI_API_KEY}` });
    return data.choices?.[0]?.message?.content?.trim();
  }
  if (PROVIDER === 'anthropic') {
    const data = await post('https://api.anthropic.com/v1/messages', {
      model: process.env.ANTHROPIC_MODEL || 'claude-haiku-4-5', max_tokens: maxTokens, system: SYSTEM, messages,
    }, { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' });
    return data.content?.map((c) => c.text).join('').trim();
  }
  return null; // rules
}

const enabled = () => PROVIDER !== 'rules';

module.exports = { chat, enabled, PROVIDER };
