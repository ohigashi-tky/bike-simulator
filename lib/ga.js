// Google Analytics Data API（読み取りだけ）。アクセス分析（/stats）の数。GA4 をつないだら、このページの数は全部ここから
// Secret：GA_SA_JSON（サービスアカウントの鍵の JSON をそのまま）と GA_PROPERTY_ID（数字）。どちらかが無ければ「つないでいない」（off）
// 取った値は D1 の gac に置き、決めた間隔（life）より新しければ Google へは聞かない。しくじったら、2 分・5 分・15 分・60 分と間をあけて聞き直し、そのあいだは最後に取れた値を「古い」の印つきで返す。Google の返事の文は k＝'gerr' に残す（最近の 20 件）
import { init, day } from './rank.js';
/* GA4 で数え始めた日（日本時間）。これより前の日は GA4 には無い */
export const SINCE = '2026-12-27';
const enc = new TextEncoder(), b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const conf = env => { try { const p = String(env.GA_PROPERTY_ID || '').trim(), s = JSON.parse(env.GA_SA_JSON || 'null'); return /^\d{5,15}$/.test(p) && s && s.client_email && s.private_key ? { p, s } : null; } catch (e) { return null; } };

/* 控えの表：at 取れた時刻、v 値、e この時刻までは聞き直さない、m その理由。k＝'hold' は GA4 全体の休みで、at は続けてしくじった回数 */
let TAB = false;
export async function tab(db) { if (TAB) return; await init(db); await db.prepare('CREATE TABLE IF NOT EXISTS gac(k TEXT PRIMARY KEY, at INTEGER NOT NULL DEFAULT 0, v TEXT, e INTEGER NOT NULL DEFAULT 0, m TEXT) WITHOUT ROWID').run(); TAB = true; }
export const keepV = async (db, k, at, v) => { try { await db.prepare('INSERT INTO gac(k,at,v,e,m) VALUES(?,?,?,0,NULL) ON CONFLICT(k) DO UPDATE SET at=excluded.at,v=excluded.v,e=0,m=NULL').bind(k, at, JSON.stringify(v)).run(); } catch (e) { console.error('gac', e && e.message); } };
const held = async (db, n, t, m) => { try { await db.prepare("INSERT INTO gac(k,at,e,m) VALUES('hold',?,?,?) ON CONFLICT(k) DO UPDATE SET at=excluded.at,e=excluded.e,m=excluded.m").bind(n, t, m).run(); } catch (e) { console.error('gac', e && e.message); } };
const gerr = async (db, now, s, x) => { try { const g = await db.prepare("SELECT v FROM gac WHERE k='gerr'").first(); await keepV(db, 'gerr', now, [[now, s, x], ...(g && g.v ? JSON.parse(g.v) : [])].slice(0, 20)); } catch (e) { console.error('gac', e && e.message); } };
const rest = async (db, k, t, m) => { try { await db.prepare('INSERT INTO gac(k,e,m) VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET e=excluded.e,m=excluded.m').bind(k, t, m).run(); } catch (e) { console.error('gac', e && e.message); } };

let TK = { t: '', x: 0, e: '' };
async function token(s) {
  const n = Math.floor(Date.now() / 1000); if (TK.t && TK.e === s.client_email && TK.x > n + 120) return TK.t;
  let j; try {
    const der = Uint8Array.from(atob(s.private_key.replace(/-----[^-]+-----|\s/g, '')), c => c.charCodeAt(0)), k = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
    const h = b64(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))) + '.' + b64(enc.encode(JSON.stringify({ iss: s.client_email, scope: 'https://www.googleapis.com/auth/analytics.readonly', aud: 'https://oauth2.googleapis.com/token', iat: n, exp: n + 3600 })));
    j = h + '.' + b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', k, enc.encode(h)));
  } catch (e) { throw new Error('auth'); }
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: j }), signal: AbortSignal.timeout(8000) }), q = await r.json().catch(() => ({}));
  if (!r.ok || !q.access_token) throw new Error(r.status >= 500 ? 'google' : 'auth');
  TK = { t: q.access_token, x: n + (q.expires_in || 3600), e: s.client_email }; return TK.t;
}
/* c.q：使ったトークンの合計（u）と、残り（d きょう・h この 1 時間） */
const quota = (c, P) => { if (!P) return; const a = P.tokensPerDay || {}, b = P.tokensPerProjectPerHour || P.tokensPerHour || {}; c.q.u += a.consumed || 0; if (a.remaining !== undefined) c.q.d = Math.min(c.q.d, a.remaining); if (b.remaining !== undefined) c.q.h = Math.min(c.q.h, b.remaining); };
async function call(c, m, o, v, re) {
  const r = await fetch('https://analyticsdata.googleapis.com/' + (v || 'v1beta') + '/properties/' + c.p + ':' + m, { method: 'POST', headers: { authorization: 'Bearer ' + await token(c.s), 'content-type': 'application/json' }, body: JSON.stringify(o), signal: AbortSignal.timeout(15000) }), q = await r.json().catch(() => ({}));
  if (!r.ok) { if (r.status === 401) TK.t = ''; console.error('ga', m, r.status, q.error && String(q.error.message).slice(0, 300));
    // 断られた（429）か、つながらない（503）ときは、少し待って 1 回だけ頼み直す
    if (!re && (r.status === 429 || r.status === 503)) { await new Promise(f => setTimeout(f, 1500)); return call(c, m, o, v, 1); }
    const t = String((q.error && q.error.message) || ''); c.x = m + ' ' + r.status + ' ' + t.slice(0, 300);
    throw new Error({ 400: 'request', 401: 'auth', 403: 'denied', 404: 'property', 429: /token/i.test(t) ? 'quota' : 'wait' }[r.status] || 'google'); }
  quota(c, q.propertyQuota); for (const x of q.reports || []) quota(c, x.propertyQuota); return q;
}
/* 5 件ずつ束ねて頼む。答えは頼んだ順 */
const many = async (c, L) => { const R = []; for (let i = 0; i < L.length; i += 5) R.push(...(await call(c, 'batchRunReports', { requests: L.slice(i, i + 5).map(x => ({ returnPropertyQuota: true, ...x })) })).reports); return R; };
/* 行を [次元…, 数…] に */
const rows = r => ((r && r.rows) || []).map(x => [...(x.dimensionValues || []).map(v => v.value), ...(x.metricValues || []).map(v => +v.value)]);
const N = L => L.map(name => ({ name })), CE = L => L.map(x => 'customEvent:' + x), inEv = (...L) => ({ filter: { fieldName: 'eventName', inListFilter: { values: L } } });
/* n：日数（−1 は昨日）か、[はじめの日, 終わりの日] */
const DR = n => Array.isArray(n) ? [{ startDate: n[0], endDate: n[1] }] : [n < 0 ? { startDate: 'yesterday', endDate: 'yesterday' } : { startDate: n > 1 ? (n - 1) + 'daysAgo' : 'today', endDate: 'today' }], rep = (dm, mt, D, x) => ({ dimensions: N(dm), metrics: N(mt), dateRanges: D, orderBys: [{ metric: { metricName: mt[0] }, desc: true }], limit: 50, ...x });
/* 流入元の分類。UTM の名前（x・youtube など）か参照元で見る。共有は、ゲームの共有ボタンから出た URL（utm_source=share） */
const SRC = [['X', /^(t\.co|x|twitter|(.+\.)?(x|twitter)\.com|com\.twitter\.android)$/i], ['共有', /^share$/i], ['YouTube', /^(youtube|youtu\.be|(.+\.)?youtube\.com|com\.google\.android\.youtube)$/i], ['Instagram', /^(ig|instagram|(.+\.)?instagram\.com)$/i], ['TikTok', /^(tiktok|(.+\.)?tiktok\.com)$/i], ['Facebook', /^(fb|facebook|(.+\.)?facebook\.com)$/i], ['LINE', /^(line|(.+\.)?line\.me|jp\.naver\.line\.android)$/i],
  ['AI', /^(chatgpt|openai|perplexity|claude|gemini|copilot|(.+\.)?(chatgpt\.com|openai\.com|perplexity\.ai|claude\.ai|grok\.com|deepseek\.com)|gemini\.google\.com|copilot\.microsoft\.com)$/i]];
const cls = (s, m) => { const x = SRC.find(q => q[1].test(s)); return x ? x[0] : m === 'ai-assistant' ? 'AI' : m === 'organic' ? '検索' : s === '(direct)' || s === '(not set)' ? '直接・不明' : '外部サイト'; };
/* 1 時間ごとの数を持っておく日数。4 週前の同じ曜日と比べるため */
export const HD = 36;
const END = ['ride_finish', 'ride_retire', 'ride_end'], add = (o, k, L) => { const a = o[k] || (o[k] = L.map(() => 0)); L.forEach((v, i) => { a[i] += v; }); }, out = o => Object.entries(o).map(([k, L]) => [k, ...L]);
const JOB = {
  // 直近 30 分の人数
  now: async c => { const q = await call(c, 'runRealtimeReport', { metrics: N(['activeUsers']), returnPropertyQuota: true }); return { n: rows(q)[0] ? rows(q)[0][0] : 0 }; },
  // 人数と回数（6〜8 件）：日ごと・1 時間ごと（7 日）・期間ごと（今日・7 日・30 日・全期間）と、その前の期間。どれも c.cut の日から後だけ（それより前は自分の表）。日ごとは [日, 人, 新規, 走った人, 回数]、1 時間ごと（HD 日）は [時, 人, 走った人, 回数, 新規]。xd・xh は日ごと・1 時間ごとの [フリーを除く走り出し, 完走, 走った秒数]（取れなくても、ほかは出す）
  base: async c => {
    const back = n => day(Date.now() - n * 864e5), from = n => back(n) > c.cut ? back(n) : c.cut, T = back(0), P = { dimensionFilter: inEv('ride_start') }, all = [{ startDate: c.cut, endDate: T }], wk = [{ startDate: from(HD), endDate: T }], K = { 1: 0, 7: 6, 30: 29, 0: 364 }, dr = Object.entries(K).map(([k, n]) => ({ startDate: from(n), endDate: T, name: 'w' + k })), pv = [7, 30].filter(k => back(k) >= c.cut).map(k => ({ startDate: from(2 * k - 1), endDate: back(k), name: 'w' + k }));
    const xr = (k, D) => rep([k, 'customEvent:mode', 'eventName'], ['eventCount', 'customEvent:duration_s'], D, { limit: 20000, dimensionFilter: inEv('ride_start', ...END) });
    const [R, X] = await Promise.all([many(c, [rep(['date'], ['activeUsers', 'newUsers'], all, { limit: 1000 }), rep(['date'], ['totalUsers', 'eventCount'], all, { limit: 1000, ...P }), rep(['dateHour'], ['activeUsers', 'newUsers'], wk, { limit: 1000 }), rep(['dateHour'], ['totalUsers', 'eventCount'], wk, { limit: 1000, ...P }), { metrics: N(['activeUsers', 'newUsers']), dateRanges: dr }, { metrics: N(['totalUsers', 'eventCount']), dateRanges: dr, ...P }, ...(pv.length ? [{ metrics: N(['activeUsers', 'newUsers']), dateRanges: pv }, { metrics: N(['totalUsers', 'eventCount']), dateRanges: pv, ...P }] : [])]), many(c, [xr('date', all), xr('dateHour', wk)]).catch(() => null)]);
    const d = {}, h = {}, dd = x => x.slice(0, 4) + '-' + x.slice(4, 6) + '-' + x.slice(6, 8), hh = x => Math.floor(Date.parse(dd(x) + 'T' + x.slice(8, 10) + ':00:00Z') / 36e5), W = (a, b) => { const o = {}, one = x => x.length === 2 ? [pv[0].name, ...x] : x; for (const [k, u, n] of rows(R[a]).map(one)) o[k.slice(1)] = { u, n, p: [0], r: 0 }; for (const [k, p, r] of rows(R[b]).map(one)) if (o[k.slice(1)]) { o[k.slice(1)].p = [p]; o[k.slice(1)].r = r; } return o; };
    for (const [k, a, n] of rows(R[0])) if (/^\d{8}$/.test(k)) d[dd(k)] = [a, n, 0, 0]; for (const [k, p, r] of rows(R[1])) if (d[dd(k)]) { d[dd(k)][2] = p; d[dd(k)][3] = r; }
    for (const [k, a, n] of rows(R[2])) if (/^\d{10}$/.test(k)) h[hh(k)] = [a, 0, 0, n]; for (const [k, p, r] of rows(R[3])) if (/^\d{10}$/.test(k)) { const o = h[hh(k)] || (h[hh(k)] = [0, 0, 0, 0]); o[1] = p; o[2] = r; }
    const xt = (i, key) => { const o = {}; for (const [k, m, e, n, s] of rows(X && X[i])) if (/^\d{8,10}$/.test(k)) { const z = m === 'free' ? 0 : n; add(o, key(k), e === 'ride_start' ? [z, 0, 0] : [0, e === 'ride_finish' ? z : 0, s || 0]); } return out(o); };
    const per = W(4, 5), prev = W(6, 7), z = { u: 0, n: 0, p: [0], r: 0 }; for (const k in K) per[k] = per[k] || z;
    return { today: T, per, prev, days: Object.keys(d).sort().map(k => [k, ...d[k]]), hours: Object.keys(h).map(Number).sort((a, b) => a - b).map(k => [k, ...h[k]]), xd: xt(0, dd), xh: xt(1, hh).map(x => [+x[0], ...x.slice(1)]) }; },
  // 再訪：はじめて来た日ごとに、[日, 人数, 翌日, 7 日後]（最近の 12 日。その日が終わっていなければ null）。yb は、昨日の新規 [人数, 今日も来た人]
  coh: async c => {
    const t = day(Date.now()), L = []; for (let i = 1; i <= 12; i++) { const d = day(Date.now() - i * 864e5); if (d >= SINCE) L.push(d); } if (!L.length) return { c: [], yb: null };
    const q = await call(c, 'runReport', { dimensions: N(['cohort', 'cohortNthDay']), metrics: N(['cohortActiveUsers', 'cohortTotalUsers']), returnPropertyQuota: true, limit: 500, cohortSpec: { cohorts: L.map(d => ({ name: d, dimension: 'firstSessionDate', dateRange: { startDate: d, endDate: d } })), cohortsRange: { granularity: 'DAILY', startOffset: 0, endOffset: 7 } } });
    const o = Object.fromEntries(L.map(d => [d, [d, 0, null, null]])), age = d => Math.round((Date.parse(t) - Date.parse(d)) / 864e5), yb = [0, 0];
    for (const d of L) { if (age(d) > 1) o[d][2] = 0; if (age(d) > 7) o[d][3] = 0; }
    for (const [d, n, a, T] of rows(q)) { const x = o[d]; if (!x) continue; if (T > x[1]) x[1] = T; if (+n === 1 && x[2] !== null) x[2] = a; if (+n === 1 && age(d) === 1) yb[1] = a; if (+n === 7 && x[3] !== null) x[3] = a; }
    yb[0] = o[L[0]][1]; return { c: L.map(d => o[d]).filter(x => x[1]), yb: age(L[0]) === 1 && yb[0] ? yb : null }; },
  // 流入（10 件）：どこから来たかは訪問（セッション）の回数と、そのうち走った訪問。国・端末などは人数。all は期間の [実人数, 新規]
  flow: async (c, n) => {
    const D = DR(n), U = ['activeUsers', 'sessions'], no = ['(direct)', '(organic)', '(referral)', '(not set)', '(ai-assistant)'];
    const R = await many(c, [rep(['sessionSource', 'sessionMedium'], ['sessions'], D, { limit: 200 }), rep(['sessionCampaignName', 'sessionSource', 'sessionMedium'], ['sessions'], D, { limit: 30, dimensionFilter: { notExpression: { filter: { fieldName: 'sessionCampaignName', inListFilter: { values: no } } } } }), rep(['date', 'sessionSource', 'sessionMedium'], ['sessions'], D, { limit: 5000 }), rep(['countryId'], U, D), rep(['region'], U, D, { dimensionFilter: { filter: { fieldName: 'countryId', stringFilter: { value: 'JP' } } } }), rep(['deviceCategory'], U, D), rep(['operatingSystem'], U, D), rep(['browser'], U, D), rep(['sessionSource', 'sessionMedium'], ['sessions'], D, { limit: 200, dimensionFilter: inEv('ride_start') }), { metrics: N(['activeUsers', 'newUsers']), dateRanges: D }]);
    const src = {}, days = {}; for (const [s, m, x] of rows(R[0])) add(src, cls(s, m), [x, 0]); for (const [s, m, x] of rows(R[8])) add(src, cls(s, m), [0, x]); for (const [d, s, m, x] of rows(R[2])) add(days, d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6) + '|' + cls(s, m), [x]);
    return { cl: out(src), src: rows(R[0]).slice(0, 40), cmp: rows(R[1]), days: out(days).map(([k, x]) => [...k.split('|'), x]), cc: rows(R[3]), rg: rows(R[4]), dv: rows(R[5]), os: rows(R[6]), br: rows(R[7]), all: rows(R[9])[0] || [0, 0] }; },
  // プレイ（7 件＋進み方 1 件）。回数は足せるので 1 件で取り、人数は切り口ごとに取る
  play: async (c, n) => {
    const D = DR(n), who = k => rep(CE([k]), ['totalUsers'], D, { dimensionFilter: inEv('ride_start') });
    const R = await many(c, [rep([...CE(['course_id', 'section_id', 'bike_id', 'mode']), 'eventName'], ['eventCount'], D, { limit: 3000, dimensionFilter: inEv('ride_start', 'ride_finish', 'ride_retry') }), who('course_id'), who('section_id'), who('bike_id'), who('mode'), rep(['eventName'], ['eventCount', 'totalUsers', 'customEvent:duration_s'], D, { dimensionFilter: inEv('ride_start', 'ranking_submit', ...END) }), rep(CE(['reason']), ['eventCount'], D, { dimensionFilter: inEv('ride_retire') })]);
    const K = { course: {}, sect: {}, bike: {}, mode: {} }, T = [0, 0, 0, 0]; // [走り出し, フリーを除く走り出し, 完走, 続けてもう 1 本]
    for (const [a, b, d, m, e, x] of rows(R[0])) { const fr = m === 'free', L = e === 'ride_start' ? [x, fr ? 0 : x, 0, 0] : e === 'ride_retry' ? [0, 0, 0, x] : [0, 0, fr ? 0 : x, 0]; L.forEach((v, i) => { T[i] += v; }); add(K.course, a, L); add(K.sect, b, L); add(K.bike, d, L); add(K.mode, m, L); }
    const o = {}; ['course', 'sect', 'bike', 'mode'].forEach((k, i) => { const P = Object.fromEntries(rows(R[i + 1])); o[k] = out(K[k]).filter(x => x[1]).sort((a, b) => b[1] - a[1]).map(x => [x[0], x[1], P[x[0]] === undefined ? null : P[x[0]], x[2], x[3], x[4]]); });
    const E = Object.fromEntries(rows(R[5]).map(x => [x[0], x.slice(1)])), S = E.ride_start || [0, 0, 0];
    return { ...o, sum: { n: S[0], p: S[1], rn: T[1], f: T[2], re: T[3], rk: (E.ranking_submit || [0, 0])[1], s: END.reduce((a, k) => a + (E[k] ? E[k][2] : 0), 0) }, why: rows(R[6]), fun: await steps(c, D) }; },
  // DAU・WAU・MAU（1 日・7 日・28 日の実人数）：日ごとに [日, DAU, WAU, MAU]
  act: async (c, n) => ({ d: rows((await many(c, [rep(['date'], ['active1DayUsers', 'active7DayUsers', 'active28DayUsers'], DR(n), { limit: 1000 })]))[0]).filter(x => /^\d{8}$/.test(x[0])).map(([k, ...v]) => [k.slice(0, 4) + '-' + k.slice(4, 6) + '-' + k.slice(6), ...v]).sort((a, b) => a[0] < b[0] ? -1 : 1) }),
  // 品質（2 件）。1 回ごとの fps は GA4 では切り口にできないので、分布は「OS・ブラウザ・画面・画質・設定・版」の組ごとの平均で数える
  qual: async (c, n) => {
    const D = DR(n), R = await many(c, [rep([...CE(['err_type', 'err_at', 'game_version']), 'operatingSystem', 'browser'], ['eventCount'], D, { limit: 1000, dimensionFilter: inEv('game_error'), metricAggregations: ['TOTAL'] }), rep(['operatingSystem', 'browser', 'screenResolution', ...CE(['gfx', 'fps_set', 'game_version'])], ['countCustomEvent:fps_avg', 'customEvent:fps_avg', 'customEvent:fps_low_pct'], D, { limit: 5000, dimensionFilter: inEv(...END) })]);
    const g = [0, 0, 0, 0, 0, 0], dev = {}, ver = {}, set = {}, ed = {}, ev = {}, er = {}, T = [0, 0, 0];
    for (const [o, w, , , f, v, x, a, l] of rows(R[1])) { if (!(x > 0)) continue; const m = a / x, L = [x, a, l]; g[m < 20 ? 0 : m < 25 ? 1 : m < 29 ? 2 : m < 32 ? 3 : m < 51 ? 4 : 5] += x; L.forEach((q, i) => { T[i] += q; }); add(dev, o + ' / ' + w, L); add(ver, v, L); add(set, f, L); }
    for (const [t, a, v, o, w, x] of rows(R[0])) { const k = t + '@' + a, d = o + ' / ' + w, e = er[k] || (er[k] = { n: 0, v: {}, d: {} }); e.n += x; e.v[v] = (e.v[v] || 0) + x; e.d[d] = (e.d[d] || 0) + x; add(ed, d, [x]); add(ev, v, [x]); }
    const tt = R[0].totals && R[0].totals[0] && R[0].totals[0].metricValues, big = (L, m) => L.sort((a, b) => b[1] - a[1]).slice(0, m);
    return { g, T, dev: big(out(dev), 14), ver: out(ver).sort((a, b) => b[0] - a[0]).slice(0, 8), set: out(set).sort((a, b) => a[0] - b[0]), ed: Object.fromEntries(out(ed)), ev: Object.fromEntries(out(ev)), en: tt ? +tt[0].value : out(ed).reduce((a, x) => a + x[1], 0), err: Object.entries(er).sort((a, b) => b[1].n - a[1].n).slice(0, 15).map(([k, e]) => [k, e.n, Object.keys(e.v), Object.entries(e.d).sort((a, b) => b[1] - a[1])[0][0]]) }; },
};
/* 進み方：はじめて開いた人が、走った → 完走した → もう一度走った、と順に進んだ人数。公式の版が v1alpha（形が変わることがある）なので、取れなくてもほかは出す */
const STEP = [['open', 'game_start', 1], ['ride', 'ride_start'], ['finish', 'ride_finish'], ['again', 'ride_retry']];
async function steps(c, D) {
  try {
    const q = await call(c, 'runFunnelReport', { dateRanges: D, returnPropertyQuota: false, funnel: { isOpenFunnel: false, steps: STEP.map(([name, eventName, f]) => ({ name, filterExpression: { funnelEventFilter: { eventName, ...(f ? { funnelParameterFilterExpression: { funnelParameterFilter: { eventParameterName: 'first_play', stringFilter: { matchType: 'EXACT', value: '1' } } } } : {}) } } })) } }, 'v1alpha');
    const T = q.funnelTable || {}, i = (T.dimensionHeaders || []).findIndex(h => h.name === 'funnelStepName'), j = (T.metricHeaders || []).findIndex(h => h.name === 'activeUsers'); if (i < 0 || j < 0) return null;
    const o = [0, 0, 0, 0]; for (const r of T.rows || []) { const s = r.dimensionValues[i].value, k = STEP.findIndex((x, m) => s === (m + 1) + '. ' + x[0] || s === x[0]); if (k < 0) return null; o[k] = +r.metricValues[j].value; } return o;
  } catch (e) { return null; }
}
/* 控えの長さ。枠は 1 日 20 万トークン・この口から 1 時間 1.4 万（標準のプロパティ）。3 つの画面と 4 つの期間を開きっぱなしにしても、1 日 3,000 件ほど */
const M = 60e3, life = (s, n) => s === 'now' ? M : s === 'base' ? 15 * M : s === 'coh' ? 60 * M : Array.isArray(n) ? (n[1] >= day(Date.now()) ? 15 : n[1] >= day(Date.now() - 3 * 864e5) ? 60 : 720) * M : ({ 1: 15, 7: 30, 30: 60, 365: 180 }[n] || 60) * M, LOW = { d: 20000, h: 2000 }, BACK = [2, 5, 15, 60];
export async function ga(env, s, n, cut) {
  const c0 = conf(env), J = Object.hasOwn(JOB, s) ? JOB[s] : null; if (!J) return null; if (!c0) return { off: 1 };
  const k = 'ga5:' + c0.p + ':' + s + ':' + (cut || n), db = env.DB, now = Date.now(), c = { ...c0, cut: cut || SINCE, q: { u: 0, d: 1e9, h: 1e9 } }; await tab(db);
  const L = (await db.prepare("SELECT k,at,v,e,m FROM gac WHERE k IN (?,'hold')").bind(k).all()).results, g = L.find(x => x.k === k), H = L.find(x => x.k === 'hold');
  const old = m => ({ at: g && g.v ? g.at : 0, v: g && g.v ? JSON.parse(g.v) : null, since: SINCE, ...(m ? { stale: 1, err: m } : {}) });
  if (g && g.v && now - g.at < life(s, n) && day(g.at) === day(now)) return old(); if (H && H.e > now) return old(H.m); if (g && g.e > now) return old(g.m);
  let v; try { v = await J(c, n); }
  catch (e) {
    const m = /^(auth|denied|quota|wait|request|property)$/.test(e && e.message) ? e.message : 'google'; console.error('ga', s, e && e.message); await gerr(db, now, s, c.x || String(e && e.message).slice(0, 300));
    // 直近 30 分の人数は、枠がほかと別。断られても、ほかは止めない
    if (m === 'request') await rest(db, k, now + 10 * M, m); else if (s === 'now' && /^(quota|wait|google)$/.test(m)) await rest(db, k, now + 2 * M, m);
    else { const f = H ? H.at : 0; await held(db, f + 1, now + BACK[Math.min(f, BACK.length - 1)] * M, m); }
    return old(m); }
  if (s !== 'now' && H && H.at) await held(db, 0, 0, null);
  if (c.q.u) v.tk = [c.q.u, c.q.d, c.q.h]; await keepV(db, k, now, v);
  // 期間を選んだ分の控えは増えていくので、ときどき古いものを消す
  if (Array.isArray(n) && Math.random() < .05) try { await db.prepare("DELETE FROM gac WHERE k LIKE 'ga_:%,%' AND at<?").bind(now - 3 * 864e5).run(); } catch (e) { }
  // 枠の残りが少なくなったら、1 時間休む（ほかの用で GA4 を見られなくしないため）
  if (s !== 'now' && (c.q.d < LOW.d || c.q.h < LOW.h)) await held(db, 0, now + 60 * M, 'quota');
  return { at: now, v, since: SINCE };
}
