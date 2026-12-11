import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  BellRing,
  Boxes,
  Building2,
  CalendarClock,
  CircleDollarSign,
  FileBarChart2,
  Landmark,
  PackageOpen,
  ReceiptText,
  RefreshCw,
  TrendingUp,
  UsersRound,
  Wallet,
  Zap,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { DonutChart, IncomeExpenseChart, ProgressBar } from '../components/charts';
import { Card, CardHeader, EmptyState, ErrorBox, LoadingBlock, PageHeader, StatusBadge } from '../components/ui';
import { fmtDate, fmtMoney, fmtMoneyCompact, fmtPercent, num } from '../lib/format';
import { useFetch } from '../lib/hooks';
import type { DashboardData } from '../types';

const greeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Buenos días';
  if (hour < 19) return 'Buenas tardes';
  return 'Buenas noches';
};

function KpiCard({
  label,
  value,
  icon: Icon,
  tone,
  detail,
  detailTone = 'text-slate-400',
  to,
}: {
  label: string;
  value: string;
  icon: typeof CircleDollarSign;
  tone: string;
  detail?: React.ReactNode;
  detailTone?: string;
  to?: string;
}) {
  const body = (
    <Card className="group relative overflow-hidden p-4 transition hover:-translate-y-0.5 hover:shadow-pop">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10.5px] font-bold uppercase tracking-[0.09em] text-slate-400">{label}</p>
          <p className="mt-1.5 truncate text-[21px] font-bold leading-7 tracking-tight text-slate-900">{value}</p>
        </div>
        <div className={`stat-icon ${tone}`}>
          <Icon size={19} />
        </div>
      </div>
      {detail && <div className={`mt-2 flex items-center gap-1 text-[10.5px] font-medium ${detailTone}`}>{detail}</div>}
    </Card>
  );
  return to ? <Link to={to}>{body}</Link> : body;
}

export default function DashboardPage() {
  const { user, can } = useAuth();
  const isHr = user?.role.code === 'RRHH';
  const { data, loading, error, reload } = useFetch<DashboardData>('/dashboard');
  const { data: pendingAccess } = useFetch<{ count: number; deletions: number; total: number }>(
    can('payroll.approve') || isHr ? '/payroll/pending-access' : null,
  );
  const showPendingAlert = isHr
    ? (pendingAccess?.deletions ?? 0) > 0
    : (pendingAccess?.total ?? 0) > 0;

  if (loading) {
    return (
      <div>
        <PageHeader title="Panel de control" subtitle="Cargando indicadores…" icon={<TrendingUp size={19} />} />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, index) => (
            <div key={index} className="skeleton h-[104px] rounded-xl" />
          ))}
        </div>
        <div className="mt-4 grid gap-4 xl:grid-cols-3">
          <div className="skeleton h-[330px] rounded-xl xl:col-span-2" />
          <div className="skeleton h-[330px] rounded-xl" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div>
        <PageHeader title="Panel de control" subtitle="Resumen ejecutivo de la organización." icon={<TrendingUp size={19} />} />
        <Card><ErrorBox message={error ?? 'Sin datos disponibles.'} onRetry={reload} /></Card>
      </div>
    );
  }

  const { kpis, monthly, expenseBreakdown, budget, recentEntries, lowStock, overdueInvoices } = data;
  const firstName = user?.fullName?.split(' ')[0] ?? 'usuario';

  return (
    <div>
      <PageHeader
        eyebrow="Resumen ejecutivo"
        title={`${greeting()}, ${firstName}`}
        subtitle="Indicadores consolidados de la operación, la posición financiera y el desempeño del período."
        icon={<TrendingUp size={19} />}
        actions={
          <>
            <button type="button" className="btn btn-secondary" onClick={reload}>
              <RefreshCw size={13} /> Actualizar
            </button>
            <Link to="/reportes" className="btn btn-primary">
              <FileBarChart2 size={13} /> Ver reportes
            </Link>
          </>
        }
      />

      {showPendingAlert && (
        <Link
          to="/nomina"
          className="mb-4 flex items-center gap-3 rounded-xl border-2 border-rose-400 bg-rose-50 px-4 py-3 transition hover:bg-rose-100"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-rose-500 text-white">
            <BellRing size={16} />
          </span>
          <span className="min-w-0">
            <span className="block text-[12px] font-semibold text-rose-700">
              {isHr
                ? `${pendingAccess?.deletions ?? 0} baja(s) pendiente(s) de su confirmación`
                : `${pendingAccess?.count ?? 0} acceso(s) por confirmar${(pendingAccess?.deletions ?? 0) > 0 ? ` · ${pendingAccess!.deletions} baja(s) pendiente(s) de RRHH` : ''}`}
            </span>
            <span className="block text-[10.5px] text-rose-500">
              {isHr
                ? 'Administración solicitó bajas que requieren su doble confirmación.'
                : 'Recursos Humanos guardó cambios que esperan su aprobación.'}
            </span>
          </span>
          <ArrowRight size={16} className="ml-auto shrink-0 text-rose-400" />
        </Link>
      )}

      {num(kpis.overdueReceivable) > 0 && (
        <div className="notice notice-warn mb-4">
          <AlertTriangle size={17} className="mt-0.5 shrink-0" />
          <div className="flex-1">
            <p className="font-semibold">Existen cuentas por cobrar vencidas</p>
            <p className="mt-0.5 text-[11.5px] opacity-90">
              {overdueInvoices.length} factura(s) con {fmtMoney(kpis.overdueReceivable)} pendientes de cobro. Revise la
              cartera en el módulo de Finanzas.
            </p>
          </div>
          <Link to="/finanzas" className="btn btn-sm border-amber-300 bg-white text-amber-800">
            Gestionar cobros
          </Link>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Ingresos del ejercicio"
          value={fmtMoney(kpis.income)}
          icon={CircleDollarSign}
          tone="bg-blue-50 text-blue-700"
          detail={
            <>
              <ArrowUpRight size={12} /> Margen neto {fmtPercent(kpis.margin)}
            </>
          }
          detailTone="text-emerald-600"
          to="/contabilidad"
        />
        <KpiCard
          label="Utilidad neta"
          value={fmtMoney(kpis.netIncome)}
          icon={TrendingUp}
          tone="bg-emerald-50 text-emerald-700"
          detail={
            <>
              <ArrowDownRight size={12} /> Costos {fmtMoneyCompact(kpis.costs)} · Gastos {fmtMoneyCompact(kpis.expenses)}
            </>
          }
          detailTone="text-slate-400"
          to="/contabilidad"
        />
        <KpiCard
          label="Caja y banco disponible"
          value={fmtMoney(kpis.cash)}
          icon={Landmark}
          tone="bg-violet-50 text-violet-700"
          detail={
            <>
              <Wallet size={12} /> Cobrado en el año {fmtMoneyCompact(kpis.cashFlow)}
            </>
          }
          detailTone="text-violet-600"
          to="/finanzas"
        />
        <KpiCard
          label="Cuentas por cobrar"
          value={fmtMoney(kpis.receivable)}
          icon={Banknote}
          tone="bg-amber-50 text-amber-700"
          detail={
            <>
              <CalendarClock size={12} /> Vencido {fmtMoneyCompact(kpis.overdueReceivable)}
            </>
          }
          detailTone={num(kpis.overdueReceivable) > 0 ? 'text-rose-600' : 'text-emerald-600'}
          to="/facturacion"
        />
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Valor del inventario"
          value={fmtMoney(kpis.inventoryValue)}
          icon={Boxes}
          tone="bg-sky-50 text-sky-700"
          detail={<>{kpis.lowStockCount} producto(s) bajo el mínimo</>}
          detailTone={kpis.lowStockCount > 0 ? 'text-rose-600' : 'text-slate-400'}
          to="/inventarios"
        />
        <KpiCard
          label="Activos fijos netos"
          value={fmtMoney(kpis.netAssets)}
          icon={Building2}
          tone="bg-slate-100 text-slate-700"
          detail={<>{fmtMoneyCompact(kpis.payrollCost)} en nómina {kpis.payrollPeriod ?? ''}</>}
          to="/activos"
        />
        <KpiCard
          label="Facturación vigente"
          value={`${kpis.invoiceCount} facturas`}
          icon={ReceiptText}
          tone="bg-cyan-50 text-cyan-700"
          detail={<>{kpis.pendingInvoices} pendientes de cobro</>}
          to="/facturacion"
        />
        <KpiCard
          label="Energía del mes"
          value={fmtMoney(kpis.energyCost)}
          icon={Zap}
          tone="bg-yellow-50 text-yellow-700"
          detail={<>Ejecución presupuestaria {fmtPercent(kpis.budgetExecution)}</>}
          detailTone={kpis.budgetExecution > 100 ? 'text-rose-600' : 'text-slate-400'}
          to="/energia"
        />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Evolución financiera"
            subtitle="Ingresos, costos y gastos de los últimos doce meses."
            actions={<Link to="/contabilidad" className="btn btn-ghost btn-sm">Ver contabilidad</Link>}
          />
          <div className="px-2 pb-2 pt-3">
            <IncomeExpenseChart data={monthly} />
          </div>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Composición del gasto" subtitle="Acumulado del ejercicio por cuenta." />
            <div className="p-4">
              <DonutChart data={expenseBreakdown.map((row) => ({ name: row.name, value: row.value }))} centerLabel="Gastos" />
            </div>
          </Card>

          <Card>
            <CardHeader title="Ejecución presupuestaria" subtitle="Presupuesto aprobado vigente." actions={<Link to="/presupuestos" className="btn btn-ghost btn-sm">Detalle</Link>} />
            <div className="space-y-3 p-4">
              <div className="flex items-end justify-between">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Ejecutado</p>
                  <p className="mt-0.5 text-[19px] font-bold tracking-tight text-slate-900">{fmtPercent(budget.execution)}</p>
                </div>
                <div className="text-right text-[10.5px] text-slate-500">
                  <p><span className="font-semibold text-slate-700">{fmtMoneyCompact(budget.actual)}</span> real</p>
                  <p className="mt-0.5">de {fmtMoneyCompact(budget.totalBudget)}</p>
                </div>
              </div>
              <ProgressBar value={budget.execution} tone={budget.execution > 100 ? 'rose' : 'blue'} />
              <p className="text-[10px] leading-4 text-slate-400">
                {budget.totalBudget > 0
                  ? `${fmtMoney(kpis.netIncome)} de utilidad acumulada con ${fmtPercent(kpis.margin)} de margen.`
                  : 'No hay presupuestos aprobados vigentes.'}
              </p>
            </div>
          </Card>
        </div>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader
            title="Asientos recientes"
            subtitle="Últimos movimientos contabilizados en el libro diario."
            actions={<Link to="/contabilidad" className="btn btn-secondary btn-sm">Ver libro diario</Link>}
          />
          {recentEntries.length ? (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Asiento</th>
                    <th>Fecha</th>
                    <th>Descripción</th>
                    <th>Tipo</th>
                    <th className="text-right">Importe</th>
                  </tr>
                </thead>
                <tbody>
                  {recentEntries.map((entry) => (
                    <tr key={entry.id}>
                      <td className="code">{entry.number}</td>
                      <td className="whitespace-nowrap">{fmtDate(entry.date)}</td>
                      <td>
                        <p className="max-w-[360px] truncate font-medium text-slate-700">{entry.description}</p>
                        <p className="mt-0.5 max-w-[360px] truncate text-[10.5px] text-slate-400">
                          {(entry.accounts ?? []).join(' · ')}
                        </p>
                      </td>
                      <td><span className="badge badge-slate">{entry.type}</span></td>
                      <td className="num font-semibold">{fmtMoney(entry.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState message="Aún no existen asientos contabilizados." />
          )}
        </Card>

        <Card>
          <CardHeader
            title="Cartera vencida"
            subtitle="Facturas con saldo pendiente."
            actions={<Link to="/finanzas" className="btn btn-ghost btn-sm">Cobrar</Link>}
          />
          {overdueInvoices.length ? (
            <div className="divide-y divide-slate-100">
              {overdueInvoices.map((invoice) => (
                <div key={invoice.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
                    <ReceiptText size={15} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11.5px] font-semibold text-slate-700">{invoice.customer}</p>
                    <p className="text-[10px] text-slate-400">{invoice.number} · Venció hace {invoice.daysOverdue} días</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11.5px] font-bold tabular-nums text-rose-600">{fmtMoney(invoice.balance)}</p>
                    <p className="text-[9.5px] text-slate-400">{fmtDate(invoice.dueDate)}</p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="Cartera al día" message="No hay facturas vencidas pendientes de cobro." />
          )}
        </Card>
      </div>

      {lowStock.length > 0 && (
        <Card className="mt-4">
          <CardHeader
            title="Alertas de existencias"
            subtitle="Productos por debajo del stock mínimo configurado."
            actions={<Link to="/inventarios" className="btn btn-secondary btn-sm"><PackageOpen size={13} /> Inventarios</Link>}
          />
          <div className="grid gap-2 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {lowStock.map((product) => (
              <div key={product.id} className="flex items-center gap-3 rounded-xl border border-amber-100 bg-amber-50/50 px-3 py-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                  <PackageOpen size={15} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11.5px] font-semibold text-slate-700">{product.name}</p>
                  <p className="text-[10px] text-slate-400">{product.code} · mínimo {product.minStock} {product.unit}</p>
                </div>
                <span className="badge badge-amber">Stock {product.stock}</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="mt-4 flex flex-wrap gap-2 print-hidden">
        {[
          { to: '/contabilidad', label: 'Registrar asiento', icon: CircleDollarSign },
          { to: '/facturacion', label: 'Emitir factura', icon: ReceiptText },
          { to: '/finanzas', label: 'Registrar cobro', icon: Banknote },
          { to: '/inventarios', label: 'Movimiento de stock', icon: Boxes },
          { to: '/nomina', label: 'Procesar nómina', icon: UsersRound },
        ].map((action) => {
          const Icon = action.icon;
          return (
            <Link key={action.to} to={action.to} className="btn btn-secondary btn-sm">
              <Icon size={13} /> {action.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
