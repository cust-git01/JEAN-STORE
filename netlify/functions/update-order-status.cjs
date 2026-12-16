const { response, parseBody, requireUser, fail } = require('./_shared/firebase.cjs');

exports.handler = async event => {
  if (event.httpMethod === 'OPTIONS') return response(204, {});
  if (event.httpMethod !== 'POST') return response(405, { success: false, message: 'Method tidak diizinkan.' });
  try {
    const { fb, uid, profile } = await requireUser(event);
    if (!['admin', 'owner'].includes(profile.role))
      throw Object.assign(new Error('Khusus admin.'), { statusCode: 403 });

    const { orderId, status } = parseBody(event);
    if (!orderId || !['processing', 'completed'].includes(status))
      throw Object.assign(new Error('Perubahan status tidak valid.'), { statusCode: 400 });

    const ref = fb.firestore().collection('orders').doc(String(orderId));
    await fb.firestore().runTransaction(async tx => {
      const snap = await tx.get(ref);
      if (!snap.exists) throw new Error('Pesanan tidak ditemukan.');
      const order = snap.data();
      if (['cancelled', 'completed'].includes(order.status))
        throw new Error('Pesanan sudah berakhir.');
      if (status === 'completed' && order.paymentMethod !== 'balance' && order.paymentStatus !== 'paid')
        throw new Error('Pesanan Bayar Admin belum ditandai lunas.');
      tx.update(ref, {
        status,
        updatedAt: fb.firestore.FieldValue.serverTimestamp(),
        updatedBy: uid
      });
    });

    return response(200, { success: true, message: 'Status pesanan diperbarui.' });
  } catch (error) { return fail(error); }
};
