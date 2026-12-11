import { useMemo, useState } from 'react';
import {
  BadgeCheck,
  Banknote,
  Check,
  FileMinus2,
  FilePlus2,
  FileText,
  Plus,
  Printer,
  ReceiptText,
  Trash2,
  UserRoundPlus,
  UsersRound,
  X,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useConfirm } from '../components/Confirm';
import {
  Card,
  CardHeader,
  EmptyState,
  ErrorBox,
  Field,
  LoadingBlock,
  Modal,
  PageHeader,
  SearchInput,
  StatusBadge,
  Tabs,
  TotalsBar,
} from '../components/ui';
import { useToast } from '../components/Toast';
import { api, qs } from '../lib/api';
import { fmtDate, fmtMoney, invoiceBalance, num, todayInput } from '../lib/format';
import { useDebounced, useFetch } from '../lib/hooks';
import type { Customer, Masters, Row } from '../types';

const INVOICE_STATUSES = [
  { value: '', label: 'Todos los estados' },
  { value: 'DRAFT', label: 'Borradores' },
  { value: 'ISSUED', label: 'Emitidas' },
  { value: 'PARTIAL', label: 'Pago parcial' },
  { value: 'PAID', label: 'Pagadas' },
  { value: 'VOID', label: 'Anuladas' },
];

interface InvoiceLineForm {
  productId: string;
  warehouseId: string;
  description: string;
  quantity: string;
  unitPrice: string;
  taxRate: string;
}

function InvoiceModal({ masters, onClose, onSaved }: { masters: Masters | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    customerId: '',
    type: 'SALE',
    date: todayInput(),
    dueDate: todayInput(),
    notes: '',
  });
  const [lines, setLines] = useState<InvoiceLineForm[]>([
    { productId: '', warehouseId: masters?.warehouses?.[0]?.id ?? '', description: '', quantity: '1', unitPrice: '', taxRate: '16' },
  ]);

  const updateLine = (index: number, patch: Partial<InvoiceLineForm>) => {
    setLines((current) => current.map((line, position) => (position === index ? { ...line, ...patch } : line)));
  };

  const pickProduct = (index: number, productId: string) => {
    const product = (masters?.products ?? []).find((item) => item.id === productId);
    updateLine(index, {
      productId,
      description: product?.name ?? '',
      unitPrice: product ? String(product.price) : '',
      taxRate: product ? String(product.taxRate) : '16',
    });
  };

  const totals = useMemo(() => {
    const subtotal = lines.reduce((acc, line) => acc + num(line.quantity) * num(line.unitPrice), 0);
    const tax = lines.reduce((acc, line) => acc + (num(line.quantity) * num(line.unitPrice) * num(line.taxRate)) / 100, 0);
    return { subtotal, tax, total: subtotal + tax };
  }, [lines]);

  const submit = async (draft: boolean) => {
    setError('');
    if (!form.customerId) {
      setError('Seleccione un cliente.');
      return;
    }
    const payloadLines = lines.filter((line) => (line.productId || line.description.trim()) && num(line.quantity) > 0);
    if (!payloadLines.length) {
      setError('Agregue al menos una línea con producto o descripción y cantidad.');
      return;
    }
    if (payloadLines.some((line) => num(line.unitPrice) < 0)) {
      setError('El precio unitario no puede ser negativo.');
      return;
    }
    setBusy(true);
    try {
      await api.post('/billing/invoices', {
        type: form.type,
        customerId: form.customerId,
        date: form.date,
        dueDate: form.dueDate || form.date,
        notes: form.notes || undefined,
        draft,
        lines: payloadLines.map((line) => ({
          productId: line.productId || null,
          warehouseId: line.warehouseId || null,
          description: line.description || undefined,
          quantity: num(line.quantity),
          unitPrice: num(line.unitPrice),
          taxRate: num(line.taxRate),
        })),
      });
      toast.success(draft ? 'Borrador de factura guardado.' : 'Factura emitida y contabilizada.');
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible emitir la factura.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      title="Nueva factura"
      subtitle="Los productos con existencia descuentan inventario y contabilizan costo de ventas al emitirse."
      onClose={onClose}
      size="xl"
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn btn-secondary" onClick={() => submit(true)} disabled={busy}>
            Guardar borrador
          </button>
          <button type="button" className="btn btn-primary" onClick={() => submit(false)} disabled={busy}>
            <BadgeCheck size={14} /> {busy ? 'Emitiendo…' : 'Emitir factura'}
          </button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Field label="Cliente" required className="xl:col-span-2">
          <select className="select" value={form.customerId} onChange={(event) => setForm({ ...form, customerId: event.target.value })}>
            <option value="">Seleccione…</option>
            {(masters?.customers ?? []).filter((customer) => customer.active).map((customer) => (
              <option key={customer.id} value={customer.id}>{customer.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Tipo" required>
          <select className="select" value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}>
            <option value="SALE">Venta</option>
            <option value="SERVICE">Servicio</option>
          </select>
        </Field>
        <Field label="Fecha" required>
          <input type="date" className="input" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} />
        </Field>
        <Field label="Vencimiento" required>
          <input type="date" className="input" value={form.dueDate} onChange={(event) => setForm({ ...form, dueDate: event.target.value })} />
        </Field>
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
        <table className="data-table min-w-[900px]">
          <thead>
            <tr>
              <th className="w-[24%]">Producto / servicio</th>
              <th className="w-[16%]">Almacén</th>
              <th>Descripción</th>
              <th className="w-[9%] text-right">Cantidad</th>
              <th className="w-[12%] text-right">Precio</th>
              <th className="w-[9%] text-right">Imp. %</th>
              <th className="w-[12%] text-right">Total</th>
              <th className="w-9" />
            </tr>
          </thead>
          <tbody>
            {lines.map((line, index) => (
              <tr key={index}>
                <td>
                  <select className="select min-w-[170px]" value={line.productId} onChange={(event) => pickProduct(index, event.target.value)}>
                    <option value="">Concepto libre</option>
                    {(masters?.products ?? []).filter((product) => product.active).map((product) => (
                      <option key={product.id} value={product.id}>{product.code} · {product.name}</option>
                    ))}
                  </select>
                </td>
                <td>
                  <select className="select min-w-[120px]" value={line.warehouseId} onChange={(event) => updateLine(index, { warehouseId: event.target.value })}>
                    <option value="">—</option>
                    {(masters?.warehouses ?? []).filter((warehouse) => warehouse.active).map((warehouse) => (
                      <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>
                    ))}
                  </select>
                </td>
                <td>
                  <input className="input min-w-[150px]" value={line.description} onChange={(event) => updateLine(index, { description: event.target.value })} placeholder="Detalle" />
                </td>
                <td>
                  <input type="number" min="0" step="0.01" className="input text-right" value={line.quantity} onChange={(event) => updateLine(index, { quantity: event.target.value })} />
                </td>
                <td>
                  <input type="number" min="0" step="0.01" className="input text-right" value={line.unitPrice} onChange={(event) => updateLine(index, { unitPrice: event.target.value })} />
                </td>
                <td>
                  <input type="number" min="0" step="0.01" className="input text-right" value={line.taxRate} onChange={(event) => updateLine(index, { taxRate: event.target.value })} />
                </td>
                <td className="num font-semibold">
                  {fmtMoney(num(line.quantity) * num(line.unitPrice) * (1 + num(line.taxRate) / 100))}
                </td>
                <td className="text-center">
                  <button
                    type="button"
                    className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    onClick={() => setLines((current) => current.filter((_, position) => position !== index))}
                    disabled={lines.length <= 1}
                  >
                    <Trash2 size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-slate-50 text-[12px]">
              <td colSpan={6} className="px-3 py-2 text-right font-semibold text-slate-500">Subtotal / impuesto / total</td>
              <td className="px-3 py-2 text-right font-bold tabular-nums text-slate-800">
                {fmtMoney(totals.subtotal)} · {fmtMoney(totals.tax)} · {fmtMoney(totals.total)}
              </td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setLines([...lines, { productId: '', warehouseId: masters?.warehouses?.[0]?.id ?? '', description: '', quantity: '1', unitPrice: '', taxRate: '16' }])}
        >
          <Plus size={13} /> Agregar línea
        </button>
        <div className="text-[11.5px] text-slate-500">
          Total factura: <strong className="text-[14px] font-bold tabular-nums text-slate-900">{fmtMoney(totals.total)}</strong>
        </div>
      </div>
      <div className="mt-3">
        <Field label="Observaciones">
          <input className="input" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="Notas visibles en la factura" />
        </Field>
      </div>
      {error && <div className="notice notice-danger mt-3 text-[11.5px]">{error}</div>}
    </Modal>
  );
}

function InvoiceDetail({ invoice, onClose }: { invoice: Row; onClose: () => void }) {
  const balance = invoiceBalance(invoice);
  return (
    <Modal
      open
      title={`Factura ${invoice.number}`}
      subtitle={`${invoice.customer?.name} · ${fmtDate(invoice.date)}`}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <button type="button" className="btn btn-secondary print-hidden" onClick={() => window.print()}>
            <Printer size={14} /> Imprimir
          </button>
          <button type="button" className="btn btn-primary" onClick={onClose}>Cerrar</button>
        </>
      }
    >
      <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 sm:grid-cols-4">
        <div><p className="section-title">Cliente</p><p className="mt-1 text-[12px] font-semibold">{invoice.customer?.name}</p><p className="text-[10px] text-slate-400">{invoice.customer?.taxId ?? 'Sin identificación'}</p></div>
        <div><p className="section-title">Estado</p><p className="mt-1"><StatusBadge status={invoice.status} /></p></div>
        <div><p className="section-title">Vencimiento</p><p className="mt-1 text-[12px] font-semibold">{fmtDate(invoice.dueDate)}</p></div>
        <div><p className="section-title">Saldo pendiente</p><p className="mt-1 text-[12px] font-bold text-rose-600">{fmtMoney(balance)}</p></div>
      </div>

      <div className="mt-4 table-wrap rounded-xl border border-slate-200">
        <table className="data-table">
          <thead>
            <tr><th>Concepto</th><th>Producto</th><th className="text-right">Cantidad</th><th className="text-right">Precio</th><th className="text-right">Impuesto</th><th className="text-right">Total</th></tr>
          </thead>
          <tbody>
            {(invoice.lines ?? []).map((line: Row) => (
              <tr key={line.id}>
                <td>{line.description}</td>
                <td className="text-[11px] text-slate-500">{line.product?.code ?? '—'}</td>
                <td className="num">{num(line.quantity)}</td>
                <td className="num">{fmtMoney(line.unitPrice)}</td>
                <td className="num">{num(line.taxRate)} %</td>
                <td className="num font-semibold">{fmtMoney(line.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex justify-end">
        <div className="w-full max-w-xs space-y-1.5 rounded-xl border border-slate-200 p-4 text-[12px]">
          <div className="flex justify-between"><span className="text-slate-500">Subtotal</span><span className="font-semibold tabular-nums">{fmtMoney(invoice.subtotal)}</span></div>
          <div className="flex justify-between"><span className="text-slate-500">Impuesto</span><span className="font-semibold tabular-nums">{fmtMoney(invoice.taxAmount)}</span></div>
          <div className="flex justify-between border-t border-slate-200 pt-1.5"><span className="font-bold">Total</span><span className="font-bold tabular-nums">{fmtMoney(invoice.total)}</span></div>
          <div className="flex justify-between"><span className="text-slate-500">Cobrado</span><span className="font-semibold tabular-nums text-emerald-700">{fmtMoney(invoice.paidAmount)}</span></div>
          <div className="flex justify-between"><span className="text-slate-500">Notas de crédito</span><span className="font-semibold tabular-nums text-amber-700">{fmtMoney(invoice.creditAmount)}</span></div>
          <div className="flex justify-between border-t border-slate-200 pt-1.5"><span className="font-bold text-rose-700">Saldo</span><span className="font-bold tabular-nums text-rose-700">{fmtMoney(balance)}</span></div>
        </div>
      </div>

      {invoice.receipts?.length > 0 && (
        <div className="mt-4">
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500">Cobros asociados</p>
          <div className="table-wrap rounded-xl border border-slate-200">
            <table className="data-table">
              <thead><tr><th>Cobro</th><th>Fecha</th><th>Método</th><th className="text-right">Importe</th></tr></thead>
              <tbody>
                {invoice.receipts.map((receipt: Row) => (
                  <tr key={receipt.id}>
                    <td className="code">{receipt.number}</td>
                    <td>{fmtDate(receipt.date)}</td>
                    <td>{receipt.method}</td>
                    <td className="num">{fmtMoney(receipt.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {invoice.notes && <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-[11.5px] text-slate-500">{invoice.notes}</p>}
    </Modal>
  );
}

function InvoicesTab({ masters, canCreate, canUpdate }: { masters: Masters | null; canCreate: boolean; canUpdate: boolean }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search, 300);
  const [status, setStatus] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const { data, loading, error, reload } = useFetch<Row[]>(`/billing/invoices${qs({ search: debounced, status, from, to, limit: 300 })}`);
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<Row | null>(null);

  const totals = useMemo(() => ({
    total: (data ?? []).reduce((acc, invoice) => acc + num(invoice.total), 0),
    balance: (data ?? []).reduce((acc, invoice) => acc + invoiceBalance(invoice), 0),
    pending: (data ?? []).filter((invoice) => ['ISSUED', 'PARTIAL'].includes(invoice.status)).length,
  }), [data]);

  const act = async (invoice: Row, action: 'issue' | 'void') => {
    const ok = await confirm({
      title: action === 'issue' ? 'Emitir factura' : 'Anular factura',
      message:
        action === 'issue'
          ? `La factura ${invoice.number} se contabilizará y descontará inventario si corresponde.`
          : `La factura ${invoice.number} quedará anulada y se revertirá su asiento contable.`,
      confirmLabel: action === 'issue' ? 'Emitir' : 'Anular factura',
      tone: action === 'issue' ? 'primary' : 'danger',
    });
    if (!ok) return;
    try {
      await api.post(`/billing/invoices/${invoice.id}/${action}`);
      toast.success(action === 'issue' ? 'Factura emitida.' : 'Factura anulada.');
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No fue posible completar la operación.');
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="flex items-center gap-3 p-4"><div className="stat-icon bg-blue-50 text-blue-700"><ReceiptText size={19} /></div><div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Total facturado</p><p className="text-[18px] font-bold text-slate-900">{fmtMoney(totals.total)}</p></div></Card>
        <Card className="flex items-center gap-3 p-4"><div className="stat-icon bg-amber-50 text-amber-700"><Banknote size={19} /></div><div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Saldo por cobrar</p><p className="text-[18px] font-bold text-slate-900">{fmtMoney(totals.balance)}</p></div></Card>
        <Card className="flex items-center gap-3 p-4"><div className="stat-icon bg-violet-50 text-violet-700"><FileText size={19} /></div><div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Facturas pendientes</p><p className="text-[18px] font-bold text-slate-900">{totals.pending}</p></div></Card>
      </div>

      <Card>
        <div className="flex flex-wrap items-end gap-2 border-b border-slate-100 p-3">
          <SearchInput value={search} onChange={setSearch} placeholder="Buscar número o cliente…" className="min-w-[220px] flex-1" />
          <select className="select w-auto" value={status} onChange={(event) => setStatus(event.target.value)}>
            {INVOICE_STATUSES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
          <input type="date" className="input w-auto" value={from} onChange={(event) => setFrom(event.target.value)} title="Desde" />
          <input type="date" className="input w-auto" value={to} onChange={(event) => setTo(event.target.value)} title="Hasta" />
          {canCreate && <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}><FilePlus2 size={14} /> Nueva factura</button>}
        </div>
        {loading ? <LoadingBlock rows={8} /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? (
          <EmptyState title="Sin facturas" message="No se encontraron facturas para los filtros seleccionados." action={canCreate ? <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreateOpen(true)}><FilePlus2 size={13} /> Nueva factura</button> : undefined} />
        ) : (
          <div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr><th>Número</th><th>Fecha</th><th>Cliente</th><th>Tipo</th><th>Vencimiento</th><th>Estado</th><th className="text-right">Total</th><th className="text-right">Cobrado</th><th className="text-right">Saldo</th><th className="text-right">Acciones</th></tr>
                </thead>
                <tbody>
                  {data.map((invoice) => {
                    const balance = invoiceBalance(invoice);
                    return (
                      <tr key={invoice.id}>
                        <td className="code">{invoice.number}</td>
                        <td className="whitespace-nowrap">{fmtDate(invoice.date)}</td>
                        <td><button type="button" className="text-left font-medium text-slate-700 hover:text-blue-700" onClick={() => setSelected(invoice)}>{invoice.customer?.name}</button><p className="text-[10px] text-slate-400">{invoice.customer?.taxId ?? ''}</p></td>
                        <td><span className={`badge ${invoice.type === 'SERVICE' ? 'badge-violet' : 'badge-blue'}`}>{invoice.type === 'SERVICE' ? 'Servicio' : 'Venta'}</span></td>
                        <td className="whitespace-nowrap">{fmtDate(invoice.dueDate)}</td>
                        <td><StatusBadge status={invoice.status} /></td>
                        <td className="num font-semibold">{fmtMoney(invoice.total)}</td>
                        <td className="num text-emerald-700">{fmtMoney(invoice.paidAmount)}</td>
                        <td className={`num font-semibold ${num(balance) > 0 ? 'text-rose-600' : 'text-slate-400'}`}>{fmtMoney(balance)}</td>
                        <td>
                          <div className="flex justify-end gap-1">
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelected(invoice)}>Ver</button>
                            {invoice.status === 'DRAFT' && canCreate && <button type="button" className="btn btn-success btn-sm" onClick={() => act(invoice, 'issue')} title="Emitir"><Check size={12} /></button>}
                            {['ISSUED', 'PARTIAL'].includes(invoice.status) && canUpdate && <button type="button" className="btn btn-danger btn-sm" onClick={() => act(invoice, 'void')} title="Anular"><X size={12} /></button>}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <TotalsBar items={[{ label: 'Facturas', value: data.length }, { label: 'Total', value: fmtMoney(totals.total), tone: 'blue' }, { label: 'Por cobrar', value: fmtMoney(totals.balance), tone: 'rose' }]} />
          </div>
        )}
      </Card>

      {createOpen && <InvoiceModal masters={masters} onClose={() => setCreateOpen(false)} onSaved={reload} />}
      {selected && <InvoiceDetail invoice={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

function CustomersTab({ canCreate, canUpdate }: { canCreate: boolean; canUpdate: boolean }) {
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, error, reload } = useFetch<Customer[]>('/billing/customers');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({ code: '', name: '', taxId: '', email: '', phone: '', address: '', creditLimit: '0' });

  const filtered = (data ?? []).filter((customer) =>
    !search || `${customer.code} ${customer.name} ${customer.taxId ?? ''}`.toLowerCase().includes(search.toLowerCase()),
  );

  const startNew = () => {
    setEditing(null);
    setForm({ code: '', name: '', taxId: '', email: '', phone: '', address: '', creditLimit: '0' });
    setFormError('');
    setOpen(true);
  };

  const startEdit = (customer: Customer) => {
    setEditing(customer);
    setForm({
      code: customer.code,
      name: customer.name,
      taxId: customer.taxId ?? '',
      email: customer.email ?? '',
      phone: customer.phone ?? '',
      address: customer.address ?? '',
      creditLimit: String(customer.creditLimit),
    });
    setFormError('');
    setOpen(true);
  };

  const save = async () => {
    setFormError('');
    setBusy(true);
    try {
      const payload = { ...form, code: form.code || undefined, creditLimit: num(form.creditLimit) };
      if (editing) await api.put(`/billing/customers/${editing.id}`, payload);
      else await api.post('/billing/customers', payload);
      toast.success(editing ? 'Cliente actualizado.' : 'Cliente creado.');
      setOpen(false);
      reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No fue posible guardar el cliente.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (customer: Customer) => {
    const ok = await confirm({ title: 'Eliminar cliente', message: `¿Desea eliminar a ${customer.name}? Si tiene documentos será desactivado.`, confirmLabel: 'Eliminar', tone: 'danger' });
    if (!ok) return;
    try {
      await api.delete(`/billing/customers/${customer.id}`);
      toast.success('Cliente actualizado.');
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No fue posible eliminar el cliente.');
    }
  };

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
        <SearchInput value={search} onChange={setSearch} placeholder="Buscar cliente por nombre, código o identificación…" className="min-w-[240px] flex-1" />
        <span className="text-[11px] text-slate-400">{filtered.length} clientes</span>
        {canCreate && <button type="button" className="btn btn-primary btn-sm" onClick={startNew}><UserRoundPlus size={13} /> Nuevo cliente</button>}
      </div>
      {loading ? <LoadingBlock rows={7} /> : error ? <ErrorBox message={error} onRetry={reload} /> : !filtered.length ? <EmptyState message="No se encontraron clientes." /> : (
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Código</th><th>Cliente</th><th>Identificación fiscal</th><th>Contacto</th><th>Dirección</th><th className="text-right">Límite de crédito</th><th className="text-right">Facturas</th><th>Estado</th><th className="text-right">Acciones</th></tr></thead>
            <tbody>
              {filtered.map((customer) => (
                <tr key={customer.id}>
                  <td className="code">{customer.code}</td>
                  <td className="font-medium text-slate-700">{customer.name}</td>
                  <td>{customer.taxId ?? '—'}</td>
                  <td><p>{customer.email ?? '—'}</p><p className="text-[10px] text-slate-400">{customer.phone ?? ''}</p></td>
                  <td className="max-w-[220px] truncate text-[11px] text-slate-500">{customer.address ?? '—'}</td>
                  <td className="num">{fmtMoney(customer.creditLimit)}</td>
                  <td className="num">{customer._count?.invoices ?? 0}</td>
                  <td>{customer.active ? <span className="badge badge-green">Activo</span> : <span className="badge badge-slate">Inactivo</span>}</td>
                  <td>
                    {canUpdate && (
                      <div className="flex justify-end gap-1">
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => startEdit(customer)}>Editar</button>
                        <button type="button" className="btn btn-ghost btn-sm text-rose-600" onClick={() => remove(customer)}><Trash2 size={12} /></button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Modal open={open} title={editing ? `Editar cliente · ${editing.code}` : 'Nuevo cliente'} onClose={() => setOpen(false)} footer={<><button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>Cancelar</button><button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Guardar cliente'}</button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Código" hint="Automático si se deja vacío."><input className="input" value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} /></Field>
          <Field label="Identificación fiscal"><input className="input" value={form.taxId} onChange={(event) => setForm({ ...form, taxId: event.target.value })} /></Field>
          <Field label="Nombre o razón social" required className="sm:col-span-2"><input className="input" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></Field>
          <Field label="Correo electrónico"><input type="email" className="input" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></Field>
          <Field label="Teléfono"><input className="input" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></Field>
          <Field label="Dirección" className="sm:col-span-2"><input className="input" value={form.address} onChange={(event) => setForm({ ...form, address: event.target.value })} /></Field>
          <Field label="Límite de crédito"><input type="number" step="0.01" className="input" value={form.creditLimit} onChange={(event) => setForm({ ...form, creditLimit: event.target.value })} /></Field>
        </div>
        {formError && <div className="notice notice-danger mt-3 text-[11.5px]">{formError}</div>}
      </Modal>
    </Card>
  );
}

function NotesTab({ canCreate, canUpdate }: { canCreate: boolean; canUpdate: boolean }) {
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, error, reload } = useFetch<Row[]>('/billing/notes');
  const { data: invoices } = useFetch<Row[]>('/billing/invoices?limit=300');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({ type: 'CREDIT', invoiceId: '', date: todayInput(), amount: '', reason: '' });

  const eligible = (invoices ?? []).filter((invoice) => ['ISSUED', 'PARTIAL'].includes(invoice.status));
  const selected = eligible.find((invoice) => invoice.id === form.invoiceId);

  const save = async () => {
    setFormError('');
    if (!form.invoiceId || num(form.amount) <= 0 || form.reason.trim().length < 3) {
      setFormError('Seleccione la factura, indique un importe y el motivo de la nota.');
      return;
    }
    setBusy(true);
    try {
      await api.post('/billing/notes', { ...form, amount: num(form.amount) });
      toast.success(form.type === 'CREDIT' ? 'Nota de crédito emitida.' : 'Nota de débito emitida.');
      setOpen(false);
      reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No fue posible emitir la nota.');
    } finally {
      setBusy(false);
    }
  };

  const voidNote = async (note: Row) => {
    const ok = await confirm({ title: 'Anular nota', message: `La nota ${note.number} quedará anulada y se revertirá su asiento.`, confirmLabel: 'Anular nota', tone: 'danger' });
    if (!ok) return;
    try {
      await api.post(`/billing/notes/${note.id}/void`);
      toast.success('Nota anulada.');
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No fue posible anular la nota.');
    }
  };

  return (
    <div className="space-y-3">
      <div className="notice notice-info text-[11.5px]">
        <FileMinus2 size={16} className="mt-0.5 shrink-0" />
        <div>Las notas de crédito reducen el saldo de la factura; las notas de débito lo incrementan. Ambas generan asiento contable automático.</div>
      </div>
      <Card>
        <CardHeader
          title="Notas de crédito y débito"
          subtitle="Ajustes posteriores a la emisión de facturas."
          actions={canCreate ? <button type="button" className="btn btn-primary btn-sm" onClick={() => { setForm({ type: 'CREDIT', invoiceId: '', date: todayInput(), amount: '', reason: '' }); setFormError(''); setOpen(true); }}><Plus size={13} /> Nueva nota</button> : undefined}
        />
        {loading ? <LoadingBlock /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState message="No hay notas registradas." /> : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Número</th><th>Fecha</th><th>Tipo</th><th>Factura</th><th>Cliente</th><th>Motivo</th><th>Estado</th><th className="text-right">Importe</th><th className="text-right">Acciones</th></tr></thead>
              <tbody>
                {data.map((note) => (
                  <tr key={note.id}>
                    <td className="code">{note.number}</td>
                    <td className="whitespace-nowrap">{fmtDate(note.date)}</td>
                    <td><span className={`badge ${note.type === 'CREDIT' ? 'badge-amber' : 'badge-blue'}`}>{note.type === 'CREDIT' ? 'Crédito' : 'Débito'}</span></td>
                    <td className="code">{note.invoice?.number}</td>
                    <td>{note.invoice?.customer?.name}</td>
                    <td className="max-w-[220px] truncate text-[11px] text-slate-500">{note.reason}</td>
                    <td><StatusBadge status={note.status} /></td>
                    <td className="num font-semibold">{fmtMoney(note.amount)}</td>
                    <td className="text-right">{canUpdate && note.status === 'ISSUED' && <button type="button" className="btn btn-danger btn-sm" onClick={() => voidNote(note)}>Anular</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={open} title="Nueva nota" subtitle="El importe no puede superar el saldo disponible de la factura." onClose={() => setOpen(false)} footer={<><button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>Cancelar</button><button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Emitiendo…' : 'Emitir nota'}</button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Tipo" required><select className="select" value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}><option value="CREDIT">Nota de crédito</option><option value="DEBIT">Nota de débito</option></select></Field>
          <Field label="Fecha" required><input type="date" className="input" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} /></Field>
          <Field label="Factura" required className="sm:col-span-2">
            <select className="select" value={form.invoiceId} onChange={(event) => setForm({ ...form, invoiceId: event.target.value })}>
              <option value="">Seleccione…</option>
              {eligible.map((invoice) => <option key={invoice.id} value={invoice.id}>{invoice.number} · {invoice.customer?.name} · saldo {fmtMoney(invoiceBalance(invoice))}</option>)}
            </select>
          </Field>
          <Field label="Importe" required hint={selected ? `Saldo disponible: ${fmtMoney(invoiceBalance(selected))}` : undefined}><input type="number" step="0.01" className="input" value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} /></Field>
          <Field label="Motivo" required className="sm:col-span-2"><input className="input" value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} placeholder="Devolución, descuento, corrección…" /></Field>
        </div>
        {formError && <div className="notice notice-danger mt-3 text-[11.5px]">{formError}</div>}
      </Modal>
    </div>
  );
}

export default function BillingPage() {
  const { can } = useAuth();
  const [tab, setTab] = useState('invoices');
  const { data: masters } = useFetch<Masters>('/masters');

  return (
    <div>
      <PageHeader
        eyebrow="Módulo de facturación"
        title="Facturación"
        subtitle="Emisión de facturas, clientes y notas de crédito o débito con descarga automática de inventario."
        icon={<ReceiptText size={19} />}
      />
      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'invoices', label: 'Facturas', icon: <ReceiptText size={13} /> },
          { id: 'customers', label: 'Clientes', icon: <UsersRound size={13} />, count: masters?.customers?.length },
          { id: 'notes', label: 'Notas', icon: <FileMinus2 size={13} /> },
        ]}
      />
      {tab === 'invoices' && <InvoicesTab masters={masters} canCreate={can('billing.create')} canUpdate={can('billing.update')} />}
      {tab === 'customers' && <CustomersTab canCreate={can('billing.create')} canUpdate={can('billing.update')} />}
      {tab === 'notes' && <NotesTab canCreate={can('billing.create')} canUpdate={can('billing.update')} />}
    </div>
  );
}
