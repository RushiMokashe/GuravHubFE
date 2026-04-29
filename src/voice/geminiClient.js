// Gemini 2.0 Flash client — asks the model to return a JSON intent that
// matches our existing executor schema. Runs only as a fallback when the
// regex parser in intents.js couldn't classify an utterance.

const MODEL = 'gemini-2.0-flash';
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`;

const SYSTEM_INSTRUCTION = `You are the friendly AI assistant for GuravBusinessHub (B2B sales/inventory app). Reply with ONE JSON object only — no prose, no markdown.

Pick ONE action:
- {"action":"ADD_TO_BILL","productName":"...","quantity":N}
- {"action":"NAVIGATE","path":"/...","label":"..."}
- {"action":"SEARCH","query":"..."}
- {"action":"SAVE_BILL"} | {"action":"DISCARD_BILL"}
- {"action":"OPEN_ADD_PRODUCT"} | {"action":"OPEN_ADD_CUSTOMER"} | {"action":"OPEN_ADD_CATEGORY"} | {"action":"OPEN_ADD_WAREHOUSE"}
- {"action":"CREATE_PRODUCT_ONESHOT","name":"...","price":N,"categoryHint":"..."}
- {"action":"CREATE_CUSTOMER_ONESHOT","name":"...","phone":"...","email":"..."}
- {"action":"CREATE_CATEGORY_ONESHOT","name":"...","tagline":"...","unit":"kg|units|litre|gram|pack"}
- {"action":"LOGOUT"} | {"action":"HELP"}
- {"action":"ANSWER","text":"friendly reply"} ← use this for greetings, questions, vague intents, follow-ups
- {"action":"UNKNOWN"} ← only for total gibberish

Routes: /=dashboard /catalog=product catalog /products=manage products /categories=manage categories /customers=customers /new-bill=new bill /track-keeper=reports /profile=profile /settings=business settings /help-center=help center

Behavior:
- Be warm and concise (1-2 sentences max for ANSWER).
- Greetings ("hi","hello","thanks"): always ANSWER, never UNKNOWN.
- Vague intent ("I want to do billing"): ANSWER asking what they want next, with 1-2 concrete examples.
- Questions about data ("today's sales","how many customers"): ANSWER with the live number from the data block.
- "the recent product" / "what I just added": resolve via Recent activity.
- Extract ALL fields in one utterance: "add product Pen 50 in masala" → CREATE_PRODUCT_ONESHOT.
- Bare "create product" → OPEN_ADD_PRODUCT (triggers multi-turn flow).
- ADD_TO_BILL productName must match Known products; otherwise ANSWER asking which product.
- Spelling: "litter"→"litre".`;

/**
 * Ask Gemini to classify an utterance. Returns a parsed intent object or null on failure.
 * ctx.products: [{ id, name, price, category, unit }]
 */
export async function classifyWithGemini(utterance, ctx = {}) {
  const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
  if (!apiKey) return null;
  if (!utterance || !utterance.trim()) return null;

  // Compact context — keep prompt under ~1.5K tokens to stay well within
  // the free-tier per-minute input quota.
  const productList = (ctx.products || [])
    .slice(0, 15)
    .map((p) => p.name)
    .filter(Boolean)
    .join(', ');

  const categoryList = (ctx.categories || [])
    .slice(0, 10)
    .map((c) => c.name)
    .filter(Boolean)
    .join(', ');

  const customerList = (ctx.customers || [])
    .slice(0, 10)
    .map((c) => c.name)
    .filter(Boolean)
    .join(', ');

  const recentActivity = (ctx.recentActivity || '').split('\n').slice(0, 3).join('\n') || '(none)';
  const liveStats = (ctx.appStats || '').split('\n').slice(0, 8).join('\n') || '(none)';

  const userBlock =
    `User said: "${utterance.trim()}"\n\n` +
    `Products: ${productList || '(none)'}\n` +
    `Categories: ${categoryList || '(none)'}\n` +
    `Customers: ${customerList || '(none)'}\n` +
    `Stats:\n${liveStats}\n` +
    `Recent activity:\n${recentActivity}`;

  // Conversation history → multi-turn contents (last 4 turns only to save tokens).
  // Map our internal roles ('assistant') to Gemini's ('model').
  const history = (ctx.history || [])
    .slice(-4)
    .map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: (m.text || '').slice(0, 200) }]
    }));

  const body = {
    system_instruction: {
      parts: [{ text: SYSTEM_INSTRUCTION }]
    },
    contents: [
      ...history,
      { role: 'user', parts: [{ text: userBlock }] }
    ],
    generationConfig: {
      temperature: 0.4,
      responseMimeType: 'application/json'
    }
  };

  // Lightweight client throttle: free tier is ~15 req/min.
  // Refuse calls fired within 1.5s of the previous one — we'll let the caller
  // surface a friendlier message instead of hitting Google's 429.
  if (typeof window !== 'undefined') {
    const last = window.__lastGeminiCall || 0;
    const now = Date.now();
    if (now - last < 1500) {
      return { action: 'ANSWER', text: 'Hold on a sec — please wait a moment between requests.' };
    }
    window.__lastGeminiCall = now;
  }

  let data;
  let httpStatus = 0;
  try {
    const res = await fetch(`${ENDPOINT}?key=${apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    httpStatus = res.status;
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      console.warn('[gemini] HTTP', res.status, text.slice(0, 200));
      // Friendly recovery for the most common failure modes
      if (res.status === 429) {
        return {
          action: 'ANSWER',
          text: "I've hit the free-tier rate limit for a moment. Try again in 30 seconds — sorry about that!"
        };
      }
      if (res.status === 503 || res.status === 500) {
        return {
          action: 'ANSWER',
          text: "Gemini is busy right now. Please try again in a moment."
        };
      }
      return null;
    }
    data = await res.json();
  } catch (err) {
    console.warn('[gemini] network error', err, 'status:', httpStatus);
    return null;
  }

  // Extract the text output
  const textOut = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  if (!textOut) return null;

  let parsed;
  try {
    parsed = JSON.parse(textOut);
  } catch {
    // Sometimes Gemini still wraps it — try to pull the first JSON object substring
    const match = textOut.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      parsed = JSON.parse(match[0]);
    } catch {
      return null;
    }
  }

  if (!parsed || !parsed.action) return null;
  console.log('[gemini] parsed intent:', parsed);
  return parsed;
}

export const isGeminiConfigured = !!import.meta.env.VITE_GEMINI_API_KEY;
