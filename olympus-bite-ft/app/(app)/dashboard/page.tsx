'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/features/auth/hooks/useAuth';
import { Header } from '@/shared/components/layout/Header';
import { Avatar } from '@/shared/components/ui/Avatar';
import { ClientDashboardView } from '@/features/dashboard/components/ClientDashboardView';
import { RecentActivity } from '@/features/dashboard/components/RecentActivity';
import { ClientProfileModal } from '@/features/clients/components/ClientProfileModal';
import { dashboardService } from '@/features/dashboard/services/dashboard.service';
import { clientsService } from '@/features/clients/services/clients.service';
import type {
  ClientOverview,
  DashboardStats,
} from '@/features/dashboard/types/dashboard.types';
import type { User } from '@/shared/types/common.types';
import { cn, getLocalDateString } from '@/shared/lib/utils';
import {
  Lock,
  Target,
  Droplets,
  Moon,
  Dumbbell,
  Clock,
  CalendarCheck,
  Search,
  Sparkles,
  Ruler,
  MessageCircle,
  Utensils,
} from 'lucide-react';
import Link from 'next/link';

type FichaTab =
  | 'pact'
  | 'compliance'
  | 'assessments'
  | 'progress'
  | 'ai'
  | 'evolution';

type TriageFilter = 'all' | 'attention' | 'report_due' | 'on_track';

interface SleepLogEntry {
  date?: string;
  hoursSlept?: number;
  withinOneHourWindow?: boolean;
}

interface WeighInEntry {
  date?: string;
  createdAt?: string;
  weightKg?: number;
}

interface WaterLogEntry {
  date?: string;
  liters?: number;
}

interface WeeklyReportEntry {
  weekNumber?: number;
  publishedAt?: string;
}

interface AthleteCockpitCardData {
  athlete: User;
  isSelf: boolean;
  dayNumber: number;
  mesocycleNumber: 1 | 2 | 3;
  progressPct: number;
  hasActiveRoutine: boolean;
  hasPact: boolean;
  hasPrivateMemory: boolean;
  currentWeightText: string;
  targetWeightText: string;
  fatProgressText: string | null;
  caloriesTarget: number | null;
  proteinTarget: number | null;
  phaseLabel: string;
  waterToday: number;
  waterTarget: number;
  mealsToday: number;
  caloriesToday: number;
  sleep7dText: string;
  sleepStatus: 'optimal' | 'warning' | 'neutral';
  reportDue: boolean;
  needsAttention: boolean;
  attentionReason: string | null;
  whatsappHref: string | null;
}

const PHASE_LABELS: Record<string, string> = {
  deficit: 'Déficit',
  volumen: 'Superávit',
  surplus: 'Superávit',
  recomposicion: 'Recomp',
  recomp: 'Recomp',
  mantenimiento: 'Mantenimiento',
};

export default function DashboardPage() {
  const { activeMode } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (activeMode === 'superadmin') {
      router.push('/admin');
    }
  }, [activeMode, router]);

  if (activeMode === 'superadmin') {
    return null;
  }

  if (activeMode === 'client') {
    return <ClientDashboardView />;
  }

  return <TrainerDashboard />;
}

function buildAthleteCockpitCard(
  athlete: User,
  ov: ClientOverview | undefined,
  currentUserId: string | undefined,
  todayStr: string,
  nowMs: number,
): AthleteCockpitCardData {
  const isSelf = athlete.id === currentUserId;
  const anamnesis =
    athlete.anamnesisData && typeof athlete.anamnesisData === 'object'
      ? (athlete.anamnesisData as Record<string, unknown>)
      : {};
  const pact =
    anamnesis.heroPact && typeof anamnesis.heroPact === 'object'
      ? (anamnesis.heroPact as Record<string, unknown>)
      : {};
  const objectives =
    pact.objectives && typeof pact.objectives === 'object'
      ? (pact.objectives as Record<string, unknown>)
      : {};
  const bio =
    objectives.biometric && typeof objectives.biometric === 'object'
      ? (objectives.biometric as Record<string, unknown>)
      : {};
  const pillars =
    pact.pillars && typeof pact.pillars === 'object'
      ? (pact.pillars as Record<string, unknown>)
      : {};
  const nutPillar =
    pillars.nutrition && typeof pillars.nutrition === 'object'
      ? (pillars.nutrition as Record<string, unknown>)
      : {};
  const recPillar =
    pillars.recovery && typeof pillars.recovery === 'object'
      ? (pillars.recovery as Record<string, unknown>)
      : {};

  // Día y Mesociclo del Bloque de 90 Días
  const rawStart =
    (typeof pact.startDate === 'string' && pact.startDate) ||
    (typeof anamnesis.discoveryCompletedAt === 'string' &&
      anamnesis.discoveryCompletedAt.slice(0, 10)) ||
    athlete.createdAt?.slice(0, 10);
  const elapsedDays = rawStart
    ? Math.max(
        1,
        Math.floor((nowMs - new Date(rawStart).getTime()) / 86_400_000) + 1,
      )
    : 1;
  const dayNumber = Math.min(90, elapsedDays);
  const mesocycleNumber: 1 | 2 | 3 =
    dayNumber <= 30 ? 1 : dayNumber <= 60 ? 2 : 3;
  const progressPct = Math.min(100, Math.round((dayNumber / 90) * 100));

  const hasPact = Boolean(
    bio.targetWeightKg || bio.targetBodyFatPct || anamnesis.cycleStatus === 'ACTIVE_CYCLE',
  );
  const hasActiveRoutine = ov ? ov.hasActiveRoutine : isSelf;
  const hasPrivateMemory = Boolean(anamnesis.trainerPrivateMemory);

  // Peso y % Grasa
  const weighIns = Array.isArray(anamnesis.fastedWeighIns)
    ? (anamnesis.fastedWeighIns as WeighInEntry[])
    : [];
  const lastWeighIn =
    weighIns.length > 0 ? weighIns[weighIns.length - 1] : null;
  const currentW =
    lastWeighIn?.weightKg ??
    (typeof bio.currentWeightKg === 'number' ? bio.currentWeightKg : null) ??
    athlete.weight;
  const targetW =
    typeof bio.targetWeightKg === 'number' ? bio.targetWeightKg : null;

  const curFat =
    typeof bio.currentBodyFatPct === 'number' ? bio.currentBodyFatPct : null;
  const tgtFat =
    typeof bio.targetBodyFatPct === 'number' ? bio.targetBodyFatPct : null;
  const fatProgressText =
    curFat !== null && tgtFat !== null
      ? `${curFat}% → ${tgtFat}% grasa`
      : curFat !== null
        ? `${curFat}% grasa`
        : null;

  // Nutrición y Fase
  const caloriesTarget =
    athlete.targetCalories ??
    (typeof nutPillar.calories === 'number' ? nutPillar.calories : null);
  const proteinTarget =
    athlete.targetProtein ??
    (typeof nutPillar.protein === 'number' ? nutPillar.protein : null);
  const rawPhase = String(
    athlete.dietaryGoal || bio.mode || '',
  ).toLowerCase();
  const phaseLabel = PHASE_LABELS[rawPhase] || 'Por calibrar';

  // Agua y Comidas Hoy (Informativo, sin falsas alarmas matutinas)
  const waterTarget = Number(nutPillar.waterLitersTarget) || 3.0;
  const waterLogs = Array.isArray(anamnesis.waterLogs)
    ? (anamnesis.waterLogs as WaterLogEntry[])
    : [];
  const todayWaterObj = waterLogs.find((w) => w.date === todayStr);
  const waterToday = todayWaterObj ? Number(todayWaterObj.liters || 0) : 0;
  const mealsToday = ov?.mealsToday ?? 0;
  const caloriesToday = ov?.caloriesToday ?? 0;

  // Sueño Circadiano últimos 7 días
  const sleepLogs = Array.isArray(anamnesis.sleepLogs)
    ? (anamnesis.sleepLogs as SleepLogEntry[])
    : [];
  const recentSleep = sleepLogs.slice(-7);
  const sleepComplied = recentSleep.filter(
    (s) => s.withinOneHourWindow,
  ).length;
  const bedtime =
    typeof recPillar.targetBedtime === 'string'
      ? recPillar.targetBedtime
      : '22:30';
  const wakeTime =
    typeof recPillar.targetWakeTime === 'string'
      ? recPillar.targetWakeTime
      : '06:00';

  let sleep7dText = `${bedtime}–${wakeTime}`;
  let sleepStatus: 'optimal' | 'warning' | 'neutral' = 'neutral';
  if (recentSleep.length > 0) {
    sleep7dText = `${sleepComplied}/${recentSleep.length} días ±1h`;
    sleepStatus = sleepComplied >= Math.ceil(recentSleep.length * 0.6)
      ? 'optimal'
      : 'warning';
  }

  // Reporte Semanal (Solo exigible cuando el atleta ya cumplió al menos 7 días de ciclo)
  const weeklyReports = Array.isArray(anamnesis.weeklyReports)
    ? (anamnesis.weeklyReports as WeeklyReportEntry[])
    : [];
  const lastReport =
    weeklyReports.length > 0
      ? weeklyReports[weeklyReports.length - 1]
      : null;
  let reportDue = false;
  if (!isSelf && elapsedDays >= 7) {
    if (!lastReport?.publishedAt) {
      reportDue = true;
    } else {
      const daysSinceReport = Math.floor(
        (nowMs - new Date(lastReport.publishedAt).getTime()) / 86_400_000,
      );
      if (daysSinceReport >= 7) reportDue = true;
    }
  }

  // Triage por Excepción Real (Cero falsos positivos por la mañana)
  let attentionReason: string | null = null;
  if (!hasActiveRoutine && !isSelf) {
    attentionReason = 'Sin rutina activa';
  } else if (!hasPact && !isSelf) {
    attentionReason = 'Pacto 90D pendiente';
  } else if (
    !isSelf &&
    recentSleep.length >= 4 &&
    sleepComplied <= 1
  ) {
    attentionReason = `Sueño crítico (${sleepComplied}/${recentSleep.length}d)`;
  } else if (!isSelf && elapsedDays >= 12 && lastWeighIn?.date) {
    const daysSinceWeigh = Math.floor(
      (nowMs - new Date(lastWeighIn.date).getTime()) / 86_400_000,
    );
    if (daysSinceWeigh > 12) {
      attentionReason = `Sin pesaje hace ${daysSinceWeigh}d`;
    }
  }

  const cleanPhone = (athlete.phone || '').replace(/[^0-9]/g, '');
  const whatsappHref =
    cleanPhone && !isSelf
      ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(
          `¡Hola ${athlete.name.split(' ')[0]}! ¿Cómo vas hoy con tu entrenamiento y tus metas de 90 días? 💪`,
        )}`
      : null;

  return {
    athlete,
    isSelf,
    dayNumber,
    mesocycleNumber,
    progressPct,
    hasActiveRoutine,
    hasPact,
    hasPrivateMemory,
    currentWeightText: currentW ? `${currentW} kg` : '—',
    targetWeightText: targetW ? `${targetW} kg` : 'Por definir',
    fatProgressText,
    caloriesTarget,
    proteinTarget,
    phaseLabel,
    waterToday,
    waterTarget,
    mealsToday,
    caloriesToday,
    sleep7dText,
    sleepStatus,
    reportDue,
    needsAttention: Boolean(attentionReason),
    attentionReason,
    whatsappHref,
  };
}

function TrainerDashboard() {
  const { user } = useAuth();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [athletes, setAthletes] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [triageFilter, setTriageFilter] = useState<TriageFilter>('all');
  const [nowMs] = useState(() => Date.now());

  const [selectedAthlete, setSelectedAthlete] = useState<User | null>(null);
  const [selectedTab, setSelectedTab] = useState<FichaTab>('pact');

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    const fallbackSelf: User = {
      ...user,
      avatarUrl: null,
      phone: null,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    try {
      const [statsRes, clientsRes, selfRes] = await Promise.all([
        dashboardService.getStats(user.id).catch(() => ({ data: null })),
        clientsService
          .getByTrainer(user.id)
          .catch(() => ({ data: [] as User[] })),
        clientsService.getById(user.id).catch(() => ({ data: fallbackSelf })),
      ]);

      if (statsRes?.data) {
        setStats(statsRes.data);
      }

      const selfUser = selfRes?.data ?? fallbackSelf;
      const list = (clientsRes?.data ?? []).filter((c) => c.id !== user.id);
      setAthletes([selfUser, ...list]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error cargando datos');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleOpenFicha = (athlete: User, tab: FichaTab = 'pact') => {
    setSelectedAthlete(athlete);
    setSelectedTab(tab);
  };

  const handleSaveProfile = async (
    clientId: string,
    data: {
      dietaryGoal?: string;
      targetCalories?: number | null;
      password?: string;
    },
  ) => {
    await clientsService.updateProfile(clientId, data);
    await loadData();
  };

  const todayStr = getLocalDateString();

  const cards = useMemo(() => {
    const overviews = stats?.clientsOverview ?? [];
    return athletes.map((athlete) =>
      buildAthleteCockpitCard(
        athlete,
        overviews.find((o) => o.id === athlete.id),
        user?.id,
        todayStr,
        nowMs,
      ),
    );
  }, [athletes, stats?.clientsOverview, user?.id, todayStr, nowMs]);

  const counts = useMemo(() => {
    let attention = 0;
    let reportDue = 0;
    let onTrack = 0;
    for (const c of cards) {
      if (c.needsAttention) attention++;
      if (c.reportDue) reportDue++;
      if (!c.needsAttention && !c.reportDue) onTrack++;
    }
    return {
      all: cards.length,
      attention,
      reportDue,
      onTrack,
    };
  }, [cards]);

  const visibleCards = useMemo(() => {
    let list = cards;
    if (triageFilter === 'attention') {
      list = list.filter((c) => c.needsAttention);
    } else if (triageFilter === 'report_due') {
      list = list.filter((c) => c.reportDue);
    } else if (triageFilter === 'on_track') {
      list = list.filter((c) => !c.needsAttention && !c.reportDue);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (c) =>
          c.athlete.name.toLowerCase().includes(q) ||
          c.athlete.email.toLowerCase().includes(q),
      );
    }
    return list;
  }, [cards, triageFilter, searchQuery]);

  if (loading) {
    return (
      <>
        <Header
          title="Panel de Entrenador"
          subtitle="Sincronizando expedientes de 90 días..."
        />
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-56 animate-pulse rounded-[28px] bg-white/[0.04] border border-white/10"
            />
          ))}
        </div>
      </>
    );
  }

  if (error) {
    return (
      <>
        <Header title="Panel de Entrenador" subtitle="Error de conexión" />
        <div className="rounded-[28px] border border-rose-500/20 bg-rose-500/[0.06] p-8 text-center">
          <p className="font-medium text-rose-400">{error}</p>
          <button
            onClick={loadData}
            className="mt-4 rounded-xl bg-rose-500/20 px-5 py-2.5 text-sm font-semibold text-rose-300"
          >
            Reintentar
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <Header
        title={`Panel · ${user?.name?.split(' ')[0] ?? 'Coach'}`}
        subtitle="Expedientes de 90 Días, Agente Clínico IA y Cierre Semanal"
        action={
          <Link
            href="/clinical-agent"
            className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-600 to-teal-600 hover:from-cyan-500 hover:to-teal-500 px-4 py-2.5 text-xs font-black uppercase tracking-wider text-white shadow-lg shadow-cyan-600/20 transition"
          >
            <Sparkles className="w-4 h-4" />
            <span>Co-Piloto General IA</span>
          </Link>
        }
      />

      <div className="space-y-6 max-w-full overflow-hidden">
        {/* ═══════════════════════════════════════════════════════════════════
            CENTRO DE MANDO UNIFICADO: FICHAS DE 90 DÍAS + FILTRO DE EXCEPCIONES
           ═══════════════════════════════════════════════════════════════════ */}
        <section className="rounded-[28px] border border-white/10 bg-[#0d1017] p-4 sm:p-6 shadow-2xl space-y-4">
          {/* Barra Superior: Título + Buscador */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-[10px] font-black uppercase tracking-widest text-red-400 block">
                Bloques de 90 Días · 12 Semanas
              </span>
              <h2 className="text-lg sm:text-xl font-condensed font-black uppercase tracking-wide text-white">
                Expedientes Activos ({cards.length})
              </h2>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar atleta..."
                className="w-full rounded-xl bg-white/5 border border-white/10 pl-9 pr-3 py-2 text-xs text-white placeholder-neutral-500 focus:border-red-500/50 focus:outline-none"
              />
            </div>
          </div>

          {/* Filtros Rápidos por Excepción Real (Reemplaza al antiguo Centinela ruidoso) */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar border-b border-white/10">
            {[
              {
                id: 'all' as const,
                label: 'Todos',
                count: counts.all,
                activeClass: 'bg-white/15 text-white border-white/30',
              },
              {
                id: 'attention' as const,
                label: '🔴 Por Configurar / Atención',
                count: counts.attention,
                activeClass:
                  'bg-rose-500/20 text-rose-200 border-rose-500/50',
              },
              {
                id: 'report_due' as const,
                label: '📝 Reporte Semanal',
                count: counts.reportDue,
                activeClass:
                  'bg-amber-500/20 text-amber-200 border-amber-500/50',
              },
              {
                id: 'on_track' as const,
                label: '🟢 En Ritmo',
                count: counts.onTrack,
                activeClass:
                  'bg-emerald-500/20 text-emerald-200 border-emerald-500/50',
              },
            ].map((pill) => {
              const isActive = triageFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setTriageFilter(pill.id)}
                  className={cn(
                    'shrink-0 inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer mb-2',
                    isActive
                      ? pill.activeClass
                      : 'bg-white/[0.03] border-white/10 text-neutral-400 hover:text-white hover:border-white/20',
                  )}
                >
                  <span>{pill.label}</span>
                  <span className="rounded-md bg-black/40 px-1.5 py-0.5 text-[10px] font-mono">
                    {pill.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Grid de Tarjetas de Expediente */}
          {visibleCards.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] py-10 text-center">
              <p className="text-sm font-bold text-white">
                Sin atletas en este filtro
              </p>
              <p className="text-xs text-neutral-400 mt-1">
                Cambia de pestaña arriba o limpia la búsqueda para ver toda tu cartera.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {visibleCards.map((card) => {
                const { athlete } = card;
                return (
                  <div
                    key={athlete.id}
                    className={cn(
                      'flex flex-col justify-between rounded-2xl border p-4 transition-all hover:border-white/25',
                      card.isSelf
                        ? 'border-red-500/35 bg-gradient-to-br from-red-950/20 via-[#131722] to-[#11131a]'
                        : 'border-white/10 bg-[#131722]',
                    )}
                  >
                    <div className="space-y-3">
                      {/* Cabecera: Avatar + Nombre + Estado Real + WhatsApp rápido */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar
                            name={athlete.name}
                            src={athlete.avatarUrl}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <h3 className="text-sm font-bold text-white truncate">
                                {athlete.name}
                              </h3>
                              {card.isSelf && (
                                <span className="rounded-md bg-red-500/20 border border-red-500/40 px-1.5 py-0.5 text-[9px] font-black uppercase text-red-300">
                                  Mi Ficha
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] text-neutral-400 mt-0.5">
                              <Clock className="w-3 h-3 text-red-400 shrink-0" />
                              <span>
                                Día {card.dayNumber}/90 · Meso{' '}
                                {card.mesocycleNumber}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {card.whatsappHref && (
                            <a
                              href={card.whatsappHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Escribir por WhatsApp"
                              className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 transition"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </a>
                          )}
                          {card.hasPrivateMemory && (
                            <span
                              title="Tiene notas en Bitácora Clínica Privada"
                              className="flex h-7 w-7 items-center justify-center rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-300"
                            >
                              <Lock className="w-3 h-3" />
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Barra de Progreso de 90 Días + Etiqueta de Excepción */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[10px]">
                          {card.attentionReason ? (
                            <span className="font-bold text-rose-300">
                              🔴 {card.attentionReason}
                            </span>
                          ) : card.reportDue ? (
                            <span className="font-bold text-amber-300">
                              📝 Toca Carta Semanal
                            </span>
                          ) : (
                            <span className="font-bold text-emerald-400">
                              🟢 Ciclo en ritmo
                            </span>
                          )}
                          <span className="font-mono text-neutral-400">
                            {card.progressPct}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/5">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-red-500 via-amber-400 to-emerald-400 transition-all"
                            style={{ width: `${Math.max(4, card.progressPct)}%` }}
                          />
                        </div>
                      </div>

                      {/* Resumen Compacto: Meta Biométrica + Plan Nutricional */}
                      <div className="grid grid-cols-2 gap-2 rounded-xl bg-black/40 border border-white/5 p-2.5 text-xs">
                        <div className="min-w-0">
                          <span className="text-[9px] font-bold uppercase text-emerald-400 block">
                            Meta 90 Días
                          </span>
                          <span className="font-bold text-white truncate block">
                            {card.currentWeightText} → {card.targetWeightText}
                          </span>
                          {card.fatProgressText && (
                            <span className="text-[10px] text-neutral-400 truncate block">
                              {card.fatProgressText}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <span className="text-[9px] font-bold uppercase text-amber-400 block">
                            Nutrición ({card.phaseLabel})
                          </span>
                          <span className="font-bold text-white truncate block">
                            {card.caloriesTarget
                              ? `${card.caloriesTarget} kcal`
                              : 'Sin calorías'}
                          </span>
                          <span className="text-[10px] text-neutral-400 truncate block">
                            {card.proteinTarget
                              ? `${card.proteinTarget}g Proteína · ${card.waterTarget}L`
                              : `Agua meta ${card.waterTarget}L`}
                          </span>
                        </div>
                      </div>

                      {/* 3 Pilares Reales (Sin alarmas falsas matutinas) */}
                      <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                        <div className="rounded-xl bg-white/[0.03] border border-white/5 p-2">
                          <span className="text-[9px] uppercase text-neutral-400 flex items-center gap-1">
                            <Dumbbell className="w-3 h-3 text-emerald-400" />
                            Rutina
                          </span>
                          <p
                            className={cn(
                              'font-bold mt-0.5 truncate',
                              card.hasActiveRoutine
                                ? 'text-white'
                                : 'text-rose-300',
                            )}
                          >
                            {card.hasActiveRoutine ? 'Activa' : 'Pendiente'}
                          </p>
                        </div>

                        <div className="rounded-xl bg-white/[0.03] border border-white/5 p-2">
                          <span className="text-[9px] uppercase text-neutral-400 flex items-center gap-1">
                            {card.waterToday > 0 ? (
                              <Droplets className="w-3 h-3 text-sky-400" />
                            ) : (
                              <Utensils className="w-3 h-3 text-sky-400" />
                            )}
                            Hoy
                          </span>
                          <p className="font-bold text-white mt-0.5 truncate">
                            {card.mealsToday > 0
                              ? `${card.caloriesToday} kcal`
                              : card.waterToday > 0
                                ? `${card.waterToday}L agua`
                                : 'En curso'}
                          </p>
                        </div>

                        <div className="rounded-xl bg-white/[0.03] border border-white/5 p-2">
                          <span className="text-[9px] uppercase text-neutral-400 flex items-center gap-1">
                            <Moon className="w-3 h-3 text-indigo-400" />
                            Sueño
                          </span>
                          <p
                            className={cn(
                              'font-bold mt-0.5 truncate',
                              card.sleepStatus === 'optimal'
                                ? 'text-emerald-400'
                                : card.sleepStatus === 'warning'
                                  ? 'text-amber-300'
                                  : 'text-neutral-300',
                            )}
                          >
                            {card.sleep7dText}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Botonera Directa (4 Accesos Quirúrgicos a 1 Clic) */}
                    <div className="mt-3.5 pt-3 border-t border-white/10 grid grid-cols-4 gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenFicha(athlete, 'pact')}
                        className="flex items-center justify-center gap-1 rounded-xl bg-red-600 hover:bg-red-500 px-2 py-2 text-[11px] font-condensed font-bold uppercase tracking-wider text-white transition cursor-pointer"
                        title="Abrir Ficha Técnica y 4 Metas de 90 Días"
                      >
                        <Target className="w-3 h-3 shrink-0" />
                        <span>Ficha</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenFicha(athlete, 'ai')}
                        className="flex items-center justify-center gap-1 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/30 px-2 py-2 text-[11px] font-condensed font-bold uppercase tracking-wider text-cyan-200 transition cursor-pointer"
                        title="Abrir Agente Clínico Privado IA"
                      >
                        <Sparkles className="w-3 h-3 text-cyan-400 shrink-0" />
                        <span>IA</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenFicha(athlete, 'assessments')}
                        className="flex items-center justify-center gap-1 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 px-2 py-2 text-[11px] font-condensed font-bold uppercase tracking-wider text-neutral-200 transition cursor-pointer"
                        title="Ver Valoraciones y Medidas"
                      >
                        <Ruler className="w-3 h-3 text-emerald-400 shrink-0" />
                        <span>Medidas</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenFicha(athlete, 'compliance')}
                        className={cn(
                          'flex items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-condensed font-bold uppercase tracking-wider transition cursor-pointer',
                          card.reportDue
                            ? 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-500/40 text-amber-200'
                            : 'bg-white/5 hover:bg-white/10 border-white/10 text-neutral-200',
                        )}
                        title="Redactar o publicar Carta Semanal"
                      >
                        <CalendarCheck className="w-3 h-3 text-amber-400 shrink-0" />
                        <span>Reporte</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* ═══════════════════════════════════════════════════════════════════
            ACTIVIDAD RECIENTE DE COMIDAS EN VIVO
           ═══════════════════════════════════════════════════════════════════ */}
        <RecentActivity meals={stats?.recentMeals ?? []} />
      </div>

      {/* Modal de Ficha Técnica Completa */}
      <ClientProfileModal
        client={selectedAthlete}
        initialTab={selectedTab}
        onClose={() => {
          setSelectedAthlete(null);
          loadData();
        }}
        onSave={handleSaveProfile}
      />
    </>
  );
}
