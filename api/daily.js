// Coisas do dia a dia no app: roleta diária, missão do dia, elogio anônimo e ranking semanal.
//   GET  ?a=today              -> estado de hoje (roleta, missão, elogio, título) + elogios recebidos
//   POST ?a=spin               -> gira a roleta (1x por dia, só depois do check-in)
//   POST ?a=mission            -> confere a missão do dia e marca como feita
//   GET  ?a=people&q=nome      -> procura alguém (só quem já entrou no site) para mandar elogio
//   POST ?a=praise {to, msg}   -> elogio anônimo (frase pronta, 1 por dia, não pode para si mesmo)
//   GET  ?a=week               -> ranking da semana (zera toda segunda, horário de Brasília)
//   GET  ?a=staff              -> staff: quem fez a missão hoje e na semana (para dar XP no servidor)
// Pontos da semana: check-in 1 · missão 3 · elogio enviado 1 · prêmios da roleta.
const crypto = require('crypto');
const S = require('./_session');
const DB = require('./_db');
const PUSH = require('./_push');
const { strongRoles } = require('./_staff');
const sql = DB.sql;
const API = 'https://discord.com/api/v10';
const dc = async path => {
  const r = await fetch(API + path, { headers: { Authorization: 'Bot ' + process.env.DISCORD_BOT_TOKEN, 'User-Agent': 'DiscordBot (https://orbita-blue-psi.vercel.app, 1.0)' } });
  if (!r.ok) { const e = new Error('discord ' + r.status); e.status = r.status; throw e; }
  return r.json();
};
let GID = process.env.DISCORD_GUILD_ID || '';
const guildId = async () => { if (!GID) { const gs = await dc('/users/@me/guilds'); GID = (gs.find(x => /[oó]rbita/i.test(x.name || '')) || gs[0]).id; } return GID; };

// frases prontas: elogio livre vira xingamento fácil, então só estas
const PRAISES = ['Você deixa a Órbita mais legal 💜', 'Sua energia é contagiante ✨', 'Adoro conversar com você 🗨️', 'Você é muito engraçade 😂', 'Obrigado por estar aqui 🫶',
  'Você tem um gosto incrível 🎧', 'Você é uma pessoa muito gentil 🌷', 'As calls ficam melhores com você 🎙️', 'Você brilha mais que estrela 🌟', 'Você é inspiração 🚀', 'Seu jeito é único 🦋', 'Você merece o mundo 🌍'];
// roleta: só prêmios cosméticos ou pontos da semana; peso = chance relativa
const PRIZES = [
  { id: 'nada', w: 20, label: 'Não foi dessa vez 🌑', pts: 0 },
  { id: 'p1', w: 35, label: '+1 ponto na semana ⭐', pts: 1 },
  { id: 'p3', w: 20, label: '+3 pontos na semana 🌟', pts: 3 },
  { id: 'titulo', w: 12, label: 'Título "Sortude do dia" 🍀', pts: 1 },
  { id: 'emblema', w: 10, label: 'Emblema cometa no ranking ☄️', pts: 2 },
  { id: 'foguete', w: 3, label: '+1 FOGUETE! 🚀', pts: 3 }
];
// missões: escolhida pelo dia (todo mundo tem a mesma)
const MISSIONS = {
  call: { label: 'Entre numa call do servidor', hint: 'Entre em qualquer canal de voz e toque em Conferir.' },
  votar: { label: 'Vote numa votação aberta', hint: 'Vá em Votar e escolha uma opção hoje.' },
  elogio: { label: 'Mande um elogio anônimo', hint: 'Escolha alguém aqui embaixo e mande uma frase.' },
  roleta: { label: 'Gire a roleta do dia', hint: 'Faça o check-in e gire a roleta.' }
};
const PTS = { checkin: 1, mission: 3, praise: 1 };

const mondayBR = () => { const t = DB.dayBR(); const d = new Date(t + 'T12:00:00Z'); const back = (d.getUTCDay() + 6) % 7; return DB.dayBR(-back); };
async function missionOf(day) {
  const keys = ['call', 'elogio', 'roleta'];
  const [p] = await sql('select 1 from polls where open = true limit 1');
  if (p) keys.push('votar');
  const n = [...day].reduce((s, c) => s + c.charCodeAt(0), 0);
  return keys[n % keys.length];
}
const readBody = req => { let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } } return b || {}; };
const log = (id, day, kind, pts) => sql('insert into daily_log (user_id, day, kind, pts) values ($1, $2, $3, $4) on conflict do nothing returning 1', [id, day, kind, pts]);

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const a = (req.query || {}).a, me = S.getSession(req), today = DB.dayBR();
  const need = () => { if (!me) { res.status(401).json({ ok: false, login: true, error: 'entre com sua conta do Discord' }); return false; } if (!me.member) { res.status(403).json({ ok: false, error: 'só quem está no servidor da Órbita' }); return false; } return true; };
  try {
    if (a === 'week') {
      const rows = await sql(`select l.user_id, p.name, p.avatar, sum(l.pts)::int as pts,
          bool_or(l.kind = 'spin:emblema') as comet
        from daily_log l join players p on p.user_id = l.user_id where l.day >= $1::date group by l.user_id, p.name, p.avatar
        order by pts desc, min(l.at) asc limit 15`, [mondayBR()]);
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=30, stale-while-revalidate=60');
      return res.status(200).json({ ok: true, since: mondayBR(), rank: rows.map(r => ({ id: r.user_id, name: r.name, avatar: r.avatar, pts: +r.pts, comet: r.comet === true || r.comet === 't' })) });
    }
    if (!need()) return;
    await DB.ensurePlayer(me);
    const mkey = await missionOf(today);

    if (a === 'today') {
      const [p] = await sql('select last_day::text as last_day from players where user_id = $1', [me.id]);
      const logs = await sql('select kind from daily_log where user_id = $1 and day = $2::date', [me.id, today]);
      const has = k => logs.some(l => l.kind === k || l.kind.startsWith(k + ':'));
      const spin = logs.find(l => l.kind.startsWith('spin:'));
      const got = await sql('select msg, day::text as day from praises where to_id = $1 order by created desc limit 8', [me.id]);
      const [{ n }] = await sql('select count(*)::int as n from praises where to_id = $1', [me.id]);
      return res.status(200).json({ ok: true, checkin: DB.isoDay(p && p.last_day) === today,
        spin: spin ? PRIZES.find(x => 'spin:' + x.id === spin.kind) : null,
        mission: { key: mkey, ...MISSIONS[mkey], done: has('mission') },
        praised: has('praise'), praises: PRAISES, received: { total: +n, last: got.map(g => ({ msg: PRAISES[+g.msg] || '', day: DB.isoDay(g.day) })) } });
    }

    if (a === 'spin' && req.method === 'POST') {
      const [p] = await sql('select last_day::text as last_day from players where user_id = $1', [me.id]);
      if (DB.isoDay(p && p.last_day) !== today) return res.status(200).json({ ok: false, error: 'Faça o check-in de hoje primeiro 🚀' });
      const total = PRIZES.reduce((s, x) => s + x.w, 0); let r = crypto.randomInt(total), prize = PRIZES[0];
      for (const x of PRIZES) { if (r < x.w) { prize = x; break; } r -= x.w; }
      // a chave (pessoa, dia, "spin") impede girar duas vezes, mesmo com dois cliques ao mesmo tempo
      const ok = await sql(`insert into daily_log (user_id, day, kind, pts) select $1, $2::date, $3, $4
        where not exists (select 1 from daily_log where user_id = $1 and day = $2::date and kind like 'spin:%') on conflict do nothing returning 1`, [me.id, today, 'spin:' + prize.id, prize.pts]);
      if (!ok.length) return res.status(200).json({ ok: false, error: 'Você já girou hoje. Volte amanhã! 🌙' });
      if (prize.id === 'foguete') { await sql('update players set rockets = rockets + 1 where user_id = $1', [me.id]); await DB.pushLinked(me.id, me.name); }
      if (mkey === 'roleta') await log(me.id, today, 'mission', PTS.mission);
      return res.status(200).json({ ok: true, prize, index: PRIZES.indexOf(prize), prizes: PRIZES.map(x => x.label) });
    }

    if (a === 'mission' && req.method === 'POST') {
      let done = false;
      if (mkey === 'call') { const vs = await dc(`/guilds/${await guildId()}/voice-states/${me.id}`).catch(() => null); done = !!(vs && vs.channel_id); }
      if (mkey === 'votar') done = (await sql(`select 1 from votes where user_id = $1 and (at at time zone 'America/Sao_Paulo')::date = $2::date limit 1`, [me.id, today])).length > 0;
      if (mkey === 'elogio') done = (await sql(`select 1 from daily_log where user_id = $1 and day = $2::date and kind = 'praise'`, [me.id, today])).length > 0;
      if (mkey === 'roleta') done = (await sql(`select 1 from daily_log where user_id = $1 and day = $2::date and kind like 'spin:%'`, [me.id, today])).length > 0;
      if (!done) return res.status(200).json({ ok: false, error: 'Ainda não deu: ' + MISSIONS[mkey].hint });
      await log(me.id, today, 'mission', PTS.mission);
      return res.status(200).json({ ok: true });
    }

    if (a === 'people') {
      const q = String((req.query || {}).q || '').trim().slice(0, 30); if (q.length < 2) return res.status(200).json({ ok: true, people: [] });
      const rows = await sql(`select user_id, name, avatar from players where user_id <> $1 and name ilike $2 order by checkins desc limit 8`, [me.id, '%' + q.replace(/[%_\\]/g, '\\$&') + '%']);
      return res.status(200).json({ ok: true, people: rows.map(r => ({ id: r.user_id, name: r.name, avatar: r.avatar })) });
    }

    if (a === 'praise' && req.method === 'POST') {
      const b = readBody(req), to = String(b.to || ''), msg = +b.msg;
      if (!/^\d{15,22}$/.test(to) || to === me.id || !(msg >= 0 && msg < PRAISES.length)) return res.status(400).json({ ok: false, error: 'Escolha a pessoa e a frase.' });
      const [t] = await sql('select name from players where user_id = $1', [to]); if (!t) return res.status(404).json({ ok: false, error: 'Pessoa não encontrada.' });
      const ok = await log(me.id, today, 'praise', PTS.praise);
      if (!ok.length) return res.status(200).json({ ok: false, error: 'Você já mandou o elogio de hoje. Amanhã tem mais! 💜' });
      await sql('insert into praises (from_id, to_id, msg, day) values ($1, $2, $3, $4)', [me.id, to, msg, today]);
      if (mkey === 'elogio') await log(me.id, today, 'mission', PTS.mission);
      PUSH.sendTo(await sql('select endpoint, p256dh, auth from push_subs where user_id = $1', [to]), { title: '💌 Você recebeu um elogio!', body: PRAISES[msg], url: '/membro#diario' }).catch(() => {});
      return res.status(200).json({ ok: true, name: t.name });
    }

    if (a === 'staff') {
      const g = await guildId();
      const [m, roles] = await Promise.all([dc(`/guilds/${g}/members/${me.id}`).catch(() => null), dc(`/guilds/${g}/roles`)]);
      if (!m || !m.roles.some(id => strongRoles(roles).has(id))) return res.status(403).json({ ok: false, error: 'só a staff pode ver isso' });
      const day = /^\d{4}-\d{2}-\d{2}$/.test((req.query || {}).day || '') ? req.query.day : today;
      const rows = await sql(`select p.name, l.user_id, count(*) filter (where l.day = $1::date)::int as hoje, count(*)::int as semana
        from daily_log l join players p on p.user_id = l.user_id where l.kind = 'mission' and l.day >= $2::date group by p.name, l.user_id order by hoje desc, semana desc, p.name`, [day, mondayBR()]);
      return res.status(200).json({ ok: true, day, mission: MISSIONS[await missionOf(day)].label, people: rows.map(r => ({ id: r.user_id, name: r.name, today: +r.hoje > 0, week: +r.semana })) });
    }
    return res.status(400).json({ ok: false, error: 'ação desconhecida' });
  } catch (e) {
    return res.status(500).json({ ok: false, error: 'Algo deu errado agora. Tente de novo.' });
  }
};
