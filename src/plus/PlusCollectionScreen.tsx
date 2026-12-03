import { Ionicons } from '@expo/vector-icons';
import * as React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SectionCard } from '../components/SectionCard';
import type { GardenV3Writer } from '../data/gardenV3Writer';
import { materialState } from '../domain/plus/atelier';
import { createCollectionWork, defaultWorkLayout, getWorkOnReturn, latestWorkAssembly, moveWork, recordWorkOutput, removeWork, saveWorkDraft, saveWorkEdit,
  workAssemblyPassages, workContent, workFormat, workOutputKey, workText, type WorkContent } from '../domain/plus/collection';
import type { AtelierRevision, CollectionReturnContext, CollectionRevision, GardenStoreV3, SourceSnapshot } from '../domain/plus/contracts';
import { requirePlusAccess } from '../domain/plus/entitlements';
import { readSource } from '../domain/plus/sources';
import { showConfirm } from '../utils/confirm';
import { createId } from '../utils/ids';
import { normalizeSearchText, searchableText, toSeedSnippet } from '../utils/seedText';
import { failureText } from '../utils/failureText';
import { triggerSuccessFeedback } from '../utils/feedback';
import { Actions, focusControl, Heading, PlusButton, PlusInput, plusStyles } from './PlusUI';
import { PAPER_BASE_WIDTH, PlusWorkPaper, paperMap, paperOverflows } from './PlusWorkPaper';
import { StudioCraftSources } from './StudioCraftSources';
import { StudioPaperPreview } from './StudioPreviews';
import { IconButton, StudioAction, StudioRow, StudioSegments, StudioTitle, studioColors, studioStyles } from './StudioUI';
import { StudioWorkAssembly } from './StudioWorkAssembly';
import { useBufferedText } from './useBufferedText';
import { makeWorkFile, makeWorkText } from './workFiles';
import type { GeneratedWorkFile } from './workFileTypes';

const now = () => new Date().toISOString();
const missingWork = '開いていた作品の版を確認できません';

/** 作品にする前の入力。画面を閉じても残せるよう、呼び出し側が版のIDごとに持つ。 */
type ComposerForm = { title: string; text: string; bridge: string; mode: 'weave' | 'text'; assembly?: CollectionRevision['assembly'] };
export type ComposerDrafts = Map<string, ComposerForm>;

export function PlusCollectionScreen({ writer, source, startWithAssembly, paperExample, initialWorkId, onBack, canCompose, canComposeNow,
  comparison, backLabel, onStartDraft, composerDrafts }: {
  writer: GardenV3Writer; source?: AtelierRevision; initialWorkId?: string; onBack: () => void; canCompose: boolean; canComposeNow: () => boolean;
  startWithAssembly?: boolean; paperExample?: boolean; comparison?: boolean; backLabel?: string;
  onStartDraft?: () => void; composerDrafts?: ComposerDrafts;
}) {
  const store = React.useSyncExternalStore(writer.subscribe, writer.getSnapshot);
  const [composing, setComposing] = React.useState(source);
  const [choosing, setChoosing] = React.useState(false);
  const [reordering, setReordering] = React.useState(false);
  const [finishedId, setFinishedId] = React.useState<string>();
  const [selected, setSelected] = React.useState<CollectionReturnContext | undefined>(() => {
    const work = initialWorkId && store.collectionRevisions.find(({ id }) => id === initialWorkId);
    return work ? { collectionItemId: work.itemId, collectionRevisionId: work.id, scrollOffset: 0 } : undefined;
  });
  const [notice, setNotice] = React.useState('');
  const context = selected && getWorkOnReturn(store, selected);
  const lostVersion = Boolean(selected && !context);
  const showMissing = React.useCallback(() => { setSelected(undefined); setNotice(missingWork); }, []);
  React.useEffect(() => { if (lostVersion) showMissing(); }, [lostVersion, showMissing]);
  const open = (work: CollectionRevision) => {
    setNotice('');
    setSelected({ collectionItemId: work.itemId, collectionRevisionId: work.id, scrollOffset: 0 });
  };
  if (composing) return <Composer writer={writer} source={composing} startWithAssembly={startWithAssembly} paperExample={paperExample}
    store={store} comparison={comparison} drafts={composerDrafts}
    onCancel={source ? onBack : () => setComposing(undefined)} canCompose={canCompose} canComposeNow={canComposeNow}
    onSave={(work) => { setComposing(undefined); setChoosing(false); setFinishedId(work.id); open(work); }} />;

  if (context && selected) return <WorkView key={context.revision.id} content={workContent(store, context.revision)}
    context={selected} newer={context.newer} store={store} writer={writer} comparison={comparison} justFinished={finishedId === context.revision.id}
    onList={() => { setSelected(undefined); setFinishedId(undefined); setNotice(''); }}
    onRevision={open} onMissing={showMissing} />;

  const back = source ? 'アトリエに戻る' : backLabel ?? '地図に戻る';
  if (comparison) {
    if (choosing) return <ScrollView style={studioStyles.root} contentContainerStyle={studioStyles.content}>
      <StudioTitle title="作品にする版を選ぶ" back={{ label: '作品集に戻る', onPress: () => setChoosing(false) }} />
      {[...store.atelierRevisions].reverse().map((revision) => <StudioRow key={revision.id} icon="bookmark-outline"
        title={revision.title || toSeedSnippet({ body: revision.text }, 39)} detail={new Date(revision.savedAt).toLocaleDateString('ja-JP')}
        onPress={() => setComposing(revision)} />)}
    </ScrollView>;
    const hasVersions = store.atelierRevisions.length > 0;
    const start = hasVersions ? () => setChoosing(true) : onStartDraft;
    return <ScrollView style={studioStyles.root} contentContainerStyle={studioStyles.content}>
      <StudioTitle title="作品集" back={{ label: back, onPress: onBack }}>
        {store.collectionItems.length > 1 && <IconButton label={reordering ? '並べ替えを終える' : '作品を並べ替える'}
          icon={reordering ? 'checkmark' : 'swap-vertical-outline'} onPress={() => setReordering(!reordering)} />}
      </StudioTitle>
      {!!notice && <Text accessibilityLiveRegion="polite" style={studioStyles.status}>{notice}</Text>}
      {!store.collectionItems.length ? <View style={[studioStyles.card, galleryStyles.empty]}>
        <View style={galleryStyles.paperSymbol} aria-hidden><Ionicons name="albums-outline" size={32} color="#805844" /></View>
        <Text accessibilityRole="header" style={studioStyles.subtitle}>文章を一枚の作品に</Text>
        <Text style={studioStyles.muted}>アトリエの下書きから作品をつくれます。</Text>
        {canCompose && start && <StudioAction label={hasVersions ? '作品をつくる' : 'アトリエで下書きを書く'} icon={hasVersions ? 'add' : 'create-outline'} primary onPress={start} />}
      </View> : <>
        {canCompose && start && <StudioAction label={hasVersions ? '作品をつくる' : 'アトリエで下書きを書く'} icon="add" onPress={start} />}
        {[...store.collectionItems].sort((a, b) => a.order - b.order).map((item, i, list) => {
          const work = store.collectionRevisions.find((revision) => revision.id === item.currentRevisionId);
          if (!work) return null;
          const isMap = work.kind !== 'word_card';
          return <View key={item.id} style={galleryStyles.shelf}>
            <Pressable accessibilityRole="button" accessibilityLabel="作品を開く" accessibilityHint={work.title}
              onPress={() => open(work)} style={({ pressed }) => [galleryStyles.work, pressed && studioStyles.quiet]}>
              <StudioPaperPreview large map={isMap} strips={work.assembly?.order} bridge={Boolean(work.textSnapshot.trim())} layout={work.layout} />
              <View style={studioStyles.grow}>
                <Text style={galleryStyles.format}>{isMap ? '地図つきの紙面' : work.assembly ? '一節を綴ったカード' : 'ことばカード'}</Text>
                <Text numberOfLines={2} style={studioStyles.subtitle}>{work.title || '題名のない作品'}</Text>
                {!!work.textSnapshot.trim() && <Text numberOfLines={2} style={studioStyles.muted}>{work.textSnapshot}</Text>}
              </View>
              <Ionicons name="chevron-forward" size={16} color={studioColors.green} />
            </Pressable>
            {reordering && <View style={studioStyles.wrap}>
              <IconButton label="前へ移動" icon="arrow-up" disabled={i === 0} onPress={() => void writer.run(moveWork(item.id, -1, createId()))} />
              <IconButton label="後ろへ移動" icon="arrow-down" disabled={i === list.length - 1} onPress={() => void writer.run(moveWork(item.id, 1, createId()))} />
            </View>}
          </View>;
        })}
      </>}
    </ScrollView>;
  }

  return <ScrollView contentContainerStyle={plusStyles.page}>
    <PlusButton label={source ? 'アトリエに戻る' : '地図に戻る'} onPress={onBack} />
    <Heading title>作品集</Heading>
    {notice && <Text accessibilityLiveRegion="polite" style={plusStyles.meta}>{notice}</Text>}
    {store.collectionItems.length === 0 && <Text style={plusStyles.text}>アトリエで残した版を選ぶと、作品をここに置けます。</Text>}
    {[...store.collectionItems].sort((a, b) => a.order - b.order).map((item, i, list) => {
      const work = store.collectionRevisions.find((revision) => revision.id === item.currentRevisionId);
      return work && <SectionCard key={item.id}>
        <Heading>{work.title || '題名のない作品'}</Heading>
        <Text style={plusStyles.meta}>{work.kind !== 'word_card' ? '地図と文章の1ページ' : work.assembly ? '一節を綴ったカード' : 'ことばカード'}</Text>
        <Text numberOfLines={3} style={plusStyles.original}>{work.textSnapshot}</Text>
        <Actions><PlusButton label="作品を開く" onPress={() => open(work)} />
          <PlusButton label="前へ移動" disabled={i === 0} onPress={() => void writer.run(moveWork(item.id, -1, createId()))} />
          <PlusButton label="後ろへ移動" disabled={i === list.length - 1} onPress={() => void writer.run(moveWork(item.id, 1, createId()))} />
        </Actions>
      </SectionCard>;
    })}
  </ScrollView>;
}

function Composer({ writer, store, source, startWithAssembly, paperExample, onCancel, onSave, canCompose, canComposeNow, comparison, drafts }: {
  writer: GardenV3Writer; store: GardenStoreV3; source: AtelierRevision; onCancel: () => void; onSave: (work: CollectionRevision) => void;
  startWithAssembly?: boolean; paperExample?: boolean; canCompose: boolean; canComposeNow: () => boolean;
  comparison?: boolean; drafts?: ComposerDrafts;
}) {
  const [initial] = React.useState<ComposerForm>(() => {
    const assembly = latestWorkAssembly(store, source);
    return { title: source.title ?? '', text: source.text, bridge: '', mode: startWithAssembly && assembly ? 'weave' : 'text', assembly };
  });
  const [form, setForm] = React.useState(() => drafts?.get(source.id) ?? initial);
  const current = React.useRef(form);
  function edit(changes: Partial<ComposerForm>) {
    const next = { ...current.current, ...changes };
    current.current = next;
    setForm(next);
    if (next.title === initial.title && next.text === initial.text && next.bridge === initial.bridge && next.mode === initial.mode &&
        next.assembly?.order.join() === initial.assembly?.order.join()) drafts?.delete(source.id);
    else drafts?.set(source.id, next);
  }
  const { title, text, bridge, mode, assembly } = form;
  const weaving = mode === 'weave' && !!assembly;
  const suggestionId = assembly?.suggestionId;
  const passages = React.useMemo(() => suggestionId ? workAssemblyPassages(store, source, suggestionId) : [], [suggestionId, source, store]);
  const order = assembly?.order.filter((slot) => passages.some((entry) => entry.slot === slot)) ?? [];
  const [layout, setLayout] = React.useState<NonNullable<CollectionRevision['layout']>>(defaultWorkLayout);
  const [page, setPage] = React.useState(Boolean(paperExample && passages.length));
  const [paperOptions, setPaperOptions] = React.useState(Boolean(paperExample));
  const [chosen, setChosen] = React.useState<string[]>(() => paperExample
    ? [...new Set(passages.map(({ snapshot }) => snapshot.source.ref.seedId))] : []);
  const [included, setIncluded] = React.useState<string[]>([]);
  const [search, setSearch] = React.useState('');
  const [limit, setLimit] = React.useState(16);
  const [preview, setPreview] = React.useState<{ command: ReturnType<typeof createCollectionWork>; work: CollectionRevision; newSnapshots: SourceSnapshot[] }>();
  const [notice, setNotice] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const saving = React.useRef(false);
  const { width } = useWindowDimensions();
  const paperWidth = Math.min(560, width - (comparison ? 44 : 70));
  const [used, setUsed] = React.useState(0);
  const keyword = normalizeSearchText(search.trim());
  const notes = React.useMemo(() => page ? store.seeds.filter((seed) => !seed.deletedAt && (!keyword || searchableText(seed).includes(keyword))) : [],
    [page, store.seeds, keyword]);
  const project = store.atelierProjects.find((entry) => entry.id === source.projectId);
  const layoutAtOrigin = project?.originNavigation;

  function review() {
    const command = createCollectionWork({ itemId: createId(), revisionId: createId(), atelierRevisionId: source.id, title,
      text: weaving ? bridge : text, layout, at: now(), assembly: weaving ? { ...assembly, order } : undefined,
      materialSnapshotIds: weaving ? [] : included, map: page ? { nodes: chosen.map((seedId) => ({ seedId, snapshotId: createId() })),
        positions: layoutAtOrigin?.layoutSnapshot.positions, viewId: layoutAtOrigin?.origin.kind === 'saved' ? layoutAtOrigin.origin.mapViewId : undefined } : undefined });
    const latest = writer.getSnapshot();
    const proposal = command.apply(latest);
    if ('rejected' in proposal) { setNotice(proposal.rejected); return; }
    const work = proposal.collectionRevisions.at(-1)!;
    setUsed(0); setPreview({ command, work, newSnapshots: proposal.sourceSnapshots.slice(latest.sourceSnapshots.length) }); setNotice('');
  }

  async function save() {
    if (!preview || saving.current || !canCompose) return;
    saving.current = true; setBusy(true);
    try {
      const result = await writer.run(requirePlusAccess(preview.command, canComposeNow));
      const work = writer.getSnapshot().collectionRevisions.find(({ id }) => id === preview.work.id);
      if (result.ok && work) {
        drafts?.delete(source.id);
        triggerSuccessFeedback();
        onSave(work);
      }
      else setNotice(failureText(result.ok ? {} : result, '作品を保存できませんでした。内容は残っています。'));
    } finally { saving.current = false; setBusy(false); }
  }

  if (preview) {
    const height = Math.round(paperWidth * (page ? Math.SQRT2 : 1.25));
    const content = workContent({ ...store, sourceSnapshots: [...store.sourceSnapshots, ...preview.newSnapshots] }, preview.work);
    return <View style={studioStyles.root}>
      <ScrollView style={studioStyles.root} contentContainerStyle={comparison ? studioStyles.content : plusStyles.page}>
        <StudioTitle title="作品のプレビュー" back={{ label: '内容を選び直す', onPress: () => { setPreview(undefined); setNotice(''); }, disabled: busy }} />
        <PlusWorkPaper content={content} width={paperWidth} height={height} used={used} onMeasure={setUsed} />
        {paperOverflows(used, height) && <Text style={plusStyles.alert}>この内容は一枚に収まりません。文章や出典を調整できます。</Text>}
        <StudioCraftSources store={store} ids={source.insertedSuggestionIds} assembly={content.work.assembly} label="もとにした案と一節" />
      </ScrollView>
      <View style={galleryStyles.finishDock}><View style={galleryStyles.dockContent}>
        {(notice || content.missingPassages > 0) && <Text accessibilityLiveRegion="polite" style={studioStyles.error}>
          {notice || '素材に更新があります。紙面に綴る一節を選び直してください。'}</Text>}
        <StudioAction label="作品集に残す" icon="checkmark" primary disabled={busy || !canCompose || content.missingPassages > 0} onPress={() => void save()} />
        {!canCompose && <Text style={plusStyles.meta}>新しい作品を保存できる利用権の確認が必要です。編集中の文章は残っています。</Text>}
      </View></View>
    </View>;
  }

  const sample = { map: page, strips: weaving ? order : undefined, bridge: Boolean(bridge.trim()), layout };
  const formats = <StudioSegments label="作品のかたち" items={[
    { id: 'card', label: 'ことばカード', preview: <StudioPaperPreview {...sample} map={false} /> },
    { id: 'page', label: '地図つき', accessibilityLabel: '地図と文章の1ページ',
      preview: <StudioPaperPreview {...sample} map /> },
  ]}
    value={page ? 'page' : 'card'} onChange={(value) => setPage(value === 'page')} />;
  const design = (!comparison || paperOptions) && <SectionCard>
    <Heading>紙面と出典</Heading>
    {weaving && formats}
    <StudioSegments label="紙の色" items={[
      { id: 'washi', label: '和紙色', preview: <StudioPaperPreview {...sample} layout={{ ...layout, paper: 'washi' }} /> },
      { id: 'white', label: '白い紙', preview: <StudioPaperPreview {...sample} layout={{ ...layout, paper: 'white' }} /> },
    ]} value={layout.paper} onChange={(paper) => setLayout((before) => ({ ...before, paper }))} />
    <StudioSegments label="文字の位置" items={[
      { id: 'start', label: '左寄せ', accessibilityLabel: '文章を左にそろえる',
        preview: <StudioPaperPreview {...sample} layout={{ ...layout, textAlign: 'start' }} /> },
      { id: 'center', label: '中央', accessibilityLabel: '文章を中央に置く',
        preview: <StudioPaperPreview {...sample} layout={{ ...layout, textAlign: 'center' }} /> },
    ]} value={layout.textAlign} onChange={(textAlign) => setLayout((before) => ({ ...before, textAlign }))} />
    <StudioSegments label="出典の表示" items={[
      { id: 'hidden', label: '出典なし', accessibilityLabel: '出典を紙面から外す',
        preview: <StudioPaperPreview {...sample} layout={{ ...layout, includeSources: false }} /> },
      { id: 'visible', label: '出典あり', accessibilityLabel: '出典を紙面に含める',
        preview: <StudioPaperPreview {...sample} layout={{ ...layout, includeSources: true }} /> },
    ]} value={layout.includeSources ? 'visible' : 'hidden'} onChange={(value) => setLayout((before) => ({ ...before, includeSources: value === 'visible' }))} />
    {page && <StudioSegments label="地図の位置" items={[
      { id: 'above', label: '図が上', accessibilityLabel: '図を文章の上に置く',
        preview: <StudioPaperPreview {...sample} layout={{ ...layout, mapPosition: 'above' }} /> },
      { id: 'below', label: '図が下', accessibilityLabel: '図を文章の下に置く',
        preview: <StudioPaperPreview {...sample} layout={{ ...layout, mapPosition: 'below' }} /> },
    ]} value={layout.mapPosition} onChange={(mapPosition) => setLayout((before) => ({ ...before, mapPosition }))} />}
    {!weaving && source.materialSnapshotIds.map((id) => {
      const material = store.sourceSnapshots.find((snapshot) => snapshot.id === id);
      const state = materialState(store.seeds, material);
      if (state === 'deleted' || state === 'missing') return <Text key={id} style={plusStyles.meta}>現在は参照できない材料</Text>;
      return <PlusButton key={id} label={`${material?.title || '題名なし'}の当時の材料を作品に残す`} selected={included.includes(id)}
        onPress={() => setIncluded((before) => before.includes(id) ? before.filter((value) => value !== id) : [...before, id])} />;
    })}
  </SectionCard>;
  return <View style={studioStyles.root}>
    <ScrollView style={studioStyles.root} contentContainerStyle={comparison ? studioStyles.content : plusStyles.page}
      automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
      <StudioTitle title="作品をつくる" compact={comparison && width <= 350} back={{ label: '作品づくりを閉じる', onPress: onCancel }}>
        {comparison && <Pressable accessibilityRole="button" accessibilityLabel={paperOptions ? '紙面と出典を閉じる' : '紙面と出典を選ぶ'}
          aria-expanded={paperOptions} onPress={() => setPaperOptions(!paperOptions)} testID="studio-paper-settings-trigger"
          style={({ pressed }) => [galleryStyles.paperSettings, pressed && studioStyles.quiet]}>
          <StudioPaperPreview {...sample} />
          <Ionicons aria-hidden name={paperOptions ? 'chevron-up' : 'chevron-down'} size={14} color={studioColors.green} />
        </Pressable>}
      </StudioTitle>
      {assembly && <StudioSegments label="仕上げ方" items={[
        { id: 'weave', label: '一節を綴る', preview: <StudioPaperPreview {...sample} strips={order} /> },
        { id: 'text', label: '案を仕上げる', preview: <StudioPaperPreview {...sample} strips={undefined} /> },
      ]} value={mode} onChange={(value) => edit({ mode: value })} />}
      {!weaving && formats}
      {comparison && design}
      <PlusInput accessibilityLabel="作品の題名" placeholder="題名（任意）" value={title} onChangeText={(value) => edit({ title: value })} />
      {weaving ? <StudioWorkAssembly passages={passages} order={order} bridge={bridge} onOrder={(next) => edit({ assembly: { ...assembly, order: next } })}
        onBridge={(value) => edit({ bridge: value })} />
        : <PlusInput accessibilityLabel="作品に残す文章" value={text} multiline onChangeText={(value) => edit({ text: value })} />}
      {!canCompose && <Text style={plusStyles.meta}>新しい作品の保存には利用権が必要です。入力中の文章はここで読めます。</Text>}
      {!comparison && design}
      {page && <SectionCard><Heading>地図に含める種 · {chosen.length}件</Heading>
        <PlusInput accessibilityLabel="作品の地図に含める種を探す" value={search} onChangeText={(value) => { setSearch(value); setLimit(16); }} />
        {notes.slice(0, limit).map((seed) => <PlusButton key={seed.id} label={`${toSeedSnippet(seed, 42)}を図に含める`} selected={chosen.includes(seed.id)}
          onPress={() => setChosen((before) => before.includes(seed.id) ? before.filter((id) => id !== seed.id) : [...before, seed.id])} />)}
        {notes.length > limit && <PlusButton label="さらに表示" onPress={() => setLimit(limit + 16)} />}
      </SectionCard>}
    </ScrollView>
    <View style={galleryStyles.finishDock}><View style={galleryStyles.dockContent}>
      {notice && <Text accessibilityLiveRegion="polite" style={studioStyles.error}>{notice}</Text>}
      <StudioAction label="紙面を確認" icon="reader-outline" primary disabled={(weaving ? order.length < 2 : !text.trim()) || (page && !chosen.length)} onPress={review} />
    </View></View>
  </View>;
}

function WorkView({ content, context, newer, store, writer, onList, onRevision, onMissing, comparison, justFinished }: {
  content: WorkContent; context: CollectionReturnContext; newer: boolean; store: GardenStoreV3; writer: GardenV3Writer;
  onList: () => void; onRevision: (next: CollectionRevision) => void; onMissing: () => void; comparison?: boolean; justFinished: boolean;
}) {
  const { work } = content;
  const [editing, setEditing] = React.useState(false);
  const [details, setDetails] = React.useState(false);
  const [read, setRead] = React.useState<{ snapshotId: string; mode: 'current' | 'historical'; context: CollectionReturnContext }>();
  const [used, setUsed] = React.useState(0);
  const [notice, setNotice] = React.useState('');
  const [prepared, setFile] = React.useState<{ file: GeneratedWorkFile; key: string }>();
  const [busy, setBusy] = React.useState(false);
  const outputBusy = React.useRef(false);
  const mounted = React.useRef(true);
  const paperRef = React.useRef<View>(null);
  const scroller = React.useRef<ScrollView>(null);
  const scroll = React.useRef(0);
  const readerBack = React.useRef<View>(null);
  const listBack = React.useRef<View>(null);
  const materialButtons = React.useRef(new Map<string, View>());
  const returning = React.useRef<typeof read>(undefined);
  const dimension = useWindowDimensions();
  const width = Math.max(210, Math.min(560, dimension.width - (comparison ? 44 : 70)));
  const height = Math.round(width * (work.kind === 'word_card' ? 1.25 : Math.SQRT2));
  const crowded = paperMap(content, width - Math.round(width * 0.09) * 2, Math.round(height * 0.30), width / PAPER_BASE_WIDTH).crowded;
  const overflow = paperOverflows(used, height) || crowded;
  const isCurrent = !newer;
  const last = store.collectionExportReceipts.filter((receipt) => receipt.itemId === work.itemId).at(-1);
  const key = workOutputKey(content);
  const file = prepared?.key === key ? prepared.file : undefined;
  React.useEffect(() => { setFile(undefined); }, [key]);
  React.useEffect(() => () => prepared?.file.discard(), [prepared]);
  React.useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  React.useEffect(() => {
    if (read) {
      const frame = requestAnimationFrame(() => focusControl(readerBack.current));
      return () => cancelAnimationFrame(frame);
    }
    const prior = returning.current;
    if (prior) {
      const frame = requestAnimationFrame(() => {
        scroller.current?.scrollTo({ y: prior.context.scrollOffset, animated: false });
        focusControl(materialButtons.current.get(`${prior.snapshotId}:${prior.mode}`) ?? listBack.current);
        returning.current = undefined;
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [read]);

  async function output(format: 'paper' | 'text') {
    if (outputBusy.current || (format === 'paper' && (overflow || !paperRef.current || !used))) return;
    outputBusy.current = true; setBusy(true); setNotice('');
    let built: GeneratedWorkFile | undefined;
    try {
      built = format === 'paper' ? await makeWorkFile(paperRef.current!, workFormat(work)) : await makeWorkText(workText(content));
      if (!mounted.current || workOutputKey(workContent(writer.getSnapshot(), work)) !== key) throw new Error('material_changed');
      if (format === 'paper' && !(await writer.run(recordWorkOutput(createId(), work, now(), key))).ok) throw new Error('output_receipt_failed');
      if (!mounted.current) throw new Error('view_closed');
      setFile({ file: built, key }); setNotice('ファイルを用意しました'); built = undefined;
    } catch { if (mounted.current) setNotice('書き出せませんでした。作品の内容を確認し、もう一度試せます。'); }
    finally { built?.discard(); outputBusy.current = false; if (mounted.current) setBusy(false); }
  }

  function deliverFile() {
    const current = writer.getSnapshot();
    if (!file || !getWorkOnReturn(current, context) || prepared?.key !== workOutputKey(workContent(current, work))) {
      setFile(undefined); setNotice('材料に変更があります。確認してからファイルを作り直してください。');
      return;
    }
    void file.deliver().catch(() => setNotice('ファイルを取り出せませんでした'));
  }

  function openMaterial(snapshot: SourceSnapshot, mode: 'current' | 'historical') {
    setRead({ snapshotId: snapshot.id, mode, context: { ...context, scrollOffset: scroll.current, selectedMaterialSnapshotId: snapshot.id } });
  }
  function closeMaterial() {
    if (!read) return;
    if (!getWorkOnReturn(writer.getSnapshot(), read.context)) { onMissing(); return; }
    returning.current = read;
    setRead(undefined);
  }
  function materialControl(snapshotId: string, mode: 'current' | 'historical') {
    const key = `${snapshotId}:${mode}`;
    return (control: View | null) => {
      if (control) materialButtons.current.set(key, control);
      else materialButtons.current.delete(key);
    };
  }
  const snapshot = read && store.sourceSnapshots.find((entry) => entry.id === read.snapshotId);
  const live = snapshot && readSource(store.seeds, snapshot.source.ref, true);
  const linkedMaterials = [...new Map([...content.materials, ...(content.diagram?.nodes.flatMap((node) =>
    store.sourceSnapshots.find(({ id }) => id === node.sourceSnapshotId) ?? []) ?? [])].map((item) => [item.id, item])).values()];
  const craftSource = store.atelierRevisions.find(({ id }) => id === work.atelierRevisionId);

  if (editing && isCurrent) return <WorkEditor writer={writer} store={store} work={work} onBack={() => setEditing(false)} onSave={(next) => { setEditing(false); onRevision(next); }} />;
  return <View style={plusStyles.full}>
    <View style={[plusStyles.full, read && { display: 'none' }]}><ScrollView ref={scroller} contentContainerStyle={comparison ? studioStyles.content : plusStyles.page}
      onScroll={(event) => { scroll.current = event.nativeEvent.contentOffset.y; }} scrollEventThrottle={48}>
      <StudioTitle title={comparison && work.title ? '作品' : work.title || '題名のない作品'} compact={comparison}
        back={{ label: '作品集に戻る', focusRef: listBack, onPress: onList }}>
        {comparison && isCurrent && <IconButton label="本文・題名を編集" icon="create-outline" onPress={() => setEditing(true)} />}
      </StudioTitle>
      {justFinished && <View style={galleryStyles.completed}>
        <Ionicons aria-hidden name="checkmark-circle" size={19} color={studioColors.green} />
        <Text accessibilityLiveRegion="polite" style={studioStyles.status}>作品集に残しました</Text>
      </View>}
      {newer && <PlusButton label="新しい作品版を開く" onPress={() => {
        const item = store.collectionItems.find(({ id }) => id === work.itemId);
        const next = store.collectionRevisions.find(({ id }) => id === item?.currentRevisionId);
        if (next) onRevision(next);
      }} />}
      <PlusWorkPaper content={content} width={width} height={height} used={used} paperRef={paperRef} onMeasure={setUsed} titleHeading={comparison} />
      {overflow && <Text style={plusStyles.alert}>一枚には収まりません。文章を調整するか、テキストで取り出せます。</Text>}
      {(content.hidden.length > 0 || content.missingMaterials > 0 || content.missingPassages > 0) && <Text style={plusStyles.meta}>削除・参照できない材料の引用を隠しています。ご自身の文章に材料の内容が残っている場合は、共有前に確認できます。</Text>}
      {!comparison && last && <Text style={plusStyles.meta}>{file && last.collectionRevisionId === work.id && file.format === last.format ? '現在の版のファイルを用意しました' : '最後の出力版は作品集に記録されています'}</Text>}
      <Actions>
        {!comparison && isCurrent && <PlusButton label="本文・題名を編集" onPress={() => setEditing(true)} />}
        <StudioAction label={`${workFormat(work).toUpperCase()}ファイルを作る`} title={comparison ? `${workFormat(work).toUpperCase()}で書き出す` : undefined}
          icon="download-outline" primary={!file} disabled={busy || overflow || used === 0} onPress={() => void output('paper')} />
        <StudioAction label="テキストファイルを作る" title={comparison ? 'テキスト' : undefined} icon="document-text-outline" plain={comparison}
          disabled={busy} onPress={() => void output('text')} />
        {file && <StudioAction label="ファイルを取り出す・共有" title="共有・保存" icon="share-outline" primary onPress={deliverFile} />}
      </Actions>
      {notice && <Text accessibilityLiveRegion="polite" style={plusStyles.meta}>{notice}</Text>}
      {craftSource && <StudioCraftSources key={work.id} store={store} ids={craftSource.insertedSuggestionIds} assembly={work.assembly} label="もとにした案と一節" />}
      {comparison && (linkedMaterials.length > 0 || isCurrent) && <StudioAction label={details ? '作品の詳細を閉じる' : '作品の詳細を開く'}
        title={details ? '詳細を閉じる' : '作品の詳細'} icon="ellipsis-horizontal" plain expanded={details} onPress={() => setDetails(!details)} />}
      {(!comparison || details) && linkedMaterials.length > 0 && <SectionCard><Heading>作品の材料</Heading>
        {linkedMaterials.map((entry) => <View key={entry.id} style={plusStyles.rule}>
          <Text style={plusStyles.text}>{entry.title || '題名のない材料'}</Text>
          <Actions><PlusButton label="作ったときの材料を見る" focusRef={materialControl(entry.id, 'historical')} onPress={() => openMaterial(entry, 'historical')} />
            <PlusButton label="現在の原文を開く" focusRef={materialControl(entry.id, 'current')} onPress={() => openMaterial(entry, 'current')} /></Actions>
        </View>)}
      </SectionCard>}
      {(!comparison || details) && isCurrent && <StudioRow title="作品を削除する" danger icon="trash-outline" onPress={() => showConfirm('作品を削除しますか？', '選んだ作品とその版を作品集から削除します。', [
        { text: 'やめる', style: 'cancel' }, { text: '削除する', style: 'destructive', onPress: () => void writer.run(removeWork(work.itemId, createId())).then((result) => {
          if (result.ok) onList(); else setNotice('作品を削除できませんでした');
        }) }])} />}
    </ScrollView></View>
    {read && <ScrollView contentContainerStyle={plusStyles.page}><PlusButton label="開いていた作品版に戻る" focusRef={readerBack} onPress={closeMaterial} />
      <Heading title>{read.mode === 'current' ? '現在の原文' : '作ったときの材料'}</Heading>
      {snapshot && live ? <SectionCard><Heading>{(read.mode === 'current' ? live.title : snapshot.title) ?? '題名のない材料'}</Heading>
        {materialState(store.seeds, snapshot) === 'changed' && <Text style={plusStyles.meta}>作品を作ったときから原文に更新があります</Text>}
        <Text selectable style={plusStyles.original}>{read.mode === 'current' ? live.text : snapshot.text}</Text>
      </SectionCard> : <Text style={plusStyles.text}>この材料の原文は表示できません。</Text>}
    </ScrollView>}
  </View>;
}

function WorkEditor({ writer, store, work, onBack, onSave }: {
  writer: GardenV3Writer; store: GardenStoreV3; work: CollectionRevision; onBack: () => void; onSave: (work: CollectionRevision) => void;
}) {
  const draft = store.collectionDrafts.find((entry) => entry.itemId === work.itemId);
  const [notice, setNotice] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const lock = React.useRef(false);
  const planned = React.useRef<string>(undefined);
  const buffered = useBufferedText(JSON.stringify({ title: draft?.title ?? work.title ?? '', text: draft?.text ?? work.textSnapshot }), draft?.editRevision ?? 0,
    async (value, expected, operationId) => {
      const changed = JSON.parse(value) as { title: string; text: string };
      const result = await writer.run(saveWorkDraft({ ...changed, itemId: work.itemId, base: work.id, expected, at: now(), operationId }));
      return result.ok ? { revision: expected + 1 }
        : { error: failureText(result, '下書きを保存できませんでした。入力は残っています。'), rejected: result.reason === 'rejected' };
    });
  const form = JSON.parse(buffered.text) as { title: string; text: string };
  const saveFailure = '作品を保存できませんでした。入力は残っています。';
  async function finish(saveVersion: boolean) {
    if (lock.current) return;
    lock.current = true;
    setSaving(true);
    setNotice('');
    try {
      if (!await buffered.flush()) return;
      if (!saveVersion) { onBack(); return; }
      const latest = writer.getSnapshot().collectionDrafts.find(({ itemId }) => itemId === work.itemId);
      if (!latest) { onBack(); return; }
      planned.current ??= createId();
      const result = await writer.run(saveWorkEdit(work.itemId, work.id, latest.editRevision, planned.current, now()));
      const next = writer.getSnapshot().collectionRevisions.find(({ id }) => id === planned.current);
      if (result.ok) { if (next) onSave(next); else onBack(); }
      else setNotice(failureText(result, saveFailure));
    } catch {
      setNotice(saveFailure);
    } finally { lock.current = false; setSaving(false); }
  }
  function edit(field: 'title' | 'text', value: string) {
    if (!lock.current) buffered.edit((before) => JSON.stringify({ ...JSON.parse(before), [field]: value }));
  }
  return <ScrollView contentContainerStyle={plusStyles.page} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
    <Heading title>{work.assembly ? '題名とつなぐ言葉を編集' : '作品の文章を編集'}</Heading>
    <PlusInput accessibilityLabel="保存済み作品の題名" value={form.title} editable={!saving} onChangeText={(value) => edit('title', value)} />
    <PlusInput accessibilityLabel="保存済み作品の本文" placeholder={work.assembly ? 'つなぐ言葉を添える' : undefined}
      value={form.text} multiline editable={!saving} onChangeText={(value) => edit('text', value)} />
    <Actions><PlusButton label="変更を保存" primary disabled={saving || (!work.assembly && !form.text.trim())} onPress={() => void finish(true)} />
      <PlusButton label="書きかけを残して戻る" disabled={saving} onPress={() => void finish(false)} /></Actions>
    {(buffered.message || notice) && <Text accessibilityLiveRegion="polite" style={plusStyles.alert}>{buffered.message || notice}</Text>}
  </ScrollView>;
}

const galleryStyles = StyleSheet.create({
  empty: { alignItems: 'flex-start', padding: 16 },
  paperSymbol: { width: 56, height: 60, borderRadius: 10, backgroundColor: '#fff9ea', alignItems: 'center', justifyContent: 'center' },
  shelf: { gap: 6 },
  work: { minHeight: 106, flexDirection: 'row', gap: 11, padding: 8, alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: studioColors.rule },
  format: { fontSize: 12, color: '#805844', fontWeight: '700' },
  paperSettings: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 9,
    borderWidth: 1, borderColor: studioColors.rule, backgroundColor: studioColors.surface, paddingHorizontal: 4, paddingVertical: 3 },
  finishDock: { borderTopWidth: 1, borderTopColor: studioColors.rule, backgroundColor: studioColors.surface },
  dockContent: { width: '100%', maxWidth: 840, alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 8, gap: 6 },
  completed: { flexDirection: 'row', alignItems: 'center', alignSelf: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5,
    borderRadius: 8, backgroundColor: studioColors.soft },
});
