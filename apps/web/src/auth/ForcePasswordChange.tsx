import { useState } from 'react';
import { KeyRound, LogOut, ShieldAlert } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from './AuthContext';

/**
 * Cambio obligatorio de contraseña.
 *
 * Se muestra justo después del inicio de sesión cuando el usuario fue creado
 * por el instalador (o su contraseña fue restablecida) y todavía usa la clave
 * inicial. No permite entrar al sistema hasta cambiarla.
 */
export default function ForcePasswordChange() {
  const { user, refresh, logout } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!current) {
      setError('Indique su contraseña actual.');
      return;
    }
    if (next.length < 8) {
      setError('La nueva contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (next !== repeat) {
      setError('La confirmación no coincide con la nueva contraseña.');
      return;
    }
    if (next === current) {
      setError('La nueva contraseña debe ser distinta de la actual.');
      return;
    }
    setBusy(true);
    try {
      await api.post('/auth/change-password', { currentPassword: current, newPassword: next });
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible cambiar la contraseña.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-[440px]">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-700 text-[19px] font-black text-white shadow-lg shadow-blue-900/20">
            S
          </div>
          <div>
            <p className="text-[15px] font-bold tracking-tight text-slate-900">SiHGEM</p>
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">
              Gestión Empresarial Mixta
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-1 flex items-center gap-2 text-amber-600">
            <ShieldAlert size={17} />
            <h1 className="text-[16px] font-bold tracking-tight text-slate-900">Cambio de contraseña obligatorio</h1>
          </div>
          <p className="mb-5 text-[12px] leading-5 text-slate-500">
            Hola {user?.fullName ?? ''}. Por seguridad debe reemplazar la contraseña inicial antes de
            continuar. Después verá un recorrido guiado por los módulos del sistema.
          </p>

          <form className="space-y-3" onSubmit={submit}>
            <label className="block">
              <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-wide text-slate-400">Contraseña actual</span>
              <input type="password" className="input" value={current} autoComplete="current-password" onChange={(event) => setCurrent(event.target.value)} autoFocus />
            </label>
            <label className="block">
              <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-wide text-slate-400">Nueva contraseña</span>
              <input type="password" className="input" value={next} autoComplete="new-password" onChange={(event) => setNext(event.target.value)} />
              <span className="mt-1 block text-[10px] text-slate-400">Mínimo 8 caracteres. Use letras, números y símbolos.</span>
            </label>
            <label className="block">
              <span className="mb-1 block text-[10.5px] font-bold uppercase tracking-wide text-slate-400">Confirmar nueva contraseña</span>
              <input type="password" className="input" value={repeat} autoComplete="new-password" onChange={(event) => setRepeat(event.target.value)} />
            </label>

            {error && <div className="notice notice-danger text-[11.5px]">{error}</div>}

            <button type="submit" className="btn btn-primary w-full" disabled={busy}>
              <KeyRound size={14} /> {busy ? 'Guardando…' : 'Cambiar contraseña y continuar'}
            </button>
          </form>
        </div>

        <button type="button" className="mt-4 flex items-center gap-1.5 text-[11px] font-medium text-slate-400 hover:text-slate-600" onClick={logout}>
          <LogOut size={12} /> Cerrar sesión
        </button>
      </div>
    </div>
  );
}
