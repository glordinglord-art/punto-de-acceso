'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  Stethoscope,
  Send,
  Sparkles,
  Trash2,
  Loader2,
  Bot,
  User as UserIcon,
  Zap,
  CheckCheck,
  Square,
  ImagePlus,
  Film,
  X,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { cn } from '@/shared/lib/utils';
import { useConfirm } from '@/shared/contexts/ConfirmContext';
import ReactMarkdown from 'react-markdown';
import {
  clinicalAgentService,
  parseRoutineActions,
  type ChatMessage,
} from '../services/clinical-agent.service';
import {
  optimizeClinicalFiles,
  type OptimizedClinicalMedia,
} from '../utils/clinical-media-optimizer';
import { ClinicalRoutineProposalCard } from './ClinicalRoutineProposalCard';

interface ClinicalAgentTerminalProps {
  trainerId: string;
  trainerName: string;
}

const QUICK_PROMPTS = [
  '⚡ Créame y asígname en la base de datos una rutina activa de 4 días (Zona MAV + Jerarquía Híbrida)',
  '🗺️ Diseña y guarda mi Mapa del Macrociclo de 90 Días (3 Mesociclos) en mi Ficha Técnica',
  '📐 Audita el volumen semanal por músculo (MEV-MAV-MRV) de todos mis atletas',
  '🚨 ¿Quiénes necesitan ajustes hoy en Entreno, Agua o Sueño (±1h)?',
  '⚖️ Evalúa el ritmo de pesaje en ayunas (+0.25 o -0.50 kg/sem) de mis atletas',
  '📝 Redacta y publica el Reporte Semanal para mis atletas activos',
];

export function ClinicalAgentTerminal({
  trainerId,
  trainerName,
}: ClinicalAgentTerminalProps) {
  const { confirm } = useConfirm();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [fetchingHistory, setFetchingHistory] = useState(true);
  const [batchSignals, setBatchSignals] = useState<Record<string, number>>({});
  const [pendingMedia, setPendingMedia] =
    useState<OptimizedClinicalMedia | null>(null);
  const [optimizingMedia, setOptimizingMedia] = useState(false);
  const [zoomImageUrl, setZoomImageUrl] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const scrollToBottom = () => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  };

  const loadHistory = useCallback(async () => {
    if (!trainerId) return;
    setFetchingHistory(true);
    try {
      const res = await clinicalAgentService.getHistory(trainerId);
      if (res?.data) {
        setMessages(res.data);
      }
    } catch {
      // Ignore background error
    } finally {
      setFetchingHistory(false);
      setTimeout(scrollToBottom, 100);
    }
  }, [trainerId]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading]);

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
        optimized.kind === 'video_storyboard'
          ? `🎬 Video convertido a Storyboard (${optimized.sizeKb} KB · ~${optimized.estimatedTokens} tokens)`
          : optimized.kind === 'collage'
            ? `🧩 Collage unificado (${optimized.sizeKb} KB · ~${optimized.estimatedTokens} tokens)`
            : `📷 Foto optimizada (${optimized.sizeKb} KB · ~${optimized.estimatedTokens} tokens)`,
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'No se pudo procesar el archivo visual',
      );
    } finally {
      setOptimizingMedia(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const pastedFiles: File[] = [];
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.type.startsWith('image/') || item.type.startsWith('video/')) {
        const f = item.getAsFile();
        if (f) pastedFiles.push(f);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      void handleFilesSelected(pastedFiles);
    }
  };

  const handleSend = async (textToSend?: string) => {
    const mediaToSend = textToSend ? null : pendingMedia;
    const rawQuery = (textToSend || input).trim();
    if ((!rawQuery && !mediaToSend) || loading || optimizingMedia) return;

    const displayQuery =
      rawQuery ||
      (mediaToSend?.kind === 'video_storyboard'
        ? 'Evalúa biomecánicamente esta secuencia de fotogramas clave del ejercicio.'
        : mediaToSend?.kind === 'collage'
          ? 'Evalúa clínicamente esta lámina comparativa multi-ángulo.'
          : 'Evalúa clínicamente esta imagen física/postural.');

    if (!textToSend) {
      setInput('');
      setPendingMedia(null);
    }
    const tempUserMsg: ChatMessage = {
      id: `temp-${Date.now()}`,
      role: 'user',
      content: displayQuery,
      createdAt: new Date().toISOString(),
      previewDataUrl: mediaToSend?.dataUrl,
      previewBadge: mediaToSend?.summaryBadge,
    };

    setMessages((prev) => [...prev, tempUserMsg]);
    setLoading(true);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const res = await clinicalAgentService.sendMessage(
        trainerId,
        displayQuery,
        controller.signal,
        mediaToSend
          ? {
              dataUrl: mediaToSend.dataUrl,
              kind: mediaToSend.kind,
              label: mediaToSend.label,
              frameCount: mediaToSend.frameCount,
              durationSec: mediaToSend.durationSec,
            }
          : undefined,
      );
      if (controller.signal.aborted) return;
      const replyContent =
        res?.data?.reply || 'Respuesta generada por el Director Clínico.';

      const tempAiMsg: ChatMessage = {
        // Id real del mensaje guardado: lo necesita la tarjeta para marcar la
        // accion como aplicada en el historial
        id: res?.data?.messageId || `ai-${Date.now()}`,
        role: 'ai',
        content: replyContent,
        createdAt: new Date().toISOString(),
      };

      setMessages((prev) => [...prev, tempAiMsg]);
    } catch (err) {
      // Devolver el texto y el adjunto al input para que el coach no los pierda
      setMessages((prev) => prev.filter((m) => m.id !== tempUserMsg.id));
      if (!textToSend) {
        setInput(rawQuery);
        if (mediaToSend) setPendingMedia(mediaToSend);
      }
      const isAborted =
        controller.signal.aborted ||
        (err instanceof DOMException && err.name === 'AbortError');
      if (isAborted) {
        toast('Respuesta detenida. Puedes editar tu mensaje y reenviarlo.', {
          icon: '⏹️',
        });
      } else {
        toast.error('No se pudo comunicar con el Director Clínico IA');
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setLoading(false);
    }
  };

  const handleClear = async () => {
    const ok = await confirm({
      title: '¿Reiniciar memoria del Co-Piloto General?',
      description:
        'Se limpiará el historial de conversación general (los expedientes y notas privadas de tus atletas se conservan intactos).',
      confirmText: 'Reiniciar chat',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await clinicalAgentService.clearHistory(trainerId);
      setMessages([]);
      toast.success('Memoria reiniciada');
    } catch {
      toast.error('Error al limpiar la conversación');
    }
  };

  const handleActionApplied = (followUpMessage?: string) => {
    if (followUpMessage) {
      setMessages((prev) => [
        ...prev,
        {
          id: `ai-followup-${Date.now()}`,
          role: 'ai',
          content: followUpMessage,
          createdAt: new Date().toISOString(),
        },
      ]);
      setTimeout(scrollToBottom, 120);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-168px)] sm:h-[calc(100vh-140px)] max-h-[900px] w-full rounded-[28px] sm:rounded-[32px] border border-white/10 bg-gradient-to-br from-[#0B0D14] via-[#080A0F] to-[#040508] shadow-2xl overflow-hidden relative backdrop-blur-2xl">
      {/* Ambient background glows */}
      <div className="absolute top-0 right-1/4 w-96 h-96 bg-cyan-500/10 rounded-full blur-[100px] pointer-events-none" />
      <div className="absolute bottom-0 left-1/4 w-96 h-96 bg-emerald-500/10 rounded-full blur-[100px] pointer-events-none" />

      {/* ── Terminal Header ── */}
      <div className="relative z-10 flex items-center justify-between px-6 py-4 border-b border-white/5 bg-white/[0.02]">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-500/20 to-emerald-500/20 border border-cyan-500/30 text-cyan-400 shadow-[0_0_15px_rgba(6,182,212,0.2)]">
            <Stethoscope className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-black text-white tracking-tight">
                Co-Piloto Científico · Vital Fit Labs
              </h3>
              <span className="flex h-2 w-2 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-500" />
              </span>
            </div>
            <p className="text-[11px] font-semibold text-white/40">
              Cerebro Ejecutor · Crea y Asigna Rutinas, Macrociclos y Metas en Base de Datos
            </p>
          </div>
        </div>

        <button
          onClick={handleClear}
          title="Limpiar memoria"
          className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/5 border border-white/10 text-white/50 hover:bg-rose-500/20 hover:text-rose-300 hover:border-rose-500/30 transition-all cursor-pointer"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      {/* ── Quick Prompts Strip ── */}
      <div className="relative z-10 px-6 py-2.5 border-b border-white/5 bg-black/20 overflow-x-auto flex items-center gap-2 no-scrollbar">
        <span className="text-[10px] font-black uppercase tracking-wider text-cyan-400/80 shrink-0 flex items-center gap-1">
          <Zap className="h-3 w-3" /> Consultas Rápidas:
        </span>
        {QUICK_PROMPTS.map((prompt, idx) => (
          <button
            key={idx}
            onClick={() => handleSend(prompt)}
            disabled={loading}
            className="shrink-0 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 px-3 py-1 text-xs font-semibold text-white/70 hover:text-white transition-all active:scale-95 cursor-pointer disabled:opacity-50"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* ── Messages Stream ── */}
      <div
        ref={scrollRef}
        className="relative z-10 flex-1 overflow-y-auto px-6 py-6 space-y-5"
      >
        {fetchingHistory ? (
          <div className="flex h-full items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-cyan-400" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center max-w-md mx-auto py-12">
            <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 mb-4 shadow-[0_0_30px_rgba(6,182,212,0.15)]">
              <Sparkles className="h-8 w-8" />
            </div>
            <h4 className="text-lg font-black text-white">
              Director Clínico a tus órdenes, {trainerName}
            </h4>
            <p className="text-xs text-white/50 mt-1.5 leading-relaxed">
              Tengo cargado en memoria el historial clínico, lesiones, ingesta nutricional y rutinas activas de todos tus atletas. Pregúntame por banderas rojas o pídeme modificar una rutina.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className={cn(
                  'flex gap-3 max-w-3xl',
                  isUser ? 'ml-auto flex-row-reverse' : 'mr-auto'
                )}
              >
                {/* Avatar */}
                <div
                  className={cn(
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border text-xs font-bold',
                    isUser
                      ? 'bg-primary-500/20 border-primary-500/30 text-primary-300'
                      : 'bg-cyan-500/20 border-cyan-500/30 text-cyan-300'
                  )}
                >
                  {isUser ? <UserIcon className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
                </div>

                {/* Message Bubble */}
                {(() => {
                  const { actions, cleanText } = parseRoutineActions(msg.content);

                  return (
                    <div
                      className={cn(
                        'rounded-2xl px-5 py-4 text-xs leading-relaxed max-w-full',
                        isUser
                          ? 'bg-primary-500/15 border border-primary-500/25 text-white font-medium'
                          : 'bg-[#151922] border border-white/10 text-slate-100 shadow-md'
                      )}
                    >
                      {isUser ? (
                        <div className="space-y-2.5">
                          {msg.previewDataUrl && (
                            <div className="space-y-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setZoomImageUrl(msg.previewDataUrl || null)
                                }
                                className="block overflow-hidden rounded-xl border border-cyan-400/30 bg-black/50 hover:border-cyan-400/70 transition cursor-pointer"
                              >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                  src={msg.previewDataUrl}
                                  alt="Adjunto clínico optimizado"
                                  className="max-h-48 w-auto object-contain"
                                />
                              </button>
                              {msg.previewBadge && (
                                <span className="inline-block text-[10px] font-mono text-cyan-300/90">
                                  {msg.previewBadge}
                                </span>
                              )}
                            </div>
                          )}
                          <div className="whitespace-pre-wrap font-sans">
                            {cleanText}
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="prose prose-invert max-w-none text-xs leading-relaxed space-y-2">
                            <ReactMarkdown
                              components={{
                                h1: ({ children }) => (
                                  <h1 className="text-sm font-black text-cyan-400 mt-2.5 mb-1 uppercase tracking-wider">
                                    {children}
                                  </h1>
                                ),
                                h2: ({ children }) => (
                                  <h2 className="text-xs font-black text-cyan-300 mt-2 mb-1 uppercase tracking-wider">
                                    {children}
                                  </h2>
                                ),
                                h3: ({ children }) => (
                                  <h3 className="text-xs font-bold text-amber-300 mt-3 mb-1.5 uppercase tracking-wide border-b border-white/5 pb-1 flex items-center gap-1.5">
                                    {children}
                                  </h3>
                                ),
                                p: ({ children }) => (
                                  <p className="text-slate-200 text-xs leading-relaxed my-1.5">
                                    {children}
                                  </p>
                                ),
                                strong: ({ children }) => (
                                  <strong className="font-bold text-white tracking-wide">
                                    {children}
                                  </strong>
                                ),
                                ul: ({ children }) => (
                                  <ul className="space-y-1.5 my-2 pl-1 list-none">
                                    {children}
                                  </ul>
                                ),
                                ol: ({ children }) => (
                                  <ol className="space-y-1.5 my-2 pl-4 list-decimal text-slate-300">
                                    {children}
                                  </ol>
                                ),
                                li: ({ children }) => (
                                  <li className="flex items-start gap-2 text-slate-300">
                                    <span className="text-cyan-400 font-bold shrink-0 mt-0.5">•</span>
                                    <div className="flex-1">{children}</div>
                                  </li>
                                ),
                                blockquote: ({ children }) => (
                                  <blockquote className="my-2 rounded-xl border-l-4 border-emerald-500 bg-emerald-500/10 px-3.5 py-2 text-[11px] font-medium text-emerald-300">
                                    {children}
                                  </blockquote>
                                ),
                              }}
                            >
                              {cleanText}
                            </ReactMarkdown>
                          </div>

                          {actions.filter((a) => a.status === 'pending').length >
                            1 && (
                            <div className="mt-3 flex justify-end">
                              <button
                                type="button"
                                onClick={() =>
                                  setBatchSignals((prev) => ({
                                    ...prev,
                                    [msg.id]: (prev[msg.id] || 0) + 1,
                                  }))
                                }
                                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 px-3.5 py-2 text-[11px] font-black uppercase tracking-wider text-slate-950 shadow-lg shadow-emerald-500/20 transition cursor-pointer"
                              >
                                <CheckCheck className="w-3.5 h-3.5" />
                                Autorizar todas las propuestas (
                                {
                                  actions.filter((a) => a.status === 'pending')
                                    .length
                                }
                                )
                              </button>
                            </div>
                          )}

                          {/* Una tarjeta por accion propuesta en el mensaje */}
                          {actions.map((a) => (
                            <ClinicalRoutineProposalCard
                              key={`${msg.id}-${a.index}`}
                              actionData={a.data}
                              status={a.status}
                              messageId={msg.id}
                              actionIndex={a.index}
                              trainerId={trainerId}
                              forceApplySignal={batchSignals[msg.id] || 0}
                              onApplied={handleActionApplied}
                            />
                          ))}
                        </>
                      )}
                    </div>
                  );
                })()}
              </motion.div>
            );
          })
        )}

        {loading && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex items-center gap-3 mr-auto"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-cyan-500/20 border border-cyan-500/30 text-cyan-300">
              <Loader2 className="h-4 w-4 animate-spin" />
            </div>
            <div className="rounded-2xl bg-white/[0.04] border border-white/10 px-4 py-2.5 text-xs text-cyan-400 font-semibold flex items-center gap-2">
              <span>Analizando datos fisiológicos y biomecánica...</span>
            </div>
          </motion.div>
        )}
      </div>

      {/* ── Input Bar + Ultra-Low-Token Photo/Video Optimizer ── */}
      <div className="relative z-10 p-3.5 sm:p-4 border-t border-white/5 bg-black/40 space-y-2.5">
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
            <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-300 shrink-0" />
            <span>
              Comprimiendo a lámina clínica ultra-ligera (mínimo consumo de
              tokens)...
            </span>
          </div>
        )}

        {pendingMedia && !optimizingMedia && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-cyan-500/30 bg-[#0d131f] p-2.5">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setZoomImageUrl(pendingMedia.dataUrl)}
                title="Toca para ampliar lámina optimizada"
                className="relative h-14 w-20 shrink-0 overflow-hidden rounded-xl border border-white/15 bg-black hover:border-cyan-400 transition cursor-pointer"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={pendingMedia.dataUrl}
                  alt="Vista previa optimizada"
                  className="h-full w-full object-cover"
                />
                {pendingMedia.kind === 'video_storyboard' && (
                  <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 py-0.5 text-[9px] font-mono font-bold text-cyan-300 flex items-center gap-0.5">
                    <Film className="h-2.5 w-2.5" /> 6x
                  </span>
                )}
              </button>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">
                  {pendingMedia.summaryBadge}
                </p>
                <p className="text-[10px] text-emerald-300/90 truncate">
                  ⚡ Ahorro {pendingMedia.savedPct}% · Se envía solo en este
                  turno y se recuerda en texto (0 reenvíos)
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPendingMedia(null)}
              title="Quitar adjunto"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/5 hover:bg-rose-500/20 text-white/60 hover:text-rose-300 transition cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="flex items-center gap-2 rounded-2xl bg-white/[0.03] border border-white/10 p-1.5 focus-within:border-cyan-500/50 transition-colors"
        >
          <button
            type="button"
            disabled={loading || optimizingMedia}
            onClick={() => fileInputRef.current?.click()}
            title="Subir 1-4 fotos (auto-collage) o video de técnica (storyboard de 6 cuadros con ahorro máximo de tokens)"
            className="flex h-9 px-2.5 items-center justify-center gap-1.5 rounded-xl bg-white/[0.06] hover:bg-cyan-500/20 border border-white/10 hover:border-cyan-400/40 text-cyan-300 text-[11px] font-bold transition-all active:scale-95 disabled:opacity-40 cursor-pointer shrink-0"
          >
            <ImagePlus className="h-4 w-4" />
            <span className="hidden sm:inline">Foto / Video</span>
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onPaste={handlePaste}
            disabled={loading}
            placeholder={
              pendingMedia
                ? 'Añade contexto opcional (ej. "Sentadilla 80 kg serie 3" o "Frente/Perfil/Espalda") o envía directo...'
                : 'Escribe tu consulta, pega una foto o adjunta video de técnica...'
            }
            className="flex-1 bg-transparent px-2 py-2 text-xs text-white placeholder-white/40 focus:outline-none min-w-0"
          />

          {loading ? (
            <button
              type="button"
              onClick={handleStop}
              title="Detener respuesta"
              className="flex h-9 px-3 items-center justify-center gap-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-500/45 text-rose-200 text-xs font-bold transition-all active:scale-95 cursor-pointer shrink-0"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              <span>Detener</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={(!input.trim() && !pendingMedia) || optimizingMedia}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-r from-cyan-500 to-teal-500 hover:from-cyan-400 hover:to-teal-400 text-black transition-all active:scale-95 disabled:opacity-40 cursor-pointer shadow-[0_0_12px_rgba(6,182,212,0.3)] shrink-0"
            >
              <Send className="h-4 w-4" />
            </button>
          )}
        </form>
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
              <X className="h-4 w-4" />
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
