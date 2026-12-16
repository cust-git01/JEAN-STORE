const { response, parseBody, requireUser, fail } = require('./_shared/firebase.cjs');

exports.handler = async event => {
  if (event.httpMethod === 'OPTIONS') return response(204, {});
  if (event.httpMethod !== 'POST') return response(405, { success: false, message: 'Method tidak diizinkan.' });
  try {
    const { fb, uid, profile } = await requireUser(event);
    const body = parseBody(event);
    const productId = String(body.productId || '').trim();
    const quantity = Number(body.quantity);
    const paymentMethod = String(body.paymentMethod || '');
    const note = String(body.note || '').trim().slice(0, 500);

    if (!productId || !Number.isInteger(quantity) || quantity < 1 || quantity > 50)
      throw Object.assign(new Error('Produk atau jumlah pesanan tidak valid.'), { statusCode: 400 });
    if (!['admin', 'balance'].includes(paymentMethod))
      throw Object.assign(new Error('Metode pembayaran tidak valid.'), { statusCode: 400 });

    const db = fb.firestore();
    const productRef = db.collection('products').doc(productId);
    const profileRef = db.collection('profiles').doc(uid);
    const orderRef = db.collection('orders').doc();

    const result = await db.runTransaction(async tx => {
      const [productSnap, memberSnap] = await Promise.all([tx.get(productRef), tx.get(profileRef)]);
      if (!productSnap.exists || !memberSnap.exists) throw new Error('Produk atau profil tidak ditemukan.');

      const product = productSnap.data();
      const member = memberSnap.data();
      const price = Number(product.price);
      const stock = Number(product.stock);

      if (product.active !== true || !Number.isSafeInteger(price) || price < 0)
        throw new Error('Produk sedang tidak tersedia.');
      if (!Number.isInteger(stock) || stock < quantity)
        throw new Error('Stok produk tidak mencukupi.');

      const total = price * quantity;
      if (!Number.isSafeInteger(total)) throw new Error('Total pesanan tidak valid.');

      const balance = Number(member.balance || 0);
      if (paymentMethod === 'balance' && (!Number.isFinite(balance) || balance < total))
        throw new Error('Saldo JEAN STORE tidak mencukupi.');

      const status = paymentMethod === 'balance' ? 'processing' : 'pending_payment';
      tx.update(productRef, {
        stock: stock - quantity,
        updatedAt: fb.firestore.FieldValue.serverTimestamp()
      });
      if (paymentMethod === 'balance') {
        tx.update(profileRef, {
          balance: balance - total,
          updatedAt: fb.firestore.FieldValue.serverTimestamp()
        });
      }
      tx.create(orderRef, {
        userId: uid,
        userName: String(member.displayName || profile.displayName || 'Customer').slice(0, 100),
        userEmail: String(member.email || '').slice(0, 200),
        productId,
        productName: String(product.name || 'Produk').slice(0, 160),
        unitPrice: price,
        quantity,
        total,
        note,
        paymentMethod,
        paymentStatus: paymentMethod === 'balance' ? 'paid' : 'unpaid',
        status,
        stockRestored: false,
        refunded: false,
        createdAt: fb.firestore.FieldValue.serverTimestamp(),
        updatedAt: fb.firestore.FieldValue.serverTimestamp()
      });
      return { orderId: orderRef.id, total, status, productName: product.name, quantity };
    });

    return response(200, { success: true, ...result });
  } catch (error) { return fail(error); }
};
