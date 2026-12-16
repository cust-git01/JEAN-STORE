const { response, parseBody, requireUser, fail } = require('./_shared/firebase.cjs');

exports.handler = async event => {
  if (event.httpMethod === 'OPTIONS') return response(204, {});
  if (event.httpMethod !== 'POST') return response(405, { success:false, message:'Method tidak diizinkan.' });
  try {
    const { fb, uid } = await requireUser(event);
    const { invoiceId } = parseBody(event);
    if (!invoiceId) throw Object.assign(new Error('Invoice ID tidak valid.'), { statusCode:400 });
    const apiKey = process.env.CHARAPE_API_KEY;
    if (!apiKey) throw Object.assign(new Error('CHARAPE_API_KEY belum diatur di Netlify.'), { statusCode:503 });

    const db = fb.firestore();
    const snap = await db.collection('topups').where('invoiceId','==',String(invoiceId)).limit(1).get();
    if (snap.empty) throw Object.assign(new Error('Invoice tidak ditemukan.'), { statusCode:404 });
    const topupDoc = snap.docs[0];
    if (topupDoc.data().userId !== uid) throw Object.assign(new Error('Invoice bukan milik akun ini.'), { statusCode:403 });

    const url = new URL('https://charape.id/api/invoice/status');
    url.searchParams.set('apikey', apiKey);
    url.searchParams.set('invoice_id', String(invoiceId));
    const upstream = await fetch(url, { headers:{ 'Accept':'application/json' } });
    const payload = await upstream.json();
    if (!upstream.ok || !payload.status)
      throw Object.assign(new Error(payload.message || 'Gagal memeriksa status invoice ke Charape.'), { statusCode:502 });

    const paid = String(payload.status).toLowerCase() === 'paid';
    await db.runTransaction(async tx => {
      const fresh = await tx.get(topupDoc.ref);
      if (!fresh.exists) throw new Error('Data top-up tidak ditemukan.');
      const data = fresh.data();
      if (data.userId !== uid) throw Object.assign(new Error('Akses ditolak.'), { statusCode:403 });
      if (data.status === 'approved') return;
      if (data.status !== 'pending') return;
      let profileRef = null;
      let profileSnap = null;
      if (paid) {
        profileRef = db.collection('profiles').doc(uid);
        profileSnap = await tx.get(profileRef);
        if (!profileSnap.exists) throw new Error('Profil member tidak ditemukan.');
      }
      tx.update(topupDoc.ref, {
        gatewayStatus:String(payload.status).toLowerCase(),
        gatewayCheckedAt:fb.firestore.FieldValue.serverTimestamp()
      });
      if (paid) {
        tx.update(profileRef, {
          balance:Number(profileSnap.data().balance || 0) + Number(data.amount),
          updatedAt:fb.firestore.FieldValue.serverTimestamp()
        });
        tx.update(topupDoc.ref, {
          status:'approved',
          paidAt:fb.firestore.FieldValue.serverTimestamp(),
          creditedAt:fb.firestore.FieldValue.serverTimestamp(),
          gatewayStatus:'paid'
        });
      }
    });

    const latest = await topupDoc.ref.get();
    return response(200, {
      success:true, paid:latest.data().status === 'approved',
      status:latest.data().gatewayStatus || payload.status
    });
  } catch (error) { return fail(error); }
};
