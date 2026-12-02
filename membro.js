// Área do Membro: lista de eventos (do Discord, ou do data.js) com espaço para o "Eu vou!" (o conta.js preenche).
(() => {
  'use strict';
  const D = window.ORBITA || {};
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // MESMA chave do app.js (evKey): id do evento do Discord, ou o título sem acentos
  const evKey = e => { const m = String(e.url || '').match(/(\d{15,})\/?$/); return m ? 'dc' + m[1] : 'ev-' + String(e.title || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60); };
  const fmt = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' });
  function render(list) {
    $('#events').innerHTML = list.length ? list.map(e => { const t = e.date ? new Date(e.date) : null;
      return `<article class="card glow ev">${e.image ? `<img class="ev-cover" src="${esc(e.image)}" alt="" loading="lazy">` : ''}<span class="tag">${esc(e.tag || 'Evento')}</span>${e.emoji ? `<div class="ev-ico">${esc(e.emoji)}</div>` : ''}<h3>${esc(e.title)}</h3><div class="date">${esc(t ? fmt.format(t) : (e.when || 'Data a confirmar'))}</div>${e.location ? `<div class="ev-loc">📍 ${esc(e.location)}</div>` : ''}<p>${esc(String(e.desc || '').slice(0, 220))}</p><div class="ev-rsvp" data-key="${esc(evKey(e))}"></div>${e.url ? `<a class="ev-link" href="${esc(e.url)}" target="_blank" rel="noopener">Ver no Discord →</a>` : ''}</article>`; }).join('')
      : '<div class="events-empty"><span class="ico">🔭</span><div><b>Nenhum evento agendado agora.</b>Os próximos são anunciados no #eventos.</div></div>';
  }
  render(D.events || []);
  fetch('/api/discord').then(r => r.json()).then(j => { if (j && Array.isArray(j.events) && j.events.length) render(j.events); }).catch(() => {});
  // ---------- topo do app: saudação com foto, nível e sequência ----------
  fetch('/api/site?a=me').then(r => r.json()).then(j => {
    const u = j.user, p = j.profile || {};
    if (p.staff) { $('#staffLink').hidden = false; $('#staffSwitch').hidden = false; }
    if (!u) { $('#ahHello').textContent = 'Bem-vinde à'; $('#ahName').textContent = 'Órbita'; $('#ahMeta').textContent = 'Entre com o Discord para começar'; $('#ahAv').innerHTML = '<img src="/assets/icon-192.png?v=3" alt="Órbita">'; return; }
    const h = +new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone: 'America/Sao_Paulo' }).format(new Date());
    $('#ahHello').textContent = h < 12 ? 'Bom dia,' : h < 18 ? 'Boa tarde,' : 'Boa noite,';
    $('#ahName').textContent = u.name;
    const first = (Array.from(String(u.name || '?').trim())[0] || '?').toUpperCase();
    $('#ahAv').innerHTML = esc(first) + (u.avatar ? `<img src="${esc(u.avatar)}" alt="" onerror="this.remove()">` : '');
    const g = p.game || {}, days = p.joined ? Math.max(0, Math.floor((Date.now() - new Date(p.joined)) / 864e5)) : null;
    $('#ahMeta').textContent = [p.level ? `Nível ${p.level.n} · ${p.level.name}` : '', days !== null ? `${days} dias na Órbita` : '', p.staff ? 'Staff' : ''].filter(Boolean).join('  ·  ');
    const s = +g.streak || 0, fill = g.today ? (s % 7 || 7) : s % 7;
    $('#stStreak').textContent = s; $('#stRing').setAttribute('stroke-dasharray', fill + ' 7');
    $('#stHint').textContent = g.today ? 'Check-in de hoje feito' : s ? 'Não perca a sequência hoje' : 'Comece sua sequência hoje';
    $('#stRockets').textContent = +g.rockets || 0; $('#stBest').textContent = +g.best || 0;
  }).catch(() => {});

  // ---------- instalar o app ----------
  const standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const inApp = /Instagram|FBAN|FBAV|Discord|Line\/|TikTok|WhatsApp|Telegram|; wv\)/i.test(navigator.userAgent);
  const samsung = /SamsungBrowser/i.test(navigator.userAgent);
  // fechar o cartão só esconde por 3 dias (antes era para sempre e a pessoa não achava mais como instalar)
  let dismissed = false; try { dismissed = Date.now() - (+localStorage.getItem('orbita-install-x') || 0) < 3 * 864e5; } catch (e) { }
  let deferred = null;
  const card = $('#installCard');
  function showInstall() {
    if (standalone || dismissed || !card) return;
    if (inApp) $('#installTxt').innerHTML = 'Abra este link no <b>' + (ios ? 'Safari' : 'Chrome') + '</b> para instalar (pelo navegador do Discord, WhatsApp ou Instagram não dá). Toque nos <b>⋮</b> e em <b>Abrir no ' + (ios ? 'Safari' : 'Chrome') + '</b>.';
    else if (ios) $('#installTxt').innerHTML = 'No Safari: toque em <b>Compartilhar</b> <span class="ios-share">⬆︎</span> e depois em <b>Adicionar à Tela de Início</b>.';
    else if (deferred) { $('#installGo').hidden = false; }
    else if (samsung) $('#installTxt').innerHTML = 'No Samsung Internet: menu <b>☰</b> → <b>Adicionar página a</b> → <b>Tela inicial</b>. (Ou abra no Chrome.)';
    else $('#installTxt').innerHTML = 'No Chrome: menu <b>⋮</b> → <b>Instalar app</b> (ou "Adicionar à tela inicial").';
    card.hidden = false;
  }
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; showInstall(); });
  addEventListener('appinstalled', () => { if (card) card.hidden = true; });
  $('#installGo').onclick = async () => { if (!deferred) return; deferred.prompt(); const c = await deferred.userChoice.catch(() => ({})); deferred = null; if (c.outcome === 'accepted') card.hidden = true; };
  $('#installX').onclick = () => { card.hidden = true; try { localStorage.setItem('orbita-install-x', String(Date.now())); } catch (e) { } };
  setTimeout(showInstall, 1200);   // se o navegador não oferecer o botão, mostra as instruções

  // ---------- barra de baixo: marca a seção que está na tela ----------
  const tabs = [...document.querySelectorAll('.tabbar a[href^="#"]')];
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) tabs.forEach(t => t.classList.toggle('on', t.getAttribute('href') === '#' + en.target.id)); }), { rootMargin: '-45% 0px -50% 0px' }) : null;
  if (io) ['perfil', 'eventos', 'votacoes', 'foguetes'].forEach(id => { const el = document.getElementById(id); if (el) io.observe(el); });
})();
