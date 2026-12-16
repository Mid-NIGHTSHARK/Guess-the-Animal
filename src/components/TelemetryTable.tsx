import React from 'react';
import { motion } from 'framer-motion';
import { ArrowDown, ArrowUp, Check } from 'lucide-react';
import type { GuessEvaluation, MatchLevel } from '../types/specimen';
import { formatMetricSize } from '../utils/gameLogic';

interface TelemetryTableProps {
  evaluations: GuessEvaluation[];
}

const SPRING = { type: 'spring' as const, stiffness: 380, damping: 32 };

function badgeClasses(level: MatchLevel): string {
  if (level === 'exact') {
    return 'border-exact bg-exact text-[var(--status-exact-ink)]';
  }
  if (level === 'partial') {
    return 'border-partial bg-partial text-[var(--status-partial-ink)]';
  }
  return 'border-hairline bg-[var(--status-miss-bg)] text-[var(--status-miss-ink)]';
}

function formatListTrait(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '—';
  return items.slice(0, 2).join(' · ');
}

export const TelemetryTable: React.FC<TelemetryTableProps> = ({ evaluations }) => {
  if (evaluations.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-hairline bg-surface/50 px-4 py-4 text-center font-mono text-[11px] tracking-[0.06em] text-muted">
        TAXONOMIC TELEMETRY IDLE — SUBMIT FIRST IDENTIFICATION TO TRACE CLUES
      </div>
    );
  }

  return (
    <section aria-label="Taxonomic Resonance Telemetry" className="w-full space-y-2">
      {/* Desktop Column Headers */}
      <div className="hidden grid-cols-[1.45fr_repeat(5,1fr)] gap-1.5 px-2 font-mono text-[10px] tracking-[0.12em] uppercase text-muted sm:grid">
        <span>Specimen</span>
        <span className="text-center">Class</span>
        <span className="text-center">Habitat</span>
        <span className="text-center">Diet</span>
        <span className="text-center">Region</span>
        <span className="text-center">Size</span>
      </div>

      {/* Telemetry Rows (Newest first or chronological? Chronological keeps 1→6 intuition crystal clear, or newest top — let's render chronological so Attempt 1..6 matches Share Grid top-to-bottom!) */}
      <div className="space-y-1.5">
        {evaluations.map((ev, index) => {
          const sizeExact = ev.sizeComparison === 'exact';
          const metricStr = formatMetricSize(ev.animal.sizeCm);

          return (
            <motion.div
              key={ev.animal.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={SPRING}
              className={`rounded-xl border p-2 sm:grid sm:grid-cols-[1.45fr_repeat(5,1fr)] sm:items-center sm:gap-1.5 sm:p-1.5 ${
                ev.isTarget
                  ? 'border-exact/60 bg-exact/10'
                  : 'border-hairline bg-surface'
              }`}
            >
              {/* Animal Identity */}
              <div className="mb-1.5 flex items-baseline justify-between gap-2 px-1 sm:mb-0 sm:block">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-mono text-[10px] text-muted tabular-nums">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="truncate text-xs font-medium text-ink sm:text-[13px]">
                    {ev.animal.commonName}
                  </span>
                </div>
                <span className="truncate font-serif text-[11px] italic text-muted sm:block sm:pl-4">
                  {ev.animal.scientificName}
                </span>
              </div>

              {/* 5 Trait Telemetry Cells */}
              <div className="grid grid-cols-5 gap-1 sm:contents">
                {/* 1. Class */}
                <div
                  className={`flex flex-col items-center justify-center rounded-lg border px-1 py-1.5 text-center ${badgeClasses(
                    ev.classMatch
                  )}`}
                >
                  <span className="font-mono text-[8px] uppercase opacity-75 sm:hidden">Class</span>
                  <span className="truncate max-w-full font-mono text-[10px] font-medium">
                    {ev.animal.taxonomicClass}
                  </span>
                </div>

                {/* 2. Habitat */}
                <div
                  className={`flex flex-col items-center justify-center rounded-lg border px-1 py-1.5 text-center ${badgeClasses(
                    ev.habitatMatch
                  )}`}
                  title={ev.animal.habitats.join(', ')}
                >
                  <span className="font-mono text-[8px] uppercase opacity-75 sm:hidden">Habitat</span>
                  <span className="line-clamp-2 max-w-full font-mono text-[9.5px] leading-tight font-medium">
                    {formatListTrait(ev.animal.habitats)}
                  </span>
                </div>

                {/* 3. Diet */}
                <div
                  className={`flex flex-col items-center justify-center rounded-lg border px-1 py-1.5 text-center ${badgeClasses(
                    ev.dietMatch
                  )}`}
                >
                  <span className="font-mono text-[8px] uppercase opacity-75 sm:hidden">Diet</span>
                  <span className="truncate max-w-full font-mono text-[10px] font-medium">
                    {ev.animal.diet}
                  </span>
                </div>

                {/* 4. Region */}
                <div
                  className={`flex flex-col items-center justify-center rounded-lg border px-1 py-1.5 text-center ${badgeClasses(
                    ev.regionMatch
                  )}`}
                  title={ev.animal.regions.join(', ')}
                >
                  <span className="font-mono text-[8px] uppercase opacity-75 sm:hidden">Region</span>
                  <span className="line-clamp-2 max-w-full font-mono text-[9.5px] leading-tight font-medium">
                    {formatListTrait(ev.animal.regions)}
                  </span>
                </div>

                {/* 5. Size */}
                <div
                  className={`flex flex-col items-center justify-center rounded-lg border px-1 py-1.5 text-center ${
                    sizeExact
                      ? 'border-exact bg-exact text-[var(--status-exact-ink)]'
                      : 'border-hairline bg-[var(--status-miss-bg)] text-ink'
                  }`}
                >
                  <span className="font-mono text-[8px] uppercase opacity-75 sm:hidden">Size</span>
                  <span className="flex items-center gap-0.5 font-mono text-[10px] font-medium tabular-nums">
                    {sizeExact ? (
                      <>
                        <Check className="h-3 w-3 shrink-0" strokeWidth={2} />
                        <span>{metricStr}</span>
                      </>
                    ) : ev.sizeComparison === 'larger' ? (
                      <>
                        <ArrowUp className="h-3 w-3 shrink-0 text-brass" strokeWidth={2} />
                        <span>{metricStr}</span>
                      </>
                    ) : (
                      <>
                        <ArrowDown className="h-3 w-3 shrink-0 text-brass" strokeWidth={2} />
                        <span>{metricStr}</span>
                      </>
                    )}
                  </span>
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>
    </section>
  );
};
