/** Shows an image with detection boxes drawn in an SVG overlay in image pixel space. */
export default function DetectionView({ src, width, height, detections = [], alt }) {
  return (
    <figure className="detect-view">
      <img src={src} alt={alt} />
      {width > 0 && (
        <svg className="detect-boxes" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
          {detections.map((d, i) => {
            const [x1, y1, x2, y2] = d.box;
            return (
              <g key={i} className={`box box-${d.damage_type}`}>
                <rect x={x1} y={y1} width={x2 - x1} height={y2 - y1} vectorEffect="non-scaling-stroke" />
              </g>
            );
          })}
        </svg>
      )}
    </figure>
  );
}

export function DetectionList({ detections }) {
  if (!detections.length) return <p className="muted">No road damage found in this image.</p>;
  return (
    <ul className="det-list">
      {detections.map((d, i) => (
        <li key={i}>
          <span className={`det-swatch box-${d.damage_type}`} aria-hidden="true" />
          {d.label}
          <span className="num muted">{Math.round(d.confidence * 100)}% confidence</span>
        </li>
      ))}
    </ul>
  );
}
