import {
  BarChart3, Bell, Camera, ClipboardList, FileText, LayoutDashboard, LogOut, Map, Moon, Navigation, PlusCircle, Sun,
} from 'lucide-react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { isDemo } from '../api';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { Logo } from './ui';

const NAV = {
  citizen: [
    { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/report', label: 'Report damage', short: 'Report', icon: PlusCircle },
    { to: '/my-reports', label: 'My reports', short: 'Mine', icon: FileText },
    { to: '/map', label: 'City map', short: 'Map', icon: Map },
    { to: '/route', label: 'Safer route', short: 'Route', icon: Navigation },
    { to: '/detect', label: 'Detect', icon: Camera, desktopOnly: true },
  ],
  authority: [
    { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/queue', label: 'Work queue', short: 'Queue', icon: ClipboardList },
    { to: '/alerts', label: 'Alerts', icon: Bell },
    { to: '/map', label: 'City map', short: 'Map', icon: Map },
    { to: '/analytics', label: 'Analytics', short: 'Stats', icon: BarChart3 },
    { to: '/detect', label: 'Detect', icon: Camera, desktopOnly: true },
    { to: '/route', label: 'Safer route', icon: Navigation, desktopOnly: true },
  ],
};

export default function AppShell() {
  const { user, logout } = useAuth();
  const { theme, toggle } = useTheme();
  const navigate = useNavigate();
  const items = NAV[user.role] || NAV.citizen;

  const signOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="shell shell-top">
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="topbar">
        <NavLink to="/" className="topbar-home" aria-label="RoadVision home">
          <Logo />
        </NavLink>
        <nav aria-label="Main" className="topnav">
          <ul className="nav-list">
            {items.map(({ to, label, icon: Icon, end }) => (
              <li key={to}>
                <NavLink to={to} end={end} className="nav-link">
                  <Icon size={17} aria-hidden="true" /> {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="topbar-actions">
          <button type="button" className="icon-btn" onClick={toggle} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}>
            {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
          </button>
          <NavLink to="/settings" className="user-chip" aria-label={`Account settings for ${user.name}`}>
            <span className="avatar" aria-hidden="true">{user.name.charAt(0).toUpperCase()}</span>
          </NavLink>
          <button type="button" className="icon-btn" onClick={signOut} aria-label="Sign out">
            <LogOut size={18} aria-hidden="true" />
          </button>
        </div>
      </header>
      {isDemo && (
        <p className="demo-strip">
          <strong>Demo mode.</strong> No server is connected: accounts, reports and photos stay in this browser.
        </p>
      )}
      <main id="main" className="content" tabIndex={-1}>
        <Outlet />
      </main>

      <nav className="bottom-nav" aria-label="Main">
        {items.filter((i) => !i.desktopOnly).slice(0, 5).map(({ to, label, short, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className="bottom-link">
            <Icon size={20} aria-hidden="true" />
            <span>{short || label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
