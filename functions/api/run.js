// 走り出し：時刻の印を渡す
import { COURSES, BIKES, json, fail, idOk, uid, mkToken, busy, body, log } from '../../lib/rank.js';
export async function onRequestPost({ request, env, waitUntil }) {
  if (busy(request, 60)) return fail('busy', 429);
  const q = await body(request); if (!q || !idOk(q.id) || !COURSES.includes(q.c) || !BIKES.includes(q.b)) return fail('bad');
  try { const u = await uid(q.id), tk = await mkToken(env.DB, u, q.c, q.b, Date.now()); waitUntil(log(env.DB, u, 'run', q.c, q.b)); return json({ tk }); } catch (e) { console.error(e && e.message); return fail("db", 503); }
}
