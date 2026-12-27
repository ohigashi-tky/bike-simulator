// 世界ランキング：GET＝表を見る（b＝車種、'all' は全車種）、POST＝記録を登録する（自分の最高だけが残る）。
// old：前に走った記録の送り直し（つながらなかった・はじかれた）。走り出しの印と時計は見ず、走りの中身（check）だけで決める。利用の集計には数えない
import { COURSES, BIKES, json, fail, idOk, uid, tokenTime, check, nameOk, board, full, init, keep, busy, body, log } from '../../lib/rank.js';
export async function onRequestGet({ request, env }) {
  if (busy(request, 120)) return fail('busy', 429);
  const p = new URL(request.url).searchParams, c = p.get('c'), b = p.get('b'), id = request.headers.get('x-id');
  if (!COURSES.includes(c) || (b !== 'all' && !BIKES.includes(b))) return fail('bad');
  try { return json(await (p.get('f') === '1' ? full : board)(env.DB, c, b, idOk(id) ? await uid(id) : '')); } catch (e) { console.error(e && e.message); return fail("db", 503); }
}
export async function onRequestPost({ request, env, waitUntil }) {
  if (busy(request, 30)) return fail('busy', 429);
  const q = await body(request); if (!q || !idOk(q.id) || !COURSES.includes(q.c) || !BIKES.includes(q.b)) return fail('bad');
  if (!nameOk(q.n)) return fail('name');
  const w = check(q.c, q.b, q.t, q.tr); if (w) return fail('run-' + w, 422);
  try {
    const u = await uid(q.id), now = Date.now(), t0 = q.old ? 0 : await tokenTime(env.DB, q.tk, u, q.c, q.b);
    if (!q.old && (!t0 || now - t0 < q.t * 5 - 10000 || now - t0 > 24 * 3600e3)) return fail('run-clock', 422);
    await init(env.DB);
    await env.DB.prepare('INSERT INTO rec(c,b,u,n,t,at,v) VALUES(?,?,?,?,?,?,?) ON CONFLICT(c,b,u) DO UPDATE SET n=excluded.n,t=excluded.t,at=excluded.at,v=excluded.v WHERE excluded.t<rec.t')
      .bind(q.c, q.b, u, q.n, q.t, now, Number.isInteger(q.v) ? q.v : 0).run();
    if (!q.old) waitUntil(log(env.DB, u, 'fin', q.c, q.b));
    return keep(json(await board(env.DB, q.c, q.b, u)), q.id, q.n);
  } catch (e) { console.error(e && e.message); return fail("db", 503); }
}
