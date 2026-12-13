import { CheckCircle2, Crosshair, ImagePlus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Marker } from 'react-leaflet';
import { Link } from 'react-router-dom';
import L from 'leaflet';
import { api, isDemo } from '../api';
import BaseMap from '../components/BaseMap';
import DetectionView, { DetectionList } from '../components/DetectionView';
import { Card, PageHeader } from '../components/ui';
import { takePendingPhoto } from '../lib/handoff';
import { ACCEPTED, MAX_INPUT_MB, shrinkImage } from '../lib/image';
import { DAMAGE_LABELS, DAMAGE_TYPES, SEVERITIES, SEVERITY_HINTS, SEVERITY_LABELS, suggestSeverity } from '../lib/workflow';

const pin = L.divIcon({ className: 'pin', html: '<span></span>', iconSize: [24, 24], iconAnchor: [12, 24] });
const EMPTY = { damage_type: '', severity: '', address: '', description: '' };

export default function ReportDamage() {
  const [photo, setPhoto] = useState(null); // { blob, url }
  const [detect, setDetect] = useState({ status: 'idle' });
  const [form, setForm] = useState(EMPTY);
  const [loc, setLoc] = useState(null);
  const [locMsg, setLocMsg] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const fileRef = useRef();
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  async function choose(file) {
    if (!file) return;
    setError('');
    if (!ACCEPTED.split(',').includes(file.type)) return setError('Use a JPEG, PNG or WebP photo.');
    if (file.size > MAX_INPUT_MB * 1024 * 1024) return setError(`Photo is larger than ${MAX_INPUT_MB} MB.`);
    let blob;
    try {
      blob = await shrinkImage(file);
    } catch {
      return setError('Could not read this image.');
    }
    if (photo) URL.revokeObjectURL(photo.url);
    setPhoto({ blob, url: URL.createObjectURL(blob) });
    setDetect({ status: 'running' });
    try {
      const result = await api.detect(blob);
      setDetect({ status: 'done', ...result });
      const best = result.detections[0];
      if (best) {
        setForm((f) => ({
          ...f,
          damage_type: f.damage_type || best.damage_type,
          severity: f.severity || suggestSeverity(best, result.width, result.height),
        }));
      }
    } catch (err) {
      setDetect({ status: 'error', message: err.message });
    }
  }

  useEffect(() => {
    const handed = takePendingPhoto();
    if (handed) choose(handed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function locate() {
    if (!navigator.geolocation) return setLocMsg('This browser cannot share location. Tap the map instead.');
    setLocMsg('Finding your location…');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLoc([p.coords.latitude, p.coords.longitude]);
        setLocMsg(`Located to within about ${Math.round(p.coords.accuracy)} m.`);
      },
      () => setLocMsg('Location was not shared. Tap the map where the damage is.'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (!photo) return setError('Add a photo of the damage.');
    if (!loc) return setError('Set the location on the map.');
    if (!form.damage_type || !form.severity) return setError('Choose the damage type and severity.');
    setBusy(true);
    try {
      const best = detect.detections?.[0];
      const report = await api.createReport({
        ...form,
        photo: photo.blob,
        lat: loc[0].toFixed(6),
        lng: loc[1].toFixed(6),
        ...(isDemo && best ? { ai_label: best.label, ai_confidence: best.confidence } : {}),
      });
      setDone(report);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setDone(null);
    setPhoto(null);
    setDetect({ status: 'idle' });
    setForm(EMPTY);
    setLoc(null);
    setLocMsg('');
  }

  if (done) {
    return (
      <div className="success card" role="status">
        <CheckCircle2 size={40} aria-hidden="true" />
        <h1>Report {done.code} filed</h1>
        <p className="muted">The road authority will verify it. You can follow every status change.</p>
        <div className="row">
          <Link className="btn btn-primary" to={`/reports/${done.id}`}>View report</Link>
          <button type="button" className="btn btn-ghost" onClick={reset}>Report another</button>
        </div>
      </div>
    );
  }

  return (
    <>
      <PageHeader title="Report road damage" subtitle="Photo, location and how bad it is. The model suggests a type; you decide." />
      <form className="report-grid" onSubmit={submit} noValidate>
        <Card title="1. Photo">
          {photo ? (
            <div className="photo-box">
              <DetectionView src={photo.url} alt="Photo of the reported damage" width={detect.width} height={detect.height} detections={detect.detections} />
              <button type="button" className="icon-btn photo-remove" aria-label="Remove photo" onClick={() => { setPhoto(null); setDetect({ status: 'idle' }); }}>
                <X size={16} aria-hidden="true" />
              </button>
              <div className="detect-status" aria-live="polite">
                {detect.status === 'running' && <p className="muted">Running the damage model{isDemo ? ' in your browser (first run downloads about 27 MB)' : ''}…</p>}
                {detect.status === 'error' && <p className="form-error">Detection unavailable: {detect.message}. You can still file the report.</p>}
                {detect.status === 'done' && <DetectionList detections={detect.detections} />}
              </div>
            </div>
          ) : (
            <label className="dropzone" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); choose(e.dataTransfer.files[0]); }}>
              <ImagePlus size={28} aria-hidden="true" />
              <span>Choose or drop a photo</span>
              <span className="hint">JPEG, PNG or WebP, up to {MAX_INPUT_MB} MB. Location data inside the file is removed.</span>
              <input ref={fileRef} className="sr-only" type="file" accept={ACCEPTED} capture="environment" onChange={(e) => choose(e.target.files[0])} />
            </label>
          )}
        </Card>

        <Card title="2. Location" action={<button type="button" className="btn btn-ghost btn-sm" onClick={locate}><Crosshair size={16} aria-hidden="true" /> Use my location</button>}>
          <BaseMap label="Tap to set the damage location" onClick={setLoc} fit={loc ? [loc] : undefined} className="map-md">
            {loc && <Marker position={loc} icon={pin} />}
          </BaseMap>
          <p className="hint" aria-live="polite">
            {locMsg || (loc ? `Pinned at ${loc[0].toFixed(5)}, ${loc[1].toFixed(5)}` : 'Tap the map where the damage is.')}
          </p>
          <div className="field">
            <label htmlFor="address">Street or landmark (optional)</label>
            <input id="address" maxLength={200} value={form.address} onChange={(e) => set('address', e.target.value)} />
          </div>
        </Card>

        <Card title="3. Details" className="span-all">
          <div className="details-grid">
            <div className="field">
              <label htmlFor="type">Damage type</label>
              <select id="type" required value={form.damage_type} onChange={(e) => set('damage_type', e.target.value)}>
                <option value="">Select…</option>
                {DAMAGE_TYPES.map((t) => <option key={t} value={t}>{DAMAGE_LABELS[t]}</option>)}
              </select>
            </div>
            <fieldset className="field sev-picker">
              <legend>Severity</legend>
              {SEVERITIES.map((s) => (
                <label key={s} className={`sev-option sev-${s}`}>
                  <input type="radio" name="severity" value={s} checked={form.severity === s} onChange={() => set('severity', s)} />
                  <span className="dot" aria-hidden="true" />
                  <span><strong>{SEVERITY_LABELS[s]}</strong><span className="hint">{SEVERITY_HINTS[s]}</span></span>
                </label>
              ))}
            </fieldset>
            <div className="field span-all">
              <label htmlFor="desc">Description (optional)</label>
              <textarea id="desc" rows={3} maxLength={1000} value={form.description} onChange={(e) => set('description', e.target.value)} />
            </div>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Submitting…' : 'Submit report'}</button>
        </Card>
      </form>
    </>
  );
}
