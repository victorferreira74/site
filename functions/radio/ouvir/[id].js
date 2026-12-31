// Repassa em https as rádios do catálogo que só transmitem em http, que o navegador bloqueia.
// Só aceita o id de uma rádio do Radio Browser: não serve para abrir endereços quaisquer.
const HOSTS = ['de1.api.radio-browser.info', 'fi1.api.radio-browser.info', 'all.api.radio-browser.info'];
const no = (status, text) => new Response(text, { status, headers: { 'cache-control': 'no-store' } });

export async function onRequestGet({ request, params }) {
  const id = String(params.id);
  if (id === 'teste') return no(200, 'ok');
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return no(400, 'id invalido');
  if (request.headers.get('sec-fetch-site') === 'cross-site') return no(403, 'somente pelo app');
  const ref = request.headers.get('referer');
  if (ref) { try { if (new URL(ref).host !== new URL(request.url).host) return no(403, 'somente pelo app'); } catch { return no(403, 'somente pelo app'); } }

  let station;
  for (const h of HOSTS) {
    try {
      const r = await fetch(`https://${h}/json/stations/byuuid?uuids=${id}`, {
        headers: { 'user-agent': 'DialDoMundo/1.0' }, signal: AbortSignal.timeout(5000), cf: { cacheTtl: 3600, cacheEverything: true } });
      if (r.ok) { station = (await r.json())[0]; break; }
    } catch {}
  }
  if (!station) return no(404, 'radio nao encontrada');

  let url;
  try { url = new URL(station.url_resolved || station.url); } catch { return no(502, 'endereco invalido'); }
  if (url.protocol !== 'http:' || station.hls) return no(400, 'esta radio nao precisa de repasse');
  if (/^(localhost|\[|0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(url.hostname)) return no(400, 'endereco invalido');

  const stopper = new AbortController(), wait = setTimeout(() => stopper.abort(), 9000);
  try {
    const r = await fetch(url, { headers: { 'user-agent': 'DialDoMundo/1.0', accept: 'audio/*,*/*;q=0.5' }, signal: stopper.signal });
    clearTimeout(wait);
    const type = r.headers.get('content-type') || 'audio/mpeg';
    if (!r.ok || !/^(audio\/(?!.*mpegurl)|application\/ogg)/i.test(type)) { r.body?.cancel(); return no(502, 'fora do ar'); }
    return new Response(r.body, { headers: { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
  } catch { clearTimeout(wait); return no(502, 'fora do ar'); }
}
