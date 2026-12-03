import { Ionicons } from '@expo/vector-icons';
import * as React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { connectionId } from '../data/gardenModel';
import type { MapIndex } from '../domain/plus/map';
import { radialForks, type RadialNeighbor } from '../domain/plus/studioGraph';
import type { Seed } from '../domain/types';
import { toSeedSnippet } from '../utils/seedText';
import { buttonSelectionProps, focusControl } from './PlusUI';
import { StudioAction, studioColors, studioStyles } from './StudioUI';

export const routePageSize = 12;
const forkPageSize = 5;
const port = 23;
const trunkWidth = 24;
const branchWidth = 18;
const branchLine = '#64816e';

function ForkNotes({ index, from, notes, onPick }: {
  index: MapIndex; from: Seed; notes: readonly RadialNeighbor[]; onPick: (from: string, id: string) => void;
}) {
  const [limit, setLimit] = React.useState(1);
  const firstNewNote = React.useRef<View>(null);
  const title = toSeedSnippet(from, 55);
  const shown = notes.slice(0, limit);

  return <View style={styles.forks}>
    {shown.map(({ id }, i) => {
      const seed = index.byId.get(id)!;
      const name = toSeedSnippet(seed, 55);
      return <React.Fragment key={id}>
        <View style={styles.row}>
          <View aria-hidden pointerEvents="none" style={styles.branchPort}>
            {i > 0 && <View style={[styles.branchStem, styles.above]} />}
            {i < shown.length - 1 && <View style={[styles.branchStem, styles.below]} />}
            <View style={[styles.branchArm, i > 0 && styles.shortArm]} />
          </View>
          <Pressable ref={i === limit - forkPageSize ? firstNewNote : undefined}
            accessibilityRole="button" testID="studio-route-fork-note" accessibilityLabel={`「${title}」から「${name}」へ`} onPress={() => onPick(from.id, id)}
            style={({ pressed }) => [styles.note, styles.branchNote, pressed && studioStyles.quiet]}>
            <Text numberOfLines={2} maxFontSizeMultiplier={1.3} style={styles.noteTitle}>{name}</Text>
          </Pressable>
        </View>
        {i === 0 && notes.length > 1 && <View style={styles.row}>
          <View aria-hidden pointerEvents="none" style={styles.branchPort}>{limit > 1 && <View style={[styles.branchStem, styles.entire]} />}</View>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: limit > 1 }}
            accessibilityLabel={limit > 1 ? `「${title}」のほかの枝をたたむ` : `「${title}」のほかの枝 ${notes.length - 1}件を表示`}
            onPress={() => setLimit(limit > 1 ? 1 : 1 + forkPageSize)} style={({ pressed }) => [styles.more, pressed && studioStyles.quiet]}>
            <Ionicons aria-hidden name={limit > 1 ? 'chevron-up' : 'add'} size={15} color={studioColors.green} />
            {limit === 1 && <Text style={styles.moreText}>{notes.length - 1}</Text>}
          </Pressable>
        </View>}
      </React.Fragment>;
    })}
    {limit > 1 && notes.length > limit && <Pressable accessibilityRole="button" accessibilityLabel={`「${title}」の残りの枝をさらに表示`}
      onPress={() => {
        setLimit((value) => value + forkPageSize);
        requestAnimationFrame(() => focusControl(firstNewNote.current));
      }} style={({ pressed }) => [styles.more, styles.moreIndented, pressed && studioStyles.quiet]}>
      <Ionicons aria-hidden name="add" size={15} color={studioColors.green} />
      <Text style={styles.moreText}>{notes.length - limit}</Text>
    </Pressable>}
  </View>;
}

export function StudioRouteDiagram({ index, path, reasons, next, onSelect, onFork }: {
  index: MapIndex; path: readonly Seed[]; reasons: ReadonlyMap<string, string | undefined>;
  next?: readonly RadialNeighbor[]; onSelect: (id: string) => void; onFork: (from: string, id: string) => void;
}) {
  const [limit, setLimit] = React.useState(routePageSize);
  const forks = React.useMemo(() => {
    const groups = next ? radialForks(index, path.map(({ id }) => id), next) : [];
    const byOrigin = new Map<string, readonly RadialNeighbor[]>(groups.map(({ from, notes }) => [from, notes]));
    if (next?.length) byOrigin.set(path.at(-1)!.id, next);
    return byOrigin;
  }, [index, path, next]);

  return <View testID="studio-route-diagram" style={styles.diagram}>
    {path.slice(0, limit).map((seed, i) => {
      const origin = i === 0;
      const current = i === path.length - 1;
      const annotation = origin ? undefined : reasons.get(connectionId(path[i - 1].id, seed.id));
      const alternatives = forks.get(seed.id);
      return <View key={seed.id}>
        {!origin && <View style={styles.reason}>{!!annotation && <Text style={studioStyles.muted}>{annotation}</Text>}</View>}
        <View style={styles.row}>
          <View aria-hidden pointerEvents="none" style={styles.routePort}>
            {!origin && <View style={[styles.routeStem, styles.above]} />}
            {!current && <View style={[styles.routeStem, styles.below]} />}
            <View style={styles.routeArm} />
            <View style={[styles.marker, (origin || current) && styles.marked]}>
              {(origin || current) && <Ionicons name={origin ? 'leaf-outline' : 'checkmark'} size={12} color="#fffdf7" />}
            </View>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={`地図で「${toSeedSnippet(seed, 55)}」を選ぶ`}
            accessibilityHint={origin ? '中心のメモ' : current ? '選んだメモ' : undefined} {...buttonSelectionProps(current)}
            onPress={() => onSelect(seed.id)} style={({ pressed }) => [styles.note, styles.mainNote, current && styles.current, pressed && studioStyles.quiet]}>
            <Text numberOfLines={2} maxFontSizeMultiplier={1.3} style={styles.noteTitle}>{toSeedSnippet(seed, 70)}</Text>
          </Pressable>
          {!!alternatives?.length && <ForkNotes index={index} from={seed} notes={alternatives} onPick={onFork} />}
        </View>
      </View>;
    })}
    {path.length > limit && <StudioAction label="経路の続きを表示" icon="chevron-down" onPress={() => setLimit((value) => value + routePageSize)} />}
  </View>;
}

const styles = StyleSheet.create({
  diagram: { width: '100%', maxWidth: 636, alignSelf: 'center', paddingVertical: 2 },
  row: { flexDirection: 'row' },
  routePort: { width: trunkWidth, alignItems: 'center' },
  routeStem: { position: 'absolute', left: 11, width: 2, backgroundColor: studioColors.green },
  routeArm: { position: 'absolute', left: 12, right: 0, top: port - 1, height: 2, backgroundColor: studioColors.green },
  above: { top: 0, height: port },
  below: { top: port, bottom: 0 },
  entire: { top: 0, bottom: 0 },
  marker: { position: 'absolute', top: port - 6, width: 12, height: 12, borderWidth: 2, borderColor: studioColors.green,
    borderRadius: 7, backgroundColor: studioColors.surface },
  marked: { top: port - 10, width: 20, height: 20, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: studioColors.green },
  note: { flex: 1, minWidth: 0, minHeight: 2 * port, justifyContent: 'center', paddingVertical: 5, paddingHorizontal: 9,
    borderWidth: 1, borderColor: studioColors.rule, borderRadius: 11 },
  mainNote: { alignSelf: 'flex-start', backgroundColor: studioColors.surface },
  current: { backgroundColor: studioColors.soft, borderColor: studioColors.green, borderWidth: 2 },
  noteTitle: { color: studioColors.text, fontSize: 14, lineHeight: 18, fontWeight: '700' },
  reason: { minHeight: 11, marginLeft: 11, paddingLeft: 12, paddingVertical: 2, borderLeftWidth: 2, borderLeftColor: studioColors.green },
  forks: { minWidth: 0, flex: 0.9, alignSelf: 'flex-start' },
  branchPort: { width: branchWidth },
  branchStem: { position: 'absolute', left: 6, width: 2, backgroundColor: branchLine },
  branchArm: { position: 'absolute', left: 0, right: 0, top: port - 1, height: 2, backgroundColor: branchLine },
  shortArm: { left: 6 },
  branchNote: { backgroundColor: studioColors.soft },
  more: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minWidth: 44, minHeight: 44, paddingHorizontal: 7, gap: 3 },
  moreIndented: { alignSelf: 'flex-start', marginLeft: branchWidth },
  moreText: { color: studioColors.green, fontWeight: '700', fontSize: 12 },
});
