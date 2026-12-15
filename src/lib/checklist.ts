export type Kind = 'document' | 'photo' | 'info';
export type Item = { kind: Kind; label: string; mandatory: boolean };
export const parseLines = (text: string, kind: Kind): Item[] =>
  text.split('\n').map((s) => s.trim()).filter(Boolean).map((s) => ({ kind, label: s.replace(/\s*\(optional\)\s*$/i, ''), mandatory: !/\(optional\)\s*$/i.test(s) }));
export const itemsText = (items: Item[], kind: Kind) =>
  items.filter((i) => i.kind === kind).map((i) => i.label + (i.mandatory ? '' : ' (optional)')).join('\n');
export const KIND_LABEL: Record<Kind, string> = { document: 'Document', photo: 'Photo', info: 'Client detail' };
