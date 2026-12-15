import type { Series } from '@/lib/dashboard';

// Small SVG charts, rendered on the server. Categorical colours come from a validated palette
// (slots in fixed order: blue, orange, aqua). Every chart has a hover layer and a table view.
export const SERIES_COLORS = ['#257de0', '#f47230', '#00b894'];
const TEXT2 = '#666666', GRID = '#e5e5e5';
const short = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

/** Round axis: four equal steps of 1, 2 or 5 × 10^k, so tick labels are whole, readable numbers. */
export function niceAxis(v: number): { max: number; step: number } {
  const raw = Math.max(v, 1) / 4; const p = 10 ** Math.floor(Math.log10(raw)); const m = raw / p;
  const step = Math.max(1, (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p); return { max: step * 4, step };
}

export function LineChart({ series, unit = '', label, height = 220, width = 1000 }: { series: Series[]; unit?: string; label: string; height?: number; width?: number }) {
  // `width` should match the space the chart gets on a desktop screen, so 11px text stays 11px.
  const W = width, H = height, L = 40, R = series.length > 1 ? 110 : 16, T = 12, B = 26;
  const xs = series[0]?.points.map((p) => p.x) ?? []; const n = Math.max(xs.length - 1, 1);
  const { max, step } = niceAxis(Math.max(1, ...series.flatMap((s) => s.points.map((p) => p.y))));
  const X = (i: number) => L + ((W - L - R) * i) / n, Y = (v: number) => T + (H - T - B) * (1 - v / max);
  const ticks = [0, 1, 2, 3, 4].map((k) => k * step);
  const labelIdx = [...new Set([0, Math.floor(n / 2), n])];
  // keep end labels apart (at least 12px) so they never collide
  const ends = series.map((s, i) => ({ i, y: Y(s.points.at(-1)?.y ?? 0) })).sort((a, b) => a.y - b.y);
  for (let k = 1; k < ends.length; k++) ends[k].y = Math.max(ends[k].y, ends[k - 1].y + 12);
  return (
    <figure className="space-y-2">
      {series.length > 1 && <Legend items={series.map((s, i) => ({ label: s.label, color: SERIES_COLORS[i % 3] }))} />}
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={label}>
        {ticks.map((v) => <g key={v}><line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke={GRID} strokeWidth={1} />
          <text x={L - 6} y={Y(v) + 4} textAnchor="end" fontSize={11} fill={TEXT2}>{v}{unit}</text></g>)}
        {labelIdx.map((i) => xs[i] && <text key={i} x={X(i)} y={H - 8} textAnchor={i === 0 ? 'start' : i === n ? 'end' : 'middle'} fontSize={11} fill={TEXT2}>{short(xs[i])}</text>)}
        {series.map((s, si) => <polyline key={s.key} fill="none" stroke={SERIES_COLORS[si % 3]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round"
          points={s.points.map((p, i) => `${X(i)},${Y(p.y)}`).join(' ')} />)}
        {series.length > 1 && ends.map((e) => <text key={e.i} x={W - R + 8} y={e.y + 4} fontSize={11} fill="#191919">{series[e.i].label}</text>)}
        {xs.map((x, i) => (
          <g key={x} className="group">
            <rect x={X(i) - (W - L - R) / n / 2} y={T} width={(W - L - R) / n} height={H - T - B} fill="transparent" />
            <line x1={X(i)} x2={X(i)} y1={T} y2={H - B} stroke="#999" strokeWidth={1} className="opacity-0 group-hover:opacity-100" />
            {series.map((s, si) => <circle key={s.key} cx={X(i)} cy={Y(s.points[i].y)} r={4} fill={SERIES_COLORS[si % 3]} stroke="#fff" strokeWidth={2} className="opacity-0 group-hover:opacity-100" />)}
            <title>{`${short(x)}\n${series.map((s) => `${s.label}: ${s.points[i].y}${unit}`).join('\n')}`}</title>
          </g>))}
      </svg>
      <TableView head={['Date', ...series.map((s) => s.label)]} rows={xs.map((x, i) => [x, ...series.map((s) => `${s.points[i].y}${unit}`)])} />
    </figure>
  );
}

export function BarList({ rows, label }: { rows: { key: string; label: string; value: number; note?: string }[]; label: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <figure className="space-y-2" aria-label={label}>
      <ul className="space-y-2">{rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[7.5rem_1fr_auto] items-center gap-2 text-sm" title={`${r.label}: ${r.value}${r.note ? ` (${r.note})` : ''}`}>
          <span className="truncate">{r.label}</span>
          <span className="h-3 rounded-r" style={{ width: `${Math.max(2, (100 * r.value) / max)}%`, background: SERIES_COLORS[0], borderRadius: '0 4px 4px 0' }} />
          <span className="tabular-nums text-muted">{r.value}{r.note ? ` · ${r.note}` : ''}</span></li>))}
      </ul>
      <TableView head={['Channel', 'Leads', 'Detail']} rows={rows.map((r) => [r.label, String(r.value), r.note ?? ''])} />
    </figure>
  );
}

/** Sold so far vs the month's target; the tick marks where the agent should be today to finish on target. */
export function TargetBar({ sold, target, expected }: { sold: number; target: number; expected: number }) {
  const max = Math.max(target, sold, 1);
  return (
    <div className="relative h-3 w-full rounded bg-black/10" title={`${sold} sold of ${target}; on pace would be ${expected} by today`}>
      <div className="h-3 rounded" style={{ width: `${(100 * Math.min(sold, max)) / max}%`, background: SERIES_COLORS[0] }} />
      <div className="absolute -top-1 h-5 w-0.5 bg-[#191919]" style={{ left: `${(100 * expected) / max}%` }} aria-hidden />
    </div>
  );
}

function Legend({ items }: { items: { label: string; color: string }[] }) {
  return <div className="flex flex-wrap gap-3 text-xs">{items.map((it) => <span key={it.label} className="flex items-center gap-1"><span className="inline-block h-2 w-3 rounded-sm" style={{ background: it.color }} />{it.label}</span>)}</div>;
}

function TableView({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <details className="text-xs"><summary className="cursor-pointer text-muted">Show as table</summary>
      <div className="mt-1 max-h-56 overflow-auto"><table className="w-full"><thead><tr>{head.map((h) => <th key={h} className="p-1 text-start font-medium">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-line">{r.map((c, j) => <td key={j} className="p-1 tabular-nums">{c}</td>)}</tr>)}</tbody></table></div>
    </details>
  );
}
