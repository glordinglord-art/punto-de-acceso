'use client';

import { useMemo } from 'react';
import { Plus, Minus, Droplets, Moon, Scale, CheckCircle2, Check } from 'lucide-react';
import type { User } from '@/shared/types/common.types';
import { cn, getLocalDateString } from '@/shared/lib/utils';

interface FitiaHabitCardsProps {
  waterGlasses: number;
  targetWaterLiters?: number;
  onWaterDelta: (delta: number) => void;
  onQuickCheckSleep?: () => void;
  updatingWater?: boolean;
  user?: Partial<User> | null;
}

interface SleepRecord {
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

export function FitiaHabitCards({
  waterGlasses = 0,
  targetWaterLiters = 3.0,
  onWaterDelta,
  onQuickCheckSleep,
  user,
}: FitiaHabitCardsProps) {
  const todayStr = getLocalDateString();
  const currentWaterLiters = Number(((waterGlasses * 250) / 1000).toFixed(2));
  const targetGlasses = Math.max(8, Math.round(targetWaterLiters * 4));
  const waterPct = Math.min(
    100,
    Math.round((currentWaterLiters / Math.max(targetWaterLiters, 1)) * 100),
  );

  const anamnesis =
    user?.anamnesisData && typeof user.anamnesisData === 'object'
      ? (user.anamnesisData as {
          heroPact?: {
            pillars?: {
              recovery?: { targetBedtime?: string; targetWakeTime?: string };
            };
            objectives?: {
              biometric?: { targetWeightKg?: number };
            };
          };
          sleepLogs?: SleepRecord[];
          fastedWeighIns?: WeighInRecord[];
        })
      : {};

  const sleepLogs = useMemo(
    () => (Array.isArray(anamnesis.sleepLogs) ? anamnesis.sleepLogs : []),
    [anamnesis.sleepLogs],
  );
  const todaySleep = sleepLogs.find((s) => s.date === todayStr) || null;
  const lastSleep =
    sleepLogs.length > 0 ? sleepLogs[sleepLogs.length - 1] : null;

  const sleepDaysThisWeek = useMemo(() => {
    const now = new Date();
    const jsDay = now.getDay();
    const mondayOffset = jsDay === 0 ? -6 : 1 - jsDay;
    const monday = new Date(now);
    monday.setDate(now.getDate() + mondayOffset);
    const weekDates = new Set<string>();
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      weekDates.add(getLocalDateString(d));
    }
    const uniqueLogged = new Set<string>();
    sleepLogs.forEach((s) => {
      if (s.date && weekDates.has(s.date)) {
        uniqueLogged.add(s.date);
      }
    });
    return uniqueLogged.size;
  }, [sleepLogs]);

  const weighIns = Array.isArray(anamnesis.fastedWeighIns)
    ? anamnesis.fastedWeighIns
    : [];
  const lastWeighIn =
    weighIns.length > 0 ? weighIns[weighIns.length - 1] : null;

  const targetBedtime =
    anamnesis.heroPact?.pillars?.recovery?.targetBedtime || '22:30';
  const targetWakeTime =
    anamnesis.heroPact?.pillars?.recovery?.targetWakeTime || '06:00';
  const currentWeightKg = lastWeighIn?.weightKg || user?.weight || null;
  const targetWeightKg =
    anamnesis.heroPact?.objectives?.biometric?.targetWeightKg || null;

  const openBiometricsSheet = () => {
    window.dispatchEvent(
      new CustomEvent('open-social-create', { detail: { view: 'biometrics' } }),
    );
  };

  return (
    <div className="space-y-3.5">
      {/* ── CARD 1: AGUA 1-TOQUE (HIDRATACIÓN INSTANTÁNEA) ─────────────── */}
      <div className="w-full rounded-[26px] bg-[#12141a] border border-white/[0.08] p-4 shadow-lg space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center text-sky-300 shrink-0">
              <Droplets className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-display font-black text-base uppercase tracking-wide text-white leading-none">
                Hidratación Hoy
              </h3>
              <p className="text-xs font-mono text-sky-300 font-bold mt-1 tabular-nums">
                {currentWaterLiters} / {targetWaterLiters} L{' '}
                <span className="text-neutral-400 font-normal">
                  ({waterGlasses}/{targetGlasses} vasos)
                </span>
              </p>
            </div>
          </div>

          <span className="text-xs font-mono font-black text-cyan-300 bg-cyan-400/12 border border-cyan-400/25 px-2.5 py-1 rounded-full tabular-nums">
            {waterPct}%
          </span>
        </div>

        {/* Progress Bar */}
        <div className="w-full h-2 bg-white/[0.07] rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-sky-400 to-cyan-300 rounded-full transition-all duration-200 shadow-[0_0_10px_rgba(0,240,255,0.5)]"
            style={{ width: `${waterPct}%` }}
          />
        </div>

        {/* 3 Ergonomic Thumb Buttons (Zero network lockout — instant multi-tap) */}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            disabled={waterGlasses <= 0}
            onClick={() => onWaterDelta(-1)}
            className="h-12 rounded-2xl bg-[#1b1f2a] active:bg-white/10 disabled:opacity-30 border border-white/[0.06] text-neutral-200 flex items-center justify-center gap-1 font-bold text-xs transition active:scale-95 cursor-pointer"
            aria-label="Restar 250 ml"
          >
            <Minus className="w-4 h-4" />
            <span>250 ml</span>
          </button>

          <button
            type="button"
            onClick={() => onWaterDelta(1)}
            className="h-12 rounded-2xl bg-sky-400 hover:bg-sky-300 text-slate-950 flex items-center justify-center gap-1 font-black text-xs uppercase tracking-wider shadow-[0_0_18px_rgba(56,189,248,0.3)] transition active:scale-95 cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[2.8]" />
            <span>250 ml</span>
          </button>

          <button
            type="button"
            onClick={() => onWaterDelta(2)}
            className="h-12 rounded-2xl bg-sky-500/18 hover:bg-sky-500/25 border border-sky-400/35 text-sky-200 flex items-center justify-center gap-1 font-black text-xs uppercase tracking-wider transition active:scale-95 cursor-pointer"
          >
            <Plus className="w-4 h-4 stroke-[2.6]" />
            <span>500 ml</span>
          </button>
        </div>
      </div>

      {/* ── CARD 2: SUEÑO ±1H (1-TOQUE) & PESAJE EN AYUNAS ─────── */}
      <div className="grid grid-cols-2 gap-3">
        {/* Sleep Tile with 1-Tap Circadian Check-In */}
        <div
          className={cn(
            'rounded-[24px] bg-[#12141a] border p-4 text-left flex flex-col justify-between min-h-[144px] transition',
            todaySleep ? 'border-emerald-400/30' : 'border-white/[0.08]',
          )}
        >
          <div className="flex items-center justify-between w-full">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/15 border border-indigo-400/30 flex items-center justify-center text-indigo-300">
              <Moon className="w-4 h-4" />
            </div>
            <span
              className={cn(
                'px-2 py-0.5 rounded-full text-[10px] font-mono font-black',
                todaySleep
                  ? 'bg-emerald-400/15 text-emerald-300 border border-emerald-400/30'
                  : 'bg-indigo-400/15 text-indigo-300',
              )}
            >
              {sleepDaysThisWeek}/7 días
            </span>
          </div>

          <div
            onClick={openBiometricsSheet}
            className="mt-2.5 cursor-pointer group"
          >
            <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
              Sueño (±1h)
            </p>
            <p className="font-display font-black text-lg text-white leading-tight mt-0.5 tabular-nums group-hover:text-indigo-200 transition">
              {todaySleep
                ? `${todaySleep.hoursSlept} h hoy`
                : lastSleep
                  ? `${lastSleep.hoursSlept} h últ.`
                  : `${targetBedtime}`}
            </p>
            <p className="text-[10px] text-neutral-400 truncate mt-0.5">
              Meta: {targetBedtime} - {targetWakeTime}
            </p>
          </div>

          {todaySleep ? (
            <button
              type="button"
              onClick={openBiometricsSheet}
              className="mt-2.5 w-full py-1.5 px-2.5 rounded-xl bg-emerald-400/12 border border-emerald-400/25 text-emerald-300 text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1 cursor-pointer active:scale-95 transition"
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>Cumplido · Editar</span>
            </button>
          ) : onQuickCheckSleep ? (
            <div className="mt-2.5 flex items-center gap-1.5">
              <button
                type="button"
                onClick={onQuickCheckSleep}
                className="flex-1 py-2 px-2 rounded-xl bg-indigo-400 hover:bg-indigo-300 text-slate-950 text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1 shadow-[0_0_14px_rgba(129,140,248,0.3)] cursor-pointer active:scale-95 transition"
              >
                <Check className="w-3.5 h-3.5 stroke-[2.8] shrink-0" />
                <span>Cumplí</span>
              </button>
              <button
                type="button"
                onClick={openBiometricsSheet}
                className="py-2 px-2 rounded-xl bg-white/[0.06] hover:bg-white/10 text-neutral-300 text-[10px] font-bold cursor-pointer active:scale-95 transition"
                title="Registrar otra hora"
              >
                Hora
              </button>
            </div>
          ) : null}
        </div>

        {/* Fasted Weight Tile */}
        <button
          type="button"
          onClick={openBiometricsSheet}
          className="rounded-[24px] bg-[#12141a] border border-white/[0.08] p-4 text-left flex flex-col justify-between min-h-[144px] transition active:scale-[0.97] cursor-pointer"
        >
          <div className="flex items-center justify-between w-full">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center text-emerald-300">
              <Scale className="w-4 h-4" />
            </div>
            <span className="px-2 py-0.5 rounded-full bg-emerald-400/15 text-emerald-300 text-[10px] font-black uppercase">
              + Pesar
            </span>
          </div>

          <div className="mt-2.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
              Peso Ayunas
            </p>
            <p className="font-display font-black text-lg text-white leading-tight mt-0.5 tabular-nums">
              {currentWeightKg ? `${currentWeightKg} kg` : 'Registrar'}
            </p>
            <p className="text-[10px] text-neutral-400 truncate mt-0.5">
              {targetWeightKg
                ? `Meta 90D: ${targetWeightKg} kg`
                : 'Seguimiento 90 días'}
            </p>
          </div>

          <div className="mt-2.5 w-full py-1.5 px-2.5 rounded-xl bg-white/[0.04] border border-white/[0.07] text-neutral-300 text-[10px] font-bold uppercase tracking-wider text-center">
            Registrar hoy
          </div>
        </button>
      </div>
    </div>
  );
}
