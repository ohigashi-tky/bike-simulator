// アクセス分析（/stats）の数。GA4 をつないだ日の次の日（cut）から後は GA4、それより前は自分の表（viaGA で合わせる）。cut からは自前の集計（rank.js の log）は止まる。つなぐまでは全部自分の表から（stat）：
// act 日ごと・端末ごと、usr はじめて来た日、run 走った回数、hst 1 時間ごと、rec ランキング
// D1 は「読んだ行」に 1 日 500 万行の上限がある（こえるとランキングも止まる）。全部の行を読む数（heavy）は長く控え、きょうの分（light）だけを短い間隔で数え直す
import { day, hour, wrote, CAP, LIMIT } from './rank.js';
import { tab, keepV, ga, conf, HD } from './ga.js';
const D1 = 864e5, back = (now, n) => day(now - n * D1), reads = R => R.reduce((a, r) => a + ((r.meta && r.meta.rows_read) || 0), 0);
/* きょう：[人, はじめて, 回数, 1 回以上, 2 回以上, 5 回以上, 10 回以上]。nw は、うちはじめての人だけの [人, 1, 2, 5, 10 回以上] */
async function light(db, now) {
  const T = day(now), at = now - 20 * 60e3, k = [1, 2, 5, 10], c = k.map(x => `SUM(a.r>=${x}) AS p${x}, SUM(a.r>=${x} AND s.d=?1) AS n${x}`).join(', ');
  const Q = [
    db.prepare(`SELECT COUNT(*) AS u, SUM(s.d=?1) AS n, SUM(a.r) AS r, SUM(a.at>?2) AS l, SUM(s.d=?3) AS y, ${c} FROM act AS a CROSS JOIN usr AS s ON s.u=a.u WHERE a.d=?1`).bind(T, at, back(now, 1)),
    db.prepare('SELECT c,b,n FROM run WHERE d=?').bind(T),
    db.prepare('SELECT h,u,p,r FROM hst WHERE h>? ORDER BY h').bind(hour(now) - HD * 24), db.prepare("SELECT v FROM meta WHERE k='hst0'"),
    // 書き込みの上限で数えるのを止めた時刻（9:00 JST で戻る）
    db.prepare("SELECT v FROM meta WHERE k>=? AND k<'stop;' ORDER BY k").bind('stop:' + back(now, 29)),
  ];
  // 0:00〜0:20 は、きのうの行に「いま」の人が残っている
  if (day(at) !== T) Q.push(db.prepare('SELECT COUNT(*) AS n FROM act AS a WHERE a.d=?1 AND a.at>?2 AND NOT EXISTS(SELECT 1 FROM act AS b WHERE b.d=?3 AND b.u=a.u)').bind(day(at), at, T));
  const R = await db.batch(Q), g = i => R[i].results, z = v => v || 0, x = g(0)[0], wr = await wrote(db, now).catch(() => null);
  return [reads(R), { now, today: T, t: [x.u, z(x.n), z(x.r), ...k.map(q => z(x['p' + q]))], nw: [z(x.n), ...k.map(q => z(x['n' + q]))], y: z(x.y), live: z(x.l) + (R[5] ? g(5)[0].n : 0), run: g(1).map(q => [q.c, q.b, q.n]), hours: g(2).map(q => [q.h, q.u, q.p, q.r]), h1: hour(now), h0: g(3)[0] ? +g(3)[0].v : now, stop: g(4).map(q => +q.v), wr }];
}
/* 全部の行を読む数。人数（同じ人は 1 回）は、7 日・30 日・全期間・その前の 7 日・その前の 30 日 */
async function heavy(db, now, nw) {
  const T = day(now), W = { 7: ['>=', back(now, 6)], 30: ['>=', back(now, 29)], 0: null, 107: [back(now, 13), back(now, 6)], 130: [back(now, 59), back(now, 29)] }, K = Object.keys(W);
  const cond = k => { const w = W[k]; return !w ? '1' : w[0] === '>=' ? `d>='${w[1]}'` : `d>='${w[0]}' AND d<'${w[1]}'`; }; // 日付は day() が作った形だけ
  const inn = K.map(k => `SUM(CASE WHEN ${cond(k)} THEN 1 ELSE 0 END) AS e${k}, SUM(CASE WHEN ${cond(k)} THEN r ELSE 0 END) AS r${k}`).join(', '), out = K.map(k => `SUM(e${k}>0) AS u${k}, SUM(r${k}) AS s${k}, ` + [1, 2, 5, 10].map(n => `SUM(r${k}>=${n}) AS p${k}_${n}`).join(', ')).join(', ');
  const cut = `SUM(n) AS a, SUM(CASE WHEN ${cond(30)} THEN n ELSE 0 END) AS m, SUM(CASE WHEN ${cond(7)} THEN n ELSE 0 END) AS w`;
  const R = await db.batch([
    db.prepare('SELECT d, COUNT(*) AS u, SUM(r) AS r, SUM(r>0) AS p FROM act GROUP BY d ORDER BY d'), db.prepare('SELECT d, COUNT(*) AS n FROM usr GROUP BY d'),
    db.prepare(`SELECT ${out} FROM (SELECT ${inn} FROM act GROUP BY u)`),
    db.prepare(`SELECT c,b,${cut} FROM run WHERE d<? GROUP BY c,b`).bind(T),
    db.prepare('SELECT COUNT(*) AS n, COUNT(DISTINCT u) AS u FROM rec'),
  ]), g = i => R[i].results, x = g(2)[0] || {}, F = Object.fromEntries(g(1).map(q => [q.d, q.n])), z = v => v || 0;
  return [reads(R), { now, nw, days: g(0).filter(q => q.d < T).map(q => [q.d, q.u, F[q.d] || 0, q.p, q.r]), per: Object.fromEntries(K.map(k => [k, [z(x['u' + k]), z(x['s' + k]), ...[1, 2, 5, 10].map(n => z(x[`p${k}_${n}`]))]])), run: g(3).map(q => [q.c, q.b, q.w, q.m, q.a]), rec: g(4)[0] }];
}
/* 控え：読んだ行が多いほど長く持つ。日が替わったら作り直す */
async function kept(db, k, now, min, ms, f) {
  const g = await db.prepare('SELECT at,v FROM gac WHERE k=?').bind(k).first();
  if (g && g.v && now >= g.at && day(g.at) === day(now)) { const o = JSON.parse(g.v); if (now - g.at < Math.max(min, o[0] * ms)) return o[1]; }
  const o = await f(); await keepV(db, k, now, o); return o[1];
}
const P = [1, 7, 30, 0], sumBy = L => { const m = {}; for (const [k, n] of L) if (n) m[k] = (m[k] || 0) + n; return m; };
export async function stat(db) {
  await tab(db); const now = Date.now();
  return kept(db, 'st4', now, 60e3, 10, async () => {
    const [rd, L] = await light(db, now), H = await kept(db, 'st3h', now, 600e3, 25, () => heavy(db, now, L.nw)), C = await coh(db), T = L.today;
    /* 控えたあとに増えた人：きょうはじめての人は、どの期間にもまだ入っていないので、その差を足せる */
    const dn = L.nw.map((v, i) => Math.max(0, v - H.nw[i])), days = [...H.days, [T, L.t[0], L.t[1], L.t[3], L.t[2]]], inn = (k, i) => { const a = k ? back(now, k - 1) : ''; return days.reduce((s, q) => s + (q[0] >= a ? q[i] : 0), 0); };
    const per = { 1: { u: L.t[0], n: L.t[1], r: L.t[2], p: L.t.slice(3) } }; for (const k of [7, 30, 0]) { const h = H.per[k]; per[k] = { u: h[0] + dn[0], n: inn(k, 2), r: inn(k, 4), p: h.slice(2).map((v, i) => v + dn[i + 1]) }; }
    const first = days[0][0], prev = {}, Y = days.length > 1 && days[days.length - 2][0] === back(now, 1) ? days[days.length - 2] : null; if (Y) prev[1] = { u: Y[1], n: Y[2], r: Y[4], p: Y[3] };
    for (const k of [7, 30]) if (first <= back(now, 2 * k - 1)) { const h = H.per[100 + k]; prev[k] = { u: h[0], r: h[1], p: h[2] }; } // 前の期間が、まるごと記録に入っているときだけ
    const col = { 7: 0, 30: 1, 0: 2 }, runs = k => [...(k === 1 ? [] : H.run.map(q => [q[0], q[1], q[2 + col[k]]])), ...L.run], at = {};
    for (const k of P) { const r = runs(k); at[k] = { c: sumBy(r.map(q => [q[0], q[2]])), b: sumBy(r.map(q => [q[1], q[2]])) }; }
    return [rd, { now, today: T, first, live: L.live, per, prev, at, days, hours: L.hours, h1: L.h1, h0: L.h0, coh: C, yb: Y ? [Y[2], L.y] : null, rec: H.rec, wr: L.wr, cap: CAP, lim: LIMIT, stop: L.stop }];
  });
}
/* また来た割合：はじめて来た日ごとに [日, 人数, 次の日に来た人, 7 日後に来た人]。その日が終わったものだけを 1 回だけ数えて控える（まだなら null）。35 日＋7 日ぶん */
export async function coh(db, cut) {
  await tab(db); const now = Date.now(), t = cut && cut < day(now) ? cut : day(now), g = await db.prepare("SELECT v FROM gac WHERE k='coh'").first(), O = g && g.v ? JSON.parse(g.v) : {}, f = await db.prepare('SELECT MIN(d) AS d FROM act').first(), Q = [], plus = (d, k) => new Date(Date.parse(d + 'T00:00:00Z') + k * D1).toISOString().slice(0, 10);
  if (!f || !f.d) return []; const from = back(now, 97) > f.d ? back(now, 97) : f.d;
  for (let d = from; d < t; d = plus(d, 1)) { const o = O[d] || (O[d] = [null, null, null]); if (o[0] === null || o[1] === null && plus(d, 1) < t) Q.push([d, 1]); if (o[2] === null && plus(d, 7) < t) Q.push([d, 7]); }
  for (let i = 0; i < Q.length; i += 20) { const L = Q.slice(i, i + 20), R = await db.batch(L.map(([d, k]) => db.prepare('SELECT COUNT(*) AS n, SUM(EXISTS(SELECT 1 FROM act AS b WHERE b.d=?2 AND b.u=a.u)) AS x FROM act AS a CROSS JOIN usr AS s ON s.u=a.u WHERE a.d=?1 AND s.d=?1').bind(d, plus(d, k)))); L.forEach(([d, k], j) => { const x = R[j].results[0], o = O[d]; o[0] = x.n; if (plus(d, k) < t) o[k === 1 ? 1 : 2] = x.x || 0; }); }
  for (const d in O) if (d < from) delete O[d]; if (Q.length) await keepV(db, 'coh', now, O);
  return Object.entries(O).filter(x => x[0] < t && x[1][0]).sort((a, b) => a[0] < b[0] ? 1 : -1).map(([d, o]) => [d, ...o]);
}
/* つなぐ前の分（cut より前。もう変わらない）を、自分の表から：日ごと・1 時間ごと・期間ごとの [人, 走った人, 回数]。1 日 1 回だけ数える */
async function before(db, now, cut) {
  const W = { 7: [back(now, 6), cut], 30: [back(now, 29), cut], 0: ['', cut], 107: [back(now, 13), back(now, 6)], 130: [back(now, 59), back(now, 29)] }, K = Object.keys(W), c = k => `d>='${W[k][0]}' AND d<'${W[k][1]}'`;
  const inn = K.map(k => `SUM(CASE WHEN ${c(k)} THEN 1 ELSE 0 END) AS e${k}, SUM(CASE WHEN ${c(k)} THEN r ELSE 0 END) AS r${k}`).join(', '), out = K.map(k => `SUM(e${k}>0) AS u${k}, SUM(r${k}>0) AS p${k}, SUM(r${k}) AS s${k}`).join(', ');
  const R = await db.batch([db.prepare('SELECT d, COUNT(*) AS u, SUM(r) AS r, SUM(r>0) AS p FROM act WHERE d<? GROUP BY d ORDER BY d').bind(cut), db.prepare('SELECT d, COUNT(*) AS n FROM usr WHERE d<? GROUP BY d').bind(cut), db.prepare(`SELECT ${out} FROM (SELECT ${inn} FROM act WHERE d<? GROUP BY u)`).bind(cut), db.prepare('SELECT h,u,p,r FROM hst WHERE h>? AND h<? ORDER BY h').bind(hour(now) - HD * 24 - 24, Date.parse(cut + 'T00:00:00Z') / 36e5)]), x = R[2].results[0] || {}, F = Object.fromEntries(R[1].results.map(q => [q.d, q.n]));
  return [reads(R), { days: R[0].results.map(q => [q.d, q.u, F[q.d] || 0, q.p, q.r]), win: Object.fromEntries(K.map(k => [k, [x['u' + k] || 0, x['p' + k] || 0, x['s' + k] || 0]])), hours: R[3].results.map(q => [q.h, q.u, q.p, q.r]) }];
}
/* 考察の文（定期に作って控えたもの）。無ければ null */
export async function note(db) { try { const g = await db.prepare("SELECT at,v FROM gac WHERE k='note'").first(); return g && g.v ? { at: g.at, L: JSON.parse(g.v) } : null; } catch (e) { return null; } }
/* GA4 から。1 度でも値が取れたら meta の gaon にその日を残す。取れなければ null（自分の表で出す）。
   期間が cut をまたぐときの人数：前の分（同じ人は 1 回）＋ cut から後にはじめて来た人。走った人も、はじめて来た人の割合の分だけ足す */
export async function viaGA(env) {
  if (!conf(env)) return null; const db = env.DB, now = Date.now(), T = day(now); await tab(db);
  let m = await db.prepare("SELECT v FROM meta WHERE k='gaon'").first(); const n = await ga(env, 'now'); if (!m) { if (!n || !n.v) return null; await db.prepare("INSERT OR IGNORE INTO meta(k,v) VALUES('gaon',?)").bind(T).run(); m = { v: T }; }
  const cut = new Date(Date.parse(m.v + 'T00:00:00Z') + D1).toISOString().slice(0, 10), live = n && n.v && !n.stale ? n.v.n : null;
  if (T < cut) return { ...await stat(db), ga: 1, live };
  const [b, c, O, oc, rec] = await Promise.all([ga(env, 'base', 1, cut), ga(env, 'coh'), kept(db, 'st4o', now, 1e12, 0, () => before(db, now, cut)), coh(db, cut), kept(db, 'st3r', now, 600e3, 25, async () => { const r = await db.prepare('SELECT COUNT(*) AS n, COUNT(DISTINCT u) AS u FROM rec').all(); return [reads([r]), r.results[0]]; })]); if (!b.v) return null;
  const V = b.v, days = [...O.days, ...V.days], first = days.length ? days[0][0] : T, hours = [...O.hours, ...V.hours].filter(h => h[0] > hour(now) - HD * 24), sum = (a, z, i) => days.reduce((s, q) => s + (q[0] >= a && q[0] < z ? q[i] : 0), 0);
  const mix = (o, g, a, z) => { const G = g || { u: 0, n: 0, p: [0], r: 0 }, k = o && o[0]; return { u: k ? o[0] + G.n : G.u, n: sum(a, z, 2), p: [k ? o[1] + Math.round(G.u ? G.p[0] * G.n / G.u : 0) : G.p[0]], r: (k ? o[2] : 0) + G.r }; };
  const per = { 1: V.per[1] }, prev = {}, end = '9999', y = days.find(q => q[0] === back(now, 1)); if (y) prev[1] = { u: y[1], n: y[2], p: y[3], r: y[4] };
  for (const k of [7, 30, 0]) per[k] = mix(O.win[k], V.per[k], k ? back(now, k - 1) : '', end); for (const k of [7, 30]) if (first <= back(now, 2 * k - 1)) prev[k] = mix(O.win[100 + k], V.prev[k], back(now, 2 * k - 1), back(now, k - 1));
  const gc = c && c.v ? c.v : { c: [], yb: null }, own = new Map(oc.filter(q => q[2] !== null).map(q => [q[0], q])), C = [...own.values(), ...gc.c.filter(q => !own.has(q[0]))].sort((p, q) => p[0] < q[0] ? 1 : -1);
  /* gh：今日の分が何時台まで届いているか（−1 まだ） */
  const h0 = hour(now) - hour(now) % 24, gh = V.hours.reduce((m, h) => h[0] >= h0 && h[1] > 0 ? Math.max(m, h[0] - h0) : m, -1);
  return { ga: 1, mix: 1, gh, now, at0: b.at, err: b.err || '', today: T, first, live, per, prev, days, hours, xd: V.xd || [], xh: V.xh || [], h1: hour(now), h0: (hours.length ? hours[0][0] : hour(now)) * 36e5 - 324e5, coh: C, yb: gc.yb, rec, wr: null, stop: [] };
}
