// Bingo da Órbita (página /bingo). Estado ao vivo em /api/bingo (o servidor guarda; aqui só mostra).
(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem('bingo:' + k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem('bingo:' + k, JSON.stringify(v)); } catch (e) { } }
  };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ===== IGUAL a api/_bingo.js (não mude um sem o outro) =====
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
  function winsFor(card, drawn) {
    const set = new Set(drawn), ok = n => n === 0 || set.has(n), out = [];
    for (let i = 0; i < 5; i++) { if (card[i].every(ok)) out.push(`linha ${i + 1}`); if (card.every(row => ok(row[i]))) out.push(`coluna ${L[i]}`); }
    if ([0, 1, 2, 3, 4].every(j => ok(card[j][j])) || [0, 1, 2, 3, 4].every(j => ok(card[j][4 - j]))) out.push('diagonal');
    if ([[0, 0], [0, 4], [4, 0], [4, 4]].every(([r, c]) => ok(card[r][c]))) out.push('quatro cantos');
    if (card.flat().every(ok)) out.push('cartela cheia');
    return out;
  }
  // ===========================================================
  const letter = n => L[Math.floor((n - 1) / 15)];
  const gridHTML = (card, cls) => L.map(l => `<div class="h">${l}</div>`).join('') + card.flat().map(n => n === 0 ? `<div class="cell free" aria-label="espaço livre"><img src="assets/icon.svg" alt=""></div>` : `<div class="cell ${cls(n)}" data-n="${n}" role="button">${n}</div>`).join('');
  const winnersHTML = ws => ws.map(w => { const n = String(w.name || '?'); return `<div class="winner"><span class="av">${esc((Array.from(n.trim())[0] || '?').toUpperCase())}${w.avatar ? `<img src="${esc(w.avatar)}" alt="" onerror="this.remove()">` : ''}</span><div><span class="bubble">BINGO!!</span><small><span class="nm">${esc(n)}</span> · no ${w.n}º número</small></div></div>`; }).join('');
  const MODES = { cheia: 'cartela cheia', linha: 'uma linha', cantos: 'quatro cantos' };
  const wonMode = (wins, mode) => mode === 'linha' ? wins.some(w => /^(linha|coluna|diagonal)/.test(w)) : mode === 'cantos' ? wins.includes('quatro cantos') : wins.includes('cartela cheia');

  // ---------- estado ao vivo ----------
  let S = { round: '', mode: 'cheia', drawn: [], winners: [] }, lastAt = -1;
  const api = async (body) => {
    const r = await fetch('/api/bingo' + (body ? '' : '?t=' + Math.floor(Date.now() / 2000)), body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
    return r.json().catch(() => ({ ok: false, error: 'sem resposta do site' }));
  };
  async function poll() {
    try { const j = await api(); if (j && j.ok) apply(j); else $('#pStatus').textContent = 'Sem conexão com o sorteio. Tentando de novo…'; }
    catch (e) { $('#pStatus').textContent = 'Sem conexão. Tentando de novo…'; }
  }
  function apply(j) {
    if (j.at === lastAt) return;
    const newRound = j.round !== S.round; lastAt = j.at; S = { round: j.round || '', mode: j.mode || 'cheia', drawn: j.drawn || [], winners: j.winners || [], ended: !!j.ended };
    const last = S.drawn[S.drawn.length - 1];
    // jogador
    $('#pL').textContent = last ? letter(last) : '—'; $('#pN').textContent = last || '?';
    $('#pStatus').textContent = !S.round ? 'Aguardando a staff começar a rodada…' : S.ended ? '🏁 Bingo finalizado! Parabéns a quem ganhou 🎉' : `Rodada ${S.round} · vale ${MODES[S.mode] || 'cartela cheia'} · ${S.drawn.length} de 75 sorteados`;
    $('#pRecent').innerHTML = S.drawn.slice(-8).reverse().map(n => `<i>${letter(n)}-${n}</i>`).join('');
    ['#pWin', '#hWin'].forEach(id => { $(id).hidden = !S.winners.length; $(id).innerHTML = S.winners.length ? winnersHTML(S.winners) : ''; });
    if (newRound) $('#pMsg').innerHTML = '';
    if (player) drawPlayer();
    renderHost();
  }
  // pergunta "saiu número novo?" a cada 3 s só durante a rodada; fora dela, a cada 10 s (economiza a cota do site)
  (function loop() { setTimeout(async () => { if (!document.hidden) await poll(); loop(); }, S.round && !S.ended ? 3000 : 10000); })();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });

  // ---------- abas (#staff abre direto no sorteio) ----------
  function tab(host) { $('#play').hidden = host; $('#host').hidden = !host; $('#tPlay').setAttribute('aria-selected', !host); $('#tHost').setAttribute('aria-selected', host); history.replaceState(null, '', host ? '#staff' : location.pathname); }
  $('#tPlay').onclick = () => tab(false); $('#tHost').onclick = () => tab(true);

  // ---------- jogador (logado com Discord) ----------
  let player = null, ME = null;   // player = id da conta (semente da cartela)
  let claimed = '';   // rodada em que já gritamos bingo
  function drawPlayer() {
    if (!player || !S.round) { $('#pCard').hidden = true; return; }
    const card = cardFor(player, S.round), drawn = new Set(S.drawn);
    $('#pWho').innerHTML = `<span class="me">${ME.avatar ? `<img src="${esc(ME.avatar)}" alt="">` : ''}${esc(ME.name)}</span>`; $('#pCode').textContent = 'rodada: ' + S.round;
    $('#pGrid').innerHTML = gridHTML(card, n => drawn.has(n) ? 'on' : '');
    $('#pCard').hidden = false;
    const roundKey = S.round + '|' + S.mode;
    if (claimed !== roundKey && wonMode(winsFor(card, S.drawn), S.mode)) { claimed = roundKey; shout(); }
  }
  async function shout() {
    $('#pMsg').innerHTML = '<div class="result ok">🎉 Sua cartela fechou! Confirmando seu BINGO…</div>';
    const j = await api({ action: 'bingo' });
    $('#pMsg').innerHTML = `<div class="result ${j.valid ? 'ok' : 'no'}">${j.valid ? '🎉 BINGO confirmado! Sua foto já apareceu para todo mundo.' : '❌ ' + esc(j.error || 'Não deu certo agora, tentando de novo…')}</div>`;
    if (!j.valid) claimed = '';
    poll();
  }
  async function whoami() {
    if (/[?&]login=erro/.test(location.search)) $('#pFormMsg').innerHTML = '<div class="result no">❌ O login não deu certo. Tente de novo.</div>';
    const j = await fetch('/api/auth?step=me').then(r => r.json()).catch(() => ({}));
    ME = j.user || null;
    if (!ME) return;
    if (!ME.member) { $('#pFormMsg').innerHTML = '<div class="result no">Você precisa estar no servidor da Órbita para jogar. <a data-invite href="https://discord.gg/aD2ArYSsm4" target="_blank" rel="noopener">Entrar no servidor →</a></div>'; return; }
    player = ME.id; $('#pForm').hidden = true; drawPlayer();
    // aba da staff só aparece para quem o servidor confirmar que é staff
    const st = await api({ action: 'check' });
    if (st.ok) { $('#tHost').hidden = false; if (location.hash === '#staff') staffLogin(); }
    else if (location.hash === '#staff') tab(false);
  }
  // ---------- staff ----------
  $('#hBoard').innerHTML = L.map((l, c) => `<div class="bl">${l}</div>` + Array.from({ length: 15 }, (_, i) => `<span data-b="${c * 15 + i + 1}">${c * 15 + i + 1}</span>`).join('')).join('');
  let animLast = null;
  function renderHost() {
    const last = S.drawn[S.drawn.length - 1];
    $('#hL').textContent = last ? letter(last) : '—'; $('#hN').textContent = last || '?';
    $('#hC').textContent = S.drawn.length ? `${S.drawn.length} de 75 sorteados` : 'Nenhum número sorteado';
    if (last && last !== animLast) { animLast = last; ['#hN', '#pN'].forEach(id => { const n = $(id); n.classList.remove('pop'); void n.offsetWidth; n.classList.add('pop'); }); }
    const set = new Set(S.drawn);
    document.querySelectorAll('#hBoard span').forEach(s => { const b = +s.dataset.b; s.classList.toggle('on', set.has(b)); s.classList.toggle('last', b === last); });
    $('#hRecent').innerHTML = S.drawn.slice(-12).reverse().map(n => `<i>${letter(n)}-${n}</i>`).join('');
    $('#hInfo').textContent = S.round ? `Rodada atual: ${S.round} · vale ${MODES[S.mode] || 'cartela cheia'}${S.ended ? ' · 🏁 FINALIZADA (comece uma nova rodada)' : ''}` : 'Nenhuma rodada começou ainda. Digite um código e clique em "Começar rodada".';
    $('#hDraw').disabled = !S.round || S.ended || S.drawn.length >= 75;
  }
  async function staff(body, btn) {
    if (btn) btn.disabled = true;
    const j = await api(body);
    if (btn) btn.disabled = false;
    if (j.ok && j.at) apply(j);
    if (!j.ok) alert(j.error || 'Não deu certo agora.');
    return j;
  }
  async function staffLogin() {
    if (!ME) return;
    const j = await api({ action: 'check' });
    if (j.ok) { $('#hLogin').hidden = true; $('#hPanel').hidden = false; renderHost(); }
    else $('#hLoginMsg').innerHTML = `<div class="result no">❌ ${esc(j.error || 'Sem permissão')}</div>`;
  }
  $('#tHost').addEventListener('click', () => staffLogin());
  $('#hNew').onclick = () => {
    const r = $('#hRound').value.trim(); if (!key(r)) { $('#hRound').focus(); return; }
    if (S.drawn.length && !confirm(`Começar a rodada "${r}"? Os números da rodada atual serão apagados.`)) return;
    staff({ action: 'new', round: r, mode: $('#hMode').value }, $('#hNew'));
  };
  $('#hDraw').onclick = () => staff({ action: 'draw' }, $('#hDraw'));
  whoami();
  if (location.hash === '#staff') tab(true);
  poll();
})();
