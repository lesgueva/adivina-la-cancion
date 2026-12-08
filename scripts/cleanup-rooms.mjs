// Borra las salas de más de MAX_AGE_H horas (y los secretos huérfanos) usando la API REST de Realtime Database.
//   DB_URL  dirección de la base de datos (https://….firebasedatabase.app o la del emulador)
//   TOKEN   token de acceso de OAuth (en el emulador vale «owner»)
//   MAX_AGE_H (24 por defecto)    DRY_RUN=1 solo muestra lo que borraría
const base = (process.env.DB_URL || '').replace(/\/$/, ''), token = process.env.TOKEN;
const maxAge = (+process.env.MAX_AGE_H || 24) * 3600e3, dry = !!process.env.DRY_RUN;
if (!base || !token) { console.error('Faltan DB_URL y TOKEN'); process.exit(2); }
const q = process.env.DB_NS ? `ns=${process.env.DB_NS}&` : '';
const api = async (method, path, params = '') => {
  const r = await fetch(`${base}/${path}.json?${q}${params}`, { method, headers: { authorization: 'Bearer ' + token } });
  if (!r.ok) throw new Error(`${method} ${path}: HTTP ${r.status} ${await r.text()}`);
  return method === 'GET' ? r.json() : null;
};
const now = Date.now();
const rooms = Object.keys(await api('GET', 'rooms', 'shallow=true') || {});
const secrets = Object.keys(await api('GET', 'secrets', 'shallow=true') || {});
let removed = 0;
for (const code of rooms) {
  const created = await api('GET', `rooms/${code}/meta/createdAt`);
  const old = typeof created !== 'number' || now - created > maxAge;   // sin fecha = restos de algo incompleto
  if (!old) continue;
  console.log((dry ? '[simulación] ' : '') + 'borrar sala', code, created ? `(${Math.round((now - created) / 3600e3)} h)` : '(sin fecha)');
  if (!dry) { await api('DELETE', `rooms/${code}`); await api('DELETE', `secrets/${code}`); }
  removed++;
}
const alive = new Set(rooms);
for (const code of secrets) if (!alive.has(code)) { console.log((dry ? '[simulación] ' : '') + 'borrar secretos huérfanos', code); if (!dry) await api('DELETE', `secrets/${code}`); removed++; }
console.log(`Salas revisadas: ${rooms.length}. Elementos borrados: ${removed}.`);
