import * as React from 'react';
import { Text, View } from 'react-native';
import type { MapIndex } from '../domain/plus/map';
import type { AtlasGroup, RadialGroup } from '../domain/plus/studioAtlas';
import { toSeedSnippet } from '../utils/seedText';
import { StudioAtlasMindMap } from './StudioAtlasMindMap';
import { StudioNoteList } from './StudioNoteList';
import { StudioAction, StudioRow, StudioSegments, studioStyles } from './StudioUI';

const pageSize = 6;

export function StudioBranchBrowser({ index, centerId, groups, visible, initialGroup, selected, details, onReveal, forks = false }: {
  index: MapIndex; centerId: string; groups: readonly RadialGroup[]; visible: ReadonlySet<string>; initialGroup?: string;
  selected: string; details: ReadonlyMap<string, string>; onReveal: (id: string) => void; forks?: boolean;
}) {
  const [filter, setFilter] = React.useState<'hidden' | 'all'>(forks ? 'all' : 'hidden');
  const [groupId, setGroup] = React.useState(initialGroup);
  const [search, setSearch] = React.useState(false);
  const [limit, setLimit] = React.useState(pageSize);
  const group = groups.find(({ id }) => id === groupId);
  const sourceGroups = group ? [group] : groups;
  const total = sourceGroups.reduce((count, entry) => count + entry.seedIds.length, 0);
  const hidden = sourceGroups.reduce((count, entry) => count + entry.seedIds.filter((id) => !visible.has(id)).length, 0);
  const filtered = React.useMemo(() => groups.flatMap((entry) => {
    const seedIds = filter === 'all' ? entry.seedIds : entry.seedIds.filter((id) => !visible.has(id));
    return seedIds.length ? [{ ...entry, seedIds }] : [];
  }), [filter, groups, visible]);
  const ids = filtered.filter(({ id }) => !group || id === group.id).flatMap(({ seedIds }) => seedIds);
  const entries: AtlasGroup[] = group ? ids.slice(0, limit).map((id) => ({ id, kind: 'direct', title: toSeedSnippet(index.byId.get(id)!, 56), seedIds: [id] })) : filtered;

  function changeGroup(next?: string) {
    setGroup(next); setLimit(pageSize); setSearch(false);
  }

  if (forks && !group) return <>
    {groups.slice(0, limit).map((entry) => <StudioRow key={entry.id} title={entry.title} detail={`${entry.seedIds.length}件`}
      icon="git-branch-outline" label={`「${entry.title}」の分かれ道を開く`} onPress={() => changeGroup(entry.id)} />)}
    {groups.length > limit && <StudioAction label="ほかの分かれ道を表示" icon="add" onPress={() => setLimit((value) => value + pageSize)} />}
  </>;

  return <>
    {group && (!forks || groups.length > 1) && <View style={studioStyles.row}>
      <StudioAction label={forks ? '分かれ道の一覧に戻る' : '枝の地図に戻る'} title={forks ? '分かれ道' : '枝'} icon="chevron-back" onPress={() => changeGroup()} />
      {!forks && <Text accessibilityRole="header" style={[studioStyles.subtitle, studioStyles.grow]}>{group.title}</Text>}
    </View>}
    {!forks && <StudioSegments label="つながるメモの表示範囲" value={filter} onChange={(next) => { setFilter(next); setLimit(pageSize); }} items={[
      { id: 'hidden', label: `未表示 ${hidden}件` }, { id: 'all', label: `すべて ${total}件` },
    ]} />}
    {search ? <>
      <StudioAction label="枝の図に戻る" icon="git-branch-outline" onPress={() => setSearch(false)} />
      <StudioNoteList index={index} selected={selected} scope={ids} details={details} onPick={onReveal}
        hint="今の中心からたどれるメモを地図に表示します" mapLabel="地図に表示" />
    </> : <>
      <StudioAtlasMindMap index={index} centerId={group?.anchorId ?? centerId} groups={entries} count={ids.length}
        countLabel={group ? 'この枝のメモ' : '枝にあるメモ'} originLabel={forks ? '分かれ道' : undefined} limit={limit} notes={!!group}
        onOpen={(entry) => group ? onReveal(entry.id) : changeGroup(entry.id)} onSearch={() => setSearch(true)} />
      {(group ? ids.length : entries.length) > limit && <StudioAction label={group ? 'ほかのメモを表示' : 'ほかの枝を表示'} icon="add" onPress={() => setLimit((value) => value + pageSize)} />}
    </>}
  </>;
}
