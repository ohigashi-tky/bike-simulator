// 世界ランキングの共通部分。個人の情報は持たない（端末が作った乱数の番号をハッシュにしたものと、3 文字の名前、タイムだけ）
import LIM from './limits.js';

export const COURSES = ['lap', 's1', 's2', 's3', 's4', 's5'];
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
  /* はじくのは、作り物でしかありえない物だけ。計算上の限界より 2 割ほど速い所までは通す（スリップストリームやライン取りで、計算より速く走れるため） */
  if (!Number.isInteger(t) || t < B.min[c] * .82 || t > 10 * B.min[c] + 6000) return 'time';
  const n = Math.floor(L / 100);
  if (!Array.isArray(tr) || tr.length < n - 1 || tr.length > n + 3) return 'trace';
  let s = 0; const k0 = Math.round(LIM.at[c] / 100);
  const vmin = 10000 / B.vm; // 100m にかかる時間の下限（1/100 秒）
  for (let i = 0; i < tr.length; i++) {
    const d = tr[i];
    if (!Number.isInteger(d) || d < 0 || d > 60000) return 'trace';
    if (i < n - 1 && d < vmin * .78) return 'speed';
    s += d;
  }
  if (Math.abs(s - t) > 60) return 'sum';
  /* 1km ごと：その場所を、いちばん速く走ったときより速い所がないか */
  for (let i = 0; i + 10 <= Math.min(n, tr.length); i += 5) {
    let q = 0, m = 0;
    for (let j = 0; j < 10; j++) { q += tr[i + j]; m += B.seg[(k0 + i + j) % B.seg.length]; }
    if (q < m * .75) return 'seg';
  }
  return '';
}

/* 表：全体の人数、上位 10 人、自分と前後 3 人ずつ */
export async function board(db, c, b, u) {
  await init(db);
  const R = await db.batch([
    db.prepare('SELECT COUNT(*) AS n FROM rec WHERE c=? AND b=?').bind(c, b),
    db.prepare('SELECT u,n,t FROM rec WHERE c=? AND b=? ORDER BY t,at LIMIT 10').bind(c, b),
    db.prepare('SELECT n,t,at FROM rec WHERE c=? AND b=? AND u=?').bind(c, b, u || '-'),
  ]);
  const n = R[0].results[0].n, rows = R[1].results.map((q, i) => [i + 1, q.n, q.t, q.u === u ? 1 : 0]);
  let me = null; const m = R[2].results[0];
  if (m) {
    const Q = await db.batch([
      db.prepare('SELECT COUNT(*) AS r FROM rec WHERE c=? AND b=? AND (t<? OR (t=? AND at<?))').bind(c, b, m.t, m.t, m.at),
      db.prepare('SELECT n,t FROM rec WHERE c=? AND b=? AND (t<? OR (t=? AND at<?)) ORDER BY t DESC, at DESC LIMIT 3').bind(c, b, m.t, m.t, m.at),
      db.prepare('SELECT n,t FROM rec WHERE c=? AND b=? AND (t>? OR (t=? AND at>?)) ORDER BY t, at LIMIT 3').bind(c, b, m.t, m.t, m.at),
    ]);
    const r = Q[0].results[0].r + 1; me = { r, t: m.t, n: m.n };
    const add = (k, q, z) => { if (k > 10) rows.push([k, q.n, q.t, z]); };
    Q[1].results.reverse().forEach((q, i, a) => add(r - a.length + i, q, 0)); add(r, m, 1); Q[2].results.forEach((q, i) => add(r + 1 + i, q, 0));
  }
  return { n, me, rows };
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
export async function log(db, u, k, c, b) {
  try {
    await init(db); const now = Date.now(), d = day(now), Q = [];
    if (k === 'fin') Q.push(db.prepare('UPDATE run SET f=f+1 WHERE d=? AND c=? AND b=?').bind(d, c, b));
    else {
      Q.push(db.prepare('INSERT OR IGNORE INTO usr(u,d) VALUES(?,?)').bind(u, d));
      Q.push(db.prepare('INSERT INTO act(d,u,o,r,at) VALUES(?,?,?,?,?) ON CONFLICT(d,u) DO UPDATE SET o=o+excluded.o,r=r+excluded.r,at=excluded.at').bind(d, u, k === 'open' ? 1 : 0, k === 'run' ? 1 : 0, now));
      if (k === 'run') Q.push(db.prepare('INSERT INTO run(d,c,b,n) VALUES(?,?,?,1) ON CONFLICT(d,c,b) DO UPDATE SET n=n+1').bind(d, c, b));
    }
    await db.batch(Q);
  } catch (e) { }
}
