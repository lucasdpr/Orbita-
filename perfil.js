// Perfil público de um tripulante (/u/ID): só existe para quem já entrou no site.
(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const id = (new URLSearchParams(location.search).get('id') || location.pathname.split('/u/')[1] || '').replace(/\D/g, '');
  (async () => {
    const j = await fetch('/api/site?a=profile&id=' + id).then(r => r.json()).catch(() => ({}));
    if (!j.ok) { $('#pfBox').innerHTML = `<div class="card c-login"><p>😕 ${esc(j.error || 'Perfil não encontrado.')}</p><a class="btn" href="/">Voltar ao site</a></div>`; return; }
    const p = j.profile, days = p.joined ? Math.max(0, Math.floor((Date.now() - new Date(p.joined)) / 864e5)) : 0;
    document.title = `${p.name} | Órbita`;
    const got = p.achievements.filter(a => a.got).length;
    $('#pfBox').innerHTML = `<div class="card pf-card">
      <div class="pf-head"><span class="c-av lg">${esc((Array.from(String(p.name).trim())[0] || '?').toUpperCase())}${p.avatar ? `<img src="${esc(p.avatar)}" alt="">` : ''}</span>
        <div><h2>${esc(p.name)}</h2><div class="c-tags">${p.level ? `<span class="lvl">${esc(p.level.emoji)} Nv. ${p.level.n} · ${esc(p.level.name)}</span>` : ''}<span class="days">🛰️ ${days} dias na Órbita</span>${p.staff ? '<span class="days">🛸 Staff</span>' : ''}${p.booster ? '<span class="days">💎 Booster</span>' : ''}</div>
        ${p.crew ? `<p class="pf-crew" style="--c:${esc(p.crew.color || '#b86bff')}">🚀 Tripulação <b>${esc(p.crew.name)}</b></p>` : ''}</div></div>
      <div class="pf-stats"><div><b>🚀 ${p.rockets}</b><small>foguetes</small></div><div><b>🔥 ${p.streak}</b><small>dias seguidos</small></div><div><b>🏅 ${p.best}</b><small>recorde</small></div><div><b>🎟️ ${p.eventos}</b><small>eventos</small></div></div>
      ${p.trophies.length ? `<div class="pf-trophies">${p.trophies.map(t => `<span>${esc(t.emoji)} ${esc(t.name)}</span>`).join('')}</div>` : ''}
      <h3 class="pf-h">Conquistas <small>${got}/${p.achievements.length}</small></h3>
      <div class="pf-ach">${p.achievements.map(a => `<div class="${a.got ? 'got' : ''}" title="${esc(a.name)}"><span>${esc(a.emoji)}</span><small>${esc(a.name)}</small></div>`).join('')}</div>
      <div class="pf-actions"><button class="btn" id="cardBtn">🪪 Baixar cartão para story</button><button class="btn ghost-btn" id="linkBtn">🔗 Copiar link do perfil</button></div>
    </div>`;
    $('#cardBtn').onclick = async e => { e.target.disabled = true; e.target.textContent = '⏳ Gerando…'; await window.OrbitaCard.share(p); e.target.disabled = false; e.target.textContent = '🪪 Baixar cartão para story'; };
    $('#linkBtn').onclick = async () => { const url = location.origin + '/u/' + p.id; try { await navigator.clipboard.writeText(url); $('#linkBtn').textContent = '✅ Link copiado!'; } catch (e) { prompt('Copie o link:', url); } };
  })();
})();
