import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { VitalPalette } from '@/constants/vitalfit';
import { PlanId, useVitalFit } from '@/context/VitalFitContext';
import { useColorScheme } from '@/hooks/use-color-scheme';

interface PlanSpec {
  id: PlanId;
  badge: string;
  title: string;
  subtitle: string;
  priceLabel: string;
  highlight?: boolean;
  features: string[];
  idealFor: string;
}

const PLANS: PlanSpec[] = [
  {
    id: 'routine_only',
    badge: 'ESENCIAL',
    title: 'Solo Rutina',
    subtitle: 'Entrenamiento estructurado paso a paso',
    priceLabel: 'Plan Base',
    features: [
      'Rutina organizada por días y grupos musculares',
      'Control de series, repeticiones y progreso diario',
      'Acceso al diccionario de ejercicios en el celular',
      'Ideal si ya manejas tu alimentación por tu cuenta',
    ],
    idealFor: 'Personas que buscan orden y constancia en el gym o en casa.',
  },
  {
    id: 'semi_personalized',
    badge: 'RECOMENDADO · MÁS POPULAR',
    title: 'Plan Completo',
    subtitle: 'Entrenamiento Semipersonalizado + Nutrición IA',
    priceLabel: 'Experiencia Full',
    highlight: true,
    features: [
      'Entrenamiento semipersonalizado adaptado a tu nivel y objetivo',
      'Seguimiento real de tu coach con ajustes periódicos',
      'Contador de calorías y macros tipo Fitia súper fácil',
      'Coach IA 24/7 para resolver qué comer según lo que te falta',
      'Control de hidratación, adherencia y evolución integral',
    ],
    idealFor: 'Quienes quieren resultados reales combinando entreno + nutrición guiada.',
  },
];

const HOW_IT_WORKS = [
  {
    icon: 'clipboard-outline' as const,
    title: '1. Elegimos tu punto de partida',
    desc: 'Definimos tu nivel, días disponibles y objetivo (definición, masa muscular o salud).',
  },
  {
    icon: 'people-outline' as const,
    title: '2. Entrenamiento semipersonalizado',
    desc: 'Tu rutina se ajusta a ti y tu entrenador supervisa tu progreso sin perder flexibilidad.',
  },
  {
    icon: 'sparkles-outline' as const,
    title: '3. Nutrición sin estrés',
    desc: 'Registras tus comidas en segundos y sabes exactamente cuánta proteína y calorías te faltan.',
  },
];

export default function PlansScreen() {
  const scheme = useColorScheme();
  const theme = VitalPalette[scheme === 'dark' ? 'dark' : 'light'];
  const { selectedPlan, selectPlan } = useVitalFit();

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={[styles.title, { color: theme.text }]}>Planes VitalFit</Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            Elige la experiencia que mejor se adapta a tu objetivo
          </Text>
        </View>

        {PLANS.map((plan) => {
          const isSelected = selectedPlan === plan.id;
          return (
            <View
              key={plan.id}
              style={[
                styles.planCard,
                {
                  backgroundColor: theme.card,
                  borderColor: isSelected || plan.highlight ? theme.primary : theme.border,
                  borderWidth: isSelected ? 2 : 1,
                },
              ]}>
              <View style={styles.planTopRow}>
                <View
                  style={[
                    styles.badge,
                    {
                      backgroundColor: plan.highlight ? theme.primarySoft : theme.cardElevated,
                    },
                  ]}>
                  <Text
                    style={[
                      styles.badgeText,
                      { color: plan.highlight ? theme.primaryText : theme.textMuted },
                    ]}>
                    {plan.badge}
                  </Text>
                </View>

                {isSelected && (
                  <View style={[styles.activePill, { backgroundColor: theme.primary }]}>
                    <Ionicons name="checkmark" size={13} color="#FFFFFF" />
                    <Text style={styles.activePillText}>Activo</Text>
                  </View>
                )}
              </View>

              <View style={styles.titleRow}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.planTitle, { color: theme.text }]}>{plan.title}</Text>
                  <Text style={[styles.planSub, { color: theme.textMuted }]}>{plan.subtitle}</Text>
                </View>
                <Text style={[styles.priceTag, { color: theme.primary }]}>{plan.priceLabel}</Text>
              </View>

              <View style={styles.featureList}>
                {plan.features.map((feat) => (
                  <View key={feat} style={styles.featureRow}>
                    <Ionicons
                      name="checkmark-circle"
                      size={18}
                      color={plan.highlight ? theme.primary : theme.textMuted}
                    />
                    <Text style={[styles.featureText, { color: theme.text }]}>{feat}</Text>
                  </View>
                ))}
              </View>

              <View style={[styles.idealBox, { backgroundColor: theme.cardElevated }]}>
                <Text style={[styles.idealLabel, { color: theme.textMuted }]}>Ideal para ti si:</Text>
                <Text style={[styles.idealText, { color: theme.text }]}>{plan.idealFor}</Text>
              </View>

              <Pressable
                onPress={() => selectPlan(plan.id)}
                style={[
                  styles.selectBtn,
                  {
                    backgroundColor: isSelected ? theme.primarySoft : theme.primary,
                  },
                ]}>
                <Text
                  style={[
                    styles.selectBtnText,
                    { color: isSelected ? theme.primaryText : '#FFFFFF' },
                  ]}>
                  {isSelected ? 'Plan seleccionado ✓' : `Elegir ${plan.title}`}
                </Text>
              </Pressable>
            </View>
          );
        })}

        {/* Cómo funciona */}
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          Conoce cómo funciona
        </Text>
        <View style={styles.stepsList}>
          {HOW_IT_WORKS.map((step) => (
            <View
              key={step.title}
              style={[styles.stepCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
              <View style={[styles.stepIcon, { backgroundColor: theme.primarySoft }]}>
                <Ionicons name={step.icon} size={20} color={theme.primaryText} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.stepTitle, { color: theme.text }]}>{step.title}</Text>
                <Text style={[styles.stepDesc, { color: theme.textMuted }]}>{step.desc}</Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 18, gap: 16, paddingBottom: 36 },
  header: { gap: 4 },
  title: { fontSize: 24, fontWeight: '800', letterSpacing: -0.4 },
  subtitle: { fontSize: 13 },
  planCard: {
    borderRadius: 24,
    padding: 18,
    gap: 14,
  },
  planTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  activePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  activePillText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  planTitle: { fontSize: 21, fontWeight: '800' },
  planSub: { fontSize: 13, marginTop: 2 },
  priceTag: { fontSize: 13, fontWeight: '800' },
  featureList: { gap: 9 },
  featureRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
  featureText: { flex: 1, fontSize: 13, lineHeight: 19 },
  idealBox: {
    borderRadius: 14,
    padding: 12,
    gap: 2,
  },
  idealLabel: { fontSize: 11, fontWeight: '700' },
  idealText: { fontSize: 12, lineHeight: 17 },
  selectBtn: {
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
  },
  selectBtnText: { fontSize: 14, fontWeight: '800' },
  sectionTitle: { fontSize: 18, fontWeight: '800', marginTop: 4 },
  stepsList: { gap: 10 },
  stepCard: {
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  stepIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepTitle: { fontSize: 14, fontWeight: '700' },
  stepDesc: { fontSize: 12, lineHeight: 17, marginTop: 2 },
});
