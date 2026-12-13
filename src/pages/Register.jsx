import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { isDemo } from '../api';
import { useAuth } from '../context/AuthContext';
import { AuthLayout } from './Login';

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', invite_code: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (form.password.length < 8) return setError('Password must be at least 8 characters.');
    setBusy(true);
    try {
      await register({ ...form, invite_code: form.invite_code || undefined });
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <AuthLayout>
      <div className="auth-card">
        <h1>Create an account</h1>
        <p className="muted">Citizens can report damage and follow each repair.</p>
        <form onSubmit={submit} className="form">
          <div className="field">
            <label htmlFor="name">Name</label>
            <input id="name" autoComplete="name" required minLength={2} maxLength={80} value={form.name} onChange={set('name')} />
          </div>
          <div className="field">
            <label htmlFor="email">Email</label>
            <input id="email" type="email" autoComplete="email" required value={form.email} onChange={set('email')} />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input id="password" type="password" autoComplete="new-password" required minLength={8} value={form.password}
              onChange={set('password')} aria-describedby="pw-hint" />
            <p id="pw-hint" className="hint">At least 8 characters.</p>
          </div>
          {!isDemo && (
            <div className="field">
              <label htmlFor="invite">Authority invite code (optional)</label>
              <input id="invite" value={form.invite_code} onChange={set('invite_code')} aria-describedby="invite-hint" />
              <p id="invite-hint" className="hint">Only road-authority staff receive a code.</p>
            </div>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            {busy ? 'Creating account…' : 'Create account'}
          </button>
        </form>
        <p className="auth-switch">
          Already registered? <Link to="/login">Sign in</Link>
        </p>
      </div>
    </AuthLayout>
  );
}
