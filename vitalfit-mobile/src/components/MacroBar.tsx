import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

interface MacroBarProps {
  label: string;
  current: number;
  goal: number;
  color: string;
  trackColor: string;
  textColor: string;
  mutedColor: string;
}

export function MacroBar({
  label,
  current,
  goal,
  color,
  trackColor,
  textColor,
  mutedColor,
}: MacroBarProps) {
  const pct = goal > 0 ? Math.min((current / goal) * 100, 100) : 0;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={[styles.label, { color: textColor }]}>{label}</Text>
        <Text style={[styles.values, { color: mutedColor }]}>
          <Text style={{ color: textColor, fontWeight: '700' }}>{Math.round(current)}</Text> / {goal}g
        </Text>
      </View>
      <View style={[styles.track, { backgroundColor: trackColor }]}>
        <View style={[styles.fill, { width: `${pct}%`, backgroundColor: color }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    gap: 6,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
  },
  values: {
    fontSize: 11,
    fontWeight: '500',
  },
  track: {
    height: 8,
    borderRadius: 999,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 999,
  },
});
