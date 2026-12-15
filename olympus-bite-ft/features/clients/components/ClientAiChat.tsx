import { useState, useEffect, useRef } from "react";
import { Button } from "@/shared/components/ui/Button";
import { useAuth } from "@/features/auth/hooks/useAuth";
import {
  clinicalAgentService,
  parseRoutineActions,
  type ExecuteActionResult,
} from "@/features/clinical-agent/services/clinical-agent.service";
import {
  optimizeClinicalFiles,
  type OptimizedClinicalMedia,
} from "@/features/clinical-agent/utils/clinical-media-optimizer";
import { ClinicalRoutineProposalCard } from "@/features/clinical-agent/components/ClinicalRoutineProposalCard";
import type { User } from "@/shared/types/common.types";
import ReactMarkdown from "react-markdown";
import {
  Trash2,
  Send,
  Sparkles,
  UserCircle,
  Lock,
  FileText,
  Save,
  Stethoscope,
  CheckCheck,
  Square,
  ImagePlus,
  Film,
  Loader2,
  X,
} from "lucide-react";
import { useConfirm } from "@/shared/contexts/ConfirmContext";
import { toast } from "react-hot-toast";

interface ClientAiChatProps {
  client: User;
  onAthleteUpdated?: () => void;
}

interface Message {
  id: string;
  role: "user" | "ai";
  content: string;
  previewDataUrl?: string;
  previewBadge?: string;
}

const CLINICAL_WORKFLOW_STEPS = [
  {
    step: "Paso 1",
    label: "🎯 1. Propuesta 4 Metas (90 Días) + Nutrición",
    prompt:
      "Analiza el perfil actual de este Atleta y prepárame las propuestas para calibrar sus 4 Metas del Bloque de 90 Días (Biométrica, Fuerza, Dominio Corporal y Aeróbica) junto con sus metas de Calorías, Macros y Litros de Agua diarios para autorizarlas en su Ficha Técnica.",
    badgeClass:
      "bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/40 text-amber-200",
  },
  {
    step: "Paso 2",
    label: "🗺️ 2. Diseñar Mapa del Macrociclo (90 Días)",
    prompt:
      "Con base en sus 4 Metas de 90 Días, diseña el Mapa del Macrociclo de 12 Semanas dividido en 3 Mesociclos de 4 semanas (MEV -> MAV -> Récords/Descarga) y prepáralo para guardarlo en su Ficha Técnica.",
    badgeClass:
      "bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-500/40 text-cyan-200",
  },
  {
    step: "Paso 3",
    label: "⚡ 3. Crear y Activar Rutina del Mesociclo",
    prompt:
      "Diseña la Rutina Completa del Mesociclo actual (4 semanas, respetando sus lesiones, equipamiento, Jerarquía Híbrida y Zona MAV 10-18 series/sem) y prepárala lista para autorizar y activar en su perfil.",
    badgeClass:
      "bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-500/50 text-emerald-200 shadow-sm shadow-emerald-500/10",
  },
];

const CASE_PROMPTS = [
  "🧠 Debatamos su caso: audita sus series (MEV-MAV-MRV), adherencia nutricional y sueño antes de tocar nada",
  "🥗 Evalúa su ritmo de peso en ayunas y prepárame un ajuste de calorías, macros y agua",
  "🩺 Revisa su perfil general, lesiones y horario de sueño (±1h) y dime qué deberíamos ajustar",
  "📝 Redacta y prepárame la Carta / Reporte Semanal con su misión para la próxima semana",
];

export function ClientAiChat({ client, onAthleteUpdated }: ClientAiChatProps) {
  const { user } = useAuth();
  const effectiveTrainerId = user?.id || client.trainerId || client.id;

  const [messages, setMessages] = useState<Message[]>([]);
  const [privateNotes, setPrivateNotes] = useState<string>("");
  const [savingNotes, setSavingNotes] = useState(false);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isFetchingHistory, setIsFetchingHistory] = useState(true);
  const [batchSignals, setBatchSignals] = useState<Record<string, number>>({});
  const [pendingMedia, setPendingMedia] =
    useState<OptimizedClinicalMedia | null>(null);
  const [optimizingMedia, setOptimizingMedia] = useState(false);
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading]);

  useEffect(() => {
    const fetchHistory = async () => {
      setIsFetchingHistory(true);
      try {
        const res = await clinicalAgentService.getAthleteCaseHistory(client.id);
        const notes = res?.data?.trainerPrivateNotes || "";
        setPrivateNotes(notes);
        const historyMsgs = res?.data?.messages || [];
        if (historyMsgs.length > 0) {
          setMessages(
            historyMsgs.map((m) => ({
              id: m.id,
              role: m.role,
              content: m.content,
            })),
          );
        } else {
          setMessages([
            {
              id: "welcome-msg",
              role: "ai",
              content: `🔒 **Expediente Clínico Privado de ${client.name} activado.**\n\nEste espacio es **100% confidencial para ti como Entrenador**. Tengo cargados en vivo su **Perfil General y Lesiones**, sus **4 Metas de 90 Días (12 Semanas)**, sus **Calorías, Macros y Agua**, su **Horario de Sueño (±1h)** y su **Rutina con historial real de cargas**.\n\nPodemos **debatir libremente cualquier hipótesis** sin modificar nada, y en el instante en que me pidas un cambio (de rutina, nutrición, sueño o datos del usuario) te prepararé la tarjeta lista para que la **autorices con un clic**.`,
            },
          ]);
        }
      } catch (error) {
        console.error("Error fetching athlete clinical memory", error);
      } finally {
        setIsFetchingHistory(false);
      }
    };
    fetchHistory();
  }, [client.id, client.name]);

  const { confirm } = useConfirm();

  const handleClearHistory = async () => {
    const ok = await confirm({
      title: "¿Reiniciar chat clínico de este atleta?",
      description:
        "Se limpiarán los mensajes de consulta con el Agente Clínico (tu bitácora de notas privadas arriba se conservará).",
      confirmText: "Limpiar chat",
      variant: "danger",
    });
    if (!ok) return;
    try {
      setIsLoading(true);
      await clinicalAgentService.clearAthleteCaseHistory(client.id);
      setMessages([
        {
          id: `reset-${Date.now()}`,
          role: "ai",
          content: `🔒 **Chat reiniciado para ${client.name}.** Tu bitácora clínica privada sigue intacta. ¿Qué aspecto de su bloque de 90 días analizamos o ajustamos hoy?`,
        },
      ]);
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSavePrivateNotes = async () => {
    setSavingNotes(true);
    try {
      const res = await clinicalAgentService.sendAthleteCaseMessage(client.id, {
        trainerId: effectiveTrainerId,
        message:
          "Actualicé manualmente la bitácora clínica privada del atleta. Confirma que la tienes en memoria y dame una síntesis diagnóstica breve de 3 líneas (sin emitir acciones aún).",
        trainerPrivateNotes: privateNotes,
      });
      if (res?.data?.reply) {
        setMessages((prev) => [
          ...prev,
          {
            id: res.data.messageId || `notes-${Date.now()}`,
            role: "ai",
            content: res.data.reply,
          },
        ]);
      }
      onAthleteUpdated?.();
      toast.success("🔒 Bitácora clínica privada guardada en la ficha");
    } catch {
      toast.error("No se pudo guardar la bitácora clínica");
    } finally {
      setSavingNotes(false);
    }
  };

  const handleStop = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
  };

  const handleFilesSelected = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    setOptimizingMedia(true);
    try {
      const optimized = await optimizeClinicalFiles(files);
      setPendingMedia(optimized);
      toast.success(
        optimized.kind === "video_storyboard"
          ? `🎬 Video convertido a Storyboard (${optimized.sizeKb} KB · ~${optimized.estimatedTokens} tokens)`
          : optimized.kind === "collage"
            ? `🧩 Collage unificado (${optimized.sizeKb} KB · ~${optimized.estimatedTokens} tokens)`
            : `📷 Foto optimizada (${optimized.sizeKb} KB · ~${optimized.estimatedTokens} tokens)`,
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "No se pudo procesar el archivo visual",
      );
    } finally {
      setOptimizingMedia(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const pastedFiles: File[] = [];
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.type.startsWith("image/") || item.type.startsWith("video/")) {
        const f = item.getAsFile();
        if (f) pastedFiles.push(f);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      void handleFilesSelected(pastedFiles);
    }
  };

  const handleSend = async (customPrompt?: string) => {
    const mediaToSend = customPrompt ? null : pendingMedia;
    const rawInput = (customPrompt || input).trim();
    if ((!rawInput && !mediaToSend) || isLoading || optimizingMedia) return;

    const userMessage =
      rawInput ||
      (mediaToSend?.kind === "video_storyboard"
        ? `Evalúa biomecánicamente esta secuencia de fotogramas clave del ejercicio de ${client.name}.`
        : mediaToSend?.kind === "collage"
          ? `Evalúa clínicamente esta lámina comparativa multi-ángulo de ${client.name}.`
          : `Evalúa clínicamente esta imagen física/postural de ${client.name}.`);

    if (!customPrompt) {
      setInput("");
      setPendingMedia(null);
    }
    const tempUserId = `temp-user-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      {
        id: tempUserId,
        role: "user",
        content: userMessage,
        previewDataUrl: mediaToSend?.dataUrl,
        previewBadge: mediaToSend?.summaryBadge,
      },
    ]);
    setIsLoading(true);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const res = await clinicalAgentService.sendAthleteCaseMessage(
        client.id,
        {
          trainerId: effectiveTrainerId,
          message: userMessage,
          trainerPrivateNotes: privateNotes,
          ...(mediaToSend
            ? {
                attachment: {
                  dataUrl: mediaToSend.dataUrl,
                  kind: mediaToSend.kind,
                  label: mediaToSend.label,
                  frameCount: mediaToSend.frameCount,
                  durationSec: mediaToSend.durationSec,
                },
              }
            : {}),
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (res?.data?.trainerPrivateNotes !== undefined) {
        setPrivateNotes(res.data.trainerPrivateNotes);
      }
      const replyContent =
        res?.data?.reply ||
        "Diagnóstico procesado en el expediente clínico del atleta.";
      setMessages((prev) => [
        ...prev,
        {
          id: res?.data?.messageId || `ai-${Date.now()}`,
          role: "ai",
          content: replyContent,
        },
      ]);
    } catch (error) {
      setMessages((prev) => prev.filter((m) => m.id !== tempUserId));
      if (!customPrompt) {
        setInput(rawInput);
        if (mediaToSend) setPendingMedia(mediaToSend);
      }
      const isAborted =
        controller.signal.aborted ||
        (error instanceof DOMException && error.name === "AbortError");
      if (isAborted) {
        toast("Respuesta detenida. Puedes editar tu consulta y reenviarla.", {
          icon: "⏹️",
        });
      } else {
        console.error("Clinical Case AI Error:", error);
        toast.error(
          "No se pudo conectar con el Agente Clínico. Tu mensaje sigue en la barra para reintentar.",
        );
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setIsLoading(false);
    }
  };

  const handleActionApplied = (
    followUpMessage?: string,
    resultData?: ExecuteActionResult,
  ) => {
    if (resultData?.trainerPrivateNotes !== undefined) {
      setPrivateNotes(String(resultData.trainerPrivateNotes));
    }
    if (followUpMessage) {
      setMessages((prev) => [
        ...prev,
        {
          id: `followup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: "ai",
          content: followUpMessage,
        },
      ]);
    }
    onAthleteUpdated?.();
  };

  return (
    <div className="flex flex-col rounded-2xl border border-cyan-500/25 bg-[#0a0d14] overflow-hidden">
      {/* Banner de Confidencialidad Entrenador <-> Agente Clínico */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-white/10 bg-gradient-to-r from-cyan-950/60 via-slate-900 to-amber-950/30">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/20 border border-cyan-500/40 text-cyan-300">
            <Stethoscope className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-condensed font-black uppercase tracking-wider text-white">
                Agente Clínico & Expediente 360°: {client.name}
              </h3>
              <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                <Lock className="w-2.5 h-2.5" /> Privado Entrenador · Ejecución con Permiso
              </span>
            </div>
            <p className="text-[11px] text-neutral-400">
              Debate libremente y autoriza en 1 clic cambios en rutina, nutrición, agua, sueño, lesiones o datos generales.
            </p>
          </div>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={handleClearHistory}
          className="text-xs font-condensed uppercase tracking-wider font-bold text-neutral-400 hover:text-red-400 hover:bg-red-500/10"
        >
          <Trash2 className="w-3.5 h-3.5 mr-1.5" /> Limpiar Chat
        </Button>
      </div>

      {/* Bitácora Permanente de Notas Clínicas Privadas del Entrenador */}
      <div className="p-3.5 bg-white/[0.02] border-b border-white/10 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label className="text-[11px] font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5" />
            Bitácora Clínica Permanente del Entrenador (Contexto fijo para la IA):
          </label>
          <button
            type="button"
            disabled={savingNotes || isLoading}
            onClick={handleSavePrivateNotes}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 px-2.5 py-1 text-[11px] font-bold text-cyan-200 transition cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3 h-3" />
            <span>{savingNotes ? "Guardando..." : "Guardar en Memoria"}</span>
          </button>
        </div>
        <textarea
          rows={2}
          value={privateNotes}
          onChange={(e) => setPrivateNotes(e.target.value)}
          placeholder="Observaciones privadas (ej. molestia en hombro derecho a RIR 1, responde mejor a frecuencia 2 en pierna, intolerancia a lactosa)..."
          className="w-full rounded-xl bg-black/50 border border-white/10 px-3 py-2 text-xs text-white placeholder-neutral-500 focus:border-cyan-500/50 focus:outline-none"
        />
      </div>

      {/* Ruta Ejecutora del Ciclo de 90 Días (12 Semanas · 3 Mesociclos) */}
      <div className="px-3.5 py-2.5 bg-gradient-to-r from-emerald-950/30 via-cyan-950/30 to-amber-950/20 border-b border-white/10 space-y-2">
        <div className="flex items-center justify-between flex-wrap gap-1">
          <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-300">
            ⚡ Arquitectura 90 Días (12 Semanas — Prepara Propuesta para tu Autorización):
          </span>
          <span className="text-[10px] text-neutral-400">
            1º Metas y Nutrición ➔ 2º Macrociclo (3 Mesos) ➔ 3º Activar Rutina
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          {CLINICAL_WORKFLOW_STEPS.map((item) => (
            <button
              key={item.step}
              type="button"
              disabled={isLoading}
              onClick={() => handleSend(item.prompt)}
              className={`rounded-xl border px-3 py-2 text-left text-[11px] font-bold transition cursor-pointer disabled:opacity-50 ${item.badgeClass}`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Botones Rápidos de Debate y Ajustes */}
      <div className="px-3.5 py-2 bg-black/40 border-b border-white/5 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {CASE_PROMPTS.map((prompt, i) => (
          <button
            key={i}
            type="button"
            disabled={isLoading}
            onClick={() => handleSend(prompt)}
            className="shrink-0 rounded-xl bg-white/5 hover:bg-cyan-500/15 border border-white/10 hover:border-cyan-500/30 px-2.5 py-1.5 text-[11px] font-medium text-neutral-300 hover:text-cyan-200 transition cursor-pointer"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Historial de Discusión Clínica + Tarjetas de Autorización */}
      <div className="h-[50dvh] sm:h-[460px] overflow-y-auto p-3.5 sm:p-4 space-y-4 custom-scrollbar scroll-smooth">
        {isFetchingHistory ? (
          <div className="flex flex-col justify-center items-center h-full text-neutral-400 space-y-3">
            <Sparkles className="w-7 h-7 animate-pulse text-cyan-400" />
            <span className="text-xs font-condensed font-bold uppercase tracking-widest">
              Cargando expediente clínico 360°...
            </span>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === "user";
            const { actions, cleanText } = isUser
              ? { actions: [], cleanText: msg.content }
              : parseRoutineActions(msg.content);
            const pendingCount = actions.filter(
              (a) => a.status === "pending",
            ).length;

            return (
              <div
                key={msg.id}
                className={`flex items-start gap-3 ${
                  isUser ? "flex-row-reverse" : "flex-row"
                }`}
              >
                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
                    isUser
                      ? "bg-amber-500/20 border-amber-500/30 text-amber-300"
                      : "bg-cyan-500/20 border-cyan-500/30 text-cyan-300"
                  }`}
                >
                  {isUser ? (
                    <UserCircle className="w-4 h-4" />
                  ) : (
                    <Stethoscope className="w-4 h-4" />
                  )}
                </div>

                <div
                  className={`max-w-[90%] w-fit rounded-2xl p-3.5 text-xs leading-relaxed shadow-sm ${
                    isUser
                      ? "bg-amber-500/15 border border-amber-500/30 text-white rounded-tr-none"
                      : "bg-[#131824] text-neutral-200 border border-white/10 rounded-tl-none"
                  }`}
                >
                  {isUser && msg.previewDataUrl && (
                    <div className="mb-2.5 space-y-1">
                      <button
                        type="button"
                        onClick={() =>
                          setZoomImageUrl(msg.previewDataUrl || null)
                        }
                        className="block overflow-hidden rounded-xl border border-amber-400/35 bg-black/50 hover:border-amber-300 transition cursor-pointer"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={msg.previewDataUrl}
                          alt="Lámina visual del atleta"
                          className="max-h-44 w-auto object-contain"
                        />
                      </button>
                      {msg.previewBadge && (
                        <span className="inline-block text-[10px] font-mono text-amber-200/90">
                          {msg.previewBadge}
                        </span>
                      )}
                    </div>
                  )}

                  {cleanText && (
                    <div className="prose prose-sm prose-invert max-w-none">
                      <ReactMarkdown>{cleanText}</ReactMarkdown>
                    </div>
                  )}

                  {pendingCount >= 2 && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2">
                      <span className="text-[11px] font-bold text-emerald-200">
                        ⚡ {pendingCount} propuestas listas para este expediente
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setBatchSignals((prev) => ({
                            ...prev,
                            [msg.id]: (prev[msg.id] || 0) + 1,
                          }))
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3 py-1.5 text-[11px] font-black uppercase tracking-wider text-slate-950 transition cursor-pointer"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        Autorizar Todas ({pendingCount})
                      </button>
                    </div>
                  )}

                  {actions.length > 0 && (
                    <div className="mt-2 space-y-3">
                      {actions.map((act) => (
                        <ClinicalRoutineProposalCard
                          key={`${msg.id}-${act.index}`}
                          actionData={{
                            ...act.data,
                            clientId: act.data.clientId || client.id,
                            clientName: act.data.clientName || client.name,
                          }}
                          status={act.status}
                          messageId={msg.id}
                          actionIndex={act.index}
                          trainerId={effectiveTrainerId}
                          scope="athlete_case"
                          forceApplySignal={batchSignals[msg.id] || 0}
                          onApplied={handleActionApplied}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}

        {isLoading && (
          <div className="flex items-start gap-3 flex-row">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-cyan-500/20 border border-cyan-500/30 text-cyan-300">
              <Sparkles className="w-4 h-4 animate-spin" />
            </div>
            <div className="bg-[#131824] rounded-2xl rounded-tl-none px-4 py-3 text-xs text-cyan-300 border border-white/10">
              Analizando expediente 360°, telemetría de 90 días y validando cambios contra base de datos...
            </div>
          </div>
        )}
        <div ref={messagesEndRef} className="h-2" />
      </div>

      {/* Barra de Entrada + Compresor Visual Ultra-Ligero (Foto / Collage / Video Storyboard) */}
      <div className="p-3 bg-black/60 border-t border-white/10 space-y-2.5">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,video/*"
          multiple
          onChange={(e) => void handleFilesSelected(e.target.files)}
          className="hidden"
        />

        {optimizingMedia && (
          <div className="flex items-center gap-2 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-[11px] font-semibold text-cyan-200">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300 shrink-0" />
            <span>
              Comprimiendo a lámina clínica ultra-ligera (mínimo consumo de
              tokens)...
            </span>
          </div>
        )}

        {pendingMedia && !optimizingMedia && (
          <div className="flex items-center justify-between gap-2.5 rounded-xl border border-cyan-500/30 bg-[#0d131f] p-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setZoomImageUrl(pendingMedia.dataUrl)}
                title="Toca para ampliar lámina optimizada"
                className="relative h-12 w-16 shrink-0 overflow-hidden rounded-lg border border-white/15 bg-black hover:border-cyan-400 transition cursor-pointer"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={pendingMedia.dataUrl}
                  alt="Vista previa optimizada"
                  className="h-full w-full object-cover"
                />
                {pendingMedia.kind === "video_storyboard" && (
                  <span className="absolute bottom-0.5 right-0.5 rounded bg-black/80 px-1 py-0.5 text-[8px] font-mono font-bold text-cyan-300 flex items-center gap-0.5">
                    <Film className="w-2.5 h-2.5" /> 6x
                  </span>
                )}
              </button>
              <div className="min-w-0">
                <p className="text-[11px] font-bold text-white truncate">
                  {pendingMedia.summaryBadge}
                </p>
                <p className="text-[10px] text-emerald-300/90 truncate">
                  ⚡ Ahorro {pendingMedia.savedPct}% · Solo se envía en este
                  turno y se recuerda en texto
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPendingMedia(null)}
              title="Quitar adjunto"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/5 hover:bg-rose-500/20 text-neutral-400 hover:text-rose-300 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isLoading || optimizingMedia}
            onClick={() => fileInputRef.current?.click()}
            title="Adjuntar 1-4 fotos del atleta (auto-collage) o video de ejercicio (storyboard de 6 cuadros con mínimo consumo de tokens)"
            className="flex h-11 px-3 items-center justify-center gap-1.5 rounded-xl bg-white/[0.06] hover:bg-cyan-500/20 border border-white/10 hover:border-cyan-400/40 text-cyan-300 text-xs font-bold transition-all active:scale-95 disabled:opacity-40 cursor-pointer shrink-0"
          >
            <ImagePlus className="w-4 h-4" />
            <span className="hidden sm:inline">Foto / Video</span>
          </button>

          <div className="relative flex-1 flex items-center min-w-0">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onPaste={handlePaste}
              onKeyDown={(e) => e.key === "Enter" && handleSend()}
              placeholder={
                pendingMedia
                  ? `Contexto opcional para ${client.name} (ej. "Sentadilla 70kg" o "Frente/Perfil") o envía directo...`
                  : `Debate el caso de ${client.name}, pega foto o adjunta video de técnica...`
              }
              className="w-full bg-white/5 text-white border border-white/10 focus:border-cyan-500/50 rounded-xl pl-3.5 pr-24 py-3 text-base sm:text-xs focus:outline-none transition-all placeholder-neutral-500"
              disabled={isLoading}
            />
            {isLoading ? (
              <button
                type="button"
                onClick={handleStop}
                title="Detener respuesta"
                className="absolute right-1.5 flex items-center justify-center gap-1 px-2.5 h-9 bg-rose-500/20 hover:bg-rose-500/35 border border-rose-500/45 text-rose-200 text-xs font-bold rounded-lg transition-colors cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Detener</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleSend()}
                disabled={(!input.trim() && !pendingMedia) || optimizingMedia}
                className="absolute right-1.5 flex items-center justify-center w-9 h-9 bg-cyan-600 hover:bg-cyan-500 disabled:bg-neutral-800 text-white rounded-lg transition-colors cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Lightbox para inspeccionar el Collage o Storyboard de 6 fotogramas */}
      {zoomImageUrl && (
        <div
          onClick={() => setZoomImageUrl(null)}
          className="fixed inset-0 z-[150] flex items-center justify-center bg-black/90 p-4 backdrop-blur-md"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[92dvh] max-w-4xl overflow-hidden rounded-2xl border border-white/15 bg-[#080b11] p-2 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setZoomImageUrl(null)}
              className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/80 border border-white/20 text-white hover:bg-rose-500/30 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={zoomImageUrl}
              alt="Lámina clínica ampliada"
              className="max-h-[86dvh] w-auto rounded-xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
