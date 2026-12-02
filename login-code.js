// Login por código: mostra um código de 6 números; a pessoa digita /entrar CÓDIGO no Discord e o app entra sozinho.
// Feito para o app instalado no iPhone (onde a página de login do Discord pode não voltar logada), mas funciona em tudo.
// Uso: qualquer elemento com data-code-login abre a janelinha.
(() => {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  async function open() {
    const box = document.createElement('div'); box.className = 'code-login';
    box.innerHTML = '<div class="code-card"><p>Gerando código…</p></div>';
    document.body.appendChild(box);
    const close = () => { clearInterval(timer); box.remove(); };
    box.addEventListener('click', e => { if (e.target === box || e.target.closest('[data-close]')) close(); });
    let timer = null;
    const r = await fetch('/api/auth?step=code_new', { method: 'POST' }).then(x => x.json()).catch(() => ({}));
    if (!r.ok) { box.querySelector('.code-card').innerHTML = '<p>❌ Não deu para gerar o código agora.</p><button class="btn small" data-close>Fechar</button>'; return; }
    const pretty = r.code.slice(0, 3) + '-' + r.code.slice(3);
    box.querySelector('.code-card').innerHTML = `<h3>📲 Entrar com código</h3>
      <div class="code-num">${esc(pretty)}</div>
      <ol><li>Abra o <b>Discord</b> no servidor da Órbita.</li><li>Em qualquer canal, digite <b>/entrar</b> e coloque o código <b>${esc(r.code)}</b>.</li><li>Pronto! Volte aqui: o app entra sozinho.</li></ol>
      <button class="btn small" id="codeCopy">Copiar "/entrar ${esc(r.code)}"</button>
      <p class="code-wait">⏳ Esperando você digitar no Discord… (vale 10 minutos)</p>
      <button class="code-x" data-close aria-label="Fechar">✕</button>`;
    box.querySelector('#codeCopy').onclick = async e => { try { await navigator.clipboard.writeText('/entrar ' + r.code); e.target.textContent = '✅ Copiado! Cole no Discord'; } catch (x) { } };
    const started = Date.now();
    timer = setInterval(async () => {
      if (Date.now() - started > 10 * 60e3) { clearInterval(timer); box.querySelector('.code-wait').textContent = '⌛ O código venceu. Feche e gere outro.'; return; }
      const c = await fetch(`/api/auth?step=code_check&code=${r.code}&nonce=${r.nonce}`).then(x => x.json()).catch(() => ({}));
      if (c.ok) { clearInterval(timer); box.querySelector('.code-wait').textContent = '✅ Entrou! Carregando…'; setTimeout(() => location.reload(), 600); }
    }, 2500);
  }
  document.addEventListener('click', e => { if (e.target.closest('[data-code-login]')) { e.preventDefault(); open(); } });
})();
