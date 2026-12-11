# Arquitectura de SiHGEM

## Visión general

SiHGEM es un ERP modular con **la contabilidad como núcleo**. Cada módulo operativo (facturación, finanzas, inventario, activos, nómina, costos, energía) ejecuta su lógica de negocio y, dentro de la misma transacción de base de datos, genera asientos contables balanceados. La contabilidad no es un módulo aislado: es el punto de integración común.

```text
                    ┌─────────────────────────────────────────────┐
   Navegador  ───▶  │  apps/web · SPA React + Vite + Tailwind      │
                    │  páginas · shell · contexto de auth         │
                    └──────────────────┬──────────────────────────┘
                                       │ fetch /api (JWT Bearer)
                    ┌──────────────────▼──────────────────────────┐
                    │  apps/api · Express + TypeScript            │
                    │  middleware: auth · RBAC · Zod · errores    │
                    │  módulos: 14 routers por subsistema         │
                    │  servicios: contabilidad · inventario ·     │
                    │             facturación · reportes/export   │
                    └──────────────────┬──────────────────────────┘
                                       │ Prisma ORM
                    ┌──────────────────▼──────────────────────────┐
                    │  PostgreSQL 16 · esquema relacional único   │
                    └─────────────────────────────────────────────┘
```

## Monorepo

```text
SiHGEM/
├─ apps/api/               API REST
│  ├─ prisma/
│  │  ├─ schema.prisma     Modelo de datos (55 modelos/enums principales)
│  │  ├─ migrations/       Historial de migraciones
│  │  └─ seed.ts           Dataset de demostración determinista
│  └─ src/
│     ├─ index.ts          Arranque y cierre ordenado
│     ├─ app.ts            Composición de Express, estáticos y SPA fallback
│     ├─ config/env.ts     Validación de variables de entorno con Zod
│     ├─ middleware/       auth (JWT + permisos), errores, validación
│     ├─ lib/              prisma, secuencias, dinero, fechas, auditoría,
│     │                    limitador de intentos, generador PDF
│     ├─ services/         Contabilidad, inventario, facturación,
│     │                    reportes, exportación
│     ├─ modules/          14 routers agrupados por subsistema
│     └─ openapi/          Especificación OpenAPI 3 y visor HTML
└─ apps/web/               SPA
   └─ src/
      ├─ main.tsx          Providers globales: Toast, Confirm, Auth
      ├─ App.tsx           Rutas y guardas de permisos
      ├─ layout/AppShell   Barra superior, categorías, menú lateral
      ├─ pages/            13 pantallas (login, panel y 11 módulos)
      ├─ components/       Primitivas UI (Card, Modal, Tabs, Field…)
      ├─ auth/             Contexto de sesión y `can`/`canAny`
      └─ lib/              Cliente API, formato, hooks
```

## Backend

### Arranque y capas

1. `config/env.ts` valida `DATABASE_URL`, `PORT`, `CORS_ORIGIN`, `JWT_SECRET`, entre otras, con Zod. Un valor inválido impide el arranque con un mensaje explícito.
2. `app.ts` compone: cabeceras de seguridad → CORS → parsers → logger → `/api/health` y documentación → routers de módulos → 404 de API → estáticos del frontend → respaldo SPA → manejador de errores.
3. Cada router usa `asyncHandler` para propagar rechazos y un middleware de errores central que traduce `ApiError`, errores de Zod y errores Prisma a respuestas JSON consistentes.

### Autenticación y autorización

- `POST /api/auth/login` valida credenciales con bcrypt, aplica un limitador de intentos y devuelve `{ token, user }`.
- El JWT contiene el identificador del usuario; en cada petición `auth` recarga el usuario con su rol y permisos, de modo que un cambio de permisos surte efecto sin esperar a que expire el token.
- `requirePermission('modulo.accion')` verifica el permiso. El rol `ADMIN` omite la verificación.
- Los permisos siguen el patrón `<módulo>.<acción>`: por ejemplo `accounting.post`, `inventory.create`, `reports.export`.

### Contabilidad automática

`services/accounting.service.ts` expone:

- `createJournalEntry(tx, input)`: valida que haya al menos dos líneas, que cada línea tenga débito o crédito (no ambos) y que la suma de débitos sea igual a la de créditos. Asigna número secuencial (`AS-AAAA-00001`) y persiste asiento + líneas.
- `createCodeEntry(tx, input)`: variante que resuelve cuentas por código estándar (`1100` Caja, `1200` Cuentas por cobrar, `1300` Inventario, `4100` Ingresos…). Falla con un mensaje claro si el catálogo está incompleto.
- `reverseJournalEntry`: genera el asiento inverso y marca el original, preservando la historia.
- `naturalBalance`: calcula saldos según la naturaleza de la cuenta (activo/gasto al débito; pasivo/patrimonio/ingreso al crédito).

Reglas:

- Los asientos automáticos guardan `sourceModule` y `sourceId` para trazabilidad y reversión.
- Solo los asientos `POSTED` afectan estados financieros y saldos.
- Una anulación nunca elimina asientos: crea la reversa.

### Inventario y valoración

- `InventoryStock` mantiene existencias y costo promedio por almacén/producto.
- `InventoryLot` registra capas de entrada para **PEPS (FIFO)**; el producto decide si valora por FIFO o promedio ponderado.
- `stockIn` recalcula el promedio ponderado con redondeo a 4 decimales.
- `stockOut` descuenta lotes PEPS o aplica el promedio, y falla si no hay existencias suficientes.
- Los movimientos manuales y automáticos pueden contabilizar contra inventario en la misma transacción.

### Facturación

`services/billing.service.ts`:

- `issueInvoice`: numera la factura, calcula subtotal/impuestos/total, descuenta inventario por línea de producto (generando movimientos de salida valorados), contabiliza cartera contra ingresos, impuesto por pagar y costo de ventas contra inventario, y actualiza el estado de pago.
- `invoicePaymentStatus`: deriva `DRAFT`, `ISSUED`, `PARTIAL`, `PAID`, `VOID` según cobros acumulados.
- Notas de crédito/débito ajustan cartera e ingresos y pueden anularse generando su reversa.

### Secuencias

`lib/sequence.ts` usa la tabla `Sequence` dentro de la transacción para numerar documentos por año: `AS-2026-00001`, `FAC-2026-00024`, `REC-…`, `PAG-…`, `MOV-…`, `DIS-…`, `PRO-…`, `ENE-…`.

### Reportes y exportación

- `reports.service.ts` define el catálogo de 17 reportes con columnas y generadores de datos a partir de consultas Prisma. Cada reporte declara el permiso de consulta de su módulo y el catálogo se filtra por usuario; la categoría **Sistema** agrupa usuarios/roles y la bitácora de auditoría.
- `export.service.ts` produce:
  - **PDF** con un generador propio (`lib/simple-pdf.ts`), sin dependencias nativas.
  - **Excel** como SpreadsheetML 2003 (`.xls`), compatible con Excel, LibreOffice y Google Sheets.
- La API acepta `format=pdf|xls|xlsx`; `xlsx` se entrega como `.xls` SpreadsheetML con su tipo MIME.
- El PDF incluye cabecera con el logo de la entidad y su nombre, y pie de página en cada hoja con el identificador del trabajador (`Departamento-Rol-Nombre-#últimos 5 del carnet`), numeración y un código QR vectorial generado con `lib/qr.ts`.
- La versión impresa del reporte (botón Imprimir) repite la misma cabecera y pie mediante CSS `@media print` con elementos fijos.

### Copias de seguridad

- `lib/zip.ts` implementa lectura y escritura de archivos ZIP (CRC32 + deflate) con la biblioteca estándar de Node, sin dependencias externas.
- `services/backup.service.ts`:
  - Serializa cada tabla a XML (`<table>`, `<row>`, `<field>`) y la empaqueta como `SiHGEM_Backup.xml` dentro del ZIP.
  - Restaura con inserciones parametrizadas `ON CONFLICT DO NOTHING`, casteando cada valor al tipo real de la columna (`information_schema`), en orden de dependencias y con una segunda pasada para claves foráneas circulares.
  - Genera copias automáticas: mensual por módulo y anual general, en `apps/api/backups`, comprobadas al arrancar y cada 6 horas.
- `modules/backups/routes.ts` expone descarga, listado y restauración para cualquier usuario autenticado.

### Notificaciones

- `GET /api/notifications` reutiliza la bitácora de auditoría y compone mensajes en español ("Ana María Rodríguez modificó una factura en Facturación").
- Cada usuario ve solo la actividad de los módulos sobre los que tiene permiso de consulta (el administrador ve todo).
- La campana de la cabecera muestra el contador de no leídas y se refresca cada minuto; la última novedad aparece a su izquierda.

### Accesos de trabajadores

- Los empleados guardan `accessRole`/`accessPermissions` (aprobados) y `pendingRole`/`pendingPermissions`/`pendingApproval` (solicitud de RRHH).
- Solo `payroll.approve` (Administrador) confirma o rechaza; RRHH puede guardar la solicitud y solo dentro de los permisos del rol elegido.
- `access-options` devuelve cada rol con sus códigos permitidos y excluye Administrador del Sistema para RRHH.
- Al aprobar, el usuario vinculado (`User.employeeId`) se crea con `credentialsSet=false`. El trabajador entra con su carnet dos veces y recibe una sesión de solo lectura.
- La activación completa exige empleado activo, contrato `PERMANENT`, credenciales creadas y sin baja pendiente; si falta algo, `readOnly` bloquea toda petición que no sea `GET`.
- Una baja solicitada por Administración queda en `pendingDeletion` hasta que RRHH la confirme con dos confirmaciones; luego se elimina o desactiva según tenga nóminas.
- El panel y la barra lateral muestran el número de accesos y bajas pendientes en un cuadro de borde rojo.

### Documentación

- `/api/docs`: visor HTML interactivo generado desde la especificación.
- `/api/openapi.json`: documento OpenAPI 3.0.3 con esquemas, ejemplos y seguridad `bearerAuth`.

## Frontend

- **SPA** con React Router 6. Las rutas privadas se envuelven en `RequireAuth` y cada módulo usa un `Gate` que valida permisos antes de renderizar.
- **Estado de sesión** en `AuthContext`; el token se guarda en `localStorage` (`sihgem.token`) y ante un 401 se dispara `sihgem:unauthorized` para cerrar sesión.
- **Cliente API** propio basado en `fetch`: `api.get/post/put/delete`, `qs` para query strings y `downloadFile` para exportaciones binarias.
- **Shell administrativo**: barra oscura superior, franja azul con las categorías del menú (desplegables), menú lateral oscuro colapsable con persistencia, cajón móvil y menú de usuario con cambio de contraseña.
- **UI propia**: primitivas en `components/ui.tsx` y estilos Tailwind; sin bibliotecas de componentes.
- **Gráficos SVG propios** en el panel: barras mensuales, desglose de gastos y ejecución presupuestaria.

## Modelo de datos (resumen)

- **Seguridad**: `User`, `Role`, `Permission`, `RolePermission`, `AuditLog`.
- **Configuración**: `EntityConfig`, `FiscalYear`, `Account`, `CostCenter`, `ExpenseElement`, `Sequence`.
- **Contabilidad**: `JournalEntry`, `JournalLine` (con estado y tipo de asiento).
- **Comercial**: `Customer`, `Product`, `Warehouse`, `InventoryStock`, `InventoryLot`, `InventoryMovement`, `Invoice`, `InvoiceLine`, `CreditNote`.
- **Finanzas**: `BankAccount`, `Receipt`, `Payment`, `Loan`, `LoanInstallment`.
- **Operación**: `FixedAsset`, `AssetDepreciation`, `Employee`, `PayrollSettings`, `PayrollPeriod`, `PayrollItem`, `Budget`, `BudgetLine`, `CostDistribution`, `CostDistributionLine`, `ProductionCost`, `EnergyEquipment`, `EnergyConsumption`, `Vehicle`, `TripSheet`.

## Decisiones de diseño

| Decisión | Motivo |
| --- | --- |
| Monorepo con npm workspaces | Un solo `install`, scripts compartidos y tipos alineados. |
| Contabilidad dentro de la transacción del módulo | Si el asiento falla, la operación de negocio se revierte: nunca hay descuadres. |
| Cuentas estándar por código | Integración automática sin configuración manual por cada flujo. |
| RBAC por permisos, no por roles fijos | Los roles agrupan permisos y los usuarios heredan accesos por departamento. |
| Exportadores propios (PDF y SpreadsheetML) | Cero dependencias nativas, despliegue simple en Windows/Linux. |
| Datos monetarios como `Decimal` | Precisión contable; la API los serializa como string y el frontend usa `num()`/`fmtMoney()`. |
| Seed determinista y verificable | Permite validar integridad (débitos = créditos, inventario cuadrado) en cada carga. |
