# Requisitos de Miku Host

## Producto

- Aplicación Android con Expo/React Native/TypeScript, para alojar y administrar bots WhatsApp en modo local desde el celular. La arquitectura debe permitir modo VPS posterior sin rehacer pantallas.
- Identidad propia: fondo `#0A0507`, tarjetas `#1A0B0F`, rojo `#E11D48` (acentos `#FF3B4E`, `#FF6B7A`), texto `#B9F6CA` y `#D1FAE5`, secundario `#86B79A`, líneas `#3A1018`. Tipografías Orbitron y Rajdhani. Tarjetas y botones con esquinas diagonales, botones táctiles de al menos 44 px.
- Las imágenes de Miku no se incluyen por derechos de autor. El proyecto tendrá espacios reemplazables para imágenes propias.

## Etapas

1. Arquitectura, modelo `BotRunner`, datos y estructura de carpetas.
2. Backend Fastify + PostgreSQL propio: login, roles, créditos MK y auditoría.
3. Navegación y pantallas con datos de ejemplo.
4. Motor local Baileys, servicio Android en primer plano y Startup.
5. Integrar app y backend.
6. Pruebas, pulido, limitaciones y APK.
7. Modo VPS, agente y `RemoteRunner`, solo cuando se solicite.

## Reglas de backend

- Contraseñas con hash Argon2id o bcrypt; la contraseña de bootstrap se obtiene exclusivamente de `OWNER_BOOTSTRAP_PASSWORD`, nunca se codifica ni se escribe en el repositorio. El primer acceso obliga a cambiarla.
- El servidor verifica rol y permisos en cada petición. Esconder controles en la app no cuenta como seguridad.
- Los MK son moneda interna, sin cobros reales. El ledger es inmutable, doble entrada y con el saldo calculado por suma de asientos.
- Cada concesión de MK es atómica, valida monto positivo, máximo por envío y tope diario de sub-admin. Las acciones administrativas quedan auditadas.
- Nunca se registran contraseñas, tokens ni valores secretos. Toda entrada se valida y cada consulta SQL se parametriza.
- El servicio de esta etapa es independiente del backend Express/MySQL incluido por el starter de Expo. El backend de Miku Host usa PostgreSQL externo con `DATABASE_URL`.

## Etapa 2 en curso

- Roles: `OWNER`, `SUB_ADMIN`, `USER`. El OWNER asigna/quita sub-admins y permisos; el sub-admin solo recibe los permisos marcados. El usuario normal administra únicamente sus recursos.
- Permisos de sub-admin: `GRANT_CREDITS`, `VIEW_USERS` y `SUSPEND_BOTS`. Tope por defecto: 200 MK por día.
- La cuenta `SebasMD` se crea solo si no existe un OWNER y hay contraseña válida en entorno. La contraseña temporal expuesta en el material de especificación debe rotarse al desplegar.
- Access JWT corto, refresh token opaco con rotación, bloqueo de login y salida explícita. HTTPS es obligatorio fuera de desarrollo.
- Descarga GitHub mediante backend y modo VPS pertenecen a etapas posteriores.
