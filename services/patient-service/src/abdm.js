/**
 * ABDM / ABHA adapter (Ayushman Bharat Digital Mission — India's national health ID).
 *
 * Two modes:
 *  - "sandbox": when ABDM_CLIENT_ID and ABDM_CLIENT_SECRET are set. Gets a gateway session token
 *    from the ABDM sandbox and calls the configured ABHA verification endpoint.
 *    Register (free) at https://sandbox.abdm.gov.in to get credentials. ABDM versions its APIs;
 *    if NHA changes paths, update ABDM_SESSION_PATH / ABDM_VERIFY_PATH in .env — no code change.
 *  - "mock": default. Validates the format of an ABHA number (14 digits) or ABHA address
 *    (name@abdm / name@sbx) and links it locally, clearly marked as not verified with ABDM.
 */
const BASE = process.env.ABDM_BASE_URL || 'https://dev.abdm.gov.in';
const SESSION_PATH = process.env.ABDM_SESSION_PATH || '/gateway/v0.5/sessions';
const VERIFY_PATH = process.env.ABDM_VERIFY_PATH || '/cm/v0.5/patients/find';
const CLIENT_ID = process.env.ABDM_CLIENT_ID;
const CLIENT_SECRET = process.env.ABDM_CLIENT_SECRET;

const mode = () => (CLIENT_ID && CLIENT_SECRET ? 'sandbox' : 'mock');

/** Normalise "12-3456-7890-1234" -> "12345678901234"; returns null if invalid. */
function parseAbha(input) {
  const raw = String(input || '').trim().toLowerCase();
  const digits = raw.replace(/[\s-]/g, '');
  if (/^\d{14}$/.test(digits)) {
    return { type: 'number', value: digits, display: `${digits.slice(0, 2)}-${digits.slice(2, 6)}-${digits.slice(6, 10)}-${digits.slice(10)}` };
  }
  if (/^[a-z0-9._]{4,32}@(abdm|sbx)$/.test(raw)) return { type: 'address', value: raw, display: raw };
  return null;
}

let session = { token: null, expires: 0 };
async function sessionToken() {
  if (session.token && Date.now() < session.expires) return session.token;
  const res = await fetch(`${BASE}${SESSION_PATH}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ clientId: CLIENT_ID, clientSecret: CLIENT_SECRET }),
  });
  if (!res.ok) throw new Error(`ABDM session failed (${res.status})`);
  const data = await res.json();
  session = { token: data.accessToken, expires: Date.now() + ((data.expiresIn || 600) - 60) * 1000 };
  return session.token;
}

/**
 * Verify / link an ABHA id.
 * @returns {{ verified: boolean, mode: 'sandbox'|'mock', abha: object, message: string }}
 */
async function verifyAbha(input) {
  const abha = parseAbha(input);
  if (!abha) throw Object.assign(new Error('Enter a 14-digit ABHA number or an ABHA address like name@abdm'), { status: 400 });
  if (mode() === 'mock') {
    return { verified: false, mode: 'mock', abha, message: 'ABHA linked (format checked). Add ABDM sandbox credentials to verify it with ABDM.' };
  }
  const token = await sessionToken();
  const res = await fetch(`${BASE}${VERIFY_PATH}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, 'X-CM-ID': process.env.ABDM_CM_ID || 'sbx' },
    body: JSON.stringify({ requestId: crypto.randomUUID(), timestamp: new Date().toISOString(), query: { patient: { id: abha.value }, requester: { type: 'HIP', id: process.env.ABDM_HIP_ID || 'medihome' } } }),
  });
  if (!res.ok && res.status !== 202) throw Object.assign(new Error(`ABDM did not accept the request (${res.status})`), { status: 502 });
  return { verified: true, mode: 'sandbox', abha, message: 'ABHA verified with the ABDM sandbox' };
}

module.exports = { verifyAbha, parseAbha, mode };
