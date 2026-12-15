import type { VisaDoc } from '@/lib/types';
import { DocDelete } from './DocClient';

const size = (n: number | null) => (n == null ? '' : n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export function VisaDocs({ docs, editable }: { docs: VisaDoc[]; editable?: boolean }) {
  if (!docs.length) return <p className="text-sm text-muted">No documents uploaded yet.</p>;
  return (
    <div className="space-y-4">
      {docs.map((d) => (
        <figure key={d.id} className="overflow-hidden rounded-lg border border-line bg-surface">
          <figcaption className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2 text-sm">
            <span className="min-w-0 flex-1 truncate font-medium">{d.file_name}</span>
            <span className="text-muted">{size(d.size)}</span>
            {d.url && <a href={d.url} target="_blank" rel="noopener noreferrer" className="text-brand-deep underline">Open</a>}
            {editable && <DocDelete id={d.id} path={d.file_path} />}
          </figcaption>
          {!d.url ? <p className="p-3 text-sm text-bad">Could not load this file.</p>
            : d.mime?.startsWith('image/') ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={d.url} alt={d.file_name} loading="lazy" className="mx-auto max-h-[520px] w-auto max-w-full p-2" />
            ) : d.mime === 'application/pdf' ? (
              <iframe src={d.url} title={d.file_name} className="h-[520px] w-full" />
            ) : (
              <p className="p-3 text-sm text-muted">Preview isn’t available for this file type. Use Open to download it.</p>
            )}
        </figure>
      ))}
    </div>
  );
}
