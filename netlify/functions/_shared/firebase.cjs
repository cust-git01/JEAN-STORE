const admin = require('firebase-admin');

function getAdmin() {
  if (!admin.apps.length) {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT belum diatur di Netlify.');
    let serviceAccount;
    try { serviceAccount = JSON.parse(raw); }
    catch { throw new Error('FIREBASE_SERVICE_ACCOUNT bukan JSON yang valid.'); }
    admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
  }
  return admin;
}

function response(statusCode, payload) {
  const origin = process.env.SITE_ORIGIN || 'https://tokojean.netlify.app';
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': origin,
      'Vary': 'Origin',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS'
    },
    body: JSON.stringify(payload)
  };
}

function parseBody(event) {
  try { return JSON.parse(event.body || '{}'); }
  catch { throw Object.assign(new Error('Format JSON tidak valid.'), { statusCode: 400 }); }
}

async function requireUser(event) {
  const authHeader = event.headers.authorization || event.headers.Authorization || '';
  const token = String(authHeader).replace(/^Bearer\s+/i, '');
  if (!token) throw Object.assign(new Error('Silakan login kembali.'), { statusCode: 401 });
  const fb = getAdmin();
  const decoded = await fb.auth().verifyIdToken(token);
  const profileSnap = await fb.firestore().collection('profiles').doc(decoded.uid).get();
  if (!profileSnap.exists) throw Object.assign(new Error('Profil akun tidak ditemukan.'), { statusCode: 403 });
  return { fb, uid: decoded.uid, profile: profileSnap.data() };
}

function fail(error) {
  const status = Number(error.statusCode) || 400;
  return response(status, { success: false, message: error.message || 'Terjadi kesalahan.' });
}

module.exports = { getAdmin, response, parseBody, requireUser, fail };
