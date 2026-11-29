'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, Map, RefreshCw } from 'lucide-react';

interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  useEffect(() => {
    // Catat referensi ringkas saja di console tanpa merender stack trace ke UI siswa
    console.error(
      '[Nalar GlobalError]',
      error.digest ? `digest=${error.digest}` : 'unexpected_client_error'
    );
  }, [error]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-4 py-12 text-[#0F172A]">
      <div className="w-full max-w-md rounded-2xl border border-[#E2E8F0] bg-white p-8 text-center">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-200 bg-[#FFFBEB] text-[#D97706]">
          <AlertTriangle className="h-7 w-7" strokeWidth={2} />
        </div>

        <h1 className="text-xl font-extrabold tracking-tight text-[#0F172A]">
          Terjadi Kendala Sementara
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#475569]">
          Ups, terjadi kendala sementara pada halaman ini. Data progresmu tetap
          aman.
        </p>

        {error.digest && (
          <p className="mt-3 inline-block rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1 font-mono text-[11px] text-[#64748B]">
            Kode referensi: {error.digest}
          </p>
        )}

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={reset}
            className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#115E59]"
          >
            <RefreshCw className="h-4 w-4" strokeWidth={2} />
            <span>Coba Muat Ulang</span>
          </button>
          <Link
            href="/dashboard"
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#E2E8F0] bg-white px-5 py-2.5 text-sm font-semibold text-[#0F172A] transition-colors hover:bg-[#F8FAFC]"
          >
            <Map className="h-4 w-4 text-[#0F766E]" strokeWidth={2} />
            <span>Kembali ke Peta Belajar</span>
          </Link>
        </div>
      </div>
    </main>
  );
}
