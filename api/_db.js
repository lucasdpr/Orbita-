// Banco (Neon Postgres pela API HTTP, sem dependências) + Cargos Vinculados do Discord (Linked Roles).
const crypto = require('crypto');
const API = 'https://discord.com/api/v10';
const CLIENT_ID = process.env.DISCORD_CLIENT_ID || '1574944358103257178';

async function sql(query, params = []) {
  const cs = process.env.DATABASE_URL; if (!cs) throw Object.assign(new Error('banco não configurado'), { status: 503 });
  const r = await fetch(`https://${new URL(cs).hostname}/sql`, { method: 'POST', headers: { 'Neon-Connection-String': cs, 'Content-Type': 'application/json' }, body: JSON.stringify({ query, params }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('banco: ' + (j.message || r.status));
  return j.rows || [];
}

// dia de hoje e de ontem no horário de Brasília (AAAA-MM-DD)
const dayBR = (offset = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(Date.now() + offset * 864e5));
const isoDay = v => (v ? String(v).slice(0, 10) : null);

// tokens do Discord guardados criptografados (AES-256-GCM com chave derivada do SESSION_SECRET)
const KEY = () => crypto.createHash('sha256').update('orbita-oauth|' + (process.env.SESSION_SECRET || '')).digest();
function seal(obj) { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', KEY(), iv); const enc = Buffer.concat([c.update(JSON.stringify(obj)), c.final()]); return [iv, c.getAuthTag(), enc].map(b => b.toString('base64url')).join('.'); }
function unseal(s) { try { const [iv, tag, enc] = String(s).split('.').map(x => Buffer.from(x, 'base64url')); const d = crypto.createDecipheriv('aes-256-gcm', KEY(), iv); d.setAuthTag(tag); return JSON.parse(Buffer.concat([d.update(enc), d.final()]).toString()); } catch { return null; } }

async function ensurePlayer(me) {
  await sql(`insert into players (user_id, name, avatar) values ($1, $2, $3)
    on conflict (user_id) do update set name = excluded.name, avatar = excluded.avatar, updated = now()`,
    [me.id, String(me.name || '').slice(0, 40), /^https:\/\/cdn\.discordapp\.com\//.test(me.avatar || '') ? me.avatar : null]);
}

// quantas pessoas entraram pelo convite pessoal (lê os convites do canal com o bot; guarda 60 s)
let invCache = { at: 0, ch: '', map: {} };
async function inviteUses(channel) {
  if (!channel) return {};
  if (invCache.ch === channel && Date.now() - invCache.at < 60e3) return invCache.map;
  const r = await fetch(`${API}/channels/${channel}/invites`, { headers: { Authorization: 'Bot ' + process.env.DISCORD_BOT_TOKEN, 'User-Agent': 'DiscordBot (https://orbita-blue-psi.vercel.app, 1.0)' } });
  if (!r.ok) return invCache.ch === channel ? invCache.map : {};
  const map = Object.fromEntries((await r.json()).map(i => [i.code, i.uses || 0]));
  invCache = { at: Date.now(), ch: channel, map };
  return map;
}
async function recruitsOf(userId) {
  const [p] = await sql('select invite_code, invite_channel from players where user_id = $1', [userId]);
  if (!p || !p.invite_code) return 0;
  return +((await inviteUses(p.invite_channel))[p.invite_code] || 0);
}

// números que vão para os Cargos Vinculados (até 5 por app)
async function statsOf(userId, recruits) {
  const [p] = await sql(`select streak::int as streak, rockets::int as rockets,
      (select count(*)::int from attendance where user_id = $1) as eventos from players where user_id = $1`, [userId]);
  return { foguetes: +(p && p.rockets) || 0, sequencia: +(p && p.streak) || 0, eventos: +(p && p.eventos) || 0, recrutas: +recruits || 0 };
}

// atualiza o "cargo vinculado" da pessoa no Discord (se ela autorizou). Erros não derrubam a ação principal.
async function pushLinked(userId, name, recruits) {
  try {
    const [row] = await sql('select oauth from players where user_id = $1', [userId]);
    let tok = row && row.oauth ? unseal(row.oauth) : null; if (!tok) return false;
    if (Date.now() > tok.exp - 60e3) {   // renova o token vencido
      const r = await fetch('https://discord.com/api/oauth2/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: process.env.DISCORD_CLIENT_SECRET || '', grant_type: 'refresh_token', refresh_token: tok.refresh }) }).then(r => r.json());
      if (!r.access_token) { await sql('update players set oauth = null where user_id = $1', [userId]); return false; }
      tok = { access: r.access_token, refresh: r.refresh_token, exp: Date.now() + r.expires_in * 1000 };
      await sql('update players set oauth = $2 where user_id = $1', [userId, seal(tok)]);
    }
    const st = await statsOf(userId, recruits === undefined ? await recruitsOf(userId).catch(() => 0) : recruits);
    const res = await fetch(`${API}/users/@me/applications/${CLIENT_ID}/role-connection`, { method: 'PUT', headers: { Authorization: 'Bearer ' + tok.access, 'Content-Type': 'application/json' },
      body: JSON.stringify({ platform_name: 'Órbita', platform_username: String(name || '').slice(0, 100), metadata: Object.fromEntries(Object.entries(st).map(([k, v]) => [k, String(v)])) }) });
    return res.ok;
  } catch { return false; }
}

module.exports = { inviteUses, recruitsOf, sql, dayBR, isoDay, seal, unseal, ensurePlayer, statsOf, pushLinked, CLIENT_ID };
