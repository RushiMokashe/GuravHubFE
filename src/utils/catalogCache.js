// Shared in-memory cache for /api/products and /api/categories so we don't
// hit the backend once per component. Entries live for `TTL_MS` and in-flight
// requests are de-duped (second caller awaits the same promise).

const API_BASE = 'http://localhost:8080/api';
const TTL_MS = 60 * 1000; // 1 minute

const state = {
  products: { data: null, fetchedAt: 0, pending: null },
  categories: { data: null, fetchedAt: 0, pending: null }
};

function isFresh(entry) {
  return entry.data && Date.now() - entry.fetchedAt < TTL_MS;
}

function fetchResource(key, endpoint) {
  const entry = state[key];
  if (isFresh(entry)) return Promise.resolve(entry.data);
  if (entry.pending) return entry.pending;

  entry.pending = fetch(`${API_BASE}${endpoint}`)
    .then((res) => (res.ok ? res.json() : []))
    .then((data) => {
      entry.data = Array.isArray(data) ? data : [];
      entry.fetchedAt = Date.now();
      entry.pending = null;
      return entry.data;
    })
    .catch(() => {
      entry.pending = null;
      return entry.data || [];
    });

  return entry.pending;
}

export function getProducts() {
  return fetchResource('products', '/products');
}

export function getCategories() {
  return fetchResource('categories', '/categories');
}

function dispatchCatalogChanged(scope) {
  try {
    window.dispatchEvent(new CustomEvent('catalogChanged', { detail: { scope } }));
  } catch {
    // ignore (e.g. SSR)
  }
}

export function invalidateProducts() {
  state.products.data = null;
  state.products.fetchedAt = 0;
  dispatchCatalogChanged('products');
}

export function invalidateCategories() {
  state.categories.data = null;
  state.categories.fetchedAt = 0;
  dispatchCatalogChanged('categories');
}

export function invalidateCatalog() {
  state.products.data = null;
  state.products.fetchedAt = 0;
  state.categories.data = null;
  state.categories.fetchedAt = 0;
  dispatchCatalogChanged('all');
}
