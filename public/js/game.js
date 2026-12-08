// Lógica de la partida. Se ejecuta SOLO en el móvil del «controlador»; todo el estado vive en la base de datos,
// así que si el controlador se va, otro jugador toma el control y continúa desde lo que hay escrito.
export const N_CARDS = 8;           // cartones por ronda
export const LISTEN = 30;           // segundos de escucha
export const AFTER_FIRST = 10000;   // ms que tienen los demás tras el primer acierto
export const AFTER_END = 6000;      // ms de margen cuando acaba el audio
export const COMBO_AT = 3;          // primeros seguidos para el punto extra
export const WINDOW = 500;          // ms que espera el controlador por si llega un acierto anterior (por hora del servidor)
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 6;

const sc = (room, u) => (room.scores && room.scores[u]) || { score: 0, streak: 0 };
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

// Calcula (sin tocar nada) lo que hay que escribir en la sala durante una ronda en juego.
// ctx = { n, winStart } guarda cuándo vimos el primer acierto sin resolver. Devuelve { set, wake, ended }.
export function planPlay(room, ans, now, ctx) {
  const m = room.meta, n = m.n, players = room.players || {};
  const picks = (room.picks && room.picks[n]) || {};
  const verd = Object.assign({}, (room.verdicts && room.verdicts[n]) || {});
  let first = (room.firsts && room.firsts[n]) || null;
  if (ctx.n !== n) { ctx.n = n; ctx.winStart = null; }
  const set = {}, sco = {};
  const cur = u => sco[u] || (sco[u] = Object.assign({}, sc(room, u)));
  let wake = null;
  const wakeAt = t => { wake = wake == null ? t : Math.min(wake, t); };

  // 1) fallos: se penalizan al momento
  for (const [u, p] of Object.entries(picks)) {
    if (verd[u] || p.i === ans) continue;
    verd[u] = { ok: false }; set[`verdicts/${n}/${u}`] = verd[u];
    const s = cur(u); s.score -= 1; s.streak = 0;
  }
  // 2) aciertos: el primero (por hora del servidor) suma; los demás no
  const pend = Object.entries(picks).filter(([u, p]) => p.i === ans && !verd[u]);
  if (pend.length && !first) {
    if (ctx.winStart == null) ctx.winStart = now;
    if (now - ctx.winStart >= WINDOW) {
      pend.sort((a, b) => (a[1].ts - b[1].ts) || (a[0] < b[0] ? -1 : 1));
      const [fu, fp] = pend[0], s = cur(fu);
      s.score += 1; s.streak += 1;
      let bonus = false;
      if (s.streak >= COMBO_AT) { s.score += 1; s.streak = 0; bonus = true; }   // combo: punto extra
      first = { uid: fu, bonus, ts: fp.ts }; set[`firsts/${n}`] = first;
    } else wakeAt(ctx.winStart + WINDOW);
  }
  if (first) for (const [u] of pend) { verd[u] = { ok: true, first: u === first.uid }; set[`verdicts/${n}/${u}`] = verd[u]; }

  // 3) fin de ronda: todos los conectados han respondido, o 10 s tras el primer acierto, o 6 s tras acabar el audio
  const startedAt = room.round.startedAt;
  const anyCorrect = Object.values(picks).some(p => p.i === ans);
  const resolved = !anyCorrect || !!first;
  const online = Object.entries(players).filter(([, p]) => p.online !== false);
  const allAnswered = online.length > 0 && online.every(([u]) => picks[u]);
  let endAt = startedAt + LISTEN * 1000 + AFTER_END;
  if (first) endAt = Math.min(endAt, first.ts + AFTER_FIRST);
  const ended = resolved && (allAnswered || now >= endAt);
  if (ended) {
    for (const u of Object.keys(players)) if (!first || u !== first.uid) cur(u).streak = 0;   // la racha solo cuenta primeros seguidos
    set[`result/${n}`] = { first: first ? first.uid : '', bonus: first ? !!first.bonus : false, ansIdx: ans };
    set['meta/phase'] = 'over';
  } else if (resolved) wakeAt(endAt);
  for (const u of Object.keys(sco)) set[`scores/${u}`] = sco[u];
  return { set, wake, ended };
}

const hasNext = room => { const q = room.nextReq && room.nextReq[room.meta.n]; return !!q && Object.keys(q).length > 0; };

export class Controller {
  constructor(net, code) {
    this.net = net; this.code = code; this.room = null; this.sec = null;
    this.ctx = { n: -1, winStart: null }; this.timer = null; this.q = Promise.resolve(); this.active = false;
  }
  async start() {
    this.active = true;
    this.sec = (await this.net.get('secrets/' + this.code)) || {};
    this.kick();
  }
  stop() { this.active = false; clearTimeout(this.timer); }
  onRoom(room) { this.room = room; if (this.active && this.sec) this.kick(); }
  kick() { this.q = this.q.then(() => this.step()).catch(e => console.error('controlador:', e)); }
  isMe() { return !!(this.room && this.room.meta && this.room.meta.controller === this.net.getUid()); }

  async step() {
    const room = this.room;
    if (!this.active || !room || !room.meta || !this.isMe()) return;
    clearTimeout(this.timer);
    const m = room.meta;
    if (m.phase === 'play') {
      if (!room.round || room.round.n !== m.n) return;
      let ans = this.sec.answers && this.sec.answers[m.n];
      if (ans == null) { this.sec = (await this.net.get('secrets/' + this.code)) || this.sec; ans = this.sec.answers && this.sec.answers[m.n]; if (ans == null) return; }
      const now = this.net.serverNow(), r = planPlay(room, ans, now, this.ctx);
      if (Object.keys(r.set).length) await this.net.update('rooms/' + this.code, r.set);
      if (!r.ended && r.wake != null) this.timer = setTimeout(() => this.kick(), Math.max(30, r.wake - now));
    } else if (m.phase === 'over' && hasNext(room)) {
      if (m.n >= m.rounds) await this.net.update('rooms/' + this.code, { 'meta/phase': 'final', nextReq: null });
      else await this.roundUpdate(room, m.n + 1, false);
    } else if (m.phase === 'final' && hasNext(room)) await this.newGame(room);
  }

  // Elige canción y cartones, y lo escribe todo a la vez (respuesta en secretos + ronda pública).
  async roundUpdate(room, n, fresh, extra) {
    const pool = this.sec.pool || [], code = this.code;
    const usedIds = new Set(fresh ? [] : Object.values(this.sec.used || {}).filter(Boolean));
    let avail = pool.filter(t => !usedIds.has(t.id)); if (!avail.length) avail = pool;
    const ans = avail[Math.random() * avail.length | 0];
    const cards = shuffle([ans, ...shuffle(pool.filter(t => t.id !== ans.id)).slice(0, N_CARDS - 1)]);
    const idx = cards.indexOf(ans);
    const up = Object.assign({}, extra || {}, {
      [`rooms/${code}/round`]: { n, startedAt: this.net.TS(), cards: cards.map(c => ({ t: c.title, a: c.artist || '' })), src: ans.src },
      [`rooms/${code}/meta/n`]: n, [`rooms/${code}/meta/phase`]: 'play', [`rooms/${code}/nextReq`]: null
    });
    if (fresh) { up[`secrets/${code}/answers`] = { [n]: idx }; up[`secrets/${code}/used`] = { [n]: ans.id }; }
    else { up[`secrets/${code}/answers/${n}`] = idx; up[`secrets/${code}/used/${n}`] = ans.id; }
    await this.net.updateRoot(up);
    if (fresh) { this.sec.answers = { [n]: idx }; this.sec.used = { [n]: ans.id }; }
    else { (this.sec.answers = this.sec.answers || {})[n] = idx; (this.sec.used = this.sec.used || {})[n] = ans.id; }
  }
  // Primera partida o revancha: todos a 0 y primera ronda.
  async newGame(room) {
    room = room || this.room;
    const code = this.code, scores = {};
    Object.keys(room.players || {}).forEach(u => { scores[u] = { score: 0, streak: 0 }; });
    await this.roundUpdate(room, 1, true, {
      [`rooms/${code}/picks`]: null, [`rooms/${code}/verdicts`]: null, [`rooms/${code}/firsts`]: null, [`rooms/${code}/result`]: null,
      [`rooms/${code}/scores`]: scores, [`rooms/${code}/meta/gid`]: ((room.meta && room.meta.gid) || 0) + 1
    });
  }
  async startGame() {
    const room = this.room;
    const online = Object.values(room.players || {}).filter(p => p.online !== false).length;
    if (!this.isMe() || room.meta.phase !== 'lobby' || online < MIN_PLAYERS) return false;
    this.q = this.q.then(() => this.newGame(room));
    await this.q; return true;
  }
}

// ¿Debo reclamar el control? Devuelve los ms de espera (escalonados por antigüedad) o null.
export function claimDelay(room, uid, now, stale) {
  if (!room || !room.meta || !room.players) return null;
  const c = room.meta.controller, me = room.players[uid];
  if (!me || c === uid) return null;
  const cp = room.players[c];
  const dead = !cp || cp.online === false || now - cp.hb > stale;
  if (!dead) return null;
  const cands = Object.entries(room.players).filter(([u, p]) => u !== c && p.online !== false).sort((a, b) => a[1].joinedAt - b[1].joinedAt || (a[0] < b[0] ? -1 : 1));
  const rank = cands.findIndex(([u]) => u === uid);
  return rank < 0 ? null : rank * 1500;
}
