import { Ionicons } from '@expo/vector-icons';
import * as React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { connectionId } from '../data/gardenModel';
import type { MapIndex } from '../domain/plus/map';
import { studioAtlas, studioGroupPreview, studioRoute, type AtlasGroup } from '../domain/plus/studioAtlas';
import { buildMatchExcerpt, toSeedSnippet } from '../utils/seedText';
import { focusControl } from './PlusUI';
import { StudioAtlasMindMap } from './StudioAtlasMindMap';
import { atlasOverviewBatch, StudioAtlasOverview } from './StudioAtlasOverview';
import { StudioAtlasOutline } from './StudioAtlasOutline';
import { StudioMaterialAction, type StudioMaterials } from './StudioMaterials';
import { StudioNoteList } from './StudioNoteList';
import { StudioMapPreview } from './StudioPreviews';
import { StudioAction, StudioSegments, studioColors, studioStyles } from './StudioUI';

const batch = 6;
export type StudioAtlasView = 'overview' | 'branches' | 'list';
const views = [
  { id: 'overview', label: '一望', preview: <StudioMapPreview mode="overview" /> },
  { id: 'branches', label: '枝', accessibilityLabel: '枝をたどる', preview: <StudioMapPreview mode="branch" /> },
  { id: 'list', label: '一覧', preview: <StudioMapPreview mode="list" /> },
] as const;
type ScrollReturn = { y: number; focus?: () => void };

function GroupRow({ group, index, onPress }: {
  group: AtlasGroup; index: MapIndex; onPress: (onReturn: () => void) => void;
}) {
  const control = React.useRef<View>(null);
  const preview = studioGroupPreview(index, group.seedIds, group.title);
  return <Pressable ref={control} accessibilityRole="button" accessibilityLabel={`「${group.title}」のまとまりを開く`}
    accessibilityHint={[`${group.seedIds.length}件`, preview].filter(Boolean).join('。')}
    onPress={() => onPress(() => focusControl(control.current))}
    style={({ pressed }) => [styles.group, pressed && styles.pressed]}>
    <View style={styles.groupLead}>
      <Ionicons name={group.kind === 'component' ? 'git-network-outline' : 'document-text-outline'} size={17} color={studioColors.green} />
    </View>
    <View style={studioStyles.grow}>
      <Text numberOfLines={2} style={styles.groupTitle}>{group.title}</Text>
      {preview && <Text numberOfLines={2} style={styles.groupPreview}>{preview}</Text>}
    </View>
    <Text style={styles.count}>{group.seedIds.length}件</Text>
    <Ionicons name="chevron-forward" size={14} color={studioColors.muted} />
  </Pressable>;
}

type ReadFromAtlas = (id: string, onReturn?: () => void, backLabel?: string) => void;

function RouteStep({ id, title, reason, first, last, onRead }: {
  id: string; title: string; reason?: string; first: boolean; last: boolean; onRead: ReadFromAtlas;
}) {
  const button = React.useRef<View>(null);
  const mark = <Ionicons name={first ? 'locate-outline' : last ? 'flag-outline' : 'git-branch-outline'} size={17} color={studioColors.green} aria-hidden />;
  return <View style={styles.step}>
    {!first && <View style={styles.stepEdge}>
      {!!reason && <Text style={styles.stepReason}>{reason}</Text>}
    </View>}
    {last ? <View style={[styles.stepButton, styles.stepEnd]}>{mark}<Text style={[styles.stepTitle, studioStyles.grow]}>{title}</Text></View> :
      <Pressable ref={button} accessibilityRole="button" accessibilityLabel={`「${title}」の原文を開く`}
        style={({ pressed }) => [styles.stepButton, pressed && styles.pressed]}
        onPress={() => onRead(id, () => focusControl(button.current), '経路に戻る')}>
        {mark}
        <Text style={[styles.stepTitle, studioStyles.grow]}>{title}</Text>
        <Ionicons name="document-text-outline" size={16} color={studioColors.green} />
      </Pressable>}
  </View>;
}

export function StudioAtlas({ index, centerId, view, onView, onFocus, onRead, materials }: {
  index: MapIndex; centerId: string; view: StudioAtlasView; onView: (view: StudioAtlasView) => void;
  onFocus: (id: string) => void; onRead: ReadFromAtlas; materials?: StudioMaterials;
}) {
  const atlas = React.useMemo(() => studioAtlas(index, centerId), [index, centerId]);
  const [scope, setScope] = React.useState<'all' | 'apart' | AtlasGroup>();
  const [picked, setPicked] = React.useState<string>();
  const [overviewLimit, setOverviewLimit] = React.useState(atlasOverviewBatch);
  const [limit, setLimit] = React.useState(batch);
  const [apartLimit, setApartLimit] = React.useState(batch);
  const [routeLimit, setRouteLimit] = React.useState(8);
  const [listVisited, setListVisited] = React.useState(view === 'list');
  const scroll = React.useRef<ScrollView>(null);
  const back = React.useRef<View>(null);
  const read = React.useRef<View>(null);
  const apartButton = React.useRef<View>(null);
  const selected = picked && index.byId.get(picked);
  const group = typeof scope === 'object' ? atlas.nearby.find(({ id }) => id === scope.id) ?? atlas.apart.find(({ id }) => id === scope.id) : undefined;
  const otherCount = index.live.length - atlas.depth.size;
  const route = selected ? studioRoute(atlas, selected.id) : [];
  const ids = group?.seedIds;
  const details = React.useMemo(() => {
    const descriptions = new Map<string, string>();
    for (const id of group?.seedIds ?? []) {
      const via = atlas.parent.get(id);
      if (!via) continue;
      const reason = atlas.edgeNotes.get(connectionId(via, id));
      if (via !== centerId) {
        descriptions.set(id, `${atlas.depth.get(id)}つ先 · 「${toSeedSnippet(index.byId.get(via)!, 25)}」を経由`);
      } else if (group?.kind === 'word') {
        const excerpt = buildMatchExcerpt(index.byId.get(id)!, group.title);
        if (excerpt?.field === 'body') descriptions.set(id, excerpt.text);
      } else if (reason && group?.kind !== 'reason') {
        descriptions.set(id, reason);
      }
    }
    return descriptions;
  }, [atlas, centerId, group, index]);
  const root = scope !== 'all' && scope !== 'apart' && !group && !selected;
  const fromApart = group?.kind === 'component' || group?.kind === 'isolated';
  const allNotes = scope === 'all' || (scope === undefined && view === 'list');
  const listDetails = React.useMemo(() => {
    if (!listVisited && !allNotes) return undefined;
    const labels = new Map<string, string>([[centerId, '中心のメモ']]);
    for (const group of [...atlas.nearby, ...atlas.apart]) for (const id of group.seedIds) labels.set(id, group.title);
    return labels;
  }, [allNotes, atlas.apart, atlas.nearby, centerId, listVisited]);
  const jump = React.useRef<ScrollReturn>(undefined);
  const scrollOffset = React.useRef(0);
  const listOffset = React.useRef(0);
  const pickReturn = React.useRef<() => void>(undefined);
  const viewOffsets = React.useRef<Partial<Record<StudioAtlasView, number>>>({});
  const returnTo = React.useRef<{ overview?: ScrollReturn; apart?: ScrollReturn }>({});

  React.useEffect(() => {
    const position = jump.current;
    if (!position) return;
    jump.current = undefined;
    const frame = requestAnimationFrame(() => {
      scroll.current?.scrollTo({ y: position.y, animated: false });
      if (position.focus) position.focus();
      else if (!root && position.y === 0) focusControl(back.current);
    });
    return () => cancelAnimationFrame(frame);
  }, [group, picked, root, scope, view]);

  function changeView(next: StudioAtlasView) {
    if (view === next && root) return;
    if (root) viewOffsets.current[view] = scrollOffset.current;
    if (next === 'list') setListVisited(true);
    jump.current = { y: viewOffsets.current[next] ?? 0 };
    setScope(undefined); setPicked(undefined); onView(next);
  }

  function open(next: typeof scope, onReturn: () => void) {
    returnTo.current[root ? 'overview' : 'apart'] = { y: scrollOffset.current, focus: onReturn };
    if (next === 'all') setListVisited(true);
    jump.current = { y: 0 };
    setScope(next); setPicked(undefined);
  }

  function pick(id: string, onReturn?: () => void) {
    listOffset.current = scrollOffset.current;
    pickReturn.current = onReturn;
    jump.current = { y: 0 };
    setRouteLimit(8); setPicked(id);
  }

  function goBack() {
    if (selected) {
      jump.current = { y: listOffset.current, focus: pickReturn.current }; setPicked(undefined);
      return;
    }
    jump.current = (fromApart ? returnTo.current.apart : returnTo.current.overview) ?? { y: 0 };
    setScope(fromApart ? 'apart' : undefined);
  }

  return <View style={studioStyles.root}>
    <View style={styles.viewSwitcher}><StudioSegments label="全体図の見方" items={views} value={view} onChange={changeView} /></View>
    <ScrollView ref={scroll} style={studioStyles.root} contentContainerStyle={styles.content}
    automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" scrollEventThrottle={48}
    onScroll={({ nativeEvent }) => { scrollOffset.current = nativeEvent.contentOffset.y; }}>
    {!root && <Pressable ref={back} accessibilityRole="button" accessibilityLabel={selected ? 'メモを選び直す' : fromApart ? '別のまとまりへ戻る' : '全体図のはじめへ戻る'}
      onPress={goBack} style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
      <Ionicons name="arrow-back" size={17} color={studioColors.green} />
      <Text style={styles.backText}>{selected ? group ? group.title : 'メモを探す' : fromApart ? '別のまとまり' : '全体図'}</Text>
    </Pressable>}
    {view !== 'list' && <View style={[styles.overview, !root && styles.hidden]}>
      {view === 'overview' ? <StudioAtlasOverview index={index} centerId={centerId} groups={atlas.nearby} limit={overviewLimit} onGroup={open} onNote={pick}
        onMore={() => setOverviewLimit((value) => value + atlasOverviewBatch)} /> : <>
        <StudioAtlasMindMap index={index} centerId={centerId} atlas={atlas} groups={atlas.nearby} count={atlas.depth.size - 1}
          limit={limit} onOpen={open} onSearch={(focus) => open('all', focus)} />
        {atlas.nearby.length > limit && <StudioAction label="ほかのまとまりを表示" title={`ほかの枝 ${atlas.nearby.length - limit}組`} icon="git-branch-outline"
          onPress={() => setLimit((value) => value + batch)} />}
      </>}
      {otherCount > 0 && <Pressable ref={apartButton} accessibilityRole="button" accessibilityLabel={`別のまとまり ${otherCount}件を見る`}
        onPress={() => open('apart', () => focusControl(apartButton.current))} style={({ pressed }) => [styles.apart, pressed && styles.pressed]}>
        <Ionicons name="albums-outline" size={21} color={studioColors.green} />
        <View style={studioStyles.grow}>
          <Text style={styles.groupTitle}>別のまとまり</Text>
          <Text style={styles.groupPreview}>中心から線が続いていないメモ</Text>
        </View>
        <Text style={styles.count}>{otherCount}件</Text><Ionicons name="chevron-forward" size={14} color={studioColors.muted} />
      </Pressable>}
    </View>}
    {(scope === 'apart' || fromApart) && <View style={[styles.rows, scope !== 'apart' && styles.hidden]}>
      <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>別のまとまり</Text>
        <Text style={styles.sectionCount}>{otherCount}件</Text>
      </View>
      {atlas.apart.slice(0, apartLimit).map((entry) => <GroupRow key={entry.id} group={entry} index={index} onPress={(focus) => open(entry, focus)} />)}
      {atlas.apart.length > apartLimit && <StudioAction label="ほかのまとまりを表示" onPress={() => setApartLimit((value) => value + batch)} />}
    </View>}
    {(allNotes || listVisited) && <View style={[styles.rows, (!allNotes || selected) && styles.hidden]} testID="studio-atlas-note-list">
      <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>庭のメモを探す</Text>
        <Text style={styles.sectionCount}>{index.live.length}件</Text>
      </View>
      <StudioNoteList index={index} selected={picked ?? ''} details={listDetails} onPick={pick}
        hint="メモの内容と経路を確認します" mapLabel="メモを開く"
        browse={<StudioAtlasOutline index={index} centerId={centerId} atlas={atlas} onPick={pick} />} />
    </View>}
    {group && <View style={[styles.rows, selected && styles.hidden]}>
      <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>{group.title}</Text>
        <Text style={styles.sectionCount}>{ids?.length ?? index.live.length}件</Text>
      </View>
      {group?.furthestId && <StudioAction label={`「${toSeedSnippet(index.byId.get(group.furthestId)!, 30)}」までの経路を見る`}
        title={`経路を見る · ${toSeedSnippet(index.byId.get(group.furthestId)!, 27)}`} icon="git-branch-outline" onPress={() => pick(group.furthestId!)} />}
      <StudioNoteList key={group.id} index={index} selected={picked ?? ''} scope={ids} details={details} onPick={pick}
        hint={fromApart ? 'メモの内容を確認します' : 'メモの内容と経路を確認します'} mapLabel="メモを開く" />
    </View>}
    {selected && <>
      {route.length > 1 && <View style={styles.route} testID="studio-atlas-route">
        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>保存したつながりをたどる</Text>
          <Text style={styles.sectionCount}>{route.length - 1}つ先</Text>
        </View>
        <View>{route.slice(0, routeLimit).map((id, position) => {
          const reason = position ? atlas.edgeNotes.get(connectionId(route[position - 1], id)) : undefined;
          return <RouteStep key={id} id={id} title={toSeedSnippet(index.byId.get(id)!, 60)} first={position === 0} last={id === picked}
            onRead={onRead} reason={reason} />;
        })}</View>
        {route.length > routeLimit && <StudioAction label="経路の続きを表示" onPress={() => setRouteLimit(routeLimit + 20)} />}
      </View>}
      <View style={styles.selection}>
        <Text accessibilityRole="header" style={styles.noteTitle}>{toSeedSnippet(selected, 64)}</Text>
        {route.length <= 1 && <Text style={studioStyles.muted}>{route.length === 1 ? '中心のメモ' : '別のまとまりのメモ'}</Text>}
        {selected.title && <Text numberOfLines={2} style={studioStyles.text}>{selected.body}</Text>}
        <View style={studioStyles.wrap}>
          <StudioAction label="この場所を中心に開く" title="中心にする" icon="locate-outline" primary onPress={() => onFocus(selected.id)} />
          <StudioAction label="この場所の原文を読む" title="原文を読む" icon="document-text-outline" focusRef={read}
            onPress={() => onRead(selected.id, () => focusControl(read.current))} />
          {materials && selected.body.trim() && <StudioMaterialAction materials={materials} id={selected.id} />}
        </View>
      </View>
    </>}
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  viewSwitcher: { paddingHorizontal: 14, paddingBottom: 8 },
  content: { paddingHorizontal: 14, paddingBottom: 18, gap: 12 },
  hidden: { display: 'none' },
  overview: { alignSelf: 'center', width: '100%', maxWidth: 690, gap: 11 },
  section: { flexDirection: 'row', gap: 8, alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: 2 },
  sectionTitle: { flexShrink: 1, color: studioColors.text, fontSize: 16, lineHeight: 23, fontWeight: '700' },
  sectionCount: { color: studioColors.muted, fontSize: 13 },
  rows: { gap: 7 },
  group: { flexDirection: 'row', gap: 7, alignItems: 'flex-start', padding: 10, minHeight: 54,
    borderRadius: 12, borderWidth: 1, borderColor: '#dce1d4', backgroundColor: studioColors.surface },
  groupLead: { paddingTop: 2 },
  groupTitle: { color: studioColors.text, fontSize: 16, lineHeight: 22, fontWeight: '700' },
  groupPreview: { color: studioColors.muted, fontSize: 13, lineHeight: 19 },
  count: { color: studioColors.green, fontSize: 13, lineHeight: 21, fontWeight: '700' },
  pressed: { backgroundColor: studioColors.soft },
  apart: { flexDirection: 'row', gap: 9, alignItems: 'center', padding: 12, minHeight: 59,
    borderRadius: 12, backgroundColor: '#edf0e6' },
  back: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 8, borderRadius: 9 },
  backText: { flexShrink: 1, color: studioColors.green, fontSize: 14, fontWeight: '600' },
  selection: { padding: 14, borderRadius: 14, backgroundColor: '#edf0e6', gap: 5 },
  noteTitle: { color: studioColors.text, fontSize: 22, lineHeight: 29, fontWeight: '700' },
  route: { gap: 9, padding: 12, borderColor: '#d1dacb', borderWidth: 1, borderRadius: 16, backgroundColor: '#edf0e5' },
  step: { alignItems: 'stretch' },
  stepButton: { minHeight: 44, paddingHorizontal: 9, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 9,
    borderWidth: 1, borderColor: '#c5d0bf', backgroundColor: studioColors.surface },
  stepTitle: { color: studioColors.text, fontSize: 15, fontWeight: '600', lineHeight: 21, paddingVertical: 4 },
  stepEnd: { backgroundColor: '#deebdb', borderColor: '#8ca48e' },
  stepEdge: { minHeight: 19, borderLeftWidth: 2, borderColor: '#688270', marginLeft: 17, justifyContent: 'center', paddingLeft: 10 },
  stepReason: { color: studioColors.muted, fontSize: 13, lineHeight: 19, paddingVertical: 4 },
});
