# Arquitectura de Miku Host

## Decisión de plataforma

La app conserva el starter gestionado de Expo Router, React Native, TypeScript y NativeWind, en `/home/ubuntu/miku-host`. La interfaz se divide en rutas Expo y componentes de marca. El proceso Express/tRPC y Drizzle/MySQL del starter queda reservado para Preview y funciones propias del template. El backend de producto continúa como servicio Fastify independiente con PostgreSQL externo vía `DATABASE_URL`.

El proyecto usa Expo SDK 58 y React Native 0.88. Desde Expo SDK 55, React Native New Architecture es obligatoria. Las pantallas móviles funcionan en el runtime Expo; servicios Android, el motor Node integrado y un APK se validan con un development build nativo.

## Arquitectura de aplicación

La barra principal presenta seis pestañas: Panel, Host, Wallet, Guías, Alertas y Perfil. Rutas secundarias cubren Login, vinculación, Startup, consola, Owner, roles, detalle de guías y nodos. Los estilos compartidos están en `components/miku/ui.tsx`, los colores y fuentes en `Miku`, y el catálogo ficticio en `constants/miku-demo.ts`. Todo saldo, actividad y estado de bot que aún no venga de APIs reales queda rotulado como muestra.

`components/miku/ui.tsx` centraliza pantallas, marca, títulos, tarjetas, botones, insignias e iconos. Las tarjetas y botones usan cortes angulares; el set de seis iconos nativos lleva el monograma MH existente, sin ilustraciones con derechos de autor. `app/_layout.tsx` carga Orbitron y Rajdhani. El selector de modo y las páginas consumen servicios tipados; no deben importar el runtime Node ni el agente VPS directamente.

## Contrato de ejecución de bots

La abstracción `BotRunner` describe las operaciones comunes: leer estado, iniciar, detener, reiniciar, consultar logs y guardar configuración. `LocalRunner` representa el motor instalado en Android. `RemoteRunner` enruta acciones a un nodo VPS autenticado. La UI recibe el runner seleccionado desde una capa de aplicación y no conoce el transporte.

Un adaptador de demostración se usa solo para prototipos. No se debe marcar como conectado ni permitir que comandos de startup o consola ejecuten datos de ejemplo. La implementación final necesita contratos de tipos, estados de error y pruebas de ambos runners, más un contrato de eventos/versionado entre la app, la API y el daemon.

## Ejecución local y compatibilidad

La propuesta original combina `nodejs-mobile-react-native`, Baileys, Expo, un servicio foreground Android y SQLite. La validación documental detectó dos bloqueos antes de habilitar un bot real:

- La guía upstream de `nodejs-mobile-react-native` solicita un proyecto con código nativo, muestra el bridge `rn-bridge` tradicional y exige herramientas Android/NDK. Su changelog público identifica Node 18.20.4 como el runtime actual, con última actualización listada en octubre de 2024.
- La documentación consultada de Baileys exige Node.js 20 o posterior. La guía de Expo confirma que SDK 55+ no permite desactivar New Architecture. El repositorio de Node.js Mobile no declara compatibilidad con React Native 0.88 ni New Architecture.

Por ello, no se agrega todavía el paquete ni se finge una conexión local. Hace falta un prototipo nativo aislado que ejecute Baileys real y pruebe WebSocket, sesión, reconnect/backoff, ciclo de vida foreground, wake lock y consumo en un APK de desarrollo. Opciones técnicas: actualizar/forkear el runtime Node Mobile a Node 20+ y portarlo a New Architecture; adoptar un runtime embebido alternativo con soporte confirmado; o cambiar explícitamente el modelo a un daemon remoto. Ninguna opción se da por resuelta sin prueba en dispositivo.

Para almacenamiento local, Expo SQLite conserva configuración y logs operativos; `expo-secure-store` conserva secretos/tokens. La copia de seguridad de la sesión WhatsApp debe seguir el modelo permitido por la biblioteca y almacenarse cifrada. El proyecto de Node Mobile desempaquetado se sobrescribe con actualizaciones y no debe ser el almacenamiento persistente.

El servicio foreground debe declarar tipo de servicio, permisos y notificación persistente en Android, y exponer una acción para solicitar al sistema ignorar optimización de batería cuando aplique. Android puede terminar procesos por políticas del fabricante; la UI debe mostrar estado real, razón de desconexión y reintentos con backoff. La opción `Solo con WiFi` o `WiFi + datos` debe observar cambios de conectividad. Estas funciones no se verifican con Web Preview.

## Backend y cuentas

`backend/src/app.ts` contiene la API Fastify. `backend/src/plugins/` valida tokens, usuarios, estado y permisos en cada llamada. `backend/src/modules/` separa autenticación, usuarios, roles, créditos y auditoría. `backend/src/db/` contiene acceso PostgreSQL y migraciones. El ledger es append-only, de doble entrada, con ajustes idempotentes y restricciones de saldo no negativo.

El access JWT tiene duración corta y el refresh token opaco se guarda como hash SHA-256 con rotación y detección de reutilización. El refresh token del cliente se guarda con `expo-secure-store`. Las claves de producto y `OWNER_BOOTSTRAP_PASSWORD` se mantienen solo en el servidor. Cambiar la apariencia de los paneles admin nunca sustituye las comprobaciones del backend.

Etapa 6 añade un `ApiClient` HTTP que resuelve su URL desde la configuración pública de entorno, añade bearer access token, serializa renovaciones, trata `401/403`, invalida credenciales ante revocación y evita registrar secretos. El ledger personal consume `GET /credits/transactions` y `GET /credits/transactions/:transactionId`. La consola de OWNER consume `/admin/credits/transactions`; los ajustes usan `/admin/credits/adjust` con motivo e idempotency key. Las pantallas muestran roles/permisos entregados por la API y no guardan autoridad en el estado local.

## Actualizaciones de la app

`lib/app-updates.ts` consulta al iniciar la app el endpoint público de GitHub Releases de `sebas-mod/Miku-Host`. Solo acepta una release estable con versión semántica posterior a `expoConfig.version` y un asset `.apk` descargable por HTTPS desde `github.com`. Errores de red, releases inexistentes, versiones inválidas o sin APK no interrumpen el inicio ni muestran avisos. `AppUpdateBanner` es no bloqueante; el usuario inicia la descarga al tocar el botón y Android conserva el consentimiento de instalación. No hay instalación silenciosa ni avisos push cuando la app está cerrada; para activar el flujo, cada build debe aumentar la versión y adjuntar el APK a la Release oficial.

## Agente VPS y RemoteRunner

Está implementada la primera capa del plano de control, no la ejecución de bots. La migración incremental `0002_vps_nodes.sql` crea `nodes`, `node_enrollments` y `node_credentials` con grants explícitos para el rol API. Owner emite un token de enrolamiento aleatorio de un uso con vigencia de 10 minutos; el backend guarda solo SHA-256 y lo devuelve con `Cache-Control: no-store`. El enrolamiento crea un token Bearer revocable, hasheado en PostgreSQL y con expiración de un año. La autorización Owner y la revocación se validan server-side y quedan auditadas.

El endpoint `POST /nodes/heartbeat` acepta solo versión y métricas validadas; el estado `CONNECTED` deriva de un heartbeat recibido hace menos de 90 segundos. El agente separado `backend/agent/` usa HTTPS, timeout, rechaza redirecciones, lee secretos desde archivos de credenciales del sistema, rechaza enlaces simbólicos y permisos accesibles por grupo/otros, cifra el token de nodo en disco con AES-256-GCM y reporta CPU/RAM cada 30 segundos. Sus únicas operaciones son `/nodes/enroll` y `/nodes/heartbeat`: no ejecuta shell, Docker, instalaciones, procesos secundarios ni código de bots. `backend/agent/README.md` describe systemd y credenciales cifradas.

`RemoteRunner` satisface la interfaz común pero rechaza todas las operaciones con `REMOTE_API_UNAVAILABLE`; no hay cola de tareas ni control de procesos. La app muestra nodos reales solo a una cuenta OWNER conectada al backend; sin sesión, no simula máquinas o métricas. El token de enrolamiento se muestra en pantalla una sola vez y expira; el UI no genera un comando que exponga el secreto en historial de shell.

No hay aún despliegues de bots desde GitHub, tareas tipadas/versionadas, workers aislados, límites por proceso, rotación de credencial, prueba de aislamiento ni prueba en un VPS real. No se habilita ejecución de terceros hasta diseñar y verificar aislamiento efectivo por bot. Migración, enrolamiento y heartbeat requieren una instancia PostgreSQL aislada y un agente conectado para pruebas de extremo a extremo; no se ejecutaron aquí.

## Integración Ai-miku con Miku Host

Ai-miku es un cliente HTTPS separado; no obtiene acceso directo a PostgreSQL/Neon. La API nunca acepta comandos de terminal ni ejecución de shell. Los plugins se limitan a alta de usuarios y concesión de MK, y están configurados como Owner-only y de conversación privada.

El permiso `host.manage` se asigna únicamente al rol OWNER. La pantalla `app/owner/host.tsx` solicita códigos de enrolamiento de un solo uso, muestra metadatos de credenciales y permite revocarlas. `POST /admin/host-bot/enrollments` emite un código de diez minutos con `Cache-Control: no-store`; PostgreSQL conserva su SHA-256. `POST /host-bot/enroll` consume el código y devuelve una credencial `mhu_` de un año, también almacenada solo como hash. La lista Owner nunca devuelve tokens y la revocación invalida inmediatamente la credencial.

La credencial del bot autoriza solo `POST /host-bot/users` y `POST /host-bot/credits/grant`. El alta crea una cuenta `USER`, genera una contraseña aleatoria y activa `must_change_password`; el usuario debe cambiarla antes de acceder al resto de la API. Los grants insertan entradas balanceadas en el ledger existente y requieren `Idempotency-Key`, por lo que un reintento con igual destinatario y monto no vuelve a acreditar MK. Cada alta, concesión, enrolamiento y revocación queda auditada sin guardar contraseñas ni tokens.

La migración aditiva `backend/migrations/0003_host_bot_integration.sql` se aplicó a Neon mediante GitHub Actions; el bootstrap confirmó que el Owner ya existía y no restableció su contraseña. El commit `35a1484` está activo en Render; `GET /health` reportó `database:"connected"` y el endpoint Owner sin sesión respondió 401. Cuatro pruebas `Fastify.inject` con PostgreSQL simulado cubren código de un uso, hash de credencial, primer cambio de contraseña, idempotencia, denegación y revocación. En Termux pasaron cinco pruebas aisladas del cliente y `node --check` del plugin de alta, pero no se consumió un código ni se inició Baileys. El APK instalado aún no contiene la pantalla `Host Ai-miku`; hace falta generar una versión nueva desde el Dashboard. No declarar el flujo completo operativo hasta probar enrolamiento, alta, primer cambio de contraseña, grant e idempotencia con la cuenta dedicada.

## Seguridad, importación y límites

La descarga GitHub, ZIP, variables y comandos Startup son superficies para ejecución de código. Un repositorio nuevo no se despliega sin aviso y confirmación. No se ejecuta código ajeno en el proceso principal de la app ni se comparte la sesión SQLite entre bots. El MVP mantiene importación y ejecución desactivadas hasta que exista aislamiento verificable y límites por proceso. No se guarda PAT, token de nodo o variables secretas en AsyncStorage, archivos de configuración o logs.

Las MK son créditos internos sin cobros reales. El backend valida monto positivo, máximo por envío, topes diarios y permisos. OWNER y SUB_ADMIN se validan en servidor. Cambios administrativos quedan auditados; las rutas denegadas se registran sin query strings, y los metadatos sensibles se filtran recursivamente con límites de tamaño y profundidad. Fallos de enrolamiento y heartbeat registran motivos sin incluir credenciales y tienen límites de frecuencia.

## Pruebas y despliegue

`pnpm check`, `pnpm lint`, `pnpm test`, `pnpm backend:check`, `pnpm backend:build` y `pnpm backend:agent:build` pasan. La suite final tiene 56 pruebas aprobadas y 1 omitida. Cubre autorización de nodos, hashing de credenciales, enrolamiento de un solo uso, heartbeat, revocación, redacción de auditoría, rutas denegadas y permisos de archivos de credenciales contra pruebas aisladas/pools simulados; no sustituye PostgreSQL real. Falta un DSN aislado para migraciones y pruebas contra DB. Los procesos `api` y `metro` se administran con el runtime Webdev, no con `pnpm dev` ni procesos manuales.

Los builds Android/APK/AAB se inician desde el Dashboard por el usuario. Un Web Preview no comprueba cámara, notificaciones, servicio foreground, permisos de batería, SQLite nativo ni enlaces deep-link. Antes de declarar la etapa 7 completa, hay que instalar un development build en un dispositivo, verificar navegación nativa y runner, revisar límites, y dejar listo el código fuente para el APK. No se afirma que un APK exista sin resultado real del build.

## Guías de compatibilidad consultadas

- [Node.js Mobile React Native: instalación y bridge](https://nodejs-mobile.github.io/docs/guide/guide-react-native/getting-started/)
- [Node.js Mobile React Native: changelog upstream](https://github.com/nodejs-mobile/nodejs-mobile-react-native/blob/main/CHANGELOG.md)
- [Expo: React Native New Architecture](https://docs.expo.dev/guides/new-architecture/)
- [Expo SDK 58](https://expo.dev/changelog/sdk-58)
- [Expo SQLite](https://docs.expo.dev/versions/latest/sdk/sqlite/)
- [Baileys: requisitos y capacidades](https://baileys.wiki/introduction)
