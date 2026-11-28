import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';

import { ScalePressable } from '@/components/ScalePressable';
import { VitalElevation, VitalPalette, VitalRadius, VitalSpacing } from '@/constants/vitalfit';
import { useColorScheme } from '@/hooks/use-color-scheme';

export type VitalCardPadding = 'none' | 'sm' | 'md' | 'lg';

export interface VitalCardProps {
  children: React.ReactNode;
  padding?: VitalCardPadding;
  elevated?: boolean;
  selected?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

const PADDING_MAP: Record<VitalCardPadding, number> = {
  none: 0,
  sm: VitalSpacing.md,
  md: 20,
  lg: VitalSpacing.lg,
};

export function VitalCard({
  children,
  padding = 'md',
  elevated = false,
  selected = false,
  onPress,
  accessibilityLabel,
  testID,
  style,
}: VitalCardProps) {
  const scheme = useColorScheme();
  const theme = VitalPalette[scheme === 'dark' ? 'dark' : 'light'];

  const cardStyle: ViewStyle = {
    backgroundColor: elevated ? theme.cardElevated : theme.card,
    borderColor: selected ? theme.primary : theme.border,
    borderWidth: selected ? 2 : 1,
    borderRadius: VitalRadius.lg,
    padding: PADDING_MAP[padding],
  };

  if (onPress) {
    return (
      <ScalePressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        focusRingColor={theme.ring}
        scaleTo={0.99}
        hoverOpacity={1}
        hoverStyle={[{ borderColor: theme.primary }, VitalElevation.cardHover]}
        style={[styles.base, VitalElevation.subtle, cardStyle, style]}
        testID={testID}>
        {children}
      </ScalePressable>
    );
  }

  return (
    <View style={[styles.base, VitalElevation.subtle, cardStyle, style]} testID={testID}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    width: '100%',
  },
});
