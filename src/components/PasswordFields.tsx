'use client';
import { useState } from 'react';

// Password + confirmation with a show/hide switch. Browsers must not auto-capitalise, auto-correct or autofill these,
// or the password that gets saved differs from the one the person thinks they typed.
export function PasswordFields({ compact = false, label = 'New password', optional = false }: { compact?: boolean; label?: string; optional?: boolean }) {
  const [show, setShow] = useState(false); const [a, setA] = useState(''); const [b, setB] = useState('');
  const common = { type: show ? 'text' : 'password', autoComplete: 'new-password', autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false, minLength: 8, required: !optional } as const;
  const mismatch = b.length > 0 && a !== b; const spaces = a !== a.trim();
  return (
    <div className={compact ? 'flex flex-wrap items-center gap-2' : 'space-y-2'}>
      <input {...common} name="password" value={a} onChange={(e) => setA(e.target.value)} placeholder={label} aria-label={label} className={`field ${compact ? '!w-48' : ''}`} />
      <input {...common} name="password_confirm" value={b} onChange={(e) => setB(e.target.value)} placeholder="Type it again" aria-label="Type it again" className={`field ${compact ? '!w-48' : ''}`} />
      <label className="flex items-center gap-1 text-xs text-muted"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show</label>
      {mismatch && <span role="alert" className="text-xs text-bad">The two passwords are different.</span>}
      {spaces && <span role="alert" className="text-xs text-bad">Remove the space at the start or end.</span>}
    </div>
  );
}
