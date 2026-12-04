import { Ionicons } from '@expo/vector-icons';
import * as React from 'react';
import { Animated, PanResponder, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions, type GestureResponderEvent } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { connectionId } from '../data/gardenModel';
import type { StudioPlacement, StudioPreferences } from '../domain/plus/contracts';
import type { Suggestion } from '../domain/plus/insights';
import type { MapIndex } from '../domain/plus/map';
import type { RadialGroup } from '../domain/plus/studioAtlas';
import { canPlaceStudioNode, clampStudioPosition, placeStudioNodes, radialGraph, radialOverviewGraph, segmentCrossesStudioCard, studioMapLabel, withStudioNodes,
  type RadialFork, type RadialNeighborhood, type StudioGraph, type StudioNode } from '../domain/plus/studioGraph';
import type { Seed } from '../domain/types';
import { theme } from '../styles/theme';
import { toSeedSnippet } from '../utils/seedText';
import { IconButton } from './StudioUI';
import { buttonSelectionProps } from './PlusUI';

export const mapPalettes = {
  paper: { label: '和紙', art: '#f1f1e8', node: '#fffdf6', ink: '#253e31', border: '#acbba6', step: '#f1f5eb', bundle: '#e3eddf',
    center: '#204936', onCenter: '#fffdf2', line: '#617c65', highlight: '#214e39', candidate: '#854b30' },
  indigo: { label: '藍', art: '#e6eef3', node: '#f9fcff', ink: '#203a53', border: '#9ab6ca',
    center: '#244b6d', onCenter: '#f6fcff', line: '#4f6e8c', highlight: '#254e70', candidate: '#854928', step: '#eef6fb', bundle: '#d6e7f4' },
  night: { label: '月夜', art: '#1c2439', node: '#2c3956', ink: '#f5f0ff', border: '#6d80a8',
    center: '#dac9f4', onCenter: '#20172f', line: '#a1acd2', highlight: '#decaff', candidate: '#fbd0a5', step: '#303e5c', bundle: '#3c4968' },
};

type Camera = { x: number; y: number; scale: number };
type Drag = { node: StudioNode; x: number; y: number; valid: boolean };
type Arrange = { onPlace: (point: StudioPlacement) => void; onReject: () => void };
const initialCamera: Camera = { x: 0, y: 0, scale: 1 };
const minScale = 0.64;
const maxScale = 2.6;
const continuationHint = '続きの枝を開けます';
const limit = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function clampScale(scale: number) {
  if (scale < minScale + 0.005) return minScale;
  return Math.abs(scale - 1) < 0.005 ? 1 : limit(scale, minScale, maxScale);
}

// Controls change at layout bands and zoom limits. The transform keeps the precise scale.
function controlScale(scale: number) {
  if (scale <= minScale || scale === 1 || scale >= maxScale) return scale;
  if (scale < 0.72) return 0.68;
  return scale < 1 ? 0.8 : 1.25;
}

function touchSpan(event: GestureResponderEvent) {
  const [first, second] = event.nativeEvent.touches;
  if (!second) return undefined;
  return { x: (first.pageX + second.pageX) / 2, y: (first.pageY + second.pageY) / 2,
    distance: Math.max(1, Math.hypot(first.pageX - second.pageX, first.pageY - second.pageY)) };
}

function pathFor({ a, b }: Pick<StudioGraph['lines'][number], 'a' | 'b'>, radial = false, nearby?: readonly StudioNode[]) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (!dx && !dy) return `M ${a.x} ${a.y}`;
  // Touch the straight portion of each rounded card, clear of its corners.
  function port(node: typeof a, toward: { x: number; y: number }) {
    const dx = toward.x - node.x;
    const dy = toward.y - node.y;
    const halfWidth = node.width / 2;
    const halfHeight = node.height / 2;
    const flatX = Math.max(0, halfWidth - Math.min(10, halfWidth * 0.6));
    const flatY = Math.max(0, halfHeight - Math.min(10, halfHeight * 0.6));
    if (Math.abs(dx) / halfWidth >= Math.abs(dy) / halfHeight) {
      return { x: node.x + Math.sign(dx) * Math.max(0, halfWidth - 2),
        y: node.y + limit(dy * halfWidth / Math.abs(dx), -flatY, flatY) };
    }
    return { x: node.x + limit(dx * halfHeight / Math.abs(dy), -flatX, flatX),
      y: node.y + Math.sign(dy) * Math.max(0, halfHeight - 2) };
  }
  const start = port(a, b);
  const end = port(b, a);
  if (radial) {
    const peers = nearby?.filter((node) => node !== a && node !== b) ?? [];
    const obstacles = peers.filter((node) => segmentCrossesStudioCard(start, end, node, node));
    if (obstacles.length) {
      // On a tight board, route a blocked line just around the neighboring cards.
      const top = Math.min(...obstacles.map((node) => node.y - node.height / 2)) - 4;
      const bottom = Math.max(...obstacles.map((node) => node.y + node.height / 2)) + 4;
      const left = Math.min(...obstacles.map((node) => node.x - node.width / 2)) - 4;
      const right = Math.max(...obstacles.map((node) => node.x + node.width / 2)) + 4;
      const rails = [
        ...[top, bottom].map((y) => [{ x: a.x, y }, { x: b.x, y }]),
        ...[left, right].map((x) => [{ x, y: a.y }, { x, y: b.y }]),
      ];
      let best: { path: string; length: number } | undefined;
      for (const [from, to] of rails) {
        if ((from.x === a.x && from.y === a.y) || (to.x === b.x && to.y === b.y)) continue;
        const points = [port(a, from), from, to, port(b, to)];
        if (peers.some((node) => points.slice(1).some((point, j) => segmentCrossesStudioCard(points[j], point, node, node)))) continue;
        const length = points.slice(1).reduce((sum, point, j) => sum + Math.hypot(point.x - points[j].x, point.y - points[j].y), 0);
        if (!best || length < best.length) best = { path: `M ${points.map(({ x, y }) => `${x} ${y}`).join(' L ')}`, length };
      }
      if (best) return best.path;
    }
    return `M ${start.x} ${start.y} L ${end.x} ${end.y}`;
  }
  if (Math.abs(dx) < 45) {
    return `M ${start.x} ${start.y} Q ${(start.x + end.x) / 2 + Math.min(20, Math.abs(end.y - start.y) * 0.5)} ${(start.y + end.y) / 2} ${end.x} ${end.y}`;
  }
  const mid = (start.x + end.x) / 2;
  return `M ${start.x} ${start.y} C ${mid} ${start.y}, ${mid} ${end.y}, ${end.x} ${end.y}`;
}

function foldedBranch(graph: StudioGraph, groups: readonly RadialGroup[], selected: string, emphasisId?: string) {
  const visible = new Map(graph.nodes.map((node) => [node.seed.id, node]));
  const parents = new Set(graph.nodes.map(({ via }) => via));
  const outermost = [...graph.nodes].reverse();
  const options = groups.flatMap((group) => {
    const anchor = visible.get(group.anchorId);
    if (!anchor) return [];
    const count = group.seedIds.reduce((total, id) => total + Number(!visible.has(id)), 0);
    if (count < 2) return [];
    const slot = outermost.find(({ seed, isCenter, suggested }) => !isCenter && !suggested && seed.id !== selected &&
      seed.id !== emphasisId && !parents.has(seed.id) && group.seedIds.includes(seed.id));
    return slot ? [{ group, anchor, slot, count: count + 1 }] : [];
  });
  return options.sort((a, b) => b.count - a.count)[0];
}

export function StudioMapCanvas({ index, center, selected, emphasisId, route, palette, suggestions, expanded, neighborhood, groups, viewKey,
  back, branch, hasUnshownBranch, onDepth, onMore, moreButton, foldedButton, onAtlas, atlasButton, onSelect, fitRequest, placement, arrange, fullScreen }: {
  index: MapIndex; center: Seed; selected: string; emphasisId?: string; route?: readonly string[]; palette: StudioPreferences['palette'];
  suggestions: readonly Suggestion[]; expanded: boolean; neighborhood: RadialNeighborhood; groups?: readonly RadialGroup[]; viewKey: string;
  back?: { title: string; onPress: () => void }; onDepth?: () => void; onMore: (visibleIds: string[], groupId?: string) => void;
  branch?: { path: readonly string[]; visit: number; returnTitle: string; returnToMap: boolean;
    onClose: () => void; button: React.Ref<View>; nextNote: React.Ref<View>;
    forks: readonly RadialFork[]; onForks: () => void; forksButton: React.Ref<View> };
  hasUnshownBranch?: (id: string, shown: ReadonlySet<string>) => boolean;
  moreButton: React.Ref<View>; foldedButton: React.Ref<View>;
  onAtlas?: () => void; atlasButton: React.Ref<View>; onSelect: (id: string, overviewRoute?: readonly string[]) => void; fitRequest: number;
  placement?: readonly StudioPlacement[]; arrange?: Arrange; fullScreen?: { active: boolean; label: string; onPress: () => void };
}) {
  const { fontScale } = useWindowDimensions();
  const continuationHintId = React.useId();
  const branchReturnTitleId = React.useId();
  const [{ width, height }, setSize] = React.useState({ width: 0, height: 0 });
  const [viewScale, setViewScale] = React.useState(1);
  const [translation] = React.useState(() => new Animated.ValueXY({ x: 0, y: 0 }));
  const [magnification] = React.useState(() => new Animated.Value(1));
  const live = React.useRef(initialCamera);
  const lastFit = React.useRef(fitRequest);
  const trail = React.useRef(new Map<string, Camera>());
  const dragged = React.useRef(false);
  const dragValue = React.useRef<Drag>(undefined);
  const [drag, setDrag] = React.useState<Drag>();
  const position = React.useRef({ x: 0, y: 0 });
  const surface = React.useRef<View>(null);
  const colors = mapPalettes[palette];
  const branchPath = branch?.path;
  const forks = branch?.forks;
  const branchId = branchPath?.at(-1);
  const nested = !!branchPath && branchPath.length > 2;
  const cameraKey = JSON.stringify([viewKey, center.id, branch?.visit]);
  const wide = viewScale < 1 && !arrange;
  const radial = wide && !!groups;
  const complete = radial && viewScale <= minScale;
  const visibleBranch = complete ? undefined : branchPath;
  const topInset = complete && !back && !branch ? 38 : undefined;
  const nearbyGraph = React.useMemo(() => {
    if (radial || !width || !height) return undefined;
    return radialGraph(index, center, { width, height }, suggestions, expanded, emphasisId, selected, neighborhood,
      { overviewScale: wide ? Math.max(viewScale, 0.68) : 1, branchPath, forks });
  }, [branchPath, center, emphasisId, expanded, forks, height, index, neighborhood, radial, selected, suggestions, viewScale, wide, width]);
  const overviewBase = React.useMemo(() => radial && width && height
    ? radialOverviewGraph(index, center, { width, height, topInset }, complete, visibleBranch) : undefined,
  [center, complete, height, index, radial, topInset, visibleBranch, width]);
  const overview = React.useMemo(() => overviewBase && !complete && !overviewBase.nodes.some(({ seed }) => seed.id === selected)
    ? radialOverviewGraph(index, center, { width, height }, false, visibleBranch, selected) : overviewBase,
  [center, complete, height, index, overviewBase, selected, visibleBranch, width]);
  const automatic = overview ?? nearbyGraph;
  const placed = React.useMemo(() => nearbyGraph && placement ? placeStudioNodes(nearbyGraph, { width, height }, placement) : automatic,
    [automatic, height, nearbyGraph, placement, width]);
  const graph = React.useMemo(() => drag && placed
    ? withStudioNodes(placed, placed.nodes.map((node) => node.seed.id === drag.node.seed.id ? { ...node, x: drag.x, y: drag.y } : node)) : placed,
    [drag, placed]);
  const groupsInView = React.useMemo(() => branchId ? groups?.filter(({ anchorId }) => anchorId === branchId) : groups, [branchId, groups]);
  const folded = React.useMemo(() => graph && groupsInView && !arrange && !nested && !radial ? foldedBranch(graph, groupsInView, selected, emphasisId) : undefined,
    [arrange, emphasisId, graph, groupsInView, nested, radial, selected]);
  const omittedId = folded?.slot.seed.id;
  const visibleIds = React.useMemo(() => graph?.nodes.flatMap(({ seed }) => seed.id === omittedId ? [] : [seed.id]) ?? [], [graph, omittedId]);
  const shownIds = React.useMemo(() => new Set(visibleIds), [visibleIds]);
  const overviewParents = React.useMemo(() => overview && new Map(overview.nodes.map(({ seed, via }) => [seed.id, via])), [overview]);
  const edit = React.useRef({ arrange, placed, automatic, onSelect });
  edit.current = { arrange, placed, automatic, onSelect };

  const measureSurface = React.useCallback(() => {
    surface.current?.measureInWindow((x, y) => { position.current = { x, y }; });
  }, []);

  const drop = React.useCallback((node: StudioNode, point: { x: number; y: number }, valid: boolean) => {
    const original = edit.current.automatic?.nodes.find(({ seed }) => seed.id === node.seed.id);
    if (!edit.current.arrange || !original || !width || !height || (node.x === point.x && node.y === point.y)) return;
    if (!valid) { edit.current.arrange.onReject(); return; }
    edit.current.arrange.onPlace({ seedId: node.seed.id,
      x: Math.round((point.x - original.x) / width * 10000) / 10000, y: Math.round((point.y - original.y) / height * 10000) / 10000 });
  }, [height, width]);
  const set = React.useCallback((value: Camera) => {
    const scale = clampScale(value.scale);
    const x = scale > 1 ? width * (scale - 1) / 2 + 26 : 0;
    const y = scale > 1 ? height * (scale - 1) / 2 + 30 : 0;
    const next = { scale, x: limit(value.x, -x, x), y: limit(value.y, -y, y) };
    const previous = live.current;
    live.current = next;
    const saved = trail.current;
    if (!saved.has(cameraKey) && saved.size >= 32) saved.delete(saved.keys().next().value!);
    saved.set(cameraKey, next);
    // The paper follows the gesture independently of its cards and controls.
    if (next.x !== previous.x) translation.x.setValue(next.x);
    if (next.y !== previous.y) translation.y.setValue(next.y);
    const zoom = Math.max(1, scale);
    if (zoom !== Math.max(1, previous.scale)) magnification.setValue(zoom);
    const controls = controlScale(scale);
    if (controls !== controlScale(previous.scale)) setViewScale(controls);
  }, [cameraKey, height, magnification, translation, width]);
  React.useLayoutEffect(() => {
    const fit = lastFit.current !== fitRequest;
    lastFit.current = fitRequest;
    set(fit ? initialCamera : trail.current.get(cameraKey) ?? initialCamera);
  }, [cameraKey, fitRequest, set]);

  const gestures = React.useMemo(() => {
    let origin = live.current;
    let pinch = undefined as undefined | { center: Camera; x: number; y: number; distance: number };
    let panOffset = { x: 0, y: 0 };
    let card: StudioNode | undefined;
    let start = { x: 0, y: 0 };
    let cancelled = false;
    function hitCard() {
      const x = start.x - position.current.x;
      const y = start.y - position.current.y;
      return edit.current.placed?.nodes.find((node) =>
        Math.abs(node.x - x) <= node.width / 2 && Math.abs(node.y - y) <= node.height / 2);
    }
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: () => Boolean(edit.current.arrange),
      onMoveShouldSetPanResponderCapture: (_, move) => move.numberActiveTouches > 1 || Math.abs(move.dx) + Math.abs(move.dy) > 8,
      onPanResponderGrant: (event, move) => {
        dragged.current = true;
        origin = live.current;
        const span = touchSpan(event);
        pinch = span && { center: origin, ...span };
        panOffset = { x: move.dx, y: move.dy };
        start = { x: move.x0, y: move.y0 }; cancelled = false; card = undefined;
        measureSurface();
      },
      onPanResponderMove: (event, move) => {
        if (edit.current.arrange) {
          if (move.numberActiveTouches > 1) {
            cancelled = true; dragValue.current = undefined; setDrag(undefined);
          }
          if (cancelled || Math.abs(move.dx) + Math.abs(move.dy) < 4) return;
          if (!card) {
            card = hitCard();
            if (card) edit.current.onSelect(card.seed.id);
          }
          if (!card || !edit.current.placed) return;
          const point = clampStudioPosition(card, { width, height }, {
            x: card.x + move.dx - panOffset.x, y: card.y + move.dy - panOffset.y,
          });
          dragValue.current = { node: card, ...point, valid: canPlaceStudioNode(edit.current.placed, card, point) };
          setDrag(dragValue.current);
          return;
        }
        const touch = touchSpan(event);
        if (touch) {
          const started = pinch ??= { center: live.current, ...touch };
          const localX = started.x - position.current.x - width / 2;
          const localY = started.y - position.current.y - height / 2;
          const scale = clampScale(started.center.scale * touch.distance / started.distance);
          const ratio = scale / started.center.scale;
          set({ scale, x: localX + (started.center.x - localX) * ratio + touch.x - started.x,
            y: localY + (started.center.y - localY) * ratio + touch.y - started.y });
          return;
        }
        if (pinch) {
          origin = live.current; pinch = undefined; panOffset = { x: move.dx, y: move.dy };
        }
        set({ ...origin, x: origin.x + move.dx - panOffset.x, y: origin.y + move.dy - panOffset.y });
      },
      onPanResponderRelease: () => {
        const current = dragValue.current;
        if (edit.current.arrange && !cancelled) {
          if (current) drop(current.node, current, current.valid);
          else {
            const tapped = hitCard();
            if (tapped) edit.current.onSelect(tapped.seed.id);
          }
        }
        dragValue.current = undefined; card = undefined; setDrag(undefined);
      },
      onPanResponderTerminate: () => { dragValue.current = undefined; card = undefined; setDrag(undefined); },
      onPanResponderTerminationRequest: () => false,
    });
  }, [drop, height, measureSurface, set, width]);

  function nudge(node: StudioNode, name: string) {
    const step = 18;
    const dx = name === 'left' ? -step : name === 'right' ? step : 0;
    const dy = name === 'up' ? -step : name === 'down' ? step : 0;
    const next = clampStudioPosition(node, { width, height }, { x: node.x + dx, y: node.y + dy });
    if (placed) drop(node, next, canPlaceStudioNode(placed, node, next));
  }

  function zoom(delta: number) {
    const original = live.current;
    const scale = clampScale(original.scale * delta);
    const anchor = graph?.nodes.find(({ seed }) => seed.id === selected);
    const stretch = original.scale - scale;
    set({ scale, x: original.x + stretch * ((anchor?.x ?? width / 2) - width / 2),
      y: original.y + stretch * ((anchor?.y ?? height / 2) - height / 2) });
  }

  function selectNode(id: string) {
    if (!overviewParents || id === center.id) { onSelect(id); return; }
    const path = [id];
    for (let parent = overviewParents.get(id); parent; parent = overviewParents.get(parent)) path.push(parent);
    onSelect(id, path.reverse());
  }

  const selectedNode = graph?.nodes.find(({ seed }) => seed.id === selected);
  const via = selectedNode?.via;
  const showNextSteps = !!branchId && selected === branchId;
  const firstNextStep = showNextSteps ? graph?.nodes.find(({ seed, via }) => via === branchId && seed.id !== omittedId)?.seed.id : undefined;
  const routeNodes = React.useMemo(() => new Set(route), [route]);
  const branchLevels = React.useMemo(() => new Map(branchPath?.map((id, i) => [id, i])), [branchPath]);
  const lines = React.useMemo(() => {
    const path = route ? new Set(route.slice(1).map((id, i) => connectionId(route[i], id))) : selected !== center.id ? new Set([
      connectionId(via ?? center.id, selected), ...(via ? [connectionId(center.id, via)] : []),
    ]) : undefined;
    const links = graph?.lines.filter(({ a, b }) => a.seed.id !== omittedId && b.seed.id !== omittedId) ?? [];
    const hasPath = links.some((line) => path?.has(line.id));
    const belongsToBranch = (node: StudioNode) => branchLevels.has(node.seed.id) || node.via === branchId;
    return links.map((line) => {
      const { a, b } = line;
      const touchesSelection = selected !== center.id && (a.seed.id === selected || b.seed.id === selected);
      const alternate = (a.alternate && a.via === b.seed.id) || (b.alternate && b.via === a.seed.id);
      const nextStep = showNextSteps && !line.suggested && ((a.seed.id === branchId && b.via === branchId) || (b.seed.id === branchId && a.via === branchId));
      return { line, touchesSelection, nextStep, active: hasPath ? Boolean(path?.has(line.id)) : touchesSelection,
        focusedBranch: Boolean(alternate || (branchId && belongsToBranch(a) && belongsToBranch(b))),
        branch: a.isCenter || b.isCenter || a.via === b.seed.id || b.via === a.seed.id };
    }).sort((a, b) => Number(a.active) - Number(b.active));
  }, [branchId, branchLevels, center.id, graph, omittedId, route, selected, showNextSteps, via]);
  const focusRoute = lines.some(({ active }) => active);
  const hidden = React.useMemo(() => {
    if (!groupsInView) return graph?.hidden ?? 0;
    return groupsInView.reduce((total, { seedIds }) => total + seedIds.reduce((count, id) => count + Number(!shownIds.has(id)), 0), 0);
  }, [graph, groupsInView, shownIds]);
  const hasCandidates = lines.some(({ line }) => line.suggested);
  const moved = viewScale !== 1;
  const shownByFold = viewScale > 1 ? 0 : folded?.count ?? 0;
  const showMore = !complete && graph && (graph.hidden > 0 || folded) && hidden > shownByFold;
  const moreTitle = branchId ? 'この枝の続き' : groups ? '続きの枝' : 'ほかのメモ';
  const hasForks = !complete && !!branch?.forks.length;
  const compactTools = hasForks && showMore && width < (back ? 560 : 400);
  const showForkLabel = width >= 500 || (!back && (!showMore || width >= 350));
  const zoomStatus = wide && <Text testID={complete ? 'studio-map-entire-count' : undefined} accessibilityLiveRegion="polite"
    maxFontSizeMultiplier={1.2} style={[styles.wideLabel, { color: colors.ink, backgroundColor: colors.bundle }]}>
    {complete ? `全${overview?.scope ?? 0}件` : '広い範囲'}</Text>;
  return <View ref={surface} testID="studio-map-canvas" onLayout={({ nativeEvent }) => {
    const { width: nextWidth, height: nextHeight } = nativeEvent.layout;
    if (nextWidth > 0 && nextHeight > 0) setSize((before) => before.width === nextWidth && before.height === nextHeight
      ? before : { width: nextWidth, height: nextHeight });
    measureSurface();
  }}
    style={[styles.canvas, { backgroundColor: colors.art, borderColor: colors.border }]}>
    {Platform.OS === 'web' && hasUnshownBranch && <Text nativeID={continuationHintId} style={styles.hidden}>{continuationHint}</Text>}
    <View style={styles.gestureSurface} {...gestures.panHandlers}>
      {graph && <Animated.View style={[StyleSheet.absoluteFill, { transform: [
        { translateX: translation.x }, { translateY: translation.y }, { scale: magnification },
      ] }]}>
          <View pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
            <Svg height={height} width={width}>
              {folded && <Path d={pathFor({ a: folded.anchor, b: folded.slot })} fill="none" stroke={colors.line} strokeWidth={2} strokeLinecap="round" />}
              {lines.map(({ line, active, branch, focusedBranch, nextStep, touchesSelection }) => {
                const path = pathFor(line, radial, radial && graph.nodes.length <= 24 ? graph.nodes : undefined);
                const ink = line.suggested ? colors.candidate : active || nextStep ? colors.highlight : colors.line;
                const weight = radial ? limit(Math.min(line.a.width, line.b.width) / 48, 0.42, 1) : 1;
                return <React.Fragment key={line.id}>
                  {active && !line.suggested && <Path d={path} fill="none" stroke={ink} strokeWidth={7 * weight} opacity={0.16} strokeLinecap="round" />}
                  <Path testID={active ? 'studio-map-active-connection' : nextStep ? 'studio-map-next-connection'
                    : !branch && !line.suggested ? 'studio-map-cross-connection' : undefined}
                    d={path} fill="none" stroke={ink} strokeWidth={(active ? 3 : nextStep ? 2.6 : focusedBranch ? 2 : 1.5) * weight}
                    strokeLinecap="round" strokeDasharray={line.suggested ? '4.5 4.5' : undefined}
                    opacity={active || focusedBranch || line.suggested || touchesSelection ? 1
                      : radial && !branch ? 0.24 : focusRoute || branchId ? 0.36 : radial ? 0.48 + 0.28 * weight : 0.76} />
                </React.Fragment>;
              })}
            </Svg>
          </View>
          {graph.nodes.map(({ seed, x, y, width: nodeWidth, height: nodeHeight, isCenter, suggested, alternate, overviewDepth, via: parent }) => {
            if (seed.id === omittedId) return null;
            const active = seed.id === selected;
            const anchor = seed.id === branchId;
            const nextStep = showNextSteps && parent === branchId;
            const intermediate = routeNodes.has(seed.id) || seed.id === via || anchor;
            const depth = overviewDepth ?? branchLevels.get(seed.id) ?? (parent ? (branchLevels.get(parent) ?? 1) + 1 : undefined);
            const fork = alternate && parent ? index.byId.get(parent) : undefined;
            const filled = isCenter;
            const ink = filled ? colors.onCenter : colors.ink;
            const title = toSeedSnippet(seed, 55);
            const compact = radial && (nodeWidth < 58 || nodeHeight < 36);
            const showLabel = !radial || (nodeWidth >= 24 && nodeHeight >= 13);
            const padding = compact ? 3 : 6;
            const borderWidth = active || suggested ? 2 : compact ? 0.8 : intermediate || nextStep ? 1.5 : 1;
            const columns = Math.min(4, Math.max(3, Math.ceil([...title].length / 2)));
            const titleScale = Math.min(fontScale, 1.28);
            const textWidth = nodeWidth - 2 * (padding + borderWidth) - 1;
            const fontSize = radial ? Math.max(8, Math.min(filled ? 15 : 12, Math.floor(textWidth / (columns * titleScale)), Math.floor((nodeHeight - 4) / titleScale)))
              : filled ? nested ? 14 : wide ? 15 : 17 : wide || parent ? 12 : 13;
            const lineHeight = fontSize + (compact ? 2 : 3);
            const fitColumns = Math.floor(textWidth / (fontSize * titleScale));
            const linesPerLabel = !radial || nodeHeight >= 2 * lineHeight * titleScale + 2 ? 2 : 1;
            const labelText = linesPerLabel === 2 ? studioMapLabel(title, fitColumns) : title;
            const moving = drag?.node.seed.id === seed.id;
            const canExtend = !complete && !compact && !filled && !suggested && folded?.group.anchorId !== seed.id && hasUnshownBranch?.(seed.id, shownIds);
            const context = suggested ? '理由と原文を確認できます' : filled ? '地図の中心のメモ' : anchor ? '開いている枝の起点'
              : fork ? `「${toSeedSnippet(fork, 40)}」から分かれるメモ` : depth ? `中心から${depth}つ先のメモ` : undefined;
            return <Pressable key={seed.id} ref={seed.id === firstNextStep ? branch?.nextNote : undefined}
              testID={`studio-map-node-${seed.id}`} accessibilityRole="button"
              accessibilityLabel={`${title}${suggested ? '、未保存の候補' : ''}`}
              accessibilityHint={canExtend ? [context, continuationHint].filter(Boolean).join('。') : context}
              {...(Platform.OS === 'web' && canExtend ? { 'aria-describedby': continuationHintId } : undefined)}
              {...buttonSelectionProps(active)} onPressIn={() => { dragged.current = false; }}
              accessibilityActions={arrange ? [{ name: 'left', label: '左へ移動' }, { name: 'right', label: '右へ移動' },
                { name: 'up', label: '上へ移動' }, { name: 'down', label: '下へ移動' }] : undefined}
              onAccessibilityAction={arrange ? (event) => {
                const node = placed?.nodes.find((item) => item.seed.id === seed.id);
                if (node) nudge(node, event.nativeEvent.actionName);
              } : undefined}
              onPress={() => {
                if (!dragged.current) selectNode(seed.id);
                dragged.current = false;
              }}
              style={({ pressed }) => [styles.node, { left: x - nodeWidth / 2, top: y - nodeHeight / 2, width: nodeWidth, height: nodeHeight,
                backgroundColor: filled ? colors.center : anchor || nextStep || (active && !suggested) ? colors.bundle : parent && !alternate ? colors.step : colors.node,
                borderColor: moving && !drag?.valid ? '#b34839' :
                  suggested ? colors.candidate : active || intermediate ? colors.highlight : nextStep || radial ? colors.line : colors.border,
                borderWidth, borderStyle: suggested ? 'dashed' : 'solid',
                opacity: pressed ? 0.78 : 1, zIndex: moving ? 2 : 1 },
              filled && styles.centerNode, compact && { paddingHorizontal: padding, borderRadius: Math.min(6, nodeHeight * 0.24) }, moving && styles.moving]}>
              {filled && !radial && <View aria-hidden style={styles.centerMarker}>
                <Ionicons name="leaf-outline" color={ink} size={12} />
                <Text maxFontSizeMultiplier={1.1} style={[styles.centerLabel, { color: ink }]}>中心</Text>
              </View>}
              {showLabel && <Text maxFontSizeMultiplier={1.28} numberOfLines={linesPerLabel} style={[styles.nodeText, { color: ink }, filled && styles.centerText,
                parent && styles.clusterText, (wide || (nested && filled)) && { fontSize, lineHeight }]}>{labelText}</Text>}
              {alternate && <View aria-hidden pointerEvents="none" style={[styles.pin, styles.forkPin, { backgroundColor: colors.bundle, borderColor: colors.line }]}>
                <Ionicons name="git-branch-outline" size={10} color={colors.ink} />
              </View>}
              {canExtend ? <View aria-hidden pointerEvents="none" testID="studio-map-continuation-mark"
                style={[styles.pin, styles.trailingPin, { backgroundColor: active ? colors.center : colors.bundle,
                  borderColor: active ? colors.art : colors.line }]}>
                <Ionicons name="add" size={12} color={active ? colors.onCenter : colors.ink} />
              </View> : active && !compact && !filled && !suggested && !arrange && <View aria-hidden pointerEvents="none"
                style={[styles.pin, styles.trailingPin, { backgroundColor: colors.center, borderColor: colors.art }]}>
                <Ionicons name="checkmark" size={10} color={colors.onCenter} />
              </View>}
              {arrange && <Ionicons aria-hidden name="move-outline" size={12} color={ink} style={styles.handle} />}
            </Pressable>;
          })}
          {folded && <Pressable ref={foldedButton} accessibilityRole="button" testID="studio-map-folded-branch"
            accessibilityLabel={`「${folded.group.title}」の続き ${folded.count}件を開く`}
            onPress={() => { if (!dragged.current) onMore(visibleIds, folded.group.id); dragged.current = false; }} onPressIn={() => { dragged.current = false; }}
            style={({ pressed }) => [styles.node, styles.bundle, { left: folded.slot.x - folded.slot.width / 2,
              top: folded.slot.y - folded.slot.height / 2, width: folded.slot.width, height: folded.slot.height,
              borderColor: colors.line, backgroundColor: colors.bundle }, pressed && styles.pressed]}>
            <View style={styles.bundleCount} aria-hidden><Ionicons name="layers-outline" size={12} color={colors.ink} />
              <Text maxFontSizeMultiplier={1.18} style={[styles.moreCount, { color: colors.ink }]}>+{folded.count}</Text></View>
            <Text maxFontSizeMultiplier={1.15} numberOfLines={2} style={[styles.bundleText, { color: colors.ink }]}>{folded.group.title}</Text>
          </Pressable>}
      </Animated.View>}
    </View>
    <View pointerEvents="box-none" style={styles.top}>
      <View pointerEvents="box-none" style={styles.topLeading}>
        {back && <Pressable accessibilityRole="button" accessibilityLabel="前の中心へ戻る" accessibilityHint={back.title} onPress={back.onPress}
          style={({ pressed }) => [styles.mapButton, styles.backButton, { maxWidth: Math.max(54, Math.min(170, width * 0.37)),
            backgroundColor: colors.node, borderColor: colors.border }, pressed && styles.pressed]}>
          <Ionicons name="chevron-back" size={15} color={colors.ink} />
          {!compactTools && <Text maxFontSizeMultiplier={1.15} numberOfLines={1}
            style={[styles.buttonText, styles.backTitle, { color: colors.ink }]}>{back.title}</Text>}
        </Pressable>}
        {!arrange && showMore ? <Pressable ref={moreButton} accessibilityRole="button" accessibilityLabel={`${groups ? moreTitle : '地図にないメモ'} ${hidden}件を探す`}
          accessibilityHint={groups ? '中心とつながる枝からメモを探せます' : '選んだメモを今の地図に表示できます'}
          onPress={() => onMore(visibleIds)}
          style={({ pressed }) => [styles.mapButton, styles.more, { backgroundColor: colors.node, borderColor: colors.border }, pressed && styles.pressed]}>
          {(!back || width >= 350 || compactTools) && <Ionicons name={groups ? 'git-branch-outline' : 'list-outline'} size={15} color={colors.ink} />}
          {!compactTools && <Text maxFontSizeMultiplier={1.1} style={[styles.buttonText, { color: colors.ink }]}>{moreTitle}</Text>}
          <Text maxFontSizeMultiplier={1.1} style={[styles.moreCount, { color: colors.ink }]}>+{hidden}</Text>
        </Pressable> : graph?.scope === 1 && <Text pointerEvents="none" style={[styles.caption, { color: colors.ink }]}>つながりはまだありません</Text>}
        {branch && zoomStatus}
        {branch && hasForks && <Pressable ref={branch.forksButton} accessibilityRole="button" accessibilityLabel="途中の分かれ道を開く"
          onPress={branch.onForks} style={({ pressed }) => [styles.mapButton, styles.forksButton,
            { backgroundColor: colors.node, borderColor: colors.border }, pressed && styles.pressed]}>
          <Ionicons aria-hidden name="git-branch-outline" size={17} color={colors.ink} />
          {showForkLabel && <Text maxFontSizeMultiplier={1.15} style={[styles.buttonText, { color: colors.ink }]}>分かれ道</Text>}
        </Pressable>}
      </View>
      {branch ? <Pressable ref={branch.button} testID="studio-map-branch-return" accessibilityRole="button"
        accessibilityLabel={branch.returnToMap ? '開いている枝をたたむ' : '一段手前の枝へ戻る'}
        accessibilityHint={`「${branch.returnTitle}」に戻ります`} {...(Platform.OS === 'web' ? { 'aria-describedby': branchReturnTitleId } : undefined)}
        onPress={branch.onClose} style={({ pressed }) => [styles.mapButton, styles.backButton,
          { maxWidth: Math.max(72, Math.min(175, width * 0.38)), backgroundColor: colors.bundle, borderColor: colors.border }, pressed && styles.pressed]}>
        <Ionicons name="chevron-back" size={15} color={colors.ink} aria-hidden />
        <Text nativeID={branchReturnTitleId} maxFontSizeMultiplier={1.15} numberOfLines={1}
          style={[styles.buttonText, styles.backTitle, { color: colors.ink }]}>{branch.returnTitle}</Text>
      </Pressable> : wide ? zoomStatus
        : onDepth && <Pressable accessibilityRole="button" {...buttonSelectionProps(expanded)}
        accessibilityLabel={expanded ? '直接のつながりに戻す' : '2つ先まで見る'} onPress={onDepth}
        style={({ pressed }) => [styles.mapButton, { backgroundColor: expanded ? colors.bundle : colors.node, borderColor: expanded ? colors.highlight : colors.border },
          pressed && styles.pressed]}>
        <Ionicons aria-hidden name={expanded ? 'checkmark' : 'git-branch-outline'} size={15} color={colors.ink} />
        <Text maxFontSizeMultiplier={1.15} style={[styles.buttonText, { color: colors.ink }]}>{expanded ? '2つ先' : '枝の先'}</Text>
      </Pressable>}
    </View>
    {!arrange && <View pointerEvents="box-none" style={styles.bottom}>
      {onAtlas && <Pressable ref={atlasButton} accessibilityRole="button" accessibilityLabel="庭の全体図を開く" onPress={onAtlas}
        style={({ pressed }) => [styles.mapButton, styles.atlasButton, { backgroundColor: colors.node, borderColor: colors.border }, pressed && styles.pressed]}>
        <Ionicons aria-hidden name="git-branch-outline" color={colors.ink} size={16} />
        <Text maxFontSizeMultiplier={1.15} style={[styles.buttonText, { color: colors.ink }]}>全体図</Text>
      </Pressable>}
      {hasCandidates && <View pointerEvents="none" style={styles.key}><View style={[styles.keyLine, { borderTopColor: colors.candidate }]} />
        <Text style={[styles.keyText, { color: colors.ink }]}>未保存の候補</Text>
      </View>}
      <View style={[styles.controls, { backgroundColor: colors.node, borderColor: colors.border }]}>
        <IconButton label="地図を縮小" icon="remove" color={colors.ink} background="transparent" disabled={viewScale <= minScale} onPress={() => zoom(1 / 1.25)} />
        <IconButton label="地図を拡大" icon="add" color={colors.ink} background="transparent" disabled={viewScale >= maxScale} onPress={() => zoom(1.25)} />
        {moved && <IconButton label="地図を画面に合わせる" icon="scan-outline" color={colors.ink} background="transparent" onPress={() => set(initialCamera)} />}
        {fullScreen && <IconButton label={fullScreen.label} icon={fullScreen.active ? 'contract-outline' : 'expand-outline'} color={colors.ink}
          background="transparent" onPress={fullScreen.onPress} />}
      </View>
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  canvas: { flex: 1, minHeight: 0, overflow: 'hidden', position: 'relative', borderRadius: 16, borderWidth: 1, userSelect: 'none' },
  hidden: { display: 'none' },
  gestureSurface: { ...StyleSheet.absoluteFillObject, ...Platform.select({ web: { touchAction: 'none' } }) },
  node: { position: 'absolute', paddingHorizontal: 6, justifyContent: 'center', alignItems: 'center', borderRadius: 10 },
  centerNode: { borderRadius: 12 },
  pin: { position: 'absolute', top: -6, width: 17, height: 17, borderRadius: 9, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center' },
  trailingPin: { right: -4 },
  forkPin: { left: -4 },
  handle: { position: 'absolute', top: 4, right: 5, opacity: 0.63 },
  moving: { boxShadow: '0px 7px 14px rgba(21, 42, 31, 0.28)' },
  centerMarker: { flexDirection: 'row', alignItems: 'center', gap: 3, marginBottom: 3 },
  centerLabel: { fontSize: 10, fontWeight: '700', lineHeight: 13 },
  nodeText: { fontSize: 13, lineHeight: 17, fontWeight: '700', textAlign: 'center' },
  centerText: { fontSize: 17, lineHeight: 21, fontFamily: theme.fonts.serif },
  clusterText: { fontSize: 12, lineHeight: 15 },
  bundle: { gap: 1, zIndex: 1, borderWidth: 1 },
  bundleCount: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  bundleText: { fontSize: 11, lineHeight: 13, fontWeight: '700', textAlign: 'center' },
  top: { position: 'absolute', top: 6, left: 7, right: 7, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  topLeading: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1, minWidth: 0 },
  mapButton: { minHeight: 44, borderRadius: 9, borderWidth: 1, paddingHorizontal: 7, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
  buttonText: { fontSize: 12, fontWeight: '700', lineHeight: 16 },
  more: { gap: 5 },
  moreCount: { fontSize: 11, fontWeight: '600', lineHeight: 14, opacity: 0.83 },
  backButton: { minWidth: 44, flexShrink: 1 },
  forksButton: { minWidth: 44 },
  backTitle: { flexShrink: 1 },
  pressed: { opacity: 0.7 },
  bottom: { position: 'absolute', bottom: 7, left: 8, right: 7, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 5 },
  atlasButton: { paddingHorizontal: 9 },
  caption: { fontSize: 12, lineHeight: 18, paddingHorizontal: 3 },
  wideLabel: { fontSize: 12, lineHeight: 17, fontWeight: '700', paddingVertical: 5, paddingHorizontal: 8, borderRadius: 8 },
  key: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, gap: 4, paddingBottom: 8 },
  keyLine: { width: 15, borderTopWidth: 2, borderStyle: 'dashed' },
  keyText: { fontSize: 11, lineHeight: 15, fontWeight: '600', flexShrink: 1 },
  controls: { flexDirection: 'row', marginLeft: 'auto', borderWidth: 1, borderRadius: 9 },
});
