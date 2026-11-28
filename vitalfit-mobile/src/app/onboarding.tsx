import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScalePressable } from '@/components/ScalePressable';
import { VitalPalette } from '@/constants/vitalfit';
import { PlanId, useVitalFit } from '@/context/VitalFitContext';
import { useColorScheme } from '@/hooks/use-color-scheme';

const GOALS = [
  { id: 'lose_fat', label: 'Perder grasa', delta: -400, icon: 'flame-outline' as const },
  { id: 'maintain', label: 'Mantenerme en forma', delta: 0, icon: 'heart-outline' as const },
  { id: 'gain_muscle', label: 'Ganar masa muscular', delta: 300, icon: 'barbell-outline' as const },
];

export default function OnboardingScreen() {
  const scheme = useColorScheme();
  const theme = VitalPalette[scheme === 'dark' ? 'dark' : 'light'];
  const router = useRouter();
  const { updateCalorieGoal, selectPlan, selectedPlan } = useVitalFit();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [goalId, setGoalId] = useState('lose_fat');
  const [weight, setWeight] = useState('72');
  const [height, setHeight] = useState('174');
  const [plan, setPlan] = useState<PlanId>(selectedPlan);

  const computedKcal = (() => {
    const w = Number(weight) || 70;
    const base = Math.round(w * 31);
    const delta = GOALS.find((g) => g.id === goalId)?.delta ?? 0;
    return Math.max(1400, Math.round((base + delta) / 50) * 50);
  })();

  const handleFinish = async () => {
    updateCalorieGoal(computedKcal);
    await selectPlan(plan);
    router.replace('/');
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]}>
      <View style={styles.topBar}>
        <ScalePressable
          onPress={() => (step > 1 ? setStep((s) => (s - 1) as 1 | 2 | 3) : router.back())}
          style={[styles.iconBtn, { backgroundColor: theme.card }]}>
          <Ionicons name="arrow-back" size={20} color={theme.text} />
        </ScalePressable>
        <View style={styles.dots}>
          {[1, 2, 3].map((n) => (
            <View
              key={n}
              style={[
                styles.dot,
                {
                  width: step === n ? 24 : 8,
                  backgroundColor: step >= n ? theme.primary : theme.border,
                },
              ]}
            />
          ))}
        </View>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {step === 1 && (
          <View style={styles.stepWrap}>
            <Text style={[styles.title, { color: theme.text }]}>¿Cuál es tu objetivo principal?</Text>
            <Text style={[styles.subtitle, { color: theme.textMuted }]}>
              Calcularemos tus calorías ideales en segundos
            </Text>

            <View style={styles.options}>
              {GOALS.map((g) => {
                const active = goalId === g.id;
                return (
                  <ScalePressable
                    key={g.id}
                    onPress={() => setGoalId(g.id)}
                    style={[
                      styles.optionCard,
                      {
                        backgroundColor: theme.card,
                        borderColor: active ? theme.primary : theme.border,
                        borderWidth: active ? 2 : 1,
                      },
                    ]}>
                    <View
                      style={[
                        styles.optionIcon,
                        { backgroundColor: active ? theme.primarySoft : theme.cardElevated },
                      ]}>
                      <Ionicons
                        name={g.icon}
                        size={22}
                        color={active ? theme.primaryText : theme.textMuted}
                      />
                    </View>
                    <Text style={[styles.optionText, { color: theme.text }]}>{g.label}</Text>
                    {active && <Ionicons name="checkmark-circle" size={22} color={theme.primary} />}
                  </ScalePressable>
                );
              })}
            </View>
          </View>
        )}

        {step === 2 && (
          <View style={styles.stepWrap}>
            <Text style={[styles.title, { color: theme.text }]}>Tus medidas actuales</Text>
            <Text style={[styles.subtitle, { color: theme.textMuted }]}>
              Solo necesitamos estos dos datos para estimar tu meta
            </Text>

            <View style={[styles.measureCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <Text style={[styles.inputLabel, { color: theme.textMuted }]}>Peso actual (kg)</Text>
              <TextInput
                value={weight}
                onChangeText={setWeight}
                keyboardType="numeric"
                style={[styles.bigInput, { color: theme.text, backgroundColor: theme.cardElevated }]}
              />

              <Text style={[styles.inputLabel, { color: theme.textMuted, marginTop: 8 }]}>
                Estatura (cm)
              </Text>
              <TextInput
                value={height}
                onChangeText={setHeight}
                keyboardType="numeric"
                style={[styles.bigInput, { color: theme.text, backgroundColor: theme.cardElevated }]}
              />
            </View>

            <View style={[styles.previewCard, { backgroundColor: theme.primarySoft }]}>
              <Text style={[styles.previewLabel, { color: theme.primaryText }]}>
                Meta diaria estimada
              </Text>
              <Text style={[styles.previewKcal, { color: theme.primaryText }]}>
                {computedKcal} kcal / día
              </Text>
            </View>
          </View>
        )}

        {step === 3 && (
          <View style={styles.stepWrap}>
            <Text style={[styles.title, { color: theme.text }]}>Elige cómo quieres empezar</Text>
            <Text style={[styles.subtitle, { color: theme.textMuted }]}>
              Puedes cambiar de plan cuando quieras desde tu perfil
            </Text>

            <ScalePressable
              onPress={() => setPlan('semi_personalized')}
              style={[
                styles.planPickCard,
                {
                  backgroundColor: theme.card,
                  borderColor: plan === 'semi_personalized' ? theme.primary : theme.border,
                  borderWidth: plan === 'semi_personalized' ? 2 : 1,
                },
              ]}>
              <View style={styles.rowBetween}>
                <Text style={[styles.planTag, { color: theme.primary }]}>RECOMENDADO</Text>
                {plan === 'semi_personalized' && (
                  <Ionicons name="checkmark-circle" size={22} color={theme.primary} />
                )}
              </View>
              <Text style={[styles.planName, { color: theme.text }]}>
                Plan Completo · Semipersonalizado
              </Text>
              <Text style={[styles.planDesc, { color: theme.textMuted }]}>
                Entrenamiento semipersonalizado + contador de calorías/macros + Coach IA 24/7.
              </Text>
            </ScalePressable>

            <ScalePressable
              onPress={() => setPlan('routine_only')}
              style={[
                styles.planPickCard,
                {
                  backgroundColor: theme.card,
                  borderColor: plan === 'routine_only' ? theme.primary : theme.border,
                  borderWidth: plan === 'routine_only' ? 2 : 1,
                },
              ]}>
              <View style={styles.rowBetween}>
                <Text style={[styles.planTag, { color: theme.textMuted }]}>ESENCIAL</Text>
                {plan === 'routine_only' && (
                  <Ionicons name="checkmark-circle" size={22} color={theme.primary} />
                )}
              </View>
              <Text style={[styles.planName, { color: theme.text }]}>Plan Solo Rutina</Text>
              <Text style={[styles.planDesc, { color: theme.textMuted }]}>
                Rutina organizada por días, series y registro de entrenamientos.
              </Text>
            </ScalePressable>
          </View>
        )}
      </ScrollView>

      <View style={styles.footer}>
        <ScalePressable
          onPress={() => (step < 3 ? setStep((s) => (s + 1) as 1 | 2 | 3) : handleFinish())}
          style={[styles.nextBtn, { backgroundColor: theme.primary }]}>
          <Text style={styles.nextBtnText}>
            {step < 3 ? 'Continuar' : '¡Empezar mi plan!'}
          </Text>
        </ScalePressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 8,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dots: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  dot: { height: 8, borderRadius: 999 },
  scroll: { padding: 20, flexGrow: 1 },
  stepWrap: { gap: 12 },
  title: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  subtitle: { fontSize: 14, lineHeight: 20, marginBottom: 6 },
  options: { gap: 12 },
  optionCard: {
    borderRadius: 20,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  optionIcon: {
    width: 46,
    height: 46,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionText: { flex: 1, fontSize: 16, fontWeight: '700' },
  measureCard: { borderRadius: 22, padding: 18, borderWidth: 1, gap: 8 },
  inputLabel: { fontSize: 12, fontWeight: '700' },
  bigInput: {
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 20,
    fontWeight: '800',
  },
  previewCard: {
    borderRadius: 20,
    padding: 18,
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
  },
  previewLabel: { fontSize: 12, fontWeight: '700' },
  previewKcal: { fontSize: 26, fontWeight: '800', fontVariant: ['tabular-nums'] },
  planPickCard: { borderRadius: 22, padding: 18, gap: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  planTag: { fontSize: 11, fontWeight: '800', letterSpacing: 0.7 },
  planName: { fontSize: 18, fontWeight: '800' },
  planDesc: { fontSize: 13, lineHeight: 19 },
  footer: { padding: 18 },
  nextBtn: { borderRadius: 18, paddingVertical: 16, alignItems: 'center' },
  nextBtnText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
});
