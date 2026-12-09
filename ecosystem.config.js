// ==============================================================================
// KONFIGURASI PM2 PRODUKSI - BOT WHATSAPP & PORTAL ADMIN PPID KKP
// ==============================================================================
// Cara menjalankan di server produksi (Windows Server / Ubuntu Linux):
//   1. npm install -g pm2
//   2. pm2 start ecosystem.config.js
//   3. pm2 save
//   4. pm2 startup   (ikuti perintah yang muncul agar otomatis nyala saat reboot)
//
// Perintah harian operasional:
//   - Lihat status & RAM   : pm2 status
//   - Lihat log / scan QR  : pm2 logs ppid-kkp-whatsapp-bot --lines 100
//   - Restart layanan      : pm2 restart ppid-kkp-whatsapp-bot
//   - Hentikan layanan     : pm2 stop ppid-kkp-whatsapp-bot

module.exports = {
    apps: [
        {
            name: 'ppid-kkp-whatsapp-bot',
            script: './index.js',
            instances: 1,              // Wajib 1 instance (sesi WhatsApp LocalAuth tunggal)
            exec_mode: 'fork',
            autorestart: true,         // Otomatis nyala kembali jika proses crash
            watch: false,              // Jangan watch file JSON agar tidak restart saat FAQ diedit
            max_memory_restart: '1G',  // Restart bersih otomatis jika penggunaan RAM Chromium > 1 GB
            restart_delay: 5000,       // Jeda 5 detik sebelum restart otomatis
            kill_timeout: 10000,
            time: true,
            out_file: './logs/ppid-bot-out.log',
            error_file: './logs/ppid-bot-error.log',
            merge_logs: true,
            env: {
                NODE_ENV: 'production',
                TZ: 'Asia/Jakarta'
            }
        }
    ]
};
