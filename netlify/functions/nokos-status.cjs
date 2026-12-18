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
    const FV = fb.firestore.FieldValue;
    const orderRef = db.collection('nokos_orders').doc(orderId);
    const snap = await orderRef.get();
    if (!snap.exists) throw Object.assign(new Error('Pesanan tidak ditemukan.'), { statusCode: 404 });
    const o = snap.data();
    if (o.userId !== uid && !N.isAdminRole(profile)) throw Object.assign(new Error('Tidak memiliki akses ke pesanan ini.'), { statusCode: 403 });

    // Status final tidak perlu ditanyakan lagi ke Charape.
    if (o.status !== 'waiting' || !o.invoiceId) return response(200, { success: true, order: N.publicOrder(orderId, o) });

    const r = await N.charape('/order/' + encodeURIComponent(o.invoiceId));
    if (!N.upstreamOk(r)) return response(200, { success: true, order: N.publicOrder(orderId, o), note: N.upstreamMessage(r, 'Status belum bisa dicek, coba lagi.') });

    const d = N.flatten(r.data);
    const res = N.interpretStatus(d);
    const phone = N.first(d, ['phone_number', 'number', 'phone', 'nomor']);
    const patch = { updatedAt: FV.serverTimestamp() };
    if (phone && !o.phone) patch.phone = String(phone);
    const exp = N.parseExpiry(d);
    if (exp && !o.expiresAtMs) patch.expiresAtMs = exp;

    if (res.state === 'done') {
      await orderRef.update({ ...patch, status: 'done', smsCode: res.sms, smsFull: res.smsFull, completedAt: FV.serverTimestamp() });
    } else if (res.state === 'dead') {
      await N.refundNokos(fb, orderRef, { ...patch, status: 'expired', errorNote: 'Nomor kedaluwarsa atau dibatalkan, saldo dikembalikan.' });
    } else if (Object.keys(patch).length > 1) {
      await orderRef.update(patch);
    }
    const fresh = await orderRef.get();
    return response(200, { success: true, order: N.publicOrder(orderId, fresh.data()) });
  } catch (error) { return fail(error); }
};
