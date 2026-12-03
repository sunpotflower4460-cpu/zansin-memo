import { Ionicons } from '@expo/vector-icons';
import * as React from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, Easing, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { CraftIdea } from '../domain/plus/craft';
import { ideaExcerpt } from '../domain/plus/ideaDraw';
import { theme } from '../styles/theme';
import { triggerLightFeedback } from '../utils/feedback';
import { createId } from '../utils/ids';
import { buttonSelectionProps } from './PlusUI';
import { StudioCraftMark } from './StudioCraftVisuals';
import { drawLocalIdea, localIdeaAvailability } from './studioLanguage';
import { StudioAction, StudioTitle, studioColors, studioStyles } from './StudioUI';

type DeckIdea = CraftIdea & { summary?: string };
export type DrawnCard<T extends DeckIdea> = { id: string; value: T; kind: 'recipe' | 'on_device' };

export function StudioIdeaDeck<T extends DeckIdea>({ original, cards, recipeOptions = [], initialId, aim, excerpts = [],
  canDraw, canUseAI, asAI, originLabel, aiScope, backLabel, onBack, onDraw, useLabel, onUse }: {
  original: T; cards: readonly DrawnCard<T>[]; recipeOptions?: readonly { id: string; value: T }[]; initialId?: string;
  aim: string; excerpts?: string[]; canDraw: () => boolean; canUseAI: () => boolean; asAI: (idea: CraftIdea) => T;
  originLabel: string; aiScope: string; backLabel: string; onBack: () => void; onDraw: (card: DrawnCard<T>) => void;
  useLabel: string; onUse: (id: string | undefined, idea: T) => void | Promise<string | undefined>;
}) {
  const [selectedId, setSelectedId] = React.useState(initialId);
  const [reading, setReading] = React.useState(false);
  const [thinking, setThinking] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [notice, setNotice] = React.useState('');
  const [aiReady, setAIReady] = React.useState<boolean>();
  const pending = React.useRef(false);
  const drawnRecipes = React.useRef(new Set<string>());
  const mounted = React.useRef(true);
  const reduceMotion = React.useRef(true);
  const reveal = React.useRef(new Animated.Value(1)).current;
  const allowsAI = canUseAI();
  React.useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  React.useEffect(() => {
    if (Platform.OS === 'web') return;
    let active = true;
    const update = (reduced: boolean) => { if (active) reduceMotion.current = reduced; };
    void AccessibilityInfo.isReduceMotionEnabled().then(update).catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', update);
    return () => { active = false; subscription.remove(); };
  }, []);
  React.useEffect(() => {
    if (!allowsAI) return;
    let active = true;
    void localIdeaAvailability().then((ready) => { if (active) setAIReady(ready); });
    return () => { active = false; };
  }, [allowsAI]);

  const available = recipeOptions.filter((item) => !cards.some(({ id }) => item.id === id));
  const card = cards.find(({ id }) => id === selectedId);
  const value = card?.value ?? original;
  const label = card ? card.kind === 'recipe' ? 'レシピの別案' : '端末内AIの別案' : originLabel;
  const excerpt = ideaExcerpt(value.body, 92);
  const summary = value.summary ?? (excerpt === value.body.trim() ? excerpt : `${excerpt}…`);
  const locked = saving || thinking;
  const canAct = !locked && canDraw();
  const canChoose = card?.id !== initialId;
  const hand = [{ id: undefined, value: original, kind: 'original' as const }, ...cards];

  function select(id?: string) {
    triggerLightFeedback();
    setSelectedId(id); setReading(false); setNotice('');
  }

  function revealCard(card: DrawnCard<T>) {
    onDraw(card); select(card.id);
    if (Platform.OS === 'web' ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : reduceMotion.current) return;
    reveal.setValue(0);
    Animated.timing(reveal, { toValue: 1, duration: 120, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
  }

  function drawRecipe() {
    if (pending.current || !canDraw()) return;
    const remaining = available.filter(({ id }) => !drawnRecipes.current.has(id));
    if (!remaining.length) return;
    const next = remaining[Math.floor(Math.random() * remaining.length)];
    drawnRecipes.current.add(next.id);
    revealCard({ ...next, kind: 'recipe' });
  }

  async function drawAI() {
    if (pending.current || !aiReady || !canDraw() || !canUseAI()) return;
    pending.current = true; setThinking(true); setNotice('');
    try {
      const result = await drawLocalIdea({ aim, excerpts, previous: value, seen: [original, ...cards.map((entry) => entry.value)],
        allowed: () => mounted.current && canDraw() && canUseAI() });
      if (!mounted.current) return;
      if (result.status === 'ready') {
        const next: DrawnCard<T> = { id: createId(), value: asAI(result.idea), kind: 'on_device' };
        revealCard(next);
      } else {
        setNotice({ blocked: '利用権や素材を確かめてから、案を引けます。', busy: '端末内AIの処理が終わってから、もう一度引けます。',
          duplicate: '近い案が出ました。もう一度引くと別の方向を試せます。', unavailable: '今は案を引けませんでした。もう一度試せます。' }[result.status]);
      }
    } finally {
      pending.current = false;
      if (mounted.current) setThinking(false);
    }
  }

  async function choose() {
    if (pending.current || !canDraw()) return;
    pending.current = true; setSaving(true); setNotice('');
    try {
      const problem = await onUse(card?.id, value);
      if (problem && mounted.current) setNotice(problem);
    } catch {
      if (mounted.current) setNotice('案を保存できませんでした。もう一度試せます。');
    } finally {
      pending.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  return <ScrollView style={studioStyles.root} contentContainerStyle={[studioStyles.content, styles.page]} testID="studio-idea-deck">
    <StudioTitle title="別案を引く" back={{ label: backLabel, onPress: onBack, disabled: saving }} />
    {cards.length > 0 && <View style={styles.hand} testID="studio-idea-hand">
      {hand.map((entry) => {
        const selected = entry.id === card?.id;
        const caption = entry.kind === 'original' ? originLabel : entry.value.title.startsWith(`${original.title}・`)
          ? entry.value.title.slice(original.title.length + 1) : entry.value.title;
        return <Pressable key={entry.id ?? 'original'} accessibilityRole="button" disabled={locked} {...buttonSelectionProps(selected, locked)}
          accessibilityLabel={entry.id === undefined ? `${originLabel}に戻る` : `${entry.value.title}のカードを選ぶ`}
          accessibilityHint={entry.kind === 'recipe' ? 'レシピの別案' : entry.kind === 'on_device' ? '端末内AIの別案' : original.title}
          onPress={() => { if (!selected) select(entry.id); }}
          style={({ pressed }) => [styles.handCard, selected && styles.selectedCard, (pressed || locked) && studioStyles.quiet]}>
          <View aria-hidden style={styles.glyphs}>
            <Ionicons name={entry.kind === 'recipe' ? 'dice-outline' : entry.kind === 'on_device' ? 'sparkles-outline' : 'copy-outline'}
              size={17} color={entry.kind === 'original' ? studioColors.green : '#5e4672'} />
            {selected && <Ionicons name="checkmark-circle" size={13} color={studioColors.green} />}
          </View>
          <Text numberOfLines={2} style={styles.caption}>{caption}</Text>
        </Pressable>;
      })}
    </View>}
    <View style={styles.stack}>
      <View aria-hidden style={styles.layer} />
      <Animated.View style={[styles.card, card && styles.drawn, {
        transform: [{ translateY: reveal.interpolate({ inputRange: [0, 1], outputRange: [4, 0] }) }] }]}>
        <View style={styles.stamp}>
          <StudioCraftMark icon={card ? card.kind === 'recipe' ? 'dice-outline' : 'sparkles-outline' : 'copy-outline'}
            ink={card ? '#5e4672' : studioColors.green} fill={card ? '#eee4f1' : studioColors.soft} size={30} />
          <Text style={styles.kind}>{label}</Text>
        </View>
        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.title}>{value.title}</Text>
        <Text selectable style={studioStyles.text}>{reading ? value.body : summary}</Text>
        {summary !== value.body && <StudioAction label="カードの全文" title={reading ? '全文を閉じる' : '全文を読む'} plain
          expanded={reading} icon={reading ? 'chevron-up' : 'reader-outline'} onPress={() => setReading(!reading)} />}
      </Animated.View>
    </View>
    {!!notice && <Text accessibilityLiveRegion="polite" style={studioStyles.error}>{notice}</Text>}
    {canChoose && <StudioAction label={useLabel} icon="checkmark" primary disabled={!canAct}
      onPress={() => void choose()} />}
    {recipeOptions.length > 0 && <StudioAction label={cards.some((item) => item.kind === 'recipe') ? 'レシピでもう一案' : 'レシピで引く'}
      icon="dice-outline" primary={!canChoose} disabled={!available.length || !canAct} onPress={drawRecipe} />}
    {recipeOptions.length > 0 && !available.length && <Text style={studioStyles.muted}>このレシピの別案はすべて引きました。</Text>}
    {allowsAI && <>
      {aiReady ? <StudioAction label={cards.some((item) => item.kind === 'on_device') ? '端末内AIでもう一案' : '端末内AIで引く'}
        icon="sparkles-outline" primary={!recipeOptions.length && !canChoose} disabled={!canAct} onPress={() => void drawAI()} /> :
        <Text style={studioStyles.muted}>{aiReady === undefined ? '端末内AIを確認中' : '端末内AIは対応するiPhoneで使えます。'}</Text>}
      {aiReady && <Text style={styles.scope}>{aiScope}</Text>}
    </>}
    {thinking && <View style={studioStyles.row}><ActivityIndicator color={studioColors.green} />
      <Text accessibilityLiveRegion="polite" style={studioStyles.status}>別案を引いています</Text></View>}
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { maxWidth: 570, gap: 10 },
  hand: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  handCard: { flexBasis: 65, flexGrow: 1, maxWidth: 125, minHeight: 54, justifyContent: 'center', alignItems: 'center', gap: 3,
    backgroundColor: studioColors.surface, borderColor: studioColors.rule, borderWidth: 1, borderBottomWidth: 2,
    borderRadius: 7, paddingHorizontal: 4, paddingVertical: 4 },
  selectedCard: { backgroundColor: '#e9efe4', borderColor: '#b6c6b4', borderBottomColor: studioColors.green },
  glyphs: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  caption: { textAlign: 'center', alignSelf: 'stretch', color: studioColors.text, fontSize: 11, lineHeight: 15, fontWeight: '600' },
  stack: { position: 'relative', paddingTop: 7 },
  layer: { position: 'absolute', left: 10, right: 10, top: 0, bottom: 15, borderWidth: 1, borderRadius: 13,
    backgroundColor: '#f1ede1', borderColor: studioColors.rule },
  card: { padding: 14, backgroundColor: studioColors.surface, borderRadius: 13, borderWidth: 1, borderColor: studioColors.rule, gap: 8 },
  drawn: { borderColor: '#cdbcd5' },
  stamp: { minHeight: 34, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  kind: { color: '#5e4672', fontSize: 12, fontWeight: '700', lineHeight: 17, textAlign: 'center' },
  title: { color: studioColors.text, fontFamily: theme.fonts.serif, fontWeight: '600', fontSize: 22, lineHeight: 30, textAlign: 'center' },
  scope: { color: studioColors.muted, fontSize: 12, lineHeight: 17, textAlign: 'center' },
});
