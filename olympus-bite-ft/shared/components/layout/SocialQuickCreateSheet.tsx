"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  X,
  Camera,
  Droplets,
  Scale,
  Moon,
  Sparkles,
  Play,
  Plus,
  Minus,
  Check,
  ChevronLeft,
} from "lucide-react";
import { toast } from "react-hot-toast";
import { useAuth } from "@/features/auth/hooks/useAuth";
import { dashboardService } from "@/features/dashboard/services/dashboard.service";
import { clientsService } from "@/features/clients/services/clients.service";
import { FoodScanner } from "@/features/meals/components/FoodScanner";
import { cn, getLocalDateString } from "@/shared/lib/utils";
import { hapticTap, hapticMedium } from "@/shared/lib/haptics";

type SheetView = "hub" | "meal" | "biometrics";

export interface OpenSocialCreateDetail {
  view?: SheetView;
  mealType?: string;
}

function guessMealTypeByHour(): string {
  const hour = new Date().getHours();
  if (hour < 11) return "breakfast";
  if (hour < 16) return "lunch";
  if (hour >= 19) return "dinner";
  return "snack";
}

export function SocialQuickCreateSheet() {
  const { user, updateUser } = useAuth();
  const router = useRouter();

  const [isOpen, setIsOpen] = useState(false);
  const [view, setView] = useState<SheetView>("hub");
  const [mealType, setMealType] = useState<string>(guessMealTypeByHour);

  // Quick Water State (Instant Optimistic Multi-Tap)
  const [waterGlasses, setWaterGlasses] = useState<number>(0);
  const waterGlassesRef = useRef<number>(0);
  const waterSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Quick Weight & Sleep State
  const defaultUnit: "kg" | "lbs" =
    user?.weightUnitPreference === "lbs" ? "lbs" : "kg";
  const [weightUnit, setWeightUnit] = useState<"kg" | "lbs">(defaultUnit);
  const [weightInput, setWeightInput] = useState<string>("");
  const [savingWeight, setSavingWeight] = useState(false);

  const anamnesisObj =
    user?.anamnesisData && typeof user.anamnesisData === "object"
      ? (user.anamnesisData as {
          heroPact?: {
            pillars?: {
              nutrition?: { waterLitersTarget?: number };
              recovery?: { targetBedtime?: string; targetWakeTime?: string };
            };
          };
        })
      : undefined;
  const pactRecovery = anamnesisObj?.heroPact?.pillars?.recovery || {};
  const pactWaterTarget = anamnesisObj?.heroPact?.pillars?.nutrition?.waterLitersTarget;
  const [bedtime, setBedtime] = useState<string>(
    pactRecovery.targetBedtime || "22:30",
  );
  const [wakeTime, setWakeTime] = useState<string>(
    pactRecovery.targetWakeTime || "06:00",
  );
  const [savingSleep, setSavingSleep] = useState(false);

  const todayStr = getLocalDateString();

  const syncTodayWater = useCallback(async () => {
    if (!user) return;
    try {
      const res = await dashboardService.getClientDashboard(user.id);
      if (res?.data && typeof res.data.waterGlasses === "number") {
        waterGlassesRef.current = res.data.waterGlasses;
        setWaterGlasses(res.data.waterGlasses);
      }
    } catch {
      // Non-blocking
    }
  }, [user]);

  useEffect(() => {
    const handleOpen = (ev: Event) => {
      const custom = ev as CustomEvent<OpenSocialCreateDetail | undefined>;
      const nextView = custom.detail?.view || "hub";
      const nextMeal = custom.detail?.mealType || guessMealTypeByHour();
      setView(nextView);
      setMealType(nextMeal);
      if (user?.weight) {
        const w =
          defaultUnit === "lbs"
            ? Number((user.weight * 2.20462).toFixed(1))
            : Number(user.weight.toFixed(1));
        setWeightInput(String(w));
      }
      setWeightUnit(defaultUnit);
      setBedtime(pactRecovery.targetBedtime || "22:30");
      setWakeTime(pactRecovery.targetWakeTime || "06:00");
      setIsOpen(true);
      syncTodayWater();
    };

    window.addEventListener("open-social-create", handleOpen);
    return () => window.removeEventListener("open-social-create", handleOpen);
  }, [
    user,
    defaultUnit,
    pactRecovery.targetBedtime,
    pactRecovery.targetWakeTime,
    syncTodayWater,
  ]);

  const notifyDataUpdated = () => {
    window.dispatchEvent(new CustomEvent("vitalfit:data-updated"));
  };

  const handleWaterDelta = (delta: number) => {
    if (!user) return;
    hapticTap();
    const prev = waterGlassesRef.current;
    const next = Math.max(0, Math.min(24, prev + delta));
    if (next === prev) return;
    waterGlassesRef.current = next;
    setWaterGlasses(next);

    if (waterSyncTimerRef.current) {
      clearTimeout(waterSyncTimerRef.current);
    }
    const userId = user.id;
    waterSyncTimerRef.current = setTimeout(() => {
      void dashboardService
        .updateWater(userId, todayStr, waterGlassesRef.current)
        .then(() => {
          notifyDataUpdated();
        })
        .catch(() => {
          toast.error("No se pudo guardar el agua");
        });
    }, 260);
  };

  const handleSaveWeight = async () => {
    if (!user || savingWeight) return;
    const num = parseFloat(weightInput);
    if (!num || num <= 20) {
      toast.error("Ingresa un peso válido");
      return;
    }
    hapticMedium();
    setSavingWeight(true);
    try {
      const res = await clientsService.logWeeklyWeighIn(user.id, {
        weight: num,
        unit: weightUnit,
        date: todayStr,
      });
      if (res?.data?.user) {
        updateUser(res.data.user);
      }
      notifyDataUpdated();
      toast.success(`⚖️ Peso en ayunas (${num} ${weightUnit}) guardado`);
      setIsOpen(false);
    } catch {
      toast.error("No se pudo registrar el peso");
    } finally {
      setSavingWeight(false);
    }
  };

  const calcSleepHours = (bed: string, wake: string) => {
    const [bh, bm] = bed.split(":").map(Number);
    const [wh, wm] = wake.split(":").map(Number);
    const bMin = (bh || 0) * 60 + (bm || 0);
    const wMin = (wh || 0) * 60 + (wm || 0);
    const diff = wMin >= bMin ? wMin - bMin : 1440 - bMin + wMin;
    return Number((diff / 60).toFixed(1));
  };

  const handleSaveSleep = async () => {
    if (!user || savingSleep) return;
    hapticMedium();
    setSavingSleep(true);
    try {
      const hoursSlept = calcSleepHours(bedtime, wakeTime);
      const res = await clientsService.logSleepRegularity(user.id, {
        date: todayStr,
        bedtime,
        wakeTime,
        hoursSlept,
      });
      if (res?.data?.user) {
        updateUser(res.data.user);
      }
      notifyDataUpdated();
      toast.success(`🌙 Sueño registrado (${hoursSlept} h)`);
      setIsOpen(false);
    } catch {
      toast.error("No se pudo guardar el sueño");
    } finally {
      setSavingSleep(false);
    }
  };

  if (!user) return null;

  const targetWaterLiters =
    Number(pactWaterTarget) ||
    Number(((((user.weight || 72) * 35 + 500) / 1000)).toFixed(1));
  const currentLiters = Number((waterGlasses * 0.25).toFixed(2));
  const sleepPreviewHours = calcSleepHours(bedtime, wakeTime);

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Obsidian Glass Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setIsOpen(false)}
            className="fixed inset-0 z-[75] bg-black/80 backdrop-blur-md"
          />

          {/* Bottom Sheet on Mobile / Centered Modal on Desktop */}
          <motion.div
            initial={{ y: "100%", opacity: 0.6 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: "100%", opacity: 0 }}
            transition={{ type: "spring", damping: 28, stiffness: 320 }}
            className={cn(
              "fixed z-[80] left-0 right-0 bottom-0 mx-auto w-full max-w-lg",
              "lg:bottom-auto lg:top-1/2 lg:-translate-y-1/2",
              "rounded-t-[32px] lg:rounded-[32px] border-t lg:border border-white/15 bg-[#0b0d13]/98 text-white shadow-[0_-20px_70px_rgba(0,0,0,0.95)]",
              "max-h-[90dvh] flex flex-col overflow-hidden",
            )}
          >
            {/* Mobile Drag Handle */}
            <div className="flex justify-center pt-2.5 pb-1 lg:hidden">
              <div className="h-1.5 w-11 rounded-full bg-white/15" />
            </div>

            {/* Header */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.08] shrink-0">
              <div className="flex items-center gap-2.5">
                {view !== "hub" && (
                  <button
                    type="button"
                    onClick={() => setView("hub")}
                    className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/12 flex items-center justify-center text-neutral-300 hover:text-white transition cursor-pointer active:scale-95"
                    aria-label="Volver"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                )}
                <div>
                  <h3 className="font-display font-black uppercase tracking-wider text-base text-white leading-none">
                    {view === "hub" && "Acción Rápida · 1 Toque"}
                    {view === "meal" && "Capturar Comida · Foto o Voz"}
                    {view === "biometrics" && "Peso en Ayunas & Sueño ±1h"}
                  </h3>
                  <p className="text-[11px] text-neutral-400 mt-0.5">
                    {view === "hub" && "Registra en menos de 3 segundos sin salir de tu flujo"}
                    {view === "meal" && "Sube foto, dicta por voz o escribe tus alimentos"}
                    {view === "biometrics" && "Actualiza tus indicadores clave de 90 días"}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/12 border border-white/10 flex items-center justify-center text-neutral-400 hover:text-white transition cursor-pointer active:scale-95"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 overflow-y-auto space-y-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
              {view === "hub" && (
                <>
                  {/* Primary Hero Dual Grid: Meal Camera & Reels Workout */}
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setView("meal")}
                      className="group relative overflow-hidden rounded-[24px] border border-cyan-400/35 bg-gradient-to-br from-cyan-500/20 via-[#121622] to-[#0d1018] p-4 text-left transition active:scale-[0.98] hover:border-cyan-400 cursor-pointer"
                    >
                      <div className="w-11 h-11 rounded-2xl bg-cyan-400 text-slate-950 flex items-center justify-center shadow-[0_0_20px_rgba(0,240,255,0.4)] mb-3 group-hover:scale-105 transition">
                        <Camera className="w-5 h-5 stroke-[2.4]" />
                      </div>
                      <p className="font-display font-black uppercase text-sm tracking-wide text-white">
                        Foto / Voz Comida
                      </p>
                      <p className="text-[11px] text-neutral-400 mt-0.5">
                        Escáner IA instantáneo
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsOpen(false);
                        window.dispatchEvent(new CustomEvent("open-workout-reels"));
                        router.push("/routines?reels=1");
                      }}
                      className="group relative overflow-hidden rounded-[24px] border border-emerald-400/35 bg-gradient-to-br from-emerald-500/20 via-[#121622] to-[#0d1018] p-4 text-left transition active:scale-[0.98] hover:border-emerald-400 cursor-pointer"
                    >
                      <div className="w-11 h-11 rounded-2xl bg-emerald-400 text-slate-950 flex items-center justify-center shadow-[0_0_20px_rgba(52,211,153,0.4)] mb-3 group-hover:scale-105 transition">
                        <Play className="w-5 h-5 fill-slate-950 stroke-[2.2]" />
                      </div>
                      <p className="font-display font-black uppercase text-sm tracking-wide text-white">
                        Entrenar Ahora
                      </p>
                      <p className="text-[11px] text-neutral-400 mt-0.5">
                        Sesión guiada a 1 mano
                      </p>
                    </button>
                  </div>

                  {/* Instant 1-Tap Water Bar (Zero page navigation) */}
                  <div className="rounded-[24px] border border-white/10 bg-[#12151e] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-400">
                          <Droplets className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="text-xs font-black uppercase tracking-wider text-white">
                            Hidratación de Hoy
                          </p>
                          <p className="text-[11px] text-sky-300 font-mono font-bold tabular-nums">
                            {currentLiters} L / {targetWaterLiters} L ({waterGlasses} vasos)
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleWaterDelta(-1)}
                          disabled={waterGlasses <= 0}
                          className="w-9 h-9 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 flex items-center justify-center text-neutral-300 disabled:opacity-35 transition active:scale-95 cursor-pointer"
                          aria-label="Restar un vaso"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleWaterDelta(1)}
                          className="px-3.5 h-9 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center gap-1 shadow-[0_0_16px_rgba(56,189,248,0.35)] transition active:scale-95 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5 stroke-[2.8]" />
                          <span>250 ml</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleWaterDelta(2)}
                          className="px-3 h-9 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 font-black text-xs uppercase tracking-wider transition active:scale-95 cursor-pointer"
                        >
                          +500 ml
                        </button>
                      </div>
                    </div>

                    {/* Thin Progress Bar */}
                    <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-sky-400 to-cyan-300 transition-all duration-300"
                        style={{
                          width: `${Math.min(100, Math.round((currentLiters / Math.max(1, targetWaterLiters)) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>

                  {/* Secondary Quick Actions: Sleep/Weight & Co-Pilot */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setView("biometrics")}
                      className="flex items-center gap-3 rounded-2xl border border-white/10 bg-[#12151e] hover:bg-white/[0.06] p-3.5 text-left transition active:scale-[0.98] cursor-pointer"
                    >
                      <div className="w-10 h-10 rounded-xl bg-indigo-500/15 border border-indigo-400/30 flex items-center justify-center text-indigo-300 shrink-0">
                        <Moon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-black uppercase tracking-wider text-white truncate">
                          Sueño ±1h & Peso
                        </p>
                        <p className="text-[11px] text-neutral-400 truncate">
                          Registra tu descanso o pesaje
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsOpen(false);
                        window.dispatchEvent(new CustomEvent("open-ai-assistant"));
                      }}
                      className="flex items-center gap-3 rounded-2xl border border-cyan-500/25 bg-cyan-500/[0.07] hover:bg-cyan-500/15 p-3.5 text-left transition active:scale-[0.98] cursor-pointer"
                    >
                      <div className="w-10 h-10 rounded-xl bg-cyan-400/20 border border-cyan-400/40 flex items-center justify-center text-cyan-300 shrink-0">
                        <Sparkles className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-black uppercase tracking-wider text-cyan-200 truncate">
                          Co-Piloto 90 Días
                        </p>
                        <p className="text-[11px] text-neutral-400 truncate">
                          Pregunta qué comer o entrenar
                        </p>
                      </div>
                    </button>
                  </div>
                </>
              )}

              {view === "meal" && (
                <div className="space-y-3">
                  {/* Meal Type Selector Pills */}
                  <div className="grid grid-cols-4 gap-1.5">
                    {[
                      { id: "breakfast", label: "🌅 Desayuno" },
                      { id: "lunch", label: "☀️ Almuerzo" },
                      { id: "dinner", label: "🌙 Cena" },
                      { id: "snack", label: "⚡ Snack" },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setMealType(m.id)}
                        className={cn(
                          "py-2 px-1.5 rounded-xl text-[11px] font-bold border transition cursor-pointer truncate",
                          mealType === m.id
                            ? "bg-cyan-400 text-slate-950 border-cyan-400 font-black"
                            : "bg-white/[0.04] border-white/10 text-neutral-400 hover:text-white",
                        )}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <FoodScanner
                    userId={user.id}
                    defaultMealType={mealType}
                    onMealSaved={() => {
                      notifyDataUpdated();
                      setIsOpen(false);
                      toast.success("🍽️ Comida agregada a tu día");
                    }}
                  />
                </div>
              )}

              {view === "biometrics" && (
                <div className="space-y-4">
                  {/* Sleep Card */}
                  <div className="rounded-[24px] border border-indigo-400/25 bg-indigo-500/[0.07] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
                        <Moon className="w-4 h-4" />
                        Sueño de Anoche (±1h)
                      </span>
                      <span className="text-xs font-mono font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 rounded-full">
                        {sleepPreviewHours} h
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="p-2.5 rounded-xl bg-black/40 border border-white/10">
                        <label className="block text-[10px] font-bold uppercase text-neutral-400 mb-1">
                          Me acosté
                        </label>
                        <input
                          type="time"
                          value={bedtime}
                          onChange={(e) => setBedtime(e.target.value)}
                          className="w-full bg-transparent text-base font-bold text-white focus:outline-none"
                        />
                      </div>
                      <div className="p-2.5 rounded-xl bg-black/40 border border-white/10">
                        <label className="block text-[10px] font-bold uppercase text-neutral-400 mb-1">
                          Me levanté
                        </label>
                        <input
                          type="time"
                          value={wakeTime}
                          onChange={(e) => setWakeTime(e.target.value)}
                          className="w-full bg-transparent text-base font-bold text-white focus:outline-none"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={savingSleep}
                      onClick={handleSaveSleep}
                      className="w-full py-3 rounded-2xl bg-indigo-400 hover:bg-indigo-300 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition active:scale-[0.98] disabled:opacity-50 cursor-pointer"
                    >
                      <Check className="w-4 h-4 stroke-[2.6]" />
                      <span>
                        {savingSleep ? "Guardando..." : "Guardar Sueño de Hoy"}
                      </span>
                    </button>
                  </div>

                  {/* Fasted Weigh-In Card */}
                  <div className="rounded-[24px] border border-emerald-400/25 bg-emerald-500/[0.06] p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                        <Scale className="w-4 h-4" />
                        Peso en Ayunas
                      </span>
                      <div className="flex rounded-lg bg-black/40 p-0.5 border border-white/10">
                        {(["kg", "lbs"] as const).map((u) => (
                          <button
                            key={u}
                            type="button"
                            onClick={() => setWeightUnit(u)}
                            className={cn(
                              "px-2 py-0.5 rounded-md text-[10px] font-black uppercase transition cursor-pointer",
                              weightUnit === u
                                ? "bg-emerald-400 text-slate-950"
                                : "text-neutral-400",
                            )}
                          >
                            {u}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <div className="flex-1 px-3.5 py-2.5 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between">
                        <input
                          type="number"
                          step="0.1"
                          inputMode="decimal"
                          value={weightInput}
                          onChange={(e) => setWeightInput(e.target.value)}
                          placeholder={weightUnit === "lbs" ? "165.0" : "75.0"}
                          className="w-full bg-transparent text-xl font-black font-mono text-white focus:outline-none tabular-nums"
                        />
                        <span className="text-xs font-bold uppercase text-neutral-400 ml-2">
                          {weightUnit}
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled={savingWeight}
                        onClick={handleSaveWeight}
                        className="px-5 py-3.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-black text-xs uppercase tracking-wider transition active:scale-95 disabled:opacity-50 cursor-pointer shrink-0"
                      >
                        {savingWeight ? "..." : "Guardar"}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
