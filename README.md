# SiHGEM

**Sistema Integral Híbrido de Gestión Empresarial Mixta** — ERP web modular con contabilidad como núcleo.

SiHGEM integra configuración, seguridad, contabilidad, costos, finanzas, inventarios, activos fijos, facturación, nómina, presupuestos, gestión energética y reportes en una sola aplicación. Cada módulo operativo genera asientos contables balanceados de forma automática y valida la partida doble.

- Interfaz en español, tema administrativo azul con barra de subsistemas y menú lateral colapsable.
- API REST documentada con OpenAPI y visor interactivo.
- Exportación de reportes a PDF y Excel.
- Datos de demostración listos para validar todos los flujos.
- **Demostración pública** en GitHub Pages sin servidor: la API se emula en el navegador (`VITE_DEMO_MODE=true`) con persistencia en `localStorage`, arranque limpio y mantenimiento automático (reinicio cada 2 meses, formateo a los 366 días conservando usuarios y credenciales).
- **Instalador web** para MySQL/MariaDB en XAMPP/phpMyAdmin: elige módulos, datos de la entidad y administrador, y obliga a cambiar la contraseña con un tour guiado en el primer acceso.

## Stack

| Capa | Tecnología |
| --- | --- |
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, React Router, lucide-react |
| Backend | Node.js, Express 4, TypeScript, Zod |
| Base de datos | PostgreSQL 16 (producción) o MySQL/MariaDB (instalador), Prisma ORM 5 |
| Seguridad | JWT, bcrypt, RBAC por permisos granulares, bitácora de auditoría |
| Reportes | PDF propio y SpreadsheetML 2003 (`.xls`) sin dependencias externas |
| Monorepo | npm workspaces (`apps/api`, `apps/web`) |

## Inicio rápido

### Requisitos

- Node.js 20 o superior
- npm 10 o superior
- PostgreSQL 16 (local o con Docker)

### 1. Base de datos

Con Docker:

```bash
docker compose up -d
```

Con una instancia PostgreSQL existente, cree la base `sihgem` y ajuste `DATABASE_URL` en el archivo de entorno.

### 2. Variables de entorno

```bash
# Linux / macOS
cp .env.example apps/api/.env

# Windows PowerShell
Copy-Item .env.example apps/api/.env
```

Edite `apps/api/.env` si sus credenciales de PostgreSQL o su clave JWT son distintas.

### 3. Dependencias, esquema y datos

```bash
npm install
npm run db:generate
npm run db:migrate
npm run db:seed
```

### 4. Desarrollo

```bash
npm run dev
```

- Aplicación web: <http://localhost:5173>
- API: <http://localhost:4000/api>
- Documentación OpenAPI: <http://localhost:4000/api/docs>
- Especificación JSON: <http://localhost:4000/api/openapi.json>

### 5. Producción

```bash
npm run build
npm run start
```

La API sirve la aplicación compilada de `apps/web/dist` en <http://localhost:4000>. El frontend usa rutas SPA con respaldo a `index.html`.

## Instalador web (MySQL / MariaDB / XAMPP)

Para instalar SiHGEM sobre MySQL o MariaDB (por ejemplo en XAMPP con phpMyAdmin) use el instalador PHP incluido:

```text
http://localhost/<carpeta-del-proyecto>/installer/
```

El asistente comprueba requisitos, crea la base de datos, solicita los datos de la entidad, permite elegir módulos, crea el administrador (por defecto `root` / `Admin123*`) y deja la plataforma limpia, sin datos de ejemplo. El primer acceso obliga a cambiar la contraseña y muestra un tour guiado por los módulos. También lo reciben los trabajadores creados desde Recursos Humanos.

### Capturas del instalador

**1. Requisitos del servidor** (PHP, extensiones, Node.js y permisos de escritura)

![Requisitos del instalador](docs/capturas/instalador-1-requisitos.jpeg)

**2. Datos de la entidad** (después de probar la conexión con MySQL/MariaDB)

![Datos de la entidad](docs/capturas/instalador-2-entidad.jpeg)

**3. Selección de módulos**

![Módulos a instalar](docs/capturas/instalador-3-modulos.jpeg)

**4. Administrador del sitio** (`root` / `Admin123*` por defecto)

![Administrador del sitio](docs/capturas/instalador-4-administrador.jpeg)

**5. Resumen e instalación**

![Resumen e instalación](docs/capturas/instalador-5-resumen.jpeg)

Detalles, requisitos y solución de problemas: [`installer/README.md`](installer/README.md).

## Demostración pública (GitHub Pages)

El sitio estático de GitHub Pages no puede ejecutar la API ni PostgreSQL, por lo que el build público activa la demostración:

```bash
# apps/web
VITE_DEMO_MODE=true VITE_BASE=/SiHGEM/ npm run build
```

Con `VITE_DEMO_MODE=true` las peticiones se resuelven con una API emulada en el navegador y los datos se guardan en `localStorage`. La plataforma arranca vacía (solo configuración y catálogos), las notificaciones se generan a partir de la actividad real y cada 2 meses se reinicia la actividad; a los 366 días se formatea todo excepto usuarios, credenciales y configuración base.

La demostración pública tiene un **período de prueba de 45 días** desde el primer uso en cada navegador. Al vencer, la web muestra una pantalla que solicita el paquete de instalación de SiHGEM en lugar del login. El contador se guarda en `localStorage` y el mantenimiento periódico no lo reinicia.

### Capturas de la demostración

Acceso a la demo pública, con los días de prueba restantes en el pie:

![Login de la demostración](docs/capturas/login-demo.jpeg)

Al vencer los 45 días se solicita el paquete de instalación:

![Período de prueba finalizado](docs/capturas/demo-prueba-finalizada.jpeg)

### Publicación en GitHub Pages

Si Pages despliega desde la rama (`Deploy from a branch`), publique la demo compilada en `demo/`:

```bash
npm run demo:publish
```

El script compila con `VITE_DEMO_MODE=true` y `VITE_BASE=/SiHGEM/demo/`, copia el resultado a `demo/` y el `index.html` de la raíz redirige a esa carpeta. Así `https://<usuario>.github.io/<repo>/` muestra el login de SiHGEM y no el README del repositorio.

Si prefiere desplegar desde GitHub Actions, cambie la fuente de Pages a **GitHub Actions** y ejecute manualmente el workflow `deploy-pages.yml` (queda disponible con `workflow_dispatch`).

## Acceso inicial

| Usuario | Contraseña | Rol | Departamento |
| --- | --- | --- | --- |
| `Administrador` | `Admin27*` | Administrador del Sistema | Dirección General |

Usuarios de demostración con contraseña `Sihgem27*`:

| Usuario | Rol | Departamento |
| --- | --- | --- |
| `contador` | Contador General | Contabilidad |
| `finanzas` | Especialista de Finanzas | Finanzas |
| `inventario` | Jefe de Inventarios | Inventarios |
| `facturacion` | Especialista de Facturación | Facturación |
| `rrhh` | Especialista de Recursos Humanos | Recursos Humanos |
| `presupuesto` | Especialista de Presupuestos | Presupuestos |
| `energia` | Especialista de Energía | Energía |
| `auditor` | Auditor Interno | Auditoría |

> Cambie las contraseñas y `JWT_SECRET` antes de desplegar en un entorno real.

La pantalla de inicio de sesión incluye **tarjetas de acceso de demostración por rol**: cada tarjeta muestra los módulos habilitados en color y los no permitidos en gris, y al hacer clic inicia sesión con ese usuario.

## Módulos

| Módulo | Ruta | Contenido principal |
| --- | --- | --- |
| Panel | `/` | KPIs, evolución mensual, gastos por categoría, ejecución presupuestaria, alertas |
| Seguridad y Auditoría | `/seguridad` | Usuarios, roles, permisos y bitácora de operaciones |
| Configuración | `/configuracion` | Entidad, ejercicios fiscales, catálogo de cuentas, centros de costo, elementos de gasto |
| Contabilidad General | `/contabilidad` | Asientos manuales y automáticos, Libro Diario, Libro Mayor, Balanza, Estados Financieros |
| Costos y Procesos | `/costos` | Distribución de costos indirectos y costos de producción/servicios |
| Finanzas, Caja y Banco | `/finanzas` | Cuentas bancarias y cajas, cobros, pagos, conciliación, créditos e intereses |
| Inventarios | `/inventarios` | Almacenes, productos, movimientos, existencias, valoración PEPS/promedio y stock mínimo |
| Activos Fijos | `/activos` | Registro, depreciación automática y bajas |
| Facturación | `/facturacion` | Facturas de venta/servicio, clientes, notas de crédito y débito |
| Nómina | `/nomina` | Empleados, parámetros, períodos, cálculo, contabilización y pago |
| Presupuestos | `/presupuestos` | Presupuesto por cuenta/centro, flujo de aprobación y ejecución real |
| Gestión Energética | `/energia` | Consumos por área/equipo, equipos, vehículos, hojas de ruta y alertas |
| Reportes | `/reportes` | Catálogo de 17 reportes, parámetros, vista previa y exportación |
| Copias de Seguridad | `/respaldo` | Respaldo XML comprimido en ZIP, restauración y copias automáticas |

La cabecera muestra notificaciones de actividad reciente (quién modificó qué y en qué módulo) según los permisos del usuario.

Los reportes en PDF y su versión impresa llevan la cabecera con el logo y nombre de la entidad y el pie con el identificador del trabajador (Departamento-Rol-Nombre-#últimos 5 del carnet) y un código QR. El logo de la entidad se configura en Configuración → Entidad y se muestra también en el login.

## Integración contable automática

| Origen | Débito | Crédito |
| --- | --- | --- |
| Factura de venta | Cuentas por cobrar | Ingresos, impuesto por pagar y costo de ventas / inventario |
| Cobro de cliente | Caja o banco | Cuentas por cobrar |
| Pago a proveedor | Gasto o cuenta por pagar | Caja o banco |
| Movimiento de inventario | Inventario | Contrapartida configurada o costo |
| Activo fijo | Activo fijo | Caja o banco |
| Depreciación | Gasto de depreciación | Depreciación acumulada |
| Nómina | Gastos de salario y aportes | Salarios por pagar, deducciones y aportes |
| Distribución de costos | Cuenta de destino | Cuenta de origen |
| Costo de producción | Inventario de producto terminado | Consumo de materiales y costos aplicados |
| Consumo energético | Gasto de energía | Caja o banco |
| Pago de crédito | Pasivo financiero y gasto de interés | Caja o banco |

Reglas aplicadas de forma transversal:

- Todo asiento se crea en estado `DRAFT` o `POSTED` según el flujo y solo los publicados afectan saldos.
- Se valida que débitos y créditos sean iguales antes de contabilizar.
- Los asientos automáticos guardan `sourceModule` y `sourceId` para trazabilidad y reversión.
- Anulaciones y reversas generan contrapartidas, nunca eliminan historia.
- Los saldos de inventario, caja, banco y cartera se actualizan dentro de la misma transacción.

## Reportes disponibles

`journal`, `ledger`, `trial-balance`, `balance-sheet`, `income-statement`, `invoices`, `receivables`, `stock`, `fixed-assets`, `depreciation`, `employees`, `payroll`, `budget-execution`, `energy`, `cashbook`, `system-users`, `audit-log`.

Cada reporte acepta `from` y `to` cuando aplica y puede descargarse con:

```text
GET /api/reports/{slug}/export?format=pdf
GET /api/reports/{slug}/export?format=xls
```

`format=xlsx` se acepta como alias y entrega un archivo SpreadsheetML con extensión `.xls`, compatible con Excel, LibreOffice y Google Sheets.

## Datos de demostración

El seed restablece la información operativa y crea:

- 42 permisos, 9 roles y 9 usuarios.
- 43 cuentas contables (35 con movimientos permitidos).
- 8 productos, almacenes, clientes, proveedores y centros de costo.
- 24 facturas, 180 asientos contables y 12 períodos de nómina.
- 36 consumos energéticos, 6 hojas de ruta, 4 activos fijos y 1 presupuesto aprobado.

Totales de control del dataset inicial:

| Indicador | Valor |
| --- | --- |
| Débitos | 8.951.912,93 |
| Créditos | 8.951.912,93 |
| Valor de inventario | 377.306,00 |
| Caja | 22.000,00 |
| Banco | 1.090.270,82 |
| Cuentas por cobrar | 686.304,00 |

Después de probar flujos que modifican datos, ejecute `npm run db:seed` para restaurar el dataset limpio.

## Scripts

| Comando | Descripción |
| --- | --- |
| `npm run dev` | Inicia API y frontend en modo desarrollo |
| `npm run dev:api` | Solo API con recarga en caliente |
| `npm run dev:web` | Solo frontend Vite |
| `npm run build` | Compila API y frontend |
| `npm run start` | Inicia la API y sirve el frontend compilado |
| `npm run db:generate` | Genera el cliente Prisma |
| `npm run db:migrate` | Aplica migraciones de desarrollo |
| `npm run db:seed` | Restablece y carga datos de demostración |
| `npm run db:reset` | Reinicia el esquema y vuelve a sembrar |
| `npm run setup` | Genera cliente, aplica esquema y siembra |

Verificación de tipos:

```bash
# API
cd apps/api
.\node_modules\.bin\tsc.cmd --noEmit -p tsconfig.json

# Web
cd apps/web
npm run typecheck
```

## Seguridad

- Contraseñas almacenadas con bcrypt y costo configurable.
- JWT con expiración configurable y cambio de contraseña autenticado.
- Permisos `<módulo>.<acción>` verificados en el servidor; el rol `ADMIN` tiene acceso total.
- Limitador de intentos de inicio de sesión.
- Cabeceras de seguridad, CORS restringido y validación de cuerpos con Zod.
- Auditoría de operaciones sensibles con usuario, módulo, acción, entidad y detalle.
- Los errores de validación y de negocio no exponen trazas internas en producción.

## Documentación

- [Arquitectura](docs/ARCHITECTURE.md)
- [API y permisos](docs/API.md)
- Visor interactivo: `/api/docs`
- Especificación OpenAPI: `/api/openapi.json`

## Estructura del repositorio

```text
SiHGEM/
├─ apps/
│  ├─ api/                 API Express + Prisma
│  │  ├─ prisma/           Esquema, migraciones y seed
│  │  └─ src/
│  │     ├─ modules/       Rutas por subsistema
│  │     ├─ services/      Contabilidad, inventario, facturación, reportes
│  │     ├─ middleware/    Autenticación, errores y validación
│  │     ├─ lib/           Utilidades y exportadores
│  │     └─ openapi/       Especificación y visor
│  └─ web/                 SPA React + Vite
│     └─ src/
│        ├─ pages/         Pantallas de los 11 módulos
│        ├─ layout/        Shell administrativo y navegación
│        ├─ components/    Primitivas de interfaz
│        ├─ auth/          Sesión y permisos
│        └─ lib/           Cliente API, formato y hooks
├─ scripts/                Utilidades de desarrollo
├─ GitHub/                 Guía de publicación en GitHub Pages
├─ .github/workflows/      CI/CD de publicación en GitHub Pages
├─ docker-compose.yml      PostgreSQL local
└─ .env.example            Variables de entorno de referencia
```

## Publicación y acceso público

La interfaz web puede publicarse gratuitamente en `https://<usuario>.github.io/<repositorio>/`.
La API y PostgreSQL deben alojarse en un servidor público con HTTPS y configurarse con `VITE_API_URL`.

- [Publicar en GitHub Pages](GitHub/PUBLICAR_EN_GITHUB_PAGES.md)
- [Acceso desde cualquier IP](GitHub/ACCESO_PUBLICO.md)

La API escucha en `HOST=0.0.0.0` por defecto, por lo que puede abrirse desde cualquier IP de la red.
`CORS_ORIGIN="*"` acepta GitHub Pages, IPs y túneles; restringirlo cuando exista un dominio fijo.

## Licencia

Uso interno. Ajuste la licencia según la política de su organización.
