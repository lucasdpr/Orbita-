// Concurso Miss & Mister Universo 2026: semanas com briefing, postagem (seg–sex), voto do júri (sáb) e resultado (dom).
// Chamado por api/miss.js (ações que começam com "c"). Nota da semana = média dos jurados (0–10); total = média das semanas.
const crypto = require('crypto');
const DB = require('./_db');
const sql = DB.sql;
const { norm, strongRoles } = require('./_staff');

const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
// fase da semana pelo dia de Brasília: 0–4 = postagem (até sexta 23:59), 5 = sábado (júri), 6+ = resultado
function phase(starts, today = DB.dayBR()) {
  const d = days(String(starts).slice(0, 10), today);
  return d < 0 ? 'soon' : d <= 4 ? 'post' : d === 5 ? 'vote' : 'result';
}
const tok = (week, uid) => crypto.createHmac('sha256', process.env.SESSION_SECRET || '').update(`miss|${week}|${uid}`).digest('base64url').slice(0, 12);
const truthy = v => v === true || v === 't';

async function weeks() {
  const rows = await sql('select n, starts, briefing from miss_weeks order by n');
  return rows.map(w => ({ n: w.n, starts: String(w.starts).slice(0, 10), briefing: w.briefing, phase: phase(w.starts) }));
}
// participantes confirmados + desclassificação automática (semana fechou sem postagem enviada/aprovada)
async function standings(W) {
  const [ps, posts, sc] = await Promise.all([
    sql('select user_id, name, avatar, category, keep from miss where logged'),
    sql('select user_id, week, url, status from miss_posts'),
    sql('select week, user_id, avg(score)::float as avg from miss_scores group by week, user_id')]);
  return ps.map(p => {
    const mine = posts.filter(x => x.user_id === p.user_id);
    const missed = W.filter(w => w.phase === 'vote' || w.phase === 'result').filter(w => !mine.some(x => x.week === w.n && ['ok', 'pending'].includes(x.status)));
    const weeksOut = W.filter(w => w.phase === 'result').map(w => {
      const s = sc.find(x => x.week === w.n && x.user_id === p.user_id), post = mine.find(x => x.week === w.n && x.status === 'ok');
      return { n: w.n, score: s ? Math.round(s.avg * 100) / 100 : 0, photo: post ? post.url : null };
    });
    return { id: p.user_id, name: p.name, avatar: p.avatar, category: p.category, dq: missed.length > 0 && !truthy(p.keep), keep: truthy(p.keep),
      weeks: weeksOut, total: weeksOut.length ? Math.round(weeksOut.reduce((t, w) => t + w.score, 0) / weeksOut.length * 100) / 100 : 0, missed: missed.map(w => w.n), posts: mine };
  });
}
async function memberRoles(dc, guild, uid) {
  const [m, roles] = await Promise.all([dc(`/guilds/${guild}/members/${uid}`).catch(() => null), dc(`/guilds/${guild}/roles`)]);
  return { m, roles, has: re => !!m && roles.some(r => m.roles.includes(r.id) && re(r)) };
}

module.exports = async function concurso(a, req, res, { me, dc, GUILD, readBody, ourBlob, delBlob }) {
  const W = await weeks();
  // público: ranking e fotos só das semanas com resultado; nunca as notas de cada jurado
  if (a === 'cboard') {
    const st = (await standings(W)).map(({ posts, missed, keep, ...p }) => ({ ...p, weeks: p.weeks.map(({ photo, ...w }) => w) }))   // fotos do concurso não vão pro site público (Termos, Seção 12)
      .sort((x, y) => (x.dq - y.dq) || (y.total - x.total) || (Math.max(0, ...y.weeks.map(w => w.score)) - Math.max(0, ...x.weeks.map(w => w.score))));
    let mine = null;
    if (me) {
      const [r] = await sql('select logged from miss where user_id = $1', [me.id]);
      if (r && truthy(r.logged)) mine = (await sql('select week, status, url from miss_posts where user_id = $1', [me.id]));
    }
    return res.status(200).json({ ok: true, weeks: W.map(w => w.phase === 'soon' ? { ...w, briefing: null } : w), list: st, mine, me: me ? me.id : null, today: DB.dayBR() });
  }
  if (!me) return res.status(401).json({ ok: false, login: true, error: 'Entre com sua conta do Discord.' });

  // participante: envia a foto da semana (até sexta 23:59). Fica pendente até a staff aprovar.
  if (a === 'cupload' || a === 'csent') {
    const [r] = await sql('select logged from miss where user_id = $1', [me.id]);
    if (!r || !truthy(r.logged)) return res.status(403).json({ ok: false, error: 'Só participantes confirmados podem postar.' });
    const w = W.find(x => x.phase === 'post');
    if (!w) return res.status(400).json({ ok: false, error: 'Agora não é período de postagem (segunda a sexta).' });
    const [old] = await sql('select status, url from miss_posts where user_id = $1 and week = $2', [me.id, w.n]);
    if (old && old.status === 'ok') return res.status(400).json({ ok: false, error: 'Sua foto desta semana já foi aprovada.' });
    if (a === 'cupload') {
      const { handleUpload } = require('@vercel/blob/client');
      return res.status(200).json(await handleUpload({ request: req, body: await readBody(req), onUploadCompleted: async () => {},
        onBeforeGenerateToken: async p => { if (!p.startsWith(`miss/${me.id}/post/`)) throw new Error('Envie de novo.'); return { allowedContentTypes: ['image/jpeg', 'image/png', 'image/webp'], maximumSizeInBytes: 10 * 1024 * 1024, addRandomSuffix: true }; } }));
    }
    const url = String((await readBody(req)).url || '');
    if (!ourBlob(url, me.id)) return res.status(400).json({ ok: false, error: 'Arquivo inválido.' });
    if (old) await delBlob(old.url);
    await sql(`insert into miss_posts (user_id, week, url, status) values ($1, $2, $3, 'pending')
      on conflict (user_id, week) do update set url = excluded.url, status = 'pending', by = null, at = now()`, [me.id, w.n, url]);
    return res.status(200).json({ ok: true });
  }

  // júri: cargo com "jurad" no nome; quem participa não julga (Seção 3.3)
  if (a === 'cjury' || a === 'cvote') {
    const R = await memberRoles(dc, GUILD, me.id);
    if (!R.has(r => /jurad/.test(norm(r.name)))) return res.status(403).json({ ok: false, error: 'Só jurados podem votar.' });
    const [p] = await sql('select 1 from miss where user_id = $1 and logged', [me.id]);
    if (p) return res.status(403).json({ ok: false, error: 'Participantes não podem ser jurados.' });
    const w = W.find(x => x.phase === 'vote');
    if (!w) return res.status(200).json({ ok: true, juror: true, open: false, next: W.find(x => x.phase !== 'result') || null });
    const st = (await standings(W)).filter(x => !x.dq);
    const posts = st.map(x => ({ x, post: x.posts.find(q => q.week === w.n && q.status === 'ok') })).filter(o => o.post);
    if (a === 'cjury') {
      const mine = await sql('select user_id, score from miss_scores where week = $1 and juror_id = $2', [w.n, me.id]);
      const list = posts.map(({ x, post }) => ({ t: tok(w.n, x.id), url: post.url, score: (mine.find(s => s.user_id === x.id) || {}).score ?? null }))
        .sort((p, q) => p.t.localeCompare(q.t));   // ordem embaralhada e sem nome
      return res.status(200).json({ ok: true, juror: true, open: true, week: w, list });
    }
    const b = await readBody(req), score = Number(b.score), hit = posts.find(({ x }) => tok(w.n, x.id) === b.t);
    if (!hit || !Number.isInteger(score) || score < 0 || score > 10) return res.status(400).json({ ok: false, error: 'Nota inválida (0 a 10).' });
    await sql(`insert into miss_scores (week, user_id, juror_id, score) values ($1, $2, $3, $4)
      on conflict (week, user_id, juror_id) do update set score = excluded.score, at = now()`, [w.n, hit.x.id, me.id, score]);
    return res.status(200).json({ ok: true });
  }

  // staff: semanas/briefing, aprovar fotos, reverter desclassificação
  const R = await memberRoles(dc, GUILD, me.id);
  if (!R.m || !R.m.roles.some(id => strongRoles(R.roles).has(id))) return res.status(403).json({ ok: false, error: 'só a staff pode ver isso' });
  if (a === 'cstaff') {
    const st = await standings(W), [{ n }] = await sql('select count(distinct juror_id)::int as n from miss_scores where week = $1', [(W.find(w => w.phase === 'vote') || {}).n || 0]);
    return res.status(200).json({ ok: true, weeks: W, jurorsVoting: n, list: st.map(({ posts, ...p }) => ({ ...p, posts: posts.map(q => ({ week: q.week, status: q.status, url: q.status === 'no' ? null : q.url })) })) });
  }
  const b = await readBody(req);
  if (a === 'cweek' && req.method === 'POST') {
    const n = +b.n, starts = String(b.starts || '');
    if (![1, 2, 3, 4].includes(n) || !/^\d{4}-\d{2}-\d{2}$/.test(starts) || new Date(starts + 'T12:00:00Z').getUTCDay() !== 1) return res.status(400).json({ ok: false, error: 'Semana 1–4 e data de início numa segunda-feira.' });
    await sql(`insert into miss_weeks (n, starts, briefing) values ($1, $2, $3) on conflict (n) do update set starts = excluded.starts, briefing = excluded.briefing`, [n, starts, String(b.briefing || '').slice(0, 2000)]);
    return res.status(200).json({ ok: true });
  }
  if (a === 'cpost' && req.method === 'POST') {
    const [q] = await sql(`update miss_posts set status = $3, by = $4 where user_id = $1 and week = $2 and status = 'pending' returning url`, [String(b.uid), +b.week, b.ok ? 'ok' : 'no', me.name]);
    if (!q) return res.status(400).json({ ok: false, error: 'Já decidido.' });
    if (!b.ok) await delBlob(q.url);
    return res.status(200).json({ ok: true });
  }
  if (a === 'ckeep' && req.method === 'POST') {
    await sql('update miss set keep = $2 where user_id = $1', [String(b.uid), !!b.keep]);
    return res.status(200).json({ ok: true });
  }
  return res.status(400).json({ ok: false, error: 'ação desconhecida' });
};
module.exports.phase = phase;
