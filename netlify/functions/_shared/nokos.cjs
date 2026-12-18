// Helper bersama untuk fitur Nokos (API otp.charape.id).
// API key HANYA dibaca dari environment Netlify: CHARAPE_OTP_API_KEY (bukan CHARAPE_API_KEY milik QRIS).
const BASE = 'https://otp.charape.id/api/v1';

async function charape(path, { method = 'GET', body, timeoutMs = 20000 } = {}) {
  const key = process.env.CHARAPE_OTP_API_KEY;
  if (!key) throw Object.assign(new Error('Layanan Nokos belum aktif. Admin perlu memasang CHARAPE_OTP_API_KEY di Netlify.'), { statusCode: 503 });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(BASE + path, {
      method,
      headers: { 'X-API-Key': key, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal
    });
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { data = { message: text.slice(0, 200) }; }
    return { ok: res.ok, status: res.status, data };
  } catch (e) {
    const err = new Error(e.name === 'AbortError' ? 'Server Nokos tidak merespons (timeout).' : 'Tidak bisa menghubungi server Nokos.');
    err.network = true; err.statusCode = 504;
    throw err;
  } finally { clearTimeout(timer); }
}

const first = (obj, keys) => {
  for (const k of keys) { const v = obj?.[k]; if (v !== undefined && v !== null && v !== '') return v; }
  return undefined;
};

// Gabungkan bentuk-bentuk respons yang umum: {data:{...}}, {order:{...}}, {orders:[{...}]}, {data:[{...}]}
function flatten(top) {
  const t = top && typeof top === 'object' ? top : {};
  let d = { ...t };
  const inner = t.data;
  if (inner && typeof inner === 'object') d = { ...d, ...(Array.isArray(inner) ? (inner[0] || {}) : inner) };
  if (t.order && typeof t.order === 'object') d = { ...d, ...t.order };
  if (Array.isArray(t.orders) && t.orders[0]) d = { ...d, ...t.orders[0] };
  if (d.data && typeof d.data === 'object' && !Array.isArray(d.data)) d = { ...d, ...d.data };
  return d;
}

function extractList(data) {
  if (Array.isArray(data)) return data;
  for (const k of ['data', 'services', 'result', 'results', 'items']) {
    const v = data?.[k];
    if (Array.isArray(v)) return v;
    if (v && typeof v === 'object') for (const k2 of ['services', 'items', 'data', 'list']) if (Array.isArray(v[k2])) return v[k2];
  }
  return [];
}

function normalizeService(item) {
  if (!item || typeof item !== 'object') return null;
  const id = first(item, ['service_id', 'id', 'code', 'app', 'kode']);
  const name = first(item, ['service_name', 'name', 'title', 'nama', 'app_name']);
  const cost = Number(first(item, ['price', 'harga', 'member_price', 'reseller_price', 'cost', 'price_reseller']));
  const stockRaw = first(item, ['stock', 'stok', 'available', 'count', 'qty']);
  const stock = stockRaw === undefined ? null : Number(stockRaw);
  if (!id || !Number.isFinite(cost) || cost <= 0) return null;
  return { id: String(id), name: String(name || id).slice(0, 120), cost, stock: Number.isFinite(stock) ? stock : null };
}

const upstreamOk = r => r.ok && r.data?.success !== false && !/^(error|failed)$/i.test(String(r.data?.status || ''));
const upstreamMessage = (r, fallback) => String(first(r.data, ['message', 'error', 'msg']) || fallback).slice(0, 200);

function parseExpiry(d) {
  const secs = Number(first(d, ['remaining_seconds', 'time_left', 'remaining', 'sisa_waktu']));
  if (Number.isFinite(secs) && secs > 0 && secs < 86400 * 2) return Date.now() + secs * 1000;
  const raw = first(d, ['expired_at', 'expires_at', 'expire_at', 'expiry']);
  if (raw === undefined) return null;
  if (typeof raw === 'number') return raw < 1e12 ? raw * 1000 : raw;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

// Hasil: { state: 'done' | 'dead' | 'waiting', sms, smsFull }
function interpretStatus(d) {
  const smsRaw = first(d, ['sms_code', 'otp', 'otp_code']);
  const sms = smsRaw !== undefined && String(smsRaw).trim() && String(smsRaw).toLowerCase() !== 'null' ? String(smsRaw).trim() : null;
  const smsFull = first(d, ['sms_full', 'sms', 'sms_text', 'message_text']);
  if (sms) return { state: 'done', sms, smsFull: smsFull ? String(smsFull).slice(0, 500) : null };
  const st = String(first(d, ['status', 'state']) || '').toUpperCase();
  if (['EXPIRED', 'CANCELED', 'CANCELLED', 'CANCEL', 'TIMEOUT', 'FAILED', 'REFUNDED'].includes(st)) return { state: 'dead', sms: null, smsFull: null, upstreamStatus: st };
  return { state: 'waiting', sms: null, smsFull: null, upstreamStatus: st };
}

async function getNokosSettings(db) {
  const snap = await db.collection('settings').doc('store').get();
  const st = snap.exists ? snap.data() : {};
  const pct = Number(st.nokosMarkupPercent);
  const flat = Number(st.nokosMarkupFlat);
  return {
    enabled: st.nokosEnabled !== false,
    percent: Number.isFinite(pct) && pct >= 0 ? pct : 10,
    flat: Number.isFinite(flat) && flat >= 0 ? Math.floor(flat) : 0
  };
}

const sellPrice = (cost, cfg) => Math.ceil(Math.round(cost * (100 + cfg.percent)) / 100) + cfg.flat;
const isAdminRole = profile => ['admin', 'owner'].includes(profile?.role);

// Kembalikan saldo SEKALI saja (dijaga flag refunded di dalam transaksi).
async function refundNokos(fb, orderRef, patch) {
  const db = fb.firestore();
  return db.runTransaction(async tx => {
    const snap = await tx.get(orderRef);
    if (!snap.exists) throw new Error('Pesanan tidak ditemukan.');
    const o = snap.data();
    if (o.refunded === true || o.status === 'done') return { refunded: false, order: o };
    const profRef = db.collection('profiles').doc(o.userId);
    const p = await tx.get(profRef);
    const now = fb.firestore.FieldValue.serverTimestamp();
    tx.update(profRef, { balance: Number(p.data()?.balance || 0) + Number(o.price || 0), updatedAt: now });
    tx.update(orderRef, { ...patch, refunded: true, paymentStatus: 'refunded', updatedAt: now });
    return { refunded: true, order: { ...o, ...patch, refunded: true } };
  });
}

function publicOrder(id, o) {
  return {
    id, serviceName: o.serviceName || '', price: Number(o.price || 0), status: o.status || '',
    phone: o.phone || null, smsCode: o.smsCode || null, smsFull: o.smsFull || null,
    expiresAtMs: o.expiresAtMs || null, refunded: o.refunded === true, errorNote: o.errorNote || null
  };
}

module.exports = { charape, first, flatten, extractList, normalizeService, upstreamOk, upstreamMessage, parseExpiry, interpretStatus, getNokosSettings, sellPrice, isAdminRole, refundNokos, publicOrder };
