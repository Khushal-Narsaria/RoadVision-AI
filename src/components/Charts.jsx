import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { monthLabel } from '../lib/format';
import { DAMAGE_LABELS, SEVERITIES, SEVERITY_LABELS } from '../lib/workflow';

const axis = { tick: { fill: 'var(--text-muted)', fontSize: 12 }, axisLine: false, tickLine: false };
const tip = { contentStyle: undefined, wrapperClassName: 'chart-tip' };

export function TimelineChart({ timeline }) {
  const data = timeline.map((m) => ({ ...m, label: monthLabel(m.month) }));
  return (
    <figure className="chart" aria-label="Reports and repairs per month">
      <ResponsiveContainer width="100%" height={240}>
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
          <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
          <XAxis dataKey="label" {...axis} />
          <YAxis allowDecimals={false} {...axis} />
          <Tooltip {...tip} />
          <Area type="monotone" dataKey="reported" name="Reported" stroke="var(--chart-1)" fill="var(--chart-1)" fillOpacity={0.15} strokeWidth={2} isAnimationActive={false} />
          <Area type="monotone" dataKey="resolved" name="Resolved" stroke="var(--chart-2)" fill="var(--chart-2)" fillOpacity={0.12} strokeWidth={2} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
      <ul className="chart-legend" aria-hidden="true">
        <li className="lg-1">Reported</li>
        <li className="lg-2">Resolved</li>
      </ul>
      <figcaption className="sr-only">
        {data.map((m) => `${m.label}: ${m.reported} reported, ${m.resolved} resolved`).join('; ')}
      </figcaption>
    </figure>
  );
}

/** Horizontal meter list: readable without colour, labels and numbers always shown. */
export function SeverityBars({ counts }) {
  const max = Math.max(1, ...Object.values(counts));
  return (
    <ul className="meters">
      {[...SEVERITIES].reverse().map((s) => (
        <li key={s}>
          <span>{SEVERITY_LABELS[s]}</span>
          <meter className={`meter sev-${s}`} min={0} max={max} value={counts[s] || 0} aria-label={`${SEVERITY_LABELS[s]} open reports`} />
          <span className="num">{counts[s] || 0}</span>
        </li>
      ))}
    </ul>
  );
}

export function TypeChart({ byType }) {
  const data = Object.entries(byType).map(([k, v]) => ({ name: DAMAGE_LABELS[k] || k, value: v }));
  return (
    <figure className="chart" aria-label="Reports by damage type">
      <ResponsiveContainer width="100%" height={Math.max(160, data.length * 38)}>
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, left: 24, bottom: 0 }}>
          <CartesianGrid stroke="var(--chart-grid)" horizontal={false} />
          <XAxis type="number" allowDecimals={false} {...axis} />
          <YAxis type="category" dataKey="name" width={130} {...axis} />
          <Tooltip {...tip} cursor={{ fill: 'var(--surface-2)' }} />
          <Bar dataKey="value" name="Reports" fill="var(--chart-1)" radius={[0, 4, 4, 0]} barSize={18} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
      <figcaption className="sr-only">{data.map((d) => `${d.name}: ${d.value}`).join('; ')}</figcaption>
    </figure>
  );
}
