import { useNavigate } from 'react-router-dom';
import { api, isDemo } from '../api';
import { Card, PageHeader } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

export default function Settings() {
  const { user, logout } = useAuth();
  const { theme, toggle } = useTheme();
  const navigate = useNavigate();
  const signOut = async () => { await logout(); navigate('/login', { replace: true }); };
  const reset = async () => {
    if (!window.confirm('Delete every demo account and report stored in this browser and restore the seed data?')) return;
    await api.resetDemo();
    window.location.reload();
  };
  return (
    <>
      <PageHeader title="Settings" />
      <div className="two-col">
        <Card title="Account">
          <dl className="facts">
            <div><dt>Name</dt><dd>{user.name}</dd></div>
            <div><dt>Email</dt><dd>{user.email}</dd></div>
            <div><dt>Role</dt><dd>{user.role === 'authority' ? 'Road authority' : 'Citizen'}</dd></div>
          </dl>
          <button type="button" className="btn btn-ghost" onClick={signOut}>Sign out</button>
        </Card>
        <Card title="Appearance">
          <label className="switch">
            <input type="checkbox" checked={theme === 'light'} onChange={toggle} /> Light theme
          </label>
        </Card>
        <Card title="Data source">
          {isDemo ? (
            <>
              <p>Demo mode. There is no server: accounts, reports and photos are kept in this browser's local storage and detection runs in the browser.</p>
              <button type="button" className="btn btn-danger" onClick={reset}>Reset demo data</button>
            </>
          ) : <p>Connected to the RoadVision API at <code>{api.baseUrl}</code>.</p>}
        </Card>
      </div>
    </>
  );
}
