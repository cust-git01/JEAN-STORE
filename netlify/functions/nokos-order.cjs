const { response, parseBody, requireUser, fail } = require('./_shared/firebase.cjs');
const N = require('./_shared/nokos.cjs');

exports.handler = async event => {
  if (event.httpMethod === 'OPTIONS') return response(204, {});
  if (event.httpMethod !== 'POST') return response(405, { success: false, message: 'Method tidak diizinkan.' });
  try {
    const { fb, uid, profile } = await requireUser(event);
    const body = parseBody(event);
    const serviceId = String(body.serviceId || '').trim().slice(0, 80);
    const country = String(body.country || '6').replace(/[^\w-]/g, '').slice(0, 10) || '6';
    if (!serviceId) throw Object.assign(new Error('Layanan tidak valid.'), { statusCode: 400 });

    const db = fb.firestore();
    const FV = fb.firestore.FieldValue;
    const cfg = await N.getNokosSettings(db);
    if (!cfg.enabled) throw Object.assign(new Error('Menu Nokos sedang ditutup admin.'), { statusCode: 503 });

    // Batasi pesanan aktif agar saldo tidak terkuras oleh klik berulang.
    const active = await db.collection('nokos_orders').where('userId', '==', uid).where('status', 'in', ['waiting', 'creating']).limit(6).get();
    if (active.size >= 5) throw Object.assign(new Error('Terlalu banyak pesanan aktif. Selesaikan atau batalkan dulu.'), { statusCode: 429 });

    // Harga ditentukan SERVER dari data resmi, bukan dari browser.
    const sr = await N.charape('/services?country=' + encodeURIComponent(country));
    if (!N.upstreamOk(sr)) throw Object.assign(new Error(N.upstreamMessage(sr, 'Gagal memuat harga layanan.')), { statusCode: 502 });
    const svc = N.extractList(sr.data).map(N.normalizeService).filter(Boolean).find(s => s.id === serviceId);
    if (!svc) throw Object.assign(new Error('Layanan tidak ditemukan atau sudah tidak tersedia.'), { statusCode: 404 });
    if (svc.stock !== null && svc.stock <= 0) throw Object.assign(new Error('Stok nomor untuk layanan ini habis.'), { statusCode: 409 });
    const price = N.sellPrice(svc.cost, cfg);
    if (!Number.isSafeInteger(price) || price <= 0) throw new Error('Harga layanan tidak valid.');

    // 1) Tahan saldo + buat pesanan dalam satu transaksi.
    const orderRef = db.collection('nokos_orders').doc();
    const profRef = db.collection('profiles').doc(uid);
    await db.runTransaction(async tx => {
      const p = await tx.get(profRef);
      if (!p.exists) throw new Error('Profil tidak ditemukan.');
      const bal = Number(p.data().balance || 0);
      if (!Number.isFinite(bal) || bal < price) throw Object.assign(new Error('Saldo JEAN STORE tidak mencukupi. Isi saldo dulu.'), { statusCode: 402 });
      tx.update(profRef, { balance: bal - price, updatedAt: FV.serverTimestamp() });
      tx.create(orderRef, {
        userId: uid, userName: String(profile.displayName || 'Member').slice(0, 100),
        serviceId, serviceName: svc.name, country, price,
        paymentMethod: 'balance', paymentStatus: 'paid', status: 'creating', refunded: false,
        createdAt: FV.serverTimestamp(), updatedAt: FV.serverTimestamp()
      });
    });

    // 2) Pesan nomor ke Charape.
    let r;
    try {
      r = await N.charape('/order', { method: 'POST', body: { service_id: serviceId, country, qty: 1 } });
    } catch (e) {
      // Tidak jelas apakah Charape sudah membuat pesanan -> jangan refund otomatis, tandai untuk dicek admin.
      await orderRef.update({ status: 'needs_review', errorNote: e.message, updatedAt: FV.serverTimestamp() });
      throw Object.assign(new Error('Server Nokos tidak merespons. Pesanan ditandai untuk dicek admin, hubungi admin bila tidak ada nomor masuk.'), { statusCode: 504 });
    }

    const d = N.flatten(r.data);
    const invoiceId = N.first(d, ['invoice_id', 'invoice', 'order_id', 'id']);
    const phone = N.first(d, ['phone_number', 'number', 'phone', 'nomor']);
    await db.collection('nokos_logs').doc(orderRef.id).set({
      userId: uid, serviceId, cost: svc.cost, price, upstreamStatus: r.status,
      raw: JSON.stringify(r.data).slice(0, 4000), createdAt: FV.serverTimestamp()
    });

    if (!N.upstreamOk(r) || !invoiceId) {
      const msg = N.upstreamMessage(r, 'Gagal memesan nomor.');
      await N.refundNokos(fb, orderRef, { status: 'failed', errorNote: msg });
      throw Object.assign(new Error(msg + ' Saldo sudah dikembalikan.'), { statusCode: 502 });
    }

    await orderRef.update({
      invoiceId: String(invoiceId), phone: phone ? String(phone) : null, status: 'waiting',
      expiresAtMs: N.parseExpiry(d), updatedAt: FV.serverTimestamp()
    });
    const fresh = await orderRef.get();
    return response(200, { success: true, order: N.publicOrder(orderRef.id, fresh.data()) });
  } catch (error) { return fail(error); }
};
