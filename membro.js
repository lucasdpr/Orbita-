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
  // link do painel só para a staff
  fetch('/api/site?a=me').then(r => r.json()).then(j => { if (j.profile && j.profile.staff) $('#staffLink').hidden = false; }).catch(() => {});
})();
