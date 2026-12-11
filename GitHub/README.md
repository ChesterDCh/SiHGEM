# Carpeta GitHub

Guías y automatización para publicar SiHGEM.

- [PUBLICAR_EN_GITHUB_PAGES.md](PUBLICAR_EN_GITHUB_PAGES.md) — publicar la web en `https://<usuario>.github.io/<repo>/`.
- [ACCESO_PUBLICO.md](ACCESO_PUBLICO.md) — acceso desde cualquier IP, servidor propio, túnel HTTPS y API en la nube.

Automatización incluida en el repositorio:

- `.github/workflows/deploy-pages.yml` — compila y publica la web en GitHub Pages.
- `apps/web/vite.config.ts` — base configurable con `VITE_BASE`.
- `apps/web/src/lib/api.ts` — API configurable con `VITE_API_URL`.
- `apps/api/.env.example` — `HOST=0.0.0.0` y `CORS_ORIGIN` para acceso público.
