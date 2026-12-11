import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  Boxes,
  Building2,
  ChartPie,
  Check,
  DatabaseBackup,
  Factory,
  FileBarChart2,
  Landmark,
  LayoutDashboard,
  ReceiptText,
  Settings2,
  ShieldCheck,
  Sparkles,
  UsersRound,
  X,
  Zap,
} from 'lucide-react';
import { api } from '../lib/api';
import { useFetch } from '../lib/hooks';
import type { Masters } from '../types';
import { useAuth } from '../auth/AuthContext';

interface TourStep {
  key: string;
  label: string;
  description: string;
  icon: typeof LayoutDashboard;
  any: string[];
}

const TOUR_STEPS: TourStep[] = [
  { key: 'dashboard', label: 'Panel de control', description: 'Resumen del negocio: ingresos, utilidad, caja, cartera, inventario, nómina y energía, con alertas y accesos rápidos.', icon: LayoutDashboard, any: ['dashboard.view'] },
  { key: 'accounting', label: 'Contabilidad General', description: 'Registre asientos, consulte el libro diario y mayor, la balanza de comprobación y los estados financieros.', icon: BookOpenCheck, any: ['accounting.view'] },
  { key: 'costs', label: 'Costos y Procesos', description: 'Distribuya costos indirectos por centro de costo y calcule el costo de producción o de servicios.', icon: Factory, any: ['costs.view'] },
  { key: 'finance', label: 'Finanzas, Caja y Banco', description: 'Administre cuentas bancarias, cobros, pagos, conciliación y créditos con sus cuotas.', icon: Landmark, any: ['finance.view'] },
  { key: 'budgets', label: 'Presupuestos', description: 'Planifique por cuenta y centro de costo, apruebe el presupuesto y controle su ejecución real.', icon: ChartPie, any: ['budgets.view'] },
  { key: 'billing', label: 'Facturación', description: 'Emita facturas de venta o servicio, gestione clientes y registre notas de crédito y débito.', icon: ReceiptText, any: ['billing.view'] },
  { key: 'inventory', label: 'Inventarios', description: 'Controle productos, almacenes, existencias, movimientos y la valoración del inventario.', icon: Boxes, any: ['inventory.view'] },
  { key: 'assets', label: 'Activos Fijos', description: 'Registre activos, calcule la depreciación mensual y documente las bajas.', icon: Building2, any: ['assets.view'] },
  { key: 'payroll', label: 'Nómina', description: 'Gestione trabajadores y sus accesos, calcule la nómina del período, contabilícela y páguela.', icon: UsersRound, any: ['payroll.view'] },
  { key: 'energy', label: 'Gestión Energética', description: 'Registre consumos de electricidad, agua, combustible y gas; controle equipos, vehículos y hojas de ruta.', icon: Zap, any: ['energy.view'] },
  { key: 'reports', label: 'Reportes y Exportaciones', description: 'Consulte reportes consolidados por módulo y descárguelos en PDF o Excel.', icon: FileBarChart2, any: ['reports.view'] },
  { key: 'config', label: 'Configuración', description: 'Datos de la entidad, ejercicios fiscales y catálogos contables y de gastos.', icon: Settings2, any: ['config.view'] },
  { key: 'backups', label: 'Copias de Seguridad', description: 'Descargue respaldos generales o por módulo y restaure copias cuando lo necesite.', icon: DatabaseBackup, any: ['backups.create', 'backups.restore'] },
  { key: 'security', label: 'Seguridad y Auditoría', description: 'Usuarios, roles, permisos y la bitácora de todo lo que ocurre en el sistema.', icon: ShieldCheck, any: ['security.view', 'audit.view'] },
];

/**
 * Tour guiado que se muestra una sola vez a cada usuario nuevo (el
 * administrador creado por el instalador y los trabajadores dados de alta en
 * Recursos Humanos), recorriendo los módulos a los que tiene acceso.
 */
export default function TutorialTour() {
  const { canAny, refresh } = useAuth();
  const { data: masters } = useFetch<Masters>('/masters');
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);

  const enabledModules: string[] | null = Array.isArray(masters?.entity?.enabledModules)
    ? (masters?.entity?.enabledModules as string[])
    : null;

  const steps = useMemo(
    () =>
      TOUR_STEPS.filter(
        (item) =>
          canAny(item.any) && (!enabledModules || enabledModules.includes(item.key)),
      ),
    [canAny, enabledModules],
  );

  const finish = async () => {
    setBusy(true);
    try {
      await api.post('/auth/complete-tour');
      await refresh();
    } catch {
      /* si falla se volverá a mostrar en el próximo acceso */
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!steps.length) void finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps.length]);

  if (!steps.length) return null;
  const current = steps[Math.min(step, steps.length - 1)];
  const Icon = current.icon;
  const last = step >= steps.length - 1;

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/45 p-4 backdrop-blur-[2px] sm:items-center">
      <div className="w-full max-w-[520px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-gradient-to-r from-blue-800 to-blue-600 px-5 py-3 text-white">
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em]">
            <Sparkles size={14} /> Tour guiado
          </div>
          <button type="button" className="rounded p-1 text-white/70 hover:bg-white/10 hover:text-white" onClick={finish} aria-label="Omitir tour" disabled={busy}>
            <X size={15} />
          </button>
        </div>

        <div className="px-6 py-6">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-blue-50 text-blue-700">
              <Icon size={23} />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                Paso {step + 1} de {steps.length}
              </p>
              <h2 className="mt-0.5 text-[17px] font-bold tracking-tight text-slate-900">{current.label}</h2>
              <p className="mt-1.5 text-[12px] leading-5 text-slate-500">{current.description}</p>
            </div>
          </div>

          <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-blue-600 transition-all"
              style={{ width: `${((step + 1) / steps.length) * 100}%` }}
            />
          </div>

          <div className="mt-5 flex items-center justify-between gap-2">
            <button type="button" className="btn btn-ghost btn-sm text-slate-500" onClick={finish} disabled={busy}>
              Omitir tour
            </button>
            <div className="flex items-center gap-2">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setStep((value) => Math.max(0, value - 1))} disabled={step === 0 || busy}>
                <ArrowLeft size={13} /> Anterior
              </button>
              {last ? (
                <button type="button" className="btn btn-primary btn-sm" onClick={finish} disabled={busy}>
                  <Check size={13} /> {busy ? 'Guardando…' : 'Comenzar a usar SiHGEM'}
                </button>
              ) : (
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setStep((value) => Math.min(steps.length - 1, value + 1))} disabled={busy}>
                  Siguiente <ArrowRight size={13} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
