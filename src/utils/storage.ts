import type { CollectedPlate, DailyStats, RoundState } from '../types/specimen';

const KEYS = {
  dailyRound: 'specimen_daily_round_v1',
  stats: 'specimen_stats_v1',
  journal: 'specimen_journal_v1',
  archiveRounds: 'specimen_archive_rounds_v1',
  theme: 'specimen_theme_v1',
  onboarded: 'specimen_onboarded_v1',
};

function safeGet<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeSet(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota / private mode issues
  }
}

export function loadTheme(): 'light' | 'dark' {
  try {
    const val = localStorage.getItem(KEYS.theme);
    return val === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function saveTheme(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(KEYS.theme, theme);
  } catch {
    // Ignore
  }
}

export function loadOnboarded(): boolean {
  try {
    return localStorage.getItem(KEYS.onboarded) === '1';
  } catch {
    return false;
  }
}

export function markOnboarded(): void {
  try {
    localStorage.setItem(KEYS.onboarded, '1');
  } catch {
    // Ignore
  }
}

export function loadDailyRound(dateKey: string): RoundState | null {
  const saved = safeGet<RoundState | null>(KEYS.dailyRound, null);
  if (!saved || saved.dateKey !== dateKey) return null;
  return saved;
}

export function saveDailyRound(round: RoundState): void {
  safeSet(KEYS.dailyRound, round);
}

const DEFAULT_STATS: DailyStats = {
  played: 0,
  won: 0,
  currentStreak: 0,
  maxStreak: 0,
  lastCompletedDate: null,
  distribution: [0, 0, 0, 0, 0, 0],
};

export function loadDailyStats(): DailyStats {
  return safeGet<DailyStats>(KEYS.stats, DEFAULT_STATS);
}

function getPreviousDateKey(dateKey: string): string {
  const [yStr, mStr, dStr] = dateKey.split('-');
  const dt = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr) - 1));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function recordDailyCompletion(
  dateKey: string,
  won: boolean,
  guessesUsed: number
): DailyStats {
  const prev = loadDailyStats();
  if (prev.lastCompletedDate === dateKey) {
    return prev;
  }

  const yesterday = getPreviousDateKey(dateKey);
  const nextStreak = won
    ? prev.lastCompletedDate === yesterday
      ? prev.currentStreak + 1
      : 1
    : 0;

  const dist: [number, number, number, number, number, number] = [...prev.distribution] as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  if (won && guessesUsed >= 1 && guessesUsed <= 6) {
    dist[guessesUsed - 1] = (dist[guessesUsed - 1] ?? 0) + 1;
  }

  const next: DailyStats = {
    played: prev.played + 1,
    won: prev.won + (won ? 1 : 0),
    currentStreak: nextStreak,
    maxStreak: Math.max(prev.maxStreak, nextStreak),
    lastCompletedDate: dateKey,
    distribution: dist,
  };
  safeSet(KEYS.stats, next);
  return next;
}

export function loadJournal(): CollectedPlate[] {
  return safeGet<CollectedPlate[]>(KEYS.journal, []);
}

export function saveJournalPlate(plate: CollectedPlate): CollectedPlate[] {
  const current = loadJournal();
  const filtered = current.filter(
    (p) => !(p.specimenNumber === plate.specimenNumber && p.mode === plate.mode)
  );
  const next = [plate, ...filtered].sort((a, b) => a.specimenNumber - b.specimenNumber);
  safeSet(KEYS.journal, next);
  return next;
}

export function loadArchiveRounds(): Record<number, RoundState> {
  return safeGet<Record<number, RoundState>>(KEYS.archiveRounds, {});
}

export function saveArchiveRound(specimenNumber: number, round: RoundState): void {
  const all = loadArchiveRounds();
  all[specimenNumber] = round;
  safeSet(KEYS.archiveRounds, all);
}
