import { Ionicons } from '@expo/vector-icons';
import * as React from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { MapIndex } from '../domain/plus/map';
import { studioGroupPreview, studioRoute, type AtlasGroup, type studioAtlas } from '../domain/plus/studioAtlas';
import { theme } from '../styles/theme';
import { toSeedSnippet } from '../utils/seedText';
import { focusControl } from './PlusUI';
import { IconButton, studioColors, studioStyles, type StudioIcon } from './StudioUI';

type Atlas = ReturnType<typeof studioAtlas>;
type BranchTone = { icon: StudioIcon; ink: string; fill: string; border: string; detail: string };
const green = { ink: '#3d684b', fill: '#f8fcf4', border: '#bccbb8' };
const ochre = { ink: '#7d572e', fill: '#fffaf0', border: '#d8c7a9' };
const blue = { ink: '#47667a', fill: '#f5f9fa', border: '#bfccd2' };
const tones: Record<AtlasGroup['kind'], BranchTone> = {
  branch: { ...green, icon: 'git-branch-outline', detail: 'このメモを経由' },
  reason: { ...ochre, icon: 'link-outline', detail: 'つながりに添えた理由が同じ' },
  category: { ...blue, icon: 'pricetag-outline', detail: '直接つながる、同じカテゴリのメモ' },
  word: { ...blue, icon: 'text-outline', detail: '直接つながる、本文に共通の言葉があるメモ' },
  direct: { ...green, icon: 'link-outline', detail: '中心に直接つながるメモ' },
  component: { ...green, icon: 'git-network-outline', detail: '中心とは別のまとまり' },
  isolated: { ...green, icon: 'document-text-outline', detail: '保存した線のないメモ' },
};
const wire = '#688270';
const gutter = 28;

type OpenGroup = (group: AtlasGroup, onReturn: () => void) => void;

function BranchNode({ group, index, atlas, note, onOpen }: { group: AtlasGroup; index: MapIndex; atlas?: Atlas; note: boolean; onOpen: OpenGroup }) {
  const control = React.useRef<View>(null);
  const tone = tones[group.kind];
  const route = atlas && group.furthestId ? studioRoute(atlas, group.furthestId) : [];
  const noteTitle = (id: string) => toSeedSnippet(index.byId.get(id)!, 17);
  const longer = route.length > 4;
  const stops = (longer ? [route[2], route.at(-1)!] : route.slice(2)).map(noteTitle);
  const sample = stops.length ? undefined : studioGroupPreview(index, group.seedIds, group.title);
  const preview = stops.length ? stops.join(longer ? '、途中を挟んで、' : '、') : sample;
  return <Pressable ref={control} accessibilityRole="button" accessibilityLabel={note ? `「${group.title}」を地図に表示` : `「${group.title}」のまとまりを開く`}
    accessibilityHint={note ? undefined : [`${group.seedIds.length}件`, tone.detail, preview].filter(Boolean).join('。')}
    onPress={() => onOpen(group, () => focusControl(control.current))}
    style={({ pressed }) => [styles.branch, { backgroundColor: tone.fill, borderColor: tone.border }, pressed && studioStyles.quiet]}>
    <View style={styles.branchTop} aria-hidden>
      <Ionicons name={tone.icon} size={17} color={tone.ink} />
      <View style={studioStyles.grow} />
      {!note && <Text style={[styles.branchCount, { color: tone.ink }]}>{group.seedIds.length}件</Text>}
      <Ionicons name="chevron-forward" size={13} color={tone.ink} />
    </View>
    <Text numberOfLines={2} style={styles.branchTitle}>{group.title}</Text>
    {stops.length === 1 && <View aria-hidden style={styles.firstStop} testID="studio-atlas-branch-preview">
      <View style={[styles.stop, { borderColor: tone.ink }]} />
      <Text numberOfLines={1} style={[styles.branchPreview, studioStyles.grow]}>{stops[0]}</Text>
    </View>}
    {stops.length === 2 && <View aria-hidden testID="studio-atlas-branch-preview">
      <View style={styles.trace}>
        <View style={[styles.stop, { borderColor: tone.ink }]} />
        <View style={[styles.trackLine, longer && styles.longTrack, { borderColor: tone.ink }]} />
        <View style={[styles.stop, { borderColor: tone.ink }]} />
      </View>
      <View style={styles.trace}>
        <Text numberOfLines={2} style={[styles.branchPreview, studioStyles.grow]}>{stops[0]}</Text>
        <Text numberOfLines={2} style={[styles.branchPreview, studioStyles.grow, styles.lastStop]}>{stops[1]}</Text>
      </View>
    </View>}
    {!!sample && <Text numberOfLines={2} style={styles.branchPreview}>{sample}</Text>}
  </Pressable>;
}

export function StudioAtlasMindMap({ index, centerId, atlas, groups, limit, notes = false, count, countLabel = '中心からたどれるメモ', originLabel = '中心のメモ', onOpen, onSearch }: {
  index: MapIndex; centerId: string; atlas?: Atlas; groups: readonly AtlasGroup[]; limit: number; notes?: boolean;
  count: number; countLabel?: string; originLabel?: string; onOpen: OpenGroup; onSearch: (onReturn: () => void) => void;
}) {
  const { width, fontScale } = useWindowDimensions();
  const search = React.useRef<View>(null);
  const entries = groups.slice(0, limit);
  const single = entries.length === 1;
  const paired = !single && width >= 310 && fontScale <= 1.25;
  const levels = paired ? entries.filter((_, i) => i % 2 === 0).map((entry, i) => [entry, entries[i * 2 + 1]] as const)
    : entries.map((entry) => [entry] as const);
  return <View style={styles.map}>
    <View style={styles.mapTools}>
      <View style={studioStyles.grow}>
        <Text style={styles.mapLabel}>{countLabel}</Text>
        <Text style={styles.mapCount}>{count}件</Text>
      </View>
      <IconButton label={atlas ? '全体図からメモを探す' : '枝の中からメモを探す'} icon="search-outline" focusRef={search}
        onPress={() => onSearch(() => focusControl(search.current))} />
    </View>
    <View style={styles.canvas}>
      <View testID="studio-atlas-origin" style={[styles.origin, !paired && !single && entries.length > 0 && styles.wideOrigin]}>
        <View style={styles.originBadge}>
          <Ionicons name="locate-outline" size={15} color="#d9e6d9" aria-hidden />
          <Text style={styles.originLabel}>{originLabel}</Text>
        </View>
        <Text accessibilityRole="header" numberOfLines={2} style={styles.originTitle}>{toSeedSnippet(index.byId.get(centerId)!, 64)}</Text>
      </View>
      <View testID="studio-atlas-branches">
        {levels.map(([left, right], level) => {
          const last = level === levels.length - 1;
          const track = !single && (paired ? styles.pairedTrack : styles.sideTrack);
          const farNode = paired ? right : left;
          return <View key={left.id}>
            <View aria-hidden pointerEvents="none" style={[styles.lead, !paired && !single && styles.sideLead]}><View style={styles.stem} /></View>
            <View style={[styles.level, single && styles.singleLevel]}>
              {paired && <View style={styles.branchSlot}>
                <BranchNode group={left} index={index} atlas={atlas} note={notes} onOpen={onOpen} />
              </View>}
              {track && <View testID="studio-atlas-track" pointerEvents="none" aria-hidden style={track}>
                <View style={[styles.trunk, !paired && styles.sideTrunk, last && styles.lastTrunk]} />
                <Svg width={paired ? gutter : 18} height={28} style={styles.curves}>
                  {paired && <Path d="M14 1 C14 9 10 14 0 14" stroke={tones[left.kind].ink} fill="none" strokeWidth={2} />}
                  {farNode && <Path d={paired ? 'M14 1 C14 9 18 14 28 14' : 'M5 1 C5 8 9 14 18 14'}
                    stroke={tones[farNode.kind].ink} fill="none" strokeWidth={2} />}
                </Svg>
              </View>}
              <View style={styles.branchSlot}>
                {farNode && <BranchNode group={farNode} index={index} atlas={atlas} note={notes} onOpen={onOpen} />}
              </View>
            </View>
          </View>;
        })}
      </View>
      {!entries.length && <Text style={styles.empty}>{atlas ? 'メモをつなぐと、中心から枝が伸びます。' : 'この範囲のメモは地図に表示されています。'}</Text>}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  map: { gap: 8 },
  mapTools: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 2 },
  mapLabel: { color: studioColors.muted, fontSize: 12, fontWeight: '600', lineHeight: 17 },
  mapCount: { color: studioColors.text, fontSize: 18, lineHeight: 24, fontWeight: '700' },
  canvas: { borderWidth: 1, borderColor: '#d1dacb', borderRadius: 20, backgroundColor: '#edf0e5', padding: 11 },
  origin: { alignSelf: 'center', width: '76%', maxWidth: 340, paddingHorizontal: 9, paddingVertical: 9, gap: 3,
    backgroundColor: '#244a38', borderRadius: 14, alignItems: 'center' },
  wideOrigin: { alignSelf: 'stretch', width: '100%', maxWidth: '100%' },
  originBadge: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  originLabel: { flexShrink: 1, color: '#d9e6d9', fontSize: 12, lineHeight: 17, fontWeight: '700' },
  originTitle: { color: '#fffdf7', textAlign: 'center', fontFamily: theme.fonts.serif, fontSize: 20, lineHeight: 27, fontWeight: '700' },
  lead: { alignItems: 'center', height: 9 },
  sideLead: { alignItems: 'flex-start', paddingLeft: 4 },
  stem: { width: 2, flex: 1, backgroundColor: wire },
  level: { flexDirection: 'row', alignItems: 'stretch' },
  singleLevel: { alignSelf: 'center', width: '86%', maxWidth: 400 },
  pairedTrack: { position: 'relative', width: gutter },
  sideTrack: { position: 'relative', width: 18 },
  trunk: { position: 'absolute', top: 0, bottom: 0, left: 13, width: 2, backgroundColor: wire },
  sideTrunk: { left: 4 },
  lastTrunk: { bottom: '50%', marginBottom: 12 },
  curves: { position: 'absolute', top: '50%', marginTop: -14, left: 0 },
  branchSlot: { flex: 1, minWidth: 0 },
  branch: { flex: 1, minHeight: 68, justifyContent: 'center', borderWidth: 1, borderRadius: 12,
    paddingHorizontal: 8, paddingVertical: 7, gap: 4 },
  branchTop: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  branchCount: { flexShrink: 1, fontSize: 12, lineHeight: 17, fontWeight: '700', textAlign: 'right' },
  branchTitle: { color: studioColors.text, fontSize: 15, lineHeight: 21, fontWeight: '700' },
  branchPreview: { color: studioColors.muted, fontSize: 12, lineHeight: 17 },
  firstStop: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  trace: { flexDirection: 'row', alignItems: 'flex-start', gap: 3 },
  trackLine: { flex: 1, alignSelf: 'center', borderTopWidth: 1 },
  longTrack: { borderStyle: 'dashed' },
  stop: { width: 6, height: 6, borderRadius: 3, borderWidth: 1 },
  lastStop: { textAlign: 'right' },
  empty: { color: studioColors.muted, textAlign: 'center', fontSize: 13, lineHeight: 19, marginHorizontal: 10, marginTop: 10 },
});
