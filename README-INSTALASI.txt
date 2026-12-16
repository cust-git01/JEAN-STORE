JEAN STORE: QRIS MANUAL + QRIS CEPAT (CHARAPE)

1. Ekstrak isi ZIP ke folder utama repository JEAN-STORE.
2. Jalankan patch dashboard dari folder utama:
   python apply-topup-update.py
3. Script otomatis menambahkan stylesheet QRIS ke dashboard.html.
4. Letakkan QRIS manual milik toko di assets/qris.png.
5. Pastikan Netlify deploy ulang setelah push.

Upload ke GitHub:
git add dashboard.html dashboard.js assets/topup-qris.css netlify/functions/create-charape-invoice.cjs netlify/functions/check-charape-invoice.cjs
git commit -m "Add manual and Charape QRIS topup"
git push origin main

Environment variables Netlify:
- FIREBASE_SERVICE_ACCOUNT: service account JSON Firebase (sudah diperlukan backend)
- CHARAPE_API_KEY: API Key Charape biasa, bukan Custom API Key VIP
- SITE_ORIGIN: https://tokojean.netlify.app

QRIS Cepat akan menampilkan pesan bahwa gateway belum aktif sampai CHARAPE_API_KEY diatur.
QRIS Manual membutuhkan assets/qris.png dan referensi/nama pengirim.
Saldo gateway hanya dikreditkan setelah backend memeriksa status paid ke Charape.

PENTING:
Setelah menjalankan patch, periksa bahwa dashboard.html memuat assets/topup-qris.css.
Uji nominal kecil. Jangan umumkan gateway siap sebelum CHARAPE_API_KEY dan FIREBASE_SERVICE_ACCOUNT terpasang serta pembayaran uji berhasil.
