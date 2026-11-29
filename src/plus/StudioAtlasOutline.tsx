import { Ionicons } from '@expo/vector-icons';
import * as React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { MapIndex } from '../domain/plus/map';
import type { AtlasGroup, studioAtlas } from '../domain/plus/studioAtlas';
import { toSeedSnippet } from '../utils/seedText';
import { focusControl } from './PlusUI';
import { StudioAction, studioColors, studioStyles } from './StudioUI';

type Atlas = ReturnType<typeof studioAtlas>;
type PickNote = (id: string, onReturn: () => void) => void;
const batch = 12;

function outlineNotes(group: AtlasGroup, parent: Atlas['parent']) {
  if (group.kind !== 'branch') return group.seedIds.map((id) => ({ id, level: 0 }));
  const children = new Map<string, string[]>();
  for (const id of group.seedIds.slice(1)) {
    const via = parent.get(id)!;
    const peers = children.get(via) ?? [];
    peers.push(id);
    children.set(via, peers);
  }
  const notes: { id: string; level: number }[] = [];
  const stack = [...children.get(group.seedIds[0]) ?? []].reverse().map((id) => ({ id, level: 0 }));
  while (stack.length) {
    const note = stack.pop()!;
    notes.push(note);
    for (const id of [...children.get(note.id) ?? []].reverse()) stack.push({ id, level: note.level + 1 });
  }
  return notes;
}

function OutlineNote({ index, id, onPick, center, count, level = 0 }: {
  index: MapIndex; id: string; onPick: PickNote; center?: boolean; count?: number; level?: number;
}) {
  const button = React.useRef<View>(null);
  const title = toSeedSnippet(index.byId.get(id)!, 70);
  return <Pressable ref={button} accessibilityRole="button" accessibilityLabel={`「${title}」のメモを開く`}
    accessibilityHint={center ? '中心のメモ' : count ? `枝の先に${count}件のメモ` : undefined}
    onPress={() => onPick(id, () => focusControl(button.current))}
    style={({ pressed }) => [styles.row, { marginLeft: Math.min(level, 3) * 12 }, pressed && studioStyles.quiet]}>
    <Ionicons name={center ? 'locate-outline' : 'document-text-outline'} size={16} color={studioColors.green} aria-hidden />
    <Text numberOfLines={2} style={[styles.title, center && styles.groupTitle]}>{title}</Text>
    {count ? <Text style={styles.count}>{count}件</Text> : <Ionicons name="chevron-forward" size={14} color={studioColors.green} aria-hidden />}
  </Pressable>;
}

function OutlineGroup({ group, index, parent, onPick }: { group: AtlasGroup; index: MapIndex; parent: Atlas['parent']; onPick: PickNote }) {
  const [open, setOpen] = React.useState(false);
  const [limit, setLimit] = React.useState(batch);
  const notes = React.useMemo(() => open ? outlineNotes(group, parent) : [], [group, open, parent]);
  const branch = group.kind === 'branch';
  const label = `「${group.title}」の${branch ? '枝' : 'まとまり'}を${open ? 'たたむ' : '開く'}`;
  const icon = <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={17} color={studioColors.green} aria-hidden />;
  const toggle = () => setOpen((value) => !value);
  if (group.seedIds.length === 1) return <View style={styles.group}><OutlineNote index={index} id={group.seedIds[0]} onPick={onPick} /></View>;
  return <View style={styles.group}>
    {branch ? <View style={styles.branchHeader}>
      <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }} onPress={toggle}
        style={({ pressed }) => [styles.disclosure, open && styles.open, pressed && studioStyles.quiet]}>{icon}</Pressable>
      <OutlineNote index={index} id={group.seedIds[0]} count={group.seedIds.length - 1} onPick={onPick} />
    </View> : <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: open }} onPress={toggle}
      style={({ pressed }) => [styles.row, open && styles.open, pressed && studioStyles.quiet]}>
      {icon}<Text numberOfLines={2} style={[styles.title, styles.groupTitle]}>{group.title}</Text>
      <Text style={styles.count}>{group.seedIds.length}件</Text>
    </Pressable>}
    {open && <View style={styles.children}>
      {notes.slice(0, limit).map(({ id, level }) => <OutlineNote key={id} index={index} id={id} level={level} onPick={onPick} />)}
      {notes.length > limit && <StudioAction label={`「${group.title}」の続きのメモを表示`} title={`ほか ${notes.length - limit}件`} icon="add"
        onPress={() => setLimit((value) => value + batch)} />}
    </View>}
  </View>;
}

function OutlineGroups({ groups, index, parent, onPick }: { groups: AtlasGroup[]; index: MapIndex; parent: Atlas['parent']; onPick: PickNote }) {
  const [limit, setLimit] = React.useState(batch);
  return <>
    {groups.slice(0, limit).map((group) => <OutlineGroup key={group.id} group={group} index={index} parent={parent} onPick={onPick} />)}
    {groups.length > limit && <StudioAction label="残りのまとまりを表示" title={`ほか ${groups.length - limit}組`} icon="add"
      onPress={() => setLimit((value) => value + batch)} />}
  </>;
}

export function StudioAtlasOutline({ index, centerId, atlas, onPick }: { index: MapIndex; centerId: string; atlas: Atlas; onPick: PickNote }) {
  return <View style={styles.outline} testID="studio-atlas-outline">
    <View style={[styles.group, styles.origin]}><OutlineNote index={index} id={centerId} center onPick={onPick} /></View>
    <OutlineGroups groups={atlas.nearby} index={index} parent={atlas.parent} onPick={onPick} />
    {atlas.apart.length > 0 && <>
      <Text accessibilityRole="header" style={styles.sectionTitle}>別のまとまり</Text>
      <OutlineGroups groups={atlas.apart} index={index} parent={atlas.parent} onPick={onPick} />
    </>}
  </View>;
}

const styles = StyleSheet.create({
  outline: { gap: 6 },
  sectionTitle: { marginTop: 7, marginHorizontal: 4, color: studioColors.green, fontSize: 13, lineHeight: 19, fontWeight: '700' },
  group: { backgroundColor: studioColors.surface, borderRadius: 11, borderWidth: 1, borderColor: studioColors.rule, overflow: 'hidden' },
  origin: { backgroundColor: studioColors.soft, borderColor: '#c1d2bf' },
  branchHeader: { flexDirection: 'row', alignItems: 'stretch' },
  disclosure: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRightWidth: 1, borderColor: studioColors.rule },
  open: { backgroundColor: studioColors.soft },
  row: { flexGrow: 1, flexShrink: 1, minWidth: 0, minHeight: 46, paddingHorizontal: 9, paddingVertical: 5, gap: 7,
    flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1, minWidth: 0, color: studioColors.text, fontSize: 14, lineHeight: 20 },
  groupTitle: { fontWeight: '700' },
  count: { color: studioColors.green, fontSize: 12, lineHeight: 17, fontWeight: '700' },
  children: { marginLeft: 21, marginRight: 7, marginBottom: 5, paddingLeft: 4, borderLeftWidth: 2, borderColor: '#bacbb8' },
});
