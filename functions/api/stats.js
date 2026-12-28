// アクセス分析のページ（/stats）用。鍵を知っている人だけ。s なし＝人数と回数（lib/stat.js）。s あり＝GA4 だけの分（lib/ga.js）：flow 流入・地域・端末、play モード・完走・進み方、qual 動作・エラー。n は日数（1・7・30・365）
import { json, fail, init, busy, body } from '../../lib/rank.js';
import { stat, viaGA } from '../../lib/stat.js';
import { ga } from '../../lib/ga.js';
const NIL = { flow: v => !v.cl.length, play: v => !v.sum.n, qual: v => !v.T[0] && !v.en };
export async function onRequestPost({ request, env }) {
  if (busy(request, 60)) return fail('busy', 429);
  const q = await body(request); if (!q || typeof q.k !== 'string') return fail('bad');
  try {
    await init(env.DB); const m = await env.DB.prepare("SELECT v FROM meta WHERE k='stat'").first(); if (!m || m.v !== q.k) return fail('key', 403);
    if (!q.s) return json(await viaGA(env) || await stat(env.DB));
    if (!['flow', 'play', 'qual'].includes(q.s)) return fail('bad'); const r = await ga(env, q.s, [1, 7, 30, 365].includes(q.n) ? q.n : 7);
    // GA4 の今日の分は、数時間おくれて届く。まだ何も無いあいだは、昨日の分を返す（yd の印）
    if (q.n === 1 && r && r.v && NIL[q.s](r.v)) { const y = await ga(env, q.s, -1); if (y && y.v && !NIL[q.s](y.v)) return json({ ...y, yd: 1 }); }
    return r ? json(r) : fail('bad');
  } catch (e) { console.error(e && e.message); return fail("db", 503); }
}
