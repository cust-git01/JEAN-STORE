import { db, auth } from './firebase-config.js';
import { collection, getDocs, getDoc, doc, query, where, limit } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';

const $ = s => document.querySelector(s);
const rupiah = n => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(n || 0));
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let user = null, services = [], orders = [], pollTimer = null, polling = false, busy = false;

let toastTimer;
function toast(t, ms = 4000) { const x = $('#toast'); x.textContent = t; x.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => x.classList.remove('show'), ms); }

async function api(path, body = {}) {
  const token = await user.getIdToken();
  const r = await fetch('/.netlify/functions/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.success === false) throw new Error(d.message || d.error || `Permintaan gagal (${r.status}).`);
  return d;
}

async function loadBalance() {
  try { const s = await getDoc(doc(db, 'profiles', user.uid)); if (s.exists()) $('#nkBalance').textContent = rupiah(s.data().balance || 0); } catch (e) {}
}

/* ---------- Layanan ---------- */
async function loadServices() {
  $('#nkList').innerHTML = '<div class="empty-state">Memuat layanan...</div>';
  try {
    const d = await api('nokos-services', { country: '6' });
    services = d.services || [];
    if (!services.length) {
      $('#nkList').innerHTML = `<div class="empty-state">${esc(d.warning || 'Belum ada layanan tersedia.')}</div>`;
      $('#nkCount').textContent = '';
      return;
    }
    renderServices();
  } catch (e) {
    $('#nkList').innerHTML = `<div class="empty-state">${esc(e.message)}</div>`;
  }
}

function renderServices() {
  const term = ($('#nkSearch').value || '').toLowerCase().trim();
  const all = services.filter(s => !term || s.name.toLowerCase().includes(term) || s.id.toLowerCase().includes(term));
  const shown = all.slice(0, 60);
  $('#nkCount').textContent = all.length > shown.length ? `Menampilkan ${shown.length} dari ${all.length} layanan, ketik untuk mencari.` : `${all.length} layanan`;
  $('#nkList').innerHTML = shown.map(s => {
    const out = s.stock !== null && s.stock <= 0;
    return `<div class="nk-item"><div><b>${esc(s.name)}</b><small>${out ? 'Stok habis' : (s.stock !== null ? s.stock + ' nomor tersedia' : 'Tersedia')}</small></div><div style="text-align:right"><b>${rupiah(s.price)}</b><br><button class="nk-mini" data-buy="${esc(s.id)}" ${out ? 'disabled' : ''}>Beli</button></div></div>`;
  }).join('') || '<div class="empty-state">Layanan tidak ditemukan.</div>';
  $('#nkList').querySelectorAll('[data-buy]').forEach(b => b.addEventListener('click', () => buy(b.dataset.buy, b)));
}

async function buy(serviceId, btn) {
  if (busy) return;
  const s = services.find(x => x.id === serviceId);
  if (!s) return;
  if (!confirm(`Beli nomor ${s.name}?\nHarga ${rupiah(s.price)} dipotong dari Saldo JEAN STORE.`)) return;
  busy = true; btn.disabled = true; btn.textContent = 'Memproses…';
  try {
    const d = await api('nokos-order', { serviceId, country: '6' });
    toast('Nomor berhasil dipesan. Menunggu SMS…');
    if (d.order) orders = [d.order, ...orders.filter(o => o.id !== d.order.id)];
    renderOrders();
    await loadBalance();
    startPolling();
  } catch (e) {
    toast(e.message, 7000);
    await loadBalance();
    await loadOrders();
  } finally { busy = false; btn.disabled = false; btn.textContent = 'Beli'; }
}

/* ---------- Pesanan ---------- */
const STATUS = {
  creating: ['Memproses', 'waiting'], waiting: ['Menunggu SMS', 'waiting'], done: ['Selesai', 'done'],
  cancelled: ['Dibatalkan (saldo kembali)', 'bad'], expired: ['Kedaluwarsa (saldo kembali)', 'bad'],
  failed: ['Gagal (saldo kembali)', 'bad'], needs_review: ['Dicek admin', 'bad']
};

async function loadOrders() {
  try {
    const s = await getDocs(query(collection(db, 'nokos_orders'), where('userId', '==', user.uid), limit(30)));
    orders = s.docs.map(d => ({ id: d.id, ...d.data(), _t: d.data().createdAt?.seconds || 0 })).sort((a, b) => b._t - a._t);
    renderOrders();
    if (orders.some(o => o.status === 'waiting')) startPolling();
  } catch (e) { $('#nkOrders').innerHTML = `<div class="empty-state">Pesanan belum dapat dimuat: ${esc(e.message)}</div>`; }
}

function countdown(o) {
  if (o.status !== 'waiting' || !o.expiresAtMs) return '';
  const sec = Math.max(0, Math.round((o.expiresAtMs - Date.now()) / 1000));
  return `<small>Sisa waktu ± ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}</small>`;
}

function renderOrders() {
  const box = $('#nkOrders');
  if (!orders.length) { box.innerHTML = '<div class="empty-state">Belum ada pesanan Nokos.</div>'; return; }
  box.innerHTML = orders.map(o => {
    const [label, cls] = STATUS[o.status] || [o.status, ''];
    return `<article class="nk-order">
      <div class="nk-row"><div><b>${esc(o.serviceName)}</b><small>${rupiah(o.price)}</small></div><span class="nk-badge ${cls}">${esc(label)}</span></div>
      ${o.phone ? `<div class="nk-row"><div><small>Nomor</small><b>${esc(o.phone)}</b></div><button class="nk-mini" data-copy="${esc(o.phone)}">Salin</button></div>` : ''}
      ${o.smsCode ? `<div class="nk-row"><div><small>Kode OTP</small><span class="nk-code">${esc(o.smsCode)}</span></div><button class="nk-mini" data-copy="${esc(o.smsCode)}">Salin</button></div>` : ''}
      ${o.status === 'waiting' ? `<div class="nk-row">${countdown(o) || '<small>Menunggu SMS masuk…</small>'}<span><button class="nk-mini" data-check="${esc(o.id)}">Cek SMS</button> <button class="nk-mini danger" data-cancel="${esc(o.id)}">Batalkan</button></span></div>` : ''}
      ${o.errorNote && o.status !== 'done' ? `<small>${esc(o.errorNote)}</small>` : ''}
    </article>`;
  }).join('');
  box.querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', async () => { try { await navigator.clipboard.writeText(b.dataset.copy); toast('Disalin.', 1500); } catch (e) { toast('Gagal menyalin.'); } }));
  box.querySelectorAll('[data-check]').forEach(b => b.addEventListener('click', () => checkOne(b.dataset.check, b)));
  box.querySelectorAll('[data-cancel]').forEach(b => b.addEventListener('click', () => cancelOne(b.dataset.cancel, b)));
}

function merge(o) { if (!o) return; orders = orders.map(x => x.id === o.id ? { ...x, ...o } : x); }

async function checkOne(id, btn) {
  if (btn) { btn.disabled = true; btn.textContent = '…'; }
  try { const d = await api('nokos-status', { orderId: id }); merge(d.order); if (d.note) toast(d.note); } catch (e) { toast(e.message); }
  renderOrders(); loadBalance();
}

async function cancelOne(id, btn) {
  if (!confirm('Batalkan nomor ini? Saldo akan dikembalikan.')) return;
  btn.disabled = true; btn.textContent = '…';
  try { const d = await api('nokos-cancel', { orderId: id }); merge(d.order); toast(d.message || 'Dibatalkan.'); } catch (e) { toast(e.message, 6000); }
  renderOrders(); loadBalance();
}

/* ---------- Polling otomatis ---------- */
function startPolling() { if (pollTimer) return; pollTimer = setInterval(pollOnce, 6000); pollOnce(); }
async function pollOnce() {
  if (polling || document.hidden) return;
  const waiting = orders.filter(o => o.status === 'waiting').slice(0, 5);
  if (!waiting.length) { clearInterval(pollTimer); pollTimer = null; return; }
  polling = true;
  try {
    for (const o of waiting) {
      try {
        const d = await api('nokos-status', { orderId: o.id });
        const before = o.status; merge(d.order);
        if (d.order && d.order.status !== before) { toast(d.order.status === 'done' ? 'SMS masuk! Kode OTP sudah tampil.' : 'Status pesanan diperbarui.'); loadBalance(); }
      } catch (e) {}
    }
    renderOrders();
  } finally { polling = false; }
}

$('#nkSearch').addEventListener('input', renderServices);
$('#nkReload').addEventListener('click', loadServices);
$('#nkRefreshOrders').addEventListener('click', loadOrders);

onAuthStateChanged(auth, u => {
  if (!u) { location.href = './login.html?next=dashboard'; return; }
  user = u;
  const el = $('#navAccount'); if (el) { el.textContent = 'Dashboard'; el.href = './dashboard.html'; }
  loadBalance(); loadOrders(); loadServices();
});
