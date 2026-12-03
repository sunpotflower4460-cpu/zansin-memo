import { connectionId, normalizePair } from '../../data/gardenModel';
import { withCoreCommand, type PlusCommand } from '../../data/gardenV3Writer';
import { normalizeSearchText, toSeedSnippet } from '../../utils/seedText';
import { connectSeeds } from '../gardenCommands';
import type { Seed } from '../types';
import type { GardenStoreV3 } from './contracts';
import { defaultCraftExcerpt, type CraftExcerpt } from './craft';
import type { MapIndex } from './map';

const themes: ReadonlyArray<readonly [string, RegExp]> = [
  ['外を歩くこと', /散歩|街歩き|帰り道|歩道|遊歩道|通り道|歩きながら|walk|stroll/iu],
  ['思い出を残すこと', /日記|思い出|思い出せ|記録|書き留め|振り返|ログ|アーカイブ|残[すし]|journal|record|memories/iu],
  ['写真や映像', /写真|カメラ|撮[るりっ影]|アルバム|フィルム|撮像|photo|camera|video/iu],
  ['音の記録', /音色|録音|音声|足音|耳を|ひびき|聞[くいこ]|audio|listen|sound/iu],
  ['光と色', /光|影|色合い|晴れ|曇り|青空|夕日|夕焼け|shade|light|sunset|color/iu],
  ['短い時間で続けること', /手軽|続か|続け|習慣|日課|毎[日週朝晩]|一言|短[いく]|分だけ|routine|habit|daily/iu],
  ['入口や最初の一歩', /入口|始め[方る]|最初の|参加|手順|迷わ|わかりやす|チュートリアル|onboard|first step/iu],
  ['植物を育てること', /水やり|鉢植え|観葉|苗|園芸|植物|庭木|発芽|plant|garden/iu],
  ['食事を作ること', /食事|お弁当|料理|献立|レシピ|台所|食材|調理|recipe|cook|meal/iu],
  ['集中できる環境', /集中|通知|気が散|静けさ|雑音|作業環境|focus|interrupt|distract/iu],
  ['学んだことの定着', /勉強|読書|学習|復習|覚え|思い出す練習|learn|study|recall/iu],
  ['見せ方を考えること', /デザイン|見出し|配色|余白|印刷|レイアウト|組版|layout|design|publish/iu],
  ['誰かと分け合うこと', /便り|おすそ分け|手紙|贈[るり]|届け|ひとに見せ|共有|letter|gift|share/iu],
  ['試して確かめること', /試作|実験|検証|試[すし]|確かめ|プロトタイプ|experiment|prototype|try/iu],
];
const intention = /続かない|[どド]うすれば|どうやって|したい|[てで]みたい|できるかな|困[るっ]|難し|悩[むん]|難点|課題|？|\?|wish|struggl|how to|hard to/iu;
const example = /[てで]み[たる]|気づい|続けてい|している|できた|よかった|しやす|毎[週朝日]|ずつ|たら|tried|found|worked|every/iu;
const photoPractice = /撮り続けて(?:いる|きた)|撮り続けた|撮っている|撮ってみた|写真を選ん(?:だ|でいる)/u;
const linkWords = new Set(['こと', 'もの', 'メモ', '感じ', '今日', '自分', 'テスト', 'the', 'and', 'with', 'this', 'that']);

const segmenter = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter('ja', { granularity: 'word' }) : undefined;
const graphemes = segmenter ? new Intl.Segmenter('ja', { granularity: 'grapheme' }) : undefined;

function words(text: string, expected?: ReadonlySet<string>): Set<string> {
  const found = new Set<string>();
  if (expected?.size === 0) return found;
  const keep = (token: string) => expected ? expected.has(token)
    : /[a-z]{3,}|[\p{Script=Han}\p{Script=Katakana}ー]{2,}/u.test(token) && !linkWords.has(token);
  if (segmenter) {
    for (const { segment, isWordLike } of segmenter.segment(text)) {
      if (!isWordLike || !keep(segment)) continue;
      found.add(segment);
      if (found.size === expected?.size) break;
    }
  } else {
    for (const token of text.match(/[a-z][a-z0-9-]+|[\p{Script=Han}\p{Script=Katakana}ー]{2,}/gu) ?? []) {
      if (keep(token)) found.add(token);
    }
  }
  return found;
}

function noteText(seed: Seed): string {
  return [seed.title, seed.body].filter(Boolean).join('。').slice(0, 1300);
}

function bodyKey(seed: Seed) {
  const body = normalizeSearchText(seed.body.trim());
  const title = normalizeSearchText(seed.title?.trim() ?? '');
  // A numbered note can repeat its own title before an otherwise identical paragraph.
  return title && /\d+$/.test(title) && body.startsWith(title)
    ? JSON.stringify([title.replace(/\d+$/, ''), body.slice(title.length)]) : body;
}

type Features = ReturnType<typeof computeFeatures>;
// メモは更新のたびに新しいオブジェクトになるので、同じオブジェクトの解析は使い回せる。
const featureCache = new WeakMap<Seed, Features>();

function features(seed: Seed): Features {
  const cached = featureCache.get(seed);
  if (cached) return cached;
  const computed = computeFeatures(seed);
  featureCache.set(seed, computed);
  return computed;
}

function computeFeatures(seed: Seed) {
  const text = noteText(seed);
  const normalized = normalizeSearchText(text);
  return {
    seed, text, normalized, topics: themes.filter(([, pattern]) => pattern.test(normalized)).map(([label]) => label),
    intent: intention.test(text), example: example.test(text),
  };
}

type Range = { start: number; end: number };
type Cue = string | RegExp;
export type InsightExcerpt = CraftExcerpt & { mark?: Range; clippedStart?: boolean; clippedEnd?: boolean };
export type Suggestion = {
  from: Seed; to: Seed; kind: '目的と手がかり' | '共通のテーマ' | '意味が近い記録' | '共通のつなぎ役';
  clue: string; reason: string; evidence: [InsightExcerpt, InsightExcerpt]; goal?: 0 | 1; bridge?: Seed;
};

export function shortlistInsights(index: MapIndex, store: Pick<GardenStoreV3, 'permissions' | 'connections' | 'proposalSuppressions'>, centerId: string) {
  const blockedIds = new Set(store.permissions.filter((item) => item.discovery === 'exclude').map(({ seedId }) => seedId));
  const blockedPairs = new Set([...store.connections.map(({ id }) => id), ...store.proposalSuppressions.map(({ pair }) => JSON.stringify(pair))]);
  const source = index.byId.get(centerId);
  if (!source || blockedIds.has(centerId)) return undefined;
  const from = features(source);
  const bridges = new Map<string, Seed>();
  const neighbors = [...index.adjacent.get(source.id) ?? []].filter((id) => !blockedIds.has(id));
  neighbors.sort((a, b) => (index.adjacent.get(a)?.size ?? 0) - (index.adjacent.get(b)?.size ?? 0));
  for (const via of neighbors) {
    const peers = index.adjacent.get(via)!;
    // A large hub by itself is a poor reason to suggest every leaf to every other leaf.
    if (peers.size > 12) continue;
    for (const id of peers) if (!bridges.has(id)) bridges.set(id, index.byId.get(via)!);
  }
  const pool = index.live.filter((seed) => seed.id !== source.id && !blockedIds.has(seed.id) &&
    !blockedPairs.has(connectionId(source.id, seed.id)) && seed.body.trim().length >= 4).map(features);
  const sourceWords = words(from.normalized);
  const terms = [...sourceWords];
  const frequency = new Map<string, number>();
  const matches = pool.map((to) => {
    // A substring is only a prefilter. The same tokenizer still verifies word boundaries.
    const expected = terms.length <= 24 ? new Set(terms.filter((term) => to.normalized.includes(term))) : sourceWords;
    const vocabulary = words(to.normalized, expected);
    const common = terms.filter((term) => vocabulary.has(term));
    for (const term of common) frequency.set(term, (frequency.get(term) ?? 0) + 1);
    return { to, common };
  });
  const scored = matches.map(({ to, common }) => {
    common.sort((a, b) => frequency.get(a)! - frequency.get(b)! || b.length - a.length);
    const topics = from.topics.filter((topic) => to.topics.includes(topic));
    const direction = (from.intent && to.example) || (to.intent && from.example);
    const termScore = common.slice(0, 3).reduce((score, term) => score + 1.1 / Math.sqrt(frequency.get(term)!), 0);
    const score = topics.length * 0.72 + termScore + (direction && topics.length ? 0.85 : 0);
    const bridge = bridges.get(to.seed.id);
    return { to, common, topics, direction, bridge, score: score + (bridge ? 1.1 : 0) };
  }).sort((a, b) => b.score - a.score || b.to.seed.createdAt.localeCompare(a.to.seed.createdAt) || a.to.seed.id.localeCompare(b.to.seed.id));
  // Reserve the limited model slots for distinct texts, including recent notes without shared words.
  const seenBodies = new Set([bodyKey(source)]);
  const ranked = scored.filter(({ to }) => {
    const key = bodyKey(to.seed);
    if (seenBodies.has(key)) return false;
    seenBodies.add(key);
    return true;
  });
  const preferred = ranked.slice(0, 16);
  const preferredIds = new Set(preferred.map(({ to }) => to.seed.id));
  const remaining = ranked.filter(({ to }) => !preferredIds.has(to.seed.id))
    .sort((a, b) => b.to.seed.createdAt.localeCompare(a.to.seed.createdAt) || a.to.seed.id.localeCompare(b.to.seed.id));
  return { from, ranked: [...preferred, ...remaining.slice(0, 8)] };
}

type Shortlist = NonNullable<ReturnType<typeof shortlistInsights>>;

function findMark(text: string, normalized: string, cue: Cue): Range | undefined {
  const hit = typeof cue === 'string' ? cue : cue.exec(normalized)?.[0];
  const start = hit ? normalized.indexOf(hit) : -1;
  if (start < 0 || !hit) return;
  const end = start + hit.length;
  if (text.length === normalized.length && normalizeSearchText(text.slice(start, end)) === hit) return { start, end };

  // NFKC can expand a ligature or merge a half-width kana with its dakuten. Translate back to raw offsets.
  const pieces = graphemes ? [...graphemes.segment(text)].map(({ segment, index }) => ({ segment, index })) :
    [...text.matchAll(/\P{M}[\p{M}\uFF9E\uFF9F]*|\p{M}+/gu)].map((match) => ({ segment: match[0], index: match.index }));
  let offset = 0;
  let rawStart: number | undefined;
  for (const { segment, index } of pieces) {
    offset += normalizeSearchText(segment).length;
    if (offset > start && rawStart === undefined) rawStart = index;
    if (rawStart !== undefined && offset >= end) {
      const rawEnd = index + segment.length;
      return normalizeSearchText(text.slice(rawStart, rawEnd)).includes(hit) ? { start: rawStart, end: rawEnd } : undefined;
    }
  }
}

function excerptFor(seed: Seed, cues: readonly Cue[] = [], applies?: (sentence: string) => boolean): InsightExcerpt {
  let best: { sentence: string; start: number; mark: Range; score: number } | undefined;
  if (cues.length) for (const match of seed.body.matchAll(/[^。！？!?\r\n]+[。！？!?]*/gu)) {
    const sentence = match[0].trim();
    const normalized = normalizeSearchText(sentence);
    if (applies && !applies(normalized)) continue;
    for (const [score, cue] of cues.entries()) {
      const mark = findMark(sentence, normalized, cue);
      if (mark && (!best || score < best.score)) best = { sentence, start: match.index + match[0].indexOf(sentence), mark, score };
      if (mark) break;
    }
    if (best?.score === 0) break;
  }
  const fallback = best ? undefined : defaultCraftExcerpt(seed);
  const sentence = best?.sentence ?? fallback?.quote ?? '';
  const origin = best?.start ?? fallback?.start ?? 0;
  const chars = Array.from(sentence);
  const mark = best?.mark;
  const markedLength = mark ? Array.from(sentence.slice(mark.start, mark.end)).length : 0;
  const maxLength = 60;
  const prefix = mark ? Array.from(sentence.slice(0, mark.start)).length : 0;
  const offset = chars.length > maxLength ? Math.max(0, prefix - Math.min(20, Math.max(0, maxLength - markedLength))) : 0;
  const rawOffset = chars.slice(0, offset).join('').length;
  const quote = chars.slice(offset, offset + maxLength).join('');
  return { start: origin + rawOffset, end: origin + rawOffset + quote.length, quote,
    mark: mark && mark.start >= rawOffset && mark.end <= rawOffset + quote.length ? { start: mark.start - rawOffset, end: mark.end - rawOffset } : undefined,
    clippedStart: offset > 0, clippedEnd: offset + maxLength < chars.length };
}

const topicCue = (label: string) => themes.find(([topic]) => topic === label)?.[1];

function practicalClue(goal: ReturnType<typeof features>, exampleNote: ReturnType<typeof features>, shared?: string) {
  const recordCue = topicCue('思い出を残すこと')!;
  const wantsRecord = goal.topics.includes('思い出を残すこと');
  const practice = wantsRecord && exampleNote.topics.includes('写真や映像') && photoPractice.test(exampleNote.seed.body)
    ? { label: '写真を一枚選んで書く', reason: 'すでに撮っている写真を一枚選ぶと、記録を一言書き始めるきっかけにできそうです。',
      cue: /写真|カメラ|撮影/u, role: photoPractice }
    : wantsRecord && /(?:一言|一行)[^。！？\n]{0,18}書|書[^。！？\n]{0,18}(?:一言|一行)/u.test(exampleNote.seed.body)
      ? { label: '一言だけ書く', reason: '書く量を一言にすると、日記や記録が続けやすくなるか試せそうです。', cue: /一言|一行/u, role: /書/u }
      : undefined;
  const cue = shared && topicCue(shared);
  if (!practice && !cue) return;
  const goalExcerpt = excerptFor(goal.seed, practice ? [/手軽|一言|一行/u, recordCue] : [cue!],
    (sentence) => intention.test(sentence) && (!practice || recordCue.test(sentence)));
  const exampleExcerpt = excerptFor(exampleNote.seed, [practice?.cue ?? cue!], (sentence) => (practice?.role ?? example).test(sentence));
  if (!goalExcerpt.mark || !exampleExcerpt.mark) return;
  return { clue: practice?.label ?? shared!, reason: practice?.reason ?? '同じ話題について、試したことを手がかりにできそうです。',
    goal: goalExcerpt, example: exampleExcerpt };
}

function describeMatch(from: ReturnType<typeof features>, to: ReturnType<typeof features>, common: string[], topics: string[], bridge?: Seed): Suggestion | undefined {
  const notes = { from: from.seed, to: to.seed };
  const inBothBodies = (cue: Cue) => [from.seed, to.seed].every(({ body }) => {
    const text = normalizeSearchText(body);
    return typeof cue === 'string' ? text.includes(cue) : cue.test(text);
  });
  const sharedTopic = topics.find((topic) => topic !== '短い時間で続けること' && inBothBodies(topicCue(topic)!));
  for (const side of [0, 1] as const) {
    const [goal, method] = side === 0 ? [from, to] : [to, from];
    if (!goal.intent || !(method.example || photoPractice.test(method.seed.body))) continue;
    const practical = practicalClue(goal, method, sharedTopic);
    if (practical) return { ...notes, kind: '目的と手がかり', goal: side, clue: practical.clue, reason: practical.reason,
      evidence: side === 0 ? [practical.goal, practical.example] : [practical.example, practical.goal] };
  }
  const bodyWord = common.find(inBothBodies);
  const topic = sharedTopic ?? topics.find((label) => inBothBodies(topicCue(label)!));
  const word = bodyWord ?? (!topic ? common[0] : undefined);
  if (word || topic || topics.length) {
    const label = topic ?? topics[0];
    const cue = word ?? topicCue(label)!;
    return { ...notes, kind: '共通のテーマ', clue: word ? `「${word}」` : label,
      reason: word ? bodyWord ? '両方の本文に出てくる言葉です。' : '題名や本文に共通する言葉です。' :
        topic ? '両方の本文に、この話題に関わる言葉があります。' : '題名や本文に共通する話題です。',
      evidence: [excerptFor(from.seed, [cue]), excerptFor(to.seed, [cue])] };
  }
  if (bridge) {
    const clue = toSeedSnippet(bridge, 45);
    return { ...notes, kind: '共通のつなぎ役', clue, bridge, reason: `どちらも「${clue}」につながっています。`,
      evidence: [excerptFor(from.seed), excerptFor(to.seed)] };
  }
  return undefined;
}

export function rankInsights({ from, ranked }: Shortlist, similarities: readonly number[] = []): Suggestion[] {
  const scores = similarities.filter((score) => Number.isFinite(score) && score >= 0).sort((a, b) => a - b);
  const semanticCutoff = scores.length <= 3 ? 0.72 : Math.max(0.68, scores[Math.floor(scores.length / 2)] + 0.055);
  const rankedMatches = ranked.map((candidate, index) => {
    const similarity = Number.isFinite(similarities[index]) ? similarities[index] : -1;
    const semantic = similarity >= semanticCutoff;
    const relevant = candidate.score >= 1.05 || semantic;
    return { ...candidate, similarity, semantic, relevant, score: candidate.score + Math.max(0, similarity - 0.56) * 8 };
  }).filter(({ relevant }) => relevant).sort((a, b) => b.score - a.score || b.similarity - a.similarity);

  const results: Suggestion[] = [];
  const usedBridges = new Set<string>();
  for (const { to, common, topics, bridge, semantic } of rankedMatches) {
    const proposal = describeMatch(from, to, common, topics, bridge);
    if (proposal?.bridge) {
      if (usedBridges.has(proposal.bridge.id)) continue;
      usedBridges.add(proposal.bridge.id);
    }
    if (proposal) results.push(proposal);
    else if (semantic) results.push({ from: from.seed, to: to.seed, kind: '意味が近い記録', clue: '文章の意味が近い',
      reason: '端末内の言語モデルでメモの文章を照合しました。カードには、それぞれの原文の一節を表示しています。',
      evidence: [excerptFor(from.seed), excerptFor(to.seed)] });
    if (results.length === 5) break;
  }
  return results;
}

export function insightMaterials(suggestion: Suggestion) {
  const entries = [
    { seed: suggestion.from, excerpt: suggestion.evidence[0], origin: true },
    { seed: suggestion.to, excerpt: suggestion.evidence[1], origin: false },
  ];
  return suggestion.goal === 1 ? entries.reverse() : entries;
}

export function isInsightCurrent(suggestion: Suggestion, store: Pick<GardenStoreV3, 'seeds' | 'connections' | 'permissions'>) {
  const { from, to, bridge } = suggestion;
  const sources = bridge ? [from, to, bridge] : [from, to];
  return sources.every((before) => store.seeds.some((seed) => seed.id === before.id && !seed.deletedAt &&
    seed.updatedAt === before.updatedAt && seed.body === before.body && seed.title === before.title)) &&
    (!bridge || [from, to].every(({ id }) => store.connections.some((edge) => edge.id === connectionId(id, bridge.id)))) &&
    !store.permissions.some(({ seedId, discovery }) => discovery === 'exclude' && sources.some((seed) => seed.id === seedId));
}

export function settleInsight(suggestion: Suggestion, action: 'connect' | 'dismiss', id: string, at: string, note?: string): PlusCommand {
  const { from, to } = suggestion;
  const pair = normalizePair(from.id, to.id);
  const edgeId = connectionId(...pair);
  const connect = withCoreCommand(connectSeeds({ commandId: id, a: from.id, b: to.id, now: at, note }));
  return { id, apply: (store) => {
    if (!isInsightCurrent(suggestion, store)) {
      return { rejected: 'メモが変わりました。候補を探し直してください。' };
    }
    if (store.connections.some((edge) => edge.id === edgeId) || store.proposalSuppressions.some((entry) => connectionId(...entry.pair) === edgeId)) return store;
    return action === 'connect' ? connect.apply(store)
      : { ...store, proposalSuppressions: [...store.proposalSuppressions, { pair, reason: 'dismissed', createdAt: at }] };
  } };
}
