// Pruebas de la lógica pura de la partida (sin red ni navegador).
import { planPlay, claimDelay, WINDOW, LISTEN, AFTER_END, AFTER_FIRST } from '../public/js/game.js';
let ok = 0, bad = 0;
const t = (name, fn) => { try { fn(); ok++; console.log('  ✓', name); } catch (e) { bad++; console.log('  ✗ FAIL:', name, '\n     ', e.message); } };
const eq = (a, b, m = '') => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m} esperado ${JSON.stringify(b)}, obtenido ${JSON.stringify(a)}`); };

const T0 = 1_000_000;
const mk = (picks = {}, extra = {}) => ({
  meta: { controller: 'A', phase: 'play', n: 1, rounds: 5, gid: 1 },
  round: { n: 1, startedAt: T0, cards: [], src: 'x' },
  players: { A: { online: true, joinedAt: 1, hb: T0 }, B: { online: true, joinedAt: 2, hb: T0 }, C: { online: true, joinedAt: 3, hb: T0 } },
  scores: { A: { score: 0, streak: 0 }, B: { score: 0, streak: 0 }, C: { score: 0, streak: 0 } },
  picks: { 1: picks }, ...extra
});
const ANS = 3;

console.log('\n== Puntuación ==');
t('un fallo resta 1, rompe la racha y recibe veredicto', () => {
  const room = mk({ A: { i: 0, ts: T0 + 900 } }); room.scores.A.streak = 2;
  const r = planPlay(room, ANS, T0 + 1000, {});
  eq(r.set['scores/A'], { score: -1, streak: 0 }); eq(r.set['verdicts/1/A'], { ok: false }); eq(r.ended, false);
});
t('el primer acierto espera la ventana y luego suma +1 (los de después, 0)', () => {
  const room = mk({ B: { i: 3, ts: T0 + 2000 }, A: { i: 3, ts: T0 + 2100 } });
  const ctx = {};
  let r = planPlay(room, ANS, T0 + 2200, ctx);
  eq(Object.keys(r.set).length, 0, 'antes de la ventana no se escribe nada'); eq(r.wake, T0 + 2200 + WINDOW);
  r = planPlay(room, ANS, T0 + 2200 + WINDOW, ctx);
  eq(r.set['firsts/1'], { uid: 'B', bonus: false, ts: T0 + 2000 });
  eq(r.set['scores/B'], { score: 1, streak: 1 }); eq(r.set['verdicts/1/A'], { ok: true, first: false }); eq(r.set['scores/A'], undefined);
});
t('gana quien tiene la hora de servidor menor, aunque su toque llegue después', () => {
  const room = mk({ A: { i: 3, ts: T0 + 3000 }, C: { i: 3, ts: T0 + 2950 } });
  const ctx = { n: 1, winStart: T0 }; const r = planPlay(room, ANS, T0 + WINDOW + 10, ctx);
  eq(r.set['firsts/1'].uid, 'C');
});
t('combo: tercer primero seguido → +2 y la racha vuelve a 0', () => {
  const room = mk({ A: { i: 3, ts: T0 + 1000 } }); room.scores.A.streak = 2;
  const r = planPlay(room, ANS, T0 + 1000 + WINDOW + 1, { n: 1, winStart: T0 + 1000 });
  eq(r.set['scores/A'], { score: 2, streak: 0 }); eq(r.set['firsts/1'].bonus, true);
});
t('al terminar la ronda se rompe la racha de quien no fue el primero', () => {
  const room = mk({ A: { i: 3, ts: T0 + 1000 }, B: { i: 3, ts: T0 + 1500 }, C: { i: 3, ts: T0 + 1700 } }); room.scores.B.streak = 2; room.scores.C.streak = 1;
  const r = planPlay(room, ANS, T0 + 5000, { n: 1, winStart: T0 + 1000 });
  eq(r.ended, true); eq(r.set['meta/phase'], 'over'); eq(r.set['scores/B'].streak, 0); eq(r.set['scores/C'].streak, 0); eq(r.set['scores/A'], { score: 1, streak: 1 });
  eq(r.set['result/1'], { first: 'A', bonus: false, ansIdx: ANS });
});

console.log('\n== Fin de ronda ==');
t('termina cuando todos los conectados han respondido', () => {
  const room = mk({ A: { i: 0, ts: T0 + 1 }, B: { i: 1, ts: T0 + 2 }, C: { i: 2, ts: T0 + 3 } });
  eq(planPlay(room, ANS, T0 + 100, {}).ended, true);
});
t('un jugador desconectado no bloquea el final', () => {
  const room = mk({ A: { i: 0, ts: T0 + 1 }, B: { i: 1, ts: T0 + 2 } }); room.players.C.online = false;
  eq(planPlay(room, ANS, T0 + 100, {}).ended, true);
});
t('con todos conectados y sin responder, sigue la ronda', () => {
  const room = mk({ A: { i: 0, ts: T0 + 1 } }); const r = planPlay(room, ANS, T0 + 100, {});
  eq(r.ended, false); eq(r.wake, T0 + LISTEN * 1000 + AFTER_END);
});
t('10 s después del primer acierto termina aunque falte gente', () => {
  const room = mk({ A: { i: 3, ts: T0 + 4000 } }); room.firsts = { 1: { uid: 'A', bonus: false, ts: T0 + 4000 } }; room.verdicts = { 1: { A: { ok: true, first: true } } };
  eq(planPlay(room, ANS, T0 + 4000 + AFTER_FIRST - 1, {}).ended, false);
  eq(planPlay(room, ANS, T0 + 4000 + AFTER_FIRST, {}).ended, true);
});
t('si nadie contesta, termina 6 s después del audio', () => {
  const room = mk({}); eq(planPlay(room, ANS, T0 + LISTEN * 1000 + AFTER_END - 1, {}).ended, false); eq(planPlay(room, ANS, T0 + LISTEN * 1000 + AFTER_END, {}).ended, true);
});
t('un nuevo controlador reanuda una ronda a medias (ya resuelta) sin repetir puntos', () => {
  const room = mk({ A: { i: 3, ts: T0 + 4000 }, B: { i: 0, ts: T0 + 4500 } });
  room.firsts = { 1: { uid: 'A', bonus: false, ts: T0 + 4000 } }; room.verdicts = { 1: { A: { ok: true, first: true }, B: { ok: false } } }; room.scores.A.score = 1; room.scores.A.streak = 1; room.scores.B.score = -1;
  const r = planPlay(room, ANS, T0 + 6000, {});
  eq(r.set['firsts/1'], undefined); eq(r.set['verdicts/1/A'], undefined); eq(r.set['scores/A'], undefined);
  eq(r.ended, false); eq(r.wake, T0 + 4000 + AFTER_FIRST);
});

console.log('\n== Traspaso de control ==');
const hand = (cOnline, cHb, now = T0 + 1) => {
  const room = mk(); room.meta.controller = 'A'; room.players.A.online = cOnline; room.players.A.hb = cHb;
  return ['B', 'C'].map(u => claimDelay(room, u, now, 21000));
};
t('con el controlador conectado nadie reclama', () => eq(hand(true, T0), [null, null]));
t('controlador desconectado: reclama primero el más antiguo, el otro espera', () => eq(hand(false, T0), [0, 1500]));
t('controlador con latido caducado: también se reclama', () => eq(hand(true, T0, T0 + 30000), [0, 1500]));
t('un desconocido o el propio controlador no reclaman', () => { const room = mk(); room.players.A.online = false; eq(claimDelay(room, 'Z', T0, 1), null); eq(claimDelay(room, 'A', T0, 1), null); });

console.log(`\nRESULTADO lógica: ${ok} ok, ${bad} fallos`);
process.exit(bad ? 1 : 0);
