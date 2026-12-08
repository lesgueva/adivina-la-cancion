// Búsqueda de canciones: iTunes (fetch → JSONP) con respaldo Deezer, caché en el móvil y reintentos.
import { MIX, PRESETS } from './themes.js';

export const MIN_SONGS = 12;
export const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const norm = s => s.toLowerCase().replace(/\(.*?\)|\[.*?\]/g, '').replace(/ - .*$/, '').replace(/[^a-z0-9áéíóúñü]/g, '');
const sleep = ms => new Promise(r => setTimeout(r, ms));

let jc = 0;
function jsonp(url) {
  return new Promise((res, rej) => {
    const cb = '__jp' + (jc++), s = document.createElement('script');
    const clean = () => { clearTimeout(t); delete window[cb]; s.remove(); };
    const t = setTimeout(() => { clean(); rej(new Error('timeout')); }, 12000);
    window[cb] = d => { clean(); res(d); };
    s.onerror = () => { clean(); rej(new Error('net')); };
    s.src = url + '&callback=' + cb;
    document.head.appendChild(s);
  });
}

let netDiag = new Set(), itunesFails = 0;
const diag = (who, e) => netDiag.add(who + ': ' + (e && e.message || e));
function pushUnique(out, seen, t) { if (!seen.has(t.key)) { seen.add(t.key); out.push(t); } }

async function itunesArtist(a) {
  const q = 'https://itunes.apple.com/search?term=' + encodeURIComponent(a) + '&media=music&entity=song&attribute=artistTerm&limit=15&country=ES';
  let d;
  try { const r = await fetch(q); if (!r.ok) throw new Error('HTTP ' + r.status); d = await r.json(); }
  catch (e) { diag('iTunes (fetch)', e); d = await jsonp(q); }
  const out = [], seen = new Set();
  for (const r of d.results || []) {
    if (!r.previewUrl) continue;
    pushUnique(out, seen, { id: 'i' + r.trackId, title: r.trackName, artist: r.artistName, src: r.previewUrl.replace(/^http:/, 'https:'), key: norm(r.trackName) });
    if (out.length >= 8) break;
  }
  return out;
}
async function deezerArtist(a) {
  const d = await jsonp('https://api.deezer.com/search?q=' + encodeURIComponent('artist:"' + a + '"') + '&limit=25&output=jsonp');
  if (d.error) throw new Error(d.error.message || d.error.type || 'error');
  const out = [], seen = new Set();
  for (const r of d.data || []) {
    if (!r.preview) continue;
    pushUnique(out, seen, { id: 'd' + r.id, title: r.title_short || r.title, artist: r.artist && r.artist.name || '', src: r.preview.replace(/^http:/, 'https:'), key: norm(r.title_short || r.title) });
    if (out.length >= 8) break;
  }
  return out;
}
async function fetchArtist(a) {
  if (itunesFails < 2) {
    try { const v = await itunesArtist(a); if (v.length) { itunesFails = 0; return v; } }
    catch (e) { itunesFails++; diag('iTunes', e); }
  }
  try { return await deezerArtist(a); }
  catch (e) { diag('Deezer', e); throw e; }
}
const cacheGet = k => { try { const c = JSON.parse(localStorage.getItem('adv1:' + k)); return c && Date.now() - c.t < 7 * 864e5 ? c.v : null; } catch (e) { return null; } };
const cacheSet = (k, v) => { try { localStorage.setItem('adv1:' + k, JSON.stringify({ t: Date.now(), v })); } catch (e) {} };
async function fetchArtistSafe(a) {
  const k = a.toLowerCase(), c = cacheGet(k); if (c) return c;
  let err;
  for (let i = 0; i < 2; i++) {
    try { const v = await fetchArtist(a); if (v.length) cacheSet(k, v); return v; }
    catch (e) { err = e; if (i < 1) await sleep(1200); }
  }
  throw err;
}

// Artistas a buscar según la temática elegida o los escritos a mano.
export function themeArtists(preset, customText) {
  const custom = (customText || '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 10);
  if (custom.length) return { list: custom, all: true };
  if (preset === MIX) {
    const union = [...new Set(Object.values(PRESETS).filter(Boolean).flat())];
    return { list: shuffle(union).slice(0, 12), all: false };
  }
  return { list: shuffle(PRESETS[preset] || []), all: false };
}

// Devuelve [{id,title,artist,src}] (sin `key`). Lanza Error con un mensaje claro si no hay canciones suficientes.
export async function loadPool(preset, customText) {
  const { list: queue, all: useAll } = themeArtists(preset, customText);
  const all = [], seen = new Set(), ids = new Set();
  let ok = 0, next = 0; netDiag = new Set(); itunesFails = 0;
  const take = n => queue.slice(next, next += n);
  const add = list => { for (const t of list) if (!seen.has(t.key) && !ids.has(t.id)) { seen.add(t.key); ids.add(t.id); all.push(t); } };
  async function run(list) {
    let idx = 0;
    await Promise.all([0, 1, 2].map(async () => {
      while (idx < list.length) { const a = list[idx++]; try { add(await fetchArtistSafe(a)); ok++; } catch (e) { /* se cuenta como fallo */ } }
    }));
  }
  await run(take(useAll ? queue.length : 6));
  while (ok > 0 && all.length < 24 && next < queue.length) await run(take(3));
  if (!ok) throw new Error('No pude cargar canciones de internet (iTunes ni Deezer). Espera un minuto y prueba otra vez, prueba con otra red (wifi o datos) o desactiva bloqueadores de contenido. Detalle técnico: ' + ([...netDiag].join(' · ') || 'sin respuesta'));
  if (all.length < MIN_SONGS) throw new Error('Solo hay ' + all.length + ' canciones y necesito al menos ' + MIN_SONGS + '. Prueba con más artistas u otra temática.');
  return all.map(({ id, title, artist, src }) => ({ id, title, artist, src }));
}
