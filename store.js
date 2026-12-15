import { db, auth } from './firebase-config.js';
import { collection, getDocs, query, where, orderBy, limit } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';
import { onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
const $ = s => document.querySelector(s);
const rupiah = n => new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(Number(n||0));
let products=[];

function card(p) {
  return `
    <article class="product-card">

      ${p.imageUrl ? `
        <div class="product-image-wrap">
          <img
            class="product-image"
            src="${esc(p.imageUrl)}"
            alt="${esc(p.name || 'Foto produk')}"
            loading="lazy">
        </div>
      ` : ''}

      <div class="product-top">
        <span class="product-symbol">${esc(p.icon || '✦')}</span>
        <span class="stock ${Number(p.stock)>0?'':'empty'}">
          ${Number(p.stock)>0?`${p.stock} tersedia`:'Stok habis'}
        </span>
      </div>

      <div class="product-copy">
        <span class="tag">${esc(p.category || 'Produk digital')}</span>
        <h3>${esc(p.name || 'Produk')}</h3>
        <p>${esc(p.description || 'Produk digital JEAN STORE')}</p>
      </div>

      <div class="product-bottom">
        <strong>${rupiah(p.price)}</strong>
        <button class="button button-primary buy-btn"
          data-buy="${p.id}"
          ${Number(p.stock)<=0?'disabled':''}>
          Beli sekarang
        </button>
      </div>
    </article>
  `;
}

function esc(v=''){return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
async function load(){const grid=$('#productGrid'); if(!grid)return;grid.innerHTML='<div class="empty-state">Memuat katalog...</div>';try{const snap=await getDocs(query(collection(db,'products'),where('active','==',true),limit(100)));products=snap.docs.map(d=>({id:d.id,...d.data()})).sort((a,b)=>(a.sortOrder||0)-(b.sortOrder||0));render();}catch(e){grid.innerHTML=`<div class="empty-state">Katalog belum dapat dimuat. Pastikan Firestore Rules sudah dipasang.<small>${esc(e.message)}</small></div>`}}
function render(){const grid=$('#productGrid');if(!grid)return;const term=($('#searchProduct')?.value||'').toLowerCase();const cat=$('#categoryFilter')?.value||'all';const list=products.filter(p=>(cat==='all'||(p.category||'').toLowerCase()===cat.toLowerCase())&&(`${p.name} ${p.description} ${p.category}`.toLowerCase().includes(term)));grid.innerHTML=list.length?list.map(card).join(''):'<div class="empty-state">Produk belum tersedia untuk pencarian ini.</div>';$('#catalogCount').textContent=products.length;grid.querySelectorAll('[data-buy]').forEach(b=>b.addEventListener('click',()=>buy(b.dataset.buy)));}
async function buy(id){const p=products.find(x=>x.id===id);if(!p)return;if(!auth.currentUser){location.href='./login.html?next=dashboard';return;}const qtyRaw=prompt(`Pesan ${p.name}\nHarga: ${rupiah(p.price)}\nJumlah yang ingin dibeli (1-${Math.min(50,Number(p.stock)||0)}):`,'1');if(qtyRaw===null)return;const qty=Number(qtyRaw);if(!Number.isInteger(qty)||qty<1||qty>50||qty>Number(p.stock)){alert('Jumlah tidak valid atau stok tidak cukup.');return;}const note=prompt('Catatan pesanan (opsional):','')||'';try{const {addDoc,serverTimestamp}=await import('https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js');const ref=await addDoc(collection(db,'orders'),{userId:auth.currentUser.uid,userName:auth.currentUser.displayName||'Customer',userEmail:auth.currentUser.email||'',productId:p.id,productName:p.name,unitPrice:Number(p.price),quantity:qty,total:Number(p.price)*qty,note,status:'pending',createdAt:serverTimestamp()});alert(`Pesanan berhasil dibuat!\nID: ${ref.id}\nTotal: ${rupiah(Number(p.price)*qty)}\nLanjutkan ke halaman Pesanan untuk instruksi admin.`);location.href='./dashboard.html#orders';}catch(e){alert('Pesanan gagal dibuat: '+e.message)}}
$('#searchProduct')?.addEventListener('input',render);$('#categoryFilter')?.addEventListener('change',render);$('#refreshCatalog')?.addEventListener('click',load);onAuthStateChanged(auth,u=>{const el=$('#navAccount');if(el)el.textContent=u?'Dashboard':'Masuk';if(el)el.href=u?'./dashboard.html':'./login.html'});load();
