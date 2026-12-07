// Interações do Discord (botões, janelinha e /aniversario). O Discord chama esta rota quando alguém clica.
// Segurança: toda chamada é conferida com a assinatura Ed25519 do Discord (DISCORD_PUBLIC_KEY, a "chave pública"
// do app, que não é segredo). Sem assinatura válida responde 401 e não faz nada.
//
// Fluxo: botão "🎂 Cadastrar aniversário" ou /aniversario -> janelinha (dia + mês) -> o bot guarda "<@id> 15/03" no
// canal escondido de registros (apaga o registro antigo da pessoa) -> resposta só para a pessoa ("só você vê").

const crypto = require('crypto');
const B = require('./_birthdays');
const R = require('./_roles');
const DB = require('./_db');
const API = 'https://discord.com/api/v10';
const EPHEMERAL = 64;

function readRaw(req) {
  if (typeof req.body === 'string') return Promise.resolve(req.body);
  if (Buffer.isBuffer(req.body)) return Promise.resolve(req.body.toString('utf8'));
  return new Promise((ok, fail) => { const c = []; req.on('data', d => c.push(d)); req.on('end', () => ok(Buffer.concat(c).toString('utf8'))); req.on('error', fail); });
}

function validSignature(raw, sig, ts, publicKeyHex) {
  try {
    if (!sig || !ts || !publicKeyHex) return false;
    const key = crypto.createPublicKey({ key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(publicKeyHex, 'hex')]), format: 'der', type: 'spki' });
    return crypto.verify(null, Buffer.from(ts + raw), key, Buffer.from(sig, 'hex'));
  } catch { return false; }
}

const reply = (res, content) => res.status(200).json({ type: 4, data: { content, flags: EPHEMERAL, allowed_mentions: { parse: [] } } });

const MODAL = {
  type: 9,
  data: {
    custom_id: 'bday_modal', title: '🎂 Seu aniversário',
    components: [
      { type: 1, components: [{ type: 4, custom_id: 'dia', label: 'Dia', style: 1, min_length: 1, max_length: 2, placeholder: 'ex.: 15', required: true }] },
      { type: 1, components: [{ type: 4, custom_id: 'mes', label: 'Mês (número ou nome)', style: 1, min_length: 1, max_length: 9, placeholder: 'ex.: 3 ou março', required: true }] }
    ]
  }
};

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).end();
  const raw = await readRaw(req);
  if (!validSignature(raw, req.headers['x-signature-ed25519'], req.headers['x-signature-timestamp'], process.env.DISCORD_PUBLIC_KEY))
    return res.status(401).json({ error: 'assinatura inválida' });

  let it; try { it = JSON.parse(raw); } catch { return res.status(400).end(); }
  if (it.type === 1) return res.status(200).json({ type: 1 });                // PING de verificação do Discord

  const token = process.env.DISCORD_BOT_TOKEN;
  const userId = (it.member && it.member.user && it.member.user.id) || (it.user && it.user.id);
  if (!token || !it.guild_id || !userId) return reply(res, 'Use isso dentro do servidor da Órbita. 🪐');

  const dc = async (path, method = 'GET', body) => {
    const r = await fetch(API + path, { method, headers: { Authorization: 'Bot ' + token, 'User-Agent': 'DiscordBot (https://orbita-blue-psi.vercel.app, 1.0)', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    if (!r.ok) throw new Error('discord ' + r.status);
    return r.status === 204 ? null : r.json();
  };
  const records = async () => {
    const chans = await dc(`/guilds/${it.guild_id}/channels`);
    const rec = chans.find(B.isRecordsChannel); if (!rec) throw new Error('canal de registros não encontrado');
    const msgs = await B.readMessages(dc, rec.id);
    const mine = msgs.filter(m => m.author.id === it.application_id && new RegExp(`^<@!?${userId}>\\s`).test(m.content || ''));
    return { rec, mine };
  };

  try {
    const name = it.data && (it.data.name || it.data.custom_id);
    if ((it.type === 2 && name === 'aniversario') || (it.type === 3 && name === 'bday_set')) return res.status(200).json(MODAL);

    if (it.type === 3 && name === 'bday_del') {
      const { rec, mine } = await records();
      for (const m of mine) await dc(`/channels/${rec.id}/messages/${m.id}`, 'DELETE');
      return reply(res, mine.length ? '🗑️ Pronto, seu aniversário foi removido.' : 'Você ainda não tinha cadastrado aniversário.');
    }

    if (it.type === 5 && name === 'bday_modal') {
      const val = id => { for (const row of it.data.components || []) for (const c of row.components || []) if (c.custom_id === id) return String(c.value || '').trim(); return ''; };
      const dia = val('dia'), mes = val('mes');
      const b = B.parseBirthday(/^\d+$/.test(mes) ? `${dia}/${mes}` : `${dia} de ${mes}`);
      if (!b) return reply(res, '😅 Não entendi essa data. Tente de novo, por exemplo: dia **15**, mês **3** (ou **março**).');
      const { rec, mine } = await records();
      await dc(`/channels/${rec.id}/messages`, 'POST', { content: B.recordText(userId, b), allowed_mentions: { parse: [] } });
      for (const m of mine) await dc(`/channels/${rec.id}/messages/${m.id}`, 'DELETE');
      return reply(res, `🎉 Anotado: **${b.d} de ${B.MONTH_NAMES[b.m - 1]}**! No dia, a Órbita inteira vai te dar parabéns no bate-papo. 💜\n(Para mudar ou remover, é só clicar no botão de novo.)`);
    }
    // ---- /entrar CÓDIGO: liga o código mostrado no app à conta de quem digitou (login sem sair do app)
    if (it.type === 2 && name === 'entrar') {
      const code = String(((it.data.options || [])[0] || {}).value || '').replace(/\D/g, '');
      const u = it.member && it.member.user ? it.member.user : {};
      const avatar = u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=128` : null;
      const done = code.length === 6 ? await DB.sql(`update login_codes set user_id = $2, name = $3, avatar = $4, member = true
        where code = $1 and user_id is null and not used and created > now() - interval '10 minutes' returning 1`,
        [code, userId, String(it.member.nick || u.global_name || u.username || '').slice(0, 40), avatar]) : [];
      return reply(res, done.length ? '✅ Pronto! Pode voltar para o app da Órbita: você já está entrando. 🚀' : '❌ Código inválido ou vencido. Gere um novo no app (vale 10 minutos).');
    }

    // ---- Miss Órbita: staff aprova/recusa vídeo ou comprovante (botões no canal 🔒│miss-inscricoes)
    if (it.type === 3 && String(name).startsWith('miss:')) {
      const [, act, kind, uid] = String(name).split(':');
      const roles = await dc(`/guilds/${it.guild_id}/roles`);
      if (!(it.member.roles || []).some(id => require('./_staff').strongRoles(roles).has(id))) return reply(res, '🔒 Só a staff pode decidir isso.');
      const u = it.member.user || {};
      // responde na hora ("pensando…") e termina o trabalho em seguida: o Discord só espera 3 segundos
      require('@vercel/functions').waitUntil((async () => {
        let txt; try { txt = await require('./miss').decide({ kind, ok: act === 'ok', reason: (it.data.values || [])[0], uid, staffName: it.member.nick || u.global_name || u.username, messageId: it.message.id, channelId: it.channel_id }); }
        catch (e) { txt = '⚠️ Algo deu errado. Tente de novo.'; }
        await fetch(`${API}/webhooks/${it.application_id}/${it.token}/messages/@original`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: txt, allowed_mentions: { parse: [] } }) }).catch(() => {});
      })());
      return res.status(200).json({ type: 5, data: { flags: EPHEMERAL } });
    }

    // ---- painéis de cargos: a pessoa escolhe no menu e o bot ajusta os cargos dela (uma chamada só)
    if (it.type === 3 && String(name).startsWith('roles:')) {
      const [, catId] = String(name).split(':');
      const cat = R.CATS.find(c => c.id === catId); if (!cat) return reply(res, 'Painel desconhecido. 🤔');
      const list = R.resolve(await dc(`/guilds/${it.guild_id}/roles`))[cat.id];
      const chunkIds = (it.message && it.message.components || []).flatMap(row => row.components || []).filter(c => c.custom_id === name).flatMap(c => (c.options || []).map(o => o.value)).filter(id => list.some(r => r.id === id));
      const selected = (it.data.values || []).filter(id => chunkIds.includes(id));
      const before = it.member.roles || [];
      const after = R.apply(before, list, chunkIds, selected, cat.single);
      const added = after.filter(id => !before.includes(id)), removed = before.filter(id => !after.includes(id));
      if (added.length || removed.length) await dc(`/guilds/${it.guild_id}/members/${userId}`, 'PATCH', { roles: after });
      const nm = id => (list.find(r => r.id === id) || {}).name;
      return reply(res, added.length || removed.length
        ? `✅ Pronto!${added.length ? ` Ganhou: **${added.map(nm).join(', ')}**.` : ''}${removed.length ? ` Tirou: **${removed.map(nm).join(', ')}**.` : ''}`
        : 'Nada mudou. 🙂');
    }

    // ---- /cargo (staff): dar ou tirar um cargo de alguém
    if (it.type === 2 && name === 'cargo') {
      const perms = BigInt((it.member && it.member.permissions) || 0);
      if (!(perms & 8n) && !(perms & (1n << 28n))) return reply(res, '🔒 Só a staff (Gerenciar cargos) pode usar este comando.');
      const opt = k => ((it.data.options || []).find(o => o.name === k) || {}).value;
      const target = opt('pessoa'), roleId = opt('cargo'), action = opt('acao');
      const role = (await dc(`/guilds/${it.guild_id}/roles`)).find(r => r.id === roleId);
      if (!role || role.id === it.guild_id || !R.safeRole(role) || /staff|moder|admin|chefe|criador|gestor|dama da lua|vip|premium|booster|parceir/.test(R.bare(role.name).normalize('NFKD').replace(/[\u0300-\u036f]/g, ''))) return reply(res, '⚠️ Esse cargo não pode ser dado pelo bot (é de bot ou tem permissões de staff).');
      await dc(`/guilds/${it.guild_id}/members/${target}/roles/${roleId}`, action === 'tirar' ? 'DELETE' : 'PUT');
      return reply(res, `✅ ${action === 'tirar' ? 'Tirei' : 'Dei'} o cargo **${role.name}** ${action === 'tirar' ? 'de' : 'para'} <@${target}>.`);
    }
    return reply(res, 'Não reconheci esse botão. 🤔');
  } catch (e) {
    return reply(res, /discord 403/.test(e.message) ? '⚠️ O bot ainda não tem permissão para mexer nesse cargo. Avise a staff.' : '⚠️ Algo deu errado agora. Tente de novo em alguns minutos.');
  }
};
