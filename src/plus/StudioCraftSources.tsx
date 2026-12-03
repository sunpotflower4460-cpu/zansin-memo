import * as React from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { readCraftEvidence } from '../domain/plus/atelier';
import type { CollectionRevision, GardenStoreV3 } from '../domain/plus/contracts';
import { craftRoles } from '../domain/plus/craft';
import { buttonSelectionProps } from './PlusUI';
import { craftMaterialMarks, craftRecipeMarks, StudioCraftMark } from './StudioCraftVisuals';
import { StudioMaterialPreview } from './StudioPreviews';
import { StudioAction, studioColors, studioStyles } from './StudioUI';

type Ingredient = { title?: string; quote?: string; use?: string; changed?: boolean; slot?: number };

export function StudioMaterialToggle({ slots, label, caption, expanded, fill, onPress }: {
  slots: readonly number[]; label: string; caption?: string; expanded: boolean; fill?: boolean; onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded }} onPress={onPress}
    style={({ pressed }) => [styles.materialToggle, fill && studioStyles.grow, expanded && styles.materialOpen, pressed && studioStyles.quiet]}>
    <StudioMaterialPreview slots={slots} />
    {!!caption && <Text style={studioStyles.actionText}>{caption}</Text>}
    <Ionicons aria-hidden name={expanded ? 'chevron-up' : 'chevron-down'} size={13} color={studioColors.green} />
  </Pressable>;
}

export function StudioCraftEvidence({ ingredients }: { ingredients: Ingredient[] }) {
  const [selected, setSelected] = React.useState(0);
  const { fontScale, width } = useWindowDimensions();
  const stacked = fontScale > 1.35 || width < 310;
  const active = selected < ingredients.length ? selected : 0;
  const ingredient = ingredients[active];
  const mark = craftMaterialMarks[ingredient?.slot ?? active] ?? craftMaterialMarks[0];
  if (!ingredient) return null;
  return <View style={styles.stack}>
    <View style={stacked ? styles.stack : styles.tabs}>
      {ingredients.map(({ title, quote, slot }, i) => {
        const roleIndex = slot ?? i;
        const appearance = craftMaterialMarks[roleIndex] ?? craftMaterialMarks[0];
        const role = craftRoles[roleIndex] ?? '素材';
        const name = quote ? title || '題名のないメモ' : '参照できない素材';
        return <Pressable key={i} accessibilityRole="button" accessibilityLabel={`${role}。${name}`} {...buttonSelectionProps(i === active)}
          onPress={() => setSelected(i)} style={({ pressed }) => [styles.tab, stacked && styles.stackedTab,
            i === active && { borderColor: appearance.ink, backgroundColor: appearance.fill }, pressed && studioStyles.quiet]}>
          <StudioCraftMark {...appearance} size={29} />
          <Text numberOfLines={stacked ? undefined : 2} style={styles.tabName}>{name}</Text>
          {i === active && <Ionicons aria-hidden name="checkmark-circle" size={15} color={appearance.ink} style={styles.check} />}
        </Pressable>;
      })}
    </View>
    <View style={[styles.source, { borderColor: mark.border }]}>
      <Text accessibilityRole="header" style={[styles.sourceName, { color: mark.ink }]}>
        {ingredient.quote ? ingredient.title || '題名のないメモ' : '参照できない素材'}
      </Text>
      {ingredient.quote && <>
        {!!ingredient.use && <Text style={studioStyles.text}>{ingredient.use}</Text>}
        {ingredient.changed && <Text style={styles.origin}>更新前の一節</Text>}
        <Text selectable style={styles.quote}>「{ingredient.quote}」</Text>
      </>}
    </View>
  </View>;
}

export function StudioCraftSources({ store, ids, assembly, label = '作業台で使った一節' }: {
  store: GardenStoreV3; ids: readonly string[]; label?: string; assembly?: CollectionRevision['assembly'];
}) {
  const [open, setOpen] = React.useState(false);
  const selected = new Set(ids);
  const suggestions = store.atelierSuggestions.filter((entry) => entry.craft && selected.has(entry.id) && (!assembly || assembly.suggestionId === entry.id));
  if (!suggestions.length) return null;
  const hasMaterials = suggestions.some((entry) => entry.evidence.length > 0);
  return <View style={styles.stack} testID="studio-craft-sources">
    {assembly ? <StudioMaterialToggle slots={assembly.order} label="紙面に綴った一節" caption="素材" expanded={open} onPress={() => setOpen(!open)} />
      : <StudioAction label={hasMaterials ? label : 'もとにしたAIの案'} title={hasMaterials ? '使った素材' : 'もとにしたAIの案'}
        icon={open ? 'chevron-up' : 'layers-outline'} expanded={open} plain onPress={() => setOpen(!open)} />}
    {open && suggestions.map((entry) => {
      const craft = entry.craft!;
      const ai = craft.generator === 'on_device';
      const order = assembly?.order ?? entry.evidence.map((_, slot) => slot);
      const ingredients = order.map((slot) => {
        const item = entry.evidence[slot];
        if (!item) return { slot };
        const excerpt = readCraftEvidence(store, item);
        return { title: excerpt?.snapshot.title, quote: excerpt?.quote, changed: excerpt?.state === 'changed', use: assembly ? undefined : craft.uses?.[slot], slot };
      });
      return <View key={entry.id} style={studioStyles.card}>
        {!assembly && <View style={studioStyles.row}>
          <StudioCraftMark icon={craft.recipe && !ai ? craftRecipeMarks[craft.recipe].icon : 'sparkles-outline'} size={34} />
          <Text accessibilityRole="header" style={[studioStyles.subtitle, studioStyles.grow]}>{craft.title}</Text>
        </View>}
        {!assembly && ai && <Text style={studioStyles.muted}>{craft.recipe ? '端末内AIに渡した一節' : '下書きから引いた端末内AIの案'}</Text>}
        {ingredients.length > 0 && <StudioCraftEvidence ingredients={ingredients} />}
      </View>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  stack: { gap: 8 },
  materialToggle: { minHeight: 44, minWidth: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
    borderWidth: 1, borderColor: 'transparent', borderRadius: 9 },
  materialOpen: { borderColor: studioColors.rule, backgroundColor: studioColors.soft },
  tabs: { flexDirection: 'row', gap: 6 },
  tab: { flex: 1, minWidth: 0, minHeight: 65, position: 'relative', alignItems: 'center', justifyContent: 'center', gap: 3,
    padding: 5, borderRadius: 8, borderWidth: 1, borderColor: 'transparent' },
  stackedTab: { flex: 0, minHeight: 44, flexDirection: 'row', justifyContent: 'flex-start', paddingRight: 28, gap: 8 },
  tabName: { color: studioColors.text, fontSize: 12, lineHeight: 17, fontWeight: '600', textAlign: 'center', flexShrink: 1 },
  check: { position: 'absolute', top: 4, right: 4 },
  source: { borderLeftWidth: 2, borderColor: '#c7d6c5', paddingLeft: 9, paddingVertical: 3, gap: 2 },
  sourceName: { fontSize: 14, lineHeight: 20, fontWeight: '700' },
  quote: { color: studioColors.muted, fontSize: 13, lineHeight: 20 },
  origin: { color: studioColors.orange, fontSize: 12, lineHeight: 18 },
});
