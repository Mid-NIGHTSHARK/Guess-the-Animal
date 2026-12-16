import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Flame, PenTool, Ruler, Search, X } from 'lucide-react';

interface HowToPlayModalProps {
  open: boolean;
  onClose: () => void;
}

const SPRING = { type: 'spring' as const, stiffness: 360, damping: 30 };

export const HowToPlayModal: React.FC<HowToPlayModalProps> = ({ open, onClose }) => {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="How to Play SPECIMEN"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={SPRING}
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-strong bg-surface text-ink"
          >
            <div className="flex items-center justify-between border-b border-hairline px-5 py-3.5">
              <div>
                <p className="font-mono text-[10px] tracking-[0.16em] uppercase text-brass">
                  FIELD PROTOCOL
                </p>
                <h2 className="font-serif text-2xl font-medium text-ink">How to Play SPECIMEN</h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close instructions"
                className="rounded-lg border border-hairline p-1.5 text-muted hover:border-strong hover:text-ink"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>

            <div className="space-y-3 p-5">
              {/* 3 concise visual step cards */}
              <div className="rounded-xl border border-hairline bg-recessed/55 p-3.5">
                <div className="flex items-start gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-brass/40 bg-[var(--accent-brass-soft)] text-brass">
                    <Search className="h-4 w-4" strokeWidth={1.5} />
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-ink">
                      1. Inspect Micro-Texture
                    </h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted">
                      Begin on <strong>Lens 01 (Macro Loupe)</strong>. Drag or glide across the
                      plate to inspect fur, scales, feathers, or eyes in 4× magnification.
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-hairline bg-recessed/55 p-3.5">
                <div className="flex items-start gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-exact/40 bg-exact/15 text-exact">
                    <span className="font-mono text-xs font-semibold">5×</span>
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-ink">
                      2. Read Taxonomic Resonance
                    </h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted">
                      Submit any animal in 6 attempts. Each guess reveals matches across{' '}
                      <strong>Class, Habitat, Diet, Region,</strong> and <strong>Size</strong> (
                      <span className="font-medium text-exact">Emerald = Exact</span>,{' '}
                      <span className="font-medium text-partial">Amber = Partial</span>,{' '}
                      <span className="font-mono">↑/↓ = Larger/Smaller</span>).
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-hairline bg-recessed/55 p-3.5">
                <div className="flex items-start gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-hairline bg-surface text-brass">
                    <PenTool className="h-4 w-4" strokeWidth={1.5} />
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-ink">
                      3. Choose Your Next Lens
                    </h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted">
                      Every miss grants <strong>1 Optical Unlock</strong>. Strategically pick your
                      next instrument:
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[10px]">
                      <span className="inline-flex items-center gap-1 rounded border border-hairline bg-surface px-2 py-0.5">
                        <PenTool className="h-3 w-3 text-brass" strokeWidth={1.5} />
                        Etching (Contours)
                      </span>
                      <span className="inline-flex items-center gap-1 rounded border border-hairline bg-surface px-2 py-0.5">
                        <Flame className="h-3 w-3 text-brass" strokeWidth={1.5} />
                        Thermal (Posture)
                      </span>
                      <span className="inline-flex items-center gap-1 rounded border border-hairline bg-surface px-2 py-0.5">
                        <Ruler className="h-3 w-3 text-brass" strokeWidth={1.5} />
                        Scale (Size &amp; Biome)
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Keyboard Legend */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline pt-3 font-mono text-[10px] text-muted">
                <span>
                  <kbd className="rounded border border-hairline bg-recessed px-1.5 py-0.5 text-ink">
                    /
                  </kbd>{' '}
                  Focus Search
                </span>
                <span>
                  <kbd className="rounded border border-hairline bg-recessed px-1.5 py-0.5 text-ink">
                    1–4
                  </kbd>{' '}
                  Switch / Unlock Lens
                </span>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg bg-ink px-3.5 py-1.5 font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-paper"
                >
                  Begin Inspection
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
