// 利用の集計を見る（/stats のページ用）。鍵を知っている人だけ。s なし＝概要。s を付けると GA4 から：now 直近 30 分・ov 人数・flow 流入・play プレイ・qual 品質（lib/ga.js）。n は日数（1・7・30・90）
import { json, fail, init, busy, body } from '../../lib/rank.js';
import { stat, coh, overlay } from '../../lib/stat.js';
import { ga, conf, SINCE } from '../../lib/ga.js';
export async function onRequestPost({ request, env }) {
  if (busy(request, 60)) return fail('busy', 429);
  const q = await body(request); if (!q || typeof q.k !== 'string') return fail('bad');
  try {
    await init(env.DB); const m = await env.DB.prepare("SELECT v FROM meta WHERE k='stat'").first(); if (!m || m.v !== q.k) return fail('key', 403);
    if (!q.s) { const o = await stat(env.DB); if (!conf(env)) return json(o); const [t, v] = await Promise.all([ga(env, 'tr'), ga(env, 'ov')]); return json(await overlay(env.DB, o, t, v)); }
    const r = await ga(env, q.s, [1, 7, 30, 90].includes(q.n) ? q.n : 7); if (!r) return fail('bad');
    // また来た割合：GA4 で丸 1 日数えた日からは GA4、それより前は自前の表
    if (q.s === 'play' && !r.off) { const [g, c] = await Promise.all([ga(env, 'coh'), coh(env.DB)]), G = g && g.v ? g.v.c : [], k = new Set(G.map(x => x[0])); return json({ ...r, coh: [...G, ...c.filter(x => !k.has(x[0]))].sort((a, b) => a[0] < b[0] ? 1 : -1), since2: SINCE }); }
    return json(r);
  } catch (e) { console.error(e && e.message); return fail("db", 503); }
}
