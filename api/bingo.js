// Bingo ao vivo. Estado no Postgres (Neon): bingo_state (1 linha) + bingo_winners (1 linha por vencedor).
//   GET                                   -> { round, mode, drawn, ended, winners, at }
//   POST {action:"bingo"}                 -> jogador (logado) grita BINGO: o servidor confere a cartela de verdade
//   POST {action:"draw"|"new"|"check"}    -> staff (Administrador ou Gerenciar mensagens no servidor)
// Sem atropelos: cada vencedor é uma linha própria (empates no mesmo número entram todos), e o sorteio só grava
// se ninguém sorteou no mesmo instante (confere o tamanho da lista na mesma instrução).
const crypto = require('crypto');
const G = require('./_bingo');
const SES = require('./_session');
const DB = require('./_db');
const API = 'https://discord.com/api/v10';

const dc = async path => {
  const r = await fetch(API + path, { headers: { Authorization: 'Bot ' + process.env.DISCORD_BOT_TOKEN, 'User-Agent': 'DiscordBot (https://orbita-blue-psi.vercel.app, 1.0)' } });
  if (!r.ok) { const e = new Error('discord ' + r.status); e.status = r.status; throw e; }
  return r.json();
};
let GUILD = process.env.DISCORD_GUILD_ID || '';
async function guildId() { if (!GUILD) { const gs = await dc('/users/@me/guilds'); GUILD = ((gs || []).find(x => /[oó]rbita/i.test(x.name || '')) || gs[0] || {}).id; } return GUILD; }
async function isStaff(userId) {
  const g = await guildId();
  const [m, roles] = await Promise.all([dc(`/guilds/${g}/members/${userId}`).catch(() => null), dc(`/guilds/${g}/roles`)]);
  if (!m) return false;
  const strong = new Set(roles.filter(r => { const p = BigInt(r.permissions || 0); return (p & 8n) || (p & 8192n); }).map(r => r.id));
  return m.roles.some(id => strong.has(id));
}
const clean = s => String(s || '').replace(/[\u0000-\u001f<>@`]/g, '').trim().slice(0, 40);
const arr = v => Array.isArray(v) ? v.map(Number) : (typeof v === 'string' ? JSON.parse(v || '[]').map(Number) : []);
const bool = v => v === true || v === 't' || v === 'true';

async function load() {
  const [s] = await DB.sql(`select round, mode, drawn, ended, extract(epoch from at)::float8 as at from bingo_state where id = 1`);
  const st = s ? { round: s.round || '', mode: G.MODES[s.mode] ? s.mode : 'cheia', drawn: arr(s.drawn), ended: bool(s.ended), at: Math.round(+s.at * 1000) } : { round: '', mode: 'cheia', drawn: [], ended: false, at: 0 };
  const w = st.round ? await DB.sql('select name, avatar, wins, n::int as n from bingo_winners where round = $1 order by at limit 20', [st.round]) : [];
  st.winners = w.map(x => ({ name: x.name, avatar: x.avatar || null, wins: arr2(x.wins), n: +x.n }));
  return st;
}
const arr2 = v => Array.isArray(v) ? v : (typeof v === 'string' ? JSON.parse(v || '[]') : []);

module.exports = async (req, res) => {
  if (!process.env.DISCORD_BOT_TOKEN) return res.status(503).json({ ok: false, error: 'falta DISCORD_BOT_TOKEN' });
  try {
    if (req.method === 'GET') {
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=2, stale-while-revalidate=4');
      return res.status(200).json({ ok: true, ...(await load()) });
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
      const avatar = /^https:\/\/cdn\.discordapp\.com\//.test(me.avatar || '') ? me.avatar : null;
      // cada vencedor é uma linha própria: dois BINGOs no mesmo instante entram os dois
      await DB.sql(`insert into bingo_winners (round, user_id, name, avatar, wins, n) values ($1, $2, $3, $4, $5::jsonb, $6) on conflict do nothing`,
        [s.round, me.id, clean(me.name), avatar, JSON.stringify(wins), s.drawn.length]);
      await DB.sql(`update bingo_state set ended = true, at = now() where id = 1 and round = $1`, [s.round]);   // primeiro BINGO encerra a rodada
      return res.status(200).json({ ok: true, valid: true, wins });
    }

    // daqui para baixo: só a staff
    if (!(await isStaff(me.id))) return res.status(403).json({ ok: false, error: 'só a staff pode sortear' });
    if (b.action === 'check') return res.status(200).json({ ok: true, staff: true });
    if (b.action === 'new') {
      const round = clean(b.round), mode = G.MODES[b.mode] ? b.mode : 'cheia';
      if (!G.key(round)) return res.status(400).json({ ok: false, error: 'digite o código da rodada' });
      await DB.sql(`update bingo_state set round = $1, mode = $2, drawn = '[]'::jsonb, ended = false, at = now() where id = 1`, [round, mode]);
      await DB.sql('delete from bingo_winners where round = $1', [round]);   // reusar um código começa limpo
      return res.status(200).json({ ok: true, ...(await load()) });
    }
    if (b.action === 'draw') {
      for (let tries = 0; tries < 3; tries++) {
        const s = await load();
        if (!s.round) return res.status(400).json({ ok: false, error: 'comece uma rodada primeiro' });
        if (s.ended) return res.status(400).json({ ok: false, error: 'o bingo desta rodada já terminou: comece uma nova rodada' });
        const left = []; for (let n = 1; n <= 75; n++) if (!s.drawn.includes(n)) left.push(n);
        if (!left.length) return res.status(200).json({ ok: true, ...s });
        const pick = left[crypto.randomInt(left.length)];
        // só grava se a lista ainda tem o mesmo tamanho (ninguém sorteou junto); senão tenta de novo
        const done = await DB.sql(`update bingo_state set drawn = drawn || to_jsonb($1::int), at = now()
          where id = 1 and not ended and round = $2 and jsonb_array_length(drawn) = $3 returning 1`, [pick, s.round, s.drawn.length]);
        if (done.length) return res.status(200).json({ ok: true, ...(await load()) });
      }
      return res.status(409).json({ ok: false, error: 'outro sorteio aconteceu ao mesmo tempo: clique de novo' });
    }
    return res.status(400).json({ ok: false, error: 'ação desconhecida' });
  } catch (e) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(502).json({ ok: false, error: e.message });
  }
};
