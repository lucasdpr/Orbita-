// Miss Órbita (página de inscrição): termos -> vídeo de verificação -> taxa. API: /api/miss.
import { upload } from '/assets/blob-upload.js';
const C = (window.ORBITA && window.ORBITA.miss) || {};
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const api = (a, body) => fetch('/api/miss?a=' + a, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}).then(r => r.json()).catch(() => ({ ok: false, error: 'Sem conexão.' }));
const box = () => $('#miss');
let E = null, TODAY = '', P = { state: 'open' }, SLOTS = null, CONF = 0;
const step = n => document.querySelectorAll('#mSteps li').forEach(li => { const s = +li.dataset.s; li.className = s < n ? 'done' : s === n ? 'on' : ''; });
const STATUS = { pending: '⏳ Enviado: a staff vai conferir (normalmente em até 24h).', no: '❌ A staff recusou. Confira as instruções e envie de novo.', ok: '✅ Aprovado!' };

const TERMS = C.terms || [
  'Só podem participar pessoas com 18 anos ou mais. A staff pode recusar quem aparentar ter menos.',
  'A inscrição só é confirmada depois de: aceitar estes termos, ter o vídeo de verificação aprovado e pagar a taxa de R$ 5.',
  'O vídeo serve só para provar que você é uma pessoa real (sem perfil falso ou feito por IA). Ele fica num link secreto visto só pela staff e é apagado assim que a staff decidir.',
  'A taxa de R$ 5 não é devolvida depois que a inscrição é confirmada, a não ser que o concurso seja cancelado.',
  'Proibido: conteúdo sexual, nudez, ofensas, fotos de outras pessoas ou imagens feitas por IA. Quebrar as regras = desclassificação sem devolução da taxa.',
  'Prêmio, datas e forma de votação serão anunciados pela staff no Discord.',
  'Ao participar, você concorda que seu nome do Discord e sua foto de perfil apareçam na divulgação do concurso.'
];

function render() {
  const b = box();
  if ((!E || !E.accepted) && P.state !== 'open') {
    const br = d => d ? d.split('-').reverse().join('/') : '';
    b.innerHTML = `<div class="card m-card"><h3>${P.state === 'soon' ? '⏳ Inscrições em breve' : '🔒 Inscrições encerradas'}</h3><p>${P.state === 'soon' ? 'As inscrições abrem em <b>' + esc(br(P.open)) + '</b>.' : 'O período de inscrição terminou. Acompanhe o concurso no Discord!'}</p></div>`;
    return;
  }
  if ((!E || !E.accepted) && SLOTS && CONF >= SLOTS) { b.innerHTML = '<div class="card m-card"><h3>🔒 Vagas esgotadas</h3><p>Todas as vagas do Miss Órbita foram preenchidas.</p></div>'; return; }
  if (!E || !E.accepted) {
    step(1);
    b.innerHTML = `<div class="card m-card"><h3>📜 Termos de inscrição</h3><ol class="m-terms">${TERMS.map(t => `<li>${esc(t)}</li>`).join('')}</ol>
      <label class="m-chk"><input type="checkbox" id="mAdult"> Tenho <b>18 anos ou mais</b>.</label>
      <label class="m-chk"><input type="checkbox" id="mTerms"> Li e aceito os termos.</label>
      <button class="btn" id="mAccept" disabled>Aceitar e continuar</button><small class="d-msg" id="mMsg"></small></div>`;
    const sync = () => { $('#mAccept').disabled = !($('#mAdult').checked && $('#mTerms').checked); };
    $('#mAdult').onchange = sync; $('#mTerms').onchange = sync;
    $('#mAccept').onclick = async () => { const r = await api('accept', { adult: true, terms: true }); if (r.ok) { E = r.entry; render(); } else $('#mMsg').textContent = r.error; };
    return;
  }
  if (E.video !== 'ok') {
    step(2);
    b.innerHTML = `<div class="card m-card"><h3>🎥 Verificação</h3>
      <p>Grave um vídeo curto (até 30 segundos) mostrando seu rosto e segurando uma <b>placa</b> (papel escrito à mão) com:</p>
      <div class="m-plate"><span>${esc(TODAY)}</span><b>${esc(E.keyword)}</b></div>
      <p>No vídeo, <b>fale a palavra "${esc(E.keyword)}" em voz alta</b>. Isso prova que é você e que não é perfil falso ou feito por IA.</p>
      ${E.video === 'pending' ? `<p class="m-st">${STATUS.pending}</p>` : `${E.video === 'no' ? `<p class="m-st no">❌ Recusado: ${esc(E.videoWhy || 'não seguiu as instruções')}. Corrija e envie de novo.</p>` : ''}
      <input type="file" id="mFile" accept="video/*" capture="user"><button class="btn" id="mSend" disabled>Enviar vídeo</button>
      <div class="m-bar" hidden><i></i></div><small class="d-msg" id="mMsg"></small>
      <p class="d-sm">Até 40 MB. O vídeo é visto só pela staff e apagado depois da decisão.</p>`}</div>`;
    if (E.video !== 'pending') wireUpload('video');
    return;
  }
  if (!E.done && E.pay !== 'ok') {
    step(3);
    b.innerHTML = `<div class="card m-card"><h3>💸 Taxa de inscrição: R$ 5</h3>
      <p class="m-st">✅ Seu vídeo foi aprovado!</p>
      ${C.payUrl ? `<a class="btn" href="${esc(C.payUrl)}" target="_blank" rel="noopener">Pagar R$ 5</a>` : ''}
      ${C.pixKey ? `<p>Chave Pix: <code class="m-pix">${esc(C.pixKey)}</code> <button class="ghost-btn btn small" id="mCopy">Copiar</button></p>` : ''}
      ${!C.payUrl && !C.pixKey ? '<p>A forma de pagamento será divulgada pela staff no Discord.</p>' : ''}
      <p>Depois de pagar, envie o <b>comprovante</b> aqui (print ou PDF).</p>
      ${E.pay === 'pending' ? `<p class="m-st">${STATUS.pending}</p>` : `${E.pay === 'no' ? `<p class="m-st no">❌ Recusado: ${esc(E.payWhy || 'comprovante inválido')}. Envie de novo.</p>` : ''}
      <input type="file" id="mFile" accept="image/*,application/pdf"><button class="btn" id="mSend" disabled>Enviar comprovante</button>
      <div class="m-bar" hidden><i></i></div><small class="d-msg" id="mMsg"></small>`}</div>`;
    const cp = $('#mCopy'); if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(C.pixKey); cp.textContent = 'Copiado!'; } catch (e) { } };
    if (E.pay !== 'pending') wireUpload('pay');
    return;
  }
  step(4);
  b.innerHTML = `<div class="card m-card m-done"><h3>👑 Inscrição confirmada!</h3><p>Você está no <b>Miss Órbita</b>. Fique de olho nos avisos do Discord para as próximas etapas. Boa sorte! 💜</p></div>`;
}

function wireUpload(kind) {
  const f = $('#mFile'), go = $('#mSend'), msg = $('#mMsg'), bar = document.querySelector('.m-bar'), max = kind === 'video' ? 40 : 8;
  f.onchange = () => { const x = f.files[0]; msg.textContent = x && x.size > max * 1048576 ? `Arquivo grande demais (máx. ${max} MB).` : ''; go.disabled = !x || x.size > max * 1048576; };
  go.onclick = async () => {
    const x = f.files[0]; if (!x) return; go.disabled = true; f.disabled = true; bar.hidden = false; msg.textContent = 'Enviando…';
    try {
      const ext = (x.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5);
      const blob = await upload(`miss/${ME}/${kind}/arquivo.${ext}`, x, { access: 'public', handleUploadUrl: '/api/miss?a=upload', contentType: x.type || undefined,
        onUploadProgress: p => { bar.firstElementChild.style.width = p.percentage + '%'; } });
      const r = await api('sent', { kind, url: blob.url });
      if (!r.ok) throw new Error(r.error);
      E = r.entry; render();
    } catch (e) { msg.textContent = '❌ ' + (e.message || 'Não deu para enviar.'); go.disabled = false; f.disabled = false; bar.hidden = true; }
  };
}

let ME = null;
(async () => {
  const s = await fetch('/api/auth?step=me').then(r => r.json()).catch(() => ({}));
  if (!s.user) {
    box().innerHTML = `<div class="card m-card"><h3>Entre para se inscrever</h3><p>Use sua conta do Discord (a mesma do servidor).</p>
      <a class="btn discord" href="/api/auth?step=login&back=/miss">Entrar com Discord</a> <button class="ghost-btn btn" data-code-login>📲 Entrar com código</button></div>`;
    return;
  }
  ME = s.user.id;
  const r = await api('me');
  if (!r.ok) { box().innerHTML = `<div class="card m-card"><p>${esc(r.error)}</p></div>`; return; }
  E = r.entry; TODAY = r.today; P = r.period || P; SLOTS = r.slots; CONF = r.confirmed || 0; render();
  setInterval(async () => { if (E && (E.video === 'pending' || E.pay === 'pending')) { const n = await api('me'); if (n.ok && JSON.stringify(n.entry) !== JSON.stringify(E)) { E = n.entry; render(); } } }, 20000);
})();
