// 世界ランキングの共通部分。個人の情報は持たない（端末が作った乱数の番号をハッシュにしたものと、3 文字の名前、タイムだけ）
import LIM from './limits.js';

/* マン島（全周と 5 区間）、サーキット、峠（向き・区間ごと） */
export const COURSES = Object.keys(LIM.len);
export const BIKES = Object.keys(LIM.bikes);
const LEN = LIM.len; // 各コースの長さ（m）

const enc = new TextEncoder();
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');

export const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
export const fail = (code, s = 400) => json({ err: code }, s);

/* 名前：大文字のアルファベット 3 文字ちょうど。よくない言葉になる並びは使えない（英語と、ローマ字読みの日本語） */
const NG = new Set(('ASS AZZ ARS FUK FUC FCK FUQ FUX FKU FKN FAG FGT FAP FAT CUM KUM JIZ JZZ SEX SXX XXX TIT TTS NIG NGR NGA NGG KKK KYS DIK DIC DCK DIX COK COC COX CNT KNT CUN KUN PUS PSY VAG PNS PEN PIS PSS SUC SUK SUX SHT SHI SHZ GAY LES HOE HOR HRE WTF STD STI SOB JAP JPS GOK GUK CHK KIK KYK WOP SPK SPC ANL ANS ANU RAP RPE RPD POO PEE NAZ NZI SSS HIV AID DIE DED KIL KLL GUN ISI TWT TRD PRN BCH BTC HTL SLT THT WHR DYK MOF MTF OMF PDO PED CLT BJS BJB GAS WAR ' +
  'SNE SIN KSO KUS BKA AHO ERO HEN UNK UNC UNT TNK TNP CNK CNP CHN MNK MNC MAN MKO OPP OPI PAI KTI KTG GKI SEI RAI YRO YRI KRS KOR DBU BUS HGE').split(/\s+/));
export const nameOk = n => typeof n === 'string' && /^[A-Z]{3}$/.test(n) && !NG.has(n);
export const NGLIST = NG;

/* 番号と名前を、サーバーの応答の Cookie にも残す（400 日）。端末の保存（localStorage）が消えても、同じ名前ですぐ続けられるように。
   Safari は、ページの側で書いた Cookie を 7 日で消すので、書くのは必ずサーバーから。読むのはページ（HttpOnly にしない） */
export function keep(res, id, n) {
  res.headers.append('set-cookie', 'ls60=' + id + '.' + (nameOk(n) ? n : '') + '; Path=/; Max-Age=34560000; SameSite=Lax; Secure'); return res;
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
    // 1 時間ごと（日本時間）：開いた人・走った人・走った回数だけを 90 日。hru は同じ時間の中の重複を除くための控えで、2 時間で消す。hst0＝記録を始めた時刻
    db.prepare('CREATE TABLE IF NOT EXISTS hst(h INTEGER PRIMARY KEY, u INTEGER NOT NULL DEFAULT 0, p INTEGER NOT NULL DEFAULT 0, r INTEGER NOT NULL DEFAULT 0)'),
    db.prepare('CREATE TABLE IF NOT EXISTS hru(h INTEGER NOT NULL, u TEXT NOT NULL, p INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(h,u)) WITHOUT ROWID'),
    db.prepare("INSERT OR IGNORE INTO meta(k,v) VALUES('hst0',?)").bind(String(Date.now())),
    // 月ごとの記録（日本時間の月。1 人 1 車種 1 行、その月のいちばん速いものだけ）。月が替われば、見る月が替わるだけで、切り替えの処理は要らない
    db.prepare('CREATE TABLE IF NOT EXISTS recm(m TEXT NOT NULL, c TEXT NOT NULL, b TEXT NOT NULL, u TEXT NOT NULL, n TEXT NOT NULL, t INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(m,c,b,u)) WITHOUT ROWID'),
    db.prepare('CREATE INDEX IF NOT EXISTS recm_t ON recm(m,c,b,t,at,n)'),
    db.prepare('CREATE INDEX IF NOT EXISTS recm_u ON recm(u)'),
    // 最初の 1 回だけ、これまでの記録の今月ぶんを写す（recm0＝写しずみの印。印があれば rec は 1 行も読まない）
    db.prepare("INSERT OR IGNORE INTO recm(m,c,b,u,n,t,at) SELECT ?1,r.c,r.b,r.u,r.n,r.t,r.at FROM (SELECT 1 FROM meta WHERE k='key' AND NOT EXISTS(SELECT 1 FROM meta WHERE k='recm0')) AS g CROSS JOIN rec AS r WHERE r.at>=?2").bind(month(Date.now()), Date.parse(month(Date.now()) + '-01T00:00:00+09:00')),
    db.prepare("INSERT OR IGNORE INTO meta(k,v) VALUES('recm0',?)").bind(month(Date.now())),
  ]);
  READY = true;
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

/* 記録の月：'YYYY-MM'（日本時間。1 日 0 時に替わる） */
export const month = t => new Date(t + 9 * 3600e3).toISOString().slice(0, 7);
/* 記録を残す：全期間の表と、今月の表を 1 回の束で（どちらも自分のいちばん速いものだけ）。old（前に走った記録の送り直し）は、いつの走りか分からないので今月には入れない */
export async function put(db, q, u, now) {
  await init(db);
  const v = Number.isInteger(q.v) ? q.v : 0;
  const Q = [db.prepare('INSERT INTO rec(c,b,u,n,t,at,v) VALUES(?,?,?,?,?,?,?) ON CONFLICT(c,b,u) DO UPDATE SET n=excluded.n,t=excluded.t,at=excluded.at,v=excluded.v WHERE excluded.t<rec.t').bind(q.c, q.b, u, q.n, q.t, now, v)];
  if (!q.old) Q.push(db.prepare('INSERT INTO recm(m,c,b,u,n,t,at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(m,c,b,u) DO UPDATE SET n=excluded.n,t=excluded.t,at=excluded.at WHERE excluded.t<recm.t').bind(month(now), q.c, q.b, u, q.n, q.t, now));
  await db.batch(Q);
}
/* 13 か月より古い月を、少しずつ消す（登録のついでに、まれに呼ぶ） */
export async function sweep(db, now) {
  try { const d = new Date(now + 9 * 3600e3), m = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 13, 1)).toISOString().slice(0, 7);
    await db.prepare('DELETE FROM recm WHERE (m,c,b,u) IN (SELECT m,c,b,u FROM recm WHERE m<? LIMIT 200)').bind(m).run(); } catch (e) { }
}
/* どの表を見るか：per が 'm' なら今月、ほかは全期間。k は、条件 w の初めに入る値 */
const src = per => per === 'm' ? { t: 'recm', w: 'm=? AND c=?', k: [month(Date.now())] } : { t: 'rec', w: 'c=?', k: [] };

/* 全車種の表：1 人 1 行。その人のいちばん速い記録と、そのときの車種（同じタイムなら、先に出したほうが上） */
const ALL = s => `WITH p AS (SELECT u,b,n,t,at,ROW_NUMBER() OVER (PARTITION BY u ORDER BY t,at,b) AS k FROM ${s.t} WHERE ${s.w}),
q AS (SELECT u,b,n,t,ROW_NUMBER() OVER (ORDER BY t,at,u) AS r,COUNT(*) OVER () AS m FROM p WHERE k=1) `;

/* 表：全体の人数、上位 10 人、自分と前後 3 人ずつ。行は [順位, 名前, タイム, 自分か, 車種]。b が 'all' なら全車種。per が 'm' なら今月だけで、返事に月（mo）が付く */
export async function board(db, c, b, u, per) {
  await init(db); const s = src(per), W = `FROM ${s.t} WHERE ${s.w} AND b=?`, K = [...s.k, c, b], mo = s.k.length ? { mo: s.k[0] } : {};
  if (b === 'all') {
    const Q = (await db.prepare(ALL(s) + 'SELECT r,n,t,u,b,m FROM q WHERE r<=10 OR abs(r-(SELECT r FROM q WHERE u=?))<=3 ORDER BY r').bind(...s.k, c, u || '-').all()).results, m = Q.find(q => q.u === u);
    return { n: Q.length ? Q[0].m : 0, me: m ? { r: m.r, t: m.t, n: m.n, b: m.b } : null, rows: Q.map(q => [q.r, q.n, q.t, q.u === u ? 1 : 0, q.b]), ...mo };
  }
  const R = await db.batch([
    db.prepare('SELECT COUNT(*) AS n ' + W).bind(...K),
    db.prepare('SELECT u,n,t ' + W + ' ORDER BY t,at LIMIT 10').bind(...K),
    db.prepare('SELECT n,t,at ' + W + ' AND u=?').bind(...K, u || '-'),
  ]);
  const n = R[0].results[0].n, rows = R[1].results.map((q, i) => [i + 1, q.n, q.t, q.u === u ? 1 : 0, b]);
  let me = null; const m = R[2].results[0];
  if (m) {
    const Q = await db.batch([
      db.prepare('SELECT COUNT(*) AS r ' + W + ' AND (t<? OR (t=? AND at<?))').bind(...K, m.t, m.t, m.at),
      db.prepare('SELECT n,t ' + W + ' AND (t<? OR (t=? AND at<?)) ORDER BY t DESC, at DESC LIMIT 3').bind(...K, m.t, m.t, m.at),
      db.prepare('SELECT n,t ' + W + ' AND (t>? OR (t=? AND at>?)) ORDER BY t, at LIMIT 3').bind(...K, m.t, m.t, m.at),
    ]);
    const r = Q[0].results[0].r + 1; me = { r, t: m.t, n: m.n, b };
    const add = (k, q, z) => { if (k > 10) rows.push([k, q.n, q.t, z, b]); };
    Q[1].results.reverse().forEach((q, i, a) => add(r - a.length + i, q, 0)); add(r, m, 1); Q[2].results.forEach((q, i) => add(r + 1 + i, q, 0));
  }
  return { n, me, rows, ...mo };
}

/* 走行中の順位表用：速い順に最大 400 人の [名前, タイム, 自分か, 車種] だけ */
export async function full(db, c, b, u, per) {
  await init(db); const s = src(per), W = `FROM ${s.t} WHERE ${s.w} AND b=?`, K = [...s.k, c, b];
  if (b === 'all') {
    const Q = (await db.prepare(ALL(s) + 'SELECT n,t,u,b,m FROM q WHERE r<=400 ORDER BY r').bind(...s.k, c).all()).results;
    return { n: Q.length ? Q[0].m : 0, rows: Q.map(q => [q.n, q.t, q.u === u ? 1 : 0, q.b]) };
  }
  const R = await db.batch([
    db.prepare('SELECT COUNT(*) AS n ' + W).bind(...K),
    db.prepare('SELECT u,n,t ' + W + ' ORDER BY t,at LIMIT 400').bind(...K),
  ]);
  return { n: R[0].results[0].n, rows: R[1].results.map(q => [q.n, q.t, q.u === u ? 1 : 0, b]) };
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
export async function log(db, u, k, c, b) {
  try {
    await init(db); const now = Date.now(), d = day(now), Q = [];
    if (k === 'fin') Q.push(db.prepare('UPDATE run SET f=f+1 WHERE d=? AND c=? AND b=?').bind(d, c, b));
    else {
      Q.push(db.prepare('INSERT OR IGNORE INTO usr(u,d) VALUES(?,?)').bind(u, d));
      Q.push(db.prepare('INSERT INTO act(d,u,o,r,at) VALUES(?,?,?,?,?) ON CONFLICT(d,u) DO UPDATE SET o=o+excluded.o,r=r+excluded.r,at=excluded.at').bind(d, u, k === 'open' ? 1 : 0, k === 'run' ? 1 : 0, now));
      if (k === 'run') Q.push(db.prepare('INSERT INTO run(d,c,b,n) VALUES(?,?,?,1) ON CONFLICT(d,c,b) DO UPDATE SET n=n+1').bind(d, c, b));
      const h = hour(now), p = k === 'run' ? 1 : 0;
      Q.push(db.prepare('INSERT INTO hst(h,u,p,r) SELECT ?1, NOT EXISTS(SELECT 1 FROM hru WHERE h=?1 AND u=?2), ?3 AND NOT EXISTS(SELECT 1 FROM hru WHERE h=?1 AND u=?2 AND p=1), ?3 WHERE 1 ON CONFLICT(h) DO UPDATE SET u=u+excluded.u,p=p+excluded.p,r=r+excluded.r').bind(h, u, p));
      Q.push(db.prepare('INSERT INTO hru(h,u,p) VALUES(?,?,?) ON CONFLICT(h,u) DO UPDATE SET p=max(p,excluded.p)').bind(h, u, p));
      Q.push(db.prepare('DELETE FROM hru WHERE h<?').bind(h - 1), db.prepare('DELETE FROM hst WHERE h<?').bind(h - 90 * 24));
    }
    await db.batch(Q);
  } catch (e) { }
}
