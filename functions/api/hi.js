// ページを開いた（利用の集計だけ）
import { json, fail, idOk, uid, busy, body, log } from '../../lib/rank.js';
export async function onRequestPost({ request, env, waitUntil }) {
  if (busy(request, 30)) return fail('busy', 429);
  const q = await body(request); if (!q || !idOk(q.id)) return fail('bad');
  waitUntil(uid(q.id).then(u => log(env.DB, u, 'open'))); return json({ ok: 1 });
}
