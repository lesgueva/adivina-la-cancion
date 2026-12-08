// Pruebas de extremo a extremo: varios «móviles» (navegadores independientes) contra el emulador de Firebase.
import { serve, launch, Phone, until, runner, eq } from './harness.mjs';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const { srv, url } = await serve();
const br = await launch();
const R = runner('Partidas de varios jugadores (emulador de Firebase)');
const phones = [];
const mk = async name => { const p = await new Phone(br, url, name).open(); phones.push(p); return p; };
const inGame = p => until(async () => (await p.screen()) === 'game' && (await p.page.$$('#grid .card')).length === 8, p.name + ' en juego');
const lobbyCount = (p, n) => until(async () => (await p.page.$$('#plist li:not(.empty):not(.off)')).length === n, `${n} jugadores en la sala`);
const over = (p, n) => until(async () => { const r = await p.room(); return r && r.meta.n === n && r.meta.phase === 'over'; }, `ronda ${n} terminada`);
async function start(ps, rounds = 5) {
  const [a, ...rest] = ps;
  const code = await a.create(rounds);
  for (const p of rest) await p.join(code);
  await lobbyCount(a, ps.length);
  await a.page.click('#lobbyStart');
  for (const p of ps) await inGame(p);
  return code;
}
async function next(ps, n) {            // pulsa «Siguiente» y espera la ronda n+1
  await ps[0].page.click('#next');
  for (const p of ps) await until(async () => { const r = await p.room(); return r && (n >= r.meta.rounds ? r.meta.phase === 'final' : r.meta.n === n + 1 && r.meta.phase === 'play'); }, `${p.name}: tras ronda ${n}`);
}
const scoreOf = async (p, who) => { const r = await p.room(); const u = Object.entries(r.players).find(([, x]) => x.name === who)[0]; return r.scores[u].score; };

try {
  // ---------------------------------------------------------------- 3 jugadores
  const [a, b, c] = [await mk('Ana'), await mk('Beto'), await mk('Cris')];
  let code;

  await R.t('3 jugadores: crear, unirse y empezar; el controlador es quien creó la sala', async () => {
    code = await start([a, b, c], 5);
    eq(await a.isController(), true); eq(await b.isController(), false);
    const r = await a.room(); eq(r.players[r.meta.controller].name, 'Ana');
  });

  await R.t('ronda 1: primero +1, acertar tarde 0, fallar −1; se avisa a los demás', async () => {
    await a.tapRight(); await sleep(700); await b.tapRight(); await c.tapWrong();
    await over(a, 1);
    eq([await scoreOf(a, 'Ana'), await scoreOf(a, 'Beto'), await scoreOf(a, 'Cris')], [1, 0, -1]);
    for (const p of [a, b, c]) await until(async () => (await p.score()) === (await scoreOf(a, p.name)), p.name + ' ve su puntuación');
    if (!/Primero! \+1/.test(await a.msg())) throw new Error('mensaje de Ana: ' + await a.msg());
    if (!/Ana fue antes: 0/.test(await b.msg())) throw new Error('mensaje de Beto: ' + await b.msg());
    if (!/Fallaste: −1/.test(await c.msg())) throw new Error('mensaje de Cris: ' + await c.msg());
  });

  await R.t('quien aún no ha respondido ve «⏳ ya acertó»', async () => {
    await next([a, b, c], 1);
    await a.tapRight();
    await until(async () => /Ana ya acertó/.test(await b.msg()), 'aviso a Beto');
    await b.tapWrong(); await c.tapWrong(); await over(a, 2);
    eq([await scoreOf(a, 'Ana'), await scoreOf(a, 'Beto'), await scoreOf(a, 'Cris')], [2, -1, -2]);
  });

  await R.t('combo: tres primeros seguidos → +2 en la tercera ronda', async () => {
    await next([a, b, c], 2);
    await a.tapRight(); await b.tapWrong(); await c.tapWrong(); await over(a, 3);
    eq(await scoreOf(a, 'Ana'), 4);
    await until(async () => /COMBO/.test(await a.msg()), 'mensaje de combo');
    eq((await a.room()).firsts[3].bonus, true);
    eq((await a.room()).scores && Object.values((await a.room()).scores).map(s => s.streak).sort(), [0, 0, 0]);
  });

  await R.t('un jugador que no es el controlador no puede leer las respuestas', async () => {
    const denied = await b.page.evaluate(async c => { try { await window.__adv.net.get('secrets/' + c); return false; } catch (e) { return /permission/i.test(e.message); } }, code);
    eq(denied, true);
  });

  await R.t('recarga a mitad de ronda: el jugador vuelve a la partida con sus puntos', async () => {
    await next([a, b, c], 3);
    const before = await scoreOf(a, 'Cris');
    await c.page.reload();
    await until(async () => (await c.screen()) === 'game' && (await c.page.$$('#grid .card')).length === 8, 'Cris vuelve al juego');
    eq(await c.score(), before);
    await a.tapWrong(); await b.tapWrong(); await c.tapRight(); await over(a, 4);   // gana Cris
  });

  await R.t('ronda 5 y final: clasificación ordenada y «Gana …»', async () => {
    await next([a, b, c], 4);
    await a.tapWrong(); await b.tapWrong(); await c.tapWrong(); await over(a, 5);
    await next([a, b, c], 5);
    for (const p of [a, b, c]) await until(async () => (await p.screen()) === 'final', p.name + ' ve el final');
    const rows = await a.page.$$eval('#podium li', l => l.map(x => x.textContent));
    eq(rows.length, 3); if (!/^🥇/.test(rows[0])) throw new Error('primera fila: ' + rows[0]);
    const pts = rows.map(r => +r.match(/-?\d+$/)[0]); eq(pts.slice().sort((x, y) => y - x), pts);
    if (!/¡Gana Ana!/.test(await a.page.textContent('#winner'))) throw new Error(await a.page.textContent('#winner'));
  });

  await R.t('revancha: todos a 0 y primera ronda otra vez', async () => {
    const gid0 = (await a.room()).meta.gid;
    await b.page.click('#again');
    for (const p of [a, b, c]) await inGame(p);
    const r = await a.room(); eq(r.meta.n, 1); eq(r.meta.gid, gid0 + 1); eq(Object.values(r.scores).map(s => s.score), [0, 0, 0]);
  });

  // ---------------------------------------------------------------- traspaso de control
  const [h, i, j] = [await mk('Hugo'), await mk('Iris'), await mk('Juan')];
  await R.t('traspaso: el controlador se va a mitad de ronda y otro jugador toma el control', async () => {
    await start([h, i, j], 5);
    eq(await h.isController(), true);
    await i.tapWrong();                      // Iris ya ha respondido (−1) antes de la caída
    await h.kill();                          // Hugo (controlador) pierde la conexión
    await until(async () => (await i.isController()) || (await j.isController()), 'nuevo controlador', 40000);
    eq(await i.isController(), true, 'Iris (la más antigua) debería ser la nueva controladora');
    eq(await j.isController(), false);
    const r = await i.room(); eq(r.players[r.meta.controller].name, 'Iris');
    await j.tapRight();                      // la ronda sigue: Juan acierta y el nuevo controlador lo puntúa
    await over(i, 1);
    eq([await scoreOf(i, 'Iris'), await scoreOf(i, 'Juan'), await scoreOf(i, 'Hugo')], [-1, 1, 0]);
  });

  await R.t('traspaso: el nuevo controlador sigue la partida (siguiente ronda con otra canción)', async () => {
    const before = (await i.room()).round.src;
    await j.page.click('#next');
    await until(async () => { const r = await i.room(); return r.meta.n === 2 && r.meta.phase === 'play'; }, 'ronda 2');
    if ((await i.room()).round.src === before) throw new Error('misma canción');
    await until(async () => (await j.page.$$('#grid .card')).length === 8, 'Juan ve la ronda 2');
  });

  await R.t('quien se había ido vuelve (misma identidad) y ya no es el controlador', async () => {
    await h.load('?emu');
    await until(async () => (await h.screen()) === 'game', 'Hugo vuelve a la partida', 20000);
    eq(await h.isController(), false);
    eq((await h.room()).meta.controller, (await i.room()).meta.controller);
    await h.tapWrong(); await i.tapWrong(); await j.tapWrong(); await over(i, 2);
  });

  // ---------------------------------------------------------------- 6 jugadores
  await R.t('6 jugadores entran, el 7.º es rechazado y nadie entra con la partida en marcha', async () => {
    const six = [await mk('P1'), await mk('P2'), await mk('P3'), await mk('P4'), await mk('P5'), await mk('P6')];
    const cd = await six[0].create(5);
    for (const p of six.slice(1)) await p.join(cd);
    await lobbyCount(six[0], 6);
    const p7 = await mk('P7'); await p7.join(cd);
    if (!/llena/.test(await p7.err())) throw new Error('P7: ' + (await p7.err()));
    await six[0].page.click('#lobbyStart');
    for (const p of six) await inGame(p);
    // todos responden y la ronda termina sola
    await six[0].tapRight(); await sleep(700);
    for (const p of six.slice(1, 3)) await p.tapRight();
    for (const p of six.slice(3)) await p.tapWrong();
    await over(six[0], 1);
    const sc = Object.values((await six[0].room()).scores).map(s => s.score).sort();
    eq(sc, [-1, -1, -1, 0, 0, 1]);
    const p8 = await mk('P8'); await p8.join(cd);
    if (!/empezado/.test(await p8.err())) throw new Error('P8: ' + (await p8.err()));
    // clasificación visible con 6 chips
    eq((await six[5].page.$$('#rank span')).length, 6);
  });

  // ---------------------------------------------------------------- empate
  await R.t('empate al final: «Empate entre …» y ambos con 🥇', async () => {
    const [x, y] = [await mk('Xavi'), await mk('Yara')];
    await start([x, y], 2);
    await x.tapRight(); await y.tapWrong(); await over(x, 1);          // X +1, Y −1
    await next([x, y], 1);
    await y.tapRight(); await x.tapWrong(); await over(x, 2);          // Y +1 (=0), X −1 (=0)
    await next([x, y], 2);
    for (const p of [x, y]) await until(async () => (await p.screen()) === 'final', 'final');
    if (!/Empate entre/.test(await x.page.textContent('#winner'))) throw new Error(await x.page.textContent('#winner'));
    eq((await x.page.$$eval('#podium li', l => l.map(e => e.textContent.slice(0, 2)))), ['🥇', '🥇']);
  });

  // ---------------------------------------------------------------- errores
  await R.t('código inexistente: mensaje claro', async () => {
    const z = await mk('Zoe'); await z.join('ZZZZ');
    if (!/No existe/.test(await z.err())) throw new Error(await z.err());
  });

  for (const p of phones) if (p.logs.length) console.log('  (registros de', p.name + ':', p.logs.slice(0, 3).join(' | ') + ')');
} finally {
  await br.close(); srv.close();
}
process.exit(R.done() ? 1 : 0);
