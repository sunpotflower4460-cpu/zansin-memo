import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { workAssemblyPassages } from '../domain/plus/collection';
import { theme } from '../styles/theme';
import { triggerLightFeedback } from '../utils/feedback';
import { PlusInput } from './PlusUI';
import { craftMaterialMarks } from './StudioCraftVisuals';
import { IconButton, studioColors, studioStyles } from './StudioUI';

type Passage = ReturnType<typeof workAssemblyPassages>[number];

export function StudioWorkAssembly({ passages, order, bridge, onOrder, onBridge }: {
  passages: readonly Passage[]; order: number[]; bridge: string;
  onOrder: (order: number[]) => void; onBridge: (text: string) => void;
}) {
  const [placed, setPlaced] = useState<number>();
  function arrange(next: number[], slot?: number) {
    triggerLightFeedback();
    setPlaced(slot);
    onOrder(next);
  }
  function move(index: number, direction: -1 | 1) {
    const next = [...order];
    [next[index], next[index + direction]] = [next[index + direction], next[index]];
    arrange(next, order[index]);
  }
  function strip(slot: number, i: number) {
    const passage = passages.find((entry) => entry.slot === slot);
    if (!passage) return null;
    const { snapshot, quote } = passage;
    const title = snapshot.title || '題名のないメモ';
    const mark = craftMaterialMarks[slot];
    const active = slot === placed;
    return <View key={slot} style={styles.threadRow}>
      <View aria-hidden style={[styles.stitch, { borderColor: mark.ink, backgroundColor: active ? mark.ink : mark.fill }]}>
        <Ionicons name={active ? 'checkmark' : mark.icon} size={10} color={active ? '#fffdfa' : mark.ink} />
      </View>
      <View testID={active ? 'work-assembly-placed' : undefined} style={[styles.strip, { backgroundColor: mark.fill, borderColor: active ? mark.ink : mark.border }]}>
        <View style={styles.header}>
          <Text numberOfLines={2} style={[styles.sourceTitle, studioStyles.grow, { color: mark.ink }]}>{title}</Text>
          {i > 0 && <IconButton label={`「${title}」を一つ前へ`} icon="arrow-up" color={mark.ink} onPress={() => move(i, -1)} />}
          {i < order.length - 1 && <IconButton label={`「${title}」を一つ後ろへ`} icon="arrow-down" color={mark.ink} onPress={() => move(i, 1)} />}
          {order.length > 2 && <IconButton label={`「${title}」を紙面から外す`} icon="close" color={mark.ink}
            onPress={() => arrange(order.filter((value) => value !== slot))} />}
        </View>
        <Text selectable style={styles.quote} testID="work-assembly-quote">{quote}</Text>
      </View>
    </View>;
  }
  return <View style={styles.mat} testID="studio-work-assembly">
    {order.length > 0 && <View style={styles.thread}>
      <View aria-hidden pointerEvents="none" style={styles.spine} />
      {strip(order[0], 0)}
      <View style={styles.threadRow} key="bridge">
        <View aria-hidden style={[styles.stitch, styles.pen]}><Ionicons name="create-outline" size={12} color={studioColors.green} /></View>
        <PlusInput accessibilityLabel="一節をつなぐ自分の言葉" placeholder="つなぐ言葉を添える" value={bridge} multiline onChangeText={onBridge}
          style={styles.bridgeInput} />
      </View>
      {order.slice(1).map((slot, i) => strip(slot, i + 1))}
    </View>}
    {passages.filter(({ slot }) => !order.includes(slot)).map(({ slot, snapshot }) => {
      const title = snapshot.title || '題名のないメモ';
      const mark = craftMaterialMarks[slot];
      return <Pressable key={slot} accessibilityRole="button" accessibilityLabel={`「${title}」を紙面に加える`}
        onPress={() => arrange([...order, slot], slot)} style={({ pressed }) => [styles.loose, { borderColor: mark.border, backgroundColor: mark.fill },
          pressed && studioStyles.quiet]}>
        <Ionicons aria-hidden name={mark.icon} size={16} color={mark.ink} />
        <Text style={[styles.sourceTitle, studioStyles.grow, { color: mark.ink }]} numberOfLines={2}>{title}</Text>
        <Ionicons aria-hidden name="add" size={20} color={mark.ink} />
      </Pressable>;
    })}
    {order.length < 2 && <Text style={studioStyles.error} accessibilityLiveRegion="polite">綴るには、読める一節が2つ必要です。</Text>}
  </View>;
}

const styles = StyleSheet.create({
  mat: { gap: 8 },
  thread: { gap: 7 },
  spine: { position: 'absolute', top: 23, bottom: 19, left: 8, width: 1, backgroundColor: '#aebdaf' },
  threadRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  stitch: { width: 17, height: 17, borderRadius: 9, marginTop: 13, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  pen: { borderColor: '#aebdaf', backgroundColor: '#fffdf7' },
  strip: { flex: 1, minWidth: 0, borderWidth: 1, borderLeftWidth: 3, borderRadius: 7, paddingHorizontal: 9, paddingBottom: 9, gap: 2 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44 },
  sourceTitle: { fontSize: 12, fontWeight: '700', lineHeight: 18 },
  quote: { fontFamily: theme.fonts.serif, fontSize: 16, lineHeight: 25, color: studioColors.text },
  bridgeInput: { flex: 1, minWidth: 0, minHeight: 44, paddingVertical: 9, backgroundColor: '#fffdf7', borderColor: '#dfd5c1' },
  loose: { marginLeft: 23, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 10,
    borderWidth: 1, borderStyle: 'dashed', borderRadius: 7 },
});
