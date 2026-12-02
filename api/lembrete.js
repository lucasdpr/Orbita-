// Rotina diária (vercel.json -> crons, ~20h de Brasília): lembra por DM quem ATIVOU o lembrete e ainda
// não fez o check-in de hoje. Uma DM por dia no máximo. Protegida por CRON_SECRET.
const DB = require('./_db');
const PUSH = require('./_push');
const API = 'https://discord.com/api/v10';
const SITE = 'https://orbita-blue-psi.vercel.app';

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const secret = process.env.CRON_SECRET, token = process.env.DISCORD_BOT_TOKEN;
  if (!secret || !token) return res.status(503).json({ ok: false, error: 'falta CRON_SECRET ou DISCORD_BOT_TOKEN' });
  if ((req.headers && req.headers.authorization) !== `Bearer ${secret}`) return res.status(401).json({ ok: false, error: 'não autorizado' });
  const dc = async (path, body) => {
    const r = await fetch(API + path, { method: 'POST', headers: { Authorization: 'Bot ' + token, 'User-Agent': 'DiscordBot (' + SITE + ', 1.0)', 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) { const e = new Error('discord ' + r.status); e.status = r.status; throw e; }
    return r.json();
  };
  try {
    const today = DB.dayBR(), yest = DB.dayBR(-1);
    const list = await DB.sql(`select user_id, streak::int as streak, last_day::text as last_day from players
      where remind and (last_day is null or last_day < $1::date) and (reminded is null or reminded < $1::date) limit 60`, [today]);
    let sent = 0, failed = 0;
    for (const p of list) {
      const streak = DB.isoDay(p.last_day) === yest ? +p.streak : 0;
      const text = streak
        ? `🚀 Seu foguete está esperando! Você está com **${streak} dia${streak === 1 ? '' : 's'} seguido${streak === 1 ? '' : 's'}**. Faça o check-in de hoje para não perder a sequência: ${SITE}/membro`
        : `🛰️ Oi! Bora fazer o check-in de hoje na Órbita? A cada 7 dias seguidos, seu foguete decola 🚀 ${SITE}/membro`;
      try {
        const ch = await dc('/users/@me/channels', { recipient_id: p.user_id });
        await dc(`/channels/${ch.id}/messages`, { content: text + '\n-# Para parar os lembretes, desligue em "Lembrete diário" na sua Área do Membro.', allowed_mentions: { parse: [] } });
        sent++;
      } catch (e) {
        failed++;
        if (e.status === 403) await DB.sql('update players set remind = false where user_id = $1', [p.user_id]);   // DM fechada: desliga para não insistir
      }
      await DB.sql('update players set reminded = $2::date where user_id = $1', [p.user_id, today]);
    }
    // 🚀 "acender o foguete": notificação no celular para quem tem notificações e ainda não fez o check-in hoje
    const subs = await DB.sql(`select s.endpoint, s.p256dh, s.auth from push_subs s left join players p on p.user_id = s.user_id
      where p.last_day is null or p.last_day < $1::date`, [today]);
    const rocket = await PUSH.sendTo(subs, { title: '🚀 Acenda seu foguete!', body: 'Você ainda não fez o check-in de hoje. Bora manter a sequência?', url: '/membro#perfil' });
    // 🎉 eventos novos criados direto no Discord (o bot não fica ligado o tempo todo, então confere uma vez por dia)
    let evSent = 0;
    try {
      const get = p => fetch(API + p, { headers: { Authorization: 'Bot ' + token, 'User-Agent': 'DiscordBot (' + SITE + ', 1.0)' } }).then(r => r.ok ? r.json() : []);
      let gid = process.env.DISCORD_GUILD_ID; if (!gid) { const gs = await get('/users/@me/guilds'); gid = ((gs || []).find(x => /[oó]rbita/i.test(x.name || '')) || {}).id; }
      const evs = (await get(`/guilds/${gid}/scheduled-events`)).filter(e => e.status === 1 && new Date(e.scheduled_start_time) > Date.now());
      const done = new Set((await DB.sql('select event_id from notified_events')).map(r => r.event_id));
      const fresh = evs.filter(e => !done.has(e.id));
      if (fresh.length) {
        const rows = await PUSH.all();
        for (const e of fresh) {
          const when = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }).format(new Date(e.scheduled_start_time));
          await PUSH.sendTo(rows, { title: '🎉 Evento novo: ' + e.name, body: when + ' · confirme presença no site!', url: '/membro#eventos' });
          await DB.sql('insert into notified_events (event_id) values ($1) on conflict do nothing', [e.id]); evSent++;
        }
      }
    } catch (e) { /* os lembretes acima continuam valendo */ }
    return res.status(200).json({ ok: true, sent, failed, rocketPush: rocket.sent, newEvents: evSent });
  } catch (e) { return res.status(502).json({ ok: false, error: e.message }); }
};
