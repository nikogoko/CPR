// A small stand-in for Supabase's PostgREST: answers the few request shapes the site uses, running them against a REAL local Postgres.
import { createRequire } from "node:module";
const { Pool } = createRequire(import.meta.url)("pg");
export const pool = new Pool({ host: "127.0.0.1", user: "tester", password: "t", database: "pt" });
export const log = [];
const reply = (status, body) => new Response(body === undefined ? "" : JSON.stringify(body), { status });

export async function fakeFetch(urlText, opts = {}) {
  const u = new URL(urlText), path = u.pathname.replace("/rest/v1/", ""), method = opts.method || "GET";
  log.push(`${method} ${path}${u.search}`);
  const body = opts.body ? JSON.parse(opts.body) : null;
  try {
    if (!opts.headers?.apikey || opts.headers.apikey === "BAD") return reply(401, { message: "Invalid API key" });
    if (path.startsWith("rpc/")) {
      const fn = path.slice(4);
      if (fn === "upsert_history") return reply(200, (await pool.query("select upsert_history($1::jsonb, $2::boolean) as r", [JSON.stringify(body.p_rows), body.p_auto])).rows[0].r);
      if (fn === "import_history") return reply(200, (await pool.query("select import_history($1::jsonb) as r", [JSON.stringify(body.p_rows)])).rows[0].r);
      if (fn === "prune_auto") return reply(200, (await pool.query("select prune_auto($1) as r", [body.p_cutoff])).rows[0].r);
      return reply(404, { message: "Could not find the function " + fn });
    }
    if (path === "history_rows") {
      const where = [], vals = [], push = (v, cast = "") => { vals.push(v); return `$${vals.length}${cast}`; };
      const unq = (t) => decodeURIComponent(t).replace(/^"(.*)"$/s, "$1").replace(/\\(["\\])/g, "$1");
      for (const [k, v] of u.searchParams) {
        if (["select", "order", "limit"].includes(k)) continue;
        if (k === "and") {   // and=(or(restaurant_key.neq."x",platform.neq."y"),or(...))
          for (const grp of v.matchAll(/or\(([^()]*)\)/g)) {
            const parts = [...grp[1].matchAll(/(\w+)\.neq\.("(?:[^"\\]|\\.)*")/g)].map((m) => `${m[1]} <> ${push(unq(m[2]))}`);
            where.push("(" + parts.join(" or ") + ")");
          }
          continue;
        }
        const m = /^(eq|gt|gte|lt)\.(.*)$/s.exec(v); if (!m) throw new Error("emulator: unsupported filter " + k + "=" + v);
        const op = { eq: "=", gt: ">", gte: ">=", lt: "<" }[m[1]];
        where.push(`${k} ${op} ${push(m[2].startsWith('"') ? unq(m[2]) : m[2], k === "id" ? "::bigint" : "")}`);
      }
      const sel = u.searchParams.get("select"), cols = sel === "id" ? "id" : /^[a-z_,]+$/.test(sel) && sel !== "*" ? sel : "*";
      if (method === "DELETE") return reply(200, (await pool.query(`delete from history_rows ${where.length ? "where " + where.join(" and ") : ""} returning id`, vals)).rows);
      const order = { "id.desc": "order by id desc", "date.desc": "order by date desc" }[u.searchParams.get("order")] || "order by id asc", limit = u.searchParams.get("limit") ? `limit ${Math.min(1000, Number(u.searchParams.get("limit")))}` : "limit 1000";
      const rows = (await pool.query(`select ${cols} from history_rows ${where.length ? "where " + where.join(" and ") : ""} ${order} ${limit}`, vals)).rows;
      return reply(200, rows.map((r) => ({ ...r, id: Number(r.id), ...(r.sale_price !== undefined ? { sale_price: Number(r.sale_price), regular_price: r.regular_price === null ? null : Number(r.regular_price) } : {}) })));
    }
    return reply(404, { message: "relation " + path + " does not exist" });
  } catch (e) { return reply(400, { message: e.message }); }
}
