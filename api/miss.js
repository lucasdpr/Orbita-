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
const rowOut = r => r ? ({ accepted: !!r.accepted_at, keyword: r.keyword, video: r.video_status, pay: r.pay_status, done: r.logged === true || r.logged === 't' }) : null;
const ourBlob = (url, uid) => { try { const u = new URL(url); return /\.public\.blob\.vercel-storage\.com$/.test(u.hostname) && u.pathname.startsWith(`/miss/${uid}/`); } catch { return false; } };
async function delBlob(url) { if (!url) return; try { await require('@vercel/blob').del(url); } catch (e) { /* já apagado */ } }

// staff decidiu num botão (chamado pelo interactions.js)
async function decide({ kind, ok, uid, staffName, messageId, channelId }) {
  const col = kind === 'video' ? 'video' : 'pay';
  const [r] = await sql(`select * from miss where user_id = $1`, [uid]);
  if (!r) return '⚠️ Inscrição não encontrada.';
  if (r[col + '_status'] !== 'pending') return 'ℹ️ Isso já foi decidido por outra pessoa da staff.';
  await sql(`update miss set ${col}_status = $2, ${col}_url = null, ${col}_by = $3, updated = now() where user_id = $1`, [uid, ok ? 'ok' : 'no', staffName]);
  await delBlob(r[col + '_url']);                                       // apaga o vídeo/comprovante
  await dc(`/channels/${channelId}/messages/${messageId}`, 'DELETE').catch(() => {});
  const [n] = await sql(`select * from miss where user_id = $1`, [uid]);
  if (n.video_status === 'ok' && n.pay_status === 'ok' && !(n.logged === true || n.logged === 't')) {
    await dc(`/channels/${channelId}/messages`, 'POST', { allowed_mentions: { parse: [] }, embeds: [{
      title: '👑 Nova inscrição confirmada no Miss Órbita', color: 0xff4fd8,
      description: `<@${uid}> (${n.name})`,
      fields: [{ name: 'Termos e 18+', value: 'Aceitos em ' + new Date(n.accepted_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }), inline: false },
        { name: 'Vídeo', value: `✅ aprovado por ${n.video_by}`, inline: true }, { name: 'Taxa R$ 5', value: `✅ conferida por ${n.pay_by}`, inline: true }],
      footer: { text: 'ID ' + uid }, timestamp: new Date().toISOString() }] });
    await sql('update miss set logged = true where user_id = $1', [uid]);
  }
  return ok ? `✅ ${STEP[kind]} de **${r.name}** aprovado. O arquivo foi apagado.` : `❌ ${STEP[kind]} de **${r.name}** recusado. A pessoa pode enviar de novo pelo site; o arquivo foi apagado.`;
}

async function readBody(req) { let b = req.body; if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = {}; } } return b || {}; }

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const a = (req.query || {}).a, me = S.getSession(req);
  // aviso de "upload concluído" vem dos servidores do Blob (sem login): só confirma e sai
  if (a === 'upload' && req.method === 'POST' && (await readBody(req)).type === 'blob.upload-completed') {
    try { const { handleUpload } = require('@vercel/blob/client'); return res.status(200).json(await handleUpload({ request: req, body: await readBody(req), onBeforeGenerateToken: async () => { throw new Error('x'); }, onUploadCompleted: async () => {} })); }
    catch (e) { return res.status(400).json({ ok: false }); }
  }
  if (!me) return res.status(401).json({ ok: false, login: true, error: 'Entre com sua conta do Discord.' });
  if (!me.member) return res.status(403).json({ ok: false, error: 'Só quem está no servidor da Órbita pode se inscrever.' });
  try {
    if (a === 'me') { const [r] = await sql('select * from miss where user_id = $1', [me.id]); return res.status(200).json({ ok: true, entry: rowOut(r), today: dayBRpretty() }); }

    if (a === 'accept' && req.method === 'POST') {
      const b = await readBody(req);
      if (b.adult !== true || b.terms !== true) return res.status(400).json({ ok: false, error: 'Aceite os termos e confirme que tem 18 anos ou mais.' });
      const kw = WORDS[crypto.randomInt(WORDS.length)];
      await sql(`insert into miss (user_id, name, avatar, accepted_at, keyword) values ($1, $2, $3, now(), $4)
        on conflict (user_id) do update set name = excluded.name, avatar = excluded.avatar, accepted_at = coalesce(miss.accepted_at, now())`, [me.id, me.name, me.avatar, kw]);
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
          { type: 2, style: 4, label: 'Recusar', emoji: { name: '❌' }, custom_id: `miss:no:${kind}:${me.id}` }] }] });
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
