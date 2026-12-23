# Plan de mejora — Finanzas personales

> Documento vivo. Si sos un agente (o una persona) retomando este trabajo: **leé esto completo antes de tocar código** y marcá con `[x]` lo que vayás terminando, agregando una nota en "Bitácora" al final.

## Contexto

App personal para llevar control de presupuestos, tarjetas de crédito, cuotas y gastos. La usa una sola persona desde un **iPhone**.

- La versión original (backend en Render + Flutter web en Firebase Hosting) se hizo en pocos días y tiene varios errores. Se conserva intacta como respaldo:
  - `finanzas/Back` → repo `JosDamQ/finanzas-back` (sigue desplegado en Render)
  - `finanzas/front` → repo `JosDamQ/finanzas-front` (Flutter, sigue en Firebase Hosting)
- La versión nueva vive en:
  - `finanzas/api` → repo `JosDamQ/finanzas-api` (este repo; parte del `main` de finanzas-back)
  - `finanzas/web` → repo `JosDamQ/finanzas-web` (React nuevo)

## Reglas que no se negocian

1. **Todo tiene que ser gratis.** Hosting, notificaciones, todo. Si algo no se puede hacer gratis, no se hace. **Nada de IA** (las APIs cuestan).
2. **Web primero.** No hay cuenta de Apple Developer ($99), así que no hay app nativa de iOS. La app real es la web instalada en la pantalla de inicio del iPhone (PWA). Nada que dependa de iOS nativo (push de FCM nativo, `local_auth`, etc.).
3. **La base de datos (MongoDB Atlas) es compartida con la versión vieja** mientras dure la transición. Por eso:
   - Los cambios de esquema tienen que ser **aditivos** (agregar campos/colecciones, no renombrar ni borrar).
   - Las migraciones **copian**, no mueven ni borran datos.
   - Antes de cualquier migración: respaldo (`mongodump`).
4. El formato de respuesta de la API se mantiene `{ success, message, data }` para que la app de Flutter vieja siga funcionando contra el back nuevo durante la transición.
5. Mensajes al usuario en **español**.

## Decisiones tomadas

| Tema | Decisión |
|---|---|
| Front | Reescribir en **React + Vite + TypeScript** como PWA (`finanzas/web`). Flutter queda como respaldo. |
| Hosting | **Vercel** para front y back, ambos bajo el mismo dominio (el front redirige `/api/*` al back) para que Safari no bloquee la cookie de sesión. |
| Base de datos | MongoDB Atlas (el mismo cluster de hoy, plan gratis). |
| Login | **Face ID con passkeys (WebAuthn)** + correo/contraseña como respaldo. Las dos opciones siempre disponibles. |
| Sesión | JWT de **15 días** (desde que iniciás sesión), en cookie `httpOnly`. Durante la transición también se acepta `Authorization: Bearer`. |
| Notificaciones | **Web Push** (VAPID, librería `web-push`). Funciona en iPhone desde iOS 16.4 si la web está agregada a la pantalla de inicio. Se quita Firebase. |
| Jobs | **Vercel Cron**, una vez al día (9:00 a. m. Guatemala = 15:00 UTC). |
| IA | **No.** Parser de reglas en español + la app aprende comercio → categoría. |
| Captura rápida | **Atajos de iOS** (automatización de Wallet/Apple Pay, doble toque atrás, Siri con dictado) que llaman a la API con una llave personal. |

## Arquitectura objetivo

```
iPhone (web instalada en pantalla de inicio)
   │
   ├─ Front React ───► finanzas-web en Vercel
   │                       │  /api/*  (rewrite)
   │                       ▼
   ├─ Atajos de iOS ──► finanzas-api en Vercel ──► MongoDB Atlas
   │                       │
   └─ Notificaciones ◄── Web Push + Vercel Cron diario
```

## Variables de entorno (api)

| Variable | Para qué | Estado |
|---|---|---|
| `URI_MONGO` | Conexión a Atlas (la misma de Render) | ya existe |
| `SECRET_KEY` | Firmar los JWT (puede ser la misma de Render) | ya existe |
| `PORT` | Solo para correr local | ya existe (no se usa en Vercel) |
| `FIREBASE_*` | Push viejo de FCM | **ya no se usa** (no ponerla en Vercel) |
| `APP_ORIGIN` | URL del front (CORS y passkeys), ej. `https://finanzas-web.vercel.app`. Varias separadas por coma. | nueva |
| `WEBAUTHN_RP_ID` | Dominio de las passkeys. Vacío = se toma de `APP_ORIGIN`. **Si cambia, hay que registrar Face ID de nuevo.** | nueva, opcional |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` | Web Push. Ya generadas en el `.env` local del dueño (copiarlas tal cual a Vercel). | nuevas |
| `VAPID_SUBJECT` | `mailto:…` o URL https. Vacío = se usa `APP_ORIGIN`. | nueva, opcional |
| `CRON_SECRET` | Vercel lo manda solo en el cron. Ya generado en el `.env` local. | nueva |

---

## Fase 1 — Back: base sólida y en Vercel

### 1.1 Manejo de errores
- [x] Manejador global de errores (`AppError` + middleware) y `asyncHandler` para no repetir try/catch.
- [x] Todos los mensajes en español.
- [x] Login con un solo mensaje: "Correo o contraseña incorrectos" (no decir si el correo existe).
- [x] ID inválido (`CastError`) → 404/400, no 500.
- [x] Nunca devolver el hash de la contraseña (`toJSON` del modelo de usuario).
- [x] Mantener formato `{ success, message, data }`.

### 1.2 Sesión
- [x] JWT de 15 días, en cookie `httpOnly; Secure; SameSite=Lax` + se sigue aceptando `Bearer`.
- [x] `POST /users/logout` borra la cookie.
- [x] Emails en minúsculas y sin espacios al registrar y al iniciar sesión (con soporte para correos viejos guardados con mayúsculas).
- [x] Límite de intentos de login (guardado en Mongo, porque en serverless la memoria no se comparte).

### 1.3 Face ID con passkeys
- [x] Endpoints de registro y login con WebAuthn (`@simplewebauthn/server`).
- [x] Challenges guardados en Mongo con TTL.
- [x] Varias passkeys por usuario; listarlas, renombrarlas y borrarlas. Rutas en `/api/v1/passkeys`.
- [x] Correo/contraseña sigue funcionando siempre.

### 1.4 Tarjetas y cuotas
- [x] Un solo módulo para calcular deuda/disponible (hoy está copiado 3 veces y no cuadra).
- [x] Usar el **ciclo de la tarjeta** (de fecha de corte a fecha de corte), no el mes calendario.
- [x] Alertas de 50 % y 90 % **una sola vez por ciclo**, al cruzar el umbral.
- [x] **Editar tarjeta** (nombre, alias, límite, límite de cuotas, día de corte, día de pago, tipo de cambio) con actualización parcial.
- [x] Editar transacciones y cuotas (hoy solo se pueden borrar).
- [x] Tipo de cambio configurable por tarjeta (se cambia al editar la tarjeta).
- [ ] (Opcional: tomarlo del servicio público del Banguat; verificar que exista y sea gratis).

### 1.5 Notificaciones Web Push
- [x] Colección de suscripciones por dispositivo.
- [x] Endpoints en `/api/v1/notifications`: `public-key`, `status`, `subscribe`, `unsubscribe`, `test`. Los dispositivos que ya no existen (410) se borran solos.
- [x] Quitar `firebase-admin` y las variables `FIREBASE_*`.

### 1.6 Jobs (Vercel Cron)
- [x] `GET /api/v1/cron/daily` protegido con `CRON_SECRET`; `vercel.json` lo programa a las 15:00 UTC (9:00 Guatemala). En el plan gratis Vercel puede ejecutarlo en cualquier momento dentro de esa hora. Corre una sola vez por día (colección `jobruns`). Local: `pnpm cron:daily`.
- [x] Recordatorio de pago de tarjeta 3 días antes y el mismo día (zona horaria `America/Guatemala`).
- [x] Día 1 del mes: crear el presupuesto copiando el más reciente (todo "no pagado") y notificar. Si ya existía, solo avisa; si nunca hubo, invita a crearlo.

### 1.7 Adaptar a Vercel
- [x] Separar la app de Express de `listen()` para que Vercel la use como función.
- [x] Reutilizar la conexión a Mongo entre invocaciones.
- [x] `index.js` exporta la app (Vercel la usa como función con su soporte de Express) y solo levanta servidor + jobs cuando se corre directo. Local sigue con `pnpm dev`.
- [ ] **Verificar en el primer deploy** que Vercel detecte Express y use `index.js`; si no, agregar `api/index.js` que exporte la app + rewrite en `vercel.json`.

### 1.8 Limpieza y tests
- [x] Quitar dependencias sin uso: `moment`, `handlebars`, `multer`, `nodemailer`.
- [x] Quitar `firebase-admin` y `node-cron`. (El endpoint `PUT /users/fcm-token` se deja solo para que la app de Flutter no falle; ya no se usa.)
- [x] Tests (`node:test`) de lo delicado: login, cálculo de deuda, ciclo de corte.

---

## Fase 2 — Back: registrar gastos sin esfuerzo ✅

> Pendiente de verificar con el iPhone real: nombres exactos de las variables de Wallet en Atajos y que lleguen los 3 datos.

### 2.1 Movimientos generales
- [x] Movimientos = la colección `transactions` de siempre **extendida** (decisión: en vez de crear `movements` y copiar, se agregaron campos opcionales; así la app de Flutter sigue funcionando y no hace falta migrar). Campos nuevos: tipo, comercio, categoría, **forma de pago** (`credit_card`/`debit`/`cash`/`transfer`), origen, estado, `budgetLink`, `raw`. Documentos viejos = compra con tarjeta.
- [x] El **origen se llena solo** según por dónde entró: `manual`, `apple_pay`, `voice`, `shortcut`, `budget` (al pagar un renglón del presupuesto). El usuario nunca lo escoge.
- [x] ~~Script que copia transacciones a `movements`~~: ya no hace falta (ver arriba).
- [x] El cálculo de deuda de tarjetas lee los movimientos con tarjeta (los ingresos a la tarjeta = reembolsos, restan).

### 2.2 Categorías
- [x] Lista base en código (`categories.defaults.js`, con palabras clave para el parser) + personalizadas por usuario (`/api/v1/categories`). Al borrar una propia, sus movimientos pasan a "otros".

### 2.3 Presupuesto conectado a lo real
Cómo funciona:
- El **presupuesto sigue siendo el plan** (lo que pensás gastar). Los **movimientos son lo que de verdad gastaste**. Son cosas distintas; los movimientos **no se agregan como renglones** del presupuesto.
- Cada renglón del presupuesto tiene una categoría (ej. "Comida — Q800").
- Cada movimiento suma al renglón de su categoría en la quincena que le toca por fecha (1–15 → primera, 16–fin → segunda).
- En el presupuesto se ve por renglón: **planeado Q800 · gastado Q530 · te quedan Q270**.
- Lo que no cae en ningún renglón aparece en **"Sin presupuestar"**, para ver por dónde se va el dinero.
- Pagos fijos (Internet, Spotify): al marcarlos "pagado" en el presupuesto se crea el movimiento solo, para no registrarlo dos veces.

Tareas:
- [x] Los renglones del presupuesto ya tenían `category`; se usa para cruzar con los movimientos ("General"/"otros" = sin categoría, solo se ligan por pago directo).
- [x] `GET /budgets/:id/summary` y `GET /budgets/current/summary`: por renglón planeado/gastado/restante, por sección ingreso recibido, sin presupuestar por categoría y **libre para gastar** = ingreso − ahorro − Σ comprometido − sin presupuestar, donde comprometido = lo pagado si el renglón ya se pagó (si sobró, vuelve a lo libre) o máx(planeado, gastado) si no. Un renglón marcado pagado sin movimiento cuenta lo planeado (compatibilidad).
- [x] `POST /budgets/:id/expenses/:expenseId/pay` (forma de pago, tarjeta, monto opcionales) crea el movimiento ligado; `/unpay` lo borra. El front nuevo debe usar estos endpoints, no el PUT.

### 2.4 La app aprende
- [x] Reglas por usuario comercio/descripción corta → categoría + forma de pago + tarjeta (`merchantrules`). Se aprenden al crear/confirmar/corregir un movimiento.

### 2.5 Parser en español (sin IA)
- [x] `src/modules/capture/parser.js`: monto ("1,200", "45,50", "3 mil", Q/$), moneda, fecha (ayer/antier), forma de pago y tarjeta por nombre/alias, categoría (aprendido > palabras clave, gana la frase más larga), ingreso vs. gasto, descripción limpia.
- [x] 17 casos en `test/parser.test.js`. Agregar ahí cualquier frase real que falle.

### 2.6 Captura rápida
- [x] `POST /api/v1/capture/text` (voz/texto), `POST /api/v1/capture/apple-pay` (monto/comercio/tarjeta de Wallet) y `GET /api/v1/capture/remaining` ("¿cuánto me queda?"). Autenticados con llave personal (`X-Api-Key` o `Bearer fin_…`) o con sesión.
- [x] Llaves personales en `/api/v1/api-keys` (máx. 10, se guardan con hash SHA-256, la completa se ve una vez). Queda "por revisar" si no reconoce la categoría o la tarjeta de crédito; si no, se confirma sola.

### 2.7 Bandeja "Por revisar"
- [x] `GET /movements?status=review`, `GET /movements/review-count`, `POST /movements/:id/confirm` (con correcciones).

### 2.8 Atajos de iOS (guía para armarlos)
- [x] Guía paso a paso en [`docs/ATAJOS.md`](docs/ATAJOS.md): automatización de Wallet → `/capture/apple-pay`. (Solo detecta pagos con Apple Pay.)
- [x] "Registrar gasto": Dictar texto → `/capture/text`, con doble toque atrás y Siri.
- [x] "¿Cuánto me queda?" → `/capture/remaining`.

---

## Fase 3 — Front nuevo en React (`finanzas/web`)

Stack: Vite + React + TypeScript, TanStack Query, React Router, `vite-plugin-pwa` (service worker propio en `src/sw.ts` para push). **Estilos con CSS plano y variables** (`src/styles.css`) en vez de Tailwind: son pocas pantallas y así no hay otra dependencia.

- [x] **Antes de programar:** diseño para aprobar → opción C (blanco/azul cobalto, Manrope) con login estilo B.
- [x] Barra inferior: Inicio · Movimientos · ＋ · Presupuesto · Tarjetas.
- [x] Login: botón grande de Face ID + correo/contraseña; errores visibles.
- [x] Inicio: "Te quedan Q X esta quincena" (anillo), bandeja por revisar, tarjetas, últimos movimientos.
- [x] ＋ Agregar: frase o dictado ("45 almuerzo con la gold") que se interpreta en vivo con `POST /capture/parse` (no guarda), monto, categoría con emoji, forma de pago.
- [x] Movimientos: semana/quincena/mes, gráfica de barras por categoría vs. plan, filtros, lista por día, bandeja "por revisar" (confirmar enseña a la app).
- [x] Presupuesto: quincenas, ingreso y ahorro editables, planeado vs. real, marcar pagado con monto real y forma de pago, copiar mes, editar renglones.
- [x] Tarjetas: dibujadas según red (Visa/Mastercard/Amex, `network` nuevo), disponible normal y de cuotas, corte/pago, consumos, cuotas con progreso y pagar, nueva cuota; **editar tarjeta**.
- [x] Ajustes: Face ID, notificaciones (activar/probar + instrucciones de iPhone), llaves de Atajos, categorías propias, cerrar sesión. (El tipo de cambio se edita en cada tarjeta.)
- [x] Tema oscuro/claro según el sistema, formato "Q1,234.50", respetar notch y barra inferior.
- [ ] Pantalla para crear cuenta (el back ya tiene `/users/register`; por ahora solo hay un usuario).

Para probar sin tocar Atlas: `pnpm dev:local` en `api/` (Mongo en memoria con datos de ejemplo, usuario `demo@finanzas.test` / `demo-1234`) y `pnpm dev` en `web/` (proxy de `/api` a `localhost:3200`).

---

## Fase 4 — Despliegue y migración (junto con el dueño)

Pasos que **solo el dueño** puede hacer están marcados con 👤.

- [x] Respaldo de Atlas (`mongodump`) → `finanzas/respaldos/atlas-2026-12-20/` (fuera de los repos).
- [x] Subir código a GitHub.
- [x] 👤 Crear cuenta de Vercel con GitHub y autorizar.
- [x] Importar `finanzas-api` en Vercel; 👤 pegar variables de entorno. → **https://finanzas-api-blond.vercel.app** (entrada `api/index.js` + rewrite en `vercel.json`; `web-push` se carga con `import()` porque Vercel no permite `require()` de módulos ES).
- [ ] 👤 Revisar en Atlas → Network Access que acepte conexiones de Vercel (`0.0.0.0/0`, como ya debe estar por Render).
- [x] Importar `finanzas-web`, configurar rewrite de `/api`. → **https://finanzas-web-hazel.vercel.app**; `APP_ORIGIN` del back = esa URL (también es el dominio de Face ID: si se cambia de dominio hay que registrar Face ID de nuevo).
- [ ] (Opcional, durante la transición) apuntar la app de Flutter al back nuevo.
- [ ] 👤 En el iPhone: Safari → Compartir → "Agregar a pantalla de inicio"; registrar Face ID; activar notificaciones; mandar prueba.
- [ ] 👤 Armar los Atajos con la guía.
- [ ] Después de unos días funcionando: apagar Render y Firebase Hosting.

---

## Notas técnicas (leer antes de cambiar cosas)

- **Cuotas y disponible normal** (`src/modules/creditCards/cardMath.js`): cuotas esperadas = cortes pasados desde la compra + 1 (la del ciclo actual). Las pendientes (esperadas − pagadas) ocupan el disponible normal hasta marcarlas pagadas. Antes se usaba el mes calendario y se "olvidaban" cuotas atrasadas. Si el dueño prefiere otro criterio, se cambia solo ahí (hay tests en `test/cardMath.test.js`).
- **Fechas** se interpretan en hora de Guatemala (UTC−6) aunque el servidor esté en UTC.
- **Login y registro devuelven el token también en el cuerpo** solo para la app de Flutter vieja (usa `Bearer`). Quitarlo cuando se apague Flutter; el front nuevo usa solo la cookie `httpOnly`.
- **Índices nuevos** (se crean solos al conectar): email único sin importar mayúsculas, un presupuesto por usuario/mes, TTL de intentos de login. Si la base vieja tuviera duplicados, Mongoose solo registra el error y la app sigue funcionando.
- **Librerías ESM** (`@simplewebauthn/server`, `web-push`) se usan a través de adaptadores en `src/services/` para poder simularlas en los tests.
- **Face ID en el front:** usar `@simplewebauthn/browser`. Flujo: `POST /passkeys/login/options` → `startAuthentication({ optionsJSON: data.options })` → `POST /passkeys/login/verify` con `{ challengeId, response }`. Registro igual con `register/*` y `startRegistration`.
- **Push en el front:** el service worker recibe `{ title, body, url, tag, type }` y al tocar la notificación abre `url`.
- **Tests:** `pnpm test`. `test/e2e.test.js` usa `mongodb-memory-server` (Mongo temporal), nunca la base real.

- **Movimientos y tarjetas**: `paymentMethod` vacío en documentos viejos = `credit_card`. Los gastos capturados con tarjeta **no** se bloquean por límite (ya pasaron); la ruta vieja `POST /credit-cards/:id/transactions` sí valida el disponible.
- **Fechas de movimientos**: un `date` tipo `AAAA-MM-DD` se guarda a mediodía de Guatemala para que no cambie de día.

## Bitácora

- **2026-12-20** — Análisis completo del código viejo y plan aprobado. Creados `finanzas/api` (desde `main` de finanzas-back) y `finanzas/web` (plantilla Vite React TS), ambos privados en GitHub.
- **2026-12-20** — Fase 1 avanzada: 1.1 errores, 1.2 sesión (sin passkeys aún), 1.4 tarjetas (cálculo único por ciclo, alertas una vez por ciclo, editar tarjeta/transacción/cuota, deshacer pago de cuota), 1.7 adaptación a Vercel (falta verificar en deploy), 1.8 limpieza + 41 tests pasando. Pendiente de Fase 1: 1.3 passkeys, 1.5 Web Push, 1.6 Vercel Cron.
- **2026-12-20** — **Fase 1 terminada en código**: passkeys (Face ID), Web Push (sin Firebase), job diario con Vercel Cron. 45 tests pasando. Repos `finanzas-api` y `finanzas-web` ahora públicos. Commits solo con el nombre del dueño (sin Co-Authored-By). Falta verificar en el primer deploy (Fase 4): que Vercel use `index.js`, conexión real a Atlas, Face ID y push desde el iPhone. Nada se ha probado aún contra la base real.
- **2026-12-20** — **Fase 2 terminada (back)**: movimientos (extendiendo `transactions`), categorías + aprendizaje, parser en español, captura con llave personal (texto, Apple Pay, "cuánto me queda"), bandeja por revisar, presupuesto vs. real y pagar renglones, guía de Atajos. 74 tests pasando. Siguiente: Fase 3 (front React), empezando por el diseño para aprobar.
- **2026-12-20** — Diseño: el usuario eligió la opción C (blanco/azul cobalto) con cambios: login estilo B, tarjetas dibujadas como Visa/Mastercard/Amex (campo nuevo `network` en tarjetas, `null` en las viejas), Movimientos con gráfica de barras por categoría y emojis, presupuesto con ingreso/ahorro editables y hoja "Marcar pagado" con monto real. Renglón pagado con menos de lo planeado libera la diferencia.
- **2026-12-20** — **Fase 3 terminada (front)**: todas las pantallas del diseño C en React, probadas en vista de iPhone contra el back local (login con error visible, agregar por frase, confirmar pendiente, marcar pagado con menos libera lo libre, pagar cuota, crear llave, tema claro y oscuro). Back: `network` en tarjetas, `POST /capture/parse`, ajuste de lo comprometido y `pnpm dev:local`. 77 tests pasando. Siguiente: Fase 4 (deploy en Vercel con el dueño).
- **2026-12-20** — Fase 4 en curso: respaldo de Atlas hecho; back y front en Vercel y funcionando (health, login contra Atlas, CORS, opciones de Face ID por el dominio del front). Falta: 👤 instalar en el iPhone, Face ID, notificaciones, Atajos y luego apagar Render/Firebase.
- **2026-12-20** — Cambios pedidos tras probar en el iPhone: **el presupuesto va aparte de los gastos, como la app vieja** (pisto para gastar = ingreso − renglones − ahorro; el check solo marca pagado, sin registrar movimientos ni tocar tarjetas; "¿cuánto me queda?" de Siri usa esa misma cuenta). Inicio muestra el pisto de la quincena actual y lo que falta pagar. Movimientos ya no compara contra el plan. Deslizar a la izquierda un gasto con tarjeta lo marca pagado (baja la deuda), con botón también en la hoja. Compartir presupuesto como imagen con el formato de la app vieja. Arreglo de hojas/campos que se salían de la pantalla en el iPhone. Las rutas `/budgets/:id/summary` y `.../pay` siguen en el back pero el front ya no las usa.
- **2026-12-20** — Cuotas: una cuota se debe solo cuando un corte la cobra (antes contaba también la del ciclo actual y salían 2 pendientes en vez de 1). Fechas guardadas sin hora ya no se corren al día anterior.
- **2026-12-20** — Cuotas (ajuste con el dueño, cuadrado contra el banco): la primera cuota se cobra desde la compra y luego una por cada corte → cobradas = máx(1, cortes pasados). Test con el caso real de la Visa Gold: disponible Q3,190.17.
- **2026-12-20** — Siri: nuevo `POST /capture/card` (disponible o cuotas de una tarjeta por nombre/alias; sin nombre, todas). Guía ATAJOS.md con la URL real y el Atajo 4 "Mi tarjeta". Siguiente: el dueño arma los Atajos en el iPhone.
- **2026-12-20** — El dueño armó los 4 Atajos en el iPhone (Cuánto me queda, Mi tarjeta, Registrar gasto, Apple Pay). iOS nuevo: disparador "Wallet", variables Cantidad / Comercio / Tarjeta o pase; usar Solicitar entrada, no Dictar texto. Falta: confirmar con un pago real de Apple Pay; luego apagar Render y Firebase.
- **2026-12-20** — Estado de cuenta por corte: cada tarjeta trae `statement` (lo que toca pagar en la próxima fecha = consumos hasta el corte de ese pago + cuotas que ese corte cobró; lo de después del corte va al pago siguiente). Recordatorio de pago con monto y sin aviso si no se debe nada de ese corte. Siri "Mi tarjeta" dice cuánto y cuándo. Web: tarjeta separa "Para pagar el X" / "Después del corte"; fechas guardadas sin hora se muestran en su día.
- **2026-12-20** — Inicio: las tarjetas pasan a un carrusel deslizable (antes solo salían 2).
- **2026-12-21** — Categorías por usuario: crear, editar (también las base), eliminar y restaurar. Eliminar = `hidden` (campo nuevo, aditivo): no se ofrece ni se adivina, los movimientos viejos no cambian; una propia sin uso se borra. "Otros" no se elimina. Web: pantalla Ajustes → Categorías.
- **2026-12-21** — Inicio: "Te falta pagar" muestra todo el mes agrupado por quincena (lo de la primera sale como atrasado desde el 16), con alto máximo y scroll propio.
- **2026-12-22** — Historial: `GET /movements/monthly` (6 meses) y filtro `owed=1`; fechas guardadas sin hora cuentan en su día (antes caían un día antes). Web: Movimientos con flechas por semana/quincena/mes, gráfica "Gastado por mes", sin tope de 200 y filtro "Por pagar" de cualquier mes; Inicio arrastra lo no pagado de presupuestos pasados como atrasado.
- **2026-12-22** — Tarjetas (lista y detalle): "Total a pagar" = todo lo que se debe hoy (próxima fecha + después del corte), sin las cuotas futuras.
- **2026-12-22** — "Ya la pagué completa": `POST /credit-cards/:id/pay-all` marca consumos pendientes y cuotas ya cobradas; recibe el total que vio el usuario y no marca nada si cambió (409).
- **2026-12-22** — Web: en Cuotas, "Deshacer último pago" (usa `/installments/:id/unpay`) y "Ver terminadas".
- **2026-12-22** — Cuotas: desglose con la fecha de cada pago (`dueDates` y `payments`) y eliminar. "Ya pagué lo del {fecha}": `pay-all` con `scope: 'statement'`. Corregido: con el corte abierto, el estado de cuenta ya no cuenta cuotas que el banco aún no cobra.
- **2026-12-22** — Web: editar una compra en cuotas desde su detalle (usa `PATCH /installments/:id`, conserva los pagos). La fecha de compra decide en qué pago cae la primera cuota.
