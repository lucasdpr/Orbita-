// "Entrar com Discord" (OAuth2, escopo "identify": só nome, foto e id; nada de e-mail, mensagens ou servidores).
//   /api/auth?step=login&back=/bingo  -> manda para o Discord
//   /api/auth?step=callback           -> o Discord volta aqui com ?code; cria a sessão e volta para "back"
//   /api/auth?step=me                 -> { user } ou { user: null }
//   /api/auth?step=logout             -> sai e volta para "back"
// Precisa no Vercel: DISCORD_CLIENT_SECRET (do portal do bot) e SESSION_SECRET.
const crypto = require('crypto');
const S = require('./_session');
const DB = require('./_db');
const API = 'https://discord.com/api/v10';
const CLIENT_ID = process.env.DISCORD_CLIENT_ID || '1574944358103257178';
const SITE = 'https://orbita-blue-psi.vercel.app';
const REDIRECT = SITE + '/api/auth?step=callback';
const safeBack = b => (typeof b === 'string' && /^\/[A-Za-z0-9_\-/#?=&.]*$/.test(b) && !b.startsWith('//')) ? b : '/';

async function guildMember(userId) {
  const token = process.env.DISCORD_BOT_TOKEN; if (!token) return null;
  let guild = process.env.DISCORD_GUILD_ID;
  const h = { Authorization: 'Bot ' + token, 'User-Agent': 'DiscordBot (' + SITE + ', 1.0)' };
  if (!guild) { const gs = await (await fetch(API + '/users/@me/guilds', { headers: h })).json(); const g = (gs || []).find(x => /[oó]rbita/i.test(x.name || '')) || (gs || [])[0]; guild = g && g.id; }
  const r = await fetch(`${API}/guilds/${guild}/members/${userId}`, { headers: h });
  return r.ok ? r.json() : null;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const q = req.query || {};
  const step = q.step;
  const redirect = to => { res.statusCode = 302; res.setHeader('Location', to); return res.end(); };

  if (step === 'me') return res.status(200).json({ user: S.getSession(req) || null });

  // ---- login por código (para o app instalado no iPhone, onde a página do Discord pode não voltar logada)
  // 1) o app pede um código; 2) a pessoa digita /entrar CÓDIGO no Discord; 3) o app confere e entra.
  if (step === 'code_new' && req.method === 'POST') {
    const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0'), nonce = crypto.randomBytes(16).toString('hex');
    await DB.sql("delete from login_codes where created < now() - interval '1 hour'").catch(() => {});
    await DB.sql('insert into login_codes (code, nonce) values ($1, $2) on conflict (code) do update set nonce = excluded.nonce, user_id = null, used = false, created = now()', [code, nonce]);
    return res.status(200).json({ ok: true, code, nonce });
  }
  if (step === 'code_check') {
    const code = String(q.code || '').replace(/\D/g, ''), nonce = String(q.nonce || '');
    // o "nonce" fica só no aparelho que pediu o código: ninguém consegue entrar com o código de outra pessoa
    const [r] = await DB.sql(`update login_codes set used = true where code = $1 and nonce = $2 and user_id is not null and not used
      and created > now() - interval '10 minutes' returning user_id, name, avatar, member`, [code, nonce]);
    if (!r) return res.status(200).json({ ok: false, waiting: true });
    S.startSession(res, { id: r.user_id, name: r.name, avatar: r.avatar, member: r.member === true || r.member === 't' || r.member === 'true' });
    return res.status(200).json({ ok: true });
  }
  if (step === 'logout') { S.endSession(res); return redirect(safeBack(q.back)); }

  if (!process.env.DISCORD_CLIENT_SECRET || !process.env.SESSION_SECRET) return res.status(503).send('Login com Discord ainda não configurado (falta DISCORD_CLIENT_SECRET ou SESSION_SECRET no Vercel).');

  if (step === 'login') {
    const state = crypto.randomBytes(16).toString('hex');
    // linked=1: também pede para atualizar os Cargos Vinculados (foguetes, sequência, recrutas, eventos)
    const linked = q.linked === '1';
    S.setCookie(res, 'orbita_state', state + '|' + safeBack(linked && !q.back ? '/#perfil' : q.back), 600);
    const scope = linked ? 'identify role_connections.write' : 'identify';
    return redirect(`https://discord.com/oauth2/authorize?client_id=${CLIENT_ID}&response_type=code&scope=${encodeURIComponent(scope)}${linked ? '' : '&prompt=none'}&redirect_uri=${encodeURIComponent(REDIRECT)}&state=${state}`);
  }

  if (step === 'callback') {
    const [state, back] = String(S.cookies(req).orbita_state || '').split('|');
    S.setCookie(res, 'orbita_state', '', 0);
    if (!q.code || !state || q.state !== state) return redirect(safeBack(back) + (safeBack(back).includes('?') ? '&' : '?') + 'login=erro');
    try {
      const tok = await fetch('https://discord.com/api/oauth2/token', {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: process.env.DISCORD_CLIENT_SECRET, grant_type: 'authorization_code', code: String(q.code), redirect_uri: REDIRECT })
      }).then(r => r.json());
      if (!tok.access_token) throw new Error('sem token');
      const u = await fetch(API + '/users/@me', { headers: { Authorization: 'Bearer ' + tok.access_token } }).then(r => r.json());
      if (!u.id) throw new Error('sem usuário');
      const m = await guildMember(u.id).catch(() => null);
      const avatar = u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=128` : null;
      const name = (m && m.nick) || u.global_name || u.username;
      S.startSession(res, { id: u.id, name, avatar, member: !!m });
      // autorizou os Cargos Vinculados? guarda o acesso (criptografado) e já manda os números atuais
      if (m && String(tok.scope || '').includes('role_connections.write') && process.env.DATABASE_URL) {
        try {
          await DB.ensurePlayer({ id: u.id, name, avatar });
          await DB.sql('update players set oauth = $2 where user_id = $1', [u.id, DB.seal({ access: tok.access_token, refresh: tok.refresh_token, exp: Date.now() + tok.expires_in * 1000 })]);
          await DB.pushLinked(u.id, name);
        } catch (e) { /* o login continua mesmo se isso falhar */ }
      }
      return redirect(safeBack(back));
    } catch (e) {
      return redirect(safeBack(back) + (safeBack(back).includes('?') ? '&' : '?') + 'login=erro');
    }
  }
  return res.status(400).json({ error: 'passo desconhecido' });
};
