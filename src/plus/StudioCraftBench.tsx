import { Ionicons } from '@expo/vector-icons';
import * as React from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import type { GardenV3Writer } from '../data/gardenV3Writer';
import { adoptCraft, type DraftTarget } from '../domain/plus/atelier';
import type { AtelierRevision } from '../domain/plus/contracts';
import { composeCraft, craftExcerpts, craftPart, craftRecipes, craftRoles, defaultCraftExcerpt, type CraftCandidate, type CraftPart, type CraftRecipe } from '../domain/plus/craft';
import { requirePlusAccess } from '../domain/plus/entitlements';
import { indexMap } from '../domain/plus/map';
import { textDigest } from '../domain/plus/sources';
import { createId } from '../utils/ids';
import { normalizeSearchText, searchableText, toSeedSnippet } from '../utils/seedText';
import { PlusInput, buttonSelectionProps } from './PlusUI';
import { StudioCraftEvidence } from './StudioCraftSources';
import { craftMaterialMarks, craftRecipeMarks, StudioCraftFlow, StudioCraftMark } from './StudioCraftVisuals';
import { generateLocalCraft, localCraftAvailability } from './studioLanguage';
import { StudioAction, StudioRow, StudioSegments, StudioTitle, studioColors, studioStyles } from './StudioUI';

export type CraftStart = { seedIds: string[]; quotes?: string[]; target?: DraftTarget };
type Props = {
  start: CraftStart; writer: GardenV3Writer; advanced: boolean; canUse: () => boolean; canUseAI: () => boolean; canCompose: () => boolean;
  onBack: () => void; onDraft: (id: string) => void; onWork: (id: string, revision: AtelierRevision) => void;
};

export function StudioCraftBench({ start, writer, advanced, canUse, canUseAI, canCompose, onBack, onDraft, onWork }: Props) {
  const { width, fontScale } = useWindowDimensions();
  const stacked = width < 310 || fontScale > 1.35;
  const compact = !stacked && width < 360;
  const store = React.useSyncExternalStore(writer.subscribe, writer.getSnapshot);
  const index = React.useMemo(() => indexMap(store.seeds, store.connections), [store.seeds, store.connections]);
  const [parts, setParts] = React.useState<CraftPart[]>(() => [...new Set(start.seedIds)].slice(0, 3).flatMap((id, i) => {
    const seed = index.byId.get(id);
    const quote = start.quotes?.[i];
    const offset = seed && quote ? seed.body.indexOf(quote) : -1;
    const excerpt = quote && offset >= 0 ? { quote, start: offset, end: offset + quote.length } : seed && defaultCraftExcerpt(seed);
    return seed && excerpt ? [craftPart(seed, excerpt)] : [];
  }));
  const [recipe, setRecipe] = React.useState<CraftRecipe>('experience');
  const [slot, setSlot] = React.useState<number>();
  const [picking, setPicking] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [limit, setLimit] = React.useState(12);
  const [aiReady, setAiReady] = React.useState(false);
  const [ai, setAi] = React.useState<{ base: CraftCandidate; result: CraftCandidate }>();
  const [showAI, setShowAI] = React.useState(false);
  const [detail, setDetail] = React.useState<'body' | 'sources'>();
  const [thinking, setThinking] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [notice, setNotice] = React.useState('');
  const run = React.useRef(0);
  const saving = React.useRef(false);
  const attempt = React.useRef<{ candidate: CraftCandidate; toWork: boolean; args: Parameters<typeof adoptCraft>[0] }>(undefined);
  React.useEffect(() => {
    let mounted = true;
    if (canUseAI()) void localCraftAvailability().then((ok) => { if (mounted) setAiReady(ok); });
    return () => { mounted = false; run.current++; };
  }, [canUseAI]);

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
  const alternative = ai?.base === base ? ai?.result : undefined;
  const candidate = showAI && alternative ? alternative : base;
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

  function cancelGeneration() { run.current++; setThinking(false); }
  function update(next: CraftPart[]) {
    cancelGeneration(); setAi(undefined); setShowAI(false); setDetail(undefined); setNotice(''); setParts(next); setSlot(undefined); Keyboard.dismiss();
  }
  function selectSlot(i: number) {
    setSlot(i); setPicking(!current[i]); setQuery(''); setLimit(12); setNotice('');
  }
  async function generate() {
    if (!base || !canUse() || !canUseAI() || !aiReady) return;
    const generation = ++run.current;
    setThinking(true); setNotice('');
    try {
      const aim = craftRecipes.find((entry) => entry.id === recipe)!.aim;
      const result = await generateLocalCraft(aim, base.parts.map((part) => part.quote));
      if (run.current !== generation || !canUse() || !canUseAI()) return;
      if (result) {
        setAi({ base, result: { ...result, recipe: base.recipe, parts: base.parts, generator: 'on_device' } });
        setShowAI(true); setDetail('body');
      }
      else setNotice('AIの案を作れませんでした。レシピの案を使うか、もう一度試せます。');
    } catch {
      if (run.current === generation) setNotice('AIの案を作れませんでした。レシピの案は下に残っています。');
    } finally { if (run.current === generation) setThinking(false); }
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
      const saved = await writer.run(requirePlusAccess(adoptCraft(args), () => canUse() && (!toWork || canCompose())));
      if (!saved.ok) { setNotice(saved.detail ?? '保存できませんでした。この案のまま再試行できます。'); return; }
      if (toWork) {
        const revision = writer.getSnapshot().atelierRevisions.find((entry) => entry.id === `${args.id}:version`);
        if (revision) onWork(args.target.projectId, revision);
        else setNotice('保存した版を開けませんでした。アトリエから確認できます。');
      } else onDraft(args.target.projectId);
    } finally { saving.current = false; setBusy(false); }
  }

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
        {slot > 0 && <StudioAction label="きっかけの位置に移す" icon="swap-horizontal" onPress={() => update([parts[slot], ...parts.filter((_, i) => i !== slot)])} />}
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
          const title = note ? toSeedSnippet(note, 40) : part ? '選び直す' : undefined;
          return <React.Fragment key={role}>
            {i > 0 && !stacked && <View style={styles.plus} aria-hidden><Ionicons name="add" size={13} color={studioColors.muted} /></View>}
            <Pressable accessibilityRole="button" disabled={disabled} accessibilityState={{ disabled }}
              accessibilityLabel={part ? `${role}の素材を編集` : `${role}にメモを置く`} accessibilityHint={title}
              style={({ pressed }) => [styles.slot, stacked && styles.stackedTile, compact && styles.compactSlot, { borderColor: mark.border },
                part && { backgroundColor: mark.fill, borderStyle: 'solid' }, (disabled || pressed) && studioStyles.quiet]} onPress={() => selectSlot(i)}>
              <StudioCraftMark {...mark} icon={part ? mark.icon : 'add'} size={compact ? 28 : 34} />
              <View style={[styles.tileCopy, stacked && styles.stackedCopy]}>
                <Text style={[styles.smallLabel, { color: mark.ink }]}>{role}</Text>
                {title && <Text numberOfLines={stacked ? undefined : 2}
                  style={[styles.tileTitle, compact && styles.compactTitle, stacked && styles.leftAligned]}>{title}</Text>}
              </View>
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
                cancelGeneration(); setRecipe(id); setShowAI(false); setDetail(undefined); setNotice('');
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
        {alternative && <StudioSegments label="案の種類" items={[{ id: 'recipe', label: 'レシピの案' }, { id: 'model', label: 'AIの別案' }]}
          value={showAI ? 'model' : 'recipe'} onChange={(next) => {
            if (busy) return;
            setShowAI(next === 'model'); setDetail(next === 'model' ? 'body' : undefined);
          }} />}
        <View style={[studioStyles.card, styles.paper, compact && styles.compactPaper]}>
          {candidate.steps ? <StudioCraftFlow steps={candidate.steps} extra={candidate.extra} stacked={stacked} compact={compact} /> :
            <View style={studioStyles.row}>
              <StudioCraftMark icon="sparkles-outline" size={34} />
              <Text accessibilityRole="header" style={[studioStyles.subtitle, studioStyles.grow]}>{candidate.title}</Text>
            </View>}
          <View style={stacked ? styles.stack : styles.detailActions}>
            <View style={!stacked && studioStyles.grow}>
              <StudioAction label="案を読む" title={detail === 'body' ? '本文を閉じる' : '案を読む'} icon={detail === 'body' ? 'chevron-up' : 'reader-outline'}
                expanded={detail === 'body'} onPress={() => setDetail(detail === 'body' ? undefined : 'body')} />
            </View>
            <View style={!stacked && studioStyles.grow}>
              <StudioAction label={candidate.generator === 'recipe' ? '素材がどう活きたか' : 'AIに渡した一節'}
                title={detail === 'sources' ? '素材を閉じる' : candidate.generator === 'recipe' ? '使った素材' : 'AIに渡した一節'}
                icon={detail === 'sources' ? 'chevron-up' : 'layers-outline'} expanded={detail === 'sources'}
                onPress={() => setDetail(detail === 'sources' ? undefined : 'sources')} />
            </View>
          </View>
          {detail === 'body' && <Text selectable style={studioStyles.text} testID="studio-craft-body">{candidate.body}</Text>}
          {detail === 'sources' && <StudioCraftEvidence ingredients={parts.map(({ title, quote }, i) => ({ title, quote, use: candidate.uses?.[i] }))} />}
        </View>
        {aiReady && canUseAI() && advanced && (thinking ? <StudioAction label="AIの案を待つのをやめる" onPress={cancelGeneration} /> :
          <StudioAction label="端末内AIで別案をつくる" title="端末内AIで別案" icon="sparkles-outline" disabled={busy} onPress={() => void generate()} />)}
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
  board: { backgroundColor: '#edeee4', borderColor: '#d8ddcf', borderWidth: 1, borderRadius: 16, padding: 9, gap: 6 },
  compactBoard: { padding: 6 },
  columns: { flexDirection: 'row', gap: 2 },
  plus: { justifyContent: 'center' },
  slot: { flex: 1, minWidth: 0, minHeight: 90, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed',
    backgroundColor: '#faf8f0', padding: 5, gap: 3, alignItems: 'center', justifyContent: 'center' },
  compactSlot: { minHeight: 78, padding: 4 },
  tileCopy: { minWidth: 0, alignItems: 'center', gap: 2 },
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
  detailActions: { flexDirection: 'row', gap: 7 },
  footer: { backgroundColor: '#fdfbf3', borderTopWidth: 1, borderColor: studioColors.rule },
  footerContent: { width: '100%', maxWidth: 840, alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 8, gap: 6 },
  mainAction: { flex: 1.35, minWidth: 0 },
  chosen: { backgroundColor: studioColors.soft, borderColor: studioColors.green },
});
