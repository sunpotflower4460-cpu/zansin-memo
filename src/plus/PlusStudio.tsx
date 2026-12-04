import { Ionicons } from '@expo/vector-icons';
import * as React from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { withCoreCommand, type GardenV3Writer, type PlusCommand } from '../data/gardenV3Writer';
import { connectSeeds } from '../domain/gardenCommands';
import type { StudioPreferences } from '../domain/plus/contracts';
import { requirePlusAccess } from '../domain/plus/entitlements';
import type { CraftExcerpt } from '../domain/plus/craft';
import { insightMaterials, isInsightCurrent, settleInsight, type Suggestion } from '../domain/plus/insights';
import { indexMap } from '../domain/plus/map';
import { permissionFor } from '../domain/plus/proposalPrivacy';
import { restoreProposalPair, updateSeedPermission } from '../domain/plus/proposals';
import { initialStudioPreferences, saveStudioArrangement, saveStudioConstellationName, saveStudioPreferences } from '../domain/plus/studio';
import { createId } from '../utils/ids';
import { toSeedSnippet } from '../utils/seedText';
import { failureText } from '../utils/failureText';
import { InsightCard, StudioInsights } from './StudioInsights';
import { PlusGuideScreen } from './PlusGuideScreen';
import type { PlusGuideDestination } from './plusGuide';
import { StudioMapPanel } from './StudioMapPanel';
import { StudioMaterialBar, type StudioMaterials } from './StudioMaterials';
import { StudioMore } from './StudioMore';
import { StudioNoteList } from './StudioNoteList';
import { StudioRecords, type ReflectionDraftState } from './StudioRecords';
import { IconButton, StudioTitle, studioColors, studioStyles, type StudioIcon } from './StudioUI';
import { useStudioSuggestions } from './studioSuggestionState';

const nav = [
  { id: 'map', label: '地図', icon: 'git-network-outline' },
  { id: 'ai', label: 'つなぐ', icon: 'sparkles-outline' },
  { id: 'records', label: '記録', icon: 'calendar-outline' },
  { id: 'more', label: 'その他', icon: 'ellipsis-horizontal' },
] as const satisfies readonly { id: string; label: string; icon: StudioIcon }[];
type Tab = typeof nav[number]['id'];
type MapPreview = { kind: 'suggestions' | 'connection'; center: string; selected?: string; emphasisId?: string; returnTo: 'ai' | 'records' };
type MapVisit = { centerId: string; selectedId: string };
type MapNavigation = { visit: MapVisit; history: MapVisit[] };
const noSuggestions: readonly Suggestion[] = [];

type StudioProps = {
  writer: GardenV3Writer; initialDestination?: PlusGuideDestination; startInMindMap?: boolean; canArrange: () => boolean; canSuggest: () => boolean;
  onRead: (id: string, onReturn?: () => void, backLabel?: string) => void; onWrite: (centerId?: string) => void;
  onAtelier?: () => void; onAtelierFromMemo?: (id: string, materials?: string[], excerpts?: CraftExcerpt[]) => void; onCollection?: (from: 'more' | 'records') => void;
  materials?: StudioMaterials;
  onData: () => void; onPurchase?: () => void; onManualMap: () => void; onMapImmersiveChange?: (active: boolean) => void;
  reflectionDrafts?: ReflectionDraftState;
};

export function PlusStudio({ writer, initialDestination, startInMindMap, canArrange, canSuggest, onRead, onWrite, onAtelier, onAtelierFromMemo, onCollection, materials, onData, onPurchase,
  onManualMap, onMapImmersiveChange, reflectionDrafts }: StudioProps) {
  const store = React.useSyncExternalStore(writer.subscribe, writer.getSnapshot);
  const { height } = useWindowDimensions();
  const index = React.useMemo(() => indexMap(store.seeds, store.connections), [store.connections, store.seeds]);
  const first = index.byId.get('example-0') ?? index.live[0];
  const [tab, setTab] = React.useState<Tab>(initialDestination === 'connect' ? 'ai' :
    initialDestination === 'atelier' || initialDestination === 'works' ? 'more' : 'map');
  const [guide, setGuide] = React.useState(false);
  const [navigation, setNavigation] = React.useState<MapNavigation>({ visit: { centerId: '', selectedId: '' }, history: [] });
  const [aiCenter, setAiCenter] = React.useState('');
  const [pick, setPick] = React.useState<'map' | 'ai'>();
  const [preview, setPreview] = React.useState<MapPreview>();
  const [review, setReview] = React.useState<Suggestion>();
  const [immersive, setImmersive] = React.useState(false);
  const [editRequest, setEditRequest] = React.useState(0);
  const [notice, setNotice] = React.useState<string>();
  const [mapNotice, setMapNotice] = React.useState<string>();
  const [pending, setPending] = React.useState(false);
  const handling = React.useRef(false);
  const returnFromPick = React.useRef<() => void>(undefined);
  const returnFromGuide = React.useRef<() => void>(undefined);
  const center = index.byId.get(preview?.center ?? navigation.visit.centerId) ?? first;
  const selected = index.byId.get(preview ? preview.selected ?? preview.center : navigation.visit.selectedId) ?? center;
  const focus = index.byId.get(aiCenter) ?? selected;
  const state = useStudioSuggestions(store, index, focus?.id ?? '', canSuggest() && (tab === 'ai' || (tab === 'map' && preview?.kind === 'suggestions')));
  const settings = store.studioPreferences ?? initialStudioPreferences;
  const fullMap = immersive && tab === 'map' && !pick && !review;
  React.useEffect(() => {
    onMapImmersiveChange?.(fullMap);
    return () => { if (fullMap) onMapImmersiveChange?.(false); };
  }, [fullMap, onMapImmersiveChange]);

  if (!focus || !center || !selected) return null;
  const focusId = focus.id;
  const history = navigation.history.flatMap(({ centerId }, position) => {
    const seed = index.byId.get(centerId);
    return seed ? [{ seed, position }] : [];
  });
  const previous = history.at(-1);
  const recentIds = new Set([index.byId.get(navigation.visit.centerId)?.id ?? first?.id]);
  const recent = [...history].reverse().filter(({ seed }) => {
    if (recentIds.has(seed.id)) return false;
    recentIds.add(seed.id);
    return true;
  }).slice(0, 3);
  const skipped = store.proposalSuppressions.filter(({ pair }) => pair.includes(focusId))
    .flatMap(({ pair }) => index.byId.get(pair[0] === focusId ? pair[1] : pair[0]) ?? []);

  function changeTab(next: Tab) {
    if (next === 'ai' && (!aiCenter || (tab === 'map' && !preview))) setAiCenter(selected!.id);
    if (pick) { Keyboard.dismiss(); returnFromPick.current = undefined; }
    setTab(next); setPick(undefined); setNotice(undefined); setPreview(undefined); setReview(undefined); setImmersive(false);
  }

  function openGuide(onReturn: () => void) {
    returnFromGuide.current = onReturn;
    setGuide(true);
  }

  function closeGuide() {
    setGuide(false);
    const restore = returnFromGuide.current;
    returnFromGuide.current = undefined;
    if (restore) requestAnimationFrame(restore);
  }

  function openGuideDestination(destination: PlusGuideDestination) {
    setGuide(false); returnFromGuide.current = undefined;
    if (destination === 'map' || destination === 'stars') {
      changeTab('map'); void changeMap({ layout: destination === 'stars' ? 'constellation' : 'radial' });
    } else if (destination === 'connect') changeTab('ai');
    else {
      changeTab('more');
      if (destination === 'atelier') onAtelier?.();
      else onCollection?.('more');
    }
  }

  function focusMap(id: string, selectId = id) {
    setPreview(undefined);
    setNavigation((before) => {
      const origin = index.byId.get(before.visit.centerId) ?? first;
      const history = origin && id !== origin.id ? [...before.history.slice(-30), {
        centerId: origin.id, selectedId: index.byId.has(before.visit.selectedId) ? before.visit.selectedId : origin.id,
      }] : before.history;
      return { visit: { centerId: id, selectedId: selectId }, history };
    });
  }

  function restoreVisit(position: number) {
    setPreview(undefined);
    setNavigation((before) => {
      const visit = before.history[position];
      if (!visit || !index.byId.has(visit.centerId)) return before;
      return { visit, history: before.history.slice(0, position) };
    });
  }

  function closePick() {
    Keyboard.dismiss();
    setPick(undefined);
    const restore = returnFromPick.current;
    returnFromPick.current = undefined;
    if (restore) requestAnimationFrame(restore);
  }

  function openAi(id: string) {
    setAiCenter(id); setTab('ai'); setNotice(undefined); setPreview(undefined); setImmersive(false);
  }

  function closePreview() {
    if (!preview) return;
    setTab(preview.returnTo); setPreview(undefined); setReview(undefined); setImmersive(false); setNotice(undefined);
  }

  function selectOnMap(id: string) {
    if (preview) setPreview({ ...preview, selected: id });
    else setNavigation((before) => ({ ...before, visit: { ...before.visit, selectedId: id } }));
  }

  async function changeMap(patch: Partial<StudioPreferences>) {
    const result = await writer.run(requirePlusAccess(saveStudioPreferences(patch, createId()), canArrange));
    setMapNotice(result.ok ? undefined : failureText(result, '表示スタイルを保存できませんでした。'));
  }

  async function apply(command: PlusCommand, message: string) {
    if (handling.current) return false;
    handling.current = true; setPending(true);
    try {
      const result = await writer.run(requirePlusAccess(command, canSuggest));
      setNotice(result.ok ? message : failureText(result, '変更を保存できませんでした。'));
      return result.ok;
    } finally { handling.current = false; setPending(false); }
  }

  const craftPair = onAtelierFromMemo ? (item: Suggestion) => {
    if (!canSuggest() || !isInsightCurrent(item, writer.getSnapshot())) {
      setNotice('メモが変わりました。候補を探し直してください。'); return;
    }
    const parts = insightMaterials(item);
    onAtelierFromMemo(parts[0].seed.id, parts.map(({ seed }) => seed.id), parts.map(({ excerpt }) => excerpt));
  } : undefined;

  async function settle(entry: Suggestion, action: 'connect' | 'dismiss', fromMap: boolean, note?: string) {
    const saved = await apply(settleInsight(entry, action, createId(), new Date().toISOString(), note),
      action === 'connect' ? 'つながりを保存しました' : '候補を見送りました');
    if (!saved || !fromMap) return saved;
    setReview((before) => before === entry ? undefined : before);
    setPreview((before) => before?.kind === 'suggestions' && before.center === entry.from.id ? { ...before,
      selected: action === 'connect' ? entry.to.id : entry.from.id, emphasisId: action === 'connect' ? entry.to.id : undefined,
    } : before);
    return saved;
  }

  return <View style={studioStyles.root}>
    <View style={[studioStyles.root, (tab !== 'map' || pick || review || guide) && styles.hidden]}>
      {mapNotice && <Text accessibilityLiveRegion="polite" style={[studioStyles.error, styles.mapNotice]}>{mapNotice}</Text>}
      <StudioMapPanel index={index} center={center} selected={selected} settings={settings}
        hints={preview?.kind === 'suggestions' && focusId === center.id ? state.suggestions : noSuggestions}
        preview={preview && { kind: preview.kind, label: notice ?? (preview.kind === 'suggestions' ? '候補のつながり' : '記録から開いたつながり'),
          emphasisId: preview.emphasisId, onClose: closePreview }}
        immersive={immersive} initialAtlas={initialDestination === 'map' && !startInMindMap} startExpanded={startInMindMap}
        onImmersive={setImmersive} editRequest={editRequest} canArrange={canArrange()}
        constellationNames={store.studioConstellationNames} onSaveConstellationName={async (seedId, name, expected) => {
          const result = await writer.run(requirePlusAccess(saveStudioConstellationName(seedId, name, expected, createId()), canArrange));
          return result.ok ? undefined : failureText(result, '星座の名前を保存できませんでした。');
        }}
        placement={!preview ? store.studioArrangements?.find((item) => item.centerId === center.id)?.placements : undefined}
        onSavePlacement={async (id, next, expected) => {
          const result = await writer.run(requirePlusAccess(saveStudioArrangement(id, next, expected, createId()), canArrange));
          return result.ok ? undefined : failureText(result, '配置を保存できませんでした。');
        }}
        back={!preview && previous ? { title: toSeedSnippet(previous.seed, 50), onPress: () => restoreVisit(previous.position) } : undefined}
        onSearch={(onReturn) => { returnFromPick.current = onReturn; setPick('map'); }} onGuide={openGuide} onSettings={(patch) => void changeMap(patch)}
        onSelect={selectOnMap} onFocus={focusMap} onRead={onRead} onAI={openAi} onReview={(item) => { setNotice(undefined); setReview(item); }}
        onWrite={onWrite} onConnect={async (from, to, reason) => {
          const saved = await writer.run(withCoreCommand(connectSeeds({ commandId: createId(), a: from, b: to, note: reason, now: new Date().toISOString() })));
          return saved.ok ? undefined : 'つながりを保存できませんでした。もう一度お試しください。';
        }} onAtelier={onAtelierFromMemo} materials={materials} />
    </View>
    <View style={[studioStyles.root, (tab !== 'ai' || pick || review || guide) && styles.hidden]}>
      {canSuggest() ? <StudioInsights onCraft={craftPair} focus={focus} state={state} notice={notice} pending={pending} skipped={skipped}
      onPick={(onReturn) => { returnFromPick.current = onReturn; setPick('ai'); }} onRead={(id, onReturn) => onRead(id, onReturn, '候補に戻る')} onMap={(id) => {
        setPreview({ kind: 'suggestions', center: focusId, selected: id, emphasisId: id, returnTo: 'ai' });
        setNotice(undefined); setTab('map');
      }}
      onSettle={(entry, action, note) => settle(entry, action, false, note)}
      onRestore={(id) => void apply(restoreProposalPair(focusId, id, createId()), '見送りを解除しました')}
      onPermission={(include) => void apply(updateSeedPermission(createId(), focusId, permissionFor(store, focusId)?.epoch ?? 0,
        { discovery: include ? 'include' : 'exclude' }, new Date().toISOString()), include ? '候補に含めました' : '自動候補から外しました')} /> :
      <ScrollView style={studioStyles.root} contentContainerStyle={studioStyles.content}><StudioTitle title="つながりの候補" />
        <Text style={studioStyles.text}>このビルドでは提案機能が無効です。</Text></ScrollView>}
    </View>
    <View style={[studioStyles.root, (tab !== 'records' || pick || guide) && styles.hidden]}>
      <StudioRecords writer={writer} index={index} advanced={canArrange()} canCreateReflection={canArrange} draftState={reflectionDrafts}
        onRead={(id) => onRead(id, undefined, '記録に戻る')} onRelation={([from, to]) => {
          setPreview({ kind: 'connection', center: from, selected: to, emphasisId: to, returnTo: 'records' });
          setNotice(undefined); setTab('map');
        }}
        onWork={() => onCollection?.('records')} onWrite={() => onWrite()} />
    </View>
    {tab === 'more' && !pick && <View style={[studioStyles.root, guide && styles.hidden]}><StudioMore drafts={store.atelierProjects.length} works={store.collectionItems.length}
      onAtelier={onAtelier} onCollection={onCollection ? () => onCollection('more') : undefined}
      onArrange={canArrange() && height >= 520 ? () => {
        changeTab('map'); setEditRequest((request) => request + 1);
      } : undefined} onSavedMaps={onManualMap} onPurchase={onPurchase} onData={onData} onGuide={openGuide} /></View>}
    {guide && <PlusGuideScreen available={{ map: canArrange(), stars: canArrange(), connect: canSuggest(), atelier: !!onAtelier, works: !!onCollection }}
      onSelect={openGuideDestination} onBack={closeGuide} />}
    {pick && <ScrollView accessibilityViewIsModal onAccessibilityEscape={closePick} style={studioStyles.root}
      contentContainerStyle={studioStyles.content} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
      <StudioTitle title={pick === 'ai' ? '起点のメモを選ぶ' : 'メモを探す'}>
        <IconButton label="検索を閉じる" icon="close" onPress={closePick} />
      </StudioTitle>
      <StudioNoteList index={index} selected={pick === 'ai' ? focusId : selected.id} autoFocus
        onRead={pick === 'map' ? (id, onReturn) => { Keyboard.dismiss(); onRead(id, onReturn, '検索結果に戻る'); } : undefined}
        recent={pick === 'map' ? recent.map(({ seed, position }) => ({ seed, onPress: () => {
          restoreVisit(position); closePick(); setNotice(undefined);
        } })) : undefined}
        onPick={(id) => {
          if (pick === 'ai') setAiCenter(id);
          else focusMap(id);
          closePick(); setNotice(undefined);
        }} />
    </ScrollView>}
    {review && <ScrollView accessibilityViewIsModal style={studioStyles.root} contentContainerStyle={studioStyles.content} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
      <StudioTitle title="候補を確認"><IconButton label="候補を閉じる" icon="close" disabled={pending} onPress={() => setReview(undefined)} /></StudioTitle>
      {notice && <Text accessibilityLiveRegion="polite" style={studioStyles.status}>{notice}</Text>}
      {canSuggest() && isInsightCurrent(review, store) ? <InsightCard onCraft={craftPair} suggestion={review} pending={pending}
        onRead={(id, onReturn) => onRead(id, onReturn, '候補に戻る')}
        onSettle={(entry, action, note) => settle(entry, action, true, note)} /> :
        <Text style={studioStyles.muted}>候補を開き直すと、今のメモを確認できます。</Text>}
    </ScrollView>}
    {materials && !guide && !review && !pick && !fullMap && <StudioMaterialBar materials={materials} />}
    {!guide && !review && !fullMap && <View accessibilityRole="tablist" style={styles.nav}>
      {nav.map((item) => <Pressable key={item.id} accessibilityRole="tab" accessibilityLabel={item.label}
        accessibilityState={{ selected: !pick && tab === item.id }} onPress={() => changeTab(item.id)}
        style={({ pressed }) => [styles.tab, pressed && studioStyles.quiet]}>
        {!pick && tab === item.id && <View aria-hidden style={styles.activeMark} />}
        <Ionicons name={item.icon} color={!pick && tab === item.id ? studioColors.green : studioColors.muted} size={20} />
        <Text style={[styles.tabText, !pick && tab === item.id && styles.activeText]}>{item.label}</Text>
      </Pressable>)}
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  hidden: { display: 'none' },
  nav: { flexDirection: 'row', alignItems: 'stretch', gap: 4, borderTopWidth: 1, borderTopColor: studioColors.rule,
    paddingHorizontal: 10, paddingTop: 4, paddingBottom: 4, backgroundColor: studioColors.surface },
  tab: { flex: 1, minHeight: 45, position: 'relative', paddingHorizontal: 2, paddingTop: 6, paddingBottom: 3, alignItems: 'center', justifyContent: 'center', gap: 2 },
  tabText: { color: studioColors.muted, fontSize: 11, fontWeight: '600', textAlign: 'center' },
  activeMark: { position: 'absolute', top: 0, height: 2, width: 14, borderRadius: 1, backgroundColor: studioColors.green },
  activeText: { color: studioColors.green, fontWeight: '800' },
  mapNotice: { paddingHorizontal: 14, paddingTop: 7 },
});
