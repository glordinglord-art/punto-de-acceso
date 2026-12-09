"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  Settings,
  QrCode,
  Grid,
  Sparkles,
  Trophy,
  Dumbbell,
  Flame,
  Scale,
  Droplets,
  Moon,
  Activity,
  KeyRound,
  Bell,
  LogOut,
  UserCog,
  Palette,
  Shield,
  X,
  Play,
  ChevronRight,
  Check,
} from "lucide-react";
import { useAuth } from "@/features/auth/hooks/useAuth";
import { routinesService } from "@/features/routines/services/routines.service";
import {
  GymCarnetModal,
  type GymPlanTier,
} from "@/features/dashboard/components/GymCarnetModal";
import type { User } from "@/shared/types/common.types";
import type {
  Routine,
  WorkoutLog,
} from "@/features/routines/types/routines.types";
import type {
  NotificationPreferences,
} from "@/features/notifications/types/notifications.types";
import { cn } from "@/shared/lib/utils";

interface AthleteInstagramProfileProps {
  profile: User;
  onOpenEdit: () => void;
  onOpenPassword: () => void;
  onLogout: () => void;
  isPushSupported: boolean;
  pushPermission: NotificationPermission;
  notifPrefs: NotificationPreferences | null;
  notifLoading: boolean;
  notifMessage: string | null;
  onEnableNotifications: () => void;
  onToggleNotifications: (enabled: boolean) => void;
  onSendTestNotification: () => void;
}

type WallTab = "goals" | "coach" | "records";

interface WeeklyReportItem {
  weekNumber?: number;
  publishedAt?: string;
  nextWeekFocus?: string;
  trainerNotes?: string;
  trainingScore?: number;
  nutritionScore?: number;
  recoveryScore?: number;
}

interface WeighInItem {
  date?: string;
  weightKg?: number;
}

interface SleepLogItem {
  date?: string;
  hoursSlept?: number;
}

interface ProfileAnamnesisShape {
  discoveryCompletedAt?: string;
  heroPact?: {
    startDate?: string;
    objectives?: {
      biometric?: {
        mode?: string;
        currentWeightKg?: number;
        targetWeightKg?: number;
        why?: string;
      };
      strength?: {
        exerciseName?: string;
        targetWeight?: number;
        unit?: string;
        why?: string;
      };
      bodyMastery?: {
        skillName?: string;
        targetMark?: string;
        why?: string;
      };
      aerobic?: {
        metricName?: string;
        targetMark?: string;
        why?: string;
      };
    };
    pillars?: {
      nutrition?: {
        calories?: number;
        protein?: number;
        waterLitersTarget?: number;
        nutritionWhy?: string;
      };
      recovery?: {
        targetBedtime?: string;
        targetWakeTime?: string;
      };
    };
  };
  weeklyReports?: WeeklyReportItem[];
  fastedWeighIns?: WeighInItem[];
  sleepLogs?: SleepLogItem[];
}

export function AthleteInstagramProfile({
  profile,
  onOpenEdit,
  onOpenPassword,
  onLogout,
  isPushSupported,
  pushPermission,
  notifPrefs,
  notifLoading,
  notifMessage,
  onEnableNotifications,
  onToggleNotifications,
  onSendTestNotification,
}: AthleteInstagramProfileProps) {
  const router = useRouter();
  const { activeMode, setActiveMode, availableModes } = useAuth();

  const [tab, setTab] = useState<WallTab>("goals");
  const [showSettingsSheet, setShowSettingsSheet] = useState(false);
  const [showCarnetModal, setShowCarnetModal] = useState(false);
  const [planTier, setPlanTier] = useState<GymPlanTier>("pro_hibrido");
  const [selectedGoalModal, setSelectedGoalModal] = useState<number | null>(null);

  const [activeRoutine, setActiveRoutine] = useState<Routine | null>(null);
  const [workoutLogs, setWorkoutLogs] = useState<WorkoutLog[]>([]);
  const [nowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    let mounted = true;
    routinesService
      .getByClient(profile.id)
      .then(async (res) => {
        if (!mounted) return;
        const list = res?.data || [];
        const act = list.find((r) => r.isActive) || list[0] || null;
        setActiveRoutine(act);
        if (act) {
          const logsRes = await routinesService
            .getWorkoutLogs(act.id, profile.id)
            .catch(() => ({ data: [] }));
          if (mounted) setWorkoutLogs(logsRes?.data || []);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [profile.id]);

  const anamnesis = useMemo<ProfileAnamnesisShape>(
    () =>
      profile.anamnesisData && typeof profile.anamnesisData === "object"
        ? (profile.anamnesisData as ProfileAnamnesisShape)
        : {},
    [profile.anamnesisData],
  );

  const pact = anamnesis.heroPact || {};
  const bio = pact?.objectives?.biometric || {};
  const str = pact?.objectives?.strength || {};
  const mas = pact?.objectives?.bodyMastery || {};
  const aer = pact?.objectives?.aerobic || {};
  const recovery = pact?.pillars?.recovery || {};
  const nutPillar = pact?.pillars?.nutrition || {};

  const weeklyReports: WeeklyReportItem[] = Array.isArray(anamnesis.weeklyReports)
    ? [...anamnesis.weeklyReports].reverse()
    : [];
  const weighIns: WeighInItem[] = Array.isArray(anamnesis.fastedWeighIns)
    ? [...anamnesis.fastedWeighIns].reverse()
    : [];
  const sleepLogs: SleepLogItem[] = Array.isArray(anamnesis.sleepLogs)
    ? anamnesis.sleepLogs
    : [];

  // Day X of 90
  const startStr =
    pact.startDate ||
    anamnesis.discoveryCompletedAt?.slice(0, 10) ||
    profile.createdAt?.slice(0, 10);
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

  // Total completed sets & top lifts
  const liftStats = useMemo(() => {
    let totalSets = 0;
    const bestByExercise = new Map<
      string,
      { name: string; weight: number; reps: number }
    >();
    const allExercises =
      activeRoutine?.days?.flatMap((d) => d.exercises) || [];

    workoutLogs.forEach((l) => {
      const exName =
        allExercises.find((e) => e.id === l.exerciseId)?.name || "Ejercicio";
      if (Array.isArray(l.setsData)) {
        l.setsData.forEach((s) => {
          if (s.completed || s.weight || s.reps) {
            totalSets += 1;
            const w = Number(s.weight) || 0;
            const r = Number(s.reps) || 0;
            const prev = bestByExercise.get(exName);
            if (!prev || w > prev.weight) {
              bestByExercise.set(exName, { name: exName, weight: w, reps: r });
            }
          }
        });
      }
    });

    const topLifts = Array.from(bestByExercise.values())
      .filter((x) => x.weight > 0 || x.reps > 0)
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 8);

    return { totalSets, topLifts };
  }, [activeRoutine, workoutLogs]);

  const initials = profile.name
    ? profile.name
        .split(" ")
        .map((n) => n[0])
        .slice(0, 2)
        .join("")
        .toUpperCase()
    : "VF";

  const handleSlug = profile.name
    ? `@${profile.name.toLowerCase().replace(/\s+/g, ".")}`
    : "@atleta.vitalfit";

  const currentWeightDisplay =
    weighIns[0]?.weightKg || bio.currentWeightKg || profile.weight || "—";
  const targetWeightDisplay = bio.targetWeightKg || "Meta";
  const waterTarget =
    Number(nutPillar.waterLitersTarget) ||
    Number(((((profile.weight || 72) * 35 + 500) / 1000)).toFixed(1));

  const goalTiles = [
    {
      title: "Físico & Peso",
      tag: "META 1 · 90D",
      headline: `${currentWeightDisplay} → ${targetWeightDisplay} kg`,
      sub:
        bio.mode === "deficit"
          ? "Oxidación de Grasa"
          : bio.mode === "surplus"
            ? "Superávit Limpio"
            : "Recomposición",
      why:
        bio.why ||
        "Optimizar composición corporal y relación fuerza-peso en 90 días.",
      accent: "from-emerald-500/25 via-[#101620] to-[#0b0d13] border-emerald-400/30",
      icon: <Scale className="w-5 h-5 text-emerald-400" />,
    },
    {
      title: "Fuerza Mes 3",
      tag: "META 2 · 90D",
      headline: str.targetWeight
        ? `${str.targetWeight} ${str.unit || "kg"}`
        : "Sobrecarga Activa",
      sub: str.exerciseName || "Ejercicio Principal",
      why:
        str.why ||
        "Sobrecarga progresiva mecánica semana a semana sin volumen basura.",
      accent: "from-amber-500/25 via-[#101620] to-[#0b0d13] border-amber-400/30",
      icon: <Dumbbell className="w-5 h-5 text-amber-400" />,
    },
    {
      title: "Dominio Corporal",
      tag: "META 3 · 90D",
      headline: mas.targetMark || "Control Técnico",
      sub: mas.skillName || "Calistenia / Habilidad",
      why:
        mas.why ||
        "Control propioceptivo, estabilidad articular y dominio de tu propio peso.",
      accent: "from-cyan-500/25 via-[#101620] to-[#0b0d13] border-cyan-400/30",
      icon: <Flame className="w-5 h-5 text-cyan-400" />,
    },
    {
      title: "Motor Aeróbico",
      tag: "META 4 · 90D",
      headline: aer.targetMark || "Capacidad Base",
      sub: aer.metricName || "Resistencia / Cardio",
      why:
        aer.why ||
        "Mejorar capacidad mitocondrial para recuperarte más rápido entre series.",
      accent: "from-purple-500/25 via-[#101620] to-[#0b0d13] border-purple-400/30",
      icon: <Activity className="w-5 h-5 text-purple-400" />,
    },
    {
      title: "Energía & Agua",
      tag: "PILAR DIARIO",
      headline: `${profile.targetCalories || nutPillar.calories || 2200} kcal`,
      sub: `${profile.targetProtein || nutPillar.protein || 150}g P · ${waterTarget}L Agua`,
      why:
        nutPillar.nutritionWhy ||
        "Combustible exacto e hidratación diaria para sostener tu rendimiento.",
      accent: "from-sky-500/20 via-[#101620] to-[#0b0d13] border-sky-400/25",
      icon: <Droplets className="w-5 h-5 text-sky-400" />,
    },
    {
      title: "Sueño Regular",
      tag: "PILAR ±1H",
      headline: `${recovery.targetBedtime || "22:30"} - ${recovery.targetWakeTime || "06:00"}`,
      sub: `${sleepLogs.length} noches registradas`,
      why: "Dormir y despertar a la misma hora (±1h) maximiza hormona de crecimiento y enfoque.",
      accent: "from-indigo-500/20 via-[#101620] to-[#0b0d13] border-indigo-400/25",
      icon: <Moon className="w-5 h-5 text-indigo-400" />,
    },
  ];

  const canSwitchRole = availableModes.length > 1;

  return (
    <div className="min-h-[100dvh] bg-[#07080b] text-white pb-28 px-4 sm:px-2 max-w-2xl mx-auto select-none">
      {/* ── 1. INSTAGRAM TOP HANDLE BAR ── */}
      <header className="flex items-center justify-between py-2.5 px-1 border-b border-white/[0.06]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-display font-black text-lg sm:text-xl tracking-tight text-white truncate">
            {handleSlug}
          </span>
          <span className="px-2 py-0.5 rounded-full bg-cyan-400/15 border border-cyan-400/35 text-[9px] font-black uppercase tracking-widest text-cyan-300 shrink-0">
            90D ACTIVO
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCarnetModal(true)}
            className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/12 border border-white/10 flex items-center justify-center text-cyan-300 transition active:scale-95 cursor-pointer"
            title="Carnet Digital del Centro"
          >
            <QrCode className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowSettingsSheet(true)}
            className="relative w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/12 border border-white/10 flex items-center justify-center text-neutral-200 transition active:scale-95 cursor-pointer"
            title="Configuración y Cuenta"
          >
            <Settings className="w-4 h-4" />
            {canSwitchRole && (
              <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-amber-400 ring-2 ring-[#07080b]" />
            )}
          </button>
        </div>
      </header>

      {/* ── 2. INSTAGRAM BIO & STATS HEADER ── */}
      <section className="pt-5 pb-4 px-1 space-y-4">
        <div className="flex items-center gap-5 sm:gap-8">
          {/* Glowing 90-Day Avatar Ring */}
          <div className="relative shrink-0">
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full p-[3px] bg-gradient-to-tr from-cyan-400 via-emerald-400 to-amber-400 shadow-[0_0_25px_rgba(0,240,255,0.3)]">
              <div className="w-full h-full rounded-full bg-[#0d1018] border-2 border-[#07080b] flex items-center justify-center font-display font-black text-2xl text-white">
                {initials}
              </div>
            </div>
            <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-cyan-400 text-slate-950 text-[9px] font-black uppercase tracking-wider whitespace-nowrap shadow">
              Día {dayNumber}/90
            </span>
          </div>

          {/* 3 Iconic Instagram Counters */}
          <div className="flex-1 grid grid-cols-3 gap-2 text-center">
            <button
              type="button"
              onClick={() => setTab("goals")}
              className="p-2 rounded-2xl hover:bg-white/[0.04] transition cursor-pointer"
            >
              <p className="font-display font-black text-xl sm:text-2xl text-white tabular-nums leading-none">
                {dayNumber}
                <span className="text-xs text-neutral-400 font-bold">/90</span>
              </p>
              <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 mt-1 block">
                Días Ciclo
              </span>
            </button>

            <button
              type="button"
              onClick={() => router.push("/routines?reels=1")}
              className="p-2 rounded-2xl hover:bg-white/[0.04] transition cursor-pointer"
            >
              <p className="font-display font-black text-xl sm:text-2xl text-cyan-300 tabular-nums leading-none">
                {liftStats.totalSets}
              </p>
              <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 mt-1 block">
                Series
              </span>
            </button>

            <button
              type="button"
              onClick={() => setTab("coach")}
              className="p-2 rounded-2xl hover:bg-white/[0.04] transition cursor-pointer"
            >
              <p className="font-display font-black text-xl sm:text-2xl text-amber-300 tabular-nums leading-none">
                {weeklyReports.length || 4}
              </p>
              <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 mt-1 block">
                {weeklyReports.length > 0 ? "Cartas" : "Metas"}
              </span>
            </button>
          </div>
        </div>

        {/* Bio Text */}
        <div className="space-y-1">
          <h1 className="font-bold text-sm sm:text-base text-white">
            {profile.name}
          </h1>
          <p className="text-xs text-cyan-300 font-semibold">
            ⚡ Vital Fit Labs ·{" "}
            {activeRoutine?.name || "Atleta en Bloque de 90 Días"}
          </p>
          <p className="text-xs text-neutral-300 leading-relaxed">
            {weeklyReports[0]?.nextWeekFocus
              ? `🎯 Misión actual: ${weeklyReports[0].nextWeekFocus}`
              : `🎯 Meta 90D: ${currentWeightDisplay} kg → ${targetWeightDisplay} kg · Agua ${waterTarget}L/día · Sueño ${recovery.targetBedtime || "22:30"}`}
          </p>
        </div>

        {/* Instagram Action Buttons Row */}
        <div className="grid grid-cols-3 gap-2 pt-1">
          <button
            type="button"
            onClick={() =>
              window.dispatchEvent(new CustomEvent("open-social-create"))
            }
            className="py-2.5 px-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1 shadow-[0_0_18px_rgba(0,240,255,0.28)] transition active:scale-95 cursor-pointer"
          >
            <span>+ Registrar</span>
          </button>

          <button
            type="button"
            onClick={onOpenEdit}
            className="py-2.5 px-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 text-white font-bold text-xs uppercase tracking-wider transition active:scale-95 cursor-pointer"
          >
            Editar Perfil
          </button>

          <button
            type="button"
            onClick={() => router.push("/routines?reels=1")}
            className="py-2.5 px-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-emerald-300 font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1 transition active:scale-95 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-emerald-300 shrink-0" />
            <span>Entrenar</span>
          </button>
        </div>
      </section>

      {/* ── 3. INSTAGRAM 3-TAB WALL BAR ── */}
      <div className="grid grid-cols-3 border-y border-white/[0.08] sticky top-0 z-20 bg-[#07080b]/95 backdrop-blur-xl">
        {[
          {
            id: "goals" as const,
            label: "Pacto 90D",
            icon: <Grid className="w-4 h-4" />,
          },
          {
            id: "coach" as const,
            label: "Coach",
            icon: <Sparkles className="w-4 h-4" />,
          },
          {
            id: "records" as const,
            label: "Marcas",
            icon: <Trophy className="w-4 h-4" />,
          },
        ].map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                "py-3 flex items-center justify-center gap-1.5 text-xs font-black uppercase tracking-wider border-b-2 transition cursor-pointer",
                active
                  ? "border-cyan-400 text-white"
                  : "border-transparent text-neutral-500 hover:text-neutral-300",
              )}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* ── 4. WALL CONTENT ── */}
      <div className="pt-3 px-0.5">
        {tab === "goals" && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {goalTiles.map((tile, idx) => (
              <button
                key={tile.title}
                type="button"
                onClick={() => setSelectedGoalModal(idx)}
                className={cn(
                  "aspect-square rounded-2xl border bg-gradient-to-br p-3.5 flex flex-col justify-between text-left transition hover:scale-[1.01] active:scale-[0.98] cursor-pointer relative overflow-hidden group",
                  tile.accent,
                )}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="text-[9px] font-mono font-black uppercase tracking-widest text-neutral-300 bg-black/35 px-2 py-0.5 rounded-full">
                    {tile.tag}
                  </span>
                  {tile.icon}
                </div>

                <div className="space-y-0.5">
                  <p className="font-display font-black text-base sm:text-lg text-white leading-tight line-clamp-2">
                    {tile.headline}
                  </p>
                  <p className="text-[11px] font-bold text-neutral-300 truncate">
                    {tile.title}
                  </p>
                  <p className="text-[10px] text-neutral-400 truncate">
                    {tile.sub}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}

        {tab === "coach" && (
          <div className="space-y-3 pt-1">
            {weeklyReports.length === 0 ? (
              <div className="rounded-3xl border border-white/10 bg-[#10131c] p-6 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-cyan-400/15 border border-cyan-400/30 flex items-center justify-center text-cyan-300 mx-auto">
                  <Sparkles className="w-6 h-6" />
                </div>
                <h3 className="font-display font-black text-lg uppercase text-white">
                  Muro de Cartas de tu Coach
                </h3>
                <p className="text-xs text-neutral-400 max-w-sm mx-auto leading-relaxed">
                  Aquí aparecerán las evaluaciones semanales y misiones que tu
                  Entrenador publique en tu Ficha Técnica durante tus 90 días.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    window.dispatchEvent(new CustomEvent("open-ai-assistant"))
                  }
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-400 text-slate-950 font-black text-xs uppercase tracking-wider cursor-pointer active:scale-95 transition"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Hablar con mi Co-Piloto</span>
                </button>
              </div>
            ) : (
              weeklyReports.map((rep, idx) => (
                <div
                  key={`${rep.weekNumber}-${idx}`}
                  className="rounded-3xl border border-white/10 bg-[#10131c] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="px-2.5 py-0.5 rounded-full bg-cyan-400/15 border border-cyan-400/30 text-cyan-300 text-[10px] font-black uppercase tracking-widest">
                      Semana {rep.weekNumber} de 12
                    </span>
                    <span className="text-[11px] text-neutral-400 font-mono">
                      {rep.publishedAt?.slice(0, 10) || "Coach"}
                    </span>
                  </div>

                  {rep.nextWeekFocus && (
                    <h4 className="font-display font-black text-base uppercase text-white">
                      🎯 {rep.nextWeekFocus}
                    </h4>
                  )}

                  <p className="text-xs text-neutral-300 leading-relaxed">
                    {rep.trainerNotes}
                  </p>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/[0.06] text-center">
                    <div className="p-2 rounded-xl bg-black/30">
                      <span className="block text-[9px] text-neutral-400 uppercase">
                        Entreno
                      </span>
                      <span className="text-xs font-black text-emerald-400 font-mono">
                        {rep.trainingScore ?? 95}%
                      </span>
                    </div>
                    <div className="p-2 rounded-xl bg-black/30">
                      <span className="block text-[9px] text-neutral-400 uppercase">
                        Nutrición
                      </span>
                      <span className="text-xs font-black text-cyan-300 font-mono">
                        {rep.nutritionScore ?? 90}%
                      </span>
                    </div>
                    <div className="p-2 rounded-xl bg-black/30">
                      <span className="block text-[9px] text-neutral-400 uppercase">
                        Sueño
                      </span>
                      <span className="text-xs font-black text-indigo-300 font-mono">
                        {rep.recoveryScore ?? 90}%
                      </span>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {tab === "records" && (
          <div className="space-y-4 pt-1">
            {/* Top Gym Lifts */}
            <div className="rounded-3xl border border-white/10 bg-[#10131c] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-widest text-amber-300 flex items-center gap-1.5">
                  <Trophy className="w-4 h-4" />
                  Mejores Cargas Registradas
                </h3>
                <button
                  type="button"
                  onClick={() => router.push("/progress")}
                  className="text-[11px] font-bold text-cyan-300 flex items-center gap-0.5 cursor-pointer"
                >
                  <span>Evolución</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {liftStats.topLifts.length === 0 ? (
                <p className="text-xs text-neutral-400 py-2">
                  Completa tu primera serie en tu sesión guiada para desbloquear tu
                  muro de récords personales.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {liftStats.topLifts.map((item) => (
                    <div
                      key={item.name}
                      className="p-3 rounded-2xl bg-black/35 border border-white/[0.06]"
                    >
                      <p className="text-xs font-bold text-white truncate">
                        {item.name}
                      </p>
                      <p className="text-sm font-black font-mono text-cyan-300 mt-0.5 tabular-nums">
                        {item.weight > 0 ? `${item.weight} kg` : "Peso corp."} ×{" "}
                        {item.reps}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Fasted Weigh-ins */}
            <div className="rounded-3xl border border-white/10 bg-[#10131c] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-widest text-emerald-300 flex items-center gap-1.5">
                  <Scale className="w-4 h-4" />
                  Historial de Pesajes en Ayunas
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    window.dispatchEvent(
                      new CustomEvent("open-social-create", {
                        detail: { view: "biometrics" },
                      }),
                    )
                  }
                  className="px-2.5 py-1 rounded-lg bg-emerald-400/15 border border-emerald-400/30 text-emerald-300 text-[10px] font-black uppercase cursor-pointer"
                >
                  + Pesarme
                </button>
              </div>

              {weighIns.length === 0 ? (
                <p className="text-xs text-neutral-400">
                  Peso base actual: {profile.weight || "—"} kg.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {weighIns.slice(0, 6).map((w, idx) => (
                    <div
                      key={`${w.date}-${idx}`}
                      className="flex items-center justify-between py-2 px-3 rounded-xl bg-black/30 text-xs"
                    >
                      <span className="text-neutral-400 font-mono">
                        {w.date}
                      </span>
                      <span className="font-mono font-black text-white">
                        {w.weightKg} kg
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── GOAL TILE DETAIL MODAL (INSTAGRAM POST VIEW) ── */}
      <AnimatePresence>
        {selectedGoalModal !== null && goalTiles[selectedGoalModal] && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedGoalModal(null)}
              className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-md"
            />
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              className="fixed z-[85] inset-x-4 top-1/2 -translate-y-1/2 max-w-sm mx-auto rounded-[30px] border border-white/15 bg-[#10131c] p-6 text-white shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono font-black uppercase tracking-widest text-cyan-300 bg-cyan-400/15 px-2.5 py-1 rounded-full">
                  {goalTiles[selectedGoalModal].tag}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedGoalModal(null)}
                  className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-neutral-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-1">
                <p className="text-xs font-bold uppercase text-neutral-400">
                  {goalTiles[selectedGoalModal].title}
                </p>
                <h3 className="font-display font-black text-3xl text-white">
                  {goalTiles[selectedGoalModal].headline}
                </h3>
                <p className="text-xs font-semibold text-cyan-300">
                  {goalTiles[selectedGoalModal].sub}
                </p>
              </div>
              <p className="text-xs text-neutral-300 leading-relaxed bg-black/30 border border-white/[0.06] rounded-2xl p-3.5">
                {goalTiles[selectedGoalModal].why}
              </p>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* ── INSTAGRAM GEAR (⚙️) SETTINGS SHEET (HIDES ALL TECHNICAL ADMIN FORMS) ── */}
      <AnimatePresence>
        {showSettingsSheet && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowSettingsSheet(false)}
              className="fixed inset-0 z-[80] bg-black/80 backdrop-blur-md"
            />
            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 28, stiffness: 320 }}
              className="fixed z-[85] inset-x-0 bottom-0 lg:bottom-auto lg:top-1/2 lg:-translate-y-1/2 max-w-md mx-auto rounded-t-[32px] lg:rounded-[32px] border-t lg:border border-white/15 bg-[#0c0f16] p-5 pb-[max(1.75rem,env(safe-area-inset-bottom))] text-white shadow-2xl space-y-3 max-h-[88dvh] overflow-y-auto"
            >
              <div className="flex items-center justify-between pb-3 border-b border-white/10">
                <div>
                  <h3 className="font-display font-black uppercase tracking-wider text-base text-white">
                    Configuración y Cuenta
                  </h3>
                  <p className="text-[11px] text-neutral-400">{profile.email}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSettingsSheet(false)}
                  className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center text-neutral-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Role Switcher when Trainer/Admin is viewing Athlete Mode */}
              {canSwitchRole && (
                <div className="rounded-2xl border border-amber-400/25 bg-amber-500/[0.07] p-3.5 space-y-2">
                  <p className="text-[10px] font-black uppercase tracking-widest text-amber-300 flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5" />
                    Cambiar Modo de Trabajo
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {availableModes.map((m) => {
                      const isCurrent = activeMode === m;
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() => {
                            setShowSettingsSheet(false);
                            setActiveMode(m, true);
                          }}
                          className={cn(
                            "py-2 px-3 rounded-xl text-xs font-black uppercase tracking-wider border transition cursor-pointer flex items-center justify-center gap-1.5",
                            isCurrent
                              ? "bg-cyan-400 text-slate-950 border-cyan-400"
                              : "bg-black/40 border-white/10 text-neutral-300 hover:text-white",
                          )}
                        >
                          {isCurrent && <Check className="w-3.5 h-3.5" />}
                          <span>
                            {m === "client"
                              ? "⚡ Atleta"
                              : m === "trainer"
                                ? "🏋️ Coach"
                                : "👑 Admin"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowSettingsSheet(false);
                    onOpenEdit();
                  }}
                  className="w-full flex items-center justify-between p-3.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-xs font-bold text-white transition cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <UserCog className="w-4 h-4 text-cyan-400" />
                    Editar datos personales y lesiones
                  </span>
                  <ChevronRight className="w-4 h-4 text-neutral-500" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowSettingsSheet(false);
                    onOpenPassword();
                  }}
                  className="w-full flex items-center justify-between p-3.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-xs font-bold text-white transition cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <KeyRound className="w-4 h-4 text-amber-400" />
                    Cambiar contraseña
                  </span>
                  <ChevronRight className="w-4 h-4 text-neutral-500" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowSettingsSheet(false);
                    window.dispatchEvent(new CustomEvent("open-settings"));
                  }}
                  className="w-full flex items-center justify-between p-3.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] text-xs font-bold text-white transition cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Palette className="w-4 h-4 text-purple-400" />
                    Apariencia y tema visual
                  </span>
                  <ChevronRight className="w-4 h-4 text-neutral-500" />
                </button>
              </div>

              {/* Compact Push Notifications Block */}
              {isPushSupported && (
                <div className="rounded-2xl bg-white/[0.04] border border-white/[0.06] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white flex items-center gap-2">
                      <Bell className="w-4 h-4 text-emerald-400" />
                      Recordatorios en este dispositivo
                    </span>
                    {pushPermission === "granted" && notifPrefs ? (
                      <button
                        type="button"
                        onClick={() =>
                          onToggleNotifications(!notifPrefs.enabled)
                        }
                        className={cn(
                          "px-2.5 py-1 rounded-full text-[10px] font-black uppercase cursor-pointer",
                          notifPrefs.enabled
                            ? "bg-emerald-400 text-slate-950"
                            : "bg-white/10 text-neutral-400",
                        )}
                      >
                        {notifPrefs.enabled ? "Activas" : "Pausadas"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={notifLoading}
                        onClick={onEnableNotifications}
                        className="px-3 py-1 rounded-full bg-cyan-400 text-slate-950 text-[10px] font-black uppercase cursor-pointer"
                      >
                        Activar
                      </button>
                    )}
                  </div>
                  {pushPermission === "granted" && (
                    <button
                      type="button"
                      disabled={notifLoading}
                      onClick={onSendTestNotification}
                      className="text-[11px] font-semibold text-cyan-300 hover:underline cursor-pointer"
                    >
                      Enviar notificación de prueba
                    </button>
                  )}
                  {notifMessage && (
                    <p className="text-[11px] text-neutral-400">
                      {notifMessage}
                    </p>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setShowSettingsSheet(false);
                  onLogout();
                }}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl bg-rose-500/12 hover:bg-rose-500/20 border border-rose-500/25 text-rose-400 text-xs font-black uppercase tracking-wider transition cursor-pointer mt-2"
              >
                <LogOut className="w-4 h-4" />
                <span>Cerrar Sesión</span>
              </button>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* ── DIGITAL GYM PASS MODAL ── */}
      <GymCarnetModal
        isOpen={showCarnetModal}
        onClose={() => setShowCarnetModal(false)}
        currentTier={planTier}
        onSelectTier={setPlanTier}
      />
    </div>
  );
}
