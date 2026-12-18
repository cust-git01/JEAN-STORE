import { db, auth } from './firebase-config.js';
import { collection, getDocs, getDoc, doc, query, where, limit, orderBy } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';

const $ = s => document.querySelector(s);
const rupiah = n => new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(Number(n||0));
let products = [];
let selectedProduct = null;
let checkoutQty = 1;
let paymentMethod = 'admin';
let payClosed = false;
const isCustom = p => Number(p?.price) === 0;
const CUSTOM_MIN = 1000, CUSTOM_MAX = 10000000;

function esc(v='') {
  return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function card(p) {
  return `
    <article class="product-card">
      ${p.imageUrl ? `<div class="product-image-wrap"><img class="product-image" src="${esc(p.imageUrl)}" alt="${esc(p.name || 'Foto produk')}" loading="lazy"></div>` : ''}
      <div class="product-top">
        <span class="product-symbol">${esc(p.icon || '✦')}</span>
        <span class="stock ${Number(p.stock)>0?'':'empty'}">${Number(p.stock)>0?`${p.stock} tersedia`:'Stok habis'}</span>
      </div>
      <div class="product-copy">
        <span class="tag">${esc(p.category || 'Produk digital')}</span>
        <h3>${esc(p.name || 'Produk')}</h3>
        <p>${esc(p.description || 'Produk digital JEAN STORE')}</p>
      </div>
      <div class="product-bottom">
        <strong>${isCustom(p) ? 'Harga bebas' : rupiah(p.price)}</strong>
        <button class="button button-primary buy-btn" data-buy="${esc(p.id)}" ${Number(p.stock)<=0?'disabled':''}>Beli sekarang</button>
      </div>
    </article>`;
}

async function load() {
  const grid = $('#productGrid');
  if (!grid) return;
  grid.innerHTML = '<div class="empty-state">Memuat katalog...</div>';
  try {
    const snap = await getDocs(query(collection(db,'products'),where('active','==',true),limit(100)));
    products = snap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(a.sortOrder||0)-(b.sortOrder||0));
    render();
  } catch(e) {
    grid.innerHTML = `<div class="empty-state">Katalog belum dapat dimuat. Pastikan Firestore Rules sudah dipasang.<small>${esc(e.message)}</small></div>`;
  }
}

async function loadStoreReviews(){try{const snap=await getDocs(query(collection(db,'reviews'),orderBy('createdAt','desc'),limit(100)));const rows=snap.docs.map(d=>d.data());const el=$('#storeRatingSummary'),list=$('#topStoreReviews');if(!el||!list)return;if(!rows.length){el.textContent='Belum ada ulasan pelanggan.';list.innerHTML='';return;}const avg=rows.reduce((n,r)=>n+Number(r.rating||0),0)/rows.length;el.innerHTML=`<strong>${avg.toFixed(1)} / 5 ★</strong><span>${rows.length} ulasan terverifikasi</span>`;rows.sort((a,b)=>Number(b.rating)-Number(a.rating)||(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));list.innerHTML=rows.slice(0,3).map(r=>`<article class="review-card"><b>${esc(r.userName||'Pelanggan')}</b><span>${'★'.repeat(Number(r.rating)||0)}${'☆'.repeat(5-(Number(r.rating)||0))}</span><p>${esc(r.comment||'Transaksi berjalan baik.')}</p></article>`).join('');}catch(e){const el=$('#storeRatingSummary');if(el)el.textContent='Rating toko belum dapat dimuat.';}}

function render() {
  const grid = $('#productGrid');
  if (!grid) return;
  const term = ($('#searchProduct')?.value||'').toLowerCase();
  const cat = $('#categoryFilter')?.value||'all';
  const list = products.filter(p=>(cat==='all'||(p.category||'').toLowerCase()===cat.toLowerCase())&&(`${p.name} ${p.description} ${p.category}`.toLowerCase().includes(term)));
  grid.innerHTML = list.length ? list.map(card).join('') : '<div class="empty-state">Produk belum tersedia untuk pencarian ini.</div>';
  if ($('#catalogCount')) $('#catalogCount').textContent = products.length;
  grid.querySelectorAll('[data-buy]').forEach(b=>b.addEventListener('click',()=>openCheckout(b.dataset.buy)));
}

function ensureModal() {
  if ($('#checkoutModal')) return;
  document.body.insertAdjacentHTML('beforeend', `
  <div class="checkout-overlay" id="checkoutModal" aria-hidden="true">
    <section class="checkout-dialog" role="dialog" aria-modal="true" aria-labelledby="checkoutTitle">
      <button class="checkout-close" type="button" aria-label="Tutup" id="checkoutClose">×</button>
      <div class="checkout-kicker"><span></span> JEAN STORE CHECKOUT</div>
      <h2 id="checkoutTitle">Selesaikan pesanan</h2>
      <p class="checkout-subtitle">Periksa produk dan pilih metode pembayaran.</p>
      <div class="checkout-product">
        <div class="checkout-product-icon" id="checkoutIcon">✦</div>
        <div class="checkout-product-info"><strong id="checkoutName">Produk</strong><small id="checkoutCategory">Produk digital</small><b id="checkoutUnitPrice">Rp0</b></div>
      </div>
      <label class="checkout-label" for="checkoutQty">Jumlah produk</label>
      <div class="checkout-qty">
        <button type="button" id="qtyMinus" aria-label="Kurangi jumlah">−</button>
        <input id="checkoutQty" type="number" min="1" max="50" value="1" inputmode="numeric">
        <button type="button" id="qtyPlus" aria-label="Tambah jumlah">+</button>
        <span id="checkoutStock">Stok 0</span>
      </div>
      <div id="customPriceBox" hidden><label class="checkout-label" for="checkoutCustom">Nominal yang ingin kamu beli (Rp)</label><input class="checkout-input" id="checkoutCustom" type="number" inputmode="numeric" min="1000" step="1000" placeholder="Contoh: 50000"><small class="muted">Minimal Rp1.000, maksimal Rp10.000.000.</small></div>
      <label class="checkout-label">Metode pembayaran</label>
      <div class="checkout-methods">
        <button type="button" class="checkout-method active" data-method="admin"><span class="method-icon">✉</span><span><b>Bayar Admin</b><small>Admin mengirim instruksi pembayaran</small></span><i>✓</i></button>
        <button type="button" class="checkout-method" data-method="balance"><span class="method-icon">◆</span><span><b>Saldo JEAN STORE</b><small>Bayar langsung dari saldo akun</small></span><i>✓</i></button>
      </div>
      <label class="checkout-label" for="checkoutVoucher">Kode voucher <em>Opsional</em></label>
      <input class="checkout-input" id="checkoutVoucher" type="text" placeholder="Masukkan kode voucher">
      <label class="checkout-label" for="checkoutNote">Catatan pesanan <em>Opsional</em></label>
      <textarea class="checkout-input checkout-note" id="checkoutNote" rows="2" placeholder="Tulis detail tambahan jika ada..."></textarea>
      <div class="checkout-total"><span>Total pembayaran</span><strong id="checkoutTotal">Rp0</strong></div>
      <p class="checkout-error" id="checkoutError" role="alert"></p>
      <button class="button button-primary checkout-submit" id="checkoutSubmit" type="button">Konfirmasi pesanan <span>↗</span></button>
      <p class="checkout-footnote">Pesanan diproses setelah konfirmasi berhasil.</p>
    </section>
  </div>`);
  const modal = $('#checkoutModal');
  $('#checkoutClose').addEventListener('click', closeCheckout);
  modal.addEventListener('click', e=>{ if(e.target===modal) closeCheckout(); });
  $('#checkoutCustom').addEventListener('input',()=>setQty(checkoutQty,false));
  $('#qtyMinus').addEventListener('click',()=>setQty(checkoutQty-1));
  $('#qtyPlus').addEventListener('click',()=>setQty(checkoutQty+1));
  $('#checkoutQty').addEventListener('input',e=>setQty(Number(e.target.value),false));
  modal.querySelectorAll('[data-method]').forEach(btn=>btn.addEventListener('click',()=>{
    paymentMethod=btn.dataset.method;
    modal.querySelectorAll('[data-method]').forEach(x=>x.classList.toggle('active',x===btn));
  }));
  $('#checkoutSubmit').addEventListener('click',submitCheckout);
  document.addEventListener('keydown',e=>{if(e.key==='Escape')closeCheckout();});
}

function setQty(value, updateInput=true) {
  if (!selectedProduct) return;
  const max = Math.min(50,Math.max(1,Number(selectedProduct.stock)||1));
  checkoutQty = Math.max(1,Math.min(max,Number.isFinite(value)?Math.floor(value):1));
  if (updateInput) $('#checkoutQty').value = checkoutQty;
  const unit = isCustom(selectedProduct) ? Number($('#checkoutCustom').value||0) : Number(selectedProduct.price||0);
  $('#checkoutTotal').textContent = rupiah(unit*checkoutQty);
  $('#checkoutError').textContent = '';
}

async function openCheckout(id) {
  const p = products.find(x=>x.id===id);
  if (!p) return;
  if (!auth.currentUser) { location.href='./login.html?next=dashboard'; return; }
  if (Number(p.stock)<=0) return;
  selectedProduct=p; checkoutQty=1; paymentMethod='admin';
  ensureModal();
  let st = {};
  try { const ss = await getDoc(doc(db,'settings','store')); if (ss.exists()) st = ss.data(); } catch(e) {}
  const allowed = { admin: st.payAdminEnabled !== false, balance: st.payBalanceEnabled !== false };
  $('#checkoutModal').querySelectorAll('[data-method]').forEach(b => { b.hidden = !allowed[b.dataset.method]; });
  paymentMethod = allowed.admin ? 'admin' : (allowed.balance ? 'balance' : '');
  payClosed = !paymentMethod;
  $('#checkoutSubmit').disabled = payClosed;
  $('#checkoutIcon').textContent=p.icon||'✦';
  $('#checkoutName').textContent=p.name||'Produk';
  $('#checkoutCategory').textContent=p.category||'Produk digital';
  $('#checkoutUnitPrice').textContent=isCustom(p)?'Harga bebas':rupiah(p.price);
  $('#checkoutStock').textContent=`Stok ${Number(p.stock)||0}`;
  $('#checkoutQty').value='1';
  $('#checkoutVoucher').value='';
  $('#checkoutNote').value='';
  $('#checkoutError').textContent='';
  $('#checkoutModal').querySelectorAll('[data-method]').forEach(b=>b.classList.toggle('active',b.dataset.method===paymentMethod));
  const custom = isCustom(p);
  $('#customPriceBox').hidden = !custom;
  $('#checkoutCustom').value = '';
  $('#checkoutModal').querySelector('label[for="checkoutQty"]').hidden = custom;
  $('#checkoutModal').querySelector('.checkout-qty').hidden = custom;
  setQty(1);
  if (payClosed) $('#checkoutError').textContent = 'Pembayaran sedang ditutup oleh admin. Coba lagi nanti.';
  $('#checkoutModal').classList.add('show');
  $('#checkoutModal').setAttribute('aria-hidden','false');
  document.body.classList.add('checkout-open');
}

function closeCheckout() {
  const modal=$('#checkoutModal');
  if (!modal) return;
  modal.classList.remove('show');
  modal.setAttribute('aria-hidden','true');
  document.body.classList.remove('checkout-open');
}

async function submitCheckout() {
  const btn=$('#checkoutSubmit');
  const err=$('#checkoutError');
  if (!selectedProduct || !auth.currentUser) return;
  if (payClosed || !paymentMethod) { err.textContent='Pembayaran sedang ditutup oleh admin.'; return; }
  const custom = isCustom(selectedProduct);
  const customPrice = Number($('#checkoutCustom').value);
  if (custom && (!Number.isInteger(customPrice) || customPrice < CUSTOM_MIN || customPrice > CUSTOM_MAX)) {
    err.textContent = 'Isi nominal antara Rp1.000 dan Rp10.000.000.';
    return;
  }
  const qty = custom ? 1 : Number($('#checkoutQty').value);
  const stock=Number(selectedProduct.stock)||0;
  if (!Number.isInteger(qty)||qty<1||qty>50||qty>stock) {
    err.textContent='Jumlah tidak valid atau stok tidak mencukupi.';
    return;
  }
  btn.disabled=true; btn.innerHTML='Memproses pesanan…';
  err.textContent='';
  try {
    const token=await auth.currentUser.getIdToken();
    const response=await fetch('/.netlify/functions/create-order',{
      method:'POST',
      headers:{'Content-Type':'application/json','Authorization':`Bearer ${token}`},
      body:JSON.stringify({
        productId:selectedProduct.id,
        quantity:qty,
        customPrice: custom ? customPrice : undefined,
        paymentMethod,
        voucherCode:$('#checkoutVoucher').value.trim(),
        note:$('#checkoutNote').value.trim()
      })
    });
    const data=await response.json().catch(()=>({}));
    if (!response.ok) throw new Error(data.error||data.message||`Permintaan gagal (${response.status}).`);
    closeCheckout();
    alert(`Pesanan berhasil dibuat!\nID: ${data.orderId||data.id||'-'}\nTotal: ${rupiah(data.total??(custom?customPrice:Number(selectedProduct.price)*qty))}`);
    location.href='./dashboard.html#orders';
  } catch(e) {
    err.textContent=e.message||'Pesanan gagal dibuat. Coba lagi.';
  } finally {
    btn.disabled=payClosed; btn.innerHTML='Konfirmasi pesanan <span>↗</span>';
  }
}

$('#searchProduct')?.addEventListener('input',render);
$('#categoryFilter')?.addEventListener('change',render);
$('#refreshCatalog')?.addEventListener('click',load);
onAuthStateChanged(auth,u=>{
  const el=$('#navAccount');
  if(el){el.textContent=u?'Dashboard':'Masuk';el.href=u?'./dashboard.html':'./login.html';}
});
load();
