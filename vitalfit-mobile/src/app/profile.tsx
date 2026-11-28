import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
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

export default function ProfileScreen() {
  const scheme = useColorScheme();
  const theme = VitalPalette[scheme === 'dark' ? 'dark' : 'light'];
  const router = useRouter();
  const {
    user,
    isDemo,
    isAuthenticated,
    userName,
    goalLabel,
    selectedPlan,
    calorieGoal,
    proteinGoal,
    carbsGoal,
    fatsGoal,
    apiOrigin,
    updateCalorieGoal,
    updateApiOrigin,
    logout,
  } = useVitalFit();

  const [serverDraft, setServerDraft] = useState(apiOrigin);
  const [savedNotice, setSavedNotice] = useState(false);

  const planName =
    selectedPlan === 'semi_personalized'
      ? 'Plan Completo · Semipersonalizado'
      : 'Plan Solo Rutina';

  const handleSaveServer = async () => {
    await updateApiOrigin(serverDraft);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2000);
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Text style={[styles.title, { color: theme.text }]}>Tu Perfil</Text>

        {/* Account Card */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <View style={styles.avatarRow}>
            <View style={[styles.avatar, { backgroundColor: theme.primarySoft }]}>
              <Ionicons name="person" size={26} color={theme.primaryText} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.name, { color: theme.text }]}>{userName}</Text>
              <Text style={[styles.goal, { color: theme.textMuted }]}>
                {isAuthenticated ? user?.email : `Modo Demo · ${goalLabel}`}
              </Text>
            </View>
            <View
              style={[
                styles.modeBadge,
                { backgroundColor: isDemo ? theme.carbsSoft : theme.primarySoft },
              ]}>
              <Text
                style={[
                  styles.modeBadgeText,
                  { color: isDemo ? theme.carbs : theme.primaryText },
                ]}>
                {isDemo ? 'DEMO' : 'CONECTADO'}
              </Text>
            </View>
          </View>

          {isAuthenticated ? (
            <Pressable
              onPress={logout}
              style={[styles.outlineBtn, { borderColor: theme.border }]}>
              <Ionicons name="log-out-outline" size={18} color={theme.danger} />
              <Text style={[styles.outlineBtnText, { color: theme.danger }]}>Cerrar sesión</Text>
            </Pressable>
          ) : (
            <View style={styles.authRow}>
              <Pressable
                onPress={() => router.push('/login')}
                style={[styles.authBtn, { backgroundColor: theme.primary }]}>
                <Text style={styles.authBtnText}>Iniciar sesión</Text>
              </Pressable>
              <Pressable
                onPress={() => router.push('/register')}
                style={[styles.authBtn, { backgroundColor: theme.cardElevated }]}>
                <Text style={[styles.authBtnAltText, { color: theme.text }]}>Registrarme</Text>
              </Pressable>
            </View>
          )}
        </View>

        {/* Active Plan Card */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <View style={styles.rowBetween}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>Tu plan actual</Text>
            <Ionicons name="ribbon" size={18} color={theme.primary} />
          </View>
          <Text style={[styles.planValue, { color: theme.primary }]}>{planName}</Text>
          <Pressable
            onPress={() => router.push('/plans')}
            style={[styles.planLinkBtn, { backgroundColor: theme.primarySoft }]}>
            <Text style={[styles.planLinkText, { color: theme.primaryText }]}>
              Ver detalle y cambiar de plan
            </Text>
            <Ionicons name="chevron-forward" size={16} color={theme.primaryText} />
          </Pressable>
        </View>

        {/* Calorie Goal Card */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <Text style={[styles.cardTitle, { color: theme.text }]}>Meta diaria de calorías</Text>
          <View style={styles.goalAdjustRow}>
            <Pressable
              onPress={() => updateCalorieGoal(Math.max(1200, calorieGoal - 50))}
              style={[styles.stepBtn, { backgroundColor: theme.cardElevated }]}>
              <Ionicons name="remove" size={20} color={theme.text} />
            </Pressable>
            <Text style={[styles.kcalBig, { color: theme.primary }]}>{calorieGoal} kcal</Text>
            <Pressable
              onPress={() => updateCalorieGoal(calorieGoal + 50)}
              style={[styles.stepBtn, { backgroundColor: theme.cardElevated }]}>
              <Ionicons name="add" size={20} color={theme.text} />
            </Pressable>
          </View>
          <Text style={[styles.macrosSummary, { color: theme.textMuted }]}>
            Proteína {proteinGoal}g · Carbos {carbsGoal}g · Grasas {fatsGoal}g
          </Text>
          <Pressable
            onPress={() => router.push('/onboarding')}
            style={[styles.planLinkBtn, { backgroundColor: theme.cardElevated }]}>
            <Text style={[styles.planLinkText, { color: theme.text }]}>
              Recalcular objetivo con Onboarding
            </Text>
            <Ionicons name="sparkles-outline" size={16} color={theme.primary} />
          </Pressable>
        </View>

        {/* Backend URL config for physical device */}
        <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }]}>
          <Text style={[styles.cardTitle, { color: theme.text }]}>Servidor Backend (API)</Text>
          <Text style={[styles.apiHint, { color: theme.textMuted }]}>
            Si pruebas desde tu iPhone en Wi-Fi, pon la IP local de tu PC (ej: http://192.168.1.10:3000) o tu URL en producción.
          </Text>
          <View style={styles.serverRow}>
            <TextInput
              value={serverDraft}
              onChangeText={setServerDraft}
              autoCapitalize="none"
              placeholder="http://192.168.1.X:3000"
              placeholderTextColor={theme.textMuted}
              style={[
                styles.serverInput,
                { backgroundColor: theme.cardElevated, color: theme.text },
              ]}
            />
            <Pressable
              onPress={handleSaveServer}
              style={[styles.saveServerBtn, { backgroundColor: theme.primary }]}>
              <Text style={styles.saveServerText}>{savedNotice ? '✓' : 'Guardar'}</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 18, gap: 14, paddingBottom: 32 },
  title: { fontSize: 24, fontWeight: '800', letterSpacing: -0.4 },
  card: { borderRadius: 20, padding: 16, borderWidth: 1, gap: 12 },
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 50,
    height: 50,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { fontSize: 17, fontWeight: '800' },
  goal: { fontSize: 12, marginTop: 2 },
  modeBadge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  modeBadgeText: { fontSize: 10, fontWeight: '800' },
  authRow: { flexDirection: 'row', gap: 10 },
  authBtn: { flex: 1, borderRadius: 14, paddingVertical: 12, alignItems: 'center' },
  authBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  authBtnAltText: { fontSize: 13, fontWeight: '700' },
  outlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 11,
  },
  outlineBtnText: { fontSize: 13, fontWeight: '700' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  planValue: { fontSize: 16, fontWeight: '800' },
  planLinkBtn: {
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  planLinkText: { fontSize: 13, fontWeight: '800' },
  goalAdjustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  stepBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kcalBig: { fontSize: 24, fontWeight: '800' },
  macrosSummary: { fontSize: 12, textAlign: 'center' },
  apiHint: { fontSize: 12, lineHeight: 17 },
  serverRow: { flexDirection: 'row', gap: 8 },
  serverInput: {
    flex: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
  },
  saveServerBtn: {
    borderRadius: 12,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  saveServerText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
});
