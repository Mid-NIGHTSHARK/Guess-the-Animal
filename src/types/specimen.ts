export type TaxonomicClass =
  | 'Mammal'
  | 'Bird'
  | 'Reptile'
  | 'Amphibian'
  | 'Fish'
  | 'Cephalopod'
  | 'Arthropod';

export type Habitat =
  | 'Rainforest'
  | 'Savanna'
  | 'Ocean'
  | 'Alpine'
  | 'Desert'
  | 'Wetland'
  | 'Tundra'
  | 'Temperate';

export type Diet = 'Carnivore' | 'Herbivore' | 'Omnivore' | 'Insectivore';

export type Region =
  | 'Africa'
  | 'Asia'
  | 'Americas'
  | 'Europe'
  | 'Oceania'
  | 'Arctic/Antarctic'
  | 'Global Ocean';

export type IUCNStatus = 'LC' | 'NT' | 'VU' | 'EN' | 'CR';

export interface AnimalEntry {
  id: string;
  commonName: string;
  scientificName: string;
  genus: string;
  aliases: string[];
  taxonomicClass: TaxonomicClass;
  habitats: Habitat[];
  diet: Diet;
  regions: Region[];
  sizeCm: number;
  sizeMetricNote: string;
}

export interface DailySpecimenSpec {
  specimenNumber: number;
  animalId: string;
  wikipediaTitle: string;
  commonsFallback?: string;
  focalPoint: { x: number; y: number };
  macroZoom: number;
  iucn: IUCNStatus;
  iucnLabel: string;
  biomeLabel: string;
  biomeSwatches: [string, string, string];
  scaleMetricLabel: string;
  comparator: 'human' | 'hand';
  fact: string;
}

export interface SpecimenCredit {
  id: string;
  width: number;
  height: number;
  imagePath: string;
  author: string;
  license: string;
  sourceUrl: string;
  sourceFile: string;
}

export type InspectionLensId = 'macro' | 'etching' | 'thermal' | 'scale';
export type LensId = InspectionLensId | 'reveal';

export type MatchLevel = 'exact' | 'partial' | 'miss';
export type SizeComparison = 'exact' | 'larger' | 'smaller';

export interface GuessEvaluation {
  animal: AnimalEntry;
  classMatch: MatchLevel;
  habitatMatch: MatchLevel;
  dietMatch: MatchLevel;
  regionMatch: MatchLevel;
  sizeComparison: SizeComparison;
  isTarget: boolean;
}

export type GameOutcome = 'playing' | 'won' | 'lost';

export interface RoundState {
  specimenNumber: number;
  dateKey: string;
  guesses: string[]; // animal IDs in order
  unlockedLenses: LensId[];
  activeLens: LensId;
  lensUnlockOrder: InspectionLensId[];
  pendingUnlocks: number;
  outcome: GameOutcome;
}

export interface DailyStats {
  played: number;
  won: number;
  currentStreak: number;
  maxStreak: number;
  lastCompletedDate: string | null;
  distribution: [number, number, number, number, number, number];
}

export interface CollectedPlate {
  specimenNumber: number;
  animalId: string;
  solvedDate: string;
  guessesUsed: number;
  won: boolean;
  lensPath: InspectionLensId[];
  mode: 'daily' | 'archive';
}
