import { Ionicons } from '@expo/vector-icons';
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

import { VitalPalette } from '@/constants/vitalfit';
import { useVitalFit } from '@/context/VitalFitContext';
import { useColorScheme } from '@/hooks/use-color-scheme';

export default function RegisterScreen() {
  const scheme = useColorScheme();
  const theme = VitalPalette[scheme === 'dark' ? 'dark' : 'light'];
  const router = useRouter();
  const { register } = useVitalFit();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [invitationCode, setInvitationCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRegister = async () => {
    if (!name.trim() || !email.trim() || password.length < 6 || !invitationCode.trim()) {
      setError('Completa nombre, correo, contraseña (mín. 6) y código de invitación.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await register({
        name: name.trim(),
        email: email.trim(),
        password,
        invitationCode: invitationCode.trim(),
        phone: phone.trim() || undefined,
      });
      router.replace('/plans');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No pudimos crear tu cuenta.');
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
          <Pressable onPress={() => router.back()} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={22} color={theme.text} />
          </Pressable>

          <View style={styles.header}>
            <Text style={[styles.title, { color: theme.text }]}>Crea tu cuenta VitalFit</Text>
            <Text style={[styles.subtitle, { color: theme.textMuted }]}>
              Usa el código de invitación de tu entrenador o sede
            </Text>
          </View>

          {error && (
            <View style={[styles.errorBox, { backgroundColor: '#FEE2E2' }]}>
              <Ionicons name="alert-circle" size={18} color="#B91C1C" />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          <View style={styles.form}>
            <Text style={[styles.label, { color: theme.textMuted }]}>Nombre completo *</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Ej: Juan David Vélez"
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { backgroundColor: theme.card, color: theme.text, borderColor: theme.border }]}
            />

            <Text style={[styles.label, { color: theme.textMuted }]}>Correo electrónico *</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="tu@correo.com"
              placeholderTextColor={theme.textMuted}
              autoCapitalize="none"
              keyboardType="email-address"
              style={[styles.input, { backgroundColor: theme.card, color: theme.text, borderColor: theme.border }]}
            />

            <Text style={[styles.label, { color: theme.textMuted }]}>WhatsApp / Teléfono (opcional)</Text>
            <TextInput
              value={phone}
              onChangeText={setPhone}
              placeholder="+57 300 000 0000"
              placeholderTextColor={theme.textMuted}
              keyboardType="phone-pad"
              style={[styles.input, { backgroundColor: theme.card, color: theme.text, borderColor: theme.border }]}
            />

            <Text style={[styles.label, { color: theme.textMuted }]}>Contraseña (mín. 6 caracteres) *</Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="••••••••"
              placeholderTextColor={theme.textMuted}
              secureTextEntry
              style={[styles.input, { backgroundColor: theme.card, color: theme.text, borderColor: theme.border }]}
            />

            <Text style={[styles.label, { color: theme.textMuted }]}>Código de invitación *</Text>
            <TextInput
              value={invitationCode}
              onChangeText={setInvitationCode}
              placeholder="Ej: VITAL-2026"
              placeholderTextColor={theme.textMuted}
              autoCapitalize="characters"
              style={[styles.input, { backgroundColor: theme.card, color: theme.text, borderColor: theme.border }]}
            />

            <Pressable
              onPress={handleRegister}
              disabled={loading}
              style={[styles.primaryBtn, { backgroundColor: theme.primary }]}>
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryBtnText}>Crear cuenta y elegir plan</Text>
              )}
            </Pressable>

            <Pressable onPress={() => router.replace('/login')} style={styles.loginLink}>
              <Text style={[styles.loginLinkText, { color: theme.primary }]}>
                ¿Ya tienes cuenta? Inicia sesión
              </Text>
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 22, gap: 16, paddingBottom: 36 },
  backBtn: { alignSelf: 'flex-start', paddingVertical: 6 },
  header: { gap: 4 },
  title: { fontSize: 24, fontWeight: '800', letterSpacing: -0.4 },
  subtitle: { fontSize: 13 },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 14,
  },
  errorText: { color: '#B91C1C', fontSize: 13, fontWeight: '600', flex: 1 },
  form: { gap: 10 },
  label: { fontSize: 12, fontWeight: '700', marginLeft: 2 },
  input: {
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 15,
    paddingVertical: 13,
    fontSize: 15,
  },
  primaryBtn: {
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  loginLink: { alignItems: 'center', paddingVertical: 10 },
  loginLinkText: { fontSize: 13, fontWeight: '700' },
});
