# JEAN STORE update pack

Paket ini dibuat dari ZIP repo yang dikirim pengguna pada 16 Desember 2026.

## Perubahan yang disertakan
- Program reseller dinonaktifkan pada halaman toko dan dashboard member. Data permohonan lama tidak dihapus.
- Form top-up manual sekarang memakai Netlify Function `create-manual-topup`; persetujuan/penolakan admin memakai `review-topup`, sehingga saldo hanya diubah backend.
- Referral berupa link `index.html?ref=KODE`. Link disimpan di browser sampai pengguna login. Endpoint `create-referral` memberi Rp500 ke pengguna baru dan Rp2.000 ke pengundang, satu kali per akun, menolak referral sendiri.
- Admin dapat membuat voucher kode manual atau acak, potongan nominal/persen, minimum belanja, batas potongan, kuota, dan tanggal kedaluwarsa. Checkout memvalidasi dan mencatat pemakaian voucher di backend.
- Pembeli dapat mengulas pesanan yang selesai. Satu ulasan per pesanan. Halaman toko menampilkan rata-rata, jumlah ulasan, dan tiga ulasan dengan bintang tertinggi.

## Deploy
1. Backup repo aktif terlebih dahulu.
2. Ekstrak ZIP ini, lalu unggah/ganti file di root repo GitHub yang sama. Jangan membuat subfolder `JEAN-STORE-main` di dalam root website.
3. Commit dan push ke branch `main`. Netlify akan deploy otomatis.
4. Pastikan Netlify Environment Variables tetap memiliki `FIREBASE_SERVICE_ACCOUNT` dan `SITE_ORIGIN=https://tokojean.netlify.app`.
5. Jalankan deploy, lalu tes login pelanggan, submit top-up, approve top-up admin, referral dengan dua akun berbeda, voucher, checkout, dan ulasan.
6. Terapkan `firestore.rules` yang disertakan melalui Firebase Console > Firestore Database > Rules. Pastikan akses admin pada profil sudah benar sebelum deploy rules.

## Catatan penting
- Referral link hanya memberikan bonus setelah pengguna login dan profilnya tersedia. Pengujian harus memakai dua akun berbeda.
- Bonus referral dilakukan dalam transaksi backend dan dicatat pada `referral_rewards/{uid}` agar tidak dapat diklaim berulang.
- Voucher dibaca dashboard admin dan divalidasi backend saat checkout. Jangan mengubah voucher langsung dari browser selain melalui form admin.
- Rating publik memerlukan izin baca koleksi `reviews`; penulisan hanya melalui Netlify Function.
- QRIS gateway Charape dan QRIS manual dengan unggah bukti belum diubah dalam paket ini. Fitur yang diperbaiki adalah proses pengajuan dan verifikasi top-up yang sudah ada.
- Ulasan yang sudah ada tidak dihapus. Rata-rata dihitung dari seluruh dokumen `reviews` hingga 100 ulasan terbaru yang dapat dibaca query.
- Pastikan Node 20+ digunakan saat build Netlify.


## Pembaruan QRIS Manual dan QRIS Cepat
- QRIS Manual menggunakan `assets/qris.png` dan meminta foto bukti pembayaran.
- Bukti diunggah ke Cloudinary unsigned preset `jean-products`, folder `jean-store/topup-proofs`.
- QRIS Cepat membuat invoice lewat Netlify Function Charape dan status diperiksa dari server.
- Tambahkan `CHARAPE_API_KEY` di Netlify Environment Variables agar QRIS Cepat dapat digunakan.
- Pastikan `FIREBASE_SERVICE_ACCOUNT` sudah dipasang di Netlify agar fungsi backend berjalan.
