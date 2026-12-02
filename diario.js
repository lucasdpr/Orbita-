// Área do Membro: roleta diária, missão do dia, elogio anônimo e ranking da semana (API: /api/daily).
(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const api = (a, body, q = '') => fetch('/api/daily?a=' + a + q, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}).then(r => r.json()).catch(() => ({ ok: false, error: 'Sem conexão.' }));
  let T = null, target = null;

  async function week() {
    const r = await api('week'), el = $('#weekList'); if (!el) return;
    el.innerHTML = r.ok && r.rank.length ? r.rank.map((p, i) => `<li><span class="rk">${i + 1}º</span><a href="/u/${esc(p.id)}" class="nm">${esc(p.name)}${p.comet ? ' ☄️' : ''}</a><span class="st">${p.pts} pts</span></li>`).join('')
      : '<li class="empty">Ninguém pontuou esta semana ainda. Seja a primeira pessoa! 🚀</li>';
  }

  function render() {
    const box = $('#daily'); if (!box || !T) return;
    const m = T.mission;
    box.innerHTML = `
      <div class="card d-card"><b>🎯 Missão do dia</b><p class="d-big">${esc(m.label)}</p><p class="d-sm">${esc(m.hint)}</p>
        ${m.done ? '<p class="d-ok">✅ Missão cumprida! +3 pontos</p>' : '<button class="btn small" id="dMission">Conferir</button>'}<small class="d-msg" id="dMissionMsg"></small></div>
      <div class="card d-card"><b>🎰 Roleta do dia</b>
        ${T.spin ? `<p class="d-big">${esc(T.spin.label)}</p><p class="d-sm">Volte amanhã para girar de novo.</p>`
          : T.checkin ? '<div class="d-wheel" id="dWheel">🎰</div><button class="btn small" id="dSpin">Girar</button>' : '<p class="d-sm">Faça o check-in de hoje (no seu perfil) para liberar a roleta.</p>'}
        <small class="d-msg" id="dSpinMsg"></small></div>
      <div class="card d-card"><b>💌 Elogio anônimo</b>
        ${T.praised ? '<p class="d-ok">Elogio de hoje enviado 💜</p>' : `<input id="dWho" placeholder="Para quem? (digite o nome)" autocomplete="off"><div id="dPeople" class="d-people"></div>
          <select id="dPhrase">${T.praises.map((p, i) => `<option value="${i}">${esc(p)}</option>`).join('')}</select>
          <button class="btn small" id="dSend" disabled>Enviar anônimo</button>`}<small class="d-msg" id="dPraiseMsg"></small>
        <p class="d-sm">Ninguém fica sabendo quem mandou.</p></div>
      <div class="card d-card"><b>🫶 Elogios que você recebeu <span class="d-n">${T.received.total}</span></b>
        ${T.received.last.length ? '<ul class="d-list">' + T.received.last.map(g => `<li>${esc(g.msg)}</li>`).join('') + '</ul>' : '<p class="d-sm">Ainda nenhum. Que tal começar mandando um?</p>'}</div>`;
  }

  async function load() { const r = await api('today'); if (r.ok) { T = r; render(); } }

  let timer = null;
  document.addEventListener('input', e => {
    if (e.target.id !== 'dWho') return;
    target = null; $('#dSend').disabled = true; clearTimeout(timer);
    const q = e.target.value.trim();
    timer = setTimeout(async () => {
      const r = q.length >= 2 ? await api('people', null, '&q=' + encodeURIComponent(q)) : { people: [] };
      $('#dPeople').innerHTML = (r.people || []).map(p => `<button type="button" data-pid="${esc(p.id)}" data-pn="${esc(p.name)}">${esc(p.name)}</button>`).join('') || (q.length >= 2 ? '<small>Ninguém com esse nome entrou no site ainda.</small>' : '');
    }, 300);
  });
  document.addEventListener('click', async e => {
    const pick = e.target.closest('[data-pid]');
    if (pick) { target = pick.dataset.pid; $('#dWho').value = pick.dataset.pn; $('#dPeople').innerHTML = ''; $('#dSend').disabled = false; return; }
    const id = e.target.id;
    if (id === 'dMission') { e.target.disabled = true; const r = await api('mission', {}); if (r.ok) load(); else { $('#dMissionMsg').textContent = r.error; e.target.disabled = false; } }
    if (id === 'dSpin') {
      e.target.disabled = true; const w = $('#dWheel'); w.classList.add('spin');
      const r = await api('spin', {});
      setTimeout(() => { w.classList.remove('spin'); if (r.ok) { w.textContent = r.prize.label; setTimeout(() => { load(); week(); }, 1500); } else { $('#dSpinMsg').textContent = r.error; e.target.disabled = false; } }, 1200);
    }
    if (id === 'dSend' && target) {
      e.target.disabled = true; const r = await api('praise', { to: target, msg: +$('#dPhrase').value });
      if (r.ok) { $('#dPraiseMsg').textContent = `💜 Enviado para ${r.name}!`; setTimeout(() => { load(); week(); }, 1200); } else { $('#dPraiseMsg').textContent = r.error; e.target.disabled = false; }
    }
  });
  // o check-in é feito no conta.js: quando ele termina, atualiza a roleta
  document.addEventListener('click', e => { if (e.target.closest('.c-fuel .btn')) setTimeout(load, 1500); });
  load(); week();
})();
