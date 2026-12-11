import { fmtMoneyCompact, fmtNumber, num } from '../lib/format';

const palettes = ['#2563eb', '#0ea5e9', '#10b981', '#f59e0b', '#f43f5e', '#8b5cf6', '#14b8a6'];

export function IncomeExpenseChart({ data }: { data: Array<any> }) {
  const width = 820;
  const height = 280;
  const padding = { top: 22, right: 16, bottom: 32, left: 54 };
  const innerW = width - padding.left - padding.right;
  const innerH = height - padding.top - padding.bottom;
  const max = Math.max(1, ...data.flatMap((point) => [num(point.income), num(point.expenses)]));
  const step = data.length > 1 ? innerW / (data.length - 1) : innerW;
  const x = (index: number) => padding.left + index * step;
  const y = (value: number) => padding.top + innerH - (value / max) * innerH;

  const line = (key: 'income' | 'expenses') =>
    data.map((point, index) => `${index === 0 ? 'M' : 'L'} ${x(index).toFixed(1)} ${y(num(point[key])).toFixed(1)}`).join(' ');

  const area = `${line('income')} L ${x(data.length - 1)} ${padding.top + innerH} L ${padding.left} ${padding.top + innerH} Z`;
  const gridLines = 4;

  return (
    <div className="w-full">
      <div className="mb-2 flex flex-wrap items-center gap-4 px-1">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
          <span className="h-2 w-2 rounded-full bg-blue-600" /> Ingresos
        </span>
        <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
          <span className="h-2 w-2 rounded-full bg-amber-500" /> Costos y gastos
        </span>
        <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
          <span className="h-2 w-2 rounded-full bg-emerald-500" /> Utilidad
        </span>
        <span className="ml-auto text-[10.5px] text-slate-400">Últimos 12 meses</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[250px] w-full" role="img" aria-label="Evolución mensual de ingresos y gastos">
        <defs>
          <linearGradient id="incomeArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2563eb" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#2563eb" stopOpacity="0" />
          </linearGradient>
        </defs>
        {Array.from({ length: gridLines + 1 }).map((_, index) => {
          const value = (max / gridLines) * index;
          const gy = y(value);
          return (
            <g key={index}>
              <line x1={padding.left} x2={width - padding.right} y1={gy} y2={gy} stroke="#e2e8f0" strokeWidth="1" strokeDasharray={index === 0 ? undefined : '3 5'} />
              <text x={padding.left - 8} y={gy + 3} textAnchor="end" fontSize="9" fill="#94a3b8">
                {fmtMoneyCompact(value)}
              </text>
            </g>
          );
        })}
        <path d={area} fill="url(#incomeArea)" />
        <path d={line('income')} fill="none" stroke="#2563eb" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        <path d={line('expenses')} fill="none" stroke="#f59e0b" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        {data.map((point, index) => (
          <g key={point.key ?? index}>
            <circle cx={x(index)} cy={y(num(point.profit))} r="2.6" fill="#10b981" />
            {index % 2 === 0 && (
              <text x={x(index)} y={height - 10} textAnchor="middle" fontSize="9" fill="#94a3b8">
                {point.label}
              </text>
            )}
            <title>{`${point.label}: ingresos ${fmtMoneyCompact(point.income)} · gastos ${fmtMoneyCompact(point.expenses)}`}</title>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function DonutChart({
  data,
  total,
  centerLabel,
}: {
  data: Array<{ name: string; value: number }>;
  total?: number;
  centerLabel?: string;
}) {
  const items = data.slice(0, 6);
  const sum = total ?? items.reduce((acc, item) => acc + num(item.value), 0);
  const radius = 62;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="flex flex-col items-center gap-3 sm:flex-row">
      <div className="relative h-[160px] w-[160px] shrink-0">
        <svg viewBox="0 0 160 160" className="h-full w-full -rotate-90">
          <circle cx="80" cy="80" r={radius} fill="none" stroke="#f1f5f9" strokeWidth="17" />
          {items.map((item, index) => {
            const fraction = sum > 0 ? num(item.value) / sum : 0;
            const dash = fraction * circumference;
            const circle = (
              <circle
                key={item.name}
                cx="80"
                cy="80"
                r={radius}
                fill="none"
                stroke={palettes[index % palettes.length]}
                strokeWidth="17"
                strokeDasharray={`${dash} ${circumference - dash}`}
                strokeDashoffset={-offset}
                strokeLinecap="butt"
              />
            );
            offset += dash;
            return circle;
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[15px] font-bold tracking-tight text-slate-800">{fmtMoneyCompact(sum)}</span>
          <span className="mt-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-slate-400">
            {centerLabel ?? 'Total'}
          </span>
        </div>
      </div>
      <div className="w-full min-w-0 space-y-2">
        {items.map((item, index) => (
          <div key={item.name} className="flex items-center gap-2 text-[11px]">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: palettes[index % palettes.length] }} />
            <span className="min-w-0 flex-1 truncate text-slate-600" title={item.name}>
              {item.name}
            </span>
            <span className="shrink-0 font-semibold tabular-nums text-slate-500">
              {sum > 0 ? `${fmtNumber((num(item.value) / sum) * 100)} %` : '0 %'}
            </span>
          </div>
        ))}
        {!items.length && <p className="text-[11.5px] text-slate-400">Sin gastos registrados.</p>}
      </div>
    </div>
  );
}

export function ProgressBar({
  value,
  tone = 'blue',
  showLabel = false,
}: {
  value: number;
  tone?: 'blue' | 'green' | 'amber' | 'rose';
  showLabel?: boolean;
}) {
  const colors = {
    blue: 'bg-blue-600',
    green: 'bg-emerald-500',
    amber: 'bg-amber-500',
    rose: 'bg-rose-500',
  };
  const clamped = Math.max(0, Math.min(100, num(value)));
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full rounded-full ${colors[tone]}`} style={{ width: `${clamped}%` }} />
      </div>
      {showLabel && <span className="w-10 text-right text-[10.5px] font-bold tabular-nums text-slate-500">{fmtNumber(clamped)} %</span>}
    </div>
  );
}

export function MiniBars({
  data,
  valueKey = 'value',
}: {
  data: Array<Record<string, any>>;
  valueKey?: string;
}) {
  const max = Math.max(1, ...data.map((row) => num(row[valueKey])));
  return (
    <div className="flex h-[90px] items-end gap-1.5">
      {data.map((row, index) => (
        <div key={index} className="group relative flex-1">
          <div
            className="w-full rounded-t bg-blue-500/80 transition hover:bg-blue-600"
            style={{ height: `${Math.max(4, (num(row[valueKey]) / max) * 84)}px` }}
            title={`${row.label ?? ''}: ${fmtMoneyCompact(row[valueKey])}`}
          />
          <span className="mt-1 block truncate text-center text-[8.5px] text-slate-400">{row.label}</span>
        </div>
      ))}
    </div>
  );
}

export function StackedSplitBar({
  first,
  second,
  firstLabel,
  secondLabel,
}: {
  first: number;
  second: number;
  firstLabel: string;
  secondLabel: string;
}) {
  const total = Math.max(1, num(first) + num(second));
  const pct = (num(first) / total) * 100;
  return (
    <div>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100">
        <div className="bg-blue-600" style={{ width: `${pct}%` }} />
        <div className="bg-emerald-500" style={{ width: `${100 - pct}%` }} />
      </div>
      <div className="mt-2 flex justify-between text-[10.5px] text-slate-500">
        <span>{firstLabel}</span>
        <span>{secondLabel}</span>
      </div>
    </div>
  );
}
