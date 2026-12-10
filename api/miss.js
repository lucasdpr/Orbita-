// Miss Órbita: inscrição em 3 passos (termos -> vídeo de verificação -> taxa de R$ 5).
//   GET  ?a=me                 -> minha inscrição (status de cada passo, palavra-chave)
//   POST ?a=accept {adult}     -> aceita os termos e confirma 18+ (gera a palavra-chave)
//   POST ?a=upload             -> autoriza o navegador a enviar o arquivo direto para o Blob (vídeo até 40 MB, comprovante até 8 MB)
//   POST ?a=sent {kind, url}   -> avisa que enviou: o bot manda para a staff no canal 🔒│miss-inscricoes com botões Aprovar/Recusar
// A decisão da staff chega por api/interactions.js (botões), que chama decide() daqui.
// Privacidade: vídeo e comprovante ficam num link secreto só até a staff decidir; depois são apagados.
const crypto = require('crypto');
const S = require('./_session');
const DB = require('./_db');
const sql = DB.sql;
const API = 'https://discord.com/api/v10';
const GUILD = process.env.DISCORD_GUILD_ID || '1485740012514578616';
const STEP = { video: 'Vídeo de verificação', pay: 'Comprovante da taxa (R$ 5)' };
const REASONS = {
  video: { palavra: 'Não deu para ouvir a palavra-chave no vídeo', placa: 'A placa não aparece ou não dá para ler a data e a palavra', rosto: 'O rosto não aparece bem no vídeo', idade: 'Não foi possível confirmar que você tem 18 anos ou mais', fake: 'O vídeo parece editado, de outra pessoa ou feito por IA' },
  pay: { valor: 'O valor do comprovante não é R$ 5', conta: 'O pagamento não foi para a conta do concurso', ilegivel: 'Não dá para ler o comprovante', repetido: 'Esse comprovante já foi usado' }
};
// período de inscrição e vagas (deixe vazio/null para não limitar). Datas no horário de Brasília.
const OPEN = process.env.MISS_OPEN || '', CLOSE = process.env.MISS_CLOSE || '', SLOTS = +process.env.MISS_SLOTS || 0;
function period() {
  const now = Date.now();
  if (OPEN && now < new Date(OPEN + 'T00:00:00-03:00').getTime()) return { state: 'soon', open: OPEN, close: CLOSE };
  if (CLOSE && now > new Date(CLOSE + 'T23:59:59-03:00').getTime()) return { state: 'closed', open: OPEN, close: CLOSE };
  return { state: 'open', open: OPEN, close: CLOSE };
}
async function notify(uid, text) {   // push no celular + DM do bot (se a pessoa aceitar DM)
  try { await require('./_push').sendTo(await sql('select endpoint, p256dh, auth from push_subs where user_id = $1', [uid]), { title: '👑 Miss Órbita', body: text, url: '/miss' }); } catch (e) { }
  try { const ch = await dc('/users/@me/channels', 'POST', { recipient_id: uid }); await dc(`/channels/${ch.id}/messages`, 'POST', { content: '👑 **Miss Órbita**\n' + text + '\nhttps://orbita-blue-psi.vercel.app/miss', allowed_mentions: { parse: [] } }); } catch (e) { }
}
const WORDS = ['cometa', 'galáxia', 'nebulosa', 'satélite', 'estrela', 'foguete', 'eclipse', 'meteoro', 'planeta', 'aurora', 'órbita', 'lua cheia', 'supernova', 'astronauta', 'constelação', 'via láctea'];

async function dc(path, method = 'GET', body) {
  const r = await fetch(API + path, { method, headers: { Authorization: 'Bot ' + process.env.DISCORD_BOT_TOKEN, 'User-Agent': 'DiscordBot (https://orbita-blue-psi.vercel.app, 1.0)', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) { const e = new Error('discord ' + r.status); e.status = r.status; throw e; }
  return r.status === 204 ? null : r.json();
}
let CHAN = null;
async function channel() {
  if (CHAN) return CHAN;
  const c = (await dc(`/guilds/${GUILD}/channels`)).find(x => /miss-inscri/i.test(x.name || ''));
  if (!c) throw new Error('canal 🔒│miss-inscricoes não encontrado');
  return (CHAN = c.id);
}
const dayBRpretty = () => DB.dayBR().split('-').reverse().join('/');
const rowOut = r => r ? ({ accepted: !!r.accepted_at, keyword: r.keyword, video: r.video_status, pay: r.pay_status, videoWhy: r.video_why || null, payWhy: r.pay_why || null, done: r.logged === true || r.logged === 't' }) : null;
const ourBlob = (url, uid) => { try { const u = new URL(url); return /\.public\.blob\.vercel-storage\.com$/.test(u.hostname) && u.pathname.startsWith(`/miss/${uid}/`); } catch { return false; } };
async function delBlob(url) { if (!url) return; try { await require('@vercel/blob').del(url); } catch (e) { /* já apagado */ } }

// staff decidiu num botão (chamado pelo interactions.js)
async function decide({ kind, ok, uid, staffName, messageId, channelId, reason }) {
  const col = kind === 'video' ? 'video' : 'pay';
  const [r] = await sql(`select * from miss where user_id = $1`, [uid]);
  if (!r) return '⚠️ Inscrição não encontrada.';
  if (r[col + '_status'] !== 'pending') return 'ℹ️ Isso já foi decidido por outra pessoa da staff.';
  const why = ok ? null : ((REASONS[kind] || {})[reason] || 'Não seguiu as instruções');
  // só muda se ainda estiver pendente: dois cliques ao mesmo tempo não decidem duas vezes
  const ch = await sql(`update miss set ${col}_status = $2, ${col}_url = null, ${col}_by = $3, ${col}_why = $4, updated = now() where user_id = $1 and ${col}_status = 'pending' returning 1`, [uid, ok ? 'ok' : 'no', staffName, why]);
  if (!ch.length) return 'ℹ️ Isso já foi decidido por outra pessoa da staff.';
  await delBlob(r[col + '_url']);                                       // apaga o vídeo/comprovante
  await dc(`/channels/${channelId}/messages/${messageId}`, 'DELETE').catch(() => {});
  const [n] = await sql(`select * from miss where user_id = $1`, [uid]);
  if (n.video_status === 'ok' && n.pay_status === 'ok' && !(n.logged === true || n.logged === 't')) {
    await dc(`/channels/${channelId}/messages`, 'POST', { allowed_mentions: { parse: [] }, embeds: [{
      title: '👑 Nova inscrição confirmada — Miss & Mister Universo 2026', color: 0xff4fd8,
      description: `<@${uid}> (${n.name})`,
      fields: [{ name: 'Categoria', value: n.category === 'mister' ? '🤴 Mister' : '👑 Miss', inline: true }, { name: 'Termos v' + (n.terms_version || '1.0') + ' e 18+', value: 'Aceitos em ' + new Date(n.accepted_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }), inline: false },
        { name: 'Vídeo', value: `✅ aprovado por ${n.video_by}`, inline: true }, { name: 'Taxa R$ 5', value: `✅ conferida por ${n.pay_by}`, inline: true }],
      footer: { text: 'ID ' + uid }, timestamp: new Date().toISOString() }] });
    await sql('update miss set logged = true where user_id = $1', [uid]);
    await notify(uid, '🎉 Sua inscrição no Miss Órbita está **confirmada**! Fique de olho nos avisos do servidor. Boa sorte! 💜');
  } else if (ok && kind === 'video') await notify(uid, '✅ Seu vídeo de verificação foi **aprovado**! Agora falta só a taxa de inscrição (R$ 5).');
  else if (!ok) await notify(uid, `❌ ${STEP[kind]} recusado: ${why}. Você pode enviar de novo pelo site.`);
  return ok ? `✅ ${STEP[kind]} de **${r.name}** aprovado. O arquivo foi apagado.` : `❌ ${STEP[kind]} de **${r.name}** recusado (${why}). A pessoa foi avisada e pode enviar de novo; o arquivo foi apagado.`;
}

async function readBody(req) { let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } } return b || {}; }

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const a = (req.query || {}).a, me = S.getSession(req);
  // aviso de "upload concluído" vem dos servidores do Blob (sem login): só confirma e sai
  if ((a === 'upload' || a === 'cupload') && req.method === 'POST' && (await readBody(req)).type === 'blob.upload-completed') {
    try { const { handleUpload } = require('@vercel/blob/client'); return res.status(200).json(await handleUpload({ request: req, body: await readBody(req), onBeforeGenerateToken: async () => { throw new Error('x'); }, onUploadCompleted: async () => {} })); }
    catch (e) { return res.status(400).json({ ok: false }); }
  }
  // concurso semanal (ranking público, postagem, júri, staff) — em api/_concurso.js
  if (/^c(board|upload|sent|jury|vote|staff|week|post|keep)$/.test(a || '')) {
    try { return await require('./_concurso')(a, req, res, { me, dc, GUILD, readBody, ourBlob, delBlob }); }
    catch (e) { return res.status(400).json({ ok: false, error: /^(Envie)/.test(e.message) ? e.message : 'Algo deu errado agora. Tente de novo.' }); }
  }
  if (!me) return res.status(401).json({ ok: false, login: true, error: 'Entre com sua conta do Discord.' });
  // o bot confere AGORA se a pessoa está no servidor (não confia só no login antigo)
  const live = await dc(`/guilds/${GUILD}/members/${me.id}`).catch(e => e.status === 404 ? null : 'erro');
  if (!live) return res.status(403).json({ ok: false, notMember: true, error: 'Você precisa estar no servidor da Órbita para se inscrever.' });
  // e confere se a pessoa está usando a tag do servidor (ᎧᏒᏰᏖ) ao lado do nome
  const prof = await dc(`/users/${me.id}`).catch(() => null);
  const pg = prof && (prof.primary_guild || prof.clan);
  if (prof && !(pg && pg.identity_guild_id === GUILD && pg.identity_enabled)) return res.status(403).json({ ok: false, noTag: true, error: 'Você precisa estar usando a tag ᎧᏒᏰᏖ do servidor no seu perfil do Discord.' });
  try {
    if (a === 'me') {
      const [r] = await sql('select * from miss where user_id = $1', [me.id]);
      const [{ n }] = await sql('select count(*)::int as n from miss where logged');
      return res.status(200).json({ ok: true, entry: rowOut(r), today: dayBRpretty(), period: period(), slots: SLOTS || null, confirmed: +n });
    }
    if (a === 'staff') {
      const [m, roles] = await Promise.all([dc(`/guilds/${GUILD}/members/${me.id}`).catch(() => null), dc(`/guilds/${GUILD}/roles`)]);
      if (!m || !m.roles.some(id => require('./_staff').strongRoles(roles).has(id))) return res.status(403).json({ ok: false, error: 'só a staff pode ver isso' });
      const rows = await sql('select user_id, name, video_status, pay_status, logged, updated from miss where accepted_at is not null order by logged desc, updated desc limit 300');
      return res.status(200).json({ ok: true, period: period(), slots: SLOTS || null, list: rows.map(r => ({ id: r.user_id, name: r.name, video: r.video_status, pay: r.pay_status, done: r.logged === true || r.logged === 't' })) });
    }

    if (a === 'accept' && req.method === 'POST') {
      const b = await readBody(req);
      const pr = period(); if (pr.state !== 'open') return res.status(400).json({ ok: false, error: pr.state === 'soon' ? 'As inscrições ainda não abriram.' : 'As inscrições estão encerradas.' });
      if (SLOTS) { const [{ n }] = await sql('select count(*)::int as n from miss where logged'); if (n >= SLOTS) return res.status(400).json({ ok: false, error: 'As vagas acabaram.' }); }
      if (b.adult !== true || b.terms !== true || +b.all !== 6 || !['miss', 'mister', 'unica'].includes(b.category)) return res.status(400).json({ ok: false, error: 'Aceite os termos e confirme que tem 18 anos ou mais.' });
      const kw = WORDS[crypto.randomInt(WORDS.length)];
      await sql(`insert into miss (user_id, name, avatar, accepted_at, keyword, category, terms_version) values ($1, $2, $3, now(), $4, $5, $6)
        on conflict (user_id) do update set name = excluded.name, avatar = excluded.avatar, category = excluded.category, terms_version = excluded.terms_version, accepted_at = coalesce(miss.accepted_at, now())`, [me.id, me.name, me.avatar, kw, b.category, String(b.version || '1.0').slice(0, 10)]);
      const [r] = await sql('select * from miss where user_id = $1', [me.id]);
      return res.status(200).json({ ok: true, entry: rowOut(r) });
    }

    if (a === 'upload' && req.method === 'POST') {
      const { handleUpload } = require('@vercel/blob/client');
      const [r] = await sql('select * from miss where user_id = $1', [me.id]);
      const json = await handleUpload({ request: req, body: await readBody(req),
        onBeforeGenerateToken: async pathname => {
          const kind = pathname.split('/')[2];
          if (!r || !r.accepted_at || !pathname.startsWith(`miss/${me.id}/`)) throw new Error('Aceite os termos primeiro.');
          if (kind === 'pay' && r.video_status !== 'ok') throw new Error('Envie o comprovante depois que o vídeo for aprovado.');
          if (!['video', 'pay'].includes(kind) || ['pending', 'ok'].includes(r[kind + '_status'])) throw new Error('Esse passo já foi enviado.');
          return kind === 'video'
            ? { allowedContentTypes: ['video/mp4', 'video/quicktime', 'video/webm', 'video/3gpp'], maximumSizeInBytes: 40 * 1024 * 1024, addRandomSuffix: true }
            : { allowedContentTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'], maximumSizeInBytes: 8 * 1024 * 1024, addRandomSuffix: true };
        },
        onUploadCompleted: async () => {} });
      return res.status(200).json(json);
    }

    if (a === 'sent' && req.method === 'POST') {
      const b = await readBody(req), kind = b.kind === 'pay' ? 'pay' : 'video', url = String(b.url || '');
      const [r] = await sql('select * from miss where user_id = $1', [me.id]);
      if (!r || !r.accepted_at) return res.status(400).json({ ok: false, error: 'Aceite os termos primeiro.' });
      if (kind === 'pay' && r.video_status !== 'ok') return res.status(400).json({ ok: false, error: 'Espere o vídeo ser aprovado.' });
      if (['pending', 'ok'].includes(r[kind + '_status'])) return res.status(400).json({ ok: false, error: 'Esse passo já foi enviado.' });
      if (!ourBlob(url, me.id)) return res.status(400).json({ ok: false, error: 'Arquivo inválido.' });
      const ch = await channel();
      const msg = await dc(`/channels/${ch}/messages`, 'POST', { allowed_mentions: { parse: [] },
        content: kind === 'video'
          ? `🎥 **Verificação Miss Órbita** — <@${me.id}> (${me.name})\nConfira no vídeo: placa com a data **${dayBRpretty()}** e a palavra **"${r.keyword}"**, e a pessoa **falando a palavra**. Verifique também se aparenta ter 18+.\n${url}`
          : `🧾 **Taxa Miss Órbita (R$ 5)** — <@${me.id}> (${me.name})\nConfira valor, data e se caiu na conta certa.\n${url}`,
        components: [{ type: 1, components: [
          { type: 2, style: 3, label: 'Aprovar', emoji: { name: '✅' }, custom_id: `miss:ok:${kind}:${me.id}` },
        ] }, { type: 1, components: [{ type: 3, custom_id: `miss:no:${kind}:${me.id}`, placeholder: '❌ Recusar: escolha o motivo', options: Object.entries(REASONS[kind]).map(([v, l]) => ({ value: v, label: l.slice(0, 100) })) }] }] });
      await delBlob(r[kind + '_url']);
      await sql(`update miss set ${kind}_status = 'pending', ${kind}_url = $2, ${kind}_msg = $3, updated = now() where user_id = $1`, [me.id, url, msg.id]);
      const [n] = await sql('select * from miss where user_id = $1', [me.id]);
      return res.status(200).json({ ok: true, entry: rowOut(n) });
    }
    return res.status(400).json({ ok: false, error: 'ação desconhecida' });
  } catch (e) {
    return res.status(400).json({ ok: false, error: /^(Aceite|Envie|Esse)/.test(e.message) ? e.message : 'Algo deu errado agora. Tente de novo.' });
  }
};
module.exports.decide = decide;
