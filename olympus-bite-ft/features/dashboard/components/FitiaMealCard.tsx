'use client';

import { Plus, Flame, Trash2, Utensils } from 'lucide-react';
import type { Meal } from '@/features/meals/types/meals.types';

interface FitiaMealCardProps {
  title: string;
  mealType: string;
  icon?: React.ReactNode;
  meals?: Meal[];
  onAdd: (mealType: string) => void;
  onDeleteMeal?: (mealId: string) => void;
  onViewMeal?: (meal: Meal) => void;
  customSummary?: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
  };
}

const MEAL_EMOJI: Record<string, string> = {
  breakfast: '🌅',
  lunch: '☀️',
  dinner: '🌙',
  snack: '⚡',
  supplement: '💊',
  meds: '💊',
};

export function FitiaMealCard({
  title,
  mealType,
  icon,
  meals = [],
  onAdd,
  onDeleteMeal,
  onViewMeal,
  customSummary,
}: FitiaMealCardProps) {
  const totals =
    customSummary ||
    meals.reduce(
      (acc, m) => ({
        calories: acc.calories + (m.calories || 0),
        protein: acc.protein + (m.protein || 0),
        carbs: acc.carbs + (m.carbs || 0),
        fat: acc.fat + (m.fat || 0),
      }),
      { calories: 0, protein: 0, carbs: 0, fat: 0 },
    );

  const emoji = MEAL_EMOJI[mealType] || '🍽️';

  // Compact 1-Row Thumb Card when empty (zero dead scroll on mobile!)
  if (meals.length === 0) {
    return (
      <div
        onClick={() => onAdd(mealType)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === 'Enter' && onAdd(mealType)}
        className="w-full rounded-[24px] bg-[#12141a] border border-white/[0.08] px-4 py-3.5 shadow-md flex items-center justify-between gap-3 transition active:scale-[0.98] cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-lg shrink-0">
            {icon || <span>{emoji}</span>}
          </div>
          <div className="min-w-0">
            <h3 className="font-display font-black text-base uppercase tracking-wide text-white truncate">
              {title}
            </h3>
            <p className="text-[11px] text-neutral-400">
              Toca para escanear foto o dictar
            </p>
          </div>
        </div>

        <span className="h-10 px-3.5 rounded-2xl bg-cyan-400/15 border border-cyan-400/35 text-cyan-300 font-black text-xs uppercase tracking-wider inline-flex items-center gap-1 shrink-0">
          <Plus className="w-4 h-4 stroke-[2.6]" />
          <span>Anotar</span>
        </span>
      </div>
    );
  }

  return (
    <div className="w-full rounded-[26px] bg-[#12141a] border border-white/[0.08] p-4 shadow-lg space-y-3">
      {/* Header Row with Quick + Button */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {icon || <span className="text-base">{emoji}</span>}
            <h3 className="font-display font-black text-base sm:text-lg uppercase tracking-wide text-white truncate">
              {title}
            </h3>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-neutral-400 font-mono mt-0.5 tabular-nums">
            <span className="flex items-center gap-1 font-bold text-amber-300">
              <Flame className="w-3.5 h-3.5 text-amber-400 fill-amber-400/30" />
              {totals.calories} kcal
            </span>
            <span>·</span>
            <span>
              {Math.round(totals.protein)}P · {Math.round(totals.carbs)}C ·{' '}
              {Math.round(totals.fat)}G
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onAdd(mealType)}
          className="w-10 h-10 rounded-2xl bg-white/[0.07] active:bg-white/15 border border-white/10 text-cyan-300 flex items-center justify-center shrink-0 transition active:scale-90 cursor-pointer"
          aria-label={`Agregar más a ${title}`}
        >
          <Plus className="w-5 h-5 stroke-[2.5]" />
        </button>
      </div>

      {/* Logged Foods List (Always-visible mobile delete button, no mouse-hover trap!) */}
      <div className="space-y-2">
        {meals.map((m) => (
          <div
            key={m.id}
            onClick={() => onViewMeal?.(m)}
            className="flex items-center justify-between p-2.5 rounded-2xl bg-white/[0.03] active:bg-white/[0.07] border border-white/[0.06] text-xs transition cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0 pr-2">
              {m.imageUrl || (m as { photoUrl?: string }).photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={m.imageUrl || (m as { photoUrl?: string }).photoUrl || ''}
                  alt={m.name}
                  className="w-11 h-11 rounded-xl object-cover bg-black/40 shrink-0 border border-white/10"
                />
              ) : (
                <div className="w-11 h-11 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center shrink-0 text-cyan-400">
                  <Utensils className="w-4 h-4" />
                </div>
              )}

              <div className="min-w-0">
                <p className="font-bold text-white truncate">{m.name}</p>
                <p className="text-[11px] text-neutral-400 font-mono tabular-nums">
                  <span className="text-amber-300 font-bold">
                    {m.calories} kcal
                  </span>{' '}
                  · {m.protein}g P · {m.carbs}g C · {m.fat}g G
                </p>
              </div>
            </div>

            {onDeleteMeal && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteMeal(m.id);
                }}
                className="w-9 h-9 rounded-xl text-neutral-400 hover:text-rose-400 active:text-rose-400 active:bg-rose-500/15 flex items-center justify-center shrink-0 transition cursor-pointer"
                aria-label="Eliminar alimento"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
