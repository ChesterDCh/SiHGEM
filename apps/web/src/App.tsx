import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from './auth/AuthContext';
import AppShell from './layout/AppShell';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import SecurityPage from './pages/SecurityPage';
import ConfigPage from './pages/ConfigPage';
import AccountingPage from './pages/AccountingPage';
import CostsPage from './pages/CostsPage';
import FinancePage from './pages/FinancePage';
import InventoryPage from './pages/InventoryPage';
import AssetsPage from './pages/AssetsPage';
import BillingPage from './pages/BillingPage';
import PayrollPage from './pages/PayrollPage';
import BudgetsPage from './pages/BudgetsPage';
import EnergyPage from './pages/EnergyPage';
import ReportsPage from './pages/ReportsPage';
import BackupsPage from './pages/BackupsPage';
import TrialGate from './components/TrialGate';
import ForcePasswordChange from './auth/ForcePasswordChange';
import TutorialTour from './components/TutorialTour';
import { Card } from './components/ui';

function RequireAuth() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-canvas text-slate-500">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-700 text-lg font-black text-white shadow-lg">
          S
        </div>
        <p className="flex items-center gap-2 text-[12px] font-medium">
          <Loader2 size={15} className="animate-spin" /> Iniciando SiHGEM…
        </p>
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (user.mustChangePassword) return <ForcePasswordChange />;
  return (
    <>
      <Outlet />
      {user.tourPending && <TutorialTour />}
    </>
  );
}

function Gate({ any, roles, children }: { any: string[]; roles?: string[]; children: React.ReactNode }) {
  const { canAny, user } = useAuth();
  if ((!roles || roles.includes(user?.role.code ?? '')) && canAny(any)) return <>{children}</>;
  return (
    <Card className="mx-auto mt-10 max-w-xl p-8 text-center">
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 text-lg">!</div>
      <h2 className="text-[16px] font-semibold text-slate-800">Acceso restringido</h2>
      <p className="mt-1.5 text-[12.5px] leading-5 text-slate-500">
        Su rol <strong>{user?.role.name}</strong> no tiene permisos para este módulo. Contacte al administrador del
        sistema si necesita acceso.
      </p>
    </Card>
  );
}

export default function App() {
  return (
    <TrialGate>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<RequireAuth />}>
          <Route element={<AppShell />}>
            <Route index element={<Gate any={['dashboard.view']}><DashboardPage /></Gate>} />
            <Route
              path="seguridad"
              element={<Gate any={['security.view', 'audit.view']} roles={['ADMIN', 'AUDITOR']}><SecurityPage /></Gate>}
            />
            <Route path="configuracion" element={<Gate any={['config.view']}><ConfigPage /></Gate>} />
            <Route path="contabilidad" element={<Gate any={['accounting.view']}><AccountingPage /></Gate>} />
            <Route path="costos" element={<Gate any={['costs.view']}><CostsPage /></Gate>} />
            <Route path="finanzas" element={<Gate any={['finance.view']}><FinancePage /></Gate>} />
            <Route path="inventarios" element={<Gate any={['inventory.view']}><InventoryPage /></Gate>} />
            <Route path="activos" element={<Gate any={['assets.view']}><AssetsPage /></Gate>} />
            <Route path="facturacion" element={<Gate any={['billing.view']}><BillingPage /></Gate>} />
            <Route path="nomina" element={<Gate any={['payroll.view']}><PayrollPage /></Gate>} />
            <Route path="presupuestos" element={<Gate any={['budgets.view']}><BudgetsPage /></Gate>} />
            <Route path="energia" element={<Gate any={['energy.view']}><EnergyPage /></Gate>} />
            <Route path="reportes" element={<Gate any={['reports.view']}><ReportsPage /></Gate>} />
            <Route path="respaldo" element={<Gate any={['backups.create', 'backups.restore']}><BackupsPage /></Gate>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Route>
      </Routes>
    </TrialGate>
  );
}
