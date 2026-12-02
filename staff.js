// Painel da Staff: só abre para quem o servidor confirmar que é staff (Administrador ou Gerenciar mensagens).
(() => {
  'use strict';
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const api = (a, body, extra = '') => fetch(`/api/site?a=${a}${extra}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}).then(r => r.json()).catch(() => ({ ok: false, error: 'sem conexão' }));
  const login = '/api/auth?step=login&back=' + encodeURIComponent('/staff');
  const nice = k => String(k).replace(/^dc\d+$/, 'evento do Discord').replace(/^ev-/, '').replace(/-/g, ' ');

  async function stats() {
    const j = await api('stats'); if (!j.ok) return;
    $('#kpis').innerHTML = [['🛰️', j.players, 'membros já usaram o site'], ['✅', j.hoje, 'check-ins hoje'], ['📅', j.semana, 'ativos nos últimos 7 dias'], ['🚀', j.foguetes, 'foguetes lançados']]
      .map(([e, n, t]) => `<div class="card st-kpi"><span>${e}</span><b>${n}</b><small>${t}</small></div>`).join('');
    $('#sumiram').innerHTML = j.sumiram.length ? j.sumiram.map(p => `<li><b>${esc(p.name)}</b><span>sequência de ${p.streak} · último dia ${esc(p.last || '-')}</span></li>`).join('') : '<li class="muted">Ninguém sumiu. 🎉</li>';
    $('#evStats').innerHTML = j.eventos.length ? j.eventos.map(e => `<li><b>${esc(nice(e.key))}</b><span>${e.confirmaram} confirmaram · ${e.foram} foram${e.confirmaram ? ` (${Math.round(e.foram / e.confirmaram * 100)}%)` : ''}</span></li>`).join('') : '<li class="muted">Nenhuma confirmação ainda.</li>';
    $('#voteStats').innerHTML = j.votos.length ? j.votos.map(v => `<li><b>${esc(v.title)}</b><span>${v.votos} voto${v.votos === 1 ? '' : 's'} · ${v.open ? 'aberta' : 'encerrada'}</span></li>`).join('') : '<li class="muted">Nenhuma votação ainda.</li>';
  }

  async function polls() {
    const j = await api('polls'); const list = j.ok ? j.polls : [];
    $('#pollList').innerHTML = list.map(p => `<article class="card c-poll${p.open ? '' : ' closed'}"><header><h3>${esc(p.title)}</h3><small>${p.open ? '🟢 Aberta' : '🔒 Encerrada'} · ${p.total} voto${p.total === 1 ? '' : 's'}</small></header>${p.options.map((o, i) => { const pct = p.total ? Math.round(p.votes[i] / p.total * 100) : 0; return `<div class="c-opt" style="cursor:default"><i style="width:${pct}%"></i><span>${esc(o)}</span><b>${p.votes[i]} · ${pct}%</b></div>`; }).join('')}${p.open ? `<button class="c-close" data-close="${p.id}">Encerrar votação</button>` : ''}</article>`).join('');
  }
  document.addEventListener('click', async e => { const c = e.target.closest('[data-close]'); if (c && confirm('Encerrar esta votação?')) { await api('close', { id: +c.dataset.close }); polls(); stats(); } });
  $('#pollForm').onsubmit = async e => {
    e.preventDefault();
    const j = await api('poll', { title: $('#pollTitle').value, options: $('#pollOpts').value.split('\n').map(s => s.trim()).filter(Boolean) });
    $('#pollMsg').textContent = j.ok ? '✅ Votação criada! Ela já aparece para os membros.' : '❌ ' + (j.error || 'Não deu certo.');
    if (j.ok) { e.target.reset(); polls(); }
  };

  // horário digitado é de Brasília (UTC-3, sem horário de verão)
  const brToISO = v => v ? new Date(v + ':00-03:00').toISOString() : null;
  $('#evForm').onsubmit = async e => {
    e.preventDefault(); const btn = e.target.querySelector('button'); btn.disabled = true;
    const j = await api('event', { name: $('#evName').value, description: $('#evDesc').value, start: brToISO($('#evStart').value), end: brToISO($('#evEnd').value), channel_id: $('#evWhere').value, location: $('#evLoc').value });
    btn.disabled = false;
    $('#evMsg').innerHTML = j.ok ? `✅ Evento criado! <a href="${esc(j.url)}" target="_blank" rel="noopener">Ver no Discord →</a>` : '❌ ' + esc(j.error || 'Não deu certo.');
    if (j.ok) e.target.reset();
  };

  (async () => {
    const me = await api('me');
    if (!me.user) { $('#gateBox').innerHTML = `<p>Entre com sua conta do Discord para abrir o painel.</p><a class="btn discord" href="${login}">Entrar com Discord</a>`; return; }
    if (!me.profile || !me.profile.staff) { $('#gateBox').innerHTML = `<p>Oi, <b>${esc(me.user.name)}</b>! Este painel é só para a staff da Órbita.</p><a class="btn" href="/membro">Ir para a Área do Membro</a>`; return; }
    $('#gateBox').innerHTML = `<p>Bem-vindo(a), <b>${esc(me.user.name)}</b>! 🛸</p>`;
    $('#panel').hidden = false;
    const v = await api('voice');
    if (v.ok) $('#evWhere').insertAdjacentHTML('beforeend', v.channels.map(c => `<option value="${esc(c.id)}">🔊 ${esc(c.name)}</option>`).join(''));
    stats(); polls();
  })();
})();
