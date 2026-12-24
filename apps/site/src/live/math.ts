export const clamp = (x: number, min = 0, max = 1): number => Math.min(max, Math.max(min, x));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
