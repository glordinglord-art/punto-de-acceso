import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ScalePressable } from '@/components/ScalePressable';
import { VitalPalette } from '@/constants/vitalfit';
import { useVitalFit } from '@/context/VitalFitContext';
import { useColorScheme } from '@/hooks/use-color-scheme';

export default function LoginScreen() {
  const scheme = useColorScheme();
  const theme = VitalPalette[scheme === 'dark' ? 'dark' : 'light'];
  const router = useRouter();
  const { login, enterDemoMode } = useVitalFit();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async () => {
    if (!email.trim() || !password.trim()) {
      setError('Ingresa tu correo y contraseña.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await login(email, password);
      router.replace('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No pudimos iniciar sesión.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.topRow}>
            <ScalePressable
              onPress={() => router.back()}
              accessibilityRole="button"
              accessibilityLabel="Volver"
              style={[styles.backBtn, { backgroundColor: theme.card }]}>
              <Ionicons name="arrow-back" size={20} color={theme.text} />
            </ScalePressable>
            <View style={[styles.brandPill, { backgroundColor: theme.primarySoft }]}>
              <Ionicons name="sparkles" size={14} color={theme.primaryText} />
              <Text style={[styles.brandPillText, { color: theme.primaryText }]}>VitalFit</Text>
            </View>
            <View style={{ width: 44 }} />
          </View>

          <View style={[styles.heroWrap, { borderColor: theme.border }]}>
            <Image
              source={require('@/assets/images/vitalfit-hero.jpg')}
              style={styles.heroImg}
              contentFit="cover"
            />
          </View>

          <View style={styles.brandBox}>
            <Text style={[styles.title, { color: theme.text }]}>Tu progreso empieza aquí</Text>
            <Text style={[styles.subtitle, { color: theme.textMuted }]}>
              Nutrición inteligente con fotos IA y entrenamiento semipersonalizado
            </Text>
          </View>

          {error && (
            <View style={[styles.errorBox, { backgroundColor: '#FEE2E2' }]}>
              <Ionicons name="alert-circle" size={18} color="#B91C1C" />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          <View style={[styles.formCard, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={[styles.label, { color: theme.textMuted }]}>Correo electrónico</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="tu@correo.com"
              placeholderTextColor={theme.textMuted}
              autoCapitalize="none"
              keyboardType="email-address"
              style={[
                styles.input,
                { backgroundColor: theme.cardElevated, color: theme.text },
              ]}
            />

            <Text style={[styles.label, { color: theme.textMuted }]}>Contraseña</Text>
            <View style={[styles.passwordWrap, { backgroundColor: theme.cardElevated }]}>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="••••••••"
                placeholderTextColor={theme.textMuted}
                secureTextEntry={!showPass}
                style={[styles.passwordInput, { color: theme.text }]}
              />
              <Pressable
                onPress={() => setShowPass((v) => !v)}
                hitSlop={10}
                accessibilityRole="button"
                accessibilityLabel="Mostrar u ocultar contraseña">
                <Ionicons
                  name={showPass ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color={theme.textMuted}
                />
              </Pressable>
            </View>

            <ScalePressable
              onPress={handleLogin}
              disabled={loading}
              style={[styles.primaryBtn, { backgroundColor: theme.primary }]}>
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryBtnText}>Iniciar sesión</Text>
              )}
            </ScalePressable>
          </View>

          <ScalePressable
            onPress={() => router.push('/register')}
            style={[styles.secondaryBtn, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <Text style={[styles.secondaryBtnText, { color: theme.text }]}>
              ¿Eres nuevo? Crea tu cuenta
            </Text>
          </ScalePressable>

          <Pressable
            onPress={async () => {
              await enterDemoMode();
              router.replace('/');
            }}
            style={styles.demoLink}>
            <Text style={[styles.demoLinkText, { color: theme.primary }]}>
              Explorar en Modo Demo
            </Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 20, gap: 14, flexGrow: 1 },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  brandPillText: { fontSize: 13, fontWeight: '800' },
  heroWrap: {
    height: 156,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
  },
  heroImg: { width: '100%', height: '100%' },
  brandBox: { alignItems: 'center', gap: 4, paddingHorizontal: 8 },
  title: { fontSize: 24, fontWeight: '800', letterSpacing: -0.4, textAlign: 'center' },
  subtitle: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 14,
  },
  errorText: { color: '#B91C1C', fontSize: 13, fontWeight: '600', flex: 1 },
  formCard: { borderRadius: 24, padding: 18, borderWidth: 1, gap: 10 },
  label: { fontSize: 12, fontWeight: '700', marginLeft: 2 },
  input: { borderRadius: 14, paddingHorizontal: 15, paddingVertical: 13, fontSize: 15 },
  passwordWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    paddingHorizontal: 15,
  },
  passwordInput: { flex: 1, paddingVertical: 13, fontSize: 15 },
  primaryBtn: { borderRadius: 16, paddingVertical: 15, alignItems: 'center', marginTop: 6 },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  secondaryBtn: {
    borderRadius: 16,
    borderWidth: 1,
    paddingVertical: 14,
    alignItems: 'center',
  },
  secondaryBtnText: { fontSize: 14, fontWeight: '700' },
  demoLink: { alignItems: 'center', paddingVertical: 8 },
  demoLinkText: { fontSize: 13, fontWeight: '700' },
});
