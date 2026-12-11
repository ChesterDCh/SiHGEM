import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  BookOpenCheck,
  Boxes,
  Building2,
  ChartPie,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  DatabaseBackup,
  ExternalLink,
  Factory,
  FileBarChart2,
  KeyRound,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  ReceiptText,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  UsersRound,
  X,
  Zap,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { API_BASE, api } from '../lib/api';
import { initials } from '../lib/format';
import { useFetch, useLocalStorage } from '../lib/hooks';
import type { AppNotification, Masters } from '../types';
import { Field, Modal, Spinner } from '../components/ui';
import { useToast } from '../components/Toast';

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  perm?: string;
  any?: string[];
  roles?: string[];
  end?: boolean;
  /** Clave del módulo; si la instalación lo deshabilitó no se muestra. */
  module?: string;
}

const NAV_GROUPS: Array<{ section: string; items: NavItem[] }> = [
  {
    section: 'General',
    items: [{ to: '/', label: 'Panel de control', icon: LayoutDashboard, perm: 'dashboard.view', end: true, module: 'dashboard' }],
  },
  {
    section: 'Contabilidad y finanzas',
    items: [
      { to: '/contabilidad', label: 'Contabilidad General', icon: BookOpenCheck, perm: 'accounting.view', module: 'accounting' },
      { to: '/costos', label: 'Costos y Procesos', icon: Factory, perm: 'costs.view', module: 'costs' },
      { to: '/finanzas', label: 'Finanzas, Caja y Banco', icon: Landmark, perm: 'finance.view', module: 'finance' },
      { to: '/presupuestos', label: 'Presupuestos', icon: ChartPie, perm: 'budgets.view', module: 'budgets' },
    ],
  },
  {
    section: 'Operaciones',
    items: [
      { to: '/facturacion', label: 'Facturación', icon: ReceiptText, perm: 'billing.view', module: 'billing' },
      { to: '/inventarios', label: 'Inventarios', icon: Boxes, perm: 'inventory.view', module: 'inventory' },
      { to: '/activos', label: 'Activos Fijos', icon: Building2, perm: 'assets.view', module: 'assets' },
      { to: '/nomina', label: 'Nómina', icon: UsersRound, perm: 'payroll.view', module: 'payroll' },
      { to: '/energia', label: 'Gestión Energética', icon: Zap, perm: 'energy.view', module: 'energy' },
    ],
  },
  {
    section: 'Sistema',
    items: [
      { to: '/reportes', label: 'Reportes y Exportaciones', icon: FileBarChart2, perm: 'reports.view', module: 'reports' },
      { to: '/configuracion', label: 'Configuración', icon: Settings2, perm: 'config.view', module: 'config' },
      { to: '/respaldo', label: 'Copias de Seguridad', icon: DatabaseBackup, any: ['backups.create', 'backups.restore'], module: 'backups' },
      { to: '/seguridad', label: 'Seguridad y Auditoría', icon: ShieldCheck, any: ['security.view', 'audit.view'], roles: ['ADMIN', 'AUDITOR'], module: 'security' },
    ],
  },
];

const timeAgo = (iso: string): string => {
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'ahora';
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `hace ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'ayer';
  if (days < 30) return `hace ${days} días`;
  return new Date(iso).toLocaleDateString('es', { day: '2-digit', month: 'short' });
};

export default function AppShell() {
  const { user, logout, can, canAny, refresh } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const [collapsed, setCollapsed] = useLocalStorage<boolean>('sihgem.sidebar.collapsed', false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenu, setUserMenu] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordForm, setPasswordForm] = useState({ username: '', current: '', next: '', repeat: '' });
  const { data: masters } = useFetch<Masters>('/masters');
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [seenAt, setSeenAt] = useLocalStorage<string>('sihgem.notifications.seenAt', '');
  const { data: notifications, reload: reloadNotifications } = useFetch<AppNotification[]>('/notifications?limit=20');
  const canApprovePayroll = can('payroll.approve');
  const isHrUser = user?.role.code === 'RRHH';
  const { data: pendingAccess, reload: reloadPendingAccess } = useFetch<{
    count: number;
    deletions: number;
    total: number;
  }>(canApprovePayroll || isHrUser ? '/payroll/pending-access' : null);
  const pendingBadgeCount = isHrUser ? (pendingAccess?.deletions ?? 0) : (pendingAccess?.total ?? 0);

  useEffect(() => {
    setMobileOpen(false);
    setUserMenu(false);
    setOpenMenu(null);
    setNotifOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      reloadNotifications();
      reloadPendingAccess();
      void refresh();
    }, 60000);
    return () => window.clearInterval(timer);
  }, [reloadNotifications, reloadPendingAccess, refresh]);

  useEffect(() => {
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refresh]);

  const unread = (notifications ?? []).filter((item) => !seenAt || item.createdAt > seenAt).length;
  const latestNotification = notifications?.[0];
  const toggleNotifications = () => {
    if (!notifOpen) setSeenAt(new Date().toISOString());
    setNotifOpen((value) => !value);
  };

  const entityName = masters?.entity?.name ?? 'Sistema de Gestión Empresarial Mixta';
  const symbol = masters?.entity?.currencySymbol ?? '$';

  const setupCredentials = Boolean(user && !user.credentialsSet);
  const openPasswordModal = () => {
    setPasswordError('');
    setPasswordForm({ username: '', current: '', next: '', repeat: '' });
    setPasswordOpen(true);
  };

  const pendingReasons: string[] = [];
  if (user?.readOnly && user.onboarding) {
    if (!user.onboarding.employeeActive) {
      pendingReasons.push('El administrador debe marcar al trabajador como Activo.');
    }
    if (user.onboarding.contractType !== 'PERMANENT') {
      pendingReasons.push('Recursos Humanos debe establecer el contrato como Permanente.');
    }
    if (!user.onboarding.credentialsSet) {
      pendingReasons.push('Debe crear su usuario y contraseña desde «Cambiar contraseña».');
    }
    if (user.onboarding.pendingDeletion) {
      pendingReasons.push('Existe una solicitud de baja pendiente de confirmación por Recursos Humanos.');
    }
    if (!user.onboarding.roleName) {
      pendingReasons.push('El administrador debe confirmar el rol y los permisos del trabajador.');
    }
  }

  const submitPassword = async () => {
    setPasswordError('');
    if (setupCredentials && !passwordForm.username.trim()) {
      setPasswordError('Indique el nombre de usuario que desea crear.');
      return;
    }
    if (passwordForm.next.length < 8) {
      setPasswordError('La nueva contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (passwordForm.next !== passwordForm.repeat) {
      setPasswordError('La confirmación no coincide con la nueva contraseña.');
      return;
    }
    setPasswordBusy(true);
    try {
      if (setupCredentials) {
        await api.post('/auth/setup-credentials', {
          username: passwordForm.username.trim(),
          password: passwordForm.next,
          confirmPassword: passwordForm.repeat,
        });
        toast.success('Usuario y contraseña creados correctamente.');
      } else {
        await api.post('/auth/change-password', {
          currentPassword: passwordForm.current,
          newPassword: passwordForm.next,
        });
        toast.success('Contraseña actualizada correctamente.');
      }
      await refresh();
      setPasswordOpen(false);
      setPasswordForm({ username: '', current: '', next: '', repeat: '' });
    } catch (error) {
      setPasswordError(error instanceof Error ? error.message : 'No fue posible guardar la contraseña.');
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const enabledModules: string[] | null = Array.isArray(masters?.entity?.enabledModules)
    ? (masters.entity.enabledModules as string[])
    : null;
  const moduleEnabled = (item: NavItem) => !item.module || !enabledModules || enabledModules.includes(item.module);

  const visibleGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(
      (item) =>
        moduleEnabled(item) &&
        (!item.roles || item.roles.includes(user?.role.code ?? '')) &&
        (item.any ? canAny(item.any) : can(item.perm)),
    ),
  })).filter((group) => group.items.length > 0);

  const isItemActive = (item: NavItem) =>
    item.end ? location.pathname === item.to : location.pathname.startsWith(item.to);

  return (
    <div className={`min-h-screen bg-canvas ${user?.readOnly ? 'grayscale' : ''}`}>
      {/* Barra de administración superior */}
      <div className="print-hidden sticky top-0 z-50 flex h-[34px] items-center justify-between bg-ink px-3 text-[11.5px] text-slate-300 sm:px-4">
        <div className="flex min-w-0 items-center gap-1">
          <button
            type="button"
            className="mr-1 rounded p-1 text-slate-300 hover:bg-white/10 hover:text-white md:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Abrir menú"
          >
            <Menu size={16} />
          </button>
          <span className="flex items-center gap-1.5 font-bold tracking-tight text-white">
            <span className="flex h-4.5 w-4.5 items-center justify-center rounded bg-blue-600 text-[9px] text-white">S</span>
            SiHGEM
          </span>
          <span className="mx-1 hidden text-slate-600 sm:inline">|</span>
          <button type="button" className="hidden rounded px-2 py-0.5 hover:bg-white/10 hover:text-white sm:block" onClick={() => navigate('/')}>
            Ir al panel
          </button>
          <a
            href={`${API_BASE}/docs`}
            target="_blank"
            rel="noreferrer"
            className="hidden items-center gap-1 rounded px-2 py-0.5 hover:bg-white/10 hover:text-white sm:flex"
          >
            Documentación API <ExternalLink size={10} />
          </a>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden max-w-[220px] truncate text-slate-400 sm:block">
            {entityName}
          </span>
          <span className="text-slate-600">·</span>
          <span className="text-white">{user?.fullName}</span>
          <button
            type="button"
            className="rounded px-1.5 py-0.5 text-slate-400 hover:bg-white/10 hover:text-white"
            onClick={handleLogout}
            title="Cerrar sesión"
          >
            <LogOut size={13} />
          </button>
        </div>
      </div>

      <div className="flex min-h-[calc(100vh-34px)]">
        {mobileOpen && (
          <button
            type="button"
            className="fixed inset-0 z-40 bg-slate-900/50 md:hidden"
            aria-label="Cerrar menú"
            onClick={() => setMobileOpen(false)}
          />
        )}

        {/* Menú lateral oscuro */}
        <aside
          className={`print-hidden fixed bottom-0 left-0 top-[34px] z-50 flex flex-col bg-ink transition-transform duration-200 md:sticky md:top-[34px] md:h-[calc(100vh-34px)] md:translate-x-0 ${
            mobileOpen ? 'translate-x-0' : '-translate-x-full'
          } ${collapsed ? 'w-[64px]' : 'w-[248px]'}`}
        >
          <div className={`flex h-[66px] items-center border-b border-white/10 ${collapsed ? 'justify-center px-2' : 'gap-2.5 px-4'}`}>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 text-[15px] font-black text-white shadow-lg shadow-blue-900/40">
              S
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <p className="text-[15px] font-bold leading-5 tracking-tight text-white">SiHGEM</p>
                <p className="truncate text-[9.5px] uppercase tracking-wide text-slate-400">Gestión Empresarial Mixta</p>
              </div>
            )}
            <button
              type="button"
              className="ml-auto rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white md:hidden"
              onClick={() => setMobileOpen(false)}
            >
              <X size={17} />
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto overflow-x-hidden px-2 py-3">
            {NAV_GROUPS.map((group) => {
              const items = group.items.filter((item) =>
                moduleEnabled(item) && (item.any ? canAny(item.any) : can(item.perm)),
              );
              if (!items.length) return null;
              return (
                <div key={group.section} className="mb-4">
                  {!collapsed && <p className="section-title mb-1.5 px-2.5">{group.section}</p>}
                  {collapsed && <div className="mx-2 mb-2 border-t border-white/10" />}
                  <div className="space-y-0.5">
                    {items.map((item) => {
                      const Icon = item.icon;
                      const active = item.end
                        ? location.pathname === item.to
                        : location.pathname.startsWith(item.to);
                      return (
                        <NavLink
                          key={item.to + item.label}
                          to={item.to}
                          title={collapsed ? item.label : undefined}
                          className={`relative flex items-center gap-2.5 rounded-lg py-2 text-[12px] font-medium transition-colors ${
                            collapsed ? 'justify-center px-2' : 'px-2.5'
                          } ${active ? 'bg-brand-600 text-white shadow-sm' : 'text-slate-300 hover:bg-white/10 hover:text-white'}`}
                        >
                          <Icon size={16} className="shrink-0" />
                          {!collapsed && <span className="truncate">{item.label}</span>}
                          {item.to === '/nomina' && (canApprovePayroll || isHrUser) && pendingBadgeCount > 0 && (
                            <span
                              title={`${pendingAccess?.count ?? 0} acceso(s) por confirmar · ${pendingAccess?.deletions ?? 0} baja(s) por confirmar`}
                              className={`flex items-center justify-center rounded border border-rose-500 bg-rose-50 font-bold text-rose-600 ${
                                collapsed
                                  ? 'absolute right-1 top-1 h-3 min-w-3 px-0.5 text-[8px]'
                                  : 'ml-auto h-4 min-w-4 px-1 text-[9px]'
                              }`}
                            >
                              {pendingBadgeCount}
                            </span>
                          )}
                        </NavLink>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </nav>

          <div className="border-t border-white/10 p-2">
            <button
              type="button"
              className={`flex w-full items-center gap-2 rounded-lg py-2 text-[11.5px] font-medium text-slate-400 transition hover:bg-white/10 hover:text-white ${
                collapsed ? 'justify-center px-2' : 'px-2.5'
              }`}
              onClick={() => setCollapsed(!collapsed)}
              title={collapsed ? 'Expandir menú' : 'Contraer menú'}
            >
              {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
              {!collapsed && <span>Contraer menú</span>}
            </button>
            {!collapsed && (
              <div className="mt-1 rounded-lg bg-white/[0.04] px-2.5 py-2">
                <p className="truncate text-[10.5px] font-semibold text-slate-300">{user?.fullName}</p>
                <p className="truncate text-[9.5px] text-slate-500">{user?.role.name}</p>
              </div>
            )}
          </div>
        </aside>

        {/* Área principal */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Franja azul de subsistemas */}
          <header className="print-hidden relative z-30 bg-gradient-to-r from-blue-900 via-blue-800 to-blue-700 text-white shadow-md">
            <div className="flex items-center gap-3 px-3 pt-3 sm:px-5">
              <div className="hidden shrink-0 items-baseline gap-2 lg:flex">
                <span className="text-[11px] font-black uppercase tracking-[0.2em] text-blue-200">Menú</span>
                <span className="h-4 w-px bg-white/20" />
                <span className="text-[10.5px] text-blue-200/80">{symbol} · {masters?.entity?.currency ?? 'CUP'}</span>
              </div>
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
                {visibleGroups.map((group) => {
                  const active = group.items.some(isItemActive);
                  const open = openMenu === group.section;
                  return (
                    <div key={group.section} className="relative">
                      <button
                        type="button"
                        className={`subsystem-chip ${active ? 'subsystem-chip-active' : ''}`}
                        onClick={() => setOpenMenu(open ? null : group.section)}
                        aria-expanded={open}
                      >
                        <span>{group.section}</span>
                        <ChevronDown size={13} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
                      </button>
                      {open && (
                        <>
                          <button
                            type="button"
                            className="fixed inset-0 z-10 cursor-default"
                            aria-label="Cerrar menú"
                            onClick={() => setOpenMenu(null)}
                          />
                          <div className="absolute left-0 top-full z-20 mt-1 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 text-slate-700 shadow-pop animate-fadeIn">
                            <p className="px-3 py-1.5 text-[9px] font-bold uppercase tracking-widest text-slate-400">{group.section}</p>
                            {group.items.map((item) => {
                              const Icon = item.icon;
                              return (
                                <NavLink
                                  key={item.to + item.label}
                                  to={item.to}
                                  className={`flex items-center gap-2 px-3 py-2 text-[12px] font-medium transition-colors ${
                                    isItemActive(item) ? 'bg-blue-50 text-blue-700' : 'hover:bg-slate-50'
                                  }`}
                                >
                                  <Icon size={15} className="shrink-0 text-slate-400" />
                                  <span className="truncate">{item.label}</span>
                                </NavLink>
                              );
                            })}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex items-end justify-between gap-3 px-3 pb-2.5 pt-1 sm:px-5">
              <div className="min-w-0">
                <p className="truncate text-[12px] font-semibold text-white">
                  {entityName}
                </p>
                <p className="text-[10px] text-blue-200/75">
                  {user?.role.name} · {user?.department ?? user?.role.department ?? 'General'}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {latestNotification && (
                  <button
                    type="button"
                    className="hidden max-w-[300px] items-center gap-1.5 rounded-lg px-2 py-1 text-[10.5px] text-blue-100/90 transition hover:bg-white/10 hover:text-white xl:flex"
                    onClick={toggleNotifications}
                    title={latestNotification.message}
                  >
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300" />
                    <span className="truncate">{latestNotification.message}</span>
                  </button>
                )}
                <div className="relative">
                  <button
                    type="button"
                    className="relative rounded-lg border border-white/15 bg-white/10 p-1.5 text-blue-100 transition hover:bg-white/20 hover:text-white"
                    title="Notificaciones"
                    onClick={toggleNotifications}
                  >
                    <Bell size={15} />
                    {unread > 0 && (
                      <span className="absolute -right-1 -top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full border border-blue-800 bg-amber-400 px-0.5 text-[8px] font-bold text-blue-950">
                        {unread > 9 ? '9+' : unread}
                      </span>
                    )}
                  </button>
                  {notifOpen && (
                    <>
                      <button type="button" className="fixed inset-0 z-10 cursor-default" aria-label="Cerrar notificaciones" onClick={() => setNotifOpen(false)} />
                      <div className="absolute right-0 z-20 mt-2 w-[330px] overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-700 shadow-pop animate-fadeIn">
                        <div className="flex items-center justify-between border-b border-slate-100 px-3.5 py-2.5">
                          <p className="text-[11.5px] font-bold text-slate-800">Actividad reciente</p>
                          <span className="badge badge-blue">{notifications?.length ?? 0}</span>
                        </div>
                        <div className="max-h-[320px] overflow-y-auto">
                          {(notifications ?? []).length === 0 ? (
                            <p className="px-3.5 py-6 text-center text-[11px] text-slate-400">Sin notificaciones.</p>
                          ) : (
                            notifications!.map((item) => (
                              <div key={item.id} className="flex gap-2.5 border-b border-slate-50 px-3.5 py-2.5 last:border-0 hover:bg-slate-50/70">
                                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-500" />
                                <div className="min-w-0">
                                  <p className="text-[11px] leading-4 text-slate-700">{item.message}</p>
                                  <p className="mt-0.5 text-[9px] text-slate-400">{item.moduleLabel} · {timeAgo(item.createdAt)}</p>
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </div>
                <div className="relative">
                  <button
                    type="button"
                    className="flex items-center gap-2 rounded-lg border border-white/15 bg-white/10 py-1 pl-1 pr-2 text-left transition hover:bg-white/20"
                    onClick={() => setUserMenu((open) => !open)}
                  >
                    <span className="flex h-7 w-7 items-center justify-center rounded-md bg-white text-[11px] font-bold text-blue-800">
                      {initials(user?.fullName)}
                    </span>
                    <span className="hidden max-w-[120px] truncate text-[11px] font-semibold text-white md:block">
                      {user?.fullName}
                    </span>
                  </button>
                  {userMenu && (
                    <>
                      <button type="button" className="fixed inset-0 z-10 cursor-default" aria-label="Cerrar menú" onClick={() => setUserMenu(false)} />
                      <div className="absolute right-0 z-20 mt-2 w-60 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 text-slate-700 shadow-pop animate-fadeIn">
                        <div className="border-b border-slate-100 px-3.5 py-2.5">
                          <p className="truncate text-[12.5px] font-semibold text-slate-800">{user?.fullName}</p>
                          <p className="truncate text-[10.5px] text-slate-400">@{user?.username} · {user?.role.name}</p>
                        </div>
                        <button
                          type="button"
                          className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-[12px] hover:bg-slate-50"
                          onClick={() => {
                            setUserMenu(false);
                            openPasswordModal();
                          }}
                        >
                          <KeyRound size={14} className="text-slate-400" />
                          <span>Cambiar contraseña</span>
                          {!user?.credentialsSet && (
                            <span className="ml-auto badge badge-amber">Pendiente</span>
                          )}
                        </button>
                        <button
                          type="button"
                          className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-[12px] text-rose-600 hover:bg-rose-50"
                          onClick={handleLogout}
                        >
                          <LogOut size={14} /> Cerrar sesión
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </header>

          <main className="flex-1 px-3 py-4 sm:px-5 sm:py-5">
            {user?.readOnly && user.onboarding && (
              <div className="print-hidden mx-auto mb-3 max-w-[1500px] rounded-xl border border-slate-400 bg-white px-4 py-3 shadow-sm">
                <div className="flex flex-wrap items-start gap-3">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white">
                    <ShieldAlert size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12.5px] font-bold text-slate-900">
                      Cuenta pendiente de activación · modo solo lectura
                    </p>
                    <ul className="mt-1 space-y-0.5 text-[11px] leading-4 text-slate-600">
                      {pendingReasons.map((reason) => (
                        <li key={reason}>• {reason}</li>
                      ))}
                      {!pendingReasons.length && (
                        <li>• La habilitación completa del acceso está en proceso.</li>
                      )}
                    </ul>
                  </div>
                  {!user.credentialsSet && (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={openPasswordModal}>
                      <KeyRound size={13} /> Cambiar contraseña
                    </button>
                  )}
                </div>
              </div>
            )}
            <div key={location.pathname} className="mx-auto max-w-[1500px] animate-fadeIn">
              <Outlet />
            </div>
          </main>

          <footer className="print-hidden border-t border-slate-200 px-4 py-3 text-[10.5px] text-slate-400">
            <div className="mx-auto flex max-w-[1500px] flex-wrap items-center justify-between gap-2">
              <span>SiHGEM · Sistema Integral Híbrido de Gestión Empresarial Mixta</span>
              <span>Contabilidad integrada · {new Date().getFullYear()}</span>
            </div>
          </footer>
        </div>
      </div>

      <Modal
        open={passwordOpen}
        title="Cambiar contraseña"
        subtitle={
          setupCredentials
            ? 'Cree su usuario y contraseña para completar el primer acceso.'
            : 'Actualice la credencial de acceso al sistema.'
        }
        onClose={() => setPasswordOpen(false)}
        size="sm"
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setPasswordOpen(false)}>
              Cancelar
            </button>
            <button type="button" className="btn btn-primary" onClick={submitPassword} disabled={passwordBusy}>
              {passwordBusy ? (
                <Spinner label="Guardando…" />
              ) : setupCredentials ? (
                'Crear usuario y contraseña'
              ) : (
                'Actualizar contraseña'
              )}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          {setupCredentials && (
            <>
              <div className="notice notice-info text-[11px]">
                <ShieldAlert size={15} className="mt-0.5 shrink-0" />
                <span>
                  El trabajador debe estar Activo y con contrato Permanente para crear sus credenciales. Si aún
                  no cumple ambos requisitos, solicítelo en Nómina.
                </span>
              </div>
              <Field label="Nombre de usuario" required hint="Solo letras, números, punto, guion o guion bajo.">
                <input
                  className="input"
                  value={passwordForm.username}
                  onChange={(event) => setPasswordForm({ ...passwordForm, username: event.target.value })}
                  autoComplete="username"
                />
              </Field>
            </>
          )}
          {!setupCredentials && (
            <Field label="Contraseña actual" required>
              <input
                type="password"
                className="input"
                value={passwordForm.current}
                onChange={(event) => setPasswordForm({ ...passwordForm, current: event.target.value })}
                autoComplete="current-password"
              />
            </Field>
          )}
          <Field label="Nueva contraseña" required hint="Mínimo 8 caracteres.">
            <input
              type="password"
              className="input"
              value={passwordForm.next}
              onChange={(event) => setPasswordForm({ ...passwordForm, next: event.target.value })}
              autoComplete="new-password"
            />
          </Field>
          <Field label="Confirmar nueva contraseña" required>
            <input
              type="password"
              className="input"
              value={passwordForm.repeat}
              onChange={(event) => setPasswordForm({ ...passwordForm, repeat: event.target.value })}
              autoComplete="new-password"
            />
          </Field>
          {passwordError && <div className="notice notice-danger">{passwordError}</div>}
        </div>
      </Modal>
    </div>
  );
}
