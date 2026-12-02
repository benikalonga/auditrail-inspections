import { Navigate, Route, Routes } from 'react-router-dom';
import { Layout, type NavItem } from './components/Layout';
import { Actions } from './pages/Actions';
import { Home } from './pages/Home';
import { Inspect } from './pages/Inspect';
import { Settings } from './pages/Settings';
import { SyncIssues } from './pages/SyncIssues';

const NAV: NavItem[] = [
  { to: '/', label: 'Sites' },
  { to: '/inspect', label: 'Inspect' },
  { to: '/actions', label: 'Actions' },
  { to: '/sync', label: 'Sync' },
  { to: '/settings', label: 'Settings' },
];

export function App() {
  return (
    <Layout title="Auditrail" nav={NAV}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/inspect" element={<Inspect />} />
        <Route path="/actions" element={<Actions />} />
        <Route path="/sync" element={<SyncIssues />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}
