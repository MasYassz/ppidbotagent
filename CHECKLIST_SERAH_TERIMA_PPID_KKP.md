# BERITA ACARA & CHECKLIST SERAH TERIMA SISTEM (1 HALAMAN)
**KEMENTERIAN KELAUTAN DAN PERIKANAN REPUBLIK INDONESIA • PPID KKP**

---

| | |
| :--- | :--- |
| **Nama Sistem** | : Asisten Virtual WhatsApp & Portal Admin Monitoring PPID KKP |
| **Unit Pengelola** | : Pejabat Pengelola Informasi dan Dokumentasi (PPID) & Pusdatin KKP |
| **Tanggal Serah Terima** | : `... Desember 2026` |

---

### A. Kelengkapan Kode Sumber, Konfigurasi & Dokumentasi
- [ ] **Kode Aplikasi Utama:** `index.js`, `dashboardServer.js`, `chatTracker.js`, `ppidService.js`, `faq.json`, `package.json`.
- [ ] **Konfigurasi Server & PM2:** `ecosystem.config.js` (auto-restart 24/7) & template `.env.example`.
- [ ] **Skrip Operasional Windows:** `start_bot_dan_dashboard.bat` & `start_dashboard.bat`.
- [ ] **Dokumen Resmi:** `PANDUAN_SERAH_TERIMA_DASHBOARD_PPID.pdf` & `DRAF_PERMOHONAN_SERVER_PUSDATIN_PPID_KKP.pdf`.

### B. Kelengkapan Aset & Kredensial Produksi (Diserahkan Tertutup via `.env`)
- [ ] **Google Gemini API Key (`GEMINI_API_KEY`):** Sudah dialihkan ke akun resmi institusi KKP.
- [ ] **Nomor WhatsApp Dinas (`LocalAuth`):** Sesi WhatsApp Center resmi PPID KKP sudah tertaut (scan QR).
- [ ] **Daftar Nomor Petugas (`ADMIN_WA_NUMBER`):** Nomor WA petugas PPID penerima eskalasi & rekap jam 16.00 WIB.
- [ ] **Akun Dashboard (11 Akun RBAC):** Kata sandi baru sudah diatur di `.env` untuk `pusdatin_kkp` *(Full Access)*, `pimpinan_kkp` *(Read-Only)*, dan 9 Admin Unit Eselon I (`admin_ppid`, `admin_djpt`, `admin_djpb`, `admin_psdkp`, `admin_pkrl`, `admin_pdspkp`, `admin_bppsdm`, `admin_bppmhkp`, `admin_itjen`).

### C. Verifikasi Fungsi & Kesiapan Operasional Go-Live
- [ ] **Mode Produksi Aktif:** `OPERATIONAL_HOURS_24_HOURS_TESTING=false` (mengikuti jam kerja dinas & jam istirahat KKP).
- [ ] **Data Uji Coba Bersih:** Riwayat percobaan pada `rekap_harian.json` sudah diarsipkan/dibersihkan sebelum Go-Live.
- [ ] **Uji Alur Layanan Bot:** FAQ lokal, Gemini AI, eskalasi petugas, mode jeda chat manual petugas (`/bot`), penutupan sesi (`YA`/`SELESAI`), dan timer auto-close SKM 2026 (`SESSION_INACTIVITY_MINUTES=30/60`) berjalan normal.
- [ ] **Uji Portal Admin & RBAC:** Isolasi hak akses FAQ, Live Chat, Transkrip, serta unduh Rekap Harian 13 kolom (`.xlsx`/`.csv`) dapat diakses dari jaringan LAN/Wi-Fi kantor sesuai hak masing-masing unit.
- [ ] **Briefing Operator:** Staf PPID & perwakilan unit memahami cara kelola FAQ, pantau Live Chat, dan scan ulang QR jika sesi WhatsApp Web terputus.

---

| | |
| :--- | :--- |
| **Yang Menyerahkan (Tim Pengembang / Magang)** | **Yang Menerima (PIC PPID / Pusdatin KKP)** |
| | |
| | |
| **Nama:** `........................................` | **Nama:** `........................................` |
| **NIM / Instansi:** `..................................` | **NIP:** `.........................................` |
