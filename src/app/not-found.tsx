import Link from 'next/link';
import { Compass, Home, Map } from 'lucide-react';

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-4 py-12 text-[#0F172A]">
      <div className="w-full max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-8 text-center">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#0F766E]/20 bg-[#F0FDFA] text-[#0F766E]">
          <Compass className="h-7 w-7" strokeWidth={2} />
        </div>

        <p className="font-mono text-xs font-bold uppercase tracking-widest text-[#0F766E]">
          Galat 404
        </p>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-[#0F172A]">
          Halaman Tidak Ditemukan
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#475569]">
          Sepertinya alamat halaman yang kamu tuju tidak tersedia atau sudah
          berpindah. Jangan khawatir, progres belajarmu tetap tersimpan dengan
          aman.
        </p>

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <Link
            href="/dashboard"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#115E59]"
          >
            <Map className="h-4 w-4" strokeWidth={2} />
            <span>Kembali ke Peta Belajar</span>
          </Link>
          <Link
            href="/"
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#E2E8F0] bg-white px-5 py-2.5 text-sm font-semibold text-[#0F172A] transition-colors hover:bg-[#F8FAFC]"
          >
            <Home className="h-4 w-4 text-[#475569]" strokeWidth={2} />
            <span>Ke Halaman Utama</span>
          </Link>
        </div>
      </div>
    </main>
  );
}
