export function Flash({ ok, error }: { ok?: string; error?: string }) {
  return (<>
    {ok && <p role="status" className="rounded-md border border-ok/40 bg-ok/10 p-3 text-sm">{ok}</p>}
    {error && <p role="alert" className="rounded-md border border-bad/40 bg-bad/10 p-3 text-sm">{error}</p>}
  </>);
}
