import { RANGES } from '../tables';

export const ORDINARY_TRAINERS: ReadonlySet<number> = new Set(RANGES.flatMap(([from, to]) => Array.from({ length: to - from + 1 }, (_, i) => from + i)));
