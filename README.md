# Sawah Hub

Operations, SLA and team collaboration hub: Next.js (App Router), TypeScript, Tailwind, Supabase (Auth, Postgres, Realtime, Storage), SheetJS and Google Gemini (free tier) or the Claude API for the AI features. Built for Vercel.

## What is in it
| Phase | Pages |
|---|---|
| 1 | Login with logo, role-based navigation, night mode, users and roles, branding |
| 2 | `/visa-templates` (Kuwaiti nationals), `/visa-cases` (Sales collection, Visa verification, manager sign-off), `/visa-log` |
| 3 | `/chat/company`, `/chat/sales`, `/chat/sales-visa` (photos, screenshots, video, files, case links), `/direct-messages` (private) |
| 4 | `/roster` (live status, historical lookup), `/roster/manage`, `/breaks-swaps` (break approvals, peer swaps, optional team leader sign-off) |
| 5 | `/daily-submissions`, `/inquiries`, `/performance` (respond.io import, Day/Week/Month/Year comparison), `/performance/sla` |
| 5b | `/daily-submissions/report` (admin only): daily conversation report compared with the sales team's submissions |
| 6 | AI coaching summary (`/api/ai/analyze-report`), private admin assistant (`/ai-assistant`, `/api/ai/admin-assistant`) |
| 7 | Visa handover (Visa books the appointment, case returns to the submitting Sales agent, Client Notified, red/amber highlights, today/tomorrow badges); 71 Kuwaiti visa templates seeded; Clock In/Out with punctuality and live "Running late" (`/attendance`); EN / عربي مصري toggle with RTL and the "اشرح / ترجم بالمصري" button (`/api/ai/translate-egyptian`, cached); admin `/admin/reports` with respond.io activity cross-check, 5-tab Excel export |

## Setup, step by step

### 1. Create the Supabase project
1. supabase.com > New project. Keep the database password somewhere safe.
2. **Authentication > Providers > Email**: turn **off** "Allow new users to sign up". Admins create accounts inside the app.

### 2. Run the migrations (SQL Editor, in this order)
Open each file from `supabase/migrations/`, paste it into the SQL Editor and run it. Wait for "Success" before the next one.

| Order | File | Note |
|---|---|---|
| 1 | `0001_core.sql` | profiles, branding, audit log, channels |
| 2 | `0002_services_visa.sql` | services and visa documents |
| 3 | `0003_visa_manager_role.sql` | **run on its own.** Postgres will not use a new role value until it is saved |
| 4 | `0004_visa_cases.sql` | Kuwaiti templates and the case workflow |
| 5 | `0005_chat.sql` | chat, attachments, direct messages |
| 6 | `0006_roster_breaks_swaps.sql` | roster, breaks, swaps |
| 7 | `0007_submissions_inquiries_performance.sql` | submissions, inquiries, respond.io data |
| 8 | `0008_ai.sql` | AI evaluations and assistant log |
| 9 | `0009_daily_conversation_report.sql` | admin-only daily conversation report |
| 10 | `0010_visa_handover_statuses.sql` | **run on its own, before 0011**: adds the `booked` and `client_notified` statuses |
| 11 | `0011_handover_attendance_translations_reports.sql` | visa handover, no Visa team leader, attendance, translation cache, respond.io activity log |
| 12 | `0012_seed_kuwaiti_visa_templates.sql` | the 71 Kuwaiti visa templates (safe to re-run; regenerate with `node scripts/gen-visa-seed.mjs`) |
| 13 | `0013_safe_signup.sql` | new accounts get their role only from the server (also turn off public sign-ups: Authentication > Sign In / Providers > Allow new users to sign up) |
| 14 | `0014_data_api_grants.sql` | gives the app's login roles access to the tables (newer Supabase projects leave this off; row-level security still applies) |
| 15 | `0015_daily_sheet.sql` | sales daily sheet (`/daily-sheet`): leads imported from respond.io (mobile, country, source and request are read-only for agents), agents fill status, guests, services, sold service and quantity, follow-up date and comments; any empty field needs a reason before Submit; sales agents cannot clock out until the day's sheet is submitted; team leaders and admin can reopen; Excel download in the team's sheet layout. Sample data: `supabase/seed/sample_daily_sheet.sql` |
| 16 | `0016_targets_tasks_followups.sql` | dashboard: monthly sales targets per agent (set by admin, management or the sales team leader), tasks assigned to staff (assignee can only tick done), client follow-ups from the daily sheet that can be closed after the sheet is submitted. Sample data: `supabase/seed/sample_dashboard.sql` |

Afterwards check **Storage**: you should see four buckets, all private except `branding`: `branding`, `visa-docs`, `case-files`, `chat-media`. Check **Database > Publications > supabase_realtime**: `messages`, `shifts`, `break_requests`, `shift_swaps`, `inquiries`, `inquiry_messages` should be listed (the migrations add them).

### 3. Create your admin account
Authentication > Users > Add user (tick **Auto Confirm User**). Then in the SQL Editor:
```sql
update profiles set role='admin', department='management', full_name='Mohamed Rizk'
where id = (select id from auth.users where email='you@company.com');
```

### 4. Add your environment variables
Copy `.env.local.example` to `.env.local` and fill in the four values (Supabase URL, anon key, service role key, and an AI key: `GEMINI_API_KEY` or `ANTHROPIC_API_KEY`).

### 5. Run it locally
```bash
npm install
npm run dev        # http://localhost:3000
npm run typecheck  # optional
npm test           # optional: parser, comparison and AI-loop tests
```

### 6. Deploy to Vercel
1. Push this folder to a GitHub repository.
2. vercel.com > Add New > Project > import the repository. Framework: Next.js (auto-detected).
3. Add the same four environment variables under Settings > Environment Variables (Production and Preview). Keep `SUPABASE_SERVICE_ROLE_KEY` and the AI key as server-only values.
4. Deploy. Then in Supabase **Authentication > URL Configuration**, set **Site URL** to your Vercel address.
5. Sign in on the live address with the admin account.

### 7. First-day checklist inside the app
1. Users & roles: create the team. For every agent, fill in **respond.io name** exactly as it appears in the respond.io export (this links imports to accounts).
2. Branding: upload the logo (a transparent PNG or SVG works best).
3. Roster > Manage shifts: schedule the week.
4. Visa templates: add each country (documents, photo specs, client details).
5. Breaks and swaps: decide whether swaps need team leader sign-off (off by default).
6. Performance > Import: upload the first respond.io report (a day, week, month or year).

## Live deployment

The app runs on Vercel at https://sawah-hub.vercel.app (project `sawah-hub`, team `rizk13`), using the Supabase project `smgkpqurlfcqveosgvgd`.
Every push to `main` deploys to that address automatically; pushes to other branches get a private preview link.
Environment variables live in Vercel under Settings > Environment Variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and an AI key). Changing one needs a redeploy to take effect.

AI service: with `GEMINI_API_KEY` the app uses Google Gemini (`gemini-flash-latest` for analysis, the assistant and the briefing; `gemini-flash-lite-latest` for translation; override with `GEMINI_MODEL` / `GEMINI_FAST_MODEL`). With `ANTHROPIC_API_KEY` it uses Claude (`claude-sonnet-4-6`, `claude-haiku-4-5`); Anthropic wins if both are set. The switch lives in `src/lib/ai/provider.ts`. Gemini's free tier may use what is sent to improve Google's products, so use it with test data only; a paid Gemini key or an Anthropic key does not have that limit.

## Daily conversation report (admin only)
Daily submissions > **Daily conversation report**. Add your own report each day by uploading an `.xlsx` or `.csv` export, or by selecting the cells in Google Sheets or Excel (with the header row), copying and pasting them. Required columns: `User`, `Conversations Assigned`, `Average First Assignment to First Response Time`, `Comment` ("Comments" also works). Durations can be `00:00:48`, `01:10`, `1m 10s` or Excel time values.
* Rows are matched to accounts by the respond.io name (then by full name). Saving the same date again replaces that day.
* The page compares your **Conversations Assigned** with the sales team's **chats handled** for the same date (team total and agent by agent, "matches" = within 10%), shows sales added, flags agents with no daily submission, and shows the first-response time against the previous saved report (lower is better). Rows for other departments or unmatched users are listed separately.
* The data is private to the admin account (database rule), and every import is audit-logged.

## Reports center notes
- The respond.io activity log is uploaded per day on `/admin/reports` with the columns **User**, **First Activity** and optional **Last Activity** (Cairo time). Without it, only hub clock-ins are reported.
- CSAT is not in the respond.io export, so it is not in the report.

## Rules worth knowing
* **Direct messages are private.** Only the two people can read a thread (database rule). Admins have only an audited review (`/direct-messages/review`): a written reason is required and every use is logged. The AI assistant and any future search cannot reach DMs.
* **Breaks** go only to a team leader of that department who is currently in shift (or an admin). **Swaps** change the roster when the colleague accepts, or after team leader sign-off if the admin setting is on. Both are recorded.
* **Shift times are Cairo time.** An end time at or before the start means the shift ends the next day.
* **respond.io import** needs these 16 columns exactly: User, Team, Conversations Assigned, Conversations Closed, Unique Contacts Closed, Messages Sent, Comments, Average First Response Time, Average First Assignment to First Response Time, Average Response Time, Average Resolution Time, Average First Assignment to Close Time, Average Last Assignment to Close Time, Max Resolution Time, Max First Assignment to Close Time, Max Last Assignment to Close Time. Optional extra columns: Snoozed Chats, Improperly Answered Chats, Mentor Notes. Durations (`HH:MM:SS`, `MM:SS`, `2m 35s`, `1h 5m`, Excel time) are stored as seconds. Importing the same period again replaces it.
* **Comparisons:** time metrics are better when they go down; team averages are weighted by conversations assigned.
* **AI:** numbers are computed by the app; the AI only interprets them. The assistant is read-only and limited to fixed lookups.
* **Demo mode:** without Supabase keys the app opens with sample data only; the modules ask for the connection.
* **Arabic:** the EN/عربي button switches the whole interface to Modern Standard Arabic, right to left. Shell strings live in `src/lib/i18n.ts`; every other screen string is translated on the page from `src/lib/ar-dict.ts` (`ArabicDom`). User content (chat messages, notes, Markdown) stays as typed. After adding screen text, run `npx tsx scripts/extract-ui-strings.ts --missing` and add the Arabic; `tests/arabic.test.ts` fails until you do.
* **Services tab:** removed (not needed). The `services` table stays in the database for now.

## Security notes
* Everything is enforced by Postgres row-level security first; hiding menu items is only cosmetic.
* `xlsx@0.18.5` (SheetJS from npm) is used to read imports. It is only reachable by admins, and files are limited to 4 MB, but SheetJS publishes a newer release on its own site; consider switching to it (see docs.sheetjs.com, "Installation").
* Anyone with access to your Supabase project or service-role key can read the database, including DMs. Restrict that access.

## Tests
`supabase/tests/` holds the Postgres harness used to check the migrations against a mocked Supabase auth/storage (289 checks across `rls_check.sh`, `rls_check_phase4_6.sh`, `rls_check_daily_report.sh`, `rls_check_final.sh` and `rls_check_daily_sheet.sh`; run `setup_db.sh` before each). `tests/features.test.ts` covers visa alerts, clock-in, report flags, the workbook, the activity import, Arabic coverage and the seed. `tests/unit.test.ts` covers the importer, durations, period maths, comparisons and the AI tool loop. `tests/ai-provider.test.ts` covers the Gemini/Claude switch; `tests/daily-sheet.test.ts` covers the daily sheet rules and Excel layout; `tests/dashboard.test.ts` covers the chart data and target pace; `tests/arabic.test.ts` checks that every screen string has standard Arabic and that no Egyptian dialect is left.
