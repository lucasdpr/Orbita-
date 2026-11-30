// Bingo ao vivo. O estado (rodada, números sorteados, quem fez bingo) fica numa mensagem do bot no canal
// escondido "bingo-sorteio" (não temos banco de dados). Todo mundo lê; só a staff sorteia.
//   GET                               -> { round, drawn, winners, at }
//   POST {action:"bingo"}             -> jogador (logado com Discord) grita BINGO: o servidor confere a cartela de verdade
//   POST {action:"draw"|"new"|"check", round?} -> staff (logada, com Administrador ou Gerenciar mensagens no servidor)
// A cartela vem do ID da conta do Discord (não do nome): ninguém pega a cartela de outra pessoa.
const crypto = require('crypto');
const G = require('./_bingo');
const SES = require('./_session');
const API = 'https://discord.com/api/v10';
const MARK = 'BINGO_STATE ';
let cache = { at: 0, guild: null, chan: null, msg: null };

const dc = async (path, method = 'GET', body) => {
  const r = await fetch(API + path, { method, headers: { Authorization: 'Bot ' + process.env.DISCORD_BOT_TOKEN, 'User-Agent': 'DiscordBot (https://orbita-blue-psi.vercel.app, 1.0)', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) { const e = new Error('discord ' + r.status); e.status = r.status; throw e; }
  return r.status === 204 ? null : r.json();
};

// acha o canal "bingo-sorteio" e a mensagem de estado do bot (guardados enquanto a função está "quente")
async function locate() {
  if (cache.chan && cache.msg && Date.now() - cache.at < 10 * 60e3) return cache;
  let guild = process.env.DISCORD_GUILD_ID;
  if (!guild) { const gs = await dc('/users/@me/guilds'); const g = gs.find(x => /[oó]rbita/i.test(x.name || '')) || gs[0]; guild = g && g.id; }
  const chans = await dc(`/guilds/${guild}/channels`);
  const ch = chans.find(c => c.type === 0 && G.key(c.name).includes('bingosorteio'));
  if (!ch) throw Object.assign(new Error('canal bingo-sorteio não encontrado'), { status: 503 });
  const me = await dc('/users/@me');
  const msgs = await dc(`/channels/${ch.id}/messages?limit=50`);
  let msg = msgs.find(m => m.author.id === me.id && (m.content || '').startsWith(MARK));
  if (!msg) msg = await dc(`/channels/${ch.id}/messages`, 'POST', { content: MARK + JSON.stringify({ round: '', drawn: [], winners: [], at: Date.now() }) });
  cache = { at: Date.now(), guild, chan: ch.id, msg: msg.id };
  return cache;
}
async function load() {
  const c = await locate();
  const m = await dc(`/channels/${c.chan}/messages/${c.msg}`);
  try { const s = JSON.parse(m.content.slice(MARK.length)); return { round: s.round || '', mode: G.MODES[s.mode] ? s.mode : 'cheia', drawn: Array.isArray(s.drawn) ? s.drawn : [], ended: !!s.ended, winners: Array.isArray(s.winners) ? s.winners : [], at: s.at || 0 }; }
  catch { return { round: '', mode: 'cheia', drawn: [], winners: [], at: 0 }; }
}
async function save(s) {
  const c = await locate();
  s.at = Date.now();
  await dc(`/channels/${c.chan}/messages/${c.msg}`, 'PATCH', { content: MARK + JSON.stringify(s) });
  return s;
}
// staff = algum cargo da pessoa tem Administrador (8) ou Gerenciar mensagens (8192)
async function isStaff(userId) {
  const c = await locate();
  const [m, roles] = await Promise.all([dc(`/guilds/${c.guild}/members/${userId}`).catch(() => null), dc(`/guilds/${c.guild}/roles`)]);
  if (!m) return false;
  const strong = new Set(roles.filter(r => { const p = BigInt(r.permissions || 0); return (p & 8n) || (p & 8192n); }).map(r => r.id));
  return m.roles.some(id => strong.has(id));
}
const clean = s => String(s || '').replace(/[\u0000-\u001f<>@`]/g, '').trim().slice(0, 40);

module.exports = async (req, res) => {
  if (!process.env.DISCORD_BOT_TOKEN) return res.status(503).json({ ok: false, error: 'falta DISCORD_BOT_TOKEN' });
  try {
    if (req.method === 'GET') {
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=2, stale-while-revalidate=4');
      const st = await load(); st.winners = st.winners.map(w => ({ name: w.name, avatar: w.avatar || null, wins: w.wins, n: w.n }));
      return res.status(200).json({ ok: true, ...st });
    }
    if (req.method !== 'POST') return res.status(405).end();
    res.setHeader('Cache-Control', 'no-store');
    let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } } b = b || {};

    const me = SES.getSession(req);
    if (!me) return res.status(401).json({ ok: false, login: true, error: 'entre com sua conta do Discord' });

    if (b.action === 'bingo') {
      if (!me.member) return res.status(403).json({ ok: false, error: 'só quem está no servidor da Órbita pode jogar' });
      const s = await load();
      if (!s.round) return res.status(200).json({ ok: false, error: 'a rodada ainda não começou' });
      const wins = G.winsFor(G.cardFor(me.id, s.round), s.drawn);
      if (!G.wonMode(wins, s.mode)) return res.status(200).json({ ok: false, valid: false, error: `Ainda não deu bingo: nesta rodada vale ${G.MODES[s.mode]}.` });
      if (!s.winners.some(w => w.id === me.id)) { s.winners.push({ id: me.id, name: clean(me.name), avatar: /^https:\/\/cdn\.discordapp\.com\//.test(me.avatar || '') ? me.avatar : null, wins, n: s.drawn.length }); s.winners = s.winners.slice(0, 20); s.ended = true; await save(s); }   // primeiro bingo encerra a rodada (empate no mesmo número também vale)
      return res.status(200).json({ ok: true, valid: true, wins });
    }

    // daqui para baixo: só a staff
    if (!(await isStaff(me.id))) return res.status(403).json({ ok: false, error: 'só a staff pode sortear' });
    const s = await load();
    if (b.action === 'new') {
      const round = clean(b.round);
      if (!G.key(round)) return res.status(400).json({ ok: false, error: 'digite o código da rodada' });
      const mode = G.MODES[b.mode] ? b.mode : 'cheia';
      return res.status(200).json({ ok: true, ...(await save({ round, mode, drawn: [], winners: [], ended: false })) });
    }
    if (b.action === 'draw') {
      if (!s.round) return res.status(400).json({ ok: false, error: 'comece uma rodada primeiro' });
      if (s.ended) return res.status(400).json({ ok: false, error: 'o bingo desta rodada já terminou: comece uma nova rodada' });
      const left = []; for (let n = 1; n <= 75; n++) if (!s.drawn.includes(n)) left.push(n);
      if (!left.length) return res.status(200).json({ ok: true, ...s });
      s.drawn.push(left[crypto.randomInt(left.length)]);
      return res.status(200).json({ ok: true, ...(await save(s)) });
    }
    if (b.action === 'check') return res.status(200).json({ ok: true, staff: true });
    return res.status(400).json({ ok: false, error: 'ação desconhecida' });
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(e.status === 503 ? 503 : 502).json({ ok: false, error: e.message });
  }
};
