# Proxy dan Cloudflare WARP

Tab **Sistem, Proxy** mengatur Cloudflare WARP untuk menyembunyikan IP rumah dari situs yang Anda kunjungi. IP yang terlihat berubah menjadi IP Cloudflare. Ini **bukan anonimitas**: IP Cloudflare dipakai bersama dan sering dikenali sebagai WARP, dan Cloudflare tetap melihat lalu lintasnya.

## Kenapa mode Proxy

WARP punya dua cara kerja. Mode **terowongan penuh** mengambil alih rute dan DNS seluruh komputer. Bila komputer juga memakai Tailscale, keduanya bertabrakan: Tailscale kehilangan UDP dan menjadi offline, sehingga akses jarak jauh (termasuk RustDesk lewat alamat Tailscale) ikut putus. Mode **Proxy** hanya membuat terowongan untuk aplikasi yang diarahkan ke proxy SOCKS5 lokal, tanpa menyentuh rute atau DNS sistem, jadi Tailscale tetap normal.

Karena itu panel dan `lab` **menolak** mode terowongan penuh (`warp`, `warp+doh`, `warp+dot`, `tunnel_only`). Mode yang diizinkan: `proxy` (disarankan), `doh`, `dot` (dua terakhir hanya DNS, IP tidak disembunyikan).

## Kartu di panel

- **Cloudflare WARP**: status, tombol sambung dan putus, pilihan mode, dan alamat proxy (`socks5://127.0.0.1:<port>`).
- **Proxy sistem macOS**: sakelar yang mengarahkan aplikasi yang mengikuti pengaturan proxy macOS (umumnya Chrome, Safari, dan browser Chromium lain) ke WARP tanpa mengatur satu per satu. **Bawaan mati.** Alamat lokal, jaringan rumah, tailnet, dan domain `.lab` dikecualikan (bypass) supaya panel dan situs lokal tetap terbuka. Pengaturan proxy lama (termasuk proxy kantor) disimpan dan dikembalikan persis saat dimatikan.
- **Cek IP keluar**: membandingkan IP yang terlihat situs luar tanpa proxy dan lewat proxy WARP. Alamat ditampilkan sebagian dan hasilnya hanya "tersembunyi" bila IP berbeda dan WARP benar-benar aktif.

### Siapa yang ikut proxy sistem

Proxy sistem hanya berlaku untuk lalu lintas web (TCP) dari aplikasi yang memilih mengikutinya. Alat command-line (`curl`, `git`, `brew`, `npm`), program Go/Node, aplikasi dengan pengaturan proxy sendiri, dan lalu lintas UDP (WebRTC, RustDesk) **tidak** ikut; arahkan manual ke alamat proxy di kartu WARP. Karena WebRTC tidak ikut, situs seperti whoer.net bisa tetap menampilkan IP asli. Membawa semua aplikasi lewat WARP butuh mode WARP penuh, yang memutus Tailscale.

## Aplikasi Docker

Aplikasi katalog yang mendukung proxy (saat ini ScopeWeaver) muncul di kartu **Aplikasi Docker**. Sakelarnya mengarahkan lalu lintas aplikasi ke target lewat proxy WARP supaya IP rumah tidak terlihat. Aplikasi seperti ini sering sengaja mengabaikan variabel lingkungan `HTTP_PROXY` dan punya pengaturan proxy sendiri; panel menulis pengaturan itu di database aplikasi lalu merestart container-nya. Nilainya selalu `socks5://host.docker.internal:<port>` (alamat Mac dari dalam container), dan hanya nilai itu yang bisa ditulis panel.

- Sakelar hanya bisa dinyalakan bila WARP tersambung dalam mode Proxy dan proxy itu **terjangkau dari dalam container**; panel mengujinya dulu.
- Proxy yang sudah Anda pasang sendiri di aplikasi disimpan dan dikembalikan persis saat sakelar dimatikan. Mematikan sakelar tidak menyentuh proxy yang bukan milik panel.
- Yang bisa dibuktikan panel: pengaturan tersimpan, aplikasi berjalan lagi, dan proxy terjangkau dari container. Panel **tidak** bisa memeriksa isi lalu lintas aplikasi, jadi tampilan "lewat proxy WARP" berarti pengaturannya terpasang, bukan hasil pengukuran lalu lintas.
- Panggilan aplikasi ke layanan lokal (misalnya model bahasa di Mac) tidak ikut dipindahkan.

### Proyek Docker lain (terdeteksi otomatis)

Kartu yang sama juga menampilkan proyek Docker Compose yang **tidak** dipasang lewat panel. Daftarnya dibaca dari label container di Docker, bukan dari daftar tetap, dan ditandai "Dari luar panel". Sakelarnya memberi service yang sedang berjalan variabel proxy (`HTTP_PROXY`, `HTTPS_PROXY`, `ALL_PROXY`, dan `NO_PROXY` untuk alamat lokal), karena port proxy WARP melayani HTTP dan SOCKS5.

- File compose Anda **tidak diubah**. Panel membuat satu file tambahan di `~/.config/macminiops/warp-compose/<proyek>.yaml` dan menjalankan `docker compose up -d` untuk service yang berjalan dengan kedua file. Mematikan sakelar menghapus file itu dan membuat ulang service dengan file asli saja, jadi proxy lama milik Anda kembali persis.
- Container **dibuat ulang**. Data di volume aman; data yang hanya ada di dalam container (tanpa volume) hilang. Karena itu menyalakan meminta Anda mengetik nama proyek.
- Hanya aplikasi yang membaca variabel proxy yang ikut; sebagian aplikasi sengaja mengabaikannya.
- Bila Anda menjalankan `docker compose up` sendiri tanpa file tambahan itu, proxy tidak ikut; status di kartu mengikuti kenyataan di container.
- Proyek yang file compose-nya di luar folder home Anda, atau berupa symlink, ditolak.

## Pasang dan hapus WARP dari panel

Bila WARP belum terpasang, kartu WARP menampilkan formulir **Pasang WARP**. Panel mengunduh paket resmi Cloudflare lewat Homebrew (checksum diperiksa), memeriksa bahwa tanda tangannya dari Cloudflare, memasangnya dengan installer macOS, mendaftar, dan mengatur mode **Proxy**. WARP sengaja **belum disambungkan**: instalasi baru bawaannya terowongan penuh yang memutus Tailscale, jadi mode Proxy dipasang lebih dulu dan menyambung adalah langkah terpisah.

- Pemasangan butuh password login Mac **sekali**. Panel meneruskannya lewat stdin ke satu perintah tetap, tidak menyimpan atau mencatatnya, menyamarkannya dari keluaran, dan membatasi percobaan salah (5 kali per 10 menit, bersama dengan helper firewall).
- macOS bisa meminta persetujuan ekstensi jaringan di Pengaturan Sistem. Itu harus Anda setujui sendiri di layar; panel tidak bisa melakukannya.
- **Hapus WARP** (ketik ulang `warp`) mengembalikan proxy sistem, memutus WARP, menghapus registrasi, lalu mencopot aplikasi lewat penghapus resmi Cloudflare. Pendaftaran baru dibuat bila dipasang lagi.

## Penjaga otomatis

Proxy sistem yang menunjuk ke WARP yang mati akan memutus internet di aplikasi yang mengikutinya. Karena itu, saat proxy sistem menyala, sebuah LaunchAgent kecil memeriksa proxy WARP tiap beberapa detik. Bila WARP terputus atau tidak melayani, proxy sistem dimatikan sendiri dan pengaturan lama dikembalikan. Memutus WARP lewat panel atau `lab` juga mematikan proxy sistem lebih dulu.

## Dari terminal

```
lab warp status                  # status gabungan (JSON)
lab warp connect | disconnect
lab warp mode proxy              # proxy | doh | dot; mode terowongan penuh ditolak
lab warp ip                      # IP keluar langsung vs lewat proxy (disamarkan)
lab warp sysproxy on | off | status
lab warp app status              # aplikasi Docker yang mendukung proxy
lab warp app on | off <aplikasi|proyek-compose>
lab warp install | uninstall [--password-stdin] [--dry-run]
```

## Batas yang perlu diketahui

- Firefox dan aplikasi yang punya pengaturan proxy sendiri tidak mengikuti proxy sistem; arahkan manual ke alamat proxy di kartu.
- Proxy sistem hanya berlaku untuk lalu lintas yang menghormati pengaturan macOS. Aplikasi yang membuka koneksi langsung tidak ikut.
- Penghematan data dan kecepatan WARP bergantung pada jaringan Anda; panel tidak mengukurnya.
