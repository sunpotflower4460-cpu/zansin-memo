import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSeed } from '../domain/gardenCommands';
import { insightMaterials, rankInsights, settleInsight, shortlistInsights } from '../domain/plus/insights';
import { indexMap } from '../domain/plus/map';
import { adjacentMonth, monthDays, recordDays, saveReflection, saveStudioArrangement, saveStudioConstellationName, saveStudioPreferences } from '../domain/plus/studio';
import { canPlaceStudioNode, constellationFigure, constellationGroups, placeStudioNodes, radialBranch, radialForks, radialGraph,
  radialNeighbors, radialOverviewGraph, studioMapLabel } from '../domain/plus/studioGraph';
import { buildPlusTextExport } from '../utils/plusExport';
import { connectionId, makeConnection } from './gardenModel';
import { emptyStoreV3, parseStoreV3, serializeStoreV3 } from './gardenV3Model';
import { buildStudioExample } from './plusExample';
import { buildPlusMapExample } from './plusMapExample';

const today = '2026-11-28T03:00:00.000Z';

test('hand placement preserves connections and falls back to reachable cards in a smaller view', () => {
  const { seeds, connections } = buildStudioExample(new Date(today));
  const index = indexMap(seeds, connections);
  const frame = { width: 350, height: 440 };
  const automatic = radialGraph(index, seeds[0], frame, [], false);
  const note = automatic.nodes.find(({ seed }) => seed.id === seeds[1].id)!;
  assert.equal(canPlaceStudioNode(automatic, note, automatic.nodes[0]), false);
  const placements = [{ seedId: note.seed.id, x: 0.11, y: -0.09 }];
  const placed = placeStudioNodes(automatic, frame, placements);
  assert.ok(placed.nodes.find(({ seed }) => seed.id === note.seed.id)!.x > note.x + 30);
  assert.deepEqual(placed.lines.map(({ id }) => id), automatic.lines.map(({ id }) => id));
  const small = { width: 294, height: 209 };
  const resized = placeStudioNodes(radialGraph(index, seeds[0], small, [], false), small, placements);
  for (const [i, node] of resized.nodes.entries()) {
    assert.ok(node.x - node.width / 2 >= 0 && node.x + node.width / 2 <= small.width);
    for (const peer of resized.nodes.slice(i + 1)) {
      assert.ok(Math.abs(node.x - peer.x) >= (node.width + peer.width) / 2 ||
        Math.abs(node.y - peer.y) >= (node.height + peer.height) / 2);
    }
  }
});

test('saved hand placements round-trip independently of the notes and reject stale edits', () => {
  const initial = { ...emptyStoreV3(), ...buildStudioExample(new Date(today)) };
  const placements = [{ seedId: 'example-1', x: 0.1, y: -0.08 }];
  const next = saveStudioArrangement('example-0', placements, [], 'arrange').apply(initial);
  assert.ok(!('rejected' in next));
  assert.deepEqual(next.seeds, initial.seeds);
  assert.deepEqual(next.connections, initial.connections);
  assert.equal(parseStoreV3(serializeStoreV3(next)).ok, true);
  assert.ok('rejected' in saveStudioArrangement('example-0', [], [], 'stale').apply(next));
  assert.ok('rejected' in saveStudioArrangement('example-0', [{ seedId: 'example-1', x: NaN, y: 0 }], placements, 'invalid').apply(next));
  const reset = saveStudioArrangement('example-0', [], placements, 'reset').apply(next);
  assert.ok(!('rejected' in reset));
  assert.deepEqual(reset.studioArrangements, []);
});

test('Studio suggests real excerpts, distinguishes pending and accepted edges, and honors suppression', () => {
  const initial = { ...emptyStoreV3(), ...buildStudioExample(new Date(today)) };
  const index = indexMap(initial.seeds, initial.connections);
  const shortlist = shortlistInsights(index, initial, 'example-0')!;
  const suggestions = rankInsights(shortlist);
  const chosen = suggestions.find(({ to }) => to.id === 'example-9')!;
  assert.equal(chosen.kind, '目的と手がかり');
  assert.equal(chosen.clue, '一言だけ書く');
  assert.deepEqual(insightMaterials(chosen).map(({ seed, excerpt }) => seed.body.slice(excerpt.start, excerpt.end)),
    chosen.evidence.map(({ quote }) => quote));
  assert.ok(chosen.evidence.every(({ mark }) => mark));
  const edgeId = connectionId(chosen.from.id, chosen.to.id);
  const graph = radialGraph(index, chosen.from, { width: 347, height: 285 }, [chosen], false);
  assert.equal(graph.lines.find(({ id }) => id === edgeId)?.suggested, true);
  const dismissed = settleInsight(chosen, 'dismiss', 'decision1', today).apply(initial);
  assert.ok(!('rejected' in dismissed));
  assert.equal(rankInsights(shortlistInsights(index, dismissed, chosen.from.id)!).some(({ to }) => to.id === chosen.to.id), false);
  assert.equal(dismissed.connections.length, initial.connections.length);
  const accepted = settleInsight(chosen, 'connect', 'decision2', today).apply(initial);
  assert.ok(!('rejected' in accepted));
  assert.equal(accepted.connections.length, initial.connections.length + 1);
  assert.equal(accepted.connections.find(({ id }) => id === edgeId)?.note, undefined);
  assert.deepEqual(accepted.seeds, initial.seeds);
  const withNote = settleInsight(chosen, 'connect', 'decision-note', today, ' 私も寝る前に書いてみる ').apply(initial);
  assert.ok(!('rejected' in withNote));
  assert.equal(withNote.connections.find(({ id }) => id === edgeId)?.note, '私も寝る前に書いてみる');
  assert.equal(settleInsight(chosen, 'connect', 'retry-note', today, '上書き').apply(withNote), withNote);
  const stale = { ...initial, seeds: initial.seeds.map((seed) => seed.id === chosen.to.id ? { ...seed, body: '別の内容' } : seed) };
  assert.ok('rejected' in settleInsight(chosen, 'connect', 'decision3', today).apply(stale));
  const excluded = { ...initial, permissions: [{ seedId: chosen.to.id, epoch: 0, externalAi: 'deny' as const, discovery: 'exclude' as const, changedAt: today }] };
  assert.equal(shortlistInsights(index, excluded, chosen.to.id), undefined);
  assert.ok('rejected' in settleInsight(chosen, 'connect', 'decision4', today).apply(excluded));
});

test('purpose and evidence stay in reading order even when the goal is the suggested note', () => {
  const store = { ...emptyStoreV3(), ...buildStudioExample(new Date(today)) };
  const index = indexMap(store.seeds, store.connections);
  const suggestions = rankInsights(shortlistInsights(index, store, 'example-0')!);
  const looseHabit = suggestions.find(({ to }) => to.id === 'example-11')!;
  assert.equal(looseHabit.kind, '共通のテーマ');
  assert.equal(looseHabit.goal, undefined);
  const reversed = rankInsights(shortlistInsights(index, store, 'example-2')!).find(({ to }) => to.id === 'example-0')!;
  assert.equal(reversed.goal, 1);
  assert.deepEqual(insightMaterials(reversed).map(({ seed, excerpt }) => [seed.id, excerpt.quote]), [
    ['example-0', '帰り道の気づきを、もっと手軽に残してみたい。'], ['example-2', '散歩の写真は自然に撮り続けている。'],
  ]);
});

test('a common word late in a long sentence is highlighted at its exact, unnormalized range', () => {
  const first = buildSeed('first', { body: `  🌱${'あ'.repeat(115)}ｶﾞﾗｽに触れた。` }, today);
  const second = buildSeed('second', { body: 'ガラスで小箱を作った。' }, today);
  const store = { ...emptyStoreV3(), seeds: [first, second] };
  const [card] = rankInsights(shortlistInsights(indexMap(store.seeds, []), store, first.id)!);
  assert.equal(card.clue, '「ガラス」');
  assert.equal(card.evidence[0].clippedStart, true);
  assert.deepEqual(insightMaterials(card).map(({ seed, excerpt }) => seed.body.slice(excerpt.start, excerpt.end)),
    card.evidence.map(({ quote }) => quote));
  assert.deepEqual(card.evidence.map(({ quote, mark }) => quote.slice(mark?.start, mark?.end)), ['ｶﾞﾗｽ', 'ガラス']);
});

test('candidate search treats a substring as a possible match and verifies the whole word', () => {
  const first = buildSeed('first', { body: 'prototype を作ってみたい。' }, today);
  const whole = buildSeed('whole', { body: '空白をはさんで ＰＲＯＴＯＴＹＰＥ と書いた。' }, today);
  const longer = buildSeed('longer', { body: 'いくつもの prototypes を比較した。' }, today);
  const store = { ...emptyStoreV3(), seeds: [first, whole, longer] };
  const shortlist = shortlistInsights(indexMap(store.seeds, []), store, first.id)!;
  assert.ok(shortlist.ranked.find(({ to }) => to.seed.id === whole.id)?.common.includes('prototype'));
  assert.equal(shortlist.ranked.find(({ to }) => to.seed.id === longer.id)?.common.includes('prototype'), false);
});

test('semantic scores can surface an unrelated vocabulary pair without fabricating quotes', () => {
  const first = buildSeed('first', { body: '厳しい暑さで海面が上昇した。' }, today);
  const second = buildSeed('second', { body: '気候変動により氷河が後退する。' }, today);
  const unrelated = buildSeed('third', { body: '週末に楽器の修理を頼む。' }, today);
  const store = { ...emptyStoreV3(), seeds: [first, second, unrelated] };
  const plan = shortlistInsights(indexMap(store.seeds, []), store, first.id)!;
  assert.deepEqual(rankInsights(plan), []);
  const candidates = rankInsights(plan, plan.ranked.map(({ to }) => to.seed.id === second.id ? 0.88 : 0.42));
  assert.deepEqual(candidates.map(({ to, kind }) => [to.id, kind]), [[second.id, '意味が近い記録']]);
  assert.ok(candidates[0].evidence.every(({ quote, mark }, i) => quote === [first, second][i].body && !mark));
});

test('constellation traces only actual connections and can reveal a member outside the sketch', () => {
  const { seeds, connections } = buildStudioExample(new Date(today));
  const index = indexMap(seeds, connections);
  const groups = constellationGroups(index);
  const group = groups.find(({ seedIds }) => seedIds.includes('example-0'))!;
  const plot = constellationFigure(index, group, 6);
  assert.equal(group.label, '散歩の記録');
  assert.equal(plot.stars[0].id, 'example-0');
  assert.ok(plot.stars.length < group.seedIds.length);
  assert.ok(plot.lines.length >= plot.stars.length - 1);
  assert.ok(plot.lines.every((line) => connections.some(({ id }) => line.id === id)));
  for (const { x, y } of plot.stars) {
    assert.ok(x > 0 && x < 1 && y > 0 && y < 1);
  }
  assert.equal(plot.stars.some(({ id }) => id === 'example-14'), false);
  const revealed = constellationFigure(index, group, 4, 'example-14');
  assert.equal(revealed.stars[0].id, 'example-14');
  assert.ok(revealed.lines.some(({ id }) => id === connectionId('example-14', 'example-3')));
  const isolated = groups.find(({ linked }) => !linked)!;
  assert.deepEqual(constellationFigure(index, isolated, 6).lines, []);
});

test('constellation groups account for undisplayed members and radial emphasis keeps a recorded relation visible', () => {
  const { seeds, connections } = buildStudioExample(new Date(today));
  const index = indexMap(seeds, connections);
  const groups = constellationGroups(index);
  assert.equal(new Set(groups.flatMap(({ seedIds }) => seedIds)).size, seeds.length);
  const first = groups.find(({ seedIds }) => seedIds.includes('example-0'));
  assert.equal(first?.linked, true);
  assert.ok(first?.seedIds.includes('example-14'));
  assert.equal(groups.find(({ seedIds }) => seedIds.includes('example-9'))?.linked, false);
  const focus = index.byId.get('example-0')!;
  const peer = index.byId.get('example-8')!;
  const graph = radialGraph(index, focus, { width: 307, height: 250 }, [], true, peer.id);
  assert.ok(graph.nodes.some(({ seed }) => seed.id === peer.id));
  assert.equal(graph.lines.find(({ id }) => id === connectionId(focus.id, peer.id))?.suggested, false);
  const days = recordDays({ ...emptyStoreV3(), seeds, connections }, index.byId);
  const event = [...days.values()].flat().find((item) => item.id === `edge-${connectionId(focus.id, peer.id)}`);
  assert.ok(event?.kind === 'connection');
  assert.deepEqual(event.pair, [focus.id, peer.id]);
  assert.equal(event.note, '歩いた場所を残す');
});

test('a small radial map reveals an omitted second-hop note beside its actual intermediary', () => {
  const seeds = Array.from({ length: 10 }, (_, i) => buildSeed(`note-${i}`, { body: `メモ${i}` }, today));
  const connections = [[0, 1], [0, 2], [0, 3], [0, 4], [1, 5], [1, 6], [1, 7], [2, 8], [4, 9]]
    .map(([a, b]) => makeConnection(seeds[a].id, seeds[b].id, 'manual', today));
  const index = indexMap(seeds, connections);
  const frame = { width: 294, height: 218 };
  const initial = radialGraph(index, seeds[0], frame, [], true);
  const find = (graph: typeof initial, id: string) => graph.nodes.find(({ seed }) => seed.id === id);
  const onMap = find(initial, 'note-5');
  assert.ok(onMap && onMap.via === 'note-1');
  assert.deepEqual(radialGraph(index, seeds[0], frame, [], true, undefined, 'note-5'), initial);
  assert.equal(find(initial, 'note-9'), undefined);

  const revealed = radialGraph(index, seeds[0], frame, [], true, undefined, 'note-9');
  const chosen = find(revealed, 'note-9');
  const intermediary = find(revealed, 'note-4');
  assert.ok(chosen && intermediary && chosen.via === intermediary.seed.id);
  assert.equal(Math.sign(chosen.x - frame.width / 2), Math.sign(intermediary.x - frame.width / 2));
  assert.equal(revealed.hidden + revealed.nodes.length, seeds.length);
  assert.ok(revealed.lines.some(({ id }) => id === connectionId('note-4', 'note-9')));
  assert.ok(revealed.lines.some(({ id }) => id === connectionId('note-0', 'note-4')));
  assert.ok(!revealed.lines.some(({ id }) => id === connectionId('note-0', 'note-9')));
  for (const [i, node] of revealed.nodes.entries()) {
    assert.ok(node.width >= 44 && node.height >= 44);
    for (const peer of revealed.nodes.slice(i + 1)) {
      assert.ok(Math.abs(node.x - peer.x) >= (node.width + peer.width) / 2 ||
        Math.abs(node.y - peer.y) >= (node.height + peer.height) / 2);
    }
  }
});

test('opening a branch uses its real links when the broad view reaches a note by a different branch', () => {
  const seeds = ['center', 'rain', 'park', 'photo', 'letter', 'tree', 'bridge']
    .map((id) => buildSeed(id, { body: id }, today));
  const edges = [[0, 1], [0, 2], [1, 3], [1, 4], [2, 3], [2, 5], [2, 6]]
    .map(([a, b]) => makeConnection(seeds[a].id, seeds[b].id, 'manual', today));
  const index = indexMap(seeds, edges);
  const neighborhood = radialNeighbors(index, seeds[0]);
  assert.equal(neighborhood.second.find(({ id }) => id === 'photo')?.via, 'park');
  const branchPath = ['center', 'rain'];
  const second = radialBranch(index, branchPath);
  assert.deepEqual(second, [{ id: 'photo', via: 'rain' }, { id: 'letter', via: 'rain' }]);
  assert.deepEqual(radialBranch(index, ['center', 'photo']), []);
  const frame = { width: 294, height: 218 };
  const graph = radialGraph(index, seeds[0], frame, [], true, undefined, 'letter', { ...neighborhood, second }, { branchPath });
  assert.ok(graph.nodes.some(({ seed, via }) => seed.id === 'letter' && via === 'rain'));
  assert.ok(graph.nodes.some(({ seed }) => seed.id === 'park'));
  assert.equal(graph.hidden, 1);
  assert.ok(graph.lines.some(({ id }) => id === connectionId('rain', 'letter')));
  assert.ok(!graph.lines.some(({ id }) => id === connectionId('center', 'letter')));
  const shared = radialGraph(index, seeds[0], frame, [], true, undefined, 'photo', { ...neighborhood, second }, { branchPath });
  assert.ok(shared.lines.some(({ id }) => id === connectionId('rain', 'photo')));
  assert.ok(shared.lines.some(({ id }) => id === connectionId('park', 'photo')));
});

test('deep branches follow saved links without revisiting the route or turning omitted notes into edges', () => {
  const seeds = Array.from({ length: 12 }, (_, i) => buildSeed(`deep-${i}`, { body: `枝のメモ ${i}` }, today));
  const path = seeds.slice(0, 7).map(({ id }) => id);
  const pairs = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [6, 8], [6, 9], [6, 10], [6, 3], [6, 11], [0, 11]];
  const edges = pairs.map(([a, b]) => makeConnection(seeds[a].id, seeds[b].id, 'manual', today));
  const index = indexMap(seeds, edges);
  const tip = path.at(-1)!;
  const second = radialBranch(index, path);
  assert.deepEqual(second, seeds.slice(7, 11).map(({ id }) => ({ id, via: tip })));
  assert.deepEqual(radialBranch(index, [...path, path[3]]), []);
  assert.deepEqual(radialBranch(indexMap(seeds, edges.filter(({ id }) => id !== connectionId(path[2], path[3]))), path), []);
  const selected = seeds[10].id;
  for (const frame of [{ width: 296, height: 184 }, { width: 296, height: 235 }, { width: 714, height: 315 }]) {
    const graph = radialGraph(index, seeds[0], frame, [], true, undefined, selected, { direct: [], second }, { branchPath: path });
    assert.equal(graph.scope, path.length + second.length);
    assert.ok(graph.nodes.some(({ seed }) => seed.id === tip));
    assert.ok(graph.nodes.some(({ seed }) => seed.id === selected));
    assert.ok(graph.lines.some(({ id }) => id === connectionId(tip, selected)));
    assert.ok(graph.lines.every(({ id }) => edges.some((edge) => edge.id === id)));
    for (const [i, node] of graph.nodes.entries()) {
      assert.ok(node.width >= 44 && node.height >= 44);
      assert.ok(node.x - node.width / 2 >= 0 && node.x + node.width / 2 <= frame.width);
      assert.ok(node.y - node.height / 2 >= 0 && node.y + node.height / 2 <= frame.height);
      for (const peer of graph.nodes.slice(i + 1)) assert.ok(Math.abs(node.x - peer.x) >= (node.width + peer.width) / 2 ||
        Math.abs(node.y - peer.y) >= (node.height + peer.height) / 2);
    }
  }
});

test('deep branches keep an earlier fork on its saved link and leave room for the current continuation', () => {
  const seeds = ['a', 'b', 'c', 'd', 'ahead', 'side', 'shared', 'root-side', 'more'].map((id) => buildSeed(id, { body: id }, today));
  const pairs = [['a', 'b'], ['b', 'c'], ['c', 'd'], ['d', 'ahead'], ['d', 'more'], ['c', 'side'], ['b', 'side'],
    ['c', 'shared'], ['d', 'shared'], ['c', 'root-side'], ['a', 'root-side'], ['c', 'a']];
  const edges = pairs.map(([a, b]) => makeConnection(a, b, 'manual', today));
  const index = indexMap(seeds, edges);
  const branchPath = ['a', 'b', 'c', 'd'];
  const second = radialBranch(index, branchPath);
  const forks = radialForks(index, branchPath, second);
  assert.deepEqual(forks, [{ from: 'c', notes: [{ id: 'side', via: 'c' }] }, { from: 'a', notes: [{ id: 'root-side', via: 'a' }] }]);
  for (const height of [184, 235]) {
    const graph = radialGraph(index, seeds[0], { width: 296, height }, [], true, undefined, 'more', { direct: [], second }, { branchPath, forks, overviewScale: 0.68 });
    const byId = new Map(graph.nodes.map((node) => [node.seed.id, node]));
    assert.ok(byId.has('more'));
    assert.equal(byId.get('side')?.alternate ?? false, height >= 208);
    if (byId.has('side')) {
      assert.equal(byId.get('side')?.via, 'c');
      assert.ok(graph.lines.some(({ id }) => id === connectionId('c', 'side')));
      assert.ok(byId.get('side')!.y - byId.get('c')!.y >= 44);
    }
    assert.ok(graph.lines.every(({ id }) => edges.some((edge) => edge.id === id)));
    assert.ok(graph.nodes.every(({ width, height }) => width >= 44 && height >= 44));
  }
});

test('short Japanese card titles split near a particle when the final line would be cramped', () => {
  assert.equal(studioMapLabel('写真を一枚選ぶ', 6), '写真を\n一枚選ぶ');
  assert.equal(studioMapLabel('写真を一枚選ぶ', 7), '写真を一枚選ぶ');
  assert.equal(studioMapLabel('金木犀', 2), '金\n木犀');
  assert.equal(studioMapLabel('New ideas', 5), 'New ideas');
  assert.equal(studioMapLabel('写真の記録🌱', 4), '写真の記録🌱');
  assert.equal(studioMapLabel('とても長い題名のメモ', 3), 'とても長い題名のメモ');
});

test('a saved link between neighboring cards stays on the same side of a small mind map', () => {
  const { seeds, connections } = buildPlusMapExample('linked');
  const index = indexMap(seeds, connections);
  for (const width of [296, 366, 700]) {
    const graph = radialGraph(index, seeds[0], { width, height: 218 }, [], true);
    const nodes = new Map(graph.nodes.map((node) => [node.seed.id, node]));
    const first = nodes.get(seeds[1].id)!;
    const second = nodes.get(seeds[2].id)!;
    const center = nodes.get(seeds[0].id)!;
    assert.equal(graph.hidden, 0);
    assert.ok(first.x + first.width / 2 < center.x - center.width / 2);
    assert.equal(first.x, second.x);
    assert.ok(second.y - first.y > (first.height + second.height) / 2);
    assert.ok(graph.lines.some(({ id, suggested }) => id === connectionId(first.seed.id, second.seed.id) && !suggested));
  }
});

test('the two zoom-out steps reveal outward paths and fit the entire connected map', () => {
  const seeds = ['walk', 'street', 'photo', 'letter', 'reply', 'meet', 'market', 'tea', 'title', 'intro', 'isolated']
    .map((id) => buildSeed(id, { body: id }, today));
  const edges = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [0, 6], [6, 7], [3, 8], [8, 9]]
    .map(([a, b]) => makeConnection(seeds[a].id, seeds[b].id, 'manual', today));
  const index = indexMap(seeds, edges);
  const center = seeds[0];
  for (const width of [296, 366, 700]) {
    const frame = { width, height: 250 };
    const near = radialGraph(index, center, frame, [], true);
    const wide = radialOverviewGraph(index, center, frame, false);
    const all = radialOverviewGraph(index, center, frame, true);
    assert.ok(wide.nodes.length > near.nodes.length);
    assert.equal(wide.nodes.find(({ seed }) => seed.id === 'letter')?.via, 'photo');
    assert.ok(wide.hidden > 0);
    assert.equal(all.scope, 10);
    assert.equal(all.hidden, 0);
    assert.deepEqual(new Set(all.nodes.map(({ seed }) => seed.id)), new Set(seeds.slice(0, -1).map(({ id }) => id)));
    assert.deepEqual(new Set(all.lines.map(({ id }) => id)), new Set(edges.map(({ id }) => id)));
    const node = (id: string) => all.nodes.find(({ seed }) => seed.id === id)!;
    assert.equal(node('walk').x, width / 2);
    assert.equal(node('walk').y, frame.height / 2);
    assert.ok(node('street').x < node('walk').x && node('market').x > node('walk').x);
    assert.notEqual(node('meet').y, node('intro').y);
    assert.equal(node('meet').overviewDepth, 5);
    for (const card of all.nodes) {
      assert.ok(card.x - card.width / 2 >= 0 && card.x + card.width / 2 <= width);
      assert.ok(card.y - card.height / 2 >= 50 && card.y + card.height / 2 <= frame.height - 50);
      assert.ok(canPlaceStudioNode(all, card, card));
    }
  }
  const open = radialOverviewGraph(index, center, { width: 296, height: 250 }, false, ['walk', 'street', 'photo'], 'meet');
  assert.ok(open.nodes.some(({ seed, via }) => seed.id === 'meet' && via === 'reply'));
});

test('the maximum overview includes all dense branches and saved cross-links without adding disconnected notes', () => {
  const seeds = Array.from({ length: 309 }, (_, i) => buildSeed(`note-${i}`, { body: `note ${i}` }, today));
  const pairs = seeds.slice(1, 306).map((_, i) => [i < 198 ? 0 : i, i + 1]);
  pairs.push([42, 60], [306, 307]);
  const edges = pairs.map(([a, b]) => makeConnection(seeds[a].id, seeds[b].id, 'manual', today));
  const index = indexMap(seeds, edges);
  const frame = { width: 296, height: 232 };
  const graph = radialOverviewGraph(index, seeds[0], frame, true);
  assert.equal(graph.scope, 306);
  assert.equal(graph.hidden, 0);
  assert.equal(graph.nodes.length, 306);
  assert.equal(graph.lines.length, 306);
  assert.ok(graph.lines.some(({ id }) => id === connectionId('note-42', 'note-60')));
  assert.equal(graph.nodes.find(({ seed }) => seed.id === 'note-305')?.overviewDepth, 108);
  assert.equal(new Set(graph.nodes.map(({ x, y }) => `${x},${y}`)).size, graph.nodes.length);
  assert.equal(radialOverviewGraph(index, seeds[307], frame, true).scope, 2);
  assert.equal(radialOverviewGraph(index, seeds[308], frame, true).scope, 1);
});

test('a saved constellation name stays with its notes after reload and after its group grows', () => {
  const seeds = ['market', 'photo', 'a-early', 'unlinked'].map((id) => buildSeed(id, { body: id }, today));
  const firstLink = makeConnection('market', 'photo', 'manual', today);
  const base = { ...emptyStoreV3(), seeds, connections: [firstLink] };
  const name = '港の朝の星座';
  assert.ok('rejected' in saveStudioConstellationName('unlinked', name, undefined, 'unlinked-title').apply(base));
  const named = saveStudioConstellationName('market', ` ${name} `, undefined, 'name').apply(base);
  assert.ok(!('rejected' in named));
  const loaded = parseStoreV3(serializeStoreV3(named));
  assert.ok(loaded.ok);
  const grown = { ...loaded.store, connections: [...loaded.store.connections, makeConnection('a-early', 'photo', 'manual', today)] };
  const group = constellationGroups(indexMap(seeds, grown.connections), grown.studioConstellationNames).find(({ linked }) => linked);
  assert.equal(group?.id, 'connections:a-early');
  assert.equal(group?.label, name);
  const renamed = saveStudioConstellationName('a-early', '朝の港を歩く', group?.customName, 'rename').apply(grown);
  assert.ok(!('rejected' in renamed));
  assert.deepEqual(renamed.studioConstellationNames, [{ anchorSeedId: 'market', name: '朝の港を歩く' }]);
  assert.ok('rejected' in saveStudioConstellationName('market', '古い編集', group?.customName, 'stale').apply(renamed));
});

test('Studio preferences and reflections round-trip without requiring new fields in old gardens', () => {
  const empty = emptyStoreV3();
  assert.equal(parseStoreV3(serializeStoreV3(empty)).ok, true);
  const design = saveStudioPreferences({ palette: 'night' }, 'style1').apply(empty);
  assert.ok(!('rejected' in design));
  const view = saveStudioPreferences({ layout: 'constellation' }, 'style2').apply(design);
  assert.ok(!('rejected' in view));
  assert.deepEqual(view.studioPreferences, { palette: 'night', layout: 'constellation' });
  const record = saveReflection('2026-11-03', 'ひとことの振り返り', undefined, 'journal', today).apply(view);
  assert.ok(!('rejected' in record));
  assert.equal(parseStoreV3(serializeStoreV3(record)).ok, true);
  assert.equal(recordDays(record, new Map()).get('2026-11-03')?.[0].kind, 'reflection');
  assert.match(buildPlusTextExport(record), /振り返り.*2026-11-03\n\nひとことの振り返り/u);
  assert.ok('rejected' in saveReflection('2026-11-03', '上書き', undefined, 'journal2', today).apply(record));
  const deleted = saveReflection('2026-11-03', ' ', today, 'journal3', today).apply(record);
  assert.ok(!('rejected' in deleted));
  assert.deepEqual(deleted.reflections, []);
  assert.equal(adjacentMonth('2026-12', 1), '2027-01');
  const february = monthDays('2028-02');
  assert.equal(february.length, 42);
  assert.equal(february.filter(({ inMonth }) => inMonth).length, 29);
});
