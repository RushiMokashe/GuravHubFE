// Declarative multi-turn conversational flows. Each flow collects slot values
// by asking the user a series of prompts, then runs onComplete to persist.

import { invalidateProducts, invalidateCategories } from '../utils/catalogCache';
import { recordActivity } from './../utils/recentActivity';

const API_BASE = 'http://localhost:8080/api';

// Small utility: parse a spoken number like "three hundred", "300", "300 rupees".
const NUMBER_WORDS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7,
  eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
  seventy: 70, eighty: 80, ninety: 90, hundred: 100, thousand: 1000
};

function parseSpokenNumber(text) {
  if (text == null) return null;
  const clean = String(text).toLowerCase().replace(/rupees?|rs\.?|inr|₹/g, '').trim();
  // Direct digits ("300", "12.50")
  const digits = clean.match(/-?\d+(?:\.\d+)?/);
  if (digits) return parseFloat(digits[0]);
  // Worded numbers — very lightweight parser, supports "three hundred", "twenty five"
  const tokens = clean.split(/[\s-]+/).filter(Boolean);
  if (tokens.length === 0) return null;
  let total = 0;
  let current = 0;
  for (const tok of tokens) {
    if (!(tok in NUMBER_WORDS)) return null;
    const n = NUMBER_WORDS[tok];
    if (n === 100 || n === 1000) {
      current = (current || 1) * n;
      if (n === 1000) {
        total += current;
        current = 0;
      }
    } else {
      current += n;
    }
  }
  return total + current;
}

function normalizeTight(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

// Strip common filler prefixes: "name should be foo", "the name is foo", "its called foo", etc.
function stripFieldPrefix(text) {
  if (!text) return text;
  let s = String(text).trim();
  // remove leading articles + filler
  s = s.replace(
    /^(?:(?:the\s+)?(?:product\s+|customer\s+|category\s+)?(?:name|title|tagline|price|unit|phone|number|email|amount|value|cost)\s+)?(?:should\s+be|is|will\s+be|equals|=|:|its|it's|that['’]?s)\s+/i,
    ''
  );
  // "called foo" / "named foo"
  s = s.replace(/^(?:named|called|titled|by\s+the\s+name\s+of)\s+/i, '');
  // "set X to foo" → "foo"
  s = s.replace(/^(?:set\s+(?:the\s+)?(?:name|title|tagline|price|unit|phone|email)\s+(?:to|as)\s+)/i, '');
  return s.trim();
}

function findCategoryByName(input, categories) {
  if (!input || !Array.isArray(categories)) return null;
  const q = normalizeTight(input);
  // Try exact name or key match
  return (
    categories.find((c) => normalizeTight(c.name) === q) ||
    categories.find((c) => normalizeTight(c.key) === q) ||
    categories.find((c) => normalizeTight(c.name).includes(q)) ||
    categories.find((c) => q.includes(normalizeTight(c.name))) ||
    null
  );
}

async function postJSON(path, body) {
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || `Request failed (${res.status})`);
  }
  return res.json();
}

export const FLOWS = {
  CREATE_PRODUCT: {
    id: 'CREATE_PRODUCT',
    label: 'Create product',
    // Populated asynchronously when the flow starts (e.g. categories list).
    async init(ctx) {
      const res = await fetch(`${API_BASE}/categories`);
      ctx.categories = res.ok ? await res.json() : [];
    },
    steps: [
      {
        slot: 'name',
        prompt: () => "What's the product name?",
        parse: (v) => {
          const s = stripFieldPrefix(v);
          return s ? s.replace(/^the\s+/i, '').trim() : null;
        },
        errorMsg: "Sorry, I couldn't catch the name. Please say it again."
      },
      {
        slot: 'price',
        prompt: (slots) => `And the price of ${slots.name} in rupees?`,
        parse: (v) => {
          const n = parseSpokenNumber(v);
          return n != null && n >= 0 ? n : null;
        },
        errorMsg: "That didn't sound like a price. Please say a number like '300' or 'three hundred'."
      },
      {
        slot: 'category',
        prompt: (slots, ctx) => {
          const names = (ctx.categories || []).map((c) => c.name).slice(0, 4).join(', ');
          return names
            ? `Which category? Available: ${names}.`
            : 'Which category?';
        },
        parse: (v, ctx) => {
          const match = findCategoryByName(v, ctx.categories || []);
          return match ? match : null;
        },
        errorMsg: (ctx) => {
          const names = (ctx.categories || []).map((c) => c.name).join(', ');
          return names
            ? `I didn't recognize that category. Try one of: ${names}.`
            : "No categories are defined yet. Cancelling.";
        }
      }
    ],
    async complete(slots) {
      const cat = slots.category; // the actual category object
      const saved = await postJSON('/products', {
        name: slots.name,
        price: Number(slots.price),
        category: cat?.key || '',
        unit: cat?.unit || 'units'
      });
      invalidateProducts();
      recordActivity({
        kind: 'created',
        entity: 'product',
        id: saved.id,
        name: saved.name,
        extra: { price: saved.price, category: cat?.name || '' }
      });
      return {
        message: `${saved.name} has been added for ₹${saved.price}.`,
        navigate: '/products'
      };
    }
  },

  CREATE_CUSTOMER: {
    id: 'CREATE_CUSTOMER',
    label: 'Create customer',
    async init() {},
    steps: [
      {
        slot: 'name',
        prompt: () => "What's the customer's name?",
        parse: (v) => {
          const s = stripFieldPrefix(v);
          return s ? s.trim() : null;
        },
        errorMsg: "Please say the customer's name again."
      },
      {
        slot: 'phone',
        prompt: () => "What's their phone number? Say 'skip' to leave it blank.",
        optional: true,
        parse: (v) => {
          if (!v) return '';
          if (/^(skip|none|no|blank|leave)/i.test(v.trim())) return '';
          const digits = String(v).replace(/\D/g, '');
          if (digits.length === 0) return '';
          return digits.slice(0, 10);
        },
        validate: (value) => {
          if (!value) return true; // skipped/optional
          return value.length === 10;
        },
        errorMsg: "Phone number must be exactly 10 digits, or say 'skip'."
      },
      {
        slot: 'email',
        prompt: () => "Email address? Say 'skip' if none.",
        optional: true,
        parse: (v) => {
          if (!v || /^(skip|none|no|blank|leave)/i.test(v.trim())) return '';
          // Voice often transcribes "@" as "at" and "." as "dot"
          return v
            .toLowerCase()
            .replace(/\s+at\s+/g, '@')
            .replace(/\s+dot\s+/g, '.')
            .replace(/\s+/g, '');
        }
      }
    ],
    async complete(slots) {
      const saved = await postJSON('/customers', {
        name: slots.name,
        phone: slots.phone || '',
        email: slots.email || ''
      });
      recordActivity({
        kind: 'created',
        entity: 'customer',
        id: saved.id,
        name: saved.name,
        extra: { phone: saved.phone || '' }
      });
      return {
        message: `Customer ${saved.name} has been saved.`,
        navigate: '/customers'
      };
    }
  },

  CREATE_CATEGORY: {
    id: 'CREATE_CATEGORY',
    label: 'Create category',
    async init() {},
    steps: [
      {
        slot: 'name',
        prompt: () => "What's the category name?",
        parse: (v) => {
          const s = stripFieldPrefix(v);
          return s ? s.trim() : null;
        },
        errorMsg: "Please say the category name again."
      },
      {
        slot: 'tagline',
        prompt: (slots) => `A short tagline for ${slots.name}? Say 'skip' to leave blank.`,
        optional: true,
        parse: (v) => {
          if (!v || /^(skip|none|no|blank|leave)/i.test(v.trim())) return '';
          return v.trim();
        }
      },
      {
        slot: 'unit',
        prompt: () => "What's the default unit — kilograms, units, or litres?",
        parse: (v) => {
          if (!v) return null;
          const lower = v.toLowerCase();
          if (/kg|kilo/.test(lower)) return 'kg';
          if (/litre|liter|ltr|ml/.test(lower)) return 'litre';
          if (/gram|gm|g/.test(lower)) return 'gram';
          if (/pack/.test(lower)) return 'pack';
          if (/unit|piece|pcs/.test(lower)) return 'units';
          return null;
        },
        errorMsg: "Please say kg, units, litre, gram, or pack."
      }
    ],
    async complete(slots) {
      const saved = await postJSON('/categories', {
        name: slots.name,
        tagline: slots.tagline || '',
        unit: slots.unit,
        icon: '📦'
      });
      invalidateCategories();
      recordActivity({
        kind: 'created',
        entity: 'category',
        id: saved.id,
        name: saved.name,
        extra: { unit: slots.unit }
      });
      return {
        message: `Category ${saved.name} has been created.`,
        navigate: '/categories'
      };
    }
  }
};

// Words that can cancel an in-progress flow from any step.
export const CANCEL_WORDS = /^(cancel|stop|abort|never\s*mind|nevermind|forget it|exit|quit)/i;
// Words that make the assistant repeat the last prompt.
export const REPEAT_WORDS = /^(repeat|again|what(?:\s+was\s+that)?|say\s+again|pardon)/i;
