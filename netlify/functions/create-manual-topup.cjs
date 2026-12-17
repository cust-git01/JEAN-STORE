const { response, parseBody, requireUser, fail } = require('./_shared/firebase.cjs');

exports.handler = async event => {
  if (event.httpMethod === 'OPTIONS') return response(204, {});
  if (event.httpMethod !== 'POST') return response(405, { success: false, message: 'Method tidak diizinkan.' });
  try {
    const { fb, uid, profile } = await requireUser(event);
    const body = parseBody(event);
    const amount = Number(body.amount);
    const reference = String(body.reference || '').trim().slice(0, 200);
    const method = 'QRIS Manual';
    const proofUrl = String(body.proofUrl || '').trim();
    if (!/^https:\/\//i.test(proofUrl) || !/res\.cloudinary\.com\/dnvc6bf8\//i.test(proofUrl))
      throw Object.assign(new Error('Foto bukti pembayaran wajib diunggah.'), { statusCode: 400 });

    if (!Number.isSafeInteger(amount) || amount < 5000 || amount > 10000000)
      throw Object.assign(new Error('Nominal top-up minimal Rp5.000 dan maksimal Rp10.000.000.'), { statusCode: 400 });
    if (!reference)
      throw Object.assign(new Error('Referensi atau nama pengirim wajib diisi.'), { statusCode: 400 });

    const ref = await fb.firestore().collection('topups').add({
      userId: uid,
      userName: String(profile.displayName || 'Member').slice(0, 100),
      amount,
      method,
      reference,
      proofUrl,
      status: 'pending',
      createdAt: fb.firestore.FieldValue.serverTimestamp()
    });

    return response(200, {
      success: true,
      topupId: ref.id,
      message: 'Permintaan top-up dikirim. Tunggu verifikasi admin.'
    });
  } catch (error) { return fail(error); }
};
