// Arranque y flujo: crear / unirse / reconectar, escuchar la sala, controlador y traspaso de control.
import * as net from './net.js';
import { Controller, claimDelay } from './game.js';
import * as ui from './ui.js';
import { loadPool } from './songs.js';
import { THEME_GROUPS, MIX } from './themes.js';

const $ = s => document.querySelector(s);
const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} }, del: k => { try { localStorage.removeItem(k); } catch (e) {} } };
let role = 'create', preset = '🎸 Pop español 80s';
let code = null, room = null, ctrl = null, unRoom = null, claimTimer = null, watch = null, ready = false;
const now = () => net.serverNow();

/* ---------- ajustes ---------- */
const themes = $('#themes');
THEME_GROUPS.concat([{ title: 'Sorpresa', list: { [MIX]: null } }]).forEach(g => {
  const h = document.createElement('div'); h.className = 'gt'; h.textContent = g.title; themes.appendChild(h);
  const box = document.createElement('div'); box.className = 'chips'; themes.appendChild(box);
  Object.keys(g.list).forEach(k => {
    const b = document.createElement('button'); b.className = 'chip' + (k === preset ? ' on' : ''); b.textContent = k;
    b.onclick = () => { preset = k; themes.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c === b)); $('#custom').value = ''; };
    box.appendChild(b);
  });
});
function setRole(r) {
  role = r; const join = r === 'join';
  $('#rCreate').classList.toggle('on', !join); $('#rJoin').classList.toggle('on', join);
  $('#createBox').classList.toggle('hidden', join); $('#joinBox').classList.toggle('hidden', !join);
  $('#start').textContent = join ? 'Unirme a la partida' : 'Crear partida'; $('#err').textContent = '';
}
$('#rCreate').onclick = () => setRole('create');
$('#rJoin').onclick = () => setRole('join');
$('#name').value = store.get('adv:name') || '';
const qCode = (new URLSearchParams(location.search).get('c') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
if (qCode) { $('#codeIn').value = qCode; setRole('join'); }

$('#start').onclick = async () => {
  const btn = $('#start'), err = $('#err'), label = btn.textContent; err.textContent = '';
  const name = $('#name').value.trim();
  if (!name) { err.textContent = 'Escribe tu nombre.'; $('#name').focus(); return; }
  if (!ready) { err.textContent = 'Todavía no hay conexión con el servicio de partidas. Espera un momento.'; return; }
  store.set('adv:name', name); ui.unlockAudio(); btn.disabled = true;
  try {
    if (role === 'join') {
      const c = $('#codeIn').value.trim().toUpperCase();
      if (c.length !== 4) throw new Error('El código tiene 4 letras o números.');
      btn.textContent = 'Entrando…'; await net.joinRoom(c, name); enter(c);
    } else {
      btn.textContent = 'Cargando canciones…';
      const pool = await loadPool(preset, $('#custom').value);
      const rounds = Math.min(+$('#rounds').value, pool.length);
      btn.textContent = 'Creando sala…';
      const c = await net.createRoom({ name, rounds, theme: $('#custom').value.trim() ? 'artistas propios' : preset, pool });
      enter(c);
    }
  } catch (e) { err.textContent = explain(e); }
  btn.disabled = false; btn.textContent = label;
};
function explain(e) {
  const m = (e && e.message) || String(e);
  if (/PERMISSION_DENIED|permission_denied/i.test(m)) return 'El servicio rechazó la operación (¿la partida ya empezó o está llena?).';
  if (/network|offline|unavailable/i.test(m)) return 'No hay conexión con el servicio de partidas. Revisa tu internet e inténtalo de nuevo.';
  return m;
}

/* ---------- sala ---------- */
function enter(c) {
  code = c; store.set('adv:room', c);
  net.startPresence(c);
  unRoom = net.listen('rooms/' + c, onRoom);
  clearInterval(watch); watch = setInterval(checkControl, 2000);
}
function leave(msg) {
  if (unRoom) { unRoom(); unRoom = null; }
  clearInterval(watch); clearTimeout(claimTimer); claimTimer = null;
  if (ctrl) { ctrl.stop(); ctrl = null; }
  if (code) { net.leaveRoom(code, room); store.del('adv:room'); }
  code = null; room = null; ui.show('setup'); $('#err').textContent = typeof msg === 'string' ? msg : '';
  history.replaceState(null, '', location.pathname + (/[?&]emu/.test(location.search) ? '?emu' : ''));
}
function onRoom(r, err) {
  if (err) { return; }
  if (!r || !r.meta) return leave('La partida ya no existe.');
  if (!r.players || !r.players[net.getUid()]) return leave('Ya no estás en esa partida.');
  room = r;
  const mine = r.meta.controller === net.getUid();
  if (mine && !ctrl) { ctrl = new Controller(net, code); ctrl.room = r; ctrl.start(); }
  else if (!mine && ctrl) { ctrl.stop(); ctrl = null; }
  if (ctrl) ctrl.onRoom(r);
  ui.render(r, net.getUid(), { code, now });
}
// Si quien controla desaparece, el jugador conectado más antiguo reclama el control (las reglas de la base de datos deciden).
function checkControl() {
  if (!room || claimTimer) return;
  const d = claimDelay(room, net.getUid(), now(), net.STALE + 1000);
  if (d == null) return;
  claimTimer = setTimeout(async () => {
    claimTimer = null;
    if (room && claimDelay(room, net.getUid(), now(), net.STALE + 1000) != null) await net.claimControl(code);
  }, d);
}

ui.init({
  now,
  onPick: (n, i) => { if (!room || room.meta.phase !== 'play' || room.meta.n !== n) return false; net.pickCard(code, n, i).catch(() => {}); return true; },
  onNext: () => { if (room) net.askNext(code, room.meta.n).catch(() => {}); },
  onStart: () => { if (ctrl) ctrl.startGame(); },
  onLeave: () => leave(),
  restartAudio: forced => { if (room && room.round && room.meta.phase === 'play') ui.playRound(forced ? Object.assign({}, room.round, { startedAt: now() }) : room.round, now()); },
  onShare: async () => {
    const url = location.origin + location.pathname + '?c=' + code, text = 'Juega conmigo a «Adivina la canción»: código ' + code;
    try { if (navigator.share) await navigator.share({ title: 'Adivina la canción', text, url }); else { await navigator.clipboard.writeText(url); $('#share').textContent = '✓ Enlace copiado'; setTimeout(() => $('#share').textContent = '🔗 Compartir enlace', 2000); } } catch (e) {}
  }
});

/* ---------- arranque ---------- */
(async function boot() {
  $('#start').disabled = true; $('#err').textContent = 'Conectando con el servicio…';
  try { await net.connect(); ready = true; $('#err').textContent = ''; }
  catch (e) { $('#err').textContent = 'No se pudo conectar: ' + explain(e); $('#start').disabled = false; return; }
  $('#start').disabled = false;
  // Reentrada: si la página se cerró (p. ej. iOS) volvemos a la partida con la misma identidad.
  const saved = store.get('adv:room');
  if (saved) {
    try { await net.joinRoom(saved, store.get('adv:name') || 'Jugador'); enter(saved); }
    catch (e) { store.del('adv:room'); }
  }
})();
if (/[?&]emu/.test(location.search)) window.__adv = { net, get room() { return room; }, get isController() { return !!ctrl; } };
