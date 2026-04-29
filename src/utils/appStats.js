// Aggregates the live business state into a compact snapshot the voice
// assistant can pass to Gemini. The LLM then has real numbers to answer
// questions like "what's today's sales" or "how many customers do I have".

const API_BASE = 'http://localhost:8080/api';

async function safeJson(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function fmtINR(n) {
  if (typeof n !== 'number' || isNaN(n)) return '₹0';
  return `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function isoToHHMM(iso) {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    return d.toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' });
  } catch {
    return iso;
  }
}

/**
 * Build a single text block describing the current app state.
 * Cheap to call (a handful of GETs in parallel). Errors are tolerated —
 * any missing slice just produces "(unavailable)".
 */
export async function buildAppStatsContext() {
  const [stats, weekly, invoices, customers, products, categories, inventory] = await Promise.all([
    safeJson(`${API_BASE}/dashboard/stats`),
    safeJson(`${API_BASE}/dashboard/revenue/weekly`),
    safeJson(`${API_BASE}/invoices`),
    safeJson(`${API_BASE}/customers`),
    safeJson(`${API_BASE}/products`),
    safeJson(`${API_BASE}/categories`),
    safeJson(`${API_BASE}/inventory`)
  ]);

  const lines = [];

  // Top-line numbers in one compact line each
  if (stats) {
    lines.push(
      `Today's sales: ${fmtINR(Number(stats.todaySales) || 0)} | Pending: ${stats.activeInvoices ?? 0} | Overdue: ${stats.overdueInvoices ?? 0} | Stock alerts: ${stats.stockAlerts ?? 0}`
    );
    if (Array.isArray(stats.lowStockItems) && stats.lowStockItems.length) {
      lines.push(`Low stock: ${stats.lowStockItems.slice(0, 5).join(', ')}`);
    }
  }

  // Weekly total only (skip daily breakdown — too verbose)
  if (weekly) {
    lines.push(`Last 7 days: ${fmtINR(Number(weekly.total) || 0)}`);
  }

  // One-line totals
  const totals = [];
  if (Array.isArray(products)) totals.push(`products=${products.length}`);
  if (Array.isArray(categories)) totals.push(`categories=${categories.length}`);
  if (Array.isArray(customers)) totals.push(`customers=${customers.length}`);
  if (Array.isArray(invoices)) totals.push(`invoices=${invoices.length}`);
  if (totals.length) lines.push(`Totals: ${totals.join(', ')}`);

  // Top 3 most-recent invoices, one line each
  if (Array.isArray(invoices) && invoices.length) {
    const recent = [...invoices]
      .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0))
      .slice(0, 3);
    lines.push('Recent invoices:');
    for (const inv of recent) {
      lines.push(
        `  ${inv.invoiceNumber || '#'}: ${inv.customerName || '?'}=${fmtINR(Number(inv.totalAmount) || 0)} ${isoToHHMM(inv.date)}`
      );
    }
  }

  return lines.join('\n');
}
