import { Ionicons } from '@expo/vector-icons';
import * as React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { connectionId } from '../data/gardenModel';
import type { StudioConstellationName, StudioPlacement, StudioPreferences } from '../domain/plus/contracts';
import type { Suggestion } from '../domain/plus/insights';
import type { MapIndex } from '../domain/plus/map';
import { radialGroups } from '../domain/plus/studioAtlas';
import { radialBranch, radialForks, radialNeighbors } from '../domain/plus/studioGraph';
import type { Seed } from '../domain/types';
import { showConfirm } from '../utils/confirm';
import { triggerLightFeedback, triggerSuccessFeedback } from '../utils/feedback';
import { toSeedSnippet } from '../utils/seedText';
import { buttonSelectionProps, focusControl } from './PlusUI';
import { StudioBranchBrowser } from './StudioBranchBrowser';
import { StudioConstellations, constellationPalettes, type SaveConstellationName } from './StudioConstellations';
import { StudioMapCanvas, mapPalettes } from './StudioMapCanvas';
import { StudioMapConnector } from './StudioMapConnector';
import { StudioAtlas, type StudioAtlasView } from './StudioAtlas';
import { StudioMaterialAction, type StudioMaterials } from './StudioMaterials';
import { StudioNoteList } from './StudioNoteList';
import { StudioMapPreview, StudioSkyPreview } from './StudioPreviews';
import { routePageSize, StudioRouteDiagram } from './StudioRouteDiagram';
import { IconButton, StudioAction, StudioSegments, StudioTitle, studioColors, studioStyles, type StudioIcon } from './StudioUI';

const layouts = [
  { id: 'radial', label: 'マップ', accessibilityLabel: 'マインドマップ', preview: <StudioMapPreview mode="local" /> },
  { id: 'constellation', label: '星座', preview: <StudioSkyPreview /> },
  { id: 'list', label: '一覧', accessibilityLabel: 'つながり一覧', preview: <StudioMapPreview mode="list" /> },
] as const;
const noPlacements: readonly StudioPlacement[] = [];

function DockButton({ label, text, icon, onPress, primary, focusRef }: {
  label: string; text: string; icon: StudioIcon; onPress: () => void; primary?: boolean; focusRef?: React.Ref<View>;
}) {
  return <Pressable ref={focusRef} accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
    style={({ pressed }) => [styles.dockButton, primary && styles.dockPrimary, pressed && studioStyles.quiet]}>
    <Ionicons name={icon} size={16} color={primary ? '#fffdf7' : studioColors.green} />
    <Text maxFontSizeMultiplier={1.4} style={[styles.dockText, primary && studioStyles.onPrimary]}>{text}</Text>
  </Pressable>;
}

type Drawer = 'atlas' | 'nearby' | 'forks' | 'relations' | 'path' | 'actions' | 'settings' | 'connect';
type BranchPosition = { path: readonly string[]; visit: number };
type BranchReturn = { branch?: BranchPosition; selectedId: string };
type OpenBranch = BranchPosition & { previous?: readonly BranchReturn[] };
type Arrangement = {
  centerId: string; selectedId: string; expanded: boolean; wasFullScreen: boolean;
  initial: readonly StudioPlacement[]; points: StudioPlacement[]; history: StudioPlacement[][];
};

function savedRelations(edges: MapIndex['edges'], seedId: string) {
  return new Map(edges.flatMap((edge) => {
    if (edge.note && edge.aSeedId === seedId) return [[edge.bSeedId, edge.note] as const];
    if (edge.note && edge.bSeedId === seedId) return [[edge.aSeedId, edge.note] as const];
    return [];
  }));
}

export function StudioMapPanel({ index, center, selected: mapSelection, settings, hints, preview, immersive, initialAtlas, startExpanded, back, onImmersive,
  onSearch, onGuide, onSettings, onSelect, onFocus, onRead, onAI, onReview, onWrite, onConnect, onAtelier, materials, canArrange, editRequest, placement, onSavePlacement,
  constellationNames, onSaveConstellationName }: {
  index: MapIndex; center: Seed; selected: Seed; settings: StudioPreferences; hints: readonly Suggestion[];
  preview?: { kind: 'suggestions' | 'connection'; label: string; emphasisId?: string; onClose: () => void };
  immersive: boolean; initialAtlas?: boolean; startExpanded?: boolean; back?: { title: string; onPress: () => void }; onImmersive: (next: boolean) => void;
  onSearch: (onReturn: () => void) => void; onGuide: (onReturn: () => void) => void; onSettings: (patch: Partial<StudioPreferences>) => void;
  onSelect: (id: string) => void; onFocus: (id: string, selectId?: string) => void;
  onRead: (id: string, onReturn?: () => void, backLabel?: string) => void; onAI: (id: string) => void;
  onReview: (suggestion: Suggestion) => void; onWrite: (id: string) => void; onAtelier?: (id: string, materials?: string[]) => void;
  onConnect: (from: string, to: string, reason: string) => Promise<string | undefined>;
  materials?: StudioMaterials;
  canArrange: boolean; editRequest: number; placement?: readonly StudioPlacement[];
  onSavePlacement: (id: string, next: StudioPlacement[], expected: readonly StudioPlacement[]) => Promise<string | undefined>;
  constellationNames?: readonly StudioConstellationName[]; onSaveConstellationName?: SaveConstellationName;
}) {
  const { width, height, fontScale } = useWindowDimensions();
  const compact = width <= 350 || height < 620;
  const preferList = fontScale > (compact ? 1.3 : 1.45) || height < 520;
  const canEditMap = canArrange && !preview && height >= 520;
  const [arrangement, setArrangement] = React.useState<Arrangement>();
  const [arrangeNotice, setArrangeNotice] = React.useState<string>();
  const [saving, setSaving] = React.useState(false);
  const saveLock = React.useRef(false);
  const requestHandled = React.useRef(editRequest);
  const editing = Boolean(arrangement && arrangement.centerId === center.id && canEditMap);
  const requestedLayout = preview ? 'radial' : settings.layout;
  const layout = editing ? 'radial' : preferList && requestedLayout === 'radial' ? 'list' : requestedLayout;
  const selected = editing && arrangement ? index.byId.get(arrangement.selectedId) ?? center : mapSelection;
  const [expandedViews, setExpandedViews] = React.useState<string[]>(() => startExpanded ? [JSON.stringify(['garden', center.id])] : []);
  const [openBranches, setOpenBranches] = React.useState<ReadonlyMap<string, OpenBranch>>(() => new Map());
  const [overviewRoute, setOverviewRoute] = React.useState<readonly string[]>();
  const branchVisit = React.useRef(0);
  const viewKey = preview?.kind ?? 'garden';
  const depthKey = JSON.stringify([viewKey, center.id]);
  const expandedInMap = expandedViews.includes(depthKey);
  const expanded = editing && arrangement ? arrangement.expanded : expandedInMap;
  const [drawer, setDrawer] = React.useState<Drawer | undefined>(initialAtlas ? 'atlas' : undefined);
  const [atlasView, setAtlasView] = React.useState<StudioAtlasView>('overview');
  const [visibleNotes, setVisibleNotes] = React.useState<ReadonlySet<string>>(() => new Set());
  const [nearbyFilter, setNearbyFilter] = React.useState<'hidden' | 'all'>('hidden');
  const [branchStart, setBranchStart] = React.useState<string>();
  const [savedBranch, setSavedBranch] = React.useState<{ center: string; from: string; to: string }>();
  const [recentLinkedNote, setRecentLinkedNote] = React.useState<string>();
  const [linkedSeed, setLinkedSeed] = React.useState<string>();
  const [fitRequest, setFitRequest] = React.useState(0);
  const closeButton = React.useRef<View>(null);
  const readButton = React.useRef<View>(null);
  const settingsButton = React.useRef<View>(null);
  const relationButton = React.useRef<View>(null);
  const menuButton = React.useRef<View>(null);
  const pathButton = React.useRef<View>(null);
  const searchButton = React.useRef<View>(null);
  const guideButton = React.useRef<View>(null);
  const connectButton = React.useRef<View>(null);
  const atlasButton = React.useRef<View>(null);
  const moreButton = React.useRef<View>(null);
  const foldedButton = React.useRef<View>(null);
  const forksButton = React.useRef<View>(null);
  const openBranchButton = React.useRef<View>(null);
  const closeBranchButton = React.useRef<View>(null);
  const nextBranchNote = React.useRef<View>(null);
  const endArrangeButton = React.useRef<View>(null);
  const wasEditing = React.useRef(false);
  const restoreFocus = React.useRef<View>(null);
  const atCenter = center.id === selected.id;
  const neighbors = React.useMemo(() => [...index.adjacent.get(selected.id) ?? []], [index.adjacent, selected.id]);
  const canOpenLinkedStars = !preview && canArrange && neighbors.length > 0;
  const routeVia = savedBranch?.center === center.id && savedBranch.to === selected.id &&
    index.adjacent.get(center.id)?.has(savedBranch.from) && index.adjacent.get(savedBranch.from)?.has(savedBranch.to) ? savedBranch.from : undefined;
  const routeTarget = routeVia && savedBranch?.to;
  const canOpenBranch = layout === 'radial' && !editing && !preview;
  const storedBranch = canOpenBranch ? openBranches.get(center.id) : undefined;
  const branchNotes = React.useMemo(() => storedBranch ? radialBranch(index, storedBranch.path) : [], [index, storedBranch]);
  const branchPath = branchNotes.length ? storedBranch?.path : undefined;
  const branchId = branchPath?.at(-1);
  const previousView = storedBranch?.previous?.at(-1);
  const previousBranch = previousView?.branch;
  const returnPath = React.useMemo(() => {
    const path = previousBranch?.path ?? (storedBranch?.previous === undefined ? branchPath?.slice(0, -1) : undefined);
    return path && radialBranch(index, path).length ? path : undefined;
  }, [branchPath, index, previousBranch, storedBranch?.previous]);
  const returnNote = index.byId.get(returnPath?.at(-1) ?? center.id) ?? center;
  const forks = React.useMemo(() => branchPath && branchPath.length > 2 ? radialForks(index, branchPath, branchNotes) : [], [index, branchPath, branchNotes]);
  const forkParents = React.useMemo(() => new Map(forks.flatMap(({ from, notes }) => notes.map(({ id }) => [id, from] as const))), [forks]);
  const showBeyond = expanded || !!branchId;
  const local = React.useMemo(() => radialNeighbors(index, center), [center, index]);
  const neighborhood = React.useMemo(() => {
    if (branchPath) return { ...local, second: branchNotes };
    return routeTarget ? { ...local, second: local.second.map((entry) => entry.id === routeTarget ? { ...entry, via: routeVia } : entry) } : local;
  }, [branchNotes, branchPath, local, routeTarget, routeVia]);
  const branches = React.useMemo(() => preview ? undefined : radialGroups(index, center.id,
    branchPath ? { direct: [], second: branchNotes } : neighborhood), [branchNotes, branchPath, center.id, index, neighborhood, preview]);
  const secondary = React.useMemo(() => new Map(local.second.map(({ id, via }) => [id, via])), [local.second]);
  const edgeNotes = React.useMemo(() => savedRelations(index.edges, selected.id), [index.edges, selected.id]);
  const pathReasons = React.useMemo(() => new Map(index.edges.map(({ id, note }) => [id, note])), [index.edges]);
  const forkGroups = React.useMemo(() => forks.map(({ from, notes }) => ({
    id: from, anchorId: from, kind: 'branch' as const, title: toSeedSnippet(index.byId.get(from)!, 55), seedIds: notes.map(({ id }) => id),
  })), [forks, index.byId]);
  const forkDetails = React.useMemo(() => new Map([...forkParents].flatMap(([id, from]) => {
    const note = pathReasons.get(connectionId(from, id));
    return note ? [[id, note] as const] : [];
  })), [forkParents, pathReasons]);
  const nearby = React.useMemo(() => {
    const ids = [...neighborhood.direct];
    const details = savedRelations(index.edges, center.id);
    for (const { id, via } of expanded || !preview ? neighborhood.second : []) {
      ids.push(id);
      const parent = via && index.byId.get(via);
      if (parent) details.set(id, `「${toSeedSnippet(parent, 32)}」を経由`);
    }
    for (const { to } of hints) {
      if (!ids.includes(to.id)) ids.push(to.id);
      details.set(to.id, '未保存の候補');
    }
    return { ids, details };
  }, [center.id, expanded, hints, index.byId, index.edges, neighborhood, preview]);
  const hiddenNotes = React.useMemo(() => nearby.ids.filter((id) => !visibleNotes.has(id)), [nearby.ids, visibleNotes]);
  const pending = hints.find(({ to }) => to.id === selected.id);
  const overviewSelection = React.useMemo(() => canOpenBranch && overviewRoute?.[0] === center.id && overviewRoute.at(-1) === selected.id
    && overviewRoute.every((id, i) => i === 0 || index.adjacent.get(overviewRoute[i - 1])?.has(id)) ? overviewRoute : undefined,
  [canOpenBranch, center.id, index.adjacent, overviewRoute, selected.id]);

  function forkRoute(id: string) {
    const parent = forkParents.get(id);
    return parent && branchPath ? branchPath.slice(0, branchPath.indexOf(parent) + 1) : undefined;
  }

  function routeTo(id: string): readonly string[] | undefined {
    if (id === center.id) return undefined;
    if (id === selected.id && overviewSelection) return overviewSelection;
    if (branchPath) {
      const step = branchPath.indexOf(id);
      if (step > 0) return branchPath.slice(0, step + 1);
      if (branchNotes.some((note) => note.id === id)) return [...branchPath, id];
      const earlier = forkRoute(id);
      if (earlier) return [...earlier, id];
    }
    const via = id === routeTarget ? routeVia : secondary.get(id);
    if (via) return [center.id, via, id];
    if (index.adjacent.get(center.id)?.has(id)) return [center.id, id];
  }

  const selectedRoute = pending ? undefined : routeTo(selected.id);
  const pathIds = selectedRoute && (selectedRoute.length === 2 || overviewSelection || showBeyond || layout !== 'radial') ? selectedRoute : undefined;
  const path = pathIds?.map((id) => index.byId.get(id)!);
  const abbreviated = Boolean(path && path.length > (compact ? 3 : 4));
  const trailStops = path && (abbreviated ? [path[0], path.at(-2)!] : path.slice(0, -1));
  const continuations = canOpenBranch && selectedRoute ? radialBranch(index, selectedRoute) : [];
  const offeredBranch = selected.id === branchId ? 0 : continuations.length;

  function hasUnshownBranch(id: string, shown: ReadonlySet<string>) {
    if (id === branchId) return false;
    if (id === selected.id) return continuations.some((note) => !shown.has(note.id));
    const route = routeTo(id);
    return !!route && radialBranch(index, route).some((note) => !shown.has(note.id));
  }

  const relation = edgeNotes.get(pathIds?.at(-2) ?? center.id);
  const status = pending ? '未保存の候補' : atCenter ? '中心のメモ' : '選んだメモ';

  const startArrangement = React.useCallback(() => {
    if (!canEditMap || editing) return;
    const initial = placement ?? noPlacements;
    setArrangement({ centerId: center.id, selectedId: mapSelection.id, expanded: expandedInMap, wasFullScreen: immersive,
      initial, points: [...initial], history: [] });
    setArrangeNotice(undefined);
    restoreFocus.current = null;
    setDrawer(undefined); onImmersive(true);
  }, [canEditMap, center.id, editing, expandedInMap, immersive, mapSelection.id, onImmersive, placement]);

  React.useEffect(() => {
    if (requestHandled.current === editRequest) return;
    requestHandled.current = editRequest;
    startArrangement();
  }, [editRequest, startArrangement]);

  React.useEffect(() => {
    if (wasEditing.current === editing) return;
    wasEditing.current = editing;
    const frame = requestAnimationFrame(() => focusControl(editing ? endArrangeButton.current : settingsButton.current));
    return () => cancelAnimationFrame(frame);
  }, [editing]);

  function endArrangement() {
    if (arrangement) onImmersive(arrangement.wasFullScreen);
    setArrangement(undefined);
    setArrangeNotice(undefined);
  }

  function requestEndArrangement() {
    if (saveLock.current) return;
    if (!arrangement?.history.length) { endArrangement(); return; }
    showConfirm('配置の変更を破棄しますか？', '最後に保存した配置に戻ります。', [
      { text: '編集を続ける', style: 'cancel' },
      { text: '破棄する', style: 'destructive', onPress: endArrangement },
    ]);
  }

  function changePlacement(change: (before: StudioPlacement[]) => StudioPlacement[]) {
    if (saveLock.current) return;
    setArrangeNotice(undefined);
    setArrangement((before) => before && { ...before, points: change(before.points), history: [...before.history.slice(-19), before.points] });
  }

  function undoPlacement() {
    setArrangeNotice(undefined);
    setArrangement((before) => {
      const points = before?.history.at(-1);
      return before && points ? { ...before, points, history: before.history.slice(0, -1) } : before;
    });
  }

  async function saveArrangement() {
    if (!editing || !arrangement || saveLock.current) return;
    saveLock.current = true; setSaving(true);
    try {
      const failure = await onSavePlacement(arrangement.centerId, arrangement.points, arrangement.initial);
      if (failure) setArrangeNotice(failure);
      else { endArrangement(); triggerSuccessFeedback(); }
    } finally { saveLock.current = false; setSaving(false); }
  }

  React.useEffect(() => {
    if (!drawer && !restoreFocus.current) return;
    const frame = requestAnimationFrame(() => {
      focusControl(drawer ? closeButton.current : restoreFocus.current);
      if (!drawer) restoreFocus.current = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [drawer]);

  React.useEffect(() => {
    if (layout === 'constellation' && linkedSeed) setLinkedSeed(undefined);
  }, [layout, linkedSeed]);

  function open(next: Drawer, trigger = readButton.current) {
    restoreFocus.current = trigger;
    setDrawer(next);
  }

  function chooseNode(id: string, pathFromOverview?: readonly string[]) {
    if (editing) {
      setArrangement((before) => before && before.selectedId !== id ? { ...before, selectedId: id } : before);
      return;
    }
    setOverviewRoute(canOpenBranch ? pathFromOverview : undefined);
    if (layout === 'radial' && !showBeyond && secondary.has(id)) setDepth(true);
    onSelect(id);
    const suggestion = hints.find(({ to }) => to.id === id);
    if (suggestion) onReview(suggestion);
  }

  function centersOnPick(id: string) {
    if (drawer !== 'relations' || layout === 'list' || id === center.id) return false;
    return !routeTo(id) && !continuations.some((note) => note.id === id);
  }

  function setDepth(next: boolean) {
    if (editing) {
      setArrangement((before) => before && { ...before, expanded: next });
      return;
    }
    setExpandedViews((before) => next ? [...before.filter((key) => key !== depthKey).slice(-31), depthKey] : before.filter((key) => key !== depthKey));
  }

  function chooseFromDrawer(id: string) {
    setDrawer(undefined);
    restoreFocus.current = readButton.current ?? moreButton.current;
    if (centersOnPick(id)) { onFocus(id); return; }
    setFitRequest((before) => before + 1);
    if (drawer === 'relations' && selectedRoute && (branchPath || !routeTo(id)) && continuations.some((note) => note.id === id)) {
      enterBranch(selectedRoute);
      onSelect(id);
      return;
    }
    if (branchPath && id !== branchId && !branchNotes.some((note) => note.id === id)) {
      const stop = branchPath.indexOf(id);
      rememberBranch(forkRoute(id) ?? (stop > 0 ? branchPath.slice(0, stop + 1) : undefined));
      if (secondary.has(id)) setDepth(true);
    }
    chooseNode(id);
  }

  function chooseRouteFork(from: string, id: string) {
    const stop = pathIds?.indexOf(from) ?? -1;
    if (!canOpenBranch || !pathIds || stop < 0 || !index.adjacent.get(from)?.has(id)) return;
    setDrawer(undefined);
    restoreFocus.current = pathButton.current ?? readButton.current;
    setFitRequest((value) => value + 1);
    if (stop === 0) rememberBranch();
    else enterBranch(pathIds.slice(0, stop + 1));
    onSelect(id);
  }

  function toggleDepth() {
    if (expanded && pathIds && pathIds.length > 2) chooseNode(center.id);
    setDepth(!expanded);
  }

  function setBranch(branch?: OpenBranch) {
    setOverviewRoute(undefined);
    setOpenBranches((before) => {
      const next = new Map(before);
      next.delete(center.id);
      if (branch) {
        if (next.size >= 32) next.delete(next.keys().next().value!);
        next.set(center.id, branch);
      }
      return next;
    });
  }

  function rememberBranch(path?: readonly string[]) {
    setBranch(path && path.length > 1 ? { path, visit: ++branchVisit.current } : undefined);
  }

  function enterBranch(path: readonly string[]) {
    if (branchPath?.length === path.length && path.every((id, i) => id === branchPath[i])) return;
    const branch = branchPath && storedBranch ? { path: branchPath, visit: storedBranch.visit } : undefined;
    const previous = [...(branch ? storedBranch?.previous ?? [] : []).slice(-30), { branch, selectedId: selected.id }];
    setBranch({ path, previous, visit: ++branchVisit.current });
  }

  function openBranch() {
    if (!selectedRoute || !offeredBranch) return;
    triggerLightFeedback();
    enterBranch(selectedRoute);
    setFitRequest((value) => value + 1);
    requestAnimationFrame(() => focusControl(nextBranchNote.current ?? foldedButton.current ?? closeBranchButton.current));
  }

  function foldBranch() {
    if (!branchPath || !branchId) return;
    triggerLightFeedback();
    if (returnPath && previousBranch) setBranch({ ...previousBranch, previous: storedBranch?.previous?.slice(0, -1) });
    else rememberBranch(returnPath);
    const selection = previousView && index.byId.has(previousView.selectedId) ? previousView.selectedId : branchId;
    onSelect(returnPath || local.direct.includes(selection) || secondary.has(selection) ? selection : center.id);
    requestAnimationFrame(() => focusControl(openBranchButton.current ?? closeBranchButton.current ?? readButton.current));
  }

  async function connectSelected(target: string, reason: string) {
    const source = selected.id;
    const failure = await onConnect(source, target, reason);
    if (failure) return failure;
    setRecentLinkedNote(target);
    setDrawer(undefined); setFitRequest((value) => value + 1);
    restoreFocus.current = readButton.current;
    const direct = index.adjacent.get(center.id);
    if (atCenter) { if (branchPath) rememberBranch(); onSelect(target); }
    else if (direct?.has(source)) {
      if (branchPath && branchId !== source) rememberBranch();
      setSavedBranch({ center: center.id, from: source, to: target }); setDepth(true); onSelect(target);
    } else if (canOpenBranch && selectedRoute && !selectedRoute.includes(target) && !direct?.has(target)) {
      enterBranch(selectedRoute); onSelect(target);
    } else if (canOpenBranch && selectedRoute) {
      chooseFromDrawer(target);
    } else onFocus(source, target);
    triggerSuccessFeedback();
  }

  function openLinkedStars() {
    restoreFocus.current = null;
    setDrawer(undefined);
    setRecentLinkedNote(undefined);
    setLinkedSeed(selected.id);
    onSettings({ layout: 'constellation' });
  }

  const connection = { label: 'このメモのつながり', text: `つながり ${neighbors.length}件`, icon: 'git-network-outline' as const,
    onPress: () => open('relations', relationButton.current) };
  const noteAction = pending ? { label: '候補の理由を開く', text: '理由を見る', icon: 'sparkles-outline' as const, onPress: () => onReview(pending) }
    : !atCenter ? { label: 'ここを中心にする', text: offeredBranch ? '中心へ' : '中心にする', icon: 'locate-outline' as const, onPress: () => onFocus(selected.id) }
      : neighbors.length ? connection : { label: 'つながるメモを書く', text: 'つなげて書く', icon: 'add' as const, onPress: () => onWrite(selected.id) };
  const drawerTitles = {
    atlas: '庭の全体図', settings: '地図の表示設定', nearby: branches ? '続きの枝' : 'つながるメモ',
    forks: '途中の分かれ道', relations: 'メモのつながり', path: 'つながりの経路', actions: 'メモの操作',
  };
  const fullScreenLabel = immersive ? '全画面を閉じる' : '地図を全画面で開く';
  const toggleFullScreen = () => onImmersive(!immersive);

  return <View style={studioStyles.root}>
    <View style={[styles.workspace, drawer && styles.hidden]} onAccessibilityEscape={editing ? requestEndArrangement : undefined}>
      <StudioTitle title={editing ? '配置を編集' : '考えの地図'} compact={!editing && width <= 350}
        back={editing ? { label: '配置の編集をやめる', onPress: requestEndArrangement, disabled: saving, focusRef: endArrangeButton } : undefined}>
        {!editing && layout !== 'constellation' && <IconButton label="地図を検索" icon="search-outline" focusRef={searchButton}
          onPress={() => onSearch(() => focusControl(searchButton.current))} />}
        {!editing && !preview && !immersive && <IconButton label="Plusの使い方" icon="help-circle-outline" focusRef={guideButton}
          onPress={() => onGuide(() => focusControl(guideButton.current))} />}
        {!editing && !preview && <IconButton label="地図の表示設定" icon="options-outline" focusRef={settingsButton}
          onPress={() => open('settings', settingsButton.current)} />}
        {!editing && immersive && layout === 'list' && <IconButton label={fullScreenLabel} icon="contract-outline" onPress={toggleFullScreen} />}
      </StudioTitle>
      {preview && <View style={styles.previewBar}>
        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={[studioStyles.text, studioStyles.grow]}>{preview.label}</Text>
        <StudioAction label="元の画面に戻る" onPress={preview.onClose} />
      </View>}
      {!preview && !editing && !immersive && <StudioSegments label="地図の見方" items={layouts}
        value={layout} onChange={(value) => onSettings({ layout: value })} />}
      {layout !== 'list' && <View style={[styles.diagram, layout !== 'radial' && styles.hidden]}><StudioMapCanvas
        index={index} center={center} selected={selected.id} emphasisId={preview?.emphasisId ?? routeVia} route={pathIds} palette={settings.palette}
        viewKey={editing ? 'arrangement' : viewKey} neighborhood={neighborhood} fitRequest={fitRequest}
        branch={branchPath && storedBranch ? { path: branchPath, visit: storedBranch.visit, returnTitle: toSeedSnippet(returnNote, 55),
          returnToMap: !returnPath, onClose: foldBranch, button: closeBranchButton, nextNote: nextBranchNote, forks,
          onForks: () => open('forks', forksButton.current), forksButton } : undefined}
        hasUnshownBranch={canOpenBranch ? hasUnshownBranch : undefined}
        back={editing ? undefined : back} onDepth={neighborhood.second.length ? toggleDepth : undefined} moreButton={moreButton} foldedButton={foldedButton}
        fullScreen={editing ? undefined : { active: immersive, label: fullScreenLabel, onPress: toggleFullScreen }}
        placement={editing && arrangement ? arrangement.points : placement}
        arrange={editing ? { onPlace: (point) => changePlacement((before) => [
          ...before.filter(({ seedId }) => seedId !== point.seedId), ...(point.x || point.y ? [point] : []),
        ]), onReject: () => setArrangeNotice('空いている場所へ移動できます。') } : undefined}
        onAtlas={!editing && !preview ? () => open('atlas', atlasButton.current) : undefined} atlasButton={atlasButton}
        groups={branches} onMore={(visibleIds, groupId) => {
          setVisibleNotes(new Set(visibleIds));
          setBranchStart(groupId ?? branches?.find(({ anchorId }) => anchorId === branchId)?.id);
          setNearbyFilter('hidden');
          open('nearby', groupId ? foldedButton.current : moreButton.current);
        }} suggestions={hints} expanded={showBeyond} onSelect={chooseNode} />
      </View>}
      {(settings.layout === 'constellation' || layout === 'constellation') && <View style={[styles.diagram, layout !== 'constellation' && styles.hidden]}>
        <StudioConstellations index={index} centerId={center.id} palette={settings.palette}
          fullScreen={{ active: immersive, label: fullScreenLabel, onPress: toggleFullScreen }} onRead={onRead}
          names={constellationNames} initialLinkedSeed={linkedSeed} onSaveName={canArrange && !preview ? onSaveConstellationName : undefined}
          materials={materials} onMindMap={(id) => { onFocus(id); onSettings({ layout: 'radial' }); }} />
      </View>}
      {layout === 'list' && back && !editing && <View style={studioStyles.wrap}><StudioAction label="前の中心へ戻る" icon="arrow-back-outline" onPress={back.onPress} /></View>}
      {(layout === 'list' || settings.layout === 'list') && <ScrollView style={[styles.noteList, layout !== 'list' && styles.hidden]}
        contentContainerStyle={styles.listContent} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
        {layout === 'list' && !preview && <StudioAction label="庭の全体図を開く" title="庭の全体図" icon="compass-outline" plain
          focusRef={atlasButton} onPress={() => open('atlas', atlasButton.current)} />}
        <StudioNoteList index={index} selected={selected.id} onPick={chooseNode} />
      </ScrollView>}
      {editing && arrangement ? <View style={styles.dock}>
        <Text accessibilityLiveRegion="polite" style={[studioStyles.muted, arrangeNotice && styles.placementError]}>
          {arrangeNotice ?? (arrangement.history.length ? '未保存の変更があります' : 'カードをドラッグ')}
        </Text>
        <View style={studioStyles.wrap}>
          <StudioAction label="配置を保存" icon="checkmark" primary disabled={saving || !arrangement.history.length} onPress={() => void saveArrangement()} />
          <IconButton label="移動を元に戻す" icon="arrow-undo-outline" disabled={saving || !arrangement.history.length} onPress={undoPlacement} />
          <StudioAction label="自動配置に戻す" title="自動配置" icon="refresh-outline" disabled={saving || !arrangement.points.length} onPress={() => changePlacement(() => [])} />
        </View>
      </View> : layout !== 'constellation' && <View style={styles.dock} testID="studio-map-selection">
        <View style={studioStyles.row}>
          {path ? <Pressable ref={pathButton} accessibilityRole="button" accessibilityLabel="つながりの経路を開く"
            accessibilityHint={path.length > routePageSize ? `${toSeedSnippet(center, 55)}から${path.length - 1}つ先までの経路`
              : path.map((seed) => toSeedSnippet(seed, 55)).join('、')} onPress={() => open('path', pathButton.current)}
            testID="studio-map-trail" style={({ pressed }) => [styles.pathButton, pressed && studioStyles.quiet]}>
            <View style={studioStyles.grow}>
              <View aria-hidden style={styles.trail}>
                {trailStops?.map((seed, i) => <React.Fragment key={seed.id}>
                  {abbreviated && i === 1 && <Ionicons name="ellipsis-horizontal" size={12} color={studioColors.green} />}
                  <View style={styles.trailStop}>
                    <Ionicons name={i === 0 ? 'leaf-outline' : 'ellipse-outline'} size={12} color={studioColors.green} />
                    <Text numberOfLines={1} style={styles.trailLabel}>{toSeedSnippet(seed, 28)}</Text>
                    <View style={styles.trailLink} />
                  </View>
                </React.Fragment>)}
                <View style={styles.trailEnd} />
              </View>
              <Text accessibilityRole="header" numberOfLines={1} style={styles.selectionTitle}>{toSeedSnippet(selected, 70)}</Text>
            </View>
            <Ionicons aria-hidden name="chevron-forward" size={15} color={studioColors.green} />
          </Pressable> : <View style={studioStyles.grow}>
            <Text numberOfLines={1} style={styles.selectionStatus}>{compact && relation ? relation : status}</Text>
            <Text accessibilityRole="header" numberOfLines={1} style={styles.selectionTitle}>{toSeedSnippet(selected, 70)}</Text>
          </View>}
          {canOpenLinkedStars && selected.id === recentLinkedNote && <IconButton label="つながりの星座を開く" icon="sparkles-outline" onPress={openLinkedStars} />}
          <IconButton label="メモの操作" icon="ellipsis-horizontal" focusRef={menuButton} onPress={() => open('actions', menuButton.current)} />
        </View>
        {!compact && relation && <View style={styles.previewLine}>
          {relation && <Ionicons name="link-outline" size={15} color={studioColors.green} />}
          <Text style={[studioStyles.muted, studioStyles.grow]} numberOfLines={1}>{relation}</Text>
        </View>}
        <View style={styles.dockActions}>
          {offeredBranch > 0 && <DockButton primary label={`「${toSeedSnippet(selected, 55)}」の枝を開く。${offeredBranch}件`} text={`枝 +${offeredBranch}`}
            icon="git-branch-outline" focusRef={openBranchButton} onPress={openBranch} />}
          <DockButton {...noteAction} primary={!offeredBranch} focusRef={atCenter && neighbors.length ? relationButton : undefined} />
          <DockButton label="原文を開く" text="原文" icon="document-text-outline" focusRef={readButton}
            onPress={() => onRead(selected.id, () => focusControl(readButton.current))} />
          {!preview && !atCenter && <DockButton label="このメモからつなぐ" text="つなぐ" icon="git-branch-outline" focusRef={connectButton}
            onPress={() => open('connect', connectButton.current)} />}
        </View>
      </View>}
    </View>
    {drawer === 'connect' ? <View style={styles.drawer} accessibilityViewIsModal>
      <StudioMapConnector index={index} source={selected} onSave={connectSelected} onClose={() => setDrawer(undefined)} closeButton={closeButton} />
    </View> : drawer && <View style={styles.drawer} accessibilityViewIsModal onAccessibilityEscape={() => setDrawer(undefined)}>
      <View style={styles.drawerHeader}><StudioTitle title={drawerTitles[drawer]}>
        <IconButton label="地図の操作画面を閉じる" icon="close" focusRef={closeButton} onPress={() => setDrawer(undefined)} />
      </StudioTitle></View>
      {drawer === 'atlas' ? <StudioAtlas key={center.id} index={index} centerId={center.id} view={atlasView} onView={setAtlasView} onRead={onRead} materials={materials}
        onFocus={(id) => { setDrawer(undefined); onFocus(id); setFitRequest((value) => value + 1); }} /> :
      <ScrollView key={drawer} style={styles.noteList} contentContainerStyle={styles.drawerContent}
        automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
        {drawer === 'settings' && <View style={studioStyles.card}>
          <Text accessibilityRole="header" style={styles.appearanceTitle}>{layout === 'constellation' ? '星空の配色' : '地図のデザイン'}</Text>
          <View style={styles.palettes}>{(Object.keys(mapPalettes) as StudioPreferences['palette'][]).map((key) => {
            const preset = mapPalettes[key];
            const sky = layout === 'constellation' ? constellationPalettes[key] : undefined;
            const ink = sky?.ink ?? preset.ink;
            const glow = sky?.light ?? preset.highlight;
            const active = key === settings.palette;
            return <Pressable key={key} accessibilityRole="button" {...buttonSelectionProps(active)} accessibilityLabel={preset.label}
              onPress={() => onSettings({ palette: key })}
              style={({ pressed }) => [styles.palette, { backgroundColor: sky?.space ?? preset.art, borderColor: active ? glow : sky?.rule ?? preset.border },
                active && styles.activePalette, pressed && studioStyles.quiet]}>
              <Svg width={66} height={31} viewBox="0 0 80 38" pointerEvents="none" aria-hidden>
                {sky ? <>
                  <Path d="M12 11 L35 23 L53 9 L68 24" stroke={sky.light} strokeWidth="1" fill="none" />
                  <Circle cx="12" cy="11" r="2.2" fill={sky.light} /><Circle cx="35" cy="23" r="3.5" fill={sky.focus} />
                  <Circle cx="53" cy="9" r="2.4" fill={sky.light} /><Circle cx="68" cy="24" r="2" fill={sky.light} />
                </> : <>
                  <Path d="M7 12 C17 12 25 19 39 19 C53 19 60 10 72 10 M39 19 C53 19 61 28 72 28" stroke={preset.line} strokeWidth="2" fill="none" />
                  <Circle cx="7" cy="12" r="4" fill={preset.node} stroke={preset.highlight} /><Circle cx="72" cy="10" r="4" fill={preset.node} stroke={preset.highlight} />
                  <Circle cx="72" cy="28" r="4" fill={preset.candidate} />
                  <Rect x="30" y="12" rx="4" width="19" height="14" fill={preset.center} />
                </>}
              </Svg>
              <Text style={[styles.paletteLabel, { color: ink }]}>{preset.label}</Text>
              {active && <Ionicons style={styles.paletteCheck} name="checkmark-circle" size={17} color={glow} />}
            </Pressable>;
          })}</View>
          {canEditMap && <StudioAction label="マインドマップの配置を編集" title="マインドマップの配置を編集" icon="move-outline" onPress={startArrangement} />}
        </View>}
        {drawer === 'nearby' && branches && <StudioBranchBrowser index={index} centerId={center.id} groups={branches} visible={visibleNotes}
          initialGroup={branchStart} selected={selected.id} details={nearby.details} onReveal={chooseFromDrawer} />}
        {drawer === 'forks' && <StudioBranchBrowser forks index={index} centerId={center.id} groups={forkGroups} visible={visibleNotes}
          initialGroup={forkGroups.length === 1 ? forkGroups[0].id : undefined} selected={selected.id} details={forkDetails} onReveal={chooseFromDrawer} />}
        {drawer === 'nearby' && !branches && <>
          <View style={[studioStyles.card, styles.nearbySummary]}>
            <View style={studioStyles.emblem} aria-hidden><Ionicons name="locate-outline" size={20} color={studioColors.green} /></View>
            <View style={studioStyles.grow}>
              <Text style={studioStyles.subtitle} numberOfLines={2}>{toSeedSnippet(center, 45)}</Text>
              <Text style={studioStyles.muted}>選ぶと、今の地図に表示します</Text>
            </View>
          </View>
          {!preview && <StudioAction label="庭の全体図を見る" icon="compass-outline" onPress={() => setDrawer('atlas')} />}
          <StudioSegments label="つながるメモの表示範囲" value={nearbyFilter} onChange={setNearbyFilter} items={[
            { id: 'hidden', label: `図にない ${hiddenNotes.length}件` }, { id: 'all', label: `すべて ${nearby.ids.length}件` },
          ]} />
          <StudioNoteList index={index} selected={selected.id} scope={nearbyFilter === 'hidden' ? hiddenNotes : nearby.ids}
            details={nearby.details} onPick={chooseFromDrawer} hint="今の中心を保ったまま、このメモを地図に表示します" mapLabel="地図に表示" />
        </>}
        {drawer === 'relations' && <>
          <Text style={studioStyles.text}>{toSeedSnippet(selected, 55)}</Text>
          <StudioNoteList index={index} selected={selected.id} scope={neighbors} details={edgeNotes} onPick={chooseFromDrawer}
            centersOnPick={centersOnPick} hint="地図で選びます" />
        </>}
        {drawer === 'path' && path && <StudioRouteDiagram index={index} path={path} reasons={pathReasons}
          next={canOpenBranch ? continuations : undefined} onSelect={chooseFromDrawer} onFork={chooseRouteFork} />}
        {drawer === 'actions' && <View style={studioStyles.card}>
          <Text accessibilityRole="header" style={studioStyles.subtitle}>{toSeedSnippet(selected, 60)}</Text>
          {!atCenter && neighbors.length > 0 && <StudioAction label={connection.label} title={connection.text} icon={connection.icon}
            onPress={() => setDrawer('relations')} />}
          {canOpenLinkedStars && <StudioAction label="つながりの星座を開く" title="星座を開く" icon="sparkles-outline" onPress={openLinkedStars} />}
          {!preview && <StudioAction label="このメモからつなぐ" icon="git-branch-outline" onPress={() => setDrawer('connect')} />}
          <StudioAction label="つながるメモを書く" icon="add" onPress={() => { setDrawer(undefined); onWrite(selected.id); }} />
          {onAtelier && !atCenter && <StudioAction label="中心と選んだメモを作業台に置く" title="この2枚でアイデアをつくる" primary
            icon="construct-outline" onPress={() => { setDrawer(undefined); onAtelier(center.id, [center.id, selected.id]); }} />}
          {materials && selected.body.trim() && <StudioMaterialAction materials={materials} id={selected.id} onChange={() => setDrawer(undefined)} />}
          <StudioAction label="このメモの候補を探す" icon="sparkles-outline" onPress={() => { setDrawer(undefined); onAI(selected.id); }} />
        </View>}
      </ScrollView>}
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  hidden: { display: 'none' },
  diagram: { flex: 1, minHeight: 0 },
  placementError: { color: studioColors.orange },
  workspace: { flex: 1, minHeight: 0, width: '100%', maxWidth: 840, alignSelf: 'center', paddingHorizontal: 12,
    paddingTop: 6, paddingBottom: 7, gap: 7 },
  drawer: { flex: 1, minHeight: 0, width: '100%', maxWidth: 840, alignSelf: 'center' },
  drawerHeader: { paddingHorizontal: 14, paddingTop: 11, paddingBottom: 8 },
  drawerContent: { paddingHorizontal: 14, paddingBottom: 18, gap: 9 },
  nearbySummary: { flexDirection: 'row', alignItems: 'center', backgroundColor: studioColors.soft },
  noteList: { flex: 1, minHeight: 0 },
  listContent: { paddingBottom: 4 },
  dock: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: studioColors.rule, paddingHorizontal: 2, paddingTop: 3, gap: 3 },
  selectionStatus: { color: studioColors.green, fontSize: 11, lineHeight: 15, fontWeight: '700' },
  selectionTitle: { color: studioColors.text, fontSize: 17, lineHeight: 23, fontWeight: '700' },
  previewLine: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 3 },
  dockActions: { flexDirection: 'row', alignItems: 'stretch', gap: 4 },
  dockButton: { flex: 1, minWidth: 44, minHeight: 44, borderRadius: 9,
    alignItems: 'center', flexDirection: 'row', justifyContent: 'center', paddingHorizontal: 3, gap: 4 },
  dockPrimary: { flex: 1.28, backgroundColor: studioColors.green },
  dockText: { flexShrink: 1, fontSize: 12, lineHeight: 17, fontWeight: '700', color: studioColors.green, textAlign: 'center' },
  previewBar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, paddingLeft: 10,
    backgroundColor: studioColors.soft, borderRadius: 12 },
  pathButton: { flex: 1, minWidth: 0, flexDirection: 'row', minHeight: 44, alignItems: 'center', gap: 7,
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 9, backgroundColor: studioColors.soft },
  trail: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  trailStop: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, minWidth: 0, gap: 4 },
  trailLabel: { color: studioColors.green, fontSize: 11, lineHeight: 15, fontWeight: '700', flexShrink: 1 },
  trailLink: { width: 10, height: 1, backgroundColor: '#648774' },
  trailEnd: { width: 6, height: 6, borderRadius: 3, backgroundColor: studioColors.green },
  appearanceTitle: { color: studioColors.text, fontSize: 14, fontWeight: '700', lineHeight: 20, paddingHorizontal: 2 },
  palettes: { flexDirection: 'row', gap: 6 },
  palette: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 60, padding: 4, borderRadius: 11, gap: 2, borderWidth: 1 },
  activePalette: { borderWidth: 2 },
  paletteCheck: { position: 'absolute', top: 4, right: 5 },
  paletteLabel: { fontWeight: '700', fontSize: 13 },
});
