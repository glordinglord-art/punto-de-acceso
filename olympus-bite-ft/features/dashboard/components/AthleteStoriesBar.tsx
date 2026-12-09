"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  X,
  Dumbbell,
  Droplets,
  Moon,
  Trophy,
  Sparkles,
  Play,
  Plus,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Scale,
} from "lucide-react";
import type { User } from "@/shared/types/common.types";
import type { Routine } from "@/features/routines/types/routines.types";
import { cn, getLocalDateString } from "@/shared/lib/utils";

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
  onOpenScanner: () => void;
}

interface WeeklyReportRecord {
  weekNumber?: number;
  nextWeekFocus?: string;
  trainerNotes?: string;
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
      biometric?: { currentWeightKg?: number; targetWeightKg?: number };
      strength?: { exerciseName?: string; targetWeight?: number; unit?: string };
      bodyMastery?: { skillName?: string; targetMark?: string };
    };
    pillars?: {
      nutrition?: { nutritionWhy?: string };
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
  badge: string;
  ringGradient: string;
  isCompleted: boolean;
  hasNewPulse?: boolean;
  icon: React.ReactNode;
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
  onOpenScanner,
}: AthleteStoriesBarProps) {
  const router = useRouter();
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [seenIds, setSeenIds] = useState<Record<string, boolean>>({});
  const [nowMs] = useState<number>(() => Date.now());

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
  const recovery = pact?.pillars?.recovery || {};

  const weeklyReports: WeeklyReportRecord[] = Array.isArray(anamnesis.weeklyReports)
    ? anamnesis.weeklyReports
    : [];
  const latestReport =
    weeklyReports.length > 0 ? weeklyReports[weeklyReports.length - 1] : null;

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
      badge: latestReport ? `Sem ${latestReport.weekNumber}` : "Misión",
      ringGradient:
        "from-cyan-400 via-sky-400 to-emerald-400 shadow-[0_0_18px_rgba(0,240,255,0.35)]",
      isCompleted: Boolean(seenIds.coach),
      hasNewPulse: !seenIds.coach,
      icon: <Sparkles className="w-6 h-6 text-cyan-300" />,
    },
    {
      id: "workout",
      label: "Entreno",
      badge: workoutDone ? "✓ Hoy" : "▶ Hoy",
      ringGradient: workoutDone
        ? "from-emerald-400 to-teal-400"
        : "from-cyan-400 via-blue-500 to-cyan-300",
      isCompleted: workoutDone,
      icon: <Dumbbell className="w-6 h-6 text-cyan-300" />,
    },
    {
      id: "nutrition",
      label: "Agua & Macros",
      badge: `${currentLiters}L`,
      ringGradient:
        waterDone && proteinDone
          ? "from-emerald-400 to-teal-400"
          : "from-amber-400 via-orange-500 to-sky-400",
      isCompleted: waterDone && proteinDone,
      icon: <Droplets className="w-6 h-6 text-sky-300" />,
    },
    {
      id: "sleep",
      label: "Sueño ±1h",
      badge: todaySleep ? `${todaySleep.hoursSlept}h` : recovery.targetBedtime || "22:30",
      ringGradient: sleepDone
        ? "from-emerald-400 to-teal-400"
        : "from-indigo-400 via-purple-500 to-sky-400",
      isCompleted: sleepDone,
      icon: <Moon className="w-6 h-6 text-indigo-300" />,
    },
    {
      id: "pact90",
      label: `Día ${dayNumber}/90`,
      badge: `${Math.round((dayNumber / 90) * 100)}%`,
      ringGradient: "from-amber-300 via-amber-500 to-red-500",
      isCompleted: Boolean(seenIds.pact90),
      icon: <Trophy className="w-6 h-6 text-amber-300" />,
    },
  ];

  const openStory = (idx: number) => {
    const id = stories[idx]?.id;
    if (id) {
      setSeenIds((prev) => ({ ...prev, [id]: true }));
    }
    setActiveIndex(idx);
  };

  const goNext = () => {
    if (activeIndex === null) return;
    if (activeIndex + 1 < stories.length) {
      openStory(activeIndex + 1);
    } else {
      setActiveIndex(null);
    }
  };

  const goPrev = () => {
    if (activeIndex === null) return;
    if (activeIndex > 0) {
      openStory(activeIndex - 1);
    }
  };

  // Auto-advance every 8 seconds while viewing a story
  useEffect(() => {
    if (activeIndex === null) return;
    const timer = setTimeout(() => {
      goNext();
    }, 8500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex]);

  // Keyboard navigation
  useEffect(() => {
    if (activeIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setActiveIndex(null);
      if (e.key === "ArrowRight") goNext();
      if (e.key === "ArrowLeft") goPrev();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex]);

  const activeStory = activeIndex !== null ? stories[activeIndex] : null;
  const todayDay = activeRoutine?.days?.find((d) => !d.isRestDay) || activeRoutine?.days?.[0];

  return (
    <>
      {/* ── INSTAGRAM-STYLE HORIZONTAL STORIES STRIP ── */}
      <div className="w-full overflow-x-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden py-1">
        <div className="flex items-center gap-3.5 sm:gap-5 min-w-max px-0.5">
          {stories.map((st, idx) => (
            <button
              key={st.id}
              type="button"
              onClick={() => openStory(idx)}
              className="flex flex-col items-center gap-1.5 group cursor-pointer active:scale-95 transition select-none"
            >
              <div className="relative">
                {/* Glowing Outer Story Ring */}
                <div
                  className={cn(
                    "w-[66px] h-[66px] sm:w-[72px] sm:h-[72px] rounded-full p-[2.5px] bg-gradient-to-tr transition-transform duration-200 group-hover:scale-105",
                    st.ringGradient,
                  )}
                >
                  {/* Inner Matte Obsidian Circle */}
                  <div className="w-full h-full rounded-full bg-[#090b10] border-2 border-[#07080b] flex items-center justify-center relative overflow-hidden">
                    <div className="absolute inset-0 bg-white/[0.03] group-hover:bg-white/[0.07] transition" />
                    {st.icon}
                  </div>
                </div>

                {/* Bottom Micro Pill Badge (Like IG LIVE / Check badge) */}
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

      {/* ── FULL-SCREEN INSTAGRAM STORY MODAL VIEWER ── */}
      <AnimatePresence>
        {activeStory && activeIndex !== null && (
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-[90] bg-black/95 backdrop-blur-2xl flex items-center justify-center p-0 sm:p-4 select-none"
          >
            <div className="relative w-full h-[100dvh] sm:h-[88dvh] max-w-md sm:rounded-[34px] overflow-hidden bg-gradient-to-b from-[#101522] via-[#090b10] to-[#06070a] border-0 sm:border border-white/15 shadow-[0_30px_90px_rgba(0,0,0,0.95)] flex flex-col justify-between">
              {/* Top Segmented Progress Bars */}
              <div className="relative z-30 px-3.5 pt-3.5 space-y-3">
                <div className="grid grid-flow-col auto-cols-fr gap-1.5">
                  {stories.map((s, idx) => (
                    <div
                      key={s.id}
                      className="h-1 rounded-full bg-white/20 overflow-hidden"
                    >
                      {idx < activeIndex && (
                        <div className="h-full w-full bg-white rounded-full" />
                      )}
                      {idx === activeIndex && (
                        <motion.div
                          key={`bar-${activeStory.id}`}
                          initial={{ width: "0%" }}
                          animate={{ width: "100%" }}
                          transition={{ duration: 8.5, ease: "linear" }}
                          className="h-full bg-cyan-400 rounded-full"
                        />
                      )}
                    </div>
                  ))}
                </div>

                {/* Story Header (Author Avatar + Title + Close) */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={cn(
                        "w-9 h-9 rounded-full p-[1.5px] bg-gradient-to-tr",
                        activeStory.ringGradient,
                      )}
                    >
                      <div className="w-full h-full rounded-full bg-[#090b10] flex items-center justify-center scale-95">
                        {activeStory.icon}
                      </div>
                    </div>
                    <div>
                      <p className="text-xs font-black uppercase tracking-wider text-white leading-none">
                        {activeStory.label}
                      </p>
                      <p className="text-[10px] text-neutral-400 mt-0.5">
                        Vital Fit Labs · Día {dayNumber} de 90
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveIndex(null)}
                    className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition cursor-pointer active:scale-95"
                    aria-label="Cerrar historia"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Left / Right Invisible Tap Zones (like Instagram Stories) */}
              <button
                type="button"
                aria-label="Historia anterior"
                onClick={goPrev}
                className="absolute inset-y-20 left-0 w-1/4 z-20 cursor-pointer focus:outline-none"
              />
              <button
                type="button"
                aria-label="Siguiente historia"
                onClick={goNext}
                className="absolute inset-y-20 right-0 w-1/4 z-20 cursor-pointer focus:outline-none"
              />

              {/* Desktop Arrow Pills */}
              {activeIndex > 0 && (
                <button
                  type="button"
                  onClick={goPrev}
                  className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-30 w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 items-center justify-center text-white cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              )}
              {activeIndex + 1 < stories.length && (
                <button
                  type="button"
                  onClick={goNext}
                  className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-30 w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 items-center justify-center text-white cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}

              {/* Center Story Content */}
              <div className="relative z-30 px-6 my-auto space-y-5">
                {activeStory.id === "coach" && (
                  <div className="space-y-4">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-cyan-400/15 border border-cyan-400/30 text-cyan-300 text-[11px] font-black uppercase tracking-widest">
                      <Sparkles className="w-3.5 h-3.5" />
                      {latestReport
                        ? `Carta del Coach · Semana ${latestReport.weekNumber}`
                        : "Misión Activa · Bloque 90 Días"}
                    </span>

                    <h2 className="font-display font-black text-3xl uppercase tracking-tight text-white leading-tight">
                      {latestReport
                        ? latestReport.nextWeekFocus || "Foco en Consistencia y Sobrecarga"
                        : `¡Vamos con todo, ${user?.name?.split(" ")[0] || "Atleta"}!`}
                    </h2>

                    <div className="rounded-3xl bg-white/[0.05] border border-white/10 p-4 space-y-3">
                      <p className="text-sm text-neutral-200 leading-relaxed">
                        {latestReport?.trainerNotes ||
                          pact?.pillars?.nutrition?.nutritionWhy ||
                          "Cada serie efectiva, cada litro de agua y dormir a tu misma hora construyen el físico y el rendimiento que pactamos para tus 90 días."}
                      </p>

                      {latestReport && (
                        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/10 text-center">
                          <div className="p-2 rounded-xl bg-black/30">
                            <span className="block text-[9px] uppercase text-neutral-400 font-bold">
                              Entreno
                            </span>
                            <span className="text-sm font-black text-emerald-400 font-mono">
                              {latestReport.trainingScore ?? 95}%
                            </span>
                          </div>
                          <div className="p-2 rounded-xl bg-black/30">
                            <span className="block text-[9px] uppercase text-neutral-400 font-bold">
                              Nutrición
                            </span>
                            <span className="text-sm font-black text-cyan-300 font-mono">
                              {latestReport.nutritionScore ?? 90}%
                            </span>
                          </div>
                          <div className="p-2 rounded-xl bg-black/30">
                            <span className="block text-[9px] uppercase text-neutral-400 font-bold">
                              Sueño
                            </span>
                            <span className="text-sm font-black text-indigo-300 font-mono">
                              {latestReport.recoveryScore ?? 90}%
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {activeStory.id === "workout" && (
                  <div className="space-y-4">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-400/15 border border-emerald-400/30 text-emerald-300 text-[11px] font-black uppercase tracking-widest">
                      <Dumbbell className="w-3.5 h-3.5" />
                      Pilar 1 · Entrenamiento
                    </span>

                    <h2 className="font-display font-black text-3xl uppercase tracking-tight text-white leading-tight">
                      {todayDay?.focusArea || activeRoutine?.name || "Tu Sesión de Hoy"}
                    </h2>

                    <div className="rounded-3xl bg-white/[0.05] border border-white/10 p-4 space-y-2.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-neutral-400 font-bold uppercase">
                          Series hechas hoy
                        </span>
                        <span className="font-mono font-black text-cyan-300 text-base">
                          {completedSetsToday} series
                        </span>
                      </div>
                      {todayDay?.exercises?.slice(0, 4).map((ex, i) => (
                        <div
                          key={ex.id || i}
                          className="flex items-center justify-between py-1.5 border-t border-white/[0.06] text-xs"
                        >
                          <span className="text-white font-semibold truncate pr-2">
                            {i + 1}. {ex.name}
                          </span>
                          <span className="font-mono text-neutral-400 shrink-0">
                            {ex.sets}×{ex.reps}
                          </span>
                        </div>
                      ))}
                      {plannedSetsWeek > 0 && (
                        <p className="text-[11px] text-neutral-400 pt-1">
                          Meta semanal planificada: {plannedSetsWeek} series efectivas.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {activeStory.id === "nutrition" && (
                  <div className="space-y-4">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-400/15 border border-sky-400/30 text-sky-300 text-[11px] font-black uppercase tracking-widest">
                      <Droplets className="w-3.5 h-3.5" />
                      Pilar 2 · Agua & Energía
                    </span>

                    <h2 className="font-display font-black text-3xl uppercase tracking-tight text-white leading-tight">
                      {currentLiters} L de {targetWaterLiters} L Hoy
                    </h2>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-2xl bg-white/[0.05] border border-white/10 p-3.5">
                        <span className="text-[10px] font-bold uppercase text-neutral-400 block">
                          Calorías Hoy
                        </span>
                        <p className="text-xl font-black font-mono text-white mt-1 tabular-nums">
                          {consumedCalories}
                          <span className="text-xs text-neutral-400 font-normal">
                            {" "}/ {targetCalories}
                          </span>
                        </p>
                      </div>
                      <div className="rounded-2xl bg-white/[0.05] border border-white/10 p-3.5">
                        <span className="text-[10px] font-bold uppercase text-amber-300 block">
                          Proteína Hoy
                        </span>
                        <p className="text-xl font-black font-mono text-amber-300 mt-1 tabular-nums">
                          {Math.round(consumedProtein)}g
                          <span className="text-xs text-neutral-400 font-normal">
                            {" "}/ {targetProtein}g
                          </span>
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {activeStory.id === "sleep" && (
                  <div className="space-y-4">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-400/15 border border-indigo-400/30 text-indigo-300 text-[11px] font-black uppercase tracking-widest">
                      <Moon className="w-3.5 h-3.5" />
                      Pilar 3 · Ritmo Circadiano (±1h)
                    </span>

                    <h2 className="font-display font-black text-3xl uppercase tracking-tight text-white leading-tight">
                      {todaySleep
                        ? `Dormiste ${todaySleep.hoursSlept} horas`
                        : `Horario Pactado: ${recovery.targetBedtime || "22:30"} a ${recovery.targetWakeTime || "06:00"}`}
                    </h2>

                    <div className="rounded-3xl bg-white/[0.05] border border-white/10 p-4 space-y-2">
                      <p className="text-sm text-neutral-200 leading-relaxed">
                        {todaySleep ? (
                          <>
                            Registraste descanso de{" "}
                            <strong>{todaySleep.bedtime}</strong> a{" "}
                            <strong>{todaySleep.wakeTime}</strong>.{" "}
                            {todaySleep.withinOneHourWindow
                              ? "¡Cumpliste tu ventana regular de ±1 hora! Tu sistema nervioso está listo para rendir."
                              : "Hoy hubo variación de horario; intenta volver esta noche a tu hora pactada."}
                          </>
                        ) : lastSleep ? (
                          <>
                            Tu último registro fue de{" "}
                            <strong>{lastSleep.hoursSlept} h</strong> (
                            {lastSleep.bedtime} - {lastSleep.wakeTime}). Registra
                            cómo dormiste anoche en 1 toque.
                          </>
                        ) : (
                          "Acostarte y levantarte a la misma hora (±1h) acelera tu ganancia muscular y oxidación de grasa."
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

                    <h2 className="font-display font-black text-3xl uppercase tracking-tight text-white leading-tight">
                      Tus 4 Metas de 90 Días
                    </h2>

                    <div className="grid grid-cols-1 gap-2.5">
                      <div className="rounded-2xl bg-white/[0.05] border border-white/10 p-3 flex items-center justify-between">
                        <div>
                          <span className="text-[10px] font-bold uppercase text-emerald-400 block">
                            1. Físico & Peso en Ayunas
                          </span>
                          <p className="text-sm font-black text-white">
                            {lastWeighIn?.weightKg || bio.currentWeightKg || user?.weight || "—"} kg →{" "}
                            {bio.targetWeightKg || "Meta"} kg
                          </p>
                        </div>
                        <Check className="w-4 h-4 text-emerald-400" />
                      </div>

                      <div className="rounded-2xl bg-white/[0.05] border border-white/10 p-3 flex items-center justify-between">
                        <div>
                          <span className="text-[10px] font-bold uppercase text-amber-400 block">
                            2. Fuerza Mes 3
                          </span>
                          <p className="text-sm font-black text-white">
                            {str.exerciseName || "Fuerza"}:{" "}
                            {str.targetWeight ? `${str.targetWeight} ${str.unit || "kg"}` : "Activa"}
                          </p>
                        </div>
                        <Check className="w-4 h-4 text-amber-400" />
                      </div>

                      <div className="rounded-2xl bg-white/[0.05] border border-white/10 p-3 flex items-center justify-between">
                        <div>
                          <span className="text-[10px] font-bold uppercase text-sky-400 block">
                            3. Dominio Corporal
                          </span>
                          <p className="text-sm font-black text-white">
                            {mas.skillName || "Calistenia / Control"}:{" "}
                            {mas.targetMark || "En progreso"}
                          </p>
                        </div>
                        <Check className="w-4 h-4 text-sky-400" />
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Bottom Story Interactive Action Bar */}
              <div className="relative z-30 p-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] border-t border-white/10 bg-black/40 backdrop-blur-md">
                {activeStory.id === "coach" && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveIndex(null);
                        window.dispatchEvent(new CustomEvent("open-ai-assistant"));
                      }}
                      className="py-3.5 rounded-2xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs uppercase tracking-wider transition cursor-pointer active:scale-95"
                    >
                      ✨ Consultar IA
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveIndex(null);
                        router.push("/routines?reels=1");
                      }}
                      className="py-3.5 rounded-2xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-black text-xs uppercase tracking-wider transition cursor-pointer active:scale-95"
                    >
                      🎬 Ir a Entrenar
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
                    className="w-full py-4 rounded-2xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-black text-sm uppercase tracking-wider shadow-[0_0_25px_rgba(0,240,255,0.4)] flex items-center justify-center gap-2 transition cursor-pointer active:scale-95"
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
                      className="py-3.5 rounded-2xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95"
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
                      className="py-3.5 rounded-2xl bg-white text-slate-950 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95"
                    >
                      <Camera className="w-4 h-4" />
                      <span>Foto Comida</span>
                    </button>
                  </div>
                )}

                {activeStory.id === "sleep" && (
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
                    className="w-full py-4 rounded-2xl bg-indigo-400 hover:bg-indigo-300 text-slate-950 font-display font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer active:scale-95"
                  >
                    <Moon className="w-4 h-4" />
                    <span>Registrar Mi Sueño de Anoche</span>
                  </button>
                )}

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
                      className="py-3.5 rounded-2xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95"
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
                      className="py-3.5 rounded-2xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs uppercase tracking-wider transition cursor-pointer active:scale-95"
                    >
                      Ver Mi Muro
                    </button>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
