import type { RefObject } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { WorkContent } from '../domain/plus/collection';
import { theme } from '../styles/theme';
import { craftMaterialMarks } from './StudioCraftVisuals';

/** 紙面の寸法はすべてこの幅を基準に比例させ、端末の幅で「一枚に収まるか」が変わらないようにする。 */
export const PAPER_BASE_WIDTH = 360;

export function paperMap(content: WorkContent, width: number, height: number, unit = 1) {
  const points = content.diagram?.nodes.map((node) => ({ ...node, ...content.diagram!.positions[node.seedId] })) ?? [];
  if (!points.length) return { points: [], crowded: false };
  const x = points.map((point) => point.x);
  const y = points.map((point) => point.y);
  const [minX, maxX, minY, maxY] = [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)];
  const labelWidth = Math.min(96 * unit, width / 3);
  const cells = Math.max(1, Math.floor((labelWidth - 10 * unit) / (12 * unit)));
  const labelHeight = Math.max(44 * unit, ...points.map((point) => (Math.ceil(Array.from(point.labelSnapshot).length / cells) * 15 + 10) * unit));
  const fitted = points.map((point) => ({ ...point,
    x: maxX > minX ? labelWidth / 2 + (point.x - minX) * (width - labelWidth) / (maxX - minX) : width / 2,
    y: maxY > minY ? labelHeight / 2 + (point.y - minY) * (height - labelHeight) / (maxY - minY) : height / 2,
  }));
  const crowded = fitted.some((point, i) => fitted.slice(i + 1).some((next) =>
    Math.abs(point.x - next.x) < labelWidth + 6 * unit && Math.abs(point.y - next.y) < labelHeight + 6 * unit));
  return { points: fitted.map((point) => ({ ...point, labelHeight })), crowded: crowded || labelHeight > height };
}

/** 画面の幅ごとの丸めで1〜2点ずれるので、その分は収まっているとみなす。 */
const PAPER_FIT_SLACK = 2;
export const paperOverflows = (used: number, height: number) => used > height + PAPER_FIT_SLACK;

export function PlusWorkPaper({ content, width, height, used, paperRef, onMeasure, titleHeading }: {
  content: WorkContent; width: number; height: number; used: number; paperRef?: RefObject<View | null>; onMeasure: (used: number) => void;
  titleHeading?: boolean;
}) {
  const margin = Math.round(width * 0.09);
  const chartHeight = Math.round(height * 0.30);
  const unit = width / PAPER_BASE_WIDTH;
  const font = 18 * unit;
  const citation = [styles.citation, { fontSize: 12 * unit, lineHeight: 18 * unit }];
  const color = content.layout.paper === 'white' ? '#fffdf9' : '#fbf6e8';
  const paper = paperMap(content, width - margin * 2, chartHeight, unit);
  const labels = new Map(paper.points.map((point) => [point.seedId, point]));
  const textAlign = content.layout.textAlign === 'center' ? 'center' as const : 'left' as const;
  const chart = content.diagram && <View style={{ gap: 5 * unit, marginVertical: 7 * unit }}>
    <View style={{ height: chartHeight, position: 'relative' }}>
      {content.diagram.lines.map((edge) => {
        const a = labels.get(edge.aSeedId);
        const b = labels.get(edge.bSeedId);
        if (!a || !b) return null;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const length = Math.hypot(dx, dy);
        return <View key={edge.id} style={[styles.line, { width: length, left: (a.x + b.x - length) / 2, top: (a.y + b.y) / 2,
          transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }] }]} />;
      })}
      {paper.points.map((point) => {
        const span = Math.min(96 * unit, (width - margin * 2) / 3);
        return <View key={point.seedId} style={[styles.node, { width: span, height: point.labelHeight, minHeight: 44 * unit, padding: 4 * unit,
          left: point.x - span / 2, top: point.y - point.labelHeight / 2, backgroundColor: color }]}>
          <Text allowFontScaling={false} style={[styles.nodeText, { fontSize: 12 * unit, lineHeight: 15 * unit }]}>{point.labelSnapshot}</Text>
        </View>;
      })}
    </View>
    {content.diagram.nodes.length > 0 && <Text allowFontScaling={false} style={citation}>実線は保存したときのつながり</Text>}
  </View>;
  const displayedHeight = paperOverflows(used, height) ? used : height;
  return <View ref={paperRef} testID="work-paper" collapsable={false}
    style={[styles.paper, { width, height: displayedHeight, padding: margin, backgroundColor: color }]}>
    <View style={[styles.sheet, { gap: 12 * unit }]} onLayout={(event) => onMeasure(event.nativeEvent.layout.height + margin * 2)}>
      {content.work.title && <Text accessibilityRole={titleHeading ? 'header' : undefined} allowFontScaling={false}
        style={[styles.title, { fontSize: font * 1.45, textAlign }]}>{content.work.title}</Text>}
      {content.layout.mapPosition === 'above' && chart}
      {content.body.map((entry, i) => {
        const text = <Text key={i} allowFontScaling={false} style={[styles.body, { fontSize: font, lineHeight: font * 1.65, textAlign }]}>{entry.text}</Text>;
        if (entry.kind === 'text') return text;
        const mark = craftMaterialMarks[entry.slot];
        return <View key={i} testID="paper-assembled-excerpt" style={[styles.excerpt, { backgroundColor: mark.fill, borderColor: mark.border,
          borderLeftWidth: 3 * unit, borderRadius: 4 * unit, paddingVertical: 8 * unit, paddingHorizontal: 10 * unit }]}>
          {text}
          {content.layout.includeSources && entry.title && <Text allowFontScaling={false} style={[citation, { color: mark.ink, textAlign }]}>{entry.title}</Text>}
        </View>;
      })}
      {content.layout.mapPosition === 'below' && chart}
      {content.citations.map((source) => <Text key={source.id} allowFontScaling={false} style={citation}>
        {source.title ? `${source.title}\n` : ''}{source.text}
      </Text>)}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  paper: { alignSelf: 'center', overflow: 'hidden' },
  sheet: { gap: 12, flexShrink: 0 },
  title: { fontFamily: theme.fonts.serif, fontWeight: '600', color: theme.colors.text },
  body: { fontFamily: theme.fonts.serif, color: theme.colors.text, flexShrink: 0 },
  excerpt: { flexShrink: 0, borderWidth: StyleSheet.hairlineWidth },
  citation: { fontSize: 12, lineHeight: 18, color: theme.colors.textMuted },
  line: { position: 'absolute', height: 2, backgroundColor: theme.colors.primary },
  node: { position: 'absolute', minHeight: 44, borderRadius: 8, borderWidth: 1, borderColor: theme.colors.border, padding: 4, justifyContent: 'center' },
  nodeText: { fontFamily: theme.fonts.serif, fontSize: 12, lineHeight: 15, color: theme.colors.text, textAlign: 'center' },
});
