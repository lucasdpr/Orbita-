// Quem é staff: cargo com Administrador ou Gerenciar mensagens, OU cargo com nome de staff/moderação/administração.
// Cargos de bot (managed) nunca contam. Usado pelo site e pelo bingo, para a regra ser a mesma nos dois.
const norm = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
const STAFF_NAME = /\b(staff|moderacao|moderador|moderadora|mod|admin|administracao|administrador|administradora)\b/;
const strongRoles = roles => new Set((roles || []).filter(r => {
  if (r.managed) return false;
  const p = BigInt(r.permissions || 0);
  return (p & 8n) || (p & 8192n) || STAFF_NAME.test(norm(r.name));
}).map(r => r.id));
module.exports = { strongRoles, norm, STAFF_NAME };
