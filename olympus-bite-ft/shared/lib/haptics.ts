/**
 * Lightweight tactile haptics helper for mobile devices.
 * Safely no-ops on desktop or browsers without Vibration API support.
 */
function vibrateSafe(pattern: number | number[]): void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
  try {
    if (typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore unsupported / restricted contexts
  }
}

/** Crisp 10ms tick for steppers, pills, and water taps (<16ms tactile feel). */
export function hapticTap(): void {
  vibrateSafe(10);
}

/** Solid 18ms confirmation click for completing a set or daily sleep check-in. */
export function hapticMedium(): void {
  vibrateSafe(18);
}

/** Celebratory double-pulse for PRs, session completion, or accepting Coach's mission. */
export function hapticSuccess(): void {
  vibrateSafe([18, 40, 28]);
}
