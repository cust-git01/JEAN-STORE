const { response, parseBody, requireUser, fail } = require('./_shared/firebase.cjs');

exports.handler = async event => {
  if (event.httpMethod === 'OPTIONS') return response(204, {});
  if (event.httpMethod !== 'POST') return response(405, { success: false, message: 'Method tidak diizinkan.' });
  try {
    const { fb, uid, profile } = await requireUser(event);
    const { orderId } = parseBody(event);
    if (!orderId || typeof orderId !== 'string')
      throw Object.assign(new Error('ID pesanan tidak valid.'), { statusCode: 400 });

    const db = fb.firestore();
    const orderRef = db.collection('orders').doc(orderId);
    const result = await db.runTransaction(async tx => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists) throw new Error('Pesanan tidak ditemukan.');

      const order = orderSnap.data();
      const isAdmin = ['admin', 'owner'].includes(profile.role);
      if (!isAdmin && order.userId !== uid)
        throw Object.assign(new Error('Tidak memiliki akses ke pesanan ini.'), { statusCode: 403 });
      if (!isAdmin && !['pending_payment', 'pending'].includes(order.status))
        throw new Error('Pesanan hanya bisa dibatalkan sebelum diproses admin.');
      if (['completed', 'cancelled'].includes(order.status) || order.stockRestored === true)
        throw new Error('Pesanan sudah selesai atau sudah dibatalkan.');

      const productRef = db.collection('products').doc(order.productId);
      const profileRef = db.collection('profiles').doc(order.userId);
      const [productSnap, memberSnap] = await Promise.all([tx.get(productRef), tx.get(profileRef)]);
      if (!productSnap.exists || !memberSnap.exists)
        throw new Error('Data produk atau pelanggan tidak ditemukan.');

      const product = productSnap.data();
      const member = memberSnap.data();
      tx.update(productRef, {
        stock: Number(product.stock || 0) + Number(order.quantity || 0),
        updatedAt: fb.firestore.FieldValue.serverTimestamp()
      });

      const shouldRefund = order.paymentMethod === 'balance' &&
        order.paymentStatus === 'paid' && order.refunded !== true;
      if (shouldRefund) {
        tx.update(profileRef, {
          balance: Number(member.balance || 0) + Number(order.total || 0),
          updatedAt: fb.firestore.FieldValue.serverTimestamp()
        });
      }

      tx.update(orderRef, {
        status: 'cancelled',
        paymentStatus: shouldRefund ? 'refunded' : order.paymentStatus,
        refunded: shouldRefund,
        stockRestored: true,
        cancelledAt: fb.firestore.FieldValue.serverTimestamp(),
        cancelledBy: uid,
        updatedAt: fb.firestore.FieldValue.serverTimestamp()
      });
      return { refunded: shouldRefund, stockRestored: true };
    });

    return response(200, { success: true, message: 'Pesanan berhasil dibatalkan.', ...result });
  } catch (error) { return fail(error); }
};
