/**
 * Siembra inicial de una instalación limpia de SiHGEM.
 *
 * Crea únicamente la configuración de la entidad, los catálogos base
 * (permisos, roles, cuentas contables, centros de costo, elementos de gasto y
 * ejercicio fiscal), los parámetros de nómina y el administrador indicado por
 * el instalador. No crea clientes, empleados, facturas ni actividad de ejemplo.
 *
 * Uso: node scripts/install-seed.mjs <archivo-config.json>
 */
import fs from 'node:fs';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const configPath = process.argv[2];
if (!configPath) {
  console.error('Uso: node scripts/install-seed.mjs <config.json>');
  process.exit(1);
}

const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
const base = JSON.parse(fs.readFileSync(config.baseSeed, 'utf8'));
const prisma = new PrismaClient();

const clean = (value) => (value === undefined ? null : value);

async function main() {
  // 1. Permisos
  for (const permission of base.permissions ?? []) {
    await prisma.permission.upsert({
      where: { code: permission.code },
      create: {
        code: permission.code,
        module: permission.module,
        action: permission.action,
        name: permission.name,
        description: clean(permission.description),
      },
      update: {
        module: permission.module,
        action: permission.action,
        name: permission.name,
        description: clean(permission.description),
      },
    });
  }

  // 2. Cuentas contables (primero sin jerarquía y luego con su padre)
  for (const account of base.accounts ?? []) {
    await prisma.account.upsert({
      where: { code: account.code },
      create: {
        code: account.code,
        name: account.name,
        type: account.type,
        isPostable: Boolean(account.isPostable),
        active: account.active !== false,
        description: clean(account.description),
      },
      update: {
        name: account.name,
        type: account.type,
        isPostable: Boolean(account.isPostable),
        active: account.active !== false,
        description: clean(account.description),
      },
    });
  }
  const storedAccounts = await prisma.account.findMany({ select: { id: true, code: true } });
  const accountIdByCode = new Map(storedAccounts.map((account) => [account.code, account.id]));
  const sourceAccountById = new Map((base.accounts ?? []).map((account) => [account.id, account]));
  for (const account of base.accounts ?? []) {
    if (!account.parentId) continue;
    const parent = sourceAccountById.get(account.parentId);
    if (!parent) continue;
    await prisma.account.update({
      where: { code: account.code },
      data: { parentId: accountIdByCode.get(parent.code) ?? null },
    });
  }

  // 3. Centros de costo
  for (const center of base.costCenters ?? []) {
    await prisma.costCenter.upsert({
      where: { code: center.code },
      create: { code: center.code, name: center.name, manager: clean(center.manager), active: center.active !== false },
      update: { name: center.name, manager: clean(center.manager), active: center.active !== false },
    });
  }

  // 4. Elementos de gasto (vinculados a su cuenta contable)
  for (const element of base.expenseElements ?? []) {
    const accountCode = element.account?.code;
    const accountId = accountCode ? accountIdByCode.get(accountCode) ?? null : null;
    await prisma.expenseElement.upsert({
      where: { code: element.code },
      create: {
        code: element.code,
        name: element.name,
        accountId,
        description: clean(element.description),
        active: element.active !== false,
      },
      update: {
        name: element.name,
        accountId,
        description: clean(element.description),
        active: element.active !== false,
      },
    });
  }

  // 5. Roles y sus permisos
  for (const role of base.roles ?? []) {
    const row = await prisma.role.upsert({
      where: { code: role.code },
      create: {
        code: role.code,
        name: role.name,
        description: clean(role.description),
        department: clean(role.department),
        isSystem: Boolean(role.isSystem),
      },
      update: {
        name: role.name,
        description: clean(role.description),
        department: clean(role.department),
        isSystem: Boolean(role.isSystem),
      },
    });
    await prisma.rolePermission.deleteMany({ where: { roleId: row.id } });
    const codes = (role.permissions ?? []).filter((code) => typeof code === 'string');
    if (codes.length) {
      const permissions = await prisma.permission.findMany({
        where: { code: { in: codes } },
        select: { id: true },
      });
      await prisma.rolePermission.createMany({
        data: permissions.map((permission) => ({ roleId: row.id, permissionId: permission.id })),
      });
    }
  }

  // 6. Ejercicios fiscales
  for (const year of base.fiscalYears ?? []) {
    await prisma.fiscalYear.upsert({
      where: { name: year.name },
      create: {
        name: year.name,
        startDate: new Date(year.startDate),
        endDate: new Date(year.endDate),
        status: year.status ?? 'OPEN',
        isCurrent: Boolean(year.isCurrent),
      },
      update: {
        startDate: new Date(year.startDate),
        endDate: new Date(year.endDate),
        status: year.status ?? 'OPEN',
        isCurrent: Boolean(year.isCurrent),
      },
    });
  }

  // 7. Parámetros de nómina
  if (base.payrollSettings) {
    await prisma.payrollSettings.upsert({
      where: { id: 'main' },
      create: {
        id: 'main',
        taxRate: base.payrollSettings.taxRate ?? 5,
        socialSecurityRate: base.payrollSettings.socialSecurityRate ?? 5,
        overtimeHourRate: base.payrollSettings.overtimeHourRate ?? 1.5,
      },
      update: {
        taxRate: base.payrollSettings.taxRate ?? 5,
        socialSecurityRate: base.payrollSettings.socialSecurityRate ?? 5,
        overtimeHourRate: base.payrollSettings.overtimeHourRate ?? 1.5,
      },
    });
  }

  // 8. Configuración de la entidad elegida en el instalador
  const entity = base.entity ?? {};
  const entityData = {
    name: config.entity.name,
    legalName: config.entity.legalName,
    taxId: config.entity.taxId ?? entity.taxId ?? '',
    address: clean(config.entity.address),
    phone: clean(config.entity.phone),
    email: clean(config.entity.email),
    currency: config.entity.currency || entity.currency || 'CUP',
    currencySymbol: config.entity.currencySymbol || entity.currencySymbol || '$',
    taxRate: entity.taxRate ?? 16,
    fiscalYearStartMonth: entity.fiscalYearStartMonth ?? 1,
    footerNote: clean(config.entity.footerNote),
    enabledModules: Array.isArray(config.entity.enabledModules) ? config.entity.enabledModules : [],
  };
  await prisma.entityConfig.upsert({
    where: { id: 'main' },
    create: { id: 'main', ...entityData },
    update: entityData,
  });

  // 9. Administrador del sitio
  const adminRole = await prisma.role.findUnique({ where: { code: 'ADMIN' } });
  if (!adminRole) throw new Error('No se encontró el rol ADMIN en los datos base.');
  const passwordHash = await bcrypt.hash(config.admin.password, 10);
  const admin = await prisma.user.upsert({
    where: { username: config.admin.username },
    create: {
      username: config.admin.username,
      fullName: config.admin.fullName,
      email: clean(config.admin.email),
      passwordHash,
      roleId: adminRole.id,
      department: 'Dirección General',
      active: true,
      credentialsSet: true,
      mustChangePassword: true,
      tourPending: true,
    },
    update: {
      fullName: config.admin.fullName,
      email: clean(config.admin.email),
      passwordHash,
      roleId: adminRole.id,
      active: true,
      mustChangePassword: true,
      tourPending: true,
    },
  });

  const counts = {
    permissions: await prisma.permission.count(),
    roles: await prisma.role.count(),
    accounts: await prisma.account.count(),
    costCenters: await prisma.costCenter.count(),
    expenseElements: await prisma.expenseElement.count(),
    fiscalYears: await prisma.fiscalYear.count(),
    users: await prisma.user.count(),
  };
  console.log(JSON.stringify({ ok: true, admin: admin.username, entity: entityData.name, modules: entityData.enabledModules.length, counts }, null, 2));
}

main()
  .catch((error) => {
    console.error('\n[ERROR] No fue posible sembrar la base de datos:');
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
