# JEAN STORE backend update pack (tahap backend)

Paket ini dibuat dari struktur repository `cust-git01/JEAN-STORE` yang diperiksa pada 16 Desember 2026.

## Isi
- `netlify.toml`: konfigurasi folder Netlify Functions.
- `package.json`: dependency Firebase Admin SDK.
- `netlify/functions/`: endpoint checkout, pembatalan/refund, update status admin, top-up QRIS manual, dan review top-up.
- `.env.example`: contoh nama environment variable, bukan kredensial asli.

## Penting: ini belum mengganti frontend
Versi website yang saat ini ada di repository masih melakukan create order, submit top-up, perubahan status order, dan approve top-up langsung dari browser. Jangan aktifkan Firestore Rules yang menolak operasi lama sebelum `store.js` dan `dashboard.js` diganti dengan versi yang memanggil endpoint ini. Jika rules dikunci sekarang, fitur lama akan gagal. Paket ini adalah backend tahap pertama, bukan klaim bahwa semua fitur sudah terintegrasi.

## Persiapan Netlify
1. Letakkan isi ZIP di folder root project, gabungkan folder `netlify/`, jangan hapus `assets/`, `index.html`, atau file lama.
2. Pastikan Netlify deploy dari repository yang sama dan publish directory `.`.
3. Install dependency saat build dengan `npm install` (Netlify akan membaca package.json).
4. Tambahkan environment variable:
   - `FIREBASE_SERVICE_ACCOUNT`: seluruh JSON Service Account Firebase sebagai satu nilai JSON.
   - `SITE_ORIGIN`: `https://tokojean.netlify.app`
5. Jangan tambahkan `CHARAPE_API_KEY` dulu. Gateway belum diaktifkan.
6. Deploy belum berarti fitur frontend otomatis memakai backend. Lanjutkan integrasi frontend dan rules setelah tahap ini.

## Firebase Service Account
Firebase Console > project `jean-store-fcd63` > Project settings > Service accounts > Generate new private key.
Simpan file JSON dengan aman. Jangan upload ke GitHub, jangan kirim ke chat, dan jangan letakkan di folder publik. Salin isi JSON ke Netlify Environment Variables sebagai `FIREBASE_SERVICE_ACCOUNT`.

## Endpoint yang disediakan
Semua endpoint memakai `Authorization: Bearer <Firebase ID token>` dan menerima JSON POST:
- `/.netlify/functions/create-order` `{ "productId": "...", "quantity": 1, "paymentMethod": "admin|balance", "note": "" }`
- `/.netlify/functions/cancel-order` `{ "orderId": "..." }`
- `/.netlify/functions/update-order-status` `{ "orderId": "...", "status": "processing|completed" }` (admin/owner)
- `/.netlify/functions/create-manual-topup` `{ "amount": 5000, "reference": "..." }`
- `/.netlify/functions/review-topup` `{ "topupId": "...", "decision": "approve|reject" }` (admin/owner)

## Catatan status dan pengujian
- Checkout dan refund menggunakan transaksi Firestore untuk mengunci stok/saldo secara atomik.
- Pembatalan mencegah refund ganda melalui `stockRestored` dan `refunded`.
- Admin hanya dapat mengubah status menjadi `processing` atau `completed` lewat endpoint status. Pembatalan dilakukan lewat endpoint cancel-order.
- Top-up manual hanya menambah saldo setelah endpoint review-topup menyetujui request pending.
- Lakukan pengujian di akun pelanggan dan admin sebelum transaksi sungguhan.
- Integrasi Charape belum disertakan karena API Key memang akan dipasang belakangan.
