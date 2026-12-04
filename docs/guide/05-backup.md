# Backup

## Isi backup
Setiap backup berisi: berkas semua situs (`wwwroot`), dump seluruh database (MariaDB, MySQL, PostgreSQL), berkas konfigurasi pribadi (dotfiles), kunci publik SSH, dan snapshot database panel, ditambah daftar kontrol `SHA256SUMS` untuk memeriksa keutuhan. Bila Docker sedang berjalan, dump database dari container PostgreSQL aplikasi Docker (nama berakhiran `-postgres-N`) ikut disimpan; bila Docker mati, bagian itu dilewati dan dicatat di log. Kunci privat SSH dan kunci enkripsi TOTP sengaja tidak ikut. Arsip disimpan di folder `backup/`.

## Rahasia terenkripsi (opsional, sangat disarankan)
Berkas `.env` situs, data 9Router, dan `db.env` **tidak** ikut dalam teks biasa. Bila Anda memberi **kunci publik** `age`, semuanya dibungkus dalam satu berkas `secrets.tar.gz.age` yang hanya bisa dibuka pemegang kunci privatnya:

1. Di perangkat yang Anda percaya (bukan Mac mini): `age-keygen -o kunci-age.txt`. Simpan berkas itu di tempat aman di luar Mac ini. Jangan kirim isinya ke siapa pun, termasuk ke chat.
2. Ambil baris `Public key: age1...` (kunci publik aman dibagikan), lalu: `lab backup dest set --age-recipient age1...`.
3. Memulihkan: `age -d -i kunci-age.txt secrets.tar.gz.age | tar -xzf - -C ~`.

Tanpa kunci publik, langkah ini dilewati dengan pesan jelas di log; tidak ada rahasia yang disimpan dalam teks biasa.

## Salinan offsite (disk eksternal)
Salinan di disk yang sama bukan backup sungguhan. Atur tujuan di disk eksternal:

- `lab backup dest set --dir "/Volumes/<nama disk>/<folder>"` (folder harus sudah ada dan bisa ditulis).
- Setiap backup lalu disalin ke `macmini-backup/<tanggal-jam>/` di disk itu, **diverifikasi dengan checksum**, dan jumlahnya mengikuti retensi lokal. `lab backup dest status` menampilkan hasil terakhir.
- Panel baru menyatakan offsite aman bila salinan terakhir lolos verifikasi, berumur kurang dari 14 hari, dan masih ada di disk. Bila disk belum dicolok atau penyalinan gagal, muncul **peringatan** di panel, bukan diam-diam.

## Jadwal dan retensi
- Backup otomatis dijalankan oleh launchd. Di halaman **Backup** Anda bisa mengatur jam, **interval (1 sampai 30 hari)**, retensi, dan **mematikan backup otomatis** sama sekali bila disk terasa penuh. Saat dimatikan tidak ada salinan baru sampai dinyalakan lagi atau "Jalankan sekarang" ditekan; backup manual tetap berjalan.
- Dari terminal: `lab backup config set --time 02:30 --keep 7 --every-days 2` (interval) dan `--enabled no` (matikan). `lab backup run` selalu menjalankan backup walau jadwal mati.
- Retensi menurut jumlah arsip (`KEEP`) dan umur (`DAYS`). Arsip terbaru tidak pernah dihapus.
- Peringatan "backup terakhir sudah lama" mengikuti jadwal: harian 36 jam, tiap N hari = N hari ditambah 12 jam.

## Halaman Backup
- Lihat daftar arsip dan ukurannya.
- **Jelajahi** isi arsip dan ekstrak berkas ke `backup/restore/`; berkas aslinya tidak ditimpa.
- **Bersihkan**: hapus per pilihan atau otomatis menurut retensi, dengan pratinjau sebelum dijalankan. Hanya berkas berpola dump atau ekstrak yang dihapus.

## Penting
Tanpa tujuan offsite, backup disimpan di disk yang sama dengan data. Itu melindungi dari salah hapus, tetapi **bukan** dari kerusakan disk atau kehilangan perangkat. Atur tujuan offsite di atas, dan uji pemulihan secara berkala (mengekstrak berkas dari arsip dan memuat dump ke database sementara).
