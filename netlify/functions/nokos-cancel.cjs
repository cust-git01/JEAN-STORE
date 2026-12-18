const { response, parseBody, requireUser, fail } = require('./_shared/firebase.cjs');
const N = require('./_shared/nokos.cjs');

exports.handler = async event => {
  if (event.httpMethod === 'OPTIONS') return response(204, {});
  if (event.httpMethod !== 'POST') return response(405, { success: false, message: 'Method tidak diizinkan.' });
  try {
    const { fb, uid, profile } = await requireUser(event);
    const { orderId } = parseBody(event);
    if (!orderId || typeof orderId !== 'string') throw Object.assign(new Error('ID pesanan tidak valid.'), { statusCode: 400 });

    const db = fb.firestore();
    const orderRef = db.collection('nokos_orders').doc(orderId);
    const snap = await orderRef.get();
    if (!snap.exists) throw Object.assign(new Error('Pesanan tidak ditemukan.'), { statusCode: 404 });
    const o = snap.data();
    if (o.userId !== uid && !N.isAdminRole(profile)) throw Object.assign(new Error('Tidak memiliki akses ke pesanan ini.'), { statusCode: 403 });
    if (o.status !== 'waiting' || !o.invoiceId) throw Object.assign(new Error('Pesanan ini tidak bisa dibatalkan.'), { statusCode: 409 });

    const r = await N.charape('/order/' + encodeURIComponent(o.invoiceId) + '/cancel', { method: 'POST' });
    if (!N.upstreamOk(r)) throw Object.assign(new Error(N.upstreamMessage(r, 'Pembatalan ditolak server Nokos (mungkin SMS sudah masuk).')), { statusCode: 409 });

    await N.refundNokos(fb, orderRef, { status: 'cancelled', errorNote: 'Dibatalkan pengguna, saldo dikembalikan.' });
    const fresh = await orderRef.get();
    return response(200, { success: true, message: 'Pesanan dibatalkan dan saldo dikembalikan.', order: N.publicOrder(orderId, fresh.data()) });
  } catch (error) { return fail(error); }
};
