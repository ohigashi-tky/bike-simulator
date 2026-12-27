// ページを開いた。返事に、この番号で前に使った名前（n）と、登録ずみの記録（m）を付ける。s が付いていたら、開いた数には数えない
import { json, fail, idOk, uid, nameOk, mine, keep, busy, body, log } from '../../lib/rank.js';
export async function onRequestPost({ request, env, waitUntil }) {
  if (busy(request, 30)) return fail('busy', 429);
  const q = await body(request); if (!q || !idOk(q.id)) return fail('bad');
  const u = await uid(q.id); if (!q.s) waitUntil(log(env.DB, u, 'open'));
  let r = {}; try { r = await mine(env.DB, u); } catch (e) { console.error(e && e.message); }
  return keep(json({ ok: 1, ...r }), q.id, nameOk(q.n) ? q.n : r.n);
}
