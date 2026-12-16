import React from 'react';
import { motion } from 'framer-motion';
import { Aperture, Flame, Lock, PenTool, Ruler, Search, Sparkles, type LucideIcon } from 'lucide-react';
import type { InspectionLensId, LensId } from '../types/specimen';

interface LensTurretProps {
  activeLens: LensId;
  unlockedLenses: LensId[];
  pendingUnlocks: number;
  roundOver: boolean;
  onSelectOrUnlockLens: (lens: LensId) => void;
}

interface LensMeta {
  id: InspectionLensId;
  num: string;
  label: string;
  tacticalTag: string;
  icon: LucideIcon;
}

const INSPECTION_LENSES: LensMeta[] = [
  {
    id: 'macro',
    num: '01',
    label: 'Macro Loupe',
    tacticalTag: 'Texture Focus',
    icon: Search,
  },
  {
    id: 'etching',
    num: '02',
    label: 'Etching',
    tacticalTag: 'Contours & Face',
    icon: PenTool,
  },
  {
    id: 'thermal',
    num: '03',
    label: 'Thermal',
    tacticalTag: 'Body & Posture',
    icon: Flame,
  },
  {
    id: 'scale',
    num: '04',
    label: 'Scale Plate',
    tacticalTag: 'Size & Biome',
    icon: Ruler,
  },
];

const SPRING = { type: 'spring' as const, stiffness: 380, damping: 32 };

export const LensTurret: React.FC<LensTurretProps> = ({
  activeLens,
  unlockedLenses,
  pendingUnlocks,
  roundOver,
  onSelectOrUnlockLens,
}) => {
  const lockedCount = INSPECTION_LENSES.filter((l) => !unlockedLenses.includes(l.id)).length;
  const showUnlockBanner = !roundOver && pendingUnlocks > 0 && lockedCount > 0;

  return (
    <section aria-label="Optical Lens Selector Turret" className="w-full space-y-2">
      {/* Header / Strategic Prompt Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.14em] uppercase text-muted">
          <span>OPTICAL TURRET</span>
          <span className="hidden opacity-50 sm:inline">· KEYS 1–{roundOver ? '5' : '4'}</span>
        </div>

        {showUnlockBanner ? (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={SPRING}
            className="flex items-center gap-1.5 rounded-full border border-brass/50 bg-[var(--accent-brass-soft)] px-2.5 py-0.5 font-mono text-[10px] font-medium tracking-[0.1em] uppercase text-brass"
          >
            <Sparkles className="h-3 w-3" strokeWidth={1.5} />
            <span>
              {pendingUnlocks} LENS UNLOCK READY — CHOOSE NEXT FILTER
            </span>
          </motion.div>
        ) : (
          <span className="font-mono text-[10px] tracking-[0.1em] uppercase text-muted tabular-nums">
            {unlockedLenses.filter((l) => l !== 'reveal').length}/4 LENSES ACTIVE
          </span>
        )}
      </div>

      {/* Turret Instrument Grid */}
      <div
        className={`grid gap-2 ${
          roundOver ? 'grid-cols-2 sm:grid-cols-5' : 'grid-cols-2 sm:grid-cols-4'
        }`}
      >
        {INSPECTION_LENSES.map((lens) => {
          const isUnlocked = unlockedLenses.includes(lens.id);
          const isActive = activeLens === lens.id;
          const canUnlockNow = !isUnlocked && pendingUnlocks > 0 && !roundOver;
          const Icon = lens.icon;

          return (
            <button
              key={lens.id}
              type="button"
              disabled={!isUnlocked && !canUnlockNow}
              onClick={() => onSelectOrUnlockLens(lens.id)}
              className={`group relative flex flex-col items-start justify-between rounded-lg border px-3 py-2 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brass ${
                isActive
                  ? 'border-brass bg-surface shadow-none'
                  : isUnlocked
                  ? 'border-hairline bg-surface/75 hover:border-strong hover:bg-surface'
                  : canUnlockNow
                  ? 'border-dashed border-brass/70 bg-[var(--accent-brass-soft)] hover:border-brass hover:bg-brass/20'
                  : 'cursor-not-allowed border-hairline bg-recessed/55 opacity-55'
              }`}
              aria-pressed={isActive}
            >
              {isActive && (
                <motion.span
                  layoutId="activeLensBar"
                  transition={SPRING}
                  className="absolute inset-x-2.5 top-0 h-[2px] rounded-b bg-brass"
                />
              )}

              <div className="flex w-full items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`font-mono text-[10px] tabular-nums ${
                      isActive || canUnlockNow ? 'text-brass' : 'text-muted'
                    }`}
                  >
                    {lens.num}
                  </span>
                  <span className="text-xs font-medium tracking-tight text-ink">
                    {lens.label}
                  </span>
                </div>

                {isUnlocked ? (
                  <Icon
                    className={`h-3.5 w-3.5 shrink-0 ${
                      isActive ? 'text-brass' : 'text-muted group-hover:text-ink'
                    }`}
                    strokeWidth={1.5}
                  />
                ) : canUnlockNow ? (
                  <span className="rounded bg-brass px-1.5 py-0.5 font-mono text-[9px] font-medium tracking-[0.08em] text-[#FCF9F2]">
                    UNLOCK
                  </span>
                ) : (
                  <Lock className="h-3 w-3 shrink-0 text-muted" strokeWidth={1.5} />
                )}
              </div>

              <span className="mt-1 font-mono text-[10px] tracking-[0.04em] text-muted">
                {lens.tacticalTag}
              </span>
            </button>
          );
        })}

        {roundOver && (
          <button
            type="button"
            onClick={() => onSelectOrUnlockLens('reveal')}
            className={`group relative col-span-2 flex flex-col items-start justify-between rounded-lg border px-3 py-2 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brass sm:col-span-1 ${
              activeLens === 'reveal'
                ? 'border-brass bg-surface'
                : 'border-hairline bg-surface/75 hover:border-strong hover:bg-surface'
            }`}
            aria-pressed={activeLens === 'reveal'}
          >
            {activeLens === 'reveal' && (
              <motion.span
                layoutId="activeLensBar"
                transition={SPRING}
                className="absolute inset-x-2.5 top-0 h-[2px] rounded-b bg-brass"
              />
            )}
            <div className="flex w-full items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5">
                <span
                  className={`font-mono text-[10px] tabular-nums ${
                    activeLens === 'reveal' ? 'text-brass' : 'text-muted'
                  }`}
                >
                  05
                </span>
                <span className="text-xs font-medium tracking-tight text-ink">Full Plate</span>
              </div>
              <Aperture
                className={`h-3.5 w-3.5 shrink-0 ${
                  activeLens === 'reveal' ? 'text-brass' : 'text-muted group-hover:text-ink'
                }`}
                strokeWidth={1.5}
              />
            </div>
            <span className="mt-1 font-mono text-[10px] tracking-[0.04em] text-muted">
              Aperture Reveal
            </span>
          </button>
        )}
      </div>
    </section>
  );
};
