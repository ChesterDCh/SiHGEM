import { Router } from 'express';
import { EnergyType, FuelType, Prisma } from '@prisma/client';
import { z } from 'zod';
import { ah } from '../../lib/async-handler';
import { ApiError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requirePermission } from '../../middleware/auth';
import { endOfDay, startOfDay } from '../../lib/dates';
import { money, num } from '../../lib/money';
import { nextNumber } from '../../lib/sequence';
import { ACCOUNT_CODES, createCodeEntry } from '../../services/accounting.service';

const router = Router();
router.use(authenticate);

const DEVIATION_THRESHOLD = 20;
const FUEL_THRESHOLD = 15;

// ── Equipos / medidores ──────────────────────────────────────
router.get(
  '/equipment',
  requirePermission('energy.view'),
  ah(async (_req, res) => {
    const rows = await prisma.energyEquipment.findMany({
      include: { _count: { select: { consumptions: true } } },
      orderBy: { code: 'asc' },
    });
    res.json(rows);
  }),
);

const equipmentSchema = z.object({
  code: z.string().trim().optional(),
  name: z.string().trim().min(2, 'El nombre del equipo es obligatorio'),
  type: z.nativeEnum(EnergyType),
  area: z.string().trim().min(2, 'El área es obligatoria'),
  unit: z.string().trim().min(1, 'La unidad de medida es obligatoria'),
  ratedConsumption: z.coerce.number().min(0).optional().nullable(),
  active: z.boolean().optional(),
});

router.post(
  '/equipment',
  requirePermission('energy.manage'),
  ah(async (req, res) => {
    const body = equipmentSchema.parse(req.body);
    const row = await prisma.$transaction(async (tx) => {
      const code = body.code || (await nextNumber(tx, 'EQP', new Date()));
      return tx.energyEquipment.create({
        data: {
          code,
          name: body.name,
          type: body.type,
          area: body.area,
          unit: body.unit,
          ratedConsumption: body.ratedConsumption ?? null,
        },
      });
    });
    await audit(req, { module: 'energy', action: 'CREATE', entity: 'EnergyEquipment', entityId: row.id });
    res.status(201).json(row);
  }),
);

router.put(
  '/equipment/:id',
  requirePermission('energy.manage'),
  ah(async (req, res) => {
    const body = equipmentSchema.partial().parse(req.body);
    const row = await prisma.energyEquipment.update({
      where: { id: req.params.id },
      data: { ...body, code: body.code || undefined },
    });
    await audit(req, { module: 'energy', action: 'UPDATE', entity: 'EnergyEquipment', entityId: row.id });
    res.json(row);
  }),
);

// ── Consumos energéticos ─────────────────────────────────────
router.get(
  '/consumptions',
  requirePermission('energy.view'),
  ah(async (req, res) => {
    const where: Prisma.EnergyConsumptionWhereInput = {};
    if (req.query.from) where.date = { ...(where.date as object), gte: startOfDay(String(req.query.from)) };
    if (req.query.to) where.date = { ...(where.date as object), lte: endOfDay(String(req.query.to)) };
    if (req.query.type) where.type = String(req.query.type) as EnergyType;
    if (req.query.area) where.area = String(req.query.area);
    const rows = await prisma.energyConsumption.findMany({
      where,
      include: { equipment: true },
      orderBy: { date: 'desc' },
      take: 500,
    });
    res.json(rows);
  }),
);

const consumptionSchema = z.object({
  date: z.coerce.date(),
  type: z.nativeEnum(EnergyType),
  area: z.string().trim().min(2, 'El área es obligatoria'),
  equipmentId: z.string().optional().nullable(),
  quantity: z.coerce.number().positive('La cantidad debe ser mayor que cero'),
  unit: z.string().trim().min(1, 'Indique la unidad'),
  cost: z.coerce.number().min(0).default(0),
  reference: z.string().trim().optional(),
  notes: z.string().trim().optional(),
  postEntry: z.boolean().optional().default(true),
});

router.post(
  '/consumptions',
  requirePermission('energy.create'),
  ah(async (req, res) => {
    const body = consumptionSchema.parse(req.body);
    const row = await prisma.$transaction(async (tx) => {
      const number = await nextNumber(tx, 'ENE', body.date);
      let journalEntryId: string | null = null;
      if (body.postEntry && body.cost > 0) {
        const entry = await createCodeEntry(tx, {
          date: body.date,
          description: `Consumo energético ${number} · ${body.area}`,
          type: 'ENERGY',
          sourceModule: 'energy',
          sourceId: undefined,
          reference: number,
          createdById: req.authUser!.id,
          lines: [
            { code: ACCOUNT_CODES.ENERGY_EXPENSE, description: `Consumo ${body.area}`, debit: body.cost },
            { code: ACCOUNT_CODES.ACCOUNTS_PAYABLE, description: `Consumo ${number}`, credit: body.cost },
          ],
        });
        journalEntryId = entry.id;
      }
      return tx.energyConsumption.create({
        data: {
          number,
          date: body.date,
          type: body.type,
          area: body.area,
          equipmentId: body.equipmentId || null,
          quantity: body.quantity,
          unit: body.unit,
          cost: body.cost,
          reference: body.reference,
          notes: body.notes,
          journalEntryId,
        },
        include: { equipment: true },
      });
    });
    await audit(req, {
      module: 'energy',
      action: 'CREATE',
      entity: 'EnergyConsumption',
      entityId: row.id,
      detail: { number: row.number, quantity: row.quantity, cost: row.cost },
    });
    res.status(201).json(row);
  }),
);

// ── Vehículos y hojas de ruta ────────────────────────────────
router.get(
  '/vehicles',
  requirePermission('energy.view'),
  ah(async (_req, res) => {
    const rows = await prisma.vehicle.findMany({
      include: { costCenter: true, _count: { select: { trips: true } } },
      orderBy: { plate: 'asc' },
    });
    res.json(rows);
  }),
);

const vehicleSchema = z.object({
  code: z.string().trim().optional(),
  plate: z.string().trim().min(2, 'La matrícula es obligatoria'),
  brand: z.string().trim().min(1, 'La marca es obligatoria'),
  model: z.string().trim().min(1, 'El modelo es obligatorio'),
  fuelType: z.nativeEnum(FuelType).default('DIESEL'),
  tankCapacity: z.coerce.number().min(0).default(0),
  referenceConsumption: z.coerce.number().min(0).default(0),
  costCenterId: z.string().optional().nullable(),
  active: z.boolean().optional(),
});

router.post(
  '/vehicles',
  requirePermission('energy.manage'),
  ah(async (req, res) => {
    const body = vehicleSchema.parse(req.body);
    const row = await prisma.$transaction(async (tx) => {
      const code = body.code || (await nextNumber(tx, 'VEH', new Date()));
      return tx.vehicle.create({ data: { ...body, code, costCenterId: body.costCenterId || null } });
    });
    await audit(req, { module: 'energy', action: 'CREATE', entity: 'Vehicle', entityId: row.id });
    res.status(201).json(row);
  }),
);

router.put(
  '/vehicles/:id',
  requirePermission('energy.manage'),
  ah(async (req, res) => {
    const body = vehicleSchema.partial().parse(req.body);
    const row = await prisma.vehicle.update({
      where: { id: req.params.id },
      data: { ...body, code: body.code || undefined, costCenterId: body.costCenterId || null },
    });
    await audit(req, { module: 'energy', action: 'UPDATE', entity: 'Vehicle', entityId: row.id });
    res.json(row);
  }),
);

router.get(
  '/trips',
  requirePermission('energy.view'),
  ah(async (req, res) => {
    const where: Prisma.TripSheetWhereInput = {};
    if (req.query.from) where.date = { ...(where.date as object), gte: startOfDay(String(req.query.from)) };
    if (req.query.to) where.date = { ...(where.date as object), lte: endOfDay(String(req.query.to)) };
    if (req.query.vehicleId) where.vehicleId = String(req.query.vehicleId);
    const rows = await prisma.tripSheet.findMany({
      where,
      include: { vehicle: true },
      orderBy: { date: 'desc' },
      take: 300,
    });
    res.json(rows);
  }),
);

const tripSchema = z.object({
  date: z.coerce.date(),
  vehicleId: z.string().min(1, 'Seleccione un vehículo'),
  driver: z.string().trim().min(2, 'El conductor es obligatorio'),
  origin: z.string().trim().optional(),
  destination: z.string().trim().optional(),
  startOdometer: z.coerce.number().min(0),
  endOdometer: z.coerce.number().min(0),
  fuelLiters: z.coerce.number().positive('El combustible debe ser mayor que cero'),
  fuelCost: z.coerce.number().min(0).default(0),
  notes: z.string().trim().optional(),
  bankAccountId: z.string().optional().nullable(),
  postEntry: z.boolean().optional().default(true),
});

router.post(
  '/trips',
  requirePermission('energy.create'),
  ah(async (req, res) => {
    const body = tripSchema.parse(req.body);
    if (body.endOdometer <= body.startOdometer) {
      throw ApiError.badRequest('El odómetro final debe ser mayor que el inicial.');
    }
    const distance = money(body.endOdometer - body.startOdometer);
    const consumptionIndex = money((body.fuelLiters / distance) * 100);

    const row = await prisma.$transaction(async (tx) => {
      const vehicle = await tx.vehicle.findUnique({ where: { id: body.vehicleId } });
      if (!vehicle) throw ApiError.badRequest('El vehículo no existe.');
      const number = await nextNumber(tx, 'HOJ', body.date);
      let journalEntryId: string | null = null;

      if (body.postEntry && body.fuelCost > 0) {
        let creditCode: string = ACCOUNT_CODES.ACCOUNTS_PAYABLE;
        if (body.bankAccountId) {
          const bank = await tx.bankAccount.findUnique({
            where: { id: body.bankAccountId },
            include: { account: true },
          });
          if (!bank) throw ApiError.badRequest('La cuenta de pago no existe.');
          creditCode = bank.account?.code ?? (bank.type === 'CASH' ? ACCOUNT_CODES.CASH : ACCOUNT_CODES.BANK);
          await tx.bankAccount.update({
            where: { id: bank.id },
            data: { currentBalance: { decrement: body.fuelCost } },
          });
        }
        const entry = await createCodeEntry(tx, {
          date: body.date,
          description: `Combustible hoja de ruta ${number} · ${vehicle.plate}`,
          type: 'ENERGY',
          sourceModule: 'energy',
          sourceId: undefined,
          reference: number,
          createdById: req.authUser!.id,
          lines: [
            { code: ACCOUNT_CODES.ENERGY_EXPENSE, description: `Combustible ${vehicle.plate}`, debit: body.fuelCost },
            { code: creditCode, description: `Combustible ${number}`, credit: body.fuelCost },
          ],
        });
        journalEntryId = entry.id;
      }

      return tx.tripSheet.create({
        data: {
          number,
          date: body.date,
          vehicleId: vehicle.id,
          driver: body.driver,
          origin: body.origin,
          destination: body.destination,
          startOdometer: body.startOdometer,
          endOdometer: body.endOdometer,
          distance,
          fuelLiters: body.fuelLiters,
          fuelCost: body.fuelCost,
          consumptionIndex,
          notes: body.notes,
          journalEntryId,
        },
        include: { vehicle: true },
      });
    });

    await audit(req, {
      module: 'energy',
      action: 'CREATE',
      entity: 'TripSheet',
      entityId: row.id,
      detail: { number: row.number, consumptionIndex: row.consumptionIndex },
    });
    res.status(201).json(row);
  }),
);

// ── Resumen y alertas ────────────────────────────────────────
router.get(
  '/summary',
  requirePermission('energy.view', 'dashboard.view'),
  ah(async (_req, res) => {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    const months = Array.from({ length: 6 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
      return {
        start: d,
        end: new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999),
        label: d.toLocaleDateString('es-ES', { month: 'short' }),
      };
    });

    const [current, monthly, vehicles] = await Promise.all([
      prisma.energyConsumption.groupBy({
        by: ['type'],
        where: { date: { gte: monthStart, lte: monthEnd } },
        _sum: { quantity: true, cost: true },
      }),
      prisma.energyConsumption.findMany({ where: { date: { gte: months[0].start, lte: monthEnd } } }),
      prisma.vehicle.findMany({ where: { active: true } }),
    ]);

    const byType = current.map((row) => ({
      type: row.type,
      quantity: num(row._sum.quantity),
      cost: num(row._sum.cost),
    }));

    const series = months.map((month) => {
      const rows = monthly.filter((r) => r.date >= month.start && r.date <= month.end);
      return {
        label: month.label,
        cost: money(rows.reduce((acc, r) => acc + num(r.cost), 0)),
        electricity: rows.filter((r) => r.type === 'ELECTRICITY').reduce((acc, r) => acc + num(r.quantity), 0),
        water: rows.filter((r) => r.type === 'WATER').reduce((acc, r) => acc + num(r.quantity), 0),
        fuel: rows.filter((r) => r.type === 'FUEL').reduce((acc, r) => acc + num(r.quantity), 0),
      };
    });

    const trips = await prisma.tripSheet.findMany({
      where: { date: { gte: monthStart, lte: monthEnd } },
      include: { vehicle: true },
    });
    const fleet = vehicles.map((vehicle) => {
      const vehicleTrips = trips.filter((t) => t.vehicleId === vehicle.id);
      const distance = vehicleTrips.reduce((acc, t) => acc + num(t.distance), 0);
      const liters = vehicleTrips.reduce((acc, t) => acc + num(t.fuelLiters), 0);
      return {
        id: vehicle.id,
        plate: vehicle.plate,
        brand: `${vehicle.brand} ${vehicle.model}`,
        trips: vehicleTrips.length,
        distance,
        liters,
        index: distance > 0 ? money((liters / distance) * 100) : 0,
        reference: num(vehicle.referenceConsumption),
      };
    });

    res.json({
      month: monthStart,
      byType,
      totalCost: money(byType.reduce((a, b) => a + b.cost, 0)),
      series,
      fleet,
      fleetTrips: trips.length,
    });
  }),
);

router.get(
  '/alerts',
  requirePermission('energy.view', 'dashboard.view'),
  ah(async (_req, res) => {
    const now = new Date();
    const currentStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const previousStart = new Date(now.getFullYear(), now.getMonth() - 3, 1);
    const previousEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
    const currentEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

    const [current, previous, vehicleTrips] = await Promise.all([
      prisma.energyConsumption.groupBy({
        by: ['type'],
        where: { date: { gte: currentStart, lte: currentEnd } },
        _sum: { quantity: true, cost: true },
      }),
      prisma.energyConsumption.groupBy({
        by: ['type'],
        where: { date: { gte: previousStart, lte: previousEnd } },
        _sum: { quantity: true },
      }),
      prisma.tripSheet.findMany({
        where: { date: { gte: currentStart, lte: currentEnd } },
        include: { vehicle: true },
      }),
    ]);

    const alerts: Array<{
      id: string;
      severity: 'ALTA' | 'MEDIA';
      category: string;
      title: string;
      detail: string;
      deviation: number;
    }> = [];

    for (const row of current) {
      const prev = previous.find((p) => p.type === row.type);
      const average = num(prev?._sum.quantity) / 3;
      const currentQty = num(row._sum.quantity);
      if (average > 0) {
        const deviation = money(((currentQty - average) / average) * 100);
        if (deviation > DEVIATION_THRESHOLD) {
          alerts.push({
            id: `energy-${row.type}`,
            severity: deviation > DEVIATION_THRESHOLD * 2 ? 'ALTA' : 'MEDIA',
            category: 'Consumo energético',
            title: `Desviación de ${row.type}`,
            detail: `El consumo del mes (${currentQty.toFixed(1)}) supera en ${deviation.toFixed(1)}% el promedio de los últimos 3 meses (${average.toFixed(1)}).`,
            deviation,
          });
        }
      }
    }

    const byVehicle = new Map<string, { vehicle: (typeof vehicleTrips)[number]['vehicle']; liters: number; distance: number }>();
    for (const trip of vehicleTrips) {
      const current = byVehicle.get(trip.vehicleId) ?? { vehicle: trip.vehicle, liters: 0, distance: 0 };
      current.liters += num(trip.fuelLiters);
      current.distance += num(trip.distance);
      byVehicle.set(trip.vehicleId, current);
    }
    for (const { vehicle, liters, distance } of byVehicle.values()) {
      if (distance <= 0) continue;
      const index = money((liters / distance) * 100);
      const reference = num(vehicle.referenceConsumption);
      if (reference > 0) {
        const deviation = money(((index - reference) / reference) * 100);
        if (deviation > FUEL_THRESHOLD) {
          alerts.push({
            id: `vehicle-${vehicle.id}`,
            severity: deviation > FUEL_THRESHOLD * 2 ? 'ALTA' : 'MEDIA',
            category: 'Combustible',
            title: `Índice elevado · ${vehicle.plate}`,
            detail: `El índice de consumo es ${index.toFixed(2)} L/100 km, ${deviation.toFixed(1)}% por encima de la referencia (${reference.toFixed(2)}).`,
            deviation,
          });
        }
      }
    }

    res.json({ thresholds: { energy: DEVIATION_THRESHOLD, fuel: FUEL_THRESHOLD }, alerts });
  }),
);

export default router;
