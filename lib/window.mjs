// "Show the last N days": the page only loads saved prices from the last N days (nothing is ever deleted).
// So that no restaurant disappears, each restaurant + app also always shows its newest saved day, however old.

export const SHOW_DAYS = 365;

// The first date that is still shown ("YYYY-MM-DD"); dates are compared as text, so "2026-11-01 10:00" counts as 2026-11-01.
export function cutoffDate(days, nowMs = globalThis.__priceTrackerNow || Date.now()) {
  const n = Math.max(1, Math.round(Number(days) || SHOW_DAYS));
  return new Date(nowMs - n * 86400000).toISOString().slice(0, 10);
}

const pairOf = (r) => String(r.restaurant || "").trim().toLowerCase() + "\u0000" + (r.platform || "");

// rows: flat list as the page uses them. Returns the rows from the last days plus the newest saved day of every restaurant + app.
export function windowRows(rows, cutoff) {
  const newest = new Map();
  for (const r of rows) { const k = pairOf(r), d = String(r.date); if (!newest.has(k) || d > newest.get(k)) newest.set(k, d); }
  return rows.filter((r) => String(r.date) >= cutoff || String(r.date) === newest.get(pairOf(r)));
}
