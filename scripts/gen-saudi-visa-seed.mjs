// Regenerates supabase/migrations/0021_seed_saudi_visa_templates.sql from supabase/seed/Visa_Sheet_Saudi.xlsx.
// Run: node scripts/gen-saudi-visa-seed.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { ARABIC, buildSaudiTemplates, toSaudiSql } from './saudi-visa-seed-lib.mjs';

const rows = buildSaudiTemplates(readFileSync(new URL('../supabase/seed/Visa_Sheet_Saudi.xlsx', import.meta.url)));
writeFileSync(new URL('../supabase/migrations/0021_seed_saudi_visa_templates.sql', import.meta.url), toSaudiSql(rows));
// Arabic country names from the sheet, so the template search finds them by their Arabic name too.
writeFileSync(new URL('../src/lib/country-names-ar.json', import.meta.url), JSON.stringify(Object.fromEntries(Object.entries(ARABIC).sort()), null, 1) + '\n');
console.log(`Wrote ${rows.length} Saudi templates and ${Object.keys(ARABIC).length} Arabic country names`);
