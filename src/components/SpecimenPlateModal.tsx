import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Award, Check, Copy, ExternalLink, Eye, Flame, RotateCcw, X } from 'lucide-react';
import type {
  AnimalEntry,
  DailySpecimenSpec,
  DailyStats,
  InspectionLensId,
  SpecimenCredit,
} from '../types/specimen';
import {
  buildShareCardText,
  formatCountdown,
  getMillisecondsUntilLocalMidnight,
  getOpticalRank,
  MAX_ATTEMPTS,
} from '../utils/gameLogic';

interface SpecimenPlateModalProps {
  open: boolean;
  onClose: () => void;
  specimen: DailySpecimenSpec;
  animal: AnimalEntry;
  credit?: SpecimenCredit;
  won: boolean;
  guessIds: string[];
  lensUnlockOrder: InspectionLensId[];
  stats: DailyStats;
  isArchive: boolean;
  onReturnToDaily?: () => void;
  nextSpecimenNumber: number;
  onNextSpecimen: () => void;
}

const SPRING = { type: 'spring' as const, stiffness: 360, damping: 30 };

const IUCN_BADGE: Record<string, string> = {
  LC: 'border-exact/45 text-exact bg-exact/10',
  NT: 'border-brass/45 text-brass bg-[var(--accent-brass-soft)]',
  VU: 'border-partial/55 text-partial bg-partial/10',
  EN: 'border-[#B6532D]/55 text-[#B6532D] bg-[#B6532D]/10',
  CR: 'border-[#9E2A2B]/65 text-[#9E2A2B] bg-[#9E2A2B]/12',
};

export const SpecimenPlateModal: React.FC<SpecimenPlateModalProps> = ({
  open,
  onClose,
  specimen,
  animal,
  credit,
  won,
  guessIds,
  lensUnlockOrder,
  stats,
  isArchive,
  onReturnToDaily,
  nextSpecimenNumber,
  onNextSpecimen,
}) => {
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50 });
  const [copied, setCopied] = useState(false);
  const [countdownMs, setCountdownMs] = useState(() => getMillisecondsUntilLocalMidnight());

  useEffect(() => {
    if (!open) return;
    setCountdownMs(getMillisecondsUntilLocalMidnight());
    const id = window.setInterval(() => {
      setCountdownMs(getMillisecondsUntilLocalMidnight());
    }, 1000);
    return () => window.clearInterval(id);
  }, [open]);

  const handleCardMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: (0.5 - py) * 7,
      ry: (px - 0.5) * 8,
      gx: px * 100,
      gy: py * 100,
    });
  };

  const resetTilt = () => {
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 50 });
  };

  const handleCopyShare = async () => {
    const text = buildShareCardText({
      specimenNumber: specimen.specimenNumber,
      won,
      guessIds,
      targetAnimalId: animal.id,
      lensUnlockOrder,
      isArchive,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback textarea copy
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    }
  };

  const rank = getOpticalRank(guessIds.length, won);
  const maxDist = Math.max(1, ...stats.distribution);
  const imgSrc = credit?.imagePath || `/specimens/${animal.id}.webp`;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/60 p-3 backdrop-blur-sm sm:p-5"
          role="dialog"
          aria-modal="true"
          aria-label={`Specimen #${specimen.specimenNumber} Archival Field Card`}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.98 }}
            transition={SPRING}
            className="relative my-auto w-full max-w-lg"
            style={{ perspective: '1100px' }}
          >
            {/* 3D Pointer-Tilt Collectible Archival Field Card */}
            <div
              onPointerMove={handleCardMove}
              onPointerLeave={resetTilt}
              style={{
                transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
                transition: 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
              className="relative overflow-hidden rounded-2xl border border-strong bg-surface text-ink"
            >
              {/* Metallic Brass Foil Specular Sheen */}
              <div
                className="pointer-events-none absolute inset-0 z-10 opacity-30 transition-opacity"
                style={{
                  background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(201, 164, 92, 0.24), transparent 55%)`,
                }}
              />

              {/* Top Archival Plate Header */}
              <div className="relative z-20 flex items-center justify-between border-b border-hairline px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[11px] font-semibold tracking-[0.16em] uppercase text-brass">
                    SPECIMEN #{String(specimen.specimenNumber).padStart(3, '0')}
                  </span>
                  {isArchive && (
                    <span className="rounded border border-hairline bg-recessed px-1.5 py-0.5 font-mono text-[9px] tracking-[0.1em] uppercase text-muted">
                      ARCHIVE
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`rounded border px-2 py-0.5 font-mono text-[10px] font-medium tracking-[0.06em] ${
                      IUCN_BADGE[specimen.iucn] ?? ''
                    }`}
                  >
                    IUCN · {specimen.iucn}
                  </span>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close Specimen Card"
                    className="rounded-lg border border-hairline p-1 text-muted transition-colors hover:border-strong hover:text-ink"
                  >
                    <X className="h-4 w-4" strokeWidth={1.5} />
                  </button>
                </div>
              </div>

              {/* Card Body */}
              <div className="relative z-20 space-y-4 p-4 sm:p-5">
                {/* Photo + Taxonomy Identity */}
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  <div className="relative aspect-[4/3] w-full shrink-0 overflow-hidden rounded-xl border border-hairline bg-[#111312] sm:w-44">
                    <img
                      src={imgSrc}
                      alt={animal.commonName}
                      className="h-full w-full object-cover"
                    />
                  </div>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="inline-flex items-center gap-1.5 rounded-full border border-brass/40 bg-[var(--accent-brass-soft)] px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-brass">
                      <Award className="h-3 w-3" strokeWidth={1.5} />
                      <span>{rank}</span>
                    </div>

                    <h2 className="font-serif text-2xl leading-tight font-medium text-ink sm:text-[28px]">
                      {animal.commonName}
                    </h2>
                    <p className="font-serif text-sm italic text-muted">
                      {animal.scientificName}
                    </p>

                    <div className="flex flex-wrap gap-1.5 pt-1 font-mono text-[10px] text-muted">
                      <span className="rounded border border-hairline bg-recessed px-2 py-0.5">
                        {animal.taxonomicClass}
                      </span>
                      <span className="rounded border border-hairline bg-recessed px-2 py-0.5 tabular-nums">
                        {specimen.scaleMetricLabel}
                      </span>
                      <span className="rounded border border-hairline bg-recessed px-2 py-0.5">
                        {animal.regions.join(' · ')}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Biological Field Note */}
                <p className="rounded-xl border border-hairline bg-recessed/65 px-3.5 py-2.5 text-xs leading-relaxed text-ink/90 sm:text-[13px]">
                  {specimen.fact}
                </p>

                {/* Retention Metrics: Streak + Guess Distribution + Midnight Countdown */}
                {!isArchive ? (
                  <div className="grid grid-cols-1 gap-3 rounded-xl border border-hairline bg-paper/60 p-3 sm:grid-cols-[1fr_1.45fr]">
                    <div className="flex flex-row justify-between gap-3 sm:flex-col sm:justify-center">
                      <div>
                        <span className="block font-mono text-[9px] tracking-[0.14em] uppercase text-muted">
                          CURRENT STREAK
                        </span>
                        <div className="mt-0.5 flex items-center gap-1.5 font-mono text-xl font-semibold text-ink tabular-nums">
                          <Flame className="h-4 w-4 text-brass" strokeWidth={1.5} />
                          <span>{stats.currentStreak}</span>
                          <span className="text-[11px] font-normal text-muted">
                            (Best {stats.maxStreak})
                          </span>
                        </div>
                      </div>
                      <div>
                        <span className="block font-mono text-[9px] tracking-[0.14em] uppercase text-muted">
                          NEXT SPECIMEN IN
                        </span>
                        <span className="font-mono text-lg font-medium text-ink tabular-nums">
                          {formatCountdown(countdownMs)}
                        </span>
                      </div>
                    </div>

                    {/* Guess Distribution Bar Chart */}
                    <div className="space-y-1">
                      <span className="block font-mono text-[9px] tracking-[0.14em] uppercase text-muted">
                        GUESS DISTRIBUTION ({stats.won}/{stats.played} SOLVED)
                      </span>
                      <div className="space-y-1">
                        {stats.distribution.map((count, idx) => {
                          const isCurrentScore = won && guessIds.length === idx + 1;
                          const pct = Math.max(8, Math.round((count / maxDist) * 100));
                          return (
                            <div key={idx} className="flex items-center gap-2 font-mono text-[10px]">
                              <span className="w-2.5 text-muted tabular-nums">{idx + 1}</span>
                              <div className="flex-1 overflow-hidden rounded bg-recessed">
                                <div
                                  className={`flex h-4 items-center justify-end px-1.5 text-[9px] font-medium tabular-nums transition-all ${
                                    isCurrentScore
                                      ? 'bg-exact text-[var(--status-exact-ink)]'
                                      : count > 0
                                      ? 'bg-ink/25 text-ink'
                                      : 'text-muted'
                                  }`}
                                  style={{ width: count > 0 ? `${pct}%` : '14%' }}
                                >
                                  {count}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-paper/60 px-3.5 py-2.5 font-mono text-[11px] text-muted">
                    <span>Archive Practice Plate · Daily Streak Unchanged</span>
                    {onReturnToDaily && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onReturnToDaily();
                        }}
                        className="inline-flex items-center gap-1 font-medium text-brass hover:underline"
                      >
                        <RotateCcw className="h-3 w-3" strokeWidth={1.5} />
                        <span>Today&apos;s Daily</span>
                      </button>
                    )}
                  </div>
                )}

                {/* Actions: Next Specimen + Copy Share Card + Inspect Lenses */}
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={onNextSpecimen}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-brass px-4 py-2.5 font-mono text-xs font-medium tracking-[0.08em] uppercase text-[#FCF9F2] transition-opacity hover:opacity-90"
                  >
                    <span>
                      Next Specimen (#{String(nextSpecimenNumber).padStart(3, '0')})
                    </span>
                    <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyShare}
                      className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-ink px-4 py-2.5 font-mono text-xs font-medium tracking-[0.08em] uppercase text-paper transition-opacity hover:opacity-90"
                    >
                      {copied ? (
                        <>
                          <Check className="h-4 w-4 text-exact" strokeWidth={1.75} />
                          <span>Copied Result Card</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-4 w-4" strokeWidth={1.5} />
                          <span>
                            Share Result (
                            {won ? `${guessIds.length}/${MAX_ATTEMPTS}` : `X/${MAX_ATTEMPTS}`})
                          </span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={onClose}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-strong bg-surface px-3.5 py-2.5 font-mono text-xs font-medium tracking-[0.06em] uppercase text-ink transition-colors hover:bg-recessed"
                    >
                      <Eye className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>Inspect Lenses</span>
                    </button>
                  </div>
                </div>

                {/* Attribution Footer */}
                {credit && (
                  <div className="flex items-center justify-between gap-2 border-t border-hairline pt-2 font-mono text-[10px] text-muted">
                    <span className="truncate">
                      Plate Photo: {credit.author} · {credit.license}
                    </span>
                    <a
                      href={credit.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 hover:text-ink"
                    >
                      <span>Source</span>
                      <ExternalLink className="h-2.5 w-2.5" strokeWidth={1.5} />
                    </a>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
