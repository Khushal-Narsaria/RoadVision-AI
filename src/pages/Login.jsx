import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { isDemo } from '../api';
import { DEMO_PASSWORD } from '../api/demoStore';
import { Logo } from '../components/ui';
import { useAuth } from '../context/AuthContext';

const DEMO_ACCOUNTS = [
  { email: 'citizen@example.com', label: 'Citizen' },
  { email: 'authority@example.com', label: 'Road authority' },
];

export function AuthLayout({ children }) {
  return (
    <div className="auth">
      <a className="skip-link" href="#main">Skip to content</a>
      <aside className="auth-aside" aria-hidden="true">
        <Logo />
        <div>
          <p className="auth-kicker">See a pothole. Report it. Watch it get fixed.</p>
          <p className="auth-lede">
            A civic reporting tool: residents send a geotagged photo, an object-detection model points out the damage,
            and ward engineers move each case from verified to repaired in public view.
          </p>
        </div>
        <div className="auth-lane" />
      </aside>
      <main id="main" className="auth-main">
        {children}
      </main>
    </div>
  );
}

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e, creds = form) => {
    e?.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(creds.email, creds.password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <AuthLayout>
      <div className="auth-card">
        <h1>Sign in</h1>
        <p className="muted">
          {isDemo
            ? 'Demo mode: accounts and reports are stored only in this browser.'
            : 'Use your RoadVision account.'}
        </p>
        <form onSubmit={submit} className="form" noValidate>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="email" required value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input id="password" type="password" autoComplete="current-password" required value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button type="submit" className="btn btn-primary btn-block" disabled={busy || !form.email || !form.password}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        {(isDemo || import.meta.env.VITE_SHOW_DEMO_LOGIN === 'true') && (
          <div className="demo-accounts">
            <p className="muted">Try a seeded demo account (password <code>{DEMO_PASSWORD}</code>):</p>
            <div className="demo-buttons">
              {DEMO_ACCOUNTS.map((a) => (
                <button key={a.email} type="button" className="btn btn-ghost" disabled={busy}
                  onClick={() => submit(null, { email: a.email, password: DEMO_PASSWORD })}>
                  Continue as {a.label}
                </button>
              ))}
            </div>
          </div>
        )}
        <p className="auth-switch">
          New here? <Link to="/register">Create an account</Link>
        </p>
      </div>
    </AuthLayout>
  );
}
