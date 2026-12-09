/**
 * ====================================================================
 * PORTAL ADMIN & MONITORING LIVE CHAT PPID KKP
 * ====================================================================
 * Modul web server mandiri untuk staf PPID, Pimpinan Eselon, dan Pusdatin KKP.
 * 
 * Fitur Utama:
 * 1. Peningkatan Keamanan Autentikasi (Pusdatin): Login multi-role, session token, cookie HttpOnly.
 * 2. Pemantauan Sesi Live Chat Pemohon (Eselon): Monitoring real-time, status antrean, & transkrip percakapan.
 * 3. Manajemen Knowledge Base Visual: Tambah, edit, hapus FAQ instan tanpa koding.
 * 4. Impor & Ekspor Data: Upload Excel (.xlsx) / JSON, unduh template resmi dinas.
 * 5. Sinkronisasi Hot-Reload: Setiap pembaruan langsung aktif di bot WhatsApp tanpa restart.
 * ====================================================================
 */

require('dotenv').config();
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const ExcelJS = require('exceljs');
const tracker = require('./chatTracker');

const PORT = process.env.DASHBOARD_PORT || process.env.PORT || 3000;
const FAQ_PATH = path.join(__dirname, 'faq.json');
const BACKUP_DIR = path.join(__dirname, 'rekap_export');
const REKAP_FILE = path.join(__dirname, 'rekap_harian.json');

// Pastikan direktori backup tersedia
if (!fs.existsSync(BACKUP_DIR)) {
    try {
        fs.mkdirSync(BACKUP_DIR, { recursive: true });
    } catch (e) {}
}

/**
 * ====================================================================
 * 🔒 MODUL KEAMANAN & AUTENTIKASI PUSDATIN KKP (RBAC PER UNIT ESELON I)
 * ====================================================================
 * - PUSDATIN (role: 'pusdatin', eselonScope: 'ALL') -> SATU-SATUNYA AKSES FULL
 * - Pimpinan (role: 'pimpinan', eselonScope: 'ALL') -> Read-Only (Pantau Semua Unit)
 * - Admin Unit Eselon I (role: 'eselon_admin', eselonScope: '<UNIT>') ->
 *   HANYA dapat tambah/edit/hapus/upload FAQ milik unit Eselon-nya sendiri.
 */
const ESELON_CANONICAL_MAP = [
    { scope: 'Setjen / PPID', aliases: ['setjen / ppid', 'setjen', 'ppid', 'sekretariat jenderal', 'humas', 'biro', 'umum'] },
    { scope: 'DJPT', aliases: ['djpt', 'ditjen perikanan tangkap', 'perikanan tangkap', 'tangkap'] },
    { scope: 'DJPB', aliases: ['djpb', 'ditjen perikanan budidaya', 'ditjen perikanan budi daya', 'perikanan budidaya', 'perikanan budi daya', 'budidaya', 'budi daya'] },
    { scope: 'PSDKP', aliases: ['psdkp', 'ditjen psdkp', 'pengawasan', 'ditjen pengawasan'] },
    { scope: 'PKRL', aliases: ['pkrl', 'ditjen pkrl', 'ruang laut', 'pengelolaan kelautan'] },
    { scope: 'PDSPKP', aliases: ['pdspkp', 'ditjen pdspkp', 'daya saing', 'penguatan daya saing'] },
    { scope: 'BPPSDM', aliases: ['bppsdm', 'bppsdm kp', 'bpsdm', 'pendidikan', 'pelatihan', 'penyuluhan'] },
    { scope: 'BPPMHKP', aliases: ['bppmhkp', 'bkipm', 'mutu', 'karantina', 'pengendalian mutu'] },
    { scope: 'Itjen', aliases: ['itjen', 'inspektorat', 'inspektorat jenderal', 'wbs'] }
];

function normalizeEselonScope(rawEselon) {
    if (!rawEselon || typeof rawEselon !== 'string') return 'Setjen / PPID';
    const trimmed = rawEselon.trim();
    if (!trimmed) return 'Setjen / PPID';
    const lower = trimmed.toLowerCase();
    for (const entry of ESELON_CANONICAL_MAP) {
        if (lower === entry.scope.toLowerCase()) return entry.scope;
    }
    for (const entry of ESELON_CANONICAL_MAP) {
        if (entry.aliases.some(a => lower === a || lower.includes(a))) {
            return entry.scope;
        }
    }
    return trimmed;
}

const USERS = [
    // 1. SATU-SATUNYA AKUN FULL ACCESS: PUSDATIN KKP
    {
        username: process.env.DASHBOARD_PUSDATIN_USER || 'pusdatin_kkp',
        password: process.env.DASHBOARD_PUSDATIN_PASS || 'PusdatinSecure2026!',
        role: 'pusdatin',
        eselonScope: 'ALL',
        isFullAccess: true,
        displayName: 'Tim Pusdatin KKP (Full Access)'
    },
    // 2. PIMPINAN ESELON (READ-ONLY MONITORING SEMUA UNIT)
    {
        username: process.env.DASHBOARD_LEADER_USER || 'pimpinan_kkp',
        password: process.env.DASHBOARD_LEADER_PASS || 'BahariMaju2026!',
        role: 'pimpinan',
        eselonScope: 'ALL',
        isFullAccess: false,
        displayName: 'Pimpinan Eselon KKP (Pantau)'
    },
    // 3. AKUN ADMIN PER UNIT ESELON I (TERKUNCI HANYA KE UNIT MASING-MASING)
    {
        username: process.env.DASHBOARD_ADMIN_USER || 'admin_ppid',
        password: process.env.DASHBOARD_ADMIN_PASS || 'PpidKKP2026!',
        role: 'eselon_admin',
        eselonScope: 'Setjen / PPID',
        isFullAccess: false,
        displayName: 'Admin Unit Setjen / PPID'
    },
    {
        username: process.env.DASHBOARD_DJPT_USER || 'admin_djpt',
        password: process.env.DASHBOARD_DJPT_PASS || 'DjptKKP2026!',
        role: 'eselon_admin',
        eselonScope: 'DJPT',
        isFullAccess: false,
        displayName: 'Admin Unit DJPT (Perikanan Tangkap)'
    },
    {
        username: process.env.DASHBOARD_DJPB_USER || 'admin_djpb',
        password: process.env.DASHBOARD_DJPB_PASS || 'DjpbKKP2026!',
        role: 'eselon_admin',
        eselonScope: 'DJPB',
        isFullAccess: false,
        displayName: 'Admin Unit DJPB (Perikanan Budidaya)'
    },
    {
        username: process.env.DASHBOARD_PSDKP_USER || 'admin_psdkp',
        password: process.env.DASHBOARD_PSDKP_PASS || 'PsdkpKKP2026!',
        role: 'eselon_admin',
        eselonScope: 'PSDKP',
        isFullAccess: false,
        displayName: 'Admin Unit Ditjen PSDKP'
    },
    {
        username: process.env.DASHBOARD_PKRL_USER || 'admin_pkrl',
        password: process.env.DASHBOARD_PKRL_PASS || 'PkrlKKP2026!',
        role: 'eselon_admin',
        eselonScope: 'PKRL',
        isFullAccess: false,
        displayName: 'Admin Unit Ditjen PKRL'
    },
    {
        username: process.env.DASHBOARD_PDSPKP_USER || 'admin_pdspkp',
        password: process.env.DASHBOARD_PDSPKP_PASS || 'PdspkpKKP2026!',
        role: 'eselon_admin',
        eselonScope: 'PDSPKP',
        isFullAccess: false,
        displayName: 'Admin Unit Ditjen PDSPKP'
    },
    {
        username: process.env.DASHBOARD_BPPSDM_USER || 'admin_bppsdm',
        password: process.env.DASHBOARD_BPPSDM_PASS || 'BppsdmKKP2026!',
        role: 'eselon_admin',
        eselonScope: 'BPPSDM',
        isFullAccess: false,
        displayName: 'Admin Unit BPPSDM KP'
    },
    {
        username: process.env.DASHBOARD_BPPMHKP_USER || 'admin_bppmhkp',
        password: process.env.DASHBOARD_BPPMHKP_PASS || 'BppmhkpKKP2026!',
        role: 'eselon_admin',
        eselonScope: 'BPPMHKP',
        isFullAccess: false,
        displayName: 'Admin Unit BPPMHKP'
    },
    {
        username: process.env.DASHBOARD_ITJEN_USER || 'admin_itjen',
        password: process.env.DASHBOARD_ITJEN_PASS || 'ItjenKKP2026!',
        role: 'eselon_admin',
        eselonScope: 'Itjen',
        isFullAccess: false,
        displayName: 'Admin Unit Inspektorat Jenderal (Itjen)'
    }
];

function isFullAccessUser(user) {
    return Boolean(user && user.role === 'pusdatin' && user.eselonScope === 'ALL');
}

function canUserModifyEselon(user, targetEselon) {
    if (!user || !user.role) return false;
    if (isFullAccessUser(user)) return true;
    if (user.role === 'eselon_admin' && user.eselonScope) {
        return normalizeEselonScope(targetEselon) === normalizeEselonScope(user.eselonScope);
    }
    return false;
}

/**
 * Hak pantau Live Chat, Transkrip & Rekapitulasi Harian lintas unit:
 * - PUSDATIN (Full Access), Pimpinan Eselon (Read-Only), dan PPID Utama (Setjen / PPID)
 *   dapat memantau & memfilter seluruh unit Eselon I.
 * - 8 Unit Eselon I teknis lainnya (DJPT, DJPB, PSDKP, PKRL, PDSPKP, BPPSDM, BPPMHKP, Itjen)
 *   terkunci otomatis hanya untuk melihat sesi milik unitnya sendiri (UU PDP & kerahasiaan aduan).
 */
function canMonitorAllUnits(user) {
    if (!user || !user.role) return false;
    if (user.role === 'pusdatin' || user.role === 'pimpinan') return true;
    if (user.role === 'eselon_admin' && normalizeEselonScope(user.eselonScope) === 'Setjen / PPID') {
        return true;
    }
    return false;
}

function resolveEffectiveMonitorEselon(user, requestedEselon = '') {
    if (!canMonitorAllUnits(user)) {
        return normalizeEselonScope(user && user.eselonScope ? user.eselonScope : 'Setjen / PPID');
    }
    const cleanReq = (requestedEselon || '').trim();
    if (!cleanReq || cleanReq.toUpperCase() === 'ALL') return null; // null = semua unit
    return normalizeEselonScope(cleanReq);
}

// Penyimpanan sesi aktif (Token -> Data Sesi)
const activeSessions = new Map();
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // Sesi berlaku 12 jam

function parseCookies(req) {
    const list = {};
    const rc = req.headers.cookie;
    if (rc) {
        rc.split(';').forEach(cookie => {
            const parts = cookie.split('=');
            if (parts.length >= 2) {
                list[parts.shift().trim()] = decodeURIComponent(parts.join('='));
            }
        });
    }
    return list;
}

function getAuthenticatedUser(req, parsedUrl = null) {
    // 1. Cek Header Authorization: Bearer <token>
    const authHeader = req.headers.authorization;
    let token = null;
    if (authHeader && authHeader.startsWith('Bearer ')) {
        token = authHeader.substring(7).trim();
    }

    // 2. Cek Cookie ppid_session jika tidak ada di header
    if (!token) {
        const cookies = parseCookies(req);
        token = cookies['ppid_session'];
    }

    // 3. Cek Query Param token jika ada (misal unduhan langsung via browser)
    if (!token && parsedUrl && parsedUrl.searchParams) {
        token = parsedUrl.searchParams.get('token');
    }

    if (!token) return null;

    const session = activeSessions.get(token);
    if (!session) return null;

    // Periksa masa kadaluarsa sesi
    if (Date.now() > session.expiresAt) {
        activeSessions.delete(token);
        return null;
    }

    return session.user;
}

/**
 * Verifikasi peran pengguna (Role-Based Access Control / RBAC)
 * - Role 'pusdatin' memiliki izin penuh (FULL ACCESS) ke seluruh unit Eselon I.
 * - Role 'eselon_admin' hanya memiliki izin modifikasi FAQ untuk unit eselonScope miliknya.
 * - Role 'pimpinan' hanya memiliki izin pantau / baca (Read-Only).
 */
function checkUserRole(user, allowedRoles = ['pusdatin', 'eselon_admin']) {
    if (!user || !user.role) return false;
    return allowedRoles.includes(user.role);
}

/**
 * Sanitasi karakter formula untuk mencegah CSV / Excel Formula Injection (CWE-1236)
 * Menambahkan petik tunggal jika string diawali simbol formula: =, +, -, @, tab, newline
 */
function sanitizeExcelValue(val) {
    if (val === null || val === undefined) return '';
    const str = String(val);
    if (/^[\=\+\-\@\t\r]/.test(str)) {
        return `'${str}`;
    }
    return str;
}

/**
 * ====================================================================
 * 💬 KONEKTOR SUMBER DATA LIVE CHAT DARI MESIN BOT
 * ====================================================================
 */
let liveChatDataSource = null;

function setLiveChatDataSource(source) {
    liveChatDataSource = source;
    console.log('[DASHBOARD] Live Chat Data Source berhasil terhubung dengan mesin bot WhatsApp.');
}

/**
 * Deteksi Alamat IP Lokal untuk Akses Antar-Divisi dalam Jaringan Kantor (LAN/Wi-Fi)
 */
function getLocalIpList() {
    const interfaces = os.networkInterfaces();
    const addresses = [];
    for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name]) {
            if (iface.family === 'IPv4' && !iface.internal) {
                addresses.push(iface.address);
            }
        }
    }
    return addresses;
}

/**
 * Baca database FAQ dari faq.json
 */
function readFaqFile() {
    try {
        if (!fs.existsSync(FAQ_PATH)) {
            fs.writeFileSync(FAQ_PATH, '[]', 'utf8');
            return [];
        }
        const raw = fs.readFileSync(FAQ_PATH, 'utf8');
        return JSON.parse(raw);
    } catch (err) {
        console.error('[DASHBOARD] Gagal membaca faq.json:', err.message);
        return [];
    }
}

/**
 * Tulis database ke faq.json dengan cadangan otomatis
 */
function writeFaqFileWithBackup(data, reason = 'update') {
    try {
        if (fs.existsSync(FAQ_PATH)) {
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
            const backupFile = path.join(BACKUP_DIR, `faq_backup_${timestamp}_${reason}.json`);
            fs.copyFileSync(FAQ_PATH, backupFile);
        }
        fs.writeFileSync(FAQ_PATH, JSON.stringify(data, null, 2), 'utf8');
        return true;
    } catch (err) {
        console.error('[DASHBOARD] Gagal menulis faq.json:', err.message);
        return false;
    }
}

/**
 * Parse JSON request body dengan limit ukuran aman
 * Standar API JSON dibatasi 1MB, upload file besar diberi batas eksplisit hingga 50MB.
 */
function parseRequestBody(req, maxBytes = 1024 * 1024) {
    return new Promise((resolve, reject) => {
        let body = '';
        let length = 0;
        let rejected = false;

        req.on('data', chunk => {
            if (rejected) return;
            length += chunk.length;
            if (length > maxBytes) {
                rejected = true;
                req.destroy();
                return reject(new Error(`Ukuran payload terlalu besar (Maksimal ${Math.round(maxBytes / (1024 * 1024))}MB)`));
            }
            body += chunk;
        });
        req.on('end', () => {
            if (rejected) return;
            if (!body) return resolve({});
            try {
                const parsed = JSON.parse(body);
                resolve(parsed);
            } catch (e) {
                resolve({ rawBody: body });
            }
        });
        req.on('error', err => {
            if (!rejected) reject(err);
        });
    });
}

/**
 * Generate File Excel Database FAQ Lengkap
 */
async function generateFaqExcelWorkbook(faqList) {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'PPID KKP Dashboard Admin';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet('Knowledge Base FAQ', {
        views: [{ showGridLines: true }]
    });

    sheet.columns = [
        { key: 'no', width: 6 },
        { key: 'keywords', width: 35 },
        { key: 'pertanyaan', width: 35 },
        { key: 'answer', width: 65 },
        { key: 'kategori', width: 18 },
        { key: 'eselon', width: 22 }
    ];

    sheet.mergeCells('A1:F1');
    const r1 = sheet.getCell('A1');
    r1.value = 'DATABASE KNOWLEDGE BASE FAQ - ASISTEN VIRTUAL PPID KKP';
    r1.font = { name: 'Segoe UI', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
    r1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A2540' } };
    r1.alignment = { vertical: 'middle', horizontal: 'center' };
    sheet.getRow(1).height = 32;

    const r2 = sheet.getRow(2);
    r2.values = ['No', 'Kata Kunci (Koma)', 'Topik / Pertanyaan', 'Jawaban Resmi Bot', 'Kategori', 'Unit Eselon I'];
    r2.height = 25;
    r2.eachCell(cell => {
        cell.font = { name: 'Segoe UI', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF005082' } };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });

    let rowNum = 3;
    faqList.forEach((item, idx) => {
        const row = sheet.getRow(rowNum);
        const kwText = Array.isArray(item.keywords) ? item.keywords.join(', ') : (item.keywords || '');
        const ansText = item.answer || item.jawaban || '';
        const qText = item.pertanyaan || item.topik || '-';
        const catText = item.kategori || 'Informasi';
        const eselonText = item.eselon || 'Setjen / PPID';

        row.values = [
            idx + 1,
            sanitizeExcelValue(kwText),
            sanitizeExcelValue(qText),
            sanitizeExcelValue(ansText),
            sanitizeExcelValue(catText),
            sanitizeExcelValue(eselonText)
        ];
        row.height = 42;
        row.eachCell((cell, colIdx) => {
            cell.font = { name: 'Segoe UI', size: 9.5 };
            cell.alignment = { vertical: 'top', wrapText: true };
            if (colIdx === 1 || colIdx === 5 || colIdx === 6) {
                cell.alignment = { vertical: 'top', horizontal: 'center', wrapText: true };
            }
        });
        rowNum++;
    });

    return workbook;
}

/**
 * Generate File Excel Template Kosong untuk Upload FAQ
 */
async function generateFaqTemplateWorkbook() {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Template Upload FAQ', {
        views: [{ showGridLines: true }]
    });

    sheet.columns = [
        { key: 'no', width: 6 },
        { key: 'keywords', width: 35 },
        { key: 'pertanyaan', width: 35 },
        { key: 'answer', width: 65 },
        { key: 'kategori', width: 18 },
        { key: 'eselon', width: 22 }
    ];

    sheet.mergeCells('A1:F1');
    const r1 = sheet.getCell('A1');
    r1.value = 'TEMPLATE RESMI IMPORT FAQ - PPID KEMENTERIAN KELAUTAN DAN PERIKANAN';
    r1.font = { name: 'Segoe UI', size: 12, bold: true, color: { argb: 'FFFFFFFF' } };
    r1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A2540' } };
    r1.alignment = { vertical: 'middle', horizontal: 'center' };
    sheet.getRow(1).height = 30;

    const rHeader = sheet.getRow(2);
    rHeader.values = ['No', 'Kata Kunci (Koma)', 'Topik / Pertanyaan', 'Jawaban Resmi Bot', 'Kategori', 'Unit Eselon I'];
    rHeader.height = 25;
    rHeader.eachCell(cell => {
        cell.font = { name: 'Segoe UI', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF005082' } };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });

    const r2 = sheet.getRow(3);
    r2.values = [
        1,
        'pentaru, beasiswa kkp, daftar taruna kkp, kuliah kkp',
        'Pendaftaran Beasiswa Pendidikan KKP',
        'Halo #SahabatBahari,\n\nPendaftaran beasiswa dan penerimaan taruna baru KKP dapat diakses melalui portal resmi:\n🌐 https://pentaru.kkp.go.id\n\nSalam hormat.',
        'Informasi',
        'BPPSDM'
    ];
    r2.height = 50;

    return workbook;
}

/**
 * ====================================================================
 * ROUTER & HTTP REQUEST HANDLER
 * ====================================================================
 */
async function handleRequest(req, res) {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;
    const method = req.method.toUpperCase();

    // CORS Headers
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    if (method === 'OPTIONS') {
        res.writeHead(204);
        return res.end();
    }

    // ==========================================
    // 1. ENDPOINT AUTENTIKASI: LOGIN (POST /api/auth/login)
    // ==========================================
    if (pathname === '/api/auth/login' && method === 'POST') {
        try {
            const body = await parseRequestBody(req, 100 * 1024);
            const { username, password } = body;

            const user = USERS.find(u => 
                u.username === (username || '').trim() && 
                u.password === (password || '')
            );

            if (!user) {
                res.writeHead(401, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({ 
                    success: false, 
                    message: 'Nama Pengguna (Username) atau Kata Sandi salah.' 
                }));
            }

            // Buat secure session token
            const token = crypto.randomBytes(32).toString('hex');
            const sessionData = {
                user: {
                    username: user.username,
                    role: user.role,
                    eselonScope: user.eselonScope || 'ALL',
                    isFullAccess: Boolean(user.isFullAccess),
                    canMonitorAll: canMonitorAllUnits(user),
                    displayName: user.displayName
                },
                createdAt: Date.now(),
                expiresAt: Date.now() + SESSION_TTL_MS
            };
            activeSessions.set(token, sessionData);

            res.setHeader('Set-Cookie', `ppid_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200`);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({
                success: true,
                message: 'Login berhasil! Selamat datang di Portal PPID KKP.',
                token: token,
                user: sessionData.user
            }));
        } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: err.message }));
        }
    }

    // ==========================================
    // 2. ENDPOINT AUTENTIKASI: LOGOUT (POST /api/auth/logout)
    // ==========================================
    if (pathname === '/api/auth/logout' && method === 'POST') {
        const authHeader = req.headers.authorization;
        let token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.substring(7).trim() : null;
        if (!token) {
            const cookies = parseCookies(req);
            token = cookies['ppid_session'];
        }

        if (token) {
            activeSessions.delete(token);
        }

        res.setHeader('Set-Cookie', 'ppid_session=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ success: true, message: 'Anda telah berhasil keluar dari sistem.' }));
    }

    // ==========================================
    // 3. ENDPOINT AUTENTIKASI: STATUS USER (GET /api/auth/me)
    // ==========================================
    if (pathname === '/api/auth/me' && method === 'GET') {
        const user = getAuthenticatedUser(req);
        if (!user) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: 'Belum login atau sesi telah berakhir.' }));
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ success: true, user }));
    }

    // ==========================================
    // 4. ENDPOINT MONITORING SISTEM (GET /api/status)
    // ==========================================
    if (pathname === '/api/status' && method === 'GET') {
        const faqList = readFaqFile();
        let totalRecords = 0;
        let todayDate = new Date().toISOString().split('T')[0];
        try {
            if (fs.existsSync(REKAP_FILE)) {
                const rekap = JSON.parse(fs.readFileSync(REKAP_FILE, 'utf8'));
                todayDate = rekap.date || todayDate;
                totalRecords = Object.keys(rekap.records || {}).length;
            }
        } catch (e) {}

        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({
            status: 'online',
            service: 'Asisten Virtual WhatsApp PPID KKP',
            totalFaq: faqList.length,
            todayDate: todayDate,
            todayRecords: totalRecords,
            networkIps: getLocalIpList(),
            port: PORT,
            timestamp: new Date().toISOString()
        }));
    }

    // ==========================================
    // 5. ENDPOINT LIVE CHAT: DAFTAR SESI PEMOHON (GET /api/livechat/sessions)
    // ==========================================
    if (pathname === '/api/livechat/sessions' && method === 'GET') {
        const user = getAuthenticatedUser(req);
        if (!user) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: 'Autentikasi diperlukan. Harap login.' }));
        }

        const requestedDate = (parsedUrl.searchParams.get('date') || 'today').trim();
        const requestedEselon = (parsedUrl.searchParams.get('eselon') || '').trim();
        const effectiveEselonFilter = resolveEffectiveMonitorEselon(user, requestedEselon);
        const allowAllUnits = canMonitorAllUnits(user);

        let todayDate = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
        let parsedRekap = { date: todayDate, records: {}, archive: {} };
        try {
            if (fs.existsSync(REKAP_FILE)) {
                const raw = fs.readFileSync(REKAP_FILE, 'utf8');
                parsedRekap = JSON.parse(raw);
                todayDate = parsedRekap.date || todayDate;
            }
        } catch (e) {}

        const todayRecordsObj = parsedRekap.records || {};
        const archiveObj = parsedRekap.archive || {};

        const countMatchingBucket = (recsObj) => {
            const vals = Object.values(recsObj || {});
            if (!effectiveEselonFilter) return vals.length;
            return vals.filter(r => normalizeEselonScope(r.eselon) === effectiveEselonFilter).length;
        };

        // Susun daftar tanggal yang tersedia (hari ini + semua tanggal arsip, urut terbaru)
        const dateMap = new Map();
        dateMap.set(todayDate, {
            date: todayDate,
            count: countMatchingBucket(todayRecordsObj),
            isToday: true
        });
        for (const [archDate, archRecs] of Object.entries(archiveObj)) {
            if (!archDate) continue;
            if (!dateMap.has(archDate)) {
                dateMap.set(archDate, {
                    date: archDate,
                    count: countMatchingBucket(archRecs),
                    isToday: archDate === todayDate
                });
            }
        }
        const availableDates = Array.from(dateMap.values()).sort((a, b) => b.date.localeCompare(a.date));

        const activeCsPhones = liveChatDataSource && typeof liveChatDataSource.getActiveCsUsers === 'function'
            ? liveChatDataSource.getActiveCsUsers()
            : [];

        const mapRecordsForDate = (recsObj, dateStr, isTodayBucket) => {
            return Object.entries(recsObj || {}).map(([recKey, r]) => {
                const cleanPhone = (r.cleanPhone || (r.phone ? r.phone.replace(/\D/g, '') : '')).toString();
                const isLiveCs = isTodayBucket && (activeCsPhones.includes(cleanPhone) || (r.sumberJawaban === 'MANUSIA' && !r.isClosed));
                const isPending = isTodayBucket && ((r.status || '').toLowerCase() === 'pending');

                let statusLabel = 'Selesai';
                if (isLiveCs) statusLabel = 'Live Chat Petugas';
                else if (isPending) statusLabel = 'Menunggu Petugas';
                else if (r.sumberJawaban === 'BOT') statusLabel = 'Asisten AI';

                // Parsing fallback timestamp dari string tanggal jika record lama belum punya field timestamp
                let ts = Number(r.timestamp) || 0;
                if (!ts && dateStr) {
                    const parsedTs = Date.parse(`${dateStr}T00:00:00+07:00`);
                    if (!Number.isNaN(parsedTs)) ts = parsedTs;
                }

                return {
                    id: r.id || recKey,
                    sessionDate: dateStr,
                    phone: r.phone || cleanPhone,
                    cleanPhone: cleanPhone,
                    nama: r.nama || '-',
                    email: r.email || '-',
                    instansi: r.instansi || 'Perseorangan',
                    trackingId: r.trackingId || '-',
                    waktu: r.waktu || dateStr,
                    timestamp: ts,
                    status: statusLabel,
                    isLiveCs: isLiveCs,
                    isPending: isPending,
                    eselon: normalizeEselonScope(r.eselon),
                    pertanyaan: r.pertanyaan || '-',
                    jawaban: r.jawaban || '-',
                    sumberJawaban: r.sumberJawaban || 'BOT',
                    isClosed: isTodayBucket ? Boolean(r.isClosed) : true
                };
            });
        };

        let sessions = [];
        let selectedDate = todayDate;
        if (requestedDate === 'all') {
            selectedDate = 'all';
            sessions.push(...mapRecordsForDate(todayRecordsObj, todayDate, true));
            for (const [archDate, archRecs] of Object.entries(archiveObj)) {
                if (archDate === todayDate) continue;
                sessions.push(...mapRecordsForDate(archRecs, archDate, false));
            }
        } else if (requestedDate === 'today' || requestedDate === todayDate) {
            selectedDate = todayDate;
            sessions = mapRecordsForDate(todayRecordsObj, todayDate, true);
        } else {
            selectedDate = requestedDate;
            sessions = mapRecordsForDate(archiveObj[requestedDate] || {}, requestedDate, false);
        }

        // Enforced filter & isolasi Unit Eselon I
        if (effectiveEselonFilter) {
            sessions = sessions.filter(s => s.eselon === effectiveEselonFilter);
        }

        // Urutkan: yang sedang Live / Pending paling atas, lalu kronologis terbaru
        sessions.sort((a, b) => {
            if (a.isLiveCs && !b.isLiveCs) return -1;
            if (!a.isLiveCs && b.isLiveCs) return 1;
            if (a.isPending && !b.isPending) return -1;
            if (!a.isPending && b.isPending) return 1;
            if ((b.timestamp || 0) !== (a.timestamp || 0)) return (b.timestamp || 0) - (a.timestamp || 0);
            return (b.sessionDate || '').localeCompare(a.sessionDate || '');
        });

        const summary = {
            total: sessions.length,
            liveCsCount: sessions.filter(s => s.isLiveCs).length,
            pendingCount: sessions.filter(s => s.isPending).length,
            doneCount: sessions.filter(s => !s.isLiveCs && !s.isPending).length
        };

        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({
            success: true,
            date: todayDate,
            selectedDate,
            selectedEselon: effectiveEselonFilter || 'ALL',
            canMonitorAll: allowAllUnits,
            monitorScope: allowAllUnits ? 'ALL' : user.eselonScope,
            availableDates,
            summary,
            data: sessions
        }));
    }

    // ==========================================
    // 6. ENDPOINT LIVE CHAT: TRANSKRIP DIALOG (GET /api/livechat/transcript)
    // ==========================================
    if (pathname === '/api/livechat/transcript' && method === 'GET') {
        const user = getAuthenticatedUser(req);
        if (!user) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: 'Autentikasi diperlukan.' }));
        }

        const targetPhone = (parsedUrl.searchParams.get('phone') || '').replace(/\D/g, '');
        const targetSessionId = (parsedUrl.searchParams.get('sessionId') || '').trim();
        const targetDate = (parsedUrl.searchParams.get('date') || '').trim();
        if (!targetPhone && !targetSessionId) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: 'Parameter phone wajib diisi.' }));
        }

        let messages = [];
        let applicant = null;
        let isArchivedLookup = false;

        // Cari data profil & sesi pemohon di rekap_harian.json (hari ini maupun arsip hari sebelumnya)
        try {
            if (fs.existsSync(REKAP_FILE)) {
                const rekap = JSON.parse(fs.readFileSync(REKAP_FILE, 'utf8'));
                const todayDate = rekap.date || '';
                const archiveObj = rekap.archive || {};

                const matchRecordInBucket = (bucketObj) => {
                    const entries = Object.entries(bucketObj || {});
                    if (targetSessionId) {
                        const byId = entries.find(([key, r]) => (r.id || key) === targetSessionId);
                        if (byId) return byId[1];
                    }
                    if (targetPhone) {
                        const matchingPhone = entries
                            .map(([, r]) => r)
                            .filter(r => {
                                const cp = (r.cleanPhone || (r.phone ? r.phone.replace(/\D/g, '') : '')).toString();
                                return cp === targetPhone;
                            });
                        if (matchingPhone.length > 0) {
                            matchingPhone.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
                            return matchingPhone[0];
                        }
                    }
                    return null;
                };

                let found = null;
                if (targetDate && targetDate !== 'today' && targetDate !== 'all' && targetDate !== todayDate) {
                    found = matchRecordInBucket(archiveObj[targetDate]);
                    isArchivedLookup = true;
                } else {
                    found = matchRecordInBucket(rekap.records);
                    if (!found) {
                        // Cari mundur di arsip tanggal sebelumnya (terbaru ke terlama)
                        const archDatesDesc = Object.keys(archiveObj).sort((a, b) => b.localeCompare(a));
                        for (const d of archDatesDesc) {
                            const hit = matchRecordInBucket(archiveObj[d]);
                            if (hit) {
                                found = hit;
                                isArchivedLookup = true;
                                break;
                            }
                        }
                    }
                }

                // Enforced isolasi Transkrip per Unit Eselon I (UU PDP & kerahasiaan aduan)
                if (!canMonitorAllUnits(user)) {
                    const userUnit = normalizeEselonScope(user.eselonScope);
                    const foundUnit = found ? normalizeEselonScope(found.eselon) : null;
                    if (!found || foundUnit !== userUnit) {
                        res.writeHead(403, { 'Content-Type': 'application/json' });
                        return res.end(JSON.stringify({
                            success: false,
                            message: `Akses ditolak: Akun unit ${userUnit} tidak diizinkan membuka transkrip milik unit ${foundUnit || 'lain'}.`
                        }));
                    }
                }

                // Ambil riwayat chat multi-turn dari memory HANYA untuk sesi aktif hari ini (bukan arsip hari lalu)
                if (!isArchivedLookup && (!found || !found.isClosed) && targetPhone && liveChatDataSource && typeof liveChatDataSource.getUserChatHistory === 'function') {
                    const rawHistory = liveChatDataSource.getUserChatHistory(targetPhone);
                    if (Array.isArray(rawHistory) && rawHistory.length > 0) {
                        messages = rawHistory.map(m => ({
                            role: m.role === 'user' ? 'user' : 'bot',
                            text: m.text,
                            timestamp: m.timestamp ? new Date(m.timestamp).toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB' : ''
                        }));
                    }
                }

                if (found) {
                    applicant = {
                        nama: found.nama || '-',
                        email: found.email || '-',
                        instansi: found.instansi || 'Perseorangan',
                        phone: found.phone || targetPhone,
                        trackingId: found.trackingId || '-',
                        status: found.status,
                        eselon: found.eselon,
                        waktu: found.waktu
                    };

                    // Jika memory kosong atau sedang melihat sesi arsip/tertutup, rekonstruksi dialog dari record rekap
                    if (messages.length === 0) {
                        if (found.pertanyaan) {
                            messages.push({
                                role: 'user',
                                text: found.pertanyaan,
                                timestamp: found.waktu || ''
                            });
                        }
                        if (found.jawaban) {
                            messages.push({
                                role: found.sumberJawaban === 'MANUSIA' ? 'officer' : 'bot',
                                text: found.jawaban,
                                timestamp: found.waktu || ''
                            });
                        }
                    }
                }
            }
        } catch (e) {}

        if (!applicant) {
            applicant = {
                nama: 'Pemohon',
                email: '-',
                instansi: 'Perseorangan',
                phone: targetPhone,
                trackingId: '-'
            };
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({
            success: true,
            applicant,
            messages
        }));
    }

    // ==========================================
    // 7. ENDPOINT GET ALL FAQ (DAFTAR FAQ) - PROTECTED
    // ==========================================
    if (pathname === '/api/faq' && method === 'GET') {
        const user = getAuthenticatedUser(req);
        if (!user) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: 'Autentikasi diperlukan. Harap login terlebih dahulu.' }));
        }

        const faqList = readFaqFile();
        const search = (parsedUrl.searchParams.get('q') || '').toLowerCase().trim();

        const enriched = faqList.map((item, idx) => {
            const normalizedEselon = normalizeEselonScope(item.eselon);
            return {
                ...item,
                _index: idx,
                eselon: normalizedEselon,
                canEdit: canUserModifyEselon(user, normalizedEselon)
            };
        });

        let filtered = enriched;
        if (search) {
            filtered = enriched.filter(item => {
                const kwStr = Array.isArray(item.keywords) ? item.keywords.join(' ') : (item.keywords || '');
                const ansStr = item.answer || item.jawaban || '';
                return kwStr.toLowerCase().includes(search) || ansStr.toLowerCase().includes(search);
            });
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({
            success: true,
            total: faqList.length,
            count: filtered.length,
            userScope: user.eselonScope || 'ALL',
            isFullAccess: isFullAccessUser(user),
            data: filtered
        }));
    }

    // ==========================================
    // 8. ENDPOINT TAMBAH FAQ BARU (POST /api/faq) - PROTECTED (PUSDATIN FULL / ESELON OWN UNIT ONLY)
    // ==========================================
    if (pathname === '/api/faq' && method === 'POST') {
        const user = getAuthenticatedUser(req);
        if (!user) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: 'Autentikasi diperlukan. Harap login.' }));
        }

        if (!checkUserRole(user, ['pusdatin', 'eselon_admin'])) {
            res.writeHead(403, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: 'Akses ditolak: Akun dengan peran ini hanya memiliki izin pantau (Read-Only).' }));
        }

        try {
            const body = await parseRequestBody(req, 1024 * 1024);
            let { keywords, answer, pertanyaan, kategori, eselon } = body;

            if (!keywords || !answer) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({ success: false, message: 'Kata Kunci dan Jawaban wajib diisi.' }));
            }

            let kwArray = Array.isArray(keywords)
                ? keywords.map(k => k.trim().toLowerCase()).filter(Boolean)
                : keywords.split(',').map(k => k.trim().toLowerCase()).filter(Boolean);

            if (kwArray.length === 0) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({ success: false, message: 'Minimal masukkan 1 kata kunci.' }));
            }

            // Enforced RBAC Unit Eselon I
            let resolvedEselon;
            if (isFullAccessUser(user)) {
                resolvedEselon = normalizeEselonScope(eselon || 'Setjen / PPID');
            } else {
                const requestedEselon = eselon && eselon.trim() ? normalizeEselonScope(eselon) : user.eselonScope;
                if (!canUserModifyEselon(user, requestedEselon)) {
                    res.writeHead(403, { 'Content-Type': 'application/json' });
                    return res.end(JSON.stringify({
                        success: false,
                        message: `Akses ditolak: Akun unit ${user.eselonScope} tidak diizinkan menambahkan FAQ untuk unit ${requestedEselon}.`
                    }));
                }
                resolvedEselon = user.eselonScope;
            }

            const faqList = readFaqFile();
            const newFaq = {
                keywords: kwArray,
                answer: answer.trim(),
                eselon: resolvedEselon
            };
            if (pertanyaan) newFaq.pertanyaan = pertanyaan.trim();
            if (kategori) newFaq.kategori = kategori.trim();

            faqList.unshift(newFaq);
            const ok = writeFaqFileWithBackup(faqList, 'add');

            if (!ok) {
                res.writeHead(500, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({ success: false, message: 'Gagal menyimpan ke basis data.' }));
            }

            res.writeHead(201, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({
                success: true,
                message: `FAQ baru untuk unit ${resolvedEselon} berhasil ditambahkan dan langsung aktif di bot!`,
                data: newFaq
            }));
        } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: err.message }));
        }
    }

    // ==========================================
    // 9. ENDPOINT UPDATE FAQ (PUT /api/faq/:index) - PROTECTED (PUSDATIN FULL / ESELON OWN UNIT ONLY)
    // ==========================================
    if (pathname.startsWith('/api/faq/') && method === 'PUT') {
        const user = getAuthenticatedUser(req);
        if (!user) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: 'Autentikasi diperlukan. Harap login.' }));
        }

        if (!checkUserRole(user, ['pusdatin', 'eselon_admin'])) {
            res.writeHead(403, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: 'Akses ditolak: Akun dengan peran ini hanya memiliki izin pantau (Read-Only).' }));
        }

        const idxStr = pathname.replace('/api/faq/', '');
        const targetIdx = parseInt(idxStr, 10);

        try {
            const body = await parseRequestBody(req, 1024 * 1024);
            let { keywords, answer, pertanyaan, kategori, eselon } = body;

            const faqList = readFaqFile();
            if (isNaN(targetIdx) || targetIdx < 0 || targetIdx >= faqList.length) {
                res.writeHead(404, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({ success: false, message: 'Data FAQ tidak ditemukan.' }));
            }

            const existingEselon = normalizeEselonScope(faqList[targetIdx].eselon);
            if (!canUserModifyEselon(user, existingEselon)) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({
                    success: false,
                    message: `Akses ditolak: Akun unit ${user.eselonScope} tidak diizinkan mengubah FAQ milik unit ${existingEselon}.`
                }));
            }

            if (!isFullAccessUser(user) && eselon !== undefined && eselon && normalizeEselonScope(eselon) !== user.eselonScope) {
                res.writeHead(403, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({
                    success: false,
                    message: `Akses ditolak: Akun unit ${user.eselonScope} tidak dapat memindahkan FAQ ke unit ${normalizeEselonScope(eselon)}.`
                }));
            }

            let kwArray = Array.isArray(keywords)
                ? keywords.map(k => k.trim().toLowerCase()).filter(Boolean)
                : (keywords ? keywords.split(',').map(k => k.trim().toLowerCase()).filter(Boolean) : faqList[targetIdx].keywords);

            faqList[targetIdx].keywords = kwArray;
            if (answer) faqList[targetIdx].answer = answer.trim();
            if (pertanyaan !== undefined) faqList[targetIdx].pertanyaan = pertanyaan ? pertanyaan.trim() : undefined;
            if (kategori !== undefined) faqList[targetIdx].kategori = kategori ? kategori.trim() : undefined;
            faqList[targetIdx].eselon = isFullAccessUser(user)
                ? (eselon ? normalizeEselonScope(eselon) : existingEselon)
                : user.eselonScope;

            const ok = writeFaqFileWithBackup(faqList, 'edit');
            if (!ok) {
                res.writeHead(500, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({ success: false, message: 'Gagal memperbarui data FAQ.' }));
            }

            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({
                success: true,
                message: 'Data FAQ berhasil diperbarui!',
                data: faqList[targetIdx]
            }));
        } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: err.message }));
        }
    }

    // ==========================================
    // 10. ENDPOINT HAPUS FAQ (DELETE /api/faq/:index) - PROTECTED (PUSDATIN FULL / ESELON OWN UNIT ONLY)
    // ==========================================
    if (pathname.startsWith('/api/faq/') && method === 'DELETE') {
        const user = getAuthenticatedUser(req);
        if (!user) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: 'Autentikasi diperlukan. Harap login.' }));
        }

        if (!checkUserRole(user, ['pusdatin', 'eselon_admin'])) {
            res.writeHead(403, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: 'Akses ditolak: Akun dengan peran ini hanya memiliki izin pantau (Read-Only).' }));
        }

        const idxStr = pathname.replace('/api/faq/', '');
        const targetIdx = parseInt(idxStr, 10);

        const faqList = readFaqFile();
        if (isNaN(targetIdx) || targetIdx < 0 || targetIdx >= faqList.length) {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: 'Data FAQ tidak ditemukan.' }));
        }

        const existingEselon = normalizeEselonScope(faqList[targetIdx].eselon);
        if (!canUserModifyEselon(user, existingEselon)) {
            res.writeHead(403, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({
                success: false,
                message: `Akses ditolak: Akun unit ${user.eselonScope} tidak diizinkan menghapus FAQ milik unit ${existingEselon}.`
            }));
        }

        const removed = faqList.splice(targetIdx, 1);
        const ok = writeFaqFileWithBackup(faqList, 'delete');

        if (!ok) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: 'Gagal menghapus data FAQ.' }));
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({
            success: true,
            message: 'FAQ berhasil dihapus!',
            removed: removed[0]
        }));
    }

    // ==========================================
    // 11. ENDPOINT UPLOAD / IMPORT EXCEL & JSON (POST /api/faq/upload) - PROTECTED (PUSDATIN FULL / ESELON OWN UNIT ONLY)
    // ==========================================
    if (pathname === '/api/faq/upload' && method === 'POST') {
        const user = getAuthenticatedUser(req);
        if (!user) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: 'Autentikasi diperlukan. Harap login.' }));
        }

        if (!checkUserRole(user, ['pusdatin', 'eselon_admin'])) {
            res.writeHead(403, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: 'Akses ditolak: Akun dengan peran ini hanya memiliki izin pantau (Read-Only).' }));
        }

        try {
            const body = await parseRequestBody(req, 50 * 1024 * 1024);
            const { fileName, fileBase64, mode = 'append' } = body;

            if (!fileBase64) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({ success: false, message: 'File tidak ditemukan dalam request.' }));
            }

            const buffer = Buffer.from(fileBase64, 'base64');
            const isExcel = (fileName && (fileName.endsWith('.xlsx') || fileName.endsWith('.xls'))) || buffer.slice(0, 4).toString('hex') === '504b0304';
            const isJson = fileName && fileName.endsWith('.json');

            let parsedNewFaq = [];

            if (isExcel) {
                const workbook = new ExcelJS.Workbook();
                await workbook.xlsx.load(buffer);
                const worksheet = workbook.worksheets[0];

                if (!worksheet) {
                    res.writeHead(400, { 'Content-Type': 'application/json' });
                    return res.end(JSON.stringify({ success: false, message: 'Worksheet Excel tidak ditemukan.' }));
                }

                let headerRowIndex = 1;
                let kwCol = 2;
                let ansCol = 4;
                let qCol = 3;
                let catCol = 5;
                let eselonCol = 6;

                worksheet.eachRow((row, rowNumber) => {
                    const rowValues = row.values;
                    if (Array.isArray(rowValues)) {
                        rowValues.forEach((val, colIdx) => {
                            const str = (val || '').toString().toLowerCase();
                            if (str.includes('kunci') || str.includes('keyword')) {
                                headerRowIndex = rowNumber;
                                kwCol = colIdx;
                            }
                            if (str.includes('jawab') || str.includes('answer')) {
                                ansCol = colIdx;
                            }
                            if (str.includes('tanya') || str.includes('topik') || str.includes('pertanyaan')) {
                                qCol = colIdx;
                            }
                            if (str.includes('kategori')) {
                                catCol = colIdx;
                            }
                            if (str.includes('eselon')) {
                                eselonCol = colIdx;
                            }
                        });
                    }
                });

                worksheet.eachRow((row, rowNumber) => {
                    if (rowNumber <= headerRowIndex) return;

                    const kwRaw = row.getCell(kwCol).value;
                    const ansRaw = row.getCell(ansCol).value;
                    const qRaw = row.getCell(qCol).value;
                    const catRaw = row.getCell(catCol).value;
                    const eselonRaw = row.getCell(eselonCol).value;

                    if (!kwRaw || !ansRaw) return;

                    const kwText = typeof kwRaw === 'object' && kwRaw.text ? kwRaw.text : kwRaw.toString();
                    const ansText = typeof ansRaw === 'object' && ansRaw.text ? ansRaw.text : ansRaw.toString();

                    const kwArray = kwText.split(/[,;\n]/).map(k => k.trim().toLowerCase()).filter(Boolean);
                    if (kwArray.length === 0 || !ansText.trim()) return;

                    const item = {
                        keywords: kwArray,
                        answer: ansText.trim()
                    };
                    if (qRaw) item.pertanyaan = qRaw.toString().trim();
                    if (catRaw) item.kategori = catRaw.toString().trim();
                    if (eselonRaw) item.eselon = eselonRaw.toString().trim();

                    parsedNewFaq.push(item);
                });
            } else if (isJson) {
                const jsonText = buffer.toString('utf8');
                const rawParsed = JSON.parse(jsonText);
                if (Array.isArray(rawParsed)) {
                    parsedNewFaq = rawParsed.filter(item => item && (item.keywords || item.kata_kunci) && (item.answer || item.jawaban));
                } else if (rawParsed && Array.isArray(rawParsed.data)) {
                    parsedNewFaq = rawParsed.data.filter(item => item && (item.keywords || item.kata_kunci) && (item.answer || item.jawaban));
                }
            } else {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({ success: false, message: 'Format file tidak didukung. Harap unggah file .xlsx atau .json.' }));
            }

            if (parsedNewFaq.length === 0) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({ success: false, message: 'Tidak ada baris data valid yang dapat dibaca dari file tersebut.' }));
            }

            // Enforced RBAC Unit Eselon I pada proses Upload / Import:
            // - Pusdatin (Full Access): bebas mengimpor FAQ untuk unit mana pun & replace seluruh DB.
            // - Admin Unit Eselon I:
            //   1. Jika ada baris yang secara eksplisit mencantumkan unit Eselon LAIN -> TOLAK (403).
            //   2. Baris yang kolom eselon-nya kosong otomatis dikunci ke unit user.eselonScope.
            //   3. Jika mode === 'replace', HANYA menimpa FAQ milik unit user.eselonScope saja
            //      (FAQ milik unit Eselon lain tetap 100% aman dan tidak tersentuh!).
            const sanitizedImportFaq = [];
            for (let i = 0; i < parsedNewFaq.length; i++) {
                const rawItem = parsedNewFaq[i];
                const rawKw = rawItem.keywords || rawItem.kata_kunci;
                const kwArray = Array.isArray(rawKw)
                    ? rawKw.map(k => String(k).trim().toLowerCase()).filter(Boolean)
                    : String(rawKw || '').split(/[,;\n]/).map(k => k.trim().toLowerCase()).filter(Boolean);
                const ansText = String(rawItem.answer || rawItem.jawaban || '').trim();
                if (kwArray.length === 0 || !ansText) continue;

                const explicitEselon = rawItem.eselon ? String(rawItem.eselon).trim() : '';
                let finalEselon;
                if (isFullAccessUser(user)) {
                    finalEselon = normalizeEselonScope(explicitEselon || 'Setjen / PPID');
                } else {
                    if (explicitEselon) {
                        const normalizedRowEselon = normalizeEselonScope(explicitEselon);
                        if (!canUserModifyEselon(user, normalizedRowEselon)) {
                            res.writeHead(403, { 'Content-Type': 'application/json' });
                            return res.end(JSON.stringify({
                                success: false,
                                message: `Akses ditolak pada baris #${i + 1}: Akun unit ${user.eselonScope} tidak diizinkan mengunggah FAQ milik unit ${normalizedRowEselon}. Pastikan seluruh baris pada file hanya untuk unit ${user.eselonScope}.`
                            }));
                        }
                    }
                    finalEselon = user.eselonScope;
                }

                const cleanItem = {
                    keywords: kwArray,
                    answer: ansText,
                    eselon: finalEselon
                };
                if (rawItem.pertanyaan || rawItem.topik) cleanItem.pertanyaan = String(rawItem.pertanyaan || rawItem.topik).trim();
                if (rawItem.kategori) cleanItem.kategori = String(rawItem.kategori).trim();
                sanitizedImportFaq.push(cleanItem);
            }

            if (sanitizedImportFaq.length === 0) {
                res.writeHead(400, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({ success: false, message: 'Tidak ada baris data valid yang dapat dibaca dari file tersebut.' }));
            }

            const currentFaq = readFaqFile();
            let finalFaq;
            if (mode === 'replace') {
                if (isFullAccessUser(user)) {
                    finalFaq = sanitizedImportFaq;
                } else {
                    // Pertahankan seluruh FAQ milik unit Eselon lain, hanya timpa milik unit sendiri
                    const otherUnitsFaq = currentFaq.filter(item => normalizeEselonScope(item.eselon) !== user.eselonScope);
                    finalFaq = [...sanitizedImportFaq, ...otherUnitsFaq];
                }
            } else {
                finalFaq = [...sanitizedImportFaq, ...currentFaq];
            }

            const ok = writeFaqFileWithBackup(finalFaq, 'import_upload');
            if (!ok) {
                res.writeHead(500, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({ success: false, message: 'Gagal menyimpan hasil impor ke basis data.' }));
            }

            const scopeMsg = isFullAccessUser(user) ? 'seluruh unit' : `unit ${user.eselonScope}`;
            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({
                success: true,
                message: `Berhasil mengimpor ${sanitizedImportFaq.length} data FAQ baru (${scopeMsg})! Total FAQ aktif sekarang: ${finalFaq.length}`,
                importedCount: sanitizedImportFaq.length,
                totalCount: finalFaq.length
            }));
        } catch (err) {
            console.error('[DASHBOARD] Error upload:', err);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: 'Gagal memproses file upload: ' + err.message }));
        }
    }

    // ==========================================
    // 12. ENDPOINT DOWNLOAD EXCEL LENGKAP (GET /api/faq/export-excel) - PROTECTED
    // ==========================================
    if (pathname === '/api/faq/export-excel' && method === 'GET') {
        const user = getAuthenticatedUser(req);
        if (!user) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: 'Autentikasi diperlukan. Harap login.' }));
        }

        try {
            const faqList = readFaqFile();
            const workbook = await generateFaqExcelWorkbook(faqList);
            const dateStr = new Date().toISOString().split('T')[0];
            const filename = `Database_FAQ_PPID_KKP_${dateStr}.xlsx`;

            res.writeHead(200, {
                'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'Content-Disposition': `attachment; filename="${filename}"`
            });
            await workbook.xlsx.write(res);
            return res.end();
        } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: err.message }));
        }
    }

    // ==========================================
    // 12b. ENDPOINT DOWNLOAD REKAP HARIAN EXCEL (GET /api/rekap/export-excel) - PROTECTED
    // ==========================================
    if (pathname === '/api/rekap/export-excel' && method === 'GET') {
        const user = getAuthenticatedUser(req, parsedUrl);
        if (!user) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: 'Autentikasi diperlukan. Harap login.' }));
        }

        try {
            const rawDate = (parsedUrl.searchParams.get('date') || '').trim();
            const targetDate = (rawDate && rawDate !== 'today' && rawDate !== 'all') ? rawDate : null;
            const requestedEselon = (parsedUrl.searchParams.get('eselon') || '').trim();
            const effectiveEselon = resolveEffectiveMonitorEselon(user, requestedEselon);
            const recapResult = await tracker.generateExcelRecap(targetDate, effectiveEselon);

            if (!fs.existsSync(recapResult.filePath)) {
                res.writeHead(404, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({ success: false, message: 'File rekap Excel belum tersedia.' }));
            }

            const fileBuffer = fs.readFileSync(recapResult.filePath);
            res.writeHead(200, {
                'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'Content-Disposition': `attachment; filename="${recapResult.fileName}"`,
                'Content-Length': fileBuffer.length
            });
            return res.end(fileBuffer);
        } catch (err) {
            console.error('[REKAP-EXPORT] Error export rekap Excel:', err);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: err.message }));
        }
    }

    // ==========================================
    // 12c. ENDPOINT DOWNLOAD REKAP HARIAN CSV (GET /api/rekap/export-csv) - PROTECTED
    // ==========================================
    if (pathname === '/api/rekap/export-csv' && method === 'GET') {
        const user = getAuthenticatedUser(req, parsedUrl);
        if (!user) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: 'Autentikasi diperlukan. Harap login.' }));
        }

        try {
            const rawDate = (parsedUrl.searchParams.get('date') || '').trim();
            const targetDate = (rawDate && rawDate !== 'today' && rawDate !== 'all') ? rawDate : null;
            const requestedEselon = (parsedUrl.searchParams.get('eselon') || '').trim();
            const effectiveEselon = resolveEffectiveMonitorEselon(user, requestedEselon);
            const recapResult = await tracker.generateExcelRecap(targetDate, effectiveEselon);
            const csvFileName = recapResult.fileName.replace(/\.xlsx$/, '.csv');

            if (!fs.existsSync(recapResult.csvPath)) {
                res.writeHead(404, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({ success: false, message: 'File rekap CSV belum tersedia.' }));
            }

            const fileBuffer = fs.readFileSync(recapResult.csvPath);
            res.writeHead(200, {
                'Content-Type': 'text/csv; charset=utf-8',
                'Content-Disposition': `attachment; filename="${csvFileName}"`,
                'Content-Length': fileBuffer.length
            });
            return res.end(fileBuffer);
        } catch (err) {
            console.error('[REKAP-EXPORT] Error export rekap CSV:', err);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: err.message }));
        }
    }

    // ==========================================
    // 12d. ENDPOINT RINGKASAN REKAP HARIAN (GET /api/rekap/summary) - PROTECTED
    // ==========================================
    if (pathname === '/api/rekap/summary' && method === 'GET') {
        const user = getAuthenticatedUser(req, parsedUrl);
        if (!user) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: 'Autentikasi diperlukan. Harap login.' }));
        }

        try {
            const rekapData = tracker.loadRekapData();
            const todayStr = rekapData.date || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
            const requestedDate = (parsedUrl.searchParams.get('date') || 'today').trim();
            const requestedEselon = (parsedUrl.searchParams.get('eselon') || '').trim();
            const effectiveEselon = resolveEffectiveMonitorEselon(user, requestedEselon);
            const allowAllUnits = canMonitorAllUnits(user);
            const archiveObj = rekapData.archive || {};

            let records = [];
            let selectedDate = todayStr;
            if (requestedDate === 'today' || requestedDate === todayStr) {
                selectedDate = todayStr;
                records = Object.values(rekapData.records || {});
            } else {
                selectedDate = requestedDate;
                records = Object.values(archiveObj[requestedDate] || {});
            }

            if (effectiveEselon) {
                records = records.filter(r => normalizeEselonScope(r.eselon) === effectiveEselon);
            }

            records.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

            const totalRecords = records.length;
            const totalInformasi = records.filter(r => (r.kategori || '').toLowerCase() === 'informasi').length;
            const totalPengaduan = records.filter(r => (r.kategori || '').toLowerCase() === 'pengaduan').length;
            const totalDone = records.filter(r => (r.status || '').toLowerCase() === 'done').length;
            const totalPending = records.filter(r => (r.status || '').toLowerCase() === 'pending').length;
            const totalManusia = records.filter(r => r.sumberJawaban === 'MANUSIA').length;
            const totalBot = records.filter(r => r.sumberJawaban !== 'MANUSIA' && (r.status || '').toLowerCase() === 'done').length;

            const countBucket = (obj) => {
                const vals = Object.values(obj || {});
                if (!effectiveEselon) return vals.length;
                return vals.filter(r => normalizeEselonScope(r.eselon) === effectiveEselon).length;
            };

            const archiveDates = Object.keys(archiveObj).sort((a, b) => b.localeCompare(a));
            const availableDates = [
                { date: todayStr, count: countBucket(rekapData.records), isToday: true },
                ...archiveDates
                    .filter(d => d !== todayStr)
                    .map(d => ({ date: d, count: countBucket(archiveObj[d]), isToday: false }))
            ];

            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({
                success: true,
                todayDate: todayStr,
                selectedDate,
                selectedEselon: effectiveEselon || 'ALL',
                canMonitorAll: allowAllUnits,
                monitorScope: allowAllUnits ? 'ALL' : user.eselonScope,
                totalRecords,
                totalInformasi,
                totalPengaduan,
                totalDone,
                totalPending,
                totalManusia,
                totalBot,
                archiveDates,
                availableDates,
                records: records.map((r, i) => ({
                    no: i + 1,
                    idTracking: r.trackingId || '-',
                    waktu: r.waktu || '-',
                    nama: r.nama || '-',
                    instansi: r.instansi || 'Perseorangan',
                    pertanyaan: r.pertanyaan || '-',
                    eselon: normalizeEselonScope(r.eselon),
                    status: (r.status || '').toLowerCase() === 'pending' ? 'Dalam Proses' : 'Selesai',
                    verifikator: r.sumberJawaban === 'MANUSIA' ? 'Petugas PPID' : 'Bot AI PPID'
                }))
            }));
        } catch (err) {
            console.error('[REKAP-SUMMARY] Error get summary:', err);
            res.writeHead(500, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: err.message }));
        }
    }

    // ==========================================
    // 13. ENDPOINT DOWNLOAD TEMPLATE EXCEL (GET /api/faq/template-excel)
    // ==========================================
    if (pathname === '/api/faq/template-excel' && method === 'GET') {
        try {
            const workbook = await generateFaqTemplateWorkbook();
            const filename = `Template_Upload_FAQ_PPID_KKP.xlsx`;

            res.writeHead(200, {
                'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'Content-Disposition': `attachment; filename="${filename}"`
            });
            await workbook.xlsx.write(res);
            return res.end();
        } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: err.message }));
        }
    }

    // ==========================================
    // 14. ENDPOINT BACKUP JSON (GET /api/faq/backup-json) - PROTECTED
    // ==========================================
    if (pathname === '/api/faq/backup-json' && method === 'GET') {
        const user = getAuthenticatedUser(req);
        if (!user) {
            res.writeHead(401, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: 'Autentikasi diperlukan. Harap login.' }));
        }

        try {
            const faqList = readFaqFile();
            const dateStr = new Date().toISOString().split('T')[0];
            const filename = `faq_backup_PPID_KKP_${dateStr}.json`;

            res.writeHead(200, {
                'Content-Type': 'application/json',
                'Content-Disposition': `attachment; filename="${filename}"`
            });
            return res.end(JSON.stringify(faqList, null, 2));
        } catch (err) {
            res.writeHead(500, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: err.message }));
        }
    }

    // ==========================================
    // 15. HALAMAN UTAMA DASHBOARD WEB (GET / atau /dashboard)
    // ==========================================
    if (pathname === '/' || pathname === '/dashboard' || pathname === '/index.html') {
        res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            'Pragma': 'no-cache',
            'Expires': '0'
        });
        return res.end(getDashboardHtml());
    }

    // 404 Not Found
    res.writeHead(404, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ error: 'Endpoint tidak ditemukan' }));
}

/**
 * ====================================================================
 * SINGLE-PAGE WEB INTERFACE (HTML, CSS & VANILLA JAVASCRIPT)
 * Mendukung Login Pusdatin & Pemantauan Live Chat Eselon
 * ====================================================================
 */
function getDashboardHtml() {
    return `<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Portal Admin & Monitoring PPID KKP</title>
    <link rel="icon" href="https://kkp.go.id/favicon.ico" type="image/x-icon">
    <style>
        :root {
            --navy-dark: #0A2540;
            --navy-light: #163B60;
            --blue-kkp: #005082;
            --blue-accent: #0284C7;
            --teal: #0D9488;
            --emerald: #10B981;
            --amber: #F59E0B;
            --red: #E11D48;
            --slate-50: #F8FAFC;
            --slate-100: #F1F5F9;
            --slate-200: #E2E8F0;
            --slate-300: #CBD5E1;
            --slate-600: #475569;
            --slate-700: #334155;
            --slate-800: #1E293B;
            --slate-900: #0F172A;
        }

        * {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
            font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, sans-serif;
        }

        body {
            background-color: var(--slate-50);
            color: var(--slate-900);
            min-height: 100vh;
            display: flex;
            flex-direction: column;
        }

        /* ================= LOGIN VIEW STYLES ================= */
        #loginView {
            min-height: 100vh;
            display: flex;
            align-items: center;
            justify-content: center;
            background: radial-gradient(circle at top right, var(--navy-light) 0%, var(--navy-dark) 100%);
            padding: 1.5rem;
        }

        .login-card {
            background: white;
            border-radius: 18px;
            box-shadow: 0 20px 40px rgba(0,0,0,0.3);
            width: 100%;
            max-width: 440px;
            overflow: hidden;
            animation: fadeIn 0.4s ease;
        }

        .login-header {
            background: linear-gradient(135deg, var(--navy-dark) 0%, var(--blue-kkp) 100%);
            color: white;
            padding: 2.2rem 2rem;
            text-align: center;
        }

        .login-icon {
            font-size: 3rem;
            margin-bottom: 0.6rem;
        }

        .login-header h2 {
            font-size: 1.35rem;
            font-weight: 700;
            letter-spacing: -0.3px;
        }

        .login-header p {
            font-size: 0.85rem;
            color: rgba(255,255,255,0.85);
            margin-top: 0.25rem;
        }

        .login-body {
            padding: 2rem;
        }

        .form-group {
            margin-bottom: 1.25rem;
        }

        .form-group label {
            display: block;
            font-size: 0.85rem;
            font-weight: 600;
            color: var(--slate-700);
            margin-bottom: 0.45rem;
        }

        .form-control {
            width: 100%;
            padding: 0.75rem 1rem;
            border: 1px solid var(--slate-300);
            border-radius: 10px;
            font-size: 0.95rem;
            outline: none;
            transition: all 0.2s;
        }

        .form-control:focus {
            border-color: var(--blue-accent);
            box-shadow: 0 0 0 3px rgba(2, 132, 199, 0.15);
        }

        .login-btn {
            width: 100%;
            padding: 0.85rem;
            background: var(--navy-dark);
            color: white;
            border: none;
            border-radius: 10px;
            font-size: 1rem;
            font-weight: 700;
            cursor: pointer;
            transition: all 0.2s;
            margin-top: 0.5rem;
        }

        .login-btn:hover {
            background: var(--blue-kkp);
            transform: translateY(-1px);
        }

        .login-error {
            background: #FEE2E2;
            color: #991B1B;
            padding: 0.75rem 1rem;
            border-radius: 8px;
            font-size: 0.88rem;
            margin-bottom: 1.2rem;
            display: none;
            border-left: 4px solid var(--red);
        }

        .login-hint {
            margin-top: 1.5rem;
            padding-top: 1.2rem;
            border-top: 1px solid var(--slate-200);
            font-size: 0.78rem;
            color: var(--slate-600);
            line-height: 1.5;
        }

        .login-hint code {
            background: var(--slate-100);
            padding: 2px 6px;
            border-radius: 4px;
            font-size: 0.75rem;
            color: var(--navy-dark);
            font-weight: 600;
        }

        /* ================= DASHBOARD VIEW STYLES ================= */
        #dashboardView {
            display: none;
            flex-direction: column;
            min-height: 100vh;
        }

        header {
            background: linear-gradient(135deg, var(--navy-dark) 0%, var(--blue-kkp) 100%);
            color: white;
            padding: 1.1rem 2rem;
            box-shadow: 0 4px 12px rgba(10, 37, 64, 0.15);
        }

        .header-content {
            max-width: 1350px;
            margin: 0 auto;
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 1.5rem;
        }

        .brand-title {
            display: flex;
            align-items: center;
            gap: 1rem;
        }

        .brand-icon {
            font-size: 2.2rem;
            background: rgba(255, 255, 255, 0.1);
            padding: 0.4rem 0.6rem;
            border-radius: 12px;
        }

        .brand-title h1 {
            font-size: 1.35rem;
            font-weight: 700;
            letter-spacing: -0.3px;
        }

        .brand-title p {
            font-size: 0.82rem;
            color: rgba(255, 255, 255, 0.8);
        }

        .header-right {
            display: flex;
            align-items: center;
            gap: 1rem;
        }

        .user-pill {
            background: rgba(255, 255, 255, 0.12);
            padding: 0.45rem 0.9rem;
            border-radius: 20px;
            font-size: 0.85rem;
            display: flex;
            align-items: center;
            gap: 0.5rem;
            color: white;
            border: 1px solid rgba(255, 255, 255, 0.2);
        }

        .btn-logout {
            background: rgba(225, 29, 72, 0.2);
            color: #FECDD3;
            border: 1px solid rgba(225, 29, 72, 0.4);
            padding: 0.45rem 0.9rem;
            border-radius: 8px;
            font-size: 0.85rem;
            cursor: pointer;
            font-weight: 600;
            transition: all 0.2s;
        }

        .btn-logout:hover {
            background: var(--red);
            color: white;
        }

        /* NAVIGATION TABS */
        .nav-container {
            background: white;
            border-bottom: 1px solid var(--slate-200);
            box-shadow: 0 1px 3px rgba(0,0,0,0.02);
        }

        .nav-inner {
            max-width: 1350px;
            margin: 0 auto;
            display: flex;
            gap: 0.5rem;
            padding: 0 1.5rem;
        }

        .nav-tab-btn {
            padding: 0.9rem 1.25rem;
            background: none;
            border: none;
            font-size: 0.92rem;
            font-weight: 600;
            color: var(--slate-600);
            cursor: pointer;
            border-bottom: 3px solid transparent;
            display: flex;
            align-items: center;
            gap: 0.6rem;
            transition: all 0.2s;
        }

        .nav-tab-btn:hover {
            color: var(--blue-kkp);
        }

        .nav-tab-btn.active {
            color: var(--blue-kkp);
            border-bottom-color: var(--blue-accent);
            background: var(--slate-50);
        }

        .tab-badge {
            background: var(--amber);
            color: white;
            font-size: 0.75rem;
            padding: 0.15rem 0.5rem;
            border-radius: 12px;
            font-weight: 700;
        }

        .tab-badge.green {
            background: var(--emerald);
        }

        /* MAIN CONTENT */
        main {
            max-width: 1350px;
            margin: 1.5rem auto;
            padding: 0 1.5rem;
            flex: 1;
            width: 100%;
        }

        .tab-content {
            display: none;
        }

        .tab-content.active {
            display: block;
            animation: fadeIn 0.3s ease;
        }

        /* METRIC CARDS */
        .metrics-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
            gap: 1.2rem;
            margin-bottom: 1.5rem;
        }

        .metric-card {
            background: white;
            padding: 1.25rem 1.4rem;
            border-radius: 14px;
            border: 1px solid var(--slate-200);
            box-shadow: 0 2px 4px rgba(0,0,0,0.03);
            display: flex;
            align-items: center;
            justify-content: space-between;
        }

        .metric-info h3 {
            font-size: 0.8rem;
            text-transform: uppercase;
            font-weight: 700;
            color: var(--slate-600);
            letter-spacing: 0.5px;
        }

        .metric-info .value {
            font-size: 1.85rem;
            font-weight: 800;
            color: var(--navy-dark);
            margin-top: 0.35rem;
        }

        .metric-icon {
            font-size: 2rem;
            padding: 0.65rem;
            border-radius: 12px;
            background: var(--slate-100);
        }

        /* ACTION BAR & CONTROLS */
        .action-bar {
            background: white;
            padding: 1.1rem 1.4rem;
            border-radius: 14px;
            border: 1px solid var(--slate-200);
            box-shadow: 0 2px 4px rgba(0,0,0,0.03);
            margin-bottom: 1.25rem;
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 1rem;
        }

        .search-box {
            position: relative;
            flex: 1;
            min-width: 280px;
        }

        .search-box input {
            width: 100%;
            padding: 0.65rem 1rem 0.65rem 2.4rem;
            border: 1px solid var(--slate-300);
            border-radius: 10px;
            font-size: 0.92rem;
            outline: none;
            transition: all 0.2s;
        }

        .search-box input:focus {
            border-color: var(--blue-accent);
            box-shadow: 0 0 0 3px rgba(2, 132, 199, 0.15);
        }

        .search-box span {
            position: absolute;
            left: 0.85rem;
            top: 50%;
            transform: translateY(-50%);
            color: var(--slate-600);
            font-size: 1rem;
        }

        .action-buttons {
            display: flex;
            align-items: center;
            gap: 0.65rem;
            flex-wrap: wrap;
        }

        button {
            cursor: pointer;
            border: none;
            outline: none;
            font-size: 0.88rem;
            font-weight: 600;
            padding: 0.65rem 1.15rem;
            border-radius: 10px;
            display: inline-flex;
            align-items: center;
            gap: 0.5rem;
            transition: all 0.2s;
        }

        .btn-primary { background: var(--navy-dark); color: white; }
        .btn-primary:hover { background: var(--blue-kkp); transform: translateY(-1px); }

        .btn-upload { background: var(--teal); color: white; }
        .btn-upload:hover { background: #0f766e; }

        .btn-export { background: var(--emerald); color: white; }
        .btn-export:hover { background: #059669; }

        .btn-secondary { background: var(--slate-100); color: var(--slate-700); border: 1px solid var(--slate-300); }
        .btn-secondary:hover { background: var(--slate-200); }

        /* LIVE STREAM PULSE INDICATOR */
        .pulse-indicator {
            display: inline-block;
            width: 10px;
            height: 10px;
            background: var(--emerald);
            border-radius: 50%;
            box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.7);
            animation: pulse 1.6s infinite;
        }

        @keyframes pulse {
            0% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.7); }
            70% { transform: scale(1.1); box-shadow: 0 0 0 8px rgba(16, 185, 129, 0); }
            100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(16, 185, 129, 0); }
        }

        /* LIVE CHAT SESSIONS GRID */
        .sessions-grid {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(360px, 1fr));
            gap: 1.2rem;
            margin-top: 1rem;
        }

        .session-card {
            background: white;
            border-radius: 14px;
            border: 1px solid var(--slate-200);
            box-shadow: 0 2px 6px rgba(0,0,0,0.03);
            padding: 1.25rem;
            transition: all 0.2s;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
        }

        .session-card:hover {
            box-shadow: 0 8px 16px rgba(0,0,0,0.06);
            transform: translateY(-2px);
            border-color: var(--blue-accent);
        }

        .session-card.live-cs {
            border-left: 5px solid var(--emerald);
            background: #F0FDF4;
        }

        .session-card.pending {
            border-left: 5px solid var(--amber);
            background: #FFFBEB;
        }

        .session-card.closed {
            border-left: 5px solid var(--slate-300);
            opacity: 0.92;
        }

        .session-header {
            display: flex;
            align-items: flex-start;
            justify-content: space-between;
            gap: 0.75rem;
            margin-bottom: 0.75rem;
        }

        .session-user-name {
            font-size: 1.05rem;
            font-weight: 700;
            color: var(--navy-dark);
        }

        .session-org {
            font-size: 0.8rem;
            color: var(--slate-600);
            margin-top: 2px;
        }

        .status-badge {
            font-size: 0.75rem;
            font-weight: 700;
            padding: 0.25rem 0.65rem;
            border-radius: 20px;
            white-space: nowrap;
        }

        .status-badge.live-cs { background: #DCFCE7; color: #166534; }
        .status-badge.pending { background: #FEF3C7; color: #92400E; }
        .status-badge.ai { background: #E0F2FE; color: #075985; }
        .status-badge.done { background: #F1F5F9; color: #475569; }

        .session-body {
            font-size: 0.88rem;
            color: var(--slate-700);
            line-height: 1.45;
            margin-bottom: 1rem;
            background: rgba(255,255,255,0.7);
            padding: 0.65rem 0.85rem;
            border-radius: 8px;
            border: 1px solid rgba(0,0,0,0.04);
        }

        .session-body strong {
            color: var(--slate-900);
        }

        .session-meta {
            display: flex;
            align-items: center;
            justify-content: space-between;
            font-size: 0.78rem;
            color: var(--slate-600);
            border-top: 1px solid rgba(0,0,0,0.06);
            padding-top: 0.75rem;
        }

        /* DATA TABLE (FAQ & REKAP) */
        .table-card {
            background: white;
            border-radius: 14px;
            border: 1px solid var(--slate-200);
            box-shadow: 0 2px 6px rgba(0,0,0,0.03);
            overflow: hidden;
        }

        table {
            width: 100%;
            border-collapse: collapse;
            text-align: left;
        }

        thead th {
            background: var(--navy-dark);
            color: white;
            padding: 0.9rem 1.1rem;
            font-size: 0.86rem;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.5px;
        }

        tbody tr {
            border-bottom: 1px solid var(--slate-200);
            transition: background 0.15s;
        }

        tbody tr:hover {
            background: var(--slate-50);
        }

        tbody td {
            padding: 0.9rem 1.1rem;
            font-size: 0.9rem;
            vertical-align: top;
        }

        .keyword-tag {
            display: inline-block;
            background: #E0F2FE;
            color: #0369A1;
            padding: 0.2rem 0.5rem;
            border-radius: 6px;
            font-size: 0.78rem;
            margin: 2px 3px 2px 0;
            font-weight: 600;
        }

        .eselon-pill {
            display: inline-block;
            background: var(--slate-100);
            color: var(--slate-800);
            padding: 0.2rem 0.55rem;
            border-radius: 6px;
            font-size: 0.78rem;
            font-weight: 600;
            border: 1px solid var(--slate-200);
        }

        /* MODAL DIALOGS */
        .modal-overlay {
            position: fixed;
            top: 0; left: 0; right: 0; bottom: 0;
            background: rgba(15, 23, 42, 0.65);
            backdrop-filter: blur(4px);
            display: none;
            align-items: center;
            justify-content: center;
            z-index: 1000;
            padding: 1rem;
        }

        .modal-card {
            background: white;
            border-radius: 16px;
            width: 100%;
            max-width: 650px;
            box-shadow: 0 20px 25px -5px rgba(0,0,0,0.2);
            overflow: hidden;
            animation: modalPop 0.25s ease;
            max-height: 90vh;
            display: flex;
            flex-direction: column;
        }

        .modal-header {
            background: var(--navy-dark);
            color: white;
            padding: 1.25rem 1.5rem;
            display: flex;
            align-items: center;
            justify-content: space-between;
        }

        .modal-header h3 {
            font-size: 1.15rem;
            font-weight: 700;
        }

        .btn-close {
            background: none;
            color: white;
            font-size: 1.3rem;
            padding: 0.2rem;
            line-height: 1;
        }

        .modal-body {
            padding: 1.5rem;
            overflow-y: auto;
            flex: 1;
        }

        .modal-footer {
            padding: 1rem 1.5rem;
            border-top: 1px solid var(--slate-200);
            display: flex;
            justify-content: flex-end;
            gap: 0.75rem;
            background: var(--slate-50);
        }

        /* CHAT BUBBLES STREAM IN TRANSCRIPT */
        .chat-container {
            display: flex;
            flex-direction: column;
            gap: 0.9rem;
            padding: 0.5rem 0;
        }

        .chat-bubble {
            max-width: 82%;
            padding: 0.75rem 1rem;
            border-radius: 14px;
            font-size: 0.9rem;
            line-height: 1.45;
            position: relative;
        }

        .chat-bubble.user {
            align-self: flex-start;
            background: #DCF8C6; /* WA Green */
            color: #111827;
            border-bottom-left-radius: 2px;
        }

        .chat-bubble.bot {
            align-self: flex-end;
            background: #E0F2FE;
            color: #0C4A6E;
            border-bottom-right-radius: 2px;
        }

        .chat-bubble.officer {
            align-self: flex-end;
            background: #FEF3C7;
            color: #78350F;
            border: 1px solid #FDE68A;
            border-bottom-right-radius: 2px;
        }

        .chat-sender {
            font-size: 0.75rem;
            font-weight: 700;
            margin-bottom: 0.25rem;
            display: flex;
            align-items: center;
            gap: 0.35rem;
        }

        .chat-time {
            font-size: 0.72rem;
            color: rgba(0,0,0,0.45);
            text-align: right;
            margin-top: 0.3rem;
        }

        /* TOAST ALERT */
        .toast {
            position: fixed;
            bottom: 2rem;
            right: 2rem;
            background: var(--slate-900);
            color: white;
            padding: 0.85rem 1.4rem;
            border-radius: 12px;
            font-size: 0.92rem;
            font-weight: 600;
            box-shadow: 0 10px 15px -3px rgba(0,0,0,0.3);
            display: none;
            align-items: center;
            gap: 0.6rem;
            z-index: 2000;
            animation: slideUp 0.3s ease;
        }

        @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes slideUp { from { transform: translateY(20px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
        @keyframes modalPop { from { transform: scale(0.95); opacity: 0; } to { transform: scale(1); opacity: 1; } }

        @media (max-width: 768px) {
            header, main { padding: 1rem; }
            .action-bar { flex-direction: column; align-items: stretch; }
            .sessions-grid { grid-template-columns: 1fr; }
        }
    </style>
</head>
<body>

    <!-- ================= 1. VIEW LOGIN PUSDATIN KKP ================= -->
    <div id="loginView">
        <div class="login-card">
            <div class="login-header">
                <div class="login-icon">🌊</div>
                <h2>PORTAL ADMIN PPID KKP</h2>
                <p>Kementerian Kelautan dan Perikanan Republik Indonesia</p>
            </div>
            <div class="login-body">
                <div id="loginErrorAlert" class="login-error"></div>
                <form id="loginForm" onsubmit="handleLogin(event)">
                    <div class="form-group">
                        <label for="loginUsername">Nama Pengguna (Username)</label>
                        <input type="text" id="loginUsername" class="form-control" placeholder="Masukkan nama pengguna" required autocomplete="username">
                    </div>
                    <div class="form-group">
                        <label for="loginPassword">Kata Sandi (Password)</label>
                        <div style="position:relative;">
                            <input type="password" id="loginPassword" class="form-control" style="padding-right:2.8rem;" placeholder="Masukkan kata sandi" required autocomplete="current-password">
                            <button type="button" id="togglePasswordBtn" onclick="toggleLoginPasswordVisibility()" title="Tampilkan / Sembunyikan Kata Sandi" style="position:absolute; right:10px; top:50%; transform:translateY(-50%); background:none; border:none; cursor:pointer; font-size:1.05rem; color:var(--slate-600); padding:4px;">👁️</button>
                        </div>
                    </div>
                    <button type="submit" class="login-btn" id="loginSubmitBtn">
                        🔐 Masuk ke Sistem
                    </button>
                </form>
            </div>
        </div>
    </div>

    <!-- ================= 2. VIEW DASHBOARD UTAMA ================= -->
    <div id="dashboardView">
        <!-- HEADER -->
        <header>
            <div class="header-content">
                <div class="brand-title">
                    <div class="brand-icon">🌊</div>
                    <div>
                        <h1>PORTAL ADMIN & MONITORING PPID KKP</h1>
                        <p>Kementerian Kelautan dan Perikanan Republik Indonesia</p>
                    </div>
                </div>
                <div class="header-right">
                    <div class="user-pill">
                        <span>👤</span>
                        <span id="headerUserDisplayName">Administrator</span>
                        <span id="headerUserRoleBadge" style="font-size:0.75rem; background:rgba(255,255,255,0.2); padding:1px 6px; border-radius:10px;">Admin</span>
                    </div>
                    <button class="btn-logout" onclick="handleLogout()">🚪 Keluar</button>
                </div>
            </div>
        </header>

        <!-- NAVIGATION TABS -->
        <div class="nav-container">
            <div class="nav-inner">
                <button class="nav-tab-btn active" id="tabBtnFaq" onclick="switchTab('faqTab')">
                    📑 Knowledge Base FAQ
                </button>
                <button class="nav-tab-btn" id="tabBtnLive" onclick="switchTab('liveTab')">
                    💬 Pantau Live Chat (Eselon)
                    <span class="tab-badge" id="badgeLiveCount">0</span>
                </button>
                <button class="nav-tab-btn" id="tabBtnRekap" onclick="switchTab('rekapTab')">
                    📊 Rekapitulasi Harian
                </button>
                <button class="nav-tab-btn" id="tabBtnSecurity" onclick="switchTab('securityTab')">
                    🔒 Keamanan & Sesi (Pusdatin)
                </button>
            </div>
        </div>

        <main>
            <!-- ================= TAB 1: FAQ KNOWLEDGE BASE ================= -->
            <div id="faqTab" class="tab-content active">
                <div id="eselonScopeBanner" style="display:none; margin-bottom:1rem; padding:0.85rem 1.15rem; border-radius:12px; background:#EFF6FF; border:1px solid #BFDBFE; color:#1E3A8A; font-size:0.88rem; line-height:1.45;"></div>
                <div class="metrics-grid">
                    <div class="metric-card">
                        <div class="metric-info">
                            <h3>Total FAQ Terdaftar</h3>
                            <div class="value" id="totalFaqCount">0</div>
                        </div>
                        <div class="metric-icon">📚</div>
                    </div>
                    <div class="metric-card">
                        <div class="metric-info">
                            <h3>Sinkronisasi WhatsApp</h3>
                            <div class="value" style="color:var(--emerald); font-size:1.45rem;">LIVE READY</div>
                        </div>
                        <div class="metric-icon">🟢</div>
                    </div>
                    <div class="metric-card">
                        <div class="metric-info">
                            <h3>Total Interaksi Hari Ini</h3>
                            <div class="value" id="todayChatCount">0</div>
                        </div>
                        <div class="metric-icon">💬</div>
                    </div>
                </div>

                <div class="action-bar">
                    <div class="search-box">
                        <span>🔍</span>
                        <input type="text" id="searchInput" placeholder="Cari pertanyaan, kata kunci, atau regulasi..." oninput="filterFaq()">
                    </div>
                    <div class="action-buttons">
                        <select id="eselonFilter" class="form-control" style="width: auto; padding: 0.65rem 0.9rem;" onchange="filterFaq()">
                            <option value="">Semua Unit Eselon I</option>
                            <option value="Setjen / PPID">Setjen / PPID</option>
                            <option value="DJPT">Ditjen Perikanan Tangkap (DJPT)</option>
                            <option value="DJPB">Ditjen Perikanan Budidaya (DJPB)</option>
                            <option value="PSDKP">Ditjen PSDKP (Pengawasan)</option>
                            <option value="PKRL">Ditjen PKRL (Ruang Laut)</option>
                            <option value="PDSPKP">Ditjen PDSPKP (Penguatan Daya Saing)</option>
                            <option value="BPPSDM">BPPSDM KP (Pendidikan & Pelatihan)</option>
                            <option value="BPPMHKP">BPPMHKP (Pengendalian Mutu)</option>
                            <option value="Itjen">Inspektorat Jenderal (Itjen)</option>
                        </select>
                        <button class="btn-primary" onclick="openAddModal()">➕ Tambah FAQ</button>
                        <button class="btn-upload" onclick="openUploadModal()">📤 Import File</button>
                        <button class="btn-export" onclick="exportExcel()">📥 Download Excel</button>
                    </div>
                </div>

                <div class="table-card">
                    <table>
                        <thead>
                            <tr>
                                <th style="width: 50px;">No</th>
                                <th style="width: 250px;">Kata Kunci (Koma)</th>
                                <th style="width: 240px;">Topik / Pertanyaan</th>
                                <th>Jawaban Resmi Bot</th>
                                <th style="width: 150px;">Unit Eselon I</th>
                                <th style="width: 120px; text-align: center;">Aksi</th>
                            </tr>
                        </thead>
                        <tbody id="faqTableBody">
                            <tr>
                                <td colspan="6" style="text-align:center; padding: 2rem;">Memuat data knowledge base...</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>

            <!-- ================= TAB 2: LIVE CHAT MONITOR (ESELON) ================= -->
            <div id="liveTab" class="tab-content">
                <div id="liveMonitorScopeBanner" style="display:none; margin-bottom:1rem; padding:0.8rem 1.1rem; border-radius:12px; background:#EFF6FF; border:1px solid #BFDBFE; color:#1E3A8A; font-size:0.86rem; line-height:1.45;"></div>
                <div class="metrics-grid">
                    <div class="metric-card">
                        <div class="metric-info">
                            <h3 id="metricLiveTotalLabel">Total Sesi Hari Ini</h3>
                            <div class="value" id="metricLiveTotal">0</div>
                        </div>
                        <div class="metric-icon">👥</div>
                    </div>
                    <div class="metric-card" style="border-left: 5px solid var(--emerald);">
                        <div class="metric-info">
                            <h3>Live Chat Petugas</h3>
                            <div class="value" style="color:var(--emerald);" id="metricLiveActive">0</div>
                        </div>
                        <div class="metric-icon">👨‍💻</div>
                    </div>
                    <div class="metric-card" style="border-left: 5px solid var(--amber);">
                        <div class="metric-info">
                            <h3>Menunggu Respon</h3>
                            <div class="value" style="color:var(--amber);" id="metricLivePending">0</div>
                        </div>
                        <div class="metric-icon">⏳</div>
                    </div>
                    <div class="metric-card">
                        <div class="metric-info">
                            <h3>Selesai / Otomatis AI</h3>
                            <div class="value" id="metricLiveDone">0</div>
                        </div>
                        <div class="metric-icon">✅</div>
                    </div>
                </div>

                <div class="action-bar">
                    <div class="search-box">
                        <span>🔍</span>
                        <input type="text" id="liveSearchInput" placeholder="Cari nama pemohon, instansi, No HP, atau ID Tracking..." oninput="renderLiveSessions()">
                    </div>
                    <div class="action-buttons">
                        <select id="liveEselonFilter" class="form-control" style="width:auto; padding:0.65rem 0.9rem; font-weight:600;" onchange="loadLiveSessions(true)">
                            <option value="ALL">🏛️ Semua Unit Eselon I</option>
                            <option value="Setjen / PPID">Setjen / PPID</option>
                            <option value="DJPT">Ditjen Perikanan Tangkap (DJPT)</option>
                            <option value="DJPB">Ditjen Perikanan Budidaya (DJPB)</option>
                            <option value="PSDKP">Ditjen PSDKP (Pengawasan)</option>
                            <option value="PKRL">Ditjen PKRL (Ruang Laut)</option>
                            <option value="PDSPKP">Ditjen PDSPKP (Penguatan Daya Saing)</option>
                            <option value="BPPSDM">BPPSDM KP (Pendidikan & Pelatihan)</option>
                            <option value="BPPMHKP">BPPMHKP (Pengendalian Mutu)</option>
                            <option value="Itjen">Inspektorat Jenderal (Itjen)</option>
                        </select>
                        <select id="liveDateFilter" class="form-control" style="width:auto; padding:0.65rem 0.9rem; font-weight:600;" onchange="onLiveDateFilterChange()">
                            <option value="today">📅 Hari Ini</option>
                            <option value="all">📚 Semua Riwayat (Seluruh Hari)</option>
                        </select>
                        <select id="liveStatusFilter" class="form-control" style="width:auto; padding:0.65rem 0.9rem;" onchange="renderLiveSessions()">
                            <option value="">Semua Status Sesi</option>
                            <option value="Live Chat Petugas">🟢 Sedang Terhubung Petugas</option>
                            <option value="Menunggu Petugas">🟡 Menunggu Petugas (Pending)</option>
                            <option value="Asisten AI">🔵 Asisten AI</option>
                            <option value="Selesai">⚪ Selesai</option>
                        </select>
                        <div style="display:flex; align-items:center; gap:0.5rem; background:var(--slate-100); padding:0.4rem 0.8rem; border-radius:10px; font-size:0.85rem; font-weight:600;">
                            <span class="pulse-indicator"></span>
                            <label style="cursor:pointer; display:flex; align-items:center; gap:0.35rem;">
                                <input type="checkbox" id="autoRefreshLiveCheckbox" checked onchange="toggleAutoRefresh(this.checked)"> Auto-Refresh (4s)
                            </label>
                        </div>
                        <button class="btn-secondary" onclick="loadLiveSessions(true)">🔄 Segarkan</button>
                    </div>
                </div>

                <div id="liveSessionsContainer" class="sessions-grid">
                    <!-- Session Cards rendered by JavaScript -->
                </div>
            </div>

            <!-- ================= TAB 3: REKAPITULASI HARIAN ================= -->
            <div id="rekapTab" class="tab-content">
                <div class="table-card" style="padding: 1.5rem;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:1.5rem; flex-wrap:wrap; gap:1rem;">
                        <div>
                            <h2 style="font-size:1.25rem; color:var(--navy-dark); font-weight:700;">Rekapitulasi Permohonan Informasi & Pengaduan</h2>
                            <p style="font-size:0.85rem; color:var(--slate-600); margin-top:2px;">Format resmi 13 kolom register dinas KKP terintegrasi file Excel & CSV</p>
                        </div>
                        <div style="display:flex; gap:0.5rem; align-items:center; flex-wrap:wrap;">
                            <select id="rekapEselonFilter" class="form-control" style="width:auto; padding:0.55rem 0.85rem; font-weight:600;" onchange="loadRekapSummary()">
                                <option value="ALL">🏛️ Semua Unit Eselon I</option>
                                <option value="Setjen / PPID">Setjen / PPID</option>
                                <option value="DJPT">Ditjen Perikanan Tangkap (DJPT)</option>
                                <option value="DJPB">Ditjen Perikanan Budidaya (DJPB)</option>
                                <option value="PSDKP">Ditjen PSDKP (Pengawasan)</option>
                                <option value="PKRL">Ditjen PKRL (Ruang Laut)</option>
                                <option value="PDSPKP">Ditjen PDSPKP (Penguatan Daya Saing)</option>
                                <option value="BPPSDM">BPPSDM KP (Pendidikan & Pelatihan)</option>
                                <option value="BPPMHKP">BPPMHKP (Pengendalian Mutu)</option>
                                <option value="Itjen">Inspektorat Jenderal (Itjen)</option>
                            </select>
                            <select id="rekapDateFilter" class="form-control" style="width:auto; padding:0.55rem 0.85rem; font-weight:600;" onchange="loadRekapSummary()">
                                <option value="today">📅 Hari Ini</option>
                            </select>
                            <button class="btn-export" onclick="downloadRekapExcel()" title="Unduh Berkas Excel Rekap Harian 13 Kolom">📥 Unduh Berkas Excel (.xlsx)</button>
                            <button class="btn-secondary" onclick="downloadRekapCsv()" style="padding:0.6rem 1rem; font-weight:600; border-radius:8px; cursor:pointer;" title="Unduh Berkas CSV Rekap Harian">📄 Unduh CSV (.csv)</button>
                        </div>
                    </div>

                    <!-- Ringkasan Statistik Rekap Harian -->
                    <div class="metrics-grid" style="margin-bottom:1.5rem;">
                        <div class="metric-card">
                            <div class="metric-info">
                                <h3 id="rekapMetricTotalLabel">Total Sesi Masuk Hari Ini</h3>
                                <div class="value" id="rekapMetricTotal" style="color:var(--blue-kkp);">0</div>
                            </div>
                            <div class="metric-icon">📑</div>
                        </div>
                        <div class="metric-card">
                            <div class="metric-info">
                                <h3>Kategori Informasi Publik</h3>
                                <div class="value" id="rekapMetricInfo" style="color:var(--emerald);">0</div>
                            </div>
                            <div class="metric-icon">ℹ️</div>
                        </div>
                        <div class="metric-card">
                            <div class="metric-info">
                                <h3>Kategori Pengaduan Masuk</h3>
                                <div class="value" id="rekapMetricAduan" style="color:var(--amber);">0</div>
                            </div>
                            <div class="metric-icon">📢</div>
                        </div>
                        <div class="metric-card">
                            <div class="metric-info">
                                <h3>Status Selesai / Ditutup</h3>
                                <div class="value" id="rekapMetricDone" style="color:var(--indigo);">0</div>
                            </div>
                            <div class="metric-icon">✅</div>
                        </div>
                    </div>

                    <div style="background:var(--slate-50); border:1px solid var(--slate-200); border-radius:12px; padding:1.25rem; line-height:1.6; margin-bottom:1.5rem;">
                        <h4 style="font-size:0.95rem; font-weight:700; color:var(--navy-dark); margin-bottom:0.5rem;">ℹ️ Informasi Format Register Dinas:</h4>
                        <p style="font-size:0.88rem; color:var(--slate-700);">
                            Sesuai standar operasional PPID KKP, file rekap harian secara otomatis diekspor setiap sore (pukul 16.00 WIB) ke folder <code>rekap_export/</code> dengan 13 kolom resmi:
                            <br>
                            <em>1. No | 2. ID Tracking | 3. Jenis Pengaduan | 4. Sumber Pengaduan | 5. Tanggal Diterima | 6. Kategori Pengaduan | 7. Uraian | 8. Data Pelapor | 9. Penanganan Verifikator | 10. Penanganan Penelaah | 11. Tindaklanjut Uraian | 12. Status | 13. Catatan</em>
                        </p>
                    </div>

                    <!-- Tabel Pratinjau Rekap Harian Hari Ini -->
                    <div style="overflow-x:auto;">
                        <table class="faq-table" style="font-size:0.85rem;">
                            <thead>
                                <tr>
                                    <th style="width:40px;">No</th>
                                    <th>ID Tracking</th>
                                    <th>Waktu Diterima</th>
                                    <th>Nama Pemohon</th>
                                    <th>Instansi / Perusahaan</th>
                                    <th>Uraian Pertanyaan</th>
                                    <th>Eselon</th>
                                    <th>Penanganan</th>
                                    <th>Status</th>
                                </tr>
                            </thead>
                            <tbody id="rekapTableBody">
                                <tr>
                                    <td colspan="9" style="text-align:center; padding:2rem; color:var(--slate-400);">Memuat data rekap harian...</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>

            <!-- ================= TAB 4: KEAMANAN & SESI (PUSDATIN) ================= -->
            <div id="securityTab" class="tab-content">
                <div class="table-card" style="padding: 1.5rem;">
                    <h2 style="font-size:1.25rem; color:var(--navy-dark); font-weight:700; margin-bottom:0.5rem;">Pusat Keamanan & Audit Sesi Pusdatin KKP</h2>
                    <p style="font-size:0.85rem; color:var(--slate-600); margin-bottom:1.5rem;">Informasi autentikasi, enkripsi token, dan alamat jaringan lokal dinas</p>

                    <div class="metrics-grid">
                        <div class="metric-card">
                            <div class="metric-info">
                                <h3>Status Enkripsi Sesi</h3>
                                <div class="value" style="font-size:1.2rem; color:var(--emerald);">AKTIF (SHA-256)</div>
                            </div>
                            <div class="metric-icon">🛡️</div>
                        </div>
                        <div class="metric-card">
                            <div class="metric-info">
                                <h3>Masa Berlaku Sesi</h3>
                                <div class="value" style="font-size:1.2rem; color:var(--blue-kkp);">12 JAM DOKUMEN</div>
                            </div>
                            <div class="metric-icon">⏱️</div>
                        </div>
                        <div class="metric-card">
                            <div class="metric-info">
                                <h3>Port Layanan Web</h3>
                                <div class="value" style="font-size:1.2rem;">PORT 3000</div>
                            </div>
                            <div class="metric-icon">🌐</div>
                        </div>
                    </div>

                    <div style="background:var(--slate-50); border:1px solid var(--slate-200); border-radius:12px; padding:1.25rem; margin-top:1rem;">
                        <h4 style="font-size:0.95rem; font-weight:700; color:var(--navy-dark); margin-bottom:0.5rem;">🌐 Alamat Akses Antar-Divisi dalam Gedung KKP (LAN / Wi-Fi Dinas):</h4>
                        <div id="lanIpListContainer" style="font-size:0.9rem; color:var(--slate-700); line-height:1.8;">
                            Memuat daftar IP...
                        </div>
                    </div>
                </div>
            </div>
        </main>
    </div>

    <!-- ================= MODAL TAMBAH / EDIT FAQ ================= -->
    <div id="faqModal" class="modal-overlay">
        <div class="modal-card">
            <div class="modal-header">
                <h3 id="modalTitle">Tambah FAQ Baru</h3>
                <button class="btn-close" onclick="closeFaqModal()">&times;</button>
            </div>
            <div class="modal-body">
                <input type="hidden" id="editIndex" value="-1">
                <div class="form-group">
                    <label>Kata Kunci / Keywords (Pisahkan dengan koma) <span style="color:var(--red);">*</span></label>
                    <input type="text" id="modalKeywords" class="form-control" placeholder="contoh: beasiswa kkp, kuliah kkp, pentaru">
                </div>
                <div class="form-group">
                    <label>Topik / Pertanyaan Singkat</label>
                    <input type="text" id="modalPertanyaan" class="form-control" placeholder="contoh: Pendaftaran Beasiswa Taruna KKP">
                </div>
                <div class="form-group">
                    <label>Unit Eselon I Pembina</label>
                    <select id="modalEselon" class="form-control">
                        <option value="Setjen / PPID">Setjen / PPID</option>
                        <option value="DJPT">Ditjen Perikanan Tangkap (DJPT)</option>
                        <option value="DJPB">Ditjen Perikanan Budidaya (DJPB)</option>
                        <option value="PSDKP">Ditjen Pengawasan (PSDKP)</option>
                        <option value="PKRL">Ditjen Ruang Laut (PKRL)</option>
                        <option value="PDSPKP">Ditjen Penguatan Daya Saing (PDSPKP)</option>
                        <option value="BPPSDM">BPPSDM KP (Pendidikan & Pelatihan)</option>
                        <option value="BPPMHKP">BPPMHKP (Pengendalian Mutu)</option>
                        <option value="Itjen">Inspektorat Jenderal (Itjen)</option>
                    </select>
                    <div id="modalEselonLockHint" style="display:none; font-size:0.78rem; color:#0369A1; margin-top:4px;"></div>
                </div>
                <div class="form-group">
                    <label>Jawaban Resmi Bot WhatsApp <span style="color:var(--red);">*</span></label>
                    <textarea id="modalAnswer" class="form-control" rows="5" placeholder="Tuliskan jawaban resmi bot di sini... (Mendukung format *tebal* dan _miring_)"></textarea>
                </div>
            </div>
            <div class="modal-footer">
                <button class="btn-secondary" onclick="closeFaqModal()">Batal</button>
                <button class="btn-primary" onclick="saveFaq()">💾 Simpan Data</button>
            </div>
        </div>
    </div>

    <!-- ================= MODAL UPLOAD FILE EXCEL / JSON ================= -->
    <div id="uploadModal" class="modal-overlay">
        <div class="modal-card">
            <div class="modal-header">
                <h3>Import Database FAQ (Excel / JSON)</h3>
                <button class="btn-close" onclick="closeUploadModal()">&times;</button>
            </div>
            <div class="modal-body">
                <div id="uploadScopeNotice" style="display:none; margin-bottom:1rem; padding:0.8rem 1rem; border-radius:10px; background:#FEF3C7; border:1px solid #FDE68A; color:#92400E; font-size:0.83rem; line-height:1.45;"></div>
                <div class="form-group">
                    <label>Pilih File Excel (.xlsx) atau JSON (.json)</label>
                    <input type="file" id="fileUploadInput" class="form-control" accept=".xlsx,.xls,.json">
                </div>
                <div class="form-group">
                    <label>Metode Penggabungan Database</label>
                    <select id="uploadModeSelect" class="form-control">
                        <option value="append">Gabungkan (Append) - Pertahankan data lama</option>
                        <option id="uploadModeReplaceOpt" value="replace">Timpa Penuh (Replace) - Ganti seluruh database</option>
                    </select>
                </div>
                <div style="background:var(--slate-100); border-radius:10px; padding:1rem; font-size:0.85rem; color:var(--slate-700); line-height:1.5;">
                    💡 <strong>Tips:</strong> Sebelum mengunggah, pastikan kolom Excel sesuai dengan template resmi PPID KKP.<br>
                    <a href="/api/faq/template-excel" style="color:var(--blue-accent); font-weight:700; text-decoration:none;">👉 Unduh Template Excel Resmi Di Sini</a>
                </div>
            </div>
            <div class="modal-footer">
                <button class="btn-secondary" onclick="closeUploadModal()">Batal</button>
                <button class="btn-upload" onclick="processUploadFile()">📤 Mulai Impor Data</button>
            </div>
        </div>
    </div>

    <!-- ================= MODAL TRANSKRIP LIVE CHAT (ESELON) ================= -->
    <div id="transcriptModal" class="modal-overlay">
        <div class="modal-card" style="max-width: 720px;">
            <div class="modal-header">
                <div>
                    <h3 id="transcriptTitle">Transkrip Percakapan Pemohon</h3>
                    <div id="transcriptSubtitle" style="font-size:0.82rem; color:rgba(255,255,255,0.8); margin-top:2px;">Memuat detail...</div>
                </div>
                <button class="btn-close" onclick="closeTranscriptModal()">&times;</button>
            </div>
            <div class="modal-body" style="background:#F8FAFC;">
                <!-- PROFIL CARD PEMOHON -->
                <div id="transcriptApplicantCard" style="background:white; border:1px solid var(--slate-200); border-radius:12px; padding:1rem; margin-bottom:1rem; font-size:0.85rem;">
                    <!-- Rendered by JS -->
                </div>

                <div style="font-size:0.8rem; font-weight:700; color:var(--slate-600); margin-bottom:0.5rem; text-transform:uppercase;">
                    💬 Aliran Percakapan WhatsApp:
                </div>
                <div id="transcriptChatContainer" class="chat-container">
                    <!-- Chat bubbles rendered by JS -->
                </div>
            </div>
            <div class="modal-footer" style="display:flex; justify-content:space-between; align-items:center;">
                <div id="transcriptWaLinkContainer"></div>
                <button class="btn-secondary" onclick="closeTranscriptModal()">Tutup Transkrip</button>
            </div>
        </div>
    </div>

    <!-- TOAST NOTIFICATION -->
    <div id="toastNotification" class="toast"></div>

    <script>
        // State Global Aplikasi
        let currentAuthToken = localStorage.getItem('ppid_auth_token') || '';
        let currentUserProfile = null;
        let allFaqData = [];
        let liveSessionsData = [];
        let liveRefreshTimer = null;
        let activeTranscriptPhone = null;
        let activeTranscriptSessionId = null;
        let activeTranscriptDate = null;

        // Inisialisasi Saat Halaman Dimuat
        document.addEventListener('DOMContentLoaded', () => {
            checkAuthStatus();
        });

        // 1. CEK STATUS AUTENTIKASI
        async function checkAuthStatus() {
            try {
                const res = await fetch('/api/auth/me', {
                    headers: currentAuthToken ? { 'Authorization': 'Bearer ' + currentAuthToken } : {}
                });
                const data = await res.json();
                if (res.ok && data.success) {
                    currentUserProfile = data.user;
                    showDashboardView();
                } else {
                    showLoginView();
                }
            } catch (err) {
                showLoginView();
            }
        }

        function showLoginView() {
            document.getElementById('loginView').style.display = 'flex';
            document.getElementById('dashboardView').style.display = 'none';
            if (liveRefreshTimer) clearInterval(liveRefreshTimer);
        }

        function showDashboardView() {
            document.getElementById('loginView').style.display = 'none';
            document.getElementById('dashboardView').style.display = 'flex';

            if (currentUserProfile) {
                document.getElementById('headerUserDisplayName').innerText = currentUserProfile.displayName || currentUserProfile.username;

                const isFull = Boolean(currentUserProfile.isFullAccess || currentUserProfile.role === 'pusdatin');
                const isReadOnly = currentUserProfile.role === 'pimpinan';
                const userScope = currentUserProfile.eselonScope || 'ALL';

                const roleBadgeEl = document.getElementById('headerUserRoleBadge');
                if (roleBadgeEl) {
                    if (isFull) {
                        roleBadgeEl.innerText = 'FULL ACCESS (PUSDATIN)';
                    } else if (isReadOnly) {
                        roleBadgeEl.innerText = 'PANTAU (READ-ONLY)';
                    } else {
                        roleBadgeEl.innerText = 'UNIT: ' + userScope;
                    }
                }

                // RBAC UI: Tombol mutasi data FAQ disembunyikan untuk pimpinan (Read-Only)
                const addBtn = document.querySelector('button[onclick="openAddModal()"]');
                const uploadBtn = document.querySelector('button[onclick="openUploadModal()"]');
                if (addBtn) addBtn.style.display = isReadOnly ? 'none' : 'inline-flex';
                if (uploadBtn) uploadBtn.style.display = isReadOnly ? 'none' : 'inline-flex';

                // Tab Keamanan & Sesi (Pusdatin) HANYA untuk akun Full Access Pusdatin
                const tabBtnSecurity = document.getElementById('tabBtnSecurity');
                if (tabBtnSecurity) {
                    tabBtnSecurity.style.display = isFull ? 'inline-flex' : 'none';
                }

                // Banner penjelasan cakupan hak akses unit Eselon I
                const scopeBanner = document.getElementById('eselonScopeBanner');
                if (scopeBanner) {
                    if (isFull) {
                        scopeBanner.style.display = 'block';
                        scopeBanner.style.background = '#ECFDF5';
                        scopeBanner.style.borderColor = '#A7F3D0';
                        scopeBanner.style.color = '#065F46';
                        scopeBanner.innerHTML = '🛡️ <strong>Hak Akses Penuh (PUSDATIN KKP):</strong> Anda memiliki wewenang penuh untuk menambah, mengedit, menghapus, dan mengimpor database FAQ untuk <strong>seluruh Unit Eselon I</strong>.';
                    } else if (currentUserProfile.role === 'eselon_admin') {
                        scopeBanner.style.display = 'block';
                        scopeBanner.style.background = '#EFF6FF';
                        scopeBanner.style.borderColor = '#BFDBFE';
                        scopeBanner.style.color = '#1E3A8A';
                        scopeBanner.innerHTML = '🔒 <strong>Akses Terbatas Unit Eselon I (' + escapeHtml(userScope) + '):</strong> Anda hanya dapat menambah, mengedit, menghapus, dan mengunggah FAQ milik unit <strong>' + escapeHtml(userScope) + '</strong>. FAQ milik unit Eselon lain bersifat baca saja (terkunci).';
                    } else {
                        scopeBanner.style.display = 'block';
                        scopeBanner.style.background = '#F8FAFC';
                        scopeBanner.style.borderColor = '#CBD5E1';
                        scopeBanner.style.color = '#334155';
                        scopeBanner.innerHTML = '👁️ <strong>Mode Pantau Pimpinan (Read-Only):</strong> Anda dapat memantau seluruh FAQ, Live Chat, Transkrip, dan Rekapitulasi Harian tanpa mengubah data FAQ.';
                    }
                }
                // Konfigurasi filter & kunci pantau Live Chat + Rekapitulasi per Unit Eselon I
                const canMonAll = Boolean(currentUserProfile.canMonitorAll || isFull || isReadOnly || userScope === 'Setjen / PPID');
                const liveEselonSel = document.getElementById('liveEselonFilter');
                const rekapEselonSel = document.getElementById('rekapEselonFilter');
                const liveScopeBanner = document.getElementById('liveMonitorScopeBanner');

                if (liveEselonSel) {
                    if (canMonAll) {
                        liveEselonSel.disabled = false;
                        liveEselonSel.value = 'ALL';
                    } else {
                        liveEselonSel.value = userScope;
                        liveEselonSel.disabled = true;
                    }
                }
                if (rekapEselonSel) {
                    if (canMonAll) {
                        rekapEselonSel.disabled = false;
                        rekapEselonSel.value = 'ALL';
                    } else {
                        rekapEselonSel.value = userScope;
                        rekapEselonSel.disabled = true;
                    }
                }
                if (liveScopeBanner) {
                    if (!canMonAll) {
                        liveScopeBanner.style.display = 'block';
                        liveScopeBanner.innerHTML = '🔒 <strong>Privasi & Isolasi Data Unit (' + escapeHtml(userScope) + '):</strong> Sesuai UU PDP dan kerahasiaan layanan pengaduan, tampilan <em>Pantau Live Chat</em>, <em>Transkrip</em>, dan <em>Rekapitulasi Harian</em> dikunci khusus untuk permohonan yang masuk kategori unit <strong>' + escapeHtml(userScope) + '</strong>.';
                    } else {
                        liveScopeBanner.style.display = 'none';
                    }
                }
            }

            // Muat data awal
            loadSystemStatus();
            loadFaqList();
            loadLiveSessions();
            loadRekapSummary();

            // Atur timer auto-refresh live chat jika aktif
            toggleAutoRefresh(true);
        }

        // 2. HANDLER LOGIN & LOGOUT
        function toggleLoginPasswordVisibility() {
            const pwdInput = document.getElementById('loginPassword');
            const btn = document.getElementById('togglePasswordBtn');
            if (!pwdInput) return;
            if (pwdInput.type === 'password') {
                pwdInput.type = 'text';
                if (btn) btn.innerText = '🙈';
            } else {
                pwdInput.type = 'password';
                if (btn) btn.innerText = '👁️';
            }
        }

        async function handleLogin(e) {
            e.preventDefault();
            const usernameInput = document.getElementById('loginUsername').value.trim();
            const passwordInput = document.getElementById('loginPassword').value;
            const errorAlert = document.getElementById('loginErrorAlert');
            const submitBtn = document.getElementById('loginSubmitBtn');

            errorAlert.style.display = 'none';
            submitBtn.disabled = true;
            submitBtn.innerText = '⏳ Memverifikasi...';

            try {
                const res = await fetch('/api/auth/login', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ username: usernameInput, password: passwordInput })
                });
                const data = await res.json();

                if (res.ok && data.success) {
                    currentAuthToken = data.token;
                    localStorage.setItem('ppid_auth_token', data.token);
                    currentUserProfile = data.user;
                    showToast('✅ ' + data.message);
                    showDashboardView();
                } else {
                    errorAlert.innerText = data.message || 'Login gagal. Periksa kembali username dan kata sandi Anda.';
                    errorAlert.style.display = 'block';
                }
            } catch (err) {
                errorAlert.innerText = 'Gagal menghubungi server: ' + err.message;
                errorAlert.style.display = 'block';
            } finally {
                submitBtn.disabled = false;
                submitBtn.innerText = '🔐 Masuk ke Sistem';
            }
        }

        async function handleLogout() {
            if (!confirm('Apakah Anda yakin ingin keluar dari Portal PPID KKP?')) return;
            try {
                await fetch('/api/auth/logout', {
                    method: 'POST',
                    headers: currentAuthToken ? { 'Authorization': 'Bearer ' + currentAuthToken } : {}
                });
            } catch (e) {}

            currentAuthToken = '';
            localStorage.removeItem('ppid_auth_token');
            currentUserProfile = null;
            showLoginView();
            showToast('👋 Anda telah berhasil keluar.');
        }

        // 3. NAVIGASI TAB
        function switchTab(tabId) {
            document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
            document.querySelectorAll('.nav-tab-btn').forEach(el => el.classList.remove('active'));

            document.getElementById(tabId).classList.add('active');

            if (tabId === 'faqTab') document.getElementById('tabBtnFaq').classList.add('active');
            if (tabId === 'liveTab') {
                document.getElementById('tabBtnLive').classList.add('active');
                loadLiveSessions(true);
            }
            if (tabId === 'rekapTab') {
                document.getElementById('tabBtnRekap').classList.add('active');
                loadRekapSummary();
            }
            if (tabId === 'securityTab') document.getElementById('tabBtnSecurity').classList.add('active');
        }

        // 4. MEMUAT STATUS SISTEM & IP LAN
        async function loadSystemStatus() {
            try {
                const res = await fetch('/api/status');
                const data = await res.json();
                document.getElementById('totalFaqCount').innerText = data.totalFaq || 0;
                document.getElementById('todayChatCount').innerText = data.todayRecords || 0;

                const lanContainer = document.getElementById('lanIpListContainer');
                if (data.networkIps && data.networkIps.length > 0) {
                    lanContainer.innerHTML = data.networkIps.map(ip => 
                        '• <strong>http://' + ip + ':' + (data.port || 3000) + '</strong> (Dapat diakses oleh komputer lain di jaringan KKP)'
                    ).join('<br>');
                } else {
                    lanContainer.innerHTML = '• <strong>http://localhost:3000</strong> (Akses lokal komputer ini)';
                }
            } catch (e) {}
        }

        // 5. LIVE CHAT MONITORING (ESELON)
        function onLiveDateFilterChange() {
            loadLiveSessions(true);
        }

        function searchInAllHistory() {
            const dateSelect = document.getElementById('liveDateFilter');
            if (dateSelect) {
                dateSelect.value = 'all';
            }
            loadLiveSessions(true);
        }

        function populateLiveDateOptions(availableDates, selectedValue) {
            const dateSelect = document.getElementById('liveDateFilter');
            if (!dateSelect || !Array.isArray(availableDates)) return;

            const currentVal = selectedValue || dateSelect.value || 'today';
            const totalAll = availableDates.reduce((acc, d) => acc + (d.count || 0), 0);
            const todayItem = availableDates.find(d => d.isToday);

            let html = '<option value="today">📅 Hari Ini' + (todayItem ? ' (' + escapeHtml(todayItem.date) + ' • ' + todayItem.count + ' sesi)' : '') + '</option>';
            html += '<option value="all">📚 Semua Riwayat (' + totalAll + ' sesi)</option>';

            availableDates.filter(d => !d.isToday).forEach(d => {
                html += '<option value="' + escapeHtml(d.date) + '">🗓️ ' + escapeHtml(d.date) + ' (' + d.count + ' sesi)</option>';
            });

            if (dateSelect.dataset.signature !== html) {
                dateSelect.innerHTML = html;
                dateSelect.dataset.signature = html;
            }
            dateSelect.value = currentVal;
        }

        async function loadLiveSessions(isManual = false) {
            try {
                const dateSelect = document.getElementById('liveDateFilter');
                const eselonSelect = document.getElementById('liveEselonFilter');
                const selectedFilter = dateSelect ? (dateSelect.value || 'today') : 'today';
                const selectedEselon = eselonSelect ? (eselonSelect.value || 'ALL') : 'ALL';
                const queryUrl = '/api/livechat/sessions?date=' + encodeURIComponent(selectedFilter) +
                    (selectedEselon && selectedEselon !== 'ALL' ? '&eselon=' + encodeURIComponent(selectedEselon) : '');
                const res = await fetch(queryUrl, {
                    headers: currentAuthToken ? { 'Authorization': 'Bearer ' + currentAuthToken } : {}
                });
                if (res.status === 401) return showLoginView();

                const data = await res.json();
                if (data.success) {
                    liveSessionsData = data.data || [];
                    populateLiveDateOptions(data.availableDates || [], selectedFilter);

                    const totalLabelEl = document.getElementById('metricLiveTotalLabel');
                    if (totalLabelEl) {
                        if (selectedFilter === 'all') {
                            totalLabelEl.innerText = 'Total Sesi (Semua Riwayat)';
                        } else if (selectedFilter === 'today' || selectedFilter === data.date) {
                            totalLabelEl.innerText = 'Total Sesi Hari Ini';
                        } else {
                            totalLabelEl.innerText = 'Total Sesi (' + selectedFilter + ')';
                        }
                    }

                    document.getElementById('metricLiveTotal').innerText = data.summary.total || 0;
                    document.getElementById('metricLiveActive').innerText = data.summary.liveCsCount || 0;
                    document.getElementById('metricLivePending').innerText = data.summary.pendingCount || 0;
                    document.getElementById('metricLiveDone').innerText = data.summary.doneCount || 0;

                    const activeTotal = (data.summary.liveCsCount || 0) + (data.summary.pendingCount || 0);
                    const badge = document.getElementById('badgeLiveCount');
                    badge.innerText = activeTotal;
                    badge.className = activeTotal > 0 ? 'tab-badge green' : 'tab-badge';

                    renderLiveSessions();

                    // Jika transkrip sedang terbuka, perbarui transkrip secara otomatis
                    if (activeTranscriptPhone) {
                        loadTranscript(activeTranscriptPhone, false, activeTranscriptSessionId, activeTranscriptDate);
                    }
                }
            } catch (e) {
                console.error("Gagal memuat sesi live chat:", e);
            }
        }

        function renderLiveSessions() {
            const container = document.getElementById('liveSessionsContainer');
            const search = (document.getElementById('liveSearchInput').value || '').toLowerCase().trim();
            const filter = document.getElementById('liveStatusFilter').value;
            const dateFilterEl = document.getElementById('liveDateFilter');
            const selectedDateVal = dateFilterEl ? (dateFilterEl.value || 'today') : 'today';

            let filtered = liveSessionsData;
            if (filter) {
                filtered = filtered.filter(s => s.status === filter);
            }
            if (search) {
                filtered = filtered.filter(s => 
                    (s.nama && s.nama.toLowerCase().includes(search)) ||
                    (s.instansi && s.instansi.toLowerCase().includes(search)) ||
                    (s.phone && s.phone.includes(search)) ||
                    (s.trackingId && s.trackingId.toLowerCase().includes(search)) ||
                    (s.pertanyaan && s.pertanyaan.toLowerCase().includes(search)) ||
                    (s.sessionDate && s.sessionDate.includes(search))
                );
            }

            if (filtered.length === 0) {
                let extraHint = '';
                if (search && selectedDateVal !== 'all') {
                    extraHint = '<div style="margin-top:0.85rem;">' +
                        '<p style="font-size:0.85rem; color:var(--slate-500); margin-bottom:0.65rem;">Data mungkin berada pada riwayat hari-hari sebelumnya.</p>' +
                        '<button class="btn-primary" style="padding:0.45rem 0.95rem; font-size:0.85rem;" onclick="searchInAllHistory()">📚 Cari "' + escapeHtml(search) + '" di Semua Riwayat</button>' +
                    '</div>';
                }
                container.innerHTML = '<div style="grid-column:1/-1; text-align:center; padding:3rem; background:white; border-radius:14px; border:1px solid var(--slate-200); color:var(--slate-600);">' +
                    '📭 Belum ada sesi percakapan pemohon yang sesuai kriteria filter saat ini.' +
                    extraHint +
                '</div>';
                return;
            }

            container.innerHTML = filtered.map(s => {
                let cardClass = 'session-card';
                let badgeClass = 'status-badge';
                if (s.isLiveCs) {
                    cardClass += ' live-cs';
                    badgeClass += ' live-cs';
                } else if (s.isPending) {
                    cardClass += ' pending';
                    badgeClass += ' pending';
                } else if (s.sumberJawaban === 'BOT') {
                    badgeClass += ' ai';
                } else {
                    cardClass += ' closed';
                    badgeClass += ' done';
                }

                const safePhone = String(s.cleanPhone || '').replace(/'/g, '');
                const safeId = String(s.id || '').replace(/'/g, '');
                const safeDate = String(s.sessionDate || '').replace(/'/g, '');

                return '<div class="' + cardClass + '">' +
                    '<div>' +
                        '<div class="session-header">' +
                            '<div>' +
                                '<div class="session-user-name">👤 ' + escapeHtml(s.nama) + '</div>' +
                                '<div class="session-org">🏢 ' + escapeHtml(s.instansi) + ' &nbsp;•&nbsp; <span class="eselon-pill" style="font-size:0.72rem; padding:1px 7px;">🏛️ ' + escapeHtml(s.eselon || 'Setjen / PPID') + '</span></div>' +
                            '</div>' +
                            '<span class="' + badgeClass + '">' + s.status + '</span>' +
                        '</div>' +
                        '<div class="session-body">' +
                            '<strong>Pertanyaan:</strong> ' + escapeHtml(truncate(s.pertanyaan, 100)) + '<br>' +
                            '<strong>Respon:</strong> ' + escapeHtml(truncate(s.jawaban, 90)) +
                        '</div>' +
                    '</div>' +
                    '<div class="session-meta">' +
                        '<div>' +
                            '<span>🆔 ' + escapeHtml(s.trackingId) + '</span><br>' +
                            '<span>🕒 ' + escapeHtml(s.waktu) + '</span>' +
                        '</div>' +
                        '<button class="btn-primary" style="padding:0.4rem 0.8rem; font-size:0.8rem;" onclick="openTranscriptModal(\\'' + safePhone + '\\', \\'' + safeId + '\\', \\'' + safeDate + '\\')">' +
                            '👁️ Transkrip' +
                        '</button>' +
                    '</div>' +
                '</div>';
            }).join('');
        }

        function toggleAutoRefresh(enable) {
            if (liveRefreshTimer) clearInterval(liveRefreshTimer);
            if (enable) {
                liveRefreshTimer = setInterval(() => {
                    loadLiveSessions();
                }, 4000); // Polling setiap 4 detik
            }
        }

        // 6. TRANSKRIP OBROLAN MODAL
        async function openTranscriptModal(phone, sessionId = '', sessionDate = '') {
            activeTranscriptPhone = phone;
            activeTranscriptSessionId = sessionId || '';
            activeTranscriptDate = sessionDate || '';
            document.getElementById('transcriptModal').style.display = 'flex';
            loadTranscript(phone, true, activeTranscriptSessionId, activeTranscriptDate);
        }

        function closeTranscriptModal() {
            activeTranscriptPhone = null;
            activeTranscriptSessionId = null;
            activeTranscriptDate = null;
            document.getElementById('transcriptModal').style.display = 'none';
        }

        async function loadTranscript(phone, showLoading = true, sessionId = '', sessionDate = '') {
            const chatBox = document.getElementById('transcriptChatContainer');
            const cardBox = document.getElementById('transcriptApplicantCard');
            if (showLoading) {
                chatBox.innerHTML = '<div style="text-align:center; padding:1.5rem; color:var(--slate-600);">⏳ Memuat transkrip percakapan...</div>';
            }

            try {
                let url = '/api/livechat/transcript?phone=' + encodeURIComponent(phone || '');
                if (sessionId) url += '&sessionId=' + encodeURIComponent(sessionId);
                if (sessionDate) url += '&date=' + encodeURIComponent(sessionDate);
                const res = await fetch(url, {
                    headers: currentAuthToken ? { 'Authorization': 'Bearer ' + currentAuthToken } : {}
                });
                const data = await res.json();
                if (res.ok && data.success) {
                    const app = data.applicant || {};
                    document.getElementById('transcriptTitle').innerText = 'Transkrip: ' + (app.nama || 'Pemohon');
                    document.getElementById('transcriptSubtitle').innerText = 'ID: ' + (app.trackingId || '-') + ' | HP: +' + phone;

                    cardBox.innerHTML = '<div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:0.5rem;">' +
                        '<div><strong>Nama Pemohon:</strong> ' + escapeHtml(app.nama) + '</div>' +
                        '<div><strong>Instansi / Perusahaan:</strong> ' + escapeHtml(app.instansi) + '</div>' +
                        '<div><strong>Alamat Email:</strong> ' + escapeHtml(app.email) + '</div>' +
                        '<div><strong>Nomor WhatsApp:</strong> +' + phone + '</div>' +
                        '<div><strong>ID Tracking:</strong> ' + escapeHtml(app.trackingId) + '</div>' +
                        '<div><strong>Kategori Eselon:</strong> ' + escapeHtml(app.eselon || 'Setjen / PPID') + '</div>' +
                    '</div>';

                    document.getElementById('transcriptWaLinkContainer').innerHTML = 
                        '<a href="https://wa.me/' + phone + '" target="_blank" class="btn-primary" style="text-decoration:none; font-size:0.85rem; padding:0.5rem 1rem;">' +
                            '💬 Buka Chat di WhatsApp' +
                        '</a>';

                    const msgs = data.messages || [];
                    if (msgs.length === 0) {
                        chatBox.innerHTML = '<div style="text-align:center; padding:1.5rem; color:var(--slate-600);">Belum ada riwayat pesan obrolan untuk nomor ini.</div>';
                    } else {
                        chatBox.innerHTML = msgs.map(m => {
                            let bClass = 'chat-bubble ' + m.role;
                            let senderName = m.role === 'user' ? (app.nama || 'Pemohon') : (m.role === 'officer' ? '👨‍💻 Petugas PPID KKP' : '🤖 Asisten AI PPID');
                            return '<div class="' + bClass + '">' +
                                '<div class="chat-sender">' + escapeHtml(senderName) + '</div>' +
                                '<div style="white-space:pre-wrap;">' + escapeHtml(m.text) + '</div>' +
                                '<div class="chat-time">' + escapeHtml(m.timestamp || '') + '</div>' +
                            '</div>';
                        }).join('');
                    }
                }
            } catch (err) {
                chatBox.innerHTML = '<div style="color:var(--red); padding:1rem;">Gagal memuat transkrip: ' + err.message + '</div>';
            }
        }

        // 7. MANAJEMEN FAQ
        async function loadFaqList() {
            try {
                const res = await fetch('/api/faq', {
                    headers: currentAuthToken ? { 'Authorization': 'Bearer ' + currentAuthToken } : {}
                });
                const data = await res.json();
                if (data.success) {
                    allFaqData = data.data || [];
                    filterFaq();
                }
            } catch (e) {
                console.error("Gagal memuat FAQ:", e);
            }
        }

        function filterFaq() {
            const search = (document.getElementById('searchInput').value || '').toLowerCase().trim();
            const eselon = document.getElementById('eselonFilter').value;
            const tbody = document.getElementById('faqTableBody');

            let filtered = allFaqData;
            if (eselon) {
                filtered = filtered.filter(item => (item.eselon || '').toLowerCase().includes(eselon.toLowerCase()));
            }
            if (search) {
                filtered = filtered.filter(item => {
                    const kwStr = Array.isArray(item.keywords) ? item.keywords.join(' ') : (item.keywords || '');
                    const ansStr = item.answer || item.jawaban || '';
                    const qStr = item.pertanyaan || item.topik || '';
                    return kwStr.toLowerCase().includes(search) || ansStr.toLowerCase().includes(search) || qStr.toLowerCase().includes(search);
                });
            }

            if (filtered.length === 0) {
                tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:2rem; color:var(--slate-600);">Tidak ada data FAQ yang cocok dengan pencarian Anda.</td></tr>';
                return;
            }

            const isReadOnly = currentUserProfile && currentUserProfile.role === 'pimpinan';
            const isFull = currentUserProfile && (currentUserProfile.isFullAccess || currentUserProfile.role === 'pusdatin');

            tbody.innerHTML = filtered.map((item, idx) => {
                const kwTags = Array.isArray(item.keywords) 
                    ? item.keywords.map(k => '<span class="keyword-tag">' + escapeHtml(k) + '</span>').join('')
                    : '<span class="keyword-tag">' + escapeHtml(item.keywords || '') + '</span>';

                const realIndex = item._index !== undefined ? item._index : allFaqData.indexOf(item);
                const canEditItem = isFull || Boolean(item.canEdit);

                let actionButtons;
                if (isReadOnly) {
                    actionButtons = '<span style="color:var(--slate-400); font-size:0.75rem; font-weight:600; padding:0.25rem 0.5rem; background:var(--slate-100); border-radius:4px;">👁️ Pantau</span>';
                } else if (!canEditItem) {
                    actionButtons = '<span style="color:#64748B; font-size:0.74rem; font-weight:600; padding:0.25rem 0.55rem; background:#F1F5F9; border:1px solid #E2E8F0; border-radius:6px;" title="Hanya admin unit ini atau Pusdatin yang dapat mengubah">🔒 Unit Lain</span>';
                } else {
                    actionButtons = '<button class="btn-secondary" style="padding:0.35rem 0.65rem; margin-right:4px;" onclick="openEditModal(' + realIndex + ')" title="Edit FAQ">✏️</button>' +
                        '<button class="btn-secondary" style="padding:0.35rem 0.65rem; color:var(--red);" onclick="deleteFaq(' + realIndex + ')" title="Hapus FAQ">🗑️</button>';
                }

                return '<tr>' +
                    '<td style="text-align:center; font-weight:700; color:var(--slate-600);">' + (idx + 1) + '</td>' +
                    '<td>' + kwTags + '</td>' +
                    '<td><strong>' + escapeHtml(item.pertanyaan || item.topik || '-') + '</strong></td>' +
                    '<td style="white-space:pre-wrap; line-height:1.45;">' + escapeHtml(truncate(item.answer || item.jawaban || '', 180)) + '</td>' +
                    '<td><span class="eselon-pill">' + escapeHtml(item.eselon || 'Setjen / PPID') + '</span></td>' +
                    '<td style="text-align:center; white-space:nowrap;">' + actionButtons + '</td>' +
                '</tr>';
            }).join('');
        }

        function applyModalEselonLock(defaultValue) {
            const sel = document.getElementById('modalEselon');
            const hint = document.getElementById('modalEselonLockHint');
            const isFull = currentUserProfile && (currentUserProfile.isFullAccess || currentUserProfile.role === 'pusdatin');
            if (!isFull && currentUserProfile && currentUserProfile.eselonScope && currentUserProfile.eselonScope !== 'ALL') {
                sel.value = currentUserProfile.eselonScope;
                sel.disabled = true;
                if (hint) {
                    hint.style.display = 'block';
                    hint.innerText = '🔒 Terkunci otomatis ke unit Anda: ' + currentUserProfile.eselonScope;
                }
            } else {
                sel.disabled = false;
                sel.value = defaultValue || 'Setjen / PPID';
                if (hint) hint.style.display = 'none';
            }
        }

        function openAddModal() {
            document.getElementById('modalTitle').innerText = 'Tambah FAQ Baru';
            document.getElementById('editIndex').value = '-1';
            document.getElementById('modalKeywords').value = '';
            document.getElementById('modalPertanyaan').value = '';
            applyModalEselonLock('Setjen / PPID');
            document.getElementById('modalAnswer').value = '';
            document.getElementById('faqModal').style.display = 'flex';
        }

        function openEditModal(index) {
            const item = allFaqData.find(x => x._index === index) || allFaqData[index];
            if (!item) return;

            const isFull = currentUserProfile && (currentUserProfile.isFullAccess || currentUserProfile.role === 'pusdatin');
            if (!isFull && !item.canEdit) {
                alert('Akses ditolak: Anda hanya dapat mengubah FAQ milik unit ' + (currentUserProfile ? currentUserProfile.eselonScope : '') + '.');
                return;
            }

            document.getElementById('modalTitle').innerText = 'Edit Data FAQ (#' + (index + 1) + ')';
            document.getElementById('editIndex').value = index;
            document.getElementById('modalKeywords').value = Array.isArray(item.keywords) ? item.keywords.join(', ') : (item.keywords || '');
            document.getElementById('modalPertanyaan').value = item.pertanyaan || item.topik || '';
            applyModalEselonLock(item.eselon || 'Setjen / PPID');
            document.getElementById('modalAnswer').value = item.answer || item.jawaban || '';
            document.getElementById('faqModal').style.display = 'flex';
        }

        function closeFaqModal() {
            document.getElementById('faqModal').style.display = 'none';
        }

        async function saveFaq() {
            const editIndex = parseInt(document.getElementById('editIndex').value, 10);
            const keywords = document.getElementById('modalKeywords').value.trim();
            const pertanyaan = document.getElementById('modalPertanyaan').value.trim();
            const eselon = document.getElementById('modalEselon').value;
            const answer = document.getElementById('modalAnswer').value.trim();

            if (!keywords || !answer) {
                alert('Kata Kunci dan Jawaban Resmi Bot wajib diisi.');
                return;
            }

            const payload = { keywords, answer, pertanyaan, eselon };
            const isEdit = editIndex >= 0;
            const url = isEdit ? '/api/faq/' + editIndex : '/api/faq';
            const method = isEdit ? 'PUT' : 'POST';

            try {
                const res = await fetch(url, {
                    method: method,
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': 'Bearer ' + currentAuthToken
                    },
                    body: JSON.stringify(payload)
                });
                const data = await res.json();
                if (res.ok && data.success) {
                    showToast('✅ ' + data.message);
                    closeFaqModal();
                    loadFaqList();
                    loadSystemStatus();
                } else {
                    alert('Gagal menyimpan: ' + (data.message || 'Error'));
                }
            } catch (err) {
                alert('Terjadi kesalahan jaringan: ' + err.message);
            }
        }

        async function deleteFaq(index) {
            const item = allFaqData.find(x => x._index === index) || allFaqData[index];
            if (!item) return;
            if (!confirm('Apakah Anda yakin ingin menghapus FAQ ini?\\n\\n' + (item.pertanyaan || item.keywords))) return;

            try {
                const res = await fetch('/api/faq/' + index, {
                    method: 'DELETE',
                    headers: { 'Authorization': 'Bearer ' + currentAuthToken }
                });
                const data = await res.json();
                if (res.ok && data.success) {
                    showToast('🗑️ ' + data.message);
                    loadFaqList();
                    loadSystemStatus();
                } else {
                    alert('Gagal menghapus: ' + (data.message || 'Error'));
                }
            } catch (err) {
                alert('Kesalahan jaringan: ' + err.message);
            }
        }

        // 8. UPLOAD / IMPORT FILE
        function openUploadModal() {
            document.getElementById('fileUploadInput').value = '';
            const notice = document.getElementById('uploadScopeNotice');
            const replaceOpt = document.getElementById('uploadModeReplaceOpt');
            const isFull = currentUserProfile && (currentUserProfile.isFullAccess || currentUserProfile.role === 'pusdatin');

            if (!isFull && currentUserProfile && currentUserProfile.eselonScope && currentUserProfile.eselonScope !== 'ALL') {
                const scope = currentUserProfile.eselonScope;
                if (notice) {
                    notice.style.display = 'block';
                    notice.innerHTML = '🔒 <strong>Batasan Unit (' + escapeHtml(scope) + '):</strong> File yang diunggah hanya boleh berisi FAQ untuk unit <strong>' + escapeHtml(scope) + '</strong> (atau kosongkan kolom Eselon agar terisi otomatis). Unggahan yang mencantumkan unit Eselon lain akan ditolak sistem.';
                }
                if (replaceOpt) {
                    replaceOpt.innerText = 'Timpa Khusus Unit ' + scope + ' (Replace) - FAQ unit lain tetap aman';
                }
            } else {
                if (notice) notice.style.display = 'none';
                if (replaceOpt) replaceOpt.innerText = 'Timpa Penuh (Replace) - Ganti seluruh database';
            }

            document.getElementById('uploadModal').style.display = 'flex';
        }

        function closeUploadModal() {
            document.getElementById('uploadModal').style.display = 'none';
        }

        async function processUploadFile() {
            const fileInput = document.getElementById('fileUploadInput');
            const mode = document.getElementById('uploadModeSelect').value;

            if (!fileInput.files || fileInput.files.length === 0) {
                alert('Silakan pilih file Excel (.xlsx) atau JSON (.json) terlebih dahulu.');
                return;
            }

            const file = fileInput.files[0];
            const reader = new FileReader();

            reader.onload = async function(e) {
                const base64Data = e.target.result.split(',')[1];
                try {
                    const res = await fetch('/api/faq/upload', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': 'Bearer ' + currentAuthToken
                        },
                        body: JSON.stringify({
                            fileName: file.name,
                            fileBase64: base64Data,
                            mode: mode
                        })
                    });
                    const data = await res.json();
                    if (res.ok && data.success) {
                        showToast('🎉 ' + data.message);
                        closeUploadModal();
                        loadFaqList();
                        loadSystemStatus();
                    } else {
                        alert('Gagal impor: ' + (data.message || 'Error'));
                    }
                } catch (err) {
                    alert('Terjadi kesalahan jaringan saat upload: ' + err.message);
                }
            };

            reader.readAsDataURL(file);
        }

        function exportExcel() {
            window.location.href = '/api/faq/export-excel';
        }

        // ==========================================
        // 📊 FUNGSI REKAPITULASI HARIAN
        // ==========================================
        function getSelectedRekapDate() {
            const sel = document.getElementById('rekapDateFilter');
            return sel ? (sel.value || 'today') : 'today';
        }

        function getSelectedRekapEselon() {
            const sel = document.getElementById('rekapEselonFilter');
            return sel ? (sel.value || 'ALL') : 'ALL';
        }

        function downloadRekapExcel() {
            const params = [];
            const selectedDate = getSelectedRekapDate();
            const selectedEselon = getSelectedRekapEselon();
            if (selectedDate && selectedDate !== 'today') params.push('date=' + encodeURIComponent(selectedDate));
            if (selectedEselon && selectedEselon !== 'ALL') params.push('eselon=' + encodeURIComponent(selectedEselon));
            if (currentAuthToken) params.push('token=' + encodeURIComponent(currentAuthToken));
            window.location.href = '/api/rekap/export-excel' + (params.length ? '?' + params.join('&') : '');
        }

        function downloadRekapCsv() {
            const params = [];
            const selectedDate = getSelectedRekapDate();
            const selectedEselon = getSelectedRekapEselon();
            if (selectedDate && selectedDate !== 'today') params.push('date=' + encodeURIComponent(selectedDate));
            if (selectedEselon && selectedEselon !== 'ALL') params.push('eselon=' + encodeURIComponent(selectedEselon));
            if (currentAuthToken) params.push('token=' + encodeURIComponent(currentAuthToken));
            window.location.href = '/api/rekap/export-csv' + (params.length ? '?' + params.join('&') : '');
        }

        function populateRekapDateOptions(availableDates, selectedValue) {
            const sel = document.getElementById('rekapDateFilter');
            if (!sel || !Array.isArray(availableDates)) return;

            const currentVal = selectedValue || sel.value || 'today';
            const todayItem = availableDates.find(d => d.isToday);
            let html = '<option value="today">📅 Hari Ini' + (todayItem ? ' (' + escapeHtml(todayItem.date) + ' • ' + todayItem.count + ' sesi)' : '') + '</option>';
            availableDates.filter(d => !d.isToday).forEach(d => {
                html += '<option value="' + escapeHtml(d.date) + '">🗓️ ' + escapeHtml(d.date) + ' (' + d.count + ' sesi)</option>';
            });

            if (sel.dataset.signature !== html) {
                sel.innerHTML = html;
                sel.dataset.signature = html;
            }
            sel.value = currentVal;
        }

        async function loadRekapSummary() {
            try {
                const selectedDate = getSelectedRekapDate();
                const selectedEselon = getSelectedRekapEselon();
                const url = '/api/rekap/summary?date=' + encodeURIComponent(selectedDate) +
                    (selectedEselon && selectedEselon !== 'ALL' ? '&eselon=' + encodeURIComponent(selectedEselon) : '');
                const res = await fetch(url, {
                    headers: currentAuthToken ? { 'Authorization': 'Bearer ' + currentAuthToken } : {}
                });
                if (res.status === 401) return;
                const data = await res.json();
                if (!data.success) return;

                populateRekapDateOptions(data.availableDates || [], selectedDate);

                const labelTotal = document.getElementById('rekapMetricTotalLabel');
                if (labelTotal) {
                    labelTotal.innerText = (selectedDate === 'today' || selectedDate === data.todayDate)
                        ? 'Total Sesi Masuk Hari Ini'
                        : 'Total Sesi (' + selectedDate + ')';
                }

                const mTotal = document.getElementById('rekapMetricTotal');
                const mInfo = document.getElementById('rekapMetricInfo');
                const mAduan = document.getElementById('rekapMetricAduan');
                const mDone = document.getElementById('rekapMetricDone');
                if (mTotal) mTotal.innerText = data.totalRecords || 0;
                if (mInfo) mInfo.innerText = data.totalInformasi || 0;
                if (mAduan) mAduan.innerText = data.totalPengaduan || 0;
                if (mDone) mDone.innerText = data.totalDone || 0;

                const tbody = document.getElementById('rekapTableBody');
                if (!tbody) return;
                if (!data.records || data.records.length === 0) {
                    tbody.innerHTML = '<tr><td colspan="9" style="text-align:center; padding:2rem; color:var(--slate-400);">Belum ada permohonan informasi/pengaduan yang tercatat pada tanggal ini.</td></tr>';
                    return;
                }

                tbody.innerHTML = data.records.map(r => {
                    const statusBadge = r.status === 'Selesai' 
                        ? '<span class="badge" style="background:#dcfce7; color:#15803d; font-weight:700;">Selesai</span>'
                        : '<span class="badge" style="background:#fef3c7; color:#b45309; font-weight:700;">Dalam Proses</span>';
                    const verifBadge = r.verifikator === 'Petugas PPID'
                        ? '<span class="badge" style="background:#e0f2fe; color:#0369a1;">👨‍💻 Petugas</span>'
                        : '<span class="badge" style="background:#f1f5f9; color:#475569;">🤖 Bot AI</span>';

                    return '<tr>' +
                        '<td style="text-align:center;">' + r.no + '</td>' +
                        '<td><code style="background:#f1f5f9; padding:2px 6px; border-radius:4px;">' + escapeHtml(r.idTracking) + '</code></td>' +
                        '<td>' + escapeHtml(r.waktu) + '</td>' +
                        '<td><strong>' + escapeHtml(r.nama) + '</strong></td>' +
                        '<td>' + escapeHtml(r.instansi) + '</td>' +
                        '<td style="max-width:280px; white-space:pre-wrap;">' + escapeHtml(r.pertanyaan) + '</td>' +
                        '<td>' + escapeHtml(r.eselon) + '</td>' +
                        '<td>' + verifBadge + '</td>' +
                        '<td>' + statusBadge + '</td>' +
                        '</tr>';
                }).join('');
            } catch (err) {
                console.error('Gagal memuat ringkasan rekap harian:', err);
            }
        }

        // Helper Utilities
        function showToast(msg) {
            const toast = document.getElementById('toastNotification');
            toast.innerText = msg;
            toast.style.display = 'flex';
            setTimeout(() => { toast.style.display = 'none'; }, 3500);
        }

        function escapeHtml(str) {
            if (!str) return '';
            return str.toString()
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#039;');
        }

        function truncate(str, maxLen = 100) {
            if (!str) return '';
            return str.length > maxLen ? str.slice(0, maxLen) + '...' : str;
        }
    </script>
</body>
</html>`;
}

// Inisialisasi Server
let serverInstance = null;

function startServer(port = PORT) {
    if (serverInstance) return serverInstance;

    serverInstance = http.createServer(handleRequest);
    serverInstance.listen(port, '0.0.0.0', () => {
        const ips = getLocalIpList();
        console.log(`\n======================================================`);
        console.log(`🌊 [PORTAL ADMIN & MONITORING PPID KKP] Server Web Aktif!`);
        console.log(`🔒 Dilengkapi Autentikasi Keamanan Pusdatin KKP`);
        console.log(`💬 Pemantauan Real-Time Live Chat Eselon Aktif`);
        console.log(`🖥️  Akses Komputer Lokal: http://localhost:${port}`);
        if (ips.length > 0) {
            console.log(`🌐 Akses Divisi Lain (Jaringan LAN / Wi-Fi Kantor KKP):`);
            ips.forEach(ip => {
                console.log(`   👉 http://${ip}:${port}`);
            });
        }
        console.log(`📁 File Database FAQ: ${FAQ_PATH}`);
        console.log(`======================================================\n`);
    });

    return serverInstance;
}

// Jika dijalankan langsung: node dashboardServer.js
if (require.main === module) {
    startServer(PORT);
}

module.exports = {
    startServer,
    setLiveChatDataSource,
    readFaqFile,
    writeFaqFileWithBackup,
    handleRequest,
    USERS,
    activeSessions
};
