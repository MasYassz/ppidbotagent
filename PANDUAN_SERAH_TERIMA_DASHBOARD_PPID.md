# BUKU PANDUAN SERAH TERIMA & OPERASIONAL SISTEM
## PORTAL ADMIN DATABASE & ASISTEN VIRTUAL WHATSAPP PPID KKP
**Kementerian Kelautan dan Perikanan Republik Indonesia**

Dokumen ini disusun sebagai petunjuk operasional dan panduan serah terima (*handover documentation*) pengelolaan sistem Asisten Virtual WhatsApp PPID KKP bagi tim Pengelola Informasi dan Dokumentasi (PPID) serta Pusat Data, Statistik, dan Informasi (Pusdatin) KKP.

---

### 1. RINGKASAN SISTEM & ARSITEKTUR

Asisten Virtual WhatsApp PPID KKP merupakan inovasi layanan permohonan informasi publik otomatis berbasis kecerdasan buatan (*Generative AI & Deterministic RAG*). 

Untuk memastikan keberlanjutan layanan bagi staf non-teknis, sistem telah dilengkapi dengan **Portal Admin Web Mandiri** yang dapat diakses melalui browser (Google Chrome/Edge) tanpa memerlukan keahlian pemrograman koding.

*Spesifikasi Arsitektur:*
* *Mesin Chat:* Node.js, WhatsApp-Web.js, Google Gemini API
* *Mesin Knowledge Base:* 2-Layer Hybrid (FAQ Layer 1 Deterministic + Gemini AI Layer 2)
* *Portal Admin Web:* Native HTTP Server + ExcelJS Engine (Port 3000)
* *Mekanisme Sinkronisasi:* **Live Hot-Reload** (Setiap perubahan di dashboard otomatis aktif di WhatsApp seketika tanpa perlu restart).

---

### 2. CARA MENJALANKAN SISTEM (1-KLIK)

Sistem dirancang sangat praktis agar dapat dijalankan oleh siapa pun:

#### Opsi A: Menjalankan Bot Sekaligus Portal Admin (Rekomendasi Operasional)
1. Buka folder proyek di komputer server.
2. Cukup klik ganda (*double-click*) file:
   `start_bot_dan_dashboard.bat`
3. Jendela konsol akan otomatis menjalankan:
   * Mesin Bot WhatsApp (scan QR jika pertama kali).
   * Portal Admin Web di alamat: **`http://localhost:3000`**.
4. Biarkan jendela tersebut tetap terbuka di latar belakang (*background*).

#### Opsi B: Menjalankan Portal Admin Saja (Khusus Edit / Upload Data)
Jika hanya ingin memperbarui FAQ dari laptop staf lain tanpa menyalakan WhatsApp:
1. Klik ganda file:
   `start_dashboard.bat`
2. Buka browser ke alamat: **`http://localhost:3000`**.

---

### 3. PANDUAN PENGGUNAAN PORTAL ADMIN & MONITORING WEB (`http://localhost:3000`)

Portal Admin telah ditingkatkan dengan standar keamanan Pusdatin KKP dan dilengkapi fitur pemantauan sesi Live Chat langsung untuk Pimpinan Eselon:

#### A. Autentikasi & Keamanan Akses (Standar Pusdatin KKP)
Setiap pengguna wajib melakukan login sebelum dapat mengakses menu dashboard. Akun dinas resmi yang telah dikonfigurasi:
* *Administrator PPID:*
  * Username: `admin_ppid`
  * Password: `PpidKKP2026!`
  * Hak Akses: Penuh (Kelola FAQ, Impor/Ekspor Excel, Pantau Live Chat, Backup).
* *Pimpinan Eselon:*
  * Username: `pimpinan_kkp`
  * Password: `BahariMaju2026!`
  * Hak Akses: Monitoring Live Chat, Transkrip Percakapan, Rekapitulasi Harian.
* *Tim Keamanan Pusdatin:*
  * Username: `pusdatin_kkp`
  * Password: `PusdatinSecure2026!`
  * Hak Akses: Audit Keamanan, Manajemen Jaringan, dan Administrasi Sistem.

*Catatan Keamanan:* Sesi login dilindungi token enkripsi 64-karakter dengan masa berlaku 12 jam (sesuai jam dinas kerja) dan cookie `HttpOnly; SameSite=Lax`.

---

#### B. Pemantauan Sesi Live Chat Real-Time (Khusus Pimpinan Eselon)
Melalui tab **💬 Pantau Live Chat (Eselon)**, pimpinan dapat memantau seluruh obrolan masyarakat secara langsung:
1. *Indikator Status Antrean:*
   * 🟢 **Live Chat Petugas:** Pemohon yang sedang aktif terhubung dan berdialog langsung dengan petugas helpdesk manusia (CS_MODE).
   * 🟡 **Menunggu Petugas (Pending):** Pemohon yang permohonannya dialihkan ke petugas dan sedang menunggu respon jawaban.
   * 🔵 **Asisten AI:** Pemohon yang sedang dilayani secara otomatis oleh kecerdasan buatan.
   * ⚪ **Selesai:** Sesi konsultasi yang telah ditutup dan tuntas.
2. *Fitur Live Stream (Auto-Refresh 4 Detik):*
   * Dilengkapi sakelar *Auto-Refresh* dengan indikator hijau berkedip yang otomatis memperbarui status tanpa perlu me-refresh halaman browser manual.
3. *Transkrip Obrolan Lengkap:*
   * Klik tombol **👁️ Transkrip** pada kartu pemohon untuk membuka dialog lengkap (balon chat hijau pemohon, balon biru AI, dan balon emas petugas).
   * Pimpinan dapat melihat profil pemohon (Nama, Instansi, No. WhatsApp, Email, ID Tracking).
   * Dilengkapi tombol pintas **💬 Buka Chat di WhatsApp** untuk langsung menuju ke ruang chat jika diperlukan tindak lanjut khusus.

---

#### C. Melihat dan Mencari FAQ
1. Buka tab **📑 Knowledge Base FAQ**.
2. Pada kolom pencarian (*search box*), ketik kata kunci yang ingin dicari (misalnya: *beasiswa*, *magang*, *alat tangkap*, *jam kerja*).
3. Anda juga dapat memfilter berdasarkan unit pembina melalui dropdown **Semua Unit Eselon I** (Setjen, DJPB, DJPT, PSDKP, PKRL, PDSPKP, BPPSDM).
4. Tabel akan menyaring data secara seketika (*real-time filter*).

#### D. Menambah FAQ Baru Lewat Form Web
1. Klik tombol **➕ Tambah FAQ**.
2. Masukkan variasi kata kunci yang sering ditanyakan masyarakat (pisahkan dengan koma).
   *Contoh:* `lokasi ppid, alamat kkp, kantor ppid, dimana gedung kkp`
3. Pilih Unit Eselon I pembina terkait.
4. Tuliskan teks jawaban resmi bot. Mendukung format WhatsApp:
   * `*teks tebal*`
   * `_teks miring_`
   * Emoji (🏢, 🕰️, 📞)
   * Tautan link website resmi (https://...)
5. Klik tombol **💾 Simpan Data**.
6. *Selesai!* Bot WhatsApp seketika bisa menjawab pertanyaan tersebut.

#### E. Mengedit atau Menghapus FAQ
1. Cari FAQ yang ingin diubah pada tabel.
2. Klik tombol **✏️ Edit** untuk mengubah teks jawaban atau menambahkan kata kunci baru, lalu klik **Simpan**.
3. Klik tombol **🗑️ Hapus** jika informasi tersebut sudah tidak berlaku.

#### F. Upload / Import Database dari File Excel (.xlsx)
Staf PPID dapat menyusun puluhan FAQ baru langsung di Microsoft Excel, lalu mengunggahnya ke bot:
1. Klik tombol **📄 Template Excel** untuk mengunduh template resmi kolom KKP.
2. Buka file Excel tersebut, lalu isi baris data (Kata Kunci, Pertanyaan, Jawaban Resmi, Eselon).
3. Di Portal Admin, klik tombol **📤 Import File**.
4. Pilih file Excel (.xlsx) atau JSON (.json).
5. Pilih metode impor (*Append* / *Replace*), lalu klik **🚀 Mulai Impor Data**.
6. Sistem otomatis membaca, memvalidasi baris, dan menerapkannya ke bot dalam hitungan detik.

#### G. Mengunduh Cadangan Database (Export Excel & JSON)
* Klik tombol **📥 Download Excel** untuk mengunduh seluruh database aktif saat ini ke format Excel yang rapi lengkap dengan kop resmi dan statistik.
* File cadangan (*backup otomatis*) juga selalu tersimpan di folder `rekap_export/` setiap kali ada proses edit atau upload.

---

### 4. PENGAMANAN & CADANGAN OTOMATIS (FAIL-SAFE)

Sistem dirancang dengan proteksi data tingkat tinggi agar database tidak pernah hilang atau rusak:
* *Zero Data Loss:* Setiap kali staf melakukan penambahan, pengeditan, atau pengunggahan Excel, sistem secara otomatis membuat salinan cadangan (*backup copy*) di folder:
  `rekap_export/faq_backup_[TANGGAL-WAKTU]_[AKSI].json`
* *Rollback Mudah:* Jika staf salah mengunggah file yang keliru, tim Pusdatin dapat dengan mudah mengembalikan data cukup dengan mengganti `faq.json` dengan salah satu file cadangan di folder `rekap_export/`.

---

### 5. STRUKTUR BERKAS UTAMA UNTUK TIM IT PUSDATIN

| Nama Berkas / Folder | Deskripsi & Fungsi |
| :--- | :--- |
| `dashboardServer.js` | Modul backend web server portal admin (Port 3000) dan REST API. |
| `faq.json` | Basis data utama seluruh pertanyaan dan jawaban bot WhatsApp. |
| `index.js` | Program utama Asisten Virtual WhatsApp PPID KKP. |
| `chatTracker.js` | Modul pencatatan percakapan, deduplikasi sesi, dan pembuat laporan Excel jam 16:00 WIB. |
| `ppidService.js` | Modul integrasi permohonan informasi publik e-PPID dan survei IKM. |
| `start_bot_dan_dashboard.bat` | Skrip otomatisasi 1-klik untuk menyalakan Bot WA dan Dashboard bersamaan. |
| `start_dashboard.bat` | Skrip otomatisasi 1-klik untuk menyalakan Dashboard saja. |
| `rekap_export/` | Folder arsip laporan harian Excel jam 16:00 WIB dan berkas cadangan database FAQ. |

---

### 6. KONTAK & CATATAN PERAWATAN

* *Pemeliharaan Token/Kunci API:* Kunci Gemini API tersimpan di berkas `.env` (`GEMINI_API_KEY`). Jika kuota habis, dapat diperbarui di berkas tersebut tanpa mengubah kode program.
* *Nomor WhatsApp Admin:* Daftar nomor admin penerima eskalasi petugas dan rekap harian dapat disesuaikan pada variabel `ADMIN_PHONES` di berkas `index.js`.

*Disusun dengan penuh dedikasi oleh Tim Magang Inovasi Layanan Publik Digital PPID KKP 2026.*
