// Cartão de Tripulante (1080x1920, tamanho de story) desenhado no navegador. window.OrbitaCard.share(perfil)
(() => {
  'use strict';
  const W = 1080, H = 1920;
  const loadImg = src => new Promise(ok => { if (!src) return ok(null); const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
  function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function fit(ctx, text, max, size, weight = 700, family = "'Space Grotesk', sans-serif") { let s = size; do { ctx.font = `${weight} ${s}px ${family}`; s -= 4; } while (ctx.measureText(text).width > max && s > 24); }

  async function draw(p) {
    try { await document.fonts.ready; } catch (e) { }
    const c = document.createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d');
    // fundo espacial
    let g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#1a0b3d'); g.addColorStop(.55, '#07050f'); g.addColorStop(1, '#0b2440'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    let rg = ctx.createRadialGradient(W * .8, 260, 0, W * .8, 260, 700); rg.addColorStop(0, 'rgba(255,122,224,.35)'); rg.addColorStop(1, 'rgba(255,122,224,0)'); ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
    rg = ctx.createRadialGradient(150, H - 300, 0, 150, H - 300, 700); rg.addColorStop(0, 'rgba(107,214,255,.28)'); rg.addColorStop(1, 'rgba(107,214,255,0)'); ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 260; i++) { ctx.fillStyle = `rgba(255,255,255,${.25 + rnd() * .7})`; ctx.beginPath(); ctx.arc(rnd() * W, rnd() * H, rnd() * 2.4 + .3, 0, Math.PI * 2); ctx.fill(); }
    // topo
    ctx.textAlign = 'center'; ctx.fillStyle = '#7dff6b'; ctx.font = "700 64px Silkscreen, monospace"; ctx.shadowColor = 'rgba(125,255,107,.6)'; ctx.shadowBlur = 24; ctx.fillText('ÓRBITA', W / 2, 190); ctx.shadowBlur = 0;
    ctx.fillStyle = '#c9bfe6'; ctx.font = "600 34px 'JetBrains Mono', monospace"; ctx.fillText('CARTÃO DE TRIPULANTE', W / 2, 250);
    // foto
    const img = await loadImg(p.avatar), cx = W / 2, cy = 560, R = 210;
    ctx.save(); ctx.shadowColor = 'rgba(255,79,216,.7)'; ctx.shadowBlur = 60; ctx.beginPath(); ctx.arc(cx, cy, R + 14, 0, Math.PI * 2); g = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R); g.addColorStop(0, '#ff7ae0'); g.addColorStop(1, '#6bd6ff'); ctx.fillStyle = g; ctx.fill(); ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();
    if (img) ctx.drawImage(img, cx - R, cy - R, R * 2, R * 2);
    else { g = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R); g.addColorStop(0, '#b86bff'); g.addColorStop(1, '#ff7ae0'); ctx.fillStyle = g; ctx.fillRect(cx - R, cy - R, R * 2, R * 2); ctx.fillStyle = '#fff'; ctx.font = "700 200px 'Space Grotesk', sans-serif"; ctx.textBaseline = 'middle'; ctx.fillText((Array.from(String(p.name || '?').trim())[0] || '?').toUpperCase(), cx, cy + 10); ctx.textBaseline = 'alphabetic'; }
    ctx.restore();
    // nome e tripulação
    ctx.fillStyle = '#f4effa'; fit(ctx, p.name, W - 140, 96); ctx.fillText(p.name, W / 2, 900);
    let y = 970;
    if (p.crew) { ctx.fillStyle = p.crew.color || '#b86bff'; ctx.font = "600 44px 'Space Grotesk', sans-serif"; ctx.fillText('🚀 ' + p.crew.name, W / 2, y); y += 70; }
    else y += 10;
    // números
    const days = p.joined ? Math.max(0, Math.floor((Date.now() - new Date(p.joined)) / 864e5)) : 0;
    const stats = [[p.level ? 'Nv. ' + p.level.n : '—', 'nível'], [String(days), 'dias na Órbita'], ['🚀 ' + (p.rockets || 0), 'foguetes'], ['🔥 ' + (p.best || 0), 'recorde de dias']];
    const bw = 440, bh = 190, gx = (W - bw * 2 - 40) / 2;
    stats.forEach(([n, t], i) => { const x = gx + (i % 2) * (bw + 40), yy = y + Math.floor(i / 2) * (bh + 30);
      ctx.fillStyle = 'rgba(255,255,255,.07)'; rr(ctx, x, yy, bw, bh, 36); ctx.fill(); ctx.strokeStyle = 'rgba(184,107,255,.45)'; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = '#ffd1f4'; fit(ctx, n, bw - 60, 76); ctx.fillText(n, x + bw / 2, yy + 105); ctx.fillStyle = '#c9bfe6'; ctx.font = "500 32px 'Space Grotesk', sans-serif"; ctx.fillText(t, x + bw / 2, yy + 155); });
    y += bh * 2 + 30 + 80;
    // conquistas
    const got = (p.achievements || []).filter(a => a.got).map(a => a.emoji);
    if (got.length) { ctx.fillStyle = '#c9bfe6'; ctx.font = "600 34px 'JetBrains Mono', monospace"; ctx.fillText(`CONQUISTAS ${got.length}/${(p.achievements || []).length}`, W / 2, y); ctx.font = '72px serif'; ctx.fillText(got.slice(0, 10).join(' '), W / 2, y + 100); y += 170; }
    // rodapé
    ctx.fillStyle = 'rgba(255,255,255,.08)'; rr(ctx, 90, H - 290, W - 180, 200, 60); ctx.fill();
    ctx.fillStyle = '#f4effa'; ctx.font = "700 44px 'Space Grotesk', sans-serif"; ctx.fillText('Vem pra Órbita! 🪐', W / 2, H - 228);
    ctx.fillStyle = '#6bd6ff'; ctx.font = "600 34px 'JetBrains Mono', monospace"; ctx.fillText('discord.gg/aD2ArYSsm4', W / 2, H - 172);
    ctx.fillStyle = '#ff7ae0'; ctx.font = "600 30px 'JetBrains Mono', monospace"; ctx.fillText('orbita-blue-psi.vercel.app', W / 2, H - 124);
    return c;
  }
  async function share(p) {
    const toBlob = c => new Promise(ok => { try { c.toBlob(ok, 'image/png'); } catch (e) { ok(null); } });
    // se o navegador bloquear a foto do Discord (imagem de outro site), gera de novo com a inicial no lugar
    let blob = await toBlob(await draw(p));
    if (!blob && p.avatar) blob = await toBlob(await draw({ ...p, avatar: null }));
    if (!blob) { alert('Não deu para gerar o cartão neste navegador.'); return; }
    const file = new File([blob], 'cartao-orbita.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'Meu cartão da Órbita', text: 'Vem pra Órbita! 🪐\nDiscord: https://discord.gg/aD2ArYSsm4\nSite: https://orbita-blue-psi.vercel.app' + (p.id ? '/u/' + p.id : '') }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'cartao-orbita.png'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  window.OrbitaCard = { draw, share };
})();
