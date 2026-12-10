import { ConflictException } from '@nestjs/common';
import { MuscleGroup } from '@prisma/client';
import { ClinicalActionService, SUPPORTED_ACTIONS } from './clinical-action.service';
import { ClinicalAgentService } from './clinical-agent.service';
import { buildPooledDatabaseUrl } from '../../../../shared/infrastructure/prisma/prisma.service';
import { extractActionBlocks } from './routine-action-markers';

/**
 * Mock transaccional en memoria con bloqueo real por fila (simulando PostgreSQL
 * `SELECT ... FOR UPDATE`) para verificar las 15 acciones del Agente Clínico y
 * su comportamiento bajo alta concurrencia y volumen de gimnasio.
 */
function createStatefulPrismaMock() {
  let idSeq = 1;
  const nextId = (prefix: string) => `${prefix}-${idSeq++}`;

  const rowLocks = new Map<string, Promise<void>>();
  async function acquireLock(key: string): Promise<() => void> {
    while (rowLocks.has(key)) {
      await rowLocks.get(key);
    }
    let releaseFn!: () => void;
    const p = new Promise<void>((resolve) => {
      releaseFn = () => {
        rowLocks.delete(key);
        resolve();
      };
    });
    rowLocks.set(key, p);
    return releaseFn;
  }

  const users = new Map<string, any>();
  const routines = new Map<string, any>();
  const assessments = new Map<string, any>();
  const chatMessages = new Map<string, any>();
  const workoutLogs: any[] = [];

  // Seed coach + Laura Daniela
  const trainerId = 'coach-danilo';
  const lauraId = '48ae3f1f-6270-402a-9afd-027ff3560cf0';

  users.set(trainerId, {
    id: trainerId,
    name: 'Danilo Quintero',
    email: 'danilo@vitalfit.co',
    role: 'trainer',
    isActive: true,
    trainerId: null,
    anamnesisData: {},
  });

  users.set(lauraId, {
    id: lauraId,
    name: 'Laura Daniela Gomez Lamprea',
    email: 'laura@vitalfit.co',
    role: 'client',
    isActive: true,
    trainerId,
    weight: 62,
    height: 154,
    age: 27,
    dietaryGoal: 'deficit',
    dietaryPreferences: 'Ninguna',
    medicalConditions: 'Ninguna',
    targetCalories: 1500,
    targetProtein: 110,
    targetCarbs: 150,
    targetFats: 50,
    anamnesisData: {},
    createdAt: new Date('2026-11-01T00:00:00.000Z'),
  });

  const clone = <T>(v: T): T =>
    v === undefined ? v : JSON.parse(JSON.stringify(v, (_k, val) => val));

  const hydrateDateFields = (r: any) => {
    if (!r) return r;
    const copy = clone(r);
    if (copy.createdAt) copy.createdAt = new Date(copy.createdAt);
    if (copy.updatedAt) copy.updatedAt = new Date(copy.updatedAt);
    if (copy.date) copy.date = new Date(copy.date);
    return copy;
  };

  function buildClient(activeLocks?: Array<() => void>) {
    const client: any = {
      $queryRaw: async (strings: TemplateStringsArray, ...values: any[]) => {
        const sql = strings.join('?');
        if (sql.includes('FROM users') && sql.includes('FOR UPDATE')) {
          const userId = String(values[0]);
          if (activeLocks) {
            const rel = await acquireLock(`user:${userId}`);
            activeLocks.push(rel);
          }
          const u = users.get(userId);
          return u ? [{ id: u.id }] : [];
        }
        if (
          sql.includes('FROM diet_chat_messages') &&
          sql.includes('FOR UPDATE')
        ) {
          const msgId = String(values[0]);
          if (activeLocks) {
            const rel = await acquireLock(`msg:${msgId}`);
            activeLocks.push(rel);
          }
          const m = chatMessages.get(msgId);
          return m
            ? [
                {
                  id: m.id,
                  user_id: m.userId,
                  role: m.role,
                  content: m.content,
                },
              ]
            : [];
        }
        return [];
      },

      user: {
        findUnique: async ({ where }: any) => {
          const u = users.get(where.id);
          return u ? hydrateDateFields(u) : null;
        },
        findMany: async ({ where }: any = {}) => {
          let list = [...users.values()].map(hydrateDateFields);
          if (where?.role?.not) {
            list = list.filter((u) => u.role !== where.role.not);
          }
          if (where?.isActive !== undefined) {
            list = list.filter((u) => u.isActive === where.isActive);
          }
          return list;
        },
        update: async ({ where, data }: any) => {
          const existing = users.get(where.id);
          if (!existing) throw new Error('User not found');
          const updated = { ...existing, ...clone(data) };
          users.set(where.id, updated);
          return hydrateDateFields(updated);
        },
      },

      routine: {
        findFirst: async ({ where }: any) => {
          const list = [...routines.values()]
            .filter(
              (r) =>
                (!where.clientId || r.clientId === where.clientId) &&
                (where.isActive === undefined || r.isActive === where.isActive),
            )
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
          return list[0] ? hydrateDateFields(list[0]) : null;
        },
        findMany: async ({ where }: any = {}) => {
          let list = [...routines.values()];
          if (where?.clientId) {
            if (typeof where.clientId === 'string') {
              list = list.filter((r) => r.clientId === where.clientId);
            } else if (Array.isArray(where.clientId.in)) {
              const set = new Set(where.clientId.in);
              list = list.filter((r) => set.has(r.clientId));
            }
          }
          if (where?.isActive !== undefined) {
            list = list.filter((r) => r.isActive === where.isActive);
          }
          list.sort(
            (a, b) =>
              Number(b.isActive) - Number(a.isActive) ||
              b.updatedAt.getTime() - a.updatedAt.getTime(),
          );
          return list.map(hydrateDateFields);
        },
        create: async ({ data }: any) => {
          const id = nextId('routine');
          const now = new Date();
          const days = (data.routineDays?.create ?? []).map((d: any) => {
            const dayId = nextId('day');
            const exercises = (d.exercises?.create ?? []).map(
              (e: any, idx: number) => ({
                id: nextId('ex'),
                routineDayId: dayId,
                name: e.name,
                muscleGroup: e.muscleGroup ?? MuscleGroup.full_body,
                sets: e.sets ?? 3,
                reps: e.reps ?? '8-12',
                restSeconds: e.restSeconds ?? 60,
                observations: e.observations ?? null,
                videoUrl: e.videoUrl ?? null,
                order: e.order ?? idx + 1,
                targetWeight: e.targetWeight ?? null,
                intensity: e.intensity ?? 'medium',
              }),
            );
            return {
              id: dayId,
              routineId: id,
              dayNumber: d.dayNumber,
              focusArea: d.focusArea,
              isRestDay: Boolean(d.isRestDay),
              restDayNote: d.restDayNote ?? null,
              exercises,
            };
          });
          const rec = {
            id,
            name: data.name,
            description: data.description ?? '',
            trainerId: data.trainerId,
            clientId: data.clientId,
            weekCount: data.weekCount ?? 4,
            isFavorable: data.isFavorable ?? null,
            isActive: Boolean(data.isActive),
            createdAt: now,
            updatedAt: now,
            routineDays: days,
          };
          routines.set(id, rec);
          return hydrateDateFields(rec);
        },
        update: async ({ where, data }: any) => {
          const r = routines.get(where.id);
          if (!r) throw new Error('Routine not found');
          const updated = {
            ...r,
            ...(data.name !== undefined && { name: data.name }),
            ...(data.description !== undefined && {
              description: data.description,
            }),
            ...(data.weekCount !== undefined && { weekCount: data.weekCount }),
            ...(data.isActive !== undefined && { isActive: data.isActive }),
            updatedAt: data.updatedAt ?? new Date(),
          };
          routines.set(where.id, updated);
          return hydrateDateFields(updated);
        },
        updateMany: async ({ where, data }: any) => {
          let count = 0;
          for (const [id, r] of routines.entries()) {
            if (
              (!where.clientId || r.clientId === where.clientId) &&
              (where.isActive === undefined || r.isActive === where.isActive)
            ) {
              routines.set(id, { ...r, ...data, updatedAt: new Date() });
              count++;
            }
          }
          return { count };
        },
        delete: async ({ where }: any) => {
          const r = routines.get(where.id);
          routines.delete(where.id);
          return r;
        },
        deleteMany: async ({ where }: any) => {
          const ids = new Set<string>(where?.id?.in ?? []);
          let count = 0;
          for (const id of ids) {
            if (routines.delete(id)) count++;
          }
          return { count };
        },
      },

      routineDay: {
        update: async ({ where, data }: any) => {
          for (const r of routines.values()) {
            const d = r.routineDays.find((x: any) => x.id === where.id);
            if (d) {
              Object.assign(d, data);
              return clone(d);
            }
          }
          throw new Error('Day not found');
        },
        deleteMany: async ({ where }: any) => {
          const r = routines.get(where.routineId);
          if (r) r.routineDays = [];
          return { count: 1 };
        },
        create: async ({ data }: any) => {
          const r = routines.get(data.routineId);
          const dayId = nextId('day');
          const exercises = (data.exercises?.create ?? []).map(
            (e: any, idx: number) => ({
              id: nextId('ex'),
              routineDayId: dayId,
              ...e,
              order: e.order ?? idx + 1,
            }),
          );
          const day = {
            id: dayId,
            routineId: data.routineId,
            dayNumber: data.dayNumber,
            focusArea: data.focusArea,
            isRestDay: Boolean(data.isRestDay),
            restDayNote: data.restDayNote ?? null,
            exercises,
          };
          r.routineDays.push(day);
          r.routineDays.sort((a: any, b: any) => a.dayNumber - b.dayNumber);
          return clone(day);
        },
      },

      exercise: {
        update: async ({ where, data }: any) => {
          for (const r of routines.values()) {
            for (const d of r.routineDays) {
              const ex = d.exercises.find((e: any) => e.id === where.id);
              if (ex) {
                Object.assign(ex, data);
                return clone(ex);
              }
            }
          }
          throw new Error('Exercise not found');
        },
        createMany: async ({ data }: any) => {
          for (const item of data) {
            for (const r of routines.values()) {
              const d = r.routineDays.find(
                (x: any) => x.id === item.routineDayId,
              );
              if (d) {
                d.exercises.push({ id: nextId('ex'), ...item });
              }
            }
          }
          return { count: data.length };
        },
        deleteMany: async ({ where }: any) => {
          let count = 0;
          for (const r of routines.values()) {
            for (const d of r.routineDays) {
              if (where.routineDayId && d.id === where.routineDayId) {
                count += d.exercises.length;
                d.exercises = [];
              } else if (where.id?.in) {
                const set = new Set(where.id.in);
                const before = d.exercises.length;
                d.exercises = d.exercises.filter((e: any) => !set.has(e.id));
                count += before - d.exercises.length;
              }
            }
          }
          return { count };
        },
      },

      workoutLog: {
        count: async ({ where }: any) => {
          const ids = new Set(where?.exerciseId?.in ?? []);
          return workoutLogs.filter((l) => ids.has(l.exerciseId)).length;
        },
        findMany: async () => [],
        groupBy: async () => [],
      },

      meal: {
        findMany: async () => [],
      },

      dailyStressLog: {
        findMany: async () => [],
      },

      physicalAssessment: {
        findFirst: async ({ where }: any) => {
          let list = [...assessments.values()].filter(
            (a) =>
              (!where.id || a.id === where.id) &&
              (!where.clientId || a.clientId === where.clientId),
          );
          if (where.date?.gte && where.date?.lte) {
            list = list.filter(
              (a) => a.date >= where.date.gte && a.date <= where.date.lte,
            );
          }
          list.sort(
            (a, b) =>
              b.date.getTime() - a.date.getTime() ||
              b.createdAt.getTime() - a.createdAt.getTime(),
          );
          return list[0] ? hydrateDateFields(list[0]) : null;
        },
        create: async ({ data }: any) => {
          const id = nextId('assessment');
          const now = new Date();
          const rec = {
            id,
            ...clone(data),
            date: data.date ? new Date(data.date) : now,
            createdAt: now,
            updatedAt: now,
          };
          assessments.set(id, rec);
          return hydrateDateFields(rec);
        },
        update: async ({ where, data }: any) => {
          const existing = assessments.get(where.id);
          if (!existing) throw new Error('Assessment not found');
          const updated = {
            ...existing,
            ...clone(data),
            date: data.date ? new Date(data.date) : existing.date,
            updatedAt: new Date(),
          };
          assessments.set(where.id, updated);
          return hydrateDateFields(updated);
        },
      },

      dietChatMessage: {
        findFirst: async ({ where }: any) => {
          const m = chatMessages.get(where.id);
          if (!m) return null;
          if (Array.isArray(where.OR)) {
            const ok = where.OR.some(
              (cond: any) => cond.userId === m.userId && cond.role === m.role,
            );
            if (!ok) return null;
          }
          return hydrateDateFields(m);
        },
        findMany: async () => [],
        create: async ({ data }: any) => {
          const id = data.id ?? nextId('msg');
          const rec = {
            id,
            userId: data.userId,
            role: data.role,
            content: data.content,
            createdAt: data.createdAt ?? new Date(),
          };
          chatMessages.set(id, rec);
          return hydrateDateFields(rec);
        },
        update: async ({ where, data }: any) => {
          const m = chatMessages.get(where.id);
          if (!m) throw new Error('Message not found');
          // Pequeño yield asíncrono para exponer condiciones de carrera si faltara el lock FOR UPDATE
          await new Promise((r) => setTimeout(r, 2));
          const updated = { ...m, ...data };
          chatMessages.set(where.id, updated);
          return hydrateDateFields(updated);
        },
      },
    };
    return client;
  }

  const root = buildClient();
  root.$transaction = async (fn: (tx: any) => Promise<any>) => {
    const heldLocks: Array<() => void> = [];
    const tx = buildClient(heldLocks);
    try {
      return await fn(tx);
    } finally {
      for (const release of heldLocks.reverse()) {
        release();
      }
    }
  };

  return {
    prisma: root,
    trainerId,
    lauraId,
    users,
    routines,
    assessments,
    chatMessages,
    workoutLogs,
    nextId,
  };
}

describe('ClinicalActionService — Cobertura E2E de las 15 Acciones + Concurrencia y Escala', () => {
  const trainerScopeMock = {
    buildVisibleUsersWhere: jest.fn().mockResolvedValue({ isActive: true }),
  };

  it('catálogo oficial expone exactamente las 15 acciones en 6 dominios', () => {
    expect(SUPPORTED_ACTIONS).toHaveLength(15);
  });

  it('ejecuta de punta a punta las 15 acciones del Agente Clínico sin omitir un solo campo (incluyendo los 18 campos antropométricos de Laura Daniela)', async () => {
    const db = createStatefulPrismaMock();
    const service = new ClinicalActionService(
      db.prisma,
      trainerScopeMock as any,
    );

    // 1. crear_rutina (con conversión lbs -> kg en ejercicios)
    const r1 = await service.execute(db.trainerId, {
      action: 'crear_rutina',
      clientId: db.lauraId,
      clientName: 'Laura Daniela Gomez Lamprea',
      routineName: 'Macro 90: Glúteo & X-Frame',
      weekCount: 4,
      days: [
        {
          dayNumber: 1,
          focusArea: 'Pierna y Glúteo Pesado',
          exercises: [
            {
              name: 'Hip Thrust con Barra',
              sets: 4,
              reps: '8-10',
              targetWeight: 75,
              restSeconds: 120,
              muscleGroup: 'glutes',
            },
            {
              name: 'Sentadilla Búlgara',
              sets: 3,
              reps: '10-12',
              targetWeight: 44,
              unit: 'lbs',
              restSeconds: 90,
            },
          ],
        },
        {
          dayNumber: 2,
          focusArea: 'Torso Calistenia & Deltoide',
          exercises: [
            {
              name: 'Dominadas Asistidas',
              sets: 4,
              reps: '6-8',
              restSeconds: 120,
            },
          ],
        },
      ],
    });
    expect(r1.success).toBe(true);
    const active1 = [...db.routines.values()].find((r) => r.isActive);
    expect(active1.name).toBe('Macro 90: Glúteo & X-Frame');
    expect(active1.routineDays[0].exercises[1].targetWeight).toBe(20); // 44 lbs -> 20 kg

    // 2. agregar_ejercicio
    const r2 = await service.execute(db.trainerId, {
      action: 'agregar_ejercicio',
      clientId: db.lauraId,
      dayNumber: 2,
      exercises: [
        {
          name: 'Elevaciones Laterales en Polea',
          sets: 4,
          reps: '12-15',
          restSeconds: 60,
          muscleGroup: 'shoulders',
        },
        {
          name: 'Face Pull en Polea',
          sets: 3,
          reps: '15',
          restSeconds: 60,
        },
      ],
    });
    expect(r2.addedExercises).toHaveLength(2);

    // 3. sustituir_ejercicio
    const r3 = await service.execute(db.trainerId, {
      action: 'sustituir_ejercicio',
      clientId: db.lauraId,
      dayNumber: 1,
      currentExercise: { name: 'Sentadilla Búlgara' },
      proposedExercise: {
        name: 'Prensa Inclinada 45° Pies Altos',
        sets: 4,
        reps: '10-12',
        targetWeight: 100,
        restSeconds: 90,
      },
      rationale: 'Estabilidad pélvica máxima',
    });
    expect(r3.newExercise).toBe('Prensa Inclinada 45° Pies Altos');

    // 4. actualizar_carga_ejercicio
    const r4 = await service.execute(db.trainerId, {
      action: 'actualizar_carga_ejercicio',
      clientId: db.lauraId,
      dayNumber: 1,
      exerciseName: 'Hip Thrust',
      sets: 5,
      reps: '6-8',
      targetWeight: 85,
      restSeconds: 150,
      observations: 'Pausa isométrica 2s arriba · RIR 1',
    });
    expect(r4.targetWeight).toBe(85);
    expect(r4.sets).toBe(5);

    // 5. eliminar_ejercicio
    const r5 = await service.execute(db.trainerId, {
      action: 'eliminar_ejercicio',
      clientId: db.lauraId,
      dayNumber: 2,
      exercisesToRemove: ['Face Pull en Polea'],
    });
    expect(r5.removedExercises).toEqual(['Face Pull en Polea']);

    // Simular que Laura ya registró series en Día 1 para probar versionado protector
    const day1ExId = active1.routineDays[0].exercises[0].id;
    db.workoutLogs.push({ id: 'wl-1', exerciseId: day1ExId, userId: db.lauraId });

    // 6. reemplazar_dia (debe versionar la rutina automáticamente sin borrar historial)
    const r6 = await service.execute(db.trainerId, {
      action: 'reemplazar_dia',
      clientId: db.lauraId,
      dayNumber: 1,
      dayFocus: 'Glúteo Mayor & Medio (Foco X-Frame)',
      newExercises: [
        { name: 'Hip Thrust Pesado', sets: 4, reps: '6-8', restSeconds: 150 },
        { name: 'Abducción de Cadera en Máquina', sets: 4, reps: '15-20' },
      ],
    });
    expect(r6.versioned).toBe(true);
    expect(db.routines.size).toBe(2); // versión histórica inactiva + nueva versión activa

    // 7. modificar_rutina
    const r7 = await service.execute(db.trainerId, {
      action: 'modificar_rutina',
      clientId: db.lauraId,
      changes: {
        name: 'Macro 90: Canon X-Frame Oficial',
        weekCount: 12,
      },
    });
    expect(r7.routineName).toBe('Macro 90: Canon X-Frame Oficial');

    // 8. eliminar_rutina (purgeAllInactive: limpia copias inactivas sin tocar la activa)
    const r8 = await service.execute(db.trainerId, {
      action: 'eliminar_rutina',
      clientId: db.lauraId,
      purgeAllInactive: true,
    });
    expect(r8.deletedCount).toBe(1);
    expect(db.routines.size).toBe(1);

    // 9. actualizar_metas_nutricionales
    const r9 = await service.execute(db.trainerId, {
      action: 'actualizar_metas_nutricionales',
      clientId: db.lauraId,
      targetCalories: 1650,
      targetProtein: 140,
      targetCarbs: 160,
      targetFats: 50,
      waterLitersTarget: 3.2,
      dietaryGoal: 'recomposicion',
      dietaryPreferences: 'Digestión ligera en la cena',
      nutritionWhy: 'Déficit moderado -350 kcal con blindaje proteico 2.3 g/kg',
    });
    expect(r9.success).toBe(true);
    const lauraAfterNut = db.users.get(db.lauraId);
    expect(lauraAfterNut.targetCalories).toBe(1650);
    expect(lauraAfterNut.targetProtein).toBe(140);
    expect(
      lauraAfterNut.anamnesisData.heroPact.pillars.nutrition.waterLitersTarget,
    ).toBe(3.2);

    // 10. actualizar_perfil_atleta (incluye estatura en metros 1.56 -> 156 cm y horario de sueño)
    const r10 = await service.execute(db.trainerId, {
      action: 'actualizar_perfil_atleta',
      clientId: db.lauraId,
      height: 1.56,
      age: 27,
      medicalConditions: 'Anteversión pélvica leve postural',
      targetBedtime: '22:30',
      targetWakeTime: '06:00',
      deepWhy: 'Sentirse atlética, fuerte y con silueta X-Frame sin perder curvas',
    });
    expect(r10.success).toBe(true);
    expect(db.users.get(db.lauraId).height).toBe(156);
    expect(
      db.users.get(db.lauraId).anamnesisData.heroPact.pillars.recovery
        .targetBedtime,
    ).toBe('22:30');

    // 11. actualizar_pacto_90_dias
    const r11 = await service.execute(db.trainerId, {
      action: 'actualizar_pacto_90_dias',
      clientId: db.lauraId,
      biometricMode: 'recomposicion',
      currentWeightKg: 60.4,
      targetWeightKg: 57.4,
      weeklyDeltaTargetKg: -0.25,
      currentBodyFatPct: 38.9,
      targetBodyFatPct: 34.0,
      strengthExercise: 'Hip Thrust con Barra',
      strengthCurrentWeight: 75,
      strengthTargetWeight: 100,
      skillName: 'Dominadas + Flexiones + Fondos',
      skillCurrentMark: 'Asistidas',
      skillTargetMark: '3 Dominadas + 10 Flexiones + 8 Fondos',
      aerobicMetric: 'Voleibol 2x/sem + LISS',
      aerobicTargetMark: '8,000-10,000 pasos diarios',
    });
    expect(r11.success).toBe(true);
    expect(db.users.get(db.lauraId).anamnesisData.heroPact.cycleDays).toBe(90);

    // 12. guardar_mapa_macrociclo
    const r12 = await service.execute(db.trainerId, {
      action: 'guardar_mapa_macrociclo',
      clientId: db.lauraId,
      title: 'Macrociclo 90 Días — Canon X-Frame',
      splitType: 'Torso / Pierna Frecuencia 2',
      weeklyVolumeTarget: '14-16 series glúteo/sem (Zona MAV)',
    });
    expect(r12.success).toBe(true);
    expect(
      db.users.get(db.lauraId).anamnesisData.heroPact.macrocycleMap.mesocycles,
    ).toHaveLength(3);

    // 13. registrar_valoracion_fisica — LOS 18 CAMPOS COMPLETOS + MERGE updateLatest
    const r13 = await service.execute(db.trainerId, {
      action: 'registrar_valoracion_fisica',
      clientId: db.lauraId,
      date: '2026-12-07',
      weight: 60.4,
      bodyFatPct: 38.9,
      musclePercentage: 25.2,
      waterPercentage: 51.4,
      bonePercentage: 11.2,
      neck: 37,
      escapula: 113, // alias en español -> back
      pectoral: 99, // alias en español -> chest
      rightArm: 30.0,
      bicepsIzquierdo: 30.5, // alias en español -> leftArm
      waist: 91,
      hip: 99,
      rightThigh: 61,
      leftThigh: 61,
      rodilla: 45, // alias bilateral -> rightKnee=45 & leftKnee=45
      pantorrillaDerecha: 37,
      pantorrillaIzquierda: 37,
      notes: 'Ficha antropométrica 360° de Laura Daniela',
    });
    expect(r13.success).toBe(true);
    const savedAssessment = db.assessments.get(String(r13.assessmentId));
    expect(savedAssessment).toMatchObject({
      weight: 60.4,
      fatPercentage: 38.9,
      musclePercentage: 25.2,
      waterPercentage: 51.4,
      bonePercentage: 11.2,
      neck: 37,
      back: 113,
      chest: 99,
      rightArm: 30.0,
      leftArm: 30.5,
      waist: 91,
      hip: 99,
      rightThigh: 61,
      leftThigh: 61,
      rightKnee: 45,
      leftKnee: 45,
      rightCalf: 37,
      leftCalf: 37,
    });

    // Verificar enriquecimiento updateLatest sin borrar medidas existentes
    const r13Update = await service.execute(db.trainerId, {
      action: 'registrar_valoracion_fisica',
      clientId: db.lauraId,
      updateLatest: true,
      waist: 90.5,
    });
    expect(r13Update.updatedExisting).toBe(true);
    expect(db.assessments.size).toBe(1); // No creó duplicado
    const enrichedAssessment = db.assessments.get(String(r13.assessmentId));
    expect(enrichedAssessment.waist).toBe(90.5);
    expect(enrichedAssessment.back).toBe(113); // Intacto
    expect(enrichedAssessment.chest).toBe(99); // Intacto
    expect(enrichedAssessment.leftArm).toBe(30.5); // Intacto
    expect(enrichedAssessment.leftKnee).toBe(45); // Intacto

    // 14. publicar_reporte_semanal
    const r14 = await service.execute(db.trainerId, {
      action: 'publicar_reporte_semanal',
      clientId: db.lauraId,
      weekNumber: 1,
      summary: 'Semana 1 impecable consolidando técnica y proteína.',
      wins: 'Hip Thrust 75kg x 10 reps sólidas.',
      nextWeekFocus: 'Mantener 3.2L de agua y sueño 22:30-06:00.',
      trainingScore: 96,
      nutritionScore: 92,
      recoveryScore: 90,
    });
    expect(r14.weekNumber).toBe(1);
    expect(db.users.get(db.lauraId).anamnesisData.weeklyReports).toHaveLength(1);

    // 15. guardar_nota_clinica
    const r15 = await service.execute(db.trainerId, {
      action: 'guardar_nota_clinica',
      clientId: db.lauraId,
      note: 'Priorizar blindaje psicológico: evaluar progreso cada 15 días con cinta métrica y fotos.',
    });
    expect(r15.trainerPrivateNotes).toContain('blindaje psicológico');
  });

  it('resiste ejecución paralela en lote ("Autorizar todas las propuestas") sobre el mismo mensaje y atleta sin perder ningún cambio en anamnesisData ni marcadores', async () => {
    const db = createStatefulPrismaMock();
    const service = new ClinicalActionService(
      db.prisma,
      trainerScopeMock as any,
    );

    const actions = [
      {
        action: 'actualizar_metas_nutricionales',
        clientId: db.lauraId,
        clientName: 'Laura Daniela Gomez Lamprea',
        targetCalories: 1650,
        targetProtein: 140,
        waterLitersTarget: 3.2,
      },
      {
        action: 'actualizar_pacto_90_dias',
        clientId: db.lauraId,
        clientName: 'Laura Daniela Gomez Lamprea',
        targetWeightKg: 57.4,
        targetBodyFatPct: 34,
      },
      {
        action: 'guardar_mapa_macrociclo',
        clientId: db.lauraId,
        clientName: 'Laura Daniela Gomez Lamprea',
        title: 'Mapa Concurrente 90D',
      },
      {
        action: 'publicar_reporte_semanal',
        clientId: db.lauraId,
        clientName: 'Laura Daniela Gomez Lamprea',
        weekNumber: 2,
        summary: 'Reporte paralelo exitoso',
      },
      {
        action: 'guardar_nota_clinica',
        clientId: db.lauraId,
        clientName: 'Laura Daniela Gomez Lamprea',
        note: 'Nota concurrente preservada',
      },
    ];

    const msgId = 'msg-batch-5';
    await db.prisma.dietChatMessage.create({
      data: {
        id: msgId,
        userId: db.lauraId,
        role: 'clinical_case_ai',
        content: actions
          .map((a) => `[ACCION_RUTINA: ${JSON.stringify(a)}]`)
          .join('\n\n'),
      },
    });

    // Dispara las 5 acciones exactamente al mismo tiempo (Promise.all)
    const results = await Promise.all(
      actions.map((action, actionIndex) =>
        service.execute(db.trainerId, action, {
          messageId: msgId,
          actionIndex,
          scope: 'athlete_case',
        }),
      ),
    );

    expect(results.every((r) => r.success === true)).toBe(true);

    // 1) Los 5 bloques en el mensaje deben quedar marcados como ACCION_APLICADA
    const finalMsg = db.chatMessages.get(msgId);
    const finalBlocks = extractActionBlocks(finalMsg.content);
    expect(finalBlocks).toHaveLength(5);
    expect(finalBlocks.every((b) => b.status === 'applied')).toBe(true);

    // 2) Ninguno de los 5 dominios en anamnesisData fue pisado por otro
    const finalLaura = db.users.get(db.lauraId);
    expect(
      finalLaura.anamnesisData.heroPact.pillars.nutrition.waterLitersTarget,
    ).toBe(3.2);
    expect(
      finalLaura.anamnesisData.heroPact.objectives.biometric.targetWeightKg,
    ).toBe(57.4);
    expect(finalLaura.anamnesisData.heroPact.macrocycleMap.title).toBe(
      'Mapa Concurrente 90D',
    );
    expect(finalLaura.anamnesisData.weeklyReports).toHaveLength(1);
    expect(finalLaura.anamnesisData.trainerPrivateMemory).toContain(
      'Nota concurrente preservada',
    );

    // 3) Re-intentar aplicar un bloque ya aplicado devuelve ConflictException (idempotencia)
    await expect(
      service.execute(db.trainerId, actions[0], {
        messageId: msgId,
        actionIndex: 0,
        scope: 'athlete_case',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('soporta alto volumen de gimnasio: 150 atletas en cartera + 60 ejecuciones simultáneas multi-atleta sin fallos ni explosión de tokens', async () => {
    const db = createStatefulPrismaMock();
    // Poblar 150 atletas activos en el centro de acondicionamiento
    const athleteIds: string[] = [];
    for (let i = 1; i <= 150; i++) {
      const id = `athlete-${i}`;
      athleteIds.push(id);
      db.users.set(id, {
        id,
        name: `Atleta VitalFit ${i}`,
        email: `atleta${i}@vitalfit.co`,
        role: 'client',
        isActive: true,
        trainerId: db.trainerId,
        weight: 70 + (i % 15),
        height: 170,
        age: 25 + (i % 20),
        dietaryGoal: i % 2 === 0 ? 'volumen' : 'deficit',
        anamnesisData: {},
        createdAt: new Date(),
      });
    }

    const actionService = new ClinicalActionService(
      db.prisma,
      trainerScopeMock as any,
    );
    const agentService = new ClinicalAgentService(
      db.prisma,
      trainerScopeMock as any,
      actionService,
    );

    // 1) Prueba de compresión inteligente de contexto para 152 usuarios
    const ctx = await (agentService as any).buildContext(
      db.trainerId,
      'Danilo Quintero',
      'Revisa a Laura Daniela Gomez Lamprea y Atleta VitalFit 140',
    );
    expect(ctx.athleteCount).toBe(152);
    // Incluye tanto atletas enfocados en detalle como tarjetas compactas del resto
    expect(ctx.systemInstruction).toContain('Laura Daniela Gomez Lamprea');
    expect(ctx.systemInstruction).toContain('Atleta VitalFit 140');
    expect(ctx.systemInstruction).toContain('Atleta VitalFit 99');
    // Contexto acotado (< 95,000 caracteres incluso con 152 atletas)
    expect(ctx.systemInstruction.length).toBeLessThan(95_000);

    // 2) Prueba de ráfaga concurrente: 60 operaciones clínicas simultáneas en paralelo
    const burst = await Promise.all(
      athleteIds.slice(0, 60).map((clientId, idx) =>
        actionService.execute(db.trainerId, {
          action:
            idx % 3 === 0
              ? 'registrar_valoracion_fisica'
              : idx % 3 === 1
                ? 'actualizar_metas_nutricionales'
                : 'actualizar_pacto_90_dias',
          clientId,
          weight: 72.5,
          neck: 38,
          back: 112,
          chest: 101,
          waist: 80,
          hip: 96,
          rightArm: 35,
          leftArm: 35,
          rightThigh: 58,
          leftThigh: 58,
          rightKnee: 39,
          leftKnee: 39,
          rightCalf: 38,
          leftCalf: 38,
          targetCalories: 2400,
          targetProtein: 175,
          targetWeightKg: 75,
        }),
      ),
    );

    expect(burst).toHaveLength(60);
    expect(burst.every((res) => res.success === true)).toBe(true);
    expect(db.assessments.size).toBe(20); // 20 valoraciones de 18 columnas completas creadas en paralelo
  });

  it('configura el pool de conexiones PostgreSQL/PgBouncer para alta concurrencia', () => {
    const pooled = buildPooledDatabaseUrl(
      'postgresql://user:pass@aws-0-us-east-1.pooler.supabase.com:6543/postgres?sslmode=require',
    )!;
    const parsed = new URL(pooled);
    expect(parsed.searchParams.get('connection_limit')).toBe('25');
    expect(parsed.searchParams.get('pool_timeout')).toBe('30');
    expect(parsed.searchParams.get('connect_timeout')).toBe('15');
    expect(parsed.searchParams.get('pgbouncer')).toBe('true');
  });
});
