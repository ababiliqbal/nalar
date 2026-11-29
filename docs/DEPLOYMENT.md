# Nalar v1.0.0 — Production Deployment & Operations Runbook

Dokumen ini menjadi panduan operasional standar untuk deployment produksi **Nalar** ke Vercel (region Singapore `sin1`), verifikasi pasca-deploy (*live smoke test*), prosedur darurat **Instant Rollback**, dan pembersihan akun uji sebelum sesi kelas riset dimulai.

---

## 1. Arsitektur Deployment & Wilayah Komputasi (`sin1`)

File [`vercel.json`](../vercel.json) di root repositori mengunci seluruh Serverless Functions ke region **Singapore (`sin1`)** agar sejajar dengan database Supabase Southeast Asia (Singapore):

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": "nextjs",
  "regions": ["sin1"]
}
```

### Konfigurasi Endpoint AI Serverless

Seluruh endpoint AI berjalan di **Node.js runtime** secara dinamis per permintaan (dikunci otomatis oleh Next.js 16 `cacheComponents: true` di `next.config.ts`, sehingga Edge runtime dilarang dan ekspor legacy `runtime`/`dynamic` tidak digunakan) dengan batas `maxDuration` aman untuk paket Vercel Hobby maupun Pro:

| Endpoint | Timeout (`maxDuration`) | Catatan Streaming / Keamanan |
| --- | --- | --- |
| `POST /api/ai/chat` | `30` detik | SSE (`text/event-stream`), `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no` |
| `POST /api/ai/hint` | `20` detik | Auto-hint cepat + fallback statis deterministik |
| `POST /api/missions/[missionId]/[stage]/evaluate` | `30` detik | Evaluasi rubrik terstruktur + persistensi progres |
| `POST /api/missions/[missionId]/coding/submit` | `30` detik | Verifikasi kontrak test case server-side + debugging feedback |

---

## 2. Environment Variables Wajib di Vercel (7 Variabel)

Atur ketujuh variabel berikut melalui **Vercel Project Settings -> Environment Variables**.

> **Peringatan Keamanan**: Jangan pernah menuliskan nilai API key, `SUPABASE_SERVICE_ROLE_KEY`, URL Supabase produksi asli, atau `SESSION_SECRET` ke dalam Git, `vercel.json`, maupun dokumen ini. Hanya `NEXT_PUBLIC_PYODIDE_CDN` yang boleh berawalan `NEXT_PUBLIC_`.

| # | Nama Variabel | Format / Contoh Placeholder | Scope `Production` | Scope `Preview` |
| --- | --- | --- | --- | --- |
| 1 | `SUPABASE_URL` | `https://<project-ref>.supabase.co` | Project Supabase **produksi riset** (region Southeast Asia / Singapore) | Project Supabase **staging/preview terpisah** agar uji PR tidak mencemari data riset |
| 2 | `SUPABASE_SERVICE_ROLE_KEY` | `<jwt-service-role-key>` | Service Role Key dari project Supabase produksi (server-only) | Service Role Key dari project Supabase staging (server-only) |
| 3 | `SESSION_SECRET` | `<64-char-random-hex>` (`openssl rand -hex 32`) | Kunci acak 32+ byte khusus produksi (wajib unik) | Kunci acak 32+ byte berbeda agar cookie Preview tidak valid di Production |
| 4 | `GEMINI_API_KEYS` | `<key-1>,<key-2>,<key-3>` (dipisah koma, tanpa spasi) | Pool minimal 3–5+ Gemini API key berdedikasi untuk 30+ siswa serentak | Pool 1–2 Gemini API key khusus pengujian / PR |
| 5 | `GEMINI_MODEL_HINT` | `gemini-3.5-flash-lite` | Model ringan latensi rendah untuk Auto-Hint 6 detik | Sama dengan Production (`gemini-3.5-flash-lite`) |
| 6 | `GEMINI_MODEL_MENTOR` | `gemini-3.5-flash-lite` | Model untuk Mentor Chat SSE, Rubric Evaluator, & Coding Debugging | Sama dengan Production (`gemini-3.5-flash-lite`) |
| 7 | `NEXT_PUBLIC_PYODIDE_CDN` | `https://cdn.jsdelivr.net/pyodide/v0.26.4/full/` | URL CDN Pyodide HTTPS yang sesuai whitelist CSP di `next.config.ts` | Sama dengan Production |

### Cara Membuat `SESSION_SECRET` Secara Aman (Lokal)

```bash
openssl rand -hex 32
```

Atau menggunakan Node.js:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

## 3. Verifikasi Region `sin1`

Setelah deployment produksi berstatus **Ready**, verifikasi bahwa Serverless Function benar-benar dieksekusi di Singapore (`sin1`):

```bash
curl -i https://<domain-produksi-anda>/api/health
```

Pastikan output header memenuhi seluruh poin berikut:
- Status HTTP: `200 OK`
- Header `x-vercel-id` mengandung segmen `sin1` (contoh: `sin1::...`)
- Header `x-powered-by` **tidak ada** (`poweredByHeader: false`)
- Header `cache-control` bernilai `no-store`
- Header `content-security-policy`, `x-frame-options: DENY`, dan `x-content-type-options: nosniff` hadir

---

## 4. Checklist *Live Smoke Test* Pasca-Deploy

Lakukan seluruh pengujian ini menggunakan akun uji berawalan `smoke_` (mis. `smoke_test_01`) sebelum membagikan tautan kepada siswa:

- [ ] **1. Health Check (`/api/health`)**
  - Akses `GET https://<domain-produksi-anda>/api/health`.
  - Pastikan JSON mengembalikan `{"status":"ok","service":"nalar","checks":{"supabase":true,"session":true,"gemini":true}}`.
- [ ] **2. Autentikasi & Cookie `Secure`**
  - Registrasi/masuk akun `smoke_test_01` lalu muat ulang `/pretest` dan `/dashboard`.
  - Buka DevTools -> *Network* -> respons `POST /api/auth/session` -> verifikasi header `Set-Cookie` memuat `HttpOnly; Secure; SameSite=Lax; Path=/`.
  - Jalankan `document.cookie` di Console dan pastikan token sesi **tidak terbaca**.
- [ ] **3. SSE Streaming AI Mentor (`/api/ai/chat`)**
  - Selesaikan pretest singkat lalu buka `/missions/1/logic` dan kirim 1 pertanyaan ke AI Mentor.
  - Verifikasi di tab *Network* bahwa respons `POST /api/ai/chat` memiliki header:
    - `Content-Type: text/event-stream; charset=utf-8`
    - `Cache-Control: no-cache, no-transform`
    - `X-Accel-Buffering: no`
  - Pastikan teks jawaban muncul bertahap (streaming) dan tidak membeku sampai respons selesai seluruhnya.
- [ ] **4. Pyodide WebAssembly di HTTPS + Watchdog 4 Detik**
  - Buka Tahap 4 (`coding`) pada Misi 1 dan klik **Jalankan & Uji Kode** dengan kode valid.
  - Pastikan Pyodide dimuat dari `NEXT_PUBLIC_PYODIDE_CDN` tanpa error CSP di Console dan hasil unit test tampil normal.
  - Uji *infinite loop* (`while True: pass`) -> pastikan eksekusi diputus otomatis oleh watchdog dalam `<= 4` detik dan UI menampilkan peringatan ramah tanpa membekukan browser.
- [ ] **5. Rotasi & Failover Key Pool (`GEMINI_API_KEYS`)**
  - Lakukan 2–3 interaksi AI (hint, chat, evaluate) lalu cek tabel `public.ai_interaction_logs` di Supabase Dashboard.
  - Pastikan kolom `key_alias` mencatat alias (`key_1`, `key_2`, dst.) dan **tidak pernah** menyimpan nilai API key asli.
  - Pastikan tabel `public.api_key_health` tidak dalam status semua key cooldown (`cooldown_until > now()`).

---

## 5. Prosedur Darurat: Vercel Instant Rollback (< 10 Detik)

Jika ditemukan regresi kritis saat sesi kelas berlangsung (misalnya 5xx massal, error CSP, atau kegagalan evaluasi):

### Opsi A — Melalui Vercel Dashboard (Tercepat, < 10 detik)
1. Buka **Vercel Dashboard -> Project Nalar -> Deployments**.
2. Temukan deployment **Production** terakhir yang diketahui stabil (berlabel riwayat `Production`).
3. Klik menu ikon tiga titik (`...`) pada baris deployment tersebut -> pilih **Instant Rollback**.
4. Konfirmasi rollback; traffic produksi langsung dialihkan kembali ke build stabil sebelumnya tanpa menunggu rebuild.

### Opsi B — Melalui Vercel CLI
```bash
vercel rollback <url-deployment-stabil-sebelumnya> --yes
```

### Verifikasi Pasca-Rollback
1. Jalankan ulang `curl -i https://<domain-produksi-anda>/api/health` dan pastikan status `200 OK` dengan `x-vercel-id` mengandung `sin1`.
2. Muat ulang halaman misi pada browser untuk memastikan tidak ada error runtime di Console.
3. Catatan: Rollback Vercel hanya mengembalikan aplikasi Next.js; data siswa yang sudah tersimpan di Supabase tetap utuh.

---

## 6. Prosedur Pembersihan Akun Uji Sebelum Sesi Kelas Riset

Sebelum siswa nyata mulai mendaftar di ruang kelas, bersihkan seluruh akun uji (`smoke_*` / `qa_*`) agar metrik riset bersih dan tidak tercampur data QA.

> **STOP & VERIFY**: Selalu gunakan klausa `WHERE` yang spesifik pada prefix akun uji. **Jangan pernah** menjalankan `TRUNCATE` atau `DELETE` tanpa `WHERE` di database produksi.

### Langkah 1 — Tinjau Akun Uji yang Akan Dihapus (Dry Run)
Jalankan di **Supabase SQL Editor**:

```sql
SELECT id, username, class_name, current_level, created_at
FROM public.students
WHERE username LIKE 'smoke_%'
   OR username LIKE 'qa_%'
ORDER BY created_at DESC;
```

### Langkah 2 — Hapus Akun Uji Secara Terarah
Karena tabel turunan (`pretest_responses`, `mission_progress`, `stage_drafts`, `ai_interaction_logs`, `code_execution_logs`) menggunakan `ON DELETE CASCADE` ke `public.students(id)`, menghapus baris akun uji di `public.students` otomatis membersihkan seluruh jejak telemetri uji terkait:

```sql
DELETE FROM public.students
WHERE username LIKE 'smoke_%'
   OR username LIKE 'qa_%';
```

### Langkah 3 — Bersihkan Status Cooldown Pengujian (Opsional)
Jika pengujian failover sempat memicu cooldown key uji pada `public.api_key_health`:

```sql
DELETE FROM public.api_key_health
WHERE cooldown_until <= now();
```

### Langkah 4 — Audit Integritas Database (Read-Only)
Jalankan skrip audit read-only dari mesin operator untuk memastikan tidak ada anomali data sebelum kelas dimulai:

```bash
node scripts/audit-db-integrity.mjs
```
