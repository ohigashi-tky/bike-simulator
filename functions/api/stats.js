// 利用の集計を見る（/stats のページ用）。鍵を知っている人だけ
import { json, fail, init, busy, body, day, hour } from '../../lib/rank.js';
export async function onRequestPost({ request, env }) {
  if (busy(request, 20)) return fail('busy', 429);
  const q = await body(request); if (!q || typeof q.k !== 'string') return fail('bad');
  try {
    await init(env.DB); const m = await env.DB.prepare("SELECT v FROM meta WHERE k='stat'").first(); if (!m || m.v !== q.k) return fail('key', 403);
    const now = Date.now(), d0 = day(now - 29 * 864e5);
    const R = await env.DB.batch([
      env.DB.prepare('SELECT d, COUNT(*) AS u, SUM(o) AS o, SUM(r) AS r, SUM(r>0) AS p FROM act WHERE d>=? GROUP BY d ORDER BY d').bind(d0),
      env.DB.prepare('SELECT d, COUNT(*) AS n FROM usr WHERE d>=? GROUP BY d').bind(d0),
      env.DB.prepare('SELECT COUNT(*) AS n FROM usr'),
      env.DB.prepare('SELECT COUNT(*) AS n FROM act WHERE d>=? AND at>?').bind(day(now - 36e5), now - 20 * 60e3),
      env.DB.prepare('SELECT c, SUM(n) AS n, SUM(f) AS f FROM run GROUP BY c'), env.DB.prepare('SELECT b, SUM(n) AS n FROM run GROUP BY b'),
      env.DB.prepare('SELECT COUNT(*) AS n, COUNT(DISTINCT u) AS u FROM rec'),
      env.DB.prepare('SELECT COUNT(DISTINCT u) AS n FROM act WHERE d>=?').bind(day(now - 6 * 864e5)),
      env.DB.prepare('SELECT COUNT(DISTINCT u) AS n FROM act WHERE r>0'), env.DB.prepare('SELECT COUNT(DISTINCT u) AS n FROM act WHERE d>=? AND r>0').bind(day(now - 6 * 864e5)),
      env.DB.prepare('SELECT h,u,p,r FROM hst WHERE h>? ORDER BY h').bind(hour(now) - 168), env.DB.prepare("SELECT v FROM meta WHERE k='hst0'"),
      // 30 日間のアクティブ・走った人と、その前の 7 日間（くらべる用）、集計を始めた日
      env.DB.prepare('SELECT COUNT(DISTINCT u) AS n, COUNT(DISTINCT CASE WHEN r>0 THEN u END) AS p FROM act WHERE d>=?').bind(d0),
      env.DB.prepare('SELECT COUNT(DISTINCT u) AS n, COUNT(DISTINCT CASE WHEN r>0 THEN u END) AS p FROM act WHERE d>=? AND d<?').bind(day(now - 13 * 864e5), day(now - 6 * 864e5)),
      env.DB.prepare('SELECT MIN(d) AS d FROM act'),
    ]);
    const g = i => R[i].results; return json({ now, d0, today: day(now), days: g(0), fresh: g(1), users: g(2)[0].n, live: g(3)[0].n, courses: g(4), bikes: g(5), rec: g(6)[0], week: g(7)[0].n, ply: g(8)[0].n, pwk: g(9)[0].n, hours: g(10).map(x => [x.h, x.u, x.p, x.r]), h1: hour(now), h0: g(11)[0] ? +g(11)[0].v : now, mon: g(12)[0], pw: g(13)[0], first: g(14)[0].d });
  } catch (e) { console.error(e && e.message); return fail("db", 503); }
}
