import { connectionId } from '../../data/gardenModel';
import { toSeedSnippet } from '../../utils/seedText';
import type { Seed } from '../types';
import type { StudioConstellationName, StudioPlacement } from './contracts';
import type { Suggestion } from './insights';
import { mapGroups, type MapIndex } from './map';

type Size = { width: number; height: number };
type Cell = { x: number; y: number; width: number; height: number };
export type StudioNode = Cell & { seed: Seed; isCenter: boolean; suggested: boolean; via?: string; alternate?: boolean; outerRoute?: readonly string[] };
type Node = StudioNode;
type Line = { id: string; a: Node; b: Node; suggested: boolean };
export type StudioGraph = { nodes: Node[]; lines: Line[]; hidden: number; scope: number };
export type ConstellationGroup = { id: string; label: string; seedIds: string[]; linked: boolean;
  basis?: 'category' | 'word' | 'ungrouped'; customName?: StudioConstellationName };
type Star = { id: string; x: number; y: number; anchor: boolean };
export type ConstellationFigure = { stars: Star[]; lines: { id: string; a: Star; b: Star }[] };
export type RadialNeighbor = { id: string; via?: string };
export type RadialNeighborhood = { direct: string[]; second: RadialNeighbor[] };
export type RadialFork = { from: string; notes: RadialNeighbor[] };

type Point = Pick<Cell, 'x' | 'y'>;

export function clampStudioPosition(node: StudioNode, { width, height }: Size, { x, y }: Point): Point {
  const marginX = Math.min(width / 2, 8 + node.width / 2);
  const marginY = Math.min(height / 2, 55 + node.height / 2);
  return {
    x: Math.max(marginX, Math.min(width - marginX, x)),
    y: Math.max(marginY, Math.min(height - marginY, y)),
  };
}

function overlaps(a: Cell, b: Cell, clearance = 0) {
  return Math.abs(a.x - b.x) < (a.width + b.width) / 2 + clearance &&
    Math.abs(a.y - b.y) < (a.height + b.height) / 2 + clearance;
}

export function canPlaceStudioNode(graph: StudioGraph, node: StudioNode, point: Point) {
  const candidate = { ...node, ...point };
  return !graph.nodes.some((peer) => peer.seed.id !== node.seed.id && overlaps(peer, candidate, 4));
}

export function withStudioNodes(graph: StudioGraph, nodes: StudioNode[]): StudioGraph {
  const lookup = new Map(nodes.map((node) => [node.seed.id, node]));
  return { ...graph, nodes, lines: graph.lines.map((line) => ({
    ...line, a: lookup.get(line.a.seed.id)!, b: lookup.get(line.b.seed.id)!,
  })) };
}

export function placeStudioNodes(graph: StudioGraph, frame: Size, placements: readonly StudioPlacement[]): StudioGraph {
  if (!placements.length) return graph;
  const offsets = new Map(placements.map((point) => [point.seedId, point]));
  const nodes = graph.nodes.map((node) => {
    const delta = offsets.get(node.seed.id);
    return delta ? { ...node, ...clampStudioPosition(node, frame, { x: node.x + delta.x * frame.width, y: node.y + delta.y * frame.height }) } : node;
  });
  // The same arrangement can be opened with less room. Keep every card reachable
  // by restoring the automatic position of displaced cards that would overlap.
  let conflict = true;
  while (conflict) {
    conflict = false;
    nodes.forEach((node, i) => {
      if (node === graph.nodes[i]) return;
      if (nodes.some((other, j) => j !== i && overlaps(node, other))) {
        nodes[i] = graph.nodes[i];
        conflict = true;
      }
    });
  }
  return withStudioNodes(graph, nodes);
}

export function studioMapLabel(title: string, columns: number): string {
  if (columns < 2 || !/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}々ー]+$/u.test(title)) return title;
  const letters = [...title];
  if (letters.length <= columns || letters.length > 2 * columns) return title;
  const middle = letters.length / 2;
  const split = Math.floor(middle);
  const afterParticle = [split, split + 1, split - 1].find((i) => i >= letters.length - columns && i <= columns
    && /[をとのがにではへ]/u.test(letters[i - 1]));
  const at = afterParticle ?? split;
  return `${letters.slice(0, at).join('')}\n${letters.slice(at).join('')}`;
}

function linkGraph(index: MapIndex, nodes: Node[], suggestions: Suggestion[]) {
  const lookup = new Map(nodes.map((node) => [node.seed.id, node]));
  const lines: Line[] = [];
  for (const edge of index.edges) {
    const a = lookup.get(edge.aSeedId);
    const b = lookup.get(edge.bSeedId);
    if (a && b) lines.push({ id: edge.id, a, b, suggested: false });
  }
  const confirmed = new Set(lines.map(({ id }) => id));
  for (const { from, to } of suggestions) {
    const a = lookup.get(from.id);
    const b = lookup.get(to.id);
    const id = connectionId(from.id, to.id);
    if (a && b && !confirmed.has(id)) lines.push({ id, a, b, suggested: true });
  }
  return lines;
}

export function radialNeighbors(index: MapIndex, center: Seed): RadialNeighborhood {
  const direct = [...index.adjacent.get(center.id) ?? []];
  const degree = (id: string) => index.adjacent.get(id)?.size ?? 0;
  direct.sort((a, b) => degree(b) - degree(a) || a.localeCompare(b, undefined, { numeric: true }));
  const named = new Set<string>();
  const repetitive: string[] = [];
  const distinct = direct.filter((id) => {
    const title = index.byId.get(id)?.title?.replace(/[\s\d０-９]+$/gu, '');
    if (!title) return true;
    if (named.has(title)) { repetitive.push(id); return false; }
    named.add(title);
    return true;
  });
  const branches = [...distinct, ...repetitive];
  const visited = new Set([center.id, ...branches]);
  const second: RadialNeighbor[] = [];
  for (const via of branches) {
    for (const id of index.adjacent.get(via) ?? []) {
      if (visited.has(id)) continue;
      visited.add(id);
      second.push({ id, via });
    }
  }
  return { direct: branches, second };
}

export function radialBranch(index: MapIndex, path: readonly string[]): RadialNeighbor[] {
  if (path.length < 2) return [];
  const visited = new Set<string>();
  for (const [i, id] of path.entries()) {
    if (visited.has(id) || (i > 0 && !index.adjacent.get(path[i - 1])?.has(id))) return [];
    visited.add(id);
  }
  const direct = index.adjacent.get(path[0]);
  const tip = path.at(-1)!;
  return [...index.adjacent.get(tip) ?? []].filter((id) => !visited.has(id) && !direct?.has(id))
    .map((id) => ({ id, via: tip }));
}

export function radialForks(index: MapIndex, path: readonly string[], children: readonly RadialNeighbor[]): RadialFork[] {
  const direct = index.adjacent.get(path[0]);
  const claimed = new Set([...path, ...children.map(({ id }) => id)]);
  const forks: RadialFork[] = [];
  // Associate a shared alternative with the nearest fork. Direct neighbors stay under the center.
  for (const from of path.slice(0, -1).reverse()) {
    const notes: RadialNeighbor[] = [];
    for (const id of index.adjacent.get(from) ?? []) {
      if (claimed.has(id) || (from !== path[0] && direct?.has(id))) continue;
      claimed.add(id);
      notes.push({ id, via: from });
    }
    if (notes.length) forks.push({ from, notes });
  }
  return forks;
}

function mapColumns(index: MapIndex, direct: string[], hints: readonly string[], second: RadialNeighbor[], perSide: number, focus?: string, reveal?: string) {
  const revealed = second.find(({ id }) => id === reveal);
  const primaryIds = new Set([...direct, ...hints]);
  const priorities = [focus, revealed?.via ?? reveal].flatMap((id) => id && primaryIds.has(id) ? [id] : []);
  const primaryLimit = perSide * 2 - (perSide > 1 && second.length ? 2 : 0);
  const preferActual = hints.length ? Math.max(1, primaryLimit - 2) : primaryLimit;
  const ordered = [...new Set([...priorities, ...direct.slice(0, preferActual), ...hints, ...direct])];
  const primary = ordered.slice(0, primaryLimit);
  const columns: RadialNeighbor[][] = [[], []];
  // In a small complete view, leave the line between two neighbors clear of the center card.
  const paired = perSide >= 2 && !second.length && !hints.length && direct.length === primary.length && primary.length >= 3 && primary.length <= 4
    ? primary.find((id, i) => primary.slice(i + 1).some((peer) => index.adjacent.get(id)?.has(peer))) : undefined;
  const peer = paired && primary.find((id) => index.adjacent.get(paired)?.has(id));
  if (paired && peer) {
    columns[0].push({ id: paired }, { id: peer });
    columns[1].push(...primary.filter((id) => id !== paired && id !== peer).map((id) => ({ id })));
  } else primary.forEach((id, i) => columns[i % 2].push({ id }));
  const next = revealed ? [revealed, ...second.filter(({ id }) => id !== reveal)] : second;
  for (const child of next) {
    const column = columns.find((items) => items.length < perSide && items.some(({ id }) => id === child.via));
    if (column) {
      let position = column.findIndex(({ id }) => id === child.via) + 1;
      while (position < column.length && column[position].via === child.via) position++;
      column.splice(position, 0, child);
    }
    if (columns.every((items) => items.length === perSide)) break;
  }
  for (const id of ordered.slice(primaryLimit)) {
    const column = columns.find((items) => items.length < perSide);
    if (!column) break;
    column.push({ id });
  }
  return columns;
}

function branchColumns(direct: string[], second: RadialNeighbor[], branchId: string, perSide: number, selectedId?: string): RadialNeighbor[][] {
  const branchSide = direct.indexOf(branchId) % 2;
  const selected = second.find(({ id }) => id === selectedId);
  const children = selected ? [selected, ...second.filter(({ id }) => id !== selectedId)] : second;
  const branch = [{ id: branchId }, ...children.slice(0, perSide - 1)];
  const siblings = direct.filter((id) => id !== branchId);
  const other = selectedId && siblings.includes(selectedId) ? [selectedId, ...siblings.filter((id) => id !== selectedId)] : siblings;
  const visible = other.slice(0, perSide).map((id) => ({ id }));
  return branchSide === 0 ? [branch, visible] : [visible, branch];
}

function deepBranchGraph(index: MapIndex, center: Seed, { width, height }: Size,
  path: readonly string[], children: readonly RadialNeighbor[], forks: readonly RadialFork[], selectedId: string | undefined, scale: number): StudioGraph {
  const gap = 8;
  const columns = Math.max(1, Math.min(6, Math.floor((width - 16 + gap) / 90)));
  const cardWidth = Math.max(44, Math.min(148, (width - 16 - gap * (columns - 1)) / columns));
  const fan = height >= 208 || columns === 1;
  const start = Math.max(0, path.length - (fan ? columns : columns - 1));
  const recent = path.slice(start).map((id, i) => ({ id, via: path[start + i - 1] }));
  const shownFork = fan ? forks.find(({ from }) => recent.some(({ id }) => id === from)) : undefined;
  const alternatives = shownFork?.notes.slice(0, Math.min(columns - 1, columns >= 5 ? 2 : 1)) ?? [];
  const selectedAlternative = shownFork?.notes.find(({ id }) => id === selectedId);
  if (alternatives.length && selectedAlternative && !alternatives.includes(selectedAlternative)) alternatives[alternatives.length - 1] = selectedAlternative;
  const shownChildren = children.slice(0, fan ? columns - alternatives.length : 1);
  const selected = children.find(({ id }) => id === selectedId);
  if (selected && !shownChildren.includes(selected)) shownChildren[shownChildren.length - 1] = selected;
  const middle = (height + 2) / 2;
  const separation = Math.min(45, Math.max(27, (height - 162) / 2));
  const rows = fan ? [{ y: middle - separation, notes: recent }, { y: middle + separation, notes: [...alternatives, ...shownChildren] }]
    : [{ y: middle - 3, notes: [...recent, ...shownChildren] }];
  const nodes = rows.flatMap(({ y, notes }) => notes.map(({ id, via }, i) => ({
    seed: index.byId.get(id)!, via, x: width / 2 + (i - (notes.length - 1) / 2) * (cardWidth + gap), y,
    width: Math.max(44, cardWidth * scale), height: id === center.id ? 50 : 44,
    isCenter: id === center.id, suggested: false, alternate: alternatives.some((note) => note.id === id),
  })));
  const scope = path.length + children.length + forks.reduce((count, fork) => count + fork.notes.length, 0);
  return { nodes, lines: linkGraph(index, nodes, []), hidden: scope - nodes.length, scope };
}

export function radialGraph(index: MapIndex, center: Seed, { width, height }: Size, suggestions: readonly Suggestion[], expanded: boolean,
  emphasisId?: string, selectedId?: string, neighborhood = radialNeighbors(index, center), { overviewScale = 1, branchPath, forks = [] }: {
    overviewScale?: number; branchPath?: readonly string[]; forks?: readonly RadialFork[];
  } = {}): StudioGraph {
  const branchId = branchPath?.at(-1);
  if (branchPath && branchPath.length > 2) return deepBranchGraph(index, center, { width, height }, branchPath, neighborhood.second, forks, selectedId, overviewScale);
  const direct = new Set(neighborhood.direct);
  const focused = branchId && direct.has(branchId) ? branchId : undefined;
  const hints = suggestions.filter(({ from, to }) => from.id === center.id && index.byId.has(to.id) && !direct.has(to.id));
  const hintIds = new Set(hints.map(({ to }) => to.id));
  const second = expanded ? neighborhood.second.filter(({ id, via }) => !hintIds.has(id) && (!focused || via === focused)) : [];
  const centerY = (height - 4) / 2;
  const available = Math.max(0, Math.min(centerY - 76, height - 77 - centerY));
  const overview = overviewScale < 1;
  const perSide = Math.min(overview ? 5 : 4, 1 + Math.floor(available * 2 / (overview ? 48 : 54)));
  let columns = focused ? branchColumns(neighborhood.direct, second, focused, perSide, selectedId)
    : mapColumns(index, neighborhood.direct, [...hintIds], second, perSide, emphasisId);
  if (!focused && selectedId && selectedId !== center.id && !columns.some((column) => column.some(({ id }) => id === selectedId)) &&
      (direct.has(selectedId) || hintIds.has(selectedId) || second.some(({ id }) => id === selectedId))) {
    columns = mapColumns(index, neighborhood.direct, [...hintIds], second, perSide, emphasisId, selectedId);
  }
  const wideBranches = width >= 540 && columns.some((column) => column.some(({ via }) => via));
  const nodes: Node[] = [{
    seed: center, x: width / 2, y: centerY, width: Math.max(60, Math.min(205, width * (wideBranches ? 0.22 : 0.34)) * overviewScale),
    height: Math.max(56, 70 * overviewScale), isCenter: true, suggested: false,
  }];
  for (const side of [0, 1]) {
    const group = columns[side];
    const spacing = Math.min(124, 2 * available / Math.max(1, group.length - 1));
    group.forEach(({ id, via }, i) => {
      const seed = index.byId.get(id);
      if (!seed) return;
      const column = wideBranches ? (via ? 0.105 : 0.288) : (via ? 0.147 : 0.175);
      const cardWidth = wideBranches ? (via ? 0.16 : 0.18) : (via ? 0.248 : 0.278);
      nodes.push({ seed, x: width * (side ? 1 - column : column), y: centerY + (i - (group.length - 1) / 2) * spacing,
        width: Math.max(44, Math.min(167, width * cardWidth) * overviewScale), height: overview || via ? 44 : 48,
        isCenter: false, suggested: hintIds.has(id), via });
    });
  }
  const scope = direct.size + hintIds.size + second.length + 1;
  return { nodes, lines: linkGraph(index, nodes, hints), hidden: scope - nodes.length, scope };
}

export const studioOuterRowSpace = 60;

export function expandStudioHorizon(index: MapIndex, centerId: string, frame: Size, near: StudioGraph, inner: StudioGraph,
  suggestions: readonly Suggestion[], scale: number, branchPath: readonly string[] = [centerId], selected?: string): StudioGraph {
  const { width, height } = frame;
  const inset = 8;
  const gap = 7;
  const slots = Math.min(7, Math.floor((width - 2 * inset + gap) / 68));
  if (slots < 2) return near;
  const cardWidth = Math.min(114, (width - 2 * inset - (slots - 1) * gap) / slots);
  const cardHeight = 44;
  const rowY = height - 82;
  const reach = branchPath.length + (scale < 0.72 ? 4 : 3) - Number(branchPath.length > 1);
  const direct = index.adjacent.get(centerId);
  const nearby = new Set(near.nodes.map(({ seed }) => seed.id));
  const shown = new Set(inner.nodes.map(({ seed }) => seed.id));

  function hasDrawnNeighbor(id: string) {
    for (const peer of index.adjacent.get(id) ?? []) if (shown.has(peer)) return true;
    return false;
  }

  function routeFor(node: StudioNode): readonly string[] | undefined {
    if (node.suggested) return undefined;
    const id = node.seed.id;
    const at = branchPath.indexOf(id);
    if (at >= 0) return branchPath.slice(0, at + 1);
    const from = node.via;
    const fork = from ? branchPath.indexOf(from) : -1;
    if (fork >= 0) return [...branchPath.slice(0, fork + 1), id];
    if (from && direct?.has(from)) return [centerId, from, id];
    if (direct?.has(id)) return [centerId, id];
  }

  type Source = { route: readonly string[]; x: number };
  const sources = inner.nodes.flatMap((node) => {
    const route = routeFor(node);
    return route ? [{ route, x: node.x }] : [];
  }).sort((a, b) => b.route.length - a.route.length);
  const outer: Source[] = [];
  const selectedNote = selected && !shown.has(selected) ? near.nodes.find(({ seed }) => seed.id === selected) : undefined;
  if (selectedNote) {
    const route = routeFor(selectedNote);
    if (!route || !hasDrawnNeighbor(selectedNote.seed.id)) return near;
    outer.push({ route, x: selectedNote.x });
    shown.add(selectedNote.seed.id);
    sources.unshift(outer[0]);
  }

  while (sources.length && outer.length < slots) {
    const source = sources.shift()!;
    const { route, x } = source;
    if (route.length >= reach) continue;
    let next: string | undefined;
    for (const id of index.adjacent.get(route.at(-1)!) ?? []) {
      if (shown.has(id) || route.includes(id) || branchPath.includes(id)) continue;
      next ??= id;
      if (!nearby.has(id)) { next = id; break; }
    }
    if (next === undefined) continue;
    const extra = { route: direct?.has(next) ? [centerId, next] : [...route, next], x };
    outer.push(extra);
    shown.add(next);
    sources.unshift(extra);
    sources.push(source);
  }

  if (!outer.some(({ route }) => !nearby.has(route.at(-1)!))) return near;
  for (const node of near.nodes) {
    if (outer.length >= slots) break;
    if (shown.has(node.seed.id)) continue;
    const route = routeFor(node);
    if (!route || !hasDrawnNeighbor(node.seed.id)) continue;
    outer.push({ route, x: node.x });
    shown.add(node.seed.id);
  }
  const cards = outer.sort((a, b) => a.x - b.x || a.route.length - b.route.length).map(({ route }, i): StudioNode => ({
    seed: index.byId.get(route.at(-1)!)!, via: route.at(-2), outerRoute: route,
    x: width / 2 + (i - (outer.length - 1) / 2) * (cardWidth + gap), y: rowY,
    width: cardWidth, height: route.length === 1 ? 50 : cardHeight, isCenter: route.length === 1, suggested: false,
  }));
  if (cards.some((card) => inner.nodes.some((node) => overlaps(card, node, 3)))) return near;
  const nodes = [...inner.nodes, ...cards];
  const scope = Math.max(near.scope, nodes.length);
  return { nodes, lines: linkGraph(index, nodes, [...suggestions]), scope, hidden: scope - nodes.length };
}

export function constellationGroups(index: MapIndex, names: readonly StudioConstellationName[] = []): ConstellationGroup[] {
  const groups = mapGroups({ ...index, seeds: index.live, missing: 0 }, []);
  const namesByAnchor = new Map(names.map((entry, order) => [entry.anchorSeedId, { entry, order }]));
  return groups.map(({ id, seedIds, kind }) => {
    const linked = kind === 'connections';
    const ordered = linked ? [...seedIds].sort((a, b) => (index.adjacent.get(b)?.size ?? 0) - (index.adjacent.get(a)?.size ?? 0) || a.localeCompare(b)) : seedIds;
    let newest: { entry: StudioConstellationName; order: number } | undefined;
    if (linked) for (const seedId of seedIds) {
      const named = namesByAnchor.get(seedId);
      if (named && (!newest || named.order > newest.order)) newest = named;
    }
    const customName = newest?.entry;
    const label = customName?.name ?? (linked ? toSeedSnippet(index.byId.get(ordered[0])!, 35) : 'つながりのないメモ');
    return { id, label, seedIds: ordered, linked, ...(customName && { customName }) };
  }).sort((a, b) => Number(b.linked) - Number(a.linked) || b.seedIds.length - a.seedIds.length || a.id.localeCompare(b.id));
}

const starSlots = [[0.50, 0.47], [0.14, 0.20], [0.78, 0.14], [0.87, 0.62], [0.52, 0.88], [0.16, 0.77]] as const;

export function constellationFigure(index: MapIndex, group: ConstellationGroup, limit: number, around = group.seedIds[0]): ConstellationFigure {
  const anchor = group.seedIds.includes(around) ? around : group.seedIds[0];
  const size = Math.min(limit, starSlots.length, group.seedIds.length);
  if (size < 1) return { stars: [], lines: [] };
  const chosen = new Set([anchor]);
  if (group.linked) {
    // A partial figure stays connected by walking actual neighbors out from its anchor.
    for (const id of chosen) {
      if (chosen.size >= size) break;
      const neighbors = [...index.adjacent.get(id) ?? []].sort((a, b) =>
        (index.adjacent.get(b)?.size ?? 0) - (index.adjacent.get(a)?.size ?? 0) || a.localeCompare(b, undefined, { numeric: true }));
      for (const peer of neighbors) {
        chosen.add(peer);
        if (chosen.size >= size) break;
      }
    }
  } else {
    for (const id of group.seedIds) {
      if (chosen.size >= size) break;
      chosen.add(id);
    }
  }
  const flip = Array.from(group.id).reduce((total, letter) => total + letter.charCodeAt(0), 0) % 4;
  const slots = chosen.size === 1 ? [[0.5, 0.5]] : chosen.size === 2 ? [[0.28, 0.68], [0.73, 0.27]]
    : chosen.size === 3 ? [[0.48, 0.76], [0.19, 0.27], [0.81, 0.19]] : starSlots;
  const stars = Array.from(chosen, (id, i) => {
    const [x, y] = slots[i];
    return { id, x: flip % 2 ? 1 - x : x, y: flip > 1 ? 1 - y : y, anchor: !group.basis && id === anchor };
  });
  const lines = stars.flatMap((a, i) => stars.slice(i + 1).flatMap((b) =>
    index.adjacent.get(a.id)?.has(b.id) ? [{ id: connectionId(a.id, b.id), a, b }] : []));
  return { stars, lines };
}
