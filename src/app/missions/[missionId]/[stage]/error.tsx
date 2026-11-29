'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, Map, RefreshCw, ShieldCheck } from 'lucide-react';

interface MissionWorkspaceErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function MissionWorkspaceError({
  error,
  reset,
}: MissionWorkspaceErrorProps) {
  useEffect(() => {
    console.error(
      '[Nalar MissionWorkspaceError]',
      error.digest ? `digest=${error.digest}` : 'unexpected_workspace_error'
    );
  }, [error]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-4 py-12 text-[#0F172A]">
      <div className="w-full max-w-lg rounded-2xl border border-[#E2E8F0] bg-white p-8 text-center">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-200 bg-[#FFFBEB] text-[#D97706]">
          <AlertTriangle className="h-7 w-7" strokeWidth={2} />
        </div>

        <h1 className="text-xl font-extrabold tracking-tight text-[#0F172A]">
          Ruang Kerja Misi Perlu Dimuat Ulang
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#475569]">
          Ups, terjadi kendala sementara saat menampilkan ruang kerja misi ini.
          Kamu bisa langsung memuat ulang tanpa kehilangan pekerjaanmu.
        </p>

        <div className="mt-4 inline-flex items-center gap-2 rounded-xl border border-[#16A34A]/25 bg-[#F0FDF4] px-3.5 py-2 text-xs font-semibold text-[#15803D]">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#16A34A]" strokeWidth={2} />
          <span>Draf jawaban dan kodemu tetap tersimpan lokal dengan aman.</span>
        </div>

        {error.digest && (
          <div className="mt-3">
            <span className="inline-block rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1 font-mono text-[11px] text-[#64748B]">
              Kode referensi: {error.digest}
            </span>
          </div>
        )}

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={reset}
            className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#115E59]"
          >
            <RefreshCw className="h-4 w-4" strokeWidth={2} />
            <span>Muat Ulang Ruang Kerja</span>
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
