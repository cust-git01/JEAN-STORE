const { response, parseBody, requireUser, fail } = require('./_shared/firebase.cjs');
const N = require('./_shared/nokos.cjs');

exports.handler = async event => {
  if (event.httpMethod === 'OPTIONS') return response(204, {});
  if (event.httpMethod !== 'POST') return response(405, { success: false, message: 'Method tidak diizinkan.' });
  try {
    const { fb, profile } = await requireUser(event);
    const body = parseBody(event);
    const country = String(body.country || '6').replace(/[^\w-]/g, '').slice(0, 10) || '6';
    const cfg = await N.getNokosSettings(fb.firestore());
    if (!cfg.enabled) throw Object.assign(new Error('Menu Nokos sedang ditutup admin.'), { statusCode: 503 });

    const r = await N.charape('/services?country=' + encodeURIComponent(country));
    if (!N.upstreamOk(r)) throw Object.assign(new Error(N.upstreamMessage(r, 'Gagal memuat daftar layanan Nokos.')), { statusCode: 502 });

    const rawList = N.extractList(r.data);
    const services = rawList.map(N.normalizeService).filter(Boolean)
      .map(s => ({ id: s.id, name: s.name, stock: s.stock, price: N.sellPrice(s.cost, cfg) }))
      .sort((a, b) => a.name.localeCompare(b.name));

    const out = { success: true, country, services };
    if (!services.length && rawList.length) out.warning = 'Format data layanan dari server belum dikenali. Admin: jalankan dengan debug.';
    if (body.debug === true && N.isAdminRole(profile)) out.raw = rawList.slice(0, 3);
    return response(200, out);
  } catch (error) { return fail(error); }
};
