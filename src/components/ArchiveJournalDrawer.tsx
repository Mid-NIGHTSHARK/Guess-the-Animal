import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BookOpen, CheckCircle2, Compass, Lock, RotateCcw, X } from 'lucide-react';
import { ANIMALS_BY_ID } from '../data/animals';
import { DAILY_SPECIMENS } from '../data/specimens';
import type { CollectedPlate, RoundState, SpecimenCredit } from '../types/specimen';

interface ArchiveJournalDrawerProps {
  open: boolean;
  onClose: () => void;
  todayDailyNumber: number;
  activeSpecimenNumber: number;
  isArchiveMode: boolean;
  journal: CollectedPlate[];
  archiveRounds: Record<number, RoundState>;
  credits: Record<string, SpecimenCredit>;
  onSelectArchiveSpecimen: (specimenNumber: number) => void;
  onReturnToToday: () => void;
}

const SPRING = { type: 'spring' as const, stiffness: 360, damping: 32 };

export const ArchiveJournalDrawer: React.FC<ArchiveJournalDrawerProps> = ({
  open,
  onClose,
  todayDailyNumber,
  activeSpecimenNumber,
  isArchiveMode,
  journal,
  archiveRounds,
  credits,
  onSelectArchiveSpecimen,
  onReturnToToday,
}) => {
  const [tab, setTab] = useState<'archive' | 'journal'>('archive');
  const [unlockAllShowcase, setUnlockAllShowcase] = useState(false);

  const solvedNumbers = new Set(journal.map((p) => p.specimenNumber));

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Field Journal and Specimen Archive"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={SPRING}
            className="flex h-full w-full max-w-md flex-col border-l border-strong bg-surface text-ink"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-hairline px-5 py-4">
              <div>
                <p className="font-mono text-[10px] tracking-[0.16em] uppercase text-brass">
                  CURATOR&apos;S CABINET
                </p>
                <h2 className="font-serif text-2xl font-medium text-ink">
                  Field Journal &amp; Archive
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close drawer"
                className="rounded-lg border border-hairline p-1.5 text-muted hover:border-strong hover:text-ink"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>

            {/* Mode Banner if currently in Archive */}
            {isArchiveMode && (
              <div className="flex items-center justify-between border-b border-hairline bg-[var(--accent-brass-soft)] px-5 py-2.5 font-mono text-[11px]">
                <span className="text-brass">
                  Viewing Archive Plate #{String(activeSpecimenNumber).padStart(3, '0')}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onReturnToToday();
                    onClose();
                  }}
                  className="inline-flex items-center gap-1 font-medium text-ink underline-offset-2 hover:underline"
                >
                  <RotateCcw className="h-3 w-3" strokeWidth={1.5} />
                  <span>Today&apos;s Daily</span>
                </button>
              </div>
            )}

            {/* Tabs */}
            <div className="grid grid-cols-2 gap-1 border-b border-hairline bg-recessed/45 p-2">
              <button
                type="button"
                onClick={() => setTab('archive')}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 font-mono text-xs font-medium tracking-[0.06em] uppercase transition-colors ${
                  tab === 'archive' ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'
                }`}
              >
                <Compass className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Past Plates</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('journal')}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 font-mono text-xs font-medium tracking-[0.06em] uppercase transition-colors ${
                  tab === 'journal' ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Journal ({journal.length})</span>
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4">
              {tab === 'archive' ? (
                <div className="space-y-3">
                  <p className="text-xs leading-relaxed text-muted">
                    Replay past daily plates without affecting your official Daily Streak. Today&apos;s
                    active plate is{' '}
                    <strong className="font-mono text-ink">
                      #{String(todayDailyNumber).padStart(3, '0')}
                    </strong>
                    .
                  </p>

                  <div className="grid grid-cols-2 gap-2">
                    {DAILY_SPECIMENS.map((spec) => {
                      const isToday = spec.specimenNumber === todayDailyNumber;
                      const isPast = spec.specimenNumber < todayDailyNumber;
                      const isSelected = spec.specimenNumber === activeSpecimenNumber;
                      const archState = archiveRounds[spec.specimenNumber];
                      const isAvailable =
                        isToday || isPast || unlockAllShowcase || isSelected || Boolean(archState);
                      const isSolved = solvedNumbers.has(spec.specimenNumber);
                      const animal = ANIMALS_BY_ID[spec.animalId];

                      return (
                        <button
                          key={spec.specimenNumber}
                          type="button"
                          disabled={!isAvailable}
                          onClick={() => {
                            if (isToday) {
                              onReturnToToday();
                            } else {
                              onSelectArchiveSpecimen(spec.specimenNumber);
                            }
                            onClose();
                          }}
                          className={`flex flex-col items-start justify-between rounded-xl border p-3 text-left transition-colors ${
                            isSelected
                              ? 'border-brass bg-[var(--accent-brass-soft)]'
                              : isAvailable
                              ? 'border-hairline bg-paper/60 hover:border-strong hover:bg-recessed/50'
                              : 'cursor-not-allowed border-hairline bg-recessed/30 opacity-45'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between gap-1">
                            <span className="font-mono text-xs font-semibold text-ink tabular-nums">
                              #{String(spec.specimenNumber).padStart(3, '0')}
                            </span>
                            {isSolved ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-exact" strokeWidth={1.75} />
                            ) : !isAvailable ? (
                              <Lock className="h-3 w-3 text-muted" strokeWidth={1.5} />
                            ) : null}
                          </div>

                          <div className="mt-2 w-full">
                            {isToday ? (
                              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-brass">
                                Today&apos;s Daily
                              </span>
                            ) : isSolved && animal ? (
                              <span className="block truncate text-xs font-medium text-ink">
                                {animal.commonName}
                              </span>
                            ) : archState && archState.guesses.length > 0 ? (
                              <span className="font-mono text-[10px] text-muted">
                                In progress ({archState.guesses.length}/6)
                              </span>
                            ) : isAvailable ? (
                              <span className="font-mono text-[10px] text-muted">
                                Uninspected Plate
                              </span>
                            ) : (
                              <span className="font-mono text-[10px] text-muted">Upcoming</span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Judge-friendly showcase toggle to inspect all 30 specimens */}
                  <div className="border-t border-hairline pt-3">
                    <button
                      type="button"
                      onClick={() => setUnlockAllShowcase((v) => !v)}
                      className="w-full rounded-lg border border-hairline bg-recessed/50 px-3 py-2 font-mono text-[10px] tracking-[0.08em] uppercase text-muted transition-colors hover:border-strong hover:text-ink"
                    >
                      {unlockAllShowcase
                        ? 'Hide Upcoming Daily Plates'
                        : 'Judge Preview: Unlock All 30 Specimens'}
                    </button>
                  </div>
                </div>
              ) : journal.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-hairline px-4 py-12 text-center">
                  <BookOpen className="mb-2 h-6 w-6 text-muted" strokeWidth={1.5} />
                  <p className="font-serif text-lg text-ink">No Specimens Archived Yet</p>
                  <p className="mt-1 text-xs text-muted">
                    Identify today&apos;s mystery animal or complete an archive plate to collect its
                    field card here.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {journal.map((plate) => {
                    const animal = ANIMALS_BY_ID[plate.animalId];
                    if (!animal) return null;
                    const credit = credits[animal.id];
                    const imgSrc = credit?.imagePath || `/specimens/${animal.id}.webp`;

                    return (
                      <button
                        key={`${plate.specimenNumber}-${plate.mode}`}
                        type="button"
                        onClick={() => {
                          if (plate.specimenNumber === todayDailyNumber && plate.mode === 'daily') {
                            onReturnToToday();
                          } else {
                            onSelectArchiveSpecimen(plate.specimenNumber);
                          }
                          onClose();
                        }}
                        className="flex w-full items-center gap-3 rounded-xl border border-hairline bg-paper/70 p-2.5 text-left transition-colors hover:border-strong hover:bg-recessed/60"
                      >
                        <img
                          src={imgSrc}
                          alt={animal.commonName}
                          className="h-14 w-16 shrink-0 rounded-lg border border-hairline object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[10px] tracking-[0.12em] uppercase text-brass">
                              #{String(plate.specimenNumber).padStart(3, '0')}
                            </span>
                            <span className="font-mono text-[10px] text-muted tabular-nums">
                              {plate.won ? `${plate.guessesUsed}/6` : 'X/6'}
                            </span>
                          </div>
                          <p className="truncate font-serif text-base font-medium text-ink">
                            {animal.commonName}
                          </p>
                          <p className="truncate font-serif text-xs italic text-muted">
                            {animal.scientificName}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
