import React, { useSyncExternalStore } from 'react';
import {
  Dimensions,
  Platform,
  ScrollView,
  ScrollViewProps,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';

export type PageContainerSize = 'narrow' | 'default' | 'wide';

export interface PageContainerProps {
  children: React.ReactNode;
  size?: PageContainerSize;
  maxWidth?: number;
  scrollable?: boolean;
  bottomInset?: boolean;
  style?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
  scrollProps?: Omit<ScrollViewProps, 'contentContainerStyle' | 'showsVerticalScrollIndicator'>;
}

const SIZE_MAX_WIDTH: Record<PageContainerSize, number> = {
  narrow: 500,
  default: 960,
  wide: 1080,
};

function subscribeViewport(cb: () => void) {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined') return () => {};
    window.addEventListener('resize', cb);
    return () => window.removeEventListener('resize', cb);
  }
  const sub = Dimensions.addEventListener('change', cb);
  return () => sub.remove();
}

function getViewportWidth(): number {
  if (Platform.OS === 'web') {
    return typeof window === 'undefined' ? 390 : window.innerWidth;
  }
  return Dimensions.get('window').width;
}

function getServerViewportWidth(): number {
  return 390; // Mobile-first baseline matching SSR & initial hydration pass
}

export function useViewportWidth(): number {
  return useSyncExternalStore(subscribeViewport, getViewportWidth, getServerViewportWidth);
}

export function PageContainer({
  children,
  size = 'default',
  maxWidth,
  scrollable = true,
  bottomInset = true,
  style,
  contentContainerStyle,
  scrollProps,
}: PageContainerProps) {
  const width = useViewportWidth();
  const isMobile = width < 768;
  const isDesktop = width >= 1024;

  const horizontalPadding = isMobile ? 16 : isDesktop ? 32 : 24;
  const topPadding = isMobile ? 16 : 24;
  const safeBottomPadding =
    Platform.OS === 'web' && isMobile && bottomInset ? 88 : isDesktop ? 40 : 32;

  const resolvedMaxWidth = maxWidth ?? SIZE_MAX_WIDTH[size];

  const innerStyle: ViewStyle = {
    width: '100%',
    maxWidth: resolvedMaxWidth,
    alignSelf: 'center',
    paddingHorizontal: horizontalPadding,
    paddingTop: topPadding,
    paddingBottom: safeBottomPadding,
  };

  if (!scrollable) {
    return <View style={[styles.nonScrollRoot, innerStyle, style]}>{children}</View>;
  }

  return (
    <ScrollView
      style={[styles.scrollRoot, style]}
      contentContainerStyle={[innerStyle, contentContainerStyle]}
      showsVerticalScrollIndicator={false}
      {...scrollProps}>
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollRoot: {
    flex: 1,
    width: '100%',
  },
  nonScrollRoot: {
    flex: 1,
  },
});
