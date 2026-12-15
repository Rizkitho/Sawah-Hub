// Regenerates supabase/migrations/0012_seed_kuwaiti_visa_templates.sql from the visa sheet data.
// Run: node scripts/gen-visa-seed.mjs
import { writeFileSync } from 'node:fs';
import { buildTemplates, toSql } from './visa-seed-lib.mjs';

const rows = buildTemplates();
writeFileSync(new URL('../supabase/migrations/0012_seed_kuwaiti_visa_templates.sql', import.meta.url), toSql(rows));
console.log(`Wrote ${rows.length} templates`);
