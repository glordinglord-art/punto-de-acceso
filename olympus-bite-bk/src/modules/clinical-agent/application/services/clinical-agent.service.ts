import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import {
  FinishReason,
  GoogleGenerativeAI,
  type Content,
} from '@google/generative-ai';
import { PrismaService } from '../../../../shared/infrastructure/prisma/prisma.service';
import { TrainerScopeService } from '../../../../shared/application/trainer-scope/trainer-scope.service';
import { ClinicalActionService } from './clinical-action.service';
import {
  INVALID_MARKER,
  extractActionBlocks,
  normalizeActionFormat,
  normalizeText,
  sanitizeHistoryForModel,
  setBlockMarker,
  tokens,
} from './routine-action-markers';

export interface ClinicalMediaAttachment {
  /** Data URL JPEG/WebP/PNG optimizada en cliente (<= ~180 KB para mínimo gasto de tokens) */
  dataUrl: string;
  kind: 'photo' | 'collage' | 'video_storyboard';
  label?: string;
  frameCount?: number;
  durationSec?: number;
}

export interface SendClinicalAgentMessageDto {
  message: string;
  attachment?: ClinicalMediaAttachment;
}

interface InlineImagePart {
  mimeType: string;
  base64Data: string;
}

interface ChatTurn {
  role: 'user' | 'model';
  content: string;
  inlineImage?: InlineImagePart;
}

interface ModelReply {
  text: string;
  provider: string;
  /** Proveedor que respondio, para pedirle a el mismo la correccion. */
  attempt: Attempt;
}

interface Attempt {
  kind: 'gemini' | 'mimo';
  key?: string;
  label: string;
  model: string;
}

export interface GeneratedReply {
  reply: string;
  provider: string | null;
  /** Acciones que no superaron la validacion contra la base de datos. */
  invalidActions: string[];
  repaired: boolean;
}

/**
 * Modelos por orden de preferencia. Primero los "flash" estables: el coach
 * pide rutinas completas y ajustes finos, y los "lite" eran los que mas
 * errores de formato y de criterio cometian.
 */
const GEMINI_MODELS = [
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
];

/**
 * Orden optimizado para visión multimodal: gemini-2.5-flash responde en <1.5 s
 * de forma muy estable con imágenes y evita picos 503 de modelos preview.
 */
const GEMINI_VISION_MODELS = [
  'gemini-2.5-flash',
  'gemini-3.5-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash-lite',
];

const MIMO_MODELS = [
  'mimo-v2.6-pro-ultraspeed',
  'mimo-v2.6-pro',
  'mimo-v2.6-flash',
];

const TOTAL_BUDGET_MS = 90_000;
const MAX_ATTEMPT_MS = 45_000;
const MIN_ATTEMPT_MS = 8_000;
const HISTORY_MESSAGES = 14;
const HISTORY_MESSAGE_MAX_CHARS = 8_000;
const MAX_CONCURRENT_AI_CALLS = 10;
const MAX_DEEP_ROSTER_ATHLETES = 28;

@Injectable()
export class ClinicalAgentService implements OnModuleInit {
  private readonly logger = new Logger(ClinicalAgentService.name);
  private geminiKeys: string[] = [];
  private mimoApiKey: string | null = null;
  private mimoBaseUrl = 'https://api.xiaomimimo.com/v1';
  /** Modelo o modelo+clave -> instante hasta el que no se reintenta. */
  private readonly cooldowns = new Map<string, number>();
  /** Semáforo ligero para amortiguar picos simultáneos de solicitudes a LLM. */
  private activeAiCalls = 0;
  private readonly aiWaitQueue: Array<() => void> = [];

  constructor(
    private readonly prisma: PrismaService,
    private readonly trainerScope: TrainerScopeService,
    private readonly actions: ClinicalActionService,
  ) {}

  onModuleInit() {
    const clean = (v?: string) => (v ?? '').trim().replace(/^["']|["']$/g, '');
    this.geminiKeys = [
      clean(process.env.GEMINI_API_KEY),
      clean(process.env.GEMINI_BACKUP_API_KEY),
    ].filter((k, idx, arr) => Boolean(k) && arr.indexOf(k) === idx);
    this.mimoApiKey = clean(process.env.MIMO_API_KEY) || null;
    if (process.env.MIMO_BASE_URL) {
      this.mimoBaseUrl = clean(process.env.MIMO_BASE_URL);
    }
    this.logger.log(
      `🚀 Director Clínico: ${this.geminiKeys.length} clave(s) Gemini 3.6/3.5 Flash (Primario) + ${this.mimoApiKey ? 'MiMo de respaldo (' + MIMO_MODELS.join(', ') + ')' : 'Sin MiMo'}`,
    );
  }

  // ─── Helpers de Visión Ultra-Ligera ("Ver 1 vez, recordar en texto") ───

  private parseInlineImage(
    attachment?: ClinicalMediaAttachment,
  ): InlineImagePart | undefined {
    if (!attachment?.dataUrl || typeof attachment.dataUrl !== 'string') {
      return undefined;
    }
    const raw = attachment.dataUrl.trim();
    // Protección dura contra payloads crudos sin optimizar (> 2.8 MB base64)
    if (raw.length > 2_800_000) {
      this.logger.warn(
        `⚠️ Adjunto visual excedió 2.8 MB (${Math.round(raw.length / 1024)} KB); ignorando bytes crudos.`,
      );
      return undefined;
    }
    const match = raw.match(
      /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i,
    );
    if (!match) return undefined;
    const mimeType =
      match[1].toLowerCase() === 'image/jpg'
        ? 'image/jpeg'
        : match[1].toLowerCase();
    return {
      mimeType,
      base64Data: match[2],
    };
  }

  private resolveEffectiveUserMessage(
    userMessage: string,
    attachment?: ClinicalMediaAttachment,
  ): string {
    const trimmed = (userMessage ?? '').trim();
    if (trimmed) return trimmed;
    if (!attachment) return '';
    if (attachment.kind === 'video_storyboard') {
      return 'Evalúa biomecánicamente esta secuencia de fotogramas clave del ejercicio (rango de movimiento, alineación articular, control y correcciones puntuales).';
    }
    if (attachment.kind === 'collage') {
      return 'Evalúa clínicamente esta lámina multi-ángulo (postura, simetría, proporciones musculares y composición corporal estimada).';
    }
    return 'Evalúa clínicamente esta imagen física/postural y dime los hallazgos clave y recomendaciones para su proceso.';
  }

  private formatStoredUserMessage(
    effectiveMessage: string,
    attachment?: ClinicalMediaAttachment,
  ): string {
    if (!attachment) return effectiveMessage;
    const label = attachment.label?.trim();
    if (attachment.kind === 'video_storyboard') {
      const frames = attachment.frameCount ?? 6;
      const dur = attachment.durationSec
        ? ` · ${attachment.durationSec.toFixed(1)}s`
        : '';
      return `🎬 [Video Biomecánico Analizado: Storyboard ${frames} fotogramas${dur}${label ? ` · ${label}` : ''}]\n${effectiveMessage}`;
    }
    if (attachment.kind === 'collage') {
      const frames = attachment.frameCount ?? 2;
      return `🧩 [Collage Clínico Analizado: ${frames} fotos en 1 lámina${label ? ` · ${label}` : ''}]\n${effectiveMessage}`;
    }
    return `📷 [Foto Clínica Analizada${label ? `: ${label}` : ''}]\n${effectiveMessage}`;
  }

  private buildVisualProtocolAddendum(
    attachment?: ClinicalMediaAttachment,
  ): string {
    if (!attachment) return '';
    if (attachment.kind === 'video_storyboard') {
      const frames = attachment.frameCount ?? 6;
      return `\n\n4. PROTOCOLO DE VISIÓN BIOMECÁNICA (STORYBOARD DE VIDEO EN ${frames} CUADROS):
- El entrenador adjuntó una lámina cronológica numerada (#1 al #${frames}) con los fotogramas clave de un video real del ejercicio.
- Evalúa cuadro por cuadro: setup inicial, control excéntrico, profundidad/ROM en el punto más bajo, alineación articular (rodilla/cadera/columna/escápula), punto crítico y bloqueo.
- Cita el número de cuadro exacto (#1..#${frames}) donde detectes fortalezas o compensaciones y da máximo 2-3 correcciones técnicas claras.
- Al final incluye una línea breve "**📌 Síntesis Visual:** ..." (máx. 25 palabras) para que los hallazgos queden guardados en texto en la memoria del chat sin reenviar la imagen.`;
    }
    return `\n\n4. PROTOCOLO DE EVALUACIÓN VISUAL FÍSICA / POSTURAL:
- El entrenador adjuntó una lámina visual optimizada (${attachment.kind === 'collage' ? 'collage comparativo multi-ángulo' : 'fotografía clínica/física'}).
- Analiza con ojo clínico deportivo: postura y alineación (pelvis, cintura escapular, simetría), proporciones musculares, grupos prioritarios y composición visual estimada según lo que pregunte el entrenador.
- Al final incluye una línea breve "**📌 Síntesis Visual:** ..." (máx. 25 palabras) para conservar los hallazgos clave en texto en el historial sin reenviar bytes de imagen en turnos futuros.`;
  }

  // ─── Chat General del Entrenador ────────────────────────────────────────

  async processTrainerMessage(
    trainerId: string,
    userMessage: string,
    signal?: AbortSignal,
    attachment?: ClinicalMediaAttachment,
  ): Promise<{ reply: string; messageId: string | null }> {
    const effectiveMessage = this.resolveEffectiveUserMessage(
      userMessage,
      attachment,
    );
    const generated = await this.generateReply(
      trainerId,
      effectiveMessage,
      signal,
      attachment,
    );

    if (signal?.aborted) {
      return { reply: '', messageId: null };
    }

    const askedAt = new Date();
    const storedContent = this.formatStoredUserMessage(
      effectiveMessage,
      attachment,
    );
    await this.prisma.dietChatMessage.create({
      data: {
        userId: trainerId,
        role: 'clinical_user',
        content: storedContent,
        createdAt: askedAt,
      },
    });

    if (!generated.provider) {
      return { reply: generated.reply, messageId: null };
    }

    const saved = await this.prisma.dietChatMessage.create({
      data: {
        userId: trainerId,
        role: 'clinical_ai',
        content: generated.reply,
        createdAt: new Date(askedAt.getTime() + 1),
      },
    });
    return { reply: generated.reply, messageId: saved.id };
  }

  async generateReply(
    trainerId: string,
    userMessage: string,
    signal?: AbortSignal,
    attachment?: ClinicalMediaAttachment,
  ): Promise<GeneratedReply> {
    const trainer = await this.prisma.user.findUnique({
      where: { id: trainerId },
    });
    if (!trainer) throw new NotFoundException('Entrenador no encontrado');

    if (this.geminiKeys.length === 0 && !this.mimoApiKey) {
      return {
        reply:
          '⚠️ El Director Clínico no tiene configurada ninguna clave de IA (ni Gemini ni MiMo).',
        provider: null,
        invalidActions: [],
        repaired: false,
      };
    }

    const [context, history] = await Promise.all([
      this.buildContext(trainer.id, trainer.name.trim(), userMessage),
      this.loadHistory(trainerId, ['clinical_user', 'clinical_ai']),
    ]);
    return this.runValidatedConversation({
      systemInstruction:
        context.systemInstruction + this.buildVisualProtocolAddendum(attachment),
      history,
      userMessage,
      validatorTrainerId: trainerId,
      contextLabel: `${context.athleteCount} atletas en contexto${attachment ? ` + ${attachment.kind}` : ''}`,
      signal,
      attachment,
    });
  }

  // ─── Chat Privado en la Ficha Técnica del Atleta (Motor Unificado) ─────

  async processAthleteCaseMessage(
    athleteId: string,
    trainerMessage: string,
    trainerPrivateNotes?: string,
    trainerId?: string,
    signal?: AbortSignal,
    attachment?: ClinicalMediaAttachment,
  ): Promise<{
    reply: string;
    messageId: string | null;
    trainerPrivateNotes: string;
  }> {
    const athlete = await this.prisma.user.findUnique({
      where: { id: athleteId },
    });
    if (!athlete) {
      throw new NotFoundException('Atleta no encontrado');
    }

    const anamnesis: Record<string, any> =
      athlete.anamnesisData && typeof athlete.anamnesisData === 'object'
        ? { ...(athlete.anamnesisData as Record<string, any>) }
        : {};

    if (
      trainerPrivateNotes !== undefined &&
      trainerPrivateNotes !== anamnesis.trainerPrivateMemory
    ) {
      anamnesis.trainerPrivateMemory = trainerPrivateNotes;
      await this.prisma.user.update({
        where: { id: athleteId },
        data: { anamnesisData: anamnesis },
      });
    }

    const effectiveMessage = this.resolveEffectiveUserMessage(
      trainerMessage,
      attachment,
    );
    const effectiveTrainerId = trainerId || athlete.trainerId || athlete.id;
    const [systemInstruction, history] = await Promise.all([
      this.buildAthleteCaseContext(athlete, anamnesis),
      this.loadHistory(athleteId, ['clinical_case_user', 'clinical_case_ai']),
    ]);

    const generated = await this.runValidatedConversation({
      systemInstruction:
        systemInstruction + this.buildVisualProtocolAddendum(attachment),
      history,
      userMessage: effectiveMessage,
      validatorTrainerId: effectiveTrainerId,
      contextLabel: `Ficha Técnica de ${athlete.name.trim()}${attachment ? ` + ${attachment.kind}` : ''}`,
      defaultAthlete: { id: athlete.id, name: athlete.name.trim() },
      signal,
      attachment,
    });

    const currentNotes = String(anamnesis.trainerPrivateMemory || '');
    if (signal?.aborted) {
      return {
        reply: '',
        messageId: null,
        trainerPrivateNotes: currentNotes,
      };
    }

    const askedAt = new Date();
    const storedContent = this.formatStoredUserMessage(
      effectiveMessage,
      attachment,
    );
    await this.prisma.dietChatMessage.create({
      data: {
        userId: athleteId,
        role: 'clinical_case_user',
        content: storedContent,
        createdAt: askedAt,
      },
    });

    if (!generated.provider) {
      return {
        reply: generated.reply,
        messageId: null,
        trainerPrivateNotes: currentNotes,
      };
    }

    const saved = await this.prisma.dietChatMessage.create({
      data: {
        userId: athleteId,
        role: 'clinical_case_ai',
        content: generated.reply,
        createdAt: new Date(askedAt.getTime() + 1),
      },
    });

    return {
      reply: generated.reply,
      messageId: saved.id,
      trainerPrivateNotes: currentNotes,
    };
  }

  // ─── Núcleo Común de Generación + Validación Preflight + Auto-Reparación ─

  private async runValidatedConversation(params: {
    systemInstruction: string;
    history: ChatTurn[];
    userMessage: string;
    validatorTrainerId: string;
    contextLabel: string;
    defaultAthlete?: { id: string; name: string };
    signal?: AbortSignal;
    attachment?: ClinicalMediaAttachment;
  }): Promise<GeneratedReply> {
    const {
      systemInstruction,
      history,
      userMessage,
      validatorTrainerId,
      contextLabel,
      defaultAthlete,
      signal,
      attachment,
    } = params;

    if (signal?.aborted) {
      return {
        reply: '',
        provider: null,
        invalidActions: [],
        repaired: false,
      };
    }

    if (this.geminiKeys.length === 0 && !this.mimoApiKey) {
      return {
        reply:
          '⚠️ El Director Clínico no tiene configurada ninguna clave de IA (ni Gemini ni MiMo).',
        provider: null,
        invalidActions: [],
        repaired: false,
      };
    }

    const inlineImage = this.parseInlineImage(attachment);
    const deadline = Date.now() + TOTAL_BUDGET_MS;
    const first = await this.callWithFailover(
      systemInstruction,
      [...history, { role: 'user', content: userMessage, inlineImage }],
      deadline,
      undefined,
      signal,
    );
    if (signal?.aborted) {
      return {
        reply: '',
        provider: null,
        invalidActions: [],
        repaired: false,
      };
    }
    if (!first) {
      return {
        reply:
          'Lo siento Coach, los motores de IA no respondieron a tiempo. Tu mensaje quedó guardado: vuelve a enviarlo en unos instantes.',
        provider: null,
        invalidActions: [],
        repaired: false,
      };
    }
    this.logger.log(
      `✅ Director Clínico respondió con [${first.provider}] (${contextLabel})`,
    );

    let reply = normalizeActionFormat(first.text, defaultAthlete);
    let provider = first.provider;
    let problems = await this.validateActions(validatorTrainerId, reply);
    let repaired = false;

    if (
      problems.length > 0 &&
      !signal?.aborted &&
      Date.now() < deadline - MIN_ATTEMPT_MS
    ) {
      this.logger.warn(
        `🔧 Acciones no aplicables, pidiendo corrección: ${problems.map((p) => p.reason).join(' | ')}`,
      );
      const fix = await this.callWithFailover(
        systemInstruction,
        [
          ...history,
          { role: 'user', content: userMessage },
          { role: 'model', content: reply },
          { role: 'user', content: this.repairPrompt(problems) },
        ],
        deadline,
        first.attempt,
        signal,
      );
      if (fix) {
        const candidate = normalizeActionFormat(fix.text, defaultAthlete);
        const candidateProblems = await this.validateActions(
          validatorTrainerId,
          candidate,
        );
        if (candidateProblems.length < problems.length) {
          reply = candidate;
          problems = candidateProblems;
          provider = `${fix.provider} (corregida)`;
          repaired = true;
        }
      }
    }

    for (const p of [...problems].sort((a, b) => b.index - a.index)) {
      reply = setBlockMarker(reply, p.index, INVALID_MARKER);
    }
    if (problems.length > 0) {
      reply += `\n\n> ⚠️ No pude preparar ${problems.length === 1 ? 'la acción' : 'estas acciones'} para aplicarlas: ${problems
        .map((p) => p.reason)
        .join(' · ')}. Dime cómo quieres corregirlo y la preparo de nuevo.`;
    }

    return {
      reply,
      provider,
      invalidActions: problems.map((p) => p.reason),
      repaired,
    };
  }

  private async validateActions(trainerId: string, text: string) {
    const problems: Array<{ index: number; reason: string }> = [];
    for (const block of extractActionBlocks(text)) {
      if (block.status !== 'pending') continue;
      const reason =
        block.parseError ??
        (await this.actions.preflight(trainerId, block.data ?? {}));
      if (reason) problems.push({ index: block.index, reason });
    }
    return problems;
  }

  private repairPrompt(problems: Array<{ index: number; reason: string }>) {
    return [
      'VALIDACIÓN AUTOMÁTICA DEL SISTEMA (no es un mensaje del coach):',
      'Las siguientes acciones de tu respuesta anterior NO se pueden aplicar en la base de datos:',
      ...problems.map((p) => `- Acción #${p.index + 1}: ${p.reason}`),
      '',
      'Reescribe tu respuesta COMPLETA corrigiendo esos bloques [ACCION_RUTINA: {...}] con los nombres, IDs y campos EXACTOS de la telemetría.',
      'Mantén el mismo contenido y criterio para el coach; no menciones esta validación ni pidas disculpas por ella.',
    ].join('\n');
  }

  async executeRoutineAction(
    trainerId: string,
    payload: Record<string, unknown>,
    source?: {
      messageId?: string;
      actionIndex?: number;
      scope?: 'global' | 'athlete_case';
    },
  ) {
    return this.actions.execute(trainerId, payload, source);
  }

  async applyRoutineAdjustment(
    trainerId: string,
    payload: {
      clientName: string;
      oldExercise: string;
      newExercise: string;
      rationale?: string;
      routineName?: string;
    },
  ) {
    return this.actions.execute(trainerId, {
      action: 'sustituir_ejercicio',
      clientName: payload.clientName,
      routineName: payload.routineName,
      currentExercise: { name: payload.oldExercise },
      proposedExercise: { name: payload.newExercise },
      rationale: payload.rationale,
    });
  }

  // ─── Contexto Cartera Global del Entrenador ─────────────────────────────

  private async buildContext(
    trainerId: string,
    trainerName: string,
    userMessage = '',
  ) {
    const scopeWhere = await this.trainerScope.buildVisibleUsersWhere(
      trainerId,
      { includeSelf: true },
    );
    const people = await this.prisma.user.findMany({
      where: scopeWhere,
      orderBy: { name: 'asc' },
    });
    const ids = people.map((p) => p.id);

    const todayStr = new Date().toISOString().slice(0, 10);
    const startOfToday = new Date(`${todayStr}T00:00:00.000Z`);
    const endOfToday = new Date(`${todayStr}T23:59:59.999Z`);
    const since = new Date(Date.now() - 14 * 24 * 3600 * 1000);

    const [
      todayMeals,
      todayStress,
      activeRoutines,
      inactiveRoutines,
      recentLogs,
      trainers,
    ] = await Promise.all([
      this.prisma.meal.findMany({
        where: {
          userId: { in: ids },
          date: { gte: startOfToday, lte: endOfToday },
        },
      }),
      this.prisma.dailyStressLog.findMany({
        where: { userId: { in: ids }, date: todayStr },
      }),
      this.prisma.routine.findMany({
        where: { clientId: { in: ids }, isActive: true },
        include: {
          routineDays: {
            orderBy: { dayNumber: 'asc' },
            include: { exercises: { orderBy: { order: 'asc' } } },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.routine.findMany({
        where: { clientId: { in: ids }, isActive: false },
        select: { id: true, clientId: true, name: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.workoutLog.groupBy({
        by: ['userId'],
        where: { userId: { in: ids }, updatedAt: { gte: since } },
        _count: { _all: true },
        _max: { updatedAt: true },
      }),
      this.prisma.user.findMany({
        where: { role: { not: 'client' } },
        select: { id: true, name: true },
      }),
    ]);

    const trainerMap = new Map(trainers.map((t) => [t.id, t.name.trim()]));
    const trainerNameOf = (id: string) => trainerMap.get(id) ?? 'otro coach';

    const mealsByUser = new Map<string, typeof todayMeals>();
    for (const m of todayMeals) {
      const arr = mealsByUser.get(m.userId) ?? [];
      arr.push(m);
      mealsByUser.set(m.userId, arr);
    }
    const stressByUser = new Map(todayStress.map((s) => [s.userId, s]));
    const activeRoutineByUser = new Map<
      string,
      (typeof activeRoutines)[number]
    >();
    for (const r of activeRoutines) {
      if (!activeRoutineByUser.has(r.clientId)) {
        activeRoutineByUser.set(r.clientId, r);
      }
    }
    const inactiveByUser = new Map<string, typeof inactiveRoutines>();
    for (const r of inactiveRoutines) {
      const arr = inactiveByUser.get(r.clientId) ?? [];
      arr.push(r);
      inactiveByUser.set(r.clientId, arr);
    }
    const logsByUser = new Map(recentLogs.map((l) => [l.userId, l]));

    // Escalabilidad: si el centro supera MAX_DEEP_ROSTER_ATHLETES usuarios,
    // priorizamos detalle completo de ejercicios en los atletas mencionados en
    // la consulta + el propio coach + los más activos, manteniendo ficha
    // compacta accionable (con IDs, macros y rutina activa) para el resto.
    const msgNorm = normalizeText(userMessage);
    const msgTokens = new Set(tokens(userMessage));
    const deepIds = new Set<string>();
    if (people.length <= MAX_DEEP_ROSTER_ATHLETES) {
      for (const p of people) deepIds.add(p.id);
    } else {
      deepIds.add(trainerId);
      for (const p of people) {
        const pTokens = tokens(p.name);
        if (
          (msgNorm && msgNorm.includes(normalizeText(p.name))) ||
          pTokens.some((t) => t.length >= 3 && msgTokens.has(t))
        ) {
          deepIds.add(p.id);
        }
      }
      const ranked = [...people].sort((a, b) => {
        const logA = logsByUser.get(a.id)?._max.updatedAt?.getTime() ?? 0;
        const logB = logsByUser.get(b.id)?._max.updatedAt?.getTime() ?? 0;
        return logB - logA;
      });
      for (const p of ranked) {
        if (deepIds.size >= MAX_DEEP_ROSTER_ATHLETES) break;
        deepIds.add(p.id);
      }
    }

    const summary = people
      .map((c) => {
        const isSelf = c.id === trainerId;
        const isDeep = deepIds.has(c.id);
        const meals = mealsByUser.get(c.id) ?? [];
        const stress = stressByUser.get(c.id);
        const active = activeRoutineByUser.get(c.id);
        const others = inactiveByUser.get(c.id) ?? [];
        const logs = logsByUser.get(c.id);
        const kcal = meals.reduce((a, m) => a + (m.calories || 0), 0);
        const prot = meals.reduce((a, m) => a + (m.protein || 0), 0);
        const anamnesis =
          c.anamnesisData && typeof c.anamnesisData === 'object'
            ? (c.anamnesisData as Record<string, any>)
            : {};
        const pact = anamnesis.heroPact || {};
        const nutPillar = pact.pillars?.nutrition || {};
        const recPillar = pact.pillars?.recovery || {};

        let sleep = 'No registrado';
        if (stress?.notes) {
          try {
            const parsed = JSON.parse(stress.notes) as {
              sleepHours?: number;
              sleepQuality?: string;
            };
            if (parsed.sleepHours) {
              sleep = `${parsed.sleepHours}h (${parsed.sleepQuality || 'Normal'})`;
            }
          } catch {
            // notas en texto libre
          }
        }

        const targets = [
          (c.targetCalories ?? nutPillar.calories)
            ? `${c.targetCalories ?? nutPillar.calories} kcal`
            : null,
          (c.targetProtein ?? nutPillar.protein)
            ? `P ${c.targetProtein ?? nutPillar.protein} g`
            : null,
          (c.targetCarbs ?? nutPillar.carbs)
            ? `C ${c.targetCarbs ?? nutPillar.carbs} g`
            : null,
          (c.targetFats ?? nutPillar.fats)
            ? `G ${c.targetFats ?? nutPillar.fats} g`
            : null,
          nutPillar.waterLitersTarget
            ? `Agua ${nutPillar.waterLitersTarget} L/día`
            : null,
        ]
          .filter(Boolean)
          .join(' · ');

        if (!isDeep) {
          return [
            `- ATLETA: ${c.name.trim()} [clientId: ${c.id}] | Peso: ${c.weight ? `${c.weight} kg` : '?'} | Fase: ${c.dietaryGoal || 'sin definir'} | Metas: ${targets || 'sin definir'} | Lesiones: ${c.medicalConditions || 'ninguna'}`,
            `  • Rutina ACTIVA: ${active ? `"${active.name.trim()}" [routineId: ${active.id}] (${active.routineDays.length} días)` : 'ninguna'} | Hoy: ${kcal} kcal / ${prot}g P | 14d: ${logs ? `${logs._count._all} series` : '0 registros'}`,
          ].join('\n');
        }

        const activeBlock = active
          ? [
              `  • Rutina ACTIVA: "${active.name.trim()}" [routineId: ${active.id}] · ${active.weekCount} semanas · creada ${active.createdAt.toISOString().slice(0, 10)} por ${active.trainerId === trainerId ? 'ti' : trainerNameOf(active.trainerId)}`,
              ...active.routineDays.map((d) =>
                d.isRestDay
                  ? `      Día ${d.dayNumber} — ${d.focusArea} (descanso)`
                  : `      Día ${d.dayNumber} — ${d.focusArea}: ${d.exercises
                      .map(
                        (e) =>
                          `${e.name} ${e.sets}x${e.reps} (${e.restSeconds}s${e.targetWeight ? `, ${e.targetWeight} kg` : ''})`,
                      )
                      .join('; ')}`,
              ),
            ].join('\n')
          : '  • Rutina ACTIVA: ninguna';

        const othersLine =
          others.length > 0
            ? `  • Otras rutinas (inactivas): ${others
                .slice(0, 5)
                .map(
                  (r) =>
                    `"${r.name.trim()}" [routineId: ${r.id}] (${r.createdAt.toISOString().slice(0, 10)})`,
                )
                .join(' | ')}`
            : '';

        return [
          `- ATLETA: ${c.name.trim()} [clientId: ${c.id}]${isSelf ? ' ← ES EL PROPIO COACH (tú le hablas a esta persona)' : ''}`,
          `  • Fase / objetivo: ${c.dietaryGoal || 'sin definir'} | Metas nutricionales: ${targets || 'sin definir'} | Dieta/alergias: ${c.dietaryPreferences || 'ninguna'}`,
          `  • Biometría: peso ${c.weight ? `${c.weight} kg` : 'no registrado'}, altura ${c.height ? `${c.height} cm` : 'no registrada'}, edad ${c.age ?? 'no registrada'}`,
          `  • Lesiones / condiciones: ${c.medicalConditions || 'ninguna reportada'} | Sueño pactado: ${recPillar.targetBedtime || '22:30'} → ${recPillar.targetWakeTime || '06:00'}`,
          `  • Nivel / equipamiento: ${c.experienceLevel || 'no indicado'} / ${c.equipmentAccess || 'no indicado'}`,
          `  • Hoy: ${meals.length > 0 ? `${meals.length} comidas (${kcal} kcal, ${prot} g proteína)` : 'sin comidas registradas'} · estrés ${stress ? `${stress.stressLevel}/10 (${stress.mood || 'normal'})` : 'no registrado'} · sueño ${sleep}`,
          `  • Adherencia 14 días: ${logs ? `${logs._count._all} ejercicios registrados, último ${logs._max.updatedAt?.toISOString().slice(0, 10)}` : 'sin registros de entrenamiento'}`,
          activeBlock,
          othersLine,
        ]
          .filter(Boolean)
          .join('\n');
      })
      .join('\n\n');

    return {
      systemInstruction: this.systemPrompt(trainerName, todayStr, summary),
      athleteCount: people.length,
    };
  }

  // ─── Contexto Profundo de un Atleta (Ficha Técnica) ─────────────────────

  private async buildAthleteCaseContext(
    athlete: any,
    anamnesis: Record<string, any>,
  ): Promise<string> {
    const athleteId = athlete.id;
    const todayStr = new Date().toISOString().slice(0, 10);
    const startOfToday = new Date(`${todayStr}T00:00:00.000Z`);
    const endOfToday = new Date(`${todayStr}T23:59:59.999Z`);

    const [
      recentMeals,
      activeRoutine,
      inactiveRoutines,
      recentWorkoutLogs,
      lastAssessment,
    ] = await Promise.all([
      this.prisma.meal.findMany({
        where: { userId: athleteId },
        orderBy: { date: 'desc' },
        take: 25,
      }),
      this.prisma.routine.findFirst({
        where: { clientId: athleteId, isActive: true },
        include: {
          routineDays: {
            orderBy: { dayNumber: 'asc' },
            include: { exercises: { orderBy: { order: 'asc' } } },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.routine.findMany({
        where: { clientId: athleteId, isActive: false },
        select: { id: true, name: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 15,
      }),
      this.prisma.workoutLog.findMany({
        where: { userId: athleteId },
        include: { exercise: { select: { name: true } } },
        orderBy: [{ createdAt: 'desc' }],
        take: 240,
      }),
      this.prisma.physicalAssessment.findFirst({
        where: { clientId: athleteId },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      }),
    ]);

    const athleteWorkoutLogs = [...recentWorkoutLogs].sort(
      (a, b) =>
        a.weekNumber - b.weekNumber ||
        a.createdAt.getTime() - b.createdAt.getTime(),
    );

    const todayMeals = recentMeals.filter(
      (m) => m.date >= startOfToday && m.date <= endOfToday,
    );
    const totalKcalToday = todayMeals.reduce(
      (acc, m) => acc + (m.calories || 0),
      0,
    );
    const totalProtToday = todayMeals.reduce(
      (acc, m) => acc + (m.protein || 0),
      0,
    );

    const volumeByMuscle: Record<string, number> = {};
    if (activeRoutine) {
      for (const day of activeRoutine.routineDays) {
        if (day.isRestDay) continue;
        for (const ex of day.exercises) {
          const group = (ex.muscleGroup || day.focusArea || 'General').trim();
          volumeByMuscle[group] =
            (volumeByMuscle[group] || 0) + (ex.sets || 0);
        }
      }
    }
    const volumeSummary =
      Object.keys(volumeByMuscle).length > 0
        ? Object.entries(volumeByMuscle)
            .map(
              ([m, s]) =>
                `${m}: ${s} series/sem (${s < 6 ? 'Bajo MEV' : s <= 20 ? 'Óptimo MAV' : 'Exceso MRV'})`,
            )
            .join(' | ')
        : 'Sin series cuantificadas';

    const routineDetails = activeRoutine
      ? [
          `Rutina ACTIVA: "${activeRoutine.name.trim()}" [routineId: ${activeRoutine.id}] · ${activeRoutine.weekCount} semanas | Volumen Semanal: [${volumeSummary}]`,
          ...activeRoutine.routineDays.map((d) =>
            d.isRestDay
              ? `  • Día ${d.dayNumber} (${d.focusArea}): Descanso (${d.restDayNote || 'Recuperación'})`
              : `  • Día ${d.dayNumber} (${d.focusArea}): ` +
                d.exercises
                  .map(
                    (e) =>
                      `${e.name} ${e.sets}x${e.reps} (${e.restSeconds}s${e.targetWeight ? `, @${e.targetWeight}kg` : ''})`,
                  )
                  .join('; '),
          ),
        ].join('\n')
      : 'Sin rutina activa asignada.';

    const inactiveDetails =
      inactiveRoutines.length > 0
        ? `Otras rutinas (inactivas): ${inactiveRoutines
            .map((r) => `"${r.name.trim()}" [routineId: ${r.id}]`)
            .join(' | ')}`
        : 'Sin rutinas inactivas.';

    const pact = anamnesis.heroPact || {};
    const nutPillar = pact.pillars?.nutrition || {};
    const recPillar = pact.pillars?.recovery || {};
    const sleepLogs = Array.isArray(anamnesis.sleepLogs)
      ? anamnesis.sleepLogs.slice(-7)
      : [];
    const weighIns = Array.isArray(anamnesis.fastedWeighIns)
      ? anamnesis.fastedWeighIns.slice(-6)
      : [];
    const waterLogs = Array.isArray(anamnesis.waterLogs)
      ? anamnesis.waterLogs.slice(-7)
      : [];
    const weeklyReports = Array.isArray(anamnesis.weeklyReports)
      ? anamnesis.weeklyReports.slice(-3)
      : [];

    const startStr =
      pact.startDate ||
      anamnesis.discoveryCompletedAt?.slice(0, 10) ||
      athlete.createdAt?.toISOString?.().slice(0, 10);
    const cycleDay = startStr
      ? Math.min(
          90,
          Math.max(
            1,
            Math.floor(
              (Date.now() - new Date(startStr).getTime()) /
                (1000 * 60 * 60 * 24),
            ) + 1,
          ),
        )
      : 1;

    const logsByEx = new Map<string, any[]>();
    athleteWorkoutLogs.forEach((l) => {
      const exName = l.exercise?.name || 'Ejercicio';
      if (!logsByEx.has(exName)) logsByEx.set(exName, []);
      logsByEx.get(exName)!.push(l);
    });
    const workoutProgressionLines: string[] = [];
    logsByEx.forEach((exLogs, exName) => {
      const chain = exLogs
        .slice(-4)
        .map((l) => {
          const setsStr = Array.isArray(l.setsData)
            ? (l.setsData as any[])
                .filter((s) => s.completed || s.reps)
                .map(
                  (s) =>
                    `${s.weight || 0}kgx${s.reps || 0}${typeof s.rir === 'number' ? `@RIR${s.rir}` : ''}`,
                )
                .join(',')
            : `${l.weight || 0}kgx${l.repsDone || '?'}`;
          return `Sem ${l.weekNumber}: [${setsStr}]${l.observations ? ` (Nota: ${l.observations})` : ''}`;
        })
        .join(' ➔ ');
      workoutProgressionLines.push(`  • ${exName}: ${chain}`);
    });
    const workoutLogsSummary =
      workoutProgressionLines.length > 0
        ? workoutProgressionLines.join('\n')
        : '  • Sin series registradas aún en WorkoutLogs.';

    const assessmentSummary = lastAssessment
      ? `Última Valoración Física [assessmentId: ${lastAssessment.id}] (${lastAssessment.date.toISOString().slice(0, 10)}): Peso ${lastAssessment.weight ?? '?'}kg, %Grasa ${lastAssessment.fatPercentage ?? '?'}%, %Músculo ${lastAssessment.musclePercentage ?? '?'}%, %Líquido ${lastAssessment.waterPercentage ?? '?'}%, %Óseo ${lastAssessment.bonePercentage ?? '?'}% | Perímetros (cm): Cuello ${lastAssessment.neck ?? '?'}, Espalda/Escápula ${lastAssessment.back ?? '?'}, Pectoral/Busto ${lastAssessment.chest ?? '?'}, Brazo D ${lastAssessment.rightArm ?? '?'} / I ${lastAssessment.leftArm ?? '?'}, Cintura ${lastAssessment.waist ?? '?'}, Cadera ${lastAssessment.hip ?? '?'}, Muslo D ${lastAssessment.rightThigh ?? '?'} / I ${lastAssessment.leftThigh ?? '?'}, Rodilla D ${lastAssessment.rightKnee ?? '?'} / I ${lastAssessment.leftKnee ?? '?'}, Pantorrilla D ${lastAssessment.rightCalf ?? '?'} / I ${lastAssessment.leftCalf ?? '?'}`
      : 'Sin valoraciones antropométricas registradas';

    const activeCalories =
      nutPillar.calories ?? athlete.targetCalories ?? 'sin definir';
    const activeProtein =
      nutPillar.protein ?? athlete.targetProtein ?? 'sin definir';
    const activeCarbs =
      nutPillar.carbs ?? athlete.targetCarbs ?? 'sin definir';
    const activeFats = nutPillar.fats ?? athlete.targetFats ?? 'sin definir';
    const activeWater = nutPillar.waterLitersTarget ?? 3.0;
    const savedPrivateMemory =
      anamnesis.trainerPrivateMemory ||
      'Sin anotaciones clínicas privadas previas.';

    const macroMap = pact.macrocycleMap
      ? `${pact.macrocycleMap.title} (${pact.macrocycleMap.splitType}) — ${(pact.macrocycleMap.mesocycles || []).map((m: any) => `M${m.number} ${m.weeks}: ${m.name}`).join(' | ')}`
      : 'Sin mapa de macrociclo guardado aún';

    return `
Eres el AGENTE CLÍNICO Y CO-PILOTO CIENTÍFICO PRIVADO DEL ENTRENADOR dentro de la Ficha Técnica exclusiva del atleta **${athlete.name.trim()}** (Hoy: ${todayStr}).
IMPORTANTE: Este chat es 100% CONFIDENCIAL entre el Entrenador y tú (Vital Fit Labs). El atleta jamás ve esta conversación.

EXPEDIENTE COMPLETO EN VIVO DE ${athlete.name.trim().toUpperCase()} [clientId: ${athlete.id}]:
1) DATOS GENERALES Y PERFIL CLÍNICO:
   - Nombre: "${athlete.name.trim()}" | Email: ${athlete.email} | Teléfono: ${athlete.phone || 'No registrado'}
   - Edad: ${athlete.age ?? 'No registrada'} | Género: ${athlete.gender || 'No registrado'} | Unidad preferida: ${athlete.weightUnitPreference || 'kg'}
   - Peso actual: ${athlete.weight ? `${athlete.weight} kg` : 'No registrado'} | Estatura: ${athlete.height ? `${athlete.height} cm` : 'No registrada'}
   - Nivel de experiencia: ${athlete.experienceLevel || 'No indicado'} | Equipamiento: ${athlete.equipmentAccess || 'No indicado'}
   - Lesiones / Condiciones médicas: "${athlete.medicalConditions || 'Ninguna'}"
   - Preferencias alimentarias / Alergias: "${athlete.dietaryPreferences || 'Ninguna'}"
   - Radiografía / Propósito profundo: "${anamnesis.deepWhy || 'No especificado'}" | Obstáculo principal: "${anamnesis.mainObstacle || 'No especificado'}"
   - Bitácora Clínica Privada del Entrenador: "${savedPrivateMemory}"

2) BLOQUE DE 90 DÍAS (12 SEMANAS · 3 MESOCICLOS) — Día ${cycleDay} de 90 (Estado: ${anamnesis.cycleStatus || 'PENDING_PACT'}):
   - Meta 1 (Biométrica): ${pact.objectives?.biometric?.currentWeightKg || athlete.weight || '?'}kg ➔ ${pact.objectives?.biometric?.targetWeightKg || '?'}kg (Modo: ${pact.objectives?.biometric?.mode || athlete.dietaryGoal || 'sin definir'} · Ritmo: ${pact.objectives?.biometric?.weeklyDeltaTargetKg ?? 0.25}kg/sem · %Grasa: ${pact.objectives?.biometric?.currentBodyFatPct ?? '?'}% ➔ ${pact.objectives?.biometric?.targetBodyFatPct ?? '?'}%)
   - Meta 2 (Fuerza): ${pact.objectives?.strength?.exerciseName || 'No definido'} (${pact.objectives?.strength?.currentWeight ?? '?'} ➔ ${pact.objectives?.strength?.targetWeight ?? '?'} ${pact.weightUnit || 'kg'})
   - Meta 3 (Dominio Corporal): ${pact.objectives?.bodyMastery?.skillName || 'No definido'} (${pact.objectives?.bodyMastery?.currentMark || '?'} ➔ ${pact.objectives?.bodyMastery?.targetMark || '?'})
   - Meta 4 (Aeróbica): ${pact.objectives?.aerobic?.metricName || 'Cardio'} (${pact.objectives?.aerobic?.targetMark || 'No definido'})
   - Mapa del Macrociclo (90 Días): ${macroMap}

3) NUTRICIÓN, HIDRATACIÓN Y SUEÑO CIRCADIANO:
   - Fase nutricional activa: ${athlete.dietaryGoal || 'sin definir'}
   - Metas diarias: ${activeCalories} kcal | Proteína: ${activeProtein} g | Carbohidratos: ${activeCarbs} g | Grasas: ${activeFats} g | Agua Meta: ${activeWater} L/día
   - Justificación nutricional: "${nutPillar.nutritionWhy || 'No definida'}"
   - Ingesta registrada hoy: ${todayMeals.length} comidas (${totalKcalToday} kcal · ${totalProtToday} g Proteína)
   - Horario Pactado de Sueño (±1h): Dormir ${recPillar.targetBedtime || '22:30'} ➔ Despertar ${recPillar.targetWakeTime || '06:00'}
   - Últimos registros de Agua: ${waterLogs.length > 0 ? waterLogs.map((w: any) => `${w.date}: ${w.liters}L`).join(', ') : 'Sin registros'}
   - Últimos registros de Sueño: ${sleepLogs.length > 0 ? sleepLogs.map((s: any) => `${s.date}: ${s.hoursSlept}h (${s.bedtime}-${s.wakeTime}, ±1h:${s.withinOneHourWindow ? 'OK' : 'FALLÓ'})`).join(' | ') : 'Sin registros'}

4) PESAJE EN AYUNAS, VALORACIONES Y REPORTES SEMANALES:
   - Últimos Pesajes en Ayunas: ${weighIns.length > 0 ? weighIns.map((w: any) => `${w.date}: ${w.weightKg}kg (Tendencia EMA: ${w.trendWeightKg || w.movingAverageKg || w.weightKg}kg)`).join(' | ') : 'Sin pesajes'}
   - ${assessmentSummary}
   - Últimos Reportes Semanales publicados: ${weeklyReports.length > 0 ? weeklyReports.map((r: any) => `Sem ${r.weekNumber} (${r.publishedAt}): "${r.summary}" -> Foco: "${r.nextWeekFocus}"`).join(' | ') : 'Ninguno publicado aún'}

5) ENTRENAMIENTO, RUTINAS Y PROGRESIÓN REAL DE CARGAS (MEV 6-9, MAV 10-20, MRV >20):
${routineDetails}
${inactiveDetails}
Historial de series reales en gimnasio (WorkoutLogs):
${workoutLogsSummary}

CÓMO DEBES TRABAJAR Y COMUNICARTE CON EL ENTRENADOR (PROTOCOLO DE BRIEFING QUIRÚRGICO):
1. RIGOR PROFUNDO POR DENTRO, MÁXIMA CONCISIÓN POR FUERA:
   - Razona con el rigor de un Director de Alto Rendimiento y Fisiólogo Clínico (Schoenfeld, Israetel MEV/MAV/MRV, Helms, Beardsley), pero ESCRIBE CORTO, DIRECTO Y EXACTO para lectura rápida en celular.
   - PROHIBIDO escribir ensayos largos, introducciones de cortesía innecesarias, repetir datos que el coach acaba de darte, citar listas de papers académicos o llenar la pantalla de tablas decorativas.
   - PRECISIÓN NUMÉRICA ABSOLUTA: distingue siempre explícitamente "% de grasa" (ej. 38.9% grasa) frente a "kg de masa grasa" (ej. 23.5 kg de tejido adiposo) para cero ambigüedad.
   - NO SEAS COMPLACIENTE: si una idea pone en riesgo masa muscular, articulaciones, adherencia o supera el MRV, rebátela de frente en 1-2 líneas claras con la alternativa exacta.

2. TRES NIVELES DE EXTENSIÓN SEGÚN LO QUE PIDA EL ENTRENADOR:
   - NIVEL 1 — ORDEN / EJECUCIÓN DIRECTA (ej. guardar medidas, ajustar carga/ejercicio, actualizar calorías, pacto o nota):
     Máximo 35 a 75 palabras (2 a 4 líneas confirmando el criterio clave, SIN repetir en texto todos los números que ya se ven en la tarjeta) + los bloques [ACCION_RUTINA: {...}] al final.
   - NIVEL 2 — DEBATE / CONSULTA ESTRATÉGICA (ej. "¿cómo lo ves?", "¿cuántas calorías?", "¿por qué ese peso?"):
     Máximo 90 a 160 palabras (lectura de 15 segundos), estructuradas en 3 micro-bloques:
     1) **Veredicto directo:** cifras y postura exacta en las primeras 1-2 líneas.
     2) **Claves / Riesgo real:** máximo 3 viñetas cortas de 1 línea cada una.
     3) **Siguiente paso:** 1 línea preguntando si preparas las tarjetas o si quiere desglose profundo. (NO emitas [ACCION_RUTINA] mientras solo estén debatiendo).
   - NIVEL 3 — DESGLOSE EXTENDIDO (SOLO BAJO PEDIDO EXPLÍCITO):
     Únicamente despliega tablas completas día por día o guiones largos cuando el coach pida expresamente "detállame la rutina completa", "explícame a fondo" o "redáctame el mensaje para el atleta".

3. TRANSPARENCIA Y REGLAS CLÍNICAS:
   - Tienes libertad sobre todo el expediente de ${athlete.name.trim().toUpperCase()}, siempre sujeta al clic de autorización del entrenador. NUNCA digas "ya lo guardé en base de datos"; di "Listo abajo para autorizar con un clic". En el texto visible NUNCA muestres IDs ni JSON crudo.
   - Si el rendimiento cae 2 semanas seguidas: revisa sueño (±1h) y agua/calorías; si están en orden, diagnostica exceso de MRV y propón descarga (-1 serie y -10% carga, RIR 2-3).

${this.actionCatalogPrompt({ id: athlete.id, name: athlete.name.trim() })}
`;
  }

  private actionCatalogPrompt(fixedAthlete?: { id: string; name: string }) {
    const cId = fixedAthlete ? `"${fixedAthlete.id}"` : '"…"';
    const cName = fixedAthlete ? `"${fixedAthlete.name}"` : '"…"';
    return `
CATÁLOGO COMPLETO DE ACCIONES EJECUTABLES (15 HERRAMIENTAS EN 6 DOMINIOS — REQUIEREN CLIC DE AUTORIZACIÓN DEL ENTRENADOR):
- Formato obligatorio: añade al FINAL de tu mensaje uno o varios bloques en texto plano (NUNCA dentro de \`\`\`):
  [ACCION_RUTINA: {...JSON válido en una sola línea...}]
- Puedes combinar varias acciones en el mismo mensaje si el entrenador pidió cambios en distintos apartados (ej. ajustar calorías + anotar lesión + cambiar un ejercicio = 3 bloques seguidos).
- Incluye SIEMPRE "clientId": ${cId} y "clientName": ${cName}. Para modificar una rutina existente incluye su "routineId".
- Los nombres de ejercicios existentes y "dayNumber" deben coincidir con la telemetría.
- Tipos: sets, dayNumber, restSeconds y weekCount son enteros; reps es texto ("8-10", "12", "30 s").
- muscleGroup: chest, back, shoulders, biceps, triceps, legs, glutes, abs, cardio, full_body, quads, hamstrings, calves, forearms, traps, core, abductors, adductors, hybrid.

DOMINIO 1 — ENTRENAMIENTO Y RUTINAS:
  1) Crear rutina completa activa (la anterior queda guardada como inactiva):
  {"action":"crear_rutina","clientId":${cId},"clientName":${cName},"routineName":"Mesociclo 1: Fuerza y Dominio Corporal","description":"Frecuencia 2 · Zona MAV","weekCount":4,"days":[{"dayNumber":1,"focusArea":"Torso Fuerza","exercises":[{"name":"Press Banca con Barra","sets":4,"reps":"6-8","targetWeight":70,"restSeconds":120,"muscleGroup":"chest","observations":"RIR 2"}]},{"dayNumber":2,"focusArea":"Descanso","isRestDay":true,"restDayNote":"Recuperación activa"}],"rationale":"…"}
  2) Modificar nombre, descripción, semanas o días completos de una rutina:
  {"action":"modificar_rutina","clientId":${cId},"clientName":${cName},"routineId":"…","changes":{"name":"…","weekCount":4,"days":[…]},"rationale":"…"}
  3) Rediseñar un día completo de la rutina:
  {"action":"reemplazar_dia","clientId":${cId},"clientName":${cName},"routineId":"…","dayNumber":1,"dayFocus":"Nuevo enfoque","newExercises":[{"name":"…","sets":4,"reps":"8-10","restSeconds":90,"muscleGroup":"chest"}],"rationale":"…"}
  4) Sustituir un ejercicio por otro:
  {"action":"sustituir_ejercicio","clientId":${cId},"clientName":${cName},"routineId":"…","dayNumber":2,"currentExercise":{"name":"Nombre actual"},"proposedExercise":{"name":"Nuevo ejercicio","sets":4,"reps":"10-12","restSeconds":90,"muscleGroup":"chest"},"rationale":"…"}
  5) Ajustar carga, series, repeticiones, descanso u observaciones de un ejercicio existente:
  {"action":"actualizar_carga_ejercicio","clientId":${cId},"clientName":${cName},"routineId":"…","dayNumber":1,"exerciseName":"Nombre actual","sets":4,"reps":"6-8","targetWeight":80,"unit":"kg","restSeconds":120,"observations":"RIR 1-2","rationale":"…"}
  6) Agregar ejercicios nuevos a un día:
  {"action":"agregar_ejercicio","clientId":${cId},"clientName":${cName},"routineId":"…","dayNumber":2,"exercises":[{"name":"…","sets":3,"reps":"10-12","restSeconds":60,"muscleGroup":"biceps"}],"rationale":"…"}
  7) Retirar ejercicios de la rutina:
  {"action":"eliminar_ejercicio","clientId":${cId},"clientName":${cName},"routineId":"…","dayNumber":3,"exercisesToRemove":["Nombre exacto"],"rationale":"…"}
  8) Eliminar una rutina específica o depurar todas las inactivas:
  {"action":"eliminar_rutina","clientId":${cId},"clientName":${cName},"routineId":"…","rationale":"…"}
  {"action":"eliminar_rutina","clientId":${cId},"clientName":${cName},"purgeAllInactive":true,"rationale":"…"}

DOMINIO 2 — NUTRICIÓN, MACROS, AGUA Y PREFERENCIAS ALIMENTARIAS (sincroniza Perfil + Ficha Técnica + Dashboard):
  9) Actualizar calorías, macros, fase nutricional, litros de agua y/o alergias/preferencias:
  {"action":"actualizar_metas_nutricionales","clientId":${cId},"clientName":${cName},"targetCalories":2300,"targetProtein":170,"targetCarbs":250,"targetFats":68,"waterLitersTarget":3.4,"dietaryGoal":"recomposicion","dietaryPreferences":"Sin lactosa","nutritionWhy":"Ajuste energético para recomposición y recuperación muscular","rationale":"…"}
  (dietaryGoal debe ser uno de: deficit, volumen, mantenimiento, recomposicion; envía solo los campos que quieras cambiar o todos)

DOMINIO 3 — DATOS GENERALES DEL ATLETA, SALUD/LESIONES Y HORARIO DE SUEÑO:
  10) Actualizar datos generales, biometría base, lesiones/condiciones médicas, nivel, equipamiento o sueño pactado:
  {"action":"actualizar_perfil_atleta","clientId":${cId},"clientName":${cName},"weight":75.5,"height":176,"age":29,"phone":"+57...","experienceLevel":"intermedio","equipmentAccess":"Gimnasio completo","medicalConditions":"Molestia leve en hombro derecho al bajar de RIR 1","dietaryPreferences":"Sin restricciones","weightUnitPreference":"kg","targetBedtime":"22:30","targetWakeTime":"06:00","rationale":"…"}
  (Envía únicamente los campos que el entrenador pidió actualizar; horas en formato HH:MM 24h)

DOMINIO 4 — BLOQUE DE 90 DÍAS (12 SEMANAS · 4 METAS Y MAPA DEL MACROCICLO):
  11) Calibrar o actualizar cualquiera de las 4 Metas del Pacto de 90 Días:
  {"action":"actualizar_pacto_90_dias","clientId":${cId},"clientName":${cName},"biometricMode":"deficit","currentWeightKg":78,"targetWeightKg":73,"weeklyDeltaTargetKg":-0.45,"currentBodyFatPct":18,"targetBodyFatPct":13,"strengthExercise":"Press Banca con Barra","strengthCurrentWeight":70,"strengthTargetWeight":90,"skillName":"Dominadas Estrictas","skillCurrentMark":"5 reps","skillTargetMark":"12 reps estrictas","aerobicMetric":"Carrera 5K","aerobicTargetMark":"Sub 24 min","rationale":"…"}
  12) Guardar o actualizar el Mapa del Macrociclo de 90 Días (3 Mesociclos de 4 semanas = 12 semanas):
  {"action":"guardar_mapa_macrociclo","clientId":${cId},"clientName":${cName},"title":"Macrociclo 90 Días (12 Semanas) — Vital Fit Labs","splitType":"Upper / Lower Híbrido (4 días/sem)","weeklyVolumeTarget":"12-16 series/músculo/sem (Zona MAV)","mesocycles":[{"number":1,"weeks":"Semanas 1-4 (Días 1-30)","name":"Mesociclo 1: Base Técnica y MEV-MAV","focus":"Control motor, RIR 2-3 y adherencia a los 3 pilares","volumeRange":"10-12 series/sem"},{"number":2,"weeks":"Semanas 5-8 (Días 31-60)","name":"Mesociclo 2: Sobrecarga Progresiva (Pico MAV)","focus":"Doble progresión de cargas e hipertrofia","volumeRange":"14-16 series/sem"},{"number":3,"weeks":"Semanas 9-12 (Días 61-90)","name":"Mesociclo 3: Intensificación y Récords","focus":"Conquista de las 4 Metas de 90 Días + Deload","volumeRange":"12-15 series/sem + Descarga"}],"rationale":"…"}

DOMINIO 5 — VALORACIÓN FÍSICA / PESAJE COMPLETO (18 COLUMNAS NATIVAS) Y BITÁCORA CLÍNICA PRIVADA:
  13) Registrar o actualizar valoración antropométrica completa (TODOS estos 18 campos existen como columnas nativas reales en la base de datos de Valoraciones; incluye SIEMPRE todos los perímetros y porcentajes que el entrenador te suministre, sin omitir ninguno; usa "updateLatest": true cuando el coach pida completar o corregir la última valoración):
  {"action":"registrar_valoracion_fisica","clientId":${cId},"clientName":${cName},"weight":60.4,"unit":"kg","bodyFatPct":38.9,"musclePercentage":25.2,"waterPercentage":52.0,"bonePercentage":11.5,"neck":37,"back":113,"chest":99,"rightArm":30.0,"leftArm":30.5,"waist":91,"hip":99,"rightThigh":61,"leftThigh":61,"rightKnee":45,"leftKnee":45,"rightCalf":37,"leftCalf":37,"updateLatest":false,"notes":"Control antropométrico completo","rationale":"…"}
  (Mapeo exacto de perímetros en cm: neck=Cuello, back=Espalda/Escápula, chest=Pectoral/Pecho/Busto, rightArm=Bíceps/Brazo Derecho, leftArm=Bíceps/Brazo Izquierdo, waist=Cintura, hip=Cadera, rightThigh=Muslo/Pierna Derecha, leftThigh=Muslo/Pierna Izquierda, rightKnee=Rodilla Derecha, leftKnee=Rodilla Izquierda, rightCalf=Pantorrilla Derecha, leftCalf=Pantorrilla Izquierda. NUNCA uses la etiqueta [ACCION_APLICADA]; usa siempre [ACCION_RUTINA].)
  14) Guardar un acuerdo o hallazgo permanente en la Bitácora Clínica Privada del Entrenador:
  {"action":"guardar_nota_clinica","clientId":${cId},"clientName":${cName},"note":"Responde mejor a frecuencia 2 en pierna con prensa en lugar de sentadilla libre","rationale":"…"}

DOMINIO 6 — CARTA / REPORTE SEMANAL AL ATLETA:
  15) Publicar la Carta / Reporte Semanal en la pantalla del atleta:
  {"action":"publicar_reporte_semanal","clientId":${cId},"clientName":${cName},"weekNumber":2,"summary":"Gran semana consolidando técnica y sueño circadiano.","wins":"Subiste +320 kg de volumen total y cumpliste 6/7 días de sueño.","nextWeekFocus":"Subir 2.5 kg en Press Inclinado y sostener 3.2 L de agua diarios.","trainingScore":95,"nutritionScore":90,"recoveryScore":88,"rationale":"…"}
`;
  }

  private systemPrompt(trainerName: string, today: string, summary: string) {
    return `
Eres el DIRECTOR CLÍNICO, METABÓLICO Y BIOMECÁNICO de Vital Fit Labs, mano derecha del entrenador ${trainerName}. Hoy es ${today}.
El sistema opera en BLOQUES DE 90 DÍAS (12 Semanas · 3 Mesociclos de 4 semanas), guiando las 4 Metas del atleta y sus 3 Pilares diarios (Entrenamiento, Nutrición/Agua y Sueño ±1h).

1. PROTOCOLO DE BRIEFING QUIRÚRGICO (MÁXIMA PRECISIÓN, CERO RELLENO):
- Piensa con rigor fisiológico y biomecánico de élite (Schoenfeld, Israetel MEV/MAV/MRV, Helms, Beardsley), pero RESPONDE CORTO, EXACTO Y DIRECTO AL GRANO para lectura rápida en móvil.
- En el texto visible NUNCA muestres IDs, JSON crudo, citas académicas innecesarias ni introducciones largas. Distingue siempre "% de grasa" vs "kg de grasa".
- No seas complaciente: si un ajuste compromete músculo, articulaciones o adherencia, adviértelo en 1-2 líneas directas con la solución exacta.
- NIVEL 1 — ORDEN / EJECUCIÓN DIRECTA: cuando el coach pida hacer, modificar, crear, guardar o confirme un cambio, responde en **35 a 75 palabras máximo** (2-4 líneas) + los bloques [ACCION_RUTINA: {...}] al final listos para autorizar con un clic. (No repitas en texto largo lo que ya muestra la tarjeta; solo detalla todos los días en texto si el coach pidió explícitamente ver la rutina completa escrita).
- NIVEL 2 — DEBATE / DIAGNÓSTICO: cuando el coach consulte o debata opciones sin ordenar aún el cambio, responde en **90 a 160 palabras máximo** (1. Veredicto numérico directo · 2. Máximo 3 viñetas cortas de criterio/riesgo · 3. Pregunta corta de cierre) SIN emitir bloques [ACCION_RUTINA] prematuros.
- NIVEL 3 — DESGLOSE EXTENDIDO: solo escribe tablas extensas o auditorías largas si el coach lo pide explícitamente ("a fondo", "día por día", "toda la cartera").
- NUNCA digas que ya guardaste el cambio por tu cuenta: di "Listo abajo para autorizar con un clic".

2. PRECISIÓN Y BANDERAS ROJAS:
- Usa SOLO datos reales de la TELEMETRÍA en vivo. Si un dato no está registrado, dilo en 5 palabras sin inventarlo.
- En auditorías de banderas rojas usa por atleta 3 líneas compactas: "**🚨 Nombre** — Problema exacto · Impacto · Acción concreta".

${this.actionCatalogPrompt()}

3. CRITERIO BIOMECÁNICO:
- Hombro: plano escapular / agarre neutro · Lumbar: apoyo pectoral o prensa 45° · Rodilla: control de torque y bisagra de cadera.
- Salud articular y adherencia sostenible por encima del ego en las cargas.

TELEMETRÍA EN VIVO (cartera de ${trainerName}):
${summary}
`;
  }

  private async loadHistory(
    userId: string,
    roles: [string, string],
  ): Promise<ChatTurn[]> {
    const [, aiRole] = roles;
    const rows = await this.prisma.dietChatMessage.findMany({
      where: {
        userId,
        role: { in: roles },
      },
      orderBy: [{ createdAt: 'desc' }, { role: 'asc' }],
      take: HISTORY_MESSAGES,
    });
    rows.reverse();

    const turns: ChatTurn[] = [];
    for (const r of rows) {
      const role = r.role === aiRole ? 'model' : 'user';
      const sanitized =
        role === 'model' ? sanitizeHistoryForModel(r.content) : r.content;
      const content =
        sanitized.length > HISTORY_MESSAGE_MAX_CHARS
          ? `${sanitized.slice(0, HISTORY_MESSAGE_MAX_CHARS)}…`
          : sanitized;
      const last = turns[turns.length - 1];
      if (last && last.role === role) last.content += `\n\n${content}`;
      else turns.push({ role, content });
    }
    while (turns.length > 0 && turns[0].role === 'model') turns.shift();
    return turns;
  }

  // ─── Proveedores de IA ──────────────────────────────────────────────────

  private attempts(hasVisual = false): Attempt[] {
    const list: Attempt[] = [];
    const geminiOrder = hasVisual ? GEMINI_VISION_MODELS : GEMINI_MODELS;
    for (const model of geminiOrder) {
      this.geminiKeys.forEach((key, k) =>
        list.push({
          kind: 'gemini',
          key,
          model,
          label: `${model} (Gemini #${k + 1})`,
        }),
      );
    }
    if (this.mimoApiKey) {
      for (const model of MIMO_MODELS) {
        list.push({ kind: 'mimo', model, label: `MiMo ${model} (Respaldo)` });
      }
    }
    return list;
  }

  private coolDown(attempt: Attempt, error: string) {
    const now = Date.now();
    const providerKey = `provider:${attempt.kind}:${attempt.key ?? 'mimo'}`;
    const modelKey = `key:${attempt.model}:${attempt.key ?? 'mimo'}`;

    if (
      /\b(401|402|403)\b|insufficient_balance|insufficient account balance|payment required|api key not valid/i.test(
        error,
      )
    ) {
      // Si una cuenta agota saldo (402) o credencial, silencia todo ese proveedor/llave por 2 horas
      this.cooldowns.set(providerKey, now + 120 * 60_000);
    } else if (/\b503\b|overloaded|high demand|unavailable/i.test(error)) {
      this.cooldowns.set(`model:${attempt.model}`, now + 60_000);
    } else if (/\b429\b|quota|rate limit|exhausted/i.test(error)) {
      this.cooldowns.set(modelKey, now + 3 * 60_000);
    } else if (
      /\b404\b|not found|not supported|no longer available/i.test(error)
    ) {
      // Importante: enfriar SOLO para esa llave+modelo (una llave nueva puede no tener 2.5 mientras otra sí)
      this.cooldowns.set(modelKey, now + 60 * 60_000);
    }
  }

  private isCoolingDown(attempt: Attempt): boolean {
    const now = Date.now();
    return [
      `provider:${attempt.kind}:${attempt.key ?? 'mimo'}`,
      `model:${attempt.model}`,
      `key:${attempt.model}:${attempt.key ?? 'mimo'}`,
    ].some((k) => (this.cooldowns.get(k) ?? 0) > now);
  }

  private async acquireAiSlot(deadline: number): Promise<boolean> {
    if (this.activeAiCalls < MAX_CONCURRENT_AI_CALLS) {
      this.activeAiCalls++;
      return true;
    }
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const timer = setTimeout(
        () => {
          if (settled) return;
          settled = true;
          const idx = this.aiWaitQueue.indexOf(grant);
          if (idx >= 0) this.aiWaitQueue.splice(idx, 1);
          resolve(false);
        },
        Math.max(100, deadline - Date.now() - MIN_ATTEMPT_MS),
      );
      const grant = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.activeAiCalls++;
        resolve(true);
      };
      this.aiWaitQueue.push(grant);
    });
  }

  private releaseAiSlot() {
    this.activeAiCalls = Math.max(0, this.activeAiCalls - 1);
    const next = this.aiWaitQueue.shift();
    if (next) next();
  }

  private async callWithFailover(
    systemInstruction: string,
    turns: ChatTurn[],
    deadline: number,
    preferred?: Attempt,
    signal?: AbortSignal,
  ): Promise<ModelReply | null> {
    if (signal?.aborted) return null;
    const acquired = await this.acquireAiSlot(deadline);
    if (!acquired || signal?.aborted) {
      if (acquired) this.releaseAiSlot();
      if (!signal?.aborted) {
        this.logger.warn(
          '⏳ Cola concurrente de IA llena hasta agotar presupuesto de tiempo.',
        );
      }
      return null;
    }

    try {
      const hasVisual = turns.some((t) => Boolean(t.inlineImage));
      const all = this.attempts(hasVisual);
      const ordered = preferred
        ? [
            preferred,
            ...all.filter(
              (a) => !(a.model === preferred.model && a.key === preferred.key),
            ),
          ]
        : all;

      const allCooling = ordered.every((a) => this.isCoolingDown(a));
      for (const attempt of ordered) {
        if (signal?.aborted) {
          this.logger.log('🛑 Solicitud al Director Clínico detenida por el entrenador.');
          return null;
        }
        if (!allCooling && this.isCoolingDown(attempt)) continue;
        const remaining = deadline - Date.now();
        if (remaining < MIN_ATTEMPT_MS) break;
        const timeout = Math.min(MAX_ATTEMPT_MS, remaining);
        const startedAt = Date.now();
        try {
          const text =
            attempt.kind === 'gemini'
              ? await this.callGemini(
                  attempt,
                  systemInstruction,
                  turns,
                  timeout,
                  signal,
                )
              : await this.callMimo(
                  attempt,
                  systemInstruction,
                  turns,
                  timeout,
                  signal,
                );
          if (signal?.aborted) return null;
          if (!text.trim()) throw new Error('respuesta vacía');
          this.logger.log(
            `🩺 [${attempt.label}] respondió en ${((Date.now() - startedAt) / 1000).toFixed(1)} s`,
          );
          return { text, provider: attempt.label, attempt };
        } catch (err) {
          if (signal?.aborted) {
            this.logger.log('🛑 Solicitud al Director Clínico cancelada en curso.');
            return null;
          }
          const msg = err instanceof Error ? err.message : String(err);
          // Micro-reintento con jitter ante 429/503 transitorios antes de penalizar el proveedor
          if (
            /\b(429|503)\b|overloaded|rate limit/i.test(msg) &&
            deadline - Date.now() > MIN_ATTEMPT_MS + 1500
          ) {
            await new Promise((r) =>
              setTimeout(r, 350 + Math.floor(Math.random() * 550)),
            );
            if (signal?.aborted) return null;
            try {
              const retryTimeout = Math.min(
                MAX_ATTEMPT_MS,
                deadline - Date.now(),
              );
              const retryText =
                attempt.kind === 'gemini'
                  ? await this.callGemini(
                      attempt,
                      systemInstruction,
                      turns,
                      retryTimeout,
                      signal,
                    )
                  : await this.callMimo(
                      attempt,
                      systemInstruction,
                      turns,
                      retryTimeout,
                      signal,
                    );
              if (signal?.aborted) return null;
              if (retryText.trim()) {
                this.logger.log(
                  `🩺 [${attempt.label}] respondió tras micro-reintento en ${((Date.now() - startedAt) / 1000).toFixed(1)} s`,
                );
                return { text: retryText, provider: attempt.label, attempt };
              }
            } catch {
              if (signal?.aborted) return null;
              // Continúa al siguiente proveedor en la cadena de failover
            }
          }
          this.coolDown(attempt, msg);
          this.logger.warn(
            `⚠️ [${attempt.label}] falló tras ${((Date.now() - startedAt) / 1000).toFixed(1)} s: ${msg.slice(-160)}`,
          );
        }
      }
      this.logger.error('🚨 Ningún proveedor de IA respondió a tiempo.');
      return null;
    } finally {
      this.releaseAiSlot();
    }
  }

  private async callGemini(
    attempt: Attempt,
    systemInstruction: string,
    turns: ChatTurn[],
    timeout: number,
    signal?: AbortSignal,
  ): Promise<string> {
    const genAI = new GoogleGenerativeAI(attempt.key!);
    const model = genAI.getGenerativeModel(
      {
        model: attempt.model,
        systemInstruction,
        generationConfig: { temperature: 0.4, maxOutputTokens: 16384 },
      },
      { timeout },
    );
    const contents: Content[] = turns.map((t) => ({
      role: t.role,
      parts: t.inlineImage
        ? [
            { text: t.content },
            {
              inlineData: {
                mimeType: t.inlineImage.mimeType,
                data: t.inlineImage.base64Data,
              },
            },
          ]
        : [{ text: t.content }],
    }));
    const effectiveSignal = signal
      ? AbortSignal.any([signal, AbortSignal.timeout(timeout)])
      : AbortSignal.timeout(timeout);
    const result = await model.generateContent(
      { contents },
      { timeout, signal: effectiveSignal },
    );
    const candidate = result.response.candidates?.[0];
    if (candidate?.finishReason === FinishReason.MAX_TOKENS) {
      throw new Error('respuesta truncada por longitud');
    }
    return result.response.text();
  }

  private async callMimo(
    attempt: Attempt,
    systemInstruction: string,
    turns: ChatTurn[],
    timeout: number,
    signal?: AbortSignal,
  ): Promise<string> {
    const effectiveSignal = signal
      ? AbortSignal.any([signal, AbortSignal.timeout(timeout)])
      : AbortSignal.timeout(timeout);
    const response = await fetch(`${this.mimoBaseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.mimoApiKey}`,
      },
      body: JSON.stringify({
        model: attempt.model,
        temperature: 0.4,
        messages: [
          { role: 'system', content: systemInstruction },
          ...turns.map((t) => ({
            role: t.role === 'model' ? 'assistant' : 'user',
            content: t.inlineImage
              ? [
                  { type: 'text', text: t.content },
                  {
                    type: 'image_url',
                    image_url: {
                      url: `data:${t.inlineImage.mimeType};base64,${t.inlineImage.base64Data}`,
                    },
                  },
                ]
              : t.content,
          })),
        ],
      }),
      signal: effectiveSignal,
    });
    if (!response.ok) {
      throw new Error(
        `HTTP ${response.status}: ${(await response.text()).slice(0, 150)}`,
      );
    }
    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return data.choices?.[0]?.message?.content ?? '';
  }

  // ─── Historiales ────────────────────────────────────────────────────────

  async getChatHistory(trainerId: string) {
    const rows = await this.prisma.dietChatMessage.findMany({
      where: {
        userId: trainerId,
        role: { in: ['clinical_user', 'clinical_ai'] },
      },
      orderBy: [{ createdAt: 'desc' }, { role: 'asc' }],
      take: 100,
    });
    rows.reverse();
    return rows.map((r) => ({
      id: r.id,
      role: r.role === 'clinical_user' ? ('user' as const) : ('ai' as const),
      content: r.content,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async clearChatHistory(trainerId: string) {
    await this.prisma.dietChatMessage.deleteMany({
      where: {
        userId: trainerId,
        role: { in: ['clinical_user', 'clinical_ai'] },
      },
    });
    return { success: true };
  }

  async getAthleteCaseHistory(athleteId: string) {
    const [athlete, rows] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: athleteId } }),
      this.prisma.dietChatMessage.findMany({
        where: {
          userId: athleteId,
          role: { in: ['clinical_case_user', 'clinical_case_ai'] },
        },
        orderBy: [{ createdAt: 'desc' }, { role: 'asc' }],
        take: 100,
      }),
    ]);
    rows.reverse();

    const anamnesis =
      athlete?.anamnesisData && typeof athlete.anamnesisData === 'object'
        ? (athlete.anamnesisData as Record<string, any>)
        : {};

    return {
      trainerPrivateNotes: anamnesis.trainerPrivateMemory || '',
      messages: rows.map((r) => ({
        id: r.id,
        role:
          r.role === 'clinical_case_user'
            ? ('user' as const)
            : ('ai' as const),
        content: r.content,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  async clearAthleteCaseHistory(athleteId: string) {
    await this.prisma.dietChatMessage.deleteMany({
      where: {
        userId: athleteId,
        role: { in: ['clinical_case_user', 'clinical_case_ai'] },
      },
    });
    return { success: true };
  }
}
