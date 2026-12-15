import 'server-only';
import { createSign } from 'node:crypto';
import type { Sheet } from './reports';

// Direct export to Google Sheets with a service account (no extra packages):
// GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY (PEM, \n escapes allowed) and GOOGLE_SHARE_WITH (email that gets edit access).
export const googleConfigured = () => !!(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && process.env.GOOGLE_PRIVATE_KEY && process.env.GOOGLE_SHARE_WITH);
const b64 = (x: string | Buffer) => Buffer.from(x).toString('base64url');

async function accessToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const head = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64(JSON.stringify({ iss: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL, scope: 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 600 }));
  const sig = createSign('RSA-SHA256').update(`${head}.${claim}`).sign(process.env.GOOGLE_PRIVATE_KEY!.replace(/\\n/g, '\n'));
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claim}.${b64(sig)}` }) });
  const j = await r.json(); if (!r.ok || !j.access_token) throw new Error(`Google sign-in failed: ${j.error_description ?? j.error ?? r.status}`);
  return j.access_token;
}
async function g(url: string, token: string, body: unknown) {
  const r = await fetch(url, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(`Google API error ${r.status}: ${j?.error?.message ?? ''}`); return j;
}
export async function createGoogleSheet(title: string, sheets: Sheet[]): Promise<string> {
  const token = await accessToken();
  const ss = await g('https://sheets.googleapis.com/v4/spreadsheets', token, { properties: { title }, sheets: sheets.map((s) => ({ properties: { title: s.name, gridProperties: { frozenRowCount: 1 } } })) });
  await g(`https://sheets.googleapis.com/v4/spreadsheets/${ss.spreadsheetId}/values:batchUpdate`, token, {
    valueInputOption: 'RAW', data: sheets.map((s) => ({ range: `'${s.name}'!A1`, values: s.rows.map((r) => r.map((c) => (c == null ? '' : c))) })) });
  await g(`https://www.googleapis.com/drive/v3/files/${ss.spreadsheetId}/permissions?sendNotificationEmail=false`, token, { type: 'user', role: 'writer', emailAddress: process.env.GOOGLE_SHARE_WITH });
  return ss.spreadsheetUrl as string;
}
