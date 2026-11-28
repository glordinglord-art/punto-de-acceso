import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AddMealModal } from '@/components/AddMealModal';
import { CalorieRing } from '@/components/CalorieRing';
import { MacroBar } from '@/components/MacroBar';
import { ScalePressable } from '@/components/ScalePressable';
import { VitalPalette } from '@/constants/vitalfit';
import { MealCategory, useVitalFit } from '@/context/VitalFitContext';
import { useColorScheme } from '@/hooks/use-color-scheme';

const WEEK_DAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

const MEAL_SECTIONS: {
  key: MealCategory;
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: 'breakfast', title: 'Desayuno', icon: 'cafe-outline' },
  { key: 'lunch', title: 'Almuerzo', icon: 'restaurant-outline' },
  { key: 'dinner', title: 'Cena', icon: 'moon-outline' },
  { key: 'snack', title: 'Snacks', icon: 'nutrition-outline' },
];

export default function TodayScreen() {
  const scheme = useColorScheme();
  const theme = VitalPalette[scheme === 'dark' ? 'dark' : 'light'];
  const {
    userName,
    goalLabel,
    calorieGoal,
    proteinGoal,
    carbsGoal,
    fatsGoal,
    waterCups,
    waterGoal,
    meals,
    totals,
    addMeal,
    removeMeal,
    addWaterCup,
    removeWaterCup,
  } = useVitalFit();

  const [modalVisible, setModalVisible] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<MealCategory>('lunch');
  const todayIdx = (new Date().getDay() + 6) % 7;
  const [selectedDay, setSelectedDay] = useState(todayIdx);

  const openAddMeal = (cat: MealCategory) => {
    setSelectedCategory(cat);
    setModalVisible(true);
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={[styles.greeting, { color: theme.text }]}>
              Hola, {userName}
            </Text>
            <View style={styles.goalBadgeRow}>
              <Ionicons name="flame" size={14} color={theme.accent} />
              <Text style={[styles.subtitle, { color: theme.textMuted }]}>
                {goalLabel}
              </Text>
            </View>
          </View>
          <ScalePressable
            accessibilityRole="button"
            accessibilityLabel="Escanear comida con foto IA"
            onPress={() => openAddMeal('snack')}
            style={[styles.quickAddBtn, { backgroundColor: theme.primary }]}>
            <Ionicons name="camera" size={18} color="#FFFFFF" />
            <Text style={styles.quickAddText}>Medir foto</Text>
          </ScalePressable>
        </View>

        {/* Fitia-style Week Strip */}
        <View style={styles.weekStrip}>
          {WEEK_DAYS.map((day, idx) => {
            const active = selectedDay === idx;
            return (
              <ScalePressable
                key={day}
                onPress={() => setSelectedDay(idx)}
                style={[
                  styles.dayPill,
                  {
                    backgroundColor: active ? theme.primary : theme.card,
                    borderColor: active ? theme.primary : theme.border,
                  },
                ]}>
                <Text style={[styles.dayText, { color: active ? '#FFFFFF' : theme.textMuted }]}>
                  {day}
                </Text>
              </ScalePressable>
            );
          })}
        </View>

        {/* Hero Calorie + Macros Card */}
        <View style={[styles.heroCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <View style={styles.ringRow}>
            <CalorieRing consumed={totals.calories} goal={calorieGoal} theme={theme} />
            <View style={styles.ringStats}>
              <View style={styles.statBlock}>
                <Text style={[styles.statLabel, { color: theme.textMuted }]}>Consumido</Text>
                <Text style={[styles.statValue, { color: theme.text }]}>
                  {totals.calories} <Text style={styles.statUnit}>kcal</Text>
                </Text>
              </View>
              <View style={styles.statBlock}>
                <Text style={[styles.statLabel, { color: theme.textMuted }]}>Meta diaria</Text>
                <Text style={[styles.statValue, { color: theme.text }]}>
                  {calorieGoal} <Text style={styles.statUnit}>kcal</Text>
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.macrosRow}>
            <MacroBar
              label="Proteína"
              current={totals.protein}
              goal={proteinGoal}
              color={theme.protein}
              trackColor={theme.proteinSoft}
              textColor={theme.text}
              mutedColor={theme.textMuted}
            />
            <MacroBar
              label="Carbos"
              current={totals.carbs}
              goal={carbsGoal}
              color={theme.carbs}
              trackColor={theme.carbsSoft}
              textColor={theme.text}
              mutedColor={theme.textMuted}
            />
            <MacroBar
              label="Grasas"
              current={totals.fats}
              goal={fatsGoal}
              color={theme.fats}
              trackColor={theme.fatsSoft}
              textColor={theme.text}
              mutedColor={theme.textMuted}
            />
          </View>
        </View>

        {/* Hydration Quick Card */}
        <View style={[styles.waterCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <View style={styles.waterLeft}>
            <View style={[styles.waterIconBox, { backgroundColor: theme.proteinSoft }]}>
              <Ionicons name="water" size={20} color={theme.protein} />
            </View>
            <View>
              <Text style={[styles.waterTitle, { color: theme.text }]}>Hidratación</Text>
              <Text style={[styles.waterSub, { color: theme.textMuted }]}>
                {waterCups} de {waterGoal} vasos hoy
              </Text>
            </View>
          </View>
          <View style={styles.waterActions}>
            <Pressable
              onPress={removeWaterCup}
              style={[styles.circleBtn, { backgroundColor: theme.cardElevated }]}>
              <Ionicons name="remove" size={18} color={theme.text} />
            </Pressable>
            <Pressable
              onPress={addWaterCup}
              style={[styles.circleBtn, { backgroundColor: theme.primarySoft }]}>
              <Ionicons name="add" size={18} color={theme.primaryText} />
            </Pressable>
          </View>
        </View>

        {/* Meal Sections */}
        <Text style={[styles.sectionHeading, { color: theme.text }]}>Tus comidas de hoy</Text>

        {MEAL_SECTIONS.map((section) => {
          const sectionMeals = meals.filter((m) => m.mealType === section.key);
          const sectionKcal = sectionMeals.reduce((sum, m) => sum + m.calories, 0);

          return (
            <View
              key={section.key}
              style={[styles.mealCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <View style={styles.mealHeader}>
                <View style={styles.mealHeaderLeft}>
                  <View style={[styles.mealIconBox, { backgroundColor: theme.cardElevated }]}>
                    <Ionicons name={section.icon} size={18} color={theme.primary} />
                  </View>
                  <View>
                    <Text style={[styles.mealTitle, { color: theme.text }]}>{section.title}</Text>
                    <Text style={[styles.mealKcal, { color: theme.textMuted }]}>
                      {sectionKcal > 0 ? `${sectionKcal} kcal` : 'Sin registros aún'}
                    </Text>
                  </View>
                </View>

                <Pressable
                  onPress={() => openAddMeal(section.key)}
                  style={[styles.addIconBtn, { backgroundColor: theme.primarySoft }]}>
                  <Ionicons name="add" size={20} color={theme.primaryText} />
                </Pressable>
              </View>

              {sectionMeals.length > 0 && (
                <View style={styles.mealItems}>
                  {sectionMeals.map((item) => (
                    <View
                      key={item.id}
                      style={[styles.mealItemRow, { borderTopColor: theme.border }]}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.itemName, { color: theme.text }]}>{item.name}</Text>
                        <Text style={[styles.itemMeta, { color: theme.textMuted }]}>
                          {item.portion} · {item.protein}g P · {item.carbs}g C · {item.fats}g G
                        </Text>
                      </View>
                      <View style={styles.itemRight}>
                        <Text style={[styles.itemKcal, { color: theme.text }]}>
                          {item.calories} kcal
                        </Text>
                        <Pressable onPress={() => removeMeal(item.id)} hitSlop={8}>
                          <Ionicons name="trash-outline" size={16} color={theme.textMuted} />
                        </Pressable>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>
          );
        })}
      </ScrollView>

      <AddMealModal
        visible={modalVisible}
        defaultCategory={selectedCategory}
        theme={theme}
        onClose={() => setModalVisible(false)}
        onAdd={addMeal}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  scroll: {
    padding: 18,
    paddingBottom: 32,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  greeting: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  goalBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  subtitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  quickAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
  },
  quickAddText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  heroCard: {
    borderRadius: 24,
    padding: 18,
    borderWidth: 1,
    gap: 18,
  },
  ringRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
  },
  ringStats: {
    flex: 1,
    gap: 14,
  },
  statBlock: {
    gap: 2,
  },
  statLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  statValue: {
    fontSize: 20,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  weekStrip: {
    flexDirection: 'row',
    gap: 6,
  },
  dayPill: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
  },
  dayText: {
    fontSize: 12,
    fontWeight: '700',
  },
  statUnit: {
    fontSize: 12,
    fontWeight: '600',
  },
  macrosRow: {
    flexDirection: 'row',
    gap: 12,
  },
  waterCard: {
    borderRadius: 20,
    padding: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  waterLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  waterIconBox: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waterTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  waterSub: {
    fontSize: 12,
    marginTop: 1,
  },
  waterActions: {
    flexDirection: 'row',
    gap: 8,
  },
  circleBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionHeading: {
    fontSize: 17,
    fontWeight: '800',
    marginTop: 4,
  },
  mealCard: {
    borderRadius: 20,
    padding: 14,
    borderWidth: 1,
  },
  mealHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  mealHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  mealIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mealTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  mealKcal: {
    fontSize: 12,
    marginTop: 1,
  },
  addIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mealItems: {
    marginTop: 12,
    gap: 10,
  },
  mealItemRow: {
    borderTopWidth: 1,
    paddingTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  itemName: {
    fontSize: 14,
    fontWeight: '600',
  },
  itemMeta: {
    fontSize: 11,
    marginTop: 2,
  },
  itemRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  itemKcal: {
    fontSize: 13,
    fontWeight: '700',
  },
});
