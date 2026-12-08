# Puesta en marcha

Necesitas: una cuenta de Google y este repositorio en GitHub. Todo lo demás son comandos para copiar y pegar.

## 0. Sobre la facturación (léelo antes)

Firebase tiene un plan gratuito (**Spark**) y uno de pago por uso (**Blaze**) que **incluye la misma cuota gratuita**. Para una partida entre amigos el gasto esperado es **0 €**: la base de datos mueve unos pocos KB por partida.

Lo que **podría** exigir Blaze (no he podido comprobarlo desde fuera de tu cuenta): crear la base de datos y activar la identidad anónima **por API**, que es lo que hace Terraform. Tienes dos caminos:

* **Con tarjeta (Blaze), todo automático** — sigue los pasos tal cual. Pon un aviso de gasto (paso 2) para dormir tranquilo.
* **Sin tarjeta (Spark)** — sigue los pasos, pero en el paso 4 añade las variables `MANAGE_DATABASE=false` y `MANAGE_AUTH=false`, y haz a mano estas dos cosas **una sola vez** en <https://console.firebase.google.com> (después de que se aplique la infraestructura, paso 5):
  1. *Build → Realtime Database → Crear base de datos* (modo bloqueado; las reglas las despliega el workflow). Copia su dirección (`https://….firebasedatabase.app`) y guárdala como variable `DATABASE_URL`.
  2. *Build → Authentication → Método de acceso → Anónimo → Activar*.

  Si Terraform se queja en el paso 5, léelo: el mensaje dice exactamente qué API pide facturación.

## 1. Repositorio

Crea el repositorio **público** `lesgueva/adivina-la-cancion` y sube este código (ya está hecho si estás leyendo esto en GitHub).

## 2. Proyecto de Google Cloud (Cloud Shell)

Abre <https://shell.cloud.google.com> (ya trae `gcloud` y `terraform`) y ejecuta, cambiando `ID` por algo único en minúsculas (p. ej. `adivina-luis-2026`):

```bash
export PROJECT=ID
gcloud projects create $PROJECT
gcloud config set project $PROJECT

# Solo si usas Blaze: enlaza tu cuenta de facturación
gcloud billing accounts list                                  # copia el ID de la cuenta
gcloud billing projects link $PROJECT --billing-account=XXXXXX-XXXXXX-XXXXXX
```

*(Opcional, recomendado con Blaze)* aviso de gasto: <https://console.cloud.google.com/billing> → *Presupuestos y alertas* → crear presupuesto de 1 €.

## 3. Bootstrap (una sola vez)

Crea el bucket del estado de Terraform, la cuenta de despliegue y la identidad federada de GitHub (solo este repositorio puede usarla):

```bash
git clone https://github.com/lesgueva/adivina-la-cancion.git
cd adivina-la-cancion/bootstrap
terraform init
terraform apply -var project_id=$PROJECT        # escribe «yes»
terraform output github_variables
```

La última orden imprime tres líneas: `GCP_PROJECT_ID`, `WIF_PROVIDER` y `DEPLOY_SA`. **No son secretos.** Guarda el directorio `bootstrap/` tal cual (Cloud Shell conserva tu carpeta personal); si lo perdieras solo tendrías que repetir este paso.

## 4. Variables y aprobación en GitHub

En el repositorio → **Settings**:

1. *Secrets and variables → Actions → pestaña **Variables** → New repository variable*: crea `GCP_PROJECT_ID`, `WIF_PROVIDER` y `DEPLOY_SA` con los valores del paso anterior.  
   (Sin tarjeta: añade también `MANAGE_DATABASE=false` y `MANAGE_AUTH=false`. Opcionales: `DATABASE_REGION` = `europe-west1` (por defecto), `us-central1` o `asia-southeast1`; `BUDGET_BILLING_ACCOUNT` para que Terraform cree el aviso de gasto.)
2. *Environments → New environment → `production`* → activa **Required reviewers** y añádete. Así, nada cambia en tu Google Cloud sin que pulses «Approve».

## 5. Primer despliegue

1. En *Actions → infra → Run workflow* (rama `main`). Tras el *plan*, el trabajo *apply* queda esperando: abre la ejecución, **Review deployments → Approve**.
2. Al terminar, el workflow **deploy** se lanza solo (o ejecútalo a mano) y publica la web y las reglas de seguridad.
3. La dirección de tu juego es `https://ID-app.web.app` (también aparece en el log de *infra*, salida `site_url`).

A partir de ahora: un cambio en `public/` o en las reglas → se despliega solo al llegar a `main`; un cambio en `infra/` → plan en el pull request, y *apply* previa aprobación al fusionarlo. Cada día a las ~04:17 UTC el workflow **cleanup** borra las salas de más de 24 h.

## 6. Probarlo de verdad

1. Móvil 1 (wifi): abre la web → *Crear partida* → elige temática → te da un código de 4 letras (o *Compartir enlace*).
2. Móviles 2 y 3 (uno con datos 5G, otro con otro wifi): *Unirme con código* (o abre el enlace).
3. El creador pulsa *Empezar*. Comprueba que los marcadores se actualizan en todos.
4. **Prueba del traspaso:** a mitad de una ronda, cierra del todo la pestaña del creador. En unos segundos otro jugador toma el control y la ronda sigue. Si la vuelves a abrir, vuelve a la partida como jugador.

## Problemas frecuentes

| Síntoma | Qué hacer |
|---|---|
| *infra* falla con «billing» / «requires billing» | Ese servicio necesita Blaze: enlaza facturación (paso 2) o usa el camino sin tarjeta (paso 0) |
| *infra* falla con `permission denied` al autenticarse | Revisa que las 3 variables del paso 4 estén bien y que el repositorio se llame exactamente `lesgueva/adivina-la-cancion` |
| *deploy*: «Todavía no hay infraestructura» | Aplica primero *infra* (paso 5.1) |
| La web dice «Falta la configuración de Firebase» | Se está sirviendo el repositorio sin desplegar: usa la dirección de Hosting (o `?emu` con emuladores en local) |
| «No pude cargar canciones de internet» | iTunes y Deezer no respondieron: otra red, espera un minuto, o menos bloqueadores de contenido |
| «La partida está llena» / «ya ha empezado» | Máximo 6 jugadores y solo se entra antes de empezar (quien ya estaba dentro puede volver siempre) |

## Qué pasa si…

* **…se va quien creó la partida:** otro jugador (el más antiguo entre los conectados) toma el control a los pocos segundos (hasta ~20 s si el móvil se quedó colgado sin avisar).
* **…se cierra la página de un jugador (p. ej. iOS):** al volver a abrir la web entra solo en su partida, con la misma identidad y sus puntos.
* **…alguien intenta hacer trampas:** las reglas de la base de datos impiden escribir puntos, leer respuestas, tocar dos veces, falsear la hora o entrar a media partida (34 comprobaciones automáticas en `tests/rules.test.mjs`).
