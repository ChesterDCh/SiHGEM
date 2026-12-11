Actúa como un equipo de desarrollo full-stack senior. Tu objetivo es crear una plataforma web integral de gestión contable y financiera (ERP) modular, escalable y segura. El sistema debe estar inspirado en la arquitectura de sistemas como Versat Sarasola, pero modernizado para la web.

Requisitos técnicos:
- Frontend: React (o Next.js) + TypeScript + Tailwind CSS.
- Backend: Node.js + Express (o NestJS) con TypeScript.
- Base de Datos: PostgreSQL con Prisma ORM.
- Autenticación: JWT con roles y permisos granulares (RBAC).

Estructura de Módulos Requeridos:

1. **Configuración y Seguridad**:
   - Gestión de usuarios, roles y permisos por módulo.
   - Definición de clasificadores contables (catálogo de cuentas, centros de costo).
   - Configuración de la entidad (datos fiscales, moneda base, ejercicios fiscales).

2. **Contabilidad General**:
   - Registro de asientos contables (manuales y automáticos desde otros módulos).
   - Libro Diario y Libro Mayor.
   - Balanza de comprobación y Estados Financieros básicos.

3. **Costos y Procesos**:
   - Definición de elementos de gasto y centros de costo.
   - Distribución de costos indirectos.
   - Cálculo de costos de producción/servicios.

4. **Finanzas, Caja y Banco**:
   - Gestión de cuentas bancarias y cajas chicas.
   - Registro de cobros y pagos (conciliación bancaria básica).
   - Control de créditos bancarios y cálculo de intereses.

5. **Control de Inventarios**:
   - Gestión de almacenes y productos (entradas/salidas).
   - Control de stock mínimo y valoración de inventarios (PEPS/Promedio).

6. **Control de Activos Fijos**:
   - Registro de activos, cálculo de depreciación automática y bajas.

7. **Facturación**:
   - Emisión de facturas (ventas/servicios) y notas de crédito/débito.
   - Integración automática con Contabilidad y Cuentas por Cobrar.

8. **Nómina de Salarios (Inspirado en Fastos)**:
   - *Nota: Fastos es un sistema de RRHH cubano que gestiona empleados, plantilla y asistencia [citation:1][citation:16].*
   - Implementa un submódulo de **Gestión de Personal** (registro de empleados, datos contractuales).
   - Cálculo de nómina (salarios base, deducciones, impuestos).
   - Generación de comprobante contable de nómina automático.

9. **Planificación y Presupuestos**:
   - Definición de presupuestos por centro de costo/cuenta.
   - Control de ejecución presupuestaria (comparativa real vs. presupuesto).

10. **Módulo Adicional: Gestión Energética (Inspirado en Energux)**:
    - *Nota: Energux es un sistema cubano para el control de portadores energéticos (combustible, electricidad, agua) [citation:17][citation:21].*
    - Registro de consumos por área/equipo.
    - Control de combustible por vehículo (hojas de ruta básicas y cálculo de índices de consumo) [citation:17].
    - Alertas por desviaciones significativas en el consumo.

11. **Generador de Reportes**:
    - Exportación a Excel/PDF de todos los listados y estados financieros.
    - Dashboard con KPIs financieros y operativos.

Instrucciones de Ejecución:
- Inicia configurando el proyecto (package.json, tsconfig, esquema de Prisma).
- Implementa primero el módulo de Configuración y Seguridad (es la base para el resto).
- Asegura que la contabilidad sea el núcleo: cada módulo (Facturación, Nómina, Energía) debe generar asientos contables automáticos.
- Incluye datos de prueba (seeds) para facilitar la validación.
- Genera documentación básica de la API (Swagger/OpenAPI).

Comienza por el análisis de arquitectura y luego procede a escribir el código.