# finanzas-api

API de la app de finanzas personales (Express 5 + MongoDB). Versión nueva; la vieja sigue en `finanzas-back`.

> **Plan, reglas y avance:** [PLAN.md](PLAN.md). Leelo antes de trabajar aquí.

## Correr local

```bash
pnpm install
cp .env.example .env   # y llenar URI_MONGO y SECRET_KEY
pnpm dev               # http://localhost:3200/api/v1/health
pnpm test              # tests (usa un Mongo temporal en memoria, no toca la base real)
pnpm cron:daily        # corre el job diario a mano
```

## Estructura

```
index.js                 entrada: exporta la app (Vercel) o levanta el servidor (local)
config/                  env, app de Express, conexión a Mongo (reutilizable en serverless)
src/utils/http.js        AppError, asyncHandler, send() → { success, message, data }
src/middleware/          auth (cookie o Bearer), validate (AJV), errorHandler
src/modules/users        registro, login (límite de intentos), logout, perfil
src/modules/budgets      presupuestos mensuales/quincenales, copiar mes
src/modules/creditCards  tarjetas, transacciones, cuotas; cardMath.js = cálculos puros
src/modules/passkeys     Face ID (WebAuthn)
src/modules/notifications Web Push (VAPID)
src/modules/jobs         job diario: recordatorios de pago y presupuesto del mes
src/services/            jwt (sesión 15 días), adaptadores de webauthn y web-push
test/                    unit + HTTP + punta a punta
```

## Endpoints (`/api/v1`)

| Método | Ruta | |
|---|---|---|
| GET | `/health` | |
| POST | `/users/register`, `/users/login`, `/users/logout` | sesión en cookie `session` (15 días) |
| GET | `/users/profile` | |
| GET/POST | `/budgets` | `?year=2027` |
| GET/PUT/DELETE | `/budgets/:id` | |
| POST | `/budgets/copy` | |
| GET/POST | `/credit-cards` | incluye disponible, deuda, ciclo y próximo pago |
| GET/PATCH/DELETE | `/credit-cards/:id` | PATCH = editar (solo lo que cambia) |
| POST | `/credit-cards/:id/transactions` | |
| PATCH/DELETE | `/credit-cards/transactions/:transactionId` | |
| POST | `/credit-cards/transactions/:transactionId/pay` | |
| POST | `/credit-cards/:id/installments` | `amountPerInstallment` opcional (se calcula) |
| PATCH/DELETE | `/credit-cards/installments/:installmentId` | |
| POST | `/credit-cards/installments/:installmentId/pay` · `/unpay` | |
| POST | `/passkeys/login/options` · `/passkeys/login/verify` | entrar con Face ID (sin sesión) |
| POST | `/passkeys/register/options` · `/passkeys/register/verify` | activar Face ID |
| GET/PATCH/DELETE | `/passkeys`, `/passkeys/:id` | administrar Face ID |
| GET | `/notifications/public-key`, `/notifications/status` | Web Push |
| POST | `/notifications/subscribe` · `/unsubscribe` · `/test` | |
| GET | `/cron/daily` | solo Vercel Cron (`Authorization: Bearer CRON_SECRET`) |

Autenticación: cookie `session` (front web) o `Authorization: Bearer <token>` (app Flutter vieja, durante la transición).
