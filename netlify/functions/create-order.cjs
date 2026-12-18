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
    const voucherCode = String(body.voucherCode || '').trim().toUpperCase();
    const customPriceIn = Number(body.customPrice);

    if (!productId || !Number.isInteger(quantity) || quantity < 1 || quantity > 50)
      throw Object.assign(new Error('Produk atau jumlah pesanan tidak valid.'), { statusCode: 400 });
    if (!['admin', 'balance'].includes(paymentMethod))
      throw Object.assign(new Error('Metode pembayaran tidak valid.'), { statusCode: 400 });

    const db = fb.firestore();
    const productRef = db.collection('products').doc(productId);
    const profileRef = db.collection('profiles').doc(uid);
    const orderRef = db.collection('orders').doc();
    const voucherRef = voucherCode ? db.collection('vouchers').doc(voucherCode) : null;

    const result = await db.runTransaction(async tx => {
      const [productSnap, memberSnap, voucherSnap, settingsSnap] = await Promise.all([tx.get(productRef), tx.get(profileRef), voucherRef ? tx.get(voucherRef) : Promise.resolve(null), tx.get(db.collection('settings').doc('store'))]);
      if (!productSnap.exists || !memberSnap.exists) throw new Error('Produk atau profil tidak ditemukan.');

      const product = productSnap.data();
      const member = memberSnap.data();
      const st = settingsSnap.exists ? settingsSnap.data() : {};
      if (paymentMethod === 'admin' && st.payAdminEnabled === false) throw new Error('Pembayaran lewat Admin sedang dinonaktifkan.');
      if (paymentMethod === 'balance' && st.payBalanceEnabled === false) throw new Error('Pembayaran lewat Saldo JEAN STORE sedang dinonaktifkan.');
      const basePrice = Number(product.price);
      const isCustom = basePrice === 0;
      let price = basePrice;
      if (isCustom) {
        if (quantity !== 1) throw new Error('Paket harga bebas hanya bisa dipesan 1 kali per pesanan.');
        if (!Number.isSafeInteger(customPriceIn) || customPriceIn < 1000 || customPriceIn > 10000000)
          throw new Error('Nominal harus antara Rp1.000 dan Rp10.000.000.');
        price = customPriceIn;
      }
      const stock = Number(product.stock);

      if (product.active !== true || !Number.isSafeInteger(basePrice) || basePrice < 0)
        throw new Error('Produk sedang tidak tersedia.');
      if (!Number.isInteger(stock) || stock < quantity)
        throw new Error('Stok produk tidak mencukupi.');

      let total = price * quantity;
      let discount = 0;
      if (voucherRef) {
        if (!voucherSnap.exists) throw new Error('Kode voucher tidak ditemukan.');
        const v = voucherSnap.data(); const now = Date.now();
        if (v.active !== true || (v.expiresAt && v.expiresAt.toMillis && v.expiresAt.toMillis() < now) || (Number(v.usageLimit||0)>0 && Number(v.usedCount||0)>=Number(v.usageLimit))) throw new Error('Voucher sudah tidak berlaku.');
        if (total < Number(v.minPurchase||0)) throw new Error('Belanja belum memenuhi minimum voucher.');
        discount = v.type === 'percent' ? Math.floor(total * Math.min(100,Math.max(0,Number(v.value)||0))/100) : Math.min(total,Math.max(0,Number(v.value)||0));
        if (v.maxDiscount) discount = Math.min(discount,Number(v.maxDiscount));
        total -= discount;
        tx.update(voucherRef,{usedCount:fb.firestore.FieldValue.increment(1)});
      }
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
        customPrice: isCustom,
        quantity,
        subtotal: price * quantity, discount, voucherCode: voucherCode || null,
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
