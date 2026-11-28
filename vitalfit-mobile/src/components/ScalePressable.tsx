import React, { useState } from 'react';
import { Platform, Pressable, PressableProps, StyleProp, ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

export interface ScalePressableProps extends Omit<PressableProps, 'style'> {
  style?: StyleProp<ViewStyle>;
  hoverStyle?: StyleProp<ViewStyle>;
  scaleTo?: number;
  hoverOpacity?: number;
  focusRingColor?: string;
  children: React.ReactNode;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function ScalePressable({
  style,
  hoverStyle,
  scaleTo = 0.97,
  hoverOpacity = 0.92,
  focusRingColor = '#059669',
  disabled = false,
  accessibilityRole = 'button',
  children,
  onPressIn,
  onPressOut,
  onHoverIn,
  onHoverOut,
  onFocus,
  onBlur,
  ...rest
}: ScalePressableProps) {
  const scale = useSharedValue(1);
  const reduceMotion = useReducedMotion();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
  }));

  const webInteractionStyle: ViewStyle | undefined =
    Platform.OS === 'web'
      ? {
          cursor: disabled ? 'not-allowed' : 'pointer',
          opacity: disabled ? 0.55 : hovered ? hoverOpacity : 1,
          ...(focused && !disabled
            ? {
                outlineStyle: 'solid',
                outlineWidth: 2,
                outlineColor: focusRingColor,
                outlineOffset: 2,
              }
            : null),
        }
      : disabled
        ? { opacity: 0.55 }
        : undefined;

  return (
    <AnimatedPressable
      hitSlop={4}
      disabled={disabled}
      accessibilityRole={accessibilityRole}
      {...rest}
      onHoverIn={(e) => {
        setHovered(true);
        onHoverIn?.(e);
      }}
      onHoverOut={(e) => {
        setHovered(false);
        onHoverOut?.(e);
      }}
      onFocus={(e) => {
        setFocused(true);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        onBlur?.(e);
      }}
      onPressIn={(e) => {
        if (!reduceMotion && !disabled) {
          scale.set(withTiming(scaleTo, { duration: 90 }));
        }
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        if (!reduceMotion) {
          scale.set(withTiming(1, { duration: 160 }));
        }
        onPressOut?.(e);
      }}
      style={[
        style,
        webInteractionStyle,
        hovered && !disabled ? hoverStyle : undefined,
        animatedStyle,
      ]}>
      {children}
    </AnimatedPressable>
  );
}
