'use client';

import { useState, useEffect } from 'react';
import {
  Stethoscope,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Dumbbell,
  Sparkles,
  RefreshCw,
  Plus,
  Trash2,
  Check,
  AlertTriangle,
  Utensils,
  UserCheck,
  Target,
  Map as MapIcon,
  Ruler,
  FileText,
  Lock,
  Droplets,
  Moon,
  HeartPulse,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import {
  clinicalAgentService,
  type ActionStatus,
  type RoutineAction,
  type ExerciseSpec,
  type ExecuteActionResult,
} from '../services/clinical-agent.service';

interface ClinicalRoutineProposalCardProps {
  actionData: RoutineAction;
  /** Estado guardado en el historial: una accion aplicada no se vuelve a ofrecer. */
  status?: ActionStatus;
  /** Mensaje e indice del bloque, para que el backend lo marque como aplicado. */
  messageId?: string;
  actionIndex?: number;
  trainerId: string;
  scope?: 'global' | 'athlete_case';
  /** Señal externa cuando el coach pulsa "Autorizar todas las propuestas" en lote. */
  forceApplySignal?: number;
  onApplied?: (followUpMessage?: string, resultData?: ExecuteActionResult) => void;
}

export function ClinicalRoutineProposalCard({
  actionData: action,
  status = 'pending',
  messageId,
  actionIndex,
  trainerId,
  scope = 'global',
  forceApplySignal = 0,
  onApplied,
}: ClinicalRoutineProposalCardProps) {
  const [applying, setApplying] = useState(false);
  const [applied, setApplied] = useState(status === 'applied');
  const [dismissed, setDismissed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const invalid = status === 'invalid';

  useEffect(() => {
    if (status === 'applied') setApplied(true);
  }, [status]);

  const handleApply = async () => {
    if (applying || applied || dismissed || invalid || !trainerId) return;

    setApplying(true);
    setError(null);
    try {
      const hasPersistentMsgId =
        Boolean(messageId) &&
        !String(messageId).startsWith('temp-') &&
        !String(messageId).startsWith('ai-') &&
        actionIndex !== undefined &&
        actionIndex >= 0;

      const res = await clinicalAgentService.executeAction(
        trainerId,
        action,
        hasPersistentMsgId
          ? { messageId, actionIndex, scope }
          : { scope },
      );

      if (res?.data?.success) {
        setApplied(true);
        toast.success(res.data.message || '¡Cambio autorizado y aplicado!', {
          duration: 4500,
          icon: '🩺',
        });
        onApplied?.(res.data.followUpMessage || res.data.message, res.data);
      } else {
        setError('No se pudo aplicar la acción.');
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : 'No se pudo conectar con el servidor.';
      if (/ya se aplic/i.test(message)) setApplied(true);
      setError(message);
      toast.error(message, { duration: 6000 });
    } finally {
      setApplying(false);
    }
  };

  useEffect(() => {
    if (forceApplySignal > 0 && !applied && !applying && !dismissed && !invalid) {
      const delayMs = Math.max(0, (actionIndex ?? 0) * 180);
      const timer = setTimeout(() => {
        void handleApply();
      }, delayMs);
      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forceApplySignal]);

  if (dismissed) {
    return (
      <div className="my-3 rounded-2xl border border-white/5 bg-white/[0.02] p-3 text-center text-xs font-semibold text-white/40">
        Propuesta descartada por el entrenador
      </div>
    );
  }

  const getActionMeta = () => {
    switch (action.action) {
      case 'sustituir_ejercicio':
        return {
          title: 'Sustitución de Ejercicio',
          badge: 'Entrenamiento',
          icon: <RefreshCw className="h-4 w-4 text-cyan-300" />,
          borderColor: 'border-cyan-500/30',
          gradient: 'from-cyan-950/40 via-cyan-900/20 to-transparent',
        };
      case 'reemplazar_dia':
        return {
          title: 'Rediseño Completo de Día',
          badge: 'Entrenamiento',
          icon: <Sparkles className="h-4 w-4 text-amber-300" />,
          borderColor: 'border-amber-500/30',
          gradient: 'from-amber-950/40 via-amber-900/20 to-transparent',
        };
      case 'agregar_ejercicio':
        return {
          title: 'Agregar Ejercicios a Rutina',
          badge: 'Entrenamiento',
          icon: <Plus className="h-4 w-4 text-emerald-300" />,
          borderColor: 'border-emerald-500/30',
          gradient: 'from-emerald-950/40 via-emerald-900/20 to-transparent',
        };
      case 'eliminar_ejercicio':
        return {
          title: 'Retirar Ejercicios de Rutina',
          badge: 'Entrenamiento',
          icon: <Trash2 className="h-4 w-4 text-rose-300" />,
          borderColor: 'border-rose-500/30',
          gradient: 'from-rose-950/40 via-rose-900/20 to-transparent',
        };
      case 'actualizar_carga_ejercicio':
        return {
          title: 'Ajuste de Carga, Series y Reps',
          badge: 'Sobrecarga / RIR',
          icon: <Dumbbell className="h-4 w-4 text-amber-300" />,
          borderColor: 'border-amber-500/30',
          gradient: 'from-amber-950/40 via-amber-900/20 to-transparent',
        };
      case 'crear_rutina':
        return {
          title: 'Creación y Activación de Rutina',
          badge: 'Nueva Rutina Activa',
          icon: <Dumbbell className="h-4 w-4 text-purple-300" />,
          borderColor: 'border-purple-500/30',
          gradient: 'from-purple-950/40 via-purple-900/20 to-transparent',
        };
      case 'eliminar_rutina':
        return {
          title:
            'purgeAllInactive' in action && action.purgeAllInactive
              ? 'Purga de Rutinas Inactivas'
              : 'Eliminación de Rutina',
          badge: 'Depuración',
          icon: <Trash2 className="h-4 w-4 text-rose-300" />,
          borderColor: 'border-rose-500/30',
          gradient: 'from-rose-950/40 via-rose-900/20 to-transparent',
        };
      case 'modificar_rutina':
        return {
          title: 'Modificación de Rutina',
          badge: 'Entrenamiento',
          icon: <RefreshCw className="h-4 w-4 text-amber-300" />,
          borderColor: 'border-amber-500/30',
          gradient: 'from-amber-950/40 via-amber-900/20 to-transparent',
        };
      case 'actualizar_metas_nutricionales':
        return {
          title: 'Nutrición, Macros e Hidratación',
          badge: 'Sincronización Total',
          icon: <Utensils className="h-4 w-4 text-emerald-300" />,
          borderColor: 'border-emerald-500/30',
          gradient: 'from-emerald-950/40 via-emerald-900/20 to-transparent',
        };
      case 'actualizar_perfil_atleta':
        return {
          title: 'Datos Generales, Salud y Sueño',
          badge: 'Expediente Usuario',
          icon: <UserCheck className="h-4 w-4 text-sky-300" />,
          borderColor: 'border-sky-500/30',
          gradient: 'from-sky-950/40 via-sky-900/20 to-transparent',
        };
      case 'actualizar_pacto_90_dias':
        return {
          title: 'Calibración Pacto de 90 Días (4 Metas)',
          badge: 'Ciclo 90 Días',
          icon: <Target className="h-4 w-4 text-amber-300" />,
          borderColor: 'border-amber-500/30',
          gradient: 'from-amber-950/40 via-amber-900/20 to-transparent',
        };
      case 'guardar_mapa_macrociclo':
        return {
          title: 'Mapa del Macrociclo (90 Días · 12 Sem)',
          badge: '3 Mesociclos',
          icon: <MapIcon className="h-4 w-4 text-cyan-300" />,
          borderColor: 'border-cyan-500/30',
          gradient: 'from-cyan-950/40 via-cyan-900/20 to-transparent',
        };
      case 'registrar_valoracion_fisica':
        return {
          title: 'Valoración Física y Pesaje',
          badge: 'Antropometría',
          icon: <Ruler className="h-4 w-4 text-emerald-300" />,
          borderColor: 'border-emerald-500/30',
          gradient: 'from-emerald-950/40 via-emerald-900/20 to-transparent',
        };
      case 'publicar_reporte_semanal':
        return {
          title: 'Carta / Reporte Semanal del Coach',
          badge: 'Visible al Atleta',
          icon: <FileText className="h-4 w-4 text-amber-300" />,
          borderColor: 'border-amber-500/30',
          gradient: 'from-amber-950/40 via-amber-900/20 to-transparent',
        };
      case 'guardar_nota_clinica':
        return {
          title: 'Nota en Bitácora Clínica Privada',
          badge: 'Solo Entrenador',
          icon: <Lock className="h-4 w-4 text-cyan-300" />,
          borderColor: 'border-cyan-500/30',
          gradient: 'from-cyan-950/40 via-cyan-900/20 to-transparent',
        };
      default:
        return {
          title: 'Propuesta del Agente Clínico',
          badge: 'Propuesta IA',
          icon: <Stethoscope className="h-4 w-4 text-cyan-300" />,
          borderColor: 'border-cyan-500/30',
          gradient: 'from-cyan-950/40 via-cyan-900/20 to-transparent',
        };
    }
  };

  const meta = getActionMeta();

  return (
    <div
      className={`my-3.5 overflow-hidden rounded-3xl border ${
        applied ? 'border-emerald-500/40' : meta.borderColor
      } bg-[#0f131a] shadow-[0_8px_30px_rgba(0,0,0,0.45)] transition-all not-prose`}
    >
      {/* ── Top Header Badge ── */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-gradient-to-r ${
          applied
            ? 'from-emerald-950/40 via-emerald-900/20 to-transparent'
            : meta.gradient
        } px-4 sm:px-5 py-3.5`}
      >
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/10 border border-white/15">
            {applied ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            ) : (
              meta.icon
            )}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-black uppercase tracking-widest text-white">
                {applied ? '✓ Cambio Aplicado en Expediente' : meta.title}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase tracking-wider border ${
                  applied
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                    : 'bg-white/10 text-white/80 border-white/20'
                }`}
              >
                {applied ? 'En Base de Datos' : meta.badge}
              </span>
            </div>
            <p className="text-xs font-black text-white mt-0.5">
              Atleta: <span className="text-cyan-400">{action.clientName}</span>
              {action.routineName && (
                <span className="text-white/40 font-normal">
                  {' '}
                  · {action.routineName}
                </span>
              )}
            </p>
          </div>
        </div>

        {(('dayNumber' in action && action.dayNumber) ||
          ('dayFocus' in action && action.dayFocus)) && (
          <span className="rounded-xl bg-white/5 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white/70 border border-white/10">
            {'dayNumber' in action && action.dayNumber
              ? `Día ${action.dayNumber}`
              : ''}
            {'dayNumber' in action &&
            action.dayNumber &&
            'dayFocus' in action &&
            action.dayFocus
              ? ' · '
              : ''}
            {'dayFocus' in action ? action.dayFocus : ''}
          </span>
        )}
      </div>

      {/* ── Body ── */}
      <div className="p-4 sm:p-5 space-y-4">
        {/* 1. SUSTITUIR EJERCICIO */}
        {action.action === 'sustituir_ejercicio' && (
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-3">
            <div className="rounded-2xl border border-rose-500/20 bg-rose-500/5 p-3.5">
              <span className="text-[10px] font-black uppercase tracking-wider text-rose-400 flex items-center gap-1 mb-1.5">
                <Dumbbell className="w-3 h-3" /> Sale: Ejercicio Actual
              </span>
              <p className="text-sm font-black text-white leading-tight">
                {action.currentExercise?.name || action.oldExercise}
              </p>
              <p className="text-xs font-semibold text-rose-200/70 mt-1">
                Series:{' '}
                {action.currentExercise?.setsReps || 'Configurado en rutina'}
              </p>
            </div>

            <div className="flex justify-center items-center py-1 md:py-0">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/5 border border-white/10 text-cyan-400 rotate-90 md:rotate-0">
                <ArrowRight className="h-4 w-4" />
              </div>
            </div>

            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3.5">
              <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400 flex items-center gap-1 mb-1.5">
                <Sparkles className="w-3 h-3" /> Entra: Sustitución Propuesta
              </span>
              <p className="text-sm font-black text-white leading-tight">
                {action.proposedExercise?.name || action.newExercise}
              </p>
              <p className="text-xs font-semibold text-emerald-300/80 mt-1">
                Series:{' '}
                {action.proposedExercise?.setsReps ||
                  (action.proposedExercise?.sets
                    ? `${action.proposedExercise.sets}x${action.proposedExercise.reps ?? ''}${
                        action.proposedExercise.restSeconds
                          ? ` · ${action.proposedExercise.restSeconds}s`
                          : ''
                      }`
                    : 'Se mantienen las actuales')}
              </p>
            </div>
          </div>
        )}

        {/* 2. REEMPLAZAR DÍA COMPLETO */}
        {action.action === 'reemplazar_dia' && (
          <div className="space-y-3">
            <div className="rounded-2xl border border-emerald-500/30 bg-black/40 p-3.5">
              <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400 block mb-2.5">
                Nuevo esquema Día {action.dayNumber || ''} (
                {action.dayFocus || 'Día Renovado'}):
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {action.newExercises?.map((ex: ExerciseSpec, idx: number) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between rounded-xl bg-black/50 border border-emerald-500/20 px-3 py-2 text-xs"
                  >
                    <span className="font-bold text-white truncate">
                      {idx + 1}. {ex.name}
                    </span>
                    <span className="text-[11px] font-semibold text-emerald-300 bg-emerald-500/20 px-2 py-0.5 rounded-md shrink-0 ml-2">
                      {ex.sets || 3}x{ex.reps || '8-12'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 3. AGREGAR EJERCICIO(S) */}
        {action.action === 'agregar_ejercicio' && (
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 space-y-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
              <Plus className="h-3.5 w-3.5" /> Ejercicios que se agregan al Día{' '}
              {action.dayNumber || 1}:
            </span>
            {(
              action.exercises ??
              (action.exerciseName
                ? [
                    {
                      name: action.exerciseName,
                      sets: action.sets,
                      reps: action.reps,
                    },
                  ]
                : [])
            ).map((ex: ExerciseSpec, idx: number) => (
              <div
                key={idx}
                className="flex items-center justify-between rounded-xl bg-black/40 border border-emerald-500/20 px-3 py-2 text-xs"
              >
                <span className="font-bold text-white">+ {ex.name}</span>
                <span className="text-[11px] font-semibold text-emerald-300 bg-emerald-500/20 px-2.5 py-0.5 rounded-md">
                  {ex.sets || 3}x{ex.reps || '8-12'}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* 4. ELIMINAR EJERCICIO(S) */}
        {action.action === 'eliminar_ejercicio' && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3.5 space-y-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-rose-400 flex items-center gap-1.5">
              <Trash2 className="h-3.5 w-3.5" /> Ejercicios que se retiran:
            </span>
            {(
              action.exercisesToRemove ??
              (action.exerciseName ? [action.exerciseName] : [])
            ).map((name: string, idx: number) => (
              <div
                key={idx}
                className="flex items-center justify-between rounded-xl bg-black/40 border border-rose-500/20 px-3 py-2 text-xs"
              >
                <span className="font-bold text-rose-200 line-through">
                  {name}
                </span>
                <span className="text-[10px] font-bold text-rose-400 bg-rose-500/20 px-2 py-0.5 rounded">
                  Retirar
                </span>
              </div>
            ))}
          </div>
        )}

        {/* 5. ACTUALIZAR CARGA / PARÁMETROS DE EJERCICIO */}
        {action.action === 'actualizar_carga_ejercicio' && (
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 space-y-2.5">
            <p className="text-sm font-black text-white">
              {action.exerciseName}
            </p>
            <div className="flex flex-wrap gap-2">
              {action.sets !== undefined && (
                <span className="rounded-lg bg-black/40 border border-amber-500/30 px-2.5 py-1 text-xs font-bold text-amber-200">
                  Series: {action.sets}
                </span>
              )}
              {action.reps && (
                <span className="rounded-lg bg-black/40 border border-amber-500/30 px-2.5 py-1 text-xs font-bold text-amber-200">
                  Reps: {action.reps}
                </span>
              )}
              {action.targetWeight !== undefined && (
                <span className="rounded-lg bg-emerald-500/20 border border-emerald-500/40 px-2.5 py-1 text-xs font-black text-emerald-300">
                  Carga Objetivo: {action.targetWeight} {action.unit || 'kg'}
                </span>
              )}
              {action.restSeconds !== undefined && (
                <span className="rounded-lg bg-black/40 border border-white/10 px-2.5 py-1 text-xs font-semibold text-white/80">
                  Descanso: {action.restSeconds}s
                </span>
              )}
            </div>
            {action.observations && (
              <p className="text-xs text-amber-100/80 italic">
                Nota técnica: {action.observations}
              </p>
            )}
          </div>
        )}

        {/* 6. CREAR RUTINA COMPLETA */}
        {action.action === 'crear_rutina' && (
          <div className="space-y-3">
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 flex items-center justify-between gap-2">
              <div>
                <span className="text-[9px] font-black uppercase tracking-wider text-emerald-400 block">
                  🟢 Nueva Rutina Activa
                </span>
                <p className="text-xs sm:text-sm font-bold text-white mt-0.5">
                  {action.routineName || 'Nueva Rutina Integral'}
                </p>
              </div>
              <span className="text-[10px] uppercase font-bold text-purple-300 bg-purple-500/20 px-2.5 py-1 rounded-lg border border-purple-500/30 shrink-0">
                {action.days?.length || 0} Días · {action.weekCount || 4}{' '}
                Semanas
              </span>
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/30 p-3">
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {action.days?.map((day, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-white/10 bg-black/40 p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-black text-cyan-300 text-[11px] uppercase tracking-wide">
                        Día {day.dayNumber}: {day.focusArea}
                      </span>
                      {day.isRestDay && (
                        <span className="text-[9px] uppercase font-bold text-amber-300 bg-amber-500/20 px-2 py-0.5 rounded">
                          Descanso
                        </span>
                      )}
                    </div>
                    {day.exercises && day.exercises.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mt-1.5">
                        {day.exercises.map((ex, eIdx) => (
                          <div
                            key={eIdx}
                            className="flex items-center justify-between rounded-lg bg-white/5 px-2 py-1 text-[11px]"
                          >
                            <span className="text-slate-200 font-medium truncate">
                              {ex.name}
                            </span>
                            <span className="text-[10px] text-purple-300 shrink-0 ml-1 font-mono">
                              {ex.sets}x{ex.reps}
                              {ex.targetWeight ? ` @${ex.targetWeight}kg` : ''}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[10px] text-white/40 italic mt-0.5">
                        {day.restDayNote || 'Recuperación activa y descanso.'}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 7. ELIMINAR RUTINA */}
        {action.action === 'eliminar_rutina' && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3.5">
            <p className="text-xs text-rose-200 font-semibold">
              {action.purgeAllInactive
                ? `Se eliminarán todas las rutinas inactivas de ${action.clientName}.`
                : `Se eliminará la rutina "${action.routineName || 'seleccionada'}" de ${action.clientName}.`}
            </p>
          </div>
        )}

        {/* 8. MODIFICAR RUTINA */}
        {action.action === 'modificar_rutina' && (
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 space-y-2">
            <p className="text-xs text-amber-200 font-bold">
              Rutina: &quot;{action.routineName || 'Rutina Actual'}&quot;
            </p>
            {action.changes?.days && action.changes.days.length > 0 && (
              <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                {action.changes.days.map((day, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-white/10 bg-black/40 p-2 text-xs"
                  >
                    <span className="font-black text-amber-300 text-[11px] uppercase">
                      Día {day.dayNumber}: {day.focusArea} (
                      {day.exercises?.length || 0} ej.)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 9. NUTRICIÓN, MACROS, AGUA Y PREFERENCIAS */}
        {action.action === 'actualizar_metas_nutricionales' && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
              {[
                {
                  label: 'Calorías',
                  value: action.targetCalories ?? action.calories,
                  unit: 'kcal',
                },
                {
                  label: 'Proteína',
                  value: action.targetProtein ?? action.protein,
                  unit: 'g',
                },
                {
                  label: 'Carbos',
                  value: action.targetCarbs ?? action.carbs,
                  unit: 'g',
                },
                {
                  label: 'Grasas',
                  value: action.targetFats ?? action.fats ?? action.fat,
                  unit: 'g',
                },
                {
                  label: 'Agua Meta',
                  value: action.waterLitersTarget ?? action.waterLiters,
                  unit: 'L/día',
                },
                {
                  label: 'Fase',
                  value: action.dietaryGoal,
                  unit: '',
                },
              ]
                .filter(
                  (m) => m.value !== undefined && m.value !== null && m.value !== '',
                )
                .map((m) => (
                  <div
                    key={m.label}
                    className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2"
                  >
                    <p className="text-[9px] font-black uppercase tracking-wider text-emerald-400">
                      {m.label}
                    </p>
                    <p className="text-xs sm:text-sm font-black text-white capitalize">
                      {m.value} {m.unit}
                    </p>
                  </div>
                ))}
            </div>
            {action.dietaryPreferences && (
              <div className="rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-slate-200">
                <strong className="text-emerald-300">
                  Preferencias / Alergias:
                </strong>{' '}
                {action.dietaryPreferences}
              </div>
            )}
            {action.nutritionWhy && (
              <div className="rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-slate-300">
                <strong className="text-cyan-300">Enfoque Nutricional:</strong>{' '}
                {action.nutritionWhy}
              </div>
            )}
          </div>
        )}

        {/* 10. DATOS GENERALES DEL ATLETA, LESIONES Y SUEÑO */}
        {action.action === 'actualizar_perfil_atleta' && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {[
                { label: 'Nombre', value: action.name },
                {
                  label: 'Peso Actual',
                  value:
                    action.weight !== undefined
                      ? `${action.weight} ${action.weightUnitPreference || action.unit || 'kg'}`
                      : undefined,
                },
                {
                  label: 'Estatura',
                  value:
                    action.height !== undefined
                      ? `${action.height} cm`
                      : undefined,
                },
                {
                  label: 'Edad',
                  value:
                    action.age !== undefined ? `${action.age} años` : undefined,
                },
                { label: 'Teléfono', value: action.phone },
                { label: 'Nivel', value: action.experienceLevel },
                { label: 'Equipamiento', value: action.equipmentAccess },
                {
                  label: 'Unidad Preferida',
                  value: action.weightUnitPreference,
                },
              ]
                .filter((f) => f.value !== undefined && f.value !== '')
                .map((f) => (
                  <div
                    key={f.label}
                    className="rounded-xl border border-sky-500/25 bg-sky-500/10 px-3 py-2"
                  >
                    <p className="text-[9px] font-black uppercase tracking-wider text-sky-400">
                      {f.label}
                    </p>
                    <p className="text-xs font-bold text-white">{f.value}</p>
                  </div>
                ))}
            </div>

            {(action.targetBedtime || action.targetWakeTime) && (
              <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-3 py-2 text-xs flex items-center gap-2 text-indigo-200">
                <Moon className="w-4 h-4 text-indigo-300 shrink-0" />
                <span>
                  <strong className="text-white">Horario Pactado de Sueño (±1h):</strong>{' '}
                  Dormir {action.targetBedtime || '22:30'} → Despertar{' '}
                  {action.targetWakeTime || '06:00'}
                </span>
              </div>
            )}

            {(action.medicalConditions !== undefined ||
              action.injuries !== undefined) && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs flex items-start gap-2 text-amber-100">
                <HeartPulse className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-amber-300">
                    Condiciones Médicas / Lesiones:
                  </strong>{' '}
                  {action.medicalConditions ?? action.injuries}
                </span>
              </div>
            )}

            {(action.dietaryPreferences !== undefined ||
              action.allergies !== undefined) && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs flex items-start gap-2 text-emerald-100">
                <Droplets className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-emerald-300">
                    Preferencias Alimentarias / Alergias:
                  </strong>{' '}
                  {action.dietaryPreferences ?? action.allergies}
                </span>
              </div>
            )}
          </div>
        )}

        {/* 11. PACTO DE 90 DÍAS (4 METAS) */}
        {action.action === 'actualizar_pacto_90_dias' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            {(action.targetWeightKg !== undefined ||
              action.currentWeightKg !== undefined ||
              action.targetBodyFatPct !== undefined) && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
                <span className="text-[9px] font-black uppercase tracking-wider text-emerald-400 block">
                  1. Meta Biométrica (90 Días)
                </span>
                <p className="font-bold text-white mt-0.5">
                  {action.currentWeightKg !== undefined
                    ? `${action.currentWeightKg} kg → `
                    : 'Meta: '}
                  {action.targetWeightKg !== undefined
                    ? `${action.targetWeightKg} kg`
                    : ''}
                  {action.targetBodyFatPct !== undefined
                    ? ` · ${action.targetBodyFatPct}% grasa`
                    : ''}
                </p>
              </div>
            )}
            {(action.strengthExercise ||
              action.strengthTargetWeight !== undefined) && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3">
                <span className="text-[9px] font-black uppercase tracking-wider text-amber-400 block">
                  2. Meta de Fuerza
                </span>
                <p className="font-bold text-white mt-0.5">
                  {action.strengthExercise || 'Ejercicio base'}:{' '}
                  {action.strengthCurrentWeight !== undefined
                    ? `${action.strengthCurrentWeight} → `
                    : ''}
                  {action.strengthTargetWeight ?? ''}{' '}
                  {action.weightUnit || 'kg'}
                </p>
              </div>
            )}
            {(action.skillName || action.skillTargetMark) && (
              <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-3">
                <span className="text-[9px] font-black uppercase tracking-wider text-cyan-400 block">
                  3. Dominio Corporal
                </span>
                <p className="font-bold text-white mt-0.5">
                  {action.skillName || 'Habilidad'}: {action.skillTargetMark}
                </p>
              </div>
            )}
            {(action.aerobicMetric || action.aerobicTargetMark) && (
              <div className="rounded-xl border border-purple-500/30 bg-purple-500/10 p-3">
                <span className="text-[9px] font-black uppercase tracking-wider text-purple-400 block">
                  4. Meta Aeróbica
                </span>
                <p className="font-bold text-white mt-0.5">
                  {action.aerobicMetric || 'Cardio'}: {action.aerobicTargetMark}
                </p>
              </div>
            )}
          </div>
        )}

        {/* 12. MAPA DEL MACROCICLO DE 90 DÍAS */}
        {action.action === 'guardar_mapa_macrociclo' && (
          <div className="space-y-2.5">
            <div className="rounded-xl bg-cyan-500/10 border border-cyan-500/30 p-3 text-xs">
              <p className="font-black text-white">
                {action.title || 'Mapa del Macrociclo de 90 Días (12 Semanas)'}
              </p>
              <p className="text-cyan-200/80 text-[11px] mt-0.5">
                {action.splitType || 'Split Híbrido'} ·{' '}
                {action.weeklyVolumeTarget || 'Zona MAV'}
              </p>
            </div>
            {action.mesocycles && action.mesocycles.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {action.mesocycles.map((m, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl bg-black/40 border border-white/10 p-2.5 text-xs space-y-1"
                  >
                    <span className="text-[9px] font-black uppercase text-cyan-400 block">
                      {m.weeks}
                    </span>
                    <p className="font-bold text-white leading-tight">
                      {m.name}
                    </p>
                    <p className="text-[11px] text-white/60 leading-snug">
                      {m.focus}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 13. VALORACIÓN FÍSICA Y PESAJE */}
        {action.action === 'registrar_valoracion_fisica' && (
          <div className="space-y-2.5">
            {action.updateLatest && (
              <span className="inline-block rounded-lg bg-cyan-500/15 border border-cyan-500/30 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-cyan-300">
                Actualiza y completa última valoración
              </span>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
              {[
                {
                  label: 'Peso',
                  value: action.weight,
                  unit: action.unit || 'kg',
                },
                {
                  label: '% Grasa',
                  value: action.bodyFatPct ?? action.fatPercentage,
                  unit: '%',
                },
                {
                  label: '% Músculo',
                  value: action.musclePercentage,
                  unit: '%',
                },
                {
                  label: '% Líquido',
                  value: action.waterPercentage,
                  unit: '%',
                },
                {
                  label: '% Óseo',
                  value: action.bonePercentage,
                  unit: '%',
                },
                { label: 'Cuello', value: action.neck, unit: 'cm' },
                {
                  label: 'Espalda / Escápula',
                  value: action.back ?? action.espalda ?? action.escapula,
                  unit: 'cm',
                },
                {
                  label: 'Pectoral / Busto',
                  value: action.chest ?? action.pectoral,
                  unit: 'cm',
                },
                { label: 'Brazo D', value: action.rightArm, unit: 'cm' },
                { label: 'Brazo I', value: action.leftArm, unit: 'cm' },
                { label: 'Cintura', value: action.waist, unit: 'cm' },
                { label: 'Cadera', value: action.hip, unit: 'cm' },
                { label: 'Muslo D', value: action.rightThigh, unit: 'cm' },
                { label: 'Muslo I', value: action.leftThigh, unit: 'cm' },
                { label: 'Rodilla D', value: action.rightKnee, unit: 'cm' },
                { label: 'Rodilla I', value: action.leftKnee, unit: 'cm' },
                { label: 'Pantorrilla D', value: action.rightCalf, unit: 'cm' },
                { label: 'Pantorrilla I', value: action.leftCalf, unit: 'cm' },
              ]
                .filter((x) => x.value !== undefined && x.value !== null)
                .map((x) => (
                  <div
                    key={x.label}
                    className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2"
                  >
                    <p className="text-[9px] font-black uppercase tracking-wider text-emerald-400">
                      {x.label}
                    </p>
                    <p className="text-xs font-black text-white">
                      {x.value} {x.unit}
                    </p>
                  </div>
                ))}
            </div>
            {action.notes && (
              <div className="rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-xs text-slate-300">
                <strong className="text-emerald-300">Notas clínicas:</strong>{' '}
                {action.notes}
              </div>
            )}
          </div>
        )}

        {/* 14. PUBLICAR REPORTE / CARTA SEMANAL */}
        {action.action === 'publicar_reporte_semanal' && (
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-black uppercase text-amber-300">
                Semana {action.weekNumber || 'Actual'}
              </span>
              <span className="text-[10px] bg-amber-500/20 text-amber-200 px-2 py-0.5 rounded-full font-bold">
                Carta del Coach
              </span>
            </div>
            <p className="text-white leading-relaxed">{action.summary}</p>
            {action.wins && (
              <p className="text-emerald-300">
                <strong>Victorias:</strong> {action.wins}
              </p>
            )}
            {action.nextWeekFocus && (
              <p className="text-amber-200">
                <strong>Misión próxima semana:</strong> {action.nextWeekFocus}
              </p>
            )}
          </div>
        )}

        {/* 15. NOTA EN BITÁCORA CLÍNICA PRIVADA */}
        {action.action === 'guardar_nota_clinica' && (
          <div className="rounded-2xl border border-cyan-500/30 bg-cyan-500/10 p-3.5 text-xs text-cyan-100">
            <span className="text-[10px] font-black uppercase tracking-wider text-cyan-300 block mb-1">
              🔒 Se registrará en Memoria Clínica Privada:
            </span>
            &ldquo;{action.note}&rdquo;
          </div>
        )}

        {/* ── Biomechanical / Clinical Rationale ── */}
        {action.rationale && (
          <div className="rounded-2xl border border-cyan-500/20 bg-cyan-950/20 p-3 flex items-start gap-2.5">
            <span className="text-sm shrink-0">🧠</span>
            <div className="text-xs leading-relaxed text-cyan-100/90 font-medium">
              <strong className="text-cyan-300">Criterio Clínico: </strong>
              {action.rationale}
            </div>
          </div>
        )}

        {error && !applied && (
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3 flex items-start gap-2 text-xs text-rose-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
            <span>
              <strong className="text-rose-300">No se aplicó:</strong> {error}
            </span>
          </div>
        )}

        {/* ── Action Confirmation Bar ── */}
        <div className="pt-2 border-t border-white/5 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-xs font-semibold text-white/70 text-center sm:text-left">
            {applied
              ? '✓ Cambios sincronizados en el expediente.'
              : invalid
                ? 'Propuesta inválida en BD. Pídele al Agente que la ajuste.'
                : 'Requiere tu permiso como entrenador para aplicarse:'}
          </p>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            {applied ? (
              <div className="flex items-center gap-1.5 w-full sm:w-auto justify-center px-4 py-2 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-black uppercase tracking-wider">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                Aplicado
              </div>
            ) : invalid ? (
              <div className="flex items-center gap-1.5 w-full sm:w-auto justify-center px-4 py-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-black uppercase tracking-wider">
                <AlertTriangle className="w-4 h-4" />
                No aplicable
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setDismissed(true)}
                  disabled={applying}
                  className="flex-1 sm:flex-initial px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-white/60 hover:text-white text-xs font-bold uppercase tracking-wider border border-white/10 transition-all cursor-pointer disabled:opacity-50"
                >
                  Descartar
                </button>

                <button
                  type="button"
                  onClick={handleApply}
                  disabled={applying}
                  className={`flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r ${
                    action.action === 'eliminar_rutina'
                      ? 'from-rose-600 to-red-700 hover:from-rose-500 hover:to-red-600 text-white'
                      : 'from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-slate-950'
                  } text-xs font-black uppercase tracking-wider shadow-lg shadow-emerald-500/20 transition-all active:scale-95 cursor-pointer disabled:opacity-50`}
                >
                  {applying ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Aplicando...
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Autorizar y Aplicar
                    </>
                  )}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
