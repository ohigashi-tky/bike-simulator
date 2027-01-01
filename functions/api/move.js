// 引き継ぎ：同じ番号と控えを、別の端末・ホーム画面のアプリ・新しい住所で、そのまま使えるようにする
//   元の側：POST { id } → { c }（12 文字のコード。期限なし。使うまで同じ物）。{ id, s: 1 } → 自動で送り出すときの、10 分だけのコード
//   新しい側：POST { c, m, p: 1 } → { n, r, at, d }（何が移るかを見せるだけ。コードはまだ使える）。m＝入れた端末の番号
//             POST { c, m } → { id, n, r, at, d }。番号と名前は、新しい側の Cookie にも入る。コードは無効になる
//   まちがいは、端末ごとに 1 時間に 3 回まで（{ err: 'code', n: 残り }）。こえたら { err: 'lock', t: 残りの時間 ms }
import { json, fail, idOk, keep, busy, body } from '../../lib/rank.js';
import { load, codeFor, takeCode, locked, miss, fine, nameOf, uid, LOCK } from '../../lib/save.js';
/* 番号を替えながら試す相手のために、番地ごとにも数える（保存はしない。動いている間だけの覚え） */
const BAD = new Map(), ip = q => q.headers.get('cf-connecting-ip') || '-';
export async function onRequestPost({ request, env }) {
  if (busy(request, 12)) return fail('busy', 429);
  const o = request.headers.get('origin'); if (o && new URL(o).host !== new URL(request.url).host) return fail('bad');
  const q = await body(request), now = Date.now(); if (!q) return fail('bad');
  try {
    if (q.c === undefined) return idOk(q.id) ? json({ ok: 1, c: await codeFor(env.DB, q.id, now, !!q.s) }) : fail('bad');
    if (!idOk(q.m)) return fail('bad'); const a = ip(request), b = BAD.get(a), w = b && b.n >= 9 && now - b.t < LOCK ? LOCK - (now - b.t) : await locked(env.DB, q.m, now); if (w) return json({ err: 'lock', t: w }, 429);
    const id = await takeCode(env.DB, q.c, now, !!q.p);
    if (!id) { if (BAD.size > 5000) BAD.clear(); BAD.set(a, b && now - b.t < LOCK ? { n: b.n + 1, t: b.t } : { n: 1, t: now }); const n = await miss(env.DB, q.m, now); return n ? json({ err: 'code', n }, 410) : json({ err: 'lock', t: LOCK }, 429); }
    const u = await uid(id), s = await load(env.DB, u), n = await nameOf(env.DB, u), r = Object.assign({ ok: 1, n, r: 0 }, s ? { r: s.r, at: s.at, d: s.d } : {}); if (!q.p) await fine(env.DB, q.m);
    return q.p ? json(r) : keep(json(Object.assign({ id }, r)), id, n);
  } catch (e) { console.error(e && e.message); return fail('db', 503); }
}
