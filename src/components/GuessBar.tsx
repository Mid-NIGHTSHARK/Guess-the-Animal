import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, CornerDownLeft, FileText, Search } from 'lucide-react';
import type { AnimalEntry, DailySpecimenSpec } from '../types/specimen';
import { MAX_ATTEMPTS, searchAnimals } from '../utils/gameLogic';

interface GuessBarProps {
  guessesCount: number;
  guessedIds: string[];
  roundOver: boolean;
  showFirstVisitHint: boolean;
  showFieldNoteHint: boolean;
  targetAnimal: AnimalEntry;
  specimen: DailySpecimenSpec;
  onSubmitGuess: (animalId: string) => void;
  onOpenPlateCard: () => void;
  nextSpecimenNumber: number;
  onNextSpecimen: () => void;
}

const SPRING = { type: 'spring' as const, stiffness: 380, damping: 32 };

export const GuessBar: React.FC<GuessBarProps> = ({
  guessesCount,
  guessedIds,
  roundOver,
  showFirstVisitHint,
  showFieldNoteHint,
  targetAnimal,
  specimen,
  onSubmitGuess,
  onOpenPlateCard,
  nextSpecimenNumber,
  onNextSpecimen,
}) => {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const excludedSet = useMemo(() => new Set(guessedIds), [guessedIds]);
  const matches = useMemo(
    () => searchAnimals(query, excludedSet, 8),
    [query, excludedSet]
  );

  useEffect(() => {
    setHighlightedIndex(0);
  }, [query]);

  // Global "/" shortcut to focus search combobox
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (roundOver) return;
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;
      if (e.key === '/' && !isTyping) {
        e.preventDefault();
        inputRef.current?.focus();
        setIsOpen(true);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [roundOver]);

  // Close dropdown on outside click
  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const commitGuess = (animal: AnimalEntry | undefined) => {
    if (!animal || roundOver) return;
    onSubmitGuess(animal.id);
    setQuery('');
    setIsOpen(false);
    setHighlightedIndex(0);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      setIsOpen(true);
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => (matches.length ? (prev + 1) % matches.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        matches.length ? (prev - 1 + matches.length) % matches.length : 0
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (matches.length > 0) {
        commitGuess(matches[highlightedIndex] ?? matches[0]);
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false);
      inputRef.current?.blur();
    }
  };

  return (
    <div ref={containerRef} className="w-full space-y-2">
      {/* First-Visit Minimalist Onboarding Hint Strip (fades out gracefully after first guess) */}
      <AnimatePresence>
        {showFirstVisitHint && !roundOver && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, height: 0, marginBottom: 0 }}
            transition={SPRING}
            className="flex items-center justify-center rounded-lg border border-hairline bg-surface/90 px-3 py-1.5 text-center font-mono text-[11px] tracking-[0.02em] text-muted"
          >
            Drag to inspect texture → Guess any animal → Unlock a new lens on each miss
          </motion.div>
        )}
      </AnimatePresence>

      {/* Attempt 5 Subtle Field Note Hint (Genus + IUCN Conservation Status) */}
      <AnimatePresence>
        {showFieldNoteHint && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={SPRING}
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-brass/35 bg-[var(--accent-brass-soft)] px-3 py-1.5 font-mono text-[11px] text-ink"
          >
            <span className="flex items-center gap-1.5 text-brass">
              <FileText className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span className="uppercase tracking-[0.1em]">FIELD NOTE HINT</span>
            </span>
            <span className="text-ink/90">
              Genus: <em className="font-serif text-sm italic">{targetAnimal.genus}</em> · IUCN:{' '}
              <strong>
                {specimen.iucnLabel} ({specimen.iucn})
              </strong>
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Command Bar or Round Summary Trigger */}
      {roundOver ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-surface px-4 py-3">
          <div>
            <p className="font-mono text-[10px] tracking-[0.14em] uppercase text-muted">
              PLATE ARCHIVED · {guessesCount}/{MAX_ATTEMPTS} ATTEMPTS
            </p>
            <p className="font-serif text-xl font-medium text-ink">
              {targetAnimal.commonName}{' '}
              <span className="text-base font-normal italic text-muted">
                ({targetAnimal.scientificName})
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenPlateCard}
              className="rounded-lg border border-strong bg-recessed px-3.5 py-2 font-mono text-xs font-medium tracking-[0.06em] uppercase text-ink transition-colors hover:bg-recessed/80"
            >
              View Card
            </button>
            <button
              type="button"
              onClick={onNextSpecimen}
              className="inline-flex items-center gap-1.5 rounded-lg border border-brass bg-brass px-4 py-2 font-mono text-xs font-medium tracking-[0.08em] uppercase text-[#FCF9F2] transition-opacity hover:opacity-90"
            >
              <span>Next (#{String(nextSpecimenNumber).padStart(3, '0')})</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      ) : (
        <div className="relative">
          <div className="flex items-center gap-2 rounded-xl border border-strong bg-surface px-3 py-2 transition-colors focus-within:border-brass">
            <Search className="h-4 w-4 shrink-0 text-muted" strokeWidth={1.5} />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onFocus={() => setIsOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setIsOpen(true);
              }}
              onKeyDown={handleKeyDown}
              placeholder="Identify specimen (common or Latin name)…"
              aria-label="Search and guess an animal"
              aria-expanded={isOpen}
              aria-autocomplete="list"
              role="combobox"
              className="w-full bg-transparent text-sm text-ink placeholder:text-muted/70 focus:outline-none"
            />

            <div className="flex shrink-0 items-center gap-2">
              <span className="hidden rounded border border-hairline bg-recessed px-1.5 py-0.5 font-mono text-[10px] text-muted sm:inline-block">
                /
              </span>
              <span className="font-mono text-[11px] font-medium text-muted tabular-nums">
                {guessesCount}/{MAX_ATTEMPTS}
              </span>
              <button
                type="button"
                disabled={matches.length === 0 || !query.trim()}
                onClick={() => commitGuess(matches[highlightedIndex] ?? matches[0])}
                className="flex items-center gap-1 rounded-lg bg-ink px-3 py-1.5 font-mono text-[11px] font-medium tracking-[0.08em] uppercase text-paper transition-opacity disabled:cursor-not-allowed disabled:opacity-35"
              >
                <span className="hidden sm:inline">Identify</span>
                <CornerDownLeft className="h-3 w-3" strokeWidth={1.5} />
              </button>
            </div>
          </div>

          {/* Combobox Results Dropdown */}
          <AnimatePresence>
            {isOpen && (query.trim().length > 0 || matches.length > 0) && (
              <motion.ul
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 4 }}
                transition={{ duration: 0.14 }}
                role="listbox"
                className="absolute z-40 mt-1.5 max-h-64 w-full overflow-y-auto rounded-xl border border-strong bg-surface p-1 shadow-sm"
              >
                {matches.length === 0 ? (
                  <li className="px-3 py-2.5 font-mono text-xs text-muted">
                    No matching species in field catalog.
                  </li>
                ) : (
                  matches.map((animal, idx) => {
                    const active = idx === highlightedIndex;
                    return (
                      <li key={animal.id} role="option" aria-selected={active}>
                        <button
                          type="button"
                          onMouseEnter={() => setHighlightedIndex(idx)}
                          onClick={() => commitGuess(animal)}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left transition-colors ${
                            active ? 'bg-recessed text-ink' : 'text-ink hover:bg-recessed/60'
                          }`}
                        >
                          <div className="min-w-0">
                            <span className="block truncate text-sm font-medium">
                              {animal.commonName}
                            </span>
                            <span className="block truncate font-serif text-xs italic text-muted">
                              {animal.scientificName}
                            </span>
                          </div>
                          <span className="shrink-0 rounded border border-hairline px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-[0.06em] text-muted">
                            {animal.taxonomicClass}
                          </span>
                        </button>
                      </li>
                    );
                  })
                )}
              </motion.ul>
            )}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
};
