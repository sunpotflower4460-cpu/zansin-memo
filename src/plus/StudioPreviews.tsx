import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import type { CollectionRevision } from '../domain/plus/contracts';
import { craftMaterialMarks } from './StudioCraftVisuals';
import { studioColors } from './StudioUI';

type Point = readonly [number, number];
export type PreviewLink = readonly [number, number];
const mapPictures = {
  local: { points: [[22, 14], [7, 14], [40, 6], [40, 21]], links: [[0, 1], [0, 2], [0, 3]] },
  overview: { points: [[23, 14], [7, 7], [7, 22], [39, 7], [39, 22]], links: [[0, 1], [0, 2], [0, 3], [0, 4]] },
  branch: { points: [[8, 7], [23, 14], [38, 22]], links: [[0, 1], [1, 2]] },
  apart: { points: [[11, 15], [20, 7], [18, 23], [32, 9], [39, 20]], links: [[0, 1], [0, 2], [3, 4]] },
} as const satisfies Record<string, { points: readonly Point[]; links: readonly PreviewLink[] }>;
const skyPoints: readonly Point[] = [[12, 18], [25, 7], [37, 16], [28, 23]];
const skyPair: readonly Point[] = [[12, 19], [34, 8]];
const skyCenter: readonly Point[] = [[23, 13]];

function PreviewLinks({ points, links, color }: { points: readonly Point[]; links: readonly PreviewLink[]; color: string }) {
  return links.map(([i, j]) => {
    const [x, y] = points[i];
    const [otherX, otherY] = points[j];
    const length = Math.hypot(otherX - x, otherY - y);
    return <View key={`${i}-${j}`} style={[styles.link, { width: length, left: (x + otherX - length) / 2,
      top: (y + otherY) / 2, backgroundColor: color, transform: [{ rotate: `${Math.atan2(otherY - y, otherX - x)}rad` }] }]} />;
  });
}

export function StudioMapPreview({ mode }: { mode: keyof typeof mapPictures | 'list' }) {
  if (mode === 'list') return <View aria-hidden style={[styles.frame, styles.list]}>
    {[22, 17, 12].map((width, i) => <View key={width} style={[styles.listRow, i > 0 && { marginLeft: i * 4 }]}>
      <View style={styles.bullet} /><View style={[styles.textLine, { width }]} />
    </View>)}
  </View>;
  const { points, links } = mapPictures[mode];
  return <View aria-hidden style={styles.frame}>
    <PreviewLinks points={points} links={links} color="#698675" />
    {points.map(([x, y], i) => <View key={i} style={[styles.node, { left: x - 4.5, top: y - 3 }, i === 0 && styles.center]} />)}
  </View>;
}

export function StudioSkyPreview({ count = 3, links = [], space = '#1e3344', ink = '#f3d9a5', light = '#abc4d1', large }: {
  count?: number; links?: readonly PreviewLink[]; space?: string; ink?: string; light?: string; large?: boolean;
}) {
  const points = count === 1 ? skyCenter : count === 2 ? skyPair : skyPoints.slice(0, count);
  const plotted = large ? points.map(([x, y]) => [x * 1.5, y * 1.5] as const) : points;
  return <View aria-hidden style={[styles.frame, large && styles.bigFrame, { backgroundColor: space }]}>
    <PreviewLinks points={plotted} links={links} color={light} />
    {plotted.map(([x, y], i) => <View key={i} style={[styles.star, { left: x - 2.5, top: y - 2.5, backgroundColor: i === 0 ? ink : '#fffdf4' }]} />)}
  </View>;
}

export function StudioPaperPreview({ map, strips, bridge, large, layout }: {
  map?: boolean; strips?: readonly number[]; bridge?: boolean; large?: boolean; layout?: CollectionRevision['layout'];
}) {
  const align = layout?.textAlign === 'center' && styles.centered;
  const figure = map && <View style={styles.paperMap}>
    <Ionicons name="git-network-outline" size={large ? 17 : 13} color={studioColors.green} />
  </View>;
  return <View aria-hidden style={[styles.paper, map && styles.mapPage, large && styles.largePaper, layout?.paper === 'white' && styles.whitePaper]}>
    <View style={[styles.paperTitle, align]} />
    {layout?.mapPosition !== 'below' && figure}
    {strips?.length ? strips.map((slot, i) => {
      const mark = craftMaterialMarks[slot];
      return <View key={slot} style={styles.paperBlock}>
        <View style={[styles.strip, { backgroundColor: mark.fill, borderLeftColor: mark.ink }]}>
          <View style={[styles.stripLine, align, { backgroundColor: mark.ink }]} />
          {layout?.includeSources && <View style={[styles.sourceLine, align]} />}
        </View>
        {i === 0 && bridge && <View style={[styles.paperLine, styles.shortLine, align]} />}
      </View>;
    }) : <><View style={styles.paperLine} /><View style={[styles.paperLine, styles.shortLine, align]} />
      <View style={[styles.paperLine, styles.lastLine, align]} /></>}
    {layout?.mapPosition === 'below' && figure}
    {!strips?.length && layout?.includeSources && <View style={styles.sourceLine} />}
  </View>;
}

export function StudioMaterialPreview({ slots, large }: { slots: readonly number[]; large?: boolean }) {
  return <View aria-hidden style={styles.materials}>
    {slots.map((slot) => {
      const mark = craftMaterialMarks[slot];
      return <View key={slot} style={[styles.material, large && styles.largeMaterial, { backgroundColor: mark.fill, borderColor: mark.border }]}>
        <Ionicons name={mark.icon} size={large ? 21 : 12} color={mark.ink} />
      </View>;
    })}
  </View>;
}

export function StudioAssemblyPreview({ large }: { large?: boolean }) {
  return <View aria-hidden style={[styles.combine, large && styles.largeCombine]}>
    <StudioMaterialPreview slots={[0, 1]} large={large} />
    <Ionicons name="arrow-forward-outline" size={large ? 20 : 14} color={studioColors.green} />
    <StudioPaperPreview strips={[0, 1]} large={large} />
  </View>;
}

const styles = StyleSheet.create({
  frame: { width: 46, height: 28, flexShrink: 0, borderRadius: 6, backgroundColor: studioColors.soft },
  bigFrame: { width: 69, height: 42 },
  link: { position: 'absolute', height: 1.4 },
  node: { position: 'absolute', width: 9, height: 6, borderRadius: 2, borderWidth: 1, borderColor: '#5e806d', backgroundColor: studioColors.surface },
  center: { backgroundColor: studioColors.green, borderColor: studioColors.green },
  star: { position: 'absolute', width: 5, height: 5, borderRadius: 1, transform: [{ rotate: '45deg' }] },
  list: { justifyContent: 'center', paddingLeft: 8, gap: 3 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  bullet: { width: 3, height: 3, borderRadius: 1.5, backgroundColor: studioColors.green },
  textLine: { height: 2, borderRadius: 1, backgroundColor: '#698675' },
  paper: { width: 35, minHeight: 34, flexShrink: 0, justifyContent: 'center', gap: 2, padding: 4, borderWidth: 1,
    borderRadius: 4, borderColor: '#ab9576', backgroundColor: '#fbf6e8' },
  mapPage: { minHeight: 43 },
  largePaper: { width: 47, minHeight: 57, padding: 6, gap: 3 },
  whitePaper: { backgroundColor: '#fffdf9', borderColor: '#9aab9b' },
  paperMap: { alignSelf: 'stretch', alignItems: 'center', backgroundColor: '#e7eee2', borderRadius: 2 },
  paperTitle: { height: 2, width: '70%', borderRadius: 1, backgroundColor: '#785b40' },
  paperBlock: { gap: 2 },
  paperLine: { height: 2, width: '100%', borderRadius: 1, backgroundColor: '#9a8469' },
  shortLine: { width: '74%' },
  lastLine: { width: '50%' },
  strip: { minHeight: 5, justifyContent: 'center', paddingHorizontal: 2, paddingVertical: 1, gap: 1, borderLeftWidth: 2, borderRadius: 1 },
  stripLine: { height: 1.5, width: '68%', borderRadius: 1 },
  sourceLine: { marginTop: 1, height: 1, width: '43%', borderRadius: 1, backgroundColor: '#846960' },
  centered: { alignSelf: 'center' },
  materials: { flexDirection: 'row', gap: 2 },
  material: { width: 18, height: 23, borderWidth: 1, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  largeMaterial: { width: 33, height: 43, borderRadius: 6 },
  combine: { flexDirection: 'row', gap: 4, alignItems: 'center' },
  largeCombine: { gap: 9 },
});
