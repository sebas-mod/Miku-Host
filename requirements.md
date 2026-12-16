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
- Permisos de sub-admin: `GRANT_CREDITS`, `VIEW_USERS` y `SUSPEND_BOTS`. Tope predeterminado: 200 MK diarios.
- Las MK son moneda interna sin pagos reales. El ledger es append-only y de doble entrada. Las concesiones se aplican atómicamente, validan límites y se auditan.
- Contraseñas con bcrypt o Argon2id. `OWNER_BOOTSTRAP_PASSWORD` solo entra por variable de entorno. El primer acceso obliga a rotar la contraseña temporal. Access JWT corto y refresh token opaco con rotación.
- No registrar contraseñas, tokens, valores secretos ni códigos de vinculación. Usar validación de entradas y consultas parametrizadas. HTTPS es obligatorio fuera del entorno local.
- El frontend guarda el refresh token en `expo-secure-store`. Los endpoints personales y administrativos se documentan en `backend/README.md`; el backend vuelve a autorizar cada operación.

## Etapas acordadas y estado

La petición más reciente autoriza completar todas las etapas, incluida la etapa VPS que antes se había pospuesto. Las restricciones de seguridad y los límites nativos siguen vigentes.

1. Arquitectura, `BotRunner`, modelo y estructura: completada.
2. Backend Fastify + PostgreSQL: implementado; validación contra PostgreSQL real pendiente de `DATABASE_URL`/instancia aislada.
3. Endpoints de historial, consulta administrativa y ajuste idempotente de MK: implementados y probados con dependencias aisladas.
4. Navegación y pantallas: implementadas; el cliente Owner, roles, auditoría, wallet y pantallas informativas están conectados a APIs donde existen. Las vistas sin sesión usan demo explícita; las acciones inertes no aparentan ejecutar operaciones reales. Falta validación en APK/dispositivo.
5. Motor local Baileys, servicio foreground y Startup: almacenamiento SQLite/seguro e interfaz del runner preparados; ejecución local no declarada funcional por compatibilidad de Node integrado, New Architecture y servicio nativo sin probar.
6. Integrar app y backend: cliente HTTP autenticado con refresh seguro integrado; endpoints Fastify de créditos, Owner y control básico de nodos implementados. Prueba contra PostgreSQL aislado y URL de backend real pendientes.
7. Pruebas, pulido, limitaciones y APK: `pnpm check`, `pnpm lint`, `pnpm backend:check`, ambos builds y la suite completa pasan; 56 pruebas pasan y 1 queda omitida. Se revisaron capturas Web a 390×844 tras los ajustes DEMO y de objetivos táctiles. El set nativo MH reemplaza los iconos Expo genéricos; no se produjo APK/AAB ni se probaron permisos Android en dispositivo. El usuario inicia el build desde Dashboard.
8. VPS: implementados migración `0002_vps_nodes.sql`, enrolamiento de un solo uso, hash/revocación, lista/telemetría, auditoría limitada de denegaciones y agente Node de heartbeat cifrado que rechaza archivos de credenciales con permisos abiertos. No existe PostgreSQL aislado ni VPS para prueba real; el agente no ejecuta bots y `RemoteRunner` permanece fail-closed hasta implementar tareas tipadas y aislamiento verificable por bot.

## Límites técnicos que guían la implementación

- El proyecto utiliza Expo SDK 58 y React Native 0.88. SDK 55 y posteriores exigen New Architecture.
- La guía de `nodejs-mobile-react-native` requiere un proyecto con código nativo y describe integración con el bridge tradicional. Su changelog público refleja el runtime Node 18.20.4 (octubre de 2024) y no declara soporte para React Native 0.88/New Architecture. La documentación actual de Baileys requiere Node.js 20 o posterior. La combinación oficial actual no se asume compatible.
- SQLite, UI, almacenamiento seguro, API y paneles pueden desarrollarse en Expo. El proceso de bot no se habilita con una simulación de JavaScript: requiere un runtime Node compatible y un APK de desarrollo nativo verificado.
- Un APK/aab de release y funciones de cámara, foreground service, batería o almacenamiento nativo no quedan probados por Web Preview. El usuario inicia el build desde Dashboard.
- El servidor PostgreSQL no se incluye en este entorno. Las migraciones y pruebas que escriben datos requieren un DSN y una instancia aislada.
- El MVP de ejecución no debe ejecutar repositorios arbitrarios dentro del proceso de la app ni almacenar tokens de nodo en texto claro. Hasta tener aislamiento, la importación ZIP y los despliegues de código nuevo permanecen deshabilitados.
- La API externa y el agente de nodos no se probaron contra PostgreSQL ni contra un VPS real. Falta un repositorio GitHub destino para despliegue del backend; el origen móvil administrado por Manus no es el destino configurado.
