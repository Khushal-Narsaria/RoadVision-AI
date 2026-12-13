import { AlertTriangle, Inbox, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import { SEVERITY_LABELS, STATUS_LABELS } from '../lib/workflow';

export function Logo({ compact = false }) {
  return (
    <span className="logo">
      <svg className="logo-mark" viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="7" className="logo-bg" />
        <path d="M6 16c3-6 7-9 10-9s7 3 10 9c-3 6-7 9-10 9s-7-3-10-9z" className="logo-edge" />
        <circle cx="16" cy="16" r="4" className="logo-lane" />
        <path d="M16 12v-1M16 21v-1" className="logo-lane" />
      </svg>
      {!compact && (
        <span className="logo-word">
          <strong>Road</strong>Vision
        </span>
      )}
    </span>
  );
}

export function SeverityBadge({ severity }) {
  return (
    <span className={`badge sev sev-${severity}`}>
      <span className="dot" aria-hidden="true" />
      {SEVERITY_LABELS[severity] || severity}
    </span>
  );
}

export function StatusBadge({ status }) {
  return (
    <span className={`badge st st-${status}`}>
      <span className="dot" aria-hidden="true" />
      {STATUS_LABELS[status] || status}
    </span>
  );
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function Card({ title, action, children, className = '' }) {
  return (
    <section className={`card ${className}`}>
      {(title || action) && (
        <div className="card-head">
          {title && <h2>{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, tone }) {
  return (
    <div className={`stat ${tone ? `stat-${tone}` : ''}`}>
      <p className="stat-label">{label}</p>
      <p className="stat-value num">{value}</p>
      {hint && <p className="stat-hint">{hint}</p>}
    </div>
  );
}

export function Loading({ label = 'Loading' }) {
  return (
    <div className="state" role="status">
      <span className="spinner" aria-hidden="true" />
      <span>{label}…</span>
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  return (
    <div className="state state-error" role="alert">
      <AlertTriangle aria-hidden="true" />
      <p>{error?.message || 'Something went wrong.'}</p>
      {onRetry && (
        <button type="button" className="btn btn-ghost" onClick={onRetry}>
          <RefreshCw size={16} aria-hidden="true" /> Try again
        </button>
      )}
    </div>
  );
}

export function Empty({ title, children, to, cta }) {
  return (
    <div className="state">
      <Inbox aria-hidden="true" />
      <p className="state-title">{title}</p>
      {children && <p className="muted">{children}</p>}
      {to && (
        <Link className="btn btn-primary" to={to}>
          {cta}
        </Link>
      )}
    </div>
  );
}

/** Renders loading, error or the children for a useAsync result. */
export function Async({ state, children, label }) {
  if (state.loading && !state.data) return <Loading label={label} />;
  if (state.error) return <ErrorState error={state.error} onRetry={state.reload} />;
  return children(state.data);
}
