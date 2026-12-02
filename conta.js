// Conta do Discord no site: botão "Entrar com Discord", Minha Órbita (perfil + aniversário),
// Votações e "Eu vou!" nos eventos. Tudo passa por /api/site (o servidor confere quem é quem).
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const back = () => encodeURIComponent(location.pathname + (location.hash || ''));
  // volta para a página indicada (padrão: a Área do Membro)
  const loginUrl = (to = '/membro') => `/api/auth?step=login&back=${encodeURIComponent(to)}`;
  const api = (a, body, extra = '') => fetch(`/api/site?a=${a}${extra}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}).then(r => r.json()).catch(() => ({ ok: false, error: 'sem conexão' }));
  const initial = n => (Array.from(String(n || '?').trim())[0] || '?').toUpperCase();
  const av = (p, cls = '') => `<span class="c-av ${cls}">${esc(initial(p.name))}${p.avatar ? `<img src="${esc(p.avatar)}" alt="" loading="lazy" onerror="this.remove()">` : ''}</span>`;
  let ME = null, PROFILE = null;

  // ---------- botão no menu ----------
  function renderNav() {
    const menu = $('#menu'); if (!menu) return;
    let box = $('#navMe'); if (!box) { box = document.createElement('span'); box.id = 'navMe'; menu.insertBefore(box, menu.querySelector('[data-invite]')); }
    box.innerHTML = ME && ME.member
      ? `<a class="nav-me" href="/membro" title="Área do Membro">${av(ME, 'sm')}<span>${esc(ME.name)}</span></a>`
      : `<a class="btn small discord" href="${loginUrl()}" title="Entrar com Discord">Login</a>`;
  }

  // ---------- Minha Órbita ----------
  function renderProfile() {
    const sec = $('#perfil'); if (!sec) return;
    const box = $('#perfilBox');
    if (!ME) { box.innerHTML = `<div class="card c-login"><p>Entre com sua conta do Discord para ver seu perfil na Órbita, cadastrar seu aniversário, votar nas enquetes e confirmar presença nos eventos.</p><a class="btn discord" href="${loginUrl(location.pathname)}">Entrar com Discord</a> <button class="btn ghost-btn" data-code-login>📲 Entrar com código</button><small>O site só vê seu nome e sua foto.</small></div>`; return; }
    if (!ME.member) { box.innerHTML = `<div class="card c-login"><p>Oi, <b>${esc(ME.name)}</b>! Você ainda não está no servidor da Órbita.</p><a class="btn" data-invite href="https://discord.gg/aD2ArYSsm4" target="_blank" rel="noopener">Entrar no servidor</a> <a class="c-out" href="/api/auth?step=logout&back=${back()}">Sair</a></div>`; return; }
    const p = PROFILE || {}, days = p.joined ? Math.max(0, Math.floor((Date.now() - new Date(p.joined)) / 864e5)) : null;
    const b = p.bday;
    box.innerHTML = `<div class="card c-profile">
      <div class="c-head">${av(ME, 'lg')}<div><h3>${esc(ME.name)}</h3><div class="c-tags">${p.level ? `<span class="lvl">${esc(p.level.emoji)} Nv. ${p.level.n} · ${esc(p.level.name)}</span>` : ''}${days !== null ? `<span class="days">🛰️ ${days} dia${days === 1 ? '' : 's'} na Órbita</span>` : ''}${p.booster ? '<span class="days">💎 Booster</span>' : ''}${p.staff ? '<span class="days">🛸 Staff</span>' : ''}</div></div><a class="c-out" href="/api/auth?step=logout&back=${back()}">Sair</a></div>
      ${(p.roles || []).length ? `<div class="c-roles">${p.roles.map(r => `<span>${esc(r.emoji)} ${esc(r.name)}</span>`).join('')}</div>` : ''}
      ${checkinHTML(p.game)}
      <div class="c-tools">
        <a class="btn small" href="/u/${esc(ME.id)}">👤 Meu perfil público</a>
        <button class="btn small" id="myCard">🪪 Baixar meu cartão</button>
        ${p.game ? `<label class="c-switch"><input type="checkbox" id="remindT"${p.game.remind ? ' checked' : ''}><span>🔔 Lembrete diário do check-in (DM às ~20h)</span></label>` : ''}
        <button class="btn small" id="installBtn" hidden>📲 Instalar o app da Órbita</button>
        <button class="btn small" id="pushBtn" hidden>🔔 Ativar notificações</button>
        <small id="pushMsg" class="c-pushmsg"></small>
      </div>
      <div class="c-bday"><b>🎂 Meu aniversário</b>${b ? `<p>${b.d} de ${esc(b.monthName)} · ${b.days === 0 ? '🎉 é hoje!' : b.days === 1 ? 'amanhã!' : `faltam ${b.days} dias`}</p>` : '<p>Ainda não cadastrado.</p>'}
        <form id="bdForm" class="c-form"><select id="bdD" aria-label="Dia">${Array.from({ length: 31 }, (_, i) => `<option${b && b.d === i + 1 ? ' selected' : ''}>${i + 1}</option>`).join('')}</select><select id="bdM" aria-label="Mês">${MONTHS.map((m, i) => `<option value="${i + 1}"${b && b.m === i + 1 ? ' selected' : ''}>${m}</option>`).join('')}</select><button class="btn small">${b ? 'Alterar' : 'Salvar'}</button></form><small id="bdMsg">Só dia e mês. No dia, a Órbita inteira te dá parabéns. 🎉</small></div>
    </div>`;
    $('#bdForm').onsubmit = async e => {
      e.preventDefault(); const btn = e.submitter || $('#bdForm button'); btn.disabled = true;
      const j = await api('bday', { d: +$('#bdD').value, m: +$('#bdM').value });
      btn.disabled = false;
      if (j.ok) { PROFILE.bday = j.bday; renderProfile(); $('#bdMsg').textContent = '✅ Aniversário salvo!'; } else $('#bdMsg').textContent = '❌ ' + (j.error || 'Não deu certo.');
    };
  }

  // ---------- check-in diário: 7 dias seguidos = 1 foguete ----------
  function checkinHTML(g) {
    if (!g) return '';
    const fill = g.today ? (g.streak % 7 || 7) : g.streak % 7;
    return `<div class="c-fuel"><div class="c-fuel-top"><b>🚀 Diário de bordo</b><span>${g.rockets} foguete${g.rockets === 1 ? '' : 's'} lançado${g.rockets === 1 ? '' : 's'}</span></div>
      <div class="c-tank" aria-label="${fill} de 7 dias">${Array.from({ length: 7 }, (_, i) => `<i class="${i < fill ? 'on' : ''}"></i>`).join('')}<span class="c-rocket">🚀</span></div>
      <p>${g.today ? `✅ Check-in de hoje feito! Sequência: <b>${g.streak} dia${g.streak === 1 ? '' : 's'}</b>. Volte amanhã.` : g.streak ? `Sequência: <b>${g.streak} dia${g.streak === 1 ? '' : 's'}</b>. Faça o check-in de hoje para não perder!` : 'Faça check-in todo dia: com 7 dias seguidos, seu foguete decola! 🔥'}</p>
      ${g.today ? '' : '<button class="btn" id="ckBtn">⛽ Fazer check-in de hoje</button>'}
      <small>Recorde: ${g.best} dia${g.best === 1 ? '' : 's'} seguidos · ${g.eventos} evento${g.eventos === 1 ? '' : 's'} com presença confirmada</small>
      ${g.linked ? '<small class="c-linked">🔗 Seus números aparecem no Discord (cargos vinculados)</small>' : '<a class="c-link" href="/api/auth?step=login&linked=1&back=%2Fmembro">🔗 Mostrar meus foguetes no Discord (cargos vinculados)</a>'}</div>`;
  }
  function launch() {
    const el = document.createElement('div'); el.className = 'c-launch'; el.innerHTML = '<span>🚀</span><b>FOGUETE LANÇADO!</b><small>7 dias seguidos de check-in. Você subiu no ranking!</small>';
    document.body.appendChild(el); setTimeout(() => el.remove(), 4200);
  }
  document.addEventListener('click', async e => {
    const b = e.target.closest('#ckBtn'); if (!b) return;
    b.disabled = true;
    const r = await api('checkin', {});
    if (!r.ok) { alert(r.error || 'Não deu certo.'); b.disabled = false; return; }
    if (r.launched) launch();
    const j = await api('me'); PROFILE = j.profile || PROFILE; renderProfile(); renderRank();
  });

  // ---------- cartão, lembrete e instalar app ----------
  let installEvt = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; const b = $('#installBtn'); if (b) b.hidden = false; });
  document.addEventListener('click', async e => {
    if (e.target.closest('#myCard')) {
      const b = e.target.closest('#myCard'); b.disabled = true; b.textContent = '⏳ Gerando…';
      const r = await api('profile', null, '&id=' + ME.id);
      if (r.ok && window.OrbitaCard) await window.OrbitaCard.share(r.profile); else alert(r.error || 'Não deu para gerar o cartão.');
      b.disabled = false; b.textContent = '🪪 Baixar meu cartão';
    }
    if (e.target.closest('#installBtn') && installEvt) { installEvt.prompt(); await installEvt.userChoice.catch(() => {}); installEvt = null; e.target.closest('#installBtn').hidden = true; }
  });
  document.addEventListener('change', async e => {
    if (e.target.id !== 'remindT') return;
    const r = await api('remind', { on: e.target.checked });
    if (!r.ok) { e.target.checked = !e.target.checked; alert(r.error || 'Não deu certo.'); }
  });

  // ---------- notificações no celular ----------
  const pushOK = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const b64 = s => { const p = '='.repeat((4 - s.length % 4) % 4), r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...r].map(c => c.charCodeAt(0))); };
  async function pushState() {
    const btn = $('#pushBtn'), msg = $('#pushMsg'); if (!btn) return;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent), standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
    if (!pushOK()) { if (ios && !standalone) msg.textContent = '📲 No iPhone, as notificações funcionam com o app instalado (Compartilhar → Adicionar à Tela de Início).'; return; }
    btn.hidden = false;
    const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
    btn.textContent = sub ? '🔕 Desativar notificações' : '🔔 Ativar notificações';
    btn.dataset.on = sub ? '1' : '';
    if (Notification.permission === 'denied') { msg.textContent = 'As notificações estão bloqueadas nas configurações do navegador/celular.'; }
  }
  // liga as notificações (usado pelo botão do perfil e pela janelinha que aparece ao entrar)
  async function subscribePush() {
    if (await Notification.requestPermission() !== 'granted') return 'Você não permitiu as notificações.';
    const reg = await navigator.serviceWorker.ready;
    const k = await api('push_key'); if (!k.key) throw new Error('sem chave');
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(k.key) });
    const r = await api('push_sub', { sub: sub.toJSON() });
    return r.ok ? '✅ Pronto! Você vai receber as novidades da Órbita.' : '❌ ' + (r.error || 'Não deu certo.');
  }
  document.addEventListener('click', async e => {
    const btn = e.target.closest('#pushBtn'); if (!btn) return;
    btn.disabled = true; const msg = $('#pushMsg');
    try {
      const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription();
      if (btn.dataset.on) { if (sub) { await api('push_unsub', { endpoint: sub.endpoint }); await sub.unsubscribe(); } msg.textContent = 'Notificações desativadas.'; }
      else msg.textContent = await subscribePush();
    } catch (err) { msg.textContent = '❌ Não deu para ativar as notificações neste aparelho.'; }
    btn.disabled = false; pushState();
  });
  // janelinha ao entrar: só para quem está logado, nunca respondeu ao pedido e não fechou nos últimos 3 dias
  async function pushAsk() {
    try {
      if (!pushOK() || Notification.permission !== 'default') return;
      if (Date.now() - (+localStorage.getItem('orbita-push-x') || 0) < 3 * 864e5) return;
      const reg = await navigator.serviceWorker.ready; if (await reg.pushManager.getSubscription()) return;
    } catch (e) { return; }
    const box = document.createElement('div'); box.className = 'push-ask'; box.setAttribute('role', 'dialog');
    box.innerHTML = '<div class="pa-card"><img src="/assets/icon-192.png?v=3" alt=""><div><b>Ativar notificações?</b><p>Avisamos quando tiver <b>votação nova</b>, <b>evento novo</b> e para <b>acender seu foguete</b> 🚀. Nada de spam.</p><div class="pa-row"><button class="btn small" data-pa="yes">🔔 Ativar</button><button class="pa-no" data-pa="no">Agora não</button></div><small class="pa-msg"></small></div></div>';
    document.body.appendChild(box);
    box.addEventListener('click', async e => {
      const a = e.target.closest('[data-pa]'); if (!a) return;
      if (a.dataset.pa === 'no') { try { localStorage.setItem('orbita-push-x', String(Date.now())); } catch (x) { } box.remove(); return; }
      a.disabled = true; let m;
      try { m = await subscribePush(); } catch (x) { m = '❌ Não deu para ativar neste aparelho.'; }
      box.querySelector('.pa-msg').textContent = m; pushState();
      setTimeout(() => box.remove(), 1800);
    });
  }

  // ---------- ranking de foguetes ----------
  async function renderRank() {
    const box = $('#rankList'); if (!box) return;
    const j = await api('rank');
    const list = j.ok ? j.rockets : [];
    box.innerHTML = list.length ? list.map((p, i) => `<li class="${p.launched ? 'hot' : ''}"><span class="pos">${['🥇', '🥈', '🥉'][i] || (i + 1) + 'º'}</span>${av(p, 'sm')}<span class="nm">${p.id ? `<a href="/u/${esc(p.id)}">${esc(p.name)}</a>` : esc(p.name)}${p.launched ? ' <em>🚀 acabou de lançar!</em>' : ''}</span><span class="rk">🚀 ${p.rockets}</span><span class="st">🔥 ${p.streak}</span></li>`).join('')
      : '<li class="empty">Ninguém lançou foguete ainda. Faça seu check-in e seja a primeira pessoa! 🚀</li>';
  }

  // ---------- votações ----------
  async function renderPolls() {
    const box = $('#pollList'); if (!box) return;
    const j = await api('polls');
    const polls = j.ok ? j.polls : [];
    box.innerHTML = polls.length ? polls.map(p => `<article class="card c-poll${p.open ? '' : ' closed'}" data-id="${p.id}"><header><h3>${esc(p.title)}</h3><small>${p.open ? '🟢 Aberta' : '🔒 Encerrada'} · ${p.total} voto${p.total === 1 ? '' : 's'}</small></header>
      ${p.options.map((o, i) => { const pct = p.total ? Math.round(p.votes[i] / p.total * 100) : 0; return `<button class="c-opt${p.mine === i ? ' mine' : ''}" data-o="${i}" ${p.open ? '' : 'disabled'}><i style="width:${pct}%"></i><span>${p.mine === i ? '✔ ' : ''}${esc(o)}</span><b>${pct}%</b></button>`; }).join('')}
      ${PROFILE && PROFILE.staff && p.open ? `<button class="c-close" data-close="${p.id}">Encerrar votação</button>` : ''}</article>`).join('')
      : '<div class="events-empty"><span class="ico">🗳️</span><div><b>Nenhuma votação no momento.</b>Quando a staff abrir uma, ela aparece aqui.</div></div>';
    if ($('#pollNew')) $('#pollNew').hidden = !(PROFILE && PROFILE.staff);
  }
  document.addEventListener('click', async e => {
    const opt = e.target.closest('.c-opt'); const close = e.target.closest('[data-close]');
    if (opt) {
      if (!ME) { location.href = loginUrl(location.pathname); return; }
      opt.disabled = true;
      const j = await api('vote', { id: +opt.closest('.c-poll').dataset.id, option: +opt.dataset.o });
      if (!j.ok) alert(j.error || 'Não deu certo.');
      renderPolls();
    }
    if (close && confirm('Encerrar esta votação?')) { await api('close', { id: +close.dataset.close }); renderPolls(); }
    const at = e.target.closest('.ev-attend');
    if (at) {
      at.disabled = true; at.textContent = '⏳ Conferindo quem está na call…';
      const j = await api('attend', { key: at.dataset.key });
      alert(j.ok ? `✅ Na call agora (${j.present.length}): ${j.present.join(', ') || 'ninguém'}\n\n❌ Não estão (${j.absent.length}): ${j.absent.join(', ') || 'ninguém'}` : (j.error || 'Não deu certo.'));
      at.disabled = false; at.textContent = '📍 Conferir presença (staff)';
    }
    const go = e.target.closest('.ev-go');
    if (go) {
      if (!ME) { location.href = loginUrl(location.pathname); return; }
      go.disabled = true;
      const j = await api('rsvp', { key: go.dataset.key, on: go.dataset.on === '1' });
      if (!j.ok) alert(j.error || 'Não deu certo.');
      loadRsvp();
    }
  });
  function setupPollForm() {
    const f = $('#pollForm'); if (!f) return;
    f.onsubmit = async e => {
      e.preventDefault();
      const opts = $('#pollOpts').value.split('\n').map(s => s.trim()).filter(Boolean);
      const j = await api('poll', { title: $('#pollTitle').value, options: opts });
      $('#pollMsg').textContent = j.ok ? '✅ Votação criada!' : '❌ ' + (j.error || 'Não deu certo.');
      if (j.ok) { f.reset(); renderPolls(); }
    };
  }

  // ---------- "Eu vou!" nos eventos ----------
  let rsvpTimer = null, rsvpCache = null;
  function fillRsvp(data) {
    for (const s of document.querySelectorAll('.ev-rsvp[data-key]')) {
      const r = data[s.dataset.key] || { n: 0, people: [], mine: false };
      s.innerHTML = `<div class="ev-people">${r.people.slice(0, 8).map(p => av(p, 'xs')).join('')}${r.n > 8 ? `<span class="more">+${r.n - 8}</span>` : ''}<small>${r.n ? `${r.n} vai${r.n === 1 ? '' : 'o'}` : 'Seja a primeira pessoa a confirmar!'}</small></div>
        <button class="btn small ev-go${r.mine ? ' on' : ''}" data-key="${esc(s.dataset.key)}" data-on="${r.mine ? '0' : '1'}">${r.mine ? '✔ Eu vou!' : '🙋 Eu vou!'}</button>${PROFILE && PROFILE.staff && r.n ? `<button class="ev-attend" data-key="${esc(s.dataset.key)}">📍 Conferir presença (staff)</button>` : ''}`;
    }
  }
  async function loadRsvp() {
    const slots = [...document.querySelectorAll('.ev-rsvp[data-key]')]; if (!slots.length) return;
    const keys = [...new Set(slots.map(s => s.dataset.key))].join(',');
    const j = await api('rsvp', null, '&keys=' + encodeURIComponent(keys));
    if (j.ok) { rsvpCache = j.rsvp; fillRsvp(rsvpCache); }
  }
  const evBox = $('#events');
  if (evBox) new MutationObserver(() => { if (rsvpCache) fillRsvp(rsvpCache); clearTimeout(rsvpTimer); rsvpTimer = setTimeout(loadRsvp, 200); }).observe(evBox, { childList: true });

  // ---------- aviso de ícone novo (iPhone não atualiza o ícone de app salvo na tela inicial) ----------
  const ICON_V = 3;   // aumente junto com o ?v= dos ícones quando trocar o ícone
  (function iconNotice() {
    const standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    let seen = 0; try { seen = +localStorage.getItem('orbita-icon-v') || 0; } catch (e) { }
    const save = () => { try { localStorage.setItem('orbita-icon-v', String(ICON_V)); } catch (e) { } };
    if (!standalone || !ios) { save(); return; }   // só faz sentido no app instalado no iPhone
    if (seen >= ICON_V) return;
    const el = document.createElement('div'); el.className = 'icon-notice';
    el.innerHTML = `<img src="/assets/icon-180.png?v=${ICON_V}" alt=""><div><b>🐄 O app da Órbita tem ícone novo!</b><p>No iPhone o ícone não troca sozinho. Para ver o novo: segure o ícone da Órbita na tela inicial → <b>Remover app</b>. Depois abra o site no Safari → <b>Compartilhar</b> → <b>Adicionar à Tela de Início</b>.</p><button class="btn small">Entendi</button></div>`;
    el.querySelector('button').onclick = () => { save(); el.remove(); };
    document.body.appendChild(el);
  })();

  // ---------- início ----------
  (async () => {
    if (/[?&]login=erro/.test(location.search)) setTimeout(() => alert('O login com o Discord não deu certo. Tente de novo.'), 300);
    const j = await api('me');
    ME = j.user || null; PROFILE = j.profile || null;
    renderNav(); renderProfile(); renderPolls(); setupPollForm(); loadRsvp(); renderRank(); pushState(); if (ME) setTimeout(pushAsk, 2500);
  })();
})();
