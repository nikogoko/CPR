// Reads saved prices for the restaurant tabs, or deletes one restaurant's platform-day.
// readPage gives the prices a page at a time (so a big history never hits the 6 MB answer limit); read gives everything in one go (older pages).
import { guard, json, readBody } from "../../lib/http.mjs";
import { isValidSnapshot } from "../../lib/snapshot.mjs";
import { openStore, historyKey, readAllHistory } from "../../lib/store.mjs";
import { loadSettings } from "../../lib/settings-rules.mjs";
import { cutoffDate, windowRows } from "../../lib/window.mjs";
import { dbOn, dbReadPage, dbDeleteDate, dbHasRestaurant, DbError } from "../../lib/history-db.mjs";

const flatten = (records) => records.flatMap((rec) => rec.rows.map((r) => ({ ...r, platform: r.platform || "", restaurant: rec.name })));

export default async (req) => {
  const blocked = guard(req);
  if (blocked) return blocked;
  try {
    const { action, restaurant, platform, date, after, limit } = await readBody(req);
    const store = await openStore();

    if (action === "deleteDate") {
      if (typeof restaurant !== "string" || typeof platform !== "string" || !isValidSnapshot(date || ""))
        return json(400, { error: "Need a restaurant, a platform and a date." });
      const k = historyKey(restaurant);
      if (dbOn()) {
        if (!(await dbHasRestaurant(k))) return json(404, { error: "Restaurant not found." });
        return json(200, { removed: await dbDeleteDate(k, platform, date) });
      }
      const rec = await store.get(k, { type: "json" });
      if (!rec) return json(404, { error: "Restaurant not found." });
      // Only that platform's prices for that day (an empty platform means older entries saved before platforms existed).
      const rows = rec.rows.filter((r) => !(r.date === date && (r.platform || "") === platform));
      if (rows.length) await store.setJSON(k, { name: rec.name, rows });
      else await store.delete(k);
      return json(200, { removed: rec.rows.length - rows.length });
    }

    if (action === "readPage") {   // { rows, next }: ask again with after = next until next is null
      const n = Math.max(1, Math.min(10000, Number(limit) || 5000));
      const cutoff = cutoffDate((await loadSettings(store)).keepAutomaticDays);   // "Show the last N days" in Settings
      if (dbOn()) return json(200, await dbReadPage(after, n, cutoff));
      const all = windowRows(flatten(await readAllHistory(store)), cutoff), a = Math.max(0, Number(after) || 0);   // old storage: the position in the list stands in for the id
      return json(200, { rows: all.slice(a, a + n), next: a + n < all.length ? a + n : null });
    }

    const rows = windowRows(flatten(await readAllHistory(store)), cutoffDate((await loadSettings(store)).keepAutomaticDays));
    // A reply may not be bigger than about 6 MB. If it would be, the oldest automatic rows are left out of this view (nothing is deleted).
    const LIMIT = 4_800_000;
    let size = JSON.stringify(rows).length, hidden = 0, out = rows;
    if (size > LIMIT) {
      const order = rows.map((r, i) => i).filter((i) => rows[i].auto === true).sort((a, b) => String(rows[a].date).localeCompare(String(rows[b].date)));
      const drop = new Set();
      for (const i of order) { if (size <= LIMIT) break; size -= JSON.stringify(rows[i]).length + 1; drop.add(i); }
      out = rows.filter((_, i) => !drop.has(i)); hidden = drop.size;
    }
    return json(200, { rows: out, ...(hidden ? { hidden } : {}) });
  } catch (e) {
    return json(e instanceof DbError ? 502 : 500, { error: e.message });
  }
};
