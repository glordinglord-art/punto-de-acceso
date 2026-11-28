import '@/global.css';

import {
  Barlow_300Light,
  Barlow_400Regular,
  Barlow_500Medium,
  Barlow_600SemiBold,
  Barlow_700Bold,
  Barlow_800ExtraBold,
} from '@expo-google-fonts/barlow';
import {
  BarlowCondensed_400Regular,
  BarlowCondensed_500Medium,
  BarlowCondensed_600SemiBold,
  BarlowCondensed_700Bold,
  BarlowCondensed_800ExtraBold,
} from '@expo-google-fonts/barlow-condensed';
import { FontDisplay, useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

import AppTabs from '@/components/app-tabs';
import { VitalFitProvider } from '@/context/VitalFitContext';
import { useColorScheme } from '@/hooks/use-color-scheme';

export const unstable_settings = {
  anchor: 'index',
};

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const [fontsLoaded, fontError] = useFonts([
    {
      fontFamily: 'Barlow',
      fontDefinitions: [
        { path: Barlow_300Light, weight: 300, style: 'normal', display: FontDisplay.SWAP },
        { path: Barlow_400Regular, weight: 400, style: 'normal', display: FontDisplay.SWAP },
        { path: Barlow_500Medium, weight: 500, style: 'normal', display: FontDisplay.SWAP },
        { path: Barlow_600SemiBold, weight: 600, style: 'normal', display: FontDisplay.SWAP },
        { path: Barlow_700Bold, weight: 700, style: 'normal', display: FontDisplay.SWAP },
        { path: Barlow_800ExtraBold, weight: 800, style: 'normal', display: FontDisplay.SWAP },
      ],
    },
    {
      fontFamily: 'Barlow Condensed',
      fontDefinitions: [
        { path: BarlowCondensed_400Regular, weight: 400, style: 'normal', display: FontDisplay.SWAP },
        { path: BarlowCondensed_500Medium, weight: 500, style: 'normal', display: FontDisplay.SWAP },
        { path: BarlowCondensed_600SemiBold, weight: 600, style: 'normal', display: FontDisplay.SWAP },
        { path: BarlowCondensed_700Bold, weight: 700, style: 'normal', display: FontDisplay.SWAP },
        { path: BarlowCondensed_800ExtraBold, weight: 800, style: 'normal', display: FontDisplay.SWAP },
      ],
    },
  ]);

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, fontError]);

  return (
    <VitalFitProvider>
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <AppTabs />
      </ThemeProvider>
    </VitalFitProvider>
  );
}
