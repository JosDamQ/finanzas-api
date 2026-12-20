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

## Fase 2 — Back: registrar gastos sin esfuerzo

### 2.1 Movimientos generales
- [ ] Colección `movements`: tipo (gasto/ingreso), monto, moneda, fecha, comercio, descripción, categoría, **forma de pago** (efectivo / débito / tarjeta + cuál), **origen** y estado (confirmado / por revisar).
- [ ] El **origen se llena solo** según por dónde entró: `manual` (desde la app), `apple_pay` (automatización de Wallet), `voz` (Atajo de dictado), `atajo` (otros Atajos). El usuario nunca lo escoge.
- [ ] Script que **copia** las transacciones de tarjeta existentes a `movements` (con respaldo antes).
- [ ] El cálculo de deuda de tarjetas lee los movimientos con forma de pago = tarjeta.

### 2.2 Categorías
- [ ] Lista base (comida, transporte, servicios, entretenimiento, salud, compras, etc.) + personalizadas, con ícono y color.

### 2.3 Presupuesto conectado a lo real
Cómo funciona:
- El **presupuesto sigue siendo el plan** (lo que pensás gastar). Los **movimientos son lo que de verdad gastaste**. Son cosas distintas; los movimientos **no se agregan como renglones** del presupuesto.
- Cada renglón del presupuesto tiene una categoría (ej. "Comida — Q800").
- Cada movimiento suma al renglón de su categoría en la quincena que le toca por fecha (1–15 → primera, 16–fin → segunda).
- En el presupuesto se ve por renglón: **planeado Q800 · gastado Q530 · te quedan Q270**.
- Lo que no cae en ningún renglón aparece en **"Sin presupuestar"**, para ver por dónde se va el dinero.
- Pagos fijos (Internet, Spotify): al marcarlos "pagado" en el presupuesto se crea el movimiento solo, para no registrarlo dos veces.

Tareas:
- [ ] Campo categoría en renglones del presupuesto (aditivo).
- [ ] Endpoint de resumen planeado vs. real por presupuesto/sección/renglón.
- [ ] Marcar pagado → crea movimiento.

### 2.4 La app aprende
- [ ] Reglas por usuario comercio → categoría; se actualizan cuando el usuario corrige una categoría.

### 2.5 Parser en español (sin IA)
- [ ] Entender frases como "45 almuerzo gold", "gasté 120 de gasolina en efectivo", "20 dólares spotify": monto, moneda, forma de pago (por nombre/alias de tarjeta), categoría (palabras clave + reglas aprendidas), descripción.
- [ ] Muchos tests con frases reales.

### 2.6 Captura rápida
- [ ] `POST /api/capture` autenticado con **llave personal** (generar/revocar desde Ajustes; se guarda hasheada).
- [ ] Acepta datos estructurados (Apple Pay: monto, comercio, tarjeta) o texto libre (voz).

### 2.7 Bandeja "Por revisar"
- [ ] Lo que entra automático queda "por revisar"; endpoints para confirmar/editar.

### 2.8 Atajos de iOS (guía para armarlos)
- [ ] Automatización de Wallet → cada pago con Apple Pay se manda a `/api/capture`. (Solo detecta pagos con Apple Pay, no con la tarjeta física.)
- [ ] "Registrar gasto": Dictar texto → `/api/capture`. Asignar a doble toque atrás y Siri.
- [ ] "¿Cuánto me queda?": Siri lee el disponible del presupuesto.

---

## Fase 3 — Front nuevo en React (`finanzas/web`)

Stack: Vite + React + TypeScript, Tailwind, TanStack Query, React Router, `vite-plugin-pwa`.

- [ ] **Antes de programar:** diseño de 3–4 pantallas para aprobar.
- [ ] Barra inferior: Inicio · Movimientos · ＋ · Presupuesto · Tarjetas.
- [ ] Login: botón grande de Face ID + correo/contraseña; errores visibles.
- [ ] Inicio: "Te quedan Q X esta quincena", pagos pendientes, próximas cuotas, últimos movimientos, resumen de tarjetas.
- [ ] ＋ Agregar: teclado del monto primero → categoría → forma de pago.
- [ ] Movimientos: lista por día, filtros, bandeja "por revisar".
- [ ] Presupuesto: quincenas, planeado vs. real por renglón, copiar mes.
- [ ] Tarjetas: disponible normal y de cuotas, corte/pago, consumos, cuotas con progreso y pagar; **editar tarjeta**.
- [ ] Ajustes: passkeys, notificaciones (activar/probar), guía de Atajos con llave personal, tipo de cambio, categorías.
- [ ] Tema oscuro/claro según el sistema, formato "Q 1,234.50", respetar notch y barra inferior.

---

## Fase 4 — Despliegue y migración (junto con el dueño)

Pasos que **solo el dueño** puede hacer están marcados con 👤.

- [ ] Respaldo de Atlas (`mongodump`).
- [ ] Subir código a GitHub.
- [ ] 👤 Crear cuenta de Vercel con GitHub y autorizar.
- [ ] Importar `finanzas-api` en Vercel; 👤 pegar variables de entorno.
- [ ] 👤 Revisar en Atlas → Network Access que acepte conexiones de Vercel (`0.0.0.0/0`, como ya debe estar por Render).
- [ ] Importar `finanzas-web`, configurar rewrite de `/api`.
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

## Bitácora

- **2026-12-20** — Análisis completo del código viejo y plan aprobado. Creados `finanzas/api` (desde `main` de finanzas-back) y `finanzas/web` (plantilla Vite React TS), ambos privados en GitHub.
- **2026-12-20** — Fase 1 avanzada: 1.1 errores, 1.2 sesión (sin passkeys aún), 1.4 tarjetas (cálculo único por ciclo, alertas una vez por ciclo, editar tarjeta/transacción/cuota, deshacer pago de cuota), 1.7 adaptación a Vercel (falta verificar en deploy), 1.8 limpieza + 41 tests pasando. Pendiente de Fase 1: 1.3 passkeys, 1.5 Web Push, 1.6 Vercel Cron.
- **2026-12-20** — **Fase 1 terminada en código**: passkeys (Face ID), Web Push (sin Firebase), job diario con Vercel Cron. 45 tests pasando. Repos `finanzas-api` y `finanzas-web` ahora públicos. Commits solo con el nombre del dueño (sin Co-Authored-By). Falta verificar en el primer deploy (Fase 4): que Vercel use `index.js`, conexión real a Atlas, Face ID y push desde el iPhone. Nada se ha probado aún contra la base real.
