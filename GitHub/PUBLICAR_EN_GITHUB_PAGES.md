# Publicación de la web en GitHub Pages

Esta carpeta deja preparado el proyecto para publicarse en el subdominio gratuito de GitHub:

- `https://<tu-usuario>.github.io/<tu-repositorio>/`
- Si el repositorio se llama `<tu-usuario>.github.io`: `https://<tu-usuario>.github.io/`

## Qué se publica

GitHub Pages solo aloja contenido estático. Se publica la **interfaz web** (`apps/web/dist`).

La **API** (`apps/api`) y **PostgreSQL** no se ejecutan en GitHub Pages. Para que el login y los datos funcionen en internet, la API debe estar en un servidor público con HTTPS. La web apunta a ella mediante la variable `VITE_API_URL`.

> Si publicas solo la web sin API pública, la pantalla de inicio carga, pero el login y los datos mostrarán error de conexión.

## Archivos ya preparados

| Archivo | Función |
| --- | --- |
| `.github/workflows/deploy-pages.yml` | Compila `apps/web` y publica en GitHub Pages al hacer push a `main`. |
| `apps/web/public/.nojekyll` | Evita el procesamiento de Jekyll. |
| `apps/web/public/404.html` | Respaldo de rutas para el sitio estático. |
| `apps/web/.env.pages.example` | Ejemplo de variable `VITE_API_URL`. |
| `apps/web/vite.config.ts` | Usa `VITE_BASE` para servir bajo `/<repositorio>/`. |
| `apps/web/src/main.tsx` | Usa `HashRouter` cuando la base no es `/`, evitando errores de rutas en Pages. |
| `apps/web/src/lib/api.ts` | Usa `VITE_API_URL` si está definida; si no, `/api`. |

## Pasos

### 1. Crear el repositorio en GitHub

Crea un repositorio (puede ser público) y copia su URL.

### 2. Subir el proyecto

El proyecto ya es un repositorio Git local con la rama `main`:

```powershell
cd "E:\Proyectos\Sistema Integral Híbrido de Gestión Empresarial Mixta (SiHGEM)"
git remote add origin https://github.com/<tu-usuario>/<tu-repositorio>.git
git push -u origin main
```

### 3. Activar GitHub Pages

En GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

### 4. Configurar la API pública (opcional pero necesario para login)

En **Settings → Secrets and variables → Actions → Variables** crea:

| Variable | Valor |
| --- | --- |
| `VITE_API_URL` | `https://tu-api-publica.com/api` |

La URL debe ser **HTTPS**: una página de GitHub Pages es HTTPS y el navegador bloquea llamadas a APIs HTTP (contenido mixto).

La base del sitio (`/<repositorio>/` o `/`) se calcula sola según el nombre del repositorio. Puedes forzarla con la variable `VITE_BASE`.

### 5. Publicar

Haz push a `main` o ejecuta **Actions → Deploy web to GitHub Pages → Run workflow**. La URL aparece en el job `deploy`.

## Actualizar el sitio

Cada push a `main` vuelve a compilar y publicar. Si cambias la API, actualiza `VITE_API_URL` y vuelve a ejecutar el workflow.

## Visibilidad

Un repositorio y un sitio de GitHub Pages públicos son accesibles desde cualquier IP con internet, sin VPN ni listas blancas. La API pública debe estar disponible también desde cualquier IP (ver `ACCESO_PUBLICO.md`).
