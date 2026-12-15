import * as XLSX from 'xlsx';
import type { Sheet } from './reports';

// Multi-tab workbook. Column widths follow the longest cell (capped) so the file opens readable.
export function buildWorkbook(sheets: Sheet[]): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(s.rows);
    const cols = Math.max(0, ...s.rows.map((r) => r.length));
    ws['!cols'] = Array.from({ length: cols }, (_, i) => ({ wch: Math.min(60, Math.max(10, ...s.rows.map((r) => String(r[i] ?? '').length + 2))) }));
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  }
  return wb;
}
export const workbookBuffer = (sheets: Sheet[]): Buffer => XLSX.write(buildWorkbook(sheets), { type: 'buffer', bookType: 'xlsx', compression: true });
