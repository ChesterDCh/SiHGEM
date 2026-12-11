import { Clock3, ShieldAlert } from 'lucide-react';
import { DEMO_MODE } from '../lib/api';
import { useFetch } from '../lib/hooks';

interface TrialInfo {
  demo: boolean;
  trialDays: number;
  startedAt: string;
  expiresAt: string;
  daysLeft: number;
  expired: boolean;
}

/**
 * Control del período de prueba de la demostración pública.
 *
 * Durante 45 días la demo funciona normalmente. Al vencer se muestra una
 * pantalla que pide el paquete de instalación de SiHGEM en lugar del login.
 * Solo aplica cuando VITE_DEMO_MODE=true; una instalación real no tiene límite.
 */
export default function TrialGate({ children }: { children: React.ReactNode }) {
  const { data, loading } = useFetch<TrialInfo>(DEMO_MODE ? '/demo/trial' : null);

  if (!DEMO_MODE) return <>{children}</>;

  if (!data && loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-canvas text-slate-500">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-700 text-lg font-black text-white shadow-lg">
          S
        </div>
        <p className="flex items-center gap-2 text-[12px] font-medium">
          <Clock3 size={14} className="animate-pulse" /> Comprobando período de prueba…
        </p>
      </div>
    );
  }

  if (data?.expired) {
    const expires = new Date(data.expiresAt).toLocaleDateString('es-ES', { day: '2-digit', month: 'long', year: 'numeric' });
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10">
        <div className="w-full max-w-[480px] rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
            <ShieldAlert size={26} />
          </div>
          <h1 className="text-[19px] font-bold tracking-tight text-slate-900">Período de prueba finalizado</h1>
          <p className="mt-2 text-[12.5px] leading-6 text-slate-500">
            Los <strong>{data.trialDays} días</strong> de prueba de la demostración pública terminaron el{' '}
            <strong>{expires}</strong>.
          </p>
          <p className="mt-3 text-[12.5px] leading-6 text-slate-500">
            Solicite el <strong>paquete de instalación de SiHGEM</strong> para continuar usando la plataforma en
            su propio servidor (MySQL/MariaDB, XAMPP o PostgreSQL).
          </p>
          <div className="mt-5 rounded-xl bg-slate-50 px-4 py-3 text-[11px] leading-5 text-slate-400">
            Los datos de la demostración permanecen guardados en este navegador.
          </div>
          <div className="mt-5 flex items-center justify-center gap-2 text-[10.5px] font-bold uppercase tracking-[0.14em] text-slate-300">
            SiHGEM · Gestión Empresarial Mixta
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
