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

// declarações do Termo de aceite (Seção 19 dos Termos de Uso e Participação, versão 1.1)
const ACCEPT = [
  'Li e compreendi os <a href="/miss-termos" target="_blank">Termos de Uso e Participação</a>.',
  'Tenho <b>18 anos completos ou mais</b> e todas as informações que prestei são verdadeiras.',
  'Autorizo a gravação, o envio e a análise do vídeo da Verificação de Autenticidade, exclusivamente para comprovar que sou uma pessoa real e titular das imagens enviadas (Seções 7 e 14).',
  'Autorizo o uso da minha imagem e do meu apelido nas postagens do Concurso no servidor da Órbita (Seção 12) e, se eu vencer, o registro da minha fotografia no Mural da Fama do site (Seção 13).',
  'Os conteúdos que eu enviar são reais, de minha autoria ou por mim autorizados, não são gerados por inteligência artificial e respeitam as regras da Seção 8, inclusive a proibição de conteúdo NSFW.',
  'Estou ciente da taxa de inscrição de R$ 5,00 e das hipóteses de reembolso (Seção 9).'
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
    b.innerHTML = `<div class="card m-card"><h3>📜 Termos de Uso e Participação</h3>
      <p>Antes de continuar, leia os <a href="/miss-termos" target="_blank"><b>Termos completos</b></a> (prêmio de R$ 100, regras de conteúdo, reembolso e proteção de dados).</p>
      <p><b>Categoria</b> (escolha livre, por autodeclaração):</p>
      <div class="m-cat"><label><input type="radio" name="mCat" value="miss"><span>👑 Miss</span></label><label><input type="radio" name="mCat" value="mister"><span>🤴 Mister</span></label></div>
      <p><b>Ao aceitar, você concorda com:</b></p>
      ${ACCEPT.map((t, i) => `<label class="m-chk"><input type="checkbox" class="mAcc" data-i="${i}"> <span>${t}</span></label>`).join('')}
      <button class="btn" id="mAccept" disabled>Aceitar e continuar</button><small class="d-msg" id="mMsg"></small></div>`;
    const sync = () => { $('#mAccept').disabled = !([...document.querySelectorAll('.mAcc')].every(c => c.checked) && document.querySelector('[name=mCat]:checked')); };
    document.querySelectorAll('.mAcc,[name=mCat]').forEach(c => c.onchange = sync);
    $('#mAccept').onclick = async () => { const r = await api('accept', { adult: true, terms: true, all: ACCEPT.length, category: document.querySelector('[name=mCat]:checked').value, version: '1.1' }); if (r.ok) { E = r.entry; render(); } else $('#mMsg').textContent = r.error; };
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
  b.innerHTML = `<div class="card m-card m-done"><h3>👑 Inscrição confirmada!</h3><p>Você está no <b>Miss &amp; Mister Universo 2026</b>. Fique de olho nos avisos do Discord para as próximas etapas. Boa sorte! 💜</p></div>`;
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
    box().innerHTML = `<div class="card m-card"><h3>Entre para se inscrever</h3><p>Para participar você precisa: <b>1)</b> entrar com sua conta do <b>Discord</b> e <b>2)</b> ser membro do servidor da Órbita. O nosso bot confere isso automaticamente.</p>
      <a class="btn discord" href="/api/auth?step=login&back=/miss">Entrar com Discord</a> <button class="ghost-btn btn" data-code-login>📲 Entrar com código</button></div>`;
    return;
  }
  ME = s.user.id;
  const r = await api('me');
  if (!r.ok && r.noTag) { box().innerHTML = `<div class="card m-card"><h3>🏷️ Use a tag <span class="m-tag">ᎧᏒᏰᏖ</span></h3><p>Para se inscrever, você precisa estar usando a <b>tag do servidor</b> ao lado do seu nome no Discord.</p>
      <ol class="m-terms"><li>No Discord, abra o servidor da <b>Órbita</b>.</li><li>Toque no nome do servidor (no topo) e procure <b>Tag do servidor</b> → <b>Adotar tag</b>.<br><small>Ou: Configurações → Perfis → Tag do servidor → escolha a Órbita.</small></li><li>Salve e volte aqui.</li></ol>
      <button class="btn" onclick="location.reload()">Já coloquei a tag</button></div>`; return; }
  if (!r.ok) { box().innerHTML = r.notMember ? `<div class="card m-card"><h3>🚪 Entre no servidor primeiro</h3><p>Para se inscrever você precisa ser membro do servidor da Órbita. Entre pelo convite e depois volte aqui.</p><a class="btn" href="https://discord.gg/aD2ArYSsm4" target="_blank" rel="noopener">Entrar no servidor</a> <button class="ghost-btn btn" onclick="location.reload()">Já entrei</button></div>` : `<div class="card m-card"><p>${esc(r.error)}</p></div>`; return; }
  E = r.entry; TODAY = r.today; P = r.period || P; SLOTS = r.slots; CONF = r.confirmed || 0; render();
  setInterval(async () => { if (E && (E.video === 'pending' || E.pay === 'pending')) { const n = await api('me'); if (n.ok && JSON.stringify(n.entry) !== JSON.stringify(E)) { E = n.entry; render(); } } }, 20000);
})();
