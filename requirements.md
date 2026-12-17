# Requisitos de Miku Host

## Producto

- App Android en Expo Router, React Native y TypeScript para administrar bots de WhatsApp. La experiencia debe soportar ejecución local en teléfono y ejecución remota en VPS mediante una interfaz `BotRunner` común.
- Navegación inferior de seis pestañas: Panel, Host, Wallet, Guías, Alertas y Perfil. Pantallas adicionales: Login, vinculación de bot, Startup, consola, panel Owner, roles y nodos.
- Identidad visual: fondo `#0A0507`, tarjetas `#1A0B0F`, rojo `#E11D48` (acentos `#FF3B4E`, `#FF6B7A`), texto `#B9F6CA` y `#D1FAE5`, secundario `#86B79A`, líneas `#3A1018`. Orbitron para titulares y cifras; Rajdhani para textos y controles. Tarjetas, botones y logo con geometría angular, esquinas rectas y acentos diagonales; sin bordes redondeados. Controles táctiles de al menos 44 px.
- Las imágenes de Miku no se incluyen por derechos de autor. Los espacios de portada y avatar quedan disponibles para imágenes aportadas por el usuario.
- Los datos de la interfaz previa al backend deben llevar etiqueta de demostración y nunca aparentar conexiones, saldo o actividad reales.

## Modos de ejecución

- `LOCAL`: bot Node.js con Baileys en el dispositivo, conexiones salientes, sesión y logs en SQLite, credenciales en almacenamiento seguro, servicio foreground Android, notificación persistente, wake lock cuando corresponda y solicitud de exclusión de optimización de batería.
- En modo local, Android debe permitir el trabajo en segundo plano. Perfil debe ofrecer `Solo con WiFi` o `WiFi + datos`; la reconexión utiliza backoff y observa cambios de red.
- Vinculación por código de emparejamiento de 8 caracteres o QR. Los códigos reales son temporales, no se registran en logs y nunca se comparten.
- `VPS`: agente Node.js instalado por el usuario en su servidor, conectado al backend con credencial revocable y comunicación HTTPS/WSS. La app y las APIs consumen `BotRunner`, no una implementación concreta.
- El código de repositorios nuevos debe advertir al usuario antes de desplegar. Tokens de GitHub y variables secretas se cifran; no aparecen en logs. Código de terceros no se ejecuta sin aislamiento verificable por bot.

## Backend, cuentas y créditos

- El backend de producto es Fastify + PostgreSQL externo mediante `DATABASE_URL`. Es independiente del Express/tRPC y MySQL del starter.
- Roles: `OWNER`, `SUB_ADMIN` y `USER`. El servidor comprueba rol y permisos en cada petición; la interfaz solo oculta acciones por comodidad.
- La app abre en inicio de sesión; ninguna pestaña personal se muestra sin una sesión confirmada. La familia de rutas `/owner/**` solo se muestra a `OWNER`, y el backend vuelve a comprobar rol y permisos en cada operación.
- Permisos de sub-admin: `GRANT_CREDITS`, `VIEW_USERS` y `SUSPEND_BOTS`. Tope predeterminado: 200 MK diarios.
- Las MK son moneda interna sin pagos reales. El ledger es append-only y de doble entrada. Las concesiones se aplican atómicamente, validan límites y se auditan.
- Contraseñas con bcrypt o Argon2id. `OWNER_BOOTSTRAP_PASSWORD` solo entra por variable de entorno. El primer acceso obliga a rotar la contraseña temporal. Access JWT corto y refresh token opaco con rotación.
- No registrar contraseñas, tokens, valores secretos ni códigos de vinculación. Usar validación de entradas y consultas parametrizadas. HTTPS es obligatorio fuera del entorno local.
- El frontend guarda el refresh token en `expo-secure-store`. Los endpoints personales y administrativos se documentan en `backend/README.md`; el backend vuelve a autorizar cada operación.

## Etapas acordadas y estado

La petición más reciente autoriza completar todas las etapas, incluida la etapa VPS que antes se había pospuesto. Las restricciones de seguridad y los límites nativos siguen vigentes.

1. Arquitectura, `BotRunner`, modelo y estructura: completada.
2. Backend Fastify + PostgreSQL: implementado y desplegado en Render Free con Neon; migraciones `0001`/`0002` y Owner inicial completados. La verificación de DB está desplegada: `GET /health` respondió HTTP 200 con `database:"connected"` mediante `SELECT 1`; sin sesión, `/me` y `/admin/overview` respondieron 401. No se probaron escrituras ni el login Owner real.
3. Endpoints de historial, consulta administrativa y ajuste idempotente de MK: implementados y probados con dependencias aisladas.
4. Navegación y pantallas: implementadas; guardia global de sesión y OWNER probada con tests. En Preview Expo a 390×844, tanto `/` como `/owner` muestran login sin sesión. El usuario confirmó desde su Android que el login Owner funciona y que el panel/secciones Owner abren correctamente. Esta confirmación cubre navegación y autenticación, no ejecución de bots, persistencia tras reinicio ni las funciones nativas.
5. Motor local Baileys, servicio foreground y Startup: almacenamiento SQLite/seguro e interfaz del runner preparados; ejecución local no declarada funcional por compatibilidad de Node integrado, New Architecture y servicio nativo sin probar.
6. Integrar app y backend: cliente HTTP autenticado con refresh seguro y fallback público de URL configurados para `https://miku-host-api.onrender.com`; el login muestra “API de Miku configurada” en Preview. Los endpoints Fastify de créditos, Owner y control básico de nodos existen. El usuario confirmó login Owner y acceso al panel Owner en su Android; las operaciones de escritura con cuenta real y la versión exacta del APK no se verificaron por separado. No usar el starter Express/tRPC como backend de producto.
7. Pruebas, pulido, limitaciones, APK y actualizaciones: el proyecto incluye un aviso in-app que consulta al iniciar las GitHub Releases públicas oficiales, y solo muestra el botón de descarga cuando una versión estable posterior incluye un APK adjunto. La descarga requiere acción explícita y Android confirma la instalación; no hay auto-instalación ni notificación cuando la app está cerrada. Para que el aviso funcione, primero hay que instalar una versión que lo incluya y publicar cada APK como asset de Release con versión superior. En esta iteración `pnpm check`, `pnpm test` (71 aprobadas, 1 omitida) y `expo export --platform web` pasan. No existe una APK nueva generada ni una Release oficial disponible al momento de esta verificación; los builds Android siguen iniciándose desde Dashboard.
8. VPS: implementados migración `0002_vps_nodes.sql`, enrolamiento de un solo uso, hash/revocación, lista/telemetría, auditoría limitada de denegaciones y agente Node de heartbeat cifrado que rechaza archivos de credenciales con permisos abiertos. La migración se ejecutó en Neon, pero falta probar el agente contra un VPS real; el agente no ejecuta bots y `RemoteRunner` permanece fail-closed hasta implementar tareas tipadas y aislamiento verificable por bot.
9. Integración Ai-miku: categoría y plugins Owner/private, cliente HTTP con token limitado, enrolamiento temporal, alta con contraseña inicial obligatoria, grants MK idempotentes, rutas Fastify y pantalla Owner implementados. `0003_host_bot_integration.sql` se aplicó correctamente a Neon mediante GitHub Actions; el Owner ya existía y su contraseña no se restableció. Render tiene activo el commit `35a1484`; `GET /health` respondió con base conectada y el listado Owner sin sesión devolvió 401. Las cuatro pruebas `Fastify.inject` simuladas y la suite (67 aprobadas, 1 omitida) pasan; en Termux las cinco pruebas aisladas del cliente y `node --check plugins/host/host-user.js` pasaron. Aún no se enroló Ai-miku, no se inició Baileys ni se probó alta/grant reales. El APK instalado por el usuario no muestra `Host Ai-miku`; la nueva versión nativa aún debe generarse desde el Dashboard. La integración todavía no se declara operativa.

## Límites técnicos que guían la implementación

- El proyecto utiliza Expo SDK 58 y React Native 0.88. SDK 55 y posteriores exigen New Architecture.
- La guía de `nodejs-mobile-react-native` requiere un proyecto con código nativo y describe integración con el bridge tradicional. Su changelog público refleja el runtime Node 18.20.4 (octubre de 2024) y no declara soporte para React Native 0.88/New Architecture. La documentación actual de Baileys requiere Node.js 20 o posterior. La combinación oficial actual no se asume compatible.
- SQLite, UI, almacenamiento seguro, API y paneles pueden desarrollarse en Expo. El proceso de bot no se habilita con una simulación de JavaScript: requiere un runtime Node compatible y un APK de desarrollo nativo verificado.
- Un APK/aab de release y funciones de cámara, foreground service, batería o almacenamiento nativo no quedan probados por Web Preview. El usuario inicia el build desde Dashboard.
- La base PostgreSQL de producción está alojada en Neon y el API en Render Free; se verificó desde Render el healthcheck de solo lectura `SELECT 1`. Eso no sustituye pruebas de login/operaciones con una cuenta real ni una prueba de transacciones aislada.
- El MVP de ejecución no debe ejecutar repositorios arbitrarios dentro del proceso de la app ni almacenar tokens de nodo en texto claro. Hasta tener aislamiento, la importación ZIP y los despliegues de código nuevo permanecen deshabilitados.
- El backend está conectado al repositorio `sebas-mod/Miku-Host` rama `main` para despliegue de Render; el proyecto móvil conserva su repositorio canónico administrado por Manus. La API y el agente VPS no se consideran validados hasta prueba del healthcheck con DB, login real y prueba nativa/VPS correspondiente.
