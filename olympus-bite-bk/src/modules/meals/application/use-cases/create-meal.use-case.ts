import { Inject, Injectable } from '@nestjs/common';
import {
  MEAL_REPOSITORY,
  MealRepositoryPort,
} from '../../domain/ports/meal.repository.port';
import { Meal, MealType } from '../../domain/entities/meal.entity';
import { NutritionalInfo } from '../../domain/value-objects/nutritional-info.vo';
import { CreateMealDto } from '../dtos/meal.dto';
import {
  FOOD_RECOGNITION_SERVICE,
  FoodRecognitionPort,
} from '../../domain/ports/food-recognition.port';
import { SupabaseStorageService } from '../../../../shared/infrastructure/supabase/supabase-storage.service';

@Injectable()
export class CreateMealUseCase {
  constructor(
    @Inject(MEAL_REPOSITORY)
    private readonly mealRepository: MealRepositoryPort,
    @Inject(FOOD_RECOGNITION_SERVICE)
    private readonly foodRecognition: FoodRecognitionPort,
    private readonly storageService: SupabaseStorageService,
  ) {}

  /**
   * Anti-duplicados: si el celular perdio señal justo despues de que el
   * servidor guardara, el atleta reintenta y antes se creaba la misma comida
   * 2 o 3 veces. Si ya existe una identica creada hace pocos minutos se
   * devuelve esa en lugar de crear otra.
   */
  private async findRecentDuplicate(
    dto: CreateMealDto,
    userId: string,
  ): Promise<Meal | null> {
    try {
      const anchor = dto.date ? new Date(dto.date) : new Date();
      if (Number.isNaN(anchor.getTime())) return null;
      const from = new Date(anchor.getTime() - 36 * 60 * 60 * 1000);
      const to = new Date(anchor.getTime() + 36 * 60 * 60 * 1000);
      const candidates = await this.mealRepository.findByUserIdAndDateRange(
        userId,
        from,
        to,
      );
      const now = Date.now();
      const windowMs = 3 * 60 * 1000;
      return (
        candidates.find((m) => {
          const created = (m as unknown as { createdAt?: Date }).createdAt;
          const createdMs = created ? new Date(created).getTime() : 0;
          return (
            now - createdMs <= windowMs &&
            m.name === dto.name &&
            String(m.mealType) === String(dto.mealType) &&
            m.nutritionalInfo.calories === Math.round(dto.calories ?? m.nutritionalInfo.calories)
          );
        }) ?? null
      );
    } catch {
      return null;
    }
  }

  async execute(dto: CreateMealDto, userId: string): Promise<Meal> {
    if (dto.calories !== undefined) {
      const duplicate = await this.findRecentDuplicate(dto, userId);
      if (duplicate) return duplicate;
    }

    let nutritionalInfo: NutritionalInfo;
    let foods = dto.foods ?? [];
    let description = dto.description ?? '';
    let imageUrl: string | undefined;
    const imageUrls: string[] = [];

    // Si se envían datos nutricionales manuales, usarlos directamente
    if (dto.calories !== undefined) {
      nutritionalInfo = new NutritionalInfo({
        calories: dto.calories,
        protein: dto.protein ?? 0,
        carbs: dto.carbs ?? 0,
        fat: dto.fat ?? 0,
        fiber: dto.fiber ?? 0,
        sugar: dto.sugar ?? 0,
      });
    } else if (dto.imagesBase64 && dto.imagesBase64.length > 0) {
      // Analizar imagen con IA
      const analysis = await this.foodRecognition.analyzeImages(
        dto.imagesBase64,
      );
      nutritionalInfo = analysis.nutritionalInfo;
      foods = analysis.foods;
      description = analysis.description;
    } else {
      nutritionalInfo = new NutritionalInfo({
        calories: 0,
        protein: 0,
        carbs: 0,
        fat: 0,
      });
    }

    // Subir imágenes a Supabase Storage si existen
    if (dto.imagesBase64 && dto.imagesBase64.length > 0) {
      const uploadPromises = dto.imagesBase64.map((base64Image, index) =>
        this.storageService.uploadImage(base64Image, `meal-${userId}-${index}`),
      );

      const uploadedUrls = await Promise.all(uploadPromises);
      const validUrls = uploadedUrls.filter(
        (url): url is string => url !== null,
      );

      if (validUrls.length > 0) {
        imageUrl = validUrls[0];
        imageUrls.push(...validUrls);
      }
    }

    const meal = new Meal({
      userId,
      name: dto.name,
      description,
      mealType: dto.mealType,
      nutritionalInfo,
      foods,
      recommendation: dto.recommendation,
      goalRating: dto.goalRating,
      imageUrl,
      imageUrls,
      date: dto.date ? new Date(dto.date) : undefined,
    });

    return this.mealRepository.save(meal);
  }
}
