import Link from 'next/link';
export function PerfTabs({ active, admin }: { active: 'overview' | 'import' | 'sla'; admin: boolean }) {
  const tabs = [['overview', '/performance', 'Comparison'], ...(admin ? [['import', '/performance/import', 'Import respond.io report']] : []), ['sla', '/performance/sla', 'SLA audit']];
  return <nav className="flex flex-wrap gap-2" aria-label="Performance sections">{tabs.map(([k, h, l]) => <Link key={k} href={h} className={`btn-quiet ${active === k ? '!border-brand font-semibold' : ''}`}>{l}</Link>)}</nav>;
}
