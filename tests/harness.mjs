// Utilidades para las pruebas de extremo a extremo: servidor estático, iTunes simulado y varios «móviles».
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const ROOT = new URL('../public/', import.meta.url).pathname;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
// 1 s de silencio en WAV 8 kHz mono
const WAV = Buffer.from('UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=', 'base64');

export function serve() {
  return new Promise(res => {
    const srv = http.createServer((req, rsp) => {
      let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
      const f = path.join(ROOT, p);
      if (!f.startsWith(ROOT) || !fs.existsSync(f)) { rsp.writeHead(404); return rsp.end('no'); }
      rsp.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); rsp.end(fs.readFileSync(f));
    }).listen(0, '127.0.0.1', () => res({ srv, url: 'http://127.0.0.1:' + srv.address().port + '/' }));
  });
}

// iTunes simulado: 8 canciones por artista; el título incluye el id para poder saber cuál es el cartón correcto.
async function mockMusic(ctx) {
  await ctx.route('https://itunes.apple.com/**', route => {
    const term = new URL(route.request().url()).searchParams.get('term') || 'x';
    const tag = term.replace(/[^A-Za-z0-9]/g, '').slice(0, 12);
    const results = Array.from({ length: 8 }, (_, k) => ({ trackId: tag + k, trackName: 'Canción ' + tag + k, artistName: term, previewUrl: `http://audio.test/${tag}${k}.wav` }));
    route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ resultCount: results.length, results }) });
  });
  await ctx.route('https://audio.test/**', r => r.fulfill({ status: 200, contentType: 'audio/wav', headers: { 'access-control-allow-origin': '*' }, body: WAV }));
}

export async function launch() {
  return chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
}

// Un «móvil» = un contexto aparte (su propio localStorage e identidad anónima).
export class Phone {
  constructor(browser, base, name) { this.browser = browser; this.base = base; this.name = name; this.logs = []; }
  async open(query = '?emu') {
    this.ctx = await this.browser.newContext({ viewport: { width: 390, height: 780 }, serviceWorkers: 'block' });
    await mockMusic(this.ctx);
    await this.load(query);
    return this;
  }
  async load(query = '?emu') {
    this.page = await this.ctx.newPage();
    this.page.on('pageerror', e => this.logs.push('pageerror: ' + e.message));
    this.page.on('console', m => { if (m.type() === 'error') this.logs.push('console: ' + m.text()); });
    await this.page.goto(this.base + query);
    await this.page.waitForFunction(() => !document.querySelector('#start').disabled && !/Conectando/.test(document.querySelector('#err').textContent), null, { timeout: 15000 });
  }
  // Cierra la página sin cerrar el contexto (conserva localStorage e identidad), como si el móvil perdiera la app.
  async kill() { await this.page.close(); }
  async create(rounds = 5) {
    const p = this.page;
    await p.fill('#name', this.name);
    await p.evaluate(n => { const s = document.querySelector('#rounds'); if (![...s.options].some(o => o.value === String(n))) s.add(new Option(n, n)); s.value = String(n); }, rounds);   // admite rondas cortas para las pruebas
    await p.fill('#custom', 'Queen, Shakira, Mecano, Coldplay');
    await p.click('#start');
    await p.waitForSelector('#lobby.on', { timeout: 30000 });
    return (await p.textContent('#codeBig')).trim();
  }
  async join(code) {
    const p = this.page;
    await p.click('#rJoin'); await p.fill('#name', this.name); await p.fill('#codeIn', code); await p.click('#start');
    await p.waitForFunction(() => document.querySelector('#lobby.on') || /llena|empezado|existe|rechaz/.test(document.querySelector('#err').textContent), null, { timeout: 15000 });
  }
  err() { return this.page.textContent('#err'); }
  screen() { return this.page.evaluate(() => (document.querySelector('.screen.on') || {}).id); }
  room() { return this.page.evaluate(() => window.__adv.room); }
  isController() { return this.page.evaluate(() => window.__adv.isController); }
  score() { return this.page.evaluate(() => +document.querySelector('#score').textContent); }
  msg() { return this.page.textContent('#msg'); }
  // Índice del cartón correcto (por el id incluido en el título) y número de ronda.
  async cards() {
    return this.page.evaluate(() => {
      const r = window.__adv.room, id = r.round.src.match(/\/([^/]+)\.wav$/)[1];
      const titles = [...document.querySelectorAll('#grid .card .t')].map(e => e.textContent);
      return { right: titles.findIndex(t => t === 'Canción ' + id), n: r.meta.n, titles };
    });
  }
  async tap(i) { await this.page.dispatchEvent(`#grid .card:nth-child(${i + 1})`, 'pointerdown'); }
  async tapRight() { const c = await this.cards(); await this.tap(c.right); return c; }
  async tapWrong() { const c = await this.cards(); await this.tap(c.right === 0 ? 1 : 0); return c; }
  close() { return this.ctx.close(); }
}

export async function until(fn, what, ms = 15000) {
  const t0 = Date.now();
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('Tiempo agotado esperando: ' + what); await new Promise(r => setTimeout(r, 100)); }
}

export function runner(title) {
  let ok = 0, bad = 0;
  console.log('\n== ' + title + ' ==');
  return {
    async t(name, fn) { const t0 = Date.now(); try { await fn(); ok++; console.log('  ✓', name, `(${Date.now() - t0} ms)`); } catch (e) { bad++; console.log('  ✗ FAIL:', name, '\n     ', (e.message || e).toString().split('\n')[0]); } },
    done() { console.log(`\nRESULTADO e2e: ${ok} ok, ${bad} fallos`); return bad; }
  };
}
export const eq = (a, b, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} esperado ${JSON.stringify(b)}, obtenido ${JSON.stringify(a)}`); };
