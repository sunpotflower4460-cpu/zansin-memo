import { Ionicons } from '@expo/vector-icons';
import * as React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { CraftCue, CraftRecipe, CraftStep } from '../domain/plus/craft';
import { studioColors, studioStyles, type StudioIcon } from './StudioUI';

export const craftMaterialMarks = [
  { icon: 'leaf-outline', ink: '#804723', fill: '#f5e5cf', border: '#d7ba99' },
  { icon: 'key-outline', ink: '#255848', fill: '#dfede3', border: '#b4caba' },
  { icon: 'sparkles-outline', ink: '#5c4574', fill: '#eee6f3', border: '#cebcd8' },
] satisfies { icon: StudioIcon; ink: string; fill: string; border: string }[];

export const craftRecipeMarks: Record<CraftRecipe, { icon: StudioIcon; label: string }> = {
  experience: { icon: 'book-outline', label: '体験' },
  experiment: { icon: 'flask-outline', label: '実験' },
  letter: { icon: 'mail-outline', label: '便り' },
};

const cueIcons: Record<CraftCue, StudioIcon> = {
  read: 'book-outline', sound: 'ear-outline', imagine: 'bulb-outline', photo: 'image-outline',
  reply: 'chatbubble-ellipses-outline', write: 'pencil-outline', compare: 'swap-horizontal-outline',
  play: 'hand-left-outline', change: 'options-outline', day: 'calendar-outline', color: 'color-palette-outline',
  walk: 'footsteps-outline', place: 'location-outline',
};

export function StudioCraftMark({ icon, ink = studioColors.green, fill = studioColors.soft, size = 40 }: {
  icon: StudioIcon; ink?: string; fill?: string; size?: number;
}) {
  return <View aria-hidden style={[styles.mark, { width: size, height: size, backgroundColor: fill }]}>
    <Ionicons name={icon} color={ink} size={Math.round(size * 0.56)} />
  </View>;
}

export function StudioCraftFlow({ steps, extra, stacked, compact }: { steps: readonly CraftStep[]; extra?: CraftStep; stacked: boolean; compact: boolean }) {
  return <View style={styles.flow} testID="studio-craft-flow">
    <View style={stacked ? styles.stacked : [styles.sequence, compact && styles.compactSequence]}>
      {steps.map(([cue, label], i) => <React.Fragment key={label}>
        {i > 0 && <View aria-hidden style={stacked ? styles.down : [styles.arrow, compact && styles.compactArrow]}>
          <Ionicons name={stacked ? 'arrow-down' : 'arrow-forward'} size={compact ? 12 : 16} color={studioColors.muted} />
        </View>}
        <View style={stacked ? studioStyles.row : styles.step}>
          <StudioCraftMark icon={cueIcons[cue]} size={compact ? 36 : 42} fill={i === steps.length - 1 ? '#daeadf' : '#eeeade'} />
          <Text style={[styles.label, !stacked && styles.centered]}>{label}</Text>
        </View>
      </React.Fragment>)}
    </View>
    {extra && <View style={styles.extra}>
      <StudioCraftMark icon={cueIcons[extra[0]]} ink={craftMaterialMarks[2].ink} fill={craftMaterialMarks[2].fill} size={29} />
      <Text style={styles.extraText}>{extra[1]}</Text>
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  mark: { alignItems: 'center', justifyContent: 'center', borderRadius: 11, flexShrink: 0 },
  flow: { gap: 9 },
  sequence: { flexDirection: 'row', alignItems: 'flex-start', gap: 3 },
  compactSequence: { gap: 2 },
  step: { flex: 1, minWidth: 0, alignItems: 'center', gap: 5 },
  arrow: { height: 42, justifyContent: 'center' },
  compactArrow: { height: 36 },
  stacked: { gap: 3 },
  down: { width: 42, alignItems: 'center' },
  label: { color: studioColors.text, fontWeight: '600', fontSize: 13, lineHeight: 19, flexShrink: 1 },
  centered: { textAlign: 'center' },
  extra: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, paddingRight: 9,
    borderRadius: 11, backgroundColor: '#f1ebf3' },
  extraText: { color: '#5c4574', fontSize: 12, lineHeight: 18, fontWeight: '600', flexShrink: 1 },
});
