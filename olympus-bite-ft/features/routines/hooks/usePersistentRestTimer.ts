"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { hapticSuccess, hapticTap } from "@/shared/lib/haptics";

const STORAGE_KEY = "vitalfit_rest_timer_v1";
/** If user returns within 3 minutes after timer ended while outside app, still play subtle finish alert. */
const MAX_FINISH_ALERT_GRACE_MS = 3 * 60 * 1000;

interface StoredRestTimer {
  endAtMs: number;
  durationSec: number;
}

function playFinishChime(): void {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = "sine";
    osc1.frequency.setValueAtTime(880, now);
    osc1.frequency.setValueAtTime(1174.66, now + 0.12);
    gain1.gain.setValueAtTime(0.18, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.34);
    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 500);
  } catch {
    // AudioContext can be blocked before user gesture; safe no-op
  }
}

function readStoredTimer(): StoredRestTimer | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredRestTimer>;
    if (
      typeof parsed.endAtMs === "number" &&
      Number.isFinite(parsed.endAtMs) &&
      typeof parsed.durationSec === "number"
    ) {
      return {
        endAtMs: parsed.endAtMs,
        durationSec: Math.max(1, parsed.durationSec),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeStoredTimer(timer: StoredRestTimer | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!timer) {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(timer));
    }
  } catch {
    // Ignore storage quota / private mode issues
  }
}

/**
 * Wall-clock persistent rest timer.
 * Keeps running accurately even when the user switches apps (WhatsApp, Spotify),
 * locks the phone screen, or temporarily leaves and re-enters the workout screen.
 */
export function usePersistentRestTimer(onFinish?: () => void) {
  const [timerState, setTimerState] = useState<StoredRestTimer | null>(() => {
    const stored = readStoredTimer();
    if (!stored) return null;
    if (stored.endAtMs <= Date.now()) {
      writeStoredTimer(null);
      return null;
    }
    return stored;
  });

  const [restRemaining, setRestRemaining] = useState<number>(() => {
    const stored = readStoredTimer();
    if (!stored) return 0;
    return Math.max(0, Math.ceil((stored.endAtMs - Date.now()) / 1000));
  });

  const onFinishRef = useRef(onFinish);
  useEffect(() => {
    onFinishRef.current = onFinish;
  }, [onFinish]);

  const syncWithWallClock = useCallback(() => {
    const stored = readStoredTimer();
    if (!stored) {
      setTimerState(null);
      setRestRemaining(0);
      return;
    }
    const now = Date.now();
    const diffMs = stored.endAtMs - now;
    if (diffMs <= 0) {
      writeStoredTimer(null);
      setTimerState(null);
      setRestRemaining(0);
      if (Math.abs(diffMs) <= MAX_FINISH_ALERT_GRACE_MS) {
        hapticSuccess();
        playFinishChime();
        onFinishRef.current?.();
      }
      return;
    }
    setTimerState(stored);
    setRestRemaining(Math.max(1, Math.ceil(diffMs / 1000)));
  }, []);

  // Poll wall clock every 250ms while active + instant resync on app resume / screen unlock
  useEffect(() => {
    const handleVisibilityOrFocus = () => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        syncWithWallClock();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);
    window.addEventListener("pageshow", handleVisibilityOrFocus);

    let interval: ReturnType<typeof setInterval> | null = null;
    if (timerState) {
      interval = setInterval(syncWithWallClock, 250);
    }

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      window.removeEventListener("pageshow", handleVisibilityOrFocus);
      if (interval) clearInterval(interval);
    };
  }, [timerState, syncWithWallClock]);

  const startRest = useCallback((seconds: number) => {
    const safeSec = Math.max(5, Math.round(seconds || 90));
    const next: StoredRestTimer = {
      endAtMs: Date.now() + safeSec * 1000,
      durationSec: safeSec,
    };
    writeStoredTimer(next);
    setTimerState(next);
    setRestRemaining(safeSec);
  }, []);

  const adjustRest = useCallback(
    (deltaSeconds: number) => {
      hapticTap();
      const current = readStoredTimer() ?? timerState;
      if (!current) return;
      const nextEnd = current.endAtMs + deltaSeconds * 1000;
      const now = Date.now();
      if (nextEnd <= now) {
        writeStoredTimer(null);
        setTimerState(null);
        setRestRemaining(0);
        return;
      }
      const nextRemaining = Math.ceil((nextEnd - now) / 1000);
      const next: StoredRestTimer = {
        endAtMs: nextEnd,
        durationSec: Math.max(current.durationSec, nextRemaining),
      };
      writeStoredTimer(next);
      setTimerState(next);
      setRestRemaining(nextRemaining);
    },
    [timerState],
  );

  const skipRest = useCallback(() => {
    hapticTap();
    writeStoredTimer(null);
    setTimerState(null);
    setRestRemaining(0);
  }, []);

  return {
    restRemaining,
    restDuration: timerState?.durationSec ?? 0,
    startRest,
    adjustRest,
    skipRest,
  };
}
