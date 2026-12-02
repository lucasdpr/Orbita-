// Notificações Web Push (celular/PC). Inscrições ficam na tabela push_subs.
// Chaves VAPID no Vercel: VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY.
const webpush = require('web-push');
const DB = require('./_db');
let ready = false;
function setup() {
  if (ready) return true;
  if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return false;
  webpush.setVapidDetails('https://orbita-blue-psi.vercel.app', process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
  return (ready = true);
}
// manda para uma lista de inscrições; apaga as que o navegador já cancelou (404/410)
async function sendTo(rows, payload) {
  if (!setup() || !rows.length) return { sent: 0, gone: 0 };
  let sent = 0, gone = 0;
  const body = JSON.stringify(payload);
  await Promise.all(rows.map(async r => {
    try { await webpush.sendNotification({ endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } }, body, { TTL: 6 * 3600 }); sent++; }
    catch (e) { if (e.statusCode === 404 || e.statusCode === 410) { gone++; await DB.sql('delete from push_subs where endpoint = $1', [r.endpoint]).catch(() => {}); } }
  }));
  return { sent, gone };
}
const all = () => DB.sql('select endpoint, p256dh, auth, user_id from push_subs');
module.exports = { sendTo, all, setup };
