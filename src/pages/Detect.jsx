import { Camera, ImagePlus, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, isDemo } from '../api';
import DetectionView, { DetectionList } from '../components/DetectionView';
import { Card, PageHeader } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { setPendingPhoto } from '../lib/handoff';
import { ACCEPTED, MAX_INPUT_MB, shrinkImage } from '../lib/image';

function PhotoDetect() {
  const [img, setImg] = useState(null);
  const [res, setRes] = useState({ status: 'idle' });
  const navigate = useNavigate();
  const { user } = useAuth();

  async function choose(file) {
    if (!file) return;
    if (!ACCEPTED.split(',').includes(file.type) || file.size > MAX_INPUT_MB * 1024 * 1024) {
      return setRes({ status: 'error', message: `Use a JPEG, PNG or WebP image under ${MAX_INPUT_MB} MB.` });
    }
    const blob = await shrinkImage(file);
    if (img) URL.revokeObjectURL(img.url);
    setImg({ blob, url: URL.createObjectURL(blob) });
    setRes({ status: 'running' });
    try {
      setRes({ status: 'done', ...(await api.detect(blob)) });
    } catch (err) {
      setRes({ status: 'error', message: err.message });
    }
  }

  return (
    <Card title="Check a photo">
      <label className="dropzone compact">
        <ImagePlus size={22} aria-hidden="true" />
        <span>{img ? 'Choose another photo' : 'Choose a road photo'}</span>
        <input className="sr-only" type="file" accept={ACCEPTED} onChange={(e) => choose(e.target.files[0])} />
      </label>
      {img && <DetectionView src={img.url} alt="Photo being analysed" width={res.width} height={res.height} detections={res.detections} />}
      <div aria-live="polite">
        {res.status === 'running' && <p className="muted">Analysing{isDemo ? ' in your browser' : ''}…</p>}
        {res.status === 'error' && <p className="form-error">{res.message}</p>}
        {res.status === 'done' && <DetectionList detections={res.detections} />}
      </div>
      {res.status === 'done' && user.role === 'citizen' && (
        <button type="button" className="btn btn-primary" onClick={() => { setPendingPhoto(img.blob); navigate('/report'); }}>
          Report this damage
        </button>
      )}
    </Card>
  );
}

function LiveDetect() {
  const video = useRef(null);
  const [on, setOn] = useState(false);
  const [error, setError] = useState('');
  const [res, setRes] = useState({ detections: [] });

  useEffect(() => {
    if (!on) return undefined;
    let stream;
    let stop = false;
    let timer;
    const loop = async () => {
      if (stop) return;
      const v = video.current;
      if (v?.videoWidth) {
        const c = document.createElement('canvas');
        c.width = v.videoWidth;
        c.height = v.videoHeight;
        c.getContext('2d').drawImage(v, 0, 0);
        const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.8));
        try {
          const out = await api.detect(blob);
          if (!stop) setRes(out);
        } catch (err) {
          if (!stop) { setError(err.message); setOn(false); return; }
        }
      }
      timer = setTimeout(loop, 1000); // about one frame a second: fits the API rate limit
    };
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: 'environment' } }).then(
      (s) => { stream = s; video.current.srcObject = s; loop(); },
      () => { setError('Camera access was blocked or no camera is available.'); setOn(false); },
    );
    return () => { stop = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, [on]);

  return (
    <Card title="Live camera" action={
      <button type="button" className={`btn ${on ? 'btn-danger' : 'btn-primary'} btn-sm`} onClick={() => { setError(''); setOn(!on); }}>
        {on ? <><Square size={16} aria-hidden="true" /> Stop</> : <><Camera size={16} aria-hidden="true" /> Start camera</>}
      </button>
    }>
      {on ? (
        <figure className="detect-view">
          <video ref={video} autoPlay playsInline muted aria-label="Camera preview" />
          {res.width > 0 && (
            <svg className="detect-boxes" viewBox={`0 0 ${res.width} ${res.height}`} preserveAspectRatio="none" aria-hidden="true">
              {res.detections.map((d, i) => <g key={i} className={`box box-${d.damage_type}`}><rect x={d.box[0]} y={d.box[1]} width={d.box[2] - d.box[0]} height={d.box[3] - d.box[1]} vectorEffect="non-scaling-stroke" /></g>)}
            </svg>
          )}
        </figure>
      ) : <p className="muted">Point a phone camera at the road. Frames are analysed about once a second and never stored.</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {on && <div aria-live="polite"><DetectionList detections={res.detections} /></div>}
    </Card>
  );
}

export default function Detect() {
  return (
    <>
      <PageHeader title="Damage detection" subtitle={isDemo
        ? 'Runs a YOLOv8 road-damage model (third-party weights, exported to ONNX) entirely in your browser.'
        : 'Runs the YOLOv8 road-damage model on the RoadVision API. Images are not stored.'} />
      <div className="two-col">
        <PhotoDetect />
        <LiveDetect />
      </div>
      <p className="hint">The model detects five classes: pothole, alligator, longitudinal and transverse cracks, and other surface damage. It is not perfect; reporters always confirm the type.</p>
    </>
  );
}
