const DEFAULT_ORIGIN = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';

let customOrigin: string | null = null;

export function setApiOrigin(origin: string | null) {
  customOrigin = origin?.trim() || null;
}

export function getApiBase(): string {
  const raw = customOrigin || DEFAULT_ORIGIN;
  return raw.endsWith('/api/v1') ? raw : `${raw.replace(/\/$/, '')}/api/v1`;
}

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: string;
  targetCalories?: number | null;
  targetProtein?: number | null;
  targetCarbs?: number | null;
  targetFats?: number | null;
  weight?: number | null;
  height?: number | null;
  dietaryGoal?: string | null;
}

export interface LoginResult {
  accessToken: string;
  user: AuthUser;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  invitationCode: string;
  phone?: string;
}

export interface MealPayload {
  id?: string;
  name: string;
  description?: string;
  mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack';
  calories: number;
  protein: number;
  carbs: number;
  fat?: number;
  fats?: number;
  date?: string;
  createdAt?: string;
}

export interface AnalyzePhotoResult {
  name?: string;
  description?: string;
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  fats?: number;
  foods?: string[];
  recommendation?: string;
}

export interface RoutineExerciseDto {
  id?: string;
  name: string;
  sets?: number;
  reps?: string;
  muscleGroup?: string;
}

export interface RoutineDayDto {
  dayNumber?: number;
  name?: string;
  exercises?: RoutineExerciseDto[];
}

export interface RoutineDto {
  id: string;
  name: string;
  isActive?: boolean;
  days?: RoutineDayDto[];
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${getApiBase()}${path}`, {
    ...options,
    headers,
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = Array.isArray(json?.message)
      ? json.message.join(', ')
      : json?.message || `Error ${res.status} al conectar con VitalFit`;
    throw new Error(msg);
  }
  return json as T;
}

export const vitalApi = {
  get baseUrl() {
    return getApiBase();
  },

  login(email: string, password: string) {
    return request<ApiResponse<LoginResult>>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  register(payload: RegisterPayload) {
    return request<ApiResponse<LoginResult>>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getMealsByRange(userId: string, startDate: string, endDate: string, token?: string | null) {
    const query = `startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`;
    return request<ApiResponse<MealPayload[]>>(`/meals/user/${userId}/range?${query}`, {}, token);
  },

  createMeal(userId: string, meal: MealPayload, token?: string | null) {
    return request<ApiResponse<MealPayload>>(
      `/meals/${userId}`,
      {
        method: 'POST',
        body: JSON.stringify({
          name: meal.name,
          description: meal.description,
          mealType: meal.mealType,
          calories: meal.calories,
          protein: meal.protein,
          carbs: meal.carbs,
          fat: meal.fat ?? meal.fats ?? 0,
          date: meal.date,
        }),
      },
      token,
    );
  },

  analyzeFoodPhoto(
    imagesBase64: string[],
    goal?: string,
    description?: string,
    token?: string | null,
  ) {
    return request<ApiResponse<AnalyzePhotoResult>>(
      '/meals/analyze/photo',
      {
        method: 'POST',
        body: JSON.stringify({ imagesBase64, goal, description }),
      },
      token,
    );
  },

  deleteMeal(mealId: string, token?: string | null) {
    return request<ApiResponse<unknown>>(
      `/meals/${mealId}`,
      { method: 'DELETE' },
      token,
    );
  },

  getRoutinesByClient(clientId: string, token?: string | null) {
    return request<ApiResponse<RoutineDto[]>>(`/routines/client/${clientId}`, {}, token);
  },

  chatDiet(userId: string, message: string, token?: string | null) {
    return request<ApiResponse<{ reply?: string; message?: string }>>(
      `/meals/chat-recommendation/${userId}`,
      {
        method: 'POST',
        body: JSON.stringify({ message }),
      },
      token,
    );
  },
};
