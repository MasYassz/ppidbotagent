# BUKU PANDUAN SERAH TERIMA, DEPLOYMENT & OPERASIONAL SISTEM
## PORTAL ADMIN DATABASE & ASISTEN VIRTUAL WHATSAPP PPID KKP
**Kementerian Kelautan dan Perikanan Republik Indonesia**

Dokumen ini disusun sebagai petunjuk operasional, panduan deployment produksi, serta dokumen serah terima (*handover documentation*) pengelolaan sistem Asisten Virtual WhatsApp PPID KKP bagi tim Pengelola Informasi dan Dokumentasi (PPID) serta Pusat Data, Statistik, dan Informasi (Pusdatin) KKP.

---

### 1. RINGKASAN SISTEM & ARSITEKTUR

Asisten Virtual WhatsApp PPID KKP merupakan layanan informasi publik otomatis berbasis kecerdasan buatan (*Generative AI & Deterministic RAG*) yang terintegrasi dengan Portal Admin Web untuk monitoring pimpinan, pengelolaan FAQ, dan rekapitulasi register dinas.

*Spesifikasi Arsitektur:*
* *Mesin Chat:* Node.js, `whatsapp-web.js` (Fase 1), Google Gemini API
* *Mesin Knowledge Base:* 2-Layer Hybrid (FAQ Layer 1 Deterministic + Gemini AI Layer 2 tergrounding)
* *Portal Admin Web:* Native HTTP Server + ExcelJS Engine (Port 3000, listen `0.0.0.0`)
* *Mekanisme Sinkronisasi:* Live Hot-Reload (setiap perubahan FAQ di dashboard otomatis aktif di WhatsApp seketika tanpa restart)
* *Automasi Layanan:* Konfirmasi penutupan sesi, timer inaktivitas otomatis (30/60 menit) dengan pengiriman tautan resmi Survei Kepuasan Masyarakat (SKM) 2026, serta ekspor rekap harian otomatis pukul 16.00 WIB.

---

### 2. PANDUAN DEPLOYMENT PRODUKSI (SERVER / VM KANTOR)

#### A. Kebutuhan Infrastruktur Minimal (Koordinasi Pusdatin KKP)
1. *Komputer Server / VM Dedicated 24 Jam:*
   * CPU minimal 2 Core, RAM minimal 4 GB (untuk proses Node.js & Chromium headless), Storage minimal 20 GB.
   * OS: Ubuntu Server 22.04+ atau Windows Server / PC Windows Kantor dedicated.
   * Terhubung jaringan LAN kantor (IP Statis internal) serta memiliki akses internet keluar ke WhatsApp Web dan `https://generativelanguage.googleapis.com`.
2. *Akses Jaringan Lintas Divisi (LAN & Wi-Fi):*
   * Disarankan menggunakan Reverse Proxy (Nginx/Apache) + SSL/HTTPS dari Pusdatin (misal `https://dashboard-ppid.kkp.go.id` -> `http://127.0.0.1:3000`) agar dapat diakses secara aman dari PC LAN maupun perangkat Wi-Fi KKP tanpa terkendala pemisahan VLAN.
3. *Aset Resmi Dinas:*
   * *Nomor WhatsApp Dinas PPID KKP* (SIM aktif di HP operasional untuk scan QR awal).
   * *Daftar Nomor WhatsApp Petugas PPID* (`ADMIN_WA_NUMBER`) penerima eskalasi & rekap harian.
   * *Google Gemini API Key* milik akun Google Cloud / AI Studio resmi KKP (disarankan tier berbayar/billing aktif agar kuota stabil).

#### B. Konfigurasi Variabel Lingkungan (`.env`)
1. Salin berkas `.env.example` menjadi `.env` di direktori proyek server.
2. Isi seluruh variabel wajib berikut:
   * `GEMINI_API_KEY`: Kunci API Gemini resmi KKP.
   * `ADMIN_WA_NUMBER`: Daftar nomor WA petugas resmi (format `628...`, pisahkan dengan koma).
   * `DASHBOARD_PORT`: Port web dashboard (default `3000`).
   * `SESSION_INACTIVITY_MINUTES`: Durasi auto-close & kirim SKM otomatis jika pemohon tidak membalas (default `30`, dapat diset `30` atau `60`).
   * `OPERATIONAL_HOURS_24_HOURS_TESTING`: Wajib diisi `false` untuk mode produksi (mengikuti jam kerja resmi KKP: Senin–Kamis 08.00–15.00 WIB, Jumat 08.00–15.30 WIB, istirahat 11.40–13.00 WIB).
   * `DASHBOARD_PUSDATIN_USER` & `DASHBOARD_PUSDATIN_PASS`: Akun *Full Access* Tim Pusdatin KKP (satu-satunya pengelola penuh lintas unit & keamanan sistem).
   * `DASHBOARD_LEADER_USER` & `DASHBOARD_LEADER_PASS`: Akun *Read-Only* Pimpinan Eselon KKP.
   * Akun *Admin Unit Eselon I* (masing-masing terkunci ke unitnya sendiri): `DASHBOARD_ADMIN_USER`/`PASS` (`Setjen / PPID`), `DASHBOARD_DJPT_USER`/`PASS`, `DASHBOARD_DJPB_USER`/`PASS`, `DASHBOARD_PSDKP_USER`/`PASS`, `DASHBOARD_PKRL_USER`/`PASS`, `DASHBOARD_PDSPKP_USER`/`PASS`, `DASHBOARD_BPPSDM_USER`/`PASS`, `DASHBOARD_BPPMHKP_USER`/`PASS`, dan `DASHBOARD_ITJEN_USER`/`PASS`.

> **Penting (Keamanan):** Jangan menyimpan kata sandi default atau menuliskan kata sandi produksi di dokumen terbuka. Seluruh kredensial wajib diatur melalui file `.env` pada server produksi dan diserahkan secara tertutup kepada PIC PPID/Pusdatin.

#### C. Menjalankan di Server Produksi dengan PM2 (Rekomendasi Utama)
Untuk operasional 24/7 di server, gunakan *PM2* (konfigurasi tersedia di `ecosystem.config.js`) agar layanan berjalan di background dan otomatis menyala kembali bila terjadi crash atau restart server:

```bash
# 1. Instal dependensi proyek
npm install

# 2. Instal PM2 secara global (cukup sekali)
npm install -g pm2

# 3. Jalankan Bot WhatsApp + Portal Admin Dashboard
pm2 start ecosystem.config.js

# 4. Lihat QR Code untuk menautkan WhatsApp Dinas (hanya saat pertama kali)
pm2 logs ppid-kkp-whatsapp-bot --lines 100

# 5. Simpan daftar proses agar otomatis jalan saat server reboot
pm2 save
pm2 startup
```

*Perintah Operasional Harian PM2:*
* Cek status & penggunaan RAM: `pm2 status`
* Lihat log real-time: `pm2 logs ppid-kkp-whatsapp-bot`
* Restart layanan: `pm2 restart ppid-kkp-whatsapp-bot`
* Hentikan layanan: `pm2 stop ppid-kkp-whatsapp-bot`

#### D. Menjalankan Secara Cepat di PC Windows (Mode 1-Klik)
Untuk uji coba lokal atau PC operasional Windows tanpa PM2:
* Klik ganda `start_bot_dan_dashboard.bat` untuk menyalakan Bot WA + Dashboard secara bersamaan.
* Klik ganda `start_dashboard.bat` jika hanya ingin menyalakan Portal Admin Web untuk edit FAQ.

---

### 3. PANDUAN PENGGUNAAN PORTAL ADMIN & MONITORING WEB

#### A. Autentikasi & Hak Akses Berbasis Unit Eselon I (RBAC)
Halaman login bersih (tanpa menampilkan petunjuk kredensial demi keamanan). Hak akses Portal Admin dibagi secara ketat sebagai berikut:

| Peran / Unit | Username Default | Cakupan Hak Akses FAQ & Dashboard |
| :--- | :--- | :--- |
| **Tim Pusdatin KKP** | `pusdatin_kkp` | **FULL ACCESS (Satu-Satunya):** Kelola (Tambah/Edit/Hapus/Import/Replace) FAQ untuk *seluruh Unit Eselon I*, Pantau Live Chat, Rekapitulasi Harian, serta Tab Keamanan & Sesi Pusdatin. |
| **Pimpinan Eselon KKP** | `pimpinan_kkp` | **Pantau (Read-Only):** Melihat seluruh FAQ, memantau Live Chat & Transkrip, serta mengunduh Rekapitulasi Harian (tanpa izin ubah/hapus FAQ). |
| **Admin Unit Setjen / PPID** | `admin_ppid` | Kelola (tambah/edit/hapus/upload) FAQ khusus unit **Setjen / PPID**; dapat memantau & memfilter *Live Chat*, *Transkrip*, dan *Rekapitulasi Harian* seluruh unit sebagai koordinator PPID Utama. |
| **Admin Unit DJPT** | `admin_djpt` | Hanya kelola FAQ, pantau *Live Chat*, *Transkrip*, & unduh *Rekap* unit **DJPT**. |
| **Admin Unit DJPB** | `admin_djpb` | Hanya kelola FAQ, pantau *Live Chat*, *Transkrip*, & unduh *Rekap* unit **DJPB**. |
| **Admin Unit Ditjen PSDKP** | `admin_psdkp` | Hanya kelola FAQ, pantau *Live Chat*, *Transkrip*, & unduh *Rekap* unit **PSDKP**. |
| **Admin Unit Ditjen PKRL** | `admin_pkrl` | Hanya kelola FAQ, pantau *Live Chat*, *Transkrip*, & unduh *Rekap* unit **PKRL**. |
| **Admin Unit Ditjen PDSPKP** | `admin_pdspkp` | Hanya kelola FAQ, pantau *Live Chat*, *Transkrip*, & unduh *Rekap* unit **PDSPKP**. |
| **Admin Unit BPPSDM KP** | `admin_bppsdm` | Hanya kelola FAQ, pantau *Live Chat*, *Transkrip*, & unduh *Rekap* unit **BPPSDM**. |
| **Admin Unit BPPMHKP** | `admin_bppmhkp` | Hanya kelola FAQ, pantau *Live Chat*, *Transkrip*, & unduh *Rekap* unit **BPPMHKP**. |
| **Admin Unit Itjen** | `admin_itjen` | Hanya kelola FAQ, pantau *Live Chat*, *Transkrip*, & unduh *Rekap* unit **Itjen**. |

*Proteksi Isolasi Unit (Backend & UI — Kepatuhan UU PDP):*
* Setiap permintaan tambah, ubah, hapus, maupun impor Excel/JSON dari akun Unit Eselon I divalidasi langsung di sisi server. Percobaan memodifikasi atau mengunggah FAQ milik unit Eselon lain otomatis ditolak (`HTTP 403 Forbidden`).
* Jika akun Unit Eselon I memilih mode *Replace* saat unggah file, sistem *hanya* mengganti FAQ milik unit tersebut saja; seluruh FAQ milik unit Eselon lainnya tetap aman dan tidak tersentuh.
* Untuk menjaga kerahasiaan data pribadi pemohon (UU PDP) dan laporan pengaduan sensitif, 8 akun Unit Eselon I teknis (`DJPT`, `DJPB`, `PSDKP`, `PKRL`, `PDSPKP`, `BPPSDM`, `BPPMHKP`, `Itjen`) juga *dikunci otomatis di backend* agar hanya melihat sesi *Live Chat*, *Transkrip*, dan *Rekapitulasi Harian (Excel/CSV)* milik unitnya masing-masing, sementara *Pusdatin*, *Pimpinan*, dan *PPID Utama* dilengkapi dropdown filter untuk memantau semua unit atau unit tertentu.
* Sesi login dilindungi token enkripsi 64-karakter dengan masa berlaku 12 jam dan cookie `HttpOnly; SameSite=Lax`.

#### B. Tab 1 — Knowledge Base FAQ
* *Cari & Filter:* Cari kata kunci atau saring berdasarkan Unit Eselon I (Setjen, DJPB, DJPT, PSDKP, PKRL, PDSPKP, BPPSDM).
* *Tambah / Edit / Hapus FAQ:* Mendukung format WhatsApp (`*teks tebal*`, `_teks miring_`, emoji, dan tautan resmi). Perubahan langsung aktif seketika (*Hot-Reload*).
* *Import / Export Database FAQ:* Unduh template Excel resmi (`📄 Template Excel`), impor massal via Excel/JSON (`📤 Import File`), atau unduh cadangan database FAQ (`📥 Download Excel`).

#### C. Tab 2 — Pantau Live Chat (Eselon) & Riwayat Tanggal Sebelumnya
* *Indikator Status:* 🟢 Live Chat Petugas (`CS_MODE`), 🟡 Menunggu Petugas (`Pending`), 🔵 Asisten AI, ⚪ Selesai.
* *Filter Tanggal & Riwayat Lintas Hari:*
  * Gunakan dropdown tanggal untuk berpindah antara *📅 Hari Ini*, *📚 Semua Riwayat (Seluruh Hari)*, atau memilih *🗓️ Tanggal Spesifik* hari sebelumnya.
  * Apabila pencarian nama/ID Tracking tidak ditemukan pada sesi hari ini, tersedia tombol cepat *"📚 Cari di Semua Riwayat"* untuk menelusuri seluruh arsip hari-hari sebelumnya.
* *Transkrip Obrolan:* Klik tombol *👁️ Transkrip* untuk melihat profil pemohon (Nama, Instansi, Email, No. WA, ID Tracking, Eselon) serta isi percakapan lengkap, baik untuk sesi aktif hari ini maupun sesi arsip hari sebelumnya.

#### D. Tab 3 — Rekapitulasi Harian (Format Register Dinas 13 Kolom)
* Menampilkan ringkasan statistik (Total Sesi, Informasi Publik, Pengaduan, Status Selesai) dan tabel pratinjau langsung.
* Dilengkapi *dropdown pilihan tanggal* untuk meninjau sekaligus mengunduh berkas *Excel (.xlsx)* maupun *CSV (.csv)* baik untuk hari ini maupun arsip tanggal sebelumnya (terpisah dari ekspor Database FAQ).
* Secara otomatis sistem juga mengekspor file rekap harian ke folder `rekap_export/` setiap hari pukul 16.00 WIB.

---

### 4. ALUR PENUTUPAN SESI & SURVEI SKM OTOMATIS

1. Setelah bot menjawab pertanyaan pemohon, bot menyertakan konfirmasi apakah informasi sudah cukup menjawab permohonan.
2. Jika pemohon mengirim ucapan penutup (misal *"ok terima kasih"*, *"baik terimakasih"*), bot terlebih dahulu menanyakan konfirmasi penutupan sesi.
3. Jika pemohon membalas `YA` / `SELESAI`, sesi ditutup dan bot otomatis mengirimkan tautan resmi:
   * Survei Kepuasan Layanan Informasi PPID KKP Tahun 2026
   * Survei Persepsi Anti Korupsi dan Kualitas Pelayanan 2026
4. *Timer Inaktivitas Otomatis:* Apabila pemohon tidak lagi membalas selama durasi `SESSION_INACTIVITY_MINUTES` (30/60 menit), sistem otomatis mengakhiri sesi dan mengirimkan tautan SKM resmi agar survei tetap tersampaikan.

---

### 5. CHECKLIST GO-LIVE SEBELUM RESMI DILUNCURKAN

- [ ] Server / VM khusus 24 jam (LAN + IP statis / HTTPS Reverse Proxy) sudah aktif.
- [ ] File `.env` sudah diisi `GEMINI_API_KEY` resmi KKP dan `ADMIN_WA_NUMBER` petugas resmi.
- [ ] Seluruh password dashboard di `.env` sudah diganti dengan kata sandi rahasia baru.
- [ ] `OPERATIONAL_HOURS_24_HOURS_TESTING=false` sudah aktif di `.env`.
- [ ] Data uji coba lama pada `rekap_harian.json` sudah diarsipkan/dibersihkan sebelum tanggal go-live.
- [ ] Layanan berjalan menggunakan PM2 (`pm2 start ecosystem.config.js` + `pm2 save` + `pm2 startup`).
- [ ] Nomor WhatsApp dinas resmi sudah di-scan QR dan diuji kirim/terima pesan (FAQ, AI, eskalasi petugas, auto-close SKM, unduh rekap Excel).
- [ ] Akses Portal Admin Dashboard sudah diverifikasi dapat dibuka dari PC LAN maupun perangkat Wi-Fi divisi terkait.

---

### 6. PENGAMANAN & CADANGAN OTOMATIS (FAIL-SAFE)

* *Zero Data Loss FAQ:* Setiap penambahan, pengeditan, atau unggah Excel FAQ otomatis membuat salinan cadangan di `rekap_export/faq_backup_[TANGGAL-WAKTU]_[AKSI].json`.
* *Anti-Formula Injection:* Seluruh ekspor Excel/CSV disanitasi dari karakter berbahaya (`=`, `+`, `-`, `@`) agar aman saat dibuka staf di Microsoft Excel.
* *Ketentuan Penggunaan Aman Fase 1 (`whatsapp-web.js`):*
  * Gunakan nomor WhatsApp dinas *hanya untuk membalas pesan masuk (inbound)* dari masyarakat — *dilarang keras* digunakan untuk broadcast massal/spam.
  * Apabila suatu saat sesi WhatsApp Web terputus/logout, tim IT cukup membuka log (`pm2 logs ppid-kkp-whatsapp-bot`) dan memindai ulang QR Code dari HP dinas PPID.

---

### 7. REKOMENDASI PENGEMBANGAN TAHAP 2 (MIGRASI KE WHATSAPP BUSINESS CLOUD API RESMI META)

Untuk keberlanjutan jangka panjang tingkat kementerian tanpa risiko pemblokiran (*zero ban risk*) dan tanpa ketergantungan pada sesi browser Chromium/scan QR, sangat direkomendasikan agar *Pusdatin KKP* merencanakan *Tahap 2: Migrasi ke WhatsApp Business Cloud API Resmi (Meta)*.

#### A. Alasan & Keunggulan Tahap 2
1. *Kepatuhan Penuh & 0% Risiko Banned:* Menggunakan jalur API resmi Meta dan berpeluang mengajukan verifikasi *Official Business Account (Centang Biru)* atas nama KKP.
2. *Stabil & Hemat Resource:* Tidak memerlukan Chromium/Puppeteer dan tidak pernah meminta scan QR ulang.
3. *Efisiensi Biaya Layanan Publik:* Pada WhatsApp Cloud API resmi Meta, percakapan layanan (*Service Conversations* — membalas pesan masuk masyarakat dalam jendela 24 jam) *tidak dikenakan biaya percakapan* apabila diintegrasikan langsung ke Meta Cloud API tanpa perantara vendor/BSP berbayar.

#### B. Prasyarat yang Perlu Disiapkan Pusdatin KKP untuk Tahap 2
1. *Akun Meta Business Portfolio terverifikasi* atas nama instansi resmi Kementerian Kelautan dan Perikanan.
2. *Endpoint HTTPS Publik* untuk menerima webhook Meta (contoh: `https://wa-ppid.kkp.go.id/webhook`) dengan sertifikat SSL valid.
3. *Nomor telepon dinas khusus Cloud API* (catatan: nomor yang didaftarkan ke Cloud API tidak lagi dibuka di aplikasi WhatsApp HP biasa, sehingga balasan petugas dilakukan melalui kolom balas langsung di Dashboard Web).

#### C. Kesiapan Kode untuk Migrasi (100% Modular)
Seluruh komponen inti yang telah dibangun pada Tahap 1 — database `faq.json`, logika AI tergrounding Gemini (`generateGroundedAiResponse`), pelacakan & rekap 13 kolom (`chatTracker.js`), layanan e-PPID (`ppidService.js`), serta Portal Admin Dashboard (`dashboardServer.js`) — *dapat digunakan kembali 100% tanpa perlu membangun ulang*. Tim pengembang Tahap 2 hanya perlu:
1. Mengganti adapter transport pesan dari `whatsapp-web.js` menjadi endpoint *Webhook + Graph API Meta* (`POST /{phone-number-id}/messages`).
2. Menambahkan kotak input balas pesan petugas (*Agent Reply Box*) pada modal Transkrip di tab *Pantau Live Chat* pada `dashboardServer.js`.

---

### 8. STRUKTUR BERKAS UTAMA UNTUK TIM IT PUSDATIN

| Nama Berkas / Folder | Deskripsi & Fungsi |
| :--- | :--- |
| `index.js` | Program utama Asisten Virtual WhatsApp PPID KKP (FAQ + AI + Eskalasi + Timer SKM). |
| `dashboardServer.js` | Web server Portal Admin & Monitoring (Port 3000), REST API, dan ekspor Excel/CSV. |
| `chatTracker.js` | Pencatatan percakapan, arsip lintas hari, dan pembuat rekap register dinas 13 kolom. |
| `ppidService.js` | Modul registrasi permohonan informasi, tracking tiket, dan survei IKM. |
| `faq.json` | Basis data utama seluruh pertanyaan & jawaban terverifikasi PPID KKP. |
| `.env.example` | Template seluruh konfigurasi rahasia & parameter operasional untuk server produksi. |
| `ecosystem.config.js` | Konfigurasi PM2 untuk menjalankan layanan 24/7 otomatis di server produksi. |
| `start_bot_dan_dashboard.bat` | Skrip 1-klik untuk menjalankan Bot WA + Dashboard pada PC Windows. |
| `start_dashboard.bat` | Skrip 1-klik untuk menjalankan Portal Admin Dashboard saja. |
| `rekap_export/` | Folder arsip file rekap harian Excel/CSV dan backup otomatis database FAQ. |
| `logs/` | Folder log operasional PM2 (otomatis dibuat saat dijalankan via PM2). |

*Disusun oleh Tim Magang Inovasi Layanan Publik Digital PPID KKP 2026.*
