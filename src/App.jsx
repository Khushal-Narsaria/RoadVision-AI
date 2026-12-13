import { lazy, Suspense } from 'react';
import { HashRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import AppShell from './components/AppShell';
import { Loading } from './components/ui';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import Login from './pages/Login';
import Register from './pages/Register';

const Overview = lazy(() => import('./pages/Overview'));
const ReportDamage = lazy(() => import('./pages/ReportDamage'));
const MyReports = lazy(() => import('./pages/MyReports'));
const ReportDetail = lazy(() => import('./pages/ReportDetail'));
const CityMap = lazy(() => import('./pages/CityMap'));
const SafeRoute = lazy(() => import('./pages/SafeRoute'));
const Detect = lazy(() => import('./pages/Detect'));
const Queue = lazy(() => import('./pages/Queue'));
const Alerts = lazy(() => import('./pages/Alerts'));
const Analytics = lazy(() => import('./pages/Analytics'));
const Settings = lazy(() => import('./pages/Settings'));

function RequireUser({ role }) {
  const { user, ready } = useAuth();
  if (!ready) return <Loading label="Restoring your session" />;
  if (!user) return <Navigate to="/login" replace />;
  if (role && user.role !== role) return <Navigate to="/" replace />;
  return <Outlet />;
}

function GuestOnly({ children }) {
  const { user, ready } = useAuth();
  if (!ready) return <Loading />;
  return user ? <Navigate to="/" replace /> : children;
}

export default function App() {
  return (
    <HashRouter>
      <ThemeProvider>
        <AuthProvider>
          <Suspense fallback={<Loading />}>
            <Routes>
              <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
              <Route path="/register" element={<GuestOnly><Register /></GuestOnly>} />
              <Route element={<RequireUser />}>
                <Route element={<AppShell />}>
                  <Route index element={<Overview />} />
                  <Route path="map" element={<CityMap />} />
                  <Route path="route" element={<SafeRoute />} />
                  <Route path="detect" element={<Detect />} />
                  <Route path="reports/:id" element={<ReportDetail />} />
                  <Route path="settings" element={<Settings />} />
                  <Route element={<RequireUser role="citizen" />}>
                    <Route path="report" element={<ReportDamage />} />
                    <Route path="my-reports" element={<MyReports />} />
                  </Route>
                  <Route element={<RequireUser role="authority" />}>
                    <Route path="queue" element={<Queue />} />
                    <Route path="alerts" element={<Alerts />} />
                    <Route path="analytics" element={<Analytics />} />
                  </Route>
                </Route>
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </AuthProvider>
      </ThemeProvider>
    </HashRouter>
  );
}
