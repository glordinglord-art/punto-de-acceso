import { api } from "@/shared/lib/api";
import type { ApiResponse } from "@/shared/types/common.types";
import type { ClinicalMediaAttachmentPayload } from "../utils/clinical-media-optimizer";

export interface ChatMessage {
  id: string;
  role: 'user' | 'ai';
  content: string;
  createdAt: string;
  /** Vista previa local en la sesión actual (no infla BD ni reenvía tokens) */
  previewDataUrl?: string;
  previewBadge?: string;
}

// ═══════════════════════════════════════════════════════════
// CLINICAL & ROUTINE ACTION TYPES — 15 Actions across 6 Domains
// ═══════════════════════════════════════════════════════════

export interface ExerciseSpec {
  name: string;
  sets?: number;
  reps?: string;
  muscleGroup?: string;
  restSeconds?: number;
  targetWeight?: number;
  observations?: string;
}

export interface RoutineActionBase {
  action: string;
  clientId?: string;
  clientName: string;
  routineId?: string;
  routineName?: string;
  previousRoutineName?: string;
  rationale?: string;
  purgeAllInactive?: boolean;
}

export interface SustituirEjercicioAction extends RoutineActionBase {
  action: 'sustituir_ejercicio';
  dayNumber?: number;
  dayFocus?: string;
  currentExercise?: { name: string; setsReps?: string };
  proposedExercise?: { name: string; setsReps?: string } & Partial<ExerciseSpec>;
  oldExercise?: string;
  newExercise?: string;
}

export interface ReemplazarDiaAction extends RoutineActionBase {
  action: 'reemplazar_dia';
  dayNumber?: number;
  dayFocus?: string;
  currentExercises?: string[];
  newExercises: ExerciseSpec[];
}

export interface AgregarEjercicioAction extends RoutineActionBase {
  action: 'agregar_ejercicio';
  dayNumber?: number;
  dayFocus?: string;
  exercises?: ExerciseSpec[];
  exerciseName?: string;
  sets?: number;
  reps?: string;
}

export interface EliminarEjercicioAction extends RoutineActionBase {
  action: 'eliminar_ejercicio';
  dayNumber?: number;
  dayFocus?: string;
  exercisesToRemove?: string[];
  exerciseName?: string;
}

export interface ActualizarCargaEjercicioAction extends RoutineActionBase {
  action: 'actualizar_carga_ejercicio';
  dayNumber?: number;
  exerciseName: string;
  sets?: number;
  reps?: string;
  targetWeight?: number;
  unit?: string;
  restSeconds?: number;
  intensity?: string;
  observations?: string;
}

export interface CrearRutinaAction extends RoutineActionBase {
  action: 'crear_rutina';
  description?: string;
  weekCount?: number;
  days: Array<{
    dayNumber: number;
    focusArea: string;
    isRestDay?: boolean;
    restDayNote?: string;
    exercises?: ExerciseSpec[];
  }>;
}

export interface EliminarRutinaAction extends RoutineActionBase {
  action: 'eliminar_rutina' | 'delete_routine';
  purgeAllInactive?: boolean;
}

export interface ModificarRutinaAction extends RoutineActionBase {
  action: 'modificar_rutina' | 'update_routine';
  changes?: {
    name?: string;
    description?: string;
    weekCount?: number;
    days?: CrearRutinaAction['days'];
    [key: string]: unknown;
  };
}

export interface ActualizarMetasAction extends RoutineActionBase {
  action: 'actualizar_metas_nutricionales';
  targetCalories?: number;
  calories?: number;
  targetProtein?: number;
  protein?: number;
  targetCarbs?: number;
  carbs?: number;
  targetFats?: number;
  fats?: number;
  fat?: number;
  waterLitersTarget?: number;
  waterLiters?: number;
  dietaryGoal?: string;
  dietaryPreferences?: string;
  nutritionWhy?: string;
}

export interface ActualizarPerfilAtletaAction extends RoutineActionBase {
  action: 'actualizar_perfil_atleta';
  name?: string;
  phone?: string;
  weight?: number;
  height?: number;
  age?: number;
  gender?: string;
  experienceLevel?: string;
  equipmentAccess?: string;
  medicalConditions?: string;
  injuries?: string;
  dietaryPreferences?: string;
  allergies?: string;
  weightUnitPreference?: string;
  unit?: string;
  targetBedtime?: string;
  targetWakeTime?: string;
  deepWhy?: string;
  mainObstacle?: string;
}

export interface ActualizarPacto90DiasAction extends RoutineActionBase {
  action: 'actualizar_pacto_90_dias';
  startDate?: string;
  biometricMode?: string;
  currentWeightKg?: number;
  targetWeightKg?: number;
  weeklyDeltaTargetKg?: number;
  currentBodyFatPct?: number;
  targetBodyFatPct?: number;
  strengthExercise?: string;
  strengthCurrentWeight?: number;
  strengthTargetWeight?: number;
  strengthWeeklyProgression?: number;
  skillName?: string;
  skillCurrentMark?: string;
  skillTargetMark?: string;
  aerobicEnabled?: boolean;
  aerobicMetric?: string;
  aerobicTargetMark?: string;
  weightUnit?: string;
}

export interface GuardarMapaMacrocicloAction extends RoutineActionBase {
  action: 'guardar_mapa_macrociclo';
  title?: string;
  splitType?: string;
  weeklyVolumeTarget?: string;
  mesocycles?: Array<{
    number: number;
    weeks: string;
    name: string;
    focus: string;
    volumeRange: string;
  }>;
}

export interface RegistrarValoracionFisicaAction extends RoutineActionBase {
  action: 'registrar_valoracion_fisica';
  assessmentId?: string;
  date?: string;
  updateLatest?: boolean;
  weight?: number;
  unit?: string;
  bodyFatPct?: number;
  fatPercentage?: number;
  musclePercentage?: number;
  waterPercentage?: number;
  bonePercentage?: number;
  waist?: number;
  neck?: number;
  hip?: number;
  back?: number;
  chest?: number;
  pectoral?: number;
  espalda?: number;
  escapula?: number;
  rightArm?: number;
  leftArm?: number;
  rightThigh?: number;
  leftThigh?: number;
  rightKnee?: number;
  leftKnee?: number;
  rightCalf?: number;
  leftCalf?: number;
  notes?: string;
}

export interface PublicarReporteSemanalAction extends RoutineActionBase {
  action: 'publicar_reporte_semanal';
  weekNumber?: number;
  summary: string;
  wins?: string;
  nextWeekFocus?: string;
  trainingScore?: number;
  nutritionScore?: number;
  recoveryScore?: number;
  isDeloadWeek?: boolean;
}

export interface GuardarNotaClinicaAction extends RoutineActionBase {
  action: 'guardar_nota_clinica';
  note: string;
  replace?: boolean;
}

export type RoutineAction =
  | SustituirEjercicioAction
  | ReemplazarDiaAction
  | AgregarEjercicioAction
  | EliminarEjercicioAction
  | ActualizarCargaEjercicioAction
  | CrearRutinaAction
  | EliminarRutinaAction
  | ModificarRutinaAction
  | ActualizarMetasAction
  | ActualizarPerfilAtletaAction
  | ActualizarPacto90DiasAction
  | GuardarMapaMacrocicloAction
  | RegistrarValoracionFisicaAction
  | PublicarReporteSemanalAction
  | GuardarNotaClinicaAction;

/** Estado de un bloque de accion dentro de un mensaje del Director Clinico. */
export type ActionStatus = 'pending' | 'applied' | 'invalid';

export interface ParsedAction {
  index: number;
  status: ActionStatus;
  data: RoutineAction;
}

export interface ExecuteActionResult {
  success: boolean;
  action: string;
  message: string;
  clientName: string;
  routineName?: string;
  followUpMessage?: string;
  trainerPrivateNotes?: string;
  [key: string]: unknown;
}

export const clinicalAgentService = {
  sendMessage: (
    trainerId: string,
    message: string,
    signal?: AbortSignal,
    attachment?: ClinicalMediaAttachmentPayload,
  ) =>
    api.post<ApiResponse<{ reply: string; messageId: string | null }>>(
      `/clinical-agent/chat/${trainerId}`,
      { message, ...(attachment ? { attachment } : {}) },
      { signal },
    ),

  getHistory: (trainerId: string) =>
    api.get<ApiResponse<ChatMessage[]>>(`/clinical-agent/history/${trainerId}`),

  clearHistory: (trainerId: string) =>
    api.delete<ApiResponse<null>>(`/clinical-agent/history/${trainerId}`),

  executeAction: (
    trainerId: string,
    action: RoutineAction,
    source?: {
      messageId?: string;
      actionIndex?: number;
      scope?: 'global' | 'athlete_case';
    },
  ) =>
    api.post<ApiResponse<ExecuteActionResult>>(
      `/clinical-agent/execute-action/${trainerId}`,
      { ...action, ...source },
    ),

  sendAthleteCaseMessage: (
    athleteId: string,
    payload: {
      trainerId?: string;
      message: string;
      trainerPrivateNotes?: string;
      attachment?: ClinicalMediaAttachmentPayload;
    },
    signal?: AbortSignal,
  ) =>
    api.post<
      ApiResponse<{
        reply: string;
        messageId: string | null;
        trainerPrivateNotes: string;
      }>
    >(`/clinical-agent/athlete/${athleteId}/chat`, payload, { signal }),

  getAthleteCaseHistory: (athleteId: string) =>
    api.get<
      ApiResponse<{ trainerPrivateNotes: string; messages: ChatMessage[] }>
    >(`/clinical-agent/athlete/${athleteId}/history`),

  clearAthleteCaseHistory: (athleteId: string) =>
    api.delete<ApiResponse<null>>(`/clinical-agent/athlete/${athleteId}/history`),
};

// ─── Parser de bloques de accion ──────────────────────────────────────────

const MARKERS: Record<string, ActionStatus> = {
  ACCION_RUTINA: 'pending',
  ACCION_CLINICA: 'pending',
  ACCION_APLICADA: 'applied',
  ACCION_INVALIDA: 'invalid',
  PROPUESTA_RUTINA: 'pending',
  COMANDO_RUTINA: 'pending',
};

const ACTION_ALIASES: Record<string, RoutineAction['action']> = {
  replace_exercise: 'sustituir_ejercicio',
  replace_day: 'reemplazar_dia',
  add_exercise: 'agregar_ejercicio',
  remove_exercise: 'eliminar_ejercicio',
  update_load: 'actualizar_carga_ejercicio',
  ajustar_ejercicio: 'actualizar_carga_ejercicio',
  modificar_ejercicio: 'actualizar_carga_ejercicio',
  ajustar_carga: 'actualizar_carga_ejercicio',
  delete_routine: 'eliminar_rutina',
  update_routine: 'modificar_rutina',
  create_routine: 'crear_rutina',
  create_and_assign_routine: 'crear_rutina',
  update_nutrition: 'actualizar_metas_nutricionales',
  actualizar_nutricion: 'actualizar_metas_nutricionales',
  actualizar_perfil_nutricional: 'actualizar_metas_nutricionales',
  actualizar_metas: 'actualizar_metas_nutricionales',
  update_athlete_profile: 'actualizar_perfil_atleta',
  actualizar_datos_usuario: 'actualizar_perfil_atleta',
  actualizar_perfil: 'actualizar_perfil_atleta',
  actualizar_sueno: 'actualizar_perfil_atleta',
  actualizar_lesiones: 'actualizar_perfil_atleta',
  update_hero_pact: 'actualizar_pacto_90_dias',
  actualizar_pacto: 'actualizar_pacto_90_dias',
  actualizar_metas_90_dias: 'actualizar_pacto_90_dias',
  actualizar_pacto_120_dias: 'actualizar_pacto_90_dias',
  save_macrocycle_map: 'guardar_mapa_macrociclo',
  actualizar_macrociclo: 'guardar_mapa_macrociclo',
  log_weighin: 'registrar_valoracion_fisica',
  registrar_pesaje: 'registrar_valoracion_fisica',
  registrar_medidas: 'registrar_valoracion_fisica',
  crear_valoracion: 'registrar_valoracion_fisica',
  publish_weekly_report: 'publicar_reporte_semanal',
  append_private_note: 'guardar_nota_clinica',
  actualizar_bitacora_privada: 'guardar_nota_clinica',
};

function findJsonEnd(content: string, from: number): number {
  let depth = 0;
  let inString = false;
  let escape = false;
  for (let i = from; i < content.length; i++) {
    const char = content[i];
    if (escape) {
      escape = false;
      continue;
    }
    if (char === '\\') {
      escape = true;
      continue;
    }
    if (char === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (char === '{') depth++;
    else if (char === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

export function parseRoutineActions(content: string): {
  actions: ParsedAction[];
  cleanText: string;
} {
  const actions: ParsedAction[] = [];
  const regex = new RegExp(`\\[(${Object.keys(MARKERS).join('|')}):`, 'g');
  let text = '';
  let cursor = 0;
  let index = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(content)) !== null) {
    const marker = match[1];
    const jsonStart = content.indexOf('{', match.index + match[0].length);
    const jsonEnd = jsonStart === -1 ? -1 : findJsonEnd(content, jsonStart);
    text += content.slice(cursor, match.index);

    if (jsonEnd === -1) {
      cursor = content.length;
      break;
    }
    const closing = content.indexOf(']', jsonEnd);
    cursor = closing === -1 ? jsonEnd + 1 : closing + 1;
    regex.lastIndex = cursor;

    try {
      const parsed = JSON.parse(content.slice(jsonStart, jsonEnd + 1));
      if (marker === 'PROPUESTA_RUTINA' && !parsed.action) {
        parsed.action = 'sustituir_ejercicio';
      }
      parsed.action = ACTION_ALIASES[parsed.action] ?? parsed.action;
      actions.push({ index, status: MARKERS[marker], data: parsed });
    } catch (err) {
      console.error('Bloque de accion con JSON invalido:', err);
    }
    index++;
  }
  text += content.slice(cursor);

  if (actions.length === 0) {
    const codeBlock = text.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/);
    if (codeBlock) {
      try {
        const parsed = JSON.parse(codeBlock[1]);
        if (
          (parsed.clientName || parsed.clientId) &&
          (parsed.action || parsed.currentExercise)
        ) {
          parsed.action ??= 'sustituir_ejercicio';
          parsed.action = ACTION_ALIASES[parsed.action] ?? parsed.action;
          actions.push({ index: -1, status: 'pending', data: parsed });
          text = text.replace(codeBlock[0], '');
        }
      } catch {
        // no era una accion
      }
    }
  }

  const cleanText = text
    .replace(/\(ID:\s*[0-9a-f-]{10,}\)/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { actions, cleanText };
}
