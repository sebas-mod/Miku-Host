# Arquitectura de Miku Host

## Base de proyecto

La app conserva el starter gestionado Expo Router, React Native, TypeScript y NativeWind. La API Express/tRPC y Drizzle/MySQL que vienen con el starter sirven a Preview y no son el backend de Miku Host. El backend de producto se implementa en `backend/` como servicio Fastify independiente, usa PostgreSQL externo por `DATABASE_URL` y escucha en puerto 3001 en desarrollo. No se envían contraseñas ni credenciales reales a la configuración del repositorio.

## Capas del backend

`backend/src/app.ts` registra plugins y rutas en Fastify. `backend/src/plugins/` valida JWT y permisos con lecturas actuales de PostgreSQL. `backend/src/modules/` separa autenticación, usuarios, roles, créditos y auditoría. `backend/src/db/` contiene acceso a PostgreSQL y migraciones versionadas. La lógica de MK se ejecuta dentro de una transacción SQL con bloqueo de cuenta y usa un ledger de doble entrada inmutable. El `OWNER_BOOTSTRAP_PASSWORD` solo entra desde el entorno al inicializador.

## Sesiones y autorización

El access JWT dura 15 minutos y solo contiene identidad y sesión. El refresh token opaco se guarda en la base como hash SHA-256 y rota con detección de reutilización. Cada ruta protegida vuelve a leer usuario, estado y permisos; el rol incluido en un JWT nunca autoriza por sí solo. El cambio de contraseña inicial restringe las rutas disponibles hasta completar la acción.

## Integración de aplicación

El frontend se integra en la etapa 5. Consumirá HTTPS mediante un `ApiClient` y guardará el refresh token en el almacenamiento seguro del dispositivo. Las pantallas no implementan autorización: muestran u ocultan controles por comodidad, pero la decisión se aplica siempre en el backend.

## Privacidad y límites

Los logs redactan contraseñas, tokens, autorizaciones y valores secretos. El backend solo guarda hashes de refresh tokens; las contraseñas se guardan como bcrypt. El código no habilita ni modifica la base MySQL gestionada del starter. El entorno actual no incluye un servidor PostgreSQL local, de modo que las migraciones se verifican de forma estática y las pruebas de lógica usan dependencias aisladas hasta configurar una instancia externa.

## Guía visual aprobada para las siguientes etapas

La app usará negro cálido, tarjetas oscuras y rojo carmesí con texto verde claro. Orbitron se reserva para titulares y números; Rajdhani, para texto y controles. Los componentes tendrán cortes diagonales, alto contraste y áreas táctiles de 44 px o más. Las imágenes de personajes quedan como slots para que el usuario incorpore sus propios archivos.
