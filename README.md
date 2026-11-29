# Nalar

**Nalar** adalah platform pembelajaran web interaktif untuk melatih penalaran algoritmik dan pemrograman Python dasar bagi siswa SMA. Platform ini menggabungkan alur berpikir komputasional bertahap, bimbingan AI adaptif, serta lingkungan eksekusi kode Python langsung di browser.

## Tujuan

Nalar dikembangkan untuk membantu peserta didik membangun kemampuan pemecahan masalah dan logika pemrograman secara terstruktur—mulai dari memahami permasalahan, merancang alur algoritma, menguji kasus batas (_edge case_), hingga mengimplementasikan dan menguji kode Python—tanpa ketergantungan pada jawaban instan.

## Kemampuan Utama

- **Alur Belajar Bertahap:** Ruang kerja interaktif yang menuntun siswa secara runtut dari tahap penalaran logika hingga implementasi kode.
- **Bimbingan AI Adaptif:** Pendampingan kontekstual berbasis pertanyaan pemantik yang menyesuaikan tingkat kemandirian peserta didik dan menjaga prinsip anti-spoiler.
- **Eksekusi Python di Browser:** Editor kode terintegrasi dengan runtime Python berbasis WebAssembly di dalam Web Worker terisolasi, lengkap dengan pengujian otomatis dan pengaman batas waktu eksekusi.
- **Keamanan & Privasi Data:** Dirancang tanpa pengiriman data identitas pribadi siswa ke layanan AI eksternal serta menerapkan penyimpanan draf otomatis untuk keandalan di lingkungan laboratorium sekolah.
- **Ringan untuk Perangkat Lab:** Menggunakan pemuatan modul sesuai kebutuhan (_lazy loading_ & _code splitting_) agar tetap responsif pada perangkat berspesifikasi terbatas.

## Teknologi

- **Framework & Bahasa:** Next.js 15 (App Router), React, TypeScript, Tailwind CSS
- **Database:** Supabase (PostgreSQL)
- **Runtime Python & Editor:** Pyodide (WebAssembly / Web Worker), CodeMirror 6
- **Layanan AI:** Google Gemini API
- **Pengujian & Infrastruktur:** Vitest, GitHub Actions, Vercel

## Prasyarat Lokal

- **Node.js** versi 22 LTS atau lebih baru
- **Python** versi 3.11+ (diperlukan untuk menjalankan rangkaian uji otomatis lokal)
- Akses konfigurasi proyek Supabase dan kunci API Google Gemini

## Menjalankan Secara Lokal

1. Pasang seluruh dependensi secara deterministik:
   ```bash
   npm ci
   ```
2. Salin berkas templat variabel lingkungan:
   ```bash
   cp .env.example .env.local
   ```
3. Lengkapi seluruh variabel yang diperlukan di `.env.local` (jangan pernah mengunggah `.env.local` ke repositori).
4. Jalankan server pengembangan:
   ```bash
   npm run dev
   ```
   Buka `http://localhost:3000` di browser.

## Skrip Verifikasi

Jalankan rangkaian pemeriksaan berikut untuk memvalidasi tipe, kualitas kode, pengujian otomatis, build produksi, dan keamanan _bundle_:

```bash
npm run typecheck
npm run lint
npm run test -- --run
npm run build
npm run audit:bundle
```

## Status Rilis & Hak Cipta

- **Versi:** `v1.0.0`
- **Status:** Pengembangan terbatas untuk keperluan penelitian akademik.

© 2026 Muhammad Iqbal Ababil. **All Rights Reserved.**

Seluruh kode sumber, materi pembelajaran, konfigurasi, dan rancangan sistem di dalam repositori ini bersifat terbatas. Tidak diizinkan untuk menyalin, memodifikasi, memublikasikan, atau mendistribusikan ulang sebagian maupun seluruh isi repositori tanpa izin tertulis dari penulis.
