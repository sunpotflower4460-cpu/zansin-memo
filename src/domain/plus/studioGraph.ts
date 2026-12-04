import { connectionId } from '../../data/gardenModel';
import { toSeedSnippet } from '../../utils/seedText';
import type { Seed } from '../types';
import type { StudioConstellationName, StudioPlacement } from './contracts';
import type { Suggestion } from './insights';
import { mapGroups, type MapIndex } from './map';

type Size = { width: number; height: number };
type Cell = { x: number; y: number; width: number; height: number };
export type StudioNode = Cell & { seed: Seed; isCenter: boolean; suggested: boolean; via?: string; alternate?: boolean; overviewDepth?: number };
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

type OverviewEntry = { id: string; parent?: string; depth: number; children: OverviewEntry[]; size: number; height: number };
type Sector = { start: number; span: number; branchHeight: number };
type OverviewTarget = { entry: OverviewEntry; unit: Point };

export function segmentCrossesStudioCard(from: Point, to: Point, box: Point, card: Size) {
  const x = to.x - from.x;
  const y = to.y - from.y;
  const minX = box.x - from.x - card.width / 2 - 1;
  const maxX = box.x - from.x + card.width / 2 + 1;
  const minY = box.y - from.y - card.height / 2 - 1;
  const maxY = box.y - from.y + card.height / 2 + 1;
  if ((!x && (minX > 0 || maxX < 0)) || (!y && (minY > 0 || maxY < 0))) return false;
  const enter = Math.max(0, x ? Math.min(minX / x, maxX / x) : 0, y ? Math.min(minY / y, maxY / y) : 0);
  const leave = Math.min(1, x ? Math.max(minX / x, maxX / x) : 1, y ? Math.max(minY / y, maxY / y) : 1);
  return enter < leave;
}

function fitRadialCards(targets: readonly OverviewTarget[], frame: Size, card: Size, inset: { x: number; top: number; bottom: number }) {
  const center = { x: frame.width / 2, y: frame.height / 2 };
  const reachX = center.x - inset.x - card.width / 2;
  const reachUp = center.y - inset.top - card.height / 2;
  const reachDown = center.y - inset.bottom - card.height / 2;
  if (reachX <= 0 || reachUp <= 0 || reachDown <= 0) return;
  const positions = new Map<string, Point>();
  const connectors: Array<{ from: Point; to: Point }> = [];
  const gap = 6;
  const dx = card.width + gap;
  const dy = card.height + gap;
  const radius = (point: Point) => Math.hypot((point.x - center.x) / reachX,
    (point.y - center.y) / (point.y < center.y ? reachUp : reachDown));
  for (const { entry, unit } of targets) {
    const parent = entry.parent ? positions.get(entry.parent) : undefined;
    if (!parent) { positions.set(entry.id, center); continue; }

    // The preferred point and the edges of neighboring cards describe the free space.
    const desired = { x: center.x + unit.x * reachX, y: center.y + unit.y * (unit.y < 0 ? reachUp : reachDown) };
    const occupied = [...positions.values()];
    const xs = new Set([desired.x, center.x - reachX, center.x + reachX]);
    const ys = new Set([desired.y, center.y - reachUp, center.y + reachDown]);
    for (const { x, y } of occupied) { xs.add(x - dx).add(x + dx); ys.add(y - dy).add(y + dy); }
    const parentRadius = radius(parent);
    let best: Point | undefined;
    let bestCost = Infinity;
    for (const x of xs) for (const y of ys) {
      if (Math.abs(x - center.x) > reachX + 0.01 || y < center.y - reachUp - 0.01 || y > center.y + reachDown + 0.01) continue;
      const distance = Math.hypot((x - desired.x) / dx, (y - desired.y) / dy);
      const inward = Math.max(0, parentRadius + 0.06 - radius({ x, y }));
      const span = Math.hypot((x - parent.x) / dx, (y - parent.y) / dy);
      const cost = distance + 1.7 * inward + 0.12 * span;
      if (cost >= bestCost || occupied.some((point) => Math.abs(x - point.x) < dx - 0.01 && Math.abs(y - point.y) < dy - 0.01)) continue;
      const point = { x, y };
      const covered = occupied.filter((other) => other !== parent && segmentCrossesStudioCard(parent, point, other, card)).length;
      const covering = connectors.filter(({ from, to }) => segmentCrossesStudioCard(from, to, point, card)).length;
      const total = cost + 4 * (covered + covering);
      if (total < bestCost) { best = point; bestCost = total; }
    }
    if (!best) return;
    positions.set(entry.id, best);
    connectors.push({ from: parent, to: best });
  }
  return positions;
}

export function radialOverviewGraph(index: MapIndex, center: Seed, frame: Size & { topInset?: number }, complete: boolean,
  branchPath?: readonly string[], retainId?: string): StudioGraph {
  const root: OverviewEntry = { id: center.id, depth: 0, children: [], size: 1, height: 0 };
  const tree = [root];
  const byId = new Map([[center.id, root]]);
  for (const entry of tree) {
    for (const id of index.adjacent.get(entry.id) ?? []) {
      if (byId.has(id)) continue;
      const child: OverviewEntry = { id, parent: entry.id, depth: entry.depth + 1, children: [], size: 1, height: 0 };
      entry.children.push(child);
      byId.set(id, child);
      tree.push(child);
    }
  }

  // Leave the controls clear while fitting every card in the selected range.
  const horizontalInset = Math.min(8, frame.width / 8);
  const verticalInset = Math.min(53, frame.height / 4);
  const width = frame.width - 2 * horizontalInset;
  const height = frame.height - 2 * verticalInset;
  const visible = new Set([center.id]);
  if (!complete) {
    function keepRoute(id?: string) {
      for (let entry = id ? byId.get(id) : undefined; entry && !visible.has(entry.id); entry = entry.parent ? byId.get(entry.parent) : undefined) {
        visible.add(entry.id);
      }
    }
    for (const id of branchPath ?? []) keepRoute(id);

    // Keep one complete outward route even when many branches start at the center.
    for (let i = tree.length - 1; i > 0; i--) {
      const child = tree[i];
      const parent = byId.get(child.parent!)!;
      parent.height = Math.max(parent.height, child.height + 1);
    }
    const focus = byId.get(branchPath?.at(-1) ?? center.id) ?? root;
    let tip: OverviewEntry | undefined = focus;
    for (let step = 0; tip && step < 3; step++) {
      tip = tip.children.reduce<OverviewEntry | undefined>((longest, child) => !longest || child.height > longest.height ? child : longest, undefined);
      keepRoute(tip?.id);
    }
    const limit = Math.max(12, Math.min(28, Math.floor(width * height / 3600)));
    const depth = Math.max(3, focus.depth + 2);
    for (const entry of tree.slice(1)) {
      if (visible.size >= limit) break;
      if (entry.depth <= depth && visible.has(entry.parent!)) visible.add(entry.id);
    }
    keepRoute(retainId);
  }
  const entries = complete ? tree : tree.filter(({ id }) => visible.has(id));
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i];
    if (!complete) entry.children = entry.children.filter(({ id }) => visible.has(id));
    entry.size = 1;
    entry.height = 0;
    for (const child of entry.children) {
      entry.size += child.size;
      entry.height = Math.max(entry.height, child.height + 1);
    }
    entry.children.sort((a, b) => b.height - a.height || b.size - a.size || a.id.localeCompare(b.id));
  }

  // Keep each branch inside its own fan of angles as the graph grows outward.
  const sectors = new Map<string, Sector>([[center.id, { start: 0, span: 2 * Math.PI, branchHeight: root.height }]]);
  const targets = entries.map((entry, i) => {
    const sector = sectors.get(entry.id)!;
    const angle = sector.start + sector.span / 2;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const reach = entry.depth ? Math.min(1, 0.08 + 1.02 * entry.depth / sector.branchHeight) : 0;
    const stagger = entry.depth === 1 && root.children.length > 8 ? 0.46 + 0.15 * (i % 4) : 1;
    const radius = reach * stagger / Math.max(Math.abs(dx), Math.abs(dy)) ** 0.65;
    const weights = entry.children.map((child) => Math.sqrt(child.size));
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    let start = entry === root && total ? Math.PI + Math.PI / 9 - sector.span * weights[0] / (2 * total) : sector.start;
    for (const [i, child] of entry.children.entries()) {
      const span = sector.span * weights[i] / total;
      sectors.set(child.id, { start, span, branchHeight: entry === root ? child.height + 1 : sector.branchHeight });
      start += span;
    }
    return { entry, unit: { x: dx * radius, y: dy * radius } };
  });
  const inset = { x: horizontalInset, top: Math.min(frame.topInset ?? verticalInset, verticalInset), bottom: verticalInset };
  if (entries.length <= 24) {
    const card = { width: Math.min(96, width * 0.168), height: Math.min(46, Math.max(complete ? 0 : 44, height * 0.28)) };
    const sizes = complete ? [card, { width: card.width * 0.93, height: card.height * 0.91 }] : [card];
    for (const size of sizes) {
      const fitted = fitRadialCards(targets, frame, size, inset);
      if (!fitted) continue;
      const nodes = entries.map((entry) => ({ ...fitted.get(entry.id)!, ...size, seed: index.byId.get(entry.id)!,
        isCenter: entry === root, suggested: false, via: entry.parent, overviewDepth: entry.depth }));
      return { nodes, lines: linkGraph(index, nodes, []), scope: tree.length, hidden: tree.length - nodes.length };
    }
  }

  // A denser board reserves one cell per memo so every card can fit at once.
  const odd = (value: number) => Math.max(3, 2 * Math.round((value - 1) / 2) + 1);
  const baseColumns = odd(width / 64);
  const baseRows = odd(height / 48);
  const density = Math.max(1, Math.sqrt(entries.length * 1.2 / (baseColumns * baseRows)));
  let columns = odd(baseColumns * density);
  let rows = odd(baseRows * density);
  while (columns * rows < entries.length) {
    if (width / columns > height / rows) columns += 2;
    else rows += 2;
  }
  const cellWidth = width / columns;
  const cellHeight = height / rows;
  const cardWidth = Math.min(112, cellWidth * 0.9);
  const cardHeight = Math.min(46, !complete && cellHeight >= 44 ? Math.max(44, cellHeight - 4) : cellHeight * 0.91);
  const occupied = new Uint8Array(columns * rows);

  function takeCell(targetX: number, targetY: number): Point {
    const col = Math.max(0, Math.min(columns - 1, Math.floor((targetX - horizontalInset) / cellWidth)));
    const row = Math.max(0, Math.min(rows - 1, Math.floor((targetY - verticalInset) / cellHeight)));
    let chosenIndex = -1;
    let cost = Infinity;
    function consider(x: number, y: number) {
      if (x < 0 || x >= columns || y < 0 || y >= rows || occupied[y * columns + x]) return;
      const point = { x: horizontalInset + (x + 0.5) * cellWidth, y: verticalInset + (y + 0.5) * cellHeight };
      const distance = Math.hypot((point.x - targetX) / cellWidth, (point.y - targetY) / cellHeight);
      if (distance >= cost) return;
      chosenIndex = y * columns + x;
      cost = distance;
    }
    for (let ring = 0; ring < Math.max(columns, rows); ring++) {
      for (let x = col - ring; x <= col + ring; x++) {
        consider(x, row - ring);
        if (ring) consider(x, row + ring);
      }
      for (let y = row - ring + 1; y < row + ring; y++) {
        consider(col - ring, y);
        consider(col + ring, y);
      }
      if (chosenIndex >= 0) {
        occupied[chosenIndex] = 1;
        const x = horizontalInset + (chosenIndex % columns + 0.5) * cellWidth;
        const y = verticalInset + (Math.floor(chosenIndex / columns) + 0.5) * cellHeight;
        return { x: x + Math.max(-1, Math.min(1, (targetX - x) / cellWidth)) * (cellWidth - cardWidth) / 2,
          y: y + Math.max(-1, Math.min(1, (targetY - y) / cellHeight)) * (cellHeight - cardHeight) / 2 };
      }
    }
    throw new Error('The map board has no free cell');
  }

  const nodes = targets.map(({ entry, unit }) => ({
    ...takeCell(frame.width / 2 + unit.x * (width - cellWidth) / 2, frame.height / 2 + unit.y * (height - cellHeight) / 2),
    seed: index.byId.get(entry.id)!, width: cardWidth, height: cardHeight, isCenter: entry === root, suggested: false,
    via: entry.parent, overviewDepth: entry.depth,
  }));
  return { nodes, lines: linkGraph(index, nodes, []), scope: tree.length, hidden: tree.length - nodes.length };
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
