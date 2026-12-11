# Publicación en GitHub (GitHub Pages)

Esta carpeta deja preparado el proyecto para publicarse como sitio estático en el subdominio de GitHub Pages:

- `https://<tu-usuario>.github.io/<tu-repositorio>/`

## Qué se publica

GitHub Pages solo puede alojar contenido estático (frontend). Por eso la publicación incluye la **interfaz web** (`apps/web`).

La API (`apps/api`) y PostgreSQL **no** se ejecutan en GitHub Pages. Para que el login y los datos funcionen en internet, la API debe estar desplegada en un servidor público (VPS, Render, Railway, etc.) y la web debe apuntar a esa API con `VITE_API_URL`.

## Archivos preparados

- `.github/workflows/deploy-pages.yml`: compila y publica `apps/web/dist` en GitHub Pages.
- `apps/web/public/.nojekyll`: evita procesamiento Jekyll.
- `apps/web/public/404.html`: redirección SPA para rutas internas.
- `apps/web/.env.pages.example`: variables para build público.

## Pasos para publicarlo

1. Crea un repositorio en GitHub (puede ser público).
2. Desde la carpeta del proyecto:

   ```powershell
   git init
   git add .
   git commit -m "Publicar SiHGEM"
   git branch -M main
   git remote add origin https://github.com/<tu-usuario>/<tu-repositorio>.git
   git push -u origin main
   ```

3. En GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
4. Si el repositorio no se llama igual al dominio raíz, configura la base antes del build:

   - Para `https://<usuario>.github.io/<repo>/` usa `VITE_BASE=/<repo>/`
   - Para `https://<usuario>.github.io/` usa `VITE_BASE=/`

   El workflow usa automáticamente `/<nombre-del-repo>/`.
5. (Opcional, para conectar API real) en **Settings → Secrets and variables → Actions → Variables** crea:
   - `VITE_API_URL` = `https://tu-api-publica.com/api`

6. Ejecuta el workflow desde la pestaña **Actions** o haz un push a `main`.

## Visibilidad pública

Un repositorio/página pública en GitHub Pages queda accesible desde cualquier IP con internet. No requiere VPN ni lista blanca de IPs.

## Nota importante

Si solo publicas la web en GitHub Pages sin API pública, la pantalla de inicio cargará, pero las funciones que consultan datos (login, catálogos, registros) mostrarán error de conexión a la API.
