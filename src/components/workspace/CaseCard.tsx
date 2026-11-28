'use client';

import { useId, useState } from 'react';
import { ChevronDown, ChevronUp, FileText } from 'lucide-react';

export interface CaseCardProps {
  missionId: 1 | 2 | 3 | 4 | 5;
  title: string;
  kkaTopic: string;
  caseNarrative: string;
}

export function CaseCard({
  missionId,
  title,
  kkaTopic,
  caseNarrative,
}: CaseCardProps) {
  const [isExpanded, setIsExpanded] = useState(true);
  const contentId = useId();

  return (
    <article className="overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
      <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#0F766E]/20 bg-[#F0FDFA] text-[#0F766E]">
            <FileText className="h-4 w-4" strokeWidth={2} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#0F766E]">
                STUDI KASUS · MISI {missionId}
              </span>
              <span className="hidden rounded border border-[#E2E8F0] bg-[#F8FAFC] px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-[#475569] sm:inline-block">
                {kkaTopic}
              </span>
            </div>
            <h1 className="truncate text-sm font-bold text-[#0F172A] sm:text-[15px]">
              {title}
            </h1>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          aria-expanded={isExpanded}
          aria-controls={contentId}
          className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-semibold text-[#475569] transition-colors hover:border-[#0F766E]/40 hover:text-[#0F766E]"
        >
          <span>{isExpanded ? 'Lipat' : 'Buka'}</span>
          {isExpanded ? (
            <ChevronUp className="h-3.5 w-3.5" strokeWidth={2} />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" strokeWidth={2} />
          )}
        </button>
      </div>

      {isExpanded && (
        <div
          id={contentId}
          className="border-t border-[#E2E8F0] px-4 py-4 text-sm leading-relaxed text-[#0F172A] whitespace-pre-line sm:px-5"
        >
          {caseNarrative}
        </div>
      )}
    </article>
  );
}
