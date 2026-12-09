'use client';

import { useState, useMemo } from 'react';
import { VitalFitLogo } from '@/shared/components/ui/VitalFitLogo';
import { useAuth } from '@/features/auth/hooks/useAuth';
import {
  X,
  Building2,
  Copy,
  Check,
  ShieldCheck,
  Calendar,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { toast } from 'react-hot-toast';

export type GymPlanTier = 'basico_gym' | 'pro_hibrido' | 'elite_vip';

interface GymCarnetModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentTier?: GymPlanTier;
  onSelectTier?: (tier: GymPlanTier) => void;
}

/**
 * Generates a deterministic, clean visual matrix derived from the athlete's real member ID
 * so every athlete gets their own unique verification pattern on their digital pass.
 */
function buildDeterministicMatrix(seedStr: string, size = 13): boolean[][] {
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i += 1) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const grid: boolean[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => false),
  );

  const isFinderZone = (r: number, c: number) =>
    (r < 4 && c < 4) ||
    (r < 4 && c >= size - 4) ||
    (r >= size - 4 && c < 4);

  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (isFinderZone(r, c)) continue;
      hash ^= (r * 31 + c * 17) & 0xff;
      hash = Math.imul(hash, 16777619);
      grid[r][c] = (hash >>> 3) % 2 === 0;
    }
  }
  return grid;
}

export function GymCarnetModal({
  isOpen,
  onClose,
}: GymCarnetModalProps) {
  const { user } = useAuth();
  const [copied, setCopied] = useState(false);
  const [nowMs] = useState<number>(() => Date.now());

  const athleteCode = useMemo(
    () => `VF-${(user?.id || 'LABS2026').slice(0, 8).toUpperCase()}`,
    [user?.id],
  );

  const matrix = useMemo(
    () => buildDeterministicMatrix(`${athleteCode}:${user?.email || ''}`, 13),
    [athleteCode, user?.email],
  );

  const anamnesis =
    user?.anamnesisData && typeof user.anamnesisData === 'object'
      ? (user.anamnesisData as {
          cycleStatus?: string;
          discoveryCompletedAt?: string;
          heroPact?: { startDate?: string };
        })
      : {};

  const startStr =
    anamnesis.heroPact?.startDate ||
    anamnesis.discoveryCompletedAt?.slice(0, 10);

  const dayNumber = startStr
    ? Math.min(
        90,
        Math.max(
          1,
          Math.floor(
            (nowMs - new Date(startStr).getTime()) / (1000 * 60 * 60 * 24),
          ) + 1,
        ),
      )
    : 1;

  const copyCode = () => {
    navigator.clipboard.writeText(athleteCode);
    setCopied(true);
    toast.success('Código de atleta copiado');
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-[80] bg-black/85 backdrop-blur-md"
          />

          {/* Apple-Wallet Style Bottom Sheet on Mobile / Centered Pass on Desktop */}
          <motion.div
            initial={{ y: '100%', opacity: 0.7 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0 }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
            className="fixed z-[85] inset-x-0 bottom-0 sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2 w-full max-w-sm mx-auto bg-[#0a0d14] border-t sm:border border-cyan-500/30 rounded-t-[32px] sm:rounded-[32px] p-5 pb-[max(1.75rem,env(safe-area-inset-bottom))] shadow-[0_-20px_70px_rgba(0,0,0,0.95)] text-white overflow-hidden"
          >
            {/* Mobile Drag Pill */}
            <div className="flex justify-center pb-3 sm:hidden">
              <div className="h-1.5 w-11 rounded-full bg-white/15" />
            </div>

            {/* Header */}
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <VitalFitLogo size="sm" showGlow glowIntensity="high" />
                <div>
                  <h3 className="font-display font-black text-base tracking-wide uppercase text-white leading-tight">
                    Pase del Centro Físico
                  </h3>
                  <p className="text-[10px] font-mono text-cyan-400 uppercase tracking-widest">
                    Check-In & Identificación Atleta
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center text-neutral-300 hover:text-white transition cursor-pointer active:scale-95"
                aria-label="Cerrar pase"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Wallet Pass Card */}
            <div className="relative rounded-[26px] bg-gradient-to-b from-[#131826] to-[#0b0e15] border border-cyan-400/35 p-5 shadow-2xl space-y-4">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-emerald-400 font-bold">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  Atleta Activo
                </span>

                <span className="inline-flex items-center gap-1 text-[10px] font-mono font-black px-2.5 py-0.5 rounded-full bg-cyan-400/15 text-cyan-300 border border-cyan-400/30">
                  <Calendar className="w-3 h-3" />
                  DÍA {dayNumber}/90
                </span>
              </div>

              {/* Centered Crisp Pass QR Matrix */}
              <div className="flex flex-col items-center justify-center py-2">
                <div className="p-3.5 rounded-2xl bg-white shadow-[0_0_30px_rgba(0,240,255,0.2)]">
                  <svg
                    width="156"
                    height="156"
                    viewBox="0 0 130 130"
                    className="w-36 h-36 text-slate-950"
                  >
                    {/* 3 Standard QR Finder Corners */}
                    <rect x="4" y="4" width="30" height="30" rx="5" fill="#07080b" />
                    <rect x="9" y="9" width="20" height="20" rx="3" fill="#ffffff" />
                    <rect x="14" y="14" width="10" height="10" rx="1.5" fill="#07080b" />

                    <rect x="96" y="4" width="30" height="30" rx="5" fill="#07080b" />
                    <rect x="101" y="9" width="20" height="20" rx="3" fill="#ffffff" />
                    <rect x="106" y="14" width="10" height="10" rx="1.5" fill="#07080b" />

                    <rect x="4" y="96" width="30" height="30" rx="5" fill="#07080b" />
                    <rect x="9" y="101" width="20" height="20" rx="3" fill="#ffffff" />
                    <rect x="14" y="106" width="10" height="10" rx="1.5" fill="#07080b" />

                    {/* Unique Athlete Data Matrix */}
                    {matrix.map((row, r) =>
                      row.map((cell, c) =>
                        cell ? (
                          <rect
                            key={`${r}-${c}`}
                            x={4 + c * 9.5}
                            y={4 + r * 9.5}
                            width="7.2"
                            height="7.2"
                            rx="1.5"
                            fill="#07080b"
                          />
                        ) : null,
                      ),
                    )}
                  </svg>
                </div>

                <button
                  type="button"
                  onClick={copyCode}
                  className="mt-3 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/12 border border-white/10 text-xs font-mono font-bold text-white transition active:scale-95 cursor-pointer"
                >
                  <span>{athleteCode}</span>
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-cyan-300" />
                  )}
                </button>
              </div>

              {/* Athlete & Center Footer */}
              <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-wider text-neutral-400 font-bold">
                    Titular
                  </p>
                  <p className="font-display font-black text-base text-white truncate">
                    {user?.name || 'Atleta Vital Fit'}
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <p className="text-[10px] uppercase tracking-wider text-neutral-400 font-bold flex items-center justify-end gap-1">
                    <Building2 className="w-3 h-3 text-cyan-400" />
                    Sede Física
                  </p>
                  <p className="text-xs font-bold text-cyan-300">
                    {(user as { branchName?: string | null; gymName?: string | null } | null)?.branchName ||
                      (user as { gymName?: string | null } | null)?.gymName ||
                      'Vital Fit Center'}
                  </p>
                </div>
              </div>
            </div>

            <p className="mt-3.5 text-center text-[11px] text-neutral-400 flex items-center justify-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span>Muestra este código en recepción al ingresar al centro.</span>
            </p>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
