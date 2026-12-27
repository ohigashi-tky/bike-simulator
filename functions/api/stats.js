// 利用の集計を見る（/stats のページ用）。鍵を知っている人だけ。s なし＝概要。s を付けると GA4 から：now 直近 30 分・ov 人数・flow 流入・play プレイ・qual 品質（lib/ga.js）。n は日数（1・7・30・90）
import { json, fail, init, busy, body } from '../../lib/rank.js';
import { stat, coh } from '../../lib/stat.js';
import { ga } from '../../lib/ga.js';
export async function onRequestPost({ request, env }) {
  if (busy(request, 60)) return fail('busy', 429);
  const q = await body(request); if (!q || typeof q.k !== 'string') return fail('bad');
  try {
    await init(env.DB); const m = await env.DB.prepare("SELECT v FROM meta WHERE k='stat'").first(); if (!m || m.v !== q.k) return fail('key', 403);
    if (!q.s) return json(await stat(env.DB));
    const r = await ga(env, q.s, [1, 7, 30, 90].includes(q.n) ? q.n : 7); if (!r) return fail('bad');
    // また来た割合だけは、自分の表から（GA4 より前の日も分かる）
    return json(q.s === 'play' && !r.off ? { ...r, coh: await coh(env.DB) } : r);
  } catch (e) { console.error(e && e.message); return fail("db", 503); }
}
