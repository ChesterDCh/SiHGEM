import { useRef, useState } from 'react';
import {
  DatabaseBackup,
  Download,
  FileArchive,
  RefreshCw,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useConfirm } from '../components/Confirm';
import { Card, CardHeader, EmptyState, ErrorBox, Field, LoadingBlock, PageHeader } from '../components/ui';
import { useToast } from '../components/Toast';
import { API_BASE, downloadFile, getToken } from '../lib/api';
import { fmtDate } from '../lib/format';
import { useFetch } from '../lib/hooks';

interface BackupModule {
  key: string;
  label: string;
  file: string;
}

interface StoredBackup {
  name: string;
  size: number;
  createdAt: string;
}

interface RestoreReport {
  source: { user: string; scope: string; module: string; createdAt: string };
  tables: Array<{ table: string; inserted: number; skipped: number; failed: number; error?: string }>;
  totals: { inserted: number; skipped: number; failed: number };
}

const fmtSize = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(2)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

export default function BackupsPage() {
  const { user, can } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const { data: modules } = useFetch<BackupModule[]>('/backups/modules');
  const { data: files, loading, error, reload } = useFetch<StoredBackup[]>('/backups/files');
  const [scope, setScope] = useState('general');
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [report, setReport] = useState<RestoreReport | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const canRestore = can('backups.restore');

  const download = async () => {
    setBusy(true);
    try {
      const stamp = new Date().toISOString().slice(0, 10);
      const module = modules?.find((item) => item.key === scope);
      const suffix = scope === 'general' ? '' : `_${module?.file ?? scope}`;
      await downloadFile(
        `/backups/export?scope=${encodeURIComponent(scope)}`,
        `SiHGEM_Backup_${user?.username ?? 'Usuario'}_${stamp}${suffix}.zip`,
      );
      toast.success('Copia de seguridad descargada.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No fue posible generar la copia.');
    } finally {
      setBusy(false);
    }
  };

  const downloadStored = async (file: StoredBackup) => {
    try {
      await downloadFile(`/backups/files/${encodeURIComponent(file.name)}`, file.name);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No fue posible descargar la copia.');
    }
  };

  const restore = async () => {
    const file = fileRef.current?.files?.[0];
    if (!file) {
      toast.error('Seleccione un archivo ZIP de respaldo.');
      return;
    }
    const ok = await confirm({
      title: 'Restaurar copia de seguridad',
      message: `Se leerá ${file.name} y se insertarán los registros que no existan. Los registros existentes no se sobrescriben.`,
      confirmLabel: 'Restaurar',
    });
    if (!ok) return;
    setRestoring(true);
    setReport(null);
    try {
      const response = await fetch(`${API_BASE}/backups/restore`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${getToken() ?? ''}`,
          'Content-Type': 'application/zip',
        },
        body: file,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.message ?? 'No fue posible restaurar la copia.');
      setReport(data as RestoreReport);
      toast.success('Copia restaurada.');
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No fue posible restaurar la copia.');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Sistema"
        title="Copias de Seguridad"
        subtitle="Respaldo y restauración en XML comprimido ZIP, disponible para todos los usuarios."
        icon={<DatabaseBackup size={19} />}
      />

      <div className="mb-4 notice notice-info text-[11.5px]">
        <ShieldAlert size={16} className="mt-0.5 shrink-0" />
        <div className="leading-5">
          <p className="font-semibold">Respaldos automáticos activos</p>
          <p>
            Cada mes se genera una copia por módulo y una copia general al año. Los archivos se nombran
            <code className="mx-1 rounded bg-white/70 px-1 font-mono text-[10.5px]">SiHGEM_Backup_Usuario_AAAA-MM-DD.zip</code>
            y quedan almacenados en el servidor para su descarga.
          </p>
        </div>
      </div>

      <div className={`grid gap-4 ${canRestore ? 'xl:grid-cols-2' : ''}`}>
        <Card>
          <CardHeader title="Copia manual" subtitle="Descargue un respaldo general o de un módulo específico." />
          <div className="space-y-3 p-4">
            <Field label="Alcance">
              <select className="select" value={scope} onChange={(event) => setScope(event.target.value)}>
                <option value="general">General · todos los módulos</option>
                {(modules ?? []).map((module) => (
                  <option key={module.key} value={module.key}>{module.label}</option>
                ))}
              </select>
            </Field>
            <button type="button" className="btn btn-primary" onClick={download} disabled={busy}>
              <Download size={14} /> {busy ? 'Generando…' : 'Descargar copia (ZIP)'}
            </button>
            <p className="text-[10px] leading-4 text-slate-400">
              El ZIP contiene un XML con las tablas del alcance elegido. La copia general incluye todos los módulos.
            </p>
          </div>
        </Card>

        {canRestore && (
          <Card>
            <CardHeader title="Restaurar copia" subtitle="Importe un ZIP generado por SiHGEM." />
            <div className="space-y-3 p-4">
              <Field label="Archivo de respaldo" hint="Formato .zip con el XML de SiHGEM.">
                <input ref={fileRef} type="file" accept=".zip,application/zip" className="input py-1.5 file:mr-2 file:rounded file:border-0 file:bg-blue-50 file:px-2 file:py-1 file:text-[11px] file:font-semibold file:text-blue-700" />
              </Field>
              <button type="button" className="btn btn-secondary" onClick={restore} disabled={restoring}>
                <Upload size={14} /> {restoring ? 'Restaurando…' : 'Restaurar copia'}
              </button>
              <p className="text-[10px] leading-4 text-slate-400">
                La restauración inserta los registros que no existan; no sobrescribe ni elimina información actual.
              </p>
            </div>
          </Card>
        )}
      </div>

      {report && (
        <Card className="mt-4">
          <CardHeader
            title="Resultado de la restauración"
            subtitle={`Origen: ${report.source.user || 'Sistema'} · ${report.source.scope}${report.source.module ? ` · ${report.source.module}` : ''} · ${report.source.createdAt ? fmtDate(report.source.createdAt) : ''}`}
          />
          <div className="grid gap-3 p-4 sm:grid-cols-3">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-emerald-700">Insertados</p>
              <p className="text-[18px] font-bold text-emerald-800">{report.totals.inserted}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Omitidos (ya existían)</p>
              <p className="text-[18px] font-bold text-slate-700">{report.totals.skipped}</p>
            </div>
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-rose-700">Fallidos</p>
              <p className="text-[18px] font-bold text-rose-800">{report.totals.failed}</p>
            </div>
          </div>
          <div className="table-wrap border-t border-slate-100">
            <table className="data-table">
              <thead><tr><th>Tabla</th><th className="text-right">Insertados</th><th className="text-right">Omitidos</th><th className="text-right">Fallidos</th><th>Detalle</th></tr></thead>
              <tbody>
                {report.tables.map((table) => (
                  <tr key={table.table}>
                    <td className="code">{table.table}</td>
                    <td className="num">{table.inserted}</td>
                    <td className="num">{table.skipped}</td>
                    <td className="num">{table.failed}</td>
                    <td className="max-w-[280px] truncate text-[10.5px] text-slate-400">{table.error ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Card className="mt-4">
        <CardHeader
          title="Copias almacenadas"
          subtitle="Respaldos automáticos y de sistema disponibles en el servidor."
          actions={<button type="button" className="btn btn-secondary btn-sm" onClick={reload}><RefreshCw size={13} /> Actualizar</button>}
        />
        {loading ? <LoadingBlock rows={4} /> : error ? <ErrorBox message={error} onRetry={reload} /> : !files?.length ? (
          <EmptyState message="Aún no hay copias almacenadas. Se generarán automáticamente." />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Archivo</th><th>Generada</th><th className="text-right">Tamaño</th><th className="text-right">Acciones</th></tr></thead>
              <tbody>
                {files.map((file) => (
                  <tr key={file.name}>
                    <td className="code max-w-[360px] truncate"><FileArchive size={12} className="mr-1 inline text-slate-400" />{file.name}</td>
                    <td className="whitespace-nowrap">{fmtDate(file.createdAt)}</td>
                    <td className="num">{fmtSize(file.size)}</td>
                    <td className="text-right">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => downloadStored(file)} title="Descargar"><Download size={12} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
