// Google sign-in for sync. The app sends a Google ID token; this checks it with Google and returns
// a long-lived sync token "<sub>.<hmac>" signed with SYNC_SECRET (a random value set in the Vercel project).
// api/sync.mjs accepts that token (?g=) and keeps the person's data at g/<sha256(sub)>.json.
import { createHmac } from 'node:crypto';

const CLIENTS = ['816246219100-2jq51br26vmp7tf05t56u0dgfn6hcmn2.apps.googleusercontent.com', '816246219100-ctr2vk57rb2rtd73tj845mb4g8vnkchc.apps.googleusercontent.com'];
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Cache-Control': 'no-store' };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
export const secret = () => process.env.SYNC_SECRET || process.env.BLOB_READ_WRITE_TOKEN || '';
export const sign = sub => createHmac('sha256', secret()).update('6m-google:' + sub).digest('hex');

export function OPTIONS() { return new Response(null, { status: 204, headers: CORS }) }

export async function POST(req) {
  if (!secret()) return json({ error: 'storage not connected' }, 503);
  let idToken = ''; try { idToken = (await req.json()).idToken || '' } catch (e) { }
  if (!idToken || idToken.length > 5000) return json({ error: 'missing token' }, 400);
  const r = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken)).catch(() => null);
  if (!r || !r.ok) return json({ error: 'invalid token' }, 401);
  const t = await r.json();
  if (!CLIENTS.includes(t.aud) || !['accounts.google.com', 'https://accounts.google.com'].includes(t.iss) || String(t.email_verified) !== 'true' || !/^\d+$/.test(t.sub || '')) return json({ error: 'invalid token' }, 401);
  return json({ token: t.sub + '.' + sign(t.sub), email: t.email, name: t.name || '' });
}
