"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  BookOpen,
  Sparkles,
  Trophy,
  Flame,
  Plus,
  Minus,
  Check,
  Share2,
  ChevronUp,
  ChevronDown,
  Dumbbell,
  Timer,
  X,
  List,
} from "lucide-react";
import { toast } from "react-hot-toast";
import { cn } from "@/shared/lib/utils";
import { hapticTap, hapticSuccess } from "@/shared/lib/haptics";
import { usePersistentRestTimer } from "../hooks/usePersistentRestTimer";
import { MUSCLE_GROUPS } from "@/shared/lib/constants";
import { calcCalories } from "./CaloriesBurnedTracker";
import { ExerciseInfoModal } from "./ExerciseInfoModal";
import {
  exerciseDictionaryService,
  type ExerciseDict,
} from "../services/exercise-dictionary.service";
import { findPreciseDictEntry } from "../utils/exercise-matching";
import {
  analyzeExerciseProgression,
  type ExerciseAutoregulationInsight,
} from "../utils/vital-fit-labs-engine";
import type {
  Exercise,
  Routine,
  RoutineDay,
  SetLogData,
  WorkoutLog,
} from "../types/routines.types";

interface WorkoutReelsViewProps {
  routine: Routine;
  initialDay?: RoutineDay | null;
  weekNumber: number;
  logs: WorkoutLog[];
  savingKey: string | null;
  userWeightKg: number;
  userName?: string;
  weightUnit: "kg" | "lbs";
  onWeightUnitChange: (unit: "kg" | "lbs") => void;
  onExitToList: () => void;
  onSaveSet: (
    exercise: Exercise,
    setNumber: number,
    weight: number | null,
    reps: number | null,
    rir?: number | null,
  ) => Promise<void>;
}

function cleanCoachNotes(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let s = raw.trim();
  if (s.startsWith("[") && s.endsWith("]")) {
    try {
      const parsed = JSON.parse(s);
      if (Array.isArray(parsed) && parsed.length > 0) {
        s = String(parsed[0]);
      }
    } catch {
      s = s.slice(1, -1);
    }
  }
  return s.replace(/^["']|["']$/g, "").trim() || null;
}

function parseFirstRepTarget(repsStr: string | null | undefined): number {
  const nums = (repsStr || "10").match(/\d+/g)?.map(Number) || [10];
  return nums[0] || 10;
}

interface ReelExerciseSlideProps {
  exercise: Exercise;
  index: number;
  totalExercises: number;
  loggedSets: SetLogData[];
  insight: ExerciseAutoregulationInsight;
  dictEntry: ExerciseDict | null;
  weightUnit: "kg" | "lbs";
  savingKey: string | null;
  onToggleUnit: () => void;
  onOpenGuide: (entry: ExerciseDict) => void;
  onOpenShareCard: (exerciseName: string, bestText: string) => void;
  onCompleteSet: (
    exercise: Exercise,
    setNumber: number,
    weightKg: number | null,
    reps: number,
    rir: number,
  ) => Promise<void>;
  onScrollDelta: (delta: number) => void;
}

function ReelExerciseSlide({
  exercise,
  index,
  totalExercises,
  loggedSets,
  insight,
  dictEntry,
  weightUnit,
  savingKey,
  onToggleUnit,
  onOpenGuide,
  onOpenShareCard,
  onCompleteSet,
  onScrollDelta,
}: ReelExerciseSlideProps) {
  const firstPendingIdx = useMemo(() => {
    for (let i = 0; i < exercise.sets; i += 1) {
      if (!loggedSets.some((s) => s.set === i + 1 && s.completed)) return i;
    }
    return Math.max(0, exercise.sets - 1);
  }, [exercise.sets, loggedSets]);

  const [selectedSetIdx, setSelectedSetIdx] = useState<number>(firstPendingIdx);
  const [showCoachTip, setShowCoachTip] = useState(false);
  const [fastDict, setFastDict] = useState<ExerciseDict | null>(null);
  const [mediaError, setMediaError] = useState(false);

  // Sync active set pill when loggedSets advances
  useEffect(() => {
    setSelectedSetIdx(firstPendingIdx);
  }, [firstPendingIdx]);

  // Fast on-demand GIF lookup if dictionary entry not yet loaded
  useEffect(() => {
    if (dictEntry?.gifUrl || dictEntry?.imageUrl) return;
    let cancelled = false;
    exerciseDictionaryService
      .search({ q: exercise.name, limit: 2 })
      .then((res) => {
        if (cancelled || !res.data?.length) return;
        setFastDict(res.data[0]);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [exercise.name, dictEntry]);

  const resolvedDict = dictEntry ?? fastDict;
  const mediaUrl = !mediaError
    ? resolvedDict?.gifUrl ||
      resolvedDict?.imageUrl ||
      exercise.gifUrl ||
      null
    : resolvedDict?.imageUrl || null;

  // Hydrate Weight & Reps for the selected set
  const existingSet = loggedSets.find((s) => s.set === selectedSetIdx + 1);
  const baseKg = useMemo(() => {
    if (existingSet?.weight != null) return Number(existingSet.weight);
    if (insight.recommendedWeightKg != null && insight.recommendedWeightKg > 0) {
      return Number(insight.recommendedWeightKg);
    }
    return Number(exercise.targetWeight || 0);
  }, [existingSet, insight.recommendedWeightKg, exercise.targetWeight]);

  const toDisplayWeight = useCallback(
    (kg: number) =>
      weightUnit === "lbs"
        ? Math.round(kg * 2.20462 * 2) / 2
        : Math.round(kg * 4) / 4,
    [weightUnit],
  );

  const [weightDisplay, setWeightDisplay] = useState<number>(() =>
    toDisplayWeight(baseKg),
  );
  const [repsInput, setRepsInput] = useState<number>(() =>
    existingSet?.reps != null
      ? Number(existingSet.reps)
      : insight.recommendedReps || parseFirstRepTarget(exercise.reps),
  );
  const [effortRir, setEffortRir] = useState<number>(() =>
    typeof existingSet?.rir === "number" ? existingSet.rir : 1,
  );

  useEffect(() => {
    setWeightDisplay(toDisplayWeight(baseKg));
    setRepsInput(
      existingSet?.reps != null
        ? Number(existingSet.reps)
        : insight.recommendedReps || parseFirstRepTarget(exercise.reps),
    );
    setEffortRir(typeof existingSet?.rir === "number" ? existingSet.rir : 1);
  }, [selectedSetIdx, baseKg, existingSet, insight.recommendedReps, exercise.reps, toDisplayWeight]);

  const completedCount = loggedSets.filter((s) => s.completed).length;
  const allSetsDone = completedCount >= exercise.sets;
  const isSavingThisSet = savingKey === `${exercise.id}-${selectedSetIdx + 1}`;
  const weightStep = weightUnit === "lbs" ? 5 : 2.5;

  const muscleInfo =
    MUSCLE_GROUPS[exercise.muscleGroup as keyof typeof MUSCLE_GROUPS];
  const coachNote = cleanCoachNotes(exercise.observations);
  const [rewardPop, setRewardPop] = useState<{ id: number; text: string } | null>(
    null,
  );
  const rewardTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (rewardTimeoutRef.current) clearTimeout(rewardTimeoutRef.current);
    };
  }, []);

  const handleFireComplete = async () => {
    if (isSavingThisSet) return;
    const setNum = selectedSetIdx + 1;
    const setVol = Math.round(weightDisplay * repsInput);
    const popLabel =
      setVol > 0
        ? `+${setVol.toLocaleString("es")} ${weightUnit} sumados · ¡Serie ${setNum} lista! ⚡`
        : `+${repsInput} reps · ¡Serie ${setNum} lista! ⚡`;
    setRewardPop({ id: Date.now(), text: popLabel });
    if (rewardTimeoutRef.current) clearTimeout(rewardTimeoutRef.current);
    rewardTimeoutRef.current = setTimeout(() => setRewardPop(null), 1750);

    const weightKg =
      weightDisplay > 0
        ? weightUnit === "lbs"
          ? Number((weightDisplay / 2.20462).toFixed(2))
          : weightDisplay
        : null;
    await onCompleteSet(exercise, setNum, weightKg, repsInput, effortRir);
  };

  return (
    <section className="relative h-[100dvh] w-full snap-start snap-always shrink-0 overflow-hidden bg-[#06080d] flex flex-col justify-between select-none">
      {/* ── 1. FULL-BLEED REELS VISUAL BACKDROP ── */}
      <div className="absolute inset-0 pointer-events-none flex items-center justify-center overflow-hidden">
        {/* Ambient Radial Glow */}
        <div
          className={cn(
            "absolute w-[420px] h-[420px] rounded-full blur-[110px] opacity-25 -translate-y-16",
            allSetsDone ? "bg-emerald-400" : "bg-cyan-400",
          )}
        />

        {/* Giant Watermark Number */}
        <span className="absolute top-20 left-5 font-display font-black text-[110px] leading-none text-white/[0.03] select-none">
          {String(index + 1).padStart(2, "0")}
        </span>

        {/* Center Visual / 3D / GIF Frame */}
        <div className="relative -translate-y-16 sm:-translate-y-14 w-[76vw] max-w-[330px] aspect-square rounded-[36px] border border-white/12 bg-[#0f131d]/90 shadow-[0_30px_90px_rgba(0,0,0,0.85)] overflow-hidden flex items-center justify-center">
          {mediaUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={mediaUrl}
              alt={exercise.name}
              onError={() => setMediaError(true)}
              className="w-full h-full object-contain p-3 bg-white/[0.97] rounded-[30px]"
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 p-6 text-center">
              <div className="w-20 h-20 rounded-3xl bg-cyan-400/15 border border-cyan-400/35 flex items-center justify-center text-cyan-300 shadow-[0_0_30px_rgba(0,240,255,0.25)]">
                <Dumbbell className="w-10 h-10" />
              </div>
              <span className="text-xs font-mono font-bold uppercase tracking-widest text-cyan-300">
                {muscleInfo?.label || exercise.muscleGroup}
              </span>
              <p className="text-[11px] text-neutral-400 max-w-[200px]">
                Ejecución controlada · {exercise.sets} series × {exercise.reps}
              </p>
            </div>
          )}

          {/* Top-left Exercise Counter Pill on Visual */}
          <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/75 backdrop-blur-md border border-white/15 text-[10px] font-mono font-black text-white">
            EJERCICIO {index + 1}/{totalExercises}
          </div>

          {allSetsDone && (
            <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-emerald-400 text-slate-950 text-[10px] font-black uppercase tracking-wider shadow-lg">
              ✓ Completado
            </div>
          )}
        </div>

        {/* Top & Bottom Cinema Vignette Gradients */}
        <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-[#06080d] via-[#06080d]/70 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-[52%] bg-gradient-to-t from-[#06080d] via-[#06080d]/95 to-transparent" />
      </div>

      {/* ── 2. TIKTOK RIGHT-SIDE FLOATING ACTION RAIL ── */}
      <div className="absolute right-3 sm:right-5 bottom-[316px] z-30 flex flex-col items-center gap-3.5">
        {/* Series Completion Ring */}
        <div className="flex flex-col items-center gap-1">
          <div
            className={cn(
              "w-12 h-12 rounded-full border-2 flex items-center justify-center font-mono font-black text-xs shadow-lg backdrop-blur-xl",
              allSetsDone
                ? "bg-emerald-400 text-slate-950 border-emerald-200 shadow-emerald-400/30"
                : "bg-black/65 text-cyan-300 border-cyan-400/60",
            )}
          >
            {completedCount}/{exercise.sets}
          </div>
          <span className="text-[9px] font-black uppercase tracking-wider text-neutral-300">
            Series
          </span>
        </div>

        {/* Coach & IA Tip Button */}
        <button
          type="button"
          onClick={() => setShowCoachTip((v) => !v)}
          className="flex flex-col items-center gap-1 group cursor-pointer active:scale-90 transition"
        >
          <div
            className={cn(
              "w-11 h-11 rounded-full border flex items-center justify-center backdrop-blur-xl transition",
              showCoachTip
                ? "bg-cyan-400 text-slate-950 border-cyan-300"
                : "bg-black/65 border-white/15 text-cyan-300 group-hover:bg-white/15",
            )}
          >
            <Sparkles className="w-5 h-5" />
          </div>
          <span className="text-[9px] font-bold uppercase tracking-wider text-neutral-300">
            Coach
          </span>
        </button>

        {/* Biomechanical Guide Button — always available */}
        <button
          type="button"
          onClick={() =>
            onOpenGuide(
              resolvedDict
                ? { ...resolvedDict, name: exercise.name }
                : {
                    id: exercise.id,
                    name: exercise.name,
                    muscleGroup: exercise.muscleGroup,
                    equipment: null,
                    target: null,
                    secondaryMuscles: [],
                    gifUrl: exercise.gifUrl ?? null,
                    imageUrl: exercise.imageUrl ?? null,
                    instructionsEs: exercise.instructionsEs ?? null,
                    instructionStepsEs: undefined,
                    attribution: null,
                    createdAt: "",
                  },
            )
          }
          className="flex flex-col items-center gap-1 group cursor-pointer active:scale-90 transition"
        >
          <div className="w-11 h-11 rounded-full bg-black/65 hover:bg-white/15 border border-white/15 flex items-center justify-center text-white backdrop-blur-xl transition">
            <BookOpen className="w-4 h-4" />
          </div>
          <span className="text-[9px] font-bold uppercase tracking-wider text-neutral-300">
            Técnica
          </span>
        </button>

        {/* Quick Unit Switcher (kg / lbs) */}
        <button
          type="button"
          onClick={onToggleUnit}
          className="flex flex-col items-center gap-1 cursor-pointer active:scale-90 transition"
        >
          <div className="w-11 h-11 rounded-full bg-black/65 hover:bg-white/15 border border-white/15 flex items-center justify-center font-mono font-black text-[11px] uppercase text-amber-300 backdrop-blur-xl">
            {weightUnit}
          </div>
          <span className="text-[9px] font-bold uppercase tracking-wider text-neutral-300">
            Unidad
          </span>
        </button>

        {/* Share Story PR Button */}
        <button
          type="button"
          onClick={() =>
            onOpenShareCard(
              exercise.name,
              `${weightDisplay > 0 ? `${weightDisplay} ${weightUnit}` : "Peso Corporal"} × ${repsInput} reps`,
            )
          }
          className="flex flex-col items-center gap-1 cursor-pointer active:scale-90 transition"
        >
          <div className="w-11 h-11 rounded-full bg-black/65 hover:bg-white/15 border border-white/15 flex items-center justify-center text-white backdrop-blur-xl">
            <Share2 className="w-4 h-4" />
          </div>
          <span className="text-[9px] font-bold uppercase tracking-wider text-neutral-300">
            Story
          </span>
        </button>

        {/* Quick Up/Down Navigation Arrows for Desktop / 1-Tap */}
        <div className="hidden sm:flex flex-col gap-1 pt-1">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => onScrollDelta(-1)}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-25 flex items-center justify-center text-white cursor-pointer"
          >
            <ChevronUp className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={index + 1 >= totalExercises}
            onClick={() => onScrollDelta(1)}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-25 flex items-center justify-center text-white cursor-pointer"
          >
            <ChevronDown className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* ── COACH / AI FLOATING GLASS POPOVER ── */}
      <AnimatePresence>
        {showCoachTip && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="absolute inset-x-4 top-24 z-40 max-w-md mx-auto rounded-3xl border border-cyan-400/35 bg-[#0c111c]/95 backdrop-blur-2xl p-4 shadow-2xl space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-widest text-cyan-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Indicaciones del Coach & Autorregulación
              </span>
              <button
                type="button"
                onClick={() => setShowCoachTip(false)}
                className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center text-neutral-300 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {coachNote && (
              <p className="text-xs font-semibold text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-xl p-2.5">
                📌 Nota del Coach: {coachNote}
              </p>
            )}
            <p className="text-xs text-white font-semibold">
              {insight.missionText}
            </p>
            <p className="text-[11px] text-neutral-400 leading-relaxed">
              {insight.whyText}
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Spacer for Sticky Header */}
      <div className="h-20 shrink-0" />

      {/* ── 3. BOTTOM 1-THUMB CONTROL DECK ── */}
      <div className="relative z-20 w-full max-w-md mx-auto px-4 pb-[max(1.1rem,calc(env(safe-area-inset-bottom)+0.75rem))] space-y-3">
        {/* Title + Muscle + Autoregulation Mission Pill */}
        <div className="pr-14 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/15 text-[10px] font-black uppercase tracking-wider text-cyan-300">
              {muscleInfo?.label || exercise.muscleGroup}
            </span>
            <span className="text-[11px] font-mono text-neutral-300">
              {exercise.sets} × {exercise.reps} · ⏱️ {exercise.restSeconds}s
            </span>
          </div>

          <h2 className="font-display font-black text-2xl sm:text-3xl uppercase tracking-tight text-white leading-none line-clamp-2">
            {exercise.name}
          </h2>

          {coachNote ? (
            <p className="text-xs text-amber-300/95 font-medium truncate">
              🎯 {coachNote}
            </p>
          ) : (
            <p className="text-xs text-neutral-400 truncate">
              ⚡ {insight.missionText}
            </p>
          )}
        </div>

        {/* Set Pills Strip (S1, S2, S3, S4...) */}
        <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
          {Array.from({ length: exercise.sets }).map((_, sIdx) => {
            const log = loggedSets.find((s) => s.set === sIdx + 1);
            const isDone = Boolean(log?.completed);
            const isSelected = sIdx === selectedSetIdx;
            const logW =
              log?.weight != null
                ? toDisplayWeight(Number(log.weight))
                : null;

            return (
              <button
                key={sIdx}
                type="button"
                onClick={() => {
                  hapticTap();
                  setSelectedSetIdx(sIdx);
                }}
                className={cn(
                  "flex-1 min-w-[68px] py-2 px-2.5 rounded-2xl border text-center transition-all cursor-pointer active:scale-95",
                  isSelected
                    ? "bg-white text-slate-950 border-white font-black shadow-[0_0_18px_rgba(255,255,255,0.3)]"
                    : isDone
                      ? "bg-emerald-500/18 border-emerald-400/40 text-emerald-300 font-bold"
                      : "bg-white/[0.05] border-white/10 text-neutral-400",
                )}
              >
                <span className="block text-[10px] uppercase tracking-wider leading-none">
                  {isDone ? "✓ " : ""}S{sIdx + 1}
                  {isDone && typeof log?.rir === "number"
                    ? log.rir >= 3
                      ? " · 🟢"
                      : log.rir <= 0
                        ? " · 🔴"
                        : " · 🟡"
                    : ""}
                </span>
                <span className="block text-[11px] font-mono mt-0.5 tabular-nums truncate">
                  {isDone
                    ? `${logW ? `${logW}` : "Corp"}×${log?.reps ?? repsInput}`
                    : "Lista"}
                </span>
              </button>
            );
          })}
        </div>

        {/* Ergonomic 1-Thumb Weight & Reps Steppers */}
        <div className="grid grid-cols-2 gap-2.5">
          {/* Weight Stepper */}
          <div className="rounded-2xl bg-[#111520]/95 border border-white/12 p-2 flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                hapticTap();
                setWeightDisplay((w) => Math.max(0, Number((w - weightStep).toFixed(2))));
              }}
              className="w-10 h-10 rounded-xl bg-white/[0.07] hover:bg-white/15 flex items-center justify-center text-white active:scale-90 transition cursor-pointer shrink-0"
              aria-label="Bajar peso"
            >
              <Minus className="w-4 h-4" />
            </button>

            <div className="text-center min-w-0 px-1">
              <input
                type="number"
                step="0.5"
                inputMode="decimal"
                value={weightDisplay}
                onChange={(e) =>
                  setWeightDisplay(Math.max(0, parseFloat(e.target.value) || 0))
                }
                className="w-full bg-transparent text-center font-mono font-black text-lg text-white focus:outline-none tabular-nums"
              />
              <span className="block text-[9px] font-bold uppercase tracking-widest text-neutral-400 -mt-0.5">
                Peso ({weightUnit})
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                hapticTap();
                setWeightDisplay((w) => Number((w + weightStep).toFixed(2)));
              }}
              className="w-10 h-10 rounded-xl bg-white/[0.07] hover:bg-white/15 flex items-center justify-center text-white active:scale-90 transition cursor-pointer shrink-0"
              aria-label="Subir peso"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          {/* Reps Stepper */}
          <div className="rounded-2xl bg-[#111520]/95 border border-white/12 p-2 flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                hapticTap();
                setRepsInput((r) => Math.max(1, r - 1));
              }}
              className="w-10 h-10 rounded-xl bg-white/[0.07] hover:bg-white/15 flex items-center justify-center text-white active:scale-90 transition cursor-pointer shrink-0"
              aria-label="Menos repeticiones"
            >
              <Minus className="w-4 h-4" />
            </button>

            <div className="text-center min-w-0 px-1">
              <input
                type="number"
                inputMode="numeric"
                value={repsInput}
                onChange={(e) =>
                  setRepsInput(Math.max(1, parseInt(e.target.value, 10) || 1))
                }
                className="w-full bg-transparent text-center font-mono font-black text-lg text-white focus:outline-none tabular-nums"
              />
              <span className="block text-[9px] font-bold uppercase tracking-widest text-neutral-400 -mt-0.5">
                Reps
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                hapticTap();
                setRepsInput((r) => r + 1);
              }}
              className="w-10 h-10 rounded-xl bg-white/[0.07] hover:bg-white/15 flex items-center justify-center text-white active:scale-90 transition cursor-pointer shrink-0"
              aria-label="Más repeticiones"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 1-Tap Effort Sensor (Plain Athlete Spanish, 0 Extra Taps Needed) */}
        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              {
                rirVal: 3,
                dot: "🟢",
                label: "Liviana",
                sub: "Podía 3+ más",
                activeCls:
                  "bg-emerald-400/20 border-emerald-400/60 text-emerald-200 shadow-[0_0_14px_rgba(52,211,153,0.2)]",
              },
              {
                rirVal: 1,
                dot: "🟡",
                label: "Exigente",
                sub: "1-2 más",
                activeCls:
                  "bg-amber-400/20 border-amber-400/60 text-amber-200 shadow-[0_0_14px_rgba(251,191,36,0.2)]",
              },
              {
                rirVal: 0,
                dot: "🔴",
                label: "Al límite",
                sub: "0 más",
                activeCls:
                  "bg-rose-500/22 border-rose-400/65 text-rose-200 shadow-[0_0_14px_rgba(244,63,94,0.22)]",
              },
            ] as const
          ).map((opt) => {
            const selected =
              opt.rirVal === 3
                ? effortRir >= 3
                : opt.rirVal === 0
                  ? effortRir <= 0
                  : effortRir === 1 || effortRir === 2;
            return (
              <button
                key={opt.label}
                type="button"
                onClick={() => {
                  hapticTap();
                  setEffortRir(opt.rirVal);
                }}
                className={cn(
                  "rounded-xl border px-2 py-1.5 flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer",
                  selected
                    ? opt.activeCls
                    : "bg-[#111520]/85 border-white/10 text-neutral-400 hover:text-white",
                )}
              >
                <span className="text-xs leading-none">{opt.dot}</span>
                <span className="text-left leading-tight">
                  <span className="block text-[11px] font-black tracking-tight">
                    {opt.label}
                  </span>
                  <span className="block text-[9px] font-medium opacity-75">
                    {opt.sub}
                  </span>
                </span>
              </button>
            );
          })}
        </div>

        {/* Instant Micro-Reward Pop + Giant 1-Thumb Primary Completion CTA */}
        <div className="relative">
          <AnimatePresence>
            {rewardPop && (
              <motion.div
                key={rewardPop.id}
                initial={{ opacity: 0, y: 10, scale: 0.92 }}
                animate={{ opacity: 1, y: -8, scale: 1 }}
                exit={{ opacity: 0, y: -22, scale: 0.95 }}
                transition={{ duration: 0.22 }}
                className="pointer-events-none absolute -top-10 inset-x-0 flex justify-center z-30"
              >
                <span className="px-3.5 py-1.5 rounded-full bg-emerald-400 text-slate-950 font-mono font-black text-xs shadow-[0_8px_24px_rgba(52,211,153,0.45)]">
                  {rewardPop.text}
                </span>
              </motion.div>
            )}
          </AnimatePresence>

          <button
            type="button"
            disabled={isSavingThisSet}
            onClick={handleFireComplete}
            className={cn(
              "w-full py-4 rounded-2xl font-display font-black text-sm sm:text-base uppercase tracking-wider flex items-center justify-center gap-2 transition-all active:scale-[0.97] cursor-pointer disabled:opacity-60",
              existingSet?.completed
                ? "bg-emerald-400 hover:bg-emerald-300 text-slate-950 shadow-[0_0_25px_rgba(52,211,153,0.35)]"
                : "bg-gradient-to-r from-cyan-400 via-cyan-300 to-emerald-300 text-slate-950 shadow-[0_0_28px_rgba(0,240,255,0.42)]",
            )}
          >
            <Check className="w-5 h-5 stroke-[3]" />
            <span>
              {existingSet?.completed
                ? `Actualizar Serie ${selectedSetIdx + 1} (${weightDisplay > 0 ? `${weightDisplay} ${weightUnit}` : "Corp"} × ${repsInput})`
                : `Completar Serie ${selectedSetIdx + 1} · ${weightDisplay > 0 ? `${weightDisplay} ${weightUnit}` : "Corp"} × ${repsInput}`}
            </span>
          </button>
        </div>
      </div>
    </section>
  );
}

export function WorkoutReelsView({
  routine,
  initialDay,
  weekNumber,
  logs,
  savingKey,
  userWeightKg,
  userName,
  weightUnit,
  onWeightUnitChange,
  onExitToList,
  onSaveSet,
}: WorkoutReelsViewProps) {
  const trainingDays = useMemo(
    () => routine.days.filter((d) => !d.isRestDay && d.exercises.length > 0),
    [routine.days],
  );

  const [selectedDayId, setSelectedDayId] = useState<string>(
    () => initialDay?.id || trainingDays[0]?.id || routine.days[0]?.id || "",
  );

  const activeDay = useMemo(
    () =>
      trainingDays.find((d) => d.id === selectedDayId) ||
      trainingDays[0] ||
      routine.days[0],
    [trainingDays, selectedDayId, routine.days],
  );

  const exercises = useMemo(
    () => activeDay?.exercises || [],
    [activeDay],
  );
  const feedRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<(HTMLDivElement | null)[]>([]);

  const [dictionary, setDictionary] = useState<ExerciseDict[]>([]);
  const [guideExercise, setGuideExercise] = useState<ExerciseDict | null>(null);
  const [shareCard, setShareCard] = useState<{
    exerciseName: string;
    bestText: string;
  } | null>(null);

  const {
    restRemaining,
    startRest,
    adjustRest,
    skipRest,
  } = usePersistentRestTimer();
  const [sessionStart] = useState(() => Date.now());
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [prCount, setPrCount] = useState(0);
  const [prBanner, setPrBanner] = useState<string | null>(null);
  const [showDayComplete, setShowDayComplete] = useState(false);

  useEffect(() => {
    exerciseDictionaryService
      .getAll()
      .then((data) => setDictionary(Array.isArray(data) ? data : []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - sessionStart) / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, [sessionStart]);

  const dictByName = useMemo(() => {
    const map = new Map<string, ExerciseDict>();
    dictionary.forEach((d) => map.set(d.name.toLowerCase(), d));
    return map;
  }, [dictionary]);

  const getSetsForExercise = useCallback(
    (exId: string): SetLogData[] => {
      const found = logs.find(
        (l) => l.exerciseId === exId && l.weekNumber === weekNumber,
      );
      return found?.setsData ?? [];
    },
    [logs, weekNumber],
  );

  const totalSetsDay = useMemo(
    () => exercises.reduce((acc, ex) => acc + (ex.sets || 0), 0),
    [exercises],
  );
  const completedSetsDay = useMemo(
    () =>
      exercises.reduce(
        (acc, ex) =>
          acc + getSetsForExercise(ex.id).filter((s) => s.completed).length,
        0,
      ),
    [exercises, getSetsForExercise],
  );
  const progressPct =
    totalSetsDay > 0 ? Math.round((completedSetsDay / totalSetsDay) * 100) : 0;

  const sessionVolumeKg = useMemo(
    () =>
      exercises.reduce((total, ex) => {
        const sets = getSetsForExercise(ex.id);
        return (
          total +
          sets.reduce((acc, s) => {
            if (!s.completed) return acc;
            return acc + (Number(s.weight) || 0) * (Number(s.reps) || 0);
          }, 0)
        );
      }, 0),
    [exercises, getSetsForExercise],
  );

  const sessionVolumeDisplay = useMemo(
    () =>
      weightUnit === "lbs"
        ? Math.round(sessionVolumeKg * 2.20462)
        : Math.round(sessionVolumeKg),
    [sessionVolumeKg, weightUnit],
  );

  const muscleGroups = useMemo(
    () => [...new Set(exercises.map((e) => e.muscleGroup))],
    [exercises],
  );
  const burnedKcal = useMemo(
    () => calcCalories(muscleGroups, userWeightKg, elapsedSeconds),
    [muscleGroups, userWeightKg, elapsedSeconds],
  );

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60)
      .toString()
      .padStart(2, "0");
    const s = (sec % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  };

  const scrollToSlide = (targetIdx: number) => {
    const node = slideRefs.current[targetIdx];
    if (node) {
      node.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleCompleteSet = async (
    exercise: Exercise,
    setNumber: number,
    weightKg: number | null,
    reps: number,
    rir: number,
  ) => {
    const currentSets = getSetsForExercise(exercise.id);
    const wasAlreadyDone = currentSets.some(
      (s) => s.set === setNumber && s.completed,
    );
    const insight = analyzeExerciseProgression(exercise, logs, weekNumber);

    if (!wasAlreadyDone) {
      const w = weightKg ?? 0;
      const e1Rm = w > 0 ? w * (1 + reps / 30) : reps;
      if (
        insight.state !== "first_week" &&
        insight.state !== "fatigue_shield_2w" &&
        e1Rm > insight.bestE1RmKg + 0.05
      ) {
        hapticSuccess();
        setPrCount((c) => c + 1);
        setPrBanner(`🏆 ¡NUEVO PR en ${exercise.name}!`);
        setTimeout(() => setPrBanner(null), 4200);
      }
    }

    await onSaveSet(exercise, setNumber, weightKg, reps, rir);
    window.dispatchEvent(new CustomEvent("vitalfit:data-updated"));

    if (!wasAlreadyDone) {
      startRest(exercise.restSeconds || 90);

      const doneInThisExercise =
        currentSets.filter((s) => s.completed).length + 1;
      const totalDoneDayAfter = completedSetsDay + 1;

      if (totalDoneDayAfter >= totalSetsDay && totalSetsDay > 0) {
        hapticSuccess();
        setTimeout(() => setShowDayComplete(true), 420);
        return;
      }

      // Auto-scroll smoothly to next Reel when all sets of current exercise finish!
      if (doneInThisExercise >= exercise.sets) {
        const currentIdx = exercises.findIndex((e) => e.id === exercise.id);
        if (currentIdx >= 0 && currentIdx + 1 < exercises.length) {
          toast.success("✨ Ejercicio completado · Siguiente", {
            duration: 1500,
          });
          setTimeout(() => scrollToSlide(currentIdx + 1), 500);
        }
      }
    } else {
      toast.success(`Serie ${setNumber} actualizada`, { duration: 1300 });
    }
  };

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  if (trainingDays.length === 0 || exercises.length === 0) {
    const emptyNode = (
      <div className="fixed inset-0 z-[120] bg-[#06080d] text-white flex flex-col items-center justify-center p-6 text-center space-y-4">
        <Dumbbell className="w-12 h-12 text-cyan-400" />
        <h2 className="font-display font-black text-2xl uppercase">
          Aún no tienes ejercicios en este día
        </h2>
        <button
          type="button"
          onClick={onExitToList}
          className="px-6 py-3 rounded-2xl bg-cyan-400 text-slate-950 font-black text-xs uppercase tracking-wider cursor-pointer"
        >
          Volver a Vista Lista
        </button>
      </div>
    );
    return typeof document !== "undefined"
      ? createPortal(emptyNode, document.body)
      : emptyNode;
  }

  const reelsNode = (
    <div className="fixed inset-0 z-[120] bg-[#06080d] text-white overflow-hidden select-none">
      {/* ── FLOATING TOP TIKTOK GLASS HEADER ── */}
      <header className="fixed top-0 inset-x-0 z-40 px-3.5 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 bg-gradient-to-b from-black/85 via-black/45 to-transparent">
        <div className="max-w-lg mx-auto space-y-2">
          <div className="flex items-center justify-between gap-2">
            {/* Back / Switch to List View */}
            <button
              type="button"
              onClick={onExitToList}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/60 hover:bg-white/15 border border-white/15 backdrop-blur-xl text-xs font-bold text-white transition active:scale-95 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <List className="w-3.5 h-3.5 text-cyan-300" />
              <span>Lista</span>
            </button>

            {/* TikTok-Style Day Switcher Tabs */}
            <div className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden px-1">
              {trainingDays.map((d) => {
                const active = d.id === activeDay?.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => {
                      setSelectedDayId(d.id);
                      feedRef.current?.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                    className={cn(
                      "px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider transition whitespace-nowrap cursor-pointer",
                      active
                        ? "bg-white text-slate-950 shadow"
                        : "bg-black/45 text-neutral-300 hover:text-white border border-white/10",
                    )}
                  >
                    Día {d.dayNumber}
                  </button>
                );
              })}
            </div>

            {/* Live Progress, Volume Moved & Kcal */}
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/60 border border-white/15 backdrop-blur-xl text-[11px] font-mono font-bold shrink-0">
              <span className="text-cyan-300 font-black">{progressPct}%</span>
              {sessionVolumeDisplay > 0 && (
                <>
                  <span className="text-neutral-500">|</span>
                  <span className="text-emerald-300 font-black tabular-nums">
                    {sessionVolumeDisplay.toLocaleString("es")} {weightUnit}
                  </span>
                </>
              )}
              <span className="text-neutral-500">|</span>
              <span className="text-orange-400 flex items-center gap-0.5">
                <Flame className="w-3 h-3 fill-orange-400" />
                {Math.max(10, burnedKcal)}
              </span>
            </div>
          </div>

          {/* Ultra-thin Progress Hairline */}
          <div className="h-1 w-full rounded-full bg-white/15 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </header>

      {/* ── DYNAMIC-ISLAND FLOATING REST TIMER PILL ── */}
      <AnimatePresence>
        {restRemaining > 0 && (
          <motion.div
            initial={{ y: -30, opacity: 0, scale: 0.9 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -30, opacity: 0, scale: 0.9 }}
            className="fixed top-[72px] left-1/2 -translate-x-1/2 z-50 w-[calc(100%-1.5rem)] max-w-sm flex items-center justify-between gap-2.5 px-4 py-3 rounded-3xl bg-[#0b111e]/96 border-2 border-cyan-400/60 shadow-[0_16px_45px_rgba(0,240,255,0.34)] backdrop-blur-2xl"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Timer className="w-6 h-6 text-cyan-400 animate-pulse shrink-0" />
              <div className="leading-none">
                <span className="block text-[9px] font-black uppercase tracking-widest text-cyan-300">
                  Descanso
                </span>
                <span className="font-mono font-black text-2xl sm:text-3xl text-white tabular-nums tracking-tight">
                  {formatTimer(restRemaining)}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => adjustRest(-15)}
                className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-neutral-200 hover:text-white cursor-pointer active:scale-95 transition"
              >
                -15s
              </button>
              <button
                type="button"
                onClick={() => adjustRest(15)}
                className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-neutral-200 hover:text-white cursor-pointer active:scale-95 transition"
              >
                +15s
              </button>
              <button
                type="button"
                onClick={skipRest}
                className="px-3 py-1.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-black uppercase tracking-wide cursor-pointer active:scale-95 transition"
              >
                Saltar
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── PR CELEBRATION TOAST ── */}
      <AnimatePresence>
        {prBanner && (
          <motion.div
            initial={{ scale: 0.85, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.85, opacity: 0 }}
            className="fixed top-24 inset-x-4 z-50 max-w-sm mx-auto rounded-2xl bg-gradient-to-r from-amber-400 via-emerald-400 to-cyan-400 p-3 text-center text-slate-950 font-display font-black text-sm uppercase tracking-wider shadow-[0_0_40px_rgba(251,191,36,0.5)]"
          >
            {prBanner}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── FULL-SCREEN VERTICAL SNAP REELS STREAM ── */}
      <div
        ref={feedRef}
        className="h-[100dvh] w-full overflow-y-scroll snap-y snap-mandatory [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden scroll-smooth"
      >
        {exercises.map((ex, idx) => {
          const loggedSets = getSetsForExercise(ex.id);
          const insight = analyzeExerciseProgression(ex, logs, weekNumber);
          const dictEntry = findPreciseDictEntry(
            ex.name,
            dictByName,
            dictionary,
          );

          return (
            <div
              key={ex.id}
              ref={(el) => {
                slideRefs.current[idx] = el;
              }}
            >
              <ReelExerciseSlide
                exercise={ex}
                index={idx}
                totalExercises={exercises.length}
                loggedSets={loggedSets}
                insight={insight}
                dictEntry={dictEntry}
                weightUnit={weightUnit}
                savingKey={savingKey}
                onToggleUnit={() =>
                  onWeightUnitChange(weightUnit === "kg" ? "lbs" : "kg")
                }
                onOpenGuide={(entry) => setGuideExercise(entry)}
                onOpenShareCard={(exerciseName, bestText) =>
                  setShareCard({ exerciseName, bestText })
                }
                onCompleteSet={handleCompleteSet}
                onScrollDelta={(delta) => scrollToSlide(idx + delta)}
              />
            </div>
          );
        })}
      </div>

      {/* ── SHAREABLE 9:16 INSTAGRAM STORY PR CARD MODAL ── */}
      <AnimatePresence>
        {shareCard && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[90] bg-black/90 backdrop-blur-xl flex items-center justify-center p-5"
          >
            <div className="w-full max-w-xs space-y-4">
              <div className="aspect-[9/15] rounded-[34px] border border-cyan-400/40 bg-gradient-to-b from-[#0e1726] via-[#090c14] to-[#05060a] p-6 flex flex-col justify-between shadow-[0_0_60px_rgba(0,240,255,0.22)] relative overflow-hidden">
                <div className="flex items-center justify-between">
                  <span className="px-3 py-1 rounded-full bg-cyan-400/15 border border-cyan-400/35 text-[10px] font-black uppercase tracking-widest text-cyan-300">
                    ⚡ VITAL FIT LABS · 90D
                  </span>
                  <button
                    type="button"
                    onClick={() => setShareCard(null)}
                    className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-3 my-auto">
                  <Trophy className="w-11 h-11 text-amber-400" />
                  <p className="text-xs font-mono uppercase tracking-widest text-neutral-400">
                    {activeDay?.focusArea || routine.name} · Semana {weekNumber}
                  </p>
                  <h3 className="font-display font-black text-3xl uppercase text-white leading-tight">
                    {shareCard.exerciseName}
                  </h3>
                  <div className="inline-block px-4 py-2 rounded-2xl bg-cyan-400 text-slate-950 font-mono font-black text-xl">
                    {shareCard.bestText}
                  </div>
                </div>

                <div className="pt-4 border-t border-white/10 flex items-center justify-between text-xs">
                  <span className="font-bold text-white truncate">
                    {userName || "Atleta Vital Fit"}
                  </span>
                  <span className="font-mono text-cyan-300">
                    {progressPct}% sesión
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setShareCard(null)}
                  className="py-3 rounded-2xl bg-white/10 text-white font-bold text-xs uppercase tracking-wider cursor-pointer"
                >
                  Cerrar
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const text = `⚡ ${shareCard.exerciseName}: ${shareCard.bestText} en mi Bloque de 90 Días — Vital Fit Labs`;
                    if (navigator.share) {
                      await navigator.share({ title: "Vital Fit Labs", text }).catch(() => {});
                    } else if (navigator.clipboard) {
                      await navigator.clipboard.writeText(text);
                      toast.success("Logro copiado para compartir 🔥");
                    }
                  }}
                  className="py-3 rounded-2xl bg-cyan-400 text-slate-950 font-black text-xs uppercase tracking-wider cursor-pointer"
                >
                  Compartir 🔥
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── SESSION COMPLETE TROPHY OVERLAY ── */}
      <AnimatePresence>
        {showDayComplete && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[95] bg-[#06080d]/98 backdrop-blur-2xl flex flex-col items-center justify-center p-6 text-center space-y-6"
          >
            <div className="w-24 h-24 rounded-full bg-gradient-to-tr from-cyan-400 to-emerald-400 flex items-center justify-center shadow-[0_0_50px_rgba(0,240,255,0.4)]">
              <Trophy className="w-12 h-12 text-slate-950 stroke-[2.5]" />
            </div>

            <div className="space-y-2 max-w-sm">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-400/15 border border-emerald-400/35 text-[11px] font-black uppercase tracking-widest text-emerald-300">
                ⚡ Victoria del Día · Semana {weekNumber}
              </span>
              <h2 className="font-display font-black text-3xl uppercase text-white">
                ¡Día {activeDay?.dayNumber} Completado!
              </h2>
              <p className="text-xs font-bold uppercase tracking-widest text-cyan-300">
                {activeDay?.focusArea}
              </p>
              <p className="text-xs text-neutral-300">
                Sumaste trabajo real a tu bloque de 90 días. Cada serie de hoy ya cuenta en tu progreso.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 w-full max-w-sm">
              <div className="p-3.5 rounded-2xl bg-emerald-400/10 border border-emerald-400/30">
                <span className="block text-[10px] uppercase text-emerald-300 font-bold">
                  Peso Movido Hoy
                </span>
                <span className="text-xl font-black font-mono text-white tabular-nums">
                  {sessionVolumeDisplay > 0
                    ? `${sessionVolumeDisplay.toLocaleString("es")} ${weightUnit}`
                    : "Peso Corp."}
                </span>
              </div>
              <div className="p-3.5 rounded-2xl bg-cyan-400/10 border border-cyan-400/30">
                <span className="block text-[10px] uppercase text-cyan-300 font-bold">
                  Series Ganadas
                </span>
                <span className="text-xl font-black font-mono text-cyan-300 tabular-nums">
                  ✓ {completedSetsDay}/{totalSetsDay}
                </span>
              </div>
              <div className="p-3.5 rounded-2xl bg-white/[0.05] border border-white/10">
                <span className="block text-[10px] uppercase text-neutral-400 font-bold">
                  Tiempo Activo
                </span>
                <span className="text-lg font-black font-mono text-white tabular-nums">
                  {formatTimer(elapsedSeconds)}
                </span>
              </div>
              <div className="p-3.5 rounded-2xl bg-amber-400/10 border border-amber-400/30">
                <span className="block text-[10px] uppercase text-amber-300 font-bold">
                  {prCount > 0 ? "Nuevos Récords" : "Energía Activa"}
                </span>
                <span className="text-lg font-black font-mono text-amber-300 tabular-nums">
                  {prCount > 0 ? `🏆 ${prCount} PR` : `🔥 ${Math.max(15, burnedKcal)} kcal`}
                </span>
              </div>
            </div>

            <div className="w-full max-w-sm space-y-2.5">
              <button
                type="button"
                onClick={async () => {
                  hapticTap();
                  const volPart =
                    sessionVolumeDisplay > 0
                      ? ` · ${sessionVolumeDisplay.toLocaleString("es")} ${weightUnit} movidos`
                      : "";
                  const text = `⚡ ¡Día ${activeDay?.dayNumber} completado (${activeDay?.focusArea})! ${completedSetsDay} series listas${volPart} en mi bloque de 90 días — Vital Fit Labs 🔥`;
                  if (navigator.share) {
                    await navigator
                      .share({ title: "Vital Fit Labs", text })
                      .catch(() => {});
                  } else if (navigator.clipboard) {
                    await navigator.clipboard.writeText(text);
                    toast.success("¡Victoria copiada para compartir! 🔥");
                  }
                }}
                className="w-full py-3.5 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-display font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition"
              >
                <Share2 className="w-4 h-4 text-cyan-300" />
                <span>Compartir Victoria de Hoy 🔥</span>
              </button>

              <button
                type="button"
                onClick={onExitToList}
                className="w-full py-4 rounded-2xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-black text-sm uppercase tracking-wider shadow-[0_0_25px_rgba(0,240,255,0.4)] cursor-pointer active:scale-95 transition"
              >
                Finalizar Sesión
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── STEP-BY-STEP TECHNIQUE MODAL ── */}
      <ExerciseInfoModal
        exercise={guideExercise}
        isOpen={Boolean(guideExercise)}
        onClose={() => setGuideExercise(null)}
      />
    </div>
  );

  return typeof document !== "undefined"
    ? createPortal(reelsNode, document.body)
    : reelsNode;
}
