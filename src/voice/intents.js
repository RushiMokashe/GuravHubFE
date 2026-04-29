// Map spoken numbers ("one", "two"...) plus digit words to a number for quantities.
const NUMBER_WORDS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6,
  seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20
};

function parseNumber(token) {
  if (token == null) return 1;
  const lower = String(token).toLowerCase().trim();
  if (/^\d+$/.test(lower)) return parseInt(lower, 10);
  if (lower in NUMBER_WORDS) return NUMBER_WORDS[lower];
  return 1;
}

// Route keyword → path
// Mirrors the sidebar/top-bar routes. Keywords include singular + plural and
// common spoken variants. First match wins (after length-desc sort), so longer
// phrases like "manage categories" override shorter ones like "categories".
const NAV_ROUTES = [
  { keywords: ['sales terminal', 'dashboard', 'home', 'main', 'overview'], path: '/' },
  { keywords: ['product catalog', 'catalog', 'inventory'], path: '/catalog' },
  { keywords: ['manage products', 'manage product', 'product list', 'products'], path: '/products' },
  { keywords: ['manage categories', 'manage category', 'category list', 'categories', 'category'], path: '/categories' },
  { keywords: ['manage customers', 'customer list', 'customers', 'customer'], path: '/customers' },
  { keywords: ['new bill', 'create bill', 'make bill', 'billing', 'bill', 'invoice'], path: '/new-bill' },
  { keywords: ['inventory reports', 'track keeper', 'warehouses', 'warehouse', 'storage', 'reports', 'report'], path: '/track-keeper' },
  { keywords: ['my profile', 'profile', 'account'], path: '/profile' },
  { keywords: ['business settings', 'settings', 'preferences'], path: '/settings' },
  { keywords: ['help center', 'support', 'contact', 'help'], path: '/help-center' }
];

// Strip punctuation/spaces and lowercase — "Karabhari masala!" → "karabharimasala"
function normalizeTight(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

// Dice coefficient over character bigrams — tolerant of small typos / splits.
// 1.0 = identical, 0.0 = no overlap. Good threshold: ~0.55
function diceCoefficient(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const bigrams = (s) => {
    const set = new Map();
    for (let i = 0; i < s.length - 1; i++) {
      const g = s.slice(i, i + 2);
      set.set(g, (set.get(g) || 0) + 1);
    }
    return set;
  };
  const ba = bigrams(a);
  const bb = bigrams(b);
  let intersection = 0;
  for (const [g, countA] of ba) {
    const countB = bb.get(g) || 0;
    intersection += Math.min(countA, countB);
  }
  return (2 * intersection) / ((a.length - 1) + (b.length - 1));
}

/**
 * Fuzzy find a product by spoken name. Tolerant of:
 *  - case, spaces, punctuation
 *  - speech recognition splitting a word ("Karabhari" → "kar bhari")
 *  - small typos ("almondss" vs "almonds")
 */
export function findProductByName(query, products) {
  if (!query || !Array.isArray(products) || products.length === 0) return null;

  const qLoose = String(query).toLowerCase().trim().replace(/\s+/g, ' ');
  if (!qLoose) return null;

  // Strip filler words ("the bit of almonds" → "almonds")
  const cleanedQ = qLoose.replace(/\b(the|a|an|please|some|bit of|of|for me)\b/g, '').trim().replace(/\s+/g, ' ');
  const qTight = normalizeTight(cleanedQ);

  // 1. Exact match (case-insensitive)
  const exact = products.find((p) => p.name && p.name.toLowerCase() === cleanedQ);
  if (exact) return exact;

  // 2. Substring either direction on the TIGHT (no-space) form — handles split words
  const tightMatches = products.filter((p) => {
    if (!p.name) return false;
    const nTight = normalizeTight(p.name);
    if (!nTight) return false;
    return nTight.includes(qTight) || qTight.includes(nTight);
  });
  if (tightMatches.length > 0) {
    tightMatches.sort((a, b) => a.name.length - b.name.length);
    return tightMatches[0];
  }

  // 3. Per-word substring scoring (original query words against product name)
  const qWords = cleanedQ.split(' ').filter((w) => w.length >= 2);
  const wordScored = products
    .map((p) => {
      if (!p.name) return { p, score: 0 };
      const n = p.name.toLowerCase();
      const nTight = normalizeTight(p.name);
      let hits = 0;
      for (const w of qWords) {
        if (n.includes(w) || nTight.includes(w)) hits++;
      }
      return { p, score: hits };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || a.p.name.length - b.p.name.length);
  if (wordScored.length > 0 && wordScored[0].score >= Math.max(1, Math.floor(qWords.length / 2))) {
    return wordScored[0].p;
  }

  // 4. Fuzzy similarity (Dice bigram) — catches mishears with 1–2 letter drift
  const fuzzyScored = products
    .map((p) => {
      if (!p.name) return { p, score: 0 };
      const nTight = normalizeTight(p.name);
      return { p, score: diceCoefficient(qTight, nTight) };
    })
    .sort((a, b) => b.score - a.score);
  if (fuzzyScored.length > 0 && fuzzyScored[0].score >= 0.55) {
    return fuzzyScored[0].p;
  }

  return null;
}

/**
 * Parse a raw transcript into an intent object. Returns one of:
 *  { action: 'ADD_TO_BILL', product, quantity }
 *  { action: 'NAVIGATE', path }
 *  { action: 'SEARCH', query }
 *  { action: 'SAVE_BILL' }
 *  { action: 'DISCARD_BILL' }
 *  { action: 'LOGOUT' }
 *  { action: 'HELP' }
 *  { action: 'UNKNOWN', raw }
 *
 * `ctx.products` is used for fuzzy product matching.
 */
export function parseIntent(transcript, ctx = {}) {
  if (!transcript) return { action: 'UNKNOWN', raw: '' };

  const raw = transcript.toLowerCase().trim().replace(/[.?!,]+$/g, '');

  // 1. HELP
  if (/^(help|what can (you|i) (do|say)|show (me )?commands?)/i.test(raw)) {
    return { action: 'HELP' };
  }

  // 2. LOGOUT
  if (/^(log ?out|sign ?out)/i.test(raw)) {
    return { action: 'LOGOUT' };
  }

  // 3. CREATE checks must run BEFORE ADD_TO_BILL so "add new customer"
  //    is treated as a create-customer intent, not an attempt to add a
  //    product literally named "new customer" to the bill.
  const earlyCreateMatch = raw.match(
    /^(?:i\s+(?:want|would\s+like|need)\s+to\s+|let[’']?s\s+|please\s+)?(?:add|create|make|register|new)\s+(?:a\s+|an\s+|the\s+|new\s+|another\s+)*(product|item|customer|client|buyer|category|warehouse|storage)\b(.*)$/i
  );
  if (earlyCreateMatch) {
    const target = earlyCreateMatch[1].toLowerCase();
    const tail = (earlyCreateMatch[2] || '').trim();
    const tailHasDetails = tail.replace(/^(?:page|form|now|please|right\s+now)\b\s*/i, '').trim().length > 0;
    if (!tailHasDetails) {
      if (target === 'product' || target === 'item') return { action: 'OPEN_ADD_PRODUCT' };
      if (target === 'customer' || target === 'client' || target === 'buyer') return { action: 'OPEN_ADD_CUSTOMER' };
      if (target === 'category') return { action: 'OPEN_ADD_CATEGORY' };
      if (target === 'warehouse' || target === 'storage') return { action: 'OPEN_ADD_WAREHOUSE' };
    }
    // Long form (with details) → fall through to UNKNOWN so Gemini one-shots it
    return { action: 'UNKNOWN', raw: transcript };
  }

  // 4. ADD TO BILL — "add [qty] [product] to bill"
  //    also accepts "put", "include"; qty optional; target "bill", "cart", or omitted
  const addMatch = raw.match(
    /^(?:please\s+)?(?:add|put|include)\s+(?:(\d+|[a-z]+)\s+)?(.+?)(?:\s+(?:to|into|in)(?:\s+(?:the|my))?\s+(?:bill|billing|cart|invoice))?$/i
  );
  if (addMatch && /\b(add|put|include)\b/.test(raw)) {
    const qtyTok = addMatch[1];
    const nameTok = addMatch[2];

    // If qtyTok is not actually a number word, fold it back into the name.
    let quantity = 1;
    let productName = nameTok;
    if (qtyTok && (/^\d+$/.test(qtyTok) || qtyTok.toLowerCase() in NUMBER_WORDS)) {
      quantity = parseNumber(qtyTok);
    } else if (qtyTok) {
      productName = `${qtyTok} ${nameTok}`.trim();
    }

    const product = findProductByName(productName, ctx.products || []);
    return {
      action: 'ADD_TO_BILL',
      productName,
      quantity,
      product
    };
  }

  // 4. SAVE BILL
  if (/^(save|print|finish|complete)(\s+(and|&)\s+print)?(\s+(the\s+)?(bill|invoice))?$/i.test(raw)) {
    return { action: 'SAVE_BILL' };
  }

  // 5. DISCARD BILL
  if (/^(discard|clear|cancel|reset)(\s+(the\s+)?(bill|invoice|cart|draft))?$/i.test(raw)) {
    return { action: 'DISCARD_BILL' };
  }

  // 6. "Create new bill / invoice" — handled here (entity not in earlier
  //    create-list because creating a bill = navigating to /new-bill).
  const newBillMatch = raw.match(/^(?:create|make|new|start)\s+(?:a\s+|an\s+|new\s+)*(bill|invoice)\b/i);
  if (newBillMatch) {
    return { action: 'NAVIGATE', path: '/new-bill', label: 'new bill' };
  }

  // 7. SEARCH — "search [for] x" or "find x"
  const searchMatch = raw.match(/^(?:search(?:\s+for)?|find|look\s+up)\s+(.+)$/i);
  if (searchMatch) {
    return { action: 'SEARCH', query: searchMatch[1].trim() };
  }

  // 8. NAVIGATION — "go to X", "open X", "click on X", "tap X", "take me to X"
  const navMatch = raw.match(
    /^(?:(?:please\s+)?(?:can you\s+)?(?:go\s+to|open|show(?:\s+me)?|take\s+me\s+to|navigate\s+to|click(?:\s+on)?|tap(?:\s+on)?|select|visit|see)\s+)(?:the\s+)?(.+)$/i
  );
  if (navMatch) {
    const destRaw = navMatch[1].trim().replace(/^(?:page|tab|section|menu)\s+/i, '').replace(/\s+(?:page|tab|section|menu)$/i, '');
    const match = matchRoute(destRaw);
    if (match) return { action: 'NAVIGATE', path: match.route.path, label: match.k };
  }

  // 9. Loose keyword match — any utterance that mentions a known section
  //    name. Tolerant of singular/plural and extra filler words.
  const loose = matchRoute(raw);
  if (loose) {
    return { action: 'NAVIGATE', path: loose.route.path, label: loose.k };
  }

  return { action: 'UNKNOWN', raw: transcript };
}

/**
 * Try to match the given text against any NAV_ROUTES keyword.
 * - Longer keywords win (so "manage categories" beats "categories").
 * - Uses word-boundary regex so "bill" doesn't match inside "billion".
 * - Stems trailing "s" / "es" / "ies" on BOTH sides so plural↔singular match
 *   (category↔categories, warehouse↔warehouses, product↔products).
 */
function stemWord(w) {
  if (!w) return w;
  if (w.endsWith('ies') && w.length > 3) return w.slice(0, -3) + 'y';
  if (w.endsWith('es') && w.length > 3) return w.slice(0, -2);
  if (w.endsWith('s') && w.length > 3) return w.slice(0, -1);
  return w;
}

function stemPhrase(s) {
  return String(s || '')
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .map(stemWord)
    .join(' ');
}

function matchRoute(text) {
  if (!text) return null;
  const rawHaystack = String(text).toLowerCase().trim();
  const stemmedHaystack = stemPhrase(rawHaystack);

  const pairs = NAV_ROUTES
    .flatMap((route) => route.keywords.map((k) => ({ k, route })))
    .sort((a, b) => b.k.length - a.k.length);

  for (const pair of pairs) {
    if (pair.k.length < 3) continue;
    const stemmedK = stemPhrase(pair.k);
    const safe = stemmedK.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`\\b${safe}\\b`, 'i');
    if (re.test(stemmedHaystack)) return pair;
  }
  return null;
}
