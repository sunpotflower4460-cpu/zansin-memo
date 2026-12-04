import { Ionicons } from '@expo/vector-icons';
import * as React from 'react';
import { ActivityIndicator, AppState, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { SectionCard } from '../components/SectionCard';
import { appStorage } from '../data/appStorage';
import { loadGardenV3 } from '../data/gardenV3Storage';
import { GardenV3Writer, type PlusCommand } from '../data/gardenV3Writer';
import { buildPlusExample, buildStudioExample } from '../data/plusExample';
import { browserTabStorage, plusPreviewPrefix, plusPreviewWriterLock, scopeStorage } from '../data/plusPreviewStorage';
import { createPlusReviewWriter, reviewWorkId } from '../data/plusReviewExample';
import { toSeedSnippet } from '../utils/seedText';
import type { AtelierRevision, MapReturnContext } from '../domain/plus/contracts';
import { createAtelier } from '../domain/plus/atelier';
import { currentEntitlement, plusRights, requirePlusAccess, type VerifiedEntitlement } from '../domain/plus/entitlements';
import type { AtelierAIPlace } from '../domain/plus/ideaDraw';
import { indexMap } from '../domain/plus/map';
import { createId } from '../utils/ids';
import { theme } from '../styles/theme';
import { failureText } from '../utils/failureText';
import { PlusAiScreen, reconcilePreviewProposals } from './PlusAiScreen';
import { AtelierLibrary, PlusAtelierScreen } from './PlusAtelierScreen';
import { PlusCollectionScreen } from './PlusCollectionScreen';
import { PlusComparisonMap } from './PlusComparisonMap';
import { PlusDataScreen } from './PlusDataScreen';
import { createPurchasePreview, PlusPurchasePreview } from './PlusPurchasePreview';
import { PlusMapScreen } from './PlusMapScreen';
import { PlusStudio } from './PlusStudio';
import { plusMapPatterns, type PlusGuideDestination, type PlusMapPattern } from './plusGuide';
import { Actions, focusControl, Heading, PlusButton, plusStyles } from './PlusUI';
import { StudioCapture } from './StudioCapture';
import { StudioRecords, type ReflectionDrafts } from './StudioRecords';
import { bufferedEditCount, flushBufferedText, hasBufferedText } from './useBufferedText';
import type { ComposerDrafts } from './PlusCollectionScreen';
import { IconButton, StudioAction, StudioRow, StudioTitle, studioColors, studioStyles } from './StudioUI';
import { StudioCraftBench, type CraftStart } from './StudioCraftBench';
import { StudioMaterialAction, StudioMaterialBar, StudioMaterialReview, materialConnection, materialLimit, type StudioMaterials } from './StudioMaterials';
import { clearWorkFileCache } from './workFiles';
import { ReasonDrafts } from './reasonDrafts';

const exampleGroups = buildPlusExample(8).displayGroups;
const enabled = {
  map: process.env.EXPO_PUBLIC_KIZASHI_PLUS_PREVIEW_MAP !== '0',
  proposals: process.env.EXPO_PUBLIC_KIZASHI_PLUS_PREVIEW_AI !== '0',
  atelier: process.env.EXPO_PUBLIC_KIZASHI_PLUS_PREVIEW_ATELIER !== '0',
  collection: process.env.EXPO_PUBLIC_KIZASHI_PLUS_PREVIEW_COLLECTION !== '0',
  commerce: process.env.EXPO_PUBLIC_KIZASHI_PLUS_PREVIEW_COMMERCE !== '0',
};

function useEntitlementClock(evidence?: VerifiedEntitlement) {
  const [tick, refresh] = React.useReducer((version: number) => version + 1, 0);
  React.useEffect(() => {
    if (!evidence) return;
    const at = Date.now();
    const nextChange = Math.min(...[evidence.verifiedAt, evidence.cacheUntil, evidence.expiresAt ?? 0].filter((value) => value > at));
    const timer = Number.isFinite(nextChange) ? setTimeout(refresh, Math.min(nextChange - at, 2_147_483_647)) : undefined;
    const appState = AppState.addEventListener('change', (status) => { if (status === 'active') refresh(); });
    return () => { if (timer !== undefined) clearTimeout(timer); appState.remove(); };
  }, [evidence, tick]);
}

/** 戻る操作（Escapeや端末の戻る）を、閉じるボタンと同じ確認に通す。 */
type CloseRequestRef = React.MutableRefObject<(() => void) | undefined>;

type ReviewOptions = { mapPattern?: PlusMapPattern; onMapPattern?: (id: PlusMapPattern) => void; reviewView?: 'library' | 'paper' };

function PreviewGarden({ writer, onClose, requestCloseRef, sample, initialCraft, startInMindMap, mapPattern, onMapPattern, reviewView }: ReviewOptions & {
  writer: GardenV3Writer; onClose?: () => void; requestCloseRef?: CloseRequestRef; sample?: PlusGuideDestination; initialCraft?: CraftStart; startInMindMap?: boolean;
}) {
  const comparison = Boolean(onClose);
  const reflectionDrafts = React.useState<ReflectionDrafts>({});
  const composerDrafts = React.useRef<ComposerDrafts>(new Map()).current;
  const reasonDrafts = React.useRef(new Map<string, string>()).current;
  const captureClose = React.useRef<() => void>(undefined);
  const closeFailedAt = React.useRef<string>(undefined);
  const [closeWarning, setCloseWarning] = React.useState('');
  async function close() {
    // 閉じると保存先も閉じるので、先に入力中の文章を書き込む。
    // 書けない・まだ保存していない入力があるときは、変えずにもう一度押した場合だけ閉じる。
    const saved = await flushBufferedText();
    const [reflections] = reflectionDrafts;
    // つながりを保存できた組の理由は、書きかけに数えない。
    const linked = new Set(writer.getSnapshot().connections.map(({ id }) => id));
    const unsaved = composerDrafts.size > 0
      || Array.from(reasonDrafts).some(([pair, reason]) => reason.trim() && !linked.has(pair))
      || Object.entries(reflections)
        .some(([day, draft]) => draft.body !== (writer.getSnapshot().reflections?.find((entry) => entry.day === day)?.body ?? ''));
    const attempt = JSON.stringify([bufferedEditCount(), [...composerDrafts], [...reasonDrafts], reflections]);
    // 注意が表示されたままもう一度押した場合だけ、保存せずに閉じる。
    if ((saved && !unsaved) || (closeWarning && closeFailedAt.current === attempt)) onClose?.();
    else {
      closeFailedAt.current = attempt;
      setCloseWarning(saved ? '保存していない振り返り・作品・つなぐ理由の入力があります。もう一度押すと、破棄して閉じます。'
        : '書きかけを保存できませんでした。もう一度押すと、保存せずに閉じます。');
    }
  }
  React.useEffect(() => {
    if (!requestCloseRef) return;
    requestCloseRef.current = () => { if (captureClose.current) captureClose.current(); else void close(); };
    return () => { requestCloseRef.current = undefined; };
  });
  const store = React.useSyncExternalStore(writer.subscribe, writer.getSnapshot);
  const [reflectionInput] = reflectionDrafts;
  // 保存や入力が進んだら、前の「閉じる」の注意は消す。
  React.useEffect(() => { setCloseWarning(''); }, [store, reflectionInput]);
  const status = React.useSyncExternalStore(writer.subscribe, writer.getStatus);
  const [reading, setReading] = React.useState<string>();
  const [pickingPattern, setPickingPattern] = React.useState(false);
  const patternButton = React.useRef<View>(null);
  const patternBack = React.useRef<View>(null);
  const patternTitle = plusMapPatterns.find(({ id }) => id === mapPattern)?.title;
  React.useEffect(() => {
    if (!pickingPattern) return;
    const frame = requestAnimationFrame(() => focusControl(patternBack.current));
    return () => cancelAnimationFrame(frame);
  }, [pickingPattern]);
  function closePatternPicker() {
    setPickingPattern(false);
    requestAnimationFrame(() => focusControl(patternButton.current));
  }
  const [readingBack, setReadingBack] = React.useState('地図に戻る');
  const [ai, setAi] = React.useState<{ seedId: string; scope: string[]; origin: MapReturnContext }>();
  const [origin, setOrigin] = React.useState<MapReturnContext>();
  const [atelier, setAtelier] = React.useState<string>();
  const [craft, setCraft] = React.useState<CraftStart | undefined>(() => sample === 'atelier' && enabled.atelier && reviewView !== 'library' ? initialCraft : undefined);
  const [materialIds, setMaterialIds] = React.useState<string[]>([]);
  const [materialsOpen, setMaterialsOpen] = React.useState(false);
  const [atelierList, setAtelierList] = React.useState(() => sample === 'atelier' && enabled.atelier && reviewView === 'library');
  const [collection, setCollection] = React.useState<{
    source?: AtelierRevision; startWithAssembly?: boolean; paperExample?: boolean; backLabel?: string; workId?: string;
  } | undefined>(() => {
    if (sample !== 'works' || !enabled.collection) return undefined;
    const source = reviewView === 'paper' ? store.atelierRevisions[0] : undefined;
    return source ? { source, startWithAssembly: true, paperExample: true } : { workId: reviewWorkId };
  });
  const atelierReturn = React.useRef<typeof collection>(undefined);
  const [purchase, setPurchase] = React.useState(false);
  const [data, setData] = React.useState(false);
  const [manualMap, setManualMap] = React.useState<false | 'more' | 'origin'>(false);
  const [mapImmersive, setMapImmersive] = React.useState(false);
  const [reflectionPage, setReflectionPage] = React.useState(false);
  const [capture, setCapture] = React.useState<{ centerId?: string }>();
  const [purchaseModel] = React.useState(() => createPurchasePreview(comparison && !sample ? 'free' : 'active'));
  const purchaseState = React.useSyncExternalStore(purchaseModel.flow.subscribe, purchaseModel.flow.snapshot);
  useEntitlementClock(purchaseState.evidence);
  const rightsNow = React.useCallback(() => plusRights(currentEntitlement(purchaseModel.flow.snapshot().evidence, Date.now(), true)), [purchaseModel]);
  const rights = rightsNow();
  const showFreeMap = comparison && !rights.arrangeMap;
  const canArrange = React.useCallback(() => enabled.map && rightsNow().arrangeMap, [rightsNow]);
  const canRequest = React.useCallback(() => enabled.proposals && rightsNow().requestFixtureAi, [rightsNow]);
  const canUseAtelier = React.useCallback(() => enabled.atelier && rightsNow().atelierAdvanced, [rightsNow]);
  const canDrawAI = React.useCallback((place: AtelierAIPlace) => enabled.atelier && enabled.proposals && rightsNow().atelierAI[place], [rightsNow]);
  const canCompose = React.useCallback(() => enabled.collection && rightsNow().composeWork, [rightsNow]);
  const creating = React.useRef(false);
  const createAttempt = React.useRef<{ key: string; args: Parameters<typeof createAtelier>[0] }>(undefined);
  const returnFocus = React.useRef<() => void>(undefined);
  const returnMaterialFocus = React.useRef<() => void>(undefined);
  const backControl = React.useRef<View>(null);
  const [notice, setNotice] = React.useState('');
  const commit = React.useCallback((command: PlusCommand) => writer.run(requirePlusAccess(command, canArrange)), [canArrange, writer]);
  const selected = reading ? store.seeds.find((seed) => seed.id === reading && !seed.deletedAt) : undefined;
  const captureCenter = capture?.centerId ? store.seeds.find((seed) => seed.id === capture.centerId && !seed.deletedAt) : undefined;
  const index = React.useMemo(() => indexMap(store.seeds, store.connections), [store.seeds, store.connections]);
  const materialNotes = React.useMemo(() => materialIds.flatMap((id) => {
    const note = index.byId.get(id);
    return note?.body.trim() ? [note] : [];
  }), [index.byId, materialIds]);
  const canUseMaterials = React.useCallback(() => comparison && canUseAtelier(), [canUseAtelier, comparison]);
  const materials: StudioMaterials | undefined = canUseMaterials() ? {
    notes: materialNotes,
    toggle: (id) => {
      if (!canUseMaterials()) return;
      const note = index.byId.get(id);
      setMaterialIds((before) => {
        const live = before.filter((key) => index.byId.get(key)?.body.trim());
        if (live.includes(id)) return live.filter((key) => key !== id);
        return note?.body.trim() && live.length < materialLimit ? [...live, id] : live;
      });
    },
    open: (onReturn) => {
      if (!canUseMaterials()) return;
      returnMaterialFocus.current = onReturn; setMaterialsOpen(true);
    },
  } : undefined;
  const showingMaterials = Boolean(materials && materialsOpen);
  const overlay = Boolean(reading || ai || atelier || craft || showingMaterials || atelierList || collection || capture || reflectionPage);
  React.useEffect(() => { void reconcilePreviewProposals(writer, true); }, [writer]);

  React.useEffect(() => {
    if (reading) {
      const frame = requestAnimationFrame(() => focusControl(backControl.current));
      return () => cancelAnimationFrame(frame);
    }
    if (returnFocus.current) {
      const restore = returnFocus.current;
      returnFocus.current = undefined;
      const frame = requestAnimationFrame(restore);
      return () => cancelAnimationFrame(frame);
    }
  }, [reading]);

  async function startExample() {
    const { seeds, connections } = comparison ? buildStudioExample() : buildPlusExample();
    const result = await writer.run({ id: 'plus-create-example', apply: (base) => base.seeds.length ? base : { ...base, seeds, connections } });
    if (!result.ok) setNotice('例の庭を保存できませんでした。もう一度試せます。');
  }

  async function openAtelier(centerSeedId?: string, materials: string[] = [], originNavigation?: MapReturnContext) {
    if (creating.current || !canUseAtelier()) return;
    const key = JSON.stringify([centerSeedId, materials, originNavigation?.origin]);
    if (createAttempt.current?.key !== key) createAttempt.current = { key, args: {
      id: createId(), branchId: createId(), centerSeedId, materials: materials.map((seedId) => ({ id: createId(), ref: { seedId, part: 'body' } })),
      originNavigation, at: new Date().toISOString(),
    } };
    const args = createAttempt.current.args;
    creating.current = true;
    try {
      const result = await writer.run(requirePlusAccess(createAtelier(args), canUseAtelier));
      if (result.ok) { setAtelier(args.id); createAttempt.current = undefined; setNotice(''); }
      else setNotice(failureText(result, 'アトリエを保存できませんでした。もう一度試せます。'));
    } finally { creating.current = false; }
  }

  function openReading(id: string, onReturn?: () => void, back = '地図に戻る') {
    setReadingBack(back); returnFocus.current = onReturn; setReading(id);
  }

  function closeMaterials(restore: boolean) {
    setMaterialsOpen(false);
    const focus = returnMaterialFocus.current;
    returnMaterialFocus.current = undefined;
    if (restore && focus) requestAnimationFrame(focus);
  }

  const detailedMap = <PlusMapScreen store={store} commit={commit} initialGroups={exampleGroups} comparison={comparison}
    onBack={manualMap ? () => { setManualMap(false); setOrigin(undefined); } : undefined}
    onOpenSeed={openReading}
    onOpenCandidates={enabled.proposals ? (seedId, scope, origin) => setAi({ seedId, scope, origin }) : undefined}
    restoreContext={origin} canArrange={enabled.map && rights.arrangeMap}
    onOpenAtelier={enabled.atelier && rights.atelierAdvanced ? (seedId, materials, context) => void openAtelier(seedId, materials, context) : undefined} />;
  return <ReasonDrafts.Provider value={reasonDrafts}><View style={plusStyles.full}>
    <View style={[plusStyles.full, pickingPattern && styles.hidden]}>
    {!purchase && !data && (onClose ? !capture && (!mapImmersive || showFreeMap || overlay || manualMap) && <View style={styles.comparisonHeader}>
      <IconButton label={sample ? '紹介ページに戻る' : '比較を閉じる'} icon={sample ? 'chevron-back' : 'close'} onPress={() => void close()} />
      {onMapPattern ? <Pressable ref={patternButton} accessibilityRole="button" accessibilityLabel="サンプルを切り替える"
        accessibilityHint={patternTitle} accessibilityState={{ expanded: pickingPattern }} onPress={() => setPickingPattern(true)}
        style={({ pressed }) => [styles.planLabel, styles.patternButton, pressed && studioStyles.quiet]}>
        <Text style={[styles.planTitle, studioStyles.grow]} numberOfLines={1}>{patternTitle ?? '例の庭'}</Text>
        <Ionicons name="chevron-down" color={studioColors.green} size={15} aria-hidden />
      </Pressable> : <View style={styles.planLabel}>
        <Text style={styles.planTitle}>{sample ? '例の庭' : '比較用の庭'}</Text>
        {showFreeMap && <Text style={styles.planState} accessibilityLiveRegion="polite">無料版を表示中</Text>}
      </View>}
      <Text style={styles.planTitle}>Plus</Text>
      <Switch accessibilityLabel="Plus を試す" value={!showFreeMap} onValueChange={(value) => {
        if (!value) { setManualMap(false); setOrigin(undefined); closeMaterials(false); }
        else setReflectionPage(false);
        purchaseModel.setStatus(value ? 'active' : 'free');
      }} trackColor={{ true: theme.colors.primary }} />
    </View> : <View style={styles.tools}><Actions>
      {enabled.commerce && <PlusButton label="利用権の動作を試す" onPress={() => setPurchase(true)} />}
      {!overlay && <PlusButton label="データを書き出す・削除する" onPress={() => setData(true)} />}
    </Actions></View>)}
    {!!closeWarning && <Text accessibilityRole="alert" style={[plusStyles.alert, styles.tools]}>{closeWarning}</Text>}
    <View style={[plusStyles.full, (purchase || data) && { display: 'none' }]}>
    {index.live.length ? <View style={[plusStyles.full, overlay && { display: 'none' }]}>
      {!comparison && <View style={styles.tools}><Actions>
        <PlusButton label="アトリエを開く" onPress={() => setAtelierList(true)} />
        <PlusButton label="作品集を開く" onPress={() => setCollection({})} />
      </Actions></View>}
      {notice && <Text accessibilityLiveRegion="polite" style={[plusStyles.alert, styles.tools]}>{notice}</Text>}
      {showFreeMap ? <>
        <View style={styles.tools}><Actions>
          <StudioAction label="メモを書く" icon="create-outline" onPress={() => setCapture({})} />
          {Boolean(store.reflections?.length) && <StudioAction label="保存した振り返り" onPress={() => setReflectionPage(true)} />}
          {store.atelierProjects.length > 0 && <StudioAction label="アトリエを開く" onPress={() => setAtelierList(true)} />}
          {store.collectionItems.length > 0 && <StudioAction label="作品集を開く" onPress={() => setCollection({})} />}
          {enabled.commerce && <StudioAction label="購入と復元を試す" onPress={() => setPurchase(true)} />}
          <StudioAction label="データを書き出す・削除する" onPress={() => setData(true)} />
        </Actions></View>
        <PlusComparisonMap store={store} />
      </> : comparison ? <>
        <View style={[plusStyles.full, manualMap && { display: 'none' }]}>
          <PlusStudio writer={writer} initialDestination={sample} startInMindMap={startInMindMap} canArrange={canArrange} canSuggest={canRequest} onRead={openReading}
            onWrite={(centerId) => setCapture({ centerId })} onAtelier={enabled.atelier ? () => setAtelierList(true) : undefined}
            onAtelierFromMemo={enabled.atelier && rights.atelierAdvanced ? (id, seedIds = [id], excerpts) => setCraft({ seedIds, excerpts }) : undefined} materials={materials}
            onCollection={enabled.collection ? (from) => setCollection({ backLabel: from === 'records' ? '記録に戻る' : 'その他に戻る' }) : undefined}
            onData={() => setData(true)} onPurchase={enabled.commerce ? () => setPurchase(true) : undefined} onManualMap={() => setManualMap('more')}
            onMapImmersiveChange={setMapImmersive} reflectionDrafts={reflectionDrafts} />
        </View>
        {manualMap && <View style={plusStyles.full}>{detailedMap}</View>}
      </> : detailedMap}
    </View> : !overlay && <ScrollView contentContainerStyle={studioStyles.content}>
      <StudioTitle title={comparison ? '比較用の庭' : '考えの地図'} />
      <StudioRow title="例の地図を開く" label="例の庭を開く" icon="git-network-outline" detail="つながったメモで試す"
        disabled={status.pending > 0} onPress={() => void startExample()} />
      {comparison && <StudioRow title="最初のメモを書く" label="自分でメモを書いて試す" icon="create-outline" onPress={() => setCapture({})} />}
      {!!notice && <Text accessibilityLiveRegion="polite" style={studioStyles.error}>{notice}</Text>}
      {comparison && <Actions>
        {Boolean(store.reflections?.length) && <StudioAction label="保存した振り返り" onPress={() => setReflectionPage(true)} />}
        {enabled.commerce && <StudioAction label="購入と復元を試す" onPress={() => setPurchase(true)} />}
        <StudioAction label="データを書き出す・削除する" onPress={() => setData(true)} />
      </Actions>}
    </ScrollView>}
    {capture && <StudioCapture writer={writer} closeRef={captureClose} center={captureCenter ? { id: captureCenter.id, label: toSeedSnippet(captureCenter, 32) } : undefined}
      onClose={() => setCapture(undefined)} onSaved={() => setCapture(undefined)} />}
    {reflectionPage && <View style={plusStyles.full}><View style={styles.tools}>
      <StudioAction label="無料版の地図に戻る" icon="arrow-back-outline" onPress={() => setReflectionPage(false)} /></View>
      <StudioRecords writer={writer} index={index} advanced={false} canCreateReflection={canArrange} draftState={reflectionDrafts}
        onRead={(id) => { setReflectionPage(false); openReading(id); }} onWork={() => setCollection({})}
        onWrite={() => { setReflectionPage(false); setCapture({}); }} />
    </View>}
    {reading && <View style={[plusStyles.full, (showingMaterials || craft || atelier || collection) && { display: 'none' }]}>
      <ScrollView contentContainerStyle={plusStyles.page}>
        <View><PlusButton label={readingBack} focusRef={backControl} onPress={() => setReading(undefined)} /></View>
        <Heading title>{selected ? selected.title || toSeedSnippet(selected) : '原文を確認できません'}</Heading>
        {materials && selected?.body.trim() && <Actions><StudioMaterialAction materials={materials} id={selected.id} /></Actions>}
        {selected && <SectionCard><Heading>元のメモ</Heading><Text selectable style={plusStyles.original}>{selected.body}</Text>
          {selected.synthesis && <><Heading>現在の芽</Heading><Text selectable style={plusStyles.original}>{selected.synthesis.statement}</Text></>}
        </SectionCard>}
      </ScrollView>
      {materials && <StudioMaterialBar materials={materials} />}
    </View>}
    {ai && !atelier && <PlusAiScreen writer={writer} centerId={ai.seedId} scope={ai.scope} onBack={() => setAi(undefined)} allowRequest={rights.requestFixtureAi} canRequest={canRequest}
      onMaterial={enabled.atelier && rights.atelierAdvanced ? (seedIds) => { void openAtelier(ai.seedId, seedIds, ai.origin); } : undefined} />}
    {atelierList && !atelier && !collection && !craft && <AtelierLibrary store={store} notice={notice} hasAccess={enabled.atelier && rights.atelierAdvanced}
      backLabel={atelierReturn.current ? '作品集に戻る' : comparison && !showFreeMap ? 'その他に戻る' : '地図に戻る'}
      onBack={() => {
        if (atelierReturn.current) setCollection(atelierReturn.current);
        atelierReturn.current = undefined; setAtelierList(false); setNotice('');
      }}
      onNew={() => void openAtelier()} onCraft={() => setCraft(sample === 'atelier' && initialCraft ? initialCraft : { seedIds: [] })} onResume={setAtelier} />}
    {atelier && <View style={[plusStyles.full, (collection || craft) && { display: 'none' }]}><PlusAtelierScreen writer={writer} projectId={atelier} advanced={enabled.atelier && rights.atelierAdvanced} comparison={comparison}
      canUseAdvanced={canUseAtelier} canUseAI={() => canDrawAI('draft')} onCraft={setCraft} onBack={() => setAtelier(undefined)}
      onCreateWork={enabled.collection && rights.composeWork ? (source) => { if (canCompose()) setCollection({ source }); } : undefined}
      onOriginMap={(context) => { setOrigin({ ...context }); setAtelier(undefined); setAtelierList(false); setAi(undefined); atelierReturn.current = undefined;
        if (comparison && !showFreeMap) setManualMap('origin'); }} /></View>}
    {showingMaterials && materials && <View style={[plusStyles.full, craft && { display: 'none' }]}>
      <StudioMaterialReview key={JSON.stringify(materialNotes.map(({ id }) => id))} active={!craft} materials={materials} writer={writer} canUse={canUseMaterials}
        connection={materialConnection(materialNotes, store.connections)} onBack={() => closeMaterials(true)}
        onCraft={() => { if (canUseMaterials()) setCraft({ seedIds: materialNotes.map(({ id }) => id) }); }} />
    </View>}
    {craft && <StudioCraftBench start={craft} writer={writer} advanced={rights.atelierAdvanced && enabled.atelier} canUse={canUseAtelier}
      canUseAI={() => canDrawAI('workbench')} canCompose={canCompose} onBack={() => setCraft(undefined)}
      onDraft={(id) => { setCraft(undefined); closeMaterials(false); setAtelier(id); }}
      onWork={(id, source) => { setCraft(undefined); closeMaterials(false); setAtelier(id); setCollection({ source, startWithAssembly: true }); }} />}
    {collection && <PlusCollectionScreen writer={writer} composerDrafts={composerDrafts} source={collection.source} initialWorkId={collection.workId} canCompose={enabled.collection && rights.composeWork}
      startWithAssembly={collection.startWithAssembly} paperExample={collection.paperExample}
      comparison={comparison} backLabel={collection.backLabel} onStartDraft={enabled.atelier && rights.atelierAdvanced ? () => {
        atelierReturn.current = collection; setCollection(undefined); setAtelierList(true);
      } : undefined}
      canComposeNow={canCompose} onBack={() => setCollection(undefined)} />}
    </View>
    {purchase && <PlusPurchasePreview model={purchaseModel} comparison={comparison} onBack={() => setPurchase(false)} />}
    {data && <PlusDataScreen comparison={comparison} writer={writer} onBack={() => setData(false)}
      onReset={() => { setData(false); setOrigin(undefined); setNotice(''); setManualMap(false); setMaterialIds([]); closeMaterials(false); reflectionDrafts[1]({}); composerDrafts.clear(); reasonDrafts.clear(); setCloseWarning(''); }} />}
    </View>
    {pickingPattern && <ScrollView accessibilityViewIsModal onAccessibilityEscape={closePatternPicker}
      style={studioStyles.root} contentContainerStyle={studioStyles.content}>
      <StudioTitle title="マインドマップのサンプル" compact back={{ label: 'サンプル選択を閉じる', focusRef: patternBack, onPress: closePatternPicker }} />
      {plusMapPatterns.map(({ id, title, example, icon }) => <StudioRow key={id} title={title} detail={example}
        label={`${title}例を開く`} icon={id === mapPattern ? 'checkmark-circle-outline' : icon}
        onPress={() => id === mapPattern ? closePatternPicker() : onMapPattern?.(id)} />)}
    </ScrollView>}
  </View></ReasonDrafts.Provider>;
}

export function PlusPreview({ onClose, requestCloseRef, sample, startInMindMap, mapPattern, onMapPattern, reviewView }: ReviewOptions & {
  onClose?: () => void; requestCloseRef?: CloseRequestRef; sample?: PlusGuideDestination; startInMindMap?: boolean;
} = {}) {
  const [example] = React.useState(() => sample ? createPlusReviewWriter(sample, mapPattern) : undefined);
  const [storedWriter, setWriter] = React.useState<GardenV3Writer>();
  const writer = example?.writer ?? storedWriter;
  const [failure, setFailure] = React.useState<'busy' | 'storage'>();
  const [attempt, setAttempt] = React.useState(0);
  const locks = Platform.OS === 'web' ? globalThis.navigator?.locks : undefined;
  const tabOnly = !example && Platform.OS === 'web' && !locks;
  React.useEffect(() => {
    if (example) return;
    let active = true;
    let release!: () => void;
    const untilClosed = new Promise<void>((resolve) => { release = resolve; });
    async function boot() {
      const storage = scopeStorage(tabOnly ? browserTabStorage() : appStorage, plusPreviewPrefix, () => active);
      clearWorkFileCache();
      const result = await loadGardenV3(storage);
      if (!active) return false;
      if (result.status !== 'ready') { setFailure('storage'); return false; }
      setWriter(new GardenV3Writer(storage, result.store, result));
      return true;
    }
    // Hold the lock from the first read until this writer is closed.
    const opening = locks ? locks.request(plusPreviewWriterLock, { ifAvailable: true }, async (lock) => {
      if (!active) return;
      if (!lock) { setFailure('busy'); return; }
      if (await boot()) await untilClosed;
    }) : boot();
    void opening.catch(() => { if (active) setFailure('storage'); });
    return () => {
      const shut = () => { active = false; release(); };
      // 画面ごと閉じるときは、開いている入力欄を書いてから保存先を閉じる。
      if (hasBufferedText()) void flushBufferedText().finally(shut);
      else shut();
    };
  }, [attempt, example, locks, tabOnly]);
  return <SafeAreaProvider><SafeAreaView style={plusStyles.paper}>
    {(!onClose || !writer || tabOnly) && <View style={styles.header}>
      {onClose && !writer ? (
        <>
          <View style={styles.headerRow}>
            <View style={styles.planLabel}><Heading>無料と Plus の比較</Heading></View>
            <PlusButton label="比較を閉じる" onPress={onClose} />
          </View>
          <Text style={plusStyles.meta}>例のメモで比較できます。料金は発生しません。</Text>
        </>
      ) : !onClose && <Text style={plusStyles.meta}>Kizashi Plus 開発プレビュー · 例のデータ</Text>}
      {tabOnly && writer && <Text style={plusStyles.meta}>例の庭はこのタブを開いている間だけ使えます。</Text>}
    </View>}
    {writer ? <PreviewGarden writer={writer} onClose={onClose} requestCloseRef={requestCloseRef} sample={sample} initialCraft={example?.craft} reviewView={reviewView}
      startInMindMap={startInMindMap} mapPattern={mapPattern} onMapPattern={onMapPattern} /> : <View style={plusStyles.page}>
      {failure ? <><Text accessibilityRole="alert" style={plusStyles.alert}>{failure === 'busy'
        ? '別のタブで例の庭が開いています。そのタブを閉じてから、ここで読み込めます。'
        : '例の庭の保存データを読み込めませんでした。'}</Text>
        <PlusButton label="読み込みをやり直す" onPress={() => { setFailure(undefined); setAttempt((value) => value + 1); }} /></>
        : <ActivityIndicator accessibilityLabel="例の庭を読み込み中" />}
    </View>}
  </SafeAreaView></SafeAreaProvider>;
}

const styles = StyleSheet.create({
  hidden: { display: 'none' },
  header: { width: '100%', maxWidth: 860, alignSelf: 'center', paddingHorizontal: 16, paddingTop: 8 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  comparisonHeader: { width: '100%', maxWidth: 860, alignSelf: 'center', minHeight: 50, paddingHorizontal: 13, paddingVertical: 3,
    flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: studioColors.rule,
    backgroundColor: studioColors.surface },
  planTitle: { color: studioColors.text, fontWeight: '700', fontSize: 14 },
  planState: { color: studioColors.muted, fontSize: 12 },
  planLabel: { flex: 1 },
  patternButton: { minWidth: 0, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 5, borderRadius: 9 },
  tools: { width: '100%', maxWidth: 860, alignSelf: 'center', paddingHorizontal: 13, paddingTop: 8 },
});
