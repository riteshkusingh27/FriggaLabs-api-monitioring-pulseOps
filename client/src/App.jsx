import { useQuery } from '@tanstack/react-query';
import { Activity, FlaskConical, Grid2X2, Radio, Siren } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { NavLink, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { readQuery } from './api.js';
import { Skeleton } from './components/ui.jsx';

const Overview = lazy(() => import('./pages/overview.jsx').then(({ Overview }) => ({ default: Overview })));
const Monitors = lazy(() => import('./pages/monitors.jsx').then(({ Monitors }) => ({ default: Monitors })));
const MonitorDetails = lazy(() => import('./pages/monitor-details.jsx').then(({ MonitorDetails }) => ({ default: MonitorDetails })));
const Incidents = lazy(() => import('./pages/incidents.jsx').then(({ Incidents }) => ({ default: Incidents })));
const Demo = import.meta.env.DEV ? lazy(() => import('./pages/demo.jsx').then(({ Demo }) => ({ default: Demo }))) : null;

const navigation = [
  { path: '/', label: 'Overview', icon: Grid2X2 },
  { path: '/monitors', label: 'Monitors', icon: Radio },
  { path: '/incidents', label: 'Incidents', icon: Siren },
  ...(import.meta.env.DEV ? [{ path: '/demo', label: 'Demo Playground', icon: FlaskConical }] : []),
];

function Layout() {
  const health = useQuery(readQuery(['health'], '/health'));
  const connected = !health.isError && health.data?.status === 'ok';
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <NavLink className="brand" to="/">
          <span className="brand-icon"><Activity size={22} strokeWidth={2.3} /></span><span>PulseOps</span>
        </NavLink>
        <nav aria-label="Main navigation">
          {navigation.map(({ path, label, icon: Icon }) => (
            <NavLink key={path} to={path} end={path === '/'}><Icon size={18} strokeWidth={1.8} /><span>{label}</span></NavLink>
          ))}
        </nav>
        <div className="sidebar-health">
          <span className={connected ? 'connection-dot online' : 'connection-dot'} />
          <span>{health.isPending ? 'Connecting to API' : connected ? 'API connected' : 'API unavailable'}</span>
        </div>
      </aside>
      <main className="workspace">
        <div className="workspace-inner"><Suspense fallback={<Skeleton rows={5} />}><Outlet /></Suspense></div>
      </main>
    </div>
  );
}

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Overview />} />
        <Route path="monitors" element={<Monitors />} />
        <Route path="monitors/:id" element={<MonitorDetails />} />
        <Route path="incidents" element={<Incidents />} />
        {Demo && <Route path="demo" element={<Demo />} />}
        <Route path="*" element={<Navigate replace to="/" />} />
      </Route>
    </Routes>
  );
}
