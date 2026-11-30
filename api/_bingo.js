// Bingo: a mesma cartela que bingo.html gera no navegador (mesmo nome + mesma rodada = mesma cartela).
// ATENÇÃO: cardFor/hash/rng/key precisam ficar IGUAIS aos de bingo.html, senão a conferência não bate.
const L = ['B', 'I', 'N', 'G', 'O'];
const key = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
function hash(str) { let h1 = 0xdeadbeef, h2 = 0x41c6ce57; for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); } h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909); h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909); return (h2 >>> 0) * 4294967296 + (h1 >>> 0); }
function rng(seed) { let a = seed % 4294967296 >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function cardFor(name, round) {
  const r = rng(hash('orbita|' + key(name) + '|' + key(round)));
  const cols = L.map((_, c) => { const pool = Array.from({ length: 15 }, (_, i) => c * 15 + i + 1); for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; } return pool.slice(0, 5); });
  cols[2][2] = 0;
  return Array.from({ length: 5 }, (_, row) => cols.map(col => col[row]));
}
// quais bingos a cartela tem com os números sorteados
function winsFor(card, drawn) {
  const set = new Set(drawn), ok = n => n === 0 || set.has(n), out = [];
  for (let i = 0; i < 5; i++) {
    if (card[i].every(ok)) out.push(`linha ${i + 1}`);
    if (card.every(row => ok(row[i]))) out.push(`coluna ${L[i]}`);
  }
  if ([0, 1, 2, 3, 4].every(j => ok(card[j][j])) || [0, 1, 2, 3, 4].every(j => ok(card[j][4 - j]))) out.push('diagonal');
  if ([[0, 0], [0, 4], [4, 0], [4, 4]].every(([r, c]) => ok(card[r][c]))) out.push('quatro cantos');
  if (card.flat().every(ok)) out.push('cartela cheia');
  return out;
}
// o que vale na rodada: cheia (padrão), linha (linha/coluna/diagonal) ou cantos
const MODES = { cheia: 'cartela cheia', linha: 'uma linha', cantos: 'quatro cantos' };
function wonMode(wins, mode) {
  if (mode === 'linha') return wins.some(w => /^(linha|coluna|diagonal)/.test(w));
  if (mode === 'cantos') return wins.includes('quatro cantos');
  return wins.includes('cartela cheia');
}
module.exports = { L, key, cardFor, winsFor, wonMode, MODES };
