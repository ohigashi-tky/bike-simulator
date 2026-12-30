// ページを開いた。返事に、この番号で前に使った名前（n）と、登録ずみの記録（m）、確定した月間ランキングの 1〜3 位（w。あるときだけ）を付ける。s が付いていたら、開いた数には数えない
import { json, fail, idOk, uid, nameOk, nameClean, mine, wins, keep, busy, body, log } from '../../lib/rank.js';
export async function onRequestPost({ request, env, waitUntil }) {
  if (busy(request, 30)) return fail('busy', 429);
  const q = await body(request); if (!q || !idOk(q.id)) return fail('bad');
  const u = await uid(q.id); if (!q.s) waitUntil(log(env.DB, u, 'open'));
  let r = {}; try { r = await mine(env.DB, u); } catch (e) { console.error(e && e.message); }
  try { const w = await wins(env.DB, u, Date.now()); if (w.length) r.w = w; } catch (e) { console.error(e && e.message); }
  const n = nameClean(q.n); return keep(json({ ok: 1, ...r }), q.id, nameOk(n) ? n : r.n);
}
