# JEAN STORE · Full Storefront Build

Website static tanpa NPM/build step, memakai Firebase Authentication + Cloud Firestore Web SDK 11.10.0 dan siap di-host di Vercel.

## Fitur yang sudah dibuat
- Login Google dan profil member.
- Katalog publik dari koleksi `products`, pencarian, filter kategori, dan refresh.
- Checkout pesanan manual dari katalog (1 sampai 50 unit), menyimpan snapshot nama/harga/jumlah/total ke `orders`.
- Dashboard member, daftar pesanan, status pesanan, dan tautan WhatsApp admin jika nomor admin diisi.
- Permintaan isi saldo manual dan riwayatnya.
- Admin dapat membuat/mengubah/menonaktifkan/menghapus produk, mengubah status pesanan, menyetujui/menolak top up, dan menambahkan saldo secara transaksional.
- Pengajuan reseller, persetujuan admin, dan kode referral personal.
- Pengaturan toko: nama, WhatsApp admin, instruksi pembayaran, pengumuman.
- Tema responsif hitam-merah-kuning-putih dengan elemen 3D dan latar grafis lokal.

## File penting
- `firebase-config.js` sejajar dengan `index.html`, `login.html`, dan `dashboard.html`.
- `store.js` mengelola katalog/checkout.
- `dashboard.js` mengelola member/admin.
- `firestore.rules` adalah rules untuk fitur build ini.
- `assets/img/jean-bg.png` adalah background grafis lokal.

## Setup Firebase wajib
1. Firebase Console → Authentication → Sign-in method → aktifkan **Google**.
2. Authentication → Settings → Authorized domains → tambahkan domain Vercel yang digunakan.
3. Firestore Database → buat database jika belum ada.
4. Buka tab Rules, salin seluruh isi `firestore.rules`, lalu **Publish**.
5. Login sekali menggunakan akun Google yang akan menjadi admin.
6. Firestore → koleksi `profiles` → cari dokumen dengan ID UID akun admin tersebut. Ubah field `role` dari `customer` menjadi `admin` (atau `owner`). Ini langkah bootstrap satu kali yang wajib dilakukan manual oleh pemilik proyek.
7. Login ulang. Tab Admin Panel akan muncul.
8. Admin Panel → Pengaturan toko: isi nomor WhatsApp format internasional tanpa `+` (contoh `62812...`) dan instruksi pembayaran manual.
9. Admin Panel → Manajemen produk → Tambah produk. Produk aktif akan langsung tampil di katalog.

## Struktur data Firestore
- `profiles/{uid}`: profil, role, balance, referralCode, reseller status.
- `products/{productId}`: `name`, `category`, `price` (angka rupiah), `stock` (integer), `description`, `icon`, `active` (boolean), optional `sortOrder`.
- `orders/{orderId}`: snapshot produk, unitPrice, quantity, total, userId, status.
- `topups/{topupId}`: permintaan isi saldo dan status verifikasi.
- `reseller_requests/{requestId}`: permintaan reseller.
- `settings/store`: konfigurasi toko.

## Deploy Vercel
Import repository/folder ke Vercel sebagai **Other** / static site. Build command kosong, output directory `.`. Pastikan file dan folder dipertahankan persis.

## Batasan yang perlu diketahui sebelum transaksi ramai
- Pembayaran dan pengiriman produk tetap manual. Form top up hanya mencatat permintaan; tidak ada payment gateway atau upload bukti transfer.
- Saldo ditambah setelah admin menyetujui permintaan. Checkout produk saat ini membuat pesanan manual dan belum memotong saldo.
- Admin mengelola stok secara manual. Rules memeriksa stok saat pesanan dibuat, tetapi stok tidak dikunci/dikurangi secara atomik, jadi untuk stok sangat terbatas atau trafik ramai dibutuhkan Cloud Function/transaction backend.
- Kode referral tersedia dan dapat disalin, tetapi tracking referral/komisi otomatis belum dibuat.
- Persetujuan reseller dicatat, tetapi skema harga khusus/komisi reseller belum diterapkan.
- Firestore rules mengamankan role dan harga snapshot terhadap harga produk aktif. Tetap uji di Firebase Emulator atau proyek uji sebelum menerima transaksi sungguhan.
- Jangan pernah memasukkan Firebase Admin SDK private key/service account ke file frontend.
