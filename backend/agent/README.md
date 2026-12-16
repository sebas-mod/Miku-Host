# Agente VPS Miku Host

Agente Node.js 22+ de telemetría/control de registro. Su única función de red es `POST /nodes/enroll` y `POST /nodes/heartbeat`; no ejecuta código de bots, shell, contenedores ni procesos secundarios. El agente no se considera prueba de disponibilidad de una API real.

## Compilación

Desde la raíz del repositorio: `pnpm backend:agent:build`. El bundle resultante es `dist/backend/agent.mjs`; utiliza `fetch` nativo y módulos de Node.js, sin dependencias dinámicas.

## Configuración

`MIKU_API_URL` es obligatorio. Debe ser HTTPS, excepto HTTP para localhost en desarrollo fuera de `NODE_ENV=production`. La petición vence a los 10 segundos. Opcionalmente `MIKU_AGENT_STATE_FILE` cambia el archivo que guarda el token de nodo cifrado; el valor predeterminado es `/var/lib/miku-agent/node-token.enc`.

El agente obtiene la clave AES de 32 bytes de `$CREDENTIALS_DIRECTORY/miku-agent-key`, o de la ruta configurada por `MIKU_AGENT_ENCRYPTION_KEY_FILE`. El token de enrolamiento se obtiene de `$CREDENTIALS_DIRECTORY/miku-enrollment-token`, o de `MIKU_ENROLLMENT_TOKEN_FILE`. Los nombres de credenciales configurables son rutas de archivos, nunca valores secretos. Sin clave, secreto o URL válida, el agente falla cerrado. No acepta tokens en argumentos ni los imprime. El token de enrolamiento no se persiste; el token de nodo queda en memoria y en el archivo local cifrado AES-256-GCM. Al reiniciar con estado válido, no vuelve a enrolarse.

## Instalación systemd (Linux)

Instala el bundle y configura un usuario de servicio dedicado. Proporciona las credenciales como archivos protegidos y cifrados con systemd credentials (por ejemplo, `LoadCredentialEncrypted=`); no pongas secretos en `Environment=`, en argumentos o en el unit file. Crea el unit bajo `/etc/systemd/system/miku-agent.service` con un contenido equivalente al siguiente, sustituyendo únicamente la URL del entorno:

```ini
[Unit]
Description=Miku Host VPS Agent
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=miku-agent
Group=miku-agent
Environment=NODE_ENV=production
Environment=MIKU_API_URL=https://api.example.invalid
ExecStart=/usr/bin/node /opt/miku-agent/agent.mjs
Restart=on-failure
RestartSec=5
UMask=0077
StateDirectory=miku-agent
StateDirectoryMode=0700
LoadCredentialEncrypted=miku-agent-key:/etc/credstore.encrypted/miku-agent-key
LoadCredentialEncrypted=miku-enrollment-token:/etc/credstore.encrypted/miku-enrollment-token
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ProtectHome=yes

[Install]
WantedBy=multi-user.target
```

`LoadCredentialEncrypted=` requiere una versión compatible de systemd y archivos creados con el flujo `systemd-creds`; crea esos archivos fuera del unit y conserva la clave de cifrado de credenciales del sistema de forma segura. No escribas sus contenidos en documentación, variables de entorno o historial de shell. `StateDirectory=` proporciona el directorio de estado `/var/lib/miku-agent` con permisos restrictivos; el agente aplica además modo 0700 al directorio y 0600 al archivo de token. Al leer secretos, el agente rechaza enlaces simbólicos, archivos no regulares y permisos de grupo/otros; usa archivos regulares con modo 0400 o 0600. Revisa también el propietario del bundle y de las credenciales antes de habilitar el servicio.

El servicio envía telemetría de CPU y memoria y heartbeat cada 30 segundos; `SIGTERM`/`SIGINT` inician el cierre sin re-enrolamiento. Esta versión no administra workers de bots y no reemplaza la API servidor-side, que debe implementar y validar los endpoints del contrato.
