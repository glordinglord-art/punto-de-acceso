import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  ActivityIndicator,
  StyleProp,
  StyleSheet,
  Text,
  TextStyle,
  ViewStyle,
} from 'react-native';

import { ScalePressable } from '@/components/ScalePressable';
import { bodyFont, VitalPalette, VitalRadius } from '@/constants/vitalfit';
import { useColorScheme } from '@/hooks/use-color-scheme';

export type VitalButtonVariant = 'primary' | 'secondary' | 'accent' | 'ghost' | 'destructive';
export type VitalButtonSize = 'sm' | 'md' | 'lg';

export interface VitalButtonProps {
  label: string;
  onPress?: () => void;
  variant?: VitalButtonVariant;
  size?: VitalButtonSize;
  leftIcon?: keyof typeof Ionicons.glyphMap;
  rightIcon?: keyof typeof Ionicons.glyphMap;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  accessibilityLabel?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}

const SIZE_METRICS: Record<
  VitalButtonSize,
  { py: number; px: number; fontSize: number; iconSize: number; radius: number }
> = {
  sm: { py: 9, px: 14, fontSize: 13, iconSize: 16, radius: VitalRadius.sm },
  md: { py: 12, px: 20, fontSize: 15, iconSize: 18, radius: VitalRadius.md },
  lg: { py: 15, px: 24, fontSize: 16, iconSize: 20, radius: VitalRadius.md },
};

export function VitalButton({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  leftIcon,
  rightIcon,
  loading = false,
  disabled = false,
  fullWidth = false,
  accessibilityLabel,
  testID,
  style,
  textStyle,
}: VitalButtonProps) {
  const scheme = useColorScheme();
  const theme = VitalPalette[scheme === 'dark' ? 'dark' : 'light'];
  const m = SIZE_METRICS[size];
  const isDisabled = disabled || loading;

  const variantColors: Record<
    VitalButtonVariant,
    { bg: string; hoverBg: string; text: string; borderColor: string; borderWidth: number }
  > = {
    primary: {
      bg: theme.primaryBtnBg,
      hoverBg: theme.primaryBtnBgHover,
      text: theme.primaryBtnText,
      borderColor: theme.primaryBtnBg,
      borderWidth: 0,
    },
    accent: {
      bg: theme.accentBtnBg,
      hoverBg: theme.accentBtnBgHover,
      text: theme.accentBtnText,
      borderColor: theme.accentBtnBg,
      borderWidth: 0,
    },
    secondary: {
      bg: 'transparent',
      hoverBg: theme.primarySoft,
      text: theme.text,
      borderColor: theme.primary,
      borderWidth: 2,
    },
    ghost: {
      bg: 'transparent',
      hoverBg: theme.cardElevated,
      text: theme.primaryLink,
      borderColor: 'transparent',
      borderWidth: 0,
    },
    destructive: {
      bg: theme.danger,
      hoverBg: theme.dangerText,
      text: theme.dangerBtnText,
      borderColor: theme.danger,
      borderWidth: 0,
    },
  };

  const c = variantColors[variant];

  return (
    <ScalePressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      focusRingColor={theme.ring}
      hoverOpacity={1}
      hoverStyle={{ backgroundColor: c.hoverBg }}
      style={[
        styles.base,
        {
          backgroundColor: c.bg,
          borderColor: c.borderColor,
          borderWidth: c.borderWidth,
          borderRadius: m.radius,
          paddingVertical: m.py,
          paddingHorizontal: m.px,
          width: fullWidth ? '100%' : undefined,
        },
        style,
      ]}
      testID={testID}>
      {loading ? (
        <ActivityIndicator size="small" color={c.text} />
      ) : (
        <>
          {leftIcon && <Ionicons name={leftIcon} size={m.iconSize} color={c.text} />}
          <Text
            style={[
              styles.label,
              bodyFont('700'),
              { color: c.text, fontSize: m.fontSize },
              textStyle,
            ]}>
            {label}
          </Text>
          {rightIcon && <Ionicons name={rightIcon} size={m.iconSize} color={c.text} />}
        </>
      )}
    </ScalePressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  label: {
    textAlign: 'center',
  },
});
