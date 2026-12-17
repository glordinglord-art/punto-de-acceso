"use client";

import { useState, useRef, useEffect } from "react";
import { Button } from "@/shared/components/ui/Button";
import { Input } from "@/shared/components/ui/Input";
import { Card } from "@/shared/components/ui/Card";
import { mealsService } from "@/features/meals/services/meals.service";
import { MEAL_TYPES } from "@/shared/lib/constants";
import { FITNESS_GOALS, GOAL_RATING_CONFIG } from "../types/meals.types";
import type { FoodAnalysis, FitnessGoal } from "../types/meals.types";
import { useAuth } from "@/features/auth/hooks/useAuth";
import { getLocalDateString, localDateToISO } from "@/shared/lib/utils";
import {
  Sparkles,
  Camera,
  FileText,
  RefreshCw,
  Mic,
  MicOff,
  Flame,
  Utensils,
  Hand,
  RotateCcw,
  Sliders,
  X,
  ImageIcon,
  Check,
  ChevronLeft,
  ArrowRight,
} from "lucide-react";
import { compressImageFile } from "../utils/image-compression";

interface FoodScannerProps {
  userId: string;
  onMealSaved: () => void;
  defaultMealType?: string;
  initialMode?: "choose" | "scan" | "manual";
  onAnalyzeBackground?: (images: string[], text: string, mealType: string) => void;
}

type Mode = "choose" | "scan" | "manual";

/* ─── Tipado mínimo de la Web Speech API ─── */
interface SpeechAlternativeLike {
  transcript: string;
}

interface SpeechResultLike {
  [index: number]: SpeechAlternativeLike;
}

interface SpeechResultListLike {
  length: number;
  [index: number]: SpeechResultLike;
}

interface SpeechResultEventLike {
  results: SpeechResultListLike;
}

interface SpeechErrorEventLike {
  error: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechErrorEventLike) => void) | null;
  onresult: ((event: SpeechResultEventLike) => void) | null;
  start: () => void;
  stop: () => void;
}

export function FoodScanner({
  userId,
  onMealSaved,
  defaultMealType = "breakfast",
  initialMode = "scan",
  onAnalyzeBackground,
}: FoodScannerProps) {
  const [mode, setMode] = useState<Mode>(initialMode);

  /* ─── Scan state ────────────────────────── */
  const [imagesBase64, setImagesBase64] = useState<string[]>([]);
  const [userDescription, setUserDescription] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<FoodAnalysis | null>(null);
  const [savingFromScan, setSavingFromScan] = useState(false);
  const [scanMealType, setScanMealType] = useState<string>(defaultMealType);
  useEffect(() => {
    setScanMealType(defaultMealType);
  }, [defaultMealType]);
  const [scanName, setScanName] = useState("");
  const { user } = useAuth();
  const [scanDate, setScanDate] = useState(() => getLocalDateString());
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  /* ─── Guided Context state ─── */
  const [cookingMethod, setCookingMethod] = useState<string | null>(null);
  const [oilLevel, setOilLevel] = useState<string | null>(null);
  const [drinkChoice, setDrinkChoice] = useState<string | null>(null);
  const [sauceChoice, setSauceChoice] = useState<string | null>(null);
  const [proteinPortion, setProteinPortion] = useState<string | null>(null);
  const [carbPortion, setCarbPortion] = useState<string | null>(null);
  const [fatPortion, setFatPortion] = useState<string | null>(null);
  const [voiceTranscript, setVoiceTranscript] = useState("");
  const [freeNotes, setFreeNotes] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [activeDrawer, setActiveDrawer] = useState<"cooking" | "portions" | "drinks" | null>(null);
  const [showRawText, setShowRawText] = useState(false);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);

  const updateCompiledDescription = (updates: {
    cooking?: string | null;
    oil?: string | null;
    drink?: string | null;
    sauce?: string | null;
    protein?: string | null;
    carbs?: string | null;
    fats?: string | null;
    voice?: string;
    notes?: string;
  }) => {
    const c = updates.cooking !== undefined ? updates.cooking : cookingMethod;
    const o = updates.oil !== undefined ? updates.oil : oilLevel;
    const d = updates.drink !== undefined ? updates.drink : drinkChoice;
    const s = updates.sauce !== undefined ? updates.sauce : sauceChoice;
    const p = updates.protein !== undefined ? updates.protein : proteinPortion;
    const cb = updates.carbs !== undefined ? updates.carbs : carbPortion;
    const f = updates.fats !== undefined ? updates.fats : fatPortion;
    const v = updates.voice !== undefined ? updates.voice : voiceTranscript;
    const n = updates.notes !== undefined ? updates.notes : freeNotes;

    const parts: string[] = [];
    if (n && n.trim()) {
      parts.push(n.trim());
    }

    if (c) {
      parts.push(o ? `Cocción: ${c} con ${o}` : `Cocción: ${c}`);
    } else if (o) {
      parts.push(`Grasa/Aceite: ${o}`);
    }

    const portions: string[] = [];
    if (p) portions.push(`Proteína: ${p}`);
    if (cb) portions.push(`Carbohidratos: ${cb}`);
    if (f) portions.push(`Grasas: ${f}`);
    if (portions.length > 0) parts.push(`Porciones: ${portions.join(", ")}`);

    if (d) parts.push(`Bebida: ${d}`);
    if (s) portions.push(`Salsas: ${s}`);
    if (v && v.trim() && (!n || !n.includes(v.trim()))) {
      parts.push(`Voz: "${v.trim()}"`);
    }

    const compiled = parts.join(" | ");
    setUserDescription(compiled);
  };

  const toggleVoiceDictation = () => {
    if (typeof window === "undefined") return;
    setVoiceError(null);

    const windowWithSpeech = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechRecognitionClass =
      windowWithSpeech.SpeechRecognition ||
      windowWithSpeech.webkitSpeechRecognition;

    if (!SpeechRecognitionClass) {
      setVoiceError(
        "El dictado por voz no está soportado en este navegador. Puedes escribir directamente.",
      );
      textareaRef.current?.focus();
      return;
    }

    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {}
      setIsListening(false);
      return;
    }

    try {
      const recognition = new SpeechRecognitionClass();
      recognition.lang = "es-ES";
      recognition.continuous = true;
      recognition.interimResults = false;

      recognition.onstart = () => {
        setIsListening(true);
        setVoiceError(null);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognition.onerror = (event) => {
        setIsListening(false);
        const err = event.error;
        if (err === "not-allowed" || err === "service-not-allowed") {
          setVoiceError("Permiso de micrófono bloqueado. Puedes escribir en el cuadro de texto.");
        } else if (err === "no-speech") {
          setVoiceError("No se detectó voz. Intenta hablar más cerca o escribe directamente.");
        } else {
          setVoiceError("No se pudo iniciar el dictado. Puedes escribir directamente.");
        }
        textareaRef.current?.focus();
      };

      recognition.onresult = (event) => {
        const lastResultIndex = event.results.length - 1;
        const text = event.results[lastResultIndex]?.[0]?.transcript?.trim();
        if (text) {
          setFreeNotes((prev) => {
            const next = prev ? `${prev}, ${text}` : text;
            updateCompiledDescription({ notes: next });
            return next;
          });
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceError("No se pudo iniciar el micrófono. Puedes escribir directamente.");
      textareaRef.current?.focus();
    }
  };

  const clearGuidedContext = () => {
    setCookingMethod(null);
    setOilLevel(null);
    setDrinkChoice(null);
    setSauceChoice(null);
    setProteinPortion(null);
    setCarbPortion(null);
    setFatPortion(null);
    setVoiceTranscript("");
    setFreeNotes("");
    setVoiceError(null);
    setActiveDrawer(null);
    setUserDescription("");
  };

  /* ─── Manual state ──────────────────────── */
  const [manualName, setManualName] = useState("");
  const [manualDesc, setManualDesc] = useState("");
  const [manualType, setManualType] = useState<string>("lunch");
  const [manualCal, setManualCal] = useState("");
  const [manualProtein, setManualProtein] = useState("");
  const [manualCarbs, setManualCarbs] = useState("");
  const [manualFat, setManualFat] = useState("");
  const [manualFoods, setManualFoods] = useState("");
  const [savingManual, setSavingManual] = useState(false);

  const [error, setError] = useState("");

  /* ─── Scan handlers ─────────────────────── */
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    const compressions = files.map((file) => compressImageFile(file, 1200, 1200, 0.75));

    Promise.all(compressions)
      .then((results) => {
        setImagesBase64((prev) => [...prev, ...results].slice(0, 4));
        setAnalysis(null);
        setError("");
      })
      .catch((err) => {
        console.error("Error comprimiendo imagen:", err);
        setError("Error al procesar la imagen seleccionada");
      });

    e.target.value = "";
  };

  const removeImage = (index: number) => {
    setImagesBase64((prev) => prev.filter((_, i) => i !== index));
  };

  const handleAnalyze = async () => {
    if (!imagesBase64.length) return;
    
    if (onAnalyzeBackground) {
      onAnalyzeBackground(imagesBase64, userDescription, scanMealType);
      return;
    }

    setAnalyzing(true);
    setError("");
    try {
      const res = await mealsService.analyzePhoto(imagesBase64, {
        goal: user?.dietaryGoal || "No especificado",
        description: userDescription,
        weight: user?.weight ?? undefined,
        height: user?.height ?? undefined,
        experienceLevel: user?.experienceLevel || undefined,
        medicalConditions: user?.medicalConditions || undefined,
        dietaryPreferences: user?.dietaryPreferences || undefined,
      });
      setAnalysis(res.data);
      if (res.data.description) {
        setScanName(res.data.foods.slice(0, 2).join(" + ") || res.data.description.slice(0, 30));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error analizando imagen con IA");
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSaveFromScan = async () => {
    if (!analysis) return;
    setSavingFromScan(true);
    setError("");
    try {
      await mealsService.create(userId, {
        name: scanName.trim() || analysis.foods.slice(0, 2).join(" + ") || "Comida registrada con IA",
        description: analysis.description,
        mealType: scanMealType,
        imagesBase64: imagesBase64.length > 0 ? imagesBase64 : undefined,
        foods: analysis.foods,
        calories: analysis.nutritionalInfo.calories,
        protein: analysis.nutritionalInfo.protein,
        carbs: analysis.nutritionalInfo.carbs,
        fat: analysis.nutritionalInfo.fat,
        fiber: analysis.nutritionalInfo.fiber,
        sugar: analysis.nutritionalInfo.sugar,
        recommendation: analysis.recommendation,
        goalRating: analysis.goalRating,
        date: localDateToISO(scanDate),
      });
      onMealSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error guardando comida");
    } finally {
      setSavingFromScan(false);
    }
  };

  /* ─── Manual handlers ───────────────────── */
  const handleSaveManual = async () => {
    if (!manualName.trim()) {
      setError("El nombre es obligatorio");
      return;
    }
    setSavingManual(true);
    setError("");
    try {
      const foodsArr = manualFoods
        .split(",")
        .map((f) => f.trim())
        .filter(Boolean);

      await mealsService.create(userId, {
        name: manualName.trim(),
        description: manualDesc.trim(),
        mealType: manualType,
        foods: foodsArr.length > 0 ? foodsArr : undefined,
        calories: Number(manualCal) || 0,
        protein: Number(manualProtein) || 0,
        carbs: Number(manualCarbs) || 0,
        fat: Number(manualFat) || 0,
        date: localDateToISO(scanDate),
      });
      onMealSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error guardando comida");
    } finally {
      setSavingManual(false);
    }
  };

  /* ─── 1. Analyzing HUD ───────────────── */
  if (analyzing) {
    return (
      <div className="flex flex-col items-center justify-center py-6 sm:py-10 px-2 sm:px-4 text-center space-y-5 animate-in fade-in duration-500">
        <style>{`
          @keyframes scanLine {
            0% { top: 0%; opacity: 0.8; }
            50% { top: 100%; opacity: 0.8; }
            100% { top: 0%; opacity: 0.8; }
          }
          .animate-scan-line {
            animation: scanLine 2.2s infinite ease-in-out;
          }
        `}</style>
        
        {/* Holographic scanning box */}
        <div className="relative w-44 h-44 sm:w-56 sm:h-56 rounded-3xl overflow-hidden border border-cyan-500/40 shadow-[0_0_35px_rgba(6,182,212,0.25)] bg-neutral-950">
          {imagesBase64[0] ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={imagesBase64[0]}
              alt="Plato a analizar"
              className="w-full h-full object-cover opacity-65"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-neutral-600">
              <Camera className="w-10 h-10 animate-pulse text-cyan-400" />
            </div>
          )}
          
          {/* Laser Line */}
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-transparent via-cyan-400 to-transparent shadow-[0_0_15px_#22d3ee] animate-scan-line" />
          
          {/* Radar ripples */}
          <div className="absolute inset-0 bg-radial-[circle_at_center,transparent_30%,rgba(6,182,212,0.08)_70%] pointer-events-none animate-pulse" />
          
          {/* Scanner corners */}
          <div className="absolute top-3 left-3 w-4 h-4 border-t-2 border-l-2 border-cyan-400 rounded-tl" />
          <div className="absolute top-3 right-3 w-4 h-4 border-t-2 border-r-2 border-cyan-400 rounded-tr" />
          <div className="absolute bottom-3 left-3 w-4 h-4 border-b-2 border-l-2 border-cyan-400 rounded-bl" />
          <div className="absolute bottom-3 right-3 w-4 h-4 border-b-2 border-r-2 border-cyan-400 rounded-br" />
        </div>

        {/* Status texts */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-center gap-2">
            <RefreshCw className="w-5 h-5 text-cyan-400 animate-spin" />
            <h3 className="font-black text-base sm:text-lg uppercase tracking-wider font-condensed text-white">
              Analizando tu plato con IA
            </h3>
          </div>
          <p className="text-xs text-neutral-400 max-w-xs mx-auto leading-relaxed">
            Xiaomi MiMo & Vision identifican los ingredientes y calculan macronutrientes precisos...
          </p>
        </div>

        {/* Progress tracker */}
        <div className="w-full max-w-xs p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 text-[11px] font-bold tracking-wide text-left space-y-2 font-mono text-neutral-400 shadow-inner">
          <div className="flex items-center gap-2 text-cyan-400">
            <span>✔</span>
            <span>Conexión de alta velocidad establecida</span>
          </div>
          <div className="flex items-center gap-2 text-emerald-400 animate-pulse">
            <span className="animate-spin">⚡</span>
            <span>Reconociendo ingredientes y porciones...</span>
          </div>
          <div className="flex items-center gap-2 text-neutral-500">
            <span>○</span>
            <span>Calculando macros para tu objetivo...</span>
          </div>
        </div>
      </div>
    );
  }

  /* ─── 2. Choose mode ───────────────────────── */
  if (mode === "choose") {
    return (
      <div className="space-y-4 sm:space-y-6 py-2 sm:py-4 animate-in fade-in duration-300">
        <div className="text-center space-y-1">
          <h3 className="font-black text-base sm:text-lg uppercase tracking-wider font-condensed text-white">
            ¿Cómo deseas registrar tu comida?
          </h3>
          <p className="text-xs text-neutral-400 max-w-xs mx-auto">
            Escanea tu plato con Inteligencia Artificial de alta velocidad o ingresa los datos a mano.
          </p>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2">
          {/* Scan Option */}
          <div className="flex flex-col justify-between p-4 sm:p-5 rounded-3xl border border-cyan-500/25 bg-gradient-to-b from-cyan-500/10 to-transparent space-y-4 shadow-lg shadow-cyan-500/5">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-br from-cyan-500 to-emerald-500 flex items-center justify-center shadow-lg shadow-cyan-500/30 text-white shrink-0">
                <Sparkles className="w-6 h-6 sm:w-7 sm:h-7" />
              </div>
              <div className="text-left min-w-0">
                <div className="flex items-center gap-2">
                  <h4 className="font-black text-sm uppercase tracking-wider text-white">
                    Escanear con IA
                  </h4>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-300 bg-cyan-500/20 px-2 py-0.5 rounded-full">
                    MiMo Rápido
                  </span>
                </div>
                <p className="text-xs text-neutral-400 leading-tight mt-1">
                  Toma foto al instante o sube desde tu galería.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setMode("scan");
                  setTimeout(() => cameraInputRef.current?.click(), 100);
                }}
                className="flex items-center justify-center gap-2 py-3 px-3 rounded-2xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/30 text-xs font-bold uppercase tracking-wider transition-all active:scale-95 min-h-[46px]"
              >
                <Camera className="w-4 h-4 text-cyan-400 shrink-0" />
                <span>Cámara</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("scan");
                  setTimeout(() => galleryInputRef.current?.click(), 100);
                }}
                className="flex items-center justify-center gap-2 py-3 px-3 rounded-2xl bg-white/5 hover:bg-white/10 text-neutral-200 border border-white/10 text-xs font-bold uppercase tracking-wider transition-all active:scale-95 min-h-[46px]"
              >
                <ImageIcon className="w-4 h-4 text-neutral-400 shrink-0" />
                <span>Galería</span>
              </button>
            </div>
          </div>

          {/* Manual Option */}
          <button
            type="button"
            onClick={() => setMode("manual")}
            className="flex flex-col justify-between p-4 sm:p-5 rounded-3xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.06] transition-all active:scale-98 text-left space-y-4 group cursor-pointer min-h-[140px]"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center shadow-lg shadow-indigo-500/25 text-white shrink-0 group-hover:scale-105 transition-transform">
                <FileText className="w-6 h-6 sm:w-7 sm:h-7" />
              </div>
              <div className="min-w-0">
                <h4 className="font-black text-sm uppercase tracking-wider text-white">
                  Registro Manual
                </h4>
                <p className="text-xs text-neutral-400 leading-tight mt-1">
                  Escribe el nombre del alimento, calorías y macros directamente.
                </p>
              </div>
            </div>

            <div className="w-full flex items-center justify-between text-xs font-bold uppercase tracking-wider text-neutral-400 group-hover:text-white pt-2 border-t border-white/5">
              <span>Ingresar datos a mano</span>
              <ArrowRight className="w-4 h-4 text-neutral-400 group-hover:translate-x-1 transition-transform" />
            </div>
          </button>
        </div>
      </div>
    );
  }

  /* ─── 3. Manual mode ───────────────────────── */
  if (mode === "manual") {
    return (
      <div className="space-y-4 py-1 animate-in fade-in duration-300 text-white">
        <button
          type="button"
          onClick={() => setMode("scan")}
          className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-cyan-400 hover:text-cyan-300 py-1 cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Volver a foto / voz</span>
        </button>

        <Input
          label="Nombre del plato o comida"
          placeholder="Ej: Pechuga con arroz y aguacate"
          value={manualName}
          onChange={(e) => setManualName(e.target.value)}
        />
        <Input
          label="Descripción o notas (opcional)"
          placeholder="Ej: Con 1 cucharada de aceite de oliva..."
          value={manualDesc}
          onChange={(e) => setManualDesc(e.target.value)}
        />

        {/* Tipo de comida */}
        <div className="space-y-1.5">
          <label className="block text-xs font-bold font-condensed tracking-wider uppercase text-neutral-300">
            Tipo de comida
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {Object.entries(MEAL_TYPES).map(([key, val]) => (
              <button
                key={key}
                type="button"
                onClick={() => setManualType(key)}
                className={`rounded-xl px-3 py-2 text-xs font-bold transition-all border text-center flex items-center justify-center gap-1.5 min-h-[44px] ${
                  manualType === key
                    ? "bg-cyan-500/20 text-cyan-300 border-cyan-500/60 shadow-sm"
                    : "bg-white/5 text-neutral-400 border-white/5 hover:bg-white/10"
                }`}
              >
                <span>{val.icon}</span>
                <span>{val.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Macros */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <Input
            label="Calorías (kcal)"
            type="number"
            placeholder="450"
            value={manualCal}
            onChange={(e) => setManualCal(e.target.value)}
          />
          <Input
            label="Proteínas (g)"
            type="number"
            placeholder="35"
            value={manualProtein}
            onChange={(e) => setManualProtein(e.target.value)}
          />
          <Input
            label="Carbos (g)"
            type="number"
            placeholder="45"
            value={manualCarbs}
            onChange={(e) => setManualCarbs(e.target.value)}
          />
          <Input
            label="Grasas (g)"
            type="number"
            placeholder="12"
            value={manualFat}
            onChange={(e) => setManualFat(e.target.value)}
          />
        </div>

        <Input
          label="Ingredientes (separados por coma)"
          placeholder="Pechuga de pollo, Arroz blanco, Aguacate"
          value={manualFoods}
          onChange={(e) => setManualFoods(e.target.value)}
        />

        {error && <p className="text-xs font-semibold text-rose-400">{error}</p>}

        <div className="sticky bottom-0 z-20 -mx-1 px-1 pt-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-[#0e1015] via-[#0e1015]/95 to-transparent">
          <Button
            fullWidth
            loading={savingManual}
            onClick={handleSaveManual}
            size="lg"
            className="min-h-[48px] font-condensed font-black tracking-widest uppercase bg-gradient-to-r from-emerald-500 to-cyan-500 text-white shadow-lg shadow-emerald-500/20"
          >
            💾 Guardar comida en el diario
          </Button>
        </div>
      </div>
    );
  }

  /* ─── 4. Scan mode ─────────────────────────── */
  return (
    <div className="space-y-4 py-1 animate-in fade-in duration-300 text-white">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-cyan-300">
          <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
          <span>Foto, voz o texto rápido</span>
        </span>

        <div className="flex items-center gap-2">
          {imagesBase64.length > 0 && !analysis && (
            <span className="text-xs font-mono text-cyan-300 bg-cyan-500/10 px-2.5 py-0.5 rounded-full border border-cyan-500/20">
              {imagesBase64.length}/4 fotos
            </span>
          )}
          <button
            type="button"
            onClick={() => setMode("manual")}
            className="text-[11px] font-bold uppercase tracking-wider text-neutral-400 hover:text-white px-2.5 py-1 rounded-lg bg-white/[0.05] border border-white/10 transition cursor-pointer"
          >
            Manual →
          </button>
        </div>
      </div>

      {/* Upload & Photo Capture Area */}
      {imagesBase64.length === 0 ? (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Botón 1: Cámara en vivo */}
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="group flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-cyan-500/40 bg-cyan-500/5 p-5 sm:p-6 text-center transition-all hover:border-cyan-400 hover:bg-cyan-500/10 active:scale-98 cursor-pointer min-h-[140px]"
            >
              <div className="mb-2.5 flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-500 to-emerald-500 text-white shadow-lg shadow-cyan-500/25 group-hover:scale-105 transition-transform">
                <Camera className="w-6 h-6 sm:w-7 sm:h-7" />
              </div>
              <p className="text-sm font-black font-condensed tracking-wider uppercase text-white">
                Tomar foto ahora
              </p>
              <p className="text-xs text-neutral-400 mt-0.5">
                Abre la cámara de tu celular
              </p>
              <span className="mt-2.5 text-[10px] font-bold uppercase tracking-widest text-cyan-300 bg-cyan-500/20 px-2.5 py-0.5 rounded-full">
                Cámara en vivo
              </span>
            </button>

            {/* Botón 2: Subir de galería */}
            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              className="group flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-white/15 bg-white/[0.03] p-5 sm:p-6 text-center transition-all hover:border-white/30 hover:bg-white/[0.06] active:scale-98 cursor-pointer min-h-[140px]"
            >
              <div className="mb-2.5 flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 text-white shadow-lg shadow-indigo-500/25 group-hover:scale-105 transition-transform">
                <ImageIcon className="w-6 h-6 sm:w-7 sm:h-7" />
              </div>
              <p className="text-sm font-black font-condensed tracking-wider uppercase text-white">
                Subir de la galería
              </p>
              <p className="text-xs text-neutral-400 mt-0.5">
                Fotos guardadas o anteriores
              </p>
              <span className="mt-2.5 text-[10px] font-bold uppercase tracking-widest text-indigo-300 bg-indigo-500/20 px-2.5 py-0.5 rounded-full">
                Galería
              </span>
            </button>
          </div>

          <p className="text-center text-[11px] font-semibold text-neutral-500 uppercase tracking-wider pt-1">
            📸 Puedes subir hasta 4 fotos para máxima precisión nutricional
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {/* Thumbnails Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {imagesBase64.map((img, i) => (
              <div key={i} className="relative rounded-2xl overflow-hidden border border-white/10 group aspect-video sm:aspect-square">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={img}
                  alt={`Preview ${i + 1}`}
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => removeImage(i)}
                  aria-label="Eliminar imagen"
                  className="absolute top-1.5 right-1.5 rounded-full bg-black/75 p-1.5 text-white hover:bg-rose-600 transition-colors shadow-md"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
                <div className="absolute bottom-1 left-1.5 bg-black/70 px-1.5 py-0.5 rounded text-[9px] font-mono text-white/80">
                  #{i + 1}
                </div>
              </div>
            ))}
            {imagesBase64.length < 4 && !analysis && (
              <div className="flex flex-col gap-1.5 aspect-video sm:aspect-square justify-center">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-cyan-500/30 bg-cyan-500/5 hover:bg-cyan-500/15 text-cyan-300 text-xs font-bold uppercase tracking-wider"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>+ Cámara</span>
                </button>
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/10 bg-white/5 hover:bg-white/10 text-neutral-300 text-xs font-bold uppercase tracking-wider"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>+ Galería</span>
                </button>
              </div>
            )}
          </div>

          {/* Guided context details (only before analysis) */}
          {!analysis && (
            <div className="space-y-3 pt-1">
              {/* Header with clear all button */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-black font-condensed tracking-wider uppercase text-neutral-200">
                  <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Detalles guiados (opcional)</span>
                </div>

                {userDescription && (
                  <button
                    type="button"
                    onClick={clearGuidedContext}
                    className="flex items-center gap-1 text-[11px] font-semibold text-neutral-400 hover:text-rose-400 transition-colors"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Limpiar</span>
                  </button>
                )}
              </div>

              {/* Notes + Voice Dictation (Clean, responsive layout) */}
              <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="food-notes-textarea"
                    className="text-xs font-bold font-condensed tracking-wider uppercase text-neutral-300 flex items-center gap-1.5"
                  >
                    <span>Descripción o notas</span>
                    <span className="text-[10px] font-normal lowercase text-neutral-400">
                      (escribe o dicta)
                    </span>
                  </label>

                  <button
                    type="button"
                    onClick={toggleVoiceDictation}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold uppercase tracking-wider transition-all shadow-sm ${
                      isListening
                        ? "bg-rose-500 text-white shadow-rose-500/30 animate-pulse scale-105"
                        : "bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/30 active:scale-95"
                    }`}
                  >
                    {isListening ? (
                      <>
                        <MicOff className="w-3.5 h-3.5" />
                        <span>Detener</span>
                      </>
                    ) : (
                      <>
                        <Mic className="w-3.5 h-3.5" />
                        <span>Dictar</span>
                      </>
                    )}
                  </button>
                </div>

                <textarea
                  id="food-notes-textarea"
                  ref={textareaRef}
                  value={freeNotes}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFreeNotes(val);
                    updateCompiledDescription({ notes: val });
                    if (voiceError) setVoiceError(null);
                  }}
                  placeholder="Ej: 150g pechuga a la plancha, 1 taza de arroz blanco, ensalada con aceite de oliva..."
                  rows={2}
                  className="w-full rounded-xl border border-white/10 bg-black/40 p-2.5 text-xs text-white placeholder:text-neutral-500 focus:border-cyan-500 focus:outline-none focus:ring-1 focus:ring-cyan-500 resize-none transition-all"
                />

                {isListening && (
                  <div className="flex items-center gap-2 text-[11px] font-semibold text-rose-400 animate-pulse">
                    <span className="h-2 w-2 rounded-full bg-rose-500" />
                    <span>Escuchando... habla y se transcribirá automáticamente</span>
                  </div>
                )}

                {voiceError && !isListening && (
                  <div className="flex items-start gap-2 p-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 text-[11px]">
                    <span className="flex-1">{voiceError}</span>
                    <button
                      type="button"
                      onClick={() => setVoiceError(null)}
                      className="text-neutral-400 hover:text-white"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>

              {/* Quick shortcut pills (Cocción, Porción, Extras) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[11px] font-bold font-condensed tracking-wider uppercase text-neutral-400 flex items-center gap-1.5">
                    <Sliders className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Atajos rápidos</span>
                  </span>
                  {(cookingMethod || oilLevel || proteinPortion || carbPortion || fatPortion || drinkChoice || sauceChoice) && (
                    <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-400 bg-cyan-500/15 px-2 py-0.5 rounded-full">
                      Personalizado
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveDrawer(activeDrawer === "cooking" ? null : "cooking")}
                    className={`flex items-center justify-center gap-1 py-2 px-1.5 rounded-xl border text-[11px] sm:text-xs font-semibold transition-all min-h-[40px] ${
                      activeDrawer === "cooking"
                        ? "bg-amber-500 text-white border-amber-500 shadow-md shadow-amber-500/20"
                        : cookingMethod || oilLevel
                        ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
                        : "bg-white/5 text-neutral-300 border-white/10 hover:bg-white/10"
                    }`}
                  >
                    <Flame className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                    <span className="truncate">Cocción</span>
                    {(cookingMethod || oilLevel) && <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveDrawer(activeDrawer === "portions" ? null : "portions")}
                    className={`flex items-center justify-center gap-1 py-2 px-1.5 rounded-xl border text-[11px] sm:text-xs font-semibold transition-all min-h-[40px] ${
                      activeDrawer === "portions"
                        ? "bg-cyan-500 text-white border-cyan-500 shadow-md shadow-cyan-500/20"
                        : proteinPortion || carbPortion || fatPortion
                        ? "bg-cyan-500/20 text-cyan-300 border-cyan-500/40"
                        : "bg-white/5 text-neutral-300 border-white/10 hover:bg-white/10"
                    }`}
                  >
                    <Hand className="w-3.5 h-3.5 shrink-0 text-cyan-400" />
                    <span className="truncate">Porciones</span>
                    {(proteinPortion || carbPortion || fatPortion) && <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shrink-0" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveDrawer(activeDrawer === "drinks" ? null : "drinks")}
                    className={`flex items-center justify-center gap-1 py-2 px-1.5 rounded-xl border text-[11px] sm:text-xs font-semibold transition-all min-h-[40px] ${
                      activeDrawer === "drinks"
                        ? "bg-purple-500 text-white border-purple-500 shadow-md shadow-purple-500/20"
                        : drinkChoice || sauceChoice
                        ? "bg-purple-500/20 text-purple-300 border-purple-500/40"
                        : "bg-white/5 text-neutral-300 border-white/10 hover:bg-white/10"
                    }`}
                  >
                    <Utensils className="w-3.5 h-3.5 shrink-0 text-purple-400" />
                    <span className="truncate">Bebida/Extra</span>
                    {(drinkChoice || sauceChoice) && <span className="w-1.5 h-1.5 rounded-full bg-purple-400 shrink-0" />}
                  </button>
                </div>

                {/* Drawers */}
                {activeDrawer === "cooking" && (
                  <div className="p-3 rounded-2xl bg-white/[0.04] border border-amber-500/30 space-y-2.5 animate-in fade-in duration-200">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-amber-400 uppercase tracking-wider">
                        Método de cocción
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveDrawer(null)}
                        className="text-[10px] text-neutral-400 hover:text-white"
                      >
                        ✕ Cerrar
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { id: "Sartén / Plancha", icon: "🍳" },
                        { id: "Airfryer / Horno", icon: "💨" },
                        { id: "Hervido / Vapor", icon: "💧" },
                        { id: "Frito / Rebozado", icon: "🍟" },
                        { id: "Crudo / Fresco", icon: "🥗" },
                      ].map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            const next = cookingMethod === item.id ? null : item.id;
                            setCookingMethod(next);
                            updateCompiledDescription({ cooking: next });
                          }}
                          className={`px-2.5 py-1.5 rounded-xl text-xs font-medium transition-all flex items-center gap-1.5 ${
                            cookingMethod === item.id
                              ? "bg-amber-500 text-white font-bold shadow-md shadow-amber-500/20"
                              : "bg-white/5 hover:bg-white/10 text-neutral-300"
                          }`}
                        >
                          <span>{item.icon}</span>
                          <span>{item.id}</span>
                        </button>
                      ))}
                    </div>

                    <div className="pt-2 border-t border-white/5">
                      <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block mb-1">
                        Aceite / Grasa añadida:
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          { id: "Sin aceite (0 kcal)", label: "🚫 Sin aceite" },
                          { id: "1 cdta aceite (+45 kcal)", label: "🥄 1 cdta" },
                          { id: "1 cda aceite (+120 kcal)", label: "🥣 1 cda" },
                          { id: "Mantequilla (+100 kcal)", label: "🧈 Mantequilla" },
                        ].map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              const next = oilLevel === item.id ? null : item.id;
                              setOilLevel(next);
                              updateCompiledDescription({ oil: next });
                            }}
                            className={`px-2 py-1 rounded-xl text-xs font-medium transition-all ${
                              oilLevel === item.id
                                ? "bg-amber-500 text-white font-bold shadow-md shadow-amber-500/20"
                                : "bg-white/5 hover:bg-white/10 text-neutral-300"
                            }`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {activeDrawer === "portions" && (
                  <div className="p-3 rounded-2xl bg-white/[0.04] border border-cyan-500/30 space-y-2.5 animate-in fade-in duration-200">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-cyan-400 uppercase tracking-wider">
                        Porciones visuales
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveDrawer(null)}
                        className="text-[10px] text-neutral-400 hover:text-white"
                      >
                        ✕ Cerrar
                      </button>
                    </div>

                    <div>
                      <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block mb-1">
                        🥩 Proteína (Palma):
                      </span>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        {[
                          { id: "½ Palma (~75g)", label: "½ Palma" },
                          { id: "1 Palma (~140g)", label: "1 Palma" },
                          { id: "1.5 Palmas (~200g)", label: "1.5 Palmas" },
                          { id: "2 Palmas (~280g)", label: "2 Palmas" },
                        ].map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              const next = proteinPortion === item.id ? null : item.id;
                              setProteinPortion(next);
                              updateCompiledDescription({ protein: next });
                            }}
                            className={`py-1.5 px-2 rounded-xl text-xs text-center font-medium transition-all ${
                              proteinPortion === item.id
                                ? "bg-cyan-500 text-white font-bold shadow-md shadow-cyan-500/20"
                                : "bg-white/5 hover:bg-white/10 text-neutral-300"
                            }`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider block mb-1">
                        🍚 Carbohidrato (Puño):
                      </span>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        {[
                          { id: "½ Puño (~90g)", label: "½ Puño" },
                          { id: "1 Puño (~160g)", label: "1 Puño" },
                          { id: "2 Puños (~320g)", label: "2 Puños" },
                          { id: "Cero carbohidratos", label: "🚫 Cero Carbos" },
                        ].map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              const next = carbPortion === item.id ? null : item.id;
                              setCarbPortion(next);
                              updateCompiledDescription({ carbs: next });
                            }}
                            className={`py-1.5 px-2 rounded-xl text-xs text-center font-medium transition-all ${
                              carbPortion === item.id
                                ? "bg-emerald-500 text-white font-bold shadow-md shadow-emerald-500/20"
                                : "bg-white/5 hover:bg-white/10 text-neutral-300"
                            }`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {activeDrawer === "drinks" && (
                  <div className="p-3 rounded-2xl bg-white/[0.04] border border-purple-500/30 space-y-2.5 animate-in fade-in duration-200">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-purple-400 uppercase tracking-wider">
                        Bebida y acompañamientos
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveDrawer(null)}
                        className="text-[10px] text-neutral-400 hover:text-white"
                      >
                        ✕ Cerrar
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { id: "Agua / Té (0 kcal)", label: "💧 Agua" },
                        { id: "Gaseosa Zero (0 kcal)", label: "🥤 Gaseosa Zero" },
                        { id: "Jugo natural (+90 kcal)", label: "🧃 Jugo" },
                        { id: "Cerveza (+150 kcal)", label: "🍺 Cerveza" },
                      ].map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            const next = drinkChoice === item.id ? null : item.id;
                            setDrinkChoice(next);
                            updateCompiledDescription({ drink: next });
                          }}
                          className={`px-2.5 py-1.5 rounded-xl text-xs font-medium transition-all ${
                            drinkChoice === item.id
                              ? "bg-purple-500 text-white font-bold shadow-md shadow-purple-500/20"
                              : "bg-white/5 hover:bg-white/10 text-neutral-300"
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Meal type selector and Analyze button */}
          {!analysis && (
            <div className="space-y-3 pt-2">
              <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold font-condensed tracking-wider uppercase text-neutral-300">
                    🍽️ Tipo de comida
                  </label>
                  <input
                    type="date"
                    value={scanDate}
                    onChange={(e) => setScanDate(e.target.value)}
                    className="text-xs font-mono font-bold bg-white/5 border border-white/10 rounded-lg px-2.5 py-1 text-white focus:outline-none focus:ring-1 focus:ring-cyan-500"
                  />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {Object.entries(MEAL_TYPES).map(([key, val]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setScanMealType(key)}
                      className={`rounded-xl px-2.5 py-2 text-xs font-bold transition-all border text-center flex items-center justify-center gap-1.5 min-h-[42px] ${
                        scanMealType === key
                          ? "bg-cyan-500/20 text-cyan-300 border-cyan-500/60 shadow-sm"
                          : "bg-white/5 text-neutral-400 border-white/5 hover:bg-white/10"
                      }`}
                    >
                      <span>{val.icon}</span>
                      <span>{val.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <Button
                onClick={handleAnalyze}
                fullWidth
                loading={analyzing}
                size="lg"
                className="py-4 min-h-[50px] font-condensed font-black tracking-widest uppercase bg-gradient-to-r from-cyan-500 via-emerald-500 to-teal-500 text-white shadow-xl shadow-cyan-500/25 text-sm sm:text-base"
              >
                🔍 Analizar comida con IA
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Hidden inputs for camera & gallery */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        multiple
        capture="environment"
        onChange={handleFileChange}
        className="hidden"
        aria-label="Tomar foto con cámara"
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleFileChange}
        className="hidden"
        aria-label="Subir foto desde galería"
      />

      {/* ─── 5. Analysis Result & Saving Form ─── */}
      {analysis && (
        <div className="space-y-4 animate-in fade-in duration-300">
          <Card className="border-cyan-500/30 bg-gradient-to-b from-cyan-500/10 via-white/[0.02] to-transparent p-4 sm:p-5 relative overflow-hidden shadow-xl">
            <div className="flex items-center justify-between mb-3 border-b border-white/10 pb-2.5">
              <div className="flex items-center gap-2">
                <span className="text-xl">✨</span>
                <h3 className="font-black text-base sm:text-lg text-white uppercase tracking-wider font-condensed">
                  Análisis completado
                </h3>
              </div>
              <span className="text-xs font-mono font-bold text-cyan-300 bg-cyan-500/20 px-2.5 py-0.5 rounded-full border border-cyan-500/30">
                {Math.round(analysis.confidence * 100)}% certeza
              </span>
            </div>

            <p className="text-xs sm:text-sm font-medium text-neutral-300 mb-4 leading-relaxed bg-black/40 p-3 rounded-xl border border-white/5">
              &quot;{analysis.description}&quot;
            </p>

            {/* Total Calories Highlight */}
            <div className="flex items-center justify-between p-3 rounded-2xl bg-black/40 border border-white/10 mb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-neutral-400">
                Calorías Totales
              </span>
              <div className="flex items-baseline gap-1.5">
                <span className="text-2xl sm:text-3xl font-black font-condensed tracking-tight text-amber-400 font-mono">
                  {analysis.nutritionalInfo.calories}
                </span>
                <span className="text-xs font-bold uppercase text-neutral-400">kcal</span>
              </div>
            </div>

            {/* Macronutrients Grid (Clean, responsive, never overflow) */}
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 mb-4">
              <div className="text-center p-2.5 bg-black/30 rounded-xl border border-white/5">
                <p className="text-base sm:text-lg font-black font-mono text-cyan-300">
                  {analysis.nutritionalInfo.protein}g
                </p>
                <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 mt-0.5">Proteína</p>
              </div>
              <div className="text-center p-2.5 bg-black/30 rounded-xl border border-white/5">
                <p className="text-base sm:text-lg font-black font-mono text-amber-300">
                  {analysis.nutritionalInfo.carbs}g
                </p>
                <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 mt-0.5">Carbos</p>
              </div>
              <div className="text-center p-2.5 bg-black/30 rounded-xl border border-white/5">
                <p className="text-base sm:text-lg font-black font-mono text-rose-300">
                  {analysis.nutritionalInfo.fat}g
                </p>
                <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 mt-0.5">Grasas</p>
              </div>
              <div className="text-center p-2.5 bg-black/30 rounded-xl border border-white/5">
                <p className="text-base sm:text-lg font-black font-mono text-emerald-300">
                  {analysis.nutritionalInfo.fiber}g
                </p>
                <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 mt-0.5">Fibra</p>
              </div>
              <div className="text-center p-2.5 bg-black/30 rounded-xl border border-white/5 col-span-2 sm:col-span-1">
                <p className="text-base sm:text-lg font-black font-mono text-purple-300">
                  {analysis.nutritionalInfo.sugar}g
                </p>
                <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400 mt-0.5">Azúcar</p>
              </div>
            </div>

            {/* Foods pills */}
            {analysis.foods.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1 border-t border-white/5">
                {analysis.foods.map((food, i) => (
                  <span
                    key={i}
                    className="rounded-full bg-white/5 px-2.5 py-1 text-xs font-semibold text-neutral-200 border border-white/10"
                  >
                    {food}
                  </span>
                ))}
              </div>
            )}
          </Card>

          {/* AI Recommendation Card */}
          {analysis.recommendation && (
            <Card
              className={`p-3.5 sm:p-4 rounded-2xl ${GOAL_RATING_CONFIG[analysis.goalRating || "buena"].bgColor} border border-white/10 shadow-lg`}
            >
              <div className="flex items-center gap-2 mb-2">
                <span className="text-lg">
                  {GOAL_RATING_CONFIG[analysis.goalRating || "buena"].icon}
                </span>
                <h4
                  className={`text-xs font-black uppercase tracking-wider ${GOAL_RATING_CONFIG[analysis.goalRating || "buena"].color}`}
                >
                  Para tu objetivo: {GOAL_RATING_CONFIG[analysis.goalRating || "buena"].label}
                </h4>
              </div>
              <p className="text-xs sm:text-sm font-medium text-neutral-200 leading-relaxed">
                {analysis.recommendation}
              </p>
            </Card>
          )}

          {/* Save form (Thumb-friendly & responsive) */}
          <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3.5">
            <h4 className="text-xs font-black font-condensed tracking-wider uppercase text-neutral-300 flex items-center gap-1.5">
              <span>📝 Confirmar y guardar</span>
            </h4>

            <Input
              label="Nombre de la comida"
              placeholder="Ej: Pechuga con arroz"
              value={scanName}
              onChange={(e) => setScanName(e.target.value)}
            />

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold font-condensed tracking-wider uppercase text-neutral-300">
                  Tipo de comida
                </label>
                <input
                  type="date"
                  value={scanDate}
                  onChange={(e) => setScanDate(e.target.value)}
                  className="text-xs font-mono font-bold bg-white/5 border border-white/10 rounded-lg px-2.5 py-1 text-white focus:outline-none focus:ring-1 focus:ring-cyan-500"
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {Object.entries(MEAL_TYPES).map(([key, val]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setScanMealType(key)}
                    className={`rounded-xl px-2.5 py-2 text-xs font-bold transition-all border text-center flex items-center justify-center gap-1.5 min-h-[42px] ${
                      scanMealType === key
                        ? "bg-cyan-500/20 text-cyan-300 border-cyan-500/60 shadow-sm"
                        : "bg-white/5 text-neutral-400 border-white/5 hover:bg-white/10"
                    }`}
                  >
                    <span>{val.icon}</span>
                    <span>{val.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {error && <p className="text-xs font-semibold text-rose-400">{error}</p>}

            <div className="sticky bottom-0 z-20 -mx-1 px-1 pt-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-[#0e1015] via-[#0e1015]/95 to-transparent space-y-2">
              <Button
                fullWidth
                loading={savingFromScan}
                onClick={handleSaveFromScan}
                size="lg"
                className="py-4 min-h-[52px] font-condensed font-black tracking-widest uppercase bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 text-white shadow-xl shadow-emerald-500/25 text-sm sm:text-base active:scale-98"
              >
                <Check className="w-5 h-5 mr-1.5" />
                <span>Guardar comida en el diario</span>
              </Button>

              <button
                type="button"
                onClick={() => {
                  setAnalysis(null);
                  setImagesBase64([]);
                  setUserDescription("");
                  setScanName("");
                }}
                className="w-full py-2 text-center text-xs font-bold uppercase tracking-wider text-neutral-400 hover:text-white transition-colors"
              >
                🔄 Escanear otro plato
              </button>
            </div>
          </div>
        </div>
      )}

      {error && !analysis && <p className="text-xs font-semibold text-rose-400">{error}</p>}
    </div>
  );
}
