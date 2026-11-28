import { Ionicons } from '@expo/vector-icons';
import React, { useRef, useState } from 'react';
import {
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

interface ChatMsg {
  id: string;
  role: 'assistant' | 'user';
  text: string;
}

const SUGGESTIONS = [
  '¿Qué puedo cenar hoy?',
  '¿Cómo voy con mi proteína?',
  'Snack rápido sin pasarme',
];

export default function CoachScreen() {
  const scheme = useColorScheme();
  const theme = VitalPalette[scheme === 'dark' ? 'dark' : 'light'];
  const { calorieGoal, proteinGoal, totals } = useVitalFit();

  const nextIdRef = useRef(1);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: 'init-1',
      role: 'assistant',
      text: '¡Hola! Soy tu Coach VitalFit. Pregúntame qué comer según tus calorías y macros restantes de hoy.',
    },
  ]);

  const sendMessage = (textToSend?: string) => {
    const query = (textToSend ?? input).trim();
    if (!query) return;

    const remainingKcal = Math.max(calorieGoal - totals.calories, 0);
    const remainingProt = Math.max(proteinGoal - totals.protein, 0);

    const userMsg: ChatMsg = { id: `u-${nextIdRef.current++}`, role: 'user', text: query };

    const replyText =
      query.toLowerCase().includes('prote')
        ? `Llevas ${Math.round(totals.protein)}g de proteína de tu meta de ${proteinGoal}g. Te faltan ${Math.round(remainingProt)}g: una pechuga de 150g o 1 scoop de proteína + yogur griego te deja casi al día.`
        : `Te quedan ${remainingKcal} kcal disponibles hoy y ${Math.round(remainingProt)}g de proteína. Una cena ligera ideal: salmón o pollo a la plancha con vegetales salteados (~420 kcal).`;

    const botMsg: ChatMsg = { id: `a-${nextIdRef.current++}`, role: 'assistant', text: replyText };

    setMessages((prev) => [...prev, userMsg, botMsg]);
    if (!textToSend) setInput('');
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top']}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.header}>
          <Text style={[styles.title, { color: theme.text }]}>Coach IA</Text>
          <Text style={[styles.subtitle, { color: theme.textMuted }]}>
            Respuestas simples basadas en tu día
          </Text>
        </View>

        <ScrollView contentContainerStyle={styles.chatScroll} showsVerticalScrollIndicator={false}>
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <View
                key={msg.id}
                style={[
                  styles.bubble,
                  isUser ? styles.bubbleUser : styles.bubbleBot,
                  {
                    backgroundColor: isUser ? theme.primary : theme.card,
                    borderColor: isUser ? theme.primary : theme.border,
                  },
                ]}>
                <Text style={{ color: isUser ? '#FFFFFF' : theme.text, fontSize: 14, lineHeight: 20 }}>
                  {msg.text}
                </Text>
              </View>
            );
          })}
        </ScrollView>

        <View style={styles.footer}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {SUGGESTIONS.map((s) => (
              <Pressable
                key={s}
                onPress={() => sendMessage(s)}
                style={[styles.chip, { backgroundColor: theme.card, borderColor: theme.border }]}>
                <Text style={[styles.chipText, { color: theme.text }]}>{s}</Text>
              </Pressable>
            ))}
          </ScrollView>

          <View style={[styles.inputBar, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder="Escribe tu duda nutricional..."
              placeholderTextColor={theme.textMuted}
              style={[styles.input, { color: theme.text }]}
              onSubmitEditing={() => sendMessage()}
            />
            <Pressable
              onPress={() => sendMessage()}
              style={[styles.sendBtn, { backgroundColor: theme.primary }]}>
              <Ionicons name="arrow-up" size={18} color="#FFFFFF" />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 8 },
  title: { fontSize: 24, fontWeight: '800', letterSpacing: -0.4 },
  subtitle: { fontSize: 13, marginTop: 2 },
  chatScroll: { padding: 18, gap: 10 },
  bubble: {
    maxWidth: '84%',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderWidth: 1,
  },
  bubbleUser: { alignSelf: 'flex-end', borderBottomRightRadius: 4 },
  bubbleBot: { alignSelf: 'flex-start', borderBottomLeftRadius: 4 },
  footer: { paddingHorizontal: 14, paddingBottom: 14, gap: 10 },
  chips: { gap: 8, paddingHorizontal: 4 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  chipText: { fontSize: 12, fontWeight: '600' },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    paddingLeft: 16,
    paddingRight: 6,
    paddingVertical: 6,
  },
  input: { flex: 1, fontSize: 14, paddingVertical: 6 },
  sendBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
