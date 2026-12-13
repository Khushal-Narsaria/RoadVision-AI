import { ArrowLeft, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import BaseMap, { ReportMarker } from '../components/BaseMap';
import { Async, Card, PageHeader, SeverityBadge, StatusBadge } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useAsync } from '../hooks/useAsync';
import { formatDate } from '../lib/format';
import { ACTION_LABELS, DAMAGE_LABELS, STATUS_LABELS, TRANSITIONS } from '../lib/workflow';

function Actions({ report, onChange }) {
  const [note, setNote] = useState('');
  const [team, setTeam] = useState(report.assigned_team || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (status) => {
    setBusy(true);
    setError('');
    try {
      onChange(await api.updateStatus(report.id, { status, note, assigned_team: team || undefined }));
      setNote('');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="Update status">
      <div className="form">
        <div className="field">
          <label htmlFor="team">Assigned crew</label>
          <input id="team" maxLength={60} value={team} onChange={(e) => setTeam(e.target.value)} placeholder="e.g. Ward 9 patch crew" />
        </div>
        <div className="field">
          <label htmlFor="note">Note for the reporter (optional)</label>
          <textarea id="note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="row">
          {TRANSITIONS[report.status].map((to) => (
            <button key={to} type="button" disabled={busy}
              className={`btn ${to === 'rejected' ? 'btn-danger' : 'btn-primary'}`} onClick={() => run(to)}>
              {ACTION_LABELS[`${report.status}>${to}`]}
            </button>
          ))}
        </div>
      </div>
    </Card>
  );
}

export default function ReportDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [override, setOverride] = useState(null);
  const state = useAsync(() => api.getReport(id), [id]);
  const withdraw = async (r) => {
    if (!window.confirm(`Withdraw report ${r.code}? This deletes it.`)) return;
    await api.withdraw(r.id);
    navigate('/my-reports');
  };

  return (
    <Async state={state} label="Loading report">
      {(loaded) => {
        const r = override?.id === loaded.id ? override : loaded;
        const photo = api.photoUrl(r);
        return (
          <>
            <button type="button" className="back-link" onClick={() => navigate(-1)}>
              <ArrowLeft size={16} aria-hidden="true" /> Back
            </button>
            <PageHeader title={`${DAMAGE_LABELS[r.damage_type]} · ${r.code}`} subtitle={r.address || `${r.lat}, ${r.lng}`}
              actions={<><SeverityBadge severity={r.severity} /><StatusBadge status={r.status} /></>} />
            <div className="detail-grid">
              <Card className="detail-photo">
                {photo ? <img src={photo} alt={`Photo for report ${r.code}`} className="photo" />
                  : <div className="photo-missing"><p>No photo</p><p className="hint">Seeded demo record</p></div>}
                {r.description && <p className="detail-desc">{r.description}</p>}
                <dl className="facts">
                  <div><dt>Filed</dt><dd>{formatDate(r.created_at)}</dd></div>
                  <div><dt>Crew</dt><dd>{r.assigned_team || 'Not assigned'}</dd></div>
                  <div><dt>Model</dt><dd>{r.ai_label ? `${r.ai_label} (${Math.round(r.ai_confidence * 100)}%)` : 'No detection'}</dd></div>
                  {r.resolved_at && <div><dt>Resolved</dt><dd>{formatDate(r.resolved_at)}</dd></div>}
                </dl>
                {r.is_mine && r.status === 'reported' && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => withdraw(r)}>
                    <Trash2 size={16} aria-hidden="true" /> Withdraw report
                  </button>
                )}
              </Card>
              <div className="stack">
                <BaseMap label="Report location" center={[r.lat, r.lng]} zoom={15} className="map-sm">
                  <ReportMarker report={r} />
                </BaseMap>
                {user.role === 'authority' && <Actions report={r} onChange={setOverride} />}
                <Card title="Status history">
                  <ol className="timeline">
                    {r.events.map((e, i) => (
                      <li key={i} className={`tl st-${e.to_status}`}>
                        <span className="dot" aria-hidden="true" />
                        <div>
                          <p><strong>{STATUS_LABELS[e.to_status]}</strong>{e.actor_name && <span className="muted"> by {e.actor_name}</span>}</p>
                          {e.note && <p className="muted">{e.note}</p>}
                          <p className="hint">{formatDate(e.created_at)}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </Card>
              </div>
            </div>
          </>
        );
      }}
    </Async>
  );
}
