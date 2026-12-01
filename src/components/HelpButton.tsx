import { Ionicons } from '@expo/vector-icons';
import * as React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { theme } from '../styles/theme';
import { FIXED_BAR_TEXT_SCALE } from '../styles/textScale';
import type { HelpContent } from '../utils/helpTexts';
import { AnimatedPressable } from './AnimatedPressable';
import { PrimaryButton } from './PrimaryButton';

type HelpButtonProps = {
  content: HelpContent;
};

// 見出しの横に置く小さな「？」。タップすると、その画面の見かた・使いかたを短く説明する。
export function HelpButton({ content }: HelpButtonProps) {
  const [open, setOpen] = React.useState(false);
  const insets = useSafeAreaInsets();

  return (
    <>
      <AnimatedPressable
        onPress={() => setOpen(true)}
        haptic="light"
        style={styles.button}
        accessibilityRole="button"
        accessibilityLabel={`${content.title}の説明を開く`}
      >
        <Ionicons name="help-circle-outline" size={24} color={theme.colors.textMuted} />
      </AnimatedPressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={[styles.backdrop, { paddingTop: insets.top + theme.spacing.md, paddingBottom: insets.bottom + theme.spacing.md }]}>
          {/* 背景は説明の後ろに敷くだけ。説明を包むと、VoiceOverで読めなくなり、長い説明も送れなくなる。 */}
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} accessible={false} />
          <View style={styles.sheet} accessibilityViewIsModal>
            {/* 大きな文字では説明が画面に収まらないので送れるようにし、「とじる」は常に見せる。 */}
            <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollBody}>
              <View style={styles.titleRow}>
                <Ionicons name="leaf-outline" size={20} color={theme.colors.primary} />
                <Text style={styles.title} accessibilityRole="header">
                  {content.title}
                </Text>
              </View>
              {content.lines.map((line) => (
                <Text key={line} style={styles.line}>
                  {line}
                </Text>
              ))}
            </ScrollView>
            <PrimaryButton label="とじる" onPress={() => setOpen(false)} maxTextScale={FIXED_BAR_TEXT_SCALE} />
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(43, 42, 38, 0.45)',
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.lg,
  },
  scroll: { flexGrow: 0, flexShrink: 1 },
  scrollBody: { gap: theme.spacing.sm },
  sheet: {
    maxHeight: '100%',
    flexShrink: 1,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.xl,
    borderWidth: 1,
    borderColor: theme.colors.rule,
    padding: theme.spacing.lg,
    gap: theme.spacing.sm,
    ...theme.shadows.floating,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 2,
  },
  title: {
    fontSize: theme.typography.sectionTitle,
    fontWeight: '700',
    fontFamily: theme.fonts.serif,
    color: theme.colors.text,
    flexShrink: 1,
  },
  line: {
    fontSize: theme.typography.body,
    lineHeight: 25,
    color: theme.colors.textMuted,
  },
});
