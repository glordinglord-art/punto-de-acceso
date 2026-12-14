"use client";

import { useState, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  X,
  Dumbbell,
  Droplets,
  Moon,
  Trophy,
  Sparkles,
  Flame,
  Play,
  Pause,
  Plus,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Scale,
} from "lucide-react";
import type { User } from "@/shared/types/common.types";
import type { Routine } from "@/features/routines/types/routines.types";
import { toast } from "react-hot-toast";
import { cn, getLocalDateString } from "@/shared/lib/utils";
import { hapticTap, hapticSuccess } from "@/shared/lib/haptics";

interface AthleteStoriesBarProps {
  user: Partial<User> | null;
  activeRoutine: Routine | null;
  completedSetsToday: number;
  plannedSetsWeek: number;
  consumedCalories: number;
  targetCalories: number;
  consumedProtein: number;
  targetProtein: number;
  waterGlasses: number;
  targetWaterLiters: number;
  onAddWaterGlass: () => void;
  onQuickCheckSleep?: () => void;
  onOpenScanner: () => void;
}

interface WeeklyReportRecord {
  id?: string;
  weekNumber?: number;
  publishedAt?: string;
  trainerName?: string;
  summary?: string;
  nextWeekFocus?: string;
  trainerNotes?: string;
  wins?: string[];
  trainingScore?: number;
  nutritionScore?: number;
  recoveryScore?: number;
}

interface SleepLogRecord {
  date?: string;
  bedtime?: string;
  wakeTime?: string;
  hoursSlept?: number;
  withinOneHourWindow?: boolean;
}

interface WeighInRecord {
  date?: string;
  weightKg?: number;
}

interface AnamnesisShape {
  discoveryCompletedAt?: string;
  heroPact?: {
    startDate?: string;
    objectives?: {
      biometric?: {
        mode?: string;
        title?: string;
        currentWeightKg?: number;
        targetWeightKg?: number;
      };
      strength?: { exerciseName?: string; targetWeight?: number; unit?: string };
      bodyMastery?: { skillName?: string; targetMark?: string };
      aerobic?: { metricName?: string; targetMark?: string; enabled?: boolean };
    };
    pillars?: {
      nutrition?: { nutritionWhy?: string; waterLitersTarget?: number };
      recovery?: { targetBedtime?: string; targetWakeTime?: string };
    };
  };
  weeklyReports?: WeeklyReportRecord[];
  sleepLogs?: SleepLogRecord[];
  fastedWeighIns?: WeighInRecord[];
}

interface StoryItem {
  id: "coach" | "workout" | "nutrition" | "sleep" | "pact90";
  label: string;
  shortLabel: string;
  badge: string;
  ringGradient: string;
  isCompleted: boolean;
  hasNewPulse?: boolean;
  icon: React.ReactNode;
  smallIcon: React.ReactNode;
}

const STORY_DURATION_MS = 18000; // 18 calm seconds per story (plus instant Pause button)

function subscribeCoachStorage(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("vitalfit:coach-letter-updated", onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener("vitalfit:coach-letter-updated", onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

function readLocalStorageSafe(key: string | null): string | null {
  if (!key || typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function AthleteStoriesBar({
  user,
  activeRoutine,
  completedSetsToday,
  plannedSetsWeek,
  consumedCalories,
  targetCalories,
  consumedProtein,
  targetProtein,
  waterGlasses,
  targetWaterLiters,
  onAddWaterGlass,
  onQuickCheckSleep,
  onOpenScanner,
}: AthleteStoriesBarProps) {
  const router = useRouter();
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [seenIds, setSeenIds] = useState<Record<string, boolean>>({});
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [isHolding, setIsHolding] = useState<boolean>(false);
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [nowMs] = useState<number>(() => Date.now());

  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);

  const todayStr = getLocalDateString();
  const anamnesis = useMemo<AnamnesisShape>(
    () =>
      user?.anamnesisData && typeof user.anamnesisData === "object"
        ? (user.anamnesisData as AnamnesisShape)
        : {},
    [user],
  );

  const pact = anamnesis.heroPact || {};
  const bio = pact?.objectives?.biometric || {};
  const str = pact?.objectives?.strength || {};
  const mas = pact?.objectives?.bodyMastery || {};
  const aer = pact?.objectives?.aerobic || {};
  const recovery = pact?.pillars?.recovery || {};

  const weeklyReports: WeeklyReportRecord[] = Array.isArray(anamnesis.weeklyReports)
    ? anamnesis.weeklyReports
    : [];
  const latestReport =
    weeklyReports.length > 0 ? weeklyReports[weeklyReports.length - 1] : null;

  const latestReportKey = latestReport
    ? String(latestReport.id || `w-${latestReport.weekNumber ?? weeklyReports.length}`)
    : "pact-base";
  const seenStorageKey = user?.id ? `vitalfit_seen_report_${user.id}` : null;
  const commitStorageKey = user?.id ? `vitalfit_commit_report_${user.id}` : null;

  const persistedSeenKey = useSyncExternalStore(
    subscribeCoachStorage,
    () => readLocalStorageSafe(seenStorageKey),
    () => null,
  );
  const persistedCommittedKey = useSyncExternalStore(
    subscribeCoachStorage,
    () => readLocalStorageSafe(commitStorageKey),
    () => null,
  );

  const hasSeenCoachLetter =
    Boolean(seenIds.coach) || persistedSeenKey === latestReportKey;
  const hasUnreadWeeklyLetter = Boolean(latestReport && !hasSeenCoachLetter);
  const isMissionCommitted = persistedCommittedKey === latestReportKey;

  const handleCommitMission = () => {
    hapticSuccess();
    if (commitStorageKey && typeof window !== "undefined") {
      try {
        window.localStorage.setItem(commitStorageKey, latestReportKey);
        window.dispatchEvent(new CustomEvent("vitalfit:coach-letter-updated"));
      } catch {
        // Ignore storage quota errors
      }
    }
    toast.success("¡Misión aceptada! Vamos con todo esta semana 🔥", {
      duration: 2200,
    });
  };

  const sleepLogs: SleepLogRecord[] = Array.isArray(anamnesis.sleepLogs)
    ? anamnesis.sleepLogs
    : [];
  const todaySleep = sleepLogs.find((s) => s.date === todayStr) || null;
  const lastSleep =
    sleepLogs.length > 0 ? sleepLogs[sleepLogs.length - 1] : null;

  const weighIns: WeighInRecord[] = Array.isArray(anamnesis.fastedWeighIns)
    ? anamnesis.fastedWeighIns
    : [];
  const lastWeighIn =
    weighIns.length > 0 ? weighIns[weighIns.length - 1] : null;

  // Compute Day X of 90
  const startStr =
    pact.startDate ||
    anamnesis.discoveryCompletedAt?.slice(0, 10) ||
    user?.createdAt?.slice(0, 10);
  const dayNumber = startStr
    ? Math.min(
        90,
        Math.max(
          1,
          Math.floor(
            (nowMs - new Date(startStr).getTime()) / (1000 * 60 * 60 * 24),
          ) + 1,
        ),
      )
    : 1;
  const daysRemaining = Math.max(0, 90 - dayNumber);

  const currentLiters = Number((waterGlasses * 0.25).toFixed(2));
  const waterDone = currentLiters >= targetWaterLiters * 0.85;
  const proteinDone = consumedProtein >= targetProtein * 0.85;
  const workoutDone = completedSetsToday > 0;
  const sleepDone = Boolean(todaySleep);

  const stories: StoryItem[] = [
    {
      id: "coach",
      label: "Tu Coach",
      shortLabel: "Coach",
      badge: hasUnreadWeeklyLetter
        ? "✨ Nueva"
        : isMissionCommitted
          ? "🔥 Activa"
          : latestReport
            ? `Sem ${latestReport.weekNumber}`
            : "Misión",
      ringGradient:
        "from-cyan-400 via-sky-400 to-emerald-400 shadow-[0_0_18px_rgba(0,240,255,0.35)]",
      isCompleted: hasSeenCoachLetter && isMissionCommitted,
      hasNewPulse: hasUnreadWeeklyLetter || !hasSeenCoachLetter,
      icon: <Sparkles className="w-6 h-6 text-cyan-300" />,
      smallIcon: <Sparkles className="w-4 h-4 text-cyan-300" />,
    },
    {
      id: "workout",
      label: "Entreno",
      shortLabel: "Entreno",
      badge: workoutDone ? "✓ Hoy" : "▶ Hoy",
      ringGradient: workoutDone
        ? "from-emerald-400 to-teal-400"
        : "from-cyan-400 via-blue-500 to-cyan-300",
      isCompleted: workoutDone,
      icon: <Dumbbell className="w-6 h-6 text-cyan-300" />,
      smallIcon: <Dumbbell className="w-4 h-4 text-cyan-300" />,
    },
    {
      id: "nutrition",
      label: "Agua & Macros",
      shortLabel: "Agua",
      badge: `${currentLiters}L`,
      ringGradient:
        waterDone && proteinDone
          ? "from-emerald-400 to-teal-400"
          : "from-amber-400 via-orange-500 to-sky-400",
      isCompleted: waterDone && proteinDone,
      icon: <Droplets className="w-6 h-6 text-sky-300" />,
      smallIcon: <Droplets className="w-4 h-4 text-sky-300" />,
    },
    {
      id: "sleep",
      label: "Sueño ±1h",
      shortLabel: "Sueño",
      badge: todaySleep
        ? `${todaySleep.hoursSlept}h`
        : recovery.targetBedtime || "22:30",
      ringGradient: sleepDone
        ? "from-emerald-400 to-teal-400"
        : "from-indigo-400 via-purple-500 to-sky-400",
      isCompleted: sleepDone,
      icon: <Moon className="w-6 h-6 text-indigo-300" />,
      smallIcon: <Moon className="w-4 h-4 text-indigo-300" />,
    },
    {
      id: "pact90",
      label: `Día ${dayNumber}/90`,
      shortLabel: "90 Días",
      badge: `${Math.round((dayNumber / 90) * 100)}%`,
      ringGradient: "from-amber-300 via-amber-500 to-red-500",
      isCompleted: Boolean(seenIds.pact90),
      icon: <Trophy className="w-6 h-6 text-amber-300" />,
      smallIcon: <Trophy className="w-4 h-4 text-amber-300" />,
    },
  ];

  const openStory = (idx: number, pauseImmediately = false) => {
    hapticTap();
    const id = stories[idx]?.id;
    if (id) {
      setSeenIds((prev) => ({ ...prev, [id]: true }));
      if (id === "coach" && seenStorageKey && typeof window !== "undefined") {
        try {
          window.localStorage.setItem(seenStorageKey, latestReportKey);
          window.dispatchEvent(new CustomEvent("vitalfit:coach-letter-updated"));
        } catch {
          // Ignore storage quota errors
        }
      }
    }
    setElapsedMs(0);
    if (pauseImmediately) {
      setIsPaused(true);
    }
    setActiveIndex(idx);
  };

  // Allow external trigger (e.g. Coach Strategy Capsule on Home screen) to open Coach story directly paused for reading
  useEffect(() => {
    const handleOpenStoryEvent = (ev: Event) => {
      const custom = ev as CustomEvent<{ id?: StoryItem["id"]; paused?: boolean } | undefined>;
      const targetId = custom.detail?.id || "coach";
      const foundIdx = stories.findIndex((s) => s.id === targetId);
      if (foundIdx >= 0) {
        setIsPaused(Boolean(custom.detail?.paused ?? true));
        openStory(foundIdx, Boolean(custom.detail?.paused ?? true));
      }
    };
    window.addEventListener("open-athlete-story", handleOpenStoryEvent);
    return () =>
      window.removeEventListener("open-athlete-story", handleOpenStoryEvent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stories.length]);

  // Lock background body scroll while Story Viewer is open
  useEffect(() => {
    if (activeIndex === null) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [activeIndex]);

  const goNext = () => {
    if (activeIndex === null) return;
    if (activeIndex + 1 < stories.length) {
      openStory(activeIndex + 1);
    } else {
      setActiveIndex(null);
      setIsPaused(false);
    }
  };

  const goPrev = () => {
    if (activeIndex === null) return;
    if (activeIndex > 0) {
      openStory(activeIndex - 1);
    } else {
      setElapsedMs(0);
    }
  };

  // Smooth, truly-pausable 80ms ticker (18s total, freezes when paused or finger held)
  useEffect(() => {
    if (activeIndex === null || isPaused || isHolding) return;
    const interval = setInterval(() => {
      setElapsedMs((prev) => prev + 80);
    }, 80);
    return () => clearInterval(interval);
  }, [activeIndex, isPaused, isHolding]);

  useEffect(() => {
    if (activeIndex !== null && elapsedMs >= STORY_DURATION_MS && !isPaused && !isHolding) {
      goNext();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elapsedMs, activeIndex, isPaused, isHolding]);

  // Keyboard navigation
  useEffect(() => {
    if (activeIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setActiveIndex(null);
        setIsPaused(false);
      }
      if (e.key === " ") {
        e.preventDefault();
        setIsPaused((p) => !p);
      }
      if (e.key === "ArrowRight") goNext();
      if (e.key === "ArrowLeft") goPrev();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex]);

  const activeStory = activeIndex !== null ? stories[activeIndex] : null;
  const todayDay =
    activeRoutine?.days?.find((d) => !d.isRestDay) || activeRoutine?.days?.[0];
  const progressPct = Math.min(100, (elapsedMs / STORY_DURATION_MS) * 100);

  const storyPortalContent =
    typeof document !== "undefined"
      ? createPortal(
          <AnimatePresence>
            {activeStory && activeIndex !== null && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="fixed inset-0 z-[130] bg-[#05060a] sm:bg-black/95 sm:backdrop-blur-2xl flex items-center justify-center p-0 sm:p-4 select-none"
              >
                <div
                  onTouchStart={(e) => {
                    touchStartXRef.current = e.touches[0]?.clientX ?? null;
                    touchStartYRef.current = e.touches[0]?.clientY ?? null;
                    setIsHolding(true);
                  }}
                  onTouchEnd={(e) => {
                    setIsHolding(false);
                    const startX = touchStartXRef.current;
                    const startY = touchStartYRef.current;
                    const endX = e.changedTouches[0]?.clientX;
                    const endY = e.changedTouches[0]?.clientY;
                    if (
                      startX !== null &&
                      startY !== null &&
                      endX !== undefined &&
                      endY !== undefined
                    ) {
                      const dx = endX - startX;
                      const dy = endY - startY;
                      if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.3) {
                        if (dx < 0) goNext();
                        else goPrev();
                      }
                    }
                    touchStartXRef.current = null;
                    touchStartYRef.current = null;
                  }}
                  className="relative w-full h-[100dvh] sm:h-[90dvh] max-w-md sm:rounded-[34px] overflow-hidden bg-gradient-to-b from-[#101624] via-[#090b11] to-[#06070a] border-0 sm:border border-white/15 shadow-[0_30px_90px_rgba(0,0,0,0.98)] flex flex-col"
                >
                  {/* ── TOP HEADER: PROGRESS SEGMENTS + CONTROLS + DIRECT BUBBLE DOCK ── */}
                  <div className="shrink-0 px-4 pt-[max(0.85rem,env(safe-area-inset-top))] pb-3 border-b border-white/[0.07] bg-black/35 backdrop-blur-xl space-y-3">
                    {/* 1. Segmented Progress Bars */}
                    <div className="grid grid-flow-col auto-cols-fr gap-1.5">
                      {stories.map((s, idx) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => openStory(idx)}
                          aria-label={`Ir a ${s.label}`}
                          className="h-1.5 rounded-full bg-white/18 overflow-hidden cursor-pointer"
                        >
                          {idx < activeIndex && (
                            <div className="h-full w-full bg-white rounded-full" />
                          )}
                          {idx === activeIndex && (
                            <div
                              className={cn(
                                "h-full rounded-full transition-[width] duration-75 ease-linear",
                                isPaused || isHolding ? "bg-amber-400" : "bg-cyan-400",
                              )}
                              style={{ width: `${progressPct}%` }}
                            />
                          )}
                        </button>
                      ))}
                    </div>

                    {/* 2. Title + Pause/Resume Pill + Close Button */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-black uppercase tracking-wider text-white truncate">
                          {activeStory.label}
                        </p>
                        <p className="text-[10px] text-neutral-400">
                          {isPaused
                            ? "⏸ Lectura pausada · Tómate tu tiempo"
                            : "Desliza o toca cualquier burbuja abajo"}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setIsPaused((p) => !p)}
                          className={cn(
                            "h-9 px-3 rounded-full border text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 transition active:scale-95 cursor-pointer",
                            isPaused
                              ? "bg-amber-400 text-slate-950 border-amber-300 shadow-[0_0_15px_rgba(251,191,36,0.35)]"
                              : "bg-white/10 hover:bg-white/15 text-white border-white/15",
                          )}
                        >
                          {isPaused ? (
                            <>
                              <Play className="w-3.5 h-3.5 fill-slate-950" />
                              <span>Seguir</span>
                            </>
                          ) : (
                            <>
                              <Pause className="w-3.5 h-3.5" />
                              <span>Pausar</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setActiveIndex(null);
                            setIsPaused(false);
                          }}
                          className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/10 flex items-center justify-center text-white transition cursor-pointer active:scale-95"
                          aria-label="Cerrar historias"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* 3. DIRECT BUBBLE SWITCHER DOCK (Never lose direct access to any bubble!) */}
                    <div className="grid grid-cols-5 gap-1.5 pt-0.5">
                      {stories.map((st, idx) => {
                        const isCurrent = idx === activeIndex;
                        return (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => {
                              openStory(idx, true); // Tapping a specific bubble pauses auto-advance so user can read calmly!
                            }}
                            className={cn(
                              "flex flex-col items-center gap-1 py-1.5 px-1 rounded-2xl border transition-all cursor-pointer active:scale-95",
                              isCurrent
                                ? "bg-cyan-400/15 border-cyan-400/50 text-white shadow-[0_0_14px_rgba(0,240,255,0.2)]"
                                : "bg-white/[0.03] border-white/[0.06] text-neutral-400 hover:text-white",
                            )}
                          >
                            <div className="w-7 h-7 rounded-full bg-[#0b0e16] border border-white/10 flex items-center justify-center">
                              {st.smallIcon}
                            </div>
                            <span className="text-[9px] font-black uppercase tracking-tight truncate max-w-full leading-none">
                              {st.shortLabel}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* ── SPACIOUS SCROLLABLE READING BODY (Auto-pauses on scroll!) ── */}
                  <div
                    onScroll={() => {
                      if (!isPaused) setIsPaused(true);
                    }}
                    className="flex-1 overflow-y-auto overscroll-contain px-5 py-6 space-y-5"
                  >
                    {activeStory.id === "coach" && (
                      <div className="space-y-4">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-400/15 border border-cyan-400/30 text-cyan-300 text-[11px] font-black uppercase tracking-widest">
                          <Sparkles className="w-3.5 h-3.5" />
                          {latestReport
                            ? `Carta de ${latestReport.trainerName || "tu Coach"} · Semana ${latestReport.weekNumber}`
                            : "Estrategia de tu Coach · Bloque 90 Días"}
                        </span>

                        <h2 className="font-display font-black text-2xl sm:text-3xl uppercase tracking-tight text-white leading-snug">
                          {latestReport
                            ? latestReport.nextWeekFocus ||
                              "Tu Foco para Esta Semana"
                            : bio.title
                              ? `${bio.title} · Día ${dayNumber} de 90`
                              : `¡Vamos con todo, ${user?.name?.split(" ")[0] || "Atleta"}!`}
                        </h2>

                        {/* Victorias de la Semana curadas por el Entrenador */}
                        {Array.isArray(latestReport?.wins) &&
                          latestReport.wins.length > 0 && (
                            <div className="rounded-3xl bg-emerald-500/10 border border-emerald-400/30 p-4 space-y-2.5">
                              <span className="text-[10px] font-black uppercase tracking-widest text-emerald-300 flex items-center gap-1.5">
                                <Trophy className="w-3.5 h-3.5 text-amber-300" />
                                Lo que ganaste esta semana
                              </span>
                              <div className="space-y-2">
                                {latestReport.wins.map((win, idx) => (
                                  <div
                                    key={idx}
                                    className="flex items-start gap-2.5 text-sm text-white font-medium leading-snug"
                                  >
                                    <span className="w-5 h-5 rounded-full bg-emerald-400/20 text-emerald-300 flex items-center justify-center text-xs font-black shrink-0 mt-0.5">
                                      ✓
                                    </span>
                                    <span>{win}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                        <div className="rounded-3xl bg-white/[0.05] border border-white/12 p-5 space-y-4">
                          {latestReport?.summary &&
                            latestReport.summary !== latestReport.trainerNotes && (
                              <p className="text-[15px] font-semibold text-white leading-relaxed">
                                {latestReport.summary}
                              </p>
                            )}

                          <p className="text-[15px] text-neutral-100 leading-relaxed">
                            {latestReport?.trainerNotes ||
                              latestReport?.summary ||
                              pact?.pillars?.nutrition?.nutritionWhy ||
                              "Cada serie efectiva, cada litro de agua y dormir a tu misma hora construyen el físico y la energía que acordamos para tus 90 días."}
                          </p>

                          <div className="flex items-center justify-between pt-1 text-xs text-cyan-300/90 font-semibold">
                            <span>
                              — {latestReport?.trainerName || "Tu Entrenador · Vital Fit Labs"}
                            </span>
                            <span className="font-mono text-[11px] text-neutral-400">
                              Día {dayNumber}/90
                            </span>
                          </div>

                          {latestReport && (
                            <div className="grid grid-cols-3 gap-2.5 pt-3 border-t border-white/10 text-center">
                              <div className="p-2.5 rounded-2xl bg-black/35">
                                <span className="block text-[10px] uppercase text-neutral-400 font-bold">
                                  Entreno
                                </span>
                                <span className="text-base font-black text-emerald-400 font-mono">
                                  {latestReport.trainingScore ?? 95}%
                                </span>
                              </div>
                              <div className="p-2.5 rounded-2xl bg-black/35">
                                <span className="block text-[10px] uppercase text-neutral-400 font-bold">
                                  Nutrición
                                </span>
                                <span className="text-base font-black text-cyan-300 font-mono">
                                  {latestReport.nutritionScore ?? 90}%
                                </span>
                              </div>
                              <div className="p-2.5 rounded-2xl bg-black/35">
                                <span className="block text-[10px] uppercase text-neutral-400 font-bold">
                                  Sueño
                                </span>
                                <span className="text-base font-black text-indigo-300 font-mono">
                                  {latestReport.recoveryScore ?? 90}%
                                </span>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* 1-Tap Emotional Commitment Button */}
                        <button
                          type="button"
                          onClick={handleCommitMission}
                          className={cn(
                            "w-full py-3.5 px-4 rounded-2xl border font-display font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition active:scale-[0.98] cursor-pointer",
                            isMissionCommitted
                              ? "bg-emerald-500/18 border-emerald-400/45 text-emerald-300"
                              : "bg-gradient-to-r from-amber-400 via-orange-400 to-amber-300 border-amber-300 text-slate-950 shadow-[0_0_24px_rgba(251,191,36,0.35)]",
                          )}
                        >
                          {isMissionCommitted ? (
                            <>
                              <Check className="w-4 h-4 stroke-[2.8]" />
                              <span>Misión aceptada · ¡Vamos con todo!</span>
                            </>
                          ) : (
                            <>
                              <Flame className="w-4 h-4 fill-slate-950" />
                              <span>¡Acepto la misión de esta semana, Coach!</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}

                    {activeStory.id === "workout" && (
                      <div className="space-y-4">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-400/15 border border-emerald-400/30 text-emerald-300 text-[11px] font-black uppercase tracking-widest">
                          <Dumbbell className="w-3.5 h-3.5" />
                          Pilar 1 · Entrenamiento
                        </span>

                        <h2 className="font-display font-black text-2xl sm:text-3xl uppercase tracking-tight text-white leading-snug">
                          {todayDay?.focusArea ||
                            activeRoutine?.name ||
                            "Tu Sesión de Hoy"}
                        </h2>

                        <div className="rounded-3xl bg-white/[0.05] border border-white/12 p-5 space-y-3">
                          <div className="flex items-center justify-between text-xs pb-1">
                            <span className="text-neutral-300 font-bold uppercase">
                              Series registradas
                            </span>
                            <span className="font-mono font-black text-cyan-300 text-base">
                              {completedSetsToday} / {plannedSetsWeek || "—"} sem
                            </span>
                          </div>

                          {todayDay?.exercises?.map((ex, i) => (
                            <div
                              key={ex.id || i}
                              className="flex items-center justify-between py-2.5 border-t border-white/[0.08] text-sm"
                            >
                              <span className="text-white font-semibold pr-3 leading-snug">
                                {i + 1}. {ex.name}
                              </span>
                              <span className="font-mono text-cyan-300 font-bold shrink-0 text-xs">
                                {ex.sets} × {ex.reps}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {activeStory.id === "nutrition" && (
                      <div className="space-y-4">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-400/15 border border-sky-400/30 text-sky-300 text-[11px] font-black uppercase tracking-widest">
                          <Droplets className="w-3.5 h-3.5" />
                          Pilar 2 · Agua & Energía
                        </span>

                        <h2 className="font-display font-black text-2xl sm:text-3xl uppercase tracking-tight text-white leading-snug">
                          {currentLiters} L de {targetWaterLiters} L Hoy
                        </h2>

                        <div className="grid grid-cols-2 gap-3">
                          <div className="rounded-2xl bg-white/[0.05] border border-white/12 p-4">
                            <span className="text-[11px] font-bold uppercase text-neutral-400 block">
                              Calorías Hoy
                            </span>
                            <p className="text-2xl font-black font-mono text-white mt-1.5 tabular-nums">
                              {consumedCalories}
                            </p>
                            <span className="text-xs text-neutral-400">
                              Meta: {targetCalories} kcal
                            </span>
                          </div>
                          <div className="rounded-2xl bg-white/[0.05] border border-white/12 p-4">
                            <span className="text-[11px] font-bold uppercase text-amber-300 block">
                              Proteína Hoy
                            </span>
                            <p className="text-2xl font-black font-mono text-amber-300 mt-1.5 tabular-nums">
                              {Math.round(consumedProtein)}g
                            </p>
                            <span className="text-xs text-neutral-400">
                              Meta: {targetProtein}g
                            </span>
                          </div>
                        </div>

                        {pact?.pillars?.nutrition?.nutritionWhy && (
                          <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4">
                            <span className="text-[10px] font-black uppercase tracking-widest text-cyan-300 block mb-1">
                              Por qué tienes esta meta
                            </span>
                            <p className="text-sm text-neutral-200 leading-relaxed">
                              {pact.pillars.nutrition.nutritionWhy}
                            </p>
                          </div>
                        )}
                      </div>
                    )}

                    {activeStory.id === "sleep" && (
                      <div className="space-y-4">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-400/15 border border-indigo-400/30 text-indigo-300 text-[11px] font-black uppercase tracking-widest">
                          <Moon className="w-3.5 h-3.5" />
                          Pilar 3 · Ritmo Circadiano (±1h)
                        </span>

                        <h2 className="font-display font-black text-2xl sm:text-3xl uppercase tracking-tight text-white leading-snug">
                          {todaySleep
                            ? `Dormiste ${todaySleep.hoursSlept} horas hoy`
                            : `Meta: ${recovery.targetBedtime || "22:30"} a ${recovery.targetWakeTime || "06:00"}`}
                        </h2>

                        <div className="rounded-3xl bg-white/[0.05] border border-white/12 p-5 space-y-3">
                          <p className="text-[15px] text-neutral-100 leading-relaxed">
                            {todaySleep ? (
                              <>
                                Registraste descanso de{" "}
                                <strong>{todaySleep.bedtime}</strong> a{" "}
                                <strong>{todaySleep.wakeTime}</strong>.{" "}
                                {todaySleep.withinOneHourWindow
                                  ? "¡Cumpliste tu ventana regular de ±1 hora! Tu sistema nervioso está listo para rendir al máximo."
                                  : "Hoy hubo variación de horario; procura retomar esta noche tu hora pactada."}
                              </>
                            ) : lastSleep ? (
                              <>
                                Tu último registro fue de{" "}
                                <strong>{lastSleep.hoursSlept} h</strong> (
                                {lastSleep.bedtime} - {lastSleep.wakeTime}).
                                Registra cómo dormiste anoche con el botón de
                                abajo.
                              </>
                            ) : (
                              "Acostarte y levantarte todos los días a la misma hora (±1h) dispara tu recuperación muscular, hormona de crecimiento y claridad mental."
                            )}
                          </p>
                        </div>
                      </div>
                    )}

                    {activeStory.id === "pact90" && (
                      <div className="space-y-4">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-400/30 text-amber-300 text-[11px] font-black uppercase tracking-widest">
                          <Trophy className="w-3.5 h-3.5" />
                          Día {dayNumber} de 90 · Quedan {daysRemaining} días
                        </span>

                        <h2 className="font-display font-black text-2xl sm:text-3xl uppercase tracking-tight text-white leading-snug">
                          Tus 4 Metas de 90 Días
                        </h2>

                        <div className="space-y-2.5">
                          <div className="rounded-2xl bg-white/[0.05] border border-white/12 p-4 flex items-center justify-between gap-3">
                            <div>
                              <span className="text-[10px] font-bold uppercase text-emerald-400 block">
                                1. Meta Biométrica ({bio.title || (bio.mode === "surplus" ? "Superávit" : bio.mode === "deficit" ? "Definición" : "Recomposición")})
                              </span>
                              <p className="text-base font-black text-white mt-0.5">
                                {lastWeighIn?.weightKg ||
                                  bio.currentWeightKg ||
                                  user?.weight ||
                                  "—"}{" "}
                                kg → {bio.targetWeightKg || "Meta"} kg
                              </p>
                            </div>
                            <Check className="w-5 h-5 text-emerald-400 shrink-0" />
                          </div>

                          <div className="rounded-2xl bg-white/[0.05] border border-white/12 p-4 flex items-center justify-between gap-3">
                            <div>
                              <span className="text-[10px] font-bold uppercase text-amber-400 block">
                                2. Meta de Fuerza (Mes 3)
                              </span>
                              <p className="text-base font-black text-white mt-0.5">
                                {str.exerciseName || "Fuerza"}:{" "}
                                {str.targetWeight
                                  ? `${str.targetWeight} ${str.unit || "kg"}`
                                  : "Activa"}
                              </p>
                            </div>
                            <Check className="w-5 h-5 text-amber-400 shrink-0" />
                          </div>

                          <div className="rounded-2xl bg-white/[0.05] border border-white/12 p-4 flex items-center justify-between gap-3">
                            <div>
                              <span className="text-[10px] font-bold uppercase text-sky-400 block">
                                3. Dominio Corporal
                              </span>
                              <p className="text-base font-black text-white mt-0.5">
                                {mas.skillName || "Control Corporal"}:{" "}
                                {mas.targetMark || "En progreso"}
                              </p>
                            </div>
                            <Check className="w-5 h-5 text-sky-400 shrink-0" />
                          </div>

                          {aer.metricName && (
                            <div className="rounded-2xl bg-white/[0.05] border border-white/12 p-4 flex items-center justify-between gap-3">
                              <div>
                                <span className="text-[10px] font-bold uppercase text-purple-400 block">
                                  4. Capacidad Aeróbica
                                </span>
                                <p className="text-base font-black text-white mt-0.5">
                                  {aer.metricName}: {aer.targetMark || "Activa"}
                                </p>
                              </div>
                              <Check className="w-5 h-5 text-purple-400 shrink-0" />
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* ── BOTTOM ACTION FOOTER (ABOVE ALL NAVS VIA PORTAL + PREV/NEXT ARROWS) ── */}
                  <div className="shrink-0 px-4 pt-3.5 pb-[max(1.25rem,calc(env(safe-area-inset-bottom)+0.75rem))] border-t border-white/10 bg-[#080a10]/95 backdrop-blur-xl space-y-2.5">
                    {activeStory.id === "coach" && (
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveIndex(null);
                            window.dispatchEvent(
                              new CustomEvent("open-ai-assistant"),
                            );
                          }}
                          className="h-12 rounded-2xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs uppercase tracking-wider transition cursor-pointer active:scale-95"
                        >
                          ✨ Consultar IA
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveIndex(null);
                            router.push("/routines?reels=1");
                          }}
                          className="h-12 rounded-2xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-black text-xs uppercase tracking-wider transition cursor-pointer active:scale-95"
                        >
                          ▶ Ir a Entrenar
                        </button>
                      </div>
                    )}

                    {activeStory.id === "workout" && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveIndex(null);
                          router.push("/routines?reels=1");
                        }}
                        className="w-full h-12 rounded-2xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-black text-sm uppercase tracking-wider shadow-[0_0_25px_rgba(0,240,255,0.35)] flex items-center justify-center gap-2 transition cursor-pointer active:scale-95"
                      >
                        <Play className="w-4 h-4 fill-slate-950" />
                        <span>Iniciar Sesión en Vivo</span>
                      </button>
                    )}

                    {activeStory.id === "nutrition" && (
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={onAddWaterGlass}
                          className="h-12 rounded-2xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95"
                        >
                          <Plus className="w-4 h-4 stroke-[2.6]" />
                          <span>+250 ml Agua</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveIndex(null);
                            onOpenScanner();
                          }}
                          className="h-12 rounded-2xl bg-white text-slate-950 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95"
                        >
                          <Camera className="w-4 h-4" />
                          <span>Foto Comida</span>
                        </button>
                      </div>
                    )}

                    {activeStory.id === "sleep" &&
                      (!todaySleep && onQuickCheckSleep ? (
                        <div className="grid grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              onQuickCheckSleep();
                            }}
                            className="h-12 rounded-2xl bg-indigo-400 hover:bg-indigo-300 text-slate-950 font-display font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95"
                          >
                            <Check className="w-4 h-4 stroke-[2.8]" />
                            <span>Cumplí mi horario</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveIndex(null);
                              window.dispatchEvent(
                                new CustomEvent("open-social-create", {
                                  detail: { view: "biometrics" },
                                }),
                              );
                            }}
                            className="h-12 rounded-2xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95"
                          >
                            <Moon className="w-4 h-4 text-indigo-300" />
                            <span>Cambiar hora</span>
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveIndex(null);
                            window.dispatchEvent(
                              new CustomEvent("open-social-create", {
                                detail: { view: "biometrics" },
                              }),
                            );
                          }}
                          className="w-full h-12 rounded-2xl bg-indigo-400 hover:bg-indigo-300 text-slate-950 font-display font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer active:scale-95"
                        >
                          <Moon className="w-4 h-4" />
                          <span>
                            {todaySleep
                              ? "Editar Hora de Sueño de Hoy"
                              : "Registrar Mi Sueño de Anoche"}
                          </span>
                        </button>
                      ))}

                    {activeStory.id === "pact90" && (
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveIndex(null);
                            window.dispatchEvent(
                              new CustomEvent("open-social-create", {
                                detail: { view: "biometrics" },
                              }),
                            );
                          }}
                          className="h-12 rounded-2xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95"
                        >
                          <Scale className="w-4 h-4" />
                          <span>Pesarme Hoy</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveIndex(null);
                            router.push("/profile");
                          }}
                          className="h-12 rounded-2xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs uppercase tracking-wider transition cursor-pointer active:scale-95"
                        >
                          Ver Mi Muro
                        </button>
                      </div>
                    )}

                    {/* Clean Prev / Next Navigation Row */}
                    <div className="flex items-center justify-between pt-0.5 text-[11px] font-bold text-neutral-400">
                      <button
                        type="button"
                        disabled={activeIndex === 0}
                        onClick={goPrev}
                        className="inline-flex items-center gap-1 py-1 px-2 rounded-lg hover:text-white disabled:opacity-30 transition cursor-pointer"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span>Anterior</span>
                      </button>

                      <span className="font-mono text-[10px] text-neutral-500">
                        {activeIndex + 1} / {stories.length}
                      </span>

                      <button
                        type="button"
                        onClick={goNext}
                        className="inline-flex items-center gap-1 py-1 px-2 rounded-lg hover:text-white transition cursor-pointer"
                      >
                        <span>
                          {activeIndex + 1 < stories.length
                            ? "Siguiente"
                            : "Cerrar"}
                        </span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )
      : null;

  return (
    <>
      {/* ── INSTAGRAM-STYLE HORIZONTAL STORIES STRIP ON HOME ── */}
      <div className="w-full overflow-x-auto no-scrollbar py-1">
        <div className="flex items-center gap-3.5 sm:gap-5 min-w-max px-0.5">
          {stories.map((st, idx) => (
            <button
              key={st.id}
              type="button"
              onClick={() => openStory(idx, false)}
              className="flex flex-col items-center gap-1.5 group cursor-pointer active:scale-95 transition select-none"
            >
              <div className="relative">
                <div
                  className={cn(
                    "w-[66px] h-[66px] sm:w-[72px] sm:h-[72px] rounded-full p-[2.5px] bg-gradient-to-tr transition-transform duration-200 group-hover:scale-105",
                    st.ringGradient,
                  )}
                >
                  <div className="w-full h-full rounded-full bg-[#090b10] border-2 border-[#07080b] flex items-center justify-center relative overflow-hidden">
                    <div className="absolute inset-0 bg-white/[0.03] group-hover:bg-white/[0.07] transition" />
                    {st.icon}
                  </div>
                </div>

                <span
                  className={cn(
                    "absolute -bottom-1 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider border whitespace-nowrap shadow-md",
                    st.isCompleted
                      ? "bg-emerald-400 text-slate-950 border-emerald-300"
                      : st.hasNewPulse
                        ? "bg-cyan-400 text-slate-950 border-cyan-200 animate-pulse"
                        : "bg-[#141824] text-neutral-200 border-white/15",
                  )}
                >
                  {st.badge}
                </span>
              </div>

              <span className="text-[11px] font-bold text-neutral-200 group-hover:text-white tracking-tight mt-0.5 max-w-[74px] truncate">
                {st.label}
              </span>
            </button>
          ))}
        </div>
      </div>

      {storyPortalContent}
    </>
  );
}
