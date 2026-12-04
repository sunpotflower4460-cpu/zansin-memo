import { Ionicons } from '@expo/vector-icons';
import * as React from 'react';
import { ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { ReturnTypeOfInsights } from './studioSuggestionState';
import { connectionId } from '../data/gardenModel';
import { insightMaterials, type InsightExcerpt, type Suggestion } from '../domain/plus/insights';
import type { Seed } from '../domain/types';
import { theme } from '../styles/theme';
import { toSeedSnippet } from '../utils/seedText';
import { PlusInput, buttonSelectionProps, focusControl } from './PlusUI';
import { craftMaterialMarks, StudioCraftMark } from './StudioCraftVisuals';
import { useReasonDraft } from './reasonDrafts';
import { IconButton, StudioAction, StudioSegments, StudioTitle, studioColors, studioStyles, type StudioIcon } from './StudioUI';

type ReadOriginal = (id: string, onReturn?: () => void) => void;
/** false が返ったら保存できていないので、入力は残す。 */
type DecideInsight = (suggestion: Suggestion, action: 'connect' | 'dismiss', note?: string) => Promise<boolean>;
const relationIcons = { '目的と手がかり': 'key-outline', '共通のテーマ': 'text-outline', '意味が近い記録': 'sparkles-outline',
  '共通のつなぎ役': 'git-network-outline' } satisfies Record<Suggestion['kind'], StudioIcon>;

function InsightNote({ seed, excerpt, role, mark, origin, compact, onRead }: {
  seed: Seed; excerpt: InsightExcerpt; role: string; mark: typeof craftMaterialMarks[number]; origin: boolean; compact: boolean; onRead: ReadOriginal;
}) {
  const opener = React.useRef<View>(null);
  const title = toSeedSnippet(seed, 55);
  const span = excerpt.mark;
  return <View style={[styles.paper, compact && styles.compactPaper, { borderColor: mark.border, backgroundColor: `${mark.fill}68` }]} testID="studio-insight-note">
    <Pressable ref={opener} accessibilityRole="button" accessibilityLabel={origin ? '起点の原文を開く' : '原文を開く'} accessibilityHint={title}
      onPress={() => onRead(seed.id, () => focusControl(opener.current))}
      style={({ pressed }) => [styles.original, pressed && studioStyles.quiet]}>
      <View style={studioStyles.grow}>
        <View style={styles.roleRow}>
          <Ionicons aria-hidden name={mark.icon} size={14} color={mark.ink} />
          <Text style={[styles.quoteLabel, { color: mark.ink }]}>{role}</Text>
        </View>
        <Text accessibilityRole="header" style={styles.noteTitle}>{title}</Text>
      </View>
      <Ionicons aria-hidden name="open-outline" color={mark.ink} size={13} />
    </Pressable>
    {!!excerpt.quote && <Text selectable style={[styles.quoteText, compact && styles.compactQuote]} testID="studio-insight-excerpt">
      「{excerpt.clippedStart && '…'}{span ? <>{excerpt.quote.slice(0, span.start)}
        <Text style={styles.highlight} testID="studio-insight-term">{excerpt.quote.slice(span.start, span.end)}</Text>
        {excerpt.quote.slice(span.end)}</> : excerpt.quote}{excerpt.clippedEnd && '…'}」
    </Text>}
  </View>;
}

export function InsightCard({ suggestion, pending, onRead, onSettle, onMap, onCraft }: {
  suggestion: Suggestion; pending: boolean; onRead: ReadOriginal;
  onSettle: DecideInsight; onMap?: () => void; onCraft?: (suggestion: Suggestion) => void;
}) {
  const { width, height, fontScale } = useWindowDimensions();
  const stacked = width < 305 || fontScale > 1.3;
  const compact = !stacked && height < 620;
  const [showReason, setShowReason] = React.useState(false);
  const bridgeOpener = React.useRef<View>(null);
  const [first, second] = insightMaterials(suggestion);
  const [note, setNote] = useReasonDraft(connectionId(first.seed.id, second.seed.id));
  const purpose = suggestion.goal !== undefined;
  const bridge = suggestion.bridge;
  return <View style={[studioStyles.card, styles.insight, compact && styles.compactInsight]} testID="studio-insight-card">
    <View style={styles.clue}>
      <View style={studioStyles.grow}>
        <View style={styles.roleRow}>
          <Ionicons aria-hidden name={relationIcons[suggestion.kind]} size={15} color={studioColors.green} />
          <Text style={styles.kindText}>{suggestion.kind}</Text>
        </View>
        <Text accessibilityRole="header" style={styles.clueTitle}>{suggestion.clue}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={showReason ? '提案の理由を閉じる' : '提案の理由'}
        accessibilityState={{ expanded: showReason }} style={({ pressed }) => [styles.info, pressed && studioStyles.quiet]}
        onPress={() => setShowReason(!showReason)}>
        <Ionicons aria-hidden name={showReason ? 'information-circle' : 'information-circle-outline'} color={studioColors.green} size={22} />
      </Pressable>
    </View>
    {showReason && <View style={styles.explanation}>
      <Text style={studioStyles.muted}>{suggestion.reason}</Text>
      {bridge && <StudioAction label="つなぎ役の原文を開く" title="つなぎ役の原文" icon="book-outline" focusRef={bridgeOpener}
        onPress={() => onRead(bridge.id, () => focusControl(bridgeOpener.current))} />}
    </View>}
    <View style={stacked ? styles.stack : styles.pair} testID="studio-insight-pair">
      <InsightNote {...first} role={purpose ? '目的' : '起点'} mark={craftMaterialMarks[0]} compact={compact} onRead={onRead} />
      <View aria-hidden style={[styles.connector, stacked && styles.verticalConnector]}>
        {bridge ? <View style={[styles.savedLine, stacked && styles.verticalLine]} /> : <View style={stacked ? styles.verticalDashes : styles.dashes}>
          {[0, 1, 2].map((i) => <View key={i} style={styles.dash} />)}
        </View>}
        <Ionicons name={bridge ? 'document-text-outline' : purpose ? stacked ? 'chevron-down' : 'chevron-forward' : 'link-outline'}
          size={14} color={studioColors.green} />
        {bridge && <View style={[styles.savedLine, stacked && styles.verticalLine]} />}
      </View>
      <InsightNote {...second} role={purpose ? '手がかり' : '候補'} mark={craftMaterialMarks[1]} compact={compact} onRead={onRead} />
    </View>
    {note !== undefined && <PlusInput accessibilityLabel="つなぐ理由" placeholder="自分の理由（任意）" value={note} onChangeText={setNote}
      editable={!pending} maxLength={300} multiline style={styles.reasonInput} />}
    <View style={stacked ? styles.stack : styles.pairedActions}>
      <View style={!stacked && studioStyles.grow}><StudioAction label="つながりを保存" title={note === undefined ? 'つなぐ' : '保存する'}
        primary icon="link-outline" disabled={pending} onPress={() => { Keyboard.dismiss(); void onSettle(suggestion, 'connect', note); }} /></View>
      {onCraft && suggestion.evidence.every(({ quote }) => quote) && <View style={!stacked && studioStyles.grow}>
        <StudioAction label="この2枚でアイデアをつくる" title="作業台へ" icon="construct-outline" plain disabled={pending} onPress={() => onCraft(suggestion)} />
      </View>}
    </View>
    <View style={styles.cardLinks}>
      {onMap && <StudioAction label="候補を地図で見る" title="地図" icon="git-network-outline" plain onPress={onMap} />}
      <StudioAction label={note === undefined ? '理由を添える' : '理由の入力を取り消す'} title={note === undefined ? '理由を添える' : '入力を取り消す'}
        icon={note === undefined ? 'pencil-outline' : 'close-outline'} plain disabled={pending}
        onPress={() => { if (note !== undefined) Keyboard.dismiss(); setNote(note === undefined ? '' : undefined); }} />
      <StudioAction label="見送る" plain disabled={pending} onPress={() => { void onSettle(suggestion, 'dismiss').then((saved) => { if (saved) setNote(undefined); }); }} />
    </View>
  </View>;
}

export function StudioInsights({ focus, state, notice, pending, skipped, onPick, onRead, onMap, onSettle, onRestore, onPermission, onCraft }: {
  focus: Seed; state: ReturnTypeOfInsights; notice?: string; pending: boolean;
  skipped: Seed[]; onPick: (onReturn?: () => void) => void; onRead: ReadOriginal; onMap: (candidate?: string) => void;
  onSettle: DecideInsight; onRestore: (peerId: string) => void;
  onPermission: (include: boolean) => void; onCraft?: (suggestion: Suggestion) => void;
}) {
  const [options, setOptions] = React.useState(false);
  const [browse, setBrowse] = React.useState(false);
  const { height } = useWindowDimensions();
  const compact = height < 620;
  const [picked, setPicked] = React.useState<{ from: string; to: string }>();
  const activeId = picked?.from === focus.id ? picked.to : undefined;
  const active = state.suggestions.find(({ to }) => to.id === activeId) ?? state.suggestions[0];
  const position = active ? state.suggestions.indexOf(active) : -1;
  const scroll = React.useRef<ScrollView>(null);
  const pickOrigin = React.useRef<View>(null);
  const listControl = React.useRef<View>(null);
  const reviewY = React.useRef(0);
  const sourceText = toSeedSnippet(focus, 60);
  React.useEffect(() => {
    setOptions(false); setBrowse(false);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [focus.id]);
  React.useEffect(() => {
    if (active && activeId !== active.to.id) setPicked({ from: focus.id, to: active.to.id });
  }, [active, activeId, focus.id]);
  function choose(id: string) {
    setPicked({ from: focus.id, to: id });
    setBrowse(false);
    scroll.current?.scrollTo({ y: Math.max(0, reviewY.current - 8), animated: false });
    requestAnimationFrame(() => focusControl(listControl.current));
  }
  return <ScrollView ref={scroll} style={studioStyles.root} contentContainerStyle={[studioStyles.content, compact && styles.compactContent]}
    automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
    <StudioTitle title="つながりの候補" compact={compact}>
      <IconButton label={options ? '候補の設定を閉じる' : '候補の設定'} icon="options-outline" onPress={() => setOptions(!options)} />
    </StudioTitle>
    <Pressable ref={pickOrigin} accessibilityRole="button" accessibilityLabel="起点を選ぶ" accessibilityHint={`起点は「${sourceText}」です。`}
      onPress={() => onPick(() => focusControl(pickOrigin.current))}
      style={({ pressed }) => [studioStyles.destination, styles.source, pressed && studioStyles.quiet]}>
      <Text style={studioStyles.muted}>起点のメモ</Text>
      <Text style={[styles.sourceTitle, studioStyles.grow]} numberOfLines={2}>{sourceText}</Text>
      <Ionicons aria-hidden name="chevron-forward" size={15} color={studioColors.green} />
    </Pressable>
    <StudioSegments label="候補の探し方" items={[{ id: 'words', label: '言葉で探す', icon: 'search-outline' }, { id: 'model', label: '端末内AIも使う', icon: 'sparkles-outline' }]}
      value={state.useModel ? 'model' : 'words'} onChange={(value) => state.setUseModel(value === 'model')} />
    {state.useModel && state.mode === 'unavailable' && <Text style={studioStyles.muted}>この端末では、共通の言葉や話題から候補を表示します。</Text>}
    {state.useModel && state.mode === 'assets' && <StudioAction label={state.preparing ? '言語モデルを準備中' : '言語モデルを準備'}
      disabled={state.preparing} icon="download-outline" onPress={() => void state.prepare()} />}
    {state.prepareError && state.useModel && <Text accessibilityLiveRegion="polite" style={studioStyles.error}>モデルを準備できませんでした。言葉による候補は引き続き使えます。</Text>}
    {options && <View style={studioStyles.card}>
      <Text accessibilityRole="header" style={studioStyles.subtitle}>候補の設定</Text>
      <Text style={studioStyles.muted}>{state.mode === 'semantic' ? '端末内の言語モデルで照合します。' : '端末内の文章を照合します。'}</Text>
      {!state.excluded && <StudioAction label="このメモを自動候補から外す" onPress={() => onPermission(false)} disabled={pending} />}
    </View>}
    {!state.excluded && state.loading && <View style={styles.status}>
      <ActivityIndicator size="small" color={studioColors.green} />
      <Text accessibilityLiveRegion="polite" style={studioStyles.muted}>関連するメモを探しています…</Text>
    </View>}
    {notice && <Text accessibilityLiveRegion="polite" style={studioStyles.status}>{notice}</Text>}
    {state.excluded && <View style={studioStyles.card}>
      <Text style={studioStyles.text}>このメモは自動候補の対象から外れています。</Text>
      <View style={studioStyles.wrap}><StudioAction label="このメモを候補に含める" onPress={() => onPermission(true)} disabled={pending} /></View>
    </View>}
    {!state.excluded && !state.loading && !state.suggestions.length && <View style={studioStyles.card}>
      <Text style={studioStyles.text}>新しい候補は見つかりませんでした。</Text>
    </View>}
    {active && <View style={styles.review} onLayout={({ nativeEvent }) => { reviewY.current = nativeEvent.layout.y; }}>
      {state.suggestions.length > 1 && <View style={styles.navigator} testID="studio-insight-choices">
        {state.suggestions.map(({ to, kind, clue }, i) => {
          const label = toSeedSnippet(to, 55);
          const selected = i === position;
          return <Pressable key={to.id} accessibilityRole="button" accessibilityLabel={`${label}の候補を選ぶ`}
            accessibilityHint={`${kind}。${clue}`} {...buttonSelectionProps(selected)}
            onPress={() => { setPicked({ from: focus.id, to: to.id }); setBrowse(false); }}
            style={({ pressed }) => [styles.candidate, selected && styles.selectedCandidate, pressed && studioStyles.quiet]}>
            <Ionicons aria-hidden name={relationIcons[kind]} size={16} color={studioColors.green} />
            <Text numberOfLines={1} style={[styles.candidateLabel, selected && styles.selectedLabel]}>{label}</Text>
          </Pressable>;
        })}
        <Pressable ref={listControl} accessibilityRole="button" accessibilityLabel={browse ? '候補の一覧を閉じる' : '候補を一覧で見る'}
          accessibilityHint={`${state.suggestions.length}件のうち ${position + 1}件目`} accessibilityState={{ expanded: browse }}
          onPress={() => setBrowse(!browse)} style={({ pressed }) => [styles.indexButton, browse && styles.selectedCandidate, pressed && studioStyles.quiet]}>
          <Ionicons aria-hidden name={browse ? 'chevron-up' : 'list-outline'} size={20} color={studioColors.green} />
        </Pressable>
      </View>}
      {browse && state.suggestions.length > 1 && <View style={styles.list}>
        {state.suggestions.filter((suggestion) => suggestion !== active).map(({ to, kind, clue }) =>
          <Pressable key={to.id} accessibilityRole="button" accessibilityLabel={`${toSeedSnippet(to, 55)}の候補を確認`}
            onPress={() => choose(to.id)} style={({ pressed }) => [styles.related, pressed && studioStyles.quiet]}>
            <StudioCraftMark icon={relationIcons[kind]} size={31} />
            <View style={studioStyles.grow}><Text style={studioStyles.text}>{toSeedSnippet(to, 55)}</Text><Text style={studioStyles.muted}>{clue}</Text></View>
            <Ionicons aria-hidden name="chevron-forward" size={17} color={studioColors.green} />
          </Pressable>)}
      </View>}
      <InsightCard key={JSON.stringify([focus.id, active.to.id])} suggestion={active} pending={pending} onRead={onRead} onSettle={onSettle}
        onMap={() => onMap(active.to.id)} onCraft={onCraft} />
    </View>}
    {skipped.length > 0 && <View style={studioStyles.card}>
      <Text accessibilityRole="header" style={studioStyles.subtitle}>見送った候補</Text>
      {skipped.map((seed) => <StudioAction key={seed.id} label={`${toSeedSnippet(seed, 32)}の見送りを解除`}
        disabled={pending} onPress={() => onRestore(seed.id)} />)}
    </View>}
  </ScrollView>;
}

const styles = StyleSheet.create({
  compactContent: { gap: 8 },
  source: { minHeight: 46, borderBottomWidth: 0, gap: 8, paddingHorizontal: 3, paddingVertical: 3 },
  sourceTitle: { color: studioColors.text, fontSize: 17, fontWeight: '700', lineHeight: 23 },
  status: { flexDirection: 'row', gap: 7, alignItems: 'center' },
  insight: { gap: 10, padding: 12 },
  compactInsight: { gap: 7, padding: 8 },
  clue: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  clueTitle: { color: studioColors.text, fontSize: 20, lineHeight: 27, fontFamily: theme.fonts.serif, fontWeight: '700' },
  kindText: { color: studioColors.green, fontSize: 12, lineHeight: 17, fontWeight: '700' },
  info: { minWidth: 44, minHeight: 44, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  explanation: { padding: 9, borderRadius: 10, gap: 6, backgroundColor: studioColors.soft },
  pairedActions: { flexDirection: 'row', gap: 6 },
  stack: { gap: 4 },
  pair: { flexDirection: 'row', gap: 3 },
  connector: { flexDirection: 'row', alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  verticalConnector: { flexDirection: 'column' },
  dashes: { flexDirection: 'row', gap: 2 },
  verticalDashes: { gap: 2 },
  dash: { width: 2, height: 2, borderRadius: 1, backgroundColor: '#638876' },
  savedLine: { width: 6, height: 1.5, backgroundColor: '#638876' },
  verticalLine: { width: 1.5, height: 6 },
  paper: { flex: 1, minWidth: 0, borderRadius: 5, borderLeftWidth: 2, padding: 8, gap: 3 },
  compactPaper: { padding: 6, gap: 2 },
  roleRow: { flexDirection: 'row', gap: 4, alignItems: 'center' },
  original: { flexDirection: 'row', alignItems: 'center', gap: 3, minHeight: 44 },
  noteTitle: { color: studioColors.text, fontSize: 15, lineHeight: 21, fontWeight: '700' },
  cardLinks: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: studioColors.rule },
  quoteLabel: { flexShrink: 1, fontSize: 12, lineHeight: 18, fontWeight: '700' },
  quoteText: { color: studioColors.text, fontSize: 14, lineHeight: 21, paddingBottom: 4 },
  compactQuote: { fontSize: 13, lineHeight: 19, paddingBottom: 2 },
  highlight: { color: studioColors.green, fontWeight: '700', backgroundColor: '#e3eee4', textDecorationLine: 'underline' },
  reasonInput: { minHeight: 70 },
  review: { gap: 3 },
  navigator: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'stretch', gap: 3, paddingBottom: 3 },
  candidate: { flex: 1, minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 3,
    borderRadius: 6, borderWidth: 1, borderBottomWidth: 2, borderColor: studioColors.rule, backgroundColor: studioColors.surface, gap: 1 },
  selectedCandidate: { backgroundColor: studioColors.soft, borderColor: '#b8c9ba', borderBottomColor: studioColors.green },
  candidateLabel: { alignSelf: 'stretch', textAlign: 'center', fontSize: 10, lineHeight: 15, color: studioColors.muted },
  selectedLabel: { color: studioColors.green, fontWeight: '700' },
  indexButton: { minHeight: 44, width: 44, borderRadius: 6, borderWidth: 1, borderColor: studioColors.rule,
    alignItems: 'center', justifyContent: 'center' },
  list: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: studioColors.rule },
  related: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 48, borderBottomColor: studioColors.rule,
    borderBottomWidth: StyleSheet.hairlineWidth, padding: 7 },
});
