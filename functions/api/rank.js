// 世界ランキング：GET＝表を見る、POST＝記録を登録する（自分の最高だけが残る）
import { COURSES, BIKES, json, fail, idOk, uid, tokenTime, check, nameOk, board, init, busy, body, log } from '../../lib/rank.js';
export async function onRequestGet({ request, env }) {
  if (busy(request, 120)) return fail('busy', 429);
  const p = new URL(request.url).searchParams, c = p.get('c'), b = p.get('b'), id = request.headers.get('x-id');
  if (!COURSES.includes(c) || !BIKES.includes(b)) return fail('bad');
  try { return json(await board(env.DB, c, b, idOk(id) ? await uid(id) : '')); } catch (e) { console.error(e && e.message); return fail("db", 503); }
}
export async function onRequestPost({ request, env, waitUntil }) {
  if (busy(request, 30)) return fail('busy', 429);
  const q = await body(request); if (!q || !idOk(q.id) || !COURSES.includes(q.c) || !BIKES.includes(q.b)) return fail('bad');
  if (!nameOk(q.n)) return fail('name');
  const w = check(q.c, q.b, q.t, q.tr); if (w) return fail('run-' + w, 422);
  try {
    const u = await uid(q.id), t0 = await tokenTime(env.DB, q.tk, u, q.c, q.b), now = Date.now();
    if (!t0 || now - t0 < q.t * 5 - 10000 || now - t0 > 24 * 3600e3) return fail('run-clock', 422);
    await init(env.DB);
    await env.DB.prepare('INSERT INTO rec(c,b,u,n,t,at,v) VALUES(?,?,?,?,?,?,?) ON CONFLICT(c,b,u) DO UPDATE SET n=excluded.n,t=excluded.t,at=excluded.at,v=excluded.v WHERE excluded.t<rec.t')
      .bind(q.c, q.b, u, q.n, q.t, now, Number.isInteger(q.v) ? q.v : 0).run();
    waitUntil(log(env.DB, u, 'fin', q.c, q.b));
    return json(await board(env.DB, q.c, q.b, u));
  } catch (e) { console.error(e && e.message); return fail("db", 503); }
}
