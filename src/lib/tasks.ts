// Tasks on the dashboard: which page a task opens, and the rules that tick a task done by themselves.
export const AUTO_KIND_LABEL = { daily_sheet: 'the daily sheet is submitted', daily_submission: 'the daily submission is sent', follow_ups: 'no client follow-ups are overdue' } as const;
export type AutoKind = keyof typeof AUTO_KIND_LABEL;
const AUTO_PAGE: Record<AutoKind, (due: string | null) => string> = {
  daily_sheet: (d) => (d ? `/daily-sheet?date=${d}` : '/daily-sheet'), daily_submission: () => '/daily-submissions', follow_ups: () => '/dashboard#follow-ups',
};
/** The page a task's button opens: the page chosen when it was assigned, or the page its automatic rule needs. */
export function taskHref(t: { link: string | null; auto_kind: string | null; due_on: string | null }): string | null {
  if (t.link) return t.link;
  return t.auto_kind && t.auto_kind in AUTO_PAGE ? AUTO_PAGE[t.auto_kind as AutoKind](t.due_on) : null;
}
/** Only internal pages, never another site. */
export const validLink = (s: string) => /^\/[A-Za-z0-9/_?=&.-]*$/.test(s) && !s.startsWith('//');
