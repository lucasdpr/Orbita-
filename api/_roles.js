// Painéis de cargos (substituto da Sapphire): menus que a pessoa usa para pegar/tirar os próprios cargos.
// Segurança: só mexe nos cargos das listas abaixo (pelo nome exato, sem o 【emoji】), e nunca num cargo com
// permissão perigosa. O bot precisa de "Gerenciar cargos" e o cargo dele acima desses cargos.
const CATS = [
  { id: 'pronomes', title: '💬 Pronomes', single: false, names: ['Ele/Dele', 'Ela/Dela', 'Ele/Ela', 'Elu/Delu'] },
  { id: 'sexualidade', title: '🏳️‍🌈 Sexualidade', single: false, names: ['Lesbica', 'Gay', 'Bissexual', 'Pansexual', 'Arromântico', 'Hetero'] },
  { id: 'genero', title: '🌈 Gênero', single: false, names: ['Homem Cis', 'Mulher Cis', 'Homem Trans', 'Mulher Trans', 'Não Binário', 'Gênero Fluido', 'Intersexo'] },
  { id: 'tribos', title: '🦊 Tribos', single: false, names: ['Femboy', 'Tomboy', 'Furry', 'Twink', 'Urso'] },
  { id: 'idade', title: '🔞 Idade', single: true, names: ['Idade: +18', 'Idade: -18'] },
  { id: 'relacionamento', title: '💞 Relacionamento', single: true, names: ['Casado(a)', 'Namorando', 'Comprometido(a)', 'Enrolado(a)', 'Solteiro(a)', 'Encalhado(a)'] },
  { id: 'dm', title: '📩 DM', single: true, names: ['DM Aberta', 'DM Fechada'] },
  { id: 'estado', title: '🌎 Estado', single: true, names: ['Acre', 'Alagoas', 'Amapá', 'Amazonas', 'Bahia', 'Ceará', 'Distrito Federal', 'Espírito Santo', 'Goiás', 'Maranhão', 'Mato Grosso', 'Mato Grosso do Sul', 'Minas Gerais', 'Pará', 'Paraíba', 'Paraná', 'Pernambuco', 'Piauí', 'Rio de Janeiro', 'Rio Grande do Norte', 'Rio Grande do Sul', 'Rondônia', 'Roraima', 'Santa Catarina', 'São Paulo', 'Sergipe', 'Tocantins', 'Estrangeiro'] },
  { id: 'pings', title: '🔔 Pings', single: false, names: ['Ping Movimentar Chat', 'Ping Movimentar Call', 'Ping Eventos', 'Ping Bump', 'Ping Jogar', 'Ping Roblox', 'Ping Minecraft', 'Ping Overwatch', 'Ping Brawl Stars', 'Ping Fortnite', 'Ping Aniimo', 'Ping Parcerias', 'Ping Mudae'] }
];
// permissões que um cargo dado pelo bot NUNCA pode ter: admin, expulsar, banir, gerenciar canais/servidor/mensagens/cargos/webhooks, castigo
const DANGER = 8n | 2n | 4n | 16n | 32n | 8192n | (1n << 28n) | (1n << 29n) | (1n << 40n);
const bare = n => String(n || '').normalize('NFKC').replace(/【.*?】/g, '').trim().toLowerCase();
const emojiOf = n => (String(n || '').match(/【\s*(.*?)\s*】/) || [])[1] || undefined;
const safeRole = r => r && !r.managed && (BigInt(r.permissions || 0) & DANGER) === 0n;

// cargos do servidor -> { catId: [{id, name, emoji}] } (só os que existem e são seguros)
function resolve(roles) {
  const out = {};
  for (const c of CATS) out[c.id] = c.names.map(n => { const r = roles.find(x => bare(x.name) === bare(n)); return safeRole(r) ? { id: r.id, name: n, emoji: emojiOf(r.name) } : null; }).filter(Boolean);
  return out;
}
// menus do painel de uma categoria (até 25 opções por menu; estado vira 2 menus)
function panel(cat, list) {
  const rows = [];
  for (let i = 0, part = 1; i < list.length; i += 25, part++) {
    const chunk = list.slice(i, i + 25);
    rows.push({ type: 1, components: [{ type: 3, custom_id: `roles:${cat.id}:${part}`, placeholder: `${cat.title}${list.length > 25 ? ` (${part}/${Math.ceil(list.length / 25)})` : ''}: escolha${cat.single ? '' : ' um ou mais'}`, min_values: 0, max_values: cat.single ? 1 : chunk.length,
      options: chunk.map(r => ({ label: r.name, value: r.id, ...(r.emoji ? { emoji: { name: r.emoji } } : {}) })) }] });
  }
  return rows;
}
// novo conjunto de cargos da pessoa depois de escolher no menu
function apply(memberRoles, catList, chunkIds, selected, single) {
  const keep = new Set(memberRoles);
  const touch = single ? catList.map(r => r.id) : chunkIds;          // escolha única: limpa a categoria toda
  touch.forEach(id => keep.delete(id));
  selected.filter(id => chunkIds.includes(id)).forEach(id => keep.add(id));
  return [...keep];
}
module.exports = { CATS, DANGER, resolve, panel, apply, safeRole, bare };
