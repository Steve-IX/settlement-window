/**
 * Distribution helpers. Everything is closed-form so a probability costs
 * well under a microsecond.
 */

/** Standard normal CDF via erfc. */
export function normCdf(x: number): number {
  if (x === Infinity) return 1;
  if (x === -Infinity) return 0;
  return 0.5 * erfc(-x / Math.SQRT2);
}

/** Complementary error function, |relative error| < 1.2e-7 (Numerical Recipes erfcc). */
export function erfc(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t *
                  (0.09678418 +
                    t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
    );
  return x >= 0 ? r : 2 - r;
}

/** CDF of Student's t with 4 degrees of freedom (closed form). */
export function t4Cdf(t: number): number {
  if (t === Infinity) return 1;
  if (t === -Infinity) return 0;
  const u = 1 + (t * t) / 4;
  return 0.5 + (3 / 8) * (t / Math.sqrt(u)) * (1 - (t * t) / (12 * u));
}

/**
 * CDF of a unit-variance distribution evaluated at z.
 * 't4' is Student-t(4) rescaled to variance 1: fatter tails than the normal,
 * so extreme probabilities (e.g. 99%) are claimed less readily.
 */
export function unitCdf(z: number, tail: 'normal' | 't4'): number {
  if (tail === 'normal') return normCdf(z);
  return t4Cdf(z * Math.SQRT2);
}

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

export function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return NaN;
  const pos = clamp(q, 0, 1) * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}
