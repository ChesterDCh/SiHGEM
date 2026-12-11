/**
 * SiHGEM · Carga inicial de datos de demostración
 * ------------------------------------------------------------------
 * Crea la configuración de la entidad, el catálogo de cuentas, los roles
 * departamentales, los usuarios, los maestros y un año completo de
 * operaciones integradas (facturación, cobros, pagos, nómina, activos,
 * inventarios, energía, costos y presupuestos) con contabilidad balanceada.
 *
 * Ejecutar con: npm run db:seed -w @sihgem/api
 * ADVERTENCIA: este script restablece los datos operativos de SiHGEM.
 */

import {
  Account,
  AccountType,
  BankAccount,
  CostCenter,
  Customer,
  Employee,
  EnergyEquipment,
  FixedAsset,
  Invoice,
  Prisma,
  Product,
  Vehicle,
  Warehouse,
} from '@prisma/client';
import { prisma } from '../src/lib/prisma';
import { hashPassword } from '../src/lib/password';
import { money, num } from '../src/lib/money';
import { nextNumber } from '../src/lib/sequence';
import { createCodeEntry } from '../src/services/accounting.service';
import { stockIn } from '../src/services/inventory.service';
import { invoicePaymentStatus, issueInvoice } from '../src/services/billing.service';

// ─────────────────────────────────────────────────────────────
// Utilidades
// ─────────────────────────────────────────────────────────────

const YEAR = 2026;
const ADMIN_PASSWORD = 'Admin27*';
const STAFF_PASSWORD = 'Sihgem27*';

/** Fecha local (evita desplazamientos por zona horaria). */
const d = (year: number, month: number, day: number, hour = 10): Date =>
  new Date(year, month - 1, day, hour, 0, 0, 0);

const addDays = (date: Date, days: number): Date => {
  const clone = new Date(date);
  clone.setDate(clone.getDate() + days);
  return clone;
};

const lastDayOfMonth = (month: number): Date =>
  new Date(YEAR, month, 0, 18, 0, 0, 0);

const pad = (value: number, size = 2): string => String(value).padStart(size, '0');

const section = (title: string) => {
  console.log(`\n▶ ${title}`);
};

const run = <T>(fn: (tx: Prisma.TransactionClient) => Promise<T>, timeout = 60_000): Promise<T> =>
  prisma.$transaction(fn, { timeout });

// ─────────────────────────────────────────────────────────────
// 0. Limpieza de datos de demostración
// ─────────────────────────────────────────────────────────────

async function resetData() {
  section('Restableciendo datos anteriores');
  await prisma.tripSheet.deleteMany();
  await prisma.vehicle.deleteMany();
  await prisma.energyConsumption.deleteMany();
  await prisma.energyEquipment.deleteMany();
  await prisma.productionCost.deleteMany();
  await prisma.costDistributionLine.deleteMany();
  await prisma.costDistribution.deleteMany();
  await prisma.budgetLine.deleteMany();
  await prisma.budget.deleteMany();
  await prisma.payrollItem.deleteMany();
  await prisma.payrollPeriod.deleteMany();
  await prisma.payrollSettings.deleteMany();
  await prisma.employee.deleteMany();
  await prisma.assetDepreciation.deleteMany();
  await prisma.fixedAsset.deleteMany();
  await prisma.loanInstallment.deleteMany();
  await prisma.loan.deleteMany();
  await prisma.payment.deleteMany();
  await prisma.receipt.deleteMany();
  await prisma.creditNote.deleteMany();
  await prisma.invoiceLine.deleteMany();
  await prisma.invoice.deleteMany();
  await prisma.customer.deleteMany();
  await prisma.bankAccount.deleteMany();
  await prisma.inventoryMovement.deleteMany();
  await prisma.inventoryLot.deleteMany();
  await prisma.inventoryStock.deleteMany();
  await prisma.product.deleteMany();
  await prisma.warehouse.deleteMany();
  await prisma.journalLine.deleteMany();
  await prisma.journalEntry.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.rolePermission.deleteMany();
  await prisma.user.deleteMany();
  await prisma.role.deleteMany();
  await prisma.permission.deleteMany();
  await prisma.expenseElement.deleteMany();
  await prisma.account.updateMany({ data: { parentId: null } });
  await prisma.account.deleteMany();
  await prisma.costCenter.deleteMany();
  await prisma.sequence.deleteMany();
  await prisma.fiscalYear.deleteMany();
  await prisma.entityConfig.deleteMany();
  console.log('  Datos anteriores eliminados.');
}

// ─────────────────────────────────────────────────────────────
// 1. Seguridad: permisos, roles y usuarios
// ─────────────────────────────────────────────────────────────

const PERMISSIONS: Array<[string, string, string, string]> = [
  ['dashboard.view', 'dashboard', 'view', 'Ver panel de control'],
  ['security.view', 'security', 'view', 'Ver usuarios, roles y auditoría'],
  ['security.create', 'security', 'create', 'Crear usuarios y roles'],
  ['security.update', 'security', 'update', 'Editar usuarios y roles'],
  ['security.delete', 'security', 'delete', 'Desactivar usuarios y eliminar roles'],
  ['security.roles', 'security', 'roles', 'Administrar roles y permisos'],
  ['audit.view', 'audit', 'view', 'Consultar la bitácora de auditoría'],
  ['config.view', 'config', 'view', 'Ver la configuración y los maestros'],
  ['config.manage', 'config', 'manage', 'Administrar configuración y maestros'],
  ['accounting.view', 'accounting', 'view', 'Ver asientos y estados contables'],
  ['accounting.create', 'accounting', 'create', 'Crear asientos contables'],
  ['accounting.post', 'accounting', 'post', 'Contabilizar y reversar asientos'],
  ['billing.view', 'billing', 'view', 'Ver clientes, facturas y notas'],
  ['billing.create', 'billing', 'create', 'Crear facturas, clientes y notas'],
  ['billing.update', 'billing', 'update', 'Editar, emitir y anular documentos'],
  ['finance.view', 'finance', 'view', 'Ver caja, banco, cobros y pagos'],
  ['finance.create', 'finance', 'create', 'Registrar cobros, pagos y créditos'],
  ['finance.update', 'finance', 'update', 'Conciliar y anular movimientos'],
  ['inventory.view', 'inventory', 'view', 'Ver almacenes, productos y existencias'],
  ['inventory.create', 'inventory', 'create', 'Crear almacenes, productos y entradas'],
  ['inventory.update', 'inventory', 'update', 'Editar maestros y ajustar inventarios'],
  ['assets.view', 'assets', 'view', 'Ver activos fijos y depreciaciones'],
  ['assets.create', 'assets', 'create', 'Registrar activos fijos'],
  ['assets.manage', 'assets', 'manage', 'Depreciar y dar de baja activos'],
  ['payroll.view', 'payroll', 'view', 'Ver empleados y nóminas'],
  ['payroll.create', 'payroll', 'create', 'Gestionar empleados y períodos'],
  ['payroll.process', 'payroll', 'process', 'Calcular, contabilizar y pagar nóminas'],
  ['payroll.salary', 'payroll', 'salary', 'Ver salarios y períodos de nómina'],
  ['payroll.approve', 'payroll', 'approve', 'Confirmar roles y permisos de trabajadores'],
  ['budgets.view', 'budgets', 'view', 'Ver presupuestos y su ejecución'],
  ['budgets.create', 'budgets', 'create', 'Crear y editar presupuestos'],
  ['budgets.approve', 'budgets', 'approve', 'Aprobar o cerrar presupuestos'],
  ['costs.view', 'costs', 'view', 'Ver costos y distribuciones'],
  ['costs.create', 'costs', 'create', 'Registrar costos y distribuciones'],
  ['costs.post', 'costs', 'post', 'Contabilizar costos'],
  ['energy.view', 'energy', 'view', 'Ver consumos, vehículos y alertas'],
  ['energy.create', 'energy', 'create', 'Registrar consumos y hojas de ruta'],
  ['energy.manage', 'energy', 'manage', 'Administrar equipos y vehículos'],
  ['reports.view', 'reports', 'view', 'Consultar reportes'],
  ['reports.export', 'reports', 'export', 'Exportar reportes a Excel y PDF'],
  ['backups.create', 'backups', 'create', 'Generar copias de seguridad'],
  ['backups.restore', 'backups', 'restore', 'Restaurar copias de seguridad'],
];

const ROLE_DEFINITIONS: Array<{
  code: string;
  name: string;
  department: string;
  description: string;
  permissions: string[];
  isSystem?: boolean;
}> = [
  {
    code: 'ADMIN',
    name: 'Administrador del Sistema',
    department: 'Dirección General',
    description: 'Acceso total a todos los módulos y a la configuración de seguridad.',
    permissions: ['*'],
    isSystem: true,
  },
  {
    code: 'CONTADOR',
    name: 'Contador General',
    department: 'Contabilidad',
    description: 'Contabilidad general, estados financieros y consulta de documentos.',
    permissions: [
      'dashboard.view',
      'accounting.view',
      'accounting.create',
      'accounting.post',
      'config.view',
      'billing.view',
      'finance.view',
      'payroll.view',
      'payroll.salary',
      'reports.view',
      'reports.export',
    ],
  },
  {
    code: 'FINANZAS',
    name: 'Especialista de Finanzas',
    department: 'Finanzas',
    description: 'Caja, banco, cobros, pagos, créditos y conciliación bancaria.',
    permissions: [
      'dashboard.view',
      'finance.view',
      'finance.create',
      'finance.update',
      'billing.view',
      'config.view',
      'reports.view',
      'reports.export',
    ],
  },
  {
    code: 'INVENTARIO',
    name: 'Jefe de Inventarios',
    department: 'Inventarios',
    description: 'Almacenes, productos, movimientos y valoración de existencias.',
    permissions: [
      'dashboard.view',
      'inventory.view',
      'inventory.create',
      'inventory.update',
      'billing.view',
      'reports.view',
      'reports.export',
    ],
  },
  {
    code: 'FACTURACION',
    name: 'Especialista de Facturación',
    department: 'Facturación',
    description: 'Clientes, facturas, notas de crédito y débito.',
    permissions: [
      'dashboard.view',
      'billing.view',
      'billing.create',
      'billing.update',
      'finance.view',
      'inventory.view',
      'reports.view',
      'reports.export',
    ],
  },
  {
    code: 'RRHH',
    name: 'Especialista de Recursos Humanos',
    department: 'Recursos Humanos',
    description: 'Empleados, cálculo y pago de nóminas.',
    permissions: [
      'dashboard.view',
      'payroll.view',
      'payroll.create',
      'payroll.process',
      'reports.view',
      'reports.export',
    ],
  },
  {
    code: 'PRESUPUESTO',
    name: 'Especialista de Presupuestos',
    department: 'Presupuestos',
    description: 'Formulación, aprobación y control de ejecución presupuestaria.',
    permissions: [
      'dashboard.view',
      'budgets.view',
      'budgets.create',
      'budgets.approve',
      'costs.view',
      'reports.view',
      'reports.export',
    ],
  },
  {
    code: 'ENERGIA',
    name: 'Especialista de Energía',
    department: 'Gestión Energética',
    description: 'Consumos energéticos, equipos, combustible y hojas de ruta.',
    permissions: [
      'dashboard.view',
      'energy.view',
      'energy.create',
      'energy.manage',
      'reports.view',
      'reports.export',
    ],
  },
  {
    code: 'AUDITOR',
    name: 'Auditor Interno',
    department: 'Auditoría',
    description: 'Consulta transversal de todos los módulos y de la bitácora.',
    permissions: [
      'dashboard.view',
      'audit.view',
      'security.view',
      'config.view',
      'accounting.view',
      'billing.view',
      'finance.view',
      'inventory.view',
      'assets.view',
      'payroll.view',
      'budgets.view',
      'costs.view',
      'energy.view',
      'reports.view',
      'reports.export',
      'backups.create',
    ],
  },
];

const USER_DEFINITIONS: Array<{
  username: string;
  fullName: string;
  email: string;
  department: string;
  role: string;
  password: string;
}> = [
  {
    username: 'Administrador',
    fullName: 'Administrador del Sistema',
    email: 'admin@sihgem.cu',
    department: 'Dirección General',
    role: 'ADMIN',
    password: ADMIN_PASSWORD,
  },
  {
    username: 'contador',
    fullName: 'Ana María Rodríguez',
    email: 'contabilidad@sihgem.cu',
    department: 'Contabilidad',
    role: 'CONTADOR',
    password: STAFF_PASSWORD,
  },
  {
    username: 'finanzas',
    fullName: 'Carlos Manuel Pérez',
    email: 'finanzas@sihgem.cu',
    department: 'Finanzas',
    role: 'FINANZAS',
    password: STAFF_PASSWORD,
  },
  {
    username: 'inventario',
    fullName: 'Luis Alberto Gómez',
    email: 'inventario@sihgem.cu',
    department: 'Inventarios',
    role: 'INVENTARIO',
    password: STAFF_PASSWORD,
  },
  {
    username: 'facturacion',
    fullName: 'María Elena Torres',
    email: 'facturacion@sihgem.cu',
    department: 'Facturación',
    role: 'FACTURACION',
    password: STAFF_PASSWORD,
  },
  {
    username: 'rrhh',
    fullName: 'Yanet Castillo',
    email: 'rrhh@sihgem.cu',
    department: 'Recursos Humanos',
    role: 'RRHH',
    password: STAFF_PASSWORD,
  },
  {
    username: 'presupuesto',
    fullName: 'Jorge Luis Fernández',
    email: 'presupuestos@sihgem.cu',
    department: 'Presupuestos',
    role: 'PRESUPUESTO',
    password: STAFF_PASSWORD,
  },
  {
    username: 'energia',
    fullName: 'Dariel Suárez',
    email: 'energia@sihgem.cu',
    department: 'Gestión Energética',
    role: 'ENERGIA',
    password: STAFF_PASSWORD,
  },
  {
    username: 'auditor',
    fullName: 'Silvia Margarita León',
    email: 'auditoria@sihgem.cu',
    department: 'Auditoría',
    role: 'AUDITOR',
    password: STAFF_PASSWORD,
  },
];

const USER_ID_NUMBERS: Record<string, string> = {
  Administrador: '10101010101',
  contador: '20202020202',
  finanzas: '30303030303',
  inventario: '40404040404',
  facturacion: '50505050505',
  rrhh: '60606060606',
  presupuesto: '70707070707',
  energia: '80808080808',
  auditor: '90909090909',
};

async function seedSecurity() {
  section('Seguridad: permisos, roles y usuarios');
  const permissionMap = new Map<string, string>();

  for (const [code, module, action, name] of PERMISSIONS) {
    const permission = await prisma.permission.create({
      data: { code, module, action, name, description: name },
    });
    permissionMap.set(code, permission.id);
  }
  console.log(`  ${permissionMap.size} permisos.`);

  const roleMap = new Map<string, { id: string; code: string }>();
  for (const roleDef of ROLE_DEFINITIONS) {
    const role = await prisma.role.create({
      data: {
        code: roleDef.code,
        name: roleDef.name,
        department: roleDef.department,
        description: roleDef.description,
        isSystem: roleDef.isSystem ?? false,
      },
    });

    const codes =
      roleDef.permissions.includes('*') ? PERMISSIONS.map(([code]) => code) : roleDef.permissions;
    const links = codes
      .map((code) => permissionMap.get(code))
      .filter((id): id is string => Boolean(id))
      .map((permissionId) => ({ roleId: role.id, permissionId }));

    if (links.length) await prisma.rolePermission.createMany({ data: links });
    roleMap.set(role.code, role);
    console.log(`  Rol ${role.code.padEnd(13)} · ${links.length} permisos · ${role.name}`);
  }

  const userMap = new Map<string, { id: string; username: string }>();
  for (const userDef of USER_DEFINITIONS) {
    const role = roleMap.get(userDef.role);
    if (!role) throw new Error(`Rol no encontrado: ${userDef.role}`);
    const user = await prisma.user.create({
      data: {
        username: userDef.username,
        fullName: userDef.fullName,
        email: userDef.email,
        department: userDef.department,
        roleId: role.id,
        passwordHash: await hashPassword(userDef.password),
        idNumber: USER_ID_NUMBERS[userDef.username] ?? null,
        active: true,
      },
    });
    userMap.set(user.username, user);
    console.log(`  Usuario ${userDef.username.padEnd(14)} · ${role.code.padEnd(12)} · ${userDef.fullName}`);
  }

  return { permissionMap, roleMap, userMap };
}

// ─────────────────────────────────────────────────────────────
// 2. Entidad, ejercicio fiscal, catálogo de cuentas y maestros
// ─────────────────────────────────────────────────────────────

async function seedEntity() {
  section('Entidad y ejercicio fiscal');
  await prisma.entityConfig.create({
    data: {
      id: 'main',
      name: 'SiHGEM',
      legalName: 'SiHGEM · Sistema Integral Híbrido de Gestión Empresarial Mixta',
      taxId: 'NIT 900.215.478-6',
      address: 'Calle 27 # 12-45, Vedado, La Habana, Cuba',
      phone: '+53 7 832 4455',
      email: 'contacto@sihgem.cu',
      currency: 'CUP',
      currencySymbol: '$',
      taxRate: 16,
      fiscalYearStartMonth: 1,
      footerNote: 'SiHGEM · Gestión empresarial integrada · Documento generado automáticamente',
    },
  });

  const fiscalYear = await prisma.fiscalYear.create({
    data: {
      name: `Ejercicio Fiscal ${YEAR}`,
      startDate: d(YEAR, 1, 1),
      endDate: new Date(YEAR, 11, 31, 23, 59, 59),
      status: 'OPEN',
      isCurrent: true,
    },
  });
  console.log(`  ${fiscalYear.name} (abierto y vigente).`);
  return fiscalYear;
}

const ACCOUNT_DEFINITIONS: Array<[string, string, AccountType, string | null, boolean]> = [
  ['1', 'ACTIVO', 'ASSET', null, false],
  ['11', 'Activo corriente', 'ASSET', '1', false],
  ['1100', 'Caja general', 'ASSET', '11', true],
  ['1110', 'Bancos', 'ASSET', '11', true],
  ['1200', 'Cuentas por cobrar a clientes', 'ASSET', '11', true],
  ['1210', 'Otras cuentas por cobrar', 'ASSET', '11', true],
  ['1300', 'Inventario de mercancías', 'ASSET', '11', true],
  ['1310', 'Inventario en tránsito', 'ASSET', '11', true],
  ['1400', 'Activos fijos', 'ASSET', '11', true],
  ['1410', 'Depreciación acumulada', 'ASSET', '11', true],
  ['2', 'PASIVO', 'LIABILITY', null, false],
  ['21', 'Pasivo corriente', 'LIABILITY', '2', false],
  ['2100', 'Cuentas por pagar a proveedores', 'LIABILITY', '21', true],
  ['2110', 'Gastos acumulados por pagar', 'LIABILITY', '21', true],
  ['2200', 'Préstamos bancarios', 'LIABILITY', '21', true],
  ['2300', 'Salarios por pagar', 'LIABILITY', '21', true],
  ['2410', 'IVA por pagar', 'LIABILITY', '21', true],
  ['2420', 'Retenciones por pagar', 'LIABILITY', '21', true],
  ['2430', 'Seguridad social por pagar', 'LIABILITY', '21', true],
  ['2500', 'Impuestos por pagar', 'LIABILITY', '21', true],
  ['3', 'PATRIMONIO', 'EQUITY', null, false],
  ['3100', 'Capital social', 'EQUITY', '3', true],
  ['3200', 'Reservas y resultados', 'EQUITY', '3', true],
  ['4', 'INGRESOS', 'INCOME', null, false],
  ['4100', 'Ventas de mercancías', 'INCOME', '4', true],
  ['4110', 'Ingresos por servicios', 'INCOME', '4', true],
  ['4900', 'Otros ingresos', 'INCOME', '4', true],
  ['4910', 'Ganancia por baja de activos', 'INCOME', '4', true],
  ['5', 'COSTOS', 'COST', null, false],
  ['5100', 'Costo de ventas', 'COST', '5', true],
  ['5150', 'Costos aplicados', 'COST', '5', true],
  ['6', 'GASTOS', 'EXPENSE', null, false],
  ['6100', 'Gastos de salarios', 'EXPENSE', '6', true],
  ['6110', 'Alquileres', 'EXPENSE', '6', true],
  ['6120', 'Servicios públicos', 'EXPENSE', '6', true],
  ['6130', 'Mantenimiento y reparaciones', 'EXPENSE', '6', true],
  ['6140', 'Energía y combustibles', 'EXPENSE', '6', true],
  ['6150', 'Depreciación', 'EXPENSE', '6', true],
  ['6200', 'Gastos generales de administración', 'EXPENSE', '6', true],
  ['6210', 'Publicidad y promoción', 'EXPENSE', '6', true],
  ['6220', 'Transporte y fletes', 'EXPENSE', '6', true],
  ['6300', 'Intereses y comisiones', 'EXPENSE', '6', true],
  ['6900', 'Pérdida por baja de activos', 'EXPENSE', '6', true],
];

async function seedAccounts() {
  section('Catálogo de cuentas');
  const accountMap = new Map<string, Account>();
  for (const [code, name, type, parentCode, isPostable] of ACCOUNT_DEFINITIONS) {
    const parent = parentCode ? accountMap.get(parentCode) : null;
    if (parentCode && !parent) throw new Error(`Cuenta padre no encontrada: ${parentCode}`);
    const account = await prisma.account.create({
      data: {
        code,
        name,
        type,
        parentId: parent?.id ?? null,
        isPostable,
      },
    });
    accountMap.set(code, account);
  }
  console.log(`  ${accountMap.size} cuentas (${ACCOUNT_DEFINITIONS.filter((row) => row[4]).length} de movimiento).`);
  return accountMap;
}

async function seedCostCenters() {
  section('Centros de costo y elementos de gasto');
  const definitions = [
    ['CC-ADM', 'Administración General', 'Ana María Rodríguez'],
    ['CC-VEN', 'Ventas y Comercialización', 'María Elena Torres'],
    ['CC-PRO', 'Producción y Servicios', 'Roberto Valdés'],
    ['CC-LOG', 'Logística y Transporte', 'Manuel Díaz'],
    ['CC-SER', 'Servicios Técnicos', 'Dariel Suárez'],
  ];
  const map = new Map<string, CostCenter>();
  for (const [code, name, manager] of definitions) {
    const row = await prisma.costCenter.create({ data: { code, name, manager } });
    map.set(code, row);
  }
  console.log(`  ${map.size} centros de costo.`);
  return map;
}

async function seedExpenseElements(accountMap: Map<string, Account>) {
  const definitions = [
    ['ELE-SAL', 'Salarios y prestaciones', '6100', 'Gastos de personal'],
    ['ELE-ALQ', 'Alquiler de locales', '6110', 'Arrendamientos'],
    ['ELE-MAN', 'Mantenimiento de equipos', '6130', 'Servicios técnicos'],
    ['ELE-ENE', 'Electricidad', '6140', 'Energía eléctrica'],
    ['ELE-COMB', 'Combustible', '6140', 'Combustible y lubricantes'],
    ['ELE-DEP', 'Depreciación de activos', '6150', 'Depreciación'],
    ['ELE-GEN', 'Gastos generales', '6200', 'Administración'],
    ['ELE-INT', 'Intereses bancarios', '6300', 'Servicios financieros'],
  ];
  for (const [code, name, accountCode, description] of definitions) {
    const account = accountMap.get(accountCode);
    if (!account) throw new Error(`Cuenta de gasto no encontrada: ${accountCode}`);
    await prisma.expenseElement.create({
      data: { code, name, accountId: account.id, description },
    });
  }
  console.log(`  ${definitions.length} elementos de gasto.`);
}

// ─────────────────────────────────────────────────────────────
// 3. Inventarios y clientes
// ─────────────────────────────────────────────────────────────

interface ProductSeed {
  code: string;
  name: string;
  type: 'PRODUCT' | 'SERVICE';
  unit: string;
  price: number;
  cost: number;
  minStock: number;
  valuation: 'FIFO' | 'AVERAGE';
  initialQuantity: number;
}

const PRODUCTS: ProductSeed[] = [
  { code: 'CEM-001', name: 'Cemento gris 50 kg', type: 'PRODUCT', unit: 'BOLSA', price: 1250, cost: 820, minStock: 100, valuation: 'AVERAGE', initialQuantity: 400 },
  { code: 'ACE-002', name: 'Acero corrugado 1/2"', type: 'PRODUCT', unit: 'QQ', price: 4800, cost: 3350, minStock: 30, valuation: 'FIFO', initialQuantity: 80 },
  { code: 'PIN-003', name: 'Pintura acrílica blanca', type: 'PRODUCT', unit: 'GAL', price: 2100, cost: 1450, minStock: 20, valuation: 'AVERAGE', initialQuantity: 60 },
  { code: 'TUB-004', name: 'Tubería PVC 4 pulgadas', type: 'PRODUCT', unit: 'UND', price: 950, cost: 610, minStock: 40, valuation: 'AVERAGE', initialQuantity: 150 },
  { code: 'BLO-005', name: 'Bloque de hormigón 15 cm', type: 'PRODUCT', unit: 'UND', price: 85, cost: 52, minStock: 500, valuation: 'AVERAGE', initialQuantity: 1200 },
  { code: 'CAB-006', name: 'Cable eléctrico 12 AWG', type: 'PRODUCT', unit: 'M', price: 320, cost: 195, minStock: 200, valuation: 'AVERAGE', initialQuantity: 500 },
  { code: 'MAL-007', name: 'Malla electrosoldada 6 mm', type: 'PRODUCT', unit: 'M2', price: 480, cost: 310, minStock: 40, valuation: 'AVERAGE', initialQuantity: 15 },
  { code: 'SRV-008', name: 'Servicio de instalación y montaje', type: 'SERVICE', unit: 'SERV', price: 6000, cost: 0, minStock: 0, valuation: 'AVERAGE', initialQuantity: 0 },
  { code: 'SRV-009', name: 'Mantenimiento preventivo', type: 'SERVICE', unit: 'SERV', price: 8000, cost: 0, minStock: 0, valuation: 'AVERAGE', initialQuantity: 0 },
];

const CUSTOMERS = [
  { code: 'CLI-001', name: 'Comercializadora Caribe S.A.', taxId: 'NIT 910.334.221-5', email: 'compras@caribe.cu', phone: '+53 7 204 1188', address: 'Avenida 3ra # 220, Miramar, La Habana', creditLimit: 250000 },
  { code: 'CLI-002', name: 'Industrias Metálicas del Norte', taxId: 'NIT 920.118.773-1', email: 'suministros@imnor.cu', phone: '+53 7 862 5540', address: 'Zona Industrial, Santa Clara', creditLimit: 180000 },
  { code: 'CLI-003', name: 'Servicios Turísticos Malecón', taxId: 'NIT 930.552.901-8', email: 'administracion@stmalecón.cu', phone: '+53 7 861 2277', address: 'Malecón # 105, Centro Habana', creditLimit: 150000 },
  { code: 'CLI-004', name: 'Agropecuaria Valle Verde', taxId: 'NIT 940.781.664-2', email: 'finanzas@valleverde.cu', phone: '+53 7 684 3320', address: 'Carretera Central km 42, Mayabeque', creditLimit: 120000 },
  { code: 'CLI-005', name: 'Constructora Habana Nueva', taxId: 'NIT 950.209.447-0', email: 'compras@habananueva.cu', phone: '+53 7 643 7712', address: 'Calle 100 # 45-12, Marianao', creditLimit: 300000 },
  { code: 'CLI-006', name: 'Distribuidora El Trigal', taxId: 'NIT 960.667.502-4', email: 'logistica@eltrigal.cu', phone: '+53 7 228 9044', address: 'Calzada de Güines # 880, La Habana', creditLimit: 100000 },
];

async function seedInventory() {
  section('Almacenes, productos y existencias iniciales');
  const warehouseMap = new Map<string, Warehouse>();
  const central = await prisma.warehouse.create({
    data: { code: 'ALM-01', name: 'Almacén Central', location: 'Nave 1 · Zona Industrial' },
  });
  const obra = await prisma.warehouse.create({
    data: { code: 'ALM-02', name: 'Almacén de Obra', location: 'Obra Vedado · Área de acopio' },
  });
  warehouseMap.set(central.code, central);
  warehouseMap.set(obra.code, obra);

  const productMap = new Map<string, Product>();
  for (const def of PRODUCTS) {
    const product = await prisma.product.create({
      data: {
        code: def.code,
        name: def.name,
        type: def.type,
        unit: def.unit,
        price: def.price,
        cost: def.cost,
        taxRate: 16,
        minStock: def.minStock,
        valuation: def.valuation,
      },
    });
    productMap.set(product.code, product);
  }

  let initialStockValue = 0;
  for (const def of PRODUCTS) {
    if (def.type !== 'PRODUCT' || def.initialQuantity <= 0) continue;
    const product = productMap.get(def.code)!;
    await run(async (tx) => {
      await stockIn(tx, {
        warehouseId: central.id,
        productId: product.id,
        quantity: def.initialQuantity,
        unitCost: def.cost,
        date: d(YEAR, 1, 2, 9),
        reference: 'Carga inicial de existencias',
        description: `Inventario inicial · ${def.name}`,
      });
    });
    initialStockValue = money(initialStockValue + def.initialQuantity * def.cost);
    console.log(`  ${def.code} · ${def.initialQuantity} ${def.unit} · costo ${def.cost.toFixed(2)}`);
  }

  console.log(`  ${productMap.size} productos · ${warehouseMap.size} almacenes · inventario inicial ${initialStockValue.toFixed(2)}.`);
  return { central, obra, warehouseMap, productMap, initialStockValue };
}

async function seedCustomers() {
  section('Clientes');
  const map = new Map<string, Customer>();
  for (const def of CUSTOMERS) {
    const customer = await prisma.customer.create({ data: def });
    map.set(customer.code, customer);
  }
  console.log(`  ${map.size} clientes.`);
  return map;
}

// ─────────────────────────────────────────────────────────────
// 4. Finanzas: caja, banco, apertura y crédito
// ─────────────────────────────────────────────────────────────

async function seedBankAccounts(accountMap: Map<string, Account>) {
  section('Cuentas de caja y banco');
  const defs = [
    {
      code: 'CTA-001',
      name: 'Caja General',
      type: 'CASH' as const,
      bankName: null,
      accountNumber: null,
      openingBalance: 25000,
      accountCode: '1100',
    },
    {
      code: 'CTA-002',
      name: 'Banco Metropolitano · Cuenta Corriente',
      type: 'BANK' as const,
      bankName: 'Banco Metropolitano',
      accountNumber: '040-215-887-01',
      openingBalance: 320000,
      accountCode: '1110',
    },
    {
      code: 'CTA-003',
      name: 'Banco de Crédito · Cuenta de Ahorro',
      type: 'BANK' as const,
      bankName: 'Banco de Crédito y Comercio',
      accountNumber: '020-774-110-36',
      openingBalance: 80000,
      accountCode: '1110',
    },
  ];
  const map = new Map<string, BankAccount>();
  for (const def of defs) {
    const account = accountMap.get(def.accountCode);
    if (!account) throw new Error(`Cuenta contable no encontrada: ${def.accountCode}`);
    const row = await prisma.bankAccount.create({
      data: {
        code: def.code,
        name: def.name,
        bankName: def.bankName,
        accountNumber: def.accountNumber,
        type: def.type,
        currency: 'CUP',
        openingBalance: def.openingBalance,
        currentBalance: def.openingBalance,
        accountId: account.id,
      },
    });
    map.set(def.code, row);
    console.log(`  ${def.code} · ${def.name} · saldo ${def.openingBalance.toFixed(2)}`);
  }
  return map;
}

async function seedOpeningEntry(
  accountMap: Map<string, Account>,
  initialStockValue: number,
  adminId: string,
) {
  section('Asiento de apertura');
  const capital = money(25000 + 320000 + 80000 + initialStockValue);
  const entry = await run(async (tx) =>
    createCodeEntry(tx, {
      date: d(YEAR, 1, 1, 8),
      description: 'Asiento de apertura del ejercicio fiscal 2026',
      type: 'OPENING',
      sourceModule: 'accounting',
      reference: `APERTURA-${YEAR}`,
      createdById: adminId,
      lines: [
        { code: '1100', description: 'Fondo de caja inicial', debit: 25000 },
        { code: '1110', description: 'Saldos iniciales en bancos', debit: 400000 },
        { code: '1300', description: 'Inventario inicial de mercancías', debit: initialStockValue },
        { code: '3100', description: 'Capital social suscrito', credit: capital },
      ],
    }),
  );
  console.log(`  ${entry.number} · capital ${capital.toFixed(2)} · inventario ${initialStockValue.toFixed(2)}.`);
  return entry;
}

async function seedLoan(
  accountMap: Map<string, Account>,
  bankMap: Map<string, BankAccount>,
  adminId: string,
) {
  section('Crédito bancario y plan de amortización');
  const bank = bankMap.get('CTA-002')!;
  const principal = 120000;
  const annualRate = 8;
  const termMonths = 24;
  const startDate = d(YEAR, 1, 15);
  const monthlyRate = annualRate / 100 / 12;
  const quota =
    monthlyRate > 0
      ? (principal * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -termMonths))
      : principal / termMonths;

  let balance = principal;
  const installments: Array<{
    number: number;
    dueDate: Date;
    principal: number;
    interest: number;
    total: number;
    balance: number;
  }> = [];
  for (let i = 1; i <= termMonths; i++) {
    const interest = money(balance * monthlyRate);
    let principalPart = money(quota - interest);
    if (i === termMonths) principalPart = money(balance);
    balance = money(balance - principalPart);
    const dueDate = new Date(startDate);
    dueDate.setMonth(dueDate.getMonth() + i);
    installments.push({
      number: i,
      dueDate,
      principal: principalPart,
      interest,
      total: money(principalPart + interest),
      balance: Math.max(0, balance),
    });
  }

  const loan = await run(async (tx) => {
    const code = await nextNumber(tx, 'PRE', startDate);
    const created = await tx.loan.create({
      data: {
        code,
        lender: 'Banco Metropolitano',
        principal,
        annualRate,
        termMonths,
        startDate,
        bankAccountId: bank.id,
        notes: 'Financiamiento para capital de trabajo y compra de equipos.',
        installments: { create: installments },
      },
    });
    await createCodeEntry(tx, {
      date: startDate,
      description: `Desembolso del crédito ${code} · Banco Metropolitano`,
      type: 'LOAN',
      sourceModule: 'finance',
      sourceId: created.id,
      reference: code,
      createdById: adminId,
      lines: [
        { code: '1110', description: `Desembolso crédito ${code}`, debit: principal },
        { code: '2200', description: `Crédito ${code}`, credit: principal },
      ],
    });
    await tx.bankAccount.update({
      where: { id: bank.id },
      data: { currentBalance: { increment: principal } },
    });
    return tx.loan.findUniqueOrThrow({ where: { id: created.id }, include: { installments: true } });
  });

  console.log(`  ${loan.code} · ${principal.toFixed(2)} · ${termMonths} meses · cuota ${installments[0].total.toFixed(2)}.`);
  return loan;
}

async function payLoanInstallments(
  loan: Awaited<ReturnType<typeof seedLoan>>,
  bankMap: Map<string, BankAccount>,
  adminId: string,
) {
  const bank = bankMap.get('CTA-002')!;
  let paidCount = 0;
  for (const installment of loan.installments.sort((a, b) => a.number - b.number)) {
    if (installment.number > 10) break;
    await run(async (tx) => {
      const entry = await createCodeEntry(tx, {
        date: installment.dueDate,
        description: `Pago cuota ${installment.number} crédito ${loan.code} · ${loan.lender}`,
        type: 'LOAN',
        sourceModule: 'finance',
        sourceId: loan.id,
        reference: loan.code,
        createdById: adminId,
        lines: [
          { code: '2200', description: 'Abono a principal', debit: num(installment.principal) },
          ...(num(installment.interest) > 0
            ? [{ code: '6300', description: 'Intereses del crédito', debit: num(installment.interest) }]
            : []),
          { code: '1110', description: `Cuota ${installment.number}`, credit: num(installment.total) },
        ],
      });
      await tx.bankAccount.update({
        where: { id: bank.id },
        data: { currentBalance: { decrement: installment.total } },
      });
      await tx.loanInstallment.update({
        where: { id: installment.id },
        data: { paid: true, paidDate: installment.dueDate, journalEntryId: entry.id },
      });
    });
    paidCount++;
  }
  await prisma.loan.update({ where: { id: loan.id }, data: { status: 'ACTIVE' } });
  console.log(`  ${paidCount} cuotas pagadas; quedan ${loan.installments.length - paidCount} pendientes.`);
}

// ─────────────────────────────────────────────────────────────
// 5. Activos fijos y depreciación
// ─────────────────────────────────────────────────────────────

interface AssetSeed {
  name: string;
  category: string;
  acquisitionDate: Date;
  cost: number;
  residualValue: number;
  usefulLifeMonths: number;
  costCenterCode: string;
}

const ASSETS: AssetSeed[] = [
  {
    name: 'Camioneta de reparto isotérmica',
    category: 'Vehículos',
    acquisitionDate: d(YEAR, 1, 20),
    cost: 38000,
    residualValue: 4000,
    usefulLifeMonths: 60,
    costCenterCode: 'CC-LOG',
  },
  {
    name: 'Mobiliario y enseres de oficina',
    category: 'Mobiliario',
    acquisitionDate: d(YEAR, 1, 25),
    cost: 12000,
    residualValue: 600,
    usefulLifeMonths: 120,
    costCenterCode: 'CC-ADM',
  },
  {
    name: 'Servidor y equipos informáticos',
    category: 'Tecnología',
    acquisitionDate: d(YEAR, 2, 5),
    cost: 24000,
    residualValue: 1000,
    usefulLifeMonths: 36,
    costCenterCode: 'CC-ADM',
  },
  {
    name: 'Planta eléctrica de respaldo 45 kVA',
    category: 'Maquinaria',
    acquisitionDate: d(YEAR, 3, 10),
    cost: 55000,
    residualValue: 5000,
    usefulLifeMonths: 96,
    costCenterCode: 'CC-PRO',
  },
];

async function seedAssets(
  bankMap: Map<string, BankAccount>,
  costCenterMap: Map<string, CostCenter>,
  adminId: string,
) {
  section('Activos fijos');
  const bank = bankMap.get('CTA-002')!;
  const assets: FixedAsset[] = [];

  for (const def of ASSETS) {
    const costCenter = costCenterMap.get(def.costCenterCode);
    if (!costCenter) throw new Error(`Centro de costo no encontrado: ${def.costCenterCode}`);
    const asset = await run(async (tx) => {
      const code = await nextNumber(tx, 'ACT', def.acquisitionDate);
      const created = await tx.fixedAsset.create({
        data: {
          code,
          name: def.name,
          category: def.category,
          acquisitionDate: def.acquisitionDate,
          cost: def.cost,
          residualValue: def.residualValue,
          usefulLifeMonths: def.usefulLifeMonths,
          costCenterId: costCenter.id,
        },
      });
      await createCodeEntry(tx, {
        date: def.acquisitionDate,
        description: `Alta de activo fijo ${code} · ${def.name}`,
        type: 'OTHER',
        sourceModule: 'assets',
        sourceId: created.id,
        reference: code,
        createdById: adminId,
        lines: [
          { code: '1400', description: `Activo ${code}`, debit: def.cost },
          { code: '1110', description: `Compra activo ${code}`, credit: def.cost },
        ],
      });
      await tx.bankAccount.update({
        where: { id: bank.id },
        data: { currentBalance: { decrement: def.cost } },
      });
      return created;
    });
    assets.push(asset);
    console.log(`  ${asset.code} · ${def.name} · ${def.cost.toFixed(2)}`);
  }

  section('Depreciación mensual (febrero a noviembre)');
  let totalDepreciated = 0;
  for (let month = 2; month <= 11; month++) {
    const period = `${YEAR}-${pad(month)}`;
    const monthEnd = new Date(YEAR, month, 0, 18, 0, 0, 0);
    const result = await run(async (tx) => {
      const active = await tx.fixedAsset.findMany({
        where: { status: 'ACTIVE', acquisitionDate: { lte: monthEnd } },
      });
      const pending: Array<{ asset: FixedAsset; amount: number }> = [];
      for (const asset of active) {
        const depreciable = money(num(asset.cost) - num(asset.residualValue));
        const monthly = money(depreciable / asset.usefulLifeMonths);
        const remaining = money(depreciable - num(asset.accumulatedDepreciation));
        const amount = money(Math.min(monthly, Math.max(0, remaining)));
        if (amount > 0.009) pending.push({ asset, amount });
      }
      if (!pending.length) return { total: 0, count: 0 };
      const total = money(pending.reduce((acc, row) => acc + row.amount, 0));
      const entry = await createCodeEntry(tx, {
        date: monthEnd,
        description: `Depreciación del período ${period}`,
        type: 'DEPRECIATION',
        sourceModule: 'assets',
        sourceId: period,
        reference: period,
        createdById: adminId,
        lines: [
          { code: '6150', description: `Depreciación ${period}`, debit: total },
          { code: '1410', description: `Depreciación acumulada ${period}`, credit: total },
        ],
      });
      for (const row of pending) {
        await tx.assetDepreciation.create({
          data: {
            assetId: row.asset.id,
            period,
            date: monthEnd,
            amount: row.amount,
            journalEntryId: entry.id,
          },
        });
        await tx.fixedAsset.update({
          where: { id: row.asset.id },
          data: { accumulatedDepreciation: { increment: row.amount } },
        });
      }
      return { total, count: pending.length };
    });
    totalDepreciated = money(totalDepreciated + result.total);
    console.log(`  ${period} · ${result.count} activos · ${result.total.toFixed(2)}   ${entryLabel(result.total)}`);
  }
  console.log(`  Depreciación acumulada del ejercicio: ${totalDepreciated.toFixed(2)}.`);
  return assets;
}

const entryLabel = (value: number) => (value > 0 ? '' : '');

// ─────────────────────────────────────────────────────────────
// 6. Facturación, cobros y notas
// ─────────────────────────────────────────────────────────────

const PRODUCT_LINES = [
  { code: 'CEM-001', quantity: 20 },
  { code: 'ACE-002', quantity: 4 },
  { code: 'PIN-003', quantity: 3 },
  { code: 'TUB-004', quantity: 10 },
  { code: 'BLO-005', quantity: 60 },
  { code: 'CAB-006', quantity: 30 },
];

const SERVICE_LINES = [
  { code: 'SRV-008', quantity: 1, unitPrice: 70000, description: 'Contrato mensual de instalación y montaje' },
  { code: 'SRV-009', quantity: 2, unitPrice: 20000, description: 'Mantenimiento preventivo de instalaciones' },
];

interface InvoiceBuilderInput {
  type: 'SALE' | 'SERVICE';
  customerId: string;
  date: Date;
  notes: string;
  lines: Array<{
    productId: string | null;
    warehouseId: string | null;
    description: string;
    quantity: number;
    unitPrice: number;
    taxRate: number;
  }>;
}

async function createAndIssueInvoice(input: InvoiceBuilderInput, adminId: string): Promise<Invoice> {
  return run(async (tx) => {
    const number = await nextNumber(tx, 'FAC', input.date);
    const computed = input.lines.map((line) => {
      const subtotal = money(line.quantity * line.unitPrice);
      const taxAmount = money((subtotal * line.taxRate) / 100);
      return {
        productId: line.productId,
        warehouseId: line.warehouseId,
        description: line.description,
        quantity: line.quantity,
        unitPrice: line.unitPrice,
        taxRate: line.taxRate,
        subtotal,
        taxAmount,
        total: money(subtotal + taxAmount),
      };
    });
    const subtotal = money(computed.reduce((acc, line) => acc + line.subtotal, 0));
    const taxAmount = money(computed.reduce((acc, line) => acc + line.taxAmount, 0));
    const total = money(subtotal + taxAmount);
    const invoice = await tx.invoice.create({
      data: {
        number,
        type: input.type,
        customerId: input.customerId,
        date: input.date,
        dueDate: addDays(input.date, 30),
        status: 'DRAFT',
        subtotal,
        taxAmount,
        total,
        notes: input.notes,
        createdById: adminId,
        lines: { create: computed },
      },
    });
    await issueInvoice(tx, invoice.id, adminId);
    return tx.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
  });
}

async function registerReceipt(
  invoice: Invoice,
  amount: number,
  date: Date,
  bank: BankAccount,
  adminId: string,
) {
  const total = num(invoice.total);
  const paid = num(invoice.paidAmount);
  const credited = num(invoice.creditAmount);
  const balance = money(total - paid - credited);
  if (balance <= 0) return;
  const value = money(Math.min(amount, balance));

  await run(async (tx) => {
    const number = await nextNumber(tx, 'REC', date);
    const bankCode = bank.type === 'CASH' ? '1100' : '1110';
    const entry = await createCodeEntry(tx, {
      date,
      description: `Cobro ${number} · Factura ${invoice.number}`,
      type: 'RECEIPT',
      sourceModule: 'finance',
      reference: number,
      createdById: adminId,
      lines: [
        { code: bankCode, description: `Cobro ${number}`, debit: value },
        { code: '1200', description: `Cobro factura ${invoice.number}`, credit: value },
      ],
    });
    const newPaid = money(paid + value);
    await tx.invoice.update({
      where: { id: invoice.id },
      data: {
        paidAmount: newPaid,
        status: invoicePaymentStatus(total, newPaid, credited),
      },
    });
    await tx.bankAccount.update({
      where: { id: bank.id },
      data: { currentBalance: { increment: value } },
    });
    await tx.receipt.create({
      data: {
        number,
        date,
        customerId: invoice.customerId,
        invoiceId: invoice.id,
        amount: value,
        method: 'TRANSFER',
        bankAccountId: bank.id,
        reference: `Transferencia factura ${invoice.number}`,
        journalEntryId: entry.id,
        createdById: adminId,
        reconciled: date.getMonth() < 10,
        reconciledAt: date.getMonth() < 10 ? addDays(date, 2) : null,
      },
    });
  });
}

async function seedBilling(
  productMap: Map<string, Product>,
  customerMap: Map<string, Customer>,
  central: Warehouse,
  bank: BankAccount,
  adminId: string,
) {
  section('Facturación, cobros y notas');

  const productList = [...customerMap.values()];
  const invoices = new Map<string, Invoice>();

  for (let month = 1; month <= 12; month++) {
    const date = d(YEAR, month, 5);
    const customer = productList[(month - 1) % productList.length];
    const serviceCustomer = productList[(month + 2) % productList.length];

    const sale = await createAndIssueInvoice(
      {
        type: 'SALE',
        customerId: customer.id,
        date,
        notes: 'Entrega mensual de materiales de construcción.',
        lines: PRODUCT_LINES.map((line) => {
          const product = productMap.get(line.code)!;
          return {
            productId: product.id,
            warehouseId: central.id,
            description: product.name,
            quantity: line.quantity,
            unitPrice: num(product.price),
            taxRate: 16,
          };
        }),
      },
      adminId,
    );
    invoices.set(`${month}-sale`, sale);

    const service = await createAndIssueInvoice(
      {
        type: 'SERVICE',
        customerId: serviceCustomer.id,
        date: addDays(date, 1),
        notes: 'Servicios técnicos y mantenimiento contratado.',
        lines: SERVICE_LINES.map((line) => {
          const product = productMap.get(line.code)!;
          return {
            productId: product.id,
            warehouseId: null,
            description: line.description,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            taxRate: 16,
          };
        }),
      },
      adminId,
    );
    invoices.set(`${month}-service`, service);

    console.log(
      `  Facturas ${sale.number} (${money(num(sale.total)).toFixed(2)}) y ${service.number} (${money(num(service.total)).toFixed(2)}).`,
    );

    // Cobros: la factura de materiales se cobra casi siempre; la de servicios
    // acumula saldo para mostrar antigüedad de la cartera.
    if (month <= 10) {
      await registerReceipt(sale, num(sale.total), d(YEAR, month, 16), bank, adminId);
    } else if (month === 11) {
      await registerReceipt(sale, 50000, d(YEAR, month, 16), bank, adminId);
    }
    if (month <= 7) {
      await registerReceipt(service, num(service.total), d(YEAR, month, 17), bank, adminId);
    } else if (month === 8) {
      await registerReceipt(service, 60000, d(YEAR, month, 17), bank, adminId);
    }
  }

  // Nota de crédito por devolución parcial de servicios de octubre.
  const octoberService = invoices.get('10-service');
  if (octoberService) {
    const amount = 15000;
    const noteDate = d(YEAR, 10, 25);
    await run(async (tx) => {
      const number = await nextNumber(tx, 'NCR', noteDate);
      const note = await tx.creditNote.create({
        data: {
          number,
          type: 'CREDIT',
          invoiceId: octoberService.id,
          date: noteDate,
          amount,
          reason: 'Devolución parcial por servicios no ejecutados en el período.',
          status: 'ISSUED',
          createdById: adminId,
        },
      });
      const entry = await createCodeEntry(tx, {
        date: noteDate,
        description: `Nota de crédito ${number} · Factura ${octoberService.number}`,
        type: 'NOTE',
        sourceModule: 'billing',
        sourceId: note.id,
        reference: number,
        createdById: adminId,
        lines: [
          { code: '4110', description: `Nota de crédito ${number}`, debit: amount },
          { code: '1200', description: `Nota de crédito ${number}`, credit: amount },
        ],
      });
      await tx.creditNote.update({ where: { id: note.id }, data: { journalEntryId: entry.id } });
      const credited = money(num(octoberService.creditAmount) + amount);
      await tx.invoice.update({
        where: { id: octoberService.id },
        data: {
          creditAmount: credited,
          status: invoicePaymentStatus(
            num(octoberService.total),
            num(octoberService.paidAmount),
            credited,
          ),
        },
      });
    });
    console.log(`  Nota de crédito NCR · ${amount.toFixed(2)} sobre ${octoberService.number}.`);
  }

  return invoices;
}

// ─────────────────────────────────────────────────────────────
// 7. Nómina
// ─────────────────────────────────────────────────────────────

interface EmployeeSeed {
  firstName: string;
  lastName: string;
  position: string;
  department: string;
  hireDate: Date;
  baseSalary: number;
  costCenterCode: string;
  email: string;
  phone: string;
  bankAccount: string;
}

const EMPLOYEES: EmployeeSeed[] = [
  { firstName: 'Roberto', lastName: 'Valdés', position: 'Gerente General', department: 'Dirección General', hireDate: d(2023, 3, 1), baseSalary: 18000, costCenterCode: 'CC-ADM', email: 'rvaldes@sihgem.cu', phone: '+53 5 201 7788', bankAccount: '9224-5567-1101' },
  { firstName: 'Beatriz', lastName: 'Hernández', position: 'Contadora General', department: 'Contabilidad', hireDate: d(2023, 6, 12), baseSalary: 12000, costCenterCode: 'CC-ADM', email: 'bhernandez@sihgem.cu', phone: '+53 5 204 3311', bankAccount: '9224-5567-1102' },
  { firstName: 'Osvaldo', lastName: 'Ramírez', position: 'Especialista de Finanzas', department: 'Finanzas', hireDate: d(2024, 1, 15), baseSalary: 10000, costCenterCode: 'CC-ADM', email: 'oramirez@sihgem.cu', phone: '+53 5 208 4420', bankAccount: '9224-5567-1103' },
  { firstName: 'Marta', lastName: 'Sánchez', position: 'Jefa de Almacén', department: 'Inventarios', hireDate: d(2023, 9, 4), baseSalary: 9000, costCenterCode: 'CC-LOG', email: 'msanchez@sihgem.cu', phone: '+53 5 210 9904', bankAccount: '9224-5567-1104' },
  { firstName: 'Yoel', lastName: 'Martínez', position: 'Especialista de Ventas', department: 'Facturación', hireDate: d(2024, 2, 20), baseSalary: 8500, costCenterCode: 'CC-VEN', email: 'ymartinez@sihgem.cu', phone: '+53 5 213 5521', bankAccount: '9224-5567-1105' },
  { firstName: 'Lissette', lastName: 'Morales', position: 'Especialista de Recursos Humanos', department: 'Recursos Humanos', hireDate: d(2023, 11, 6), baseSalary: 9000, costCenterCode: 'CC-ADM', email: 'lmorales@sihgem.cu', phone: '+53 5 216 7743', bankAccount: '9224-5567-1106' },
  { firstName: 'Alejandro', lastName: 'Cruz', position: 'Especialista de Energía', department: 'Gestión Energética', hireDate: d(2024, 4, 8), baseSalary: 9500, costCenterCode: 'CC-PRO', email: 'acruz@sihgem.cu', phone: '+53 5 219 8832', bankAccount: '9224-5567-1107' },
  { firstName: 'Pedro', lastName: 'Sánchez', position: 'Técnico de Mantenimiento', department: 'Servicios Técnicos', hireDate: d(2024, 7, 1), baseSalary: 7000, costCenterCode: 'CC-SER', email: 'psanchez@sihgem.cu', phone: '+53 5 222 4409', bankAccount: '9224-5567-1108' },
];

async function seedEmployees(costCenterMap: Map<string, CostCenter>) {
  section('Empleados y parámetros de nómina');
  const employees: Employee[] = [];
  for (const def of EMPLOYEES) {
    const costCenter = costCenterMap.get(def.costCenterCode);
    if (!costCenter) throw new Error(`Centro de costo no encontrado: ${def.costCenterCode}`);
    const employee = await run(async (tx) => {
      const code = await nextNumber(tx, 'EMP', def.hireDate);
      return tx.employee.create({
        data: {
          code,
          firstName: def.firstName,
          lastName: def.lastName,
          idNumber: `8501${String(EMPLOYEES.indexOf(def) + 1).padStart(6, '0')}`,
          position: def.position,
          department: def.department,
          contractType: 'PERMANENT',
          hireDate: def.hireDate,
          baseSalary: def.baseSalary,
          email: def.email,
          phone: def.phone,
          bankName: 'Banco Metropolitano',
          bankAccount: def.bankAccount,
          costCenterId: costCenter.id,
        },
      });
    });
    employees.push(employee);
    console.log(`  ${employee.code} · ${def.firstName} ${def.lastName} · ${def.baseSalary.toFixed(2)}`);
  }

  await prisma.payrollSettings.create({
    data: {
      id: 'main',
      taxRate: 5,
      socialSecurityRate: 5,
      overtimeHourRate: 1.5,
    },
  });
  console.log('  Parámetros: impuesto 5% · seguridad social 5% · hora extra 1.5x.');
  return employees;
}

async function seedPayroll(
  employees: Employee[],
  bank: BankAccount,
  adminId: string,
) {
  section('Nóminas mensuales (enero a noviembre)');

  const overtime: Record<string, number> = {
    'Técnico de Mantenimiento': 6,
    'Especialista de Ventas': 3,
  };
  const bonuses: Record<string, number> = {
    'Gerente General': 1000,
    'Especialista de Ventas': 500,
  };

  let annualGross = 0;
  for (let month = 1; month <= 11; month++) {
    const periodName = `${YEAR}-${pad(month)}`;
    const startDate = d(YEAR, month, 1, 8);
    const endDate = lastDayOfMonth(month);

    const result = await run(async (tx) => {
      const period = await tx.payrollPeriod.create({
        data: { name: periodName, startDate, endDate },
      });

      const items = employees.map((employee) => {
        const baseSalary = num(employee.baseSalary);
        const overtimeHours = overtime[employee.position] ?? 0;
        const bonus = bonuses[employee.position] ?? 0;
        const overtimeHourly = baseSalary / 30 / 8;
        const overtimeAmount = money(overtimeHourly * 1.5 * overtimeHours);
        const grossPay = money(baseSalary + overtimeAmount + bonus);
        const taxDeduction = money(grossPay * 0.05);
        const socialSecurity = money(grossPay * 0.05);
        const otherDeductions = 0;
        const netPay = money(grossPay - taxDeduction - socialSecurity - otherDeductions);
        return {
          periodId: period.id,
          employeeId: employee.id,
          daysWorked: 30,
          baseSalary,
          overtimeHours,
          overtimeAmount,
          bonuses: bonus,
          grossPay,
          taxDeduction,
          socialSecurity,
          otherDeductions,
          netPay,
        };
      });

      const totalGross = money(items.reduce((acc, item) => acc + item.grossPay, 0));
      const taxTotal = money(items.reduce((acc, item) => acc + item.taxDeduction + item.otherDeductions, 0));
      const socialTotal = money(items.reduce((acc, item) => acc + item.socialSecurity, 0));
      let netTotal = money(totalGross - taxTotal - socialTotal);
      const sumNet = money(items.reduce((acc, item) => acc + item.netPay, 0));
      const residual = money(netTotal - sumNet);
      if (residual !== 0) {
        const last = items[items.length - 1];
        last.netPay = money(last.netPay + residual);
      }
      netTotal = money(items.reduce((acc, item) => acc + item.netPay, 0));

      await tx.payrollItem.createMany({ data: items });
      await tx.payrollPeriod.update({
        where: { id: period.id },
        data: {
          status: 'CALCULATED',
          totalGross,
          totalDeductions: money(taxTotal + socialTotal),
          totalNet: netTotal,
        },
      });

      const entry = await createCodeEntry(tx, {
        date: endDate,
        description: `Nómina de salarios ${periodName}`,
        type: 'PAYROLL',
        sourceModule: 'payroll',
        sourceId: period.id,
        reference: periodName,
        createdById: adminId,
        lines: [
          { code: '6100', description: `Nómina ${periodName}`, debit: totalGross },
          { code: '2300', description: `Nómina ${periodName}`, credit: netTotal },
          ...(taxTotal > 0
            ? [{ code: '2420', description: 'Retenciones e impuestos', credit: taxTotal }]
            : []),
          ...(socialTotal > 0
            ? [{ code: '2430', description: 'Seguridad social', credit: socialTotal }]
            : []),
        ],
      });
      await tx.payrollPeriod.update({
        where: { id: period.id },
        data: { status: 'POSTED', journalEntryId: entry.id },
      });

      const paymentEntry = await createCodeEntry(tx, {
        date: endDate,
        description: `Pago de nómina ${periodName}`,
        type: 'PAYROLL',
        sourceModule: 'payroll',
        sourceId: period.id,
        reference: periodName,
        createdById: adminId,
        lines: [
          { code: '2300', description: `Pago nómina ${periodName}`, debit: netTotal },
          { code: '1110', description: `Pago nómina ${periodName}`, credit: netTotal },
        ],
      });
      await tx.bankAccount.update({
        where: { id: bank.id },
        data: { currentBalance: { decrement: netTotal } },
      });
      return tx.payrollPeriod.update({
        where: { id: period.id },
        data: { status: 'PAID', paymentJournalEntryId: paymentEntry.id },
      });
    });

    annualGross = money(annualGross + num(result.totalGross));
    console.log(
      `  ${periodName} · bruto ${num(result.totalGross).toFixed(2)} · neto ${num(result.totalNet).toFixed(2)} · pagada`,
    );
  }

  // Período abierto del mes en curso, listo para calcular.
  await prisma.payrollPeriod.create({
    data: {
      name: `${YEAR}-12`,
      startDate: d(YEAR, 12, 1, 8),
      endDate: new Date(YEAR, 11, 31, 23, 59, 59),
      status: 'DRAFT',
    },
  });
  console.log(`  ${YEAR}-12 · período en borrador. Gasto anual de nómina: ${annualGross.toFixed(2)}.`);
}

// ─────────────────────────────────────────────────────────────
// 8. Pagos operativos, energía, vehículos y costos
// ─────────────────────────────────────────────────────────────

async function registerPayment(params: {
  date: Date;
  beneficiary: string;
  concept: string;
  amount: number;
  debitCode: string;
  bank: BankAccount;
  adminId: string;
  reference?: string;
}) {
  const { date, beneficiary, concept, amount, debitCode, bank, adminId, reference } = params;
  return run(async (tx) => {
    const number = await nextNumber(tx, 'PAG', date);
    const bankCode = bank.type === 'CASH' ? '1100' : '1110';
    const entry = await createCodeEntry(tx, {
      date,
      description: `Pago ${number} · ${beneficiary}`,
      type: 'PAYMENT',
      sourceModule: 'finance',
      reference: number,
      createdById: adminId,
      lines: [
        { code: debitCode, description: concept, debit: amount },
        { code: bankCode, description: `Pago ${number}`, credit: amount },
      ],
    });
    await tx.bankAccount.update({
      where: { id: bank.id },
      data: { currentBalance: { decrement: amount } },
    });
    return tx.payment.create({
      data: {
        number,
        date,
        beneficiary,
        concept,
        amount,
        method: 'TRANSFER',
        bankAccountId: bank.id,
        debitAccountId: (await tx.account.findUniqueOrThrow({ where: { code: debitCode } })).id,
        reference,
        journalEntryId: entry.id,
        createdById: adminId,
      },
    });
  });
}

async function seedOperatingPayments(
  bankMap: Map<string, BankAccount>,
  adminId: string,
) {
  section('Pagos operativos de caja y banco');
  const bank = bankMap.get('CTA-002')!;
  const cash = bankMap.get('CTA-001')!;
  let count = 0;

  for (let month = 1; month <= 11; month++) {
    await registerPayment({
      date: d(YEAR, month, 10),
      beneficiary: 'Inmobiliaria del Vedado',
      concept: `Alquiler de oficina y almacén ${YEAR}-${pad(month)}`,
      amount: 5500,
      debitCode: '6110',
      bank,
      adminId,
    });
    await registerPayment({
      date: d(YEAR, month, 12),
      beneficiary: 'Servicios Generales Integrales',
      concept: `Gastos generales de administración ${YEAR}-${pad(month)}`,
      amount: 8000,
      debitCode: '6200',
      bank,
      adminId,
    });
    if (month % 2 === 0) {
      await registerPayment({
        date: d(YEAR, month, 18),
        beneficiary: 'Taller Técnico Central',
        concept: `Mantenimiento preventivo ${YEAR}-${pad(month)}`,
        amount: 3500,
        debitCode: '6130',
        bank,
        adminId,
      });
    }
    if (month <= 6) {
      await registerPayment({
        date: d(YEAR, month, 20),
        beneficiary: 'Gastos menores de oficina',
        concept: `Compras menores de caja chica ${YEAR}-${pad(month)}`,
        amount: 500,
        debitCode: '6200',
        bank: cash,
        adminId,
      });
    }
    count += month % 2 === 0 ? 3 : 2;
  }
  console.log(`  ${count} pagos operativos registrados.`);
}

async function seedEnergy(
  bankMap: Map<string, BankAccount>,
  adminId: string,
) {
  section('Gestión energética: equipos, consumos y facturación');
  const equipmentDefs = [
    { code: 'EQP-001', name: 'Medidor eléctrico principal', type: 'ELECTRICITY' as const, area: 'Producción', unit: 'kWh', ratedConsumption: 1500 },
    { code: 'EQP-002', name: 'Medidor de agua central', type: 'WATER' as const, area: 'Administración', unit: 'm3', ratedConsumption: 80 },
    { code: 'EQP-003', name: 'Caldera de vapor', type: 'GAS' as const, area: 'Producción', unit: 'm3', ratedConsumption: 400 },
    { code: 'EQP-004', name: 'Grupo electrógeno de respaldo', type: 'FUEL' as const, area: 'Producción', unit: 'L', ratedConsumption: 120 },
  ];
  const equipmentMap = new Map<string, EnergyEquipment>();
  for (const def of equipmentDefs) {
    const row = await prisma.energyEquipment.create({ data: def });
    equipmentMap.set(def.code, row);
  }
  console.log(`  ${equipmentMap.size} equipos / medidores.`);

  const bank = bankMap.get('CTA-002')!;
  const monthlyCosts: number[] = [];

  for (let month = 1; month <= 12; month++) {
    const isDecember = month === 12;
    const entries = [
      {
        type: 'ELECTRICITY' as const,
        area: 'Producción',
        equipmentId: equipmentMap.get('EQP-001')!.id,
        quantity: isDecember ? 1800 : 1200,
        unit: 'kWh',
        cost: isDecember ? 9000 : 4800,
        reference: `Factura eléctrica ${YEAR}-${pad(month)}`,
        notes: isDecember ? 'Pico de consumo por arranque de planta de respaldo.' : 'Consumo mensual medido.',
      },
      {
        type: 'WATER' as const,
        area: 'Administración',
        equipmentId: equipmentMap.get('EQP-002')!.id,
        quantity: isDecember ? 120 : 60,
        unit: 'm3',
        cost: isDecember ? 1800 : 900,
        reference: `Factura de agua ${YEAR}-${pad(month)}`,
        notes: isDecember ? 'Incremento por reparación de red interna.' : 'Consumo mensual medido.',
      },
      {
        type: 'GAS' as const,
        area: 'Producción',
        equipmentId: equipmentMap.get('EQP-003')!.id,
        quantity: isDecember ? 500 : 350,
        unit: 'm3',
        cost: isDecember ? 1600 : 1200,
        reference: `Factura de gas ${YEAR}-${pad(month)}`,
        notes: isDecember ? 'Mayor operación de la caldera.' : 'Consumo mensual medido.',
      },
    ];

    let monthCost = 0;
    for (const item of entries) {
      const date = isDecember ? d(YEAR, 12, month === 12 ? 8 : 3, 9) : d(YEAR, month, 28, 9);
      await run(async (tx) => {
        const number = await nextNumber(tx, 'ENE', date);
        const entry = await createCodeEntry(tx, {
          date,
          description: `Consumo energético ${number} · ${item.area}`,
          type: 'ENERGY',
          sourceModule: 'energy',
          reference: number,
          createdById: adminId,
          lines: [
            { code: '6140', description: `Consumo ${item.area}`, debit: item.cost },
            { code: '2100', description: `Consumo ${number}`, credit: item.cost },
          ],
        });
        await tx.energyConsumption.create({
          data: {
            number,
            date,
            type: item.type,
            area: item.area,
            equipmentId: item.equipmentId,
            quantity: item.quantity,
            unit: item.unit,
            cost: item.cost,
            reference: item.reference,
            notes: item.notes,
            journalEntryId: entry.id,
          },
        });
      });
      monthCost = money(monthCost + item.cost);
    }
    monthlyCosts[month] = monthCost;
    console.log(`  ${YEAR}-${pad(month)} · costo energético ${monthCost.toFixed(2)}`);
  }

  // Pago de las facturas de enero a octubre (las de noviembre y diciembre quedan por pagar).
  let paid = 0;
  for (let month = 1; month <= 10; month++) {
    const date = d(YEAR, month + 1, 15);
    await registerPayment({
      date,
      beneficiary: 'Empresa de Servicios Energéticos',
      concept: `Factura energética ${YEAR}-${pad(month)}`,
      amount: monthlyCosts[month],
      debitCode: '2100',
      bank,
      adminId,
    });
    paid = money(paid + monthlyCosts[month]);
  }
  console.log(`  ${paid.toFixed(2)} pagados a proveedores energéticos.`);
}

async function seedVehicles(
  costCenterMap: Map<string, CostCenter>,
  bankMap: Map<string, BankAccount>,
  adminId: string,
) {
  section('Vehículos y hojas de ruta');
  const defs = [
    { code: 'VEH-001', plate: 'C-102-345', brand: 'Isuzu', model: 'NPR', fuelType: 'DIESEL' as const, tankCapacity: 120, referenceConsumption: 28, costCenterCode: 'CC-LOG' },
    { code: 'VEH-002', plate: 'C-204-678', brand: 'Renault', model: 'Kangoo', fuelType: 'GASOLINE' as const, tankCapacity: 55, referenceConsumption: 12, costCenterCode: 'CC-LOG' },
    { code: 'VEH-003', plate: 'C-305-901', brand: 'Lada', model: 'Vesta', fuelType: 'GASOLINE' as const, tankCapacity: 50, referenceConsumption: 9, costCenterCode: 'CC-ADM' },
  ];
  const vehicles: Vehicle[] = [];
  for (const def of defs) {
    const costCenter = costCenterMap.get(def.costCenterCode)!;
    const vehicle = await prisma.vehicle.create({
      data: {
        code: def.code,
        plate: def.plate,
        brand: def.brand,
        model: def.model,
        fuelType: def.fuelType,
        tankCapacity: def.tankCapacity,
        referenceConsumption: def.referenceConsumption,
        costCenterId: costCenter.id,
      },
    });
    vehicles.push(vehicle);
    console.log(`  ${vehicle.plate} · ${def.brand} ${def.model} · referencia ${def.referenceConsumption} L/100 km`);
  }

  const trips = [
    { month: 10, day: 5, vehicle: vehicles[0], driver: 'Manuel Díaz', origin: 'Almacén Central', destination: 'Obra Vedado', start: 118400, end: 118900, liters: 140, cost: 11200 },
    { month: 10, day: 18, vehicle: vehicles[1], driver: 'Pedro Sánchez', origin: 'Almacén Central', destination: 'Santa Clara', start: 64200, end: 64420, liters: 26, cost: 3900 },
    { month: 11, day: 6, vehicle: vehicles[0], driver: 'Manuel Díaz', origin: 'Almacén Central', destination: 'Matanzas', start: 118900, end: 119380, liters: 135, cost: 10800 },
    { month: 11, day: 20, vehicle: vehicles[2], driver: 'Alejandro Cruz', origin: 'Oficina Central', destination: 'Mayabeque', start: 32500, end: 32680, liters: 16, cost: 2400 },
    { month: 12, day: 2, vehicle: vehicles[0], driver: 'Manuel Díaz', origin: 'Almacén Central', destination: 'Obra Marianao', start: 119380, end: 119680, liters: 120, cost: 9600 },
    { month: 12, day: 7, vehicle: vehicles[1], driver: 'Pedro Sánchez', origin: 'Almacén Central', destination: 'Centro Habana', start: 64420, end: 64570, liters: 17, cost: 2550 },
  ];

  const bank = bankMap.get('CTA-002')!;
  for (const trip of trips) {
    const date = d(YEAR, trip.month, trip.day, 8);
    const distance = money(trip.end - trip.start);
    const consumptionIndex = money((trip.liters / distance) * 100);
    await run(async (tx) => {
      const number = await nextNumber(tx, 'HOJ', date);
      const entry = await createCodeEntry(tx, {
        date,
        description: `Combustible hoja de ruta ${number} · ${trip.vehicle.plate}`,
        type: 'ENERGY',
        sourceModule: 'energy',
        reference: number,
        createdById: adminId,
        lines: [
          { code: '6140', description: `Combustible ${trip.vehicle.plate}`, debit: trip.cost },
          { code: '1110', description: `Combustible ${number}`, credit: trip.cost },
        ],
      });
      await tx.bankAccount.update({
        where: { id: bank.id },
        data: { currentBalance: { decrement: trip.cost } },
      });
      await tx.tripSheet.create({
        data: {
          number,
          date,
          vehicleId: trip.vehicle.id,
          driver: trip.driver,
          origin: trip.origin,
          destination: trip.destination,
          startOdometer: trip.start,
          endOdometer: trip.end,
          distance,
          fuelLiters: trip.liters,
          fuelCost: trip.cost,
          consumptionIndex,
          notes:
            consumptionIndex > num(trip.vehicle.referenceConsumption)
              ? 'Consumo por encima de la referencia.'
              : undefined,
          journalEntryId: entry.id,
        },
      });
    });
    console.log(`  ${YEAR}-${pad(trip.month)}-${pad(trip.day)} · ${trip.vehicle.plate} · ${distance} km · ${consumptionIndex.toFixed(2)} L/100 km`);
  }
  return vehicles;
}

async function seedCosts(
  accountMap: Map<string, Account>,
  costCenterMap: Map<string, CostCenter>,
  productMap: Map<string, Product>,
  central: Warehouse,
  adminId: string,
) {
  section('Costos de producción y distribución de indirectos');

  // Producción de bloques: se incrementa el inventario y se aplica el costo.
  const block = productMap.get('BLO-005')!;
  const productionDate = d(YEAR, 9, 20, 10);
  const production = await run(async (tx) => {
    const number = await nextNumber(tx, 'PRO', productionDate);
    const totalCost = money(18000 + 7896 + 3000);
    const units = 480;
    const unitCost = money(totalCost / units);
    const row = await tx.productionCost.create({
      data: {
        number,
        date: productionDate,
        period: `${YEAR}-09`,
        productId: block.id,
        units,
        directMaterials: 18000,
        directLabor: 9000,
        indirectCosts: 3000,
        totalCost,
        unitCost,
      },
    });
    const entry = await createCodeEntry(tx, {
      date: productionDate,
      description: `Costo de producción ${number} · ${block.name}`,
      type: 'PRODUCTION',
      sourceModule: 'costs',
      sourceId: row.id,
      reference: number,
      createdById: adminId,
      lines: [
        { code: '1300', description: `Producción ${number}`, debit: totalCost },
        { code: '5150', description: `Costos aplicados ${number}`, credit: totalCost },
      ],
    });
    await tx.productionCost.update({
      where: { id: row.id },
      data: { status: 'POSTED', journalEntryId: entry.id },
    });
    await stockIn(tx, {
      warehouseId: central.id,
      productId: block.id,
      quantity: units,
      unitCost,
      date: productionDate,
      reference: number,
      description: `Producción terminada ${number}`,
    });
    return row;
  });
  console.log(`  ${production.number} · 480 bloques · costo unitario ${num(production.unitCost).toFixed(2)}.`);

  // Costo de un servicio técnico aplicado a resultados.
  const serviceDate = d(YEAR, 10, 15, 10);
  await run(async (tx) => {
    const number = await nextNumber(tx, 'PRO', serviceDate);
    const totalCost = money(8000 + 18000 + 4000);
    const row = await tx.productionCost.create({
      data: {
        number,
        date: serviceDate,
        period: `${YEAR}-10`,
        serviceName: 'Servicio de instalación y montaje',
        units: 10,
        directMaterials: 8000,
        directLabor: 18000,
        indirectCosts: 4000,
        totalCost,
        unitCost: money(totalCost / 10),
      },
    });
    const entry = await createCodeEntry(tx, {
      date: serviceDate,
      description: `Costo del servicio ${number}`,
      type: 'PRODUCTION',
      sourceModule: 'costs',
      sourceId: row.id,
      reference: number,
      createdById: adminId,
      lines: [
        { code: '5100', description: `Servicio ${number}`, debit: totalCost },
        { code: '5150', description: `Costos aplicados ${number}`, credit: totalCost },
      ],
    });
    await tx.productionCost.update({
      where: { id: row.id },
      data: { status: 'POSTED', journalEntryId: entry.id },
    });
    console.log(`  ${number} · servicio técnico · costo ${totalCost.toFixed(2)}.`);
  });

  // Distribución de gastos generales a centros de costo.
  const distDate = d(YEAR, 10, 31, 16);
  const generalAccount = accountMap.get('6200')!;
  const salesAccount = accountMap.get('5100')!;
  const productionCenter = costCenterMap.get('CC-PRO')!;
  const salesCenter = costCenterMap.get('CC-VEN')!;
  const total = 20000;
  await run(async (tx) => {
    const number = await nextNumber(tx, 'DIS', distDate);
    const distribution = await tx.costDistribution.create({
      data: {
        number,
        period: `${YEAR}-10`,
        date: distDate,
        description: 'Distribución de gastos generales de octubre',
        totalAmount: total,
        sourceAccountId: generalAccount.id,
        lines: {
          create: [
            { costCenterId: productionCenter.id, accountId: salesAccount.id, percentage: 60, amount: money(total * 0.6) },
            { costCenterId: salesCenter.id, accountId: salesAccount.id, percentage: 40, amount: money(total * 0.4) },
          ],
        },
      },
      include: { lines: { include: { costCenter: true } } },
    });
    const entry = await createCodeEntry(tx, {
      date: distDate,
      description: `Distribución de costos ${number} · ${distribution.description}`,
      type: 'COST',
      sourceModule: 'costs',
      sourceId: distribution.id,
      reference: number,
      createdById: adminId,
      lines: [
        ...distribution.lines.map((line) => ({
          code: '5100',
          description: `Distribución ${number} · ${line.costCenter.name}`,
          costCenterId: line.costCenterId,
          debit: num(line.amount),
        })),
        { code: '6200', description: `Distribución ${number}`, credit: total },
      ],
    });
    await tx.costDistribution.update({
      where: { id: distribution.id },
      data: { status: 'POSTED', journalEntryId: entry.id },
    });
    console.log(`  ${number} · ${total.toFixed(2)} distribuidos entre Producción y Ventas.`);
  });

  // Distribución en borrador para el siguiente período.
  await prisma.costDistribution.create({
    data: {
      number: 'DIS-2026-BORRADOR',
      period: `${YEAR}-11`,
      date: d(YEAR, 11, 30, 16),
      description: 'Propuesta de distribución de gastos generales de noviembre',
      totalAmount: 22000,
      sourceAccountId: generalAccount.id,
      lines: {
        create: [
          { costCenterId: productionCenter.id, accountId: salesAccount.id, percentage: 50, amount: 11000 },
          { costCenterId: salesCenter.id, accountId: salesAccount.id, percentage: 50, amount: 11000 },
        ],
      },
    },
  });
}

// ─────────────────────────────────────────────────────────────
// 9. Presupuesto
// ─────────────────────────────────────────────────────────────

async function seedBudget(
  accountMap: Map<string, Account>,
  fiscalYearId: string,
) {
  section('Presupuesto operativo aprobado');
  const lines: Array<[string, number]> = [
    ['5100', 680000],
    ['6100', 1000000],
    ['6110', 80000],
    ['6130', 40000],
    ['6140', 130000],
    ['6150', 30000],
    ['6200', 120000],
    ['6300', 15000],
  ];
  const total = money(lines.reduce((acc, [, amount]) => acc + amount, 0));
  const budget = await prisma.budget.create({
    data: {
      name: `Presupuesto Operativo ${YEAR}`,
      fiscalYearId,
      status: 'APPROVED',
      totalAmount: total,
      lines: {
        create: lines.map(([code, annualAmount]) => ({
          accountId: accountMap.get(code)!.id,
          annualAmount,
        })),
      },
    },
  });
  console.log(`  ${budget.name} · ${lines.length} líneas · ${total.toFixed(2)} aprobados.`);
  return budget;
}

// ─────────────────────────────────────────────────────────────
// 10. Auditoría y verificación
// ─────────────────────────────────────────────────────────────

async function seedAudit(userId: string, userName: string) {
  section('Bitácora de auditoría de ejemplo');
  const logs = [
    { module: 'security', action: 'LOGIN', entity: 'User', detail: { username: 'Administrador' }, createdAt: d(YEAR, 12, 1, 8) },
    { module: 'billing', action: 'ISSUE', entity: 'Invoice', detail: { note: 'Emisión de facturas de diciembre' }, createdAt: d(YEAR, 12, 5, 9) },
    { module: 'finance', action: 'RECONCILE', entity: 'Receipt', detail: { note: 'Conciliación bancaria de noviembre' }, createdAt: d(YEAR, 12, 4, 11) },
    { module: 'payroll', action: 'POST', entity: 'PayrollPeriod', detail: { period: '2026-11' }, createdAt: d(YEAR, 11, 30, 17) },
    { module: 'inventory', action: 'ADJUSTMENT', entity: 'InventoryMovement', detail: { note: 'Conteo físico trimestral' }, createdAt: d(YEAR, 11, 28, 15) },
    { module: 'assets', action: 'DEPRECIATE', entity: 'AssetDepreciation', detail: { period: '2026-11' }, createdAt: d(YEAR, 11, 30, 18) },
    { module: 'energy', action: 'CREATE', entity: 'TripSheet', detail: { note: 'Hoja de ruta validada' }, createdAt: d(YEAR, 12, 7, 10) },
    { module: 'budgets', action: 'APPROVED', entity: 'Budget', detail: { name: 'Presupuesto Operativo 2026' }, createdAt: d(YEAR, 1, 10, 12) },
  ];
  await prisma.auditLog.createMany({
    data: logs.map((log) => ({
      userId,
      userName,
      module: log.module,
      action: log.action,
      entity: log.entity,
      detail: log.detail,
      ip: '127.0.0.1',
      createdAt: log.createdAt,
    })),
  });
  console.log(`  ${logs.length} registros de auditoría.`);
}

async function verify() {
  section('Verificación de integridad');
  const totals = await prisma.journalEntry.aggregate({
    where: { status: 'POSTED' },
    _sum: { totalDebit: true, totalCredit: true },
  });
  const debit = num(totals._sum.totalDebit);
  const credit = num(totals._sum.totalCredit);
  const difference = money(debit - credit);
  console.log(`  Asientos publicados: débitos ${debit.toFixed(2)} · créditos ${credit.toFixed(2)} · diferencia ${difference.toFixed(2)}.`);
  if (Math.abs(difference) > 0.01) throw new Error('La contabilidad de demostración no está balanceada.');

  const accounts = await prisma.account.findMany();
  const invAccount = accounts.find((a) => a.code === '1300')!;
  const invLines = await prisma.journalLine.aggregate({
    where: { accountId: invAccount.id, entry: { status: 'POSTED' } },
    _sum: { debit: true, credit: true },
  });
  const ledgerInventory = money(num(invLines._sum.debit) - num(invLines._sum.credit));
  const stocks = await prisma.inventoryStock.findMany();
  const stockValue = money(stocks.reduce((acc, row) => acc + num(row.quantity) * num(row.averageCost), 0));
  console.log(`  Inventario contable ${ledgerInventory.toFixed(2)} · valoración de existencias ${stockValue.toFixed(2)} · diferencia ${money(ledgerInventory - stockValue).toFixed(2)}.`);

  const [cashLines, bankLines, bankAccounts, cxcLines, invoices] = await Promise.all([
    prisma.journalLine.aggregate({
      where: { account: { code: '1100' }, entry: { status: 'POSTED' } },
      _sum: { debit: true, credit: true },
    }),
    prisma.journalLine.aggregate({
      where: { account: { code: '1110' }, entry: { status: 'POSTED' } },
      _sum: { debit: true, credit: true },
    }),
    prisma.bankAccount.findMany({ where: { active: true } }),
    prisma.journalLine.aggregate({
      where: { account: { code: '1200' }, entry: { status: 'POSTED' } },
      _sum: { debit: true, credit: true },
    }),
    prisma.invoice.findMany({ where: { status: { not: 'VOID' } } }),
  ]);
  const ledgerCash = money(num(cashLines._sum.debit) - num(cashLines._sum.credit));
  const ledgerBank = money(num(bankLines._sum.debit) - num(bankLines._sum.credit));
  const bookCash = money(bankAccounts.filter((b) => b.type === 'CASH').reduce((acc, b) => acc + num(b.currentBalance), 0));
  const bookBank = money(bankAccounts.filter((b) => b.type === 'BANK').reduce((acc, b) => acc + num(b.currentBalance), 0));
  const ledgerCxc = money(num(cxcLines._sum.debit) - num(cxcLines._sum.credit));
  const invoiceCxc = money(invoices.reduce((acc, invoice) => acc + Math.max(0, num(invoice.total) - num(invoice.paidAmount) - num(invoice.creditAmount)), 0));
  console.log(`  Caja contable ${ledgerCash.toFixed(2)} · caja auxiliar ${bookCash.toFixed(2)} · diferencia ${money(ledgerCash - bookCash).toFixed(2)}.`);
  console.log(`  Banco contable ${ledgerBank.toFixed(2)} · banco auxiliar ${bookBank.toFixed(2)} · diferencia ${money(ledgerBank - bookBank).toFixed(2)}.`);
  console.log(`  CxC contable ${ledgerCxc.toFixed(2)} · saldo de facturas ${invoiceCxc.toFixed(2)} · diferencia ${money(ledgerCxc - invoiceCxc).toFixed(2)}.`);

  const counts = {
    asientos: await prisma.journalEntry.count(),
    facturas: await prisma.invoice.count(),
    cobros: await prisma.receipt.count(),
    pagos: await prisma.payment.count(),
    productos: await prisma.product.count(),
    empleados: await prisma.employee.count(),
    nominas: await prisma.payrollPeriod.count(),
    activos: await prisma.fixedAsset.count(),
    consumos: await prisma.energyConsumption.count(),
    viajes: await prisma.tripSheet.count(),
    presupuestos: await prisma.budget.count(),
  };
  console.log(
    `  Registros: ${Object.entries(counts)
      .map(([key, value]) => `${key}=${value}`)
      .join(' · ')}.`,
  );
}

// ─────────────────────────────────────────────────────────────
// Orquestación
// ─────────────────────────────────────────────────────────────

async function main() {
  console.log('\n══════════════════════════════════════════════════════════');
  console.log('  SiHGEM · Carga inicial de datos');
  console.log('══════════════════════════════════════════════════════════');

  await resetData();
  const { userMap } = await seedSecurity();
  const admin = userMap.get('Administrador');
  if (!admin) throw new Error('No fue posible crear el usuario administrador.');

  const fiscalYear = await seedEntity();
  const accountMap = await seedAccounts();
  const costCenterMap = await seedCostCenters();
  await seedExpenseElements(accountMap);
  const { central, productMap, initialStockValue } = await seedInventory();
  const customerMap = await seedCustomers();
  const bankMap = await seedBankAccounts(accountMap);
  await seedOpeningEntry(accountMap, initialStockValue, admin.id);
  const loan = await seedLoan(accountMap, bankMap, admin.id);
  await payLoanInstallments(loan, bankMap, admin.id);
  await seedAssets(bankMap, costCenterMap, admin.id);
  await seedBilling(productMap, customerMap, central, bankMap.get('CTA-002')!, admin.id);
  const employees = await seedEmployees(costCenterMap);
  await seedPayroll(employees, bankMap.get('CTA-002')!, admin.id);
  await seedOperatingPayments(bankMap, admin.id);
  await seedEnergy(bankMap, admin.id);
  await seedVehicles(costCenterMap, bankMap, admin.id);
  await seedCosts(accountMap, costCenterMap, productMap, central, admin.id);
  await seedBudget(accountMap, fiscalYear.id);
  await seedAudit(admin.id, 'Administrador del Sistema');

  await verify();

  console.log('\n══════════════════════════════════════════════════════════');
  console.log('  Carga inicial completada');
  console.log('──────────────────────────────────────────────────────────');
  console.log('  Usuario: Administrador');
  console.log(`  Contraseña: ${ADMIN_PASSWORD}`);
  console.log('  Usuarios departamentales: contador, finanzas, inventario,');
  console.log('  facturacion, rrhh, presupuesto, energia, auditor');
  console.log(`  Contraseña de demostración: ${STAFF_PASSWORD}`);
  console.log('  API: http://localhost:4000/api · Documentación: /api/docs');
  console.log('══════════════════════════════════════════════════════════\n');
}

main()
  .catch((error) => {
    console.error('\n✖ Error durante la carga inicial:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
