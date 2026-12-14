import { api } from "@/shared/lib/api";
import type { ApiResponse } from "@/shared/types/common.types";
import type {
  Meal,
  FoodAnalysis,
  ClientMealsGroup,
} from "../types/meals.types";

/**
 * Reintenta automaticamente fallos transitorios (red movil inestable, IA
 * saturada) para que el atleta no tenga que volver a tocar "guardar".
 */
async function withRetry<T>(
  fn: () => Promise<T>,
  retries = 2,
  baseDelayMs = 900,
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt === retries) break;
      await new Promise((r) => setTimeout(r, baseDelayMs * (attempt + 1)));
    }
  }
  throw lastError;
}

export const mealsService = {
  getByUser: (userId: string) =>
    api.get<ApiResponse<Meal[]>>(`/meals/user/${userId}`),

  getByDateRange: (userId: string, startDate: string, endDate: string) =>
    api.get<ApiResponse<Meal[]>>(
      `/meals/user/${userId}/range?startDate=${startDate}&endDate=${endDate}`,
    ),

  create: (
    userId: string,
    data: {
      name: string;
      description?: string;
      mealType: string;
      imagesBase64?: string[];
      foods?: string[];
      calories?: number;
      protein?: number;
      carbs?: number;
      fat?: number;
      fiber?: number;
      sugar?: number;
      recommendation?: string;
      goalRating?: string;
      date?: string;
    },
  ) =>
    // El backend ignora duplicados identicos de los ultimos 3 min, por eso es
    // seguro reintentar si la señal se cae a mitad del guardado.
    withRetry(() => api.post<ApiResponse<Meal>>(`/meals/${userId}`, data), 2),

  analyzePhoto: (
    imagesBase64: string[],
    context?: {
      goal?: string;
      description?: string;
      weight?: number;
      height?: number;
      experienceLevel?: string;
      equipmentAccess?: string;
      medicalConditions?: string;
      dietaryPreferences?: string;
    },
  ) =>
    withRetry(
      () =>
        api.post<ApiResponse<FoodAnalysis>>("/meals/analyze/photo", {
          imagesBase64,
          ...context,
        }),
      1,
      1500,
    ),

  getRecommendations: (userId: string) =>
    api.get<ApiResponse<Meal[]>>(`/meals/recommendations/${userId}`),

  chatRecommendation: (
    userId: string,
    data: {
      prompt: string;
      context?: {
        goal?: string;
        weight?: number;
        height?: number;
        experienceLevel?: string;
        equipmentAccess?: string;
        medicalConditions?: string;
        dietaryPreferences?: string;
        targetCalories?: number | null;
        history?: { role: "user" | "ai"; content: string }[];
      };
    },
  ) =>
    api.post<ApiResponse<{ text: string }>>(
      `/meals/chat-recommendation/${userId}`,
      data,
    ),

  recommend: (data: {
    clientId: string;
    name: string;
    description: string;
    mealType: string;
    foods: string[];
  }) => api.post<ApiResponse<Meal>>("/meals/recommend", data),

  remove: (mealId: string) => api.delete<ApiResponse<null>>(`/meals/${mealId}`),

  getChatHistory: (userId: string) =>
    api.get<
      ApiResponse<{ role: "user" | "ai"; content: string; createdAt: string }[]>
    >(`/meals/chat-history/${userId}`),

  clearChatHistory: (userId: string) =>
    api.delete<ApiResponse<null>>(`/meals/chat-history/${userId}`),

  getByTrainerClients: (
    trainerId: string,
    startDate: string,
    endDate: string,
  ) =>
    api.get<ApiResponse<ClientMealsGroup[]>>(
      `/meals/trainer/${trainerId}/clients?startDate=${startDate}&endDate=${endDate}`,
    ),
};
