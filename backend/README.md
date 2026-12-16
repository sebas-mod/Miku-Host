# Backend de Miku Host

Servicio API separado del Express/tRPC que viene con el starter Expo. Implementado con Fastify y PostgreSQL. No usa ni migra la base MySQL del starter.

## Requisitos

Node.js 22 o superior, pnpm 9 y PostgreSQL 15 o superior. En desarrollo, copia `.env.example` a `.env` bajo `backend/` y configura `DATABASE_URL`, `MIGRATION_DATABASE_URL`, `JWT_SECRET` y `OWNER_BOOTSTRAP_PASSWORD`. `DATABASE_URL` es la cuenta de runtime; `MIGRATION_DATABASE_URL` es una credencial administrativa, solo para migraciones. No guardes el archivo `.env` ni secretos reales en Git.

Genera un `JWT_SECRET` aleatorio de al menos 32 bytes. Para producción se exigen 48 caracteres. La contraseña inicial debe ser única y elegida para el entorno; el código nunca contiene una contraseña inicial. La especificación entregada ya había expuesto una contraseña temporal en texto plano. Rótala antes de desplegar; el primer inicio obliga al cambio de contraseña.

## Desarrollo

Desde la raíz del repo:

```sh
pnpm backend:migrate
pnpm backend:seed-owner
pnpm backend:dev
```

El servicio local escucha en `0.0.0.0:3001`. `/health` es público. Las rutas `/auth/*` cubren registro, login, rotación de refresh y cambio de contraseña. Las rutas `/admin/*` verifican permisos desde PostgreSQL. MK se contabiliza con un ledger de doble entrada; las concesiones requieren un `Idempotency-Key` para que un reintento del cliente no duplique el movimiento.

Para compilar y arrancar el bundle de producción desde la raíz: `pnpm backend:build` y `pnpm backend:start`. El artefacto sale en `dist/backend/server.mjs`.

La cuenta `SebasMD` solo se crea por el comando de bootstrap si aún no hay OWNER y `OWNER_BOOTSTRAP_PASSWORD` está presente. El script guarda un hash bcrypt, obliga a cambiarlo en el primer acceso y crea las cuentas del sistema.

## Migraciones y producción

Las migraciones viven en `migrations/`. `backend:migrate` usa `MIGRATION_DATABASE_URL`, crea `schema_migrations` y aplica cada versión una sola vez. La primera migración crea el rol sin login `miku_host_api` y limita sus privilegios. Crea mediante el proveedor un usuario de conexión para la API y concédele membresía en ese rol; usa sus credenciales exclusivamente en `DATABASE_URL`. El rol de runtime solo recibe `INSERT` sobre los campos básicos al registrar, y `UPDATE` de las columnas que usan los handlers de login, contraseña y roles. No puede actualizar ni borrar asientos del ledger ni eventos de auditoría; el trigger protegido aplica saldos. Las migraciones futuras deben extender los grants explícitamente. Antes de desplegar, usa una base PostgreSQL nueva y revisa el backup/restore del proveedor.

En producción, establece `NODE_ENV=production`, los dos DSN separados con TLS validado, `JWT_SECRET` largo, `DATA_ENCRYPTION_KEY` y un `OWNER_BOOTSTRAP_PASSWORD` temporal. Ejecuta migración y bootstrap desde un job de despliegue, luego elimina la variable de bootstrap y rota la contraseña. Configura `TRUST_PROXY_HOPS` solo con el número real de proxies confiables que preceden al servicio y `CORS_ORIGINS` como lista separada por comas. La API no se considera lista si la base falla: el proceso requiere conexión al iniciar.

## Rutas de etapa 2

- `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/change-password`
- `GET /me`
- `GET /admin/users` (permiso `VIEW_USERS`)
- `POST /admin/sub-admins`, `DELETE /admin/sub-admins/:userId` (solo OWNER)
- `POST /admin/credits/grant` (permiso `GRANT_CREDITS`)
- `GET /credits/balance`, `GET /credits/ledger`, `POST /credits/daily-reward`
- `GET /admin/audit` (solo OWNER)

Para la etapa 2, `SUSPEND_BOTS` queda registrado como permiso, pero el módulo de bots se agrega más adelante. Solicitudes de contraseña olvidada requieren un proveedor de correo/entrega de enlaces; el flujo de emisión no se activa hasta configurar esa dependencia.

## Rutas de etapa 3

- `GET /credits/transactions?limit=50&offset=0`: historial autenticado de la cuenta propia. `limit` acepta 1–100 y `offset` 0–10000.
- `GET /credits/transactions/:transactionId`: detalle propio; una transacción ajena responde `404`.
- `GET /admin/credits/transactions?username=&kind=&limit=50&offset=0`: consulta global, solo OWNER; admite filtros por usuario y tipo.
- `GET /admin/credits/transactions/:transactionId`: detalle global con asientos, solo OWNER.
- `POST /admin/credits/adjust`: solo OWNER. Requiere `Idempotency-Key` (16–200 caracteres) y cuerpo `{ "username", "direction": "CREDIT"|"DEBIT", "amount": 1..10000, "reason" }`. La razón tiene 3–280 caracteres. El movimiento es balanceado, inmutable y auditado; el débito no permite saldo negativo.

## Límites del entorno actual

Este entorno de desarrollo no tiene PostgreSQL local ni una instancia externa conectada. El TypeScript y las pruebas unitarias se pueden ejecutar aquí. Las migraciones y las transacciones reales requieren `MIGRATION_DATABASE_URL` configurada por quien despliegue el backend. El starter de Expo usa su propio servicio Express en el puerto 3000; no se modifica en esta etapa.
