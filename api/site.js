// Interações do site para quem entrou com o Discord.
//   GET  ?a=me                     -> perfil (nível, dias na Órbita, cargos, aniversário)
//   POST ?a=bday   {d, m}          -> cadastra/altera o aniversário (mesmo registro do botão do Discord)
//   GET  ?a=polls                  -> votações abertas e recentes, com contagem e o meu voto
//   POST ?a=vote   {id, option}    -> vota (1 voto por pessoa, pode trocar enquanto estiver aberta)
//   POST ?a=poll   {title, options}-> staff cria votação;  POST ?a=close {id} -> staff encerra
//   GET  ?a=rsvp&keys=k1,k2        -> quem confirmou presença em cada evento
//   POST ?a=rsvp   {key, on}       -> "Eu vou!" / desistir
// Dados de votos e presença ficam no Postgres (Neon, DATABASE_URL). Aniversário segue no canal escondido do bot.
const S = require('./_session');
const B = require('./_birthdays');
const API = 'https://discord.com/api/v10';

const dc = async (path, method = 'GET', body) => {
  const r = await fetch(API + path, { method, headers: { Authorization: 'Bot ' + process.env.DISCORD_BOT_TOKEN, 'User-Agent': 'DiscordBot (https://orbita-blue-psi.vercel.app, 1.0)', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) { const e = new Error('discord ' + r.status); e.status = r.status; throw e; }
  return r.status === 204 ? null : r.json();
};
async function sql(query, params = []) {
  const cs = process.env.DATABASE_URL; if (!cs) throw Object.assign(new Error('banco não configurado'), { status: 503 });
  const r = await fetch(`https://${new URL(cs).hostname}/sql`, { method: 'POST', headers: { 'Neon-Connection-String': cs, 'Content-Type': 'application/json' }, body: JSON.stringify({ query, params }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('banco: ' + (j.message || r.status));
  return j.rows || [];
}
let G = { id: process.env.DISCORD_GUILD_ID || '', at: 0, chans: null, roles: null };
async function guild() {
  if (G.id && G.chans && Date.now() - G.at < 5 * 60e3) return G;
  if (!G.id) { const gs = await dc('/users/@me/guilds'); const g = gs.find(x => /[oó]rbita/i.test(x.name || '')) || gs[0]; G.id = g.id; }
  const [chans, roles] = await Promise.all([dc(`/guilds/${G.id}/channels`), dc(`/guilds/${G.id}/roles`)]);
  G = { id: G.id, at: Date.now(), chans, roles };
  return G;
}
const strongRoles = roles => new Set(roles.filter(r => { const p = BigInt(r.permissions || 0); return (p & 8n) || (p & 8192n); }).map(r => r.id));
const clean = (s, n) => String(s || '').replace(/[\u0000-\u001f<>@`]/g, '').trim().slice(0, n);
const LEVEL_RE = /(?:lvl|level|nivel)\s*(\d{1,4})/i;
const IDENT = /pronome|ele\/|ela\/|elu\/|lesbica|gay|bissexual|pansexual|arrom|hetero|cis|trans|binario|fluido|intersexo|femboy|tomboy|furry|twink|urso/i;

async function readBody(req) {
  let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } } return b || {};
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const a = (req.query || {}).a, me = S.getSession(req);
  const need = () => { if (!me) { res.status(401).json({ ok: false, login: true, error: 'entre com sua conta do Discord' }); return false; } if (!me.member) { res.status(403).json({ ok: false, error: 'só quem está no servidor da Órbita' }); return false; } return true; };
  try {
    // ---------- perfil ----------
    if (a === 'me') {
      if (!me) return res.status(200).json({ ok: true, user: null });
      const g = await guild();
      const m = await dc(`/guilds/${g.id}/members/${me.id}`).catch(() => null);
      if (!m) return res.status(200).json({ ok: true, user: { ...me, member: false } });
      const mine = g.roles.filter(r => m.roles.includes(r.id)).sort((x, y) => y.position - x.position);
      const lv = mine.map(r => { const k = String(r.name).normalize('NFKD').match(LEVEL_RE); return k ? { n: +k[1], name: String(r.name).replace(/【.*?】/g, '').split(':')[0].trim(), emoji: (String(r.name).match(/【\s*(.*?)\s*】/) || [])[1] || '⭐' } : null; }).filter(Boolean).sort((x, y) => y.n - x.n)[0] || null;
      const show = mine.filter(r => r.id !== g.id && !r.managed && !/[─━—]{3,}/.test(r.name) && !LEVEL_RE.test(String(r.name).normalize('NFKD')) && !/verificado|^【⚙️】/i.test(r.name)).slice(0, 14)
        .map(r => ({ name: String(r.name).normalize('NFKC').replace(/【.*?】/g, '').replace(/^[╴╶─\s]+/, '').trim(), emoji: (String(r.name).match(/【\s*(.*?)\s*】/) || [])[1] || '', ident: IDENT.test(String(r.name).normalize('NFKD').replace(/[̀-ͯ]/g, '')) }));
      let bday = null;
      const rec = g.chans.find(B.isRecordsChannel);
      if (rec) { const map = B.recordsMap(await B.readMessages(p => dc(p), rec.id), (await dc('/users/@me')).id, null); const b = map.get(me.id); if (b) bday = { d: b.d, m: b.m, monthName: B.MONTH_NAMES[b.m - 1], days: B.daysUntil(b, B.todayBR()) }; }
      const staff = m.roles.some(id => strongRoles(g.roles).has(id));
      return res.status(200).json({ ok: true, user: { ...me, member: true }, profile: { joined: m.joined_at, booster: m.premium_since || null, level: lv, roles: show, bday, staff } });
    }

    // ---------- aniversário pelo site ----------
    if (a === 'bday' && req.method === 'POST') {
      if (!need()) return;
      const body = await readBody(req), b = B.parseBirthday(`${+body.d}/${+body.m}`);
      if (!b) return res.status(400).json({ ok: false, error: 'data inválida' });
      const g = await guild(), rec = g.chans.find(B.isRecordsChannel); if (!rec) throw new Error('canal de registros não encontrado');
      const botId = (await dc('/users/@me')).id;
      const old = (await B.readMessages(p => dc(p), rec.id)).filter(x => x.author.id === botId && new RegExp(`^<@!?${me.id}>\\s`).test(x.content || ''));
      await dc(`/channels/${rec.id}/messages`, 'POST', { content: B.recordText(me.id, b), allowed_mentions: { parse: [] } });
      for (const x of old) await dc(`/channels/${rec.id}/messages/${x.id}`, 'DELETE');
      return res.status(200).json({ ok: true, bday: { d: b.d, m: b.m, monthName: B.MONTH_NAMES[b.m - 1], days: B.daysUntil(b, B.todayBR()) } });
    }

    // ---------- votações ----------
    if (a === 'polls') {
      const polls = await sql(`select p.id::int as id, p.title, p.options, p.open, p.created_at::text as created_at,
          coalesce((select json_agg(json_build_object('o', v.option, 'n', v.c)) from (select option, count(*)::int c from votes where poll_id = p.id group by option) v), '[]'::json) as counts,
          (select option::int from votes where poll_id = p.id and user_id = $1) as mine
        from polls p where p.open or p.created_at > now() - interval '30 days' order by p.open desc, p.id desc limit 10`, [me ? me.id : '']);
      const norm = v => typeof v === 'string' ? JSON.parse(v) : v;
      return res.status(200).json({ ok: true, polls: polls.map(p => { const opts = norm(p.options) || [], counts = norm(p.counts) || []; const votes = opts.map((_, i) => +((counts.find(c => +c.o === i) || {}).n || 0)); return { id: +p.id, title: p.title, options: opts, open: p.open === true || p.open === 't' || p.open === 'true', votes, total: votes.reduce((s, x) => s + x, 0), mine: p.mine === null || p.mine === undefined ? null : +p.mine }; }) });
    }
    if (a === 'vote' && req.method === 'POST') {
      if (!need()) return;
      const body = await readBody(req), id = +body.id, opt = +body.option;
      const [p] = await sql('select options, open from polls where id = $1', [id]);
      const opts = p ? (typeof p.options === 'string' ? JSON.parse(p.options) : p.options) : [];
      if (!p || !(p.open === true || p.open === 't' || p.open === 'true')) return res.status(400).json({ ok: false, error: 'votação encerrada' });
      if (!Number.isInteger(opt) || opt < 0 || opt >= opts.length) return res.status(400).json({ ok: false, error: 'opção inválida' });
      await sql('insert into votes (poll_id, user_id, option) values ($1, $2, $3) on conflict (poll_id, user_id) do update set option = excluded.option, at = now()', [id, me.id, opt]);
      return res.status(200).json({ ok: true });
    }
    if ((a === 'poll' || a === 'close') && req.method === 'POST') {
      if (!need()) return;
      const g = await guild(), m = await dc(`/guilds/${g.id}/members/${me.id}`).catch(() => null);
      if (!m || !m.roles.some(id => strongRoles(g.roles).has(id))) return res.status(403).json({ ok: false, error: 'só a staff pode fazer isso' });
      const body = await readBody(req);
      if (a === 'close') { await sql('update polls set open = false where id = $1', [+body.id]); return res.status(200).json({ ok: true }); }
      const title = clean(body.title, 120), options = (Array.isArray(body.options) ? body.options : []).map(o => clean(o, 60)).filter(Boolean).slice(0, 10);
      if (!title || options.length < 2) return res.status(400).json({ ok: false, error: 'precisa de título e pelo menos 2 opções' });
      const [p] = await sql('insert into polls (title, options, created_by) values ($1, $2::jsonb, $3) returning id::int as id', [title, JSON.stringify(options), me.id]);
      return res.status(200).json({ ok: true, id: +p.id });
    }

    // ---------- presença em eventos ----------
    if (a === 'rsvp' && req.method === 'GET') {
      const keys = String((req.query || {}).keys || '').split(',').map(k => clean(k, 80)).filter(Boolean).slice(0, 20);
      if (!keys.length) return res.status(200).json({ ok: true, rsvp: {} });
      const rows = await sql(`select event_key, count(*)::int as n,
          (json_agg(json_build_object('name', name, 'avatar', avatar) order by at))::text as people,
          bool_or(user_id = $2) as mine
        from rsvps where event_key = any(string_to_array($1, ',')) group by event_key`, [keys.join(','), me ? me.id : '']);
      const out = {}; for (const r of rows) { const ppl = JSON.parse(r.people || '[]'); out[r.event_key] = { n: +r.n, people: ppl.slice(0, 12), mine: r.mine === true || r.mine === 't' || r.mine === 'true' }; }
      return res.status(200).json({ ok: true, rsvp: out });
    }
    if (a === 'rsvp' && req.method === 'POST') {
      if (!need()) return;
      const body = await readBody(req), key = clean(body.key, 80);
      if (!key) return res.status(400).json({ ok: false, error: 'evento inválido' });
      if (body.on) await sql('insert into rsvps (event_key, user_id, name, avatar) values ($1, $2, $3, $4) on conflict (event_key, user_id) do update set name = excluded.name, avatar = excluded.avatar', [key, me.id, clean(me.name, 40), /^https:\/\/cdn\.discordapp\.com\//.test(me.avatar || '') ? me.avatar : null]);
      else await sql('delete from rsvps where event_key = $1 and user_id = $2', [key, me.id]);
      return res.status(200).json({ ok: true });
    }
    return res.status(400).json({ ok: false, error: 'ação desconhecida' });
  } catch (e) {
    return res.status(e.status === 503 ? 503 : 502).json({ ok: false, error: e.message });
  }
};
