# API de SiHGEM

- Base: `http://localhost:4000/api`
- Formato: JSON (`application/json`), salvo exportaciones de reportes (PDF/Excel).
- Autenticación: `Authorization: Bearer <token>` en todas las rutas salvo `/auth/login`.
- Documentación interactiva: `/api/docs` · Especificación: `/api/openapi.json`.

## Autenticación

```http
POST /api/auth/login
Content-Type: application/json

{ "username": "Administrador", "password": "Admin27*" }
```

Respuesta:

```json
{
  "token": "<jwt>",
  "user": {
    "id": "…",
    "username": "Administrador",
    "fullName": "Administrador del Sistema",
    "role": { "id": "…", "code": "ADMIN", "name": "Administrador del Sistema", "department": "Dirección General" },
    "permissions": ["dashboard.view", "security.view", "…"]
  }
}
```

| Método | Ruta | Descripción |
| --- | --- | --- |
| POST | `/auth/login` | Inicia sesión (limitado por intentos fallidos) |
| POST | `/auth/first-access` | Primer acceso: verifica dos veces el carnet de Nómina y emite una sesión de solo lectura |
| POST | `/auth/setup-credentials` | Crea usuario y contraseña definitivos tras completar la activación |
| GET | `/auth/demo-users` | Usuarios de demostración por rol con sus permisos (público, sin contraseñas) |
| GET | `/auth/me` | Perfil del usuario autenticado y permisos |
| POST | `/auth/change-password` | Cambia la contraseña (`currentPassword`, `newPassword`) |

### Primer acceso y activación

1. Recursos Humanos registra al trabajador en Nómina con su carnet y solicita rol y permisos. La solicitud queda pendiente.
2. Administración confirma los accesos en Nómina; el sistema crea el usuario vinculado con `credentialsSet: false`.
3. El trabajador entra por **Primer acceso** ingresando dos veces su carnet. La sesión se muestra en blanco y negro y en modo solo lectura.
4. Administración marca al trabajador como **Activo** y Recursos Humanos establece el contrato **Permanente**.
5. El trabajador crea su usuario y contraseña desde **Cambiar contraseña** (arriba de **Salir**).
6. Solo entonces puede modificar información y usar sus permisos.

Mientras falte cualquiera de los pasos, el backend rechaza las peticiones que no sean `GET` con el mensaje de solo lectura.

## Convenciones

- **Permisos**: patrón `<módulo>.<acción>`. El rol `ADMIN` omite la verificación.
- **Listados**: aceptan filtros de texto (`search`) y `limit` donde aplica.
- **Rangos de fecha**: `from` y `to` en formato `AAAA-MM-DD` para libros, reportes y conciliación.
- **Errores**: `{ "message": "Descripción en español", "details": … }` con código HTTP 400/401/403/404/409.
- **Decimales**: los montos se serializan como string para conservar precisión; el frontend los convierte con `num()`.
- **Estados de asiento**: `DRAFT`, `POSTED`, `VOID`. Solo `POSTED` afecta saldos.

## Seguridad y auditoría

Montado en la raíz de `/api`. Permisos: `security.view/create/update/delete`, `audit.view`.

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET/POST | `/users` | Listar / crear usuarios (`idNumber` = carnet de identidad) |
| PUT/DELETE | `/users/:id` | Editar / desactivar |
| GET/POST | `/roles` | Listar / crear roles con permisos |
| PUT/DELETE | `/roles/:id` | Editar / eliminar |
| GET | `/permissions` | Catálogo de permisos |
| GET | `/audit-logs` | Bitácora (`module`, `limit`) |

Solo Administración y Recursos Humanos pueden crear, editar o desactivar usuarios; Recursos Humanos no puede asignar el rol Administrador del Sistema. El módulo de Seguridad y Auditoría permanece visible únicamente para Administrador y Auditor.

## Configuración

Prefijo `/api/config`. Permisos: `config.view`, `config.manage`.

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET/PUT | `/entity` | Datos fiscales de la entidad (`logoUrl` acepta una imagen en data URL) |
| GET/POST | `/fiscal-years` | Ejercicios fiscales |
| PUT | `/fiscal-years/:id` | Editar / marcar vigente |
| POST | `/fiscal-years/:id/close` | Cerrar ejercicio |
| GET/POST | `/accounts` | Catálogo de cuentas |
| PUT/DELETE | `/accounts/:id` | Editar / desactivar cuenta |
| GET/POST | `/cost-centers` | Centros de costo |
| PUT/DELETE | `/cost-centers/:id` | Editar / eliminar |
| GET/POST | `/expense-elements` | Elementos de gasto |
| PUT/DELETE | `/expense-elements/:id` | Editar / eliminar |

`GET /api/masters` entrega en una sola respuesta cuentas, centros de costo, elementos de gasto, ejercicios, bancos, productos, almacenes, clientes y empleados para poblar los formularios del frontend.

## Contabilidad

Prefijo `/api/accounting`. Permisos: `accounting.view/create/post`.

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/entries` | Asientos con líneas (`search`, `status`, `from`, `to`, `limit`) |
| GET | `/entries/:id` | Asiento con detalle |
| POST | `/entries` | Asiento manual (`date`, `description`, `lines[]` con débito/crédito) |
| POST | `/entries/:id/post` | Contabilizar |
| POST | `/entries/:id/void` | Anular con reversa |
| GET | `/journal` | Libro Diario (`from`, `to`) |
| GET | `/ledger` | Libro Mayor (`accountId` requerido, `from`, `to`) |
| GET | `/trial-balance` | Balanza de comprobación con totales |
| GET | `/financial-statements` | Balance de situación y estado de resultados |

Ejemplo de asiento manual:

```json
{
  "date": "2026-12-10",
  "description": "Provisión de servicios básicos",
  "lines": [
    { "accountId": "<cuenta gasto>", "debit": 1500, "description": "Electricidad" },
    { "accountId": "<cuenta banco>", "credit": 1500 }
  ]
}
```

## Facturación

Prefijo `/api/billing`. Permisos: `billing.view/create/update`.

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/invoices` | Facturas (`search`, `status`, `from`, `to`, `limit`) |
| GET | `/invoices/:id` | Factura con líneas y cobros |
| POST | `/invoices` | Crear; `draft: true` la deja en borrador; sin `draft` se emite y contabiliza |
| POST | `/invoices/:id/issue` | Emitir borrador (descuenta inventario y contabiliza) |
| POST | `/invoices/:id/void` | Anular con reversa y restitución de stock |
| GET/POST | `/customers` | Clientes |
| PUT/DELETE | `/customers/:id` | Editar / desactivar |
| GET/POST | `/notes` | Notas de crédito/débito |
| POST | `/notes/:id/void` | Anular nota |

```json
{
  "type": "SALE",
  "customerId": "<cliente>",
  "date": "2026-12-10",
  "dueDate": "2026-12-31",
  "lines": [
    { "productId": "<producto>", "warehouseId": "<almacén>", "quantity": 2, "unitPrice": 100, "taxRate": 16 }
  ]
}
```

Para servicios, cada línea usa `description`, `quantity`, `unitPrice` y `taxRate` sin `productId`.

## Finanzas, caja y banco

Prefijo `/api/finance`. Permisos: `finance.view/create/update`.

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET/POST | `/bank-accounts` | Cuentas de banco y caja |
| PUT/DELETE | `/bank-accounts/:id` | Editar / desactivar |
| GET/POST | `/receipts` | Cobros de clientes (`customerId`, `invoiceId?`, `bankAccountId`, `amount`) |
| POST | `/receipts/:id/reconcile` | Conciliar cobro |
| POST | `/receipts/:id/void` | Anular con reversa |
| GET/POST | `/payments` | Pagos (`beneficiary`, `debitAccountId`, `bankAccountId`, `amount`) |
| POST | `/payments/:id/reconcile` | Conciliar pago |
| POST | `/payments/:id/void` | Anular con reversa |
| GET | `/reconciliation` | Conciliación bancaria (`bankAccountId`, `from`, `to`) |
| GET/POST | `/loans` | Créditos bancarios e intereses |
| POST | `/loans/:id/installments/:installmentId/pay` | Pagar cuota (genera asiento por capital + interés) |

## Inventario

Prefijo `/api/inventory`. Permisos: `inventory.view/create/update`.

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET/POST | `/warehouses` | Almacenes |
| PUT/DELETE | `/warehouses/:id` | Editar / desactivar |
| GET/POST | `/products` | Productos y servicios |
| PUT/DELETE | `/products/:id` | Editar / desactivar |
| GET | `/stock` | Existencias por almacén/producto con costo promedio |
| GET | `/valuation` | Valoración consolidada (PEPS/promedio) |
| GET/POST | `/movements` | Movimientos (`type` IN/OUT/ADJUSTMENT, `postEntry`) |
| GET | `/low-stock` | Productos bajo stock mínimo |

```json
{
  "type": "IN",
  "warehouseId": "<almacén>",
  "productId": "<producto>",
  "quantity": 10,
  "unitCost": 25.5,
  "date": "2026-12-10",
  "reference": "Compra 001",
  "postEntry": true
}
```

Los productos aceptan `category` y, para equipos de cómputo, `techSpecs` con los datos del equipo:

```json
{
  "name": "PC de escritorio",
  "category": "PC",
  "price": 1200,
  "techSpecs": {
    "model": "OptiPlex 7010",
    "brand": "Dell",
    "inventoryNumber": "INV-PC-001",
    "seal": "S-2026-014",
    "printer": "HP LaserJet M404",
    "monitor": "Dell 24\"",
    "backup": "UPS APC 650VA",
    "mouseKeyboard": "Logitech MK270",
    "accessories": "Webcam, adaptador HDMI",
    "department": "Contabilidad",
    "responsible": "Ana María Rodríguez"
  }
}
```

`techSpecs` aplica cuando la categoría es `PC` (o comienza por «PC»); el resto de productos puede omitirlo.

## Activos fijos

Prefijo `/api/assets`. Permisos: `assets.view/create/manage`.

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/assets` | Listado con filtros |
| GET | `/assets/:id` | Detalle |
| POST | `/assets` | Alta (genera asiento contra caja/banco) |
| PUT | `/assets/:id` | Editar |
| POST | `/assets/:id/dispose` | Baja con resultado contable |
| GET | `/assets/depreciations` | Depreciaciones registradas |
| POST | `/assets/depreciate` | Depreciar un período (`period` AAAA-MM) |

## Nómina

Prefijo `/api/payroll`. Permisos: `payroll.view`, `payroll.create`, `payroll.process`, `payroll.salary`.

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET/POST | `/employees` | Empleados (`idNumber` = carnet que verifica el primer acceso) |
| PUT/DELETE | `/employees/:id` | Editar / solicitar o ejecutar la baja |
| POST | `/employees/:id/confirm-deletion` | Confirma la baja solicitada por Administración (solo RRHH) |
| POST | `/employees/:id/cancel-deletion` | Cancela una solicitud de baja |
| GET | `/access-options` | Roles con sus permisos permitidos (excluye Administrador para RRHH) |
| GET | `/pending-access` | Contadores de accesos y bajas pendientes |
| POST | `/employees/:id/approve-access` | Confirma los roles/permisos solicitados (`payroll.approve`) |
| POST | `/employees/:id/reject-access` | Rechaza la solicitud pendiente (`payroll.approve`) |
| GET/PUT | `/settings` | Parámetros de cálculo (aportes, impuesto) |
| GET/POST | `/periods` | Períodos (`name`, `startDate`, `endDate`) |
| GET | `/periods/:id` | Período con ítems |
| POST | `/periods/:id/calculate` | Calcula (`{}` o `{ items: [{ employeeId, daysWorked, overtimeHours… }] }`) |
| POST | `/periods/:id/post` | Contabiliza |
| POST | `/periods/:id/pay` | Paga (`{ bankAccountId }`) |

Flujo: `DRAFT → CALCULATED → POSTED → PAID`.

Visibilidad: sin `payroll.salary` el listado de empleados omite la remuneración y los períodos de nómina (y sus montos) requieren `payroll.salary`. Los parámetros de cálculo requieren `payroll.process`. El contrato, el carnet, el estado de acceso y las credenciales se conservan para poder completar la activación.

Accesos del trabajador: al guardar `roleName` y `permissionCodes`, un usuario con `payroll.approve` (Administración) los aplica de inmediato; cualquier otro usuario (por ejemplo RRHH) los deja como solicitud pendiente (`pendingApproval`) hasta que el administrador la confirme o rechace. Solo se pueden marcar permisos incluidos en el rol elegido y RRHH no puede asignar el rol Administrador del Sistema.

Bajas: una eliminación o desactivación solicitada por Administración crea `pendingDeletion`. Recursos Humanos debe confirmarla con doble confirmación en Nómina; entonces el trabajador se elimina si no tiene nóminas o se desactiva si las tiene. La solicitud puede cancelarse.

El banco del empleado se elige entre `BANDEC`, `BFI`, `BPA` y `Metropolitano`, o «Otro u otros» con varios bancos separados por comas.

## Presupuestos

Prefijo `/api/budgets`. Permisos: `budgets.view/create/approve`.

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET/POST | `/budgets` | Listado con líneas / crear |
| PUT/DELETE | `/budgets/:id` | Editar / eliminar |
| POST | `/budgets/:id/status` | Cambiar estado (`{ "status": "APPROVED" }`) |
| GET | `/budgets/:id/execution` | Ejecución real vs. presupuesto (`from`, `to`) |

Estados: `DRAFT → APPROVED → CLOSED`.

## Costos y procesos

Prefijo `/api/costs`. Permisos: `costs.view/create/post`.

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET/POST | `/distributions` | Distribuciones de costos indirectos |
| DELETE | `/distributions/:id` | Eliminar borrador |
| POST | `/distributions/:id/post` | Contabilizar |
| GET/POST | `/production` | Costos de producción/servicios |
| POST | `/production/:id/post` | Contabilizar y fijar costo unitario |

Las líneas de distribución deben sumar **100 %**:

```json
{
  "period": "2026-12",
  "date": "2026-12-10",
  "description": "Distribución de gastos generales",
  "totalAmount": 1000,
  "sourceAccountId": "<cuenta origen>",
  "lines": [
    { "costCenterId": "<cc1>", "accountId": "<cuenta destino>", "percentage": 60 },
    { "costCenterId": "<cc2>", "accountId": "<cuenta destino>", "percentage": 40 }
  ]
}
```

## Gestión energética

Prefijo `/api/energy`. Permisos: `energy.view/create/manage`.

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET/POST | `/equipment` | Equipos |
| PUT | `/equipment/:id` | Editar |
| GET/POST | `/consumptions` | Consumos por área/equipo (puede contabilizar) |
| GET/POST | `/vehicles` | Vehículos |
| PUT | `/vehicles/:id` | Editar |
| GET/POST | `/trips` | Hojas de ruta con combustible y distancia |
| GET | `/summary` | Totales por portador y período |
| GET | `/alerts` | Desviaciones significativas de consumo |

```json
{
  "date": "2026-12-10",
  "type": "ELECTRICITY",
  "area": "Planta principal",
  "equipmentId": null,
  "quantity": 120,
  "unit": "kWh",
  "cost": 240,
  "reference": "Factura eléctrica",
  "postEntry": true
}
```

## Reportes

Prefijo `/api/reports`. Permisos: `reports.view`, `reports.export`.

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/` | Catálogo de reportes visibles según los permisos del usuario |
| GET | `/:slug` | Dataset JSON (`from`, `to` según el reporte). Incluye `print` con el identificador del trabajador y la matriz del código QR |
| GET | `/:slug/export?format=pdf\|xls` | Descarga del archivo |

Slugs: `journal`, `ledger`, `trial-balance`, `balance-sheet`, `income-statement`, `invoices`, `receivables`, `stock`, `fixed-assets`, `depreciation`, `employees`, `payroll`, `budget-execution`, `energy`, `cashbook`, `system-users`, `audit-log`.

Cada reporte exige el permiso de consulta de su módulo (por ejemplo `accounting.view`, `payroll.view`, `security.view` o `audit.view`); el catálogo solo devuelve los reportes accesibles para el usuario. `payroll` requiere además `payroll.salary`, y el reporte `employees` oculta la columna de salario si el usuario no tiene ese permiso. Los reportes de la categoría **Sistema** (`system-users`, `audit-log`) están disponibles para el Administrador y el Auditor.

`format=xlsx` se acepta como alias de `xls`. Los archivos se nombran `SiHGEM-<slug>-AAAA-MM-DD.<ext>`.

El rol **Auditor** es de solo consulta: puede exportar únicamente en **PDF**. El resto de roles con `reports.export` pueden elegir PDF o Excel.

## Panel

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/api/dashboard` | KPIs, evolución mensual, gastos por categoría, presupuesto, asientos recientes, stock bajo y facturas vencidas |

## Notificaciones

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/api/notifications?limit=20` | Actividad reciente (usuario, acción y módulo), filtrada por los permisos del usuario |

Las notificaciones se muestran en la campana de la cabecera y se actualizan cada minuto.

## Copias de seguridad

Prefijo `/api/backups`. Copias y restauración limitadas por rol:

- `backups.create`: generar y descargar copias generales o por módulo (**Administrador** y **Auditor**).
- `backups.restore`: restaurar copias (**solo Administrador**).

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/modules` | Módulos respaldables |
| GET | `/files` | Copias almacenadas en el servidor |
| GET | `/files/:name` | Descarga una copia almacenada |
| GET | `/export?scope=general\|<módulo>` | Genera y descarga un ZIP con el XML |
| POST | `/restore` | Restaura un ZIP enviado como cuerpo binario (`application/zip`, hasta 60 MB) |

- El respaldo es un **XML** con las tablas del alcance elegido, comprimido en **ZIP**.
- El nombre del archivo sigue `SiHGEM_Backup_Usuario_AAAA-MM-DD.zip` (con sufijo del módulo cuando aplica).
- La restauración inserta los registros que no existan; no sobrescribe ni elimina datos actuales.
- Copias automáticas: una por módulo cada mes y una general al año, almacenadas en `apps/api/backups`.

## Salud del sistema

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/api/health` | Estado de la API |
| GET | `/api/health/db` | Conectividad con PostgreSQL |

## Matriz de permisos por módulo

| Módulo | Permisos |
| --- | --- |
| Panel | `dashboard.view` |
| Seguridad | `security.view`, `security.create`, `security.update`, `security.delete`, `security.roles`, `audit.view` |
| Configuración | `config.view`, `config.manage` |
| Contabilidad | `accounting.view`, `accounting.create`, `accounting.post` |
| Facturación | `billing.view`, `billing.create`, `billing.update` |
| Finanzas | `finance.view`, `finance.create`, `finance.update` |
| Inventario | `inventory.view`, `inventory.create`, `inventory.update` |
| Activos | `assets.view`, `assets.create`, `assets.manage` |
| Nómina | `payroll.view`, `payroll.create`, `payroll.process`, `payroll.salary`, `payroll.approve` |
| Presupuestos | `budgets.view`, `budgets.create`, `budgets.approve` |
| Costos | `costs.view`, `costs.create`, `costs.post` |
| Energía | `energy.view`, `energy.create`, `energy.manage` |
| Reportes | `reports.view`, `reports.export` |
| Copias de seguridad | `backups.create`, `backups.restore` |

El rol `ADMIN` tiene los 42 permisos y omite cualquier verificación.
