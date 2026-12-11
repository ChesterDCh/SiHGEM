import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Boxes,
  ClipboardList,
  Cpu,
  Layers,
  Package,
  PackageOpen,
  Pencil,
  Plus,
  SlidersHorizontal,
  Tags,
  Warehouse,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useConfirm } from '../components/Confirm';
import { Card, CardHeader, EmptyState, ErrorBox, Field, LoadingBlock, Modal, PageHeader, SearchInput, StatusBadge, Tabs, TotalsBar } from '../components/ui';
import { useToast } from '../components/Toast';
import { api, qs } from '../lib/api';
import { fmtDate, fmtMoney, fmtNumber, num, todayInput } from '../lib/format';
import { useDebounced, useFetch } from '../lib/hooks';
import type { Masters, Product, Row, Warehouse as WarehouseType } from '../types';

function StockTab({ canAdjust }: { canAdjust: boolean }) {
  const { data: masters } = useFetch<Masters>('/masters');
  const [warehouseId, setWarehouseId] = useState('');
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search, 300);
  const { data, loading, error, reload } = useFetch<Row[]>(`/inventory/stock${qs({ warehouseId, search: debounced })}`);
  const [open, setOpen] = useState(false);
  const [adjust, setAdjust] = useState<Row | null>(null);

  const totalValue = (data ?? []).reduce((acc, row) => acc + num(row.value), 0);
  const lowCount = (data ?? []).filter((row) => row.low).length;

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="flex items-center gap-3 p-4"><div className="stat-icon bg-blue-50 text-blue-700"><Layers size={19} /></div><div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Valor de existencias</p><p className="text-[18px] font-bold text-slate-900">{fmtMoney(totalValue)}</p></div></Card>
        <Card className="flex items-center gap-3 p-4"><div className="stat-icon bg-sky-50 text-sky-700"><Package size={19} /></div><div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Líneas de inventario</p><p className="text-[18px] font-bold text-slate-900">{data?.length ?? 0}</p></div></Card>
        <Card className="flex items-center gap-3 p-4"><div className={`stat-icon ${lowCount ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}><AlertTriangle size={19} /></div><div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Bajo el mínimo</p><p className={`text-[18px] font-bold ${lowCount ? 'text-rose-700' : 'text-slate-900'}`}>{lowCount}</p></div></Card>
      </div>

      <Card>
        <div className="flex flex-wrap items-end gap-2 border-b border-slate-100 p-3">
          <SearchInput value={search} onChange={setSearch} placeholder="Buscar producto por nombre o código…" className="min-w-[220px] flex-1" />
          <select className="select w-auto" value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}><option value="">Todos los almacenes</option>{(masters?.warehouses ?? []).map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}</select>
          {canAdjust && <button type="button" className="btn btn-primary" onClick={() => { setAdjust(null); setOpen(true); }}><Plus size={14} /> Movimiento</button>}
        </div>
        {loading ? <LoadingBlock rows={8} /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState message="No hay existencias registradas." /> : (
          <div>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Almacén</th><th>Producto</th><th>Unidad</th><th className="text-right">Cantidad</th><th className="text-right">Costo promedio</th><th className="text-right">Valor</th><th>Estado</th><th className="text-right">Acciones</th></tr></thead>
                <tbody>
                  {data.map((row) => (
                    <tr key={row.id}>
                      <td className="text-[11px]">{row.warehouse?.name}</td>
                      <td><p className="font-medium text-slate-700">{row.product?.name}</p><p className="font-mono text-[10px] text-slate-400">{row.product?.code}</p></td>
                      <td>{row.product?.unit}</td>
                      <td className="num font-semibold">{fmtNumber(row.quantity)}</td>
                      <td className="num">{fmtMoney(row.averageCost)}</td>
                      <td className="num font-semibold">{fmtMoney(row.value)}</td>
                      <td>{row.low ? <span className="badge badge-red">Bajo mínimo</span> : <span className="badge badge-green">Disponible</span>}</td>
                      <td className="text-right">{canAdjust && <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setAdjust(row); setOpen(true); }}>Ajustar</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <TotalsBar items={[{ label: 'Existencias', value: data.length }, { label: 'Valor total', value: fmtMoney(totalValue), tone: 'blue' }]} />
          </div>
        )}
      </Card>
      {open && <MovementModal masters={masters} preset={adjust} onClose={() => setOpen(false)} onSaved={reload} />}
    </div>
  );
}

function MovementModal({ masters, preset, onClose, onSaved }: { masters: Masters | null; preset: Row | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    type: 'IN',
    direction: 'IN',
    warehouseId: preset?.warehouseId ?? masters?.warehouses?.[0]?.id ?? '',
    productId: preset?.productId ?? '',
    quantity: '',
    unitCost: preset?.averageCost ?? '',
    date: todayInput(),
    reference: '',
    description: '',
    counterpartAccountId: '',
    postEntry: true,
  });
  const selectedProduct = (masters?.products ?? []).find((product) => product.id === form.productId);
  const isOut = form.type === 'OUT' || (form.type === 'ADJUSTMENT' && form.direction === 'OUT');

  const save = async () => {
    setError('');
    if (!form.warehouseId || !form.productId || num(form.quantity) <= 0) { setError('Seleccione almacén y producto, e indique una cantidad mayor que cero.'); return; }
    setBusy(true);
    try {
      await api.post('/inventory/movements', {
        ...form,
        quantity: num(form.quantity),
        unitCost: form.unitCost === '' ? undefined : num(form.unitCost),
        counterpartAccountId: form.counterpartAccountId || null,
        reference: form.reference || undefined,
        description: form.description || undefined,
      });
      toast.success('Movimiento de inventario registrado y contabilizado.');
      onSaved(); onClose();
    } catch (err) { setError(err instanceof Error ? err.message : 'No fue posible registrar el movimiento.'); }
    finally { setBusy(false); }
  };

  return (
    <Modal open title="Movimiento de inventario" subtitle="Las entradas y salidas generan automáticamente el asiento contable correspondiente." onClose={onClose} footer={<><button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button><button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Registrando…' : 'Registrar movimiento'}</button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Tipo de movimiento" required><select className="select" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}><option value="IN">Entrada</option><option value="OUT">Salida</option><option value="ADJUSTMENT">Ajuste</option></select></Field>
        {form.type === 'ADJUSTMENT' ? (
          <Field label="Dirección del ajuste" required><select className="select" value={form.direction} onChange={(e) => setForm({ ...form, direction: e.target.value })}><option value="IN">Incremento</option><option value="OUT">Disminución</option></select></Field>
        ) : <div className="hidden sm:block" />}
        <Field label="Almacén" required><select className="select" value={form.warehouseId} onChange={(e) => setForm({ ...form, warehouseId: e.target.value })}><option value="">Seleccione…</option>{(masters?.warehouses ?? []).filter((w) => w.active).map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}</select></Field>
        <Field label="Producto" required><select className="select" value={form.productId} onChange={(e) => { const product = (masters?.products ?? []).find((p) => p.id === e.target.value); setForm({ ...form, productId: e.target.value, unitCost: product ? String(product.cost) : form.unitCost }); }}><option value="">Seleccione…</option>{(masters?.products ?? []).filter((p) => p.active).map((product) => <option key={product.id} value={product.id}>{product.code} · {product.name}</option>)}</select></Field>
        <Field label="Cantidad" required hint={selectedProduct ? `Unidad: ${selectedProduct.unit}` : undefined}><input type="number" step="0.01" className="input" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} /></Field>
        <Field label={isOut ? 'Costo unitario (calculado)' : 'Costo unitario'} hint={isOut ? 'La salida se valora con el costo del inventario.' : 'Si se deja vacío, se usa el costo del producto.'}><input type="number" step="0.0001" className="input" value={form.unitCost} onChange={(e) => setForm({ ...form, unitCost: e.target.value })} disabled={isOut} /></Field>
        <Field label="Fecha" required><input type="date" className="input" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
        <Field label="Contrapartida contable" hint={isOut ? 'Por defecto: costo de ventas.' : 'Por defecto: cuentas por pagar.'}><select className="select" value={form.counterpartAccountId} onChange={(e) => setForm({ ...form, counterpartAccountId: e.target.value })}><option value="">Automática</option>{(masters?.accounts ?? []).filter((a) => a.isPostable).map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}</select></Field>
        <Field label="Referencia"><input className="input" value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} /></Field>
        <Field label="Descripción"><input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
      </div>
      <label className="mt-3 flex items-center gap-2 text-[12px] text-slate-600"><input type="checkbox" checked={form.postEntry} onChange={(e) => setForm({ ...form, postEntry: e.target.checked })} /> Contabilizar el asiento automáticamente</label>
      {error && <div className="notice notice-danger mt-3 text-[11.5px]">{error}</div>}
    </Modal>
  );
}

const EMPTY_SPECS = { model: '', brand: '', inventoryNumber: '', seal: '', printer: '', monitor: '', backup: '', mouseKeyboard: '', accessories: '', department: '', responsible: '' };
type SpecsForm = typeof EMPTY_SPECS;
const isPcCategory = (value?: string | null) => (value ?? '').trim().toUpperCase().startsWith('PC');

function ProductsTab({ canManage }: { canManage: boolean }) {
  const toast = useToast();
  const { data, loading, error, reload } = useFetch<Row[]>('/inventory/products');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [catOpen, setCatOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filters, setFilters] = useState({ type: '', status: '', computers: false });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({ code: '', name: '', type: 'PRODUCT', category: '', unit: 'UND', price: '0', cost: '0', taxRate: '16', minStock: '0', valuation: 'AVERAGE', active: true });
  const [specs, setSpecs] = useState<SpecsForm>(EMPTY_SPECS);

  const isPc = isPcCategory(form.category);
  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of data ?? []) {
      const key = String(row.category ?? '').trim();
      if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es'));
  }, [data]);
  const activeFilters = [filters.type, filters.status, filters.computers ? '1' : ''].filter(Boolean).length;

  const filtered = (data ?? []).filter((row) => {
    if (search && !`${row.code} ${row.name}`.toLowerCase().includes(search.toLowerCase())) return false;
    if (categoryFilter && (row.category ?? '') !== categoryFilter) return false;
    if (filters.type && row.type !== filters.type) return false;
    if (filters.status === 'active' && !row.active) return false;
    if (filters.status === 'inactive' && row.active) return false;
    if (filters.computers && !isPcCategory(row.category)) return false;
    return true;
  });

  const startNew = () => { setEditing(null); setForm({ code: '', name: '', type: 'PRODUCT', category: '', unit: 'UND', price: '0', cost: '0', taxRate: '16', minStock: '0', valuation: 'AVERAGE', active: true }); setSpecs(EMPTY_SPECS); setFormError(''); setOpen(true); };
  const startEdit = (row: Row) => { setEditing(row as Product); setForm({ code: row.code, name: row.name, type: row.type, category: row.category ?? '', unit: row.unit, price: String(row.price), cost: String(row.cost), taxRate: String(row.taxRate), minStock: String(row.minStock), valuation: row.valuation, active: row.active }); setSpecs({ ...EMPTY_SPECS, ...(row.techSpecs ?? {}) }); setFormError(''); setOpen(true); };

  const save = async () => {
    setBusy(true); setFormError('');
    try {
      const payload = { ...form, price: num(form.price), cost: num(form.cost), taxRate: num(form.taxRate), minStock: num(form.minStock), category: form.category.trim() || null, techSpecs: isPc ? specs : null };
      if (editing) await api.put(`/inventory/products/${editing.id}`, payload);
      else await api.post('/inventory/products', payload);
      toast.success(editing ? 'Producto actualizado.' : 'Producto creado.');
      setOpen(false); reload();
    } catch (err) { setFormError(err instanceof Error ? err.message : 'No fue posible guardar el producto.'); }
    finally { setBusy(false); }
  };

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
        <SearchInput value={search} onChange={setSearch} placeholder="Buscar producto…" className="min-w-[220px] flex-1" />
        <button type="button" className={`btn btn-secondary btn-sm ${categoryFilter ? 'ring-1 ring-blue-300' : ''}`} onClick={() => setCatOpen((value) => !value)}>
          <Tags size={13} /> Categorías {categoryFilter && <span className="badge badge-blue">{categoryFilter}</span>}
        </button>
        {canManage && <button type="button" className="btn btn-primary btn-sm" onClick={startNew}><Plus size={13} /> Nuevo producto</button>}
        <button type="button" className={`btn btn-secondary btn-sm ${filtersOpen || activeFilters ? 'ring-1 ring-blue-300' : ''}`} onClick={() => setFiltersOpen((value) => !value)}>
          <SlidersHorizontal size={13} /> Filtros {activeFilters > 0 && <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-[9px] font-bold text-white">{activeFilters}</span>}
        </button>
        <span className="text-[11px] text-slate-400">{filtered.length} productos</span>
      </div>
      {catOpen && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 bg-slate-50/70 px-3 py-2">
          <button type="button" className={`rounded-full border px-2.5 py-1 text-[10.5px] font-semibold transition ${!categoryFilter ? 'border-blue-300 bg-blue-100 text-blue-800' : 'border-slate-200 bg-white text-slate-500 hover:border-blue-200 hover:text-blue-700'}`} onClick={() => setCategoryFilter('')}>
            Todas <span className="ml-0.5 text-[9px] opacity-70">{data?.length ?? 0}</span>
          </button>
          {categories.map(([name, count]) => (
            <button key={name} type="button" className={`rounded-full border px-2.5 py-1 text-[10.5px] font-semibold transition ${categoryFilter === name ? 'border-blue-300 bg-blue-100 text-blue-800' : 'border-slate-200 bg-white text-slate-500 hover:border-blue-200 hover:text-blue-700'}`} onClick={() => setCategoryFilter(categoryFilter === name ? '' : name)}>
              {name} <span className="ml-0.5 text-[9px] opacity-70">{count}</span>
            </button>
          ))}
          {!categories.length && <span className="text-[10.5px] text-slate-400">Aún no hay productos con categoría asignada.</span>}
        </div>
      )}
      {filtersOpen && (
        <div className="flex flex-wrap items-end gap-3 border-b border-slate-100 bg-slate-50/70 px-3 py-2.5">
          <label className="block">
            <span className="section-title">Tipo</span>
            <select className="select mt-1 w-auto" value={filters.type} onChange={(event) => setFilters({ ...filters, type: event.target.value })}>
              <option value="">Todos</option>
              <option value="PRODUCT">Productos</option>
              <option value="SERVICE">Servicios</option>
            </select>
          </label>
          <label className="block">
            <span className="section-title">Estado</span>
            <select className="select mt-1 w-auto" value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}>
              <option value="">Todos</option>
              <option value="active">Activos</option>
              <option value="inactive">Inactivos</option>
            </select>
          </label>
          <label className="flex items-center gap-1.5 pb-2 text-[11.5px] text-slate-600">
            <input type="checkbox" checked={filters.computers} onChange={(event) => setFilters({ ...filters, computers: event.target.checked })} /> Solo equipos de cómputo
          </label>
          {(activeFilters > 0 || categoryFilter) && (
            <button type="button" className="btn btn-ghost btn-sm mb-0.5" onClick={() => { setFilters({ type: '', status: '', computers: false }); setCategoryFilter(''); }}>Limpiar todo</button>
          )}
        </div>
      )}
      {loading ? <LoadingBlock rows={7} /> : error ? <ErrorBox message={error} onRetry={reload} /> : !filtered.length ? <EmptyState message="No hay productos registrados." /> : (
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Código</th><th>Producto</th><th>Tipo</th><th>Categoría</th><th>Unidad</th><th className="text-right">Precio</th><th className="text-right">Costo</th><th className="text-right">Impuesto</th><th>Valoración</th><th className="text-right">Stock</th><th>Estado</th><th className="text-right">Acciones</th></tr></thead>
            <tbody>
              {filtered.map((row) => (
                <tr key={row.id}>
                  <td className="code">{row.code}</td>
                  <td className="font-medium">{row.name}</td>
                  <td><span className={`badge ${row.type === 'SERVICE' ? 'badge-violet' : 'badge-blue'}`}>{row.type === 'SERVICE' ? 'Servicio' : 'Producto'}</span></td>
                  <td>{row.category ? <span className={`badge ${isPcCategory(row.category) ? 'badge-violet' : 'badge-slate'}`}>{isPcCategory(row.category) && <Cpu size={10} className="mr-1" />}{row.category}</span> : <span className="text-slate-300">—</span>}</td>
                  <td>{row.unit}</td>
                  <td className="num">{fmtMoney(row.price)}</td>
                  <td className="num">{fmtMoney(row.cost)}</td>
                  <td className="num">{num(row.taxRate)} %</td>
                  <td><span className="badge badge-slate">{row.valuation === 'FIFO' ? 'PEPS' : 'Promedio'}</span></td>
                  <td className="num">{row.type === 'SERVICE' ? '—' : fmtNumber(row.totalStock)}</td>
                  <td>{row.active ? <span className="badge badge-green">Activo</span> : <span className="badge badge-slate">Inactivo</span>}</td>
                  <td className="text-right">{canManage && <button type="button" className="btn btn-ghost btn-sm" onClick={() => startEdit(row)}><Pencil size={12} /></button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Modal open={open} title={editing ? `Editar producto · ${editing.code}` : 'Nuevo producto'} onClose={() => setOpen(false)} size="lg" footer={<><button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>Cancelar</button><button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Guardar producto'}</button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Código" hint="Se genera automáticamente si se deja vacío."><input className="input" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
          <Field label="Tipo" required><select className="select" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}><option value="PRODUCT">Producto</option><option value="SERVICE">Servicio</option></select></Field>
          <Field label="Nombre" required className="sm:col-span-2"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Categoría" hint="Ej.: PC, Impresora, Monitor, Backup, Accesorio.">
            <input className="input" list="product-category-options" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
            <datalist id="product-category-options">
              {['PC', 'Impresora', 'Escáner', 'Monitor', 'Backup', 'Mouse', 'Teclado', 'Accesorio', ...categories.map(([name]) => name)].filter((value, index, list) => list.indexOf(value) === index).map((name) => <option key={name} value={name} />)}
            </datalist>
          </Field>
          <Field label="Unidad de medida" required><input className="input" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} /></Field>
          <Field label="Método de valoración"><select className="select" value={form.valuation} onChange={(e) => setForm({ ...form, valuation: e.target.value })}><option value="AVERAGE">Costo promedio</option><option value="FIFO">PEPS / FIFO</option></select></Field>
          <Field label="Precio de venta"><input type="number" step="0.01" className="input" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} /></Field>
          <Field label="Costo estándar"><input type="number" step="0.01" className="input" value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })} /></Field>
          <Field label="Tasa de impuesto (%)"><input type="number" step="0.01" className="input" value={form.taxRate} onChange={(e) => setForm({ ...form, taxRate: e.target.value })} /></Field>
          <Field label="Stock mínimo"><input type="number" step="0.01" className="input" value={form.minStock} onChange={(e) => setForm({ ...form, minStock: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-[12px] text-slate-600"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Producto activo</label>
          {isPc && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5 sm:col-span-2">
              <p className="mb-2.5 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wide text-blue-700"><Cpu size={13} /> Datos del equipo de cómputo</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {([
                  ['model', 'Modelo'],
                  ['brand', 'Marca'],
                  ['inventoryNumber', 'No. de inventario'],
                  ['seal', 'Sello'],
                  ['department', 'Departamento donde se ubica'],
                  ['responsible', 'Usuario responsable'],
                  ['printer', 'Impresoras y escáner'],
                  ['monitor', 'Monitores'],
                  ['backup', 'Backup'],
                  ['mouseKeyboard', 'Mouse y teclados'],
                ] as Array<[keyof SpecsForm, string]>).map(([key, label]) => (
                  <Field key={key} label={label}>
                    <input className="input" value={specs[key]} onChange={(e) => setSpecs({ ...specs, [key]: e.target.value })} />
                  </Field>
                ))}
                <Field label="Otros accesorios" className="sm:col-span-2">
                  <input className="input" value={specs.accessories} onChange={(e) => setSpecs({ ...specs, accessories: e.target.value })} />
                </Field>
              </div>
              <p className="mt-2 text-[9.5px] text-blue-700/70">El precio del equipo se registra en el campo «Precio de venta».</p>
            </div>
          )}
        </div>
        {formError && <div className="notice notice-danger mt-3 text-[11.5px]">{formError}</div>}
      </Modal>
    </Card>
  );
}

function WarehousesTab({ canManage }: { canManage: boolean }) {
  const toast = useToast();
  const { data, loading, error, reload } = useFetch<WarehouseType[]>('/inventory/warehouses');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<WarehouseType | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({ code: '', name: '', location: '' });

  const startNew = () => { setEditing(null); setForm({ code: '', name: '', location: '' }); setFormError(''); setOpen(true); };
  const startEdit = (row: WarehouseType) => { setEditing(row); setForm({ code: row.code, name: row.name, location: row.location ?? '' }); setFormError(''); setOpen(true); };

  const save = async () => {
    setBusy(true); setFormError('');
    try {
      if (editing) await api.put(`/inventory/warehouses/${editing.id}`, form);
      else await api.post('/inventory/warehouses', form);
      toast.success(editing ? 'Almacén actualizado.' : 'Almacén creado.');
      setOpen(false); reload();
    } catch (err) { setFormError(err instanceof Error ? err.message : 'No fue posible guardar el almacén.'); }
    finally { setBusy(false); }
  };

  return (
    <Card>
      <CardHeader title="Almacenes" subtitle="Ubicaciones físicas donde se controlan las existencias." actions={canManage ? <button type="button" className="btn btn-primary btn-sm" onClick={startNew}><Plus size={13} /> Nuevo almacén</button> : undefined} />
      {loading ? <LoadingBlock /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState message="No hay almacenes." /> : (
        <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
          {data.map((warehouse) => (
            <div key={warehouse.id} className="rounded-xl border border-slate-200 p-4">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-700"><Warehouse size={17} /></div>
                  <div><p className="text-[12.5px] font-semibold text-slate-800">{warehouse.name}</p><p className="font-mono text-[10px] text-slate-400">{warehouse.code}</p></div>
                </div>
                {canManage && <button type="button" className="btn btn-ghost btn-sm" onClick={() => startEdit(warehouse)}><Pencil size={12} /></button>}
              </div>
              <p className="mt-2 text-[11px] text-slate-500">{warehouse.location ?? 'Sin ubicación registrada'}</p>
              <div className="mt-3 flex gap-3 border-t border-slate-100 pt-2 text-[10.5px] text-slate-400">
                <span>{warehouse._count?.stocks ?? 0} existencias</span>
                <span>{warehouse._count?.movements ?? 0} movimientos</span>
                {warehouse.active ? <span className="badge badge-green ml-auto">Activo</span> : <span className="badge badge-slate ml-auto">Inactivo</span>}
              </div>
            </div>
          ))}
        </div>
      )}
      <Modal open={open} title={editing ? 'Editar almacén' : 'Nuevo almacén'} onClose={() => setOpen(false)} size="sm" footer={<><button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>Cancelar</button><button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button></>}>
        <div className="space-y-3">
          <Field label="Código" hint="Automático si se deja vacío."><input className="input" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
          <Field label="Nombre" required><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Ubicación"><input className="input" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></Field>
          {formError && <div className="notice notice-danger text-[11.5px]">{formError}</div>}
        </div>
      </Modal>
    </Card>
  );
}

function MovementsTab() {
  const { data: masters } = useFetch<Masters>('/masters');
  const [type, setType] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const { data, loading, error, reload } = useFetch<Row[]>(`/inventory/movements${qs({ type, warehouseId, from, to })}`);
  const [open, setOpen] = useState(false);

  return (
    <div className="space-y-3">
      <Card>
        <div className="flex flex-wrap items-end gap-2 border-b border-slate-100 p-3">
          <select className="select w-auto" value={type} onChange={(e) => setType(e.target.value)}><option value="">Todos los tipos</option><option value="IN">Entradas</option><option value="OUT">Salidas</option><option value="ADJUSTMENT">Ajustes</option></select>
          <select className="select w-auto" value={warehouseId} onChange={(e) => setWarehouseId(e.target.value)}><option value="">Todos los almacenes</option>{(masters?.warehouses ?? []).map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}</select>
          <input type="date" className="input w-auto" value={from} onChange={(e) => setFrom(e.target.value)} title="Desde" />
          <input type="date" className="input w-auto" value={to} onChange={(e) => setTo(e.target.value)} title="Hasta" />
          <button type="button" className="btn btn-primary ml-auto" onClick={() => setOpen(true)}><Plus size={14} /> Nuevo movimiento</button>
        </div>
        {loading ? <LoadingBlock rows={7} /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState message="No hay movimientos registrados." /> : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Número</th><th>Fecha</th><th>Tipo</th><th>Producto</th><th>Almacén</th><th className="text-right">Cantidad</th><th className="text-right">Costo unitario</th><th className="text-right">Costo total</th><th>Referencia</th></tr></thead>
              <tbody>
                {data.map((row) => (
                  <tr key={row.id}>
                    <td className="code">{row.number}</td>
                    <td className="whitespace-nowrap">{fmtDate(row.date)}</td>
                    <td><span className={`badge ${row.type === 'IN' ? 'badge-green' : row.type === 'OUT' ? 'badge-red' : 'badge-amber'}`}>{row.type === 'IN' ? <><ArrowDownToLine size={10} /> Entrada</> : row.type === 'OUT' ? <><ArrowUpFromLine size={10} /> Salida</> : 'Ajuste'}</span></td>
                    <td><p className="font-medium">{row.product?.name}</p><p className="text-[10px] text-slate-400">{row.product?.code}</p></td>
                    <td className="text-[11px]">{row.warehouse?.name}</td>
                    <td className="num">{fmtNumber(row.quantity)}</td>
                    <td className="num">{fmtMoney(row.unitCost)}</td>
                    <td className="num font-semibold">{fmtMoney(row.totalCost)}</td>
                    <td className="max-w-[180px] truncate text-[11px] text-slate-500">{row.reference ?? row.description ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {open && <MovementModal masters={masters} preset={null} onClose={() => setOpen(false)} onSaved={reload} />}
    </div>
  );
}

function ValuationTab() {
  const { data, loading, error, reload } = useFetch<Row>('/inventory/valuation');
  if (loading) return <Card><LoadingBlock rows={8} /></Card>;
  if (error) return <Card><ErrorBox message={error} onRetry={reload} /></Card>;
  if (!data) return null;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="flex items-center gap-3 p-4"><div className="stat-icon bg-blue-50 text-blue-700"><Layers size={19} /></div><div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Valor total</p><p className="text-[18px] font-bold text-slate-900">{fmtMoney(data.total)}</p></div></Card>
        {(data.byWarehouse ?? []).slice(0, 3).map((warehouse: Row) => (
          <Card key={warehouse.warehouseId} className="p-3.5">
            <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{warehouse.name}</p>
            <p className="mt-1 text-[16px] font-bold text-slate-900">{fmtMoney(warehouse.value)}</p>
            <p className="text-[10px] text-slate-400">{warehouse.items} líneas · {fmtNumber(warehouse.quantity)} unidades</p>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader title="Detalle de valoración" subtitle="Existencia y costo promedio por producto y almacén." />
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Código</th><th>Producto</th><th>Almacén</th><th>Método</th><th className="text-right">Cantidad</th><th className="text-right">Costo promedio</th><th className="text-right">Valor</th></tr></thead>
            <tbody>
              {(data.products ?? []).map((row: Row, index: number) => (
                <tr key={`${row.productId}-${index}`}>
                  <td className="code">{row.code}</td>
                  <td className="font-medium">{row.name}</td>
                  <td>{row.warehouse}</td>
                  <td><span className="badge badge-slate">{row.valuation === 'FIFO' ? 'PEPS' : 'Promedio'}</span></td>
                  <td className="num">{fmtNumber(row.quantity)}</td>
                  <td className="num">{fmtMoney(row.averageCost)}</td>
                  <td className="num font-semibold">{fmtMoney(row.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

export default function InventoryPage() {
  const { can } = useAuth();
  const [tab, setTab] = useState('stock');
  return (
    <div>
      <PageHeader
        eyebrow="Módulo de inventarios"
        title="Inventarios"
        subtitle="Existencias, productos, almacenes y valoración PEPS o costo promedio con integración contable."
        icon={<Boxes size={19} />}
      />
      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'stock', label: 'Existencias', icon: <PackageOpen size={13} /> },
          { id: 'products', label: 'Productos', icon: <Package size={13} /> },
          { id: 'warehouses', label: 'Almacenes', icon: <Warehouse size={13} /> },
          { id: 'movements', label: 'Movimientos', icon: <ClipboardList size={13} /> },
          { id: 'valuation', label: 'Valoración', icon: <Layers size={13} /> },
        ]}
      />
      {tab === 'stock' && <StockTab canAdjust={can('inventory.create')} />}
      {tab === 'products' && <ProductsTab canManage={can('inventory.create') || can('inventory.update')} />}
      {tab === 'warehouses' && <WarehousesTab canManage={can('inventory.create') || can('inventory.update')} />}
      {tab === 'movements' && <MovementsTab />}
      {tab === 'valuation' && <ValuationTab />}
    </div>
  );
}
