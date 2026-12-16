const { response, parseBody, requireUser, fail } = require('./_shared/firebase.cjs');

exports.handler = async event => {
  if (event.httpMethod === 'OPTIONS') return response(204, {});
  if (event.httpMethod !== 'POST') return response(405, { success: false, message: 'Method tidak diizinkan.' });
  try {
    const { fb, uid, profile } = await requireUser(event);
    if (!['admin', 'owner'].includes(profile.role))
      throw Object.assign(new Error('Khusus admin.'), { statusCode: 403 });

    const { topupId, decision } = parseBody(event);
    if (!topupId || !['approve', 'reject'].includes(decision))
      throw Object.assign(new Error('Permintaan tidak valid.'), { statusCode: 400 });

    const db = fb.firestore();
    const topupRef = db.collection('topups').doc(String(topupId));
    await db.runTransaction(async tx => {
      const snap = await tx.get(topupRef);
      if (!snap.exists || snap.data().status !== 'pending')
        throw new Error('Top-up tidak ditemukan atau sudah diproses.');

      const topup = snap.data();
      const profileRef = db.collection('profiles').doc(topup.userId);
      const memberSnap = decision === 'approve' ? await tx.get(profileRef) : null;

      if (decision === 'approve') {
        if (!memberSnap || !memberSnap.exists)
          throw new Error('Profil pelanggan tidak ditemukan.');
        tx.update(profileRef, {
          balance: Number(memberSnap.data().balance || 0) + Number(topup.amount),
          updatedAt: fb.firestore.FieldValue.serverTimestamp()
        });
      }

      tx.update(topupRef, {
        status: decision === 'approve' ? 'approved' : 'rejected',
        reviewedAt: fb.firestore.FieldValue.serverTimestamp(),
        reviewedBy: uid
      });
    });

    return response(200, {
      success: true,
      message: decision === 'approve' ? 'Top-up disetujui dan saldo ditambahkan.' : 'Top-up ditolak.'
    });
  } catch (error) { return fail(error); }
};
