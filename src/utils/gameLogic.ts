import { ANIMALS, ANIMALS_BY_ID } from '../data/animals';
import { DAILY_SPECIMENS } from '../data/specimens';
import type {
  AnimalEntry,
  DailySpecimenSpec,
  GuessEvaluation,
  InspectionLensId,
  MatchLevel,
  SizeComparison,
} from '../types/specimen';

export const MAX_ATTEMPTS = 6;

// Epoch aligned so 2026-12-16 maps to SPECIMEN #016 and #001-#015 populate the archive.
const EPOCH_Y = 2026;
const EPOCH_M = 12;
const EPOCH_D = 1;

export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseDateKeyToUtcDays(dateKey: string): number {
  const [yStr, mStr, dStr] = dateKey.split('-');
  const y = Number(yStr) || EPOCH_Y;
  const m = Number(mStr) || EPOCH_M;
  const d = Number(dStr) || EPOCH_D;
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

export function getDailyNumberForDate(dateKey: string): number {
  const epochDays = Math.floor(Date.UTC(EPOCH_Y, EPOCH_M - 1, EPOCH_D) / 86_400_000);
  const currentDays = parseDateKeyToUtcDays(dateKey);
  const diff = currentDays - epochDays;
  return diff >= 0 ? diff + 1 : 1;
}

export function getSpecimenForDailyNumber(dailyNumber: number): DailySpecimenSpec {
  const index = (((dailyNumber - 1) % DAILY_SPECIMENS.length) + DAILY_SPECIMENS.length) % DAILY_SPECIMENS.length;
  return DAILY_SPECIMENS[index] ?? DAILY_SPECIMENS[0]!;
}

export function getSpecimenByNumber(specimenNumber: number): DailySpecimenSpec {
  return (
    DAILY_SPECIMENS.find((s) => s.specimenNumber === specimenNumber) ??
    DAILY_SPECIMENS[0]!
  );
}

export function getMillisecondsUntilLocalMidnight(now: Date = new Date()): number {
  const nextMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    0,
    0,
    0
  );
  return Math.max(0, nextMidnight.getTime() - now.getTime());
}

export function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = String(Math.floor(totalSeconds / 3600)).padStart(2, '0');
  const minutes = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, '0');
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return `${hours}:${minutes}:${seconds}`;
}

function sameStringSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const setB = new Set(b);
  return a.every((item) => setB.has(item));
}

function evaluateArrayTrait(guessArr: string[], targetArr: string[]): MatchLevel {
  if (sameStringSet(guessArr, targetArr)) return 'exact';
  if (guessArr.some((item) => targetArr.includes(item))) return 'partial';
  return 'miss';
}

export function evaluateGuess(guessAnimal: AnimalEntry, targetAnimal: AnimalEntry): GuessEvaluation {
  const isTarget = guessAnimal.id === targetAnimal.id;
  const classMatch: MatchLevel =
    guessAnimal.taxonomicClass === targetAnimal.taxonomicClass ? 'exact' : 'miss';
  const habitatMatch = evaluateArrayTrait(guessAnimal.habitats, targetAnimal.habitats);
  const dietMatch: MatchLevel = guessAnimal.diet === targetAnimal.diet ? 'exact' : 'miss';
  const regionMatch = evaluateArrayTrait(guessAnimal.regions, targetAnimal.regions);

  let sizeComparison: SizeComparison;
  if (isTarget) {
    sizeComparison = 'exact';
  } else {
    const ratioDiff = Math.abs(guessAnimal.sizeCm - targetAnimal.sizeCm) / targetAnimal.sizeCm;
    if (ratioDiff <= 0.15) {
      sizeComparison = 'exact';
    } else if (targetAnimal.sizeCm > guessAnimal.sizeCm) {
      sizeComparison = 'larger';
    } else {
      sizeComparison = 'smaller';
    }
  }

  return {
    animal: guessAnimal,
    classMatch,
    habitatMatch,
    dietMatch,
    regionMatch,
    sizeComparison,
    isTarget,
  };
}

function subsequenceScore(query: string, text: string): number {
  let qi = 0;
  let score = 0;
  let consecutive = 0;
  for (let ti = 0; ti < text.length && qi < query.length; ti++) {
    if (text[ti] === query[qi]) {
      qi++;
      consecutive++;
      score += 1 + consecutive * 0.5;
    } else {
      consecutive = 0;
    }
  }
  return qi === query.length ? score / Math.max(text.length, 1) : 0;
}

export function searchAnimals(query: string, excludedIds: Set<string>, limit = 8): AnimalEntry[] {
  const q = query.trim().toLowerCase();
  const pool = ANIMALS.filter((a) => !excludedIds.has(a.id));

  if (!q) {
    return pool.slice(0, limit);
  }

  const scored: Array<{ animal: AnimalEntry; score: number }> = [];

  for (const animal of pool) {
    const common = animal.commonName.toLowerCase();
    const sci = animal.scientificName.toLowerCase();
    const aliases = animal.aliases.map((al) => al.toLowerCase());
    const allTerms = [common, ...aliases, sci];

    let best = 0;

    for (let i = 0; i < allTerms.length; i++) {
      const term = allTerms[i]!;
      const weight = i === 0 ? 1.0 : i < allTerms.length - 1 ? 0.92 : 0.85;

      if (term === q) {
        best = Math.max(best, 100 * weight);
      } else if (term.startsWith(q)) {
        best = Math.max(best, 80 * weight);
      } else if (term.split(/[\s-]+/).some((word) => word.startsWith(q))) {
        best = Math.max(best, 65 * weight);
      } else if (term.includes(q)) {
        best = Math.max(best, 45 * weight);
      } else if (q.length >= 2) {
        const sub = subsequenceScore(q.replace(/\s+/g, ''), term.replace(/\s+/g, ''));
        if (sub > 0) {
          best = Math.max(best, (15 + sub * 20) * weight);
        }
      }
    }

    if (best > 0) {
      scored.push({ animal, score: best });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.animal.commonName.localeCompare(b.animal.commonName);
  });

  return scored.slice(0, limit).map((s) => s.animal);
}

export function getOpticalRank(guessesUsed: number, won: boolean): string {
  if (!won) return 'Unresolved Record';
  if (guessesUsed <= 2) return 'Master Naturalist';
  if (guessesUsed <= 4) return 'Field Biologist';
  return 'Expedition Scout';
}

const LENS_SHARE_LABEL: Record<InspectionLensId, string> = {
  macro: '🔍 Macro',
  etching: '✒️ Etching',
  thermal: '🌡️ Thermal',
  scale: '📐 Scale',
};

function matchToGlyph(level: MatchLevel): string {
  if (level === 'exact') return '🟩';
  if (level === 'partial') return '🟨';
  return '⬜';
}

function sizeToGlyph(cmp: SizeComparison): string {
  if (cmp === 'exact') return '✓';
  if (cmp === 'larger') return '↑';
  return '↓';
}

export function buildShareCardText(params: {
  specimenNumber: number;
  won: boolean;
  guessIds: string[];
  targetAnimalId: string;
  lensUnlockOrder: InspectionLensId[];
  isArchive: boolean;
}): string {
  const { specimenNumber, won, guessIds, targetAnimalId, lensUnlockOrder, isArchive } = params;
  const target = ANIMALS_BY_ID[targetAnimalId];
  const padNum = String(specimenNumber).padStart(3, '0');
  const scoreStr = won ? `${guessIds.length}/${MAX_ATTEMPTS}` : `X/${MAX_ATTEMPTS}`;
  const header = isArchive
    ? `SPECIMEN #${padNum} (Archive) — ${scoreStr}`
    : `SPECIMEN #${padNum} — ${scoreStr}`;

  const lensPath = (lensUnlockOrder.length > 0 ? lensUnlockOrder : (['macro'] as InspectionLensId[]))
    .map((id) => LENS_SHARE_LABEL[id])
    .join(' → ');

  const rows: string[] = [];
  if (target) {
    for (const id of guessIds) {
      const guessed = ANIMALS_BY_ID[id];
      if (!guessed) continue;
      const ev = evaluateGuess(guessed, target);
      rows.push(
        `${matchToGlyph(ev.classMatch)}${matchToGlyph(ev.habitatMatch)}${matchToGlyph(
          ev.dietMatch
        )}${matchToGlyph(ev.regionMatch)}${sizeToGlyph(ev.sizeComparison)}`
      );
    }
  }

  // Group into compact lines of 2-3 guesses separated by "  ·  "
  const compactLines: string[] = [];
  const perLine = rows.length <= 4 ? 2 : 3;
  for (let i = 0; i < rows.length; i += perLine) {
    compactLines.push(rows.slice(i, i + perLine).join('  ·  '));
  }

  return [header, lensPath, ...compactLines].join('\n');
}

export function formatMetricSize(sizeCm: number): string {
  if (sizeCm >= 100) {
    return `${(sizeCm / 100).toFixed(2)} m`;
  }
  return `${Math.round(sizeCm)} cm`;
}
