import { Ionicons } from '@expo/vector-icons';
import * as React from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { MapIndex } from '../domain/plus/map';
import type { AtlasGroup } from '../domain/plus/studioAtlas';
import { theme } from '../styles/theme';
import { toSeedSnippet } from '../utils/seedText';
import { focusControl } from './PlusUI';
import { studioColors, studioStyles } from './StudioUI';

type OverviewCard = { id: string; title: string; kind: AtlasGroup['kind'] | 'more'; count?: number; depth?: number;
  label: string; open: (restore: () => void) => void };
export const atlasOverviewBatch = 12;
const wire = '#729079';

function RouteMark({ depth }: { depth: number }) {
  return <View style={styles.mark} aria-hidden testID="studio-atlas-overview-path">
    <View style={styles.pathStart} />
    <View style={styles.pathLine} />
    {depth > 2 && <><View style={styles.pathStop} /><View style={[styles.pathLine, depth > 3 && styles.longPath]} /></>}
    <View style={styles.pathStop} />
  </View>;
}

function Wing({ cards, focusId, left = false, stacked = false }: { cards: readonly OverviewCard[]; focusId?: string; left?: boolean; stacked?: boolean }) {
  return <View style={stacked ? styles.stackedWing : styles.wing}>
    {cards.map((card, i) => <OverviewLeaf key={card.id} card={card} left={left} first={!stacked && i === 0}
      last={i === cards.length - 1} focusOnMount={card.id === focusId} />)}
  </View>;
}

function OverviewLeaf({ card, left, first, last, focusOnMount }: {
  card: OverviewCard; left: boolean; first: boolean; last: boolean; focusOnMount: boolean;
}) {
  const control = React.useRef<View>(null);
  React.useEffect(() => {
    if (focusOnMount) focusControl(control.current);
  }, [focusOnMount]);
  const hint = [card.count && `${card.count}件のメモ`, card.depth && `中心から${card.depth}つ先まで`].filter(Boolean).join('。');
  return <View style={[styles.leaf, left ? styles.leftLeaf : styles.rightLeaf]}>
    <View pointerEvents="none" aria-hidden style={[styles.rail, left ? styles.leftRail : styles.rightRail, first && styles.railStart, last && styles.railEnd]} />
    <View pointerEvents="none" aria-hidden style={[styles.twig, left ? styles.leftTwig : styles.rightTwig]} />
    <Pressable ref={control} accessibilityRole="button" accessibilityLabel={card.label} accessibilityHint={hint || undefined}
      onPress={() => card.open(() => focusControl(control.current))}
      style={({ pressed }) => [styles.card, card.kind === 'branch' && styles.branchCard, card.kind === 'more' && styles.moreCard,
        pressed && studioStyles.quiet]}>
      <View style={styles.cardTop} aria-hidden>
        {card.depth ? <RouteMark depth={card.depth} /> : <Ionicons name={card.kind === 'direct' ? 'document-text-outline' :
          card.kind === 'more' ? 'ellipsis-horizontal' : 'layers-outline'} size={12} color={studioColors.green} />}
        {!!card.count && <Text numberOfLines={1} style={styles.cardCount}>{card.count}件</Text>}
      </View>
      <Text numberOfLines={2} style={styles.cardTitle}>{card.title}</Text>
    </Pressable>
  </View>;
}

export function StudioAtlasOverview({ index, centerId, groups, depth, limit, onGroup, onNote, onMore }: {
  index: MapIndex; centerId: string; groups: readonly AtlasGroup[]; depth: ReadonlyMap<string, number>; limit: number;
  onGroup: (group: AtlasGroup, restore: () => void) => void; onNote: (id: string, restore: () => void) => void; onMore: () => void;
}) {
  const { width, fontScale } = useWindowDimensions();
  const focusBranch = React.useRef<number>(undefined);
  const branchCount = groups.reduce((count, group) => count + (group.kind === 'direct' ? group.seedIds.length : 1), 0);
  const cards = groups.slice(0, limit).flatMap<OverviewCard>((group) => {
    if (group.kind === 'direct') {
      return group.seedIds.slice(0, limit).map((id) => {
        const title = toSeedSnippet(index.byId.get(id)!, 50);
        return { id: `note:${id}`, title, kind: 'direct', label: `「${title}」のメモを開く`, open: (restore) => onNote(id, restore) };
      });
    }
    return [{ id: group.id, title: group.title, kind: group.kind, count: group.seedIds.length,
      depth: group.furthestId ? depth.get(group.furthestId) : undefined,
      label: `「${group.title}」のまとまりを開く`, open: (restore) => onGroup(group, restore) }];
  });
  const shown = cards.slice(0, limit);
  const focusId = focusBranch.current === undefined ? undefined : shown[focusBranch.current]?.id;
  if (branchCount > limit) {
    const remaining = branchCount - limit;
    const total = groups.reduce((count, group) => count + group.seedIds.length, 0);
    shown.push({ id: 'other-branches', title: `ほか ${remaining}枝`, kind: 'more', count: total - shown.reduce((count, card) => count + (card.count ?? 1), 0),
      label: `残り${remaining}枝を見る`, open: () => { focusBranch.current = limit; onMore(); } });
  }
  const left = shown.filter((_, i) => i % 2 === 1);
  const right = shown.filter((_, i) => i % 2 === 0);
  const compact = width < 350 && fontScale <= 1.26;
  const center = <View style={[styles.center, compact && styles.compactCenter]}>
    <Ionicons name="locate-outline" size={15} color="#dce9dc" aria-hidden />
    <Text style={styles.centerLabel}>中心のメモ</Text>
    <Text accessibilityRole="header" numberOfLines={2} style={[styles.centerTitle, compact && styles.compactTitle]}>
      {toSeedSnippet(index.byId.get(centerId)!, 52)}</Text>
  </View>;
  const stacked = width < 320 || fontScale > 1.26;
  return <View style={styles.summary} testID="studio-atlas-overview">
    <View style={styles.counts}>
      <Text style={styles.countLabel}>庭のメモ</Text><Text style={styles.countValue}>{index.live.length}件</Text>
      <Text style={[styles.countLabel, styles.branchTotal]}>{branchCount}枝</Text>
    </View>
    {stacked || !shown.length ? <View style={styles.canvas}>
      {center}
      {shown.length ? <Wing cards={shown} focusId={focusId} stacked /> : <Text style={styles.empty}>中心につながる枝はまだありません。</Text>}
    </View> : <View style={[styles.canvas, styles.spread]}>
      {!!left.length && <Wing cards={left} focusId={focusId} left />}
      <View style={[styles.hub, compact && styles.compactHub, !left.length && styles.singleHub]}>
        {!!left.length && <View pointerEvents="none" aria-hidden style={styles.leftBridge} />}
        <View pointerEvents="none" aria-hidden style={styles.rightBridge} />
        {center}
      </View>
      <Wing cards={right} focusId={focusId} />
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  summary: { gap: 8 },
  counts: { flexDirection: 'row', alignItems: 'baseline', gap: 6, paddingHorizontal: 3 },
  countLabel: { color: studioColors.muted, fontSize: 13, lineHeight: 18 },
  countValue: { color: studioColors.text, fontSize: 18, lineHeight: 24, fontWeight: '700' },
  branchTotal: { marginLeft: 'auto', color: studioColors.green, fontWeight: '700' },
  canvas: { padding: 9, borderWidth: 1, borderColor: '#cad8c7', borderRadius: 19, backgroundColor: '#edf1e7' },
  spread: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
  wing: { flex: 1, minWidth: 0 },
  stackedWing: { paddingLeft: 10 },
  hub: { width: '36%', paddingHorizontal: 7, justifyContent: 'center' },
  compactHub: { width: '38%', paddingHorizontal: 4 },
  singleHub: { width: '47%', paddingLeft: 0 },
  center: { alignItems: 'center', minHeight: 68, padding: 7, gap: 3, backgroundColor: '#244936', borderRadius: 12, justifyContent: 'center' },
  compactCenter: { paddingHorizontal: 4 },
  centerLabel: { color: '#d9e9d9', fontSize: 10, lineHeight: 14, fontWeight: '700', textAlign: 'center' },
  centerTitle: { color: '#fffdf5', fontFamily: theme.fonts.serif, fontSize: 16, lineHeight: 22, fontWeight: '700', textAlign: 'center' },
  compactTitle: { fontSize: 14, lineHeight: 19 },
  leftBridge: { position: 'absolute', top: '50%', left: 0, width: 8, height: 2, backgroundColor: wire },
  rightBridge: { position: 'absolute', top: '50%', right: 0, width: 8, height: 2, backgroundColor: wire },
  leaf: { paddingVertical: 3 },
  leftLeaf: { paddingRight: 9 },
  rightLeaf: { paddingLeft: 9 },
  rail: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: wire },
  leftRail: { right: 0 },
  rightRail: { left: 0 },
  railStart: { top: '50%' },
  railEnd: { bottom: '50%' },
  twig: { position: 'absolute', top: '50%', width: 9, height: 2, backgroundColor: wire },
  leftTwig: { right: 0 },
  rightTwig: { left: 0 },
  card: { minHeight: 44, gap: 2, justifyContent: 'center', paddingVertical: 4, paddingHorizontal: 5,
    borderWidth: 1, borderColor: '#b4c5b0', borderRadius: 9, backgroundColor: studioColors.surface },
  branchCard: { backgroundColor: '#f5faf2', borderColor: '#9ab49a' },
  moreCard: { backgroundColor: '#e5eee1', borderStyle: 'dashed' },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 13, gap: 2 },
  cardTitle: { color: studioColors.text, fontSize: 12, lineHeight: 16, fontWeight: '700' },
  cardCount: { color: studioColors.green, fontSize: 11, lineHeight: 14, fontWeight: '700', flexShrink: 1 },
  mark: { flexDirection: 'row', alignItems: 'center' },
  pathStart: { width: 6, height: 6, borderRadius: 2, backgroundColor: studioColors.green },
  pathStop: { width: 5, height: 5, borderRadius: 2, borderWidth: 1, borderColor: studioColors.green },
  pathLine: { width: 6, borderTopWidth: 1, borderColor: studioColors.green },
  longPath: { borderStyle: 'dashed' },
  empty: { color: studioColors.muted, fontSize: 13, lineHeight: 19, marginTop: 8, textAlign: 'center' },
});
