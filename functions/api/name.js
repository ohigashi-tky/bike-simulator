// 名前の変更：自分の記録すべての名前を替える。n が空なら、自分の記録をすべて消す
import { json, fail, idOk, uid, nameOk, init, keep, busy, body } from '../../lib/rank.js';
export async function onRequestPost({ request, env }) {
  if (busy(request, 30)) return fail('busy', 429);
  const q = await body(request); if (!q || !idOk(q.id)) return fail('bad');
  if (q.n !== '' && !nameOk(q.n)) return fail('name');
  try {
    await init(env.DB); const u = await uid(q.id);
    if (q.n) await env.DB.prepare('UPDATE rec SET n=? WHERE u=?').bind(q.n, u).run(); else await env.DB.prepare('DELETE FROM rec WHERE u=?').bind(u).run();
    return keep(json({ ok: 1 }), q.id, q.n);
  } catch (e) { console.error(e && e.message); return fail("db", 503); }
}
