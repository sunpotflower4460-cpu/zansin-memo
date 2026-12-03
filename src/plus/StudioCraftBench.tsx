import { Ionicons } from '@expo/vector-icons';
import * as React from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { GardenV3Writer } from '../data/gardenV3Writer';
import { adoptCraft, type DraftTarget } from '../domain/plus/atelier';
import type { AtelierRevision } from '../domain/plus/contracts';
import { composeCraft, craftDrawOptions, craftExcerpts, craftPart, craftRecipes, craftRoles, defaultCraftExcerpt, type CraftCandidate, type CraftExcerpt, type CraftPart, type CraftRecipe } from '../domain/plus/craft';
import { requirePlusAccess } from '../domain/plus/entitlements';
import { indexMap } from '../domain/plus/map';
import { readSource, textDigest, validTextRange } from '../domain/plus/sources';
import { triggerLightFeedback } from '../utils/feedback';
import { createId } from '../utils/ids';
import { normalizeSearchText, searchableText, toSeedSnippet } from '../utils/seedText';
import { failureText } from '../utils/failureText';
import { PlusInput, buttonSelectionProps } from './PlusUI';
import { StudioCraftEvidence } from './StudioCraftSources';
import { craftMaterialMarks, craftRecipeMarks, StudioCraftFlow, StudioCraftMark } from './StudioCraftVisuals';
import { StudioIdeaDeck, type DrawnCard } from './StudioIdeaDeck';
import { IconButton, StudioAction, StudioRow, StudioTitle, studioColors, studioStyles } from './StudioUI';

export type CraftStart = { seedIds: string[]; excerpts?: CraftExcerpt[]; target?: DraftTarget };
type Props = {
  start: CraftStart; writer: GardenV3Writer; advanced: boolean; canUse: () => boolean; canUseAI: () => boolean; canCompose: () => boolean;
  onBack: () => void; onDraft: (id: string) => void; onWork: (id: string, revision: AtelierRevision) => void;
};
type RecipeDraws = { cards: DrawnCard<CraftCandidate>[]; activeId?: string };

export function StudioCraftBench({ start, writer, advanced, canUse, canUseAI, canCompose, onBack, onDraft, onWork }: Props) {
  const { width, fontScale } = useWindowDimensions();
  const stacked = width < 310 || fontScale > 1.35;
  const compact = !stacked && width < 360;
  const shortActions = !stacked && width < 420;
  const store = React.useSyncExternalStore(writer.subscribe, writer.getSnapshot);
  const index = React.useMemo(() => indexMap(store.seeds, store.connections), [store.seeds, store.connections]);
  const [parts, setParts] = React.useState<CraftPart[]>(() => [...new Set(start.seedIds)].slice(0, 3).flatMap((id, i) => {
    const seed = index.byId.get(id);
    if (!seed) return [];
    const excerpt = start.excerpts?.[i] ?? defaultCraftExcerpt(seed);
    return excerpt && validTextRange(seed.body, excerpt.start, excerpt.end) && seed.body.slice(excerpt.start, excerpt.end) === excerpt.quote
      ? [craftPart(seed, { start: excerpt.start, end: excerpt.end, quote: excerpt.quote })] : [];
  }));
  const [recipe, setRecipe] = React.useState<CraftRecipe>('experience');
  const [slot, setSlot] = React.useState<number>();
  const [picking, setPicking] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [limit, setLimit] = React.useState(12);
  const [draws, setDraws] = React.useState<Partial<Record<CraftRecipe, RecipeDraws>>>({});
  const [deckOpen, setDeckOpen] = React.useState(false);
  const [detail, setDetail] = React.useState<'body' | 'sources'>();
  const [busy, setBusy] = React.useState(false);
  const [notice, setNotice] = React.useState(start.excerpts && parts.length < start.excerpts.length ? '一節に更新があります。素材を選び直してください。' : '');
  const saving = React.useRef(false);
  const attempt = React.useRef<{ candidate: CraftCandidate; toWork: boolean; args: Parameters<typeof adoptCraft>[0] }>(undefined);

  const current = React.useMemo(() => parts.map((part) => {
    const seed = index.byId.get(part.source.ref.seedId);
    return seed && seed.title === part.title && textDigest(seed.body) === part.source.textDigest ? seed : undefined;
  }), [parts, index]);
  const stale = current.some((seed) => !seed);
  const choices = React.useMemo(() => stale ? [] : craftRecipes.flatMap((option) => {
    const idea = composeCraft(parts, option.id);
    return idea ? [{ ...option, idea }] : [];
  }), [parts, stale]);
  const base = choices.find(({ id }) => id === recipe)?.idea;
  const stack = draws[recipe];
  const candidate = base && (stack?.cards.find(({ id }) => id === stack.activeId)?.value ?? base);
  const usesAI = candidate?.generator === 'on_device';
  const canSaveWork = canCompose();
  const source = slot === undefined ? undefined : current[slot];
  const excerpts = React.useMemo(() => {
    if (!source || slot === undefined) return [];
    const selected = parts[slot];
    const others = craftExcerpts(source.body).filter((item) => item.start !== selected.start || item.end !== selected.end);
    return [selected, ...others];
  }, [parts, slot, source]);
  const search = normalizeSearchText(query.trim());
  const options = React.useMemo(() => slot === undefined || !picking ? [] : index.live.filter((seed) => seed.body.trim() &&
    !parts.some((part, i) => i !== slot && part.source.ref.seedId === seed.id) && (!search || searchableText(seed).includes(search))),
  [index.live, parts, picking, search, slot]);

  function update(next: CraftPart[]) {
    triggerLightFeedback();
    setDraws({}); setDeckOpen(false); setDetail(undefined); setNotice(''); setParts(next); setSlot(undefined); Keyboard.dismiss();
  }
  function swapParts(first: number, second: number) {
    const next = [...parts];
    [next[first], next[second]] = [next[second], next[first]];
    update(next);
  }
  function selectSlot(i: number) {
    setSlot(i); setPicking(!current[i]); setQuery(''); setLimit(12); setNotice('');
  }
  function canDraw() {
    if (!canUse()) return false;
    const latest = writer.getSnapshot();
    const target = start.target;
    if (target && (!latest.atelierProjects.some(({ id, activeBranchId }) => id === target.projectId && activeBranchId === target.branchId) ||
        !latest.atelierDrafts.some(({ projectId, branchId, editRevision }) => projectId === target.projectId &&
          branchId === target.branchId && editRevision === target.expected))) return false;
    return parts.every((part) => {
      const live = readSource(latest.seeds, part.source.ref);
      return live && live.title === part.title && textDigest(live.text) === part.source.textDigest && live.text.slice(part.start, part.end) === part.quote;
    });
  }
  function keepCard(card: DrawnCard<CraftCandidate>) {
    setDraws((before) => {
      const currentStack = before[recipe];
      const cards = [...(currentStack?.cards ?? []).filter(({ id }) => id !== card.id), card];
      const recent = new Set(cards.filter(({ kind }) => kind === 'on_device').slice(-3).map(({ id }) => id));
      return { ...before, [recipe]: { activeId: currentStack?.activeId,
        cards: cards.filter(({ id, kind }) => kind === 'recipe' || id === currentStack?.activeId || recent.has(id)) } };
    });
  }
  async function adopt(toWork: boolean) {
    if (!candidate || saving.current || !canUse() || (toWork && !canCompose())) return;
    saving.current = true; setBusy(true); setNotice('');
    try {
      if (attempt.current?.candidate !== candidate || attempt.current.toWork !== toWork) {
        const target = start.target ?? { projectId: createId(), branchId: createId(), expected: 0 };
        attempt.current = { candidate, toWork, args: { candidate, target, id: createId(), at: new Date().toISOString(),
          create: !start.target, saveVersion: toWork } };
      }
      const { args } = attempt.current;
      const saved = await writer.run(requirePlusAccess(adoptCraft(args), () => canUse() && (!toWork || canCompose()) &&
        (candidate.generator !== 'on_device' || canUseAI())));
      if (!saved.ok) { setNotice(failureText(saved, '保存できませんでした。この案のまま再試行できます。')); return; }
      if (toWork) {
        const revision = writer.getSnapshot().atelierRevisions.find((entry) => entry.id === `${args.id}:version`);
        if (revision) onWork(args.target.projectId, revision);
        else setNotice('保存した版を開けませんでした。アトリエから確認できます。');
      } else onDraft(args.target.projectId);
    } finally { saving.current = false; setBusy(false); }
  }

  if (deckOpen && base && candidate) return <StudioIdeaDeck<CraftCandidate> original={base} cards={stack?.cards ?? []} initialId={stack?.activeId}
    recipeOptions={craftDrawOptions(base)} aim={craftRecipes.find(({ id }) => id === recipe)!.aim} excerpts={parts.map(({ quote }) => quote)}
    canDraw={canDraw} canUseAI={canUseAI} asAI={(idea) => ({ ...idea, recipe, parts, generator: 'on_device' })}
    originLabel="元の案" aiScope="今のカードの冒頭と、素材の一節を端末内で使います。" backLabel="案を引く画面から作業台へ戻る"
    onBack={() => setDeckOpen(false)} onDraw={keepCard} useLabel="この案を作業台へ" onUse={(id) => {
      setDraws((before) => ({ ...before, [recipe]: { cards: before[recipe]?.cards ?? [], activeId: id } }));
      setDetail(undefined); setNotice(''); setDeckOpen(false);
    }} />;

  if (slot !== undefined) return <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
    style={studioStyles.root} contentContainerStyle={studioStyles.content}>
    <StudioTitle title={picking ? '素材を選ぶ' : '使う一節'} subtitle={craftRoles[slot]}
      back={{ label: '作業台に戻る', onPress: () => { Keyboard.dismiss(); setSlot(undefined); } }} />
    {picking ? <>
      <PlusInput accessibilityLabel="作業台の素材を探す" placeholder="メモの題名・本文・カテゴリ" value={query}
        returnKeyType="search" onChangeText={(value) => { setQuery(value); setLimit(12); }} />
      {options.slice(0, limit).map((seed) => <StudioRow key={seed.id} label={`${toSeedSnippet(seed, 45)}を素材に置く`}
        icon="add-outline" title={toSeedSnippet(seed, 45)} detail={toSeedSnippet({ body: seed.body }, 58)} onPress={() => {
          const next = [...parts];
          const excerpt = defaultCraftExcerpt(seed);
          if (!excerpt) return;
          next[slot] = craftPart(seed, excerpt);
          update(next);
        }} />)}
      {options.length > limit && <StudioAction label="さらに素材を表示" onPress={() => setLimit(limit + 12)} />}
      {!options.length && <Text style={studioStyles.muted}>ほかに選べるメモがありません。別の言葉で探すか、メモを一枚書いてみてください。</Text>}
      {!source && parts[slot] && <StudioAction label="この素材を外す" onPress={() => update(parts.filter((_, i) => i !== slot))} />}
    </> : source && <>
      <Text style={studioStyles.subtitle}>{toSeedSnippet(source, 55)}</Text>
      {excerpts.slice(0, limit).map((item) => <Pressable key={`${item.start}-${item.end}`} accessibilityRole="button"
        {...buttonSelectionProps(item === parts[slot])} onPress={() => update(parts.map((part, i) => i === slot ? craftPart(source, item) : part))}
        style={[studioStyles.card, item === parts[slot] && styles.chosen]}><Text style={studioStyles.text}>{item.quote}</Text></Pressable>)}
      {excerpts.length > limit && <StudioAction label="さらに一節を表示" onPress={() => setLimit(limit + 12)} />}
      <View style={studioStyles.wrap}>
        {slot > 0 && <StudioAction label="素材を一つ前へ" icon="arrow-up" onPress={() => swapParts(slot, slot - 1)} />}
        {slot < parts.length - 1 && <StudioAction label="素材を一つ後ろへ" icon="arrow-down" onPress={() => swapParts(slot, slot + 1)} />}
        <StudioAction label="別のメモに入れ替える" onPress={() => { setLimit(12); setPicking(true); }} />
        <StudioAction label="この素材を外す" onPress={() => update(parts.filter((_, i) => i !== slot))} />
      </View>
    </>}
  </ScrollView>;

  return <View style={studioStyles.root}>
    <ScrollView style={studioStyles.root} contentContainerStyle={[studioStyles.content, styles.content, compact && styles.compactContent]}>
      <StudioTitle title="アイデアの作業台" compact={compact} back={{ label: '作業台を閉じる', onPress: onBack, disabled: busy }} />
      <View style={[styles.board, compact && styles.compactBoard]}>
        <View style={stacked ? styles.stack : styles.columns}>{craftRoles.map((role, i) => {
          const part = parts[i];
          const note = current[i];
          const disabled = busy || i > parts.length;
          const mark = craftMaterialMarks[i];
          const optional = i === 2 && !part && parts.length === 2 && !stacked;
          const title = note ? toSeedSnippet(note, 40) : part ? '選び直す' : undefined;
          return <React.Fragment key={role}>
            {i === 1 && parts.length >= 2 ? <View style={styles.joint}>
              <IconButton label="最初の2枚を入れ替える" icon={stacked ? 'swap-vertical-outline' : 'swap-horizontal-outline'}
                background="#fbf7e9" disabled={busy || stale} onPress={() => swapParts(0, 1)} />
            </View> : i > 0 && !stacked && !optional && <View style={styles.joint} aria-hidden><Ionicons name="add" size={13} color={studioColors.muted} /></View>}
            <Pressable accessibilityRole="button" disabled={disabled} accessibilityState={{ disabled }}
              accessibilityLabel={part ? `${role}の素材を編集` : `${role}にメモを置く`} accessibilityHint={note ? `${title}。${part.quote}` : title}
              style={({ pressed }) => [styles.slot, stacked && styles.stackedTile, compact && styles.compactSlot, { borderColor: mark.border },
                optional && [styles.extraSlot, compact && styles.compactExtraSlot], part && [styles.filledSlot, { backgroundColor: mark.fill }],
                (disabled || pressed) && studioStyles.quiet]} onPress={() => selectSlot(i)}>
              <View style={[styles.slotLabel, (optional || (compact && !part)) && styles.addSlotLabel]}>
                {(!compact || !part) && <Ionicons aria-hidden name={part ? mark.icon : 'add'} size={15} color={mark.ink} />}
                <Text style={[styles.smallLabel, { color: mark.ink }]}>{role}</Text>
              </View>
              {title && <View style={[styles.tileCopy, stacked && styles.stackedCopy]}>
                <Text numberOfLines={stacked ? undefined : 1} style={[styles.tileTitle, compact && styles.compactTitle, stacked && styles.leftAligned]}>{title}</Text>
                {note && <Text numberOfLines={2} style={styles.tileQuote}>{part.quote}</Text>}
              </View>}
            </Pressable>
          </React.Fragment>;
        })}</View>
        {parts.length < 2 && <Text style={styles.prompt}>メモを2枚置く</Text>}
      </View>
      {stale && <Text accessibilityLiveRegion="polite" style={studioStyles.error}>素材に更新があります。メモを選び直してください。</Text>}
      {!advanced && <Text style={studioStyles.muted}>案の保存にはPlusの利用権が必要です。</Text>}
      {base && candidate && <>
        <View style={styles.down} aria-hidden><Ionicons name="arrow-down" size={18} color={studioColors.green} /></View>
        <View testID="studio-craft-choices" style={stacked ? styles.stack : styles.choices}>
          {choices.map(({ id, label, idea }) => {
            const active = id === recipe;
            const mark = craftRecipeMarks[id];
            return <Pressable key={id} accessibilityRole="button" accessibilityLabel={`${label}。${idea.title}`} accessibilityHint={idea.summary}
              {...buttonSelectionProps(active, busy)} disabled={busy} onPress={() => {
                if (active) return;
                setRecipe(id); setDetail(undefined); setNotice('');
              }} style={({ pressed }) => [styles.recipe, stacked && styles.stackedTile, compact && styles.compactRecipe, active && styles.onRecipe, pressed && studioStyles.quiet]}>
              <StudioCraftMark icon={mark.icon} size={compact ? 29 : 35} fill={active ? '#d5e6d8' : '#f1eee3'} />
              <View style={[styles.tileCopy, stacked && styles.stackedCopy]}>
                <Text style={styles.smallLabel}>{mark.label}</Text>
                <Text style={[styles.tileTitle, compact && styles.compactTitle, stacked && styles.leftAligned]}>{idea.title}</Text>
              </View>
              {active && <Ionicons aria-hidden name="checkmark-circle" size={17} color={studioColors.green} style={styles.check} />}
            </Pressable>;
          })}
        </View>
        <View style={[studioStyles.card, styles.paper, compact && styles.compactPaper]}>
          {stack?.activeId &&
            <View style={studioStyles.row}>
              <StudioCraftMark icon={usesAI ? 'sparkles-outline' : 'dice-outline'} size={34} ink="#5e4672" fill="#eee4f1" />
              <Text accessibilityRole="header" style={[studioStyles.subtitle, studioStyles.grow]}>{candidate.title}</Text>
            </View>}
          {candidate.steps && <StudioCraftFlow steps={candidate.steps} extra={candidate.extra} stacked={stacked} compact={compact} />}
          {!!candidate.twist && <Text style={styles.twist}>{candidate.twist}</Text>}
          <View style={stacked ? styles.stack : styles.detailActions}>
            <View style={!stacked && studioStyles.grow}>
              <StudioAction label="案を読む" title={detail === 'body' ? shortActions ? '閉じる' : '本文を閉じる' : '案を読む'} icon={detail === 'body' ? 'chevron-up' : 'reader-outline'}
                expanded={detail === 'body'} onPress={() => setDetail(detail === 'body' ? undefined : 'body')} />
            </View>
            <View style={!stacked && studioStyles.grow}>
              <StudioAction label={usesAI ? 'AIに渡した一節' : '素材がどう活きたか'}
                title={detail === 'sources' ? shortActions ? '閉じる' : '素材を閉じる' : shortActions ? '素材' : usesAI ? 'AIに渡した一節' : '使った素材'}
                icon={detail === 'sources' ? 'chevron-up' : 'layers-outline'} expanded={detail === 'sources'}
                onPress={() => setDetail(detail === 'sources' ? undefined : 'sources')} />
            </View>
            {advanced && <View style={!stacked && studioStyles.grow}>
              <StudioAction label="別案を引く" title={shortActions ? '別案' : undefined} icon="dice-outline" disabled={busy}
                onPress={() => setDeckOpen(true)} />
            </View>}
          </View>
          {detail === 'body' && <Text selectable style={studioStyles.text} testID="studio-craft-body">{candidate.body}</Text>}
          {detail === 'sources' && <StudioCraftEvidence ingredients={parts.map(({ title, quote }, i) => ({ title, quote, use: candidate.uses?.[i] }))} />}
        </View>
      </>}
    </ScrollView>
    {(candidate || notice) && <View style={styles.footer}>
      <View style={styles.footerContent}>
        {!!notice && <Text accessibilityLiveRegion="polite" style={studioStyles.error}>{notice}</Text>}
        {candidate && <View testID="studio-craft-actions" style={stacked ? styles.stack : styles.detailActions}>
          {canSaveWork && <View style={!stacked && styles.mainAction}>
            <StudioAction label="この案を作品の紙面へ" title="作品の紙面へ" icon="albums-outline" primary disabled={busy || !advanced} onPress={() => void adopt(true)} />
          </View>}
          <View style={!stacked && studioStyles.grow}>
            <StudioAction label={start.target ? 'この案を下書きに加える' : '下書きで書き直す'} title={start.target ? '下書きに加える' : '下書きへ'} icon="create-outline"
              primary={!canSaveWork} disabled={busy || !advanced} onPress={() => void adopt(false)} />
          </View>
        </View>}
      </View>
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  content: { gap: 9 },
  compactContent: { gap: 6 },
  stack: { gap: 7 },
  board: { backgroundColor: '#efebdf', borderColor: '#e0d8c6', borderWidth: 1, borderRadius: 16, padding: 9, gap: 6 },
  compactBoard: { padding: 6 },
  columns: { flexDirection: 'row', gap: 2 },
  joint: { justifyContent: 'center', alignItems: 'center' },
  slot: { flex: 1, minWidth: 0, minHeight: 90, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed',
    backgroundColor: '#faf8f0', padding: 6, gap: 5, justifyContent: 'center' },
  filledSlot: { borderStyle: 'solid', borderBottomWidth: 3 },
  compactSlot: { minHeight: 78, padding: 4 },
  extraSlot: { flexBasis: 68, flexGrow: 0, flexShrink: 0, marginLeft: 4 },
  compactExtraSlot: { flexBasis: 60, marginLeft: 3 },
  slotLabel: { flexDirection: 'row', gap: 3, alignItems: 'center', justifyContent: 'center' },
  addSlotLabel: { flexDirection: 'column' },
  tileCopy: { minWidth: 0, alignItems: 'center', gap: 2 },
  tileQuote: { fontSize: 11, lineHeight: 15, color: studioColors.muted },
  stackedCopy: { flex: 1, alignItems: 'flex-start' },
  stackedTile: { flex: 0, minHeight: 54, flexDirection: 'row', justifyContent: 'flex-start', padding: 8, paddingRight: 26, gap: 9 },
  smallLabel: { fontSize: 12, lineHeight: 17, fontWeight: '700', color: studioColors.green },
  tileTitle: { fontSize: 14, lineHeight: 19, textAlign: 'center', color: studioColors.text, fontWeight: '600', flexShrink: 1 },
  compactTitle: { fontSize: 13, lineHeight: 18 },
  leftAligned: { textAlign: 'left' },
  prompt: { alignSelf: 'center', fontSize: 13, lineHeight: 18, color: studioColors.muted },
  down: { alignItems: 'center' },
  choices: { flexDirection: 'row', gap: 7 },
  recipe: { flex: 1, minWidth: 0, position: 'relative', borderRadius: 13, borderWidth: 1, borderColor: studioColors.rule,
    backgroundColor: studioColors.surface, alignItems: 'center', paddingHorizontal: 5, paddingVertical: 8, gap: 4, minHeight: 104 },
  compactRecipe: { minHeight: 88, paddingVertical: 6, gap: 3 },
  onRecipe: { backgroundColor: '#e7f0e6', borderColor: '#467560' },
  check: { position: 'absolute', top: 5, right: 5 },
  paper: { backgroundColor: '#fffcf3', paddingVertical: 12, gap: 10 },
  compactPaper: { padding: 10, gap: 7 },
  twist: { color: '#5e4672', fontSize: 13, lineHeight: 19, fontWeight: '700', textAlign: 'center' },
  detailActions: { flexDirection: 'row', gap: 7 },
  footer: { backgroundColor: '#fdfbf3', borderTopWidth: 1, borderColor: studioColors.rule },
  footerContent: { width: '100%', maxWidth: 840, alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 8, gap: 6 },
  mainAction: { flex: 1.35, minWidth: 0 },
  chosen: { backgroundColor: studioColors.soft, borderColor: studioColors.green },
});
