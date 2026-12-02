// Rotina diária (vercel.json -> crons, ~20h de Brasília): lembra por DM quem ATIVOU o lembrete e ainda
// não fez o check-in de hoje. Uma DM por dia no máximo. Protegida por CRON_SECRET.
const DB = require('./_db');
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
    return res.status(200).json({ ok: true, sent, failed });
  } catch (e) { return res.status(502).json({ ok: false, error: e.message }); }
};
