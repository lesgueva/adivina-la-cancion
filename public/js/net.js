// Capa de red: Firebase (identidad anónima + Realtime Database). Todo el estado de la partida vive en la base de datos.
import * as F from './vendor/firebase.js';

const CODE_CH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const MAX_PLAYERS = 6;
export const HB_EVERY = 8000;       // latido del jugador (ms)
export const STALE = 20000;         // sin latido → el controlador se considera caído (igual que en las reglas)
export const newCode = () => Array.from({ length: 4 }, () => CODE_CH[Math.random() * CODE_CH.length | 0]).join('');

let app, auth, db, uid = null, offset = 0;
export const getUid = () => uid;
export const serverNow = () => Date.now() + offset;
export const TS = () => F.serverTimestamp();   // marcador «hora del servidor»

// Con ?emu en la URL se usa el emulador local (pruebas); si no, la configuración generada por el despliegue.
export async function connect() {
  let cfg;
  const emu = /[?&]emu(=|&|$)/.test(location.search);
  if (emu) cfg = { apiKey: 'demo', authDomain: 'demo-adivina.firebaseapp.com', databaseURL: 'https://demo-adivina-default-rtdb.firebaseio.com', projectId: 'demo-adivina', appId: 'demo' };
  else cfg = (await import('./firebase-config.js')).firebaseConfig;
  if (!cfg || /__/.test(cfg.apiKey || '__')) throw new Error('Falta la configuración de Firebase (firebase-config.js). Si estás probando en local, añade ?emu a la dirección.');
  app = F.initializeApp(cfg);
  auth = F.getAuth(app); db = F.getDatabase(app);
  if (emu) { F.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); F.connectDatabaseEmulator(db, '127.0.0.1', 9000); }
  const cred = await F.signInAnonymously(auth);
  uid = cred.user.uid;
  F.onValue(F.ref(db, '.info/serverTimeOffset'), s => { offset = s.val() || 0; });
  return uid;
}

const r = p => F.ref(db, p);
export const get = async p => (await F.get(r(p))).val();
export const listen = (p, cb) => F.onValue(r(p), s => cb(s.val()), e => cb(undefined, e));
export const update = (p, v) => F.update(r(p), v);
export const updateRoot = v => F.update(F.ref(db), v);   // varias rutas a la vez (atómico)
export const set = (p, v) => F.set(r(p), v);
export const remove = p => F.remove(r(p));
export const onConnection = cb => F.onValue(r('.info/connected'), s => cb(!!s.val()));

// ---------- salas ----------
// Crea la sala (el creador es el controlador) con un código libre.
export async function createRoom({ name, rounds, theme, pool }) {
  for (let i = 0; i < 8; i++) {
    const code = newCode();
    if (await get(`rooms/${code}/meta`)) continue;
    await update(`rooms/${code}`, { 'meta/controller': uid, 'meta/phase': 'lobby', 'meta/rounds': rounds, 'meta/n': 0, 'meta/gid': 1, 'meta/theme': theme, 'meta/createdAt': TS() });
    await update(`rooms/${code}`, { [`players/${uid}`]: { name, joinedAt: TS(), online: true, hb: TS(), slot: 0 }, 'slots/0': uid });
    await set(`secrets/${code}`, { pool });
    return code;
  }
  throw new Error('No encontré un código libre; prueba otra vez.');
}

// Se une a una sala: ocupa la primera plaza libre (0-5). Si ya estaba dentro, solo se reconecta.
export async function joinRoom(code, name) {
  const room = await get(`rooms/${code}`);
  if (!room || !room.meta) throw new Error('No existe ninguna partida con el código ' + code + '. Revisa las letras.');
  if (room.players && room.players[uid]) { await update(`rooms/${code}/players/${uid}`, { online: true, hb: TS() }); return; }
  if (room.meta.phase !== 'lobby') throw new Error('La partida ya ha empezado; solo pueden entrar los jugadores que estaban dentro.');
  const taken = room.slots || {};
  for (let s = 0; s < MAX_PLAYERS; s++) {
    if (taken[s]) continue;
    try {
      await update(`rooms/${code}`, { [`players/${uid}`]: { name, joinedAt: TS(), online: true, hb: TS(), slot: s }, [`slots/${s}`]: uid });
      return;
    } catch (e) { /* otro jugador ocupó esa plaza a la vez: probamos la siguiente */ }
  }
  throw new Error('La partida está llena (máximo ' + MAX_PLAYERS + ' jugadores).');
}

// Presencia: «online» cae a false al desconectarse; el latido (hb) permite detectar móviles colgados.
let hbTimer = null, unConn = null;
export function startPresence(code) {
  stopPresence();
  const me = `rooms/${code}/players/${uid}`;
  const mark = () => update(me, { online: true, hb: TS() }).catch(() => {});
  unConn = onConnection(c => { if (c) { F.onDisconnect(r(me + '/online')).set(false); mark(); } });
  hbTimer = setInterval(mark, HB_EVERY);
  document.addEventListener('visibilitychange', onVis);
  function onVis() { if (!document.hidden) mark(); }
  startPresence._onVis = onVis;
}
export function stopPresence() {
  clearInterval(hbTimer); hbTimer = null;
  if (unConn) { unConn(); unConn = null; }
  if (startPresence._onVis) document.removeEventListener('visibilitychange', startPresence._onVis);
}

// Intenta quedarse con el control (las reglas deciden si procede).
export async function claimControl(code) {
  try { await set(`rooms/${code}/meta/controller`, uid); return true; } catch (e) { return false; }
}
// Salir: en el lobby se libera la plaza; con la partida en marcha solo se marca como desconectado.
export async function leaveRoom(code, room) {
  try {
    const me = room && room.players && room.players[uid];
    if (room && room.meta && room.meta.phase === 'lobby' && me && room.meta.controller !== uid) {
      await update(`rooms/${code}`, { [`players/${uid}`]: null, [`slots/${me.slot}`]: null });
    } else if (me) await update(`rooms/${code}/players/${uid}`, { online: false });
  } catch (e) {}
  stopPresence();
}
export const pickCard = (code, n, i) => set(`rooms/${code}/picks/${n}/${uid}`, { i, ts: TS() });
export const askNext = (code, n) => set(`rooms/${code}/nextReq/${n}/${uid}`, true);
