// Concurso semanal: ranking público, envio da foto da semana (participante) e área de votação (júri). API: /api/miss?a=c...
import { upload } from '/assets/blob-upload.js';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const api = (a, body) => fetch('/api/miss?a=' + a, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}).then(r => r.json()).catch(() => ({ ok: false, error: 'Sem conexão.' }));
const br = d => d.split('-').reverse().join('/');
const nota = v => v.toFixed(2).replace('.', ',');
const PH = { soon: '⏳ Em breve', post: '📸 Postagem aberta (até sexta 23:59)', vote: '🗳️ Júri votando (sábado)', result: '🏁 Resultado' };

async function board() {
  const r = await api('cboard');
  if (!r.ok) { $('#cRank').innerHTML = `<li>${esc(r.error)}</li>`; return; }
  $('#cWeeks').innerHTML = r.weeks.map(w => `<div class="card c-week c-${w.phase}"><b>Semana ${w.n}</b> <small>começa ${br(w.starts)} · ${PH[w.phase]}</small>${w.briefing ? `<p>${esc(w.briefing).replace(/\n/g, '<br>')}</p>` : ''}</div>`).join('') || '<div class="card"><p>O cronograma das semanas ainda vai ser divulgado.</p></div>';
  $('#cRank').innerHTML = r.list.map(p => `<li class="${p.dq ? 'c-dq' : ''}"><img src="${esc(p.avatar || '/assets/icon-192.png?v=3')}" alt="" loading="lazy"><span>${esc(p.name)}${p.dq ? ' <small>desclassificado(a)</small>' : ''}</span>
    <span class="c-sc">${p.weeks.map(w => `<i title="Semana ${w.n}">${nota(w.score)}</i>`).join('')}${p.weeks.length ? `<b>${nota(p.total)}</b>` : ''}</span></li>`).join('') || '<li>Nenhum participante confirmado ainda.</li>';
  // participante confirmado: card para enviar a foto da semana aberta
  const w = r.weeks.find(x => x.phase === 'post');
  if (r.mine && w) {
    const p = r.mine.find(x => x.week === w.n), st = p ? p.status : null;
    $('#cMine').innerHTML = `<div class="card m-card"><h3>📸 Sua foto da Semana ${w.n}</h3>
      <p>${st === 'ok' ? '✅ Aprovada pela staff. Agora é com o júri no sábado!' : st === 'pending' ? '⏳ Enviada. A staff vai conferir as regras de conteúdo (Seção 8). Você pode trocar até sexta 23:59.' : st === 'no' ? '❌ A staff recusou (regras de conteúdo). Envie outra até sexta 23:59.' : 'Você ainda não postou. <b>Sem postagem até sexta 23:59 = desclassificação.</b>'}</p>
      ${st === 'ok' ? '' : '<input type="file" id="cFile" accept="image/jpeg,image/png,image/webp"><button class="btn" id="cSend">Enviar foto</button><small class="d-msg" id="cMsg"></small>'}</div>`;
    if ($('#cSend')) $('#cSend').onclick = async () => {
      const f = $('#cFile').files[0], msg = $('#cMsg'); if (!f) { msg.textContent = 'Escolha uma foto.'; return; }
      if (f.size > 10 * 1024 * 1024) { msg.textContent = 'Máximo 10 MB.'; return; }
      $('#cSend').disabled = true; msg.textContent = 'Enviando…';
      try {
        const b = await upload(`miss/${r.me}/post/${f.name.replace(/[^\w.]/g, '_')}`, f, { access: 'public', handleUploadUrl: '/api/miss?a=cupload' });
        const s = await api('csent', { url: b.url }); msg.textContent = s.ok ? 'Enviada!' : s.error; if (s.ok) board();
      } catch (e) { msg.textContent = 'Falhou: ' + (e.message || 'tente de novo'); }
      $('#cSend').disabled = false;
    };
  } else $('#cMine').innerHTML = '';
}

async function jury() {
  const r = await api('cjury');
  if (!r.ok || !r.juror) return;   // não é jurado(a): não mostra nada
  if (!r.open) { $('#cJury').innerHTML = '<div class="card m-card"><h3>⚖️ Área do júri</h3><p>A votação abre no <b>sábado</b> da semana em andamento.</p></div>'; return; }
  $('#cJury').innerHTML = `<div class="card m-card"><h3>⚖️ Júri: Semana ${r.week.n}</h3><p>Dê de 0 a 10 para cada foto. Sem nomes, e ninguém vê a nota dos outros jurados. Dá pra mudar até o fim do sábado.</p>
    <div class="c-grid">${r.list.map(p => `<figure><img src="${esc(p.url)}" alt="Postagem anônima" loading="lazy"><figcaption><select data-t="${esc(p.t)}"><option value="">nota</option>${[...Array(11).keys()].map(n => `<option ${p.score === n ? 'selected' : ''}>${n}</option>`).join('')}</select> <small></small></figcaption></figure>`).join('') || '<p>Nenhuma foto aprovada nesta semana.</p>'}</div></div>`;
  document.querySelectorAll('#cJury select').forEach(s => s.onchange = async () => {
    if (s.value === '') return; const ok = s.nextElementSibling;
    const v = await api('cvote', { t: s.dataset.t, score: +s.value }); ok.textContent = v.ok ? '✓ salvo' : v.error;
  });
}
board(); jury();
