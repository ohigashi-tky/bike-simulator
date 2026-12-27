// 集計ページの、自分の表（act・usr・run・hst・rec）から出す分。読む行を減らすため、表は 1 回ずつしか通さず、答えを控えておく（D1 の無料枠は 1 日 500 万行まで）
import { init, day, hour, wrote, CAP, LIMIT } from './rank.js';
import { tab, keepV } from './ga.js';
const D1 = 864e5, back = (now, n) => day(now - n * D1);

async function count(db, now) {
  const d0 = back(now, 29), w0 = back(now, 6), p0 = back(now, 13), wr = await wrote(db, now).catch(() => null);
  const R = await db.batch([
    db.prepare('SELECT d, COUNT(*) AS u, SUM(o) AS o, SUM(r) AS r, SUM(r>0) AS p FROM act WHERE d>=? GROUP BY d ORDER BY d').bind(d0),
    db.prepare('SELECT d, COUNT(*) AS n FROM usr GROUP BY d ORDER BY d'),
    db.prepare('SELECT COUNT(*) AS n FROM act WHERE d>=? AND at>?').bind(day(now - 36e5), now - 20 * 60e3),
    db.prepare('SELECT c, b, SUM(n) AS n, SUM(f) AS f FROM run GROUP BY c, b ORDER BY c, b'),
    db.prepare('SELECT COUNT(*) AS n, COUNT(DISTINCT u) AS u FROM rec'),
    // 人数（同じ人は 1 回）：a 7 日・A そのうち走った・b その前の 7 日・c 30 日・p これまでに走った。1 人 1 行にまとめてから足す
    db.prepare('SELECT COALESCE(SUM(a),0) AS a, COALESCE(SUM(aa),0) AS aa, COALESCE(SUM(b),0) AS b, COALESCE(SUM(bb),0) AS bb, COALESCE(SUM(c),0) AS c, COALESCE(SUM(cc),0) AS cc, COALESCE(SUM(p),0) AS p, MIN(m) AS m FROM (SELECT MAX(d>=?1) AS a, MAX(d>=?1 AND r>0) AS aa, MAX(d>=?2 AND d<?1) AS b, MAX(d>=?2 AND d<?1 AND r>0) AS bb, MAX(d>=?3) AS c, MAX(d>=?3 AND r>0) AS cc, MAX(r>0) AS p, MIN(d) AS m FROM act GROUP BY u)').bind(w0, p0, d0),
    db.prepare('SELECT h,u,p,r FROM hst WHERE h>? ORDER BY h').bind(hour(now) - 168), db.prepare("SELECT v FROM meta WHERE k='hst0'"),
    // 書き込みの上限で集計を止めた時刻（9:00 JST で戻る）
    db.prepare("SELECT v FROM meta WHERE k>=? AND k<'stop;' ORDER BY k").bind('stop:' + d0),
  ]);
  const g = i => R[i].results, U = g(1), X = g(5)[0], by = (k, f) => { const m = new Map(); for (const x of g(3)) { const e = m.get(x[k]) || { [k]: x[k], n: 0, ...(f ? { f: 0 } : {}) }; e.n += x.n; if (f) e.f += x.f; m.set(x[k], e); } return [...m.values()].sort((a, b) => a[k] < b[k] ? -1 : 1); };
  const rd = R.reduce((a, r) => a + ((r.meta && r.meta.rows_read) || 0), 0);
  return [rd, { now, d0, today: day(now), days: g(0), fresh: U.filter(x => x.d >= d0), users: U.reduce((a, x) => a + x.n, 0), live: g(2)[0].n, courses: by('c', 1), bikes: by('b'), rec: g(4)[0], week: X.a, ply: X.p, pwk: X.aa, hours: g(6).map(x => [x.h, x.u, x.p, x.r]), h1: hour(now), h0: g(7)[0] ? +g(7)[0].v : now, mon: { n: X.c, p: X.cc }, pw: { n: X.b, p: X.bb }, first: X.m, wr, cap: CAP, lim: LIMIT, stop: g(8).map(x => +x.v) }];
}
/* 概要：控えは 1 分。読んだ行が多くなったら、その分だけ長く持つ（200 行につき 1 秒。6 万行で 5 分） */
export async function stat(db) {
  await tab(db); const now = Date.now(), g = await db.prepare("SELECT at,v FROM gac WHERE k='stat'").first();
  if (g && g.v && now >= g.at && day(g.at) === day(now)) { const o = JSON.parse(g.v); if (now - g.at < Math.max(60e3, o[0] * 5)) return o[1]; }
  const o = await count(db, now); await keepV(db, 'stat', now, o); return o[1];
}
/* また来た割合：はじめて来た日ごとに [日, 人数, 次の日に来た人, 7 日後に来た人]。その日が終わったものだけを 1 回だけ数えて控える（まだなら null）。35 日＋7 日ぶん */
export async function coh(db) {
  await tab(db); const now = Date.now(), t = day(now), g = await db.prepare("SELECT v FROM gac WHERE k='coh'").first(), O = g && g.v ? JSON.parse(g.v) : {}, f = await db.prepare('SELECT MIN(d) AS d FROM act').first(), Q = [], plus = (d, k) => new Date(Date.parse(d + 'T00:00:00Z') + k * D1).toISOString().slice(0, 10);
  if (!f || !f.d) return []; const from = back(now, 97) > f.d ? back(now, 97) : f.d;
  for (let d = from; d < t; d = plus(d, 1)) { const o = O[d] || (O[d] = [null, null, null]); if (o[0] === null || o[1] === null && plus(d, 1) < t) Q.push([d, 1]); if (o[2] === null && plus(d, 7) < t) Q.push([d, 7]); }
  for (let i = 0; i < Q.length; i += 20) { const L = Q.slice(i, i + 20), R = await db.batch(L.map(([d, k]) => db.prepare('SELECT COUNT(*) AS n, SUM(EXISTS(SELECT 1 FROM act AS b WHERE b.d=?2 AND b.u=a.u)) AS x FROM act AS a CROSS JOIN usr AS s ON s.u=a.u WHERE a.d=?1 AND s.d=?1').bind(d, plus(d, k)))); L.forEach(([d, k], j) => { const x = R[j].results[0], o = O[d]; o[0] = x.n; if (plus(d, k) < t) o[k === 1 ? 1 : 2] = x.x || 0; }); }
  for (const d in O) if (d < from) delete O[d]; if (Q.length) await keepV(db, 'coh', now, O);
  return Object.entries(O).filter(x => x[0] < t && x[1][0]).sort((a, b) => a[0] < b[0] ? 1 : -1).map(([d, o]) => [d, ...o]);
}
/* 概要を GA4 の値で組み直す：つないだ日（cut）から後は GA4、それより前は自前の記録。足し合わせはしない（日・時間ごとに、どちらか一方だけ） */
export async function overlay(db, q, tr, ov) {
  if (!tr || !tr.v) return tr && tr.err ? { ...q, gaErr: tr.err } : q;
  let m = await db.prepare("SELECT v FROM meta WHERE k='gaon'").first(); if (!m) { m = { v: q.today }; await db.prepare("INSERT OR IGNORE INTO meta(k,v) VALUES('gaon',?)").bind(q.today).run(); }
  const cut = m.v, T = tr.v, h0 = Math.floor(Date.parse(cut + 'T00:00:00Z') / 36e5), D = q.days.filter(x => x.d < cut), F = q.fresh.filter(x => x.d < cut), H = q.hours.filter(x => x[0] < h0);
  for (const d of Object.keys(T.d).sort()) if (d >= cut && d <= q.today) { const x = T.d[d]; D.push({ d, u: x[0], o: x[4], r: x[3], p: x[2] }); F.push({ d, n: x[1] }); }
  for (const k of Object.keys(T.h).map(Number).sort((a, b) => a - b)) if (k >= h0) H.push([k, ...T.h[k]]);
  const O = ov && ov.v || {}, W = T.w || {}, z = k => ({ n: O[k] ? O[k].a : null, p: W[k] ? W[k][0] : null, r: W[k] ? W[k][1] : null, f: O[k] ? O[k].n : null });
  return { ...q, days: D, fresh: F, hours: H, ga: { cut, at: tr.at, stale: tr.stale || 0, err: tr.err || '', d1: z('d1'), d7: z('d7'), d30: z('d30') } };
}
