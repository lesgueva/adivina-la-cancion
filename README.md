# 🎧 Adivina la canción

Duelo musical para **2 a 6 jugadores, cada uno en su móvil** (da igual que estéis en redes distintas). Suena un fragmento de 30 s y aparecen **8 cartones**:

| Situación | Puntos |
|---|---|
| Primero en acertar | **+1** |
| Acertar más tarde que otro | 0 |
| Fallar | **−1** |
| 🔥 Combo: 3 primeros seguidos | **+1 extra** (la racha vuelve a 0) |

La racha se rompe si fallas, otro acierta antes, aciertas tarde o no respondes. Hay ~20 temáticas (por época y estilo, «Mezcla de todo») o puedes escribir tus artistas. Las canciones son fragmentos de iTunes (con Deezer de respaldo).

## Cómo está hecho

```
móviles ──► Firebase Hosting (la web)
   │
   └──────► Firebase Realtime Database ◄── reglas de seguridad (database.rules.json)
            + identidad anónima (sin registro)
```

* **Todo el estado de la partida vive en la base de datos** (`/rooms/{código}`), no en el móvil de nadie.
* Un jugador hace de **controlador**: ejecuta la lógica (puntos, rondas). Si se va o pierde la conexión, **otro jugador toma el control** y sigue desde lo que hay escrito (las reglas solo lo permiten si el controlador está caído).
* El orden de respuesta lo decide la **hora del servidor** de cada toque, así que no hay ventaja por tener mejor o peor conexión.
* Las respuestas correctas están en `/secrets/{código}`, que **solo lee el controlador**: ningún otro jugador puede mirarlas en la base de datos.
* Máximo 6 jugadores y solo se entra en la sala de espera (lo garantizan las reglas, con pruebas automáticas).
* La infraestructura (Firebase) se crea con **Terraform desde GitHub Actions**, con identidad federada: no hay claves guardadas en ningún sitio.

## Poner en marcha

Sigue **[docs/SETUP.md](docs/SETUP.md)** (unos 20 minutos, casi todo copiar y pegar).

## Desarrollo y pruebas

Requisitos: Node 22 y Java 17+ (para el emulador de la base de datos).

```bash
npm ci
npm run build        # empaqueta el SDK de Firebase en public/js/vendor/
npm run emulators    # emuladores + web en http://localhost:5000/?emu
npm test             # lógica + reglas de seguridad + partidas de 2-6 «móviles» con Playwright
```

`?emu` en la dirección hace que la web use el emulador local en vez de Firebase. Si el Chromium de Playwright no está instalado: `npx playwright install chromium` (o `CHROMIUM_PATH=/ruta/a/chrome`).

| Prueba | Qué comprueba |
|---|---|
| `tests/game.test.mjs` | Puntuación, combo, fin de ronda y traspaso de control (lógica pura) |
| `tests/rules.test.mjs` | 34 comprobaciones de las reglas de seguridad (tope de 6, secretos, toques con hora del servidor, traspaso…) |
| `tests/cleanup.test.mjs` | El script que borra salas de más de 24 h |
| `tests/e2e.test.mjs` | Partidas completas con navegadores reales: 3 y 6 jugadores, combo, empates, revancha, recarga, traspaso con el controlador caído, 7.º jugador rechazado |

## Estructura

```
public/                 web estática (Firebase Hosting), sin paso de compilación salvo el SDK
  js/net.js             Firebase: identidad anónima, salas, presencia, toques
  js/game.js            lógica del controlador y reglas del juego
  js/ui.js, main.js     pantallas y flujo
  js/songs.js, themes.js  canciones (iTunes/Deezer) y temáticas
database.rules.json     reglas de seguridad de la base de datos
bootstrap/              Terraform de un solo uso (Cloud Shell): estado, cuenta de despliegue, identidad federada
infra/                  Terraform que aplica GitHub Actions: proyecto Firebase, web, base de datos, auth anónima
.github/workflows/      ci · infra · deploy · cleanup
```
