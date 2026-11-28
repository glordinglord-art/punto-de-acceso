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
import { useVitalFit } from '@/context/VitalFitContext';
import { useColorScheme } from '@/hooks/use-color-scheme';

export default function WorkoutScreen() {
  const scheme = useColorScheme();
  const theme = VitalPalette[scheme === 'dark' ? 'dark' : 'light'];
  const { workouts, toggleWorkout } = useVitalFit();

  const completed = workouts.filter((w) => w.done).length;
  const pct = workouts.length > 0 ? Math.round((completed / workouts.length) * 100) : 0;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Text style={[styles.title, { color: theme.text }]}>Entreno de hoy</Text>
        <Text style={[styles.subtitle, { color: theme.textMuted }]}>
          Toca cada ejercicio cuando termines tus series
        </Text>

        <View style={[styles.progressCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <View style={styles.progressHeader}>
            <Text style={[styles.progressLabel, { color: theme.text }]}>
              {completed} de {workouts.length} completados
            </Text>
            <Text style={[styles.progressPct, { color: theme.primary }]}>{pct}%</Text>
          </View>
          <View style={[styles.track, { backgroundColor: theme.cardElevated }]}>
            <View style={[styles.fill, { width: `${pct}%`, backgroundColor: theme.primary }]} />
          </View>
        </View>

        <View style={styles.list}>
          {workouts.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => toggleWorkout(item.id)}
              style={[
                styles.card,
                {
                  backgroundColor: theme.card,
                  borderColor: item.done ? theme.primary : theme.border,
                },
              ]}>
              <View
                style={[
                  styles.checkBox,
                  {
                    backgroundColor: item.done ? theme.primary : theme.cardElevated,
                  },
                ]}>
                <Ionicons
                  name={item.done ? 'checkmark' : 'barbell-outline'}
                  size={18}
                  color={item.done ? '#FFFFFF' : theme.textMuted}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.exerciseName,
                    {
                      color: theme.text,
                      textDecorationLine: item.done ? 'line-through' : 'none',
                      opacity: item.done ? 0.65 : 1,
                    },
                  ]}>
                  {item.name}
                </Text>
                <Text style={[styles.exerciseMeta, { color: theme.textMuted }]}>
                  {item.sets} · {item.muscle}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 18, gap: 14, paddingBottom: 32 },
  title: { fontSize: 24, fontWeight: '800', letterSpacing: -0.4 },
  subtitle: { fontSize: 13, marginTop: -8 },
  progressCard: {
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    gap: 10,
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  progressLabel: { fontSize: 14, fontWeight: '700' },
  progressPct: { fontSize: 15, fontWeight: '800' },
  track: { height: 10, borderRadius: 999, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 999 },
  list: { gap: 10 },
  card: {
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  checkBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exerciseName: { fontSize: 15, fontWeight: '700' },
  exerciseMeta: { fontSize: 12, marginTop: 2 },
});
