# NOTA DINAS / DRAF PERMOHONAN DUKUNGAN INFRASTRUKTUR SERVER & DEPLOYMENT
**KEMENTERIAN KELAUTAN DAN PERIKANAN REPUBLIK INDONESIA**
**PEJABAT PENGELOLA INFORMASI DAN DOKUMENTASI (PPID)**

---

| | |
| :--- | :--- |
| **Yth.** | : Kepala Pusat Data, Statistik, dan Informasi (Pusdatin) KKP |
| **Dari** | : Pejabat Pengelola Informasi dan Dokumentasi (PPID) KKP / Biro Humas dan Kerja Sama |
| **Hal** | : Permohonan Fasilitasi Server (VM), Konfigurasi Jaringan, dan Dukungan Deployment Aplikasi *Asisten Virtual WhatsApp & Portal Admin Monitoring PPID KKP* |
| **Lampiran** | : 1 (satu) berkas Spesifikasi Teknis Server & Arsitektur Deployment |
| **Tanggal** | : `08 Desember 2026` |

---

Dengan hormat,

Dalam rangka meningkatkan kecepatan, ketepatan, dan kualitas pelayanan informasi publik kepada masyarakat melalui kanal WhatsApp Center resmi PPID Kementerian Kelautan dan Perikanan (KKP), telah selesai dikembangkan dan diuji coba aplikasi **Asisten Virtual WhatsApp & Portal Admin Monitoring PPID KKP** yang mencakup layanan:
1. Penjawab otomatis berbasis *Knowledge Base FAQ* terverifikasi dan *Generative AI* (Google Gemini API) yang tergrounding pada regulasi resmi KKP.
2. Eskalasi otomatis ke Petugas Layanan PPID KKP sesuai jam kerja dinas beserta pemantauan *Live Chat* dan transkrip percakapan secara *real-time* untuk Pimpinan Eselon.
3. Pencatatan otomatis, penutupan sesi disertai pengiriman tautan resmi Survei Kepuasan Masyarakat (SKM) 2026, serta rekapitulasi harian otomatis dalam format resmi register dinas 13 kolom (Excel `.xlsx` & `.csv`).

Sehubungan dengan rencana operasionalisasi resmi (*Go-Live*) aplikasi tersebut agar dapat berjalan secara stabil 24 jam nonstop dan diakses lintas divisi (baik melalui jaringan kabel LAN maupun Wi-Fi internal KKP), bersama ini kami mohon dukungan dan fasilitasi dari Pusat Data, Statistik, dan Informasi (Pusdatin) KKP berupa:
1. Penyediaan 1 (satu) unit *Virtual Machine (VM)* / Server internal KKP beserta akses instalasi awal.
2. Pengaturan IP Statis internal / Reverse Proxy HTTPS (`subdomain.kkp.go.id`) agar Portal Admin Dashboard dapat diakses secara aman dari perangkat LAN maupun Wi-Fi kantor tanpa terkendala pemisahan VLAN.
3. Dukungan pengelolaan kredensial API resmi kantor (*Google Gemini API Key* institusi) serta koordinasi persiapan Tahap 2 (*WhatsApp Business Cloud API* resmi Meta).

Rincian lengkap spesifikasi teknis server, kebutuhan jaringan, port, keamanan, serta rekomendasi pengembangan Tahap 2 terlampir pada dokumen ini.

Demikian permohonan ini kami sampaikan. Atas perhatian, dukungan, dan kerja sama Bapak/Ibu, kami ucapkan terima kasih.

---

| | |
| :--- | :--- |
| | Jakarta, `08 Desember 2026` |
| | **Pejabat Pengelola Informasi dan Dokumentasi (PPID) KKP** |
| | |
| | |
| | *(Tanda Tangan / TTE BSrE)* |
| | **Nama Pejabat Penandatangan** |
| | NIP. `........................` |

---

## LAMPIRAN: SPESIFIKASI TEKNIS SERVER & KEBUTUHAN DEPLOYMENT

### 1. Identitas Aplikasi
| Komponen | Keterangan |
| :--- | :--- |
| **Nama Aplikasi** | Asisten Virtual WhatsApp & Portal Admin Monitoring PPID KKP |
| **Fungsi Utama** | Layanan informasi publik otomatis WhatsApp, eskalasi helpdesk petugas, monitoring live chat Eselon, manajemen FAQ, dan rekap register dinas 13 kolom |
| **Runtime & Stack** | Node.js (v20 LTS / v22 LTS), `whatsapp-web.js` (Chromium headless), `@google/generative-ai`, `exceljs`, Native HTTP Server, PM2 Process Manager |
| **Penyimpanan Data** | File-based JSON & arsip Excel lokal (`faq.json`, `rekap_harian.json`, `rekap_export/`, `data/`) — tidak memerlukan server database terpisah |

### 2. Spesifikasi Server / Virtual Machine (VM) yang Dibutuhkan
| Parameter | Spesifikasi Minimal | Rekomendasi Produksi |
| :--- | :--- | :--- |
| **Sistem Operasi** | Ubuntu Server 22.04 LTS / Windows Server 2019+ | Ubuntu Server 24.04 LTS (64-bit) |
| **Prosesor (vCPU)** | 2 Core | 2–4 Core |
| **Memori (RAM)** | 4 GB *(dibutuhkan untuk Chromium headless)* | 4–8 GB |
| **Penyimpanan (Disk)** | 20 GB SSD | 40 GB SSD *(termasuk arsip Excel & log tahunan)* |
| **Ketersediaan** | Aktif 24 Jam / 7 Hari | Aktif 24/7 + auto-restart PM2 & backup harian |
| **Software Prasyarat** | Node.js v20+ LTS, PM2, Chromium/dependensi Puppeteer | Sama + Nginx Reverse Proxy |

### 3. Kebutuhan Jaringan, Port & Whitelist Firewall
| Arah Lalu Lintas | Tujuan / Port | Keterangan Penggunaan |
| :--- | :--- | :--- |
| **Inbound (Internal KKP)** | TCP Port `3000` (atau HTTPS `443` via Reverse Proxy Nginx -> `127.0.0.1:3000`) | Akses Portal Admin & Monitoring Dashboard dari jaringan **LAN maupun Wi-Fi KKP** (lintas VLAN internal) |
| **Outbound (Internet)** | HTTPS Port `443` ke `web.whatsapp.com`, `*.whatsapp.net`, `*.whatsapp.com` | Koneksi mesin pesan WhatsApp Center PPID KKP |
| **Outbound (Internet)** | HTTPS Port `443` ke `generativelanguage.googleapis.com` | Koneksi API kecerdasan buatan (Google Gemini API) |
| **Akses Administrasi** | SSH (`22`) / RDP (`3389`) terbatas untuk Tim Pusdatin | Maintenance, pemantauan PM2, dan scan ulang QR jika diperlukan |

### 4. Kebutuhan Aset & Kredensial Dinas (Pengganti Akun Uji Coba)
1. **Nomor WhatsApp Dinas Resmi PPID KKP:** Kartu SIM aktif yang dikelola unit PPID untuk menautkan sesi WhatsApp Center.
2. **Daftar Nomor WhatsApp Petugas PPID (`ADMIN_WA_NUMBER`):** Nomor petugas resmi penerima notifikasi eskalasi live chat dan rekap otomatis pukul 16.00 WIB.
3. **Google Gemini API Key Resmi KKP (`GEMINI_API_KEY`):** Terdaftar pada akun Google Cloud / AI Studio institusi KKP (disarankan mengaktifkan *billing* agar kuota tidak terkena batas gratis saat jam sibuk).
4. **Kredensial Login Dashboard Produksi (RBAC per Unit Eselon I):** Seluruh kata sandi akun `pusdatin_kkp` (*Full Access* satu-satunya), `pimpinan_kkp` (*Read-Only*), serta 9 akun admin masing-masing Unit Eselon I (`admin_ppid`, `admin_djpt`, `admin_djpb`, `admin_psdkp`, `admin_pkrl`, `admin_pdspkp`, `admin_bppsdm`, `admin_bppmhkp`, `admin_itjen`) akan diatur langsung oleh PIC Pusdatin pada berkas `.env` server.

### 5. Pengendalian Keamanan Aplikasi (Sudah Diterapkan)
* **Isolasi Hak Akses per Unit Eselon I (RBAC & UU PDP):** Hanya akun **Pusdatin KKP** yang memiliki akses penuh lintas unit & panel keamanan. Masing-masing akun Unit Eselon I dikunci di sisi server (*backend enforced*) sehingga hanya dapat mengelola FAQ milik unitnya sendiri, serta khusus 8 unit Eselon teknis juga terkunci pada *Live Chat*, *Transkrip*, dan *Rekapitulasi Harian (Excel/CSV)* sesuai unitnya untuk menjaga privasi data pelapor.
* **Autentikasi Terenkripsi:** Token sesi acak 64-karakter (`HttpOnly; SameSite=Lax`, kedaluwarsa 12 jam) dengan pembatasan percobaan login (*rate-limit*).
* **Halaman Login Bersih:** Tidak menampilkan informasi akun/password apa pun pada antarmuka login.
* **Proteksi Data & Excel:** Sanitasi *anti-formula injection* pada seluruh ekspor Excel/CSV dan pemisahan data pemohon di luar repositori kode (`.gitignore`).
* **Anti-Prompt Injection:** Isolasi input masyarakat pada prompt AI serta *grounding* ketat terhadap database resmi KKP.
* **Ketentuan Operasional Aman Fase 1:** Bot hanya beroperasi secara *inbound* (membalas pesan masuk masyarakat) dan tidak digunakan untuk *broadcast* massal.

### 6. Rencana Roadmap Tahap 2 (Migrasi ke WhatsApp Business Cloud API Resmi Meta)
Untuk keberlanjutan jangka panjang berstandar kementerian dengan **0% risiko pemblokiran (*banned*)**, tanpa ketergantungan pada browser Chromium/scan QR, serta berpeluang mendapatkan lencana resmi (*Official Business Account*), direkomendasikan persiapan Tahap 2 bersama Pusdatin KKP:
1. Verifikasi akun **Meta Business Portfolio** resmi Kementerian Kelautan dan Perikanan.
2. Penyediaan endpoint **HTTPS Webhook Publik** (contoh: `https://wa-ppid.kkp.go.id/webhook`) dengan sertifikat SSL resmi KKP.
3. *Catatan Biaya:* Pada WhatsApp Business Cloud API resmi Meta, percakapan layanan (*Service Conversations* — balasan terhadap pesan masuk masyarakat dalam 24 jam) **gratis tanpa biaya per percakapan** apabila diintegrasikan langsung ke Meta Cloud API.
4. *Efisiensi Pengembangan:* Seluruh mesin inti yang telah dibangun (database FAQ, logika AI Gemini, pelacakan & rekap 13 kolom, serta Portal Admin Dashboard) **100% dapat digunakan kembali** pada Tahap 2; penyesuaian hanya pada modul transport pengiriman/penerimaan pesan dan kotak balas petugas di Dashboard.

---
*Disusun sebagai dokumen pendukung serah terima proyek magang PPID KKP Tahun 2026.*
