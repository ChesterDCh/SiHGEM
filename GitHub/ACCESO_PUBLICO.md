# Acceso público desde cualquier IP

El proyecto queda preparado para tres escenarios. Puedes combinarlos.

---

## Opción A: servidor propio (web + API en el puerto 4000)

La API sirve también la web compilada (`apps/web/dist`), así que un solo puerto atiende todo.

### 1. Compilar y arrancar

```powershell
cd "E:\Proyectos\Sistema Integral Híbrido de Gestión Empresarial Mixta (SiHGEM)"
npm run build
npm start
```

La API escucha en `0.0.0.0:4000` (configurable con `HOST` y `PORT` en `apps/api/.env`), por lo que acepta conexiones desde cualquier IP de la red.

Al arrancar se imprimen las direcciones locales, por ejemplo:

```text
SiHGEM API escuchando en http://localhost:4000 (host 0.0.0.0)
Acceso desde la red local: http://192.168.1.50:4000
```

### 2. Abrir el puerto en el firewall de Windows

En PowerShell **como administrador** (solo la primera vez):

```powershell
New-NetFirewallRule -DisplayName "SiHGEM API 4000" `
  -Direction Inbound -Protocol TCP -LocalPort 4000 -Action Allow
```

Para eliminarla:

```powershell
Remove-NetFirewallRule -DisplayName "SiHGEM API 4000"
```

### 3. Acceder desde otro dispositivo

Usa `http://<IP-de-tu-PC>:4000` desde cualquier equipo de la misma red.

```powershell
Get-NetIPAddress -AddressFamily IPv4 |
  Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } |
  Select-Object IPAddress, InterfaceAlias
```

### 4. Internet (IP pública)

Para exponerlo directamente a internet: configura **reenvío de puertos** en el router (TCP 4000 → IP local del PC) y usa la IP pública. Requiere IP pública del proveedor y no es recomendable sin HTTPS.

Alternativa recomendada: un túnel HTTPS temporal.

```powershell
# Cloudflare Tunnel (sin cuenta para pruebas)
cloudflared tunnel --url http://localhost:4000

# o ngrok
ngrok http 4000
```

El túnel entrega una URL `https://...`. Esa URL sirve tanto para abrir la web como para configurar `VITE_API_URL` (`<url>/api`) en GitHub Pages.

---

## Opción B: GitHub Pages + API en la nube (recomendada para público)

| Componente | Dónde |
| --- | --- |
| Web | GitHub Pages (`https://usuario.github.io/repo/`) |
| API | Render, Railway, Fly.io, VPS, etc. (HTTPS) |
| PostgreSQL | Neon, Supabase, Render Postgres, VPS, etc. |

### Variables de entorno de la API en el hosting

```env
DATABASE_URL="postgresql://usuario:clave@host:5432/sihgem?schema=public&sslmode=require"
PORT=4000
HOST=0.0.0.0
NODE_ENV=production
CORS_ORIGIN="*"
JWT_SECRET="clave-larga-aleatoria-unica"
JWT_EXPIRES_IN="8h"
BCRYPT_ROUNDS=10
```

> Usa `CORS_ORIGIN="https://usuario.github.io"` si quieres restringir el origen. Con `"*"` se acepta cualquier origen (incluye GitHub Pages, IPs y túneles).

### Comandos típicos en Render/Railway

- **Build**: `npm install && npm run db:generate && npm run build`
- **Start**: `npm start` (o `npm run db:migrate:deploy && npm start` si usas migraciones)
- **Health check**: `/api/health`

> `db:generate` debe ejecutarse donde exista `apps/api/prisma/schema.prisma`. En el repositorio raíz funciona con el workspace.

### Base de datos

1. Crea una base PostgreSQL pública y copia su cadena de conexión en `DATABASE_URL`.
2. Aplica el esquema:
   - Producción con migraciones: `npx prisma migrate deploy --schema apps/api/prisma/schema.prisma`
   - O `npm run db:push` (solo para pruebas).
3. Carga datos iniciales si hace falta: `npm run db:seed`.

### Conectar con GitHub Pages

1. Copia la URL HTTPS de la API.
2. En GitHub: **Settings → Secrets and variables → Actions → Variables → `VITE_API_URL`** = `https://tu-api.com/api`.
3. Vuelve a ejecutar el workflow de Pages.

---

## Opción C: túnel desde tu PC (rápido, temporal)

Si solo quieres que alguien vea el sistema sin montar un servidor:

```powershell
cd "E:\Proyectos\Sistema Integral Híbrido de Gestión Empresarial Mixta (SiHGEM)"
npm run build
npm start
# en otra terminal
cloudflared tunnel --url http://localhost:4000
```

Comparte la URL HTTPS que entrega el túnel. Mientras el túnel y el equipo estén activos, el sistema es visible desde cualquier IP.

> Para usar la web de GitHub Pages con este túnel, define `VITE_API_URL` con la URL del túnel + `/api` y vuelve a publicar.

---

## Seguridad mínima antes de publicar

- Cambia `JWT_SECRET` por una cadena larga y aleatoria.
- Cambia la contraseña de PostgreSQL y la del usuario `Administrador`.
- Cambia o elimina los usuarios de demostración (`apps/api/prisma/seed.ts`).
- Usa HTTPS (GitHub Pages y túneles ya lo dan; en VPS usa Caddy/Nginx/Let's Encrypt).
- Restringe `CORS_ORIGIN` cuando tengas un dominio fijo.
- No publiques el archivo `.env` (ya está en `.gitignore`).
- Revisa los respaldos: pueden contener datos sensibles (`apps/api/backups/`).
