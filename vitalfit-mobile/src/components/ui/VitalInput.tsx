import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  Platform,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';

import { bodyFont, VitalPalette, VitalRadius, VitalSpacing } from '@/constants/vitalfit';
import { useColorScheme } from '@/hooks/use-color-scheme';

export interface VitalInputProps extends Omit<TextInputProps, 'style'> {
  label?: string;
  error?: string | null;
  helperText?: string;
  leftIcon?: keyof typeof Ionicons.glyphMap;
  rightElement?: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
  inputWrapperStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
}

export function VitalInput({
  label,
  error,
  helperText,
  leftIcon,
  rightElement,
  containerStyle,
  inputWrapperStyle,
  inputStyle,
  onFocus,
  onBlur,
  ...rest
}: VitalInputProps) {
  const scheme = useColorScheme();
  const theme = VitalPalette[scheme === 'dark' ? 'dark' : 'light'];
  const [focused, setFocused] = useState(false);

  const borderColor = error
    ? theme.danger
    : focused
      ? theme.ring
      : theme.inputBorder;

  const webFocusRing: ViewStyle | undefined =
    Platform.OS === 'web' && focused
      ? {
          boxShadow: error
            ? '0 0 0 3px rgba(220, 38, 38, 0.16)'
            : `0 0 0 3px ${theme.focusRing}`,
        }
      : undefined;

  return (
    <View style={[styles.container, containerStyle]}>
      {!!label && (
        <Text style={[styles.label, bodyFont('600'), { color: theme.textMuted }]}>{label}</Text>
      )}

      <View
        style={[
          styles.wrapper,
          {
            backgroundColor: theme.cardElevated,
            borderColor,
          },
          webFocusRing,
          inputWrapperStyle,
        ]}>
        {leftIcon && (
          <Ionicons
            name={leftIcon}
            size={18}
            color={focused ? theme.primaryLink : theme.textMuted}
            style={styles.leftIcon}
          />
        )}

        <TextInput
          placeholderTextColor={theme.textMuted}
          {...rest}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            styles.input,
            bodyFont('400'),
            { color: theme.text },
            Platform.OS === 'web' ? { outlineWidth: 0 } : undefined,
            inputStyle,
          ]}
        />

        {rightElement && <View style={styles.rightSlot}>{rightElement}</View>}
      </View>

      {!!error ? (
        <Text style={[styles.feedback, bodyFont('600'), { color: theme.danger }]}>{error}</Text>
      ) : !!helperText ? (
        <Text style={[styles.feedback, bodyFont('400'), { color: theme.textMuted }]}>
          {helperText}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    minWidth: 0,
    gap: 6,
  },
  label: {
    fontSize: 12,
    marginLeft: 2,
  },
  wrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
    borderWidth: 1,
    borderRadius: VitalRadius.sm,
    paddingHorizontal: 14,
  },
  leftIcon: {
    marginRight: VitalSpacing.sm,
  },
  input: {
    flex: 1,
    minWidth: 0,
    fontSize: 16,
    paddingVertical: 12,
  },
  rightSlot: {
    marginLeft: VitalSpacing.sm,
    flexShrink: 0,
  },
  feedback: {
    fontSize: 12,
    marginLeft: 2,
  },
});
