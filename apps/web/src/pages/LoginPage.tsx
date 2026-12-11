import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookOpenCheck,
  Boxes,
  Building2,
  ChartPie,
  DatabaseBackup,
  Eye,
  EyeOff,
  Factory,
  FileBarChart2,
  Landmark,
  LayoutDashboard,
  LockKeyhole,
  ReceiptText,
  Settings2,
  ShieldCheck,
  Sparkles,
  UserRound,
  UsersRound,
  Zap,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { DEMO_MODE, rawFetch } from '../lib/api';
import { useFetch } from '../lib/hooks';
import { Spinner } from '../components/ui';
import { initials } from '../lib/format';
import { APP_VERSION, APP_YEAR } from '../lib/version';

const MODULES = [
  { label: 'Contabilidad', icon: BookOpenCheck },
  { label: 'Costos', icon: Factory },
  { label: 'Finanzas', icon: Landmark },
  { label: 'Inventarios', icon: Boxes },
  { label: 'Activos Fijos', icon: Building2 },
  { label: 'Facturación', icon: ReceiptText },
  { label: 'Nómina', icon: UsersRound },
  { label: 'Presupuestos', icon: ChartPie },
  { label: 'Energía', icon: Zap },
];

const DEMO_MODULES = [
  { label: 'Panel', icon: LayoutDashboard, any: ['dashboard.view'] },
  { label: 'Contabilidad', icon: BookOpenCheck, any: ['accounting.view'] },
  { label: 'Costos', icon: Factory, any: ['costs.view'] },
  { label: 'Finanzas', icon: Landmark, any: ['finance.view'] },
  { label: 'Inventarios', icon: Boxes, any: ['inventory.view'] },
  { label: 'Activos Fijos', icon: Building2, any: ['assets.view'] },
  { label: 'Facturación', icon: ReceiptText, any: ['billing.view'] },
  { label: 'Nómina', icon: UsersRound, any: ['payroll.view'] },
  { label: 'Presupuestos', icon: ChartPie, any: ['budgets.view'] },
  { label: 'Energía', icon: Zap, any: ['energy.view'] },
  { label: 'Reportes', icon: FileBarChart2, any: ['reports.view'] },
  { label: 'Configuración', icon: Settings2, any: ['config.view'] },
  { label: 'Seguridad', icon: ShieldCheck, any: ['security.view', 'audit.view'] },
  { label: 'Copias', icon: DatabaseBackup, any: ['backups.create', 'backups.restore'] },
];

const ADMIN_DEMO_PASSWORD = 'Admin27*';
const STAFF_DEMO_PASSWORD = 'Sihgem27*';

interface DemoUser {
  username: string;
  fullName: string;
  role: { code: string; name: string; department: string | null };
  permissions: string[];
}

const demoPassword = (demo: DemoUser) =>
  demo.role.code === 'ADMIN' ? ADMIN_DEMO_PASSWORD : STAFF_DEMO_PASSWORD;

const canUse = (demo: DemoUser, module: (typeof DEMO_MODULES)[number]) =>
  demo.role.code === 'ADMIN' || module.any.some((perm) => demo.permissions.includes(perm));

export default function LoginPage() {
  const { user, login, firstAccess } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'login' | 'first'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [carnet, setCarnet] = useState('');
  const [confirmCarnet, setConfirmCarnet] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [demoUsers, setDemoUsers] = useState<DemoUser[]>([]);
  const [identity, setIdentity] = useState<{ name: string; legalName: string; logoUrl: string | null } | null>(null);
  const { data: trial } = useFetch<{ daysLeft: number; expired: boolean; trialDays: number }>(
    DEMO_MODE ? '/demo/trial' : null,
  );

  useEffect(() => {
    let alive = true;
    rawFetch('/auth/identity')
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (alive && data) setIdentity(data);
      })
      .catch(() => null);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    rawFetch('/auth/demo-users')
      .then((response) => (response.ok ? response.json() : []))
      .then((data: DemoUser[]) => {
        if (alive) setDemoUsers(Array.isArray(data) ? data : []);
      })
      .catch(() => null);
    return () => {
      alive = false;
    };
  }, []);

  if (user) return <Navigate to="/" replace />;

  const demoLogin = async (demo: DemoUser) => {
    setError('');
    const password = demoPassword(demo);
    setUsername(demo.username);
    setPassword(password);
    setBusy(true);
    try {
      await login(demo.username, password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible iniciar sesión.');
    } finally {
      setBusy(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!username.trim() || !password) {
      setError('Ingrese su usuario y contraseña.');
      return;
    }
    setBusy(true);
    try {
      await login(username.trim(), password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible iniciar sesión.');
    } finally {
      setBusy(false);
    }
  };

  const submitFirstAccess = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!carnet.trim() || !confirmCarnet.trim()) {
      setError('Ingrese y confirme su carnet de identidad.');
      return;
    }
    if (carnet.trim() !== confirmCarnet.trim()) {
      setError('Los dos carnets ingresados no coinciden.');
      return;
    }
    setBusy(true);
    try {
      await firstAccess(carnet.trim(), confirmCarnet.trim());
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible verificar el carnet.');
    } finally {
      setBusy(false);
    }
  };

  const switchMode = (next: 'login' | 'first') => {
    setMode(next);
    setError('');
  };

  return (
    <div className="flex min-h-screen bg-white">
      {/* Panel institucional */}
      <div className="relative hidden w-[54%] flex-col overflow-hidden bg-gradient-to-br from-blue-950 via-blue-800 to-blue-600 px-10 py-9 text-white lg:flex xl:px-14">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full border border-white/10" />
        <div className="pointer-events-none absolute -right-10 top-10 h-64 w-64 rounded-full border border-white/10" />
        <div className="pointer-events-none absolute -bottom-32 -left-24 h-[420px] w-[420px] rounded-full bg-blue-500/20 blur-3xl" />
        <div className="relative flex items-center gap-3">
          {identity?.logoUrl ? (
            <img src={identity.logoUrl} alt={identity.name} className="h-11 w-11 rounded-2xl bg-white object-contain p-1 shadow-xl shadow-blue-950/30" />
          ) : (
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white text-[19px] font-black text-blue-800 shadow-xl shadow-blue-950/30">
              S
            </div>
          )}
          <div>
            <p className="text-[19px] font-black leading-6 tracking-tight">SiHGEM</p>
            <p className="text-[9.5px] uppercase tracking-[0.19em] text-blue-200">
              Gestión Empresarial Mixta
            </p>
          </div>
        </div>

        <div className="relative my-auto max-w-[560px] py-10">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[10.5px] font-semibold text-blue-100 backdrop-blur">
            <Sparkles size={12} /> Plataforma integral de administración
          </span>
          <h1 className="mt-5 text-[34px] font-bold leading-[1.15] tracking-tight xl:text-[40px]">
            Una sola plataforma,
            <br />
            <span className="text-blue-300">toda su gestión empresarial.</span>
          </h1>
          <p className="mt-4 max-w-[480px] text-[13px] leading-6 text-blue-100/85">
            Contabilidad, finanzas, inventarios, facturación, nómina, presupuestos y energía operando sobre un
            núcleo contable único, con asientos automáticos y control de extremo a extremo.
          </p>

          <div className="mt-8 grid max-w-[480px] grid-cols-3 gap-2">
            {MODULES.map((module) => {
              const Icon = module.icon;
              return (
                <div
                  key={module.label}
                  className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.07] px-2.5 py-2 backdrop-blur-sm transition hover:bg-white/[0.12]"
                >
                  <Icon size={15} className="shrink-0 text-blue-300" />
                  <span className="truncate text-[10.5px] font-medium text-blue-50">{module.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="relative flex items-center justify-between border-t border-white/10 pt-4 text-[10.5px] text-blue-200/70">
          <span>Desarrollado por Yesterman Duboys Charón</span>
          <span>Año {APP_YEAR} · Versión {APP_VERSION}</span>
        </div>
        {trial && !trial.expired && (
          <p className="relative mt-2 text-[10px] text-blue-200/50">
            Demostración pública · {trial.daysLeft} de {trial.trialDays} días de prueba restantes
          </p>
        )}
      </div>

      {/* Formulario */}
      <div className="flex flex-1 flex-col items-center bg-[#f7f8fa] px-4 py-8 sm:px-8">
        <div className="my-auto w-full max-w-[760px] animate-slideUp">
          <div className="mx-auto w-full max-w-[400px]">
          <div className="mb-7 flex items-center gap-2.5 lg:hidden">
            {identity?.logoUrl ? (
              <img src={identity.logoUrl} alt={identity.name} className="h-10 w-10 rounded-xl bg-white object-contain p-1 shadow" />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-700 text-[17px] font-black text-white">S</div>
            )}
            <div>
              <p className="text-[17px] font-bold leading-5 text-slate-900">SiHGEM</p>
              <p className="text-[9px] uppercase tracking-widest text-slate-400">Gestión Empresarial Mixta</p>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card sm:p-7">
            <div className="mb-5">
              <h2 className="text-[22px] font-semibold tracking-tight text-slate-900">
                {mode === 'login' ? 'Iniciar sesión' : 'Primer acceso'}
              </h2>
              <p className="mt-1 text-[12px] leading-5 text-slate-500">
                {mode === 'login'
                  ? 'Acceda con las credenciales asignadas a su departamento.'
                  : 'Verifique su carnet de identidad tal como aparece en Nómina.'}
              </p>
            </div>

            <div className="mb-4 grid grid-cols-2 rounded-lg bg-slate-100 p-1 text-[11.5px] font-semibold">
              <button
                type="button"
                className={`rounded-md px-2 py-1.5 transition ${mode === 'login' ? 'bg-white text-blue-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                onClick={() => switchMode('login')}
              >
                Iniciar sesión
              </button>
              <button
                type="button"
                className={`rounded-md px-2 py-1.5 transition ${mode === 'first' ? 'bg-white text-blue-800 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                onClick={() => switchMode('first')}
              >
                Primer acceso
              </button>
            </div>

            {mode === 'login' ? (
              <form className="space-y-4" onSubmit={submit}>
                <div>
                  <label className="label" htmlFor="username">
                    Usuario
                  </label>
                  <div className="relative">
                    <UserRound size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      id="username"
                      className="input h-[42px] pl-9"
                      value={username}
                      onChange={(event) => setUsername(event.target.value)}
                      placeholder="Nombre de usuario"
                      autoComplete="username"
                      autoFocus
                    />
                  </div>
                </div>

                <div>
                  <label className="label" htmlFor="password">
                    Contraseña
                  </label>
                  <div className="relative">
                    <LockKeyhole size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      className="input h-[42px] pl-9 pr-10"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="Contraseña"
                      autoComplete="current-password"
                    />
                    <button
                      type="button"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600"
                      onClick={() => setShowPassword((value) => !value)}
                      aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    >
                      {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>

                {error && (
                  <div className="notice notice-danger py-2.5 text-[11.5px]" role="alert">
                    {error}
                  </div>
                )}

                <button type="submit" className="btn btn-primary h-[42px] w-full text-[12.5px]" disabled={busy}>
                  {busy ? (
                    <Spinner label="Verificando credenciales…" />
                  ) : (
                    <>
                      Entrar al sistema <ArrowRight size={15} />
                    </>
                  )}
                </button>
              </form>
            ) : (
              <form className="space-y-4" onSubmit={submitFirstAccess}>
                <div>
                  <label className="label" htmlFor="carnet">
                    Carnet de identidad
                  </label>
                  <div className="relative">
                    <UserRound size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      id="carnet"
                      className="input h-[42px] pl-9"
                      value={carnet}
                      onChange={(event) => setCarnet(event.target.value)}
                      placeholder="Número de carnet registrado en Nómina"
                      autoComplete="off"
                      autoFocus
                    />
                  </div>
                </div>

                <div>
                  <label className="label" htmlFor="confirm-carnet">
                    Confirme su carnet
                  </label>
                  <div className="relative">
                    <LockKeyhole size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      id="confirm-carnet"
                      className="input h-[42px] pl-9"
                      value={confirmCarnet}
                      onChange={(event) => setConfirmCarnet(event.target.value)}
                      placeholder="Repita el número de carnet"
                      autoComplete="off"
                    />
                  </div>
                </div>

                <div className="notice notice-info text-[10.5px] leading-4">
                  <ShieldCheck size={15} className="mt-0.5 shrink-0" />
                  <span>
                    Mientras su cuenta esté pendiente de activación, el sistema se mostrará en blanco y negro y
                    en modo de solo lectura. Podrá crear su usuario y contraseña desde «Cambiar contraseña».
                  </span>
                </div>

                {error && (
                  <div className="notice notice-danger py-2.5 text-[11.5px]" role="alert">
                    {error}
                  </div>
                )}

                <button type="submit" className="btn btn-primary h-[42px] w-full text-[12.5px]" disabled={busy}>
                  {busy ? (
                    <Spinner label="Verificando carnet…" />
                  ) : (
                    <>
                      Verificar carnet e ingresar <ArrowRight size={15} />
                    </>
                  )}
                </button>
              </form>
            )}

            <div className="mt-6 rounded-xl border border-blue-100 bg-blue-50/70 px-3.5 py-3">
              <p className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wide text-blue-700">
                <ShieldCheck size={13} /> Acceso de demostración
              </p>
              <div className="mt-1.5 flex items-center justify-between gap-2 text-[11.5px]">
                <span className="text-blue-900/80">Administrador</span>
                <code className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-blue-800">Admin27*</code>
              </div>
              <p className="mt-1.5 text-[10px] leading-4 text-blue-800/60">
                Los usuarios de área (contador, finanzas, inventario, facturacion, rrhh, presupuesto, energia,
                auditor) utilizan la clave Sihgem27*.
              </p>
            </div>
          </div>
          </div>

          <div className="mt-5 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card sm:p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <p className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wide text-slate-500">
                <Sparkles size={13} className="text-blue-600" /> Acceso de demostración por rol
              </p>
              <p className="text-[9.5px] text-slate-400">
                Clic para entrar · <span className="font-semibold text-slate-500">gris</span> = sin permiso ·
                claves Admin27* / Sihgem27*
              </p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {demoUsers.map((demo) => (
                <button
                  key={demo.username}
                  type="button"
                  disabled={busy}
                  onClick={() => demoLogin(demo)}
                  title={`Entrar como ${demo.fullName} · ${demo.username} / ${demoPassword(demo)}`}
                  className="group rounded-xl border border-slate-200 bg-white p-2.5 text-left transition hover:border-blue-300 hover:bg-blue-50/40 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-blue-800 text-[8.5px] font-bold text-white">
                      {initials(demo.fullName)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] font-semibold text-slate-800">{demo.role.name}</p>
                      <p className="truncate text-[9px] text-slate-400">
                        @{demo.username} · {demo.role.department ?? 'General'}
                      </p>
                    </div>
                    <ArrowRight size={12} className="shrink-0 text-slate-300 transition group-hover:text-blue-600" />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {DEMO_MODULES.map((module) => {
                      const Icon = module.icon;
                      const allowed = canUse(demo, module);
                      return (
                        <span
                          key={module.label}
                          title={`${module.label}: ${allowed ? 'con acceso' : 'sin permiso'}`}
                          className={`flex h-[18px] w-[18px] items-center justify-center rounded border ${
                            allowed
                              ? 'border-blue-200 bg-blue-50 text-blue-700'
                              : 'border-slate-200 bg-slate-50 text-slate-300'
                          }`}
                        >
                          <Icon size={10.5} />
                        </span>
                      );
                    })}
                  </div>
                </button>
              ))}
              {!demoUsers.length && (
                <p className="col-span-full py-2 text-center text-[10.5px] text-slate-400">
                  Cargando usuarios de demostración…
                </p>
              )}
            </div>
          </div>

          <p className="mt-5 text-center text-[10.5px] text-slate-400">
            SiHGEM · Sistema Integral Híbrido de Gestión Empresarial Mixta
          </p>
        </div>
      </div>
    </div>
  );
}
