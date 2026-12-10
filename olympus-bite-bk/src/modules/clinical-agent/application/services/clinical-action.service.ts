import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { MuscleGroup, Prisma } from '@prisma/client';
import { PrismaService } from '../../../../shared/infrastructure/prisma/prisma.service';
import { TrainerScopeService } from '../../../../shared/application/trainer-scope/trainer-scope.service';
import {
  APPLIED_MARKER,
  extractActionBlocks,
  normalizeText,
  parseSetsReps,
  setBlockMarker,
  tokens,
  toInt,
  toNumber,
  toReps,
  toRestSeconds,
} from './routine-action-markers';

type Payload = Record<string, unknown>;
type Tx = Prisma.TransactionClient;

const ROUTINE_INCLUDE = {
  routineDays: {
    orderBy: { dayNumber: 'asc' as const },
    include: { exercises: { orderBy: { order: 'asc' as const } } },
  },
} satisfies Prisma.RoutineInclude;

type LoadedRoutine = Prisma.RoutineGetPayload<{
  include: typeof ROUTINE_INCLUDE;
}>;
type LoadedDay = LoadedRoutine['routineDays'][number];
type LoadedExercise = LoadedDay['exercises'][number];

interface Athlete {
  id: string;
  name: string;
}

interface NormalizedExercise {
  name: string;
  muscleGroup: MuscleGroup;
  sets: number;
  reps: string;
  restSeconds: number;
  observations: string | null;
  targetWeight: number | null;
  intensity: string;
}

interface NormalizedDay {
  dayNumber: number;
  focusArea: string;
  isRestDay: boolean;
  restDayNote: string | null;
  exercises: NormalizedExercise[];
}

/** Ejercicio localizado por posicion, para poder seguirlo en una copia versionada. */
interface ExerciseRef {
  dayNumber: number;
  position: number;
  exercise: LoadedExercise;
}

/** Resultado de planificar una accion: todo resuelto, nada escrito aun. */
interface ActionPlan {
  athlete: Athlete;
  commit: (tx: Tx) => Promise<Payload>;
}

export const SUPPORTED_ACTIONS = [
  'sustituir_ejercicio',
  'reemplazar_dia',
  'agregar_ejercicio',
  'eliminar_ejercicio',
  'actualizar_carga_ejercicio',
  'crear_rutina',
  'eliminar_rutina',
  'modificar_rutina',
  'actualizar_metas_nutricionales',
  'actualizar_perfil_atleta',
  'actualizar_pacto_90_dias',
  'guardar_mapa_macrociclo',
  'registrar_valoracion_fisica',
  'publicar_reporte_semanal',
  'guardar_nota_clinica',
] as const;

const ACTION_ALIASES: Record<string, string> = {
  // Rutina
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
  // Nutrición e hidratación
  update_nutrition: 'actualizar_metas_nutricionales',
  actualizar_nutricion: 'actualizar_metas_nutricionales',
  actualizar_perfil_nutricional: 'actualizar_metas_nutricionales',
  actualizar_metas: 'actualizar_metas_nutricionales',
  // Perfil general, lesiones y sueño
  update_athlete_profile: 'actualizar_perfil_atleta',
  actualizar_datos_usuario: 'actualizar_perfil_atleta',
  actualizar_perfil: 'actualizar_perfil_atleta',
  actualizar_sueno: 'actualizar_perfil_atleta',
  actualizar_lesiones: 'actualizar_perfil_atleta',
  // Pacto de 90 días y macrociclo
  update_hero_pact: 'actualizar_pacto_90_dias',
  actualizar_pacto: 'actualizar_pacto_90_dias',
  actualizar_metas_90_dias: 'actualizar_pacto_90_dias',
  actualizar_pacto_120_dias: 'actualizar_pacto_90_dias',
  save_macrocycle_map: 'guardar_mapa_macrociclo',
  actualizar_macrociclo: 'guardar_mapa_macrociclo',
  // Valoración física / pesaje, reporte semanal y bitácora privada
  log_weighin: 'registrar_valoracion_fisica',
  registrar_pesaje: 'registrar_valoracion_fisica',
  registrar_medidas: 'registrar_valoracion_fisica',
  crear_valoracion: 'registrar_valoracion_fisica',
  publish_weekly_report: 'publicar_reporte_semanal',
  append_private_note: 'guardar_nota_clinica',
  actualizar_bitacora_privada: 'guardar_nota_clinica',
};

/** Fases que usa la ficha del cliente (ClientProfileModal / FitnessGoal). */
const DIETARY_GOALS = ['deficit', 'volumen', 'mantenimiento', 'recomposicion'];

const DIETARY_GOAL_ALIASES: Record<string, string> = {
  deficit: 'deficit',
  definicion: 'deficit',
  perdida: 'deficit',
  perdidadepeso: 'deficit',
  perdidadegrasa: 'deficit',
  weightloss: 'deficit',
  weight_loss: 'deficit',
  cut: 'deficit',
  volumen: 'volumen',
  superavit: 'volumen',
  surplus: 'volumen',
  hipertrofia: 'volumen',
  gananciamuscular: 'volumen',
  musclegain: 'volumen',
  muscle_gain: 'volumen',
  bulk: 'volumen',
  mantenimiento: 'mantenimiento',
  maintenance: 'mantenimiento',
  normocalorica: 'mantenimiento',
  recomposicion: 'recomposicion',
  recomposicioncorporal: 'recomposicion',
  recomp: 'recomposicion',
  recomposition: 'recomposicion',
};

/**
 * Se aplica al grupo que manda la IA y, si no sirve, al nombre del ejercicio.
 * El orden importa: lo mas especifico primero ("curl femoral" antes que "curl").
 */
const MUSCLE_ALIASES: Array<[RegExp, MuscleGroup]> = [
  [
    /isquio|femoral|hamstring|peso muerto rumano|\brdl\b/,
    MuscleGroup.hamstrings,
  ],
  [
    /cuadricep|quad|sentadilla|squat|prensa|zancada|lunge|hack/,
    MuscleGroup.quads,
  ],
  [/hip thrust|puente de gluteo/, MuscleGroup.glutes],
  [/pantorrill|gemel|calf|calves|soleo/, MuscleGroup.calves],
  [/abductor/, MuscleGroup.abductors],
  [/aductor|adductor/, MuscleGroup.adductors],
  [/glute/, MuscleGroup.glutes],
  [
    /pecho|pectoral|chest|press banca|bench|apertura|pec deck|crossover/,
    MuscleGroup.chest,
  ],
  [
    /espalda|dorsal|back|lats?\b|remo|jalon|dominada|pull ?up|pulldown|pullover/,
    MuscleGroup.back,
  ],
  [
    /hombro|deltoid|shoulder|press militar|elevacion(es)? lateral|face pull/,
    MuscleGroup.shoulders,
  ],
  [/trapecio|trap/, MuscleGroup.traps],
  [/antebrazo|forearm/, MuscleGroup.forearms],
  [/tricep|press frances|pushdown|fondos/, MuscleGroup.triceps],
  [/bicep|\bcurl\b/, MuscleGroup.biceps],
  [/core|lumbar|plancha|plank/, MuscleGroup.core],
  [/abdom|abs\b|crunch/, MuscleGroup.abs],
  [/cardio/, MuscleGroup.cardio],
  [/hibrid|hybrid/, MuscleGroup.hybrid],
  [/pierna|leg/, MuscleGroup.legs],
  [/cuerpo completo|full ?body/, MuscleGroup.full_body],
];

/**
 * Ejecuta las acciones que propone el Director Clinico sobre rutinas y perfiles.
 *
 * Cada accion se resuelve primero por completo (atleta, rutina, dia, ejercicio)
 * contra la base de datos y solo despues se escribe, en una unica transaccion.
 * La misma resolucion se usa como validacion previa (`preflight`) al generar la
 * respuesta, de modo que el coach no vea botones de "Aplicar" que van a fallar.
 */
@Injectable()
export class ClinicalActionService {
  private readonly logger = new Logger(ClinicalActionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly trainerScope: TrainerScopeService,
  ) {}

  /** Valida una accion sin escribir nada. Devuelve el motivo si no es aplicable. */
  async preflight(trainerId: string, payload: Payload): Promise<string | null> {
    try {
      await this.plan(trainerId, payload);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : String(err);
    }
  }

  async execute(
    trainerId: string,
    payload: Payload,
    source?: {
      messageId?: string;
      actionIndex?: number;
      scope?: 'global' | 'athlete_case';
    },
  ): Promise<Payload> {
    const plan = await this.plan(trainerId, payload);
    const precheckedSource = await this.loadSourceMessage(
      trainerId,
      plan.athlete.id,
      source,
    );

    const { result, sourceRole } = await this.prisma.$transaction(
      async (tx) => {
        // Bloqueo a nivel de fila del atleta: serializa acciones concurrentes
        // sobre el mismo expediente (ej. "Autorizar todas las propuestas")
        // evitando pérdida de campos en anamnesisData, sin bloquear otros atletas.
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${plan.athlete.id} FOR UPDATE`;

        let lockedRole: string | undefined = precheckedSource?.role;
        if (source?.messageId && source.actionIndex !== undefined) {
          const lockedMsgs = await tx.$queryRaw<
            Array<{
              id: string;
              user_id: string;
              role: string;
              content: string;
            }>
          >`SELECT id, user_id, role, content FROM diet_chat_messages WHERE id = ${source.messageId} FOR UPDATE`;
          const freshMsg = lockedMsgs.find(
            (m) =>
              (m.user_id === trainerId && m.role === 'clinical_ai') ||
              (m.user_id === plan.athlete.id && m.role === 'clinical_case_ai'),
          );
          if (freshMsg) {
            lockedRole = freshMsg.role;
            const freshBlock = extractActionBlocks(freshMsg.content).find(
              (b) => b.index === source.actionIndex,
            );
            if (freshBlock?.status === 'applied') {
              throw new ConflictException(
                'Esta acción ya se aplicó. Si quieres repetirla, pídesela de nuevo al Director Clínico.',
              );
            }
            const res = await plan.commit(tx);
            if (freshBlock) {
              await tx.dietChatMessage.update({
                where: { id: freshMsg.id },
                data: {
                  content: setBlockMarker(
                    freshMsg.content,
                    source.actionIndex,
                    APPLIED_MARKER,
                  ),
                },
              });
            }
            return { result: res, sourceRole: lockedRole };
          }
        }

        const res = await plan.commit(tx);
        return { result: res, sourceRole: lockedRole };
      },
      { timeout: 25000, maxWait: 15000 },
    );

    const followUpMessage = this.buildFollowUp(result, payload, plan.athlete);
    const isAthleteCase =
      sourceRole === 'clinical_case_ai' || source?.scope === 'athlete_case';
    try {
      await this.prisma.dietChatMessage.create({
        data: {
          userId: isAthleteCase ? plan.athlete.id : trainerId,
          role: isAthleteCase ? 'clinical_case_ai' : 'clinical_ai',
          content: followUpMessage,
        },
      });
    } catch (err) {
      this.logger.warn(`No se pudo guardar la confirmacion en el chat: ${err}`);
    }

    this.logger.log(
      `✅ [${String(result.action)}] ${plan.athlete.name} por coach ${trainerId}: ${String(result.message)}`,
    );
    return { success: true, ...result, followUpMessage };
  }

  // ─── Mensaje de origen (para marcar la accion como aplicada) ────────────

  private async loadSourceMessage(
    trainerId: string,
    athleteId: string,
    source?: {
      messageId?: string;
      actionIndex?: number;
      scope?: 'global' | 'athlete_case';
    },
  ) {
    if (!source?.messageId || source.actionIndex === undefined) return null;
    const message = await this.prisma.dietChatMessage.findFirst({
      where: {
        id: source.messageId,
        OR: [
          { userId: trainerId, role: 'clinical_ai' },
          { userId: athleteId, role: 'clinical_case_ai' },
        ],
      },
    });
    if (!message) return null;
    const block = extractActionBlocks(message.content).find(
      (b) => b.index === source.actionIndex,
    );
    if (block?.status === 'applied') {
      throw new ConflictException(
        'Esta acción ya se aplicó. Si quieres repetirla, pídesela de nuevo al Director Clínico.',
      );
    }
    return block ? message : null;
  }

  // ─── Planificacion por tipo de accion ───────────────────────────────────

  private async plan(trainerId: string, raw: Payload): Promise<ActionPlan> {
    const action = this.normalizeActionName(raw.action);
    const athlete = await this.resolveAthlete(trainerId, raw);

    switch (action) {
      case 'sustituir_ejercicio':
        return this.planSubstitute(athlete, raw);
      case 'reemplazar_dia':
        return this.planReplaceDay(athlete, raw);
      case 'agregar_ejercicio':
        return this.planAddExercises(athlete, raw);
      case 'eliminar_ejercicio':
        return this.planRemoveExercises(athlete, raw);
      case 'actualizar_carga_ejercicio':
        return this.planUpdateExerciseLoad(athlete, raw);
      case 'crear_rutina':
        return this.planCreateRoutine(trainerId, athlete, raw);
      case 'eliminar_rutina':
        return this.planDeleteRoutine(athlete, raw);
      case 'modificar_rutina':
        return this.planUpdateRoutine(athlete, raw);
      case 'actualizar_metas_nutricionales':
        return this.planNutritionTargets(athlete, raw);
      case 'actualizar_perfil_atleta':
        return this.planUpdateAthleteProfile(athlete, raw);
      case 'actualizar_pacto_90_dias':
        return this.planUpdateHeroPact(athlete, raw);
      case 'guardar_mapa_macrociclo':
        return this.planSaveMacrocycleMap(athlete, raw);
      case 'registrar_valoracion_fisica':
        return this.planPhysicalAssessment(trainerId, athlete, raw);
      case 'publicar_reporte_semanal':
        return this.planPublishWeeklyReport(trainerId, athlete, raw);
      case 'guardar_nota_clinica':
        return this.planAppendClinicalNote(athlete, raw);
      default:
        throw new BadRequestException(
          `Acción no reconocida: "${String(raw.action)}".`,
        );
    }
  }

  private async planSubstitute(
    athlete: Athlete,
    raw: Payload,
  ): Promise<ActionPlan> {
    const routine = await this.resolveRoutine(athlete, raw);
    const day = this.resolveOptionalDay(routine, raw);
    const current = asObject(raw.currentExercise);
    const proposed = asObject(raw.proposedExercise);
    const currentName = asString(current.name) ?? asString(raw.oldExercise);
    const newName = asString(proposed.name) ?? asString(raw.newExercise);
    if (!currentName || !newName) {
      throw new BadRequestException(
        'Falta el ejercicio actual o el ejercicio propuesto.',
      );
    }

    const ref = this.resolveExercise(routine, currentName, day);
    const fromSetsReps = parseSetsReps(proposed.setsReps);
    const sets = clampInt(toInt(proposed.sets) ?? fromSetsReps.sets, 1, 10);
    const reps = toReps(proposed.reps) ?? fromSetsReps.reps;
    const restSeconds = clampInt(toRestSeconds(proposed.restSeconds), 0, 600);
    const rawPropWeight = toNumber(proposed.targetWeight ?? proposed.weight);
    const propUnit =
      normalizeText(proposed.unit ?? raw.unit) === 'lbs' ? 'lbs' : 'kg';
    const targetWeight =
      rawPropWeight !== undefined
        ? propUnit === 'lbs'
          ? Math.round((rawPropWeight / 2.20462) * 10) / 10
          : Math.round(rawPropWeight * 10) / 10
        : undefined;
    const muscleGroup = proposed.muscleGroup
      ? this.resolveMuscleGroup(proposed.muscleGroup, ref.exercise.muscleGroup)
      : undefined;
    const rationale = asString(raw.rationale);

    return {
      athlete,
      commit: async (tx) => {
        const target = await this.versionIfLogged(tx, routine, [ref]);
        const exercise = target.refs[0].exercise;
        await tx.exercise.update({
          where: { id: exercise.id },
          data: {
            name: newName,
            ...(sets !== undefined && { sets }),
            ...(reps && { reps }),
            ...(restSeconds !== undefined && { restSeconds }),
            ...(targetWeight !== undefined && { targetWeight }),
            ...(muscleGroup && { muscleGroup }),
            observations: joinNotes(
              asString(proposed.observations),
              rationale && `[Ajuste Equipo Vital Fit: ${rationale}]`,
            ),
          },
        });
        await this.touch(tx, target.routine.id);
        const setsReps =
          sets || reps
            ? ` (${sets ?? exercise.sets}x${reps ?? exercise.reps})`
            : '';
        return {
          action: 'sustituir_ejercicio',
          message: `Se sustituyó "${exercise.name}" por "${newName}"${setsReps} en el día ${ref.dayNumber} de "${target.routine.name}" de ${athlete.name}.`,
          clientName: athlete.name,
          routineName: target.routine.name,
          oldExercise: exercise.name,
          newExercise: newName,
          dayNumber: ref.dayNumber,
          versioned: target.versioned,
        };
      },
    };
  }

  private async planReplaceDay(
    athlete: Athlete,
    raw: Payload,
  ): Promise<ActionPlan> {
    const routine = await this.resolveRoutine(athlete, raw);
    const day = this.resolveDay(routine, raw);
    const newExercises = this.normalizeExercises(
      raw.newExercises ?? raw.exercises,
      asString(raw.rationale) ?? 'Rediseño del día',
    );
    if (newExercises.length === 0) {
      throw new BadRequestException(
        'La acción reemplazar_dia necesita la lista "newExercises" con al menos un ejercicio.',
      );
    }
    // dayFocus es el nuevo enfoque solo si el dia se localizo por numero; si se
    // uso para encontrar el dia, se conserva el nombre que ya tenia
    const newFocus =
      toInt(raw.dayNumber) === day.dayNumber
        ? (asString(raw.dayFocus) ?? day.focusArea)
        : day.focusArea;
    const refs = day.exercises.map((exercise, position) => ({
      dayNumber: day.dayNumber,
      position,
      exercise,
    }));

    return {
      athlete,
      commit: async (tx) => {
        const target = await this.versionIfLogged(tx, routine, refs);
        const targetDay = this.dayOf(target.routine, day.dayNumber);
        await tx.exercise.deleteMany({ where: { routineDayId: targetDay.id } });
        await tx.routineDay.update({
          where: { id: targetDay.id },
          data: { focusArea: newFocus, isRestDay: false },
        });
        await tx.exercise.createMany({
          data: newExercises.map((ex, idx) => ({
            ...ex,
            routineDayId: targetDay.id,
            order: idx + 1,
          })),
        });
        await this.touch(tx, target.routine.id);
        return {
          action: 'reemplazar_dia',
          message: `Día ${day.dayNumber} (${newFocus}) rediseñado en "${target.routine.name}" de ${athlete.name}: ${day.exercises.length} ejercicios reemplazados por ${newExercises.length}.`,
          clientName: athlete.name,
          routineName: target.routine.name,
          dayNumber: day.dayNumber,
          dayFocus: newFocus,
          oldExercises: day.exercises.map((e) => e.name),
          newExercises: newExercises.map((e) => e.name),
          versioned: target.versioned,
        };
      },
    };
  }

  private async planAddExercises(
    athlete: Athlete,
    raw: Payload,
  ): Promise<ActionPlan> {
    const routine = await this.resolveRoutine(athlete, raw);
    const day = this.resolveDay(routine, raw);
    const existing = new Set(day.exercises.map((e) => normalizeText(e.name)));
    const singleName = asString(raw.exerciseName) ?? asString(raw.name);
    const rawList =
      raw.exercises ??
      raw.newExercises ??
      (singleName
        ? [
            {
              name: singleName,
              muscleGroup: raw.muscleGroup,
              sets: raw.sets,
              reps: raw.reps,
              restSeconds: raw.restSeconds,
              targetWeight: raw.targetWeight,
              observations: raw.observations,
              intensity: raw.intensity,
            },
          ]
        : []);
    const exercises = this.normalizeExercises(
      rawList,
      asString(raw.rationale) ?? 'Complemento de entrenamiento',
    ).filter((ex) => !existing.has(normalizeText(ex.name)));
    if (exercises.length === 0) {
      throw new BadRequestException(
        `No hay ejercicios nuevos para agregar al día ${day.dayNumber}: la lista está vacía o ya están en la rutina.`,
      );
    }
    const maxOrder = day.exercises.reduce((m, e) => Math.max(m, e.order), 0);

    return {
      athlete,
      commit: async (tx) => {
        await tx.exercise.createMany({
          data: exercises.map((ex, idx) => ({
            ...ex,
            routineDayId: day.id,
            order: maxOrder + idx + 1,
          })),
        });
        await this.touch(tx, routine.id);
        return {
          action: 'agregar_ejercicio',
          message: `Se agregaron ${exercises.length} ejercicio(s) al día ${day.dayNumber} (${day.focusArea}) de "${routine.name}" de ${athlete.name}.`,
          clientName: athlete.name,
          routineName: routine.name,
          dayNumber: day.dayNumber,
          dayFocus: day.focusArea,
          addedExercises: exercises.map((e) => e.name),
        };
      },
    };
  }

  private async planRemoveExercises(
    athlete: Athlete,
    raw: Payload,
  ): Promise<ActionPlan> {
    const routine = await this.resolveRoutine(athlete, raw);
    const day = this.resolveOptionalDay(routine, raw);
    const names = asStringArray(
      raw.exercisesToRemove ?? raw.exerciseName ?? raw.name,
    );
    if (names.length === 0) {
      throw new BadRequestException(
        'La acción eliminar_ejercicio necesita "exercisesToRemove" (o "exerciseName") con al menos un ejercicio.',
      );
    }
    const refs: ExerciseRef[] = [];
    for (const name of names) {
      const ref = this.resolveExercise(routine, name, day);
      if (!refs.some((r) => r.exercise.id === ref.exercise.id)) refs.push(ref);
    }

    return {
      athlete,
      commit: async (tx) => {
        const target = await this.versionIfLogged(tx, routine, refs);
        await tx.exercise.deleteMany({
          where: { id: { in: target.refs.map((r) => r.exercise.id) } },
        });
        await this.touch(tx, target.routine.id);
        const removed = refs.map((r) => r.exercise.name);
        return {
          action: 'eliminar_ejercicio',
          message: `Se retiraron ${removed.length} ejercicio(s) de "${target.routine.name}" de ${athlete.name}: ${removed.join(', ')}.`,
          clientName: athlete.name,
          routineName: target.routine.name,
          removedExercises: removed,
          versioned: target.versioned,
        };
      },
    };
  }

  private async planUpdateExerciseLoad(
    athlete: Athlete,
    raw: Payload,
  ): Promise<ActionPlan> {
    const routine = await this.resolveRoutine(athlete, raw);
    const day = this.resolveOptionalDay(routine, raw);
    const exerciseName =
      asString(raw.exerciseName) ??
      asString(raw.name) ??
      asString(asObject(raw.currentExercise).name);
    if (!exerciseName) {
      throw new BadRequestException(
        'Falta el nombre del ejercicio ("exerciseName") a modificar.',
      );
    }
    const ref = this.resolveExercise(routine, exerciseName, day);
    const fromSetsReps = parseSetsReps(raw.setsReps);
    const sets = clampInt(toInt(raw.sets) ?? fromSetsReps.sets, 1, 12);
    const reps = toReps(raw.reps) ?? fromSetsReps.reps;
    const restSeconds = clampInt(toRestSeconds(raw.restSeconds), 0, 600);
    const rawWeight = toNumber(raw.targetWeight ?? raw.weight);
    const unit = normalizeText(raw.unit) === 'lbs' ? 'lbs' : 'kg';
    const targetWeight =
      rawWeight !== undefined
        ? unit === 'lbs'
          ? Math.round((rawWeight / 2.20462) * 10) / 10
          : Math.round(rawWeight * 10) / 10
        : undefined;
    const rawIntensity = normalizeText(raw.intensity);
    const intensity = ['low', 'medium', 'high', 'failure', 'relax'].includes(
      rawIntensity,
    )
      ? rawIntensity
      : undefined;
    const observations = asString(raw.observations);
    const rationale = asString(raw.rationale);

    if (
      sets === undefined &&
      reps === undefined &&
      restSeconds === undefined &&
      targetWeight === undefined &&
      intensity === undefined &&
      observations === undefined
    ) {
      throw new BadRequestException(
        'Indica al menos un cambio para el ejercicio (sets, reps, targetWeight, restSeconds, intensity u observations).',
      );
    }

    return {
      athlete,
      commit: async (tx) => {
        const current = ref.exercise;
        const mergedObs =
          observations ??
          joinNotes(
            current.observations,
            rationale && `[Ajuste Vital Fit: ${rationale}]`,
          );
        await tx.exercise.update({
          where: { id: current.id },
          data: {
            ...(sets !== undefined && { sets }),
            ...(reps !== undefined && { reps }),
            ...(restSeconds !== undefined && { restSeconds }),
            ...(targetWeight !== undefined && { targetWeight }),
            ...(intensity !== undefined && { intensity }),
            ...(mergedObs !== null && { observations: mergedObs }),
          },
        });
        await this.touch(tx, routine.id);
        const parts = [
          sets !== undefined || reps !== undefined
            ? `${sets ?? current.sets}x${reps ?? current.reps}`
            : null,
          targetWeight !== undefined ? `${targetWeight} kg` : null,
          restSeconds !== undefined ? `${restSeconds}s descanso` : null,
        ].filter(Boolean);
        return {
          action: 'actualizar_carga_ejercicio',
          message: `Parámetros actualizados en "${current.name}" (Día ${ref.dayNumber} de "${routine.name}") para ${athlete.name}: ${parts.join(' · ') || 'observaciones actualizadas'}.`,
          clientName: athlete.name,
          routineName: routine.name,
          dayNumber: ref.dayNumber,
          exerciseName: current.name,
          sets: sets ?? current.sets,
          reps: reps ?? current.reps,
          targetWeight: targetWeight ?? current.targetWeight,
          restSeconds: restSeconds ?? current.restSeconds,
        };
      },
    };
  }

  private planCreateRoutine(
    trainerId: string,
    athlete: Athlete,
    raw: Payload,
  ): ActionPlan {
    const days = this.normalizeDays(raw.days);
    const name =
      asString(raw.routineName ?? raw.name ?? raw.title) ??
      `Rutina Vital Fit - ${athlete.name}`;
    const description = asString(raw.description) ?? '';
    const weekCount = clampInt(toInt(raw.weekCount), 1, 52) ?? 4;

    return {
      athlete,
      commit: async (tx) => {
        const previous = await tx.routine.findFirst({
          where: { clientId: athlete.id, isActive: true },
          select: { name: true },
        });
        await tx.routine.updateMany({
          where: { clientId: athlete.id, isActive: true },
          data: { isActive: false },
        });
        const created = await tx.routine.create({
          data: {
            name,
            description,
            trainerId,
            clientId: athlete.id,
            weekCount,
            isActive: true,
            routineDays: { create: days.map(toDayCreate) },
          },
        });
        const exercisesCount = days.reduce((n, d) => n + d.exercises.length, 0);
        return {
          action: 'crear_rutina',
          message: `Rutina "${created.name}" creada y activada para ${athlete.name}: ${days.length} días, ${exercisesCount} ejercicios.`,
          clientName: athlete.name,
          routineName: created.name,
          previousRoutineName: previous?.name ?? null,
          daysCount: days.length,
          exercisesCount,
        };
      },
    };
  }

  private async planDeleteRoutine(
    athlete: Athlete,
    raw: Payload,
  ): Promise<ActionPlan> {
    if (raw.purgeAllInactive === true) {
      const inactive = await this.prisma.routine.findMany({
        where: { clientId: athlete.id, isActive: false },
        select: { id: true, name: true },
      });
      if (inactive.length === 0) {
        throw new BadRequestException(
          `${athlete.name} no tiene rutinas inactivas para depurar.`,
        );
      }
      return {
        athlete,
        commit: async (tx) => {
          await tx.routine.deleteMany({
            where: { id: { in: inactive.map((r) => r.id) } },
          });
          return {
            action: 'eliminar_rutina',
            message: `Se eliminaron ${inactive.length} rutinas inactivas de ${athlete.name}.`,
            clientName: athlete.name,
            deletedCount: inactive.length,
            deletedRoutines: inactive.map((r) => r.name),
          };
        },
      };
    }

    // Antes, si no encontraba la rutina por nombre, borraba la ACTIVA. Ahora
    // solo se borra una rutina identificada sin ambiguedad.
    if (!raw.routineId && !raw.routineName) {
      throw new BadRequestException(
        'Para eliminar una rutina hace falta su "routineId" o su nombre exacto.',
      );
    }
    const routine = await this.resolveRoutine(athlete, raw, {
      fallbackToActive: false,
    });
    return {
      athlete,
      commit: async (tx) => {
        await tx.routine.delete({ where: { id: routine.id } });
        return {
          action: 'eliminar_rutina',
          message: `La rutina "${routine.name}" de ${athlete.name} fue eliminada.`,
          clientName: athlete.name,
          routineName: routine.name,
          wasActive: routine.isActive,
        };
      },
    };
  }

  private async planUpdateRoutine(
    athlete: Athlete,
    raw: Payload,
  ): Promise<ActionPlan> {
    const routine = await this.resolveRoutine(athlete, raw);
    const changes = asObject(raw.changes);
    const name = asString(changes.name ?? raw.newName);
    const description = asString(changes.description ?? raw.description);
    const weekCount = clampInt(
      toInt(changes.weekCount ?? raw.weekCount),
      1,
      52,
    );
    const rawDays = changes.days ?? raw.days;
    const days = rawDays !== undefined ? this.normalizeDays(rawDays) : null;

    // La IA llego a meter la rutina entera dentro de la descripcion: el coach
    // aprobaba y los ejercicios no cambiaban. Se rechaza para que lo corrija.
    if (
      !days &&
      description &&
      /d[ií]a\s*\d/i.test(description) &&
      /\d\s*x\s*\d/i.test(description)
    ) {
      throw new BadRequestException(
        'La descripción no cambia los ejercicios. Para cambiar la estructura envía los días completos en "changes.days" (o usa crear_rutina).',
      );
    }
    if (!name && description === undefined && !weekCount && !days) {
      throw new BadRequestException(
        'La acción modificar_rutina no trae cambios (name, description, weekCount o days).',
      );
    }

    const allRefs = routine.routineDays.flatMap((d) =>
      d.exercises.map((exercise, position) => ({
        dayNumber: d.dayNumber,
        position,
        exercise,
      })),
    );

    return {
      athlete,
      commit: async (tx) => {
        let target = routine;
        let versioned = false;
        if (days) {
          const v = await this.versionIfLogged(tx, routine, allRefs);
          target = v.routine;
          versioned = v.versioned;
          await tx.routineDay.deleteMany({ where: { routineId: target.id } });
          for (const day of days) {
            await tx.routineDay.create({
              data: { routineId: target.id, ...toDayCreate(day) },
            });
          }
        }
        const updated = await tx.routine.update({
          where: { id: target.id },
          data: {
            ...(name && { name }),
            ...(description !== undefined && { description }),
            ...(weekCount && { weekCount }),
            updatedAt: new Date(),
          },
        });
        return {
          action: 'modificar_rutina',
          message: `La rutina "${updated.name}" de ${athlete.name} fue actualizada${
            days ? ` con ${days.length} días` : ''
          }.`,
          clientName: athlete.name,
          routineName: updated.name,
          versioned,
        };
      },
    };
  }

  private planNutritionTargets(athlete: Athlete, raw: Payload): ActionPlan {
    const data: {
      targetCalories?: number;
      targetProtein?: number;
      targetCarbs?: number;
      targetFats?: number;
      dietaryGoal?: string;
      dietaryPreferences?: string;
    } = {};

    const rawCal = raw.targetCalories ?? raw.calories;
    const calories = clampInt(toInt(rawCal), 800, 7500);
    if (calories !== undefined) data.targetCalories = calories;

    const macroAliases: Array<
      ['targetProtein' | 'targetCarbs' | 'targetFats', string]
    > = [
      ['targetProtein', 'protein'],
      ['targetCarbs', 'carbs'],
      ['targetFats', 'fats'],
    ];
    for (const [key, altKey] of macroAliases) {
      const candidate =
        raw[key] ??
        raw[altKey] ??
        (key === 'targetFats' ? raw.fat : undefined);
      const v = toNumber(candidate);
      if (v !== undefined) {
        if (v < 0 || v > 900) {
          throw new BadRequestException(`${key} fuera de rango: ${v} g.`);
        }
        data[key] = Math.round(v);
      }
    }

    const rawGoal = raw.dietaryGoal ?? raw.goal ?? raw.phase;
    if (rawGoal !== undefined) {
      const cleanKey = normalizeText(rawGoal).replace(/ /g, '');
      const mapped = DIETARY_GOAL_ALIASES[cleanKey] ?? cleanKey;
      if (!DIETARY_GOALS.includes(mapped)) {
        throw new BadRequestException(
          `dietaryGoal debe ser uno de: ${DIETARY_GOALS.join(', ')}.`,
        );
      }
      data.dietaryGoal = mapped;
    }

    const rawWater = toNumber(
      raw.waterLitersTarget ?? raw.waterLiters ?? raw.water,
    );
    const waterLitersTarget =
      rawWater !== undefined
        ? Math.round(Math.min(10, Math.max(1, rawWater)) * 10) / 10
        : undefined;

    const dietaryPreferences = asString(
      raw.dietaryPreferences ?? raw.allergies ?? raw.foodPreferences,
    );
    if (dietaryPreferences !== undefined) {
      data.dietaryPreferences = dietaryPreferences;
    }
    const nutritionWhy = asString(raw.nutritionWhy ?? raw.rationale);

    if (
      Object.keys(data).length === 0 &&
      waterLitersTarget === undefined &&
      !asString(raw.nutritionWhy)
    ) {
      throw new BadRequestException(
        'La acción actualizar_metas_nutricionales necesita al menos un valor (targetCalories/calories, targetProtein/protein, targetCarbs/carbs, targetFats/fats, waterLitersTarget, dietaryGoal o dietaryPreferences).',
      );
    }

    return {
      athlete,
      commit: async (tx) => {
        const current = await tx.user.findUnique({
          where: { id: athlete.id },
          select: {
            targetCalories: true,
            targetProtein: true,
            targetCarbs: true,
            targetFats: true,
            dietaryGoal: true,
            dietaryPreferences: true,
            anamnesisData: true,
          },
        });

        const anamnesis = asObject(current?.anamnesisData);
        const heroPact = asObject(anamnesis.heroPact);
        const pillars = asObject(heroPact.pillars);
        const nutPillar = asObject(pillars.nutrition);
        const objectives = asObject(heroPact.objectives);
        const bioObj = asObject(objectives.biometric);

        if (data.targetCalories !== undefined) {
          nutPillar.calories = data.targetCalories;
        }
        if (data.targetProtein !== undefined) {
          nutPillar.protein = data.targetProtein;
        }
        if (data.targetCarbs !== undefined) {
          nutPillar.carbs = data.targetCarbs;
        }
        if (data.targetFats !== undefined) {
          nutPillar.fats = data.targetFats;
        }
        if (waterLitersTarget !== undefined) {
          nutPillar.waterLitersTarget = waterLitersTarget;
        }
        if (nutritionWhy !== undefined) {
          nutPillar.nutritionWhy = nutritionWhy;
        }
        if (data.dietaryGoal !== undefined) {
          bioObj.mode =
            data.dietaryGoal === 'deficit'
              ? 'deficit'
              : data.dietaryGoal === 'volumen'
                ? 'surplus'
                : 'recomp';
          objectives.biometric = bioObj;
          heroPact.objectives = objectives;
        }

        pillars.nutrition = nutPillar;
        heroPact.pillars = pillars;
        heroPact.updatedAt = new Date().toISOString();
        anamnesis.heroPact = heroPact;

        await tx.user.update({
          where: { id: athlete.id },
          data: {
            ...data,
            anamnesisData: anamnesis as Prisma.InputJsonValue,
          },
        });

        const parts = [
          data.targetCalories !== undefined &&
            `${String(data.targetCalories)} kcal`,
          data.targetProtein !== undefined &&
            `P ${String(data.targetProtein)} g`,
          data.targetCarbs !== undefined && `C ${String(data.targetCarbs)} g`,
          data.targetFats !== undefined && `G ${String(data.targetFats)} g`,
          waterLitersTarget !== undefined && `${String(waterLitersTarget)} L agua/día`,
          data.dietaryGoal !== undefined && `fase ${String(data.dietaryGoal)}`,
          data.dietaryPreferences !== undefined &&
            `preferencias: ${data.dietaryPreferences}`,
        ].filter(Boolean);

        return {
          action: 'actualizar_metas_nutricionales',
          message: `Nutrición e hidratación sincronizadas en todo el expediente de ${athlete.name}: ${parts.join(' · ')}.`,
          clientName: athlete.name,
          targets: {
            ...data,
            waterLitersTarget,
          },
        };
      },
    };
  }

  private planUpdateAthleteProfile(athlete: Athlete, raw: Payload): ActionPlan {
    const userData: {
      name?: string;
      phone?: string | null;
      weight?: number;
      height?: number;
      age?: number;
      gender?: string;
      experienceLevel?: string;
      equipmentAccess?: string;
      medicalConditions?: string;
      dietaryPreferences?: string;
      weightUnitPreference?: string;
    } = {};

    const newName = asString(raw.name ?? raw.newName);
    if (newName && newName.length >= 2) userData.name = newName;

    if (raw.phone !== undefined) {
      userData.phone = asString(raw.phone) ?? null;
    }

    const unit = normalizeText(raw.weightUnitPreference ?? raw.unit);
    if (unit === 'kg' || unit === 'lbs') {
      userData.weightUnitPreference = unit;
    }

    const rawWeight = toNumber(raw.weight ?? raw.currentWeightKg);
    if (rawWeight !== undefined) {
      const weightKg =
        unit === 'lbs'
          ? Math.round((rawWeight / 2.20462) * 100) / 100
          : Math.round(rawWeight * 100) / 100;
      if (weightKg < 25 || weightKg > 300) {
        throw new BadRequestException(`Peso fuera de rango: ${weightKg} kg.`);
      }
      userData.weight = weightKg;
    }

    const rawHeight = toNumber(raw.height ?? raw.heightCm);
    if (rawHeight !== undefined) {
      // Si el entrenador o la IA envía metros (ej. 1.56 m), convertir a cm (156 cm)
      const normalizedHeightCm =
        rawHeight >= 1.0 && rawHeight <= 2.5
          ? Math.round(rawHeight * 1000) / 10
          : Math.round(rawHeight * 10) / 10;
      if (normalizedHeightCm < 100 || normalizedHeightCm > 250) {
        throw new BadRequestException(
          `Estatura fuera de rango: ${rawHeight} cm.`,
        );
      }
      userData.height = normalizedHeightCm;
    }

    const rawAge = clampInt(toInt(raw.age), 10, 100);
    if (rawAge !== undefined) userData.age = rawAge;

    const rawGender = normalizeText(raw.gender);
    if (rawGender) {
      if (['male', 'masculino', 'hombre', 'm'].includes(rawGender)) {
        userData.gender = 'male';
      } else if (['female', 'femenino', 'mujer', 'f'].includes(rawGender)) {
        userData.gender = 'female';
      } else {
        userData.gender = 'other';
      }
    }

    const exp = asString(raw.experienceLevel);
    if (exp) userData.experienceLevel = exp;

    const equip = asString(raw.equipmentAccess);
    if (equip) userData.equipmentAccess = equip;

    if (raw.medicalConditions !== undefined || raw.injuries !== undefined) {
      userData.medicalConditions =
        asString(raw.medicalConditions ?? raw.injuries) ?? 'Ninguna';
    }

    if (raw.dietaryPreferences !== undefined || raw.allergies !== undefined) {
      userData.dietaryPreferences =
        asString(raw.dietaryPreferences ?? raw.allergies) ?? 'Ninguna';
    }

    const targetBedtime = asString(raw.targetBedtime ?? raw.bedtime);
    const targetWakeTime = asString(raw.targetWakeTime ?? raw.wakeTime);
    const timeRegex = /^([01]?\d|2[0-3]):[0-5]\d$/;
    if (targetBedtime && !timeRegex.test(targetBedtime)) {
      throw new BadRequestException(
        `Hora de dormir inválida ("${targetBedtime}"). Usa formato HH:MM (ej. 22:30).`,
      );
    }
    if (targetWakeTime && !timeRegex.test(targetWakeTime)) {
      throw new BadRequestException(
        `Hora de despertar inválida ("${targetWakeTime}"). Usa formato HH:MM (ej. 06:00).`,
      );
    }

    const deepWhy = asString(raw.deepWhy);
    const mainObstacle = asString(raw.mainObstacle);

    if (
      Object.keys(userData).length === 0 &&
      !targetBedtime &&
      !targetWakeTime &&
      !deepWhy &&
      !mainObstacle
    ) {
      throw new BadRequestException(
        'La acción actualizar_perfil_atleta no incluye campos para modificar (weight, height, age, phone, medicalConditions, dietaryPreferences, experienceLevel, equipmentAccess, targetBedtime, targetWakeTime, etc.).',
      );
    }

    return {
      athlete,
      commit: async (tx) => {
        const current = await tx.user.findUnique({
          where: { id: athlete.id },
          select: { anamnesisData: true },
        });
        const anamnesis = asObject(current?.anamnesisData);
        const heroPact = asObject(anamnesis.heroPact);
        const pillars = asObject(heroPact.pillars);
        const recPillar = asObject(pillars.recovery);
        const objectives = asObject(heroPact.objectives);
        const bioObj = asObject(objectives.biometric);

        if (targetBedtime) recPillar.targetBedtime = targetBedtime;
        if (targetWakeTime) recPillar.targetWakeTime = targetWakeTime;
        if (targetBedtime || targetWakeTime) {
          pillars.recovery = recPillar;
          heroPact.pillars = pillars;
        }
        if (userData.weight !== undefined) {
          bioObj.currentWeightKg = userData.weight;
          objectives.biometric = bioObj;
          heroPact.objectives = objectives;
        }
        if (userData.weightUnitPreference) {
          heroPact.weightUnit = userData.weightUnitPreference;
        }
        if (deepWhy) anamnesis.deepWhy = deepWhy;
        if (mainObstacle) anamnesis.mainObstacle = mainObstacle;

        heroPact.updatedAt = new Date().toISOString();
        anamnesis.heroPact = heroPact;

        await tx.user.update({
          where: { id: athlete.id },
          data: {
            ...userData,
            anamnesisData: anamnesis as Prisma.InputJsonValue,
          },
        });

        const changes: string[] = [];
        if (userData.name) changes.push(`nombre: ${userData.name}`);
        if (userData.weight !== undefined)
          changes.push(`peso: ${userData.weight} kg`);
        if (userData.height !== undefined)
          changes.push(`estatura: ${userData.height} cm`);
        if (userData.age !== undefined) changes.push(`edad: ${userData.age}`);
        if (userData.phone !== undefined)
          changes.push(`teléfono: ${userData.phone || 'limpiado'}`);
        if (userData.experienceLevel)
          changes.push(`nivel: ${userData.experienceLevel}`);
        if (userData.equipmentAccess)
          changes.push(`equipo: ${userData.equipmentAccess}`);
        if (userData.medicalConditions !== undefined)
          changes.push(`condición/lesión: ${userData.medicalConditions}`);
        if (userData.dietaryPreferences !== undefined)
          changes.push(`dieta/alergias: ${userData.dietaryPreferences}`);
        if (userData.weightUnitPreference)
          changes.push(`unidad: ${userData.weightUnitPreference}`);
        if (targetBedtime || targetWakeTime)
          changes.push(
            `sueño pactado: ${targetBedtime ?? recPillar.targetBedtime ?? '22:30'} → ${targetWakeTime ?? recPillar.targetWakeTime ?? '06:00'}`,
          );
        if (deepWhy) changes.push('propósito actualizado');
        if (mainObstacle) changes.push('obstáculo principal actualizado');

        return {
          action: 'actualizar_perfil_atleta',
          message: `Perfil y datos clínicos de ${userData.name ?? athlete.name} actualizados: ${changes.join(' · ')}.`,
          clientName: userData.name ?? athlete.name,
        };
      },
    };
  }

  private planUpdateHeroPact(athlete: Athlete, raw: Payload): ActionPlan {
    const unit = normalizeText(raw.weightUnit ?? raw.unit) === 'lbs' ? 'lbs' : 'kg';
    const toKg = (v: number | undefined) =>
      v === undefined
        ? undefined
        : unit === 'lbs'
          ? Math.round((v / 2.20462) * 100) / 100
          : Math.round(v * 100) / 100;

    const startDate = asString(raw.startDate);
    const rawMode = normalizeText(raw.biometricMode ?? raw.mode);
    const biometricMode =
      rawMode === 'deficit' || rawMode === 'definicion'
        ? 'deficit'
        : rawMode === 'recomp' || rawMode === 'recomposicion'
          ? 'recomp'
          : rawMode === 'surplus' || rawMode === 'volumen'
            ? 'surplus'
            : undefined;

    const currentWeightKg = toKg(
      toNumber(raw.currentWeightKg ?? raw.currentWeight),
    );
    const targetWeightKg = toKg(
      toNumber(raw.targetWeightKg ?? raw.targetWeight),
    );
    const weeklyDeltaTargetKg = toNumber(
      raw.weeklyDeltaTargetKg ?? raw.weeklyRateKg,
    );
    const currentBodyFatPct = toNumber(
      raw.currentBodyFatPct ?? raw.bodyFatPct,
    );
    const targetBodyFatPct = toNumber(raw.targetBodyFatPct);

    const strengthExercise = asString(
      raw.strengthExercise ?? asObject(raw.strength).exerciseName,
    );
    const strengthCurrentWeight = toNumber(
      raw.strengthCurrentWeight ?? asObject(raw.strength).currentWeight,
    );
    const strengthTargetWeight = toNumber(
      raw.strengthTargetWeight ?? asObject(raw.strength).targetWeight,
    );
    const strengthWeeklyProgression = toNumber(
      raw.strengthWeeklyProgression ?? asObject(raw.strength).weeklyProgression,
    );

    const skillName = asString(
      raw.skillName ?? asObject(raw.bodyMastery).skillName,
    );
    const skillCurrentMark = asString(
      raw.skillCurrentMark ?? asObject(raw.bodyMastery).currentMark,
    );
    const skillTargetMark = asString(
      raw.skillTargetMark ?? asObject(raw.bodyMastery).targetMark,
    );

    const aerobicMetric = asString(
      raw.aerobicMetric ?? asObject(raw.aerobic).metricName,
    );
    const aerobicTargetMark = asString(
      raw.aerobicTargetMark ?? asObject(raw.aerobic).targetMark,
    );
    const aerobicEnabled =
      typeof raw.aerobicEnabled === 'boolean' ? raw.aerobicEnabled : undefined;

    const hasChanges = [
      startDate,
      biometricMode,
      currentWeightKg,
      targetWeightKg,
      weeklyDeltaTargetKg,
      currentBodyFatPct,
      targetBodyFatPct,
      strengthExercise,
      strengthCurrentWeight,
      strengthTargetWeight,
      strengthWeeklyProgression,
      skillName,
      skillCurrentMark,
      skillTargetMark,
      aerobicMetric,
      aerobicTargetMark,
      aerobicEnabled,
    ].some((v) => v !== undefined);

    if (!hasChanges) {
      throw new BadRequestException(
        'La acción actualizar_pacto_90_dias necesita al menos una meta para actualizar (targetWeightKg, strengthExercise/strengthTargetWeight, skillName/skillTargetMark o aerobicTargetMark).',
      );
    }

    return {
      athlete,
      commit: async (tx) => {
        const current = await tx.user.findUnique({
          where: { id: athlete.id },
          select: { weight: true, anamnesisData: true },
        });
        const anamnesis = asObject(current?.anamnesisData);
        const heroPact = asObject(anamnesis.heroPact);
        const objectives = asObject(heroPact.objectives);
        const bio = asObject(objectives.biometric);
        const str = asObject(objectives.strength);
        const mas = asObject(objectives.bodyMastery);
        const aer = asObject(objectives.aerobic);

        heroPact.status = 'ACTIVE';
        heroPact.cycleDays = 90;
        const effectiveStart =
          startDate ??
          asString(heroPact.startDate) ??
          new Date().toISOString().slice(0, 10);
        heroPact.startDate = effectiveStart;
        const endObj = new Date(effectiveStart);
        if (!Number.isNaN(endObj.getTime())) {
          endObj.setDate(endObj.getDate() + 90);
          heroPact.endDate = endObj.toISOString().slice(0, 10);
        }
        if (raw.weightUnit || raw.unit) heroPact.weightUnit = unit;

        if (biometricMode) bio.mode = biometricMode;
        if (currentWeightKg !== undefined) bio.currentWeightKg = currentWeightKg;
        if (targetWeightKg !== undefined) bio.targetWeightKg = targetWeightKg;
        if (weeklyDeltaTargetKg !== undefined)
          bio.weeklyDeltaTargetKg = weeklyDeltaTargetKg;
        if (currentBodyFatPct !== undefined)
          bio.currentBodyFatPct = currentBodyFatPct;
        if (targetBodyFatPct !== undefined)
          bio.targetBodyFatPct = targetBodyFatPct;

        if (strengthExercise) str.exerciseName = strengthExercise;
        if (strengthCurrentWeight !== undefined)
          str.currentWeight = strengthCurrentWeight;
        if (strengthTargetWeight !== undefined)
          str.targetWeight = strengthTargetWeight;
        if (strengthWeeklyProgression !== undefined)
          str.weeklyProgression = strengthWeeklyProgression;

        if (skillName) mas.skillName = skillName;
        if (skillCurrentMark) mas.currentMark = skillCurrentMark;
        if (skillTargetMark) mas.targetMark = skillTargetMark;

        if (aerobicEnabled !== undefined) aer.enabled = aerobicEnabled;
        if (aerobicMetric) aer.metricName = aerobicMetric;
        if (aerobicTargetMark) {
          aer.targetMark = aerobicTargetMark;
          if (aerobicEnabled === undefined) aer.enabled = true;
        }

        objectives.biometric = bio;
        objectives.strength = str;
        objectives.bodyMastery = mas;
        objectives.aerobic = aer;
        heroPact.objectives = objectives;
        heroPact.updatedAt = new Date().toISOString();

        anamnesis.cycleStatus = 'ACTIVE_CYCLE';
        anamnesis.heroPact = heroPact;

        const mappedDietaryGoal =
          biometricMode === 'deficit'
            ? 'deficit'
            : biometricMode === 'surplus'
              ? 'volumen'
              : biometricMode === 'recomp'
                ? 'recomposicion'
                : undefined;

        await tx.user.update({
          where: { id: athlete.id },
          data: {
            ...(currentWeightKg !== undefined && { weight: currentWeightKg }),
            ...(mappedDietaryGoal !== undefined && {
              dietaryGoal: mappedDietaryGoal,
            }),
            anamnesisData: anamnesis as Prisma.InputJsonValue,
          },
        });

        const summaryParts: string[] = [];
        if (targetWeightKg !== undefined)
          summaryParts.push(
            `Meta Peso: ${currentWeightKg ?? current?.weight ?? '?'} → ${targetWeightKg} kg`,
          );
        if (strengthExercise || strengthTargetWeight !== undefined)
          summaryParts.push(
            `Fuerza: ${str.exerciseName ?? 'Ejercicio'} (${strengthTargetWeight ?? str.targetWeight ?? '?'} ${heroPact.weightUnit ?? 'kg'})`,
          );
        if (skillName || skillTargetMark)
          summaryParts.push(
            `Dominio: ${mas.skillName ?? ''} (${mas.targetMark ?? ''})`,
          );
        if (aerobicTargetMark || aerobicMetric)
          summaryParts.push(
            `Aeróbico: ${aer.metricName ?? 'Cardio'} (${aer.targetMark ?? ''})`,
          );

        return {
          action: 'actualizar_pacto_90_dias',
          message: `Pacto de 90 Días actualizado en la Ficha Técnica de ${athlete.name}: ${summaryParts.join(' · ') || 'fechas y parámetros calibrados'}.`,
          clientName: athlete.name,
        };
      },
    };
  }

  private planSaveMacrocycleMap(athlete: Athlete, raw: Payload): ActionPlan {
    const title =
      asString(raw.title) ??
      `Mapa del Macrociclo de 90 Días (12 Semanas) — ${athlete.name}`;
    const splitType =
      asString(raw.splitType) ?? 'Frecuencia 2 · Jerarquía Híbrida (Zona MAV)';
    const weeklyVolumeTarget =
      asString(raw.weeklyVolumeTarget) ??
      '10–18 series efectivas/músculo/semana';
    const rawMesos = Array.isArray(raw.mesocycles) ? raw.mesocycles : [];

    const mesocycles =
      rawMesos.length > 0
        ? rawMesos.map((m, idx) => {
            const obj = asObject(m);
            return {
              number: toInt(obj.number) ?? idx + 1,
              weeks:
                asString(obj.weeks) ??
                `Semanas ${idx * 4 + 1}-${(idx + 1) * 4}`,
              name: asString(obj.name) ?? `Mesociclo ${idx + 1}`,
              focus:
                asString(obj.focus) ??
                'Sobrecarga progresiva y control técnico',
              volumeRange:
                asString(obj.volumeRange) ?? '12-16 series/sem · RIR 1-2',
            };
          })
        : [
            {
              number: 1,
              weeks: 'Semanas 1-4 (Días 1-30)',
              name: 'Mesociclo 1: Adaptación Anatómica y Base MEV-MAV',
              focus: 'Control motor, dominio corporal fresco y RIR 2-3',
              volumeRange: '10-12 series/sem · RIR 2-3',
            },
            {
              number: 2,
              weeks: 'Semanas 5-8 (Días 31-60)',
              name: 'Mesociclo 2: Sobrecarga Progresiva (Pico MAV)',
              focus: 'Doble progresión de cargas en básicos e hipertrofia',
              volumeRange: '14-18 series/sem · RIR 1-2',
            },
            {
              number: 3,
              weeks: 'Semanas 9-12 (Días 61-90)',
              name: 'Mesociclo 3: Intensificación, Récords y Consolidación',
              focus:
                'Conquista de las 4 Metas de 90 Días + Descarga Inteligente',
              volumeRange: '12-15 series/sem · RIR 1 + Deload',
            },
          ];

    return {
      athlete,
      commit: async (tx) => {
        const current = await tx.user.findUnique({
          where: { id: athlete.id },
          select: { anamnesisData: true },
        });
        const anamnesis = asObject(current?.anamnesisData);
        const heroPact = asObject(anamnesis.heroPact);
        heroPact.cycleDays = 90;
        heroPact.macrocycleMap = {
          title,
          splitType,
          weeklyVolumeTarget,
          updatedAt: new Date().toISOString().slice(0, 10),
          mesocycles,
        };
        anamnesis.heroPact = heroPact;

        await tx.user.update({
          where: { id: athlete.id },
          data: { anamnesisData: anamnesis as Prisma.InputJsonValue },
        });

        return {
          action: 'guardar_mapa_macrociclo',
          message: `Mapa del Macrociclo de 90 Días (${mesocycles.length} mesociclos) guardado en la Ficha Técnica de ${athlete.name}.`,
          clientName: athlete.name,
        };
      },
    };
  }

  private planPhysicalAssessment(
    trainerId: string,
    athlete: Athlete,
    raw: Payload,
  ): ActionPlan {
    // Soporta tanto campos planos como objetos anidados (perimeters/measurements/composition)
    const src: Payload = {
      ...asObject(raw.perimeters),
      ...asObject(raw.measurements),
      ...asObject(raw.composition),
      ...raw,
    };

    const unit = normalizeText(src.unit) === 'lbs' ? 'lbs' : 'kg';
    const rawWeight = toNumber(src.weight ?? src.weightKg ?? src.peso);
    const weightKg =
      rawWeight !== undefined
        ? unit === 'lbs'
          ? Math.round((rawWeight / 2.20462) * 100) / 100
          : Math.round(rawWeight * 100) / 100
        : undefined;

    const fatPercentage = toNumber(
      src.fatPercentage ??
        src.bodyFatPct ??
        src.fatPct ??
        src.grasa ??
        src.porcentajeGrasa,
    );
    const musclePercentage = toNumber(
      src.musclePercentage ??
        src.musclePct ??
        src.musculo ??
        src.porcentajeMusculo,
    );
    const waterPercentage = toNumber(
      src.waterPercentage ??
        src.waterPct ??
        src.aguaPct ??
        src.liquido ??
        src.porcentajeAgua,
    );
    const bonePercentage = toNumber(
      src.bonePercentage ??
        src.bonePct ??
        src.oseoPct ??
        src.masaOsea ??
        src.porcentajeOseo,
    );

    const neck = toNumber(src.neck ?? src.neckCm ?? src.cuello);
    const back = toNumber(
      src.back ??
        src.backCm ??
        src.espalda ??
        src.escapula ??
        src.scapula ??
        src.shouldersCm,
    );
    const chest = toNumber(
      src.chest ??
        src.chestCm ??
        src.pectoral ??
        src.pecho ??
        src.busto ??
        src.bust,
    );

    const bilateralArm = toNumber(src.arm ?? src.biceps ?? src.brazo);
    const rightArm =
      toNumber(
        src.rightArm ??
          src.rightArmCm ??
          src.bicepsRight ??
          src.rightBicep ??
          src.brazoDerecho ??
          src.bicepsDerecho,
      ) ?? bilateralArm;
    const leftArm =
      toNumber(
        src.leftArm ??
          src.leftArmCm ??
          src.bicepsLeft ??
          src.leftBicep ??
          src.brazoIzquierdo ??
          src.bicepsIzquierdo,
      ) ?? bilateralArm;

    const waist = toNumber(
      src.waist ?? src.waistCm ?? src.cintura ?? src.abdomen,
    );
    const hip = toNumber(src.hip ?? src.hipCm ?? src.cadera ?? src.gluteoCm);

    const bilateralThigh = toNumber(src.thigh ?? src.muslo ?? src.pierna);
    const rightThigh =
      toNumber(
        src.rightThigh ??
          src.rightThighCm ??
          src.thighRight ??
          src.musloDerecho ??
          src.piernaDerecha,
      ) ?? bilateralThigh;
    const leftThigh =
      toNumber(
        src.leftThigh ??
          src.leftThighCm ??
          src.thighLeft ??
          src.musloIzquierdo ??
          src.piernaIzquierda,
      ) ?? bilateralThigh;

    const bilateralKnee = toNumber(src.knee ?? src.rodilla);
    const rightKnee =
      toNumber(
        src.rightKnee ??
          src.rightKneeCm ??
          src.kneeRight ??
          src.rodillaDerecha,
      ) ?? bilateralKnee;
    const leftKnee =
      toNumber(
        src.leftKnee ??
          src.leftKneeCm ??
          src.kneeLeft ??
          src.rodillaIzquierda,
      ) ?? bilateralKnee;

    const bilateralCalf = toNumber(
      src.calf ?? src.pantorrilla ?? src.gemelo,
    );
    const rightCalf =
      toNumber(
        src.rightCalf ??
          src.rightCalfCm ??
          src.calfRight ??
          src.pantorrillaDerecha ??
          src.gemeloDerecho,
      ) ?? bilateralCalf;
    const leftCalf =
      toNumber(
        src.leftCalf ??
          src.leftCalfCm ??
          src.calfLeft ??
          src.pantorrillaIzquierda ??
          src.gemeloIzquierdo,
      ) ?? bilateralCalf;

    const assessmentId = asString(src.assessmentId);
    const updateLatest = src.updateLatest === true;
    const createNew = src.createNew === true;
    const rawDateStr = asString(src.date);
    const parsedDate = rawDateStr ? new Date(rawDateStr) : undefined;
    if (parsedDate && Number.isNaN(parsedDate.getTime())) {
      throw new BadRequestException(
        `Fecha de valoración inválida: "${rawDateStr}". Usa formato YYYY-MM-DD.`,
      );
    }

    const notes = asString(src.notes ?? src.rationale);

    if (
      [
        weightKg,
        fatPercentage,
        musclePercentage,
        waterPercentage,
        bonePercentage,
        neck,
        back,
        chest,
        rightArm,
        leftArm,
        waist,
        hip,
        rightThigh,
        leftThigh,
        rightKnee,
        leftKnee,
        rightCalf,
        leftCalf,
      ].every((v) => v === undefined)
    ) {
      throw new BadRequestException(
        'La acción registrar_valoracion_fisica necesita al menos un dato antropométrico o de composición corporal (weight, bodyFatPct, musclePercentage, waterPercentage, bonePercentage, neck, back, chest, rightArm, leftArm, waist, hip, rightThigh, leftThigh, rightKnee, leftKnee, rightCalf o leftCalf).',
      );
    }

    return {
      athlete,
      commit: async (tx) => {
        const current = await tx.user.findUnique({
          where: { id: athlete.id },
          select: { weight: true, trainerId: true, anamnesisData: true },
        });
        const anamnesis = asObject(current?.anamnesisData);
        const heroPact = asObject(anamnesis.heroPact);
        const objectives = asObject(heroPact.objectives);
        const bio = asObject(objectives.biometric);
        const targetDate = parsedDate ?? new Date();
        const targetDateStr = targetDate.toISOString().slice(0, 10);

        if (weightKg !== undefined) {
          const prevWeighIns = Array.isArray(anamnesis.fastedWeighIns)
            ? (anamnesis.fastedWeighIns as Payload[]).filter(
                (w) => w.date !== targetDateStr,
              )
            : [];
          const lastEntry = prevWeighIns[prevWeighIns.length - 1];
          const prevWeight =
            toNumber(lastEntry?.weightKg) ?? current?.weight ?? weightKg;
          const prevTrend =
            toNumber(lastEntry?.trendWeightKg ?? lastEntry?.movingAverageKg) ??
            prevWeight;
          const trendWeightKg =
            Math.round((0.35 * weightKg + 0.65 * prevTrend) * 100) / 100;
          const deltaKg = Math.round((weightKg - prevWeight) * 100) / 100;

          anamnesis.fastedWeighIns = [
            ...prevWeighIns.slice(-52),
            {
              id: `w-${Date.now()}`,
              date: targetDateStr,
              weightKg,
              trendWeightKg,
              movingAverageKg: trendWeightKg,
              deltaKg,
              bodyFatPct: fatPercentage,
              musclePercentage,
              waistCm: waist,
              neckCm: neck,
              hipCm: hip,
              chestCm: chest,
              backCm: back,
              notes: notes ?? 'Registrado por Agente Clínico',
              createdAt: new Date().toISOString(),
            },
          ];
          bio.currentWeightKg = weightKg;
        }

        if (fatPercentage !== undefined) {
          bio.currentBodyFatPct = fatPercentage;
        }
        objectives.biometric = bio;
        heroPact.objectives = objectives;
        anamnesis.heroPact = heroPact;

        await tx.user.update({
          where: { id: athlete.id },
          data: {
            ...(weightKg !== undefined && { weight: weightKg }),
            anamnesisData: anamnesis as Prisma.InputJsonValue,
          },
        });

        // Busca si debemos enriquecer/actualizar una valoración existente
        // (por assessmentId, por updateLatest=true, o por mismo día calendario)
        let existingTarget: Awaited<
          ReturnType<typeof tx.physicalAssessment.findFirst>
        > = null;
        if (assessmentId) {
          existingTarget = await tx.physicalAssessment.findFirst({
            where: { id: assessmentId, clientId: athlete.id },
          });
        } else if (updateLatest) {
          existingTarget = await tx.physicalAssessment.findFirst({
            where: { clientId: athlete.id },
            orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
          });
        } else if (!createNew) {
          const dayStart = new Date(`${targetDateStr}T00:00:00.000Z`);
          const dayEnd = new Date(`${targetDateStr}T23:59:59.999Z`);
          existingTarget = await tx.physicalAssessment.findFirst({
            where: {
              clientId: athlete.id,
              date: { gte: dayStart, lte: dayEnd },
            },
            orderBy: { createdAt: 'desc' },
          });
        }

        const savedRecord = existingTarget
          ? await tx.physicalAssessment.update({
              where: { id: existingTarget.id },
              data: {
                ...(parsedDate && { date: parsedDate }),
                weight: weightKg ?? existingTarget.weight ?? current?.weight ?? null,
                fatPercentage: fatPercentage ?? existingTarget.fatPercentage,
                musclePercentage:
                  musclePercentage ?? existingTarget.musclePercentage,
                waterPercentage:
                  waterPercentage ?? existingTarget.waterPercentage,
                bonePercentage: bonePercentage ?? existingTarget.bonePercentage,
                neck: neck ?? existingTarget.neck,
                back: back ?? existingTarget.back,
                chest: chest ?? existingTarget.chest,
                rightArm: rightArm ?? existingTarget.rightArm,
                leftArm: leftArm ?? existingTarget.leftArm,
                waist: waist ?? existingTarget.waist,
                hip: hip ?? existingTarget.hip,
                rightThigh: rightThigh ?? existingTarget.rightThigh,
                leftThigh: leftThigh ?? existingTarget.leftThigh,
                rightKnee: rightKnee ?? existingTarget.rightKnee,
                leftKnee: leftKnee ?? existingTarget.leftKnee,
                rightCalf: rightCalf ?? existingTarget.rightCalf,
                leftCalf: leftCalf ?? existingTarget.leftCalf,
                notes: notes ?? existingTarget.notes,
              },
            })
          : await tx.physicalAssessment.create({
              data: {
                clientId: athlete.id,
                trainerId: current?.trainerId || trainerId,
                date: targetDate,
                weight: weightKg ?? current?.weight ?? null,
                fatPercentage: fatPercentage ?? null,
                musclePercentage: musclePercentage ?? null,
                waterPercentage: waterPercentage ?? null,
                bonePercentage: bonePercentage ?? null,
                neck: neck ?? null,
                back: back ?? null,
                chest: chest ?? null,
                rightArm: rightArm ?? null,
                leftArm: leftArm ?? null,
                waist: waist ?? null,
                hip: hip ?? null,
                rightThigh: rightThigh ?? null,
                leftThigh: leftThigh ?? null,
                rightKnee: rightKnee ?? null,
                leftKnee: leftKnee ?? null,
                rightCalf: rightCalf ?? null,
                leftCalf: leftCalf ?? null,
                notes: notes ?? 'Valoración registrada vía Agente Clínico',
              },
            });

        const parts = [
          weightKg !== undefined && `peso ${weightKg} kg`,
          fatPercentage !== undefined && `grasa ${fatPercentage}%`,
          musclePercentage !== undefined && `músculo ${musclePercentage}%`,
          waterPercentage !== undefined && `líquido ${waterPercentage}%`,
          bonePercentage !== undefined && `óseo ${bonePercentage}%`,
          neck !== undefined && `cuello ${neck} cm`,
          back !== undefined && `espalda ${back} cm`,
          chest !== undefined && `pectoral ${chest} cm`,
          rightArm !== undefined && `brazo D ${rightArm} cm`,
          leftArm !== undefined && `brazo I ${leftArm} cm`,
          waist !== undefined && `cintura ${waist} cm`,
          hip !== undefined && `cadera ${hip} cm`,
          rightThigh !== undefined && `muslo D ${rightThigh} cm`,
          leftThigh !== undefined && `muslo I ${leftThigh} cm`,
          rightKnee !== undefined && `rodilla D ${rightKnee} cm`,
          leftKnee !== undefined && `rodilla I ${leftKnee} cm`,
          rightCalf !== undefined && `pantorrilla D ${rightCalf} cm`,
          leftCalf !== undefined && `pantorrilla I ${leftCalf} cm`,
        ].filter(Boolean);

        return {
          action: 'registrar_valoracion_fisica',
          assessmentId: savedRecord.id,
          updatedExisting: Boolean(existingTarget),
          message: `Valoración física ${existingTarget ? 'actualizada' : 'guardada'} en el expediente de ${athlete.name}: ${parts.join(' · ') || 'medidas actualizadas'}.`,
          clientName: athlete.name,
        };
      },
    };
  }

  private planPublishWeeklyReport(
    trainerId: string,
    athlete: Athlete,
    raw: Payload,
  ): ActionPlan {
    const summary = asString(raw.summary ?? raw.trainerNotes);
    const nextWeekFocus = asString(raw.nextWeekFocus);
    const wins = asString(raw.wins) ?? '';
    if (!summary) {
      throw new BadRequestException(
        'La acción publicar_reporte_semanal necesita el resumen para el atleta ("summary").',
      );
    }

    return {
      athlete,
      commit: async (tx) => {
        const [current, coach] = await Promise.all([
          tx.user.findUnique({
            where: { id: athlete.id },
            select: { anamnesisData: true },
          }),
          tx.user.findUnique({
            where: { id: trainerId },
            select: { name: true },
          }),
        ]);
        const anamnesis = asObject(current?.anamnesisData);
        const prevReports: Payload[] = Array.isArray(anamnesis.weeklyReports)
          ? [...(anamnesis.weeklyReports as Payload[])]
          : [];
        const weekNumber =
          clampInt(toInt(raw.weekNumber), 1, 52) ?? prevReports.length + 1;
        const existingIdx = prevReports.findIndex(
          (r) => toInt(r.weekNumber) === weekNumber,
        );

        const reportPayload: Payload = {
          id:
            existingIdx >= 0
              ? (asString(prevReports[existingIdx].id) ?? `rep-${Date.now()}`)
              : `rep-${Date.now()}`,
          weekNumber,
          publishedAt: new Date().toISOString().slice(0, 10),
          trainerName: coach?.name?.trim() || 'Tu Entrenador',
          summary,
          trainerNotes: summary,
          wins,
          nextWeekFocus: nextWeekFocus ?? '',
          trainingScore: clampInt(toInt(raw.trainingScore), 0, 100) ?? 92,
          nutritionScore: clampInt(toInt(raw.nutritionScore), 0, 100) ?? 90,
          recoveryScore: clampInt(toInt(raw.recoveryScore), 0, 100) ?? 88,
          isDeloadWeek: raw.isDeloadWeek === true,
        };

        if (existingIdx >= 0) {
          prevReports[existingIdx] = reportPayload;
          anamnesis.weeklyReports = prevReports;
        } else {
          anamnesis.weeklyReports = [...prevReports.slice(-24), reportPayload];
        }

        await tx.user.update({
          where: { id: athlete.id },
          data: { anamnesisData: anamnesis as Prisma.InputJsonValue },
        });

        return {
          action: 'publicar_reporte_semanal',
          message: `Carta / Reporte de la Semana ${weekNumber} publicado en la app de ${athlete.name}.`,
          clientName: athlete.name,
          weekNumber,
        };
      },
    };
  }

  private planAppendClinicalNote(athlete: Athlete, raw: Payload): ActionPlan {
    const note = asString(raw.note ?? raw.privateNote ?? raw.content);
    if (!note) {
      throw new BadRequestException(
        'La acción guardar_nota_clinica necesita el campo "note".',
      );
    }
    const replaceMode = raw.replace === true;

    return {
      athlete,
      commit: async (tx) => {
        const current = await tx.user.findUnique({
          where: { id: athlete.id },
          select: { anamnesisData: true },
        });
        const anamnesis = asObject(current?.anamnesisData);
        const dateTag = new Date().toISOString().slice(0, 10);
        const existing = asString(anamnesis.trainerPrivateMemory);
        const updatedMemory = replaceMode
          ? `[${dateTag}] ${note}`
          : [existing, `[${dateTag}] ${note}`].filter(Boolean).join('\n');

        anamnesis.trainerPrivateMemory = updatedMemory;

        await tx.user.update({
          where: { id: athlete.id },
          data: { anamnesisData: anamnesis as Prisma.InputJsonValue },
        });

        return {
          action: 'guardar_nota_clinica',
          message: `Nota guardada en la Bitácora Clínica Privada de ${athlete.name}.`,
          clientName: athlete.name,
          trainerPrivateNotes: updatedMemory,
        };
      },
    };
  }

  // ─── Resolucion contra la base de datos ─────────────────────────────────

  private normalizeActionName(value: unknown): string {
    const action = normalizeText(value).replace(/ /g, '_');
    const resolved = ACTION_ALIASES[action] ?? action;
    if (!resolved) {
      throw new BadRequestException('Falta el campo "action".');
    }
    return resolved;
  }

  /**
   * Busca al atleta dentro de la cartera del coach (propios, compartidos
   * por colegas y el propio coach). Si el actor es admin o super_admin,
   * tiene visibilidad completa del centro.
   */
  private async resolveAthlete(
    trainerId: string,
    raw: Payload,
  ): Promise<Athlete> {
    const actor = await this.prisma.user.findUnique({
      where: { id: trainerId },
      select: { role: true },
    });
    const isAdmin =
      actor?.role === 'super_admin' || actor?.role === 'admin';

    const where = isAdmin
      ? { isActive: true }
      : await this.trainerScope.buildVisibleUsersWhere(trainerId, {
          includeSelf: true,
        });
    const people = await this.prisma.user.findMany({
      where,
      select: { id: true, name: true },
    });

    const clientId = asString(raw.clientId);
    if (clientId) {
      const byId = people.find((p) => p.id === clientId);
      if (byId) return { id: byId.id, name: byId.name.trim() };
    }

    const wanted = asString(raw.clientName);
    if (!wanted) {
      throw new BadRequestException('Falta el atleta ("clientName").');
    }
    const match = pickUnique(
      people,
      (p) => p.name,
      wanted,
      'atleta',
      `en tu cartera (${people.length} personas). Revisa que esté vinculado a ti o a un colega`,
    );
    return { id: match.id, name: match.name.trim() };
  }

  private async resolveRoutine(
    athlete: Athlete,
    raw: Payload,
    opts: { fallbackToActive?: boolean } = {},
  ): Promise<LoadedRoutine> {
    const { fallbackToActive = true } = opts;
    const routines = await this.prisma.routine.findMany({
      where: { clientId: athlete.id },
      include: ROUTINE_INCLUDE,
      orderBy: [{ isActive: 'desc' }, { updatedAt: 'desc' }],
    });
    if (routines.length === 0) {
      throw new NotFoundException(`${athlete.name} no tiene rutinas.`);
    }

    const routineId = asString(raw.routineId);
    if (routineId) {
      const byId = routines.find((r) => r.id === routineId);
      if (byId) return byId;
    }

    const routineName = asString(raw.routineName);
    if (routineName) {
      const wanted = normalizeText(routineName);
      const exact = routines.filter((r) => normalizeText(r.name) === wanted);
      if (exact.length >= 1) return exact[0];
      const partial = routines.filter((r) => {
        const n = normalizeText(r.name);
        return n.includes(wanted) || wanted.includes(n);
      });
      if (partial.length === 1) return partial[0];
    }

    const active = routines.find((r) => r.isActive);
    if (fallbackToActive && active) return active;

    const catalog = routines
      .map((r) => `"${r.name.trim()}"${r.isActive ? ' (activa)' : ''}`)
      .join(', ');
    throw new NotFoundException(
      `No encontré la rutina ${routineName ? `"${routineName}"` : 'activa'} de ${athlete.name}. Rutinas disponibles: ${catalog}.`,
    );
  }

  private resolveDay(routine: LoadedRoutine, raw: Payload): LoadedDay {
    const day = this.resolveOptionalDay(routine, raw);
    if (!day) {
      throw new BadRequestException(
        `Indica el día ("dayNumber"). Días de "${routine.name}": ${describeDays(routine)}.`,
      );
    }
    return day;
  }

  private resolveOptionalDay(
    routine: LoadedRoutine,
    raw: Payload,
  ): LoadedDay | null {
    const dayNumber = toInt(raw.dayNumber);
    if (dayNumber !== undefined) {
      const byNumber = routine.routineDays.find(
        (d) => d.dayNumber === dayNumber,
      );
      if (byNumber) return byNumber;
    }
    const focus = asString(raw.dayFocus);
    if (focus) {
      const wanted = normalizeText(focus);
      const matches = routine.routineDays.filter((d) => {
        const n = normalizeText(d.focusArea);
        return n === wanted || n.includes(wanted) || wanted.includes(n);
      });
      if (matches.length === 1) return matches[0];
    }
    if (dayNumber !== undefined) {
      throw new BadRequestException(
        `El día ${dayNumber} no existe en "${routine.name}". Días: ${describeDays(routine)}.`,
      );
    }
    return null;
  }

  private resolveExercise(
    routine: LoadedRoutine,
    name: string,
    day: LoadedDay | null,
  ): ExerciseRef {
    const days = day ? [day] : routine.routineDays;
    const refs: ExerciseRef[] = days.flatMap((d) =>
      d.exercises.map((exercise, position) => ({
        dayNumber: d.dayNumber,
        position,
        exercise,
      })),
    );
    const where = day
      ? `el día ${day.dayNumber} (${day.focusArea})`
      : `"${routine.name}"`;
    if (refs.length === 0) {
      throw new NotFoundException(`No hay ejercicios en ${where}.`);
    }
    return pickUnique(
      refs,
      (r) => r.exercise.name,
      name,
      'ejercicio',
      `en ${where}. Ejercicios: ${refs.map((r) => `${r.exercise.name} (día ${r.dayNumber})`).join(', ')}`,
      day ? undefined : 'Indica el "dayNumber" para precisar cuál.',
    );
  }

  // ─── Normalizacion de lo que propone la IA ──────────────────────────────

  private normalizeExercises(value: unknown, note?: string) {
    if (!Array.isArray(value)) return [];
    return value
      .map((item) => this.normalizeExercise(asObject(item), note))
      .filter((e): e is NormalizedExercise => e !== null);
  }

  private normalizeExercise(
    raw: Payload,
    note?: string,
  ): NormalizedExercise | null {
    const fromSetsReps = parseSetsReps(raw.setsReps);
    const name = asString(raw.name);
    if (!name) return null;
    const intensity = normalizeText(raw.intensity);
    const rawWeight = toNumber(raw.targetWeight ?? raw.weight);
    const unit = normalizeText(raw.unit) === 'lbs' ? 'lbs' : 'kg';
    const targetWeight =
      rawWeight !== undefined
        ? unit === 'lbs'
          ? Math.round((rawWeight / 2.20462) * 10) / 10
          : Math.round(rawWeight * 10) / 10
        : null;
    return {
      name,
      muscleGroup: this.resolveMuscleGroup(raw.muscleGroup, undefined, name),
      sets: clampInt(toInt(raw.sets) ?? fromSetsReps.sets, 1, 10) ?? 3,
      reps: toReps(raw.reps) ?? fromSetsReps.reps ?? '8-12',
      restSeconds: clampInt(toRestSeconds(raw.restSeconds), 0, 600) ?? 60,
      observations:
        asString(raw.observations) ??
        (note ? `[Ajuste Equipo Vital Fit: ${note}]` : null),
      targetWeight,
      intensity: ['low', 'medium', 'high', 'failure', 'relax'].includes(
        intensity,
      )
        ? intensity
        : 'medium',
    };
  }

  private normalizeDays(value: unknown): NormalizedDay[] {
    if (!Array.isArray(value) || value.length === 0) {
      throw new BadRequestException(
        'La rutina necesita la lista "days" con al menos un día.',
      );
    }
    const days = value.map((item, idx) => {
      const raw = asObject(item);
      const exercises = this.normalizeExercises(raw.exercises);
      const isRestDay = raw.isRestDay === true || exercises.length === 0;
      return {
        dayNumber: toInt(raw.dayNumber) ?? idx + 1,
        focusArea:
          asString(raw.focusArea) ??
          asString(raw.dayFocus) ??
          (isRestDay ? 'Descanso' : `Día ${idx + 1}`),
        isRestDay,
        restDayNote: isRestDay
          ? (asString(raw.restDayNote) ?? 'Recuperación activa')
          : null,
        exercises: isRestDay ? [] : exercises,
      };
    });

    // dayNumber es unico por rutina: si la IA repite o salta numeros se
    // renumeran en el orden que los propuso.
    const numbers = days.map((d) => d.dayNumber);
    if (
      new Set(numbers).size !== numbers.length ||
      numbers.some((n) => n < 1)
    ) {
      days.forEach((d, idx) => (d.dayNumber = idx + 1));
    }
    if (days.every((d) => d.exercises.length === 0)) {
      throw new BadRequestException(
        'La rutina propuesta no tiene ningún ejercicio.',
      );
    }
    for (const d of days) {
      for (const ex of d.exercises) {
        ex.observations ??= '[Diseñado por Equipo Vital Fit]';
      }
    }
    return days.sort((a, b) => a.dayNumber - b.dayNumber);
  }

  private resolveMuscleGroup(
    value: unknown,
    fallback?: MuscleGroup,
    exerciseName?: string,
  ): MuscleGroup {
    const valid = Object.values(MuscleGroup) as string[];
    const key = normalizeText(value).replace(/ /g, '_');
    if (valid.includes(key)) return key as MuscleGroup;
    for (const source of [normalizeText(value), normalizeText(exerciseName)]) {
      if (!source) continue;
      const alias = MUSCLE_ALIASES.find(([re]) => re.test(source));
      if (alias) return alias[1];
    }
    return fallback ?? MuscleGroup.full_body;
  }

  // ─── Escritura ──────────────────────────────────────────────────────────

  /**
   * Borrar o reemplazar un ejercicio borra en cascada las series que el atleta
   * ya registro. Si alguno de los ejercicios afectados tiene registros, se
   * trabaja sobre una copia nueva de la rutina y la anterior queda inactiva con
   * su historial intacto (mismo criterio que el editor manual de rutinas).
   */
  private async versionIfLogged(
    tx: Tx,
    routine: LoadedRoutine,
    refs: ExerciseRef[],
  ): Promise<{
    routine: LoadedRoutine;
    refs: ExerciseRef[];
    versioned: boolean;
  }> {
    const ids = refs.map((r) => r.exercise.id);
    const logged =
      ids.length > 0
        ? await tx.workoutLog.count({ where: { exerciseId: { in: ids } } })
        : 0;
    if (logged === 0) return { routine, refs, versioned: false };

    if (routine.isActive) {
      await tx.routine.update({
        where: { id: routine.id },
        data: { isActive: false },
      });
    }
    const copy = await tx.routine.create({
      data: {
        name: routine.name,
        description: routine.description,
        trainerId: routine.trainerId,
        clientId: routine.clientId,
        weekCount: routine.weekCount,
        isFavorable: routine.isFavorable,
        isActive: routine.isActive,
        routineDays: {
          create: routine.routineDays.map((d) => ({
            dayNumber: d.dayNumber,
            focusArea: d.focusArea,
            isRestDay: d.isRestDay,
            restDayNote: d.restDayNote,
            exercises: {
              create: d.exercises.map((e) => ({
                name: e.name,
                muscleGroup: e.muscleGroup,
                sets: e.sets,
                reps: e.reps,
                restSeconds: e.restSeconds,
                observations: e.observations,
                videoUrl: e.videoUrl,
                order: e.order,
                targetWeight: e.targetWeight,
                intensity: e.intensity,
              })),
            },
          })),
        },
      },
      include: ROUTINE_INCLUDE,
    });

    const mapped = refs.map((r) => ({
      ...r,
      exercise: this.dayOf(copy, r.dayNumber).exercises[r.position],
    }));
    return { routine: copy, refs: mapped, versioned: true };
  }

  private dayOf(routine: LoadedRoutine, dayNumber: number): LoadedDay {
    const day = routine.routineDays.find((d) => d.dayNumber === dayNumber);
    if (!day) {
      throw new NotFoundException(`Día ${dayNumber} no encontrado.`);
    }
    return day;
  }

  private async touch(tx: Tx, routineId: string) {
    await tx.routine.update({
      where: { id: routineId },
      data: { updatedAt: new Date() },
    });
  }

  // ─── Mensaje de confirmacion en el chat ─────────────────────────────────

  private buildFollowUp(
    result: Payload,
    raw: Payload,
    athlete: Athlete,
  ): string {
    const rationale = asString(raw.rationale);
    const versionNote = result.versioned
      ? '\n\n🗂️ Como el atleta ya tenía series registradas, guardé la versión anterior como inactiva para no perder su historial.'
      : '';
    const why = rationale ? `\n\n🧠 **Criterio:** ${rationale}` : '';
    const header: Record<string, string> = {
      sustituir_ejercicio: '🩺 **Ajuste aplicado**',
      reemplazar_dia: '⚡ **Día rediseñado**',
      agregar_ejercicio: '➕ **Ejercicios agregados**',
      eliminar_ejercicio: '🗑️ **Ejercicios retirados**',
      actualizar_carga_ejercicio: '🏋️ **Carga y parámetros actualizados**',
      crear_rutina: '✨ **Nueva rutina activada**',
      eliminar_rutina: '🗑️ **Rutina eliminada**',
      modificar_rutina: '✏️ **Rutina actualizada**',
      actualizar_metas_nutricionales: '🥗 **Nutrición e hidratación sincronizadas**',
      actualizar_perfil_atleta: '👤 **Perfil, salud y sueño actualizados**',
      actualizar_pacto_90_dias: '🎯 **Pacto de 90 Días calibrado**',
      guardar_mapa_macrociclo: '🗺️ **Mapa del Macrociclo (90 Días) guardado**',
      registrar_valoracion_fisica: '📐 **Valoración física registrada**',
      publicar_reporte_semanal: '📝 **Carta Semanal publicada al atleta**',
      guardar_nota_clinica: '🔒 **Bitácora clínica privada actualizada**',
    };
    const action = String(result.action);
    let next = '';
    if (action === 'crear_rutina') {
      next = `\n\n📌 ¿Quieres que ajustemos también las metas de calorías, macros y agua de ${athlete.name} para sostener este estímulo?`;
    } else if (
      [
        'sustituir_ejercicio',
        'reemplazar_dia',
        'agregar_ejercicio',
        'eliminar_ejercicio',
        'actualizar_carga_ejercicio',
        'modificar_rutina',
      ].includes(action)
    ) {
      next =
        '\n\n📌 Recomiendo revisar sensaciones y RIR en la próxima sesión.';
    }
    return `${header[action] ?? '✅ **Acción aplicada**'}: ${String(result.message)}${why}${versionNote}${next}`;
  }
}

// ─── Helpers ───────────────────────────────────────────────────────────────

function asObject(value: unknown): Payload {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Payload)
    : {};
}

function asString(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function asStringArray(value: unknown): string[] {
  if (typeof value === 'string') return [value.trim()].filter(Boolean);
  if (!Array.isArray(value)) return [];
  return value
    .map((v) => (typeof v === 'string' ? v : asString(asObject(v).name)))
    .filter((v): v is string => !!v && v.trim().length > 0)
    .map((v) => v.trim());
}

function clampInt(
  value: number | undefined,
  min: number,
  max: number,
): number | undefined {
  if (value === undefined || Number.isNaN(value)) return undefined;
  return Math.min(max, Math.max(min, Math.round(value)));
}

function joinNotes(...notes: Array<string | undefined | null | false>) {
  const text = notes.filter(Boolean).join(' · ');
  return text.length > 0 ? text : null;
}

function describeDays(routine: LoadedRoutine): string {
  return routine.routineDays
    .map((d) => `${d.dayNumber} (${d.focusArea})`)
    .join(', ');
}

function toDayCreate(day: NormalizedDay) {
  return {
    dayNumber: day.dayNumber,
    focusArea: day.focusArea,
    isRestDay: day.isRestDay,
    restDayNote: day.restDayNote,
    exercises: {
      create: day.exercises.map((ex, idx) => ({ ...ex, order: idx + 1 })),
    },
  };
}

/**
 * Elige un unico elemento por nombre: exacto (sin tildes ni mayusculas), luego
 * contenido en cualquier direccion y por ultimo por palabras en comun. Si hay
 * empate lanza un error con los candidatos en vez de adivinar.
 */
export function pickUnique<T>(
  items: T[],
  nameOf: (item: T) => string,
  wanted: string,
  label: string,
  notFoundHint: string,
  ambiguousHint = '',
): T {
  const target = normalizeText(wanted);
  const named = items.map((item) => ({ item, n: normalizeText(nameOf(item)) }));

  const decide = (list: typeof named): T | null => {
    if (list.length === 1) return list[0].item;
    if (list.length > 1) {
      const names = [...new Set(list.map((c) => nameOf(c.item).trim()))];
      throw new BadRequestException(
        `"${wanted}" coincide con varios (${label}): ${names.join(' / ')}. ${ambiguousHint}`.trim(),
      );
    }
    return null;
  };

  const exact = decide(named.filter((c) => c.n === target));
  if (exact) return exact;

  if (target.length >= 3) {
    const partial = decide(
      named.filter((c) => c.n.includes(target) || target.includes(c.n)),
    );
    if (partial) return partial;
  }

  const wantedTokens = new Set(tokens(wanted));
  const scored = named
    .map((c) => {
      const t = new Set(tokens(nameOf(c.item)));
      const common = [...wantedTokens].filter((w) => t.has(w)).length;
      const union = new Set([...wantedTokens, ...t]).size;
      return { ...c, score: union === 0 ? 0 : common / union };
    })
    .filter((c) => c.score >= 0.5)
    .sort((a, b) => b.score - a.score);
  if (scored.length > 0) {
    const best = scored.filter((c) => c.score === scored[0].score);
    const picked = decide(best);
    if (picked) return picked;
  }

  throw new NotFoundException(
    `No encontré el ${label} "${wanted}" ${notFoundHint}.`,
  );
}
