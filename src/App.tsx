import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, Flame, HelpCircle, Moon, RotateCcw, Sun, Volume2, VolumeX } from 'lucide-react';
import { ANIMALS_BY_ID } from './data/animals';
import specimenCreditsRaw from './data/specimenCredits.json';
import { DAILY_SPECIMENS } from './data/specimens';
import type {
  CollectedPlate,
  DailyStats,
  InspectionLensId,
  LensId,
  RoundState,
  SpecimenCredit,
} from './types/specimen';
import {
  evaluateGuess,
  getDailyNumberForDate,
  getLocalDateKey,
  getSpecimenByNumber,
  getSpecimenForDailyNumber,
  MAX_ATTEMPTS,
} from './utils/gameLogic';
import { soundEngine } from './utils/soundEngine';
import {
  loadArchiveRounds,
  loadDailyRound,
  loadDailyStats,
  loadJournal,
  loadOnboarded,
  loadTheme,
  markOnboarded,
  recordDailyCompletion,
  saveArchiveRound,
  saveDailyRound,
  saveJournalPlate,
  saveTheme,
} from './utils/storage';
import { ArchiveJournalDrawer } from './components/ArchiveJournalDrawer';
import { GuessBar } from './components/GuessBar';
import { HowToPlayModal } from './components/HowToPlayModal';
import { LensTurret } from './components/LensTurret';
import { OpticalCanvas } from './components/OpticalCanvas';
import { SpecimenPlateModal } from './components/SpecimenPlateModal';
import { TelemetryTable } from './components/TelemetryTable';

const creditsMap = specimenCreditsRaw as Record<string, SpecimenCredit>;
const ALL_INSPECTION_LENSES: InspectionLensId[] = ['macro', 'etching', 'thermal', 'scale'];

function createInitialRound(specimenNumber: number, dateKey: string): RoundState {
  return {
    specimenNumber,
    dateKey,
    guesses: [],
    unlockedLenses: ['macro'],
    activeLens: 'macro',
    lensUnlockOrder: ['macro'],
    pendingUnlocks: 0,
    outcome: 'playing',
  };
}

export function App() {
  const debugFocalMode = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('debug') === 'focal';
  }, []);

  const [todayDateKey] = useState(() => getLocalDateKey());
  const todayDailyNumber = useMemo(() => getDailyNumberForDate(todayDateKey), [todayDateKey]);
  const todaySpecimen = useMemo(
    () => getSpecimenForDailyNumber(todayDailyNumber),
    [todayDailyNumber]
  );

  // Theme & Audio UI state
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadTheme());
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());
  const [onboarded, setOnboarded] = useState<boolean>(() => loadOnboarded());

  // Archive & Modal state
  const [archiveSpecimenNumber, setArchiveSpecimenNumber] = useState<number | null>(null);
  const [debugSpecimenNumber, setDebugSpecimenNumber] = useState<number>(todaySpecimen.specimenNumber);
  const [showHowToPlay, setShowHowToPlay] = useState(false);
  const [showArchiveDrawer, setShowArchiveDrawer] = useState(false);
  const [showPlateModal, setShowPlateModal] = useState(false);

  // Persistent Game State
  const [dailyRound, setDailyRound] = useState<RoundState>(() => {
    const saved = loadDailyRound(todayDateKey);
    if (saved && saved.specimenNumber === todaySpecimen.specimenNumber) {
      return saved;
    }
    return createInitialRound(todaySpecimen.specimenNumber, todayDateKey);
  });

  const [archiveRounds, setArchiveRounds] = useState<Record<number, RoundState>>(() =>
    loadArchiveRounds()
  );
  const [stats, setStats] = useState<DailyStats>(() => loadDailyStats());
  const [journal, setJournal] = useState<CollectedPlate[]>(() => loadJournal());

  const modalTimerRef = useRef<number | null>(null);

  // Apply theme attribute to <html>
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'dark' ? '#0C0E0D' : '#F5F1E8');
    }
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    return () => {
      if (modalTimerRef.current !== null) {
        window.clearTimeout(modalTimerRef.current);
      }
    };
  }, []);

  const isArchiveMode = archiveSpecimenNumber !== null;
  const activeSpecimen = useMemo(() => {
    if (debugFocalMode) {
      return getSpecimenByNumber(debugSpecimenNumber);
    }
    if (archiveSpecimenNumber !== null) {
      return getSpecimenByNumber(archiveSpecimenNumber);
    }
    return todaySpecimen;
  }, [archiveSpecimenNumber, debugFocalMode, debugSpecimenNumber, todaySpecimen]);

  const activeRound: RoundState = useMemo(() => {
    if (archiveSpecimenNumber === null) {
      return dailyRound;
    }
    return (
      archiveRounds[archiveSpecimenNumber] ??
      createInitialRound(archiveSpecimenNumber, `archive-${archiveSpecimenNumber}`)
    );
  }, [archiveRounds, archiveSpecimenNumber, dailyRound]);

  const targetAnimal = ANIMALS_BY_ID[activeSpecimen.animalId]!;
  const activeCredit = creditsMap[activeSpecimen.animalId];

  const updateActiveRound = useCallback(
    (updater: (prev: RoundState) => RoundState) => {
      if (archiveSpecimenNumber === null) {
        setDailyRound((prev) => {
          const next = updater(prev);
          saveDailyRound(next);
          return next;
        });
      } else {
        setArchiveRounds((prevMap) => {
          const prev =
            prevMap[archiveSpecimenNumber] ??
            createInitialRound(archiveSpecimenNumber, `archive-${archiveSpecimenNumber}`);
          const next = updater(prev);
          saveArchiveRound(archiveSpecimenNumber, next);
          return { ...prevMap, [archiveSpecimenNumber]: next };
        });
      }
    },
    [archiveSpecimenNumber]
  );

  const handleSelectOrUnlockLens = useCallback(
    (lens: LensId) => {
      if (activeRound.unlockedLenses.includes(lens)) {
        if (activeRound.activeLens !== lens) {
          soundEngine.playDetent();
          updateActiveRound((prev) => ({ ...prev, activeLens: lens }));
        }
        return;
      }

      if (activeRound.outcome !== 'playing' || activeRound.pendingUnlocks <= 0) {
        return;
      }

      if (lens === 'reveal') return;

      soundEngine.playShutter();
      const willReachAll4 =
        activeRound.guesses.length >= 4 &&
        ALL_INSPECTION_LENSES.every(
          (id) => id === lens || activeRound.unlockedLenses.includes(id)
        );
      if (willReachAll4) {
        window.setTimeout(() => soundEngine.playHint(), 180);
      }

      updateActiveRound((prev) => {
        if (prev.unlockedLenses.includes(lens) || prev.pendingUnlocks <= 0) return prev;
        return {
          ...prev,
          unlockedLenses: [...prev.unlockedLenses, lens],
          lensUnlockOrder: [...prev.lensUnlockOrder, lens],
          pendingUnlocks: Math.max(0, prev.pendingUnlocks - 1),
          activeLens: lens,
        };
      });
    },
    [activeRound, updateActiveRound]
  );

  // Keyboard shortcuts: 1-4 (and 5 when roundOver) to switch or unlock lenses
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;
      if (isTyping || showHowToPlay || showArchiveDrawer || showPlateModal) return;

      if (e.key === '1') handleSelectOrUnlockLens('macro');
      else if (e.key === '2') handleSelectOrUnlockLens('etching');
      else if (e.key === '3') handleSelectOrUnlockLens('thermal');
      else if (e.key === '4') handleSelectOrUnlockLens('scale');
      else if (e.key === '5' && activeRound.outcome !== 'playing') {
        handleSelectOrUnlockLens('reveal');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeRound.outcome,
    handleSelectOrUnlockLens,
    showArchiveDrawer,
    showHowToPlay,
    showPlateModal,
  ]);

  const handleSubmitGuess = useCallback(
    (animalId: string) => {
      if (activeRound.outcome !== 'playing') return;
      if (activeRound.guesses.includes(animalId)) return;

      if (!onboarded) {
        markOnboarded();
        setOnboarded(true);
      }

      const nextGuesses = [...activeRound.guesses, animalId];
      const won = animalId === targetAnimal.id;
      const lost = !won && nextGuesses.length >= MAX_ATTEMPTS;

      if (won || lost) {
        if (won) {
          soundEngine.playSolve();
        } else {
          soundEngine.playShutter();
        }

        const allLenses: LensId[] = ['macro', 'etching', 'thermal', 'scale', 'reveal'];
        updateActiveRound((prev) => ({
          ...prev,
          guesses: nextGuesses,
          unlockedLenses: allLenses,
          activeLens: 'reveal',
          pendingUnlocks: 0,
          outcome: won ? 'won' : 'lost',
        }));

        if (!isArchiveMode) {
          const nextStats = recordDailyCompletion(todayDateKey, won, nextGuesses.length);
          setStats(nextStats);
        }

        const nextJournal = saveJournalPlate({
          specimenNumber: activeSpecimen.specimenNumber,
          animalId: targetAnimal.id,
          solvedDate: todayDateKey,
          guessesUsed: nextGuesses.length,
          won,
          lensPath: activeRound.lensUnlockOrder,
          mode: isArchiveMode ? 'archive' : 'daily',
        });
        setJournal(nextJournal);

        if (modalTimerRef.current !== null) {
          window.clearTimeout(modalTimerRef.current);
        }
        modalTimerRef.current = window.setTimeout(() => {
          setShowPlateModal(true);
        }, 780);
        return;
      }

      // Miss (attempts 1..5)
      soundEngine.playMiss();

      const unlockedInspectionCount = activeRound.unlockedLenses.filter(
        (l): l is InspectionLensId => l !== 'reveal'
      ).length;
      const lockedRemaining = 4 - unlockedInspectionCount;
      const canBankMore = lockedRemaining - activeRound.pendingUnlocks > 0;
      const nextPending = canBankMore
        ? activeRound.pendingUnlocks + 1
        : activeRound.pendingUnlocks;

      // Play subtle hint chime when entering Attempt 5 with all 4 inspection lenses unlocked
      if (nextGuesses.length === 4 && unlockedInspectionCount === 4) {
        window.setTimeout(() => soundEngine.playHint(), 160);
      }

      updateActiveRound((prev) => ({
        ...prev,
        guesses: nextGuesses,
        pendingUnlocks: nextPending,
      }));
    },
    [
      activeRound,
      activeSpecimen.specimenNumber,
      isArchiveMode,
      onboarded,
      targetAnimal.id,
      todayDateKey,
      updateActiveRound,
    ]
  );

  const evaluations = useMemo(() => {
    return activeRound.guesses
      .map((id) => ANIMALS_BY_ID[id])
      .filter((a): a is NonNullable<typeof a> => Boolean(a))
      .map((guessAnimal) => evaluateGuess(guessAnimal, targetAnimal));
  }, [activeRound.guesses, targetAnimal]);

  const roundOver = activeRound.outcome !== 'playing';
  const all4InspectionUnlocked = ALL_INSPECTION_LENSES.every((id) =>
    activeRound.unlockedLenses.includes(id)
  );
  const showFieldNoteHint =
    !roundOver && activeRound.guesses.length >= 4 && all4InspectionUnlocked;
  const showFirstVisitHint = !onboarded && activeRound.guesses.length === 0 && !isArchiveMode;

  const nextSpecimenNumber = useMemo(() => {
    const total = DAILY_SPECIMENS.length;
    const completedSet = new Set(journal.map((p) => p.specimenNumber));
    for (let offset = 1; offset <= total; offset++) {
      const candidate = ((activeSpecimen.specimenNumber - 1 + offset) % total) + 1;
      const isDailyCompleted =
        candidate === todaySpecimen.specimenNumber && dailyRound.outcome !== 'playing';
      const isArchiveCompleted = archiveRounds[candidate]?.outcome !== undefined &&
        archiveRounds[candidate]?.outcome !== 'playing';
      if (!completedSet.has(candidate) && !isDailyCompleted && !isArchiveCompleted) {
        return candidate;
      }
    }
    return (activeSpecimen.specimenNumber % total) + 1;
  }, [
    activeSpecimen.specimenNumber,
    archiveRounds,
    dailyRound.outcome,
    journal,
    todaySpecimen.specimenNumber,
  ]);

  const selectSpecimenNumber = useCallback(
    (num: number | null) => {
      if (modalTimerRef.current !== null) {
        window.clearTimeout(modalTimerRef.current);
        modalTimerRef.current = null;
      }
      setShowPlateModal(false);
      if (num === null || num === todaySpecimen.specimenNumber) {
        setArchiveSpecimenNumber(null);
      } else {
        setArchiveSpecimenNumber(num);
      }
    },
    [todaySpecimen.specimenNumber]
  );

  const handleNextSpecimen = useCallback(() => {
    soundEngine.playDetent();
    selectSpecimenNumber(nextSpecimenNumber);
  }, [nextSpecimenNumber, selectSpecimenNumber]);

  const handleToggleMute = () => {
    const next = !muted;
    soundEngine.setMuted(next);
    setMuted(next);
  };

  const handleToggleTheme = () => {
    soundEngine.playDetent();
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  return (
    <div className="min-h-screen bg-paper text-ink transition-colors duration-200">
      {/* Subtle 0.03 procedural paper/film grain overlay */}
      <div className="paper-grain-overlay" aria-hidden="true" />

      {/* Studio Shell */}
      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-3xl flex-col px-3 pb-8 pt-2.5 sm:px-5 sm:pt-4">
        {/* Top Instrument Header */}
        <header className="mb-3 flex items-center justify-between gap-2 border-b border-hairline pb-2.5">
          <div className="flex items-baseline gap-2.5">
            <h1 className="font-serif text-2xl font-medium tracking-tight text-ink sm:text-[28px]">
              SPECIMEN
            </h1>
            <span className="rounded border border-hairline bg-surface px-2 py-0.5 font-mono text-[10px] font-medium tracking-[0.14em] uppercase text-brass tabular-nums">
              #{String(activeSpecimen.specimenNumber).padStart(3, '0')}
            </span>

            {isArchiveMode ? (
              <button
                type="button"
                onClick={() => selectSpecimenNumber(null)}
                className="inline-flex items-center gap-1 rounded border border-brass/40 bg-[var(--accent-brass-soft)] px-2 py-0.5 font-mono text-[10px] tracking-[0.06em] uppercase text-brass hover:bg-brass/20"
              >
                <RotateCcw className="h-2.5 w-2.5" strokeWidth={1.5} />
                <span className="hidden sm:inline">Return to Daily</span>
                <span className="sm:hidden">Daily</span>
              </button>
            ) : stats.currentStreak > 0 ? (
              <span
                className="hidden items-center gap-1 font-mono text-[11px] text-muted tabular-nums sm:inline-flex"
                title="Current Daily Streak"
              >
                <Flame className="h-3.5 w-3.5 text-brass" strokeWidth={1.5} />
                <span>{stats.currentStreak}</span>
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowArchiveDrawer(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-hairline bg-surface px-2.5 py-1.5 font-mono text-[11px] text-ink transition-colors hover:border-strong"
              aria-label="Open Field Journal and Past Specimens"
            >
              <BookOpen className="h-3.5 w-3.5 text-brass" strokeWidth={1.5} />
              <span className="hidden sm:inline">Archive</span>
              <span className="rounded bg-recessed px-1 font-mono text-[10px] text-muted tabular-nums">
                {journal.length}
              </span>
            </button>

            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Unmute instrument audio' : 'Mute instrument audio'}
              title={muted ? 'Unmute audio' : 'Mute audio'}
              className="rounded-lg border border-hairline bg-surface p-1.5 text-muted transition-colors hover:border-strong hover:text-ink"
            >
              {muted ? (
                <VolumeX className="h-4 w-4" strokeWidth={1.5} />
              ) : (
                <Volume2 className="h-4 w-4" strokeWidth={1.5} />
              )}
            </button>

            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label={theme === 'light' ? 'Switch to Darkroom Obsidian' : 'Switch to Herbarium Cream'}
              title={theme === 'light' ? 'Darkroom Obsidian' : 'Herbarium Cream'}
              className="rounded-lg border border-hairline bg-surface p-1.5 text-muted transition-colors hover:border-strong hover:text-ink"
            >
              {theme === 'light' ? (
                <Moon className="h-4 w-4" strokeWidth={1.5} />
              ) : (
                <Sun className="h-4 w-4" strokeWidth={1.5} />
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowHowToPlay(true)}
              aria-label="How to Play"
              title="How to Play"
              className="rounded-lg border border-hairline bg-surface p-1.5 text-muted transition-colors hover:border-strong hover:text-ink"
            >
              <HelpCircle className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>
        </header>

        {/* Dev Focal Point Inspector Selector (?debug=focal) */}
        {debugFocalMode && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brass bg-surface p-2.5 font-mono text-xs">
            <span>DEBUG FOCAL MODE — SELECT PLATE:</span>
            <select
              value={debugSpecimenNumber}
              onChange={(e) => setDebugSpecimenNumber(Number(e.target.value))}
              className="rounded border border-strong bg-paper px-2 py-1 text-ink"
            >
              {DAILY_SPECIMENS.map((s) => (
                <option key={s.specimenNumber} value={s.specimenNumber}>
                  #{String(s.specimenNumber).padStart(3, '0')} — {ANIMALS_BY_ID[s.animalId]?.commonName}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Main Studio Stack */}
        <main className="flex flex-1 flex-col gap-3.5">
          {/* 1. Optical Viewport */}
          <OpticalCanvas
            specimen={activeSpecimen}
            animal={targetAnimal}
            credit={activeCredit}
            activeLens={activeRound.activeLens}
            darkTheme={theme === 'dark'}
            debugFocalMode={debugFocalMode}
          />

          {/* 2. Lens Selector Turret */}
          <LensTurret
            activeLens={activeRound.activeLens}
            unlockedLenses={activeRound.unlockedLenses}
            pendingUnlocks={activeRound.pendingUnlocks}
            roundOver={roundOver}
            onSelectOrUnlockLens={handleSelectOrUnlockLens}
          />

          {/* 3. Guess Command Bar (+ Onboarding / Attempt 5 Hint) */}
          <GuessBar
            guessesCount={activeRound.guesses.length}
            guessedIds={activeRound.guesses}
            roundOver={roundOver}
            showFirstVisitHint={showFirstVisitHint}
            showFieldNoteHint={showFieldNoteHint}
            targetAnimal={targetAnimal}
            specimen={activeSpecimen}
            onSubmitGuess={handleSubmitGuess}
            onOpenPlateCard={() => setShowPlateModal(true)}
            nextSpecimenNumber={nextSpecimenNumber}
            onNextSpecimen={handleNextSpecimen}
          />

          {/* 4. Taxonomic Resonance Telemetry */}
          <TelemetryTable evaluations={evaluations} />
        </main>
      </div>

      {/* Collectible End-of-Round Archival Field Card */}
      <SpecimenPlateModal
        open={showPlateModal}
        onClose={() => setShowPlateModal(false)}
        specimen={activeSpecimen}
        animal={targetAnimal}
        credit={activeCredit}
        won={activeRound.outcome === 'won'}
        guessIds={activeRound.guesses}
        lensUnlockOrder={activeRound.lensUnlockOrder}
        stats={stats}
        isArchive={isArchiveMode}
        onReturnToDaily={() => selectSpecimenNumber(null)}
        nextSpecimenNumber={nextSpecimenNumber}
        onNextSpecimen={handleNextSpecimen}
      />

      {/* How to Play Modal */}
      <HowToPlayModal open={showHowToPlay} onClose={() => setShowHowToPlay(false)} />

      {/* Field Journal & Past Specimens Drawer */}
      <ArchiveJournalDrawer
        open={showArchiveDrawer}
        onClose={() => setShowArchiveDrawer(false)}
        todayDailyNumber={todayDailyNumber}
        activeSpecimenNumber={activeSpecimen.specimenNumber}
        isArchiveMode={isArchiveMode}
        journal={journal}
        archiveRounds={archiveRounds}
        credits={creditsMap}
        onSelectArchiveSpecimen={(num) => selectSpecimenNumber(num)}
        onReturnToToday={() => selectSpecimenNumber(null)}
      />
    </div>
  );
}

export default App;
