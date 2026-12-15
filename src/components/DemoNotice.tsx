export function DemoNotice({ text }: { text?: string }) {
  return <p role="status" className="rounded-md border border-warn/40 bg-warn/10 p-3 text-sm">{text ?? 'Demo mode: Supabase keys are not set, so this shows sample data and nothing is saved.'}</p>;
}
