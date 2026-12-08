// Pruebas de las reglas de seguridad de Realtime Database (se ejecutan contra el emulador).
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import fs from 'node:fs';

const [host, port] = (process.env.FIREBASE_DATABASE_EMULATOR_HOST || '127.0.0.1:9000').split(':');
const env = await initializeTestEnvironment({
  projectId: 'demo-adivina',
  database: { rules: fs.readFileSync(new URL('../database.rules.json', import.meta.url), 'utf8'), host, port: +port }
});
const TS = { '.sv': 'timestamp' };
let pass = 0, fail = 0;
const check = async (name, fn) => { try { await fn(); pass++; console.log('  ✓', name); } catch (e) { fail++; console.log('  ✗ FAIL:', name, '\n     ', (e.message || e).toString().split('\n')[0]); } };
const db = uid => env.authenticatedContext(uid).database();
const anon = () => env.unauthenticatedContext().database();
let n = 0; const newCode = () => 'T' + (++n).toString().padStart(3, '0');

// Crea una sala como `owner` siguiendo el mismo orden que la app: meta → jugador → secretos.
async function mkRoom(code, owner = 'alice') {
  const d = db(owner);
  await assertSucceeds(d.ref(`rooms/${code}`).update({ 'meta/controller': owner, 'meta/phase': 'lobby', 'meta/rounds': 5, 'meta/n': 0, 'meta/gid': 1, 'meta/theme': 'x', 'meta/createdAt': TS }));
  await assertSucceeds(d.ref(`rooms/${code}`).update({ [`players/${owner}`]: { name: owner, joinedAt: TS, online: true, hb: TS, slot: 0 }, 'slots/0': owner }));
  await assertSucceeds(d.ref(`secrets/${code}`).set({ pool: [{ id: 'a', title: 't', artist: 'x', src: 'https://x/y.mp3' }], answers: { 1: 3 } }));
}
const slotOf = {}; // siguiente plaza libre por sala (la plaza 0 es del creador)
const join = (code, uid, name = uid, slot) => { slot = slot ?? (slotOf[code] = (slotOf[code] ?? 0) + 1); return db(uid).ref(`rooms/${code}`).update({ [`players/${uid}`]: { name, joinedAt: TS, online: true, hb: TS, slot }, [`slots/${slot}`]: uid }); };
const setPhase = async (code, owner, phase, nn = 1) => env.withSecurityRulesDisabled(async c => { await c.database().ref(`rooms/${code}/meta`).update({ phase, n: nn }); });

console.log('\n== Creación y lectura de salas ==');
await check('crear sala: meta con controlador = yo, y luego mi ficha', async () => { await mkRoom(newCode()); });
await check('sin identidad no se puede leer una sala', async () => { const c = newCode(); await mkRoom(c); await assertFails(anon().ref(`rooms/${c}`).get()); });
await check('un jugador autenticado con el código puede leer la sala', async () => { const c = newCode(); await mkRoom(c); await assertSucceeds(db('bob').ref(`rooms/${c}`).get()); });
await check('no se pueden listar todas las salas', async () => { await assertFails(db('bob').ref('rooms').get()); });
await check('no se puede crear una sala con un código ya ocupado (no se roba el controlador)', async () => { const c = newCode(); await mkRoom(c); await assertFails(db('mallory').ref(`rooms/${c}/meta/controller`).set('mallory')); });
await check('no se pueden añadir campos desconocidos a la sala ni a meta', async () => { const c = newCode(); await mkRoom(c); await assertFails(db('alice').ref(`rooms/${c}/hack`).set(1)); await assertFails(db('alice').ref(`rooms/${c}/meta/hack`).set(1)); });

console.log('\n== Unirse: lobby y tope de 6 jugadores ==');
await check('hasta 6 jugadores entran en el lobby y el 7.º es rechazado', async () => {
  const c = newCode(); await mkRoom(c);
  for (const u of ['b', 'c', 'd', 'e', 'f']) await assertSucceeds(join(c, u));
  await assertFails(join(c, 'g'));
});
await check('no se puede tener ficha sin ocupar una plaza, ni ocupar una plaza ajena o inexistente', async () => {
  const c = newCode(); await mkRoom(c);
  await assertFails(db('x').ref(`rooms/${c}/players/x`).set({ name: 'x', joinedAt: TS, online: true, hb: TS, slot: 1 }));                       // sin ocupar la plaza
  await assertFails(join(c, 'y', 'y', 0));                                                                                                     // plaza 0 ya es de alice
  await assertFails(join(c, 'z', 'z', 6));                                                                                                     // plaza 6 no existe
  await assertFails(db('w').ref(`rooms/${c}`).update({ 'players/w': { name: 'w', joinedAt: TS, online: true, hb: TS, slot: 2 }, 'slots/3': 'w' })); // ficha y plaza no coinciden
});
await check('una plaza ocupada no puede ser robada por otro jugador', async () => { const c = newCode(); await mkRoom(c); await join(c, 'bob'); await assertFails(db('mallory').ref(`rooms/${c}/slots/1`).set('mallory')); await assertFails(db('mallory').ref(`rooms/${c}/slots/1`).remove()); });
await check('con la partida en marcha un jugador nuevo no puede entrar', async () => { const c = newCode(); await mkRoom(c); await join(c, 'bob'); await setPhase(c, 'alice', 'play'); await assertFails(join(c, 'late')); });
await check('quien ya estaba dentro puede reconectarse con la partida en marcha', async () => { const c = newCode(); await mkRoom(c); await join(c, 'bob'); await setPhase(c, 'alice', 'play'); await assertSucceeds(db('bob').ref(`rooms/${c}/players/bob`).update({ online: true, hb: TS })); });
await check('nadie escribe la ficha de otro jugador', async () => { const c = newCode(); await mkRoom(c); await join(c, 'bob'); await assertFails(db('mallory').ref(`rooms/${c}/players/bob/name`).set('X')); await assertFails(db('mallory').ref(`rooms/${c}/players/bob`).remove()); });
await check('nombre vacío, de 15 letras o con campos extra: rechazado', async () => {
  const c = newCode(); await mkRoom(c);
  await assertFails(join(c, 'b1', '')); await assertFails(join(c, 'b2', 'x'.repeat(15)));
  await assertFails(db('b3').ref(`rooms/${c}`).update({ 'players/b3': { name: 'ok', joinedAt: TS, online: true, hb: TS, slot: 1, score: 99 }, 'slots/1': 'b3' }));
});
await check('joinedAt y hb deben ser la hora del servidor (no se falsean)', async () => {
  const c = newCode(); await mkRoom(c);
  await assertFails(db('b').ref(`rooms/${c}`).update({ 'players/b': { name: 'b', joinedAt: 1, online: true, hb: TS, slot: 1 }, 'slots/1': 'b' }));
  await assertFails(db('alice').ref(`rooms/${c}/players/alice/hb`).set(1));
});

console.log('\n== Quién puede escribir qué ==');
await check('un jugador normal no puede cambiar fase, puntos, ronda ni resultados', async () => {
  const c = newCode(); await mkRoom(c); await join(c, 'bob'); const b = db('bob');
  await assertFails(b.ref(`rooms/${c}/meta/phase`).set('final'));
  await assertFails(b.ref(`rooms/${c}/scores/bob`).set({ score: 99, streak: 0 }));
  await assertFails(b.ref(`rooms/${c}/round`).set({ n: 1, startedAt: TS, cards: [], src: 'x' }));
  await assertFails(b.ref(`rooms/${c}/result/1`).set({ first: 'bob' }));
  await assertFails(b.ref(`rooms/${c}/verdicts/1/bob`).set({ ok: true }));
  await assertFails(b.ref(`rooms/${c}/firsts/1`).set({ uid: 'bob' }));
});
await check('el controlador sí puede: fase, puntos, ronda (8 cartones), resultados', async () => {
  const c = newCode(); await mkRoom(c); await join(c, 'bob'); const a = db('alice');
  const cards = Array.from({ length: 8 }, (_, i) => ({ t: 't' + i, a: 'a' }));
  await assertSucceeds(a.ref(`rooms/${c}/scores/bob`).set({ score: 1, streak: 1 }));
  await assertSucceeds(a.ref(`rooms/${c}/round`).set({ n: 1, startedAt: TS, cards, src: 'https://x/y.mp3' }));
  await assertFails(a.ref(`rooms/${c}/round`).set({ n: 1, startedAt: TS, cards: cards.slice(0, 5), src: 'x' }));   // solo 8 cartones
  await assertSucceeds(a.ref(`rooms/${c}/meta`).update({ phase: 'play', n: 1 }));
  await assertSucceeds(a.ref(`rooms/${c}/result/1`).set({ first: 'bob', ansIdx: 3 }));
});

console.log('\n== Toques ==');
async function playing(c) { await mkRoom(c); await join(c, 'bob'); await db('alice').ref(`rooms/${c}/meta`).update({ phase: 'play', n: 1 }); }
await check('un jugador escribe su toque con la hora del servidor', async () => { const c = newCode(); await playing(c); await assertSucceeds(db('bob').ref(`rooms/${c}/picks/1/bob`).set({ i: 2, ts: TS })); });
await check('toque con hora falsa o índice fuera de rango: rechazado', async () => {
  const c = newCode(); await playing(c);
  await assertFails(db('bob').ref(`rooms/${c}/picks/1/bob`).set({ i: 2, ts: 5 }));
  await assertFails(db('bob').ref(`rooms/${c}/picks/1/bob`).set({ i: 8, ts: TS }));
  await assertFails(db('bob').ref(`rooms/${c}/picks/1/bob`).set({ i: -1, ts: TS }));
});
await check('solo un toque por ronda: no se puede cambiar de respuesta', async () => { const c = newCode(); await playing(c); await assertSucceeds(db('bob').ref(`rooms/${c}/picks/1/bob`).set({ i: 2, ts: TS })); await assertFails(db('bob').ref(`rooms/${c}/picks/1/bob`).set({ i: 5, ts: TS })); });
await check('no se puede tocar por otro jugador', async () => { const c = newCode(); await playing(c); await assertFails(db('mallory').ref(`rooms/${c}/picks/1/bob`).set({ i: 2, ts: TS })); await assertFails(db('mallory').ref(`rooms/${c}/picks/1/mallory`).set({ i: 2, ts: TS })); });
await check('no se puede tocar en una ronda que no es la actual ni fuera de fase "play"', async () => {
  const c = newCode(); await playing(c);
  await assertFails(db('bob').ref(`rooms/${c}/picks/2/bob`).set({ i: 2, ts: TS }));
  await db('alice').ref(`rooms/${c}/meta/phase`).set('over');
  await assertFails(db('bob').ref(`rooms/${c}/picks/1/bob`).set({ i: 2, ts: TS }));
});
await check('«Siguiente»: cada jugador pide el suyo; el controlador limpia; nadie pide por otro', async () => {
  const c = newCode(); await playing(c);
  await assertSucceeds(db('bob').ref(`rooms/${c}/nextReq/1/bob`).set(true));
  await assertFails(db('bob').ref(`rooms/${c}/nextReq/1/alice`).set(true));
  await assertSucceeds(db('alice').ref(`rooms/${c}/nextReq`).remove());
});
await check('revancha: el controlador puede borrar los toques; un jugador no', async () => {
  const c = newCode(); await playing(c); await db('bob').ref(`rooms/${c}/picks/1/bob`).set({ i: 2, ts: TS });
  await assertFails(db('bob').ref(`rooms/${c}/picks`).remove());
  await assertSucceeds(db('alice').ref(`rooms/${c}/picks`).remove());
});

console.log('\n== Secretos (respuestas y canciones) ==');
await check('un jugador normal no puede leer ni escribir los secretos', async () => { const c = newCode(); await mkRoom(c); await join(c, 'bob'); await assertFails(db('bob').ref(`secrets/${c}`).get()); await assertFails(db('bob').ref(`secrets/${c}/answers/1`).get()); await assertFails(db('bob').ref(`secrets/${c}/answers/1`).set(0)); });
await check('el controlador lee y escribe los secretos', async () => { const c = newCode(); await mkRoom(c); await assertSucceeds(db('alice').ref(`secrets/${c}`).get()); await assertSucceeds(db('alice').ref(`secrets/${c}/answers/2`).set(5)); });
await check('sin identidad no hay acceso a secretos', async () => { const c = newCode(); await mkRoom(c); await assertFails(anon().ref(`secrets/${c}`).get()); });
await check('no se pueden leer todos los secretos de golpe', async () => { await assertFails(db('alice').ref('secrets').get()); });

console.log('\n== Traspaso del controlador ==');
const stale = (c, uid) => env.withSecurityRulesDisabled(async x => { await x.database().ref(`rooms/${c}/players/${uid}/hb`).set(Date.now() - 60000); });
const offline = (c, uid) => env.withSecurityRulesDisabled(async x => { await x.database().ref(`rooms/${c}/players/${uid}/online`).set(false); });
await check('con el controlador conectado y activo nadie puede quitárselo', async () => { const c = newCode(); await mkRoom(c); await join(c, 'bob'); await assertFails(db('bob').ref(`rooms/${c}/meta/controller`).set('bob')); });
await check('nadie puede asignar el control a otra persona, ni siquiera con el controlador caído', async () => { const c = newCode(); await mkRoom(c); await join(c, 'bob'); await offline(c, 'alice'); await assertFails(db('bob').ref(`rooms/${c}/meta/controller`).set('carol')); });
await check('si el controlador se desconecta, otro jugador lo releva', async () => { const c = newCode(); await mkRoom(c); await join(c, 'bob'); await offline(c, 'alice'); await assertSucceeds(db('bob').ref(`rooms/${c}/meta/controller`).set('bob')); });
await check('si el controlador lleva >20 s sin señales, otro jugador lo releva', async () => { const c = newCode(); await mkRoom(c); await join(c, 'bob'); await stale(c, 'alice'); await assertSucceeds(db('bob').ref(`rooms/${c}/meta/controller`).set('bob')); });
await check('dos candidatos a la vez: solo gana el primero', async () => {
  const c = newCode(); await mkRoom(c); await join(c, 'bob'); await join(c, 'carol'); await offline(c, 'alice');
  await assertSucceeds(db('bob').ref(`rooms/${c}/meta/controller`).set('bob'));
  await assertFails(db('carol').ref(`rooms/${c}/meta/controller`).set('carol'));
});
await check('el nuevo controlador lee los secretos y manda; el antiguo ya no', async () => {
  const c = newCode(); await mkRoom(c); await join(c, 'bob'); await offline(c, 'alice');
  await assertSucceeds(db('bob').ref(`rooms/${c}/meta/controller`).set('bob'));
  await assertSucceeds(db('bob').ref(`secrets/${c}`).get());
  await assertSucceeds(db('bob').ref(`rooms/${c}/meta/phase`).set('play'));
  await assertFails(db('alice').ref(`secrets/${c}`).get());
  await assertFails(db('alice').ref(`rooms/${c}/meta/phase`).set('over'));
});
await check('un jugador que no está en la sala no puede reclamar el control', async () => { const c = newCode(); await mkRoom(c); await offline(c, 'alice'); await assertSucceeds(db('stranger').ref(`rooms/${c}/meta/controller`).set('stranger')).then(() => { throw new Error('PERMITIDO (debería denegarse)'); }, () => {}); });

console.log(`\nRESULTADO reglas: ${pass} ok, ${fail} fallos`);
await env.cleanup();
process.exit(fail ? 1 : 0);
