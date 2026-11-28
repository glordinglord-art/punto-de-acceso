import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

import { AuthUser, RegisterPayload, setApiOrigin, vitalApi } from '@/lib/api';
import { deleteStorageItem, getStorageItem, setStorageItem } from '@/lib/storage';

export type MealCategory = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export type PlanId = 'routine_only' | 'semi_personalized';

export interface MealEntry {
  id: string;
  name: string;
  portion: string;
  mealType: MealCategory;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  time: string;
}

export interface WorkoutItem {
  id: string;
  name: string;
  sets: string;
  muscle: string;
  done: boolean;
}

interface VitalFitContextValue {
  user: AuthUser | null;
  token: string | null;
  isDemo: boolean;
  isAuthenticated: boolean;
  isLoadingAuth: boolean;
  apiOrigin: string;
  selectedPlan: PlanId;
  userName: string;
  goalLabel: string;
  calorieGoal: number;
  proteinGoal: number;
  carbsGoal: number;
  fatsGoal: number;
  waterCups: number;
  waterGoal: number;
  meals: MealEntry[];
  workouts: WorkoutItem[];
  totals: {
    calories: number;
    protein: number;
    carbs: number;
    fats: number;
  };
  login: (email: string, password: string) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  enterDemoMode: () => Promise<void>;
  logout: () => Promise<void>;
  selectPlan: (plan: PlanId) => Promise<void>;
  updateApiOrigin: (origin: string) => Promise<void>;
  addMeal: (meal: Omit<MealEntry, 'id' | 'time'>) => Promise<void>;
  removeMeal: (id: string) => Promise<void>;
  toggleWorkout: (id: string) => void;
  addWaterCup: () => void;
  removeWaterCup: () => void;
  updateCalorieGoal: (kcal: number) => void;
}

const STORAGE_TOKEN = 'vf_token';
const STORAGE_USER = 'vf_user';
const STORAGE_PLAN = 'vf_plan';
const STORAGE_API = 'vf_api_url';

const INITIAL_MEALS: MealEntry[] = [
  {
    id: 'm1',
    name: 'Huevos revueltos con avena',
    portion: '2 huevos + 50g avena',
    mealType: 'breakfast',
    calories: 410,
    protein: 26,
    carbs: 42,
    fats: 14,
    time: '08:15',
  },
  {
    id: 'm2',
    name: 'Pechuga a la plancha con arroz',
    portion: '180g pollo + 150g arroz',
    mealType: 'lunch',
    calories: 560,
    protein: 48,
    carbs: 58,
    fats: 12,
    time: '13:30',
  },
  {
    id: 'm3',
    name: 'Yogur griego con frutos rojos',
    portion: '170g yogur + 60g berries',
    mealType: 'snack',
    calories: 185,
    protein: 16,
    carbs: 18,
    fats: 4,
    time: '17:00',
  },
];

const INITIAL_WORKOUTS: WorkoutItem[] = [
  { id: 'w1', name: 'Press banca con mancuernas', sets: '4 x 10 reps', muscle: 'Pecho', done: true },
  { id: 'w2', name: 'Remo con barra', sets: '4 x 10 reps', muscle: 'Espalda', done: true },
  { id: 'w3', name: 'Elevaciones laterales', sets: '3 x 15 reps', muscle: 'Hombros', done: false },
  { id: 'w4', name: 'Plancha abdominal', sets: '3 x 45 seg', muscle: 'Core', done: false },
];

const VitalFitContext = createContext<VitalFitContextValue | null>(null);

export function VitalFitProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isDemo, setIsDemo] = useState(true);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [apiOrigin, setApiOriginState] = useState(
    process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000',
  );
  const [selectedPlan, setSelectedPlan] = useState<PlanId>('semi_personalized');
  const [calorieGoal, setCalorieGoal] = useState(2150);
  const [proteinGoal, setProteinGoal] = useState(150);
  const [carbsGoal, setCarbsGoal] = useState(220);
  const [fatsGoal, setFatsGoal] = useState(65);
  const [waterCups, setWaterCups] = useState(5);
  const [waterGoal] = useState(8);
  const [meals, setMeals] = useState<MealEntry[]>(INITIAL_MEALS);
  const [workouts, setWorkouts] = useState<WorkoutItem[]>(INITIAL_WORKOUTS);

  const syncUserGoals = (u: AuthUser | null) => {
    if (!u) return;
    if (u.targetCalories) setCalorieGoal(u.targetCalories);
    if (u.targetProtein) setProteinGoal(Math.round(u.targetProtein));
    if (u.targetCarbs) setCarbsGoal(Math.round(u.targetCarbs));
    if (u.targetFats) setFatsGoal(Math.round(u.targetFats));
  };

  const loadRemoteData = async (u: AuthUser, jwt: string) => {
    try {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      const end = new Date();
      end.setHours(23, 59, 59, 999);

      const [mealsRes, routinesRes] = await Promise.all([
        vitalApi.getMealsByRange(u.id, start.toISOString(), end.toISOString(), jwt),
        vitalApi.getRoutinesByClient(u.id, jwt).catch(() => null),
      ]);

      if (Array.isArray(mealsRes?.data)) {
        setMeals(
          mealsRes.data.map((m, idx) => ({
            id: m.id || `remote-${idx}`,
            name: m.name,
            portion: m.description || 'Porción registrada',
            mealType: m.mealType,
            calories: Number(m.calories) || 0,
            protein: Number(m.protein) || 0,
            carbs: Number(m.carbs) || 0,
            fats: Number(m.fats) || 0,
            time: m.createdAt
              ? new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              : 'Hoy',
          })),
        );
      }

      const activeRoutine = routinesRes?.data?.find((r) => r.isActive) || routinesRes?.data?.[0];
      const firstDayExercises = activeRoutine?.days?.[0]?.exercises;
      if (firstDayExercises && firstDayExercises.length > 0) {
        setWorkouts(
          firstDayExercises.map((ex, idx) => ({
            id: ex.id || `ex-${idx}`,
            name: ex.name,
            sets: `${ex.sets || 3} x ${ex.reps || '10-12'}`,
            muscle: ex.muscleGroup || 'General',
            done: false,
          })),
        );
      }
    } catch {
      // Keep local/empty fallback if backend is unreachable
    }
  };

  useEffect(() => {
    (async () => {
      try {
        const [savedApi, savedPlan, savedToken, savedUser] = await Promise.all([
          getStorageItem(STORAGE_API),
          getStorageItem(STORAGE_PLAN),
          getStorageItem(STORAGE_TOKEN),
          getStorageItem(STORAGE_USER),
        ]);

        if (savedApi) {
          setApiOrigin(savedApi);
          setApiOriginState(savedApi);
        }
        if (savedPlan === 'routine_only' || savedPlan === 'semi_personalized') {
          setSelectedPlan(savedPlan);
        }
        if (savedToken && savedUser) {
          const parsedUser = JSON.parse(savedUser) as AuthUser;
          setToken(savedToken);
          setUser(parsedUser);
          setIsDemo(false);
          syncUserGoals(parsedUser);
          await loadRemoteData(parsedUser, savedToken);
        }
      } finally {
        setIsLoadingAuth(false);
      }
    })();
  }, []);

  const login = async (email: string, password: string) => {
    const res = await vitalApi.login(email.trim().toLowerCase(), password);
    const { accessToken, user: loggedUser } = res.data;
    await Promise.all([
      setStorageItem(STORAGE_TOKEN, accessToken),
      setStorageItem(STORAGE_USER, JSON.stringify(loggedUser)),
    ]);
    setToken(accessToken);
    setUser(loggedUser);
    setIsDemo(false);
    syncUserGoals(loggedUser);
    await loadRemoteData(loggedUser, accessToken);
  };

  const register = async (payload: RegisterPayload) => {
    const res = await vitalApi.register({
      ...payload,
      email: payload.email.trim().toLowerCase(),
    });
    const { accessToken, user: registeredUser } = res.data;
    await Promise.all([
      setStorageItem(STORAGE_TOKEN, accessToken),
      setStorageItem(STORAGE_USER, JSON.stringify(registeredUser)),
    ]);
    setToken(accessToken);
    setUser(registeredUser);
    setIsDemo(false);
    syncUserGoals(registeredUser);
    await loadRemoteData(registeredUser, accessToken);
  };

  const enterDemoMode = async () => {
    await Promise.all([deleteStorageItem(STORAGE_TOKEN), deleteStorageItem(STORAGE_USER)]);
    setToken(null);
    setUser(null);
    setIsDemo(true);
    setMeals(INITIAL_MEALS);
    setWorkouts(INITIAL_WORKOUTS);
  };

  const logout = async () => {
    await Promise.all([deleteStorageItem(STORAGE_TOKEN), deleteStorageItem(STORAGE_USER)]);
    setToken(null);
    setUser(null);
    setIsDemo(true);
    setMeals(INITIAL_MEALS);
    setWorkouts(INITIAL_WORKOUTS);
  };

  const selectPlan = async (plan: PlanId) => {
    setSelectedPlan(plan);
    await setStorageItem(STORAGE_PLAN, plan);
  };

  const updateApiOrigin = async (origin: string) => {
    const clean = origin.trim();
    setApiOrigin(clean || null);
    setApiOriginState(clean || 'http://localhost:3000');
    if (clean) {
      await setStorageItem(STORAGE_API, clean);
    } else {
      await deleteStorageItem(STORAGE_API);
    }
  };

  const totals = useMemo(() => {
    return meals.reduce(
      (acc, item) => ({
        calories: acc.calories + item.calories,
        protein: acc.protein + item.protein,
        carbs: acc.carbs + item.carbs,
        fats: acc.fats + item.fats,
      }),
      { calories: 0, protein: 0, carbs: 0, fats: 0 },
    );
  }, [meals]);

  const addMeal = async (meal: Omit<MealEntry, 'id' | 'time'>) => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const optimisticId = `m-${Date.now()}`;

    setMeals((prev) => [
      ...prev,
      {
        ...meal,
        id: optimisticId,
        time: `${hh}:${mm}`,
      },
    ]);

    if (!isDemo && user && token) {
      try {
        const res = await vitalApi.createMeal(
          user.id,
          {
            name: meal.name,
            description: meal.portion,
            mealType: meal.mealType,
            calories: meal.calories,
            protein: meal.protein,
            carbs: meal.carbs,
            fats: meal.fats,
            date: now.toISOString(),
          },
          token,
        );
        if (res?.data?.id) {
          setMeals((prev) =>
            prev.map((m) => (m.id === optimisticId ? { ...m, id: res.data.id! } : m)),
          );
        }
      } catch {
        // Optimistic entry stays visible locally
      }
    }
  };

  const removeMeal = async (id: string) => {
    setMeals((prev) => prev.filter((m) => m.id !== id));
    if (!isDemo && token && !id.startsWith('m-')) {
      vitalApi.deleteMeal(id, token).catch(() => {});
    }
  };

  const toggleWorkout = (id: string) => {
    setWorkouts((prev) => prev.map((w) => (w.id === id ? { ...w, done: !w.done } : w)));
  };

  const addWaterCup = () => setWaterCups((c) => Math.min(c + 1, 16));
  const removeWaterCup = () => setWaterCups((c) => Math.max(c - 1, 0));

  return (
    <VitalFitContext.Provider
      value={{
        user,
        token,
        isDemo,
        isAuthenticated: Boolean(user && token),
        isLoadingAuth,
        apiOrigin,
        selectedPlan,
        userName: user?.name || 'Atleta',
        goalLabel: user?.dietaryGoal || 'Definición saludable',
        calorieGoal,
        proteinGoal,
        carbsGoal,
        fatsGoal,
        waterCups,
        waterGoal,
        meals,
        workouts,
        totals,
        login,
        register,
        enterDemoMode,
        logout,
        selectPlan,
        updateApiOrigin,
        addMeal,
        removeMeal,
        toggleWorkout,
        addWaterCup,
        removeWaterCup,
        updateCalorieGoal: setCalorieGoal,
      }}>
      {children}
    </VitalFitContext.Provider>
  );
}

export function useVitalFit() {
  const ctx = useContext(VitalFitContext);
  if (!ctx) {
    throw new Error('useVitalFit debe usarse dentro de VitalFitProvider');
  }
  return ctx;
}
