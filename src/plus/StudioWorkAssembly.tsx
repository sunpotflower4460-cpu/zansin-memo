import { Ionicons } from '@expo/vector-icons';
import { Fragment } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { workAssemblyPassages } from '../domain/plus/collection';
import { theme } from '../styles/theme';
import { triggerLightFeedback } from '../utils/feedback';
import { PlusInput } from './PlusUI';
import { craftMaterialMarks } from './StudioCraftVisuals';
import { IconButton, StudioAction, studioColors, studioStyles } from './StudioUI';

type Passage = ReturnType<typeof workAssemblyPassages>[number];
const stripControl = '#fffdf6bd';

export function StudioWorkAssembly({ passages, order, bridge, onOrder, onBridge }: {
  passages: readonly Passage[]; order: number[]; bridge: string;
  onOrder: (order: number[]) => void; onBridge: (text: string) => void;
}) {
  function arrange(next: number[]) {
    triggerLightFeedback();
    onOrder(next);
  }
  function move(index: number, direction: -1 | 1) {
    const next = [...order];
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    arrange(next);
  }
  return <View style={styles.mat} testID="studio-work-assembly">
    {order.map((slot, i) => {
      const passage = passages.find((entry) => entry.slot === slot);
      if (!passage) return null;
      const { snapshot, quote } = passage;
      const title = snapshot.title || '題名のないメモ';
      const mark = craftMaterialMarks[slot];
      return <Fragment key={slot}>
        <View style={[styles.strip, { backgroundColor: mark.fill, borderColor: mark.border }]}>
          <View style={styles.header}>
            <Ionicons aria-hidden name={mark.icon} size={16} color={mark.ink} />
            <Text numberOfLines={2} style={[styles.sourceTitle, studioStyles.grow, { color: mark.ink }]}>{title}</Text>
            {i > 0 && <IconButton label={`「${title}」を一つ前へ`} icon="arrow-up" color={mark.ink} background={stripControl}
              onPress={() => move(i, -1)} />}
            {i < order.length - 1 && <IconButton label={`「${title}」を一つ後ろへ`} icon="arrow-down" color={mark.ink} background={stripControl}
              onPress={() => move(i, 1)} />}
            {order.length > 2 && <IconButton label={`「${title}」を紙面から外す`} icon="close" color={mark.ink} background={stripControl}
              onPress={() => arrange(order.filter((value) => value !== slot))} />}
          </View>
          <Text selectable style={styles.quote} testID="work-assembly-quote">{quote}</Text>
        </View>
        {i === 0 && <View style={styles.bridge}>
          <Ionicons aria-hidden name="create-outline" size={17} color={studioColors.green} />
          <PlusInput accessibilityLabel="一節をつなぐ自分の言葉" placeholder="つなぐ言葉を添える" value={bridge} multiline onChangeText={onBridge}
            style={styles.bridgeInput} />
        </View>}
      </Fragment>;
    })}
    {passages.filter(({ slot }) => !order.includes(slot)).map(({ slot, snapshot }) => <StudioAction key={slot} icon="add"
      label={`「${snapshot.title || '題名のないメモ'}」を紙面に加える`} title={`${snapshot.title || '題名のないメモ'}を加える`}
      onPress={() => arrange([...order, slot])} />)}
    {order.length < 2 && <Text style={studioStyles.error} accessibilityLiveRegion="polite">綴るには、読める一節が2つ必要です。</Text>}
  </View>;
}

const styles = StyleSheet.create({
  mat: { gap: 6, padding: 9, borderWidth: 1, borderColor: '#e0d8c6', borderRadius: 16, backgroundColor: '#f0ebdf' },
  strip: { borderWidth: 1, borderLeftWidth: 4, borderRadius: 9, paddingHorizontal: 10, paddingBottom: 9, gap: 2 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44 },
  sourceTitle: { fontSize: 12, fontWeight: '700', lineHeight: 18 },
  quote: { fontFamily: theme.fonts.serif, fontSize: 16, lineHeight: 25, color: studioColors.text },
  bridge: { flexDirection: 'row', alignItems: 'center', paddingLeft: 8, gap: 6 },
  bridgeInput: { flex: 1, minWidth: 0, minHeight: 44, paddingVertical: 9, backgroundColor: '#fffdf7', borderColor: '#dfd5c1' },
});
