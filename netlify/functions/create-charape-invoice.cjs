const { response, parseBody, requireUser, fail } = require('./_shared/firebase.cjs');

exports.handler = async event => {
  if (event.httpMethod === 'OPTIONS') return response(204, {});
  if (event.httpMethod !== 'POST') return response(405, { success:false, message:'Method tidak diizinkan.' });
  try {
    const { fb, uid, profile } = await requireUser(event);
    const { amount: rawAmount } = parseBody(event);
    const amount = Number(rawAmount);
    if (!Number.isSafeInteger(amount) || amount < 5000 || amount > 10000000)
      throw Object.assign(new Error('Nominal minimal Rp5.000 dan maksimal Rp10.000.000.'), { statusCode:400 });
    const apiKey = process.env.CHARAPE_API_KEY;
    if (!apiKey) throw Object.assign(new Error('QRIS Cepat belum diaktifkan. Admin perlu memasang CHARAPE_API_KEY di Netlify.'), { statusCode:503 });

    const url = new URL('https://charape.id/api/invoice');
    url.searchParams.set('apikey', apiKey);
    url.searchParams.set('amount', String(amount));
    const upstream = await fetch(url, { headers:{ 'Accept':'application/json' } });
    const payload = await upstream.json();
    if (!upstream.ok || payload.success !== true || !payload.invoice_id || !payload.qris_image)
      throw Object.assign(new Error(payload.message || 'Charape gagal membuat invoice.'), { statusCode:502 });

    const db = fb.firestore();
    const topupRef = await db.collection('topups').add({
      userId:uid, userName:String(profile.displayName || 'Member').slice(0,100),
      amount, method:'QRIS Cepat', gateway:'charape',
      invoiceId:String(payload.invoice_id), gatewayStatus:'pending',
      status:'pending', createdAt:fb.firestore.FieldValue.serverTimestamp(),
      expiredAt:payload.expired_at || null
    });
    return response(200, {
      success:true, topupId:topupRef.id, invoiceId:String(payload.invoice_id),
      amount:Number(payload.amount || amount), total:Number(payload.total || payload.amount || amount),
      qrisImage:String(payload.qris_image), paymentLink:payload.payment_link || null,
      expiredAt:payload.expired_at || null
    });
  } catch (error) { return fail(error); }
};
