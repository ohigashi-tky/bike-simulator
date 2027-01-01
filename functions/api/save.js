// 遊んだ記録の控え：GET＝読む（端末から消えていたとき）、POST＝預ける（走り終わり・買い物などのあとに 1 回）。
// POST の r は、端末が覚えている回数。サーバーの回数とちがうときは上書きせず、いまの控えを 409 で返す（端末が合わせてから、預け直す）
import { json, fail, idOk, uid, nameOk, keep, busy } from '../../lib/rank.js';
import { MAX, packOk, load, store, tidy } from '../../lib/save.js';
const ck = req => /(?:^|;\s*)ls60=([0-9a-f]{32})\.([^;]*)/.exec(req.headers.get('cookie') || '') || [];
export async function onRequestGet({ request, env }) {
  if (busy(request, 20)) return fail('busy', 429);
  const id = request.headers.get('x-id') || ck(request)[1]; if (!idOk(id)) return fail('bad');
  try { const q = await load(env.DB, await uid(id)); return json(q ? { ok: 1, r: q.r, at: q.at, d: q.d } : { ok: 1, r: 0 }); } catch (e) { console.error(e && e.message); return fail('db', 503); }
}
export async function onRequestPost({ request, env, waitUntil }) {
  if (busy(request, 20)) return fail('busy', 429);
  const o = request.headers.get('origin'); if (o && new URL(o).host !== new URL(request.url).host) return fail('bad');
  let q = null; try { const s = await request.text(); if (s.length > MAX + 500) return fail('big', 413); q = JSON.parse(s); } catch (e) { }
  if (!q || !idOk(q.id) || !Number.isInteger(q.r) || q.r < 0 || !packOk(q.d)) return fail('bad');
  try {
    const u = await uid(q.id), now = Date.now(), r = await store(env.DB, u, q.r, q.d, now);
    if (!r) { const c = await load(env.DB, u); if (!c) return fail('db', 503); return json({ err: 'old', r: c.r, at: c.at, d: c.d }, 409); }
    if (Math.random() < .003) waitUntil(tidy(env.DB, now));
    // Cookie の期限（400 日）を延ばす。名前は、送られてきた物か、いまの Cookie の物
    let n = nameOk(q.n) ? q.n : ''; const c = ck(request); if (!n && c[1] === q.id) try { n = decodeURIComponent(c[2]); } catch (e) { }
    return keep(json({ ok: 1, r }), q.id, n);
  } catch (e) { console.error(e && e.message); return fail('db', 503); }
}
