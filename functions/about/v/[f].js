/* 紹介ページの動画。Pages は素材を一部分だけ返せず（Range に 200 を返す）、iPhone の Safari で再生できないので、ここで切り出して返す */
export async function onRequest({ request, env }) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405 });
  const a = await env.ASSETS.fetch(new Request(request.url));
  if (a.status !== 200 || !/\.mp4$/.test(new URL(request.url).pathname)) return a;
  const h = new Headers({ 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=604800' }), r = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('Range') || ''), head = request.method === 'HEAD';
  if (a.headers.get('ETag')) h.set('ETag', a.headers.get('ETag'));
  const b = await a.arrayBuffer(), n = b.byteLength;
  if (!r || (!r[1] && !r[2])) { h.set('Content-Length', n); return new Response(head ? null : b, { headers: h }); }
  const s = r[1] ? +r[1] : Math.max(0, n - +r[2]), e = r[1] && r[2] ? Math.min(+r[2], n - 1) : n - 1;
  if (s > e || s >= n) { h.set('Content-Range', `bytes */${n}`); return new Response(null, { status: 416, headers: h }); }
  h.set('Content-Range', `bytes ${s}-${e}/${n}`); h.set('Content-Length', e - s + 1);
  return new Response(head ? null : b.slice(s, e + 1), { status: 206, headers: h });
}
