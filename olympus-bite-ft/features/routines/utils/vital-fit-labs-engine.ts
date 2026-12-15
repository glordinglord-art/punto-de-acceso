import type { Exercise, WorkoutLog, SetLogData } from "../types/routines.types";

export type VitalFitProgressionState =
  | "double_progression"
  | "rep_building"
  | "dip_1w"
  | "fatigue_shield_2w"
  | "first_week";

export interface ExerciseAutoregulationInsight {
  exerciseId: string;
  exerciseName: string;
  muscleGroup: string;
  state: VitalFitProgressionState;
  badgeLabel: string;
  tone: "emerald" | "amber" | "rose" | "cyan" | "slate";
  historyChainText: string;
  missionText: string;
  whyText: string;
  trainerActionLabel?: string;
  recommendedWeightKg: number | null;
  recommendedReps: number;
  recommendedSets: number;
  bestE1RmKg: number;
  bestRepsAtMaxWeight: number;
  maxHistoricalWeightKg: number;
  previousWeekSets: SetLogData[];
  lastAvgRir?: number | null;
}

function parseRepRange(repsStr: string): { minReps: number; maxReps: number } {
  const nums = (repsStr || "8-10").match(/\d+/g)?.map(Number) || [8, 10];
  if (nums.length === 1) {
    return { minReps: nums[0], maxReps: nums[0] };
  }
  return {
    minReps: Math.min(nums[0], nums[1]),
    maxReps: Math.max(nums[0], nums[1]),
  };
}

function computeWeekBestScore(
  log: WorkoutLog,
  fallbackWeight: number,
): {
  bestWeight: number;
  avgReps: number;
  maxReps: number;
  completedSets: SetLogData[];
  e1Rm: number;
  avgRir: number | null;
} {
  const sets = (log.setsData || []).filter(
    (s) => s.completed || (s.reps !== null && s.reps > 0),
  );
  if (sets.length === 0) {
    const w = log.weight ?? fallbackWeight ?? 0;
    const rMatch = log.repsDone?.match(/\d+/);
    const r = rMatch ? parseInt(rMatch[0], 10) : 8;
    const e1Rm = w > 0 ? w * (1 + r / 30) : r;
    return {
      bestWeight: w,
      avgReps: r,
      maxReps: r,
      completedSets: [],
      e1Rm,
      avgRir: null,
    };
  }

  let bestWeight = 0;
  let maxReps = 0;
  let totalReps = 0;
  let bestE1Rm = 0;
  let rirSum = 0;
  let rirCount = 0;

  for (const s of sets) {
    const w = s.weight ?? fallbackWeight ?? 0;
    const r = s.reps ?? 0;
    if (w > bestWeight) bestWeight = w;
    if (r > maxReps) maxReps = r;
    totalReps += r;
    const score = w > 0 ? w * (1 + r / 30) : r;
    if (score > bestE1Rm) bestE1Rm = score;
    if (typeof s.rir === "number" && !Number.isNaN(s.rir)) {
      rirSum += s.rir;
      rirCount += 1;
    }
  }

  return {
    bestWeight,
    avgReps: Math.round((totalReps / sets.length) * 10) / 10,
    maxReps,
    completedSets: sets,
    e1Rm: Math.round(bestE1Rm * 100) / 100,
    avgRir: rirCount > 0 ? Math.round((rirSum / rirCount) * 10) / 10 : null,
  };
}

export function analyzeExerciseProgression(
  exercise: Exercise,
  allLogs: WorkoutLog[],
  currentWeek: number,
  options?: {
    sleepRegularityOk?: boolean;
    waterOk?: boolean;
  },
): ExerciseAutoregulationInsight {
  const { minReps, maxReps } = parseRepRange(exercise.reps);
  const baseWeight = exercise.targetWeight ?? 0;

  // Logs of this exercise from previous weeks sorted chronologically
  const prevLogs = allLogs
    .filter((l) => l.exerciseId === exercise.id && l.weekNumber < currentWeek)
    .sort((a, b) => a.weekNumber - b.weekNumber);

  // Also compute all-time best for PR detection
  let maxHistoricalWeightKg = baseWeight;
  let bestRepsAtMaxWeight = maxReps;
  let bestE1RmKg = baseWeight > 0 ? baseWeight * (1 + maxReps / 30) : maxReps;

  allLogs
    .filter((l) => l.exerciseId === exercise.id)
    .forEach((l) => {
      const m = computeWeekBestScore(l, baseWeight);
      if (m.e1Rm > bestE1RmKg) bestE1RmKg = m.e1Rm;
      if (m.bestWeight > maxHistoricalWeightKg) {
        maxHistoricalWeightKg = m.bestWeight;
        bestRepsAtMaxWeight = m.maxReps;
      } else if (
        m.bestWeight === maxHistoricalWeightKg &&
        m.maxReps > bestRepsAtMaxWeight
      ) {
        bestRepsAtMaxWeight = m.maxReps;
      }
    });

  if (prevLogs.length === 0) {
    return {
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      muscleGroup: exercise.muscleGroup,
      state: "first_week",
      badgeLabel: "⚡ Vital Fit Labs · Marca Base",
      tone: "slate",
      historyChainText: "Primera semana registrando este ejercicio",
      missionText:
        baseWeight > 0
          ? `Hoy establece tu base: ${baseWeight} kg × ${maxReps} reps con técnica limpia`
          : `Hoy establece tu base: ${maxReps} reps controladas`,
      whyText:
        "Hoy medimos tu punto de partida real para calcular tu progresión de la próxima semana.",
      recommendedWeightKg: baseWeight > 0 ? baseWeight : null,
      recommendedReps: maxReps,
      recommendedSets: exercise.sets,
      bestE1RmKg,
      bestRepsAtMaxWeight,
      maxHistoricalWeightKg,
      previousWeekSets: [],
    };
  }

  const weeklyScores = prevLogs.map((l) => ({
    week: l.weekNumber,
    ...computeWeekBestScore(l, baseWeight),
  }));

  const last = weeklyScores[weeklyScores.length - 1];
  const prev1 =
    weeklyScores.length >= 2 ? weeklyScores[weeklyScores.length - 2] : null;
  const prev2 =
    weeklyScores.length >= 3 ? weeklyScores[weeklyScores.length - 3] : null;

  const historyChainText = weeklyScores
    .slice(-3)
    .map((w) =>
      w.bestWeight > 0
        ? `Sem ${w.week}: ${w.bestWeight}kg×${Math.round(w.avgReps)}`
        : `Sem ${w.week}: ${Math.round(w.avgReps)} reps`,
    )
    .join(" ➔ ");

  // Detect 2 consecutive weeks of performance drop or repeated max-effort grind below target:
  // Either (prev2 -> prev1 dropped AND prev1 -> last dropped)
  // OR (prev1 -> last dropped significantly >= 6% below minimum target)
  // OR (2 sessions in a row grinding "Al límite" below minReps)
  const lastWasAtLimit = last.avgRir !== null && last.avgRir <= 0.4;
  const lastWasLight = last.avgRir !== null && last.avgRir >= 2.5;
  const prevWasAtLimit = prev1 !== null && prev1.avgRir !== null && prev1.avgRir <= 0.5;

  const droppedTwoWeeksInARow =
    (prev2 !== null &&
      prev1 !== null &&
      prev1.e1Rm < prev2.e1Rm * 0.98 &&
      last.e1Rm < prev1.e1Rm * 0.98) ||
    (prev1 !== null &&
      last.e1Rm < prev1.e1Rm * 0.94 &&
      last.avgReps < minReps) ||
    (prev1 !== null &&
      lastWasAtLimit &&
      prevWasAtLimit &&
      last.avgReps < minReps);

  if (droppedTwoWeeksInARow) {
    const deloadWeight =
      last.bestWeight > 0
        ? Math.max(2.5, Math.round(last.bestWeight * 0.9 * 2) / 2)
        : null;
    const deloadSets = Math.max(2, exercise.sets - 1);
    const pillarIssue =
      options?.sleepRegularityOk === false || options?.waterOk === false;

    return {
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      muscleGroup: exercise.muscleGroup,
      state: "fatigue_shield_2w",
      badgeLabel: "🛡️ Vital Fit Labs · Descarga Protectora",
      tone: "cyan",
      historyChainText,
      missionText: deloadWeight
        ? `Hoy cuidamos tu cuerpo: Baja a ${deloadWeight} kg × ${minReps} reps (${deloadSets} series controladas)`
        : `Hoy cuidamos tu cuerpo: Haz ${deloadSets} series × ${minReps} reps sin llegar al límite`,
      whyText: pillarIssue
        ? "Tu fuerza bajó en las últimas 2 sesiones por falta de descanso o hidratación. Hoy bajamos el peso un 10% para cuidar tus articulaciones y recuperar energía."
        : "Tu músculo acumuló cansancio en las últimas 2 semanas. Hoy bajamos un 10% el peso a propósito para que te recuperes al 100% y vuelvas más fuerte la próxima semana.",
      trainerActionLabel: deloadWeight
        ? `Aplicar Descarga (${deloadSets} series a ${deloadWeight} kg)`
        : `Aplicar Descarga (${deloadSets} series)`,
      recommendedWeightKg: deloadWeight,
      recommendedReps: minReps,
      recommendedSets: deloadSets,
      bestE1RmKg,
      bestRepsAtMaxWeight,
      maxHistoricalWeightKg,
      previousWeekSets: last.completedSets,
      lastAvgRir: last.avgRir,
    };
  }

  // Detect 1 week dip OR max-effort grind falling short of minimum target reps
  if (
    (prev1 !== null && last.e1Rm < prev1.e1Rm * 0.97) ||
    (lastWasAtLimit && last.avgReps < minReps)
  ) {
    const recoveryTargetReps =
      prev1 !== null
        ? Math.max(minReps, Math.round(prev1.avgReps))
        : minReps;
    return {
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      muscleGroup: exercise.muscleGroup,
      state: "dip_1w",
      badgeLabel: "⚠️ Vital Fit Labs · Consolidar Marca",
      tone: "amber",
      historyChainText,
      missionText:
        last.bestWeight > 0
          ? `Hoy no subas peso: Mantén ${last.bestWeight} kg y busca ${recoveryTargetReps} reps con buen control`
          : `Hoy busca ${recoveryTargetReps} reps cuidando tu técnica`,
      whyText:
        lastWasAtLimit && last.avgReps < minReps
          ? "En tu sesión anterior llegaste al límite sin alcanzar las repeticiones mínimas. Hoy mantenemos el peso para dominar el movimiento sin forzar tus articulaciones."
          : "En la sesión anterior bajaron un poco tus repeticiones. Hoy afianzamos este peso antes de volver a subir.",
      recommendedWeightKg: last.bestWeight > 0 ? last.bestWeight : null,
      recommendedReps: recoveryTargetReps,
      recommendedSets: exercise.sets,
      bestE1RmKg,
      bestRepsAtMaxWeight,
      maxHistoricalWeightKg,
      previousWeekSets: last.completedSets,
      lastAvgRir: last.avgRir,
    };
  }

  // Detect top of rep range reached, BUT athlete was "Al límite" (0 reps left) -> consolidate smoothly!
  if (last.avgReps >= maxReps && lastWasAtLimit) {
    return {
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      muscleGroup: exercise.muscleGroup,
      state: "rep_building",
      badgeLabel: "🎯 Vital Fit Labs · Dominar este Peso",
      tone: "amber",
      historyChainText,
      missionText:
        last.bestWeight > 0
          ? `Repite ${last.bestWeight} kg × ${maxReps} reps buscando sentirla exigente, sin llegar al límite`
          : `Repite ${maxReps} repeticiones con más fluidez y control`,
      whyText:
        "Lograste las repeticiones meta en tu sesión anterior, pero llegando al límite. Dominar este mismo peso con más soltura hoy hará que tu próximo aumento sea seguro y sólido.",
      recommendedWeightKg: last.bestWeight > 0 ? last.bestWeight : null,
      recommendedReps: maxReps,
      recommendedSets: exercise.sets,
      bestE1RmKg,
      bestRepsAtMaxWeight,
      maxHistoricalWeightKg,
      previousWeekSets: last.completedSets,
      lastAvgRir: last.avgRir,
    };
  }

  // Detect Double Progression Ready (hit top of rep range cleanly!)
  if (last.avgReps >= maxReps) {
    const isHeavyLowerBody =
      (exercise.muscleGroup === "legs" || exercise.muscleGroup === "glutes") &&
      last.bestWeight >= 50;
    const stepKg = lastWasLight && isHeavyLowerBody ? 5 : 2.5;
    const nextWeight =
      last.bestWeight > 0
        ? Math.round((last.bestWeight + stepKg) * 2) / 2
        : null;
    return {
      exerciseId: exercise.id,
      exerciseName: exercise.name,
      muscleGroup: exercise.muscleGroup,
      state: "double_progression",
      badgeLabel: lastWasLight
        ? "🚀 Vital Fit Labs · ¡Salto de Fuerza Listo!"
        : "🚀 Vital Fit Labs · ¡Listo para Subir Peso!",
      tone: "emerald",
      historyChainText,
      missionText: nextWeight
        ? `¡Dominaste el peso! Hoy sube a ${nextWeight} kg × ${minReps} reps (o haz ${Math.round(last.avgReps) + 1} reps con ${last.bestWeight} kg)`
        : `¡Dominaste el rango! Hoy busca ${Math.round(last.avgReps) + 1} repeticiones`,
      whyText: lastWasLight
        ? "Cumpliste todas las repeticiones sintiendo la carga liviana. Tu fuerza ya superó este peso y hoy estás listo para dar el salto."
        : "Cumpliste el tope de repeticiones con buen control en tu sesión anterior. Tu cuerpo ya está listo para avanzar al siguiente peso.",
      trainerActionLabel: nextWeight
        ? `Subir Carga Oficial a ${nextWeight} kg`
        : undefined,
      recommendedWeightKg: nextWeight ?? (last.bestWeight > 0 ? last.bestWeight : null),
      recommendedReps: nextWeight ? minReps : Math.round(last.avgReps) + 1,
      recommendedSets: exercise.sets,
      bestE1RmKg,
      bestRepsAtMaxWeight,
      maxHistoricalWeightKg,
      previousWeekSets: last.completedSets,
      lastAvgRir: last.avgRir,
    };
  }

  // Default: Rep Building inside the prescribed range (accelerated +2 reps if last session felt light)
  const repStep = lastWasLight ? 2 : 1;
  const targetRepsToday = Math.min(maxReps + 1, Math.round(last.avgReps) + repStep);
  return {
    exerciseId: exercise.id,
    exerciseName: exercise.name,
    muscleGroup: exercise.muscleGroup,
    state: "rep_building",
    badgeLabel: lastWasLight
      ? "⚡ Vital Fit Labs · Tienes Más Fuerza Hoy"
      : "📈 Vital Fit Labs · Subir +1 Repetición",
    tone: "emerald",
    historyChainText,
    missionText:
      last.bestWeight > 0
        ? `Mantén ${last.bestWeight} kg y hoy busca ${targetRepsToday} reps (+${repStep} que la semana pasada)`
        : `Hoy busca ${targetRepsToday} repeticiones (+${repStep} que la semana pasada)`,
    whyText: lastWasLight
      ? "En tu sesión anterior sentiste este peso liviano. Hoy puedes sumar repeticiones extra manteniendo buena técnica para acercarte a subir de peso."
      : "Ganar 1 repetición más con el mismo peso es progreso real y te acerca a subir de peso la próxima semana.",
    recommendedWeightKg: last.bestWeight > 0 ? last.bestWeight : null,
    recommendedReps: targetRepsToday,
    recommendedSets: exercise.sets,
    bestE1RmKg,
    bestRepsAtMaxWeight,
    maxHistoricalWeightKg,
    previousWeekSets: last.completedSets,
    lastAvgRir: last.avgRir,
  };
}
