// Pantallas: todo se pinta a partir de lo que hay en la base de datos (la sala), más el estado local del móvil.
import { COMBO_AT, LISTEN, MIN_PLAYERS, MAX_PLAYERS } from './game.js';

const $ = s => document.querySelector(s);
const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
export const audio = new Audio(); audio.preload = 'auto';
let H = {}, soundOn = (() => { try { return localStorage.getItem('adv:snd') !== '0'; } catch (e) { return true; } })();
let curKey = '', barTimer = null, sentKey = '';

export function show(id) { document.querySelectorAll('.screen').forEach(s => s.classList.toggle('on', s.id === id)); }
export const shown = () => (document.querySelector('.screen.on') || {}).id;
export function unlockAudio() { audio.src = SILENT; audio.play().catch(() => {}); }   // un toque permite sonar después
function stopAudio() { audio.pause(); }
audio.ontimeupdate = () => { if (audio.currentTime >= LISTEN) stopAudio(); };
audio.onended = stopAudio;

export function init(handlers) {
  H = handlers;
  $('#snd').textContent = soundOn ? '🔊' : '🔇';
  $('#snd').onclick = () => {
    unlockAudio(); soundOn = !soundOn; $('#snd').textContent = soundOn ? '🔊' : '🔇';
    try { localStorage.setItem('adv:snd', soundOn ? '1' : '0'); } catch (e) {}
    if (!soundOn) stopAudio(); else H.restartAudio();
  };
  $('#replay').onclick = () => { unlockAudio(); if (!soundOn) { soundOn = true; $('#snd').textContent = '🔊'; } H.restartAudio(true); };
  $('#next').onclick = () => H.onNext();
  $('#again').onclick = () => H.onNext();
  $('#exit').onclick = $('#menu').onclick = $('#lobbyCancel').onclick = () => H.onLeave();
  $('#lobbyStart').onclick = () => H.onStart();
  $('#share').onclick = () => H.onShare();
}

const tmap = o => o ? Object.keys(o).map(k => o[k]) : [];
const at = (o, k) => (o && o[k]) || null;
export function ranking(room) {
  const sc = room.scores || {};
  return Object.entries(room.players || {}).map(([uid, p]) => ({ uid, name: p.name, online: p.online !== false, joinedAt: p.joinedAt,
    score: (sc[uid] && sc[uid].score) || 0, streak: (sc[uid] && sc[uid].streak) || 0 }))
    .sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt);
}
const flame = n => n > 0 ? ' 🔥' + n : '';

function controllerGone(room, now) {
  const c = room.players && room.players[room.meta.controller];
  return !c || c.online === false || now - c.hb > 20000;
}

// ---------- audio de la ronda ----------
export function playRound(round, now) {
  stopAudio();
  const elapsed = Math.max(0, (now - round.startedAt) / 1000);
  $('#replay').textContent = '🔁';
  if (!soundOn || elapsed >= LISTEN) return;
  audio.src = round.src;
  audio.onloadedmetadata = () => {
    audio.onloadedmetadata = null;
    if (elapsed > 1) { try { audio.currentTime = elapsed; } catch (e) {} }
    audio.play().catch(() => { $('#replay').textContent = '▶ Toca'; });
  };
  audio.load();
}

// ---------- pintar ----------
export function render(room, uid, env) {
  const m = room.meta;
  if (m.phase === 'lobby') return renderLobby(room, uid, env);
  if (m.phase === 'final') return renderFinal(room, uid, env);
  renderGame(room, uid, env);
}

function renderLobby(room, uid, env) {
  curKey = ''; clearInterval(barTimer); stopAudio();
  if (shown() !== 'lobby') show('lobby');
  $('#codeBig').textContent = env.code;
  const list = ranking(room).sort((a, b) => a.joinedAt - b.joinedAt);
  const ul = $('#plist'); ul.innerHTML = '';
  for (let i = 0; i < MAX_PLAYERS; i++) {
    const p = list[i], li = document.createElement('li');
    if (!p) { li.className = 'empty'; li.textContent = 'Plaza libre'; }
    else {
      li.className = (p.uid === uid ? 'me ' : '') + (p.online ? '' : 'off');
      const b = document.createElement('b'); b.textContent = p.name; li.append(b);
      if (p.uid === room.meta.controller) { const c = document.createElement('span'); c.textContent = '👑'; c.title = 'Controla la partida'; li.append(c); }
      if (!p.online) { const o = document.createElement('span'); o.textContent = '⚠'; li.append(o); }
    }
    ul.appendChild(li);
  }
  const online = list.filter(p => p.online).length, iCtl = room.meta.controller === uid;
  const gone = controllerGone(room, env.now());
  $('#lobbyBanner').classList.toggle('hidden', !gone || iCtl);
  $('#lobbyBanner').textContent = 'Quien creó la partida se ha desconectado; otro jugador tomará el control en unos segundos…';
  $('#lobbyStart').classList.toggle('hidden', !iCtl);
  $('#lobbyStart').disabled = online < MIN_PLAYERS;
  const ctl = room.players[room.meta.controller];
  $('#lobbyMsg').textContent = iCtl
    ? (online < MIN_PLAYERS ? 'Esperando a que se una alguien más… (' + online + '/' + MAX_PLAYERS + ')' : online + ' jugadores conectados. ¡Ya puedes empezar!')
    : 'Esperando a que ' + (ctl ? ctl.name : 'el creador') + ' empiece… (' + online + '/' + MAX_PLAYERS + ' jugadores)';
}

function myMessage(room, uid, env) {
  const m = room.meta, n = m.n, over = m.phase === 'over';
  const v = at(at(room.verdicts, n), uid), pk = at(at(room.picks, n), uid), first = at(room.firsts, n), res = at(room.result, n);
  const name = u => (room.players[u] && room.players[u].name) || '?';
  const streak = ((room.scores && room.scores[uid]) || {}).streak || 0;
  const rachaTxt = streak > 0 ? ' · racha ' + streak + '/' + COMBO_AT : '';
  let text, cls = '';
  if (v && v.ok === false) { text = 'Fallaste: −1'; cls = 'lose'; }
  else if (v && v.ok && first && first.uid === uid && first.bonus) { text = '🔥 ¡COMBO! ' + COMBO_AT + ' primeros seguidos: +2'; cls = 'combo'; }
  else if (v && v.ok && first && first.uid === uid) { text = '¡Primero! +1' + rachaTxt; cls = 'win'; }
  else if (v && v.ok && first) { text = 'Acertaste, pero ' + name(first.uid) + ' fue antes: 0'; }
  else if (pk && !v) { text = '…'; }
  else if (first && first.uid !== uid) { text = '⏳ ¡' + name(first.uid) + ' ya acertó! Date prisa'; }
  else text = 'Escucha y elige…' + rachaTxt;
  if (over && res) {
    const card = room.round.cards[res.ansIdx];
    text = (!pk ? (res.first ? 'Sin respuesta: 0' : 'Nadie acertó') : text) + ' · Era: ' + card.t + (card.a ? ' — ' + card.a : '');
  }
  return [text, cls];
}

function renderGame(room, uid, env) {
  const m = room.meta, n = m.n, round = room.round, over = m.phase === 'over';
  if (shown() !== 'game') show('game');
  if (!round || round.n !== n) { $('#msg').textContent = 'Preparando la ronda…'; return; }
  const key = m.gid + '-' + n;
  if (curKey !== key) {
    curKey = key; sentKey = '';
    const grid = $('#grid'); grid.innerHTML = '';
    round.cards.forEach((c, i) => {
      const b = document.createElement('button'); b.className = 'card';
      const t = document.createElement('div'); t.className = 't'; t.textContent = c.t;
      const a = document.createElement('div'); a.className = 'a'; a.textContent = c.a || '';
      b.append(t, a);
      b.addEventListener('pointerdown', ev => { ev.preventDefault(); if (sentKey === curKey) return; if (H.onPick(n, i)) { sentKey = curKey; b.classList.add('pend'); } });
      grid.appendChild(b);
    });
    playRound(round, env.now());
    clearInterval(barTimer);
    barTimer = setInterval(() => { $('#prog').style.width = Math.min(100, (env.now() - round.startedAt) / (LISTEN * 1000) * 100) + '%'; }, 200);
  }
  if (over) { clearInterval(barTimer); stopAudio(); }

  const rk = ranking(room), meR = rk.find(p => p.uid === uid) || { name: '?', score: 0 };
  $('#rd').textContent = 'Ronda ' + n + '/' + m.rounds;
  const box = $('#rank'); box.innerHTML = '';
  rk.forEach(p => {
    const s = document.createElement('span'); s.className = (p.uid === uid ? 'me ' : '') + (p.online ? '' : 'off');
    s.textContent = p.name + ' ' + p.score + flame(p.streak); box.appendChild(s);
  });
  $('#nm').textContent = meR.name; $('#score').textContent = meR.score;
  $('#board').classList.toggle('over', over);
  $('#next').textContent = m.n >= m.rounds ? 'Ver resultado 🏁' : 'Siguiente ▶';
  const asked = !!at(at(room.nextReq, n), uid);
  $('#next').disabled = asked;

  const pk = at(at(room.picks, n), uid), vd = at(at(room.verdicts, n), uid), res = at(room.result, n);
  [...$('#grid').children].forEach((c, i) => {
    const isAns = over && res && i === res.ansIdx;
    c.classList.toggle('wrong', !!(vd && vd.ok === false && pk && pk.i === i));
    c.classList.toggle('right', !!(isAns || (vd && vd.ok && pk && pk.i === i)));
    c.classList.toggle('dim', over && !isAns);
    c.classList.toggle('locked', over || !!pk);
    c.classList.toggle('pend', !!(pk && !vd && pk.i === i));
  });
  const [text, cls] = myMessage(room, uid, env);
  $('#msg').textContent = text; $('#msg').className = 'msg' + (cls ? ' ' + cls : '');
  const gone = controllerGone(room, env.now()) && m.controller !== uid;
  $('#gameBanner').classList.toggle('hidden', !gone);
  $('#gameBanner').textContent = 'Se perdió la conexión con quien controla la partida; otro jugador tomará el control en unos segundos…';
}

function renderFinal(room, uid, env) {
  stopAudio(); clearInterval(barTimer); curKey = '';
  if (shown() !== 'final') show('final');
  const rk = ranking(room);
  rk.forEach(p => { p.rank = 1 + rk.filter(q => q.score > p.score).length; });
  const winners = rk.filter(p => p.rank === 1);
  $('#winner').textContent = winners.length === 1 ? '¡Gana ' + winners[0].name + '!' : '¡Empate entre ' + winners.map(w => w.name).join(', ') + '!';
  const ul = $('#podium'); ul.innerHTML = '';
  rk.forEach(p => {
    const li = document.createElement('li'); li.className = (p.rank === 1 ? 'w ' : '') + (p.uid === uid ? 'me' : '');
    const pos = document.createElement('span'); pos.className = 'pos'; pos.textContent = ['', '🥇', '🥈', '🥉'][p.rank] || p.rank + '.';
    const nm = document.createElement('b'); nm.className = 'nm'; nm.textContent = p.name;
    const pt = document.createElement('span'); pt.className = 'pts'; pt.textContent = p.score;
    li.append(pos, nm, pt); ul.appendChild(li);
  });
  const asked = !!at(at(room.nextReq, room.meta.n), uid);
  $('#again').disabled = asked;
  $('#againWait').classList.toggle('hidden', !asked);
}
