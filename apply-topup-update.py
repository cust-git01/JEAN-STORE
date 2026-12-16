from pathlib import Path
import re, sys

root = Path.cwd()
html_path = root / "dashboard.html"
js_path = root / "dashboard.js"
if not html_path.exists() or not js_path.exists():
    print("ERROR: Jalankan script ini dari folder utama JEAN-STORE.")
    sys.exit(1)

html = html_path.read_text(encoding="utf-8")
js = js_path.read_text(encoding="utf-8")

new_html = """<section data-panel="topup" hidden>
<div class="section-head compact"><div><h2>Isi saldo</h2><p>Pilih cara pembayaran yang paling nyaman.</p></div></div>
<form id="topupForm" class="form-card topup-form">
<label>Nominal isi saldo<input id="topupAmount" type="number" min="5000" step="1000" required placeholder="Contoh: 10000"></label>
<div class="topup-method-title">Metode pembayaran</div>
<div class="topup-method-grid">
<label class="topup-method-card"><input type="radio" name="topupMethod" value="manual" checked><span class="topup-method-icon">▦</span><span class="topup-method-copy"><b>QRIS Manual</b><small>Isi saldo lewat pembayaran manual, menunggu admin menerima request top up Anda.</small></span><span class="topup-radio"></span></label>
<label class="topup-method-card"><input type="radio" name="topupMethod" value="gateway"><span class="topup-method-icon fast">ϟ</span><span class="topup-method-copy"><b>QRIS Cepat</b><small>Isi saldo lewat payment gateway, scan QR dan saldo masuk otomatis setelah pembayaran terverifikasi.</small></span><span class="topup-radio"></span></label>
</div>
<div id="manualTopupFields" class="topup-payment-panel">
<div class="topup-qris-heading"><b>QRIS pembayaran manual</b><span>Scan menggunakan aplikasi pembayaran</span></div>
<img class="manual-qris-image" src="./assets/qris.png" alt="QRIS JEAN STORE" onerror="this.hidden=true;document.getElementById('qrisMissing').hidden=false">
<div id="qrisMissing" class="qris-missing" hidden>Letakkan gambar QRIS milik toko di <b>assets/qris.png</b>.</div>
<label>Nama pengirim / referensi pembayaran<input id="topupReference" type="text" maxlength="200" placeholder="Nama pengirim atau catatan pembayaran"></label>
<p class="topup-help">Setelah membayar, kirim permintaan. Saldo akan ditambahkan setelah admin memverifikasi pembayaran.</p>
<button class="button button-primary" type="submit" id="manualTopupSubmit">Kirim permintaan top-up</button>
</div>
<div id="gatewayTopupFields" class="topup-payment-panel" hidden>
<p class="topup-help">Invoice QRIS dibuat otomatis. Setelah membayar, sistem akan memeriksa status pembayaran ke Charape.</p>
<button class="button button-primary" type="button" id="createGatewayInvoice">Buat QRIS Cepat</button>
<div id="gatewayInvoiceBox" class="gateway-invoice" hidden>
<div class="gateway-invoice-head"><b>Scan QR untuk membayar</b><span id="gatewayInvoiceStatus">Menunggu pembayaran</span></div>
<img id="gatewayQrImage" alt="QRIS pembayaran Charape">
<div class="gateway-invoice-total" id="gatewayInvoiceAmount"></div>
<div class="gateway-invoice-id" id="gatewayInvoiceId"></div>
<button class="button button-ghost" type="button" id="checkGatewayPayment">Saya sudah membayar · Periksa status</button>
<p class="topup-help" id="gatewayStatusMessage">Saldo akan masuk otomatis setelah pembayaran terverifikasi.</p>
</div>
</div>
</form>
<div class="section-head compact"><div><h2>Riwayat isi saldo</h2></div></div><div id="topupsList" class="data-list"></div>
</section>"""

pattern = re.compile(r'<section data-panel="topup" hidden>.*?</section>', re.S)
html2, count = pattern.subn(new_html, html, count=1)
if count != 1:
    print("ERROR: Bagian top-up di dashboard.html tidak ditemukan; tidak ada file yang diubah.")
    sys.exit(2)
if 'assets/topup-qris.css' not in html2:
    html2 = html2.replace('</head>', '<link rel="stylesheet" href="./assets/topup-qris.css"></head>', 1)
html_path.write_text(html2, encoding="utf-8")

manual_handler = r"""$('#topupForm').addEventListener('submit',async e=>{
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
});"""

# Replace the old submit listener only, keeping loadTopups and the rest intact.
start = js.find("$('#topupForm').addEventListener('submit'")
end = js.find("async function loadTopups()", start)
if start < 0 or end < 0:
    print("ERROR: Handler topup lama tidak ditemukan; dashboard.js tidak diubah.")
    sys.exit(3)
js = js[:start] + manual_handler + "\n" + js[end:]

# Replace client-side balance crediting with secure backend review endpoint.
old_start = js.find("async function resolveTopup(")
old_end = js.find("$('#storeSettingsForm')", old_start)
if old_start < 0 or old_end < 0:
    print("ERROR: Fungsi resolveTopup tidak ditemukan.")
    sys.exit(4)
new_resolve = r"""async function resolveTopup(id,ok,t){
 if(!confirm(ok?'Setujui isi saldo dan tambahkan ke saldo member?':'Tolak permintaan isi saldo?'))return;
 try{
  const token=await user.getIdToken();
  const res=await fetch('/.netlify/functions/review-topup',{method:'POST',headers:{'Content-Type':'application/json','Authorization':`Bearer ${token}`},body:JSON.stringify({topupId:id,decision:ok?'approve':'reject'})});
  const data=await res.json();if(!res.ok||!data.success)throw Error(data.message||'Gagal memproses top-up.');
  toast(data.message||'Permintaan diproses.');loadTopupsAdmin();loadTopups();
 }catch(e){toast('Gagal memproses: '+e.message);}
}
"""
js = js[:old_start] + new_resolve + js[old_end:]
js_path.write_text(js, encoding="utf-8")
print("Update dashboard top-up berhasil diterapkan.")
