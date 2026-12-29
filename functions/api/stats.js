// アクセス分析のページ（/stats）用。鍵を知っている人だけ。s なし＝人数と回数（lib/stat.js）。s あり＝GA4 だけの分（lib/ga.js）：flow 流入・地域・端末、play モード・完走・進み方、qual 動作・エラー、act DAU・WAU・MAU。a・b は期間（日本時間の日付。b を含む）
import { json, fail, init, busy, body, day } from '../../lib/rank.js';
import { stat, viaGA, note } from '../../lib/stat.js';
import { ga, SINCE } from '../../lib/ga.js';
const DAY = /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, dayOk = d => typeof d === 'string' && DAY.test(d) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;
export async function onRequestPost({ request, env }) {
  if (busy(request, 60)) return fail('busy', 429);
  const q = await body(request); if (!q || typeof q.k !== 'string') return fail('bad');
  try {
    await init(env.DB); const m = await env.DB.prepare("SELECT v FROM meta WHERE k='stat'").first(); if (!m || m.v !== q.k) return fail('key', 403);
    if (!q.s) { const [o, t] = await Promise.all([viaGA(env).then(o => o || stat(env.DB)), note(env.DB)]); return json({ ...o, note: t }); }
    if (q.s === 'act') return json(await ga(env, 'act', [SINCE, day(Date.now())]));
    if (!['flow', 'play', 'qual'].includes(q.s) || !dayOk(q.a) || !dayOk(q.b) || q.a > q.b) return fail('bad');
    // GA4 で数え始める前の日は、GA4 には無い
    if (q.b < SINCE) return json({ v: null, err: 'before', since: SINCE });
    const r = await ga(env, q.s, [q.a < SINCE ? SINCE : q.a, q.b]); return r ? json(r) : fail('bad');
  } catch (e) { console.error(e && e.message); return fail("db", 503); }
}
