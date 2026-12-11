const errorResponse = {
  description: 'Error de la solicitud',
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/Error' },
    },
  },
};

const okResponse = (description: string, schema: object = { type: 'object' }) => ({
  description,
  content: { 'application/json': { schema } },
});

const auth = [{ bearerAuth: [] }];

export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'SiHGEM API',
    version: '1.0.0',
    description: [
      'API del **Sistema Integral Híbrido de Gestión Empresarial Mixta (SiHGEM)**.',
      '',
      'ERP modular con contabilidad como núcleo. Los módulos de Facturación, Finanzas, Nómina, Inventario, Activos, Costos y Energía generan asientos contables automáticos y validan la partida doble.',
      '',
      '### Autenticación',
      '1. Ejecute `POST /api/auth/login` con las credenciales.',
      '2. Copie el `token` devuelto y use **Authorize** con el esquema `bearerAuth`.',
      '',
      '### Usuario inicial',
      '`Administrador` / `Admin27*` (creado por el seed).',
    ].join('\n'),
    contact: { name: 'Equipo SiHGEM' },
  },
  servers: [{ url: 'http://localhost:4000', description: 'Desarrollo' }],
  tags: [
    { name: 'Autenticación', description: 'Inicio de sesión y perfil del usuario.' },
    { name: 'Seguridad', description: 'Usuarios, roles, permisos granulares y auditoría.' },
    { name: 'Configuración', description: 'Entidad, ejercicios fiscales, catálogo de cuentas y centros de costo.' },
    { name: 'Contabilidad', description: 'Asientos, libros, balanza y estados financieros.' },
    { name: 'Facturación', description: 'Facturas, clientes y notas de crédito/débito.' },
    { name: 'Finanzas', description: 'Bancos, cajas, cobros, pagos, conciliación y créditos.' },
    { name: 'Inventario', description: 'Almacenes, productos, movimientos y valoración PEPS/promedio.' },
    { name: 'Activos fijos', description: 'Registro, depreciación y bajas de activos.' },
    { name: 'Nómina', description: 'Empleados, cálculo de nómina y comprobante contable.' },
    { name: 'Presupuestos', description: 'Presupuestos por cuenta/centro y ejecución real.' },
    { name: 'Costos', description: 'Distribución de costos indirectos y costos de producción/servicios.' },
    { name: 'Energía', description: 'Consumos, combustibles, hojas de ruta y alertas.' },
    { name: 'Reportes', description: 'Catálogo, vista previa y exportación a Excel/PDF.' },
    { name: 'Panel', description: 'Indicadores financieros y operativos.' },
  ],
  security: auth,
  paths: {
    '/api/auth/login': {
      post: {
        tags: ['Autenticación'],
        summary: 'Iniciar sesión',
        security: [],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/LoginRequest' },
              example: { username: 'Administrador', password: 'Admin27*' },
            },
          },
        },
        responses: {
          200: okResponse('Sesión iniciada', { $ref: '#/components/schemas/LoginResponse' }),
          401: errorResponse,
        },
      },
    },
    '/api/auth/first-access': {
      post: {
        tags: ['Autenticación'],
        summary: 'Primer acceso del trabajador con carnet de identidad',
        description:
          'Verifica el carnet dos veces contra el registro de Nómina. Solo aplica a trabajadores con un usuario vinculado que aún no tenga credenciales propias. La sesión emitida es de solo lectura hasta completar la activación.',
        security: [],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['idNumber', 'confirmIdNumber'],
                properties: {
                  idNumber: { type: 'string', example: '87041212345' },
                  confirmIdNumber: { type: 'string', example: '87041212345' },
                },
              },
            },
          },
        },
        responses: {
          200: okResponse('Carnet verificado y sesión de primer acceso iniciada'),
          403: errorResponse,
          404: errorResponse,
        },
      },
    },
    '/api/auth/setup-credentials': {
      post: {
        tags: ['Autenticación'],
        summary: 'Crear usuario y contraseña definitivos del trabajador',
        description:
          'Disponible solo para trabajadores activos, con contrato permanente, rol aprobado y sin credenciales configuradas. Requiere la sesión de primer acceso.',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['username', 'password', 'confirmPassword'],
                properties: {
                  username: { type: 'string', minLength: 3, example: 'ana.perez' },
                  password: { type: 'string', minLength: 8 },
                  confirmPassword: { type: 'string', minLength: 8 },
                },
              },
            },
          },
        },
        responses: {
          200: okResponse('Credenciales creadas correctamente'),
          403: errorResponse,
          409: errorResponse,
        },
      },
    },
    '/api/auth/me': {
      get: {
        tags: ['Autenticación'],
        summary: 'Obtener usuario autenticado y sus permisos',
        responses: { 200: okResponse('Perfil del usuario'), 401: errorResponse },
      },
    },
    '/api/auth/change-password': {
      post: {
        tags: ['Autenticación'],
        summary: 'Cambiar la contraseña del usuario autenticado',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['currentPassword', 'newPassword'],
                properties: {
                  currentPassword: { type: 'string' },
                  newPassword: { type: 'string', minLength: 8 },
                },
              },
            },
          },
        },
        responses: { 200: okResponse('Contraseña actualizada'), 400: errorResponse },
      },
    },
    '/api/users': {
      get: {
        tags: ['Seguridad'],
        summary: 'Listar usuarios',
        responses: { 200: okResponse('Usuarios con su rol'), 403: errorResponse },
      },
      post: {
        tags: ['Seguridad'],
        summary: 'Crear usuario',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['username', 'fullName', 'roleId', 'password'],
                properties: {
                  username: { type: 'string', example: 'contador2' },
                  fullName: { type: 'string', example: 'Ana Pérez' },
                  email: { type: 'string', format: 'email' },
                  department: { type: 'string', example: 'Contabilidad' },
                  roleId: { type: 'string' },
                  password: { type: 'string', minLength: 8 },
                },
              },
            },
          },
        },
        responses: { 201: okResponse('Usuario creado'), 400: errorResponse, 409: errorResponse },
      },
    },
    '/api/roles': {
      get: {
        tags: ['Seguridad'],
        summary: 'Listar roles con permisos y cantidad de usuarios',
        responses: { 200: okResponse('Roles del sistema') },
      },
      post: {
        tags: ['Seguridad'],
        summary: 'Crear rol con permisos',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/RoleInput' },
            },
          },
        },
        responses: { 201: okResponse('Rol creado'), 400: errorResponse },
      },
    },
    '/api/roles/{id}': {
      put: {
        tags: ['Seguridad'],
        summary: 'Actualizar rol y sus permisos',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/RoleInput' } } },
        },
        responses: { 200: okResponse('Rol actualizado'), 404: errorResponse },
      },
    },
    '/api/permissions': {
      get: {
        tags: ['Seguridad'],
        summary: 'Catálogo completo de permisos por módulo',
        responses: { 200: okResponse('Permisos') },
      },
    },
    '/api/audit-logs': {
      get: {
        tags: ['Seguridad'],
        summary: 'Consultar la bitácora de auditoría',
        parameters: [
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 150 } },
          { name: 'module', in: 'query', schema: { type: 'string' } },
        ],
        responses: { 200: okResponse('Eventos de auditoría') },
      },
    },
    '/api/config/entity': {
      get: {
        tags: ['Configuración'],
        summary: 'Obtener los datos fiscales de la entidad',
        responses: { 200: okResponse('Configuración de la entidad') },
      },
      put: {
        tags: ['Configuración'],
        summary: 'Actualizar datos de la entidad, moneda e impuesto',
        responses: { 200: okResponse('Configuración actualizada'), 400: errorResponse },
      },
    },
    '/api/config/accounts': {
      get: {
        tags: ['Configuración'],
        summary: 'Listar catálogo de cuentas',
        responses: { 200: okResponse('Catálogo de cuentas') },
      },
      post: {
        tags: ['Configuración'],
        summary: 'Crear cuenta contable',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/AccountInput' },
            },
          },
        },
        responses: { 201: okResponse('Cuenta creada'), 400: errorResponse },
      },
    },
    '/api/config/cost-centers': {
      get: {
        tags: ['Configuración'],
        summary: 'Listar centros de costo',
        responses: { 200: okResponse('Centros de costo') },
      },
      post: {
        tags: ['Configuración'],
        summary: 'Crear centro de costo',
        responses: { 201: okResponse('Centro de costo creado') },
      },
    },
    '/api/config/fiscal-years': {
      get: {
        tags: ['Configuración'],
        summary: 'Listar ejercicios fiscales',
        responses: { 200: okResponse('Ejercicios fiscales') },
      },
      post: {
        tags: ['Configuración'],
        summary: 'Crear ejercicio fiscal',
        responses: { 201: okResponse('Ejercicio creado') },
      },
    },
    '/api/accounting/entries': {
      get: {
        tags: ['Contabilidad'],
        summary: 'Listar asientos contables',
        parameters: [
          { name: 'from', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'to', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'status', in: 'query', schema: { type: 'string', enum: ['DRAFT', 'POSTED', 'VOID'] } },
          { name: 'type', in: 'query', schema: { type: 'string' } },
          { name: 'search', in: 'query', schema: { type: 'string' } },
        ],
        responses: { 200: okResponse('Asientos con líneas de detalle') },
      },
      post: {
        tags: ['Contabilidad'],
        summary: 'Registrar asiento manual (valida partida doble)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/JournalEntryInput' },
            },
          },
        },
        responses: { 201: okResponse('Asiento registrado'), 400: errorResponse },
      },
    },
    '/api/accounting/entries/{id}/post': {
      post: {
        tags: ['Contabilidad'],
        summary: 'Publicar un asiento en borrador',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: okResponse('Asiento publicado'), 400: errorResponse },
      },
    },
    '/api/accounting/ledger': {
      get: {
        tags: ['Contabilidad'],
        summary: 'Libro Mayor por cuenta con saldo corrido',
        parameters: [
          { name: 'accountId', in: 'query', required: true, schema: { type: 'string' } },
          { name: 'from', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'to', in: 'query', schema: { type: 'string', format: 'date' } },
        ],
        responses: { 200: okResponse('Mayor de la cuenta') },
      },
    },
    '/api/accounting/trial-balance': {
      get: {
        tags: ['Contabilidad'],
        summary: 'Balanza de comprobación',
        parameters: [
          { name: 'from', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'to', in: 'query', schema: { type: 'string', format: 'date' } },
        ],
        responses: { 200: okResponse('Balanza con totales') },
      },
    },
    '/api/accounting/financial-statements': {
      get: {
        tags: ['Contabilidad'],
        summary: 'Balance de situación y estado de resultados',
        parameters: [
          { name: 'from', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'to', in: 'query', schema: { type: 'string', format: 'date' } },
        ],
        responses: { 200: okResponse('Estados financieros') },
      },
    },
    '/api/billing/invoices': {
      get: {
        tags: ['Facturación'],
        summary: 'Listar facturas con estado de cobro',
        responses: { 200: okResponse('Facturas') },
      },
      post: {
        tags: ['Facturación'],
        summary: 'Emitir factura e integrar contabilidad, CxC e inventario',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/InvoiceInput' },
            },
          },
        },
        responses: { 201: okResponse('Factura emitida'), 400: errorResponse },
      },
    },
    '/api/billing/invoices/{id}/issue': {
      post: {
        tags: ['Facturación'],
        summary: 'Emitir una factura en borrador',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: okResponse('Factura emitida'), 400: errorResponse },
      },
    },
    '/api/billing/notes': {
      post: {
        tags: ['Facturación'],
        summary: 'Emitir nota de crédito o débito con asiento automático',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['type', 'invoiceId', 'date', 'amount', 'reason'],
                properties: {
                  type: { type: 'string', enum: ['CREDIT', 'DEBIT'] },
                  invoiceId: { type: 'string' },
                  date: { type: 'string', format: 'date' },
                  amount: { type: 'number' },
                  reason: { type: 'string' },
                },
              },
            },
          },
        },
        responses: { 201: okResponse('Nota emitida'), 400: errorResponse },
      },
    },
    '/api/finance/receipts': {
      get: {
        tags: ['Finanzas'],
        summary: 'Listar cobros',
        responses: { 200: okResponse('Cobros') },
      },
      post: {
        tags: ['Finanzas'],
        summary: 'Registrar cobro y aplicar a factura',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ReceiptInput' },
            },
          },
        },
        responses: { 201: okResponse('Cobro registrado'), 400: errorResponse },
      },
    },
    '/api/finance/payments': {
      get: {
        tags: ['Finanzas'],
        summary: 'Listar pagos',
        responses: { 200: okResponse('Pagos') },
      },
      post: {
        tags: ['Finanzas'],
        summary: 'Registrar pago con asiento automático',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/PaymentInput' },
            },
          },
        },
        responses: { 201: okResponse('Pago registrado'), 400: errorResponse },
      },
    },
    '/api/finance/bank-accounts': {
      get: {
        tags: ['Finanzas'],
        summary: 'Listar cuentas bancarias y cajas',
        responses: { 200: okResponse('Cuentas') },
      },
      post: {
        tags: ['Finanzas'],
        summary: 'Crear cuenta bancaria o caja chica',
        responses: { 201: okResponse('Cuenta creada') },
      },
    },
    '/api/finance/reconciliation': {
      get: {
        tags: ['Finanzas'],
        summary: 'Conciliación bancaria básica',
        parameters: [
          { name: 'bankAccountId', in: 'query', required: true, schema: { type: 'string' } },
          { name: 'from', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'to', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'statementBalance', in: 'query', schema: { type: 'number' } },
        ],
        responses: { 200: okResponse('Transacciones y diferencia') },
      },
    },
    '/api/finance/loans': {
      get: {
        tags: ['Finanzas'],
        summary: 'Listar créditos y amortizaciones',
        responses: { 200: okResponse('Créditos') },
      },
      post: {
        tags: ['Finanzas'],
        summary: 'Registrar crédito y generar tabla de amortización',
        responses: { 201: okResponse('Crédito creado') },
      },
    },
    '/api/inventory/products': {
      get: {
        tags: ['Inventario'],
        summary: 'Listar productos con existencias valoradas',
        responses: { 200: okResponse('Productos') },
      },
      post: {
        tags: ['Inventario'],
        summary: 'Crear producto o servicio',
        responses: { 201: okResponse('Producto creado') },
      },
    },
    '/api/inventory/movements': {
      get: {
        tags: ['Inventario'],
        summary: 'Listar movimientos de inventario',
        responses: { 200: okResponse('Movimientos') },
      },
      post: {
        tags: ['Inventario'],
        summary: 'Registrar entrada, salida o ajuste con asiento automático',
        responses: { 201: okResponse('Movimiento registrado'), 400: errorResponse },
      },
    },
    '/api/inventory/stock': {
      get: {
        tags: ['Inventario'],
        summary: 'Existencias por almacén y producto',
        responses: { 200: okResponse('Existencias') },
      },
    },
    '/api/assets': {
      get: {
        tags: ['Activos fijos'],
        summary: 'Listar activos fijos',
        responses: { 200: okResponse('Activos') },
      },
      post: {
        tags: ['Activos fijos'],
        summary: 'Registrar activo fijo con asiento de alta',
        responses: { 201: okResponse('Activo registrado') },
      },
    },
    '/api/assets/depreciate': {
      post: {
        tags: ['Activos fijos'],
        summary: 'Ejecutar depreciación automática del período',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['period'],
                properties: { period: { type: 'string', example: '2026-11' } },
              },
            },
          },
        },
        responses: { 200: okResponse('Depreciación procesada'), 400: errorResponse },
      },
    },
    '/api/payroll/employees': {
      get: {
        tags: ['Nómina'],
        summary: 'Listar empleados',
        description:
          'Sin el permiso payroll.salary se omite la remuneración. El estado de acceso, las credenciales y las solicitudes pendientes se incluyen para el flujo de activación.',
        responses: { 200: okResponse('Empleados') },
      },
      post: {
        tags: ['Nómina'],
        summary: 'Registrar empleado, contrato y solicitud de acceso',
        description:
          'Solo Administración y Recursos Humanos. Recursos Humanos no puede marcar al trabajador como activo ni asignar el rol Administrador del Sistema; sus roles y permisos quedan pendientes de confirmación.',
        responses: { 201: okResponse('Empleado creado'), 400: errorResponse, 403: errorResponse },
      },
    },
    '/api/payroll/employees/{id}': {
      put: {
        tags: ['Nómina'],
        summary: 'Actualizar empleado, contrato y accesos',
        description:
          'Administración puede activar o desactivar. Una desactivación por Administración genera una solicitud de baja que Recursos Humanos debe confirmar.',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: okResponse('Empleado actualizado'), 403: errorResponse, 404: errorResponse },
      },
      delete: {
        tags: ['Nómina'],
        summary: 'Solicitar o ejecutar la baja del trabajador',
        description:
          'Administración registra una solicitud pendiente; Recursos Humanos la confirma con doble confirmación en la interfaz. Sin nóminas asociadas el registro se elimina; con nóminas se desactiva.',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: okResponse('Solicitud o baja procesada'), 403: errorResponse, 404: errorResponse },
      },
    },
    '/api/payroll/employees/{id}/confirm-deletion': {
      post: {
        tags: ['Nómina'],
        summary: 'Confirmar la baja solicitada por Administración (solo RRHH)',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: okResponse('Baja confirmada'), 403: errorResponse, 404: errorResponse },
      },
    },
    '/api/payroll/employees/{id}/cancel-deletion': {
      post: {
        tags: ['Nómina'],
        summary: 'Cancelar una solicitud de baja pendiente',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: okResponse('Solicitud cancelada'), 403: errorResponse },
      },
    },
    '/api/payroll/access-options': {
      get: {
        tags: ['Nómina'],
        summary: 'Roles y permisos asignables al trabajador',
        description:
          'Devuelve cada rol con los códigos de permiso permitidos. El rol Administrador del Sistema se excluye para usuarios que no sean Administración.',
        responses: { 200: okResponse('Roles y permisos'), 403: errorResponse },
      },
    },
    '/api/payroll/pending-access': {
      get: {
        tags: ['Nómina'],
        summary: 'Cantidad de accesos y bajas pendientes de confirmación',
        responses: { 200: okResponse('Contadores de pendientes') },
      },
    },
    '/api/payroll/employees/{id}/approve-access': {
      post: {
        tags: ['Nómina'],
        summary: 'Aprobar roles y permisos solicitados por Recursos Humanos',
        description:
          'Solo Administración. Al aprobar, se crea o actualiza el usuario vinculado con credenciales pendientes de primer acceso.',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: okResponse('Accesos aprobados'), 403: errorResponse },
      },
    },
    '/api/payroll/employees/{id}/reject-access': {
      post: {
        tags: ['Nómina'],
        summary: 'Rechazar roles y permisos solicitados por Recursos Humanos',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: okResponse('Solicitud rechazada'), 403: errorResponse },
      },
    },
    '/api/payroll/periods': {
      get: {
        tags: ['Nómina'],
        summary: 'Listar períodos de nómina',
        responses: { 200: okResponse('Períodos') },
      },
      post: {
        tags: ['Nómina'],
        summary: 'Crear período de nómina',
        responses: { 201: okResponse('Período creado') },
      },
    },
    '/api/payroll/periods/{id}/calculate': {
      post: {
        tags: ['Nómina'],
        summary: 'Calcular nómina del período',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: okResponse('Nómina calculada'), 400: errorResponse },
      },
    },
    '/api/payroll/periods/{id}/post': {
      post: {
        tags: ['Nómina'],
        summary: 'Generar comprobante contable de nómina',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: okResponse('Nómina contabilizada'), 400: errorResponse },
      },
    },
    '/api/budgets': {
      get: {
        tags: ['Presupuestos'],
        summary: 'Listar presupuestos',
        responses: { 200: okResponse('Presupuestos') },
      },
      post: {
        tags: ['Presupuestos'],
        summary: 'Crear presupuesto por cuenta y centro de costo',
        responses: { 201: okResponse('Presupuesto creado') },
      },
    },
    '/api/budgets/{id}/execution': {
      get: {
        tags: ['Presupuestos'],
        summary: 'Comparativa presupuesto vs. real',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { 200: okResponse('Ejecución presupuestaria') },
      },
    },
    '/api/costs/distributions': {
      get: {
        tags: ['Costos'],
        summary: 'Listar distribuciones de costos indirectos',
        responses: { 200: okResponse('Distribuciones') },
      },
      post: {
        tags: ['Costos'],
        summary: 'Crear distribución porcentual por centro de costo',
        responses: { 201: okResponse('Distribución creada') },
      },
    },
    '/api/costs/production': {
      get: {
        tags: ['Costos'],
        summary: 'Listar costos de producción o servicios',
        responses: { 200: okResponse('Costos') },
      },
      post: {
        tags: ['Costos'],
        summary: 'Calcular costo unitario de producción o servicio',
        responses: { 201: okResponse('Costo calculado') },
      },
    },
    '/api/energy/consumptions': {
      get: {
        tags: ['Energía'],
        summary: 'Listar consumos energéticos',
        responses: { 200: okResponse('Consumos') },
      },
      post: {
        tags: ['Energía'],
        summary: 'Registrar consumo con asiento automático',
        responses: { 201: okResponse('Consumo registrado') },
      },
    },
    '/api/energy/trips': {
      get: {
        tags: ['Energía'],
        summary: 'Listar hojas de ruta',
        responses: { 200: okResponse('Hojas de ruta') },
      },
      post: {
        tags: ['Energía'],
        summary: 'Registrar hoja de ruta y calcular índice de consumo',
        responses: { 201: okResponse('Hoja de ruta registrada') },
      },
    },
    '/api/energy/alerts': {
      get: {
        tags: ['Energía'],
        summary: 'Alertas por desviaciones de consumo y combustible',
        responses: { 200: okResponse('Alertas calculadas') },
      },
    },
    '/api/reports': {
      get: {
        tags: ['Reportes'],
        summary: 'Catálogo de reportes disponibles',
        responses: { 200: okResponse('Catálogo') },
      },
    },
    '/api/reports/{slug}': {
      get: {
        tags: ['Reportes'],
        summary: 'Vista previa de un reporte en JSON',
        parameters: [
          { name: 'slug', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'from', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'to', in: 'query', schema: { type: 'string', format: 'date' } },
        ],
        responses: { 200: okResponse('Datos del reporte'), 404: errorResponse },
      },
    },
    '/api/reports/{slug}/export': {
      get: {
        tags: ['Reportes'],
        summary: 'Exportar reporte a Excel o PDF',
        parameters: [
          { name: 'slug', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'format', in: 'query', required: true, schema: { type: 'string', enum: ['xlsx', 'pdf'] } },
          { name: 'from', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'to', in: 'query', schema: { type: 'string', format: 'date' } },
        ],
        responses: {
          200: { description: 'Archivo generado (application/pdf o spreadsheetml)' },
          400: errorResponse,
        },
      },
    },
    '/api/dashboard': {
      get: {
        tags: ['Panel'],
        summary: 'Indicadores, series mensuales y alertas del panel',
        responses: { 200: okResponse('Datos del panel') },
      },
    },
  },
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Token JWT devuelto por /api/auth/login',
      },
    },
    schemas: {
      Error: {
        type: 'object',
        properties: {
          message: { type: 'string', example: 'Datos inválidos' },
          details: { type: 'array', items: { type: 'object' } },
        },
      },
      LoginRequest: {
        type: 'object',
        required: ['username', 'password'],
        properties: {
          username: { type: 'string', example: 'Administrador' },
          password: { type: 'string', example: 'Admin27*' },
        },
      },
      LoginResponse: {
        type: 'object',
        properties: {
          token: { type: 'string' },
          user: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              username: { type: 'string' },
              fullName: { type: 'string' },
              department: { type: 'string' },
              role: { type: 'object' },
              permissions: { type: 'array', items: { type: 'string' } },
            },
          },
        },
      },
      RoleInput: {
        type: 'object',
        required: ['name', 'code'],
        properties: {
          code: { type: 'string', example: 'CONTADOR' },
          name: { type: 'string', example: 'Contador General' },
          description: { type: 'string' },
          department: { type: 'string', example: 'Contabilidad' },
          permissionCodes: {
            type: 'array',
            items: { type: 'string' },
            example: ['dashboard.view', 'accounting.view', 'accounting.create', 'reports.view'],
          },
        },
      },
      AccountInput: {
        type: 'object',
        required: ['code', 'name', 'type'],
        properties: {
          code: { type: 'string', example: '1120' },
          name: { type: 'string', example: 'Banco operativo' },
          type: { type: 'string', enum: ['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE', 'COST'] },
          parentId: { type: 'string', nullable: true },
          isPostable: { type: 'boolean', default: true },
          active: { type: 'boolean', default: true },
        },
      },
      JournalEntryInput: {
        type: 'object',
        required: ['date', 'description', 'lines'],
        properties: {
          date: { type: 'string', format: 'date' },
          description: { type: 'string', example: 'Provisión de servicios básicos' },
          reference: { type: 'string' },
          status: { type: 'string', enum: ['DRAFT', 'POSTED'], default: 'POSTED' },
          lines: {
            type: 'array',
            minItems: 2,
            items: {
              type: 'object',
              required: ['accountId'],
              properties: {
                accountId: { type: 'string' },
                costCenterId: { type: 'string', nullable: true },
                description: { type: 'string' },
                debit: { type: 'number', default: 0 },
                credit: { type: 'number', default: 0 },
              },
            },
          },
        },
      },
      InvoiceInput: {
        type: 'object',
        required: ['customerId', 'date', 'lines'],
        properties: {
          type: { type: 'string', enum: ['SALE', 'SERVICE'], default: 'SALE' },
          customerId: { type: 'string' },
          date: { type: 'string', format: 'date' },
          dueDate: { type: 'string', format: 'date' },
          notes: { type: 'string' },
          draft: { type: 'boolean', default: false },
          lines: {
            type: 'array',
            items: {
              type: 'object',
              required: ['quantity', 'unitPrice', 'taxRate'],
              properties: {
                productId: { type: 'string', nullable: true },
                warehouseId: { type: 'string', nullable: true },
                description: { type: 'string' },
                quantity: { type: 'number', example: 2 },
                unitPrice: { type: 'number', example: 1500 },
                taxRate: { type: 'number', example: 16 },
              },
            },
          },
        },
      },
      ReceiptInput: {
        type: 'object',
        required: ['customerId', 'date', 'amount', 'bankAccountId'],
        properties: {
          customerId: { type: 'string' },
          invoiceId: { type: 'string', nullable: true },
          date: { type: 'string', format: 'date' },
          amount: { type: 'number', example: 1000 },
          method: { type: 'string', enum: ['CASH', 'TRANSFER', 'CHECK', 'CARD'] },
          bankAccountId: { type: 'string' },
          reference: { type: 'string' },
        },
      },
      PaymentInput: {
        type: 'object',
        required: ['beneficiary', 'concept', 'date', 'amount', 'bankAccountId', 'debitAccountId'],
        properties: {
          beneficiary: { type: 'string', example: 'Empresa Eléctrica' },
          concept: { type: 'string', example: 'Consumo eléctrico de octubre' },
          date: { type: 'string', format: 'date' },
          amount: { type: 'number', example: 2500 },
          method: { type: 'string', enum: ['CASH', 'TRANSFER', 'CHECK', 'CARD'] },
          bankAccountId: { type: 'string' },
          debitAccountId: { type: 'string' },
          reference: { type: 'string' },
        },
      },
    },
  },
};
