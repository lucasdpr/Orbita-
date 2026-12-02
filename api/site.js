// Interações do site para quem entrou com o Discord.
//   GET  ?a=me                     -> perfil (nível, dias na Órbita, cargos, aniversário)
//   POST ?a=bday   {d, m}          -> cadastra/altera o aniversário (mesmo registro do botão do Discord)
//   GET  ?a=polls                  -> votações abertas e recentes, com contagem e o meu voto
//   POST ?a=vote   {id, option}    -> vota (1 voto por pessoa, pode trocar enquanto estiver aberta)
//   POST ?a=poll   {title, options}-> staff cria votação;  POST ?a=close {id} -> staff encerra
//   GET  ?a=rsvp&keys=k1,k2        -> quem confirmou presença em cada evento
//   POST ?a=rsvp   {key, on}       -> "Eu vou!" / desistir
//   POST ?a=checkin                -> check-in do dia (7 dias seguidos = 1 foguete 🚀)
//   GET  ?a=rank                   -> ranking de foguetes e de recrutadores
//   POST ?a=invite                 -> cria (ou devolve) o convite pessoal do Discord
//   POST ?a=attend {key}           -> staff: confere quem confirmou e está numa call agora
// Dados de votos e presença ficam no Postgres (Neon, DATABASE_URL). Aniversário segue no canal escondido do bot.
const S = require('./_session');
const B = require('./_birthdays');
const API = 'https://discord.com/api/v10';

const dc = async (path, method = 'GET', body) => {
  const r = await fetch(API + path, { method, headers: { Authorization: 'Bot ' + process.env.DISCORD_BOT_TOKEN, 'User-Agent': 'DiscordBot (https://orbita-blue-psi.vercel.app, 1.0)', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) { const e = new Error('discord ' + r.status); e.status = r.status; throw e; }
  return r.status === 204 ? null : r.json();
};
const DB = require('./_db');
const PUSH = require('./_push');
const sql = DB.sql;
let G = { id: process.env.DISCORD_GUILD_ID || '', at: 0, chans: null, roles: null };
async function guild() {
  if (G.id && G.chans && Date.now() - G.at < 5 * 60e3) return G;
  if (!G.id) { const gs = await dc('/users/@me/guilds'); const g = gs.find(x => /[oó]rbita/i.test(x.name || '')) || gs[0]; G.id = g.id; }
  const [chans, roles] = await Promise.all([dc(`/guilds/${G.id}/channels`), dc(`/guilds/${G.id}/roles`)]);
  G = { id: G.id, at: Date.now(), chans, roles };
  return G;
}
const { strongRoles } = require('./_staff');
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
      let game = null;
      try {
        await DB.ensurePlayer(me);
        const [p] = await sql(`select streak::int as streak, best::int as best, rockets::int as rockets, checkins::int as checkins, last_day::text as last_day, invite_code, (oauth is not null) as linked, remind,
            (select count(*)::int from attendance where user_id = $1) as eventos from players where user_id = $1`, [me.id]);
        const today = DB.dayBR(), yest = DB.dayBR(-1), last = DB.isoDay(p.last_day);
        const streak = last === today || last === yest ? +p.streak : 0;
        game = { remind: p.remind === true || p.remind === 't' || p.remind === 'true', streak, best: +p.best, rockets: +p.rockets, checkins: +p.checkins, today: last === today, eventos: +p.eventos, linked: p.linked === true || p.linked === 't' || p.linked === 'true',
          invite: p.invite_code ? 'https://discord.gg/' + p.invite_code : null, recruits: await DB.recruitsOf(me.id).catch(() => 0) };
      } catch (e) { game = null; }
      return res.status(200).json({ ok: true, user: { ...me, member: true }, profile: { joined: m.joined_at, booster: m.premium_since || null, level: lv, roles: show, bday, staff, game } });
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
      await PUSH.sendTo(await PUSH.all(), { title: '🗳️ Enquete nova na Órbita!', body: title, url: '/membro#votacoes' }).catch(() => {});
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
    // ---------- check-in diário: 7 dias seguidos = 1 foguete ----------
    if (a === 'checkin' && req.method === 'POST') {
      if (!need()) return;
      await DB.ensurePlayer(me);
      const today = DB.dayBR(), yest = DB.dayBR(-1);
      // tudo numa instrução só (sem corrida entre dois cliques): só conta se ainda não fez hoje
      const [p] = await sql(`update players set
          streak = case when last_day = $2::date then streak + 1 else 1 end,
          checkins = checkins + 1, last_day = $3::date
        where user_id = $1 and (last_day is null or last_day < $3::date)
        returning streak::int as streak`, [me.id, yest, today]);
      if (!p) return res.status(200).json({ ok: true, already: true });
      const launched = +p.streak % 7 === 0;
      const [q] = await sql(`update players set best = greatest(best, streak), rockets = rockets + $2, last_launch = case when $2 = 1 then $3::date else last_launch end
        where user_id = $1 returning rockets::int as rockets, best::int as best`, [me.id, launched ? 1 : 0, today]);
      await sql('insert into daily_log (user_id, day, kind, pts) values ($1, $2, $3, 1) on conflict do nothing', [me.id, today, 'checkin']).catch(() => {});   // ranking semanal
      await DB.pushLinked(me.id, me.name);   // atualiza o cargo vinculado (erros não derrubam o check-in)
      return res.status(200).json({ ok: true, streak: +p.streak, rockets: +q.rockets, best: +q.best, launched });
    }

    // ---------- ranking ----------
    if (a === 'rank') {
      const rockets = await sql(`select user_id, name, avatar, rockets::int as rockets, streak::int as streak, last_day::text as last_day, last_launch::text as last_launch
        from players where rockets > 0 or streak > 0 order by rockets desc, streak desc, checkins desc limit 10`);
      const today = DB.dayBR(), yest = DB.dayBR(-1), recent = DB.dayBR(-3);
      const inv = await sql('select name, avatar, invite_code, invite_channel from players where invite_code is not null');
      const uses = inv.length ? await DB.inviteUses(inv[0].invite_channel).catch(() => ({})) : {};
      const recruiters = inv.map(p => ({ name: p.name, avatar: p.avatar, n: +(uses[p.invite_code] || 0) })).filter(p => p.n > 0).sort((x, y) => y.n - x.n).slice(0, 10);
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=30, stale-while-revalidate=60');
      return res.status(200).json({ ok: true, rockets: rockets.map(p => { const last = DB.isoDay(p.last_day); return { id: p.user_id, name: p.name, avatar: p.avatar, rockets: +p.rockets, streak: last === today || last === yest ? +p.streak : 0, launched: !!p.last_launch && DB.isoDay(p.last_launch) >= recent }; }), recruiters });
    }

    // ---------- convite pessoal (recrutamento) ----------
    if (a === 'invite' && req.method === 'POST') {
      if (!need()) return;
      await DB.ensurePlayer(me);
      const [p] = await sql('select invite_code from players where user_id = $1', [me.id]);
      if (p && p.invite_code) return res.status(200).json({ ok: true, invite: 'https://discord.gg/' + p.invite_code });
      const g = await guild();
      const key = c => String(c.name).normalize('NFKD').replace(/[^a-z0-9]/gi, '').toLowerCase();
      const ch = g.chans.find(c => c.type === 0 && key(c.name) === 'regras') || g.chans.find(c => c.type === 0 && key(c.name).includes('batepapo'));
      let inv;
      try { inv = await dc(`/channels/${ch.id}/invites`, 'POST', { max_age: 0, max_uses: 0, unique: true }); }
      catch (e) { return res.status(200).json({ ok: false, error: e.status === 403 ? 'o bot ainda não tem a permissão "Criar convite". Avise a staff!' : 'não deu para criar o convite agora' }); }
      await sql('update players set invite_code = $2, invite_channel = $3 where user_id = $1', [me.id, inv.code, ch.id]);
      return res.status(200).json({ ok: true, invite: 'https://discord.gg/' + inv.code });
    }

    // ---------- presença comprovada (staff) ----------
    if (a === 'attend' && req.method === 'POST') {
      if (!need()) return;
      const g = await guild(), m = await dc(`/guilds/${g.id}/members/${me.id}`).catch(() => null);
      if (!m || !m.roles.some(id => strongRoles(g.roles).has(id))) return res.status(403).json({ ok: false, error: 'só a staff pode fazer isso' });
      const key = clean((await readBody(req)).key, 80); if (!key) return res.status(400).json({ ok: false, error: 'evento inválido' });
      const list = await sql('select user_id, name from rsvps where event_key = $1 limit 80', [key]);
      const present = [], absent = [];
      for (const r of list) {   // pergunta ao Discord em que call cada pessoa está agora
        const vs = await dc(`/guilds/${g.id}/voice-states/${r.user_id}`).catch(() => null);
        if (vs && vs.channel_id) { present.push(r); await sql('insert into attendance (event_key, user_id) values ($1, $2) on conflict do nothing', [key, r.user_id]); await DB.pushLinked(r.user_id, r.name); }
        else absent.push(r);
      }
      return res.status(200).json({ ok: true, present: present.map(r => r.name), absent: absent.map(r => r.name) });
    }

    // ---------- notificações no celular (Web Push) ----------
    if (a === 'push_key') return res.status(200).json({ ok: true, key: process.env.VAPID_PUBLIC_KEY || null });
    if (a === 'push_sub' && req.method === 'POST') {
      if (!need()) return;
      const sub = (await readBody(req)).sub || {};
      const ep = String(sub.endpoint || ''), k = sub.keys || {};
      if (!/^https:\/\//.test(ep) || ep.length > 1000 || !k.p256dh || !k.auth) return res.status(400).json({ ok: false, error: 'inscrição inválida' });
      await sql(`insert into push_subs (endpoint, user_id, p256dh, auth) values ($1, $2, $3, $4)
        on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`, [ep, me.id, String(k.p256dh).slice(0, 200), String(k.auth).slice(0, 100)]);
      await PUSH.sendTo([{ endpoint: ep, p256dh: k.p256dh, auth: k.auth }], { title: '🔔 Notificações ativadas!', body: 'Você vai saber das enquetes e eventos novos, e quando seu foguete estiver esperando. 🚀', url: '/membro' });
      return res.status(200).json({ ok: true });
    }
    if (a === 'push_unsub' && req.method === 'POST') {
      if (!need()) return;
      await sql('delete from push_subs where endpoint = $1 and user_id = $2', [String((await readBody(req)).endpoint || ''), me.id]);
      return res.status(200).json({ ok: true });
    }

    // ---------- lembrete diário do check-in (DM do bot, só para quem ativar) ----------
    if (a === 'remind' && req.method === 'POST') {
      if (!need()) return;
      await DB.ensurePlayer(me);
      const on = !!(await readBody(req)).on;
      await sql('update players set remind = $2 where user_id = $1', [me.id, on]);
      return res.status(200).json({ ok: true, remind: on });
    }

    // ---------- perfil público (só de quem já entrou no site) ----------
    if (a === 'profile') {
      const id = String((req.query || {}).id || '').replace(/\D/g, '').slice(0, 21);
      const [p] = id ? await sql(`select user_id, name, avatar, streak::int as streak, best::int as best, rockets::int as rockets, checkins::int as checkins, last_day::text as last_day,
          (select count(*)::int from attendance where user_id = $1) as eventos, (select count(*)::int from votes where user_id = $1) as votos from players where user_id = $1`, [id]) : [];
      if (!p) return res.status(404).json({ ok: false, error: 'perfil não encontrado' });
      const g = await guild(), m = await dc(`/guilds/${g.id}/members/${id}`).catch(() => null);
      if (!m) return res.status(404).json({ ok: false, error: 'essa pessoa não está mais no servidor' });
      const mine = g.roles.filter(r => m.roles.includes(r.id)).sort((x, y) => y.position - x.position);
      const emo = r => (String(r.name).match(/【\s*(.*?)\s*】/) || [])[1] || '';
      const level = mine.map(r => { const k = String(r.name).normalize('NFKD').match(LEVEL_RE); return k ? { n: +k[1], name: String(r.name).replace(/【.*?】/g, '').split(':')[0].trim(), emoji: emo(r) || '⭐' } : null; }).filter(Boolean).sort((x, y) => y.n - x.n)[0] || null;
      const crew = mine.find(r => /TRP/.test(String(r.name).normalize('NFKD').toUpperCase()));
      const trophies = mine.filter(r => /【[^】]*(🏆|👑)[^】]*】/.test(r.name) && !/ticket/i.test(r.name)).map(r => ({ name: String(r.name).replace(/【.*?】/g, '').trim(), emoji: emo(r) }));
      const staff = m.roles.some(rid => strongRoles(g.roles).has(rid));
      const today = DB.dayBR(), yest = DB.dayBR(-1), last = DB.isoDay(p.last_day), streak = last === today || last === yest ? +p.streak : 0;
      let bday = false; const rec = g.chans.find(B.isRecordsChannel);
      if (rec) { try { bday = B.recordsMap(await B.readMessages(q => dc(q), rec.id), (await dc('/users/@me')).id, null).has(id); } catch (e) { } }
      const A = [];   // conquistas: [emoji, nome, conquistou?]
      A.push(['🛰️', 'Entrou no site', true], ['🎂', 'Aniversário cadastrado', bday], ['🔥', '7 dias seguidos', +p.best >= 7], ['☄️', '30 dias seguidos', +p.best >= 30],
        ['🚀', 'Primeiro foguete', +p.rockets >= 1], ['🌌', '5 foguetes', +p.rockets >= 5], ['🎟️', 'Foi a um evento', +p.eventos >= 1], ['🎪', 'Foi a 5 eventos', +p.eventos >= 5],
        ['🗳️', 'Votou numa votação', +p.votos >= 1], ['🏆', 'Campeão', trophies.length > 0], ['🛸', 'Tem tripulação', !!crew], ['💎', 'Booster', !!m.premium_since]);
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=120');
      return res.status(200).json({ ok: true, profile: {
        id, name: m.nick || m.user.global_name || m.user.username || p.name,
        avatar: m.avatar ? `https://cdn.discordapp.com/guilds/${g.id}/users/${id}/avatars/${m.avatar}.png?size=256` : m.user.avatar ? `https://cdn.discordapp.com/avatars/${id}/${m.user.avatar}.png?size=256` : null,
        joined: m.joined_at, level, staff, booster: !!m.premium_since,
        crew: crew ? { name: String(crew.name).replace(/【.*?】/g, '').replace(/^[╴╶─\s]+/, '').trim(), color: crew.color ? '#' + crew.color.toString(16).padStart(6, '0') : null } : null,
        trophies, rockets: +p.rockets, streak, best: +p.best, eventos: +p.eventos,
        achievements: A.map(([emoji, name, got]) => ({ emoji, name, got: !!got }))
      } });
    }

    // ---------- painel da staff ----------
    if (['stats', 'event', 'voice'].includes(a)) {
      if (!need()) return;
      const g = await guild(), m = await dc(`/guilds/${g.id}/members/${me.id}`).catch(() => null);
      if (!m || !m.roles.some(id => strongRoles(g.roles).has(id))) return res.status(403).json({ ok: false, error: 'só a staff pode ver isso' });

      if (a === 'voice') return res.status(200).json({ ok: true, channels: g.chans.filter(c => c.type === 2 || c.type === 13).sort((x, y) => x.position - y.position).map(c => ({ id: c.id, name: c.name })) });

      if (a === 'stats') {
        const today = DB.dayBR(), yest = DB.dayBR(-1), week = DB.dayBR(-6);
        const [n] = await sql(`select count(*)::int as players,
            count(*) filter (where last_day = $1::date)::int as hoje,
            count(*) filter (where last_day >= $2::date)::int as semana,
            coalesce(sum(rockets), 0)::int as foguetes from players`, [today, week]);
        const sumiram = await sql(`select name, avatar, streak::int as streak, last_day::text as last_day from players
          where streak >= 3 and last_day < $1::date order by streak desc limit 10`, [yest]);
        const eventos = await sql(`select r.event_key, count(*)::int as confirmaram,
            (select count(*)::int from attendance a where a.event_key = r.event_key) as foram
          from rsvps r group by r.event_key order by max(r.at) desc limit 10`);
        const votos = await sql(`select p.title, p.open, (select count(*)::int from votes v where v.poll_id = p.id) as votos from polls p order by p.id desc limit 5`);
        return res.status(200).json({ ok: true, players: +n.players, hoje: +n.hoje, semana: +n.semana, foguetes: +n.foguetes,
          sumiram: sumiram.map(x => ({ name: x.name, avatar: x.avatar, streak: +x.streak, last: DB.isoDay(x.last_day) })),
          eventos: eventos.map(x => ({ key: x.event_key, confirmaram: +x.confirmaram, foram: +x.foram })),
          votos: votos.map(x => ({ title: x.title, open: x.open === true || x.open === 't' || x.open === 'true', votos: +x.votos })) });
      }

      if (a === 'event' && req.method === 'POST') {   // cria o evento oficial no Discord
        const b = await readBody(req);
        const name = clean(b.name, 100), desc = String(b.description || '').slice(0, 1000);
        const start = new Date(b.start), end = b.end ? new Date(b.end) : null;
        if (!name || isNaN(start) || start < Date.now() - 60e3) return res.status(400).json({ ok: false, error: 'preencha o nome e uma data/hora no futuro' });
        const voice = b.channel_id && g.chans.find(c => c.id === String(b.channel_id) && (c.type === 2 || c.type === 13));
        const body = voice
          ? { name, description: desc, scheduled_start_time: start.toISOString(), ...(end && !isNaN(end) ? { scheduled_end_time: end.toISOString() } : {}), privacy_level: 2, entity_type: voice.type === 13 ? 1 : 2, channel_id: voice.id }
          : { name, description: desc, scheduled_start_time: start.toISOString(), scheduled_end_time: (end && !isNaN(end) ? end : new Date(+start + 2 * 3600e3)).toISOString(), privacy_level: 2, entity_type: 3, entity_metadata: { location: clean(b.location, 100) || 'Órbita' } };
        try {
          const ev = await dc(`/guilds/${g.id}/scheduled-events`, 'POST', body);
          await sql('insert into notified_events (event_id) values ($1) on conflict do nothing', [ev.id]).catch(() => {});
          const when = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }).format(start);
          await PUSH.sendTo(await PUSH.all(), { title: '🎉 Evento novo: ' + name, body: when + ' · confirme presença no site!', url: '/membro#eventos' }).catch(() => {});
          return res.status(200).json({ ok: true, url: `https://discord.com/events/${g.id}/${ev.id}` });
        } catch (e) { return res.status(200).json({ ok: false, error: e.status === 403 ? 'o bot não tem permissão para criar eventos' : 'o Discord recusou o evento (confira data e call)' }); }
      }
    }

    return res.status(400).json({ ok: false, error: 'ação desconhecida' });
  } catch (e) {
    return res.status(e.status === 503 ? 503 : 502).json({ ok: false, error: e.message });
  }
};
