// 世界ランキングの共通部分。個人の情報は持たない（端末が作った乱数の番号をハッシュにしたものと、1〜6 文字の名前、タイムだけ）
import LIM from './limits.js';
import { nameOk, nameNew, nameClean, nameShow } from './name.js';

/* マン島（全周と 5 区間）、サーキット、峠（向き・区間ごと） */
export const COURSES = Object.keys(LIM.len);
export const BIKES = Object.keys(LIM.bikes);
const LEN = LIM.len; // 各コースの長さ（m）

const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');

export const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
export const fail = (code, s = 400) => json({ err: code }, s);

/* 名前の決まり（1〜6 文字、使える字、よくない言葉）は name.js */
export { nameOk, nameClean, nameShow };

/* 番号と名前を、サーバーの応答の Cookie にも残す（400 日）。端末の保存（localStorage）が消えても、同じ名前ですぐ続けられるように。
   Safari は、ページの側で書いた Cookie を 7 日で消すので、書くのは必ずサーバーから。読むのはページ（HttpOnly にしない） */
export function keep(res, id, n) {
  res.headers.append('set-cookie', 'ls60=' + id + '.' + (nameOk(n) ? encodeURIComponent(n) : '') + '; Path=/; Max-Age=34560000; SameSite=Lax; Secure'); return res;
}
/* その番号の記録：いちばん新しい名前と、[コース, 車種, タイム] の一覧 */
export async function mine(db, u) {
  await init(db);
  const L = (await db.prepare('SELECT c,b,t,n FROM rec WHERE u=? ORDER BY at DESC').bind(u).all()).results;
  return { n: L.length ? L[0].n : '', m: L.map(q => [q.c, q.b, q.t]) };
}

export const idOk = id => typeof id === 'string' && /^[0-9a-f]{32}$/.test(id);
export async function uid(id) { return hex(await crypto.subtle.digest('SHA-256', enc.encode('ls60:' + id))).slice(0, 32); }

/* 走り出した時刻の印。サーバーだけが知る鍵で署名する。記録を送るときに、本当にその時間が過ぎているかを確かめる */
let KEY = null;
async function key(db) {
  if (KEY) return KEY;
  await init(db);
  const r = await db.prepare("SELECT v FROM meta WHERE k='key'").first();
  return KEY = await crypto.subtle.importKey('raw', enc.encode(r.v), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}
let READY = false;
export async function init(db) {
  if (READY) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT NOT NULL)'),
    db.prepare("INSERT OR IGNORE INTO meta(k,v) VALUES('key', lower(hex(randomblob(32))))"),
    db.prepare('CREATE TABLE IF NOT EXISTS rec(c TEXT NOT NULL, b TEXT NOT NULL, u TEXT NOT NULL, n TEXT NOT NULL, t INTEGER NOT NULL, at INTEGER NOT NULL, v INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(c,b,u)) WITHOUT ROWID'),
    db.prepare('CREATE INDEX IF NOT EXISTS rec_t ON rec(c,b,t,at,n)'),
    db.prepare('CREATE INDEX IF NOT EXISTS rec_u ON rec(u)'),
    // 利用の集計：日ごと・端末ごとに、開いた回数と走った回数、最後に使った時刻。コースと車種は合計の回数だけ
    db.prepare('CREATE TABLE IF NOT EXISTS act(d TEXT NOT NULL, u TEXT NOT NULL, o INTEGER NOT NULL DEFAULT 0, r INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY(d,u)) WITHOUT ROWID'),
    db.prepare('CREATE TABLE IF NOT EXISTS usr(u TEXT PRIMARY KEY, d TEXT NOT NULL) WITHOUT ROWID'),
    db.prepare('CREATE TABLE IF NOT EXISTS run(d TEXT NOT NULL, c TEXT NOT NULL, b TEXT NOT NULL, n INTEGER NOT NULL, f INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(d,c,b)) WITHOUT ROWID'),
    db.prepare("INSERT OR IGNORE INTO meta(k,v) VALUES('stat', lower(hex(randomblob(12))))"),
    // 1 時間ごと（日本時間）：開いた人・走った人・走った回数だけを 90 日。同じ時間の中の重複は act の at・ra で見分ける。w＝その時間に D1 へ書いた行数（下の cols で足す列）。hst0＝記録を始めた時刻
    db.prepare('CREATE TABLE IF NOT EXISTS hst(h INTEGER PRIMARY KEY, u INTEGER NOT NULL DEFAULT 0, p INTEGER NOT NULL DEFAULT 0, r INTEGER NOT NULL DEFAULT 0)'),
    db.prepare("INSERT OR IGNORE INTO meta(k,v) VALUES('hst0',?)").bind(String(Date.now())),
    // 月ごとの記録（日本時間の月。1 人 1 車種 1 行、その月のいちばん速いものだけ）。月が替われば、見る月が替わるだけで、切り替えの処理は要らない
    db.prepare('CREATE TABLE IF NOT EXISTS recm(m TEXT NOT NULL, c TEXT NOT NULL, b TEXT NOT NULL, u TEXT NOT NULL, n TEXT NOT NULL, t INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(m,c,b,u)) WITHOUT ROWID'),
    db.prepare('CREATE INDEX IF NOT EXISTS recm_t ON recm(m,c,b,t,at,n)'),
    db.prepare('CREATE INDEX IF NOT EXISTS recm_u ON recm(u)'),
    // 月間の確定：月が替わったあとに、コース × 車種ごとの 1〜3 位を写しておく（r 順位、k その月の人数）。recm を消したあとも残る
    db.prepare('CREATE TABLE IF NOT EXISTS win(m TEXT NOT NULL, c TEXT NOT NULL, b TEXT NOT NULL, r INTEGER NOT NULL, u TEXT NOT NULL, n TEXT NOT NULL, t INTEGER NOT NULL, k INTEGER NOT NULL, PRIMARY KEY(m,c,b,r)) WITHOUT ROWID'),
    db.prepare('CREATE INDEX IF NOT EXISTS win_u ON win(u)'),
    // 最初の 1 回だけ、これまでの記録の今月ぶんを写す（recm0＝写しずみの印。印があれば rec は 1 行も読まない）
    db.prepare("INSERT OR IGNORE INTO recm(m,c,b,u,n,t,at) SELECT ?1,r.c,r.b,r.u,r.n,r.t,r.at FROM (SELECT 1 FROM meta WHERE k='key' AND NOT EXISTS(SELECT 1 FROM meta WHERE k='recm0')) AS g CROSS JOIN rec AS r WHERE r.at>=?2").bind(month(Date.now()), Date.parse(month(Date.now()) + '-01T00:00:00+09:00')),
    db.prepare("INSERT OR IGNORE INTO meta(k,v) VALUES('recm0',?)").bind(month(Date.now())),
    // 名前の台帳：だれ（u）がどの名前（n）を使っているか。1 人 1 行。同じ名前の行が 2 つ以上あるのは、重複を断る前（v343 より前）からの人だけ
    db.prepare('CREATE TABLE IF NOT EXISTS nam(n TEXT NOT NULL, u TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(n,u)) WITHOUT ROWID'),
    db.prepare('CREATE INDEX IF NOT EXISTS nam_u ON nam(u)'),
    // 最初の 1 回だけ、これまでの人のいまの名前（いちばん新しい記録の名前）を写す（nam0＝写しずみの印）
    db.prepare("INSERT OR IGNORE INTO nam(n,u,at) SELECT n,u,at FROM (SELECT r.n AS n,r.u AS u,r.at AS at,ROW_NUMBER() OVER (PARTITION BY r.u ORDER BY r.at DESC) AS k FROM (SELECT 1 FROM meta WHERE k='key' AND NOT EXISTS(SELECT 1 FROM meta WHERE k='nam0')) AS g CROSS JOIN rec AS r) WHERE k=1"),
    db.prepare("INSERT OR IGNORE INTO meta(k,v) VALUES('nam0',?)").bind(String(Date.now())),
  ]);
  READY = true;
}
/* 名前を使う：いまの自分の名前なら、そのまま。新しい名前は、使える言葉で、ほかの人が使っていないときだけ、自分の物にする。戻り：'' よい・'name' 使えない言葉・'used' もう使われている
   調べると同時に書く（1 つの文）ので、2 人が同時に同じ名前を選んでも、取れるのは 1 人だけ */
export async function claim(db, u, n, now) {
  await init(db);
  if ((await db.prepare('SELECT n FROM nam WHERE u=? AND n=?').bind(u, n).first())) return '';
  if (!nameNew(n)) return 'name'; if (n === 'RIDER') return 'used';
  const r = await db.batch([db.prepare('INSERT INTO nam(n,u,at) SELECT ?1,?2,?3 WHERE NOT EXISTS(SELECT 1 FROM nam WHERE n=?1 AND u<>?2)').bind(n, u, now),
    db.prepare('DELETE FROM nam WHERE u=?2 AND n<>?1 AND EXISTS(SELECT 1 FROM nam WHERE n=?1 AND u=?2)').bind(n, u),
    db.prepare('SELECT 1 FROM nam WHERE n=? AND u=?').bind(n, u)]);
  tally(r); return r[2].results.length ? '' : 'used';
}
const sign = async (db, s) => hex(await crypto.subtle.sign('HMAC', await key(db), enc.encode(s))).slice(0, 32);
export async function mkToken(db, u, c, b, now) { const s = now + '.' + c + '.' + b; return s + '.' + await sign(db, s + '.' + u); }
export async function tokenTime(db, tk, u, c, b) {
  if (typeof tk !== 'string' || tk.length > 120) return 0;
  const i = tk.lastIndexOf('.'), s = tk.slice(0, i), g = tk.slice(i + 1), p = s.split('.');
  if (p.length !== 3 || p[1] !== c || p[2] !== b || !/^\d{13}$/.test(p[0])) return 0;
  return (await sign(db, s + '.' + u)) === g ? +p[0] : 0;
}

/* 走りの検査。t＝タイム（1/100 秒）、tr＝100m ごとの所要時間（1/100 秒）。どんなに速く走っても出せないタイムと、つじつまの合わないものを弾く */
export function check(c, b, t, tr) {
  const B = LIM.bikes[b], L = LEN[c];
  /* はじくのは、作り物でしかありえない物だけ。計算上の限界の半分のタイムまで通す（走行補助やスリップストリームで、計算よりかなり速く走れるため） */
  if (!Number.isInteger(t) || t < B.min[c] * .5 || t > 100 * B.min[c]) return 'time';
  const n = Math.floor(L / 100);
  if (!Array.isArray(tr) || tr.length < n - 1 || tr.length > n + 3) return 'trace';
  let s = 0; const k0 = LIM.at[c] === undefined ? -1 : Math.round(LIM.at[c] / 100);
  const vmin = 10000 / B.vm; // 100m にかかる時間の下限（1/100 秒）
  for (let i = 0; i < tr.length; i++) {
    const d = tr[i];
    if (!Number.isInteger(d) || d < 0 || d > 600000) return 'trace';
    if (i < n - 1 && d < vmin * .45) return 'speed';
    s += d;
  }
  if (Math.abs(s - t) > 400) return 'sum';
  /* 1km ごと：その場所を、いちばん速く走ったときより速い所がないか */
  if (k0 >= 0) for (let i = 0; i + 10 <= Math.min(n, tr.length); i += 5) {
    let q = 0, m = 0;
    for (let j = 0; j < 10; j++) { q += tr[i + j]; m += B.seg[(k0 + i + j) % B.seg.length]; }
    if (q < m * .4) return 'seg';
  }
  return '';
}

/* 前の版の走り（端末に残っていた記録の送り直しと、サーキットの操作を作り直す v306 より前の画面からの登録）は、計算上の限界より大きく速いものを入れない。
   2026-12-29 に整理した記録が、端末から戻ってこないように。いまの版でその場で走った記録には使わない */
const FAST = { fuji: .945, suzuka: .945 };
export const tooFast = (q) => (!!q.old || !(q.v >= 306)) && q.t < LIM.bikes[q.b].min[q.c] * (FAST[q.c] || .9);

/* 記録の月：'YYYY-MM'（日本時間。1 日 0 時に替わる） */
export const month = t => new Date(t + 9 * 3600e3).toISOString().slice(0, 7);
/* 記録を残す：全期間の表と、今月の表を 1 回の束で（どちらも自分のいちばん速いものだけ）。old（前に走った記録の送り直し）は、いつの走りか分からないので今月には入れない */
export async function put(db, q, u, now) {
  await init(db);
  const v = Number.isInteger(q.v) ? q.v : 0;
  const Q = [db.prepare('INSERT INTO rec(c,b,u,n,t,at,v) VALUES(?,?,?,?,?,?,?) ON CONFLICT(c,b,u) DO UPDATE SET n=excluded.n,t=excluded.t,at=excluded.at,v=excluded.v WHERE excluded.t<rec.t').bind(q.c, q.b, u, q.n, q.t, now, v)];
  if (!q.old) Q.push(db.prepare('INSERT INTO recm(m,c,b,u,n,t,at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(m,c,b,u) DO UPDATE SET n=excluded.n,t=excluded.t,at=excluded.at WHERE excluded.t<recm.t').bind(month(now), q.c, q.b, u, q.n, q.t, now));
  tally(await db.batch(Q));
}
/* 月間トロフィー（2027 年 1 月分から）：区間ごとに、全車種をまとめて 1〜3 位の 3 人だけ。並べ方は「その車種の限界のタイム（limits.js の min。車種の性能と道の形から計算した物）に、どれだけ近いか」＝ タイム ÷ min の小さい順。
   車種の速さの差が消えるので、いちばん速い車種だけが勝つことも、乗る人の少ない車種なら必ず取れることもない。車種を増やしても、トロフィーは増えない。
   その月の登録が 5 人（CUPN）に満たない区間では、渡さない */
export const CUP = ['lap', 's1', 's2', 's3', 's4', 's5', 'fuji', 'suzuka', 'har_dn', 'har_dna', 'har_dnb', 'oku_up', 'oku_upa', 'oku_upb'];
const CUP0 = '2027-01', CUPN = 5, cupT = () => JSON.stringify(CUP.flatMap(c => BIKES.map(b => [c, b, LIM.bikes[b].min[c]])));
const CUPQ = `INSERT OR IGNORE INTO win(m,c,b,r,u,n,t,k) WITH l AS (SELECT json_extract(value,'$[0]') AS c,json_extract(value,'$[1]') AS b,json_extract(value,'$[2]') AS x FROM json_each(?2)),
a AS (SELECT q.c,q.b,q.u,q.n,q.t,q.at,q.t*1.0/l.x AS s,ROW_NUMBER() OVER (PARTITION BY q.c,q.u ORDER BY q.t*1.0/l.x,q.at,q.b) AS o FROM recm AS q JOIN l ON l.c=q.c AND l.b=q.b WHERE q.m=?1),
z AS (SELECT c,b,u,n,t,ROW_NUMBER() OVER (PARTITION BY c ORDER BY s,at,u) AS r,COUNT(*) OVER (PARTITION BY c) AS k FROM a WHERE o=1) SELECT ?1,c,b,r,u,n,t,k FROM z WHERE r<=3 AND k>=${CUPN}`;
/* 月間の順位の確定。月が替わって 5 分たってから（締め切りぎりぎりの登録が書き終わるのを待つ）、終わった月の 1〜3 位を win に写す。1 か月に 1 回だけで、写しずみの印は meta の 'win:月'。並べ方は、表（board）と同じ「タイム、出した時刻」の順 */
const before = (m, n) => { const [y, q] = m.split('-').map(Number); return new Date(Date.UTC(y, q - 1 - n, 1)).toISOString().slice(0, 7); };
let WIN = '';
export async function settle(db, now) {
  const M = month(now - 300e3); if (WIN === M) return; await init(db);
  const P = [1, 2, 3].map(n => before(M, n)), G = new Set((await db.prepare('SELECT k FROM meta WHERE k IN (?,?,?)').bind(...P.map(m => 'win:' + m)).all()).results.map(r => r.k));
  for (const m of P) if (!G.has('win:' + m)) tally(await db.batch([
    m >= CUP0 ? db.prepare(CUPQ).bind(m, cupT()) : db.prepare('INSERT OR IGNORE INTO win(m,c,b,r,u,n,t,k) SELECT m,c,b,r,u,n,t,k FROM (SELECT m,c,b,u,n,t,ROW_NUMBER() OVER (PARTITION BY c,b ORDER BY t,at,u) AS r,COUNT(*) OVER (PARTITION BY c,b) AS k FROM recm WHERE m=?) WHERE r<=3').bind(m),
    db.prepare('INSERT OR IGNORE INTO meta(k,v) VALUES(?,?)').bind('win:' + m, String(now)),
  ]));
  WIN = M;
}
/* その人が取った、確定した月間の順位。コース（区間）ごとに、いちばん良い順位を 1 つだけ（同じ順位なら、はじめて取った月）：[コース, 順位, 月, 車種, その月の人数, タイム] */
export async function wins(db, u, now) {
  await settle(db, now); const o = {};
  for (const q of (await db.prepare('SELECT m,c,b,r,k,t FROM win WHERE u=? ORDER BY r,m,k DESC LIMIT 500').bind(u).all()).results) if (!o[q.c]) o[q.c] = [q.c, q.r, q.m, q.b, q.k, q.t];
  return Object.values(o);
}
/* 13 か月より古い月を、少しずつ消す（登録のついでに、まれに呼ぶ） */
export async function sweep(db, now) {
  try { const d = new Date(now + 9 * 3600e3), m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 13, 1)).toISOString().slice(0, 7);
    await db.prepare('DELETE FROM recm WHERE (m,c,b,u) IN (SELECT m,c,b,u FROM recm WHERE m<? LIMIT 200)').bind(m).run(); } catch (e) { }
}
/* どの表を見るか：per が 'm' なら今月、ほかは全期間。k は、条件 w の初めに入る値 */
const src = per => per === 'm' ? { t: 'recm', w: 'm=? AND c=?', k: [month(Date.now())] } : { t: 'rec', w: 'c=?', k: [] };

/* 全車種の表：1 人 1 行。その人のいちばん速い記録と、そのときの車種（同じタイムなら、先に出したほうが上） */
const ALL = (s, x = 't') => `WITH p AS (SELECT u,b,n,t,at,${x} AS x,ROW_NUMBER() OVER (PARTITION BY u ORDER BY ${x},at,b) AS k FROM ${s.t} WHERE ${s.w}),
q AS (SELECT u,b,n,t,x,ROW_NUMBER() OVER (ORDER BY x,at,u) AS r,COUNT(*) OVER () AS m FROM p WHERE k=1) `;
/* 今月の全車種の表だけは、月間トロフィーと同じ並べ方（車種の限界にどれだけ近いか）。行の終わりに、限界のタイム ÷ タイム（1/1000。1000 で限界と同じ）を足す */
const cupX = c => 't*1.0/CASE b ' + BIKES.map(b => `WHEN '${b}' THEN ${LIM.bikes[b].min[c]}`).join(' ') + ' END', cupP = (c, b, t) => Math.round(1000 * LIM.bikes[b].min[c] / t);

/* 表：全体の人数、上位 10 人、自分と前後 3 人ずつ。行は [順位, 名前, タイム, 自分か, 車種]。b が 'all' なら全車種。per が 'm' なら今月だけで、返事に月（mo）が付く */
export async function board(db, c, b, u, per) {
  await init(db); const s = src(per), W = `FROM ${s.t} WHERE ${s.w} AND b=?`, K = [...s.k, c, b], mo = s.k.length ? { mo: s.k[0] } : {};
  if (b === 'all') {
    const cx = per === 'm' && CUP.includes(c), Q = (await db.prepare(ALL(s, cx ? cupX(c) : 't') + 'SELECT r,n,t,u,b,m FROM q WHERE r<=10 OR abs(r-(SELECT r FROM q WHERE u=?))<=3 ORDER BY r').bind(...s.k, c, u || '-').all()).results, m = Q.find(q => q.u === u);
    return { n: Q.length ? Q[0].m : 0, me: m ? { r: m.r, t: m.t, n: nameShow(m.n), b: m.b } : null, rows: Q.map(q => [q.r, nameShow(q.n), q.t, q.u === u ? 1 : 0, q.b, ...(cx ? [cupP(c, q.b, q.t)] : [])]), ...mo };
  }
  const R = await db.batch([
    db.prepare('SELECT COUNT(*) AS n ' + W).bind(...K),
    db.prepare('SELECT u,n,t ' + W + ' ORDER BY t,at LIMIT 10').bind(...K),
    db.prepare('SELECT n,t,at ' + W + ' AND u=?').bind(...K, u || '-'),
  ]);
  const n = R[0].results[0].n, rows = R[1].results.map((q, i) => [i + 1, nameShow(q.n), q.t, q.u === u ? 1 : 0, b]);
  let me = null; const m = R[2].results[0];
  if (m) {
    const Q = await db.batch([
      db.prepare('SELECT COUNT(*) AS r ' + W + ' AND (t<? OR (t=? AND at<?))').bind(...K, m.t, m.t, m.at),
      db.prepare('SELECT n,t ' + W + ' AND (t<? OR (t=? AND at<?)) ORDER BY t DESC, at DESC LIMIT 3').bind(...K, m.t, m.t, m.at),
      db.prepare('SELECT n,t ' + W + ' AND (t>? OR (t=? AND at>?)) ORDER BY t, at LIMIT 3').bind(...K, m.t, m.t, m.at),
    ]);
    const r = Q[0].results[0].r + 1; me = { r, t: m.t, n: nameShow(m.n), b };
    const add = (k, q, z) => { if (k > 10) rows.push([k, nameShow(q.n), q.t, z, b]); };
    Q[1].results.reverse().forEach((q, i, a) => add(r - a.length + i, q, 0)); add(r, m, 1); Q[2].results.forEach((q, i) => add(r + 1 + i, q, 0));
  }
  return { n, me, rows, ...mo };
}

/* 走行中の順位表用：速い順に最大 400 人の [名前, タイム, 自分か, 車種] だけ */
export async function full(db, c, b, u, per) {
  await init(db); const s = src(per), W = `FROM ${s.t} WHERE ${s.w} AND b=?`, K = [...s.k, c, b];
  if (b === 'all') {
    const Q = (await db.prepare(ALL(s) + 'SELECT n,t,u,b,m FROM q WHERE r<=400 ORDER BY r').bind(...s.k, c).all()).results;
    return { n: Q.length ? Q[0].m : 0, rows: Q.map(q => [nameShow(q.n), q.t, q.u === u ? 1 : 0, q.b]) };
  }
  const R = await db.batch([
    db.prepare('SELECT COUNT(*) AS n ' + W).bind(...K),
    db.prepare('SELECT u,n,t ' + W + ' ORDER BY t,at LIMIT 400').bind(...K),
  ]);
  return { n: R[0].results[0].n, rows: R[1].results.map(q => [nameShow(q.n), q.t, q.u === u ? 1 : 0, b]) };
}

/* 続けて大量に送ってくる相手を止める（番地は保存しない。動いている間だけの覚え） */
const HIT = new Map();
export function busy(req, max) {
  const ip = req.headers.get('cf-connecting-ip') || '-', now = Date.now(), k = ip + max; let h = HIT.get(k);
  if (!h || now - h.t > 60000) { h = { t: now, n: 0 }; HIT.set(k, h); if (HIT.size > 5000) HIT.clear(); }
  return ++h.n > max;
}
export async function body(req) {
  const o = req.headers.get('origin'); if (o && new URL(o).host !== new URL(req.url).host) return null;
  const s = await req.text(); if (s.length > 12000) return null;
  try { const q = JSON.parse(s); return q && typeof q === 'object' ? q : null; } catch (e) { return null; }
}

/* 利用の集計（日付は日本時間）。k＝'open' 開いた、'run' 走り出した、'fin' 完走して登録した */
export const day = t => new Date(t + 9 * 3600e3).toISOString().slice(0, 10);
/* 日本時間の 1 時間ごとの通し番号 */
export const hour = t => Math.floor((t + 9 * 3600e3) / 3600e3);
/* あとから足した列：act.ra＝その日、最後に走り出した時刻、hst.w＝書いた行数。無ければ足す（いまある値はそのまま） */
let COLS = false;
export async function cols(db) {
  if (COLS) return; await init(db); const T = [['act', 'ra', 'INTEGER'], ['hst', 'w', 'INTEGER NOT NULL DEFAULT 0']], ok = async q => { try { await db.prepare('SELECT ' + q[1] + ' FROM ' + q[0] + ' LIMIT 1').first(); return true; } catch (e) { return false; } };
  for (const q of T) if (!await ok(q)) { try { await db.prepare('ALTER TABLE ' + q[0] + ' ADD COLUMN ' + q[1] + ' ' + q[2]).run(); } catch (e) { } if (!await ok(q)) return; }
  COLS = true;
}

/* 書き込みの見張り。D1 の無料枠は 1 日 10 万行（0:00 UTC＝9:00 JST に戻る）。こえるとランキングの登録まで止まるので、CAP をこえたら利用の集計（log）だけを止める。
   行数は D1 の返事の meta.rows_written を足し、次に hst を書くときに同じ行の w へ載せる（そのための書き込みは増えない）。載せる前に終わった分のために、回数からの下限（走り 3・人 2）と大きいほうを取る。
   w が 0 の時間は、行数を数える前の作りで書いた分とみて、その作りの実測（走り 4・人 5）で見積もる */
export const CAP = 80000, LIMIT = 100000;
let PEND = 0, BUD = null;
export const tally = R => { for (const r of R) PEND += (r && r.meta && r.meta.rows_written) || 0; return R; };
export async function wrote(db, now) {
  await cols(db); const r = await db.prepare('SELECT SUM(CASE WHEN w>0 THEN max(w,3*r+2*u) ELSE 4*r+5*u END) AS n FROM hst WHERE h>=?').bind(hour(Math.floor(now / 864e5) * 864e5)).first(); return (r && r.n) || 0;
}
/* 集計を止めるか。読むのは、動いている 1 つごとに 5 分に 1 回だけ。止めたら、その日の印（stop:日付（UTC）＝止めた時刻）を 1 回だけ残す */
async function over(db, now) {
  const d = Math.floor(now / 864e5);
  if (!BUD || BUD.d !== d || now - BUD.t > 300e3) { const o = BUD && BUD.d === d ? BUD : { n: 0, k: 0 }; BUD = { d, t: now, n: o.n, k: o.k }; const B = BUD; B.n = await wrote(db, now); }
  if (BUD.n < CAP) return false;
  if (!BUD.k) { BUD.k = 1; await db.prepare('INSERT OR IGNORE INTO meta(k,v) VALUES(?,?)').bind('stop:' + new Date(now).toISOString().slice(0, 10), String(now)).run(); }
  return true;
}
/* 1 回に書く行：開いた＝1（その時間の 2 回目から）・2（その時間のはじめて）・3（はじめての人）、走り出した＝3、完走＝1 */
/* GA4 をつないで、1 度でも値が取れたら（meta の gaon＝その日）、その次の日からは、自前の利用の記録を書かない（つないだ日は、日の終わりまで自前で数えきる）（D1 の書き込みの枠はランキングだけに使う）。10 分ごとに見直す */
let GON = { t: 0, v: 0 };
async function gaon(db) { const n = Date.now(); if (n - GON.t > 6e5) { const m = await db.prepare("SELECT v FROM meta WHERE k='gaon'").first(); GON = { t: n, v: m && m.v < day(n) ? 1 : 0 }; } return GON.v; }
export async function log(db, u, k, c, b) {
  let w = 0, ih = -1;
  try {
    if (await gaon(db)) return;
    await cols(db); const now = Date.now(), d = day(now), Q = []; if (await over(db, now)) return;
    if (k === 'fin') Q.push(db.prepare('UPDATE run SET f=f+1 WHERE d=? AND c=? AND b=?').bind(d, c, b));
    else {
      const p = k === 'run' ? 1 : 0, hs = Math.floor(now / 36e5) * 36e5; w = PEND; PEND = 0; ih = 0;
      // その時間にもう数えたか＝act の最後の時刻がこの時間の中か。act を書きかえる前に見る。開いただけで、もう数えていれば書かない（ra が空の行は、ra を足す前の分）
      Q.push(db.prepare('INSERT INTO hst(h,u,p,r,w) SELECT ?1,q.a,q.b,?2,?3 FROM (SELECT NOT EXISTS(SELECT 1 FROM act WHERE d=?4 AND u=?5 AND at>=?6) AS a, ?2 AND NOT EXISTS(SELECT 1 FROM act WHERE d=?4 AND u=?5 AND (ra>=?6 OR ra IS NULL AND r>0 AND at>=?6)) AS b) AS q WHERE q.a OR ?2 ON CONFLICT(h) DO UPDATE SET u=u+excluded.u,p=p+excluded.p,r=r+excluded.r,w=w+excluded.w').bind(hour(now), p, w, d, u, hs));
      Q.push(db.prepare('INSERT OR IGNORE INTO usr(u,d) VALUES(?,?)').bind(u, d));
      Q.push(db.prepare('INSERT INTO act(d,u,o,r,at,ra) VALUES(?,?,?,?,?,?) ON CONFLICT(d,u) DO UPDATE SET o=o+excluded.o,r=r+excluded.r,at=excluded.at,ra=COALESCE(excluded.ra,ra,CASE WHEN r>0 THEN at END)').bind(d, u, 1 - p, p, now, p ? now : null));
      if (p) Q.push(db.prepare('INSERT INTO run(d,c,b,n) VALUES(?,?,?,1) ON CONFLICT(d,c,b) DO UPDATE SET n=n+1').bind(d, c, b));
      if (Math.random() < .01) Q.push(db.prepare('DELETE FROM hst WHERE h<?').bind(hour(now) - 90 * 24));
    }
    const R = tally(await db.batch(Q)); if (ih === 0 && !(R[0].meta && R[0].meta.rows_written)) PEND += w;
  } catch (e) { if (ih === 0) PEND += w; }
}
