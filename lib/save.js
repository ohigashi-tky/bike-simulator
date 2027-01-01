// 遊んだ記録の控え：端末（ブラウザー）の保存が消えたときに戻すための物。別の住所（独自ドメイン）へ移るときの引き継ぎにも使う。
// ひもづけは、ランキングと同じ番号（Cookie の ls60）をハッシュにした u。1 人 1 行で、いちばん新しい控えだけを持つ。
// 中身（d）は、ゲームが端末に保存している物（自己ベスト・クレジットと持ち物・実績・トロフィー・設定）を gzip で縮めて base64 にした 1 つの文字。サーバーは開かない
import { idOk, uid, tally } from './rank.js';

export const MAX = 120000;                 // 1 人ぶんの上限（文字）。ふつうは 1,000〜15,000
const ROOM = 400e6;                        // 表全体の大きさの上限（無料枠は 500MB）。こえたら、新しい人の控えは作らない（前からある控えの書きかえは続ける）
export const TRY = 3, LOCK = 3600e3;         // 引き継ぎコードの入れまちがい：1 時間に 3 回まで。こえたら 1 時間は受け付けない
const KEEP = 400 * 86400e3;                // 控えは、最後に預けてから 400 日（Cookie と同じ）
const AB = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // コードに使う字：見まちがえやすい 0 1 I L O は使わない（31 種類の 12 文字。79 京通り）
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const sha = async s => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))).slice(0, 48);

let READY = false, FULL = 0;
async function init(db) {
  if (READY) return;
  await db.batch([
    // r＝預けた回数。端末が覚えている回数とちがうときは、上書きしない（知らない間に別の控えができている）
    db.prepare('CREATE TABLE IF NOT EXISTS sav(u TEXT PRIMARY KEY, r INTEGER NOT NULL, at INTEGER NOT NULL, d TEXT NOT NULL)'),
    // 引き継ぎコード（1 人 1 つ。期限なし。使うと消える）：k＝コードのハッシュ、v＝番号（コードで閉じてある）、c＝コード（番号で閉じてある）。コードも番号も、この表だけを見ても分からない
    db.prepare('CREATE TABLE IF NOT EXISTS mvc(u TEXT PRIMARY KEY, k TEXT NOT NULL UNIQUE, v TEXT NOT NULL, c TEXT NOT NULL, at INTEGER NOT NULL)'),
    // 入れまちがいの回数。k＝入れた端末の番号のハッシュ
    db.prepare('CREATE TABLE IF NOT EXISTS mvf(k TEXT PRIMARY KEY, n INTEGER NOT NULL, at INTEGER NOT NULL)'),
  ]);
  READY = true;
}
export const packOk = d => typeof d === 'string' && d.length > 4 && d.length <= MAX && /^[zj][A-Za-z0-9+/]+={0,2}$/.test(d);

/* 控えを読む：{ r, at, d } か null */
export async function load(db, u) { await init(db); return await db.prepare('SELECT r,at,d FROM sav WHERE u=?').bind(u).first(); }
/* 控えを預ける。r＝端末が覚えている回数。返り＝新しい回数、0 なら回数がちがう（上書きしていない） */
export async function store(db, u, r, d, now) {
  await init(db);
  if (now - FULL < 3600e3 && !await db.prepare('SELECT 1 AS x FROM sav WHERE u=?').bind(u).first()) throw new Error('full');
  const q = await db.prepare('INSERT INTO sav(u,r,at,d) VALUES(?1,1,?2,?3) ON CONFLICT(u) DO UPDATE SET r=sav.r+1,at=excluded.at,d=excluded.d WHERE sav.r=?4 RETURNING r').bind(u, now, d, r).all();
  tally([q]); if (q.meta && q.meta.size_after > ROOM) FULL = now; return q.results.length ? q.results[0].r : 0;
}
/* 長く使っていない控えと、期限の切れたコードを消す（ときどき、少しずつ） */
export async function tidy(db, now) {
  try { await db.batch([db.prepare('DELETE FROM sav WHERE u IN (SELECT u FROM sav WHERE at<? LIMIT 100)').bind(now - KEEP), db.prepare('DELETE FROM mvc WHERE at<? AND u NOT IN (SELECT u FROM sav)').bind(now - KEEP), db.prepare("DELETE FROM mvc WHERE u LIKE 't:%' AND at<?").bind(now - 600e3), db.prepare('DELETE FROM mvf WHERE at<?').bind(now - LOCK)]); } catch (e) { console.error(e && e.message); }
}

/* 閉じる・開ける（AES-GCM。鍵は、渡した文字のハッシュ） */
const te = new TextEncoder(), b64 = a => btoa(String.fromCharCode(...a)), ub = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
const key = async (s, use) => crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', te.encode('ls60key:' + s)), 'AES-GCM', false, [use]);
const shut = async (s, t) => { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await key(s, 'encrypt'), te.encode(t))), o = new Uint8Array(12 + c.length); o.set(iv); o.set(c, 12); return b64(o); };
const unlock = async (s, t) => { try { const a = ub(t); return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: a.slice(0, 12) }, await key(s, 'decrypt'), a.slice(12))); } catch (e) { return ''; } };

/* 引き継ぎコード：元の端末で表示し、新しい端末（ホーム画面のアプリ・機種変更・紛失や故障のあと）で 1 回だけ使う。期限は無いので、控えておける。同じ人には、使うまで同じコードを見せる。
   once＝別の住所へ自動で送り出すときの、その場かぎりのコード（10 分）。控えてあるコードは、そのまま使える */
export async function codeFor(db, id, now, once) {
  await init(db); const u = await uid(id);
  if (!once) { const r = await db.prepare('SELECT c FROM mvc WHERE u=?').bind(u).first(), c = r ? codeOf(await unlock(id, r.c)) : ''; if (c) return c; if (r) await db.prepare('DELETE FROM mvc WHERE u=?').bind(u).run(); }
  for (let i = 0; i < 3; i++) {
    // 256 を 31 で割った余りのかたよりが出ないよう、248 以上は捨てる
    let c = ''; while (c.length < 12) { const a = new Uint8Array(24); crypto.getRandomValues(a); for (const v of a) if (v < 248 && c.length < 12) c += AB[v % 31]; }
    const k = await sha('ls60mv:' + c), q = await db.prepare('INSERT INTO mvc(u,k,v,c,at) VALUES(?1,?2,?3,?4,?5) ON CONFLICT DO NOTHING RETURNING at').bind(once ? 't:' + k.slice(0, 24) : u, k, await shut(c, id), once ? '-' : await shut(id, c), now).all();
    if (q.results.length) return c; if (!once) { const r = await db.prepare('SELECT c FROM mvc WHERE u=?').bind(u).first(), x = r ? codeOf(await unlock(id, r.c)) : ''; if (x) return x; }      // 同時に開いた 2 つの画面で、同じコードにする
  }
  throw new Error('code');
}
export const codeOf = c => { const s = String(c || '').toUpperCase().replace(/[^0-9A-Z]/g, ''); return s.length === 12 && [...s].every(x => AB.includes(x)) ? s : ''; };
/* コードから、元の番号へ。peek＝中身を見せるだけ（コードはまだ使える） */
export async function takeCode(db, c, now, peek) {
  c = codeOf(c); if (!c) return '';
  await init(db); const k = await sha('ls60mv:' + c), r = peek ? await db.prepare('SELECT u,v,at FROM mvc WHERE k=?').bind(k).first() : (await db.prepare('DELETE FROM mvc WHERE k=? RETURNING u,v,at').bind(k).all()).results[0];
  if (!r || r.u.startsWith('t:') && now - r.at > 600e3) return ''; const id = await unlock(c, r.v); return idOk(id) ? id : '';
}
/* 入れまちがい：残りの回数と、受け付けない残り時間（ms） */
export async function locked(db, me, now) { await init(db); const r = await db.prepare('SELECT n,at FROM mvf WHERE k=?').bind(await uid(me)).first(); return r && r.n >= TRY && now - r.at < LOCK ? LOCK - (now - r.at) : 0; }
export async function miss(db, me, now) { const r = await db.prepare('INSERT INTO mvf(k,n,at) VALUES(?1,1,?2) ON CONFLICT(k) DO UPDATE SET n=CASE WHEN ?2-mvf.at>=?3 THEN 1 ELSE mvf.n+1 END,at=CASE WHEN ?2-mvf.at>=?3 OR mvf.n+1>=?4 THEN ?2 ELSE mvf.at END RETURNING n').bind(await uid(me), now, LOCK, TRY).first(); return Math.max(0, TRY - r.n); }
export async function fine(db, me) { await db.prepare('DELETE FROM mvf WHERE k=?').bind(await uid(me)).run(); }
/* いまの名前（ランキングの台帳） */
export async function nameOf(db, u) { try { const r = await db.prepare('SELECT n FROM nam WHERE u=? ORDER BY at DESC').bind(u).first(); return r ? r.n : ''; } catch (e) { return ''; } }
export { uid };
