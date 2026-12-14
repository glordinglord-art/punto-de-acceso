"use client";

import { useState, useEffect } from "react";
import { Users, Check, Loader2, ChevronDown } from "lucide-react";
import { toast } from "react-hot-toast";
import { useAuth } from "@/features/auth/hooks/useAuth";
import { clientsService } from "@/features/clients/services/clients.service";
import { cn } from "@/shared/lib/utils";

interface CoachItem {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string | null;
  role: string;
}

interface ShareClientCoachesCardProps {
  clientId: string;
  clientName: string;
}

export function ShareClientCoachesCard({
  clientId,
  clientName,
}: ShareClientCoachesCardProps) {
  const { user } = useAuth();
  const [coaches, setCoaches] = useState<CoachItem[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!clientId || !user?.id) return;

    Promise.all([
      clientsService.getCoaches(),
      clientsService.getSharedCoaches(clientId, user.id),
    ])
      .then(([coachesRes, sharedRes]) => {
        if (cancelled) return;
        const allCoaches = (coachesRes.data || []).filter(
          (c) => c.id !== user.id,
        );
        setCoaches(allCoaches);
        setSelectedIds(sharedRes.data || []);
      })
      .catch(() => {
        if (!cancelled) {
          setCoaches([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [clientId, user?.id]);

  const toggleCoach = async (coach: CoachItem) => {
    if (!user?.id || savingId) return;
    const isShared = selectedIds.includes(coach.id);
    const nextIds = isShared
      ? selectedIds.filter((id) => id !== coach.id)
      : [...selectedIds, coach.id];

    // Optimistic update
    setSelectedIds(nextIds);
    setSavingId(coach.id);
    try {
      await clientsService.shareWithCoaches(clientId, {
        trainerId: user.id,
        coachIds: nextIds,
      });
      toast.success(
        isShared
          ? `Se quitó el acceso a ${coach.name}`
          : `${clientName} compartido con ${coach.name} ✓`,
      );
    } catch {
      setSelectedIds(selectedIds);
      toast.error("No se pudo actualizar el acceso");
    } finally {
      setSavingId(null);
    }
  };

  if (loading || coaches.length === 0) return null;

  return (
    <div className="rounded-2xl border border-neutral-200 dark:border-white/10 bg-neutral-50 dark:bg-white/[0.02] overflow-hidden">
      {/* Compact Collapsible Trigger (Hidden by default until needed) */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-white/[0.03] transition cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Users className="w-4 h-4 text-cyan-400 shrink-0" />
          <span className="text-xs font-bold text-neutral-900 dark:text-white truncate">
            Compartir con otros Coaches
          </span>
          {selectedIds.length > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-[10px] font-bold text-cyan-400 shrink-0">
              {selectedIds.length} activo{selectedIds.length > 1 ? "s" : ""}
            </span>
          )}
        </div>
        <ChevronDown
          className={cn(
            "w-4 h-4 text-neutral-400 transition-transform duration-200 shrink-0",
            isOpen && "rotate-180 text-cyan-400",
          )}
        />
      </button>

      {/* Vertical List of Coaches */}
      {isOpen && (
        <div className="px-3.5 pb-3 pt-1 border-t border-neutral-200 dark:border-white/[0.06] space-y-1.5">
          {coaches.map((coach) => {
            const active = selectedIds.includes(coach.id);
            const busy = savingId === coach.id;
            return (
              <button
                key={coach.id}
                type="button"
                disabled={busy}
                onClick={() => toggleCoach(coach)}
                className={cn(
                  "w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border text-left text-xs font-bold transition-all cursor-pointer active:scale-[0.99]",
                  active
                    ? "bg-cyan-400/15 text-cyan-300 border-cyan-400/40"
                    : "bg-white dark:bg-white/[0.03] border-neutral-200 dark:border-white/10 text-neutral-700 dark:text-neutral-300 hover:border-cyan-400/30",
                )}
              >
                <div className="min-w-0">
                  <p className="truncate font-bold">{coach.name}</p>
                  <p className="text-[10px] font-normal text-neutral-400 truncate">
                    {coach.email}
                  </p>
                </div>

                <div
                  className={cn(
                    "w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition",
                    active
                      ? "bg-cyan-400 border-cyan-300 text-slate-950"
                      : "border-neutral-400/40",
                  )}
                >
                  {busy ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : active ? (
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
