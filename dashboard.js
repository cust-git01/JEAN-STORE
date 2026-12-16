import {auth,db} from './firebase-config.js';
import {observeAuth,getUserProfile,logoutUser} from './auth.js';
import {collection,doc,getDocs,getDoc,addDoc,setDoc,updateDoc,deleteDoc,query,where,orderBy,serverTimestamp,limit,runTransaction} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';
const $=s=>document.querySelector(s), rupiah=n=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(Number(n||0));
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let user,profile,isAdmin=false,settings={},editingProduct=null;
function toast(t){const x=$('#toast');x.textContent=t;x.classList.add('show');setTimeout(()=>x.classList.remove('show'),3200)}
function showTab(id){document.querySelectorAll('[data-panel]').forEach(x=>x.hidden=x.dataset.panel!==id);document.querySelectorAll('[data-tab]').forEach(x=>x.classList.toggle('active',x.dataset.tab===id));history.replaceState(null,'','#'+id);if(id==='orders')loadOrders();if(id==='topup')loadTopups();if(id==='admin'&&isAdmin)loadAdmin();}
document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>showTab(b.dataset.tab)));document.querySelectorAll('[data-jump]').forEach(b=>b.addEventListener('click',()=>showTab(b.dataset.jump)));
async function init(u){user=u;if(!u){location.replace('./login.html');return;}profile=await getUserProfile(u)||{};if(!profile.referralCode){profile.referralCode='JEAN-'+u.uid.slice(0,7).toUpperCase();await updateDoc(doc(db,'profiles',u.uid),{referralCode:profile.referralCode}).catch(()=>{});}isAdmin=['admin','owner'].includes(profile.role);$('#name').textContent=profile.displayName||u.displayName||'Member';$('#email').textContent=u.email||'';$('#profileName').textContent=profile.displayName||u.displayName||'Member';$('#profileEmail').textContent=u.email||'';$('#overviewBalance').textContent=rupiah(profile.balance||0);$('#avatar').src=u.photoURL||'https://www.gravatar.com/avatar/?d=mp';$('#balance').textContent=rupiah(profile.balance||0);$('#role').textContent=profile.role||'customer';$('#adminTab').hidden=!isAdmin;$('#logout').addEventListener('click',logoutUser);const ss=await getDoc(doc(db,'settings','store'));if(ss.exists()){settings=ss.data();$('#settingName').value=settings.storeName||'JEAN STORE';$('#settingWhatsapp').value=settings.adminWhatsApp||'';$('#settingPayment').value=settings.paymentInfo||'';$('#settingNotice').value=settings.notice||'';}$('#storeNotice').textContent=settings.notice||'Pesanan diproses secara manual oleh admin.';$('#paymentInfo').textContent=settings.paymentInfo||'Instruksi pembayaran belum diatur admin.';const tab=location.hash.slice(1);showTab(['orders','topup','affiliate','profile','admin'].includes(tab)?tab:'overview');}
observeAuth(u=>{if(u)init(u).catch(e=>toast('Gagal memuat akun: '+e.message));});
async function loadOrders(){const box=$('#ordersList');box.innerHTML='Memuat pesanan...';try{let qy=isAdmin?query(collection(db,'orders'),orderBy('createdAt','desc'),limit(100)):query(collection(db,'orders'),where('userId','==',user.uid),limit(50));let s=await getDocs(qy);let arr=s.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(b.createdAt?.seconds||0)-(a.createdAt?.seconds||0));box.innerHTML=arr.length?arr.map(o=>`<article class="data-card"><div><b>${esc(o.productName)}</b><small>${esc(o.id)} · ${o.quantity} unit · ${esc(o.userName||'')}</small></div><div class="data-right"><b>${rupiah(o.total)}</b><span class="status-pill ${esc(o.status)}">${esc(o.status)}</span>${isAdmin?`<select data-order="${o.id}" class="mini-select"><option value="pending" ${o.status==='pending'?'selected':''}>Pending</option><option value="processing" ${o.status==='processing'?'selected':''}>Diproses</option><option value="completed" ${o.status==='completed'?'selected':''}>Selesai</option><option value="cancelled" ${o.status==='cancelled'?'selected':''}>Dibatalkan</option></select>`:''}${settings.adminWhatsApp?`<a class="mini-btn" target="_blank" rel="noopener" href="https://wa.me/${String(settings.adminWhatsApp).replace(/[^0-9]/g,'')}?text=${encodeURIComponent('Halo admin, saya ingin menanyakan pesanan '+o.id+' ('+o.productName+').')}">Chat admin</a>`:''}</div></article>`).join(''):'<div class="empty-state">Belum ada pesanan.</div>';box.querySelectorAll('[data-order]').forEach(s=>s.addEventListener('change',async()=>{await updateDoc(doc(db,'orders',s.dataset.order),{status:s.value,updatedAt:serverTimestamp()});toast('Status pesanan diperbarui.');}));}catch(e){box.innerHTML=`<div class="empty-state">Gagal memuat pesanan: ${esc(e.message)}</div>`}}
$('#orderRefresh').addEventListener('click',loadOrders);
$('#topupForm').addEventListener('submit',async e=>{
 e.preventDefault();
 const amount=Number($('#topupAmount').value);
 const method=document.querySelector('input[name="topupMethod"]:checked')?.value||'manual';
 if(!Number.isSafeInteger(amount)||amount<5000){toast('Minimal isi saldo Rp5.000.');return;}
 if(method!=='manual')return;
 const reference=$('#topupReference').value.trim();
 if(!reference){toast('Isi nama pengirim atau referensi pembayaran.');return;}
 const btn=$('#manualTopupSubmit');btn.disabled=true;btn.textContent='Mengirim permintaan...';
 try{
  const token=await user.getIdToken();
  const res=await fetch('/.netlify/functions/create-manual-topup',{method:'POST',headers:{'Content-Type':'application/json','Authorization':`Bearer ${token}`},body:JSON.stringify({amount,reference})});
  const data=await res.json();if(!res.ok||!data.success)throw Error(data.message||'Gagal mengirim permintaan.');
  e.target.reset();document.querySelector('input[name="topupMethod"][value="manual"]').checked=true;toggleTopupMethod();
  toast('Permintaan QRIS Manual terkirim. Tunggu verifikasi admin.');loadTopups();
 }catch(err){toast('Gagal: '+err.message);}
 finally{btn.disabled=false;btn.textContent='Kirim permintaan top-up';}
});
function toggleTopupMethod(){
 const method=document.querySelector('input[name="topupMethod"]:checked')?.value||'manual';
 $('#manualTopupFields').hidden=method!=='manual';
 $('#gatewayTopupFields').hidden=method!=='gateway';
 document.querySelectorAll('.topup-method-card').forEach(c=>c.classList.toggle('selected',c.querySelector('input').checked));
}
document.querySelectorAll('input[name="topupMethod"]').forEach(r=>r.addEventListener('change',toggleTopupMethod));
toggleTopupMethod();
let activeGatewayInvoice=null;
$('#createGatewayInvoice').addEventListener('click',async()=>{
 const amount=Number($('#topupAmount').value);
 if(!Number.isSafeInteger(amount)||amount<5000){toast('Minimal isi saldo Rp5.000.');return;}
 const btn=$('#createGatewayInvoice');btn.disabled=true;btn.textContent='Membuat invoice...';
 try{
  const token=await user.getIdToken();
  const res=await fetch('/.netlify/functions/create-charape-invoice',{method:'POST',headers:{'Content-Type':'application/json','Authorization':`Bearer ${token}`},body:JSON.stringify({amount})});
  const data=await res.json();if(!res.ok||!data.success)throw Error(data.message||'Gagal membuat invoice.');
  activeGatewayInvoice=data.invoiceId;
  $('#gatewayQrImage').src=data.qrisImage;
  $('#gatewayInvoiceAmount').textContent=rupiah(data.total||data.amount);
  $('#gatewayInvoiceId').textContent='Invoice: '+data.invoiceId;
  $('#gatewayInvoiceStatus').textContent='Menunggu pembayaran';
  $('#gatewayStatusMessage').textContent='Scan QRIS. Jangan tutup halaman sebelum pembayaran selesai.';
  $('#gatewayInvoiceBox').hidden=false;
 }catch(err){toast(err.message);}
 finally{btn.disabled=false;btn.textContent='Buat QRIS Cepat';}
});
$('#checkGatewayPayment').addEventListener('click',async()=>{
 if(!activeGatewayInvoice)return;
 const btn=$('#checkGatewayPayment');btn.disabled=true;btn.textContent='Memeriksa...';
 try{
  const token=await user.getIdToken();
  const res=await fetch('/.netlify/functions/check-charape-invoice',{method:'POST',headers:{'Content-Type':'application/json','Authorization':`Bearer ${token}`},body:JSON.stringify({invoiceId:activeGatewayInvoice})});
  const data=await res.json();if(!res.ok||!data.success)throw Error(data.message||'Belum dapat memeriksa pembayaran.');
  if(data.paid){$('#gatewayInvoiceStatus').textContent='Pembayaran berhasil';$('#gatewayStatusMessage').textContent='Saldo berhasil ditambahkan ke akun Anda.';toast('Pembayaran terverifikasi. Saldo sudah masuk.');loadTopups();}
  else{$('#gatewayInvoiceStatus').textContent='Menunggu pembayaran';$('#gatewayStatusMessage').textContent='Pembayaran belum terdeteksi. Coba periksa lagi beberapa saat.';toast('Pembayaran belum terdeteksi.');}
 }catch(err){toast(err.message);}
 finally{btn.disabled=false;btn.textContent='Saya sudah membayar · Periksa status';}
});
async function loadTopups(){let b=$('#topupsList');b.innerHTML='Memuat...';try{let s=await getDocs(query(collection(db,'topups'),where('userId','==',user.uid),limit(30)));let a=s.docs.map(d=>({id:d.id,...d.data()})).sort((x,y)=>(y.createdAt?.seconds||0)-(x.createdAt?.seconds||0));b.innerHTML=a.length?a.map(t=>`<article class="data-card"><div><b>${rupiah(t.amount)}</b><small>${esc(t.method)} · ${esc(t.reference||'-')}</small></div><span class="status-pill ${esc(t.status)}">${esc(t.status)}</span></article>`).join(''):'<div class="empty-state">Belum ada permintaan isi saldo.</div>'}catch(e){b.textContent=e.message}}
async function loadAdmin(){await Promise.all([loadProductsAdmin(),loadTopupsAdmin(),loadResellerAdmin(),loadOrders()]);}
async function loadProductsAdmin(){const b=$('#adminProducts');try{let s=await getDocs(query(collection(db,'products'),limit(100)));let a=s.docs.map(d=>({id:d.id,...d.data()}));b.innerHTML=a.map(p=>`<article class="data-card"><div><b>${esc(p.name)}</b><small>${rupiah(p.price)} · stok ${p.stock} · ${p.active?'Aktif':'Nonaktif'}</small></div><div class="data-right"><button class="mini-btn" data-edit-product="${p.id}">Edit</button><button class="mini-btn danger" data-delete-product="${p.id}">Hapus</button></div></article>`).join('')||'<div class="empty-state">Belum ada produk. Tambahkan produk pertama.</div>';b.querySelectorAll('[data-edit-product]').forEach(x=>x.onclick=()=>editProduct(a.find(p=>p.id===x.dataset.editProduct)));b.querySelectorAll('[data-delete-product]').forEach(x=>x.onclick=async()=>{if(confirm('Hapus produk ini?')){await deleteDoc(doc(db,'products',x.dataset.deleteProduct));loadProductsAdmin();toast('Produk dihapus.')}})}catch(e){b.textContent='Gagal: '+e.message}}

function setProductCategory(value = 'Nokos') {
  const allowed = ['Nokos', 'Top Up Game', 'Aplikasi Premium', 'Lainnya'];
  if (!allowed.includes(value)) value = 'Lainnya';

  $('#productCategory').value = value;

  document.querySelectorAll('[data-category]').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.category === value);
  });
}

document.querySelectorAll('[data-category]').forEach(btn => {
  btn.addEventListener('click', () => {
    setProductCategory(btn.dataset.category);
  });
});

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

  $('#productImagePreview').hidden = !p?.imageUrl;
  if (p?.imageUrl) {
    $('#productImagePreviewImg').src = p.imageUrl;
  }

  $('#productFormTitle').textContent = p ? 'Edit Produk' : 'Tambah Produk';
  $('#productForm').scrollIntoView({ behavior: 'smooth' });
}

$('#addProduct').onclick = () => editProduct(null);

$('#productImage').addEventListener('change', () => {
  const file = $('#productImage').files[0];
  if (!file) return;

  if (file.size > 5 * 1024 * 1024) {
    toast('Foto maksimal 5 MB.');
    $('#productImage').value = '';
    return;
  }

  if (!['image/jpeg','image/png','image/webp'].includes(file.type)) {
    toast('Format foto harus JPG, PNG, atau WebP.');
    $('#productImage').value = '';
    return;
  }

  $('#productImagePreviewImg').src = URL.createObjectURL(file);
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

  try {
    if (!data.name || data.price < 0 || data.stock < 0) {
      throw Error('Data produk tidak valid.');
    }

    if (file) {
      if (file.size > 5 * 1024 * 1024) throw Error('Foto maksimal 5 MB.');
      if (!['image/jpeg','image/png','image/webp'].includes(file.type)) {
        throw Error('Format foto tidak didukung.');
      }

      toast('Sedang mengunggah foto...');

      const formData = new FormData();
      formData.append('file', file);
      formData.append('upload_preset', 'jean-products');

      const response = await fetch(
        'https://api.cloudinary.com/v1_1/dnvc6bf8/image/upload',
        { method: 'POST', body: formData }
      );

      const result = await response.json();
      if (!response.ok) throw Error(result.error?.message || 'Upload gagal.');

      data.imageUrl = result.secure_url;
      data.imagePublicId = result.public_id;
    }

    if (id) {
      await updateDoc(doc(db, 'products', id), data);
    } else {
      await addDoc(collection(db, 'products'), {
        ...data,
        sortOrder: Date.now(),
        createdAt: serverTimestamp()
      });
    }

    e.target.reset();
    $('#productId').value = '';
    $('#productImagePreview').hidden = true;
    editingProduct = null;

    toast('Produk dan foto berhasil disimpan!');
    loadProductsAdmin();

  } catch (err) {
    toast('Gagal menyimpan: ' + err.message);
  }
});

async function loadResellerAdmin(){const b=$('#adminResellers');try{const s=await getDocs(query(collection(db,'reseller_requests'),where('status','==','pending'),limit(100)));const a=s.docs.map(d=>({id:d.id,...d.data()}));b.innerHTML=a.map(r=>`<article class="data-card"><div><b>${esc(r.userName)}</b><small>${esc(r.email)} · ${esc(r.note||'Tanpa catatan')}</small></div><div class="data-right"><button class="mini-btn" data-reseller-ok="${r.id}">Setujui</button><button class="mini-btn danger" data-reseller-no="${r.id}">Tolak</button></div></article>`).join('')||'<div class="empty-state">Tidak ada pengajuan reseller.</div>';b.querySelectorAll('[data-reseller-ok]').forEach(x=>x.onclick=()=>resolveReseller(x.dataset.resellerOk,true,a.find(r=>r.id===x.dataset.resellerOk)));b.querySelectorAll('[data-reseller-no]').forEach(x=>x.onclick=()=>resolveReseller(x.dataset.resellerNo,false,a.find(r=>r.id===x.dataset.resellerNo)));}catch(e){b.textContent='Gagal: '+e.message}}
async function resolveReseller(id,ok,r){if(!confirm(ok?'Setujui pengajuan reseller?':'Tolak pengajuan reseller?'))return;try{await updateDoc(doc(db,'reseller_requests',id),{status:ok?'approved':'rejected',reviewedAt:serverTimestamp(),reviewedBy:user.uid});await updateDoc(doc(db,'profiles',r.userId),{resellerApproved:ok,resellerPending:false,updatedAt:serverTimestamp()});toast('Pengajuan reseller diproses.');loadResellerAdmin()}catch(e){toast('Gagal: '+e.message)}}
async function loadTopupsAdmin(){let b=$('#adminTopups');try{let s=await getDocs(query(collection(db,'topups'),where('status','==','pending'),limit(100)));let a=s.docs.map(d=>({id:d.id,...d.data()}));b.innerHTML=a.map(t=>`<article class="data-card"><div><b>${rupiah(t.amount)} · ${esc(t.userName)}</b><small>${esc(t.method)} · ${esc(t.reference||'-')}</small></div><div class="data-right"><button class="mini-btn" data-approve="${t.id}">Setujui</button><button class="mini-btn danger" data-reject="${t.id}">Tolak</button></div></article>`).join('')||'<div class="empty-state">Tidak ada top up menunggu.</div>';b.querySelectorAll('[data-approve]').forEach(x=>x.onclick=()=>resolveTopup(x.dataset.approve,true,a.find(t=>t.id===x.dataset.approve)));b.querySelectorAll('[data-reject]').forEach(x=>x.onclick=()=>resolveTopup(x.dataset.reject,false,a.find(t=>t.id===x.dataset.reject)));}catch(e){b.textContent='Gagal: '+e.message}}
async function resolveTopup(id,ok,t){
 if(!confirm(ok?'Setujui isi saldo dan tambahkan ke saldo member?':'Tolak permintaan isi saldo?'))return;
 try{
  const token=await user.getIdToken();
  const res=await fetch('/.netlify/functions/review-topup',{method:'POST',headers:{'Content-Type':'application/json','Authorization':`Bearer ${token}`},body:JSON.stringify({topupId:id,decision:ok?'approve':'reject'})});
  const data=await res.json();if(!res.ok||!data.success)throw Error(data.message||'Gagal memproses top-up.');
  toast(data.message||'Permintaan diproses.');loadTopupsAdmin();loadTopups();
 }catch(e){toast('Gagal memproses: '+e.message);}
}
$('#storeSettingsForm').addEventListener('submit',async e=>{e.preventDefault();try{await setDoc(doc(db,'settings','store'),{storeName:$('#settingName').value.trim(),adminWhatsApp:$('#settingWhatsapp').value.trim(),paymentInfo:$('#settingPayment').value.trim(),notice:$('#settingNotice').value.trim(),updatedAt:serverTimestamp()},{merge:true});toast('Pengaturan toko disimpan.')}catch(err){toast(err.message)}});
$('#affiliateCode').textContent=profile?.referralCode||'...';$('#resellerState').textContent=profile?.resellerApproved?'Status: Reseller disetujui':(profile?.resellerPending?'Status: Pengajuan sedang ditinjau':'Belum menjadi reseller');$('#resellerApply').disabled=!!(profile?.resellerApproved||profile?.resellerPending);$('#resellerApply').onclick=async()=>{const note=$('#resellerNote').value.trim();try{await addDoc(collection(db,'reseller_requests'),{userId:user.uid,userName:profile.displayName||user.displayName||'Member',email:user.email||'',note,status:'pending',createdAt:serverTimestamp()});await updateDoc(doc(db,'profiles',user.uid),{resellerPending:true,updatedAt:serverTimestamp()});profile.resellerPending=true;$('#resellerState').textContent='Status: Pengajuan sedang ditinjau';$('#resellerApply').disabled=true;toast('Pengajuan reseller terkirim.');}catch(e){toast('Gagal mengirim: '+e.message)}};$('#copyAffiliate').onclick=async()=>{await navigator.clipboard.writeText(profile.referralCode||'');toast('Kode afiliasi disalin.');};
