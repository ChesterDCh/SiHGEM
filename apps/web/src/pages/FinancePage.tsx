import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Banknote,
  Building,
  CheckCircle2,
  CreditCard,
  Landmark,
  Plus,
  RefreshCw,
  Scale,
  Search,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useConfirm } from '../components/Confirm';
import { Card, CardHeader, EmptyState, ErrorBox, Field, LoadingBlock, Modal, PageHeader, SearchInput, StatusBadge, Tabs, TotalsBar } from '../components/ui';
import { useToast } from '../components/Toast';
import { api, qs } from '../lib/api';
import { fmtDate, fmtMoney, num, todayInput } from '../lib/format';
import { useDebounced, useFetch } from '../lib/hooks';
import type { BankAccount, Masters, Row } from '../types';

const METHODS = ['TRANSFER', 'CASH', 'CHECK', 'CARD'];

function BankAccountsTab({ canManage }: { canManage: boolean }) {
  const toast = useToast();
  const { data, loading, error, reload } = useFetch<Row[]>('/finance/bank-accounts');
  const { data: masters } = useFetch<Masters>('/masters');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({ name: '', bankName: '', accountNumber: '', type: 'BANK', currency: 'CUP', openingBalance: '0', accountId: '' });

  const totalBank = (data ?? []).filter((row) => row.type === 'BANK').reduce((acc, row) => acc + num(row.currentBalance), 0);
  const totalCash = (data ?? []).filter((row) => row.type === 'CASH').reduce((acc, row) => acc + num(row.currentBalance), 0);

  const save = async () => {
    setBusy(true); setFormError('');
    try {
      await api.post('/finance/bank-accounts', { ...form, openingBalance: num(form.openingBalance), accountId: form.accountId || null });
      toast.success('Cuenta de banco creada.');
      setOpen(false); reload();
    } catch (err) { setFormError(err instanceof Error ? err.message : 'No fue posible crear la cuenta.'); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="flex items-center gap-3 p-4"><div className="stat-icon bg-blue-50 text-blue-700"><Landmark size={19} /></div><div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Saldo en bancos</p><p className="text-[18px] font-bold text-slate-900">{fmtMoney(totalBank)}</p></div></Card>
        <Card className="flex items-center gap-3 p-4"><div className="stat-icon bg-violet-50 text-violet-700"><Wallet size={19} /></div><div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Saldo en caja</p><p className="text-[18px] font-bold text-slate-900">{fmtMoney(totalCash)}</p></div></Card>
        <Card className="flex items-center gap-3 p-4"><div className="stat-icon bg-emerald-50 text-emerald-700"><ArrowLeftRight size={19} /></div><div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Disponible total</p><p className="text-[18px] font-bold text-slate-900">{fmtMoney(totalBank + totalCash)}</p></div></Card>
      </div>

      <Card>
        <CardHeader title="Cuentas de banco y caja" subtitle="Cuentas de efectivo vinculadas al mayor contable." actions={canManage ? <button type="button" className="btn btn-primary btn-sm" onClick={() => { setFormError(''); setOpen(true); }}><Plus size={13} /> Nueva cuenta</button> : undefined} />
        {loading ? <LoadingBlock /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState message="No hay cuentas registradas." /> : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Código</th><th>Cuenta</th><th>Tipo</th><th>Banco / número</th><th>Moneda</th><th>Cuenta contable</th><th className="text-right">Saldo actual</th></tr></thead>
              <tbody>
                {data.map((row) => (
                  <tr key={row.id}>
                    <td className="code">{row.code}</td>
                    <td className="font-medium">{row.name}</td>
                    <td><span className={`badge ${row.type === 'CASH' ? 'badge-violet' : 'badge-blue'}`}>{row.type === 'CASH' ? 'Caja' : 'Banco'}</span></td>
                    <td><p>{row.bankName ?? '—'}</p><p className="text-[10px] text-slate-400">{row.accountNumber ?? ''}</p></td>
                    <td>{row.currency}</td>
                    <td className="text-[11px]">{row.account ? `${row.account.code} · ${row.account.name}` : 'Automática'}</td>
                    <td className="num font-semibold text-slate-800">{fmtMoney(row.currentBalance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={open} title="Nueva cuenta de banco o caja" onClose={() => setOpen(false)} footer={<><button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>Cancelar</button><button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Crear cuenta'}</button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nombre" required><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Tipo" required><select className="select" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}><option value="BANK">Banco</option><option value="CASH">Caja</option></select></Field>
          <Field label="Banco"><input className="input" value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} /></Field>
          <Field label="Número de cuenta"><input className="input" value={form.accountNumber} onChange={(e) => setForm({ ...form, accountNumber: e.target.value })} /></Field>
          <Field label="Moneda"><input className="input uppercase" maxLength={5} value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })} /></Field>
          <Field label="Saldo inicial"><input type="number" step="0.01" className="input" value={form.openingBalance} onChange={(e) => setForm({ ...form, openingBalance: e.target.value })} /></Field>
          <Field label="Cuenta contable" className="sm:col-span-2"><select className="select" value={form.accountId} onChange={(e) => setForm({ ...form, accountId: e.target.value })}><option value="">Usar cuenta automática (1101/1102)</option>{(masters?.accounts ?? []).filter((a) => a.isPostable).map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}</select></Field>
        </div>
        {formError && <div className="notice notice-danger mt-3 text-[11.5px]">{formError}</div>}
      </Modal>
    </div>
  );
}

function ReceiptsTab({ canCreate, canUpdate }: { canCreate: boolean; canUpdate: boolean }) {
  const toast = useToast();
  const confirm = useConfirm();
  const { data: masters } = useFetch<Masters>('/masters');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [bankAccountId, setBankAccountId] = useState('');
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search, 300);
  const { data, loading, error, reload } = useFetch<Row[]>(`/finance/receipts${qs({ from, to, bankAccountId, search: debounced })}`);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({ customerId: '', invoiceId: '', date: todayInput(), amount: '', method: 'TRANSFER', bankAccountId: '', reference: '' });
  const [invoices, setInvoices] = useState<Row[]>([]);
  const [invoicesLoading, setInvoicesLoading] = useState(false);

  const openModal = async () => {
    setForm({ customerId: '', invoiceId: '', date: todayInput(), amount: '', method: 'TRANSFER', bankAccountId: masters?.bankAccounts?.[0]?.id ?? '', reference: '' });
    setInvoices([]); setFormError(''); setOpen(true);
    setInvoicesLoading(true);
    try { setInvoices(await api.get<Row[]>('/billing/invoices?limit=500')); }
    catch { setInvoices([]); }
    finally { setInvoicesLoading(false); }
  };

  const customerInvoices = useMemo(() => invoices.filter((invoice) => invoice.customerId === form.customerId && ['ISSUED', 'PARTIAL'].includes(invoice.status)), [invoices, form.customerId]);
  const selectedInvoice = invoices.find((invoice) => invoice.id === form.invoiceId);

  const save = async () => {
    setFormError('');
    if (!form.customerId || !form.bankAccountId || num(form.amount) <= 0) { setFormError('Seleccione cliente, cuenta e indique un importe mayor que cero.'); return; }
    setBusy(true);
    try {
      await api.post('/finance/receipts', {
        customerId: form.customerId,
        invoiceId: form.invoiceId || null,
        date: form.date,
        amount: num(form.amount),
        method: form.method,
        bankAccountId: form.bankAccountId,
        reference: form.reference || undefined,
      });
      toast.success('Cobro registrado y contabilizado.');
      setOpen(false); reload();
    } catch (err) { setFormError(err instanceof Error ? err.message : 'No fue posible registrar el cobro.'); }
    finally { setBusy(false); }
  };

  const act = async (row: Row, action: 'reconcile' | 'void') => {
    if (action === 'void') {
      const ok = await confirm({ title: 'Anular cobro', message: `El cobro ${row.number} será anulado y se revertirá el asiento contable.`, confirmLabel: 'Anular cobro', tone: 'danger' });
      if (!ok) return;
    }
    try {
      await api.post(`/finance/receipts/${row.id}/${action}`);
      toast.success(action === 'reconcile' ? (row.reconciled ? 'Cobro marcado como no conciliado.' : 'Cobro conciliado.') : 'Cobro anulado.');
      reload();
    } catch (err) { toast.error(err instanceof Error ? err.message : 'No fue posible completar la operación.'); }
  };

  return (
    <div className="space-y-3">
      <Card>
        <div className="flex flex-wrap items-end gap-2 p-3">
          <SearchInput value={search} onChange={setSearch} placeholder="Buscar número, cliente o referencia…" className="min-w-[220px] flex-1" />
          <select className="select w-auto" value={bankAccountId} onChange={(e) => setBankAccountId(e.target.value)}><option value="">Todas las cuentas</option>{(masters?.bankAccounts ?? []).map((bank) => <option key={bank.id} value={bank.id}>{bank.name}</option>)}</select>
          <input type="date" className="input w-auto" value={from} onChange={(e) => setFrom(e.target.value)} title="Desde" />
          <input type="date" className="input w-auto" value={to} onChange={(e) => setTo(e.target.value)} title="Hasta" />
          {canCreate && <button type="button" className="btn btn-primary" onClick={openModal}><Plus size={14} /> Registrar cobro</button>}
        </div>
        {loading ? <LoadingBlock rows={7} /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState message="No hay cobros registrados." /> : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Cobro</th><th>Fecha</th><th>Cliente</th><th>Factura</th><th>Cuenta</th><th>Método</th><th>Estado</th><th>Conciliación</th><th className="text-right">Importe</th><th className="text-right">Acciones</th></tr></thead>
              <tbody>
                {data.map((row) => (
                  <tr key={row.id}>
                    <td className="code">{row.number}</td>
                    <td className="whitespace-nowrap">{fmtDate(row.date)}</td>
                    <td className="font-medium">{row.customer?.name}</td>
                    <td className="code text-[10.5px]">{row.invoice?.number ?? '—'}</td>
                    <td className="text-[11px]">{row.bankAccount?.name}</td>
                    <td><span className="badge badge-slate">{row.method}</span></td>
                    <td><StatusBadge status={row.status} /></td>
                    <td>{row.reconciled ? <span className="badge badge-green">Conciliado</span> : <span className="badge badge-amber">Pendiente</span>}</td>
                    <td className="num font-semibold">{fmtMoney(row.amount)}</td>
                    <td>
                      <div className="flex justify-end gap-1">
                        {canUpdate && row.status === 'ISSUED' && <button type="button" className="btn btn-ghost btn-sm" onClick={() => act(row, 'reconcile')} title="Conciliar / desconciliar"><RefreshCw size={12} /></button>}
                        {canUpdate && row.status === 'ISSUED' && !row.reconciled && <button type="button" className="btn btn-danger btn-sm" onClick={() => act(row, 'void')}>Anular</button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={open} title="Registrar cobro" subtitle="El cobro genera automáticamente el asiento de caja o banco contra cuentas por cobrar." onClose={() => setOpen(false)} footer={<><button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>Cancelar</button><button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Registrando…' : 'Registrar cobro'}</button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Cliente" required><select className="select" value={form.customerId} onChange={(e) => setForm({ ...form, customerId: e.target.value, invoiceId: '', amount: '' })}><option value="">Seleccione…</option>{(masters?.customers ?? []).filter((c) => c.active).map((customer) => <option key={customer.id} value={customer.id}>{customer.name}</option>)}</select></Field>
          <Field label="Factura (opcional)" hint={invoicesLoading ? 'Cargando facturas…' : 'Solo facturas emitidas o con pago parcial.'}>
            <select className="select" value={form.invoiceId} onChange={(e) => { const invoice = invoices.find((i) => i.id === e.target.value); setForm({ ...form, invoiceId: e.target.value, amount: invoice ? String(num(invoice.total) - num(invoice.paidAmount) - num(invoice.creditAmount)) : form.amount }); }} disabled={!form.customerId}>
              <option value="">Cobro a cuenta</option>
              {customerInvoices.map((invoice) => <option key={invoice.id} value={invoice.id}>{invoice.number} · saldo {fmtMoney(num(invoice.total) - num(invoice.paidAmount) - num(invoice.creditAmount))}</option>)}
            </select>
          </Field>
          <Field label="Fecha" required><input type="date" className="input" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
          <Field label="Importe" required hint={selectedInvoice ? `Saldo pendiente de la factura.` : undefined}><input type="number" step="0.01" className="input" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
          <Field label="Método de pago" required><select className="select" value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>{METHODS.map((method) => <option key={method} value={method}>{method === 'TRANSFER' ? 'Transferencia' : method === 'CASH' ? 'Efectivo' : method === 'CHECK' ? 'Cheque' : 'Tarjeta'}</option>)}</select></Field>
          <Field label="Cuenta de banco o caja" required><select className="select" value={form.bankAccountId} onChange={(e) => setForm({ ...form, bankAccountId: e.target.value })}><option value="">Seleccione…</option>{(masters?.bankAccounts ?? []).filter((b) => b.active).map((bank) => <option key={bank.id} value={bank.id}>{bank.name} · {fmtMoney(bank.currentBalance)}</option>)}</select></Field>
          <Field label="Referencia" className="sm:col-span-2"><input className="input" value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} placeholder="Número de transferencia, cheque, etc." /></Field>
        </div>
        {formError && <div className="notice notice-danger mt-3 text-[11.5px]">{formError}</div>}
      </Modal>
    </div>
  );
}

function PaymentsTab({ canCreate, canUpdate }: { canCreate: boolean; canUpdate: boolean }) {
  const toast = useToast();
  const confirm = useConfirm();
  const { data: masters } = useFetch<Masters>('/masters');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search, 300);
  const { data, loading, error, reload } = useFetch<Row[]>(`/finance/payments${qs({ from, to, search: debounced })}`);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({ beneficiary: '', concept: '', date: todayInput(), amount: '', method: 'TRANSFER', bankAccountId: '', debitAccountId: '', reference: '' });

  const openModal = () => {
    setForm({ beneficiary: '', concept: '', date: todayInput(), amount: '', method: 'TRANSFER', bankAccountId: masters?.bankAccounts?.[0]?.id ?? '', debitAccountId: '', reference: '' });
    setFormError(''); setOpen(true);
  };

  const save = async () => {
    setFormError('');
    if (!form.beneficiary.trim() || !form.concept.trim() || !form.bankAccountId || !form.debitAccountId || num(form.amount) <= 0) {
      setFormError('Complete beneficiario, concepto, cuenta bancaria, cuenta de cargo e importe.');
      return;
    }
    setBusy(true);
    try {
      await api.post('/finance/payments', { ...form, amount: num(form.amount) });
      toast.success('Pago registrado y contabilizado.');
      setOpen(false); reload();
    } catch (err) { setFormError(err instanceof Error ? err.message : 'No fue posible registrar el pago.'); }
    finally { setBusy(false); }
  };

  const act = async (row: Row, action: 'reconcile' | 'void') => {
    if (action === 'void') {
      const ok = await confirm({ title: 'Anular pago', message: `El pago ${row.number} será anulado y se revertirá el asiento contable.`, confirmLabel: 'Anular pago', tone: 'danger' });
      if (!ok) return;
    }
    try {
      await api.post(`/finance/payments/${row.id}/${action}`);
      toast.success(action === 'reconcile' ? 'Conciliación actualizada.' : 'Pago anulado.');
      reload();
    } catch (err) { toast.error(err instanceof Error ? err.message : 'No fue posible completar la operación.'); }
  };

  return (
    <div className="space-y-3">
      <Card>
        <div className="flex flex-wrap items-end gap-2 p-3">
          <SearchInput value={search} onChange={setSearch} placeholder="Buscar beneficiario, concepto o número…" className="min-w-[220px] flex-1" />
          <input type="date" className="input w-auto" value={from} onChange={(e) => setFrom(e.target.value)} title="Desde" />
          <input type="date" className="input w-auto" value={to} onChange={(e) => setTo(e.target.value)} title="Hasta" />
          {canCreate && <button type="button" className="btn btn-primary" onClick={openModal}><Plus size={14} /> Registrar pago</button>}
        </div>
        {loading ? <LoadingBlock rows={7} /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState message="No hay pagos registrados." /> : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Pago</th><th>Fecha</th><th>Beneficiario</th><th>Concepto</th><th>Cuenta</th><th>Cuenta de cargo</th><th>Estado</th><th className="text-right">Importe</th><th className="text-right">Acciones</th></tr></thead>
              <tbody>
                {data.map((row) => (
                  <tr key={row.id}>
                    <td className="code">{row.number}</td>
                    <td className="whitespace-nowrap">{fmtDate(row.date)}</td>
                    <td className="font-medium">{row.beneficiary}</td>
                    <td className="max-w-[220px] truncate">{row.concept}</td>
                    <td className="text-[11px]">{row.bankAccount?.name}</td>
                    <td className="text-[11px]">{row.debitAccount ? `${row.debitAccount.code} · ${row.debitAccount.name}` : '—'}</td>
                    <td><div className="flex flex-col gap-1"><StatusBadge status={row.status} />{row.reconciled && <span className="badge badge-green">Conciliado</span>}</div></td>
                    <td className="num font-semibold">{fmtMoney(row.amount)}</td>
                    <td>
                      <div className="flex justify-end gap-1">
                        {canUpdate && row.status === 'ISSUED' && <button type="button" className="btn btn-ghost btn-sm" onClick={() => act(row, 'reconcile')} title="Conciliar / desconciliar"><RefreshCw size={12} /></button>}
                        {canUpdate && row.status === 'ISSUED' && !row.reconciled && <button type="button" className="btn btn-danger btn-sm" onClick={() => act(row, 'void')}>Anular</button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={open} title="Registrar pago" subtitle="El pago debita la cuenta de gasto o pasivo seleccionada y acredita banco o caja." onClose={() => setOpen(false)} footer={<><button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>Cancelar</button><button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Registrando…' : 'Registrar pago'}</button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Beneficiario" required><input className="input" value={form.beneficiary} onChange={(e) => setForm({ ...form, beneficiary: e.target.value })} /></Field>
          <Field label="Fecha" required><input type="date" className="input" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
          <Field label="Concepto" required className="sm:col-span-2"><input className="input" value={form.concept} onChange={(e) => setForm({ ...form, concept: e.target.value })} /></Field>
          <Field label="Importe" required><input type="number" step="0.01" className="input" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
          <Field label="Método" required><select className="select" value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>{METHODS.map((method) => <option key={method} value={method}>{method === 'TRANSFER' ? 'Transferencia' : method === 'CASH' ? 'Efectivo' : method === 'CHECK' ? 'Cheque' : 'Tarjeta'}</option>)}</select></Field>
          <Field label="Cuenta de banco o caja" required><select className="select" value={form.bankAccountId} onChange={(e) => setForm({ ...form, bankAccountId: e.target.value })}><option value="">Seleccione…</option>{(masters?.bankAccounts ?? []).filter((b) => b.active).map((bank) => <option key={bank.id} value={bank.id}>{bank.name} · {fmtMoney(bank.currentBalance)}</option>)}</select></Field>
          <Field label="Cuenta de cargo" required><select className="select" value={form.debitAccountId} onChange={(e) => setForm({ ...form, debitAccountId: e.target.value })}><option value="">Seleccione…</option>{(masters?.accounts ?? []).filter((a) => a.isPostable && ['EXPENSE', 'COST', 'LIABILITY', 'ASSET'].includes(a.type)).map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}</select></Field>
          <Field label="Referencia" className="sm:col-span-2"><input className="input" value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} /></Field>
        </div>
        {formError && <div className="notice notice-danger mt-3 text-[11.5px]">{formError}</div>}
      </Modal>
    </div>
  );
}

function ReconciliationTab({ canUpdate }: { canUpdate: boolean }) {
  const toast = useToast();
  const { data: masters } = useFetch<Masters>('/masters');
  const [bankAccountId, setBankAccountId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [statement, setStatement] = useState('');
  const { data, loading, error, reload } = useFetch<Row>(bankAccountId ? `/finance/reconciliation${qs({ bankAccountId, from, to, statementBalance: statement })}` : null);

  const act = async (transaction: Row) => {
    try {
      const segment = transaction.kind === 'RECEIPT' ? 'receipts' : 'payments';
      await api.post(`/finance/${segment}/${transaction.id}/reconcile`);
      toast.success('Conciliación actualizada.');
      reload();
    } catch (err) { toast.error(err instanceof Error ? err.message : 'No fue posible conciliar.'); }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Conciliación bancaria" subtitle="Compare el saldo contable con el extracto bancario y marque las partidas conciliadas." />
        <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-5">
          <Field label="Cuenta bancaria" required className="xl:col-span-2"><select className="select" value={bankAccountId} onChange={(e) => setBankAccountId(e.target.value)}><option value="">Seleccione una cuenta…</option>{(masters?.bankAccounts ?? []).map((bank) => <option key={bank.id} value={bank.id}>{bank.code} · {bank.name}</option>)}</select></Field>
          <Field label="Desde"><input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="Hasta"><input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
          <Field label="Saldo según extracto" hint="Opcional"><input type="number" step="0.01" className="input" value={statement} onChange={(e) => setStatement(e.target.value)} /></Field>
        </div>
      </Card>

      {!bankAccountId ? <Card><EmptyState title="Seleccione una cuenta" message="Elija una cuenta bancaria para iniciar la conciliación." /></Card> : loading ? <Card><LoadingBlock /></Card> : error ? <Card><ErrorBox message={error} onRetry={reload} /></Card> : data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: 'Saldo en libros', value: fmtMoney(data.bookBalance), tone: 'text-slate-900' },
              { label: 'Saldo extracto', value: data.statementBalance === null ? 'No indicado' : fmtMoney(data.statementBalance), tone: 'text-slate-900' },
              { label: 'Diferencia', value: data.difference === null ? '—' : fmtMoney(data.difference), tone: num(data.difference) === 0 ? 'text-emerald-700' : 'text-amber-700' },
              { label: 'Partidas pendientes', value: fmtMoney(num(data.unreconciledReceipts) + num(data.unreconciledPayments)), tone: 'text-amber-700' },
            ].map((item) => <Card key={item.label} className="p-3.5"><p className="section-title">{item.label}</p><p className={`mt-1 text-[16px] font-bold tracking-tight ${item.tone}`}>{item.value}</p></Card>)}
          </div>
          <Card>
            <CardHeader title={data.bankAccount.name} subtitle={`Extracto del ${fmtDate(data.from)} al ${fmtDate(data.to)} · ${data.transactions.length} partidas`} actions={<button type="button" className="btn btn-secondary btn-sm" onClick={reload}><RefreshCw size={12} /> Actualizar</button>} />
            {!data.transactions.length ? <EmptyState message="No hay movimientos en el período." /> : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>Fecha</th><th>Tipo</th><th>Documento</th><th>Descripción</th><th className="text-right">Importe</th><th>Conciliación</th><th className="text-right">Acción</th></tr></thead>
                  <tbody>
                    {data.transactions.map((transaction: Row) => (
                      <tr key={transaction.id}>
                        <td className="whitespace-nowrap">{fmtDate(transaction.date)}</td>
                        <td><span className={`badge ${transaction.kind === 'RECEIPT' ? 'badge-green' : 'badge-red'}`}>{transaction.kind === 'RECEIPT' ? 'Cobro' : 'Pago'}</span></td>
                        <td className="code">{transaction.number}</td>
                        <td>{transaction.description}</td>
                        <td className={`num font-semibold ${transaction.amount >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>{fmtMoney(transaction.amount)}</td>
                        <td>{transaction.reconciled ? <span className="badge badge-green">Conciliado</span> : <span className="badge badge-amber">Pendiente</span>}</td>
                        <td className="text-right">{canUpdate && <button type="button" className="btn btn-secondary btn-sm" onClick={() => act(transaction)}>{transaction.reconciled ? 'Desconciliar' : 'Conciliar'}</button>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      ) : null}
    </div>
  );
}

function LoansTab({ canCreate }: { canCreate: boolean }) {
  const toast = useToast();
  const { data: masters } = useFetch<Masters>('/masters');
  const { data, loading, error, reload } = useFetch<Row[]>('/finance/loans');
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({ lender: '', principal: '', annualRate: '', termMonths: '12', startDate: todayInput(), bankAccountId: '', notes: '' });

  const openModal = () => {
    setForm({ lender: '', principal: '', annualRate: '', termMonths: '12', startDate: todayInput(), bankAccountId: masters?.bankAccounts?.[0]?.id ?? '', notes: '' });
    setFormError(''); setOpen(true);
  };

  const save = async () => {
    setFormError('');
    if (!form.lender.trim() || num(form.principal) <= 0 || !form.bankAccountId) { setFormError('Complete entidad, principal y cuenta de abono.'); return; }
    setBusy(true);
    try {
      await api.post('/finance/loans', { ...form, principal: num(form.principal), annualRate: num(form.annualRate), termMonths: num(form.termMonths) });
      toast.success('Crédito registrado y desembolsado.');
      setOpen(false); reload();
    } catch (err) { setFormError(err instanceof Error ? err.message : 'No fue posible registrar el crédito.'); }
    finally { setBusy(false); }
  };

  const pay = async (loan: Row, installment: Row) => {
    try {
      await api.post(`/finance/loans/${loan.id}/installments/${installment.id}/pay`);
      toast.success('Cuota pagada y contabilizada.');
      const refreshed = await api.get<Row[]>('/finance/loans');
      const match = refreshed.find((row) => row.id === loan.id) ?? null;
      setDetail(match);
      reload();
    } catch (err) { toast.error(err instanceof Error ? err.message : 'No fue posible pagar la cuota.'); }
  };

  return (
    <div className="space-y-3">
      <Card>
        <CardHeader title="Créditos bancarios" subtitle="Desembolsos, planes de amortización y pago de cuotas." actions={canCreate ? <button type="button" className="btn btn-primary btn-sm" onClick={openModal}><Plus size={13} /> Nuevo crédito</button> : undefined} />
        {loading ? <LoadingBlock /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState message="No hay créditos registrados." /> : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Código</th><th>Entidad</th><th>Principal</th><th>Tasa anual</th><th>Plazo</th><th>Cuenta de abono</th><th>Estado</th><th className="text-right">Cuotas pagadas</th><th className="text-right">Acciones</th></tr></thead>
              <tbody>
                {data.map((row: Row) => {
                  const paid = (row.installments ?? []).filter((i: Row) => i.paid).length;
                  return (
                    <tr key={row.id}>
                      <td className="code">{row.code}</td>
                      <td className="font-medium">{row.lender}</td>
                      <td className="num">{fmtMoney(row.principal)}</td>
                      <td className="num">{num(row.annualRate).toFixed(2)} %</td>
                      <td>{row.termMonths} meses</td>
                      <td className="text-[11px]">{row.bankAccount?.name}</td>
                      <td><StatusBadge status={row.status} /></td>
                      <td className="num">{paid} / {(row.installments ?? []).length}</td>
                      <td className="text-right"><button type="button" className="btn btn-secondary btn-sm" onClick={() => setDetail(row)}>Ver plan</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={open} title="Nuevo crédito bancario" onClose={() => setOpen(false)} footer={<><button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>Cancelar</button><button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Registrando…' : 'Registrar crédito'}</button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Entidad financiera" required><input className="input" value={form.lender} onChange={(e) => setForm({ ...form, lender: e.target.value })} /></Field>
          <Field label="Fecha de desembolso" required><input type="date" className="input" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></Field>
          <Field label="Principal" required><input type="number" step="0.01" className="input" value={form.principal} onChange={(e) => setForm({ ...form, principal: e.target.value })} /></Field>
          <Field label="Tasa anual (%)" required><input type="number" step="0.01" className="input" value={form.annualRate} onChange={(e) => setForm({ ...form, annualRate: e.target.value })} /></Field>
          <Field label="Plazo (meses)" required><input type="number" className="input" value={form.termMonths} onChange={(e) => setForm({ ...form, termMonths: e.target.value })} /></Field>
          <Field label="Cuenta de abono" required><select className="select" value={form.bankAccountId} onChange={(e) => setForm({ ...form, bankAccountId: e.target.value })}><option value="">Seleccione…</option>{(masters?.bankAccounts ?? []).filter((b) => b.active).map((bank) => <option key={bank.id} value={bank.id}>{bank.name}</option>)}</select></Field>
          <Field label="Notas" className="sm:col-span-2"><input className="input" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
        </div>
        {formError && <div className="notice notice-danger mt-3 text-[11.5px]">{formError}</div>}
      </Modal>

      <Modal open={Boolean(detail)} title={detail ? `Crédito ${detail.code} · ${detail.lender}` : ''} subtitle={detail ? `${fmtMoney(detail.principal)} · ${detail.termMonths} meses · ${num(detail.annualRate).toFixed(2)} % anual` : ''} onClose={() => setDetail(null)} size="lg" footer={<button type="button" className="btn btn-secondary" onClick={() => setDetail(null)}>Cerrar</button>}>
        {detail && (
          <div className="table-wrap rounded-xl border border-slate-200">
            <table className="data-table">
              <thead><tr><th>Cuota</th><th>Vencimiento</th><th className="text-right">Capital</th><th className="text-right">Interés</th><th className="text-right">Total</th><th className="text-right">Saldo</th><th>Estado</th><th className="text-right">Acción</th></tr></thead>
              <tbody>
                {(detail.installments ?? []).map((installment: Row) => (
                  <tr key={installment.id}>
                    <td className="font-semibold">{installment.number}</td>
                    <td>{fmtDate(installment.dueDate)}</td>
                    <td className="num">{fmtMoney(installment.principal)}</td>
                    <td className="num">{fmtMoney(installment.interest)}</td>
                    <td className="num font-semibold">{fmtMoney(installment.total)}</td>
                    <td className="num">{fmtMoney(installment.balance)}</td>
                    <td>{installment.paid ? <span className="badge badge-green">Pagada</span> : <span className="badge badge-amber">Pendiente</span>}</td>
                    <td className="text-right">{canCreate && !installment.paid && <button type="button" className="btn btn-success btn-sm" onClick={() => pay(detail, installment)}><Banknote size={12} /> Pagar</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>
    </div>
  );
}

export default function FinancePage() {
  const { can } = useAuth();
  const [tab, setTab] = useState('accounts');
  return (
    <div>
      <PageHeader
        eyebrow="Módulo financiero"
        title="Finanzas, Caja y Banco"
        subtitle="Control de disponibilidades, cobros, pagos, conciliación bancaria y créditos."
        icon={<Landmark size={19} />}
      />
      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'accounts', label: 'Caja y bancos', icon: <Landmark size={13} /> },
          { id: 'receipts', label: 'Cobros', icon: <Banknote size={13} /> },
          { id: 'payments', label: 'Pagos', icon: <CreditCard size={13} /> },
          { id: 'reconciliation', label: 'Conciliación', icon: <Scale size={13} /> },
          { id: 'loans', label: 'Créditos', icon: <Building size={13} /> },
        ]}
      />
      {tab === 'accounts' && <BankAccountsTab canManage={can('finance.create')} />}
      {tab === 'receipts' && <ReceiptsTab canCreate={can('finance.create')} canUpdate={can('finance.update')} />}
      {tab === 'payments' && <PaymentsTab canCreate={can('finance.create')} canUpdate={can('finance.update')} />}
      {tab === 'reconciliation' && <ReconciliationTab canUpdate={can('finance.update')} />}
      {tab === 'loans' && <LoansTab canCreate={can('finance.create')} />}
    </div>
  );
}
