// Sessão do "Entrar com Discord": cookie assinado (HMAC-SHA256 com SESSION_SECRET), só leitura no servidor.
// Guarda só id, nome e foto da pessoa. Nada de token do Discord no cookie.
const crypto = require('crypto');
const COOKIE = 'orbita_s';
const MAX_AGE = 7 * 24 * 3600;   // 7 dias

const b64 = b => Buffer.from(b).toString('base64url');
const sign = data => crypto.createHmac('sha256', process.env.SESSION_SECRET || '').update(data).digest('base64url');

function cookies(req) {
  const out = {};
  String((req.headers && req.headers.cookie) || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return out;
}
function encode(obj) { const data = b64(JSON.stringify(obj)); return data + '.' + sign(data); }
function decode(token) {
  if (!process.env.SESSION_SECRET || !token || token.indexOf('.') < 0) return null;
  const [data, sig] = token.split('.');
  const want = sign(data);
  if (!sig || sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  try { const o = JSON.parse(Buffer.from(data, 'base64url').toString()); return o.exp > Date.now() / 1000 ? o : null; } catch { return null; }
}
const getSession = req => decode(cookies(req)[COOKIE]);
const setCookie = (res, name, value, maxAge) => {
  const prev = res.getHeader('Set-Cookie'); const list = Array.isArray(prev) ? prev : prev ? [prev] : [];
  list.push(`${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`);
  res.setHeader('Set-Cookie', list);
};
const startSession = (res, user) => setCookie(res, COOKIE, encode({ ...user, exp: Math.floor(Date.now() / 1000) + MAX_AGE }), MAX_AGE);
const endSession = res => setCookie(res, COOKIE, '', 0);

module.exports = { getSession, startSession, endSession, setCookie, cookies, encode, decode };
