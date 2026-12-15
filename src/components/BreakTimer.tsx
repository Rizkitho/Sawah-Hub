'use client';
import { useEffect, useState } from 'react';
export function BreakTimer({ startedAt, minutes }: { startedAt: string; minutes: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, []);
  const left = Math.round((+new Date(startedAt) + minutes * 60000 - now) / 1000); const a = Math.abs(left);
  return <span role="timer" className={left < 0 ? 'font-semibold text-bad' : 'font-semibold'}>{left < 0 ? 'Over by ' : ''}{Math.floor(a / 60)}:{String(a % 60).padStart(2, '0')}{left >= 0 ? ' left' : ''}</span>;
}
