import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { craftMaterialMarks } from './StudioCraftVisuals';
import { studioColors } from './StudioUI';

type Point = readonly [number, number];
export type PreviewLink = readonly [number, number];
const mapPictures = {
  local: { points: [[22, 14], [7, 14], [40, 6], [40, 21]], links: [[0, 1], [0, 2], [0, 3]] },
  overview: { points: [[23, 14], [7, 7], [7, 22], [39, 7], [39, 22]], links: [[0, 1], [0, 2], [0, 3], [0, 4]] },
  branch: { points: [[8, 7], [23, 14], [38, 22]], links: [[0, 1], [1, 2]] },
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

export function StudioSkyPreview({ count = 3, links = [], space = '#1e3344', ink = '#f3d9a5', light = '#abc4d1' }: {
  count?: number; links?: readonly PreviewLink[]; space?: string; ink?: string; light?: string;
}) {
  const points = count === 1 ? skyCenter : count === 2 ? skyPair : skyPoints.slice(0, count);
  return <View aria-hidden style={[styles.frame, { backgroundColor: space }]}>
    <PreviewLinks points={points} links={links} color={light} />
    {points.map(([x, y], i) => <View key={i} style={[styles.star, { left: x - 2.5, top: y - 2.5, backgroundColor: i === 0 ? ink : '#fffdf4' }]} />)}
  </View>;
}

export function StudioPaperPreview({ map, strips, bridge, large, white }: {
  map?: boolean; strips?: readonly number[]; bridge?: boolean; large?: boolean; white?: boolean;
}) {
  return <View aria-hidden style={[styles.paper, large && styles.largePaper, white && styles.whitePaper]}>
    <View style={styles.paperTitle} />
    {map && <Ionicons name="git-network-outline" size={large ? 17 : 12} color={studioColors.green} />}
    {strips?.length ? strips.map((slot, i) => {
      const mark = craftMaterialMarks[slot];
      return <View key={slot} style={styles.paperBlock}>
        <View style={[styles.strip, { backgroundColor: mark.fill, borderLeftColor: mark.ink }]} />
        {i === 0 && bridge && <View style={[styles.paperLine, styles.shortLine]} />}
      </View>;
    }) : <><View style={styles.paperLine} /><View style={[styles.paperLine, styles.shortLine]} /></>}
  </View>;
}

export function StudioMaterialPreview({ slots }: { slots: readonly number[] }) {
  return <View aria-hidden style={styles.materials}>
    {slots.map((slot) => {
      const mark = craftMaterialMarks[slot];
      return <View key={slot} style={[styles.material, { backgroundColor: mark.fill, borderColor: mark.border }]}>
        <Ionicons name={mark.icon} size={12} color={mark.ink} />
      </View>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  frame: { width: 46, height: 28, flexShrink: 0, borderRadius: 6, backgroundColor: studioColors.soft },
  link: { position: 'absolute', height: 1.4 },
  node: { position: 'absolute', width: 9, height: 6, borderRadius: 2, borderWidth: 1, borderColor: '#5e806d', backgroundColor: studioColors.surface },
  center: { backgroundColor: studioColors.green, borderColor: studioColors.green },
  star: { position: 'absolute', width: 5, height: 5, borderRadius: 1, transform: [{ rotate: '45deg' }] },
  list: { justifyContent: 'center', paddingLeft: 8, gap: 3 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  bullet: { width: 3, height: 3, borderRadius: 1.5, backgroundColor: studioColors.green },
  textLine: { height: 2, borderRadius: 1, backgroundColor: '#698675' },
  paper: { width: 32, minHeight: 32, flexShrink: 0, justifyContent: 'center', gap: 2, padding: 4, borderWidth: 1,
    borderRadius: 4, borderColor: '#b29b7c', backgroundColor: '#fbf5e6' },
  largePaper: { width: 47, minHeight: 57, padding: 6, gap: 3 },
  whitePaper: { backgroundColor: studioColors.surface },
  paperTitle: { height: 2, width: '70%', borderRadius: 1, backgroundColor: '#785b40' },
  paperBlock: { gap: 2 },
  paperLine: { height: 2, width: '100%', borderRadius: 1, backgroundColor: '#9a8469' },
  shortLine: { width: '70%' },
  strip: { height: 4, borderLeftWidth: 2, borderRadius: 1 },
  materials: { flexDirection: 'row', gap: 2 },
  material: { width: 18, height: 23, borderWidth: 1, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
});
