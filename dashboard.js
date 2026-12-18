import {auth,db} from './firebase-config.js';
import {observeAuth,getUserProfile,logoutUser} from './auth.js';
import {collection,doc,getDocs,getDoc,addDoc,setDoc,updateDoc,deleteDoc,query,where,orderBy,serverTimestamp,limit} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';
async function api(path,body){const token=await user.getIdToken();const r=await fetch('/.netlify/functions/'+path,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify(body)});const d=await r.json().catch(()=>({}));if(!r.ok||d.success===false)throw new Error(d.message||d.error||'Permintaan gagal');return d;}
const $=s=>document.querySelector(s), rupiah=n=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(Number(n||0));
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let user,profile,isAdmin=false,settings={},editingProduct=null;
let toastTimer;function toast(t,ms=3200){const x=$('#toast');x.textContent=t;x.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>x.classList.remove('show'),ms)}
function showTab(id){document.querySelectorAll('[data-panel]').forEach(x=>x.hidden=x.dataset.panel!==id);document.querySelectorAll('[data-tab]').forEach(x=>x.classList.toggle('active',x.dataset.tab===id));history.replaceState(null,'','#'+id);if(id==='orders')loadOrders();if(id==='topup')loadTopups();if(id==='admin'&&isAdmin)loadAdmin();}
document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>showTab(b.dataset.tab)));document.querySelectorAll('[data-jump]').forEach(b=>b.addEventListener('click',()=>showTab(b.dataset.jump)));
async function init(u){user=u;if(!u){location.replace('./login.html');return;}profile=await getUserProfile(u)||{};const pendingRef=localStorage.getItem('jean_referral');if(pendingRef){try{const rr=await api('create-referral',{code:pendingRef});localStorage.removeItem('jean_referral');if(rr.rewarded)toast(rr.message);}catch(err){if(!/tidak ditemukan/i.test(err.message))localStorage.removeItem('jean_referral');}}if(!profile.referralCode){profile.referralCode='JEAN-'+u.uid.slice(0,7).toUpperCase();await updateDoc(doc(db,'profiles',u.uid),{referralCode:profile.referralCode}).catch(()=>{});}isAdmin=['admin','owner'].includes(profile.role);$('#name').textContent=profile.displayName||u.displayName||'Member';$('#email').textContent=u.email||'';$('#profileName').textContent=profile.displayName||u.displayName||'Member';$('#profileEmail').textContent=u.email||'';$('#overviewBalance').textContent=rupiah(profile.balance||0);$('#avatar').src=u.photoURL||'https://www.gravatar.com/avatar/?d=mp';$('#balance').textContent=rupiah(profile.balance||0);$('#role').textContent=profile.role||'customer';$('#adminTab').hidden=!isAdmin;$('#logout').addEventListener('click',logoutUser);const ss=await getDoc(doc(db,'settings','store'));if(ss.exists()){settings=ss.data();$('#settingName').value=settings.storeName||'JEAN STORE';$('#settingWhatsapp').value=settings.adminWhatsApp||'';$('#settingPayment').value=settings.paymentInfo||'';$('#settingNotice').value=settings.notice||'';$('#settingPayAdmin').checked=settings.payAdminEnabled!==false;$('#settingPayBalance').checked=settings.payBalanceEnabled!==false;$('#settingNokosEnabled').checked=settings.nokosEnabled!==false;$('#settingNokosPercent').value=settings.nokosMarkupPercent??'';$('#settingNokosFlat').value=settings.nokosMarkupFlat??'';}$('#storeNotice').textContent=settings.notice||'Pesanan diproses secara manual oleh admin.';$('#paymentInfo').textContent=settings.paymentInfo||'Instruksi pembayaran belum diatur admin.';const tab=location.hash.slice(1);showTab(['orders','topup','affiliate','profile','admin'].includes(tab)?tab:'overview');}
observeAuth(u=>{if(u)init(u).catch(e=>toast('Gagal memuat akun: '+e.message));});
async function loadOrders(){const box=$('#ordersList');box.innerHTML='Memuat pesanan...';try{let qy=isAdmin?query(collection(db,'orders'),orderBy('createdAt','desc'),limit(100)):query(collection(db,'orders'),where('userId','==',user.uid),limit(50));let s=await getDocs(qy);let arr=s.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));box.innerHTML=arr.length?arr.map(o=>`<article class="data-card"><div><b>${esc(o.productName)}</b><small>${esc(o.id)} · ${o.quantity} unit · ${esc(o.userName||'')}</small></div><div class="data-right"><b>${rupiah(o.total)}</b><span class="status-pill ${esc(o.status)}">${esc(o.status)}</span>${isAdmin?`<select data-order="${o.id}" class="mini-select"><option value="pending" ${o.status==='pending'?'selected':''}>Pending</option><option value="processing" ${o.status==='processing'?'selected':''}>Diproses</option><option value="completed" ${o.status==='completed'?'selected':''}>Selesai</option><option value="cancelled" ${o.status==='cancelled'?'selected':''}>Dibatalkan</option></select>`:''}${o.status==='completed'&&!isAdmin?`<button class="mini-btn" data-review-order="${o.id}">Beri ulasan</button>`:''}${settings.adminWhatsApp?`<a class="mini-btn" target="_blank" rel="noopener" href="https://wa.me/${String(settings.adminWhatsApp).replace(/[^0-9]/g,'')}?text=${encodeURIComponent('Halo admin, saya ingin menanyakan pesanan '+o.id+' ('+o.productName+').')}">Chat admin</a>`:''}</div></article>`).join(''):'<div class="empty-state">Belum ada pesanan.</div>';box.querySelectorAll('[data-order]').forEach(s=>s.addEventListener('change',async()=>{await updateDoc(doc(db,'orders',s.dataset.order),{status:s.value,updatedAt:serverTimestamp()});toast('Status pesanan diperbarui.');}));box.querySelectorAll('[data-review-order]').forEach(b=>b.addEventListener('click',async()=>{const rating=Number(prompt('Beri bintang 1 sampai 5:','5'));if(!Number.isInteger(rating)||rating<1||rating>5)return;const comment=prompt('Tulis ulasan (opsional):','')||'';try{await api('save-review',{orderId:b.dataset.reviewOrder,rating,comment});toast('Terima kasih atas ulasanmu!');b.remove();}catch(e){toast('Gagal mengirim ulasan: '+e.message)}}));}catch(e){box.innerHTML=`<div class="empty-state">Gagal memuat pesanan: ${esc(e.message)}</div>`}}
$('#orderRefresh').addEventListener('click',loadOrders);
function selectedTopupChoice(){return document.querySelector('input[name="topupChoice"]:checked')?.value||'manual';}
function updateTopupChoice(){
 const choice=selectedTopupChoice();
 $('#manualQrisPanel').hidden=choice!=='manual';
 $('#fastQrisPanel').hidden=choice!=='fast';
 document.querySelectorAll('.topup-method-card').forEach(card=>card.classList.toggle('selected',card.querySelector('input')?.checked));
}
document.querySelectorAll('input[name="topupChoice"]').forEach(x=>x.addEventListener('change',updateTopupChoice));
$('#submitManualTopup').addEventListener('click',async()=>{
 const amount=Number($('#topupAmount').value),reference=$('#topupReference').value.trim(),file=$('#topupProof').files?.[0];
 if(!Number.isSafeInteger(amount)||amount<5000){toast('Minimal isi saldo Rp5.000.');return;}
 if(!reference){toast('Isi nama pengirim atau catatan pembayaran.');return;}
 if(!file){toast('Unggah foto bukti pembayaran terlebih dahulu.');return;}
 if(!file.type.startsWith('image/')){toast('Bukti pembayaran harus berupa gambar.');return;}
 if(file.size>8*1024*1024){toast('Ukuran foto maksimal 8 MB.');return;}
 const btn=$('#submitManualTopup');btn.disabled=true;btn.textContent='Mengunggah bukti...';
 try{
  const fd=new FormData();fd.append('file',file);fd.append('upload_preset','jean-products');fd.append('folder','jean-store/topup-proofs');
  const upload=await fetch('https://api.cloudinary.com/v1_1/dnvc6bf8/image/upload',{method:'POST',body:fd});
  const up=await upload.json();if(!upload.ok||!up.secure_url)throw new Error(up.error?.message||'Gagal mengunggah bukti pembayaran.');
  await api('create-manual-topup',{amount,reference,method:'QRIS Manual',proofUrl:up.secure_url});
  $('#topupReference').value='';$('#topupProof').value='';toast('Bukti terkirim. Tunggu verifikasi admin.');await loadTopups();
 }catch(err){toast('Gagal: '+err.message);}
 finally{btn.disabled=false;btn.textContent='Kirim bukti pembayaran';}
});
$('#createFastInvoice').addEventListener('click',async()=>{
 const amount=Number($('#topupAmount').value);
 if(!Number.isSafeInteger(amount)||amount<5000){toast('Minimal isi saldo Rp5.000.');return;}
 const btn=$('#createFastInvoice'),out=$('#fastInvoiceResult');btn.disabled=true;btn.textContent='Membuat invoice...';
 try{
  const inv=await api('create-charape-invoice',{amount});
  out.innerHTML=`<div class="gateway-invoice"><div class="gateway-invoice-head"><b>Scan QRIS untuk membayar</b><span>Menunggu pembayaran</span></div><img src="${esc(inv.qrisImage)}" alt="QRIS invoice"><div class="gateway-invoice-total">${rupiah(inv.total)}</div><div class="gateway-invoice-id">Invoice: ${esc(inv.invoiceId)}</div><div class="fast-invoice-actions"><button class="button button-primary" type="button" data-check-invoice="${esc(inv.invoiceId)}">Saya sudah bayar · Periksa status</button>${inv.paymentLink?`<a href="${esc(inv.paymentLink)}" target="_blank" rel="noopener">Buka halaman pembayaran</a>`:''}</div></div>`;
  out.querySelector('[data-check-invoice]').addEventListener('click',async e=>{
   const b=e.currentTarget;b.disabled=true;b.textContent='Memeriksa pembayaran...';
   try{const result=await api('check-charape-invoice',{invoiceId:inv.invoiceId});toast(result.paid?'Pembayaran terverifikasi. Saldo berhasil ditambahkan.':'Pembayaran belum terdeteksi. Coba periksa lagi.');await loadTopups();await refreshBalance();}
   catch(err){toast('Gagal memeriksa: '+err.message);}
   finally{b.disabled=false;b.textContent='Saya sudah bayar · Periksa status';}
  });
  await loadTopups();
 }catch(err){toast('Gagal membuat QRIS: '+err.message);}
 finally{btn.disabled=false;btn.textContent='Buat QRIS Cepat';}
});
$('#topupRefresh')?.addEventListener('click',loadTopups);
async function refreshBalance(){try{const s=await getDoc(doc(db,'profiles',user.uid));if(s.exists()){profile=s.data();$('#balance').textContent=rupiah(profile.balance||0);$('#overviewBalance').textContent=rupiah(profile.balance||0);}}catch(e){}}
async function loadTopups(){let b=$('#topupsList');b.innerHTML='Memuat...';try{let s=await getDocs(query(collection(db,'topups'),where('userId','==',user.uid),limit(30)));let a=s.docs.map(d=>({id:d.id,...d.data()})).sort((x,y)=>(y.createdAt?.seconds||0)-(x.createdAt?.seconds||0));b.innerHTML=a.length?a.map(t=>`<article class="data-card"><div><b>${rupiah(t.amount)}</b><small>${esc(t.method)} · ${esc(t.reference||t.invoiceId||'-')}</small>${t.proofUrl?`<a class="topup-proof-link" href="${esc(t.proofUrl)}" target="_blank" rel="noopener">Lihat bukti pembayaran</a>`:''}</div><span class="status-pill ${esc(t.status)}">${esc(t.status)}</span></article>`).join(''):'<div class="empty-state">Belum ada permintaan isi saldo.</div>'}catch(e){b.textContent='Gagal memuat riwayat: '+e.message}}
async function loadAdmin(){await Promise.all([loadProductsAdmin(),loadTopupsAdmin(),loadResellerAdmin(),loadOrders(),loadVouchers()]);}
async function loadVouchers(){const b=$('#adminVouchers');if(!b)return;try{const s=await getDocs(query(collection(db,'vouchers'),limit(100)));const a=s.docs.map(d=>({id:d.id,...d.data()}));b.innerHTML=a.map(v=>`<article class="data-card"><div><b>${esc(v.code)}</b><small>${v.type==='percent'?v.value+'%':'Rp'+Number(v.value).toLocaleString('id-ID')} · dipakai ${v.usedCount||0}${v.usageLimit?' / '+v.usageLimit:''}</small></div><span class="status-pill">${v.active?'Aktif':'Nonaktif'}</span></article>`).join('')||'<div class="empty-state">Belum ada voucher.</div>';}catch(e){b.textContent='Gagal memuat voucher: '+e.message}}
$('#randomVoucher')?.addEventListener('click',()=>$('#voucherCodeInput').value='JEAN'+Math.random().toString(36).slice(2,8).toUpperCase());
$('#voucherForm')?.addEventListener('submit',async e=>{e.preventDefault();try{let code=$('#voucherCodeInput').value.trim();if(!code){code='JEAN'+Math.random().toString(36).slice(2,8).toUpperCase();}await api('manage-voucher',{code,type:$('#voucherType').value,value:Number($('#voucherValue').value),minPurchase:Number($('#voucherMin').value||0),maxDiscount:Number($('#voucherMax').value||0),usageLimit:Number($('#voucherLimit').value||0),expiresAt:$('#voucherExpiry').value||null,active:true});$('#voucherCodeInput').value='';toast('Voucher '+code+' berhasil dibuat.');loadVouchers();}catch(err){toast('Gagal membuat voucher: '+err.message)}});
async function loadProductsAdmin(){const b=$('#adminProducts');try{let s=await getDocs(query(collection(db,'products'),limit(100)));let a=s.docs.map(d=>({id:d.id,...d.data()}));b.innerHTML=a.map(p=>`<article class="data-card"><div><b>${esc(p.name)}</b><small>${Number(p.price)===0?'Harga bebas':rupiah(p.price)} · stok ${p.stock} · ${p.active?'Aktif':'Nonaktif'}</small></div><div class="data-right"><button class="mini-btn" data-edit-product="${p.id}">Edit</button><button class="mini-btn danger" data-delete-product="${p.id}">Hapus</button></div></article>`).join('')||'<div class="empty-state">Belum ada produk. Tambahkan produk pertama.</div>';b.querySelectorAll('[data-edit-product]').forEach(x=>x.onclick=()=>editProduct(a.find(p=>p.id===x.dataset.editProduct)));b.querySelectorAll('[data-delete-product]').forEach(x=>x.onclick=async()=>{if(confirm('Hapus produk ini?')){await deleteDoc(doc(db,'products',x.dataset.deleteProduct));loadProductsAdmin();toast('Produk dihapus.')}})}catch(e){b.textContent='Gagal: '+e.message}}

function setProductCategory(value = 'Nokos') {
  const allowed = ['Nokos', 'Top Up Game', 'Aplikasi Premium', 'Lainnya'];

  if (!allowed.includes(value)) value = 'Lainnya';

  $('#productCategory').value = value;

  document.querySelectorAll('.category-option').forEach(btn => {
    const active = btn.dataset.category === value;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
}

document.querySelectorAll('.category-option').forEach(btn => {
  btn.addEventListener('click', () => {
    setProductCategory(btn.dataset.category);
  });
});

// ---- Upload foto produk (Cloudinary) ----
const CLD_URL = 'https://api.cloudinary.com/v1_1/dnvc6bf8/image/upload';
const CLD_PRESET = 'jean-products';
const CLD_SAFE_BYTES = 9.5 * 1024 * 1024; // batas aman akun gratis Cloudinary = 10 MB

async function shrinkImage(file) {
  // Baca isi file ke memori dulu. File dari galeri/cloud HP kadang tidak bisa dibaca
  // saat upload (fetch langsung gagal "network error"), jadi kita salin dulu.
  let buf;
  try { buf = await file.arrayBuffer(); }
  catch (e) { throw Error('File foto tidak bisa dibaca browser (kemungkinan belum terunduh penuh / file cloud). Simpan ulang foto ke memori HP atau screenshot, lalu pilih lagi.'); }
  if (!buf.byteLength) throw Error('File foto kosong (0 KB). Pilih foto lain.');
  const safe = new File([buf], file.name, { type: file.type || 'image/jpeg' });

  let bmp;
  try { bmp = await createImageBitmap(safe); }
  catch (e) { throw Error('Foto rusak / bukan gambar valid. Buka di galeri, simpan ulang atau screenshot, lalu pilih lagi.'); }

  if (safe.size <= CLD_SAFE_BYTES) return safe;
  const maxSide = 2400;
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  for (const q of [0.88, 0.8, 0.7, 0.6]) {
    const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', q));
    if (blob && blob.size <= CLD_SAFE_BYTES) {
      return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
    }
  }
  throw Error('Foto terlalu besar bahkan setelah dikompres. Pakai foto yang lebih kecil.');
}

async function uploadProductImage(file) {
  const fd = new FormData();
  fd.append('file', file);
  fd.append('upload_preset', CLD_PRESET);
  let res;
  try {
    res = await fetch(CLD_URL, { method: 'POST', body: fd });
  } catch (e) {
    throw Error('Koneksi ke Cloudinary gagal (jaringan/AdBlock/VPN memblokir api.cloudinary.com).');
  }
  const out = await res.json().catch(() => ({}));
  if (!res.ok || !out.secure_url) {
    throw Error('Cloudinary menolak: ' + (out.error?.message || ('HTTP ' + res.status)));
  }
  return out;
}

function editProduct(p) {
  editingProduct = p || null;

  $('#productId').value = p?.id || '';
  $('#productName').value = p?.name || '';
setProductCategory(p?.category || 'Nokos');
  $('#productPrice').value = p?.price ?? '';
  $('#productStock').value = p?.stock ?? 0;
  $('#productDescription').value = p?.description || '';
  $('#productIcon').value = p?.icon || '✦';
  $('#productActive').checked = p?.active ?? true;

  $('#productImage').value = '';
  pickedImage = null;

  $('#productImagePreview').hidden = !p?.imageUrl;
  if (p?.imageUrl) {
    $('#productImagePreviewImg').src = p.imageUrl;
  }

  $('#productFormTitle').textContent = p ? 'Edit Produk' : 'Tambah Produk';
  $('#productForm').scrollIntoView({ behavior: 'smooth' });
}

$('#addProduct').onclick = () => editProduct(null);

// Gambar hasil decode <img> preview -> WebP lewat canvas.
// Cara ini tidak perlu membaca ulang File dari galeri (yang sering gagal di Android).
var pickedImage = null;
var pickedReady = Promise.resolve();

async function imgToFile(img, name) {
  const w0 = img.naturalWidth, h0 = img.naturalHeight;
  if (!w0 || !h0) throw Error('gambar kosong');
  const scale = Math.min(1, 2400 / Math.max(w0, h0));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w0 * scale);
  canvas.height = Math.round(h0 * scale);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  for (const q of [0.9, 0.8, 0.7, 0.6]) {
    const blob = await new Promise(r => canvas.toBlob(r, 'image/webp', q));
    if (blob && blob.size <= CLD_SAFE_BYTES) {
      return new File([blob], name.replace(/\.\w+$/, '') + '.webp', { type: 'image/webp' });
    }
  }
  throw Error('gagal kompres');
}

$('#productImage').addEventListener('change', () => {
  const file = $('#productImage').files[0];
  if (!file) return;

  if (file.size > 30 * 1024 * 1024) {
    toast('Foto maksimal 30 MB.');
    $('#productImage').value = '';
    return;
  }

  if (!['image/jpeg','image/png','image/webp'].includes(file.type)) {
    toast('Format foto harus JPG, PNG, atau WebP.');
    $('#productImage').value = '';
    return;
  }

  pickedImage = null;
  const pv = $('#productImagePreviewImg');
  pickedReady = new Promise(resolve => {
    pv.onload = async () => {
      try { pickedImage = await imgToFile(pv, file.name); } catch (e) { pickedImage = null; }
      resolve();
    };
    pv.onerror = () => {
      toast('Foto ini tidak bisa dibuka browser (rusak/belum terunduh). Pilih foto lain atau simpan ulang dulu.', 8000);
      resolve();
    };
  });
  pv.src = URL.createObjectURL(file);
  $('#productImagePreview').hidden = false;
});

$('#productForm').addEventListener('submit', async e => {
  e.preventDefault();

  const id = $('#productId').value;
  const file = $('#productImage').files[0];

  const data = {
    name: $('#productName').value.trim(),
    category: $('#productCategory').value.trim(),
    price: Number($('#productPrice').value),
    stock: Number($('#productStock').value),
    description: $('#productDescription').value.trim(),
    icon: $('#productIcon').value.trim() || '✦',
    active: $('#productActive').checked,
    imageUrl: editingProduct?.imageUrl || '',
    imagePublicId: editingProduct?.imagePublicId || '',
    updatedAt: serverTimestamp()
  };

  const submitBtn = e.target.querySelector('[type=submit]');
  submitBtn.disabled = true;
  try {
    if (!data.name || data.price < 0 || data.stock < 0) {
      throw Error('Data produk tidak valid.');
    }

    if (file) {
      if (file.size > 30 * 1024 * 1024) throw Error('Foto maksimal 30 MB.');
      if (!['image/jpeg','image/png','image/webp'].includes(file.type)) {
        throw Error('Format foto tidak didukung.');
      }

      toast('Sedang menyiapkan & mengunggah foto...');
      await pickedReady;
      const ready = pickedImage || await shrinkImage(file);
      let result;
      try { result = await uploadProductImage(ready); }
      catch (upErr) { throw Error('[UPLOAD FOTO] ' + upErr.message); }
      data.imageUrl = result.secure_url;
      data.imagePublicId = result.public_id;
    }

    try {
      if (id) {
        await updateDoc(doc(db, 'products', id), data);
      } else {
        await addDoc(collection(db, 'products'), {
          ...data,
          sortOrder: Date.now(),
          createdAt: serverTimestamp()
        });
      }
    } catch (dbErr) {
      throw Error('[SIMPAN KE FIRESTORE] ' + dbErr.message + (data.imageUrl ? ' (foto sudah terupload: ' + data.imageUrl + ')' : ''));
    }

    e.target.reset();
    setProductCategory('Nokos');
    pickedImage = null;
    $('#productId').value = '';
    $('#productImagePreview').hidden = true;
    editingProduct = null;

    toast('Produk dan foto berhasil disimpan!');
    loadProductsAdmin();

  } catch (err) {
    console.error(err);
    const info = file ? ' | file: ' + file.name + ', tipe=' + (file.type || 'kosong') + ', ' + Math.round(file.size / 1024) + ' KB' : '';
    toast('Gagal menyimpan: ' + err.message + info, 20000);
  } finally {
    submitBtn.disabled = false;
  }
});

async function loadResellerAdmin(){const b=$('#adminResellers');try{const s=await getDocs(query(collection(db,'reseller_requests'),where('status','==','pending'),limit(100)));const a=s.docs.map(d=>({id:d.id,...d.data()}));b.innerHTML=a.map(r=>`<article class="data-card"><div><b>${esc(r.userName)}</b><small>${esc(r.email)} · ${esc(r.note||'Tanpa catatan')}</small></div><div class="data-right"><button class="mini-btn" data-reseller-ok="${r.id}">Setujui</button><button class="mini-btn danger" data-reseller-no="${r.id}">Tolak</button></div></article>`).join('')||'<div class="empty-state">Tidak ada pengajuan reseller.</div>';b.querySelectorAll('[data-reseller-ok]').forEach(x=>x.onclick=()=>resolveReseller(x.dataset.resellerOk,true,a.find(r=>r.id===x.dataset.resellerOk)));b.querySelectorAll('[data-reseller-no]').forEach(x=>x.onclick=()=>resolveReseller(x.dataset.resellerNo,false,a.find(r=>r.id===x.dataset.resellerNo)));}catch(e){b.textContent='Gagal: '+e.message}}
async function resolveReseller(id,ok,r){if(!confirm(ok?'Setujui pengajuan reseller?':'Tolak pengajuan reseller?'))return;try{await updateDoc(doc(db,'reseller_requests',id),{status:ok?'approved':'rejected',reviewedAt:serverTimestamp(),reviewedBy:user.uid});await updateDoc(doc(db,'profiles',r.userId),{resellerApproved:ok,resellerPending:false,updatedAt:serverTimestamp()});toast('Pengajuan reseller diproses.');loadResellerAdmin()}catch(e){toast('Gagal: '+e.message)}}
async function loadTopupsAdmin(){let b=$('#adminTopups');try{let s=await getDocs(query(collection(db,'topups'),where('status','==','pending'),limit(100)));let a=s.docs.map(d=>({id:d.id,...d.data()}));b.innerHTML=a.map(t=>`<article class="data-card"><div><b>${rupiah(t.amount)} · ${esc(t.userName)}</b><small>${esc(t.method)} · ${esc(t.reference||t.invoiceId||'-')}</small>${t.proofUrl?`<a class="topup-proof-link" href="${esc(t.proofUrl)}" target="_blank" rel="noopener">Lihat bukti pembayaran</a>`:''}${t.invoiceId?`<small>Invoice: ${esc(t.invoiceId)}</small>`:''}</div><div class="data-right"><button class="mini-btn" data-approve="${t.id}">Setujui</button><button class="mini-btn danger" data-reject="${t.id}">Tolak</button></div></article>`).join('')||'<div class="empty-state">Tidak ada top up menunggu.</div>';b.querySelectorAll('[data-approve]').forEach(x=>x.onclick=()=>resolveTopup(x.dataset.approve,true,a.find(t=>t.id===x.dataset.approve)));b.querySelectorAll('[data-reject]').forEach(x=>x.onclick=()=>resolveTopup(x.dataset.reject,false,a.find(t=>t.id===x.dataset.reject)));}catch(e){b.textContent='Gagal: '+e.message}}
async function resolveTopup(id,ok,t){if(!confirm(ok?'Setujui isi saldo dan tambahkan ke saldo member?':'Tolak permintaan isi saldo?'))return;try{await api('review-topup',{topupId:id,decision:ok?'approve':'reject'});toast('Permintaan diproses.');loadTopupsAdmin();}catch(e){toast('Gagal memproses: '+e.message)}}
$('#storeSettingsForm').addEventListener('submit',async e=>{e.preventDefault();try{await setDoc(doc(db,'settings','store'),{storeName:$('#settingName').value.trim(),adminWhatsApp:$('#settingWhatsapp').value.trim(),paymentInfo:$('#settingPayment').value.trim(),notice:$('#settingNotice').value.trim(),payAdminEnabled:$('#settingPayAdmin').checked,payBalanceEnabled:$('#settingPayBalance').checked,nokosEnabled:$('#settingNokosEnabled').checked,nokosMarkupPercent:Math.max(0,Number($('#settingNokosPercent').value)||0),nokosMarkupFlat:Math.max(0,Math.floor(Number($('#settingNokosFlat').value)||0)),updatedAt:serverTimestamp()},{merge:true});toast('Pengaturan toko disimpan.')}catch(err){toast(err.message)}});
const referralLink=new URL('./index.html?ref='+encodeURIComponent(profile?.referralCode||''),location.href).href;$('#affiliateCode').textContent=referralLink;$('#resellerState').textContent='Program reseller sedang ditutup sementara. Fitur ini hanya informasi dan belum dapat digunakan.';$('#resellerApply').disabled=true;$('#resellerApply').textContent='Ditutup sementara';$('#resellerNote').disabled=true;$('#copyAffiliate').onclick=async()=>{await navigator.clipboard.writeText(new URL('./index.html?ref='+encodeURIComponent(profile.referralCode||''),location.href).href);toast('Kode afiliasi disalin.');};
