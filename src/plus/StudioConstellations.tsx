import { Ionicons } from '@expo/vector-icons';
import * as React from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Line } from 'react-native-svg';
import { studioConstellationNameLimit, type StudioConstellationName, type StudioPreferences } from '../domain/plus/contracts';
import type { MapIndex } from '../domain/plus/map';
import { studioGroupPreview, topicConstellations } from '../domain/plus/studioAtlas';
import { constellationFigure, constellationGroups, type ConstellationFigure, type ConstellationGroup } from '../domain/plus/studioGraph';
import type { Seed } from '../domain/types';
import { theme } from '../styles/theme';
import { buildMatchExcerpt, normalizeSearchText, searchableText, toSeedSnippet } from '../utils/seedText';
import { PlusInput, buttonSelectionProps, focusControl } from './PlusUI';
import { StudioMaterialAction, type StudioMaterials } from './StudioMaterials';
import { StudioMapPreview, StudioSkyPreview } from './StudioPreviews';
import { IconButton, StudioAction, StudioSegments, studioColors, studioStyles } from './StudioUI';

export const constellationPalettes = {
  paper: { space: '#162a39', ink: '#fbf7ed', dim: '#c4d1d6', light: '#c7dadd', focus: '#f2d39a', rule: '#395260' },
  indigo: { space: '#1e2e51', ink: '#f1f6ff', dim: '#c9d7ef', light: '#b9d5ff', focus: '#e4f1ff', rule: '#425a84' },
  night: { space: '#2a233b', ink: '#f9f4fd', dim: '#d7cce7', light: '#d8c6f5', focus: '#f6d9a0', rule: '#564669' },
};
type SkyColors = typeof constellationPalettes[StudioPreferences['palette']];
const directoryPage = 18;
const notePage = 12;
const diagramPage = 6;
const noNames: readonly StudioConstellationName[] = [];

export type SaveConstellationName = (seedId: string, name: string, expected?: StudioConstellationName) => Promise<string | undefined>;

function ConstellationNameEditor({ group, onSave, onClose }: {
  group: ConstellationGroup; onSave: SaveConstellationName; onClose: () => void;
}) {
  const [original] = React.useState(() => ({ name: group.customName, seedId: group.customName?.anchorSeedId ?? group.seedIds[0] }));
  const [name, setName] = React.useState(original.name?.name ?? '');
  const [error, setError] = React.useState<string>();
  const [saving, setSaving] = React.useState(false);
  const saveLock = React.useRef(false);
  async function save() {
    if (!name.trim() || saveLock.current) return;
    saveLock.current = true;
    setSaving(true);
    setError(undefined);
    try {
      const failure = await onSave(original.seedId, name, original.name);
      if (failure) setError(failure);
      else onClose();
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  }
  return <View style={studioStyles.card} onAccessibilityEscape={saving ? undefined : onClose}>
    <Text style={studioStyles.subtitle}>星座の名前</Text>
    <PlusInput accessibilityLabel="星座の名前" autoFocus placeholder={group.label} value={name} onChangeText={setName}
      maxLength={studioConstellationNameLimit} editable={!saving} returnKeyType="done" onSubmitEditing={() => void save()} />
    {!!error && <Text accessibilityLiveRegion="polite" style={studioStyles.error}>{error}</Text>}
    <View style={studioStyles.wrap}>
      <StudioAction label="星座の名前を保存" title="保存" icon="checkmark" primary disabled={saving || !name.trim()} onPress={() => void save()} />
      <StudioAction label="名前の編集をやめる" title="キャンセル" disabled={saving} onPress={onClose} />
    </View>
  </View>;
}

function groupBasis(group: ConstellationGroup) {
  if (group.basis === 'category') return '共通のカテゴリ';
  if (group.basis === 'word') return '本文の共通語';
  return group.linked ? '保存したつながり' : '個別のメモ';
}

function groupReason(group: ConstellationGroup) {
  if (group.basis === 'category') return `「${group.label}」をカテゴリに選んだメモが集まっています。`;
  if (group.basis === 'word') return `どのメモの本文にも「${group.label}」が出てきます。`;
  if (group.basis === 'ungrouped') return 'それぞれの話題を持つメモを集めています。';
  if (group.linked) return `「${group.label}」から保存したつながりをたどれるメモです。`;
  return '保存したつながりがまだないメモです。';
}

function NoteRow({ note, excerpt, onPress }: { note: Seed; excerpt?: string; onPress: () => void }) {
  const title = toSeedSnippet(note, 64);
  const text = excerpt ?? (note.title?.trim() ? toSeedSnippet({ body: note.body }, 82) : undefined);
  return <Pressable accessibilityRole="button" accessibilityLabel={`星「${title}」を選ぶ`} accessibilityHint={text}
    onPress={onPress} testID={`studio-constellation-note-${note.id}`}
    style={({ pressed }) => [styles.noteRow, pressed && styles.pressed]}>
    <View style={styles.starMark}><Ionicons name="star" size={12} color="#627a86" /></View>
    <View style={studioStyles.grow}>
      <Text numberOfLines={2} style={styles.rowTitle}>{title}</Text>
      {!!text && <Text numberOfLines={2} style={styles.excerpt}>{text}</Text>}
    </View>
    <Ionicons name="chevron-forward" size={15} color={studioColors.muted} />
  </Pressable>;
}

function StarDiagram({ figure, colors, index, selected, onPick }: {
  figure: ConstellationFigure; colors: SkyColors; index: MapIndex; selected?: string; onPick: (id: string) => void;
}) {
  const { fontScale } = useWindowDimensions();
  const nodeHeight = Math.round(58 * Math.max(1, Math.min(1.5, fontScale)));
  const rowHeight = nodeHeight + 18;
  const pair = figure.stars.length === 2;
  const height = Math.ceil(figure.stars.length / 2) * rowHeight + (pair ? 21 : 20);
  const points = new Map(figure.stars.map(({ id }, i) => {
    const alone = i % 2 === 0 && i === figure.stars.length - 1;
    const x = alone ? 50 : i % 2 === 1 ? 74 : 26;
    const stagger = pair ? i === 0 ? 15 : 0 : i % 2 === 1 ? 7 : 0;
    const top = 12 + Math.floor(i / 2) * rowHeight + stagger;
    return [id, { x, top, y: top + 12 }];
  }));
  return <View testID="studio-constellation-figure" style={[styles.figure, { height, backgroundColor: colors.space }]}>
    <View style={StyleSheet.absoluteFill} pointerEvents="none" aria-hidden>
      <Svg width="100%" height={height}>
        {figure.lines.map(({ id, a, b }) => {
          const from = points.get(a.id)!;
          const to = points.get(b.id)!;
          const active = a.id === selected || b.id === selected;
          return <Line key={id} testID={active ? 'studio-constellation-active-line' : 'studio-constellation-line'}
            x1={`${from.x}%`} y1={from.y} x2={`${to.x}%`} y2={to.y} stroke={active ? colors.focus : colors.light}
            strokeWidth={active ? 2.5 : 1.4} opacity={active ? 1 : selected ? 0.34 : 0.68} />;
        })}
      </Svg>
    </View>
    {figure.stars.map(({ id, anchor }) => {
      const { x, top } = points.get(id)!;
      const title = toSeedSnippet(index.byId.get(id)!, 64);
      const active = id === selected;
      return <Pressable key={id} testID={`studio-constellation-star-${id}`} accessibilityRole="button" accessibilityLabel={`星「${title}」を選ぶ`}
        {...buttonSelectionProps(active)}
        onPress={() => onPick(id)} style={({ pressed }) => [styles.starTarget, { left: `${x - 21.5}%`, top, height: nodeHeight }, pressed && studioStyles.quiet]}>
        <View aria-hidden style={[styles.beacon, { backgroundColor: colors.space, borderColor: active ? colors.focus : 'transparent' }]}>
          <Ionicons name={anchor ? 'sparkles' : 'star'} size={anchor ? 17 : 13} color={colors.focus} />
        </View>
        <Text numberOfLines={2} maxFontSizeMultiplier={1.5} style={[styles.starTitle, {
          color: active ? colors.space : colors.ink, backgroundColor: active ? colors.focus : colors.rule,
        }]}>{title}</Text>
      </Pressable>;
    })}
  </View>;
}

export function StudioConstellations({ index, centerId, palette, fullScreen, onRead, onMindMap, materials, names = noNames, initialLinkedSeed, onSaveName }: {
  index: MapIndex; centerId: string; palette: StudioPreferences['palette'];
  fullScreen: { active: boolean; label: string; onPress: () => void };
  onRead: (id: string, onReturn: () => void, backLabel?: string) => void; onMindMap: (id: string) => void; materials?: StudioMaterials;
  names?: readonly StudioConstellationName[]; initialLinkedSeed?: string; onSaveName?: SaveConstellationName;
}) {
  const colors = constellationPalettes[palette];
  const { width, height, fontScale } = useWindowDimensions();
  const [lens, setLens] = React.useState<'topics' | 'links'>(initialLinkedSeed ? 'links' : 'topics');
  const topics = lens === 'topics';
  const groups = React.useMemo(() => topics ? topicConstellations(index) : constellationGroups(index, names), [index, names, topics]);
  const [initialGroup] = React.useState(() => initialLinkedSeed ? groups.find(({ linked, seedIds }) => linked && seedIds.includes(initialLinkedSeed)) : undefined);
  const [groupId, setGroupId] = React.useState(initialGroup?.id);
  const [seedId, setSeedId] = React.useState<string>();
  const [query, setQuery] = React.useState('');
  const [filterOpen, setFilterOpen] = React.useState(false);
  const [filter, setFilter] = React.useState('');
  const [groupLimit, setGroupLimit] = React.useState(directoryPage);
  const [noteLimit, setNoteLimit] = React.useState(notePage);
  const [plot, setPlot] = React.useState<number | undefined>(() => initialGroup && initialGroup.seedIds.length <= diagramPage && fontScale <= 1.3 ? 0 : undefined);
  const [editingName, setEditingName] = React.useState(false);
  const scroll = React.useRef<ScrollView>(null);
  const back = React.useRef<View>(null);
  const original = React.useRef<View>(null);
  const nameButton = React.useRef<View>(null);
  const returnTo = React.useRef<View>(null);
  const jump = React.useRef<number>(initialGroup ? 0 : undefined);
  const offset = React.useRef(0);
  const directoryOffset = React.useRef(0);
  const groupOffset = React.useRef(0);
  const group = groups.find(({ id }) => id === groupId);
  const selected = seedId && group?.seedIds.includes(seedId) ? index.byId.get(seedId) : undefined;
  const directoryMatches = React.useMemo(() => {
    const q = normalizeSearchText(query.trim());
    if (!q) return groups.map((entry) => ({ entry, hits: undefined }));
    const ids = new Set(index.live.filter((note) => searchableText(note).includes(q)).map(({ id }) => id));
    return groups.flatMap<{ entry: ConstellationGroup; hits?: string[] }>((entry) => {
      if (normalizeSearchText(entry.label).includes(q)) return [{ entry }];
      const hits = entry.seedIds.filter((id) => ids.has(id));
      return hits.length ? [{ entry, hits }] : [];
    });
  }, [groups, index.live, query]);
  const noteQuery = normalizeSearchText(filter.trim());
  const notes = React.useMemo(() => (group?.seedIds ?? []).flatMap((id) => {
    const note = index.byId.get(id);
    return note && (!noteQuery || searchableText(note).includes(noteQuery)) ? [note] : [];
  }), [group, index.byId, noteQuery]);
  const plotIndex = plot === undefined ? undefined : Math.min(plot, Math.max(0, Math.ceil(notes.length / diagramPage) - 1));
  const plotted = React.useMemo(() => {
    if (!group || plotIndex === undefined) return undefined;
    const seedIds = notes.slice(plotIndex * diagramPage, (plotIndex + 1) * diagramPage).map(({ id }) => id);
    return constellationFigure(index, { ...group, seedIds, linked: false }, diagramPage);
  }, [group, index, notes, plotIndex]);
  const selectedStar = selected ? plotted?.stars.some(({ id }) => id === selected.id) : false;
  const detailOnly = selectedStar ? undefined : selected;
  const related = React.useMemo(() => {
    if (!group || !selected) return [];
    const members = new Set(group.seedIds);
    return index.edges.flatMap((edge) => {
      const other = edge.aSeedId === selected.id ? edge.bSeedId : edge.bSeedId === selected.id ? edge.aSeedId : undefined;
      return other && members.has(other) ? [{ note: index.byId.get(other)!, reason: edge.note }] : [];
    }).slice(0, 4);
  }, [group, index, selected]);

  React.useEffect(() => {
    const y = jump.current;
    if (y === undefined) return;
    jump.current = undefined;
    const frame = requestAnimationFrame(() => {
      scroll.current?.scrollTo({ y, animated: false });
      if (y === 0) focusControl(back.current ?? returnTo.current);
    });
    return () => cancelAnimationFrame(frame);
  }, [groupId, seedId]);

  function enter(next: ConstellationGroup, initialFilter = '') {
    Keyboard.dismiss();
    setEditingName(false);
    directoryOffset.current = offset.current;
    jump.current = 0; setGroupId(next.id); setSeedId(undefined);
    setFilterOpen(Boolean(initialFilter)); setFilter(initialFilter); setNoteLimit(notePage);
    const showChart = !initialFilter && next.seedIds.length > 1 && next.seedIds.length <= diagramPage && fontScale <= 1.3;
    setPlot(showChart ? 0 : undefined);
  }
  function pick(id: string) {
    if (id === seedId) return;
    Keyboard.dismiss();
    if (!selected) groupOffset.current = offset.current;
    jump.current = plotted?.stars.some((star) => star.id === id) ? undefined : 0;
    setSeedId(id);
  }
  function goBack() {
    if (editingName) { closeNameEditor(); return; }
    Keyboard.dismiss();
    jump.current = selectedStar ? undefined : selected ? groupOffset.current : directoryOffset.current;
    if (selected) setSeedId(undefined);
    else setGroupId(undefined);
  }
  function closeNameEditor() {
    Keyboard.dismiss();
    setEditingName(false);
    requestAnimationFrame(() => focusControl(nameButton.current));
  }
  const screenTitle = detailOnly ? toSeedSnippet(detailOnly, 80) : group?.label ?? (topics ? '話題の星座' : 'つながりの星座');
  const context = detailOnly ? group?.label : group ? groupReason(group) : topics ? undefined : '保存した線でたどれるメモ';
  const count = group ? noteQuery ? `${group.seedIds.length}件のうち ${notes.length}件が一致` : `${group.seedIds.length}件のメモ` : '';
  const selectedBody = selected ? buildMatchExcerpt(selected, noteQuery || (group?.basis === 'word' ? group.label : '')) : undefined;

  return <ScrollView ref={scroll} style={styles.root} contentContainerStyle={[styles.content, height < 620 && styles.compactContent]}
    keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets scrollEventThrottle={48}
    onScroll={({ nativeEvent }) => { offset.current = nativeEvent.contentOffset.y; }}>
    <View testID="studio-constellation-sky" style={styles.heading}>
      <View style={studioStyles.row}>
        {group ? <IconButton label={selected ? '星座のメモへ戻る' : '星座の全体へ戻る'} icon="chevron-back" focusRef={back}
          onPress={goBack} /> : <Ionicons aria-hidden name="sparkles-outline" size={21} color="#37576b" />}
        <View style={studioStyles.grow}>
          {detailOnly && <Text style={studioStyles.muted}>{context}</Text>}
          <Text accessibilityRole="header" style={styles.headingTitle}>{screenTitle}</Text>
        </View>
        {!detailOnly && <IconButton label={fullScreen.label} icon={fullScreen.active ? 'contract-outline' : 'expand-outline'} focusRef={returnTo}
          onPress={fullScreen.onPress} />}
      </View>
      {!detailOnly && context && plot === undefined && <Text style={studioStyles.muted}>{context}</Text>}
      {group && !detailOnly && <View style={styles.meta}>
        <Text style={styles.count} accessibilityLabel={plotted ? `${context} ${count}` : undefined}>
          {plotted ? `${groupBasis(group)}  ·  ${count}` : count}</Text>
        {!!plotted?.lines.length && <View style={styles.lineKey}>
          <View aria-hidden style={styles.solidLine} /><Text style={styles.legend}>保存した線</Text>
        </View>}
      </View>}
    </View>
    {group?.linked && !detailOnly && onSaveName && (editingName
      ? <ConstellationNameEditor key={group.id} group={group} onSave={onSaveName} onClose={closeNameEditor} />
      : <View style={studioStyles.wrap}><StudioAction label={group.customName ? '星座の名前を変更' : '星座に名前を付ける'}
        title={group.customName ? '名前を変更' : '名前を付ける'} icon="create-outline" focusRef={nameButton}
        onPress={() => { setEditingName(true); scroll.current?.scrollTo({ y: 0, animated: false }); }} /></View>)}
    {!group && <>
      <StudioSegments value={lens} label="星座の集め方"
        items={[{ id: 'topics', label: '話題', accessibilityLabel: '話題で集める', preview: <StudioSkyPreview space={colors.space} /> },
          { id: 'links', label: '保存した線', accessibilityLabel: 'つながりで集める',
            preview: <StudioSkyPreview space={colors.space} links={[[0, 1], [1, 2]]} /> }]}
        onChange={(next) => { setLens(next); setGroupLimit(directoryPage); }} />
      <PlusInput accessibilityLabel="メモから星座を探す" placeholder="話題・メモから探す" value={query} returnKeyType="search"
        onChangeText={(value) => { setQuery(value); setGroupLimit(directoryPage); }} />
      <View style={styles.list}>
        {directoryMatches.slice(0, groupLimit).map(({ entry, hits }) => {
          const sample = studioGroupPreview(index, hits ?? entry.seedIds, hits ? undefined : entry.label);
          const shown = (hits ?? entry.seedIds).slice(0, 4);
          const joins = shown.flatMap((id, i) => shown.slice(i + 1).flatMap((peer, j) =>
            index.adjacent.get(id)?.has(peer) ? [[i, i + j + 1] as const] : []));
          const current = entry.seedIds.includes(centerId);
          const label = !topics && !entry.linked ? 'つながりのないメモを見る' : `「${entry.label}」の星座を開く`;
          return <Pressable key={entry.id} accessibilityRole="button" accessibilityLabel={label}
            accessibilityHint={`${hits?.length ?? entry.seedIds.length}件。 ${groupBasis(entry)}。 ${sample}`} onPress={() => enter(entry, hits ? query : '')}
            style={({ pressed }) => [styles.topicRow, pressed && styles.pressed]}>
            <StudioSkyPreview large={width >= 320 && fontScale <= 1.3} count={shown.length} links={joins}
              space={colors.space} ink={colors.focus} light={colors.light} />
            <View style={studioStyles.grow}>
              <Text numberOfLines={2} style={styles.rowTitle}>{entry.label}</Text>
              {!topics && current && <Text style={styles.topicBasis}>今の中心を含む</Text>}
              {!!sample && <Text numberOfLines={2} style={styles.excerpt}>{sample}</Text>}
            </View>
            <Text style={styles.count}>{hits ? `一致 ${hits.length}件` : `${entry.seedIds.length}件`}</Text>
            <Ionicons name="chevron-forward" size={15} color={studioColors.muted} />
          </Pressable>;
        })}
      </View>
      {directoryMatches.length > groupLimit && <StudioAction label="さらに星座を表示" onPress={() => setGroupLimit(groupLimit + directoryPage)} />}
      {directoryMatches.length === 0 && <Text accessibilityLiveRegion="polite" style={studioStyles.muted}>一致する星座はありません。</Text>}
    </>}
    {group && !detailOnly && <>
      <View style={studioStyles.row}>
        <StudioSegments label="星座の見方" compact value={plot === undefined ? 'notes' : 'figure'} items={[
          { id: 'figure', label: '星図', accessibilityLabel: '星の図を見る', preview: <StudioSkyPreview space={colors.space} /> },
          { id: 'notes', label: 'メモ', accessibilityLabel: 'メモで読む', preview: <StudioMapPreview mode="list" /> },
        ]} onChange={(next) => {
          if ((next === 'figure') === (plot !== undefined)) return;
          setSeedId(undefined); setPlot(next === 'figure' ? 0 : undefined);
        }} />
        <IconButton label={filterOpen ? '星座の検索を閉じる' : 'この星座のメモを探す'} icon={filterOpen ? 'close' : 'search-outline'}
          onPress={() => {
            setFilterOpen(!filterOpen);
            if (filterOpen) { setSeedId(undefined); setFilter(''); setPlot(plot === undefined ? undefined : 0); }
          }} />
      </View>
      {filterOpen && <PlusInput accessibilityLabel="この星座のメモを検索" placeholder="題名・本文から探す" value={filter} returnKeyType="search"
        onChangeText={(value) => { setSeedId(undefined); setFilter(value); setNoteLimit(notePage); setPlot(plot === undefined ? undefined : 0); }} />}
      {plotted && plotIndex !== undefined && notes.length > 0 ? <>
        <StarDiagram figure={plotted} colors={colors} index={index} selected={selected ? selected.id : undefined} onPick={pick} />
        {notes.length > diagramPage && <View style={styles.pageNav}>
          <IconButton label="前の星を表示" icon="chevron-back" disabled={plotIndex === 0} onPress={() => { setSeedId(undefined); setPlot(plotIndex - 1); }} />
          <Text accessibilityLiveRegion="polite" style={studioStyles.muted}>{plotIndex * diagramPage + 1}〜{plotIndex * diagramPage + plotted.stars.length}件目</Text>
          <IconButton label="次の星を表示" icon="chevron-forward" disabled={(plotIndex + 1) * diagramPage >= notes.length}
            onPress={() => { setSeedId(undefined); setPlot(plotIndex + 1); }} />
        </View>}
      </> : <View style={styles.list}>
        {notes.slice(0, noteLimit).map((note) => {
          const word = noteQuery || (group.basis === 'word' ? group.label : '');
          const match = buildMatchExcerpt(note, word);
          return <NoteRow key={note.id} note={note} excerpt={match?.field === 'title' ? undefined : match?.text} onPress={() => pick(note.id)} />;
        })}
      </View>}
      {plot === undefined && notes.length > noteLimit && <StudioAction label="さらにメモを表示" onPress={() => setNoteLimit(noteLimit + notePage)} />}
      {notes.length === 0 && <Text accessibilityLiveRegion="polite" style={studioStyles.muted}>一致するメモはありません。</Text>}
    </>}
    {selected && <View testID="studio-constellation-selection" style={styles.noteDetail}>
      <View style={[styles.peek, selectedStar && styles.starPeek, selectedStar && { borderColor: colors.rule }]}>
        {selectedStar && <View style={studioStyles.row}>
          <View aria-hidden style={[styles.peekStar, { backgroundColor: colors.rule }]}><Ionicons name="star" color={colors.focus} size={14} /></View>
          <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={[styles.rowTitle, studioStyles.grow]}>{toSeedSnippet(selected, 80)}</Text>
        </View>}
        <Text style={[styles.noteBody, selectedStar && styles.peekBody]} selectable numberOfLines={selectedStar ? 3 : undefined}>
          {selectedBody?.field === 'body' ? selectedBody.text : toSeedSnippet({ body: selected.body }, selectedStar ? 125 : 240)}
        </Text>
      </View>
      <View style={studioStyles.wrap}>
        <StudioAction label="星のメモの原文を開く" title="原文を読む" icon="document-text-outline" primary focusRef={original}
          onPress={() => onRead(selected.id, () => focusControl(original.current), '星座に戻る')} />
        <StudioAction label="このメモをマインドマップで開く" title="マップで開く" icon="git-network-outline" onPress={() => onMindMap(selected.id)} />
        {materials && selected.body.trim() && <StudioMaterialAction materials={materials} id={selected.id} />}
      </View>
      {related.length > 0 && <>
        <Text accessibilityRole="header" style={styles.relatedTitle}>この星座でつないだメモ</Text>
        <View style={styles.list}>{related.map(({ note, reason }) => <NoteRow key={note.id} note={note} excerpt={reason || undefined} onPress={() => pick(note.id)} />)}</View>
      </>}
    </View>}
  </ScrollView>;
}

const styles = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  content: { gap: 9, paddingBottom: 12 },
  compactContent: { gap: 7 },
  heading: { paddingHorizontal: 5, gap: 3 },
  headingTitle: { fontFamily: theme.fonts.serif, color: studioColors.text, fontSize: 21, lineHeight: 28, fontWeight: '700' },
  list: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: studioColors.rule },
  topicRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 5, minHeight: 58,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: studioColors.rule },
  rowTitle: { color: studioColors.text, fontWeight: '700', fontSize: 16, lineHeight: 22 },
  topicBasis: { color: '#3d5968', fontWeight: '600', fontSize: 12, lineHeight: 18 },
  excerpt: { color: studioColors.muted, fontSize: 13, lineHeight: 19 },
  count: { color: '#3d5968', fontSize: 13, lineHeight: 22, fontWeight: '700' },
  pressed: { backgroundColor: studioColors.soft },
  starMark: { width: 25, height: 25, alignItems: 'center', justifyContent: 'center' },
  noteRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, minHeight: 53, padding: 9,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: studioColors.rule },
  noteDetail: { gap: 12, paddingTop: 4 },
  peek: { backgroundColor: studioColors.surface, padding: 12, borderRadius: 12, gap: 6 },
  starPeek: { borderLeftWidth: 3, paddingVertical: 9, gap: 4 },
  peekStar: { width: 27, height: 27, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  noteBody: { color: studioColors.text, fontSize: 16, lineHeight: 25 },
  peekBody: { fontSize: 15, lineHeight: 22 },
  relatedTitle: { color: studioColors.text, fontSize: 15, fontWeight: '700', lineHeight: 21 },
  figure: { position: 'relative', borderRadius: 13 },
  starTarget: { position: 'absolute', width: '43%', alignItems: 'center', paddingHorizontal: 3 },
  beacon: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  starTitle: { fontSize: 13, lineHeight: 17, fontWeight: '700', textAlign: 'center', borderRadius: 5, paddingHorizontal: 6 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 8 },
  lineKey: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legend: { color: studioColors.muted, fontSize: 11, lineHeight: 17 },
  solidLine: { height: 2, width: 16, backgroundColor: '#456777' },
  pageNav: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6 },
});
