'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

// Controlled search bar: what you see is exactly what is searched. Clear empties every field.
export function TemplateSearch({ q, region, country, nat = '', regions, countries, nationalities = [] }: { q: string; region: string; country: string; nat?: string; regions: [string, string][]; countries: string[]; nationalities?: string[] }) {
  const router = useRouter(); const [text, setText] = useState(q); const [reg, setReg] = useState(region); const [ctry, setCtry] = useState(country); const [nt, setNt] = useState(nat);
  useEffect(() => { setText(q); setReg(region); setCtry(country); setNt(nat); }, [q, region, country, nat]);
  const go = (t: string, r: string, c: string, n = nt) => { const u = new URLSearchParams(); if (t.trim()) u.set('q', t.trim()); if (n) u.set('nat', n); if (r) u.set('region', r); if (c) u.set('country', c); const s = u.toString(); router.push(s ? `/visa-templates?${s}` : '/visa-templates'); };
  const any = !!(text || reg || ctry || nt);
  return (
    <form className="flex flex-wrap gap-2" role="search" onSubmit={(e) => { e.preventDefault(); go(text, reg, ctry); }}>
      <div className="relative min-w-64 flex-1">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search country, visa type or requirement" aria-label="Search templates" className="field !pe-9" />
        {text && <button type="button" onClick={() => { setText(''); go('', reg, ctry); }} aria-label="Remove search text" title="Remove search text" className="absolute end-2 top-1/2 -translate-y-1/2 rounded-full px-1.5 text-lg leading-none text-muted hover:bg-line hover:text-fg">×</button>}
      </div>
      <select value={nt} onChange={(e) => { setNt(e.target.value); go(text, reg, ctry, e.target.value); }} aria-label="Nationality" className="field !w-auto"><option value="">All nationalities</option>{nationalities.map((n) => <option key={n} value={n}>{`${n} nationals`}</option>)}</select>
      <select value={reg} onChange={(e) => { setReg(e.target.value); go(text, e.target.value, ctry); }} aria-label="Region" className="field !w-auto"><option value="">All regions</option>{regions.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <select value={ctry} onChange={(e) => { setCtry(e.target.value); go(text, reg, e.target.value); }} aria-label="Country" className="field !w-auto"><option value="">All countries</option>{countries.map((c) => <option key={c} value={c}>{c}</option>)}</select>
      <button className="btn">Search</button>
      {any && <button type="button" onClick={() => { setText(''); setReg(''); setCtry(''); setNt(''); go('', '', '', ''); }} className="btn-quiet">Clear</button>}
    </form>
  );
}
