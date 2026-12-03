import { Ionicons } from '@expo/vector-icons';
import * as React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { theme } from '../styles/theme';
import { focusControl } from './PlusUI';
import { StudioMaterialPreview, StudioPaperPreview } from './StudioPreviews';
import { StudioAction, StudioRow, StudioTitle, studioColors, studioStyles } from './StudioUI';

function LibraryTile({ label, title, detail, preview, count, onPress }: {
  label: string; title: string; detail: string; preview: React.ReactNode; count: number; onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={count ? `${detail}。保存済み${count}件` : detail} onPress={onPress}
    style={({ pressed }) => [styles.tile, pressed && studioStyles.quiet]}>
    <View style={styles.tileTop}>
      {preview}
      <Ionicons aria-hidden name="chevron-forward" size={16} color={studioColors.muted} />
    </View>
    <Text style={styles.tileTitle}>{title}</Text>
    {count > 0 && <Text style={styles.count}>{count}件</Text>}
  </Pressable>;
}

export function StudioMore({ drafts, works, onAtelier, onCollection, onArrange, onSavedMaps, onPurchase, onData, onGuide }: {
  drafts: number; works: number; onAtelier?: () => void; onCollection?: () => void;
  onArrange?: () => void; onSavedMaps: () => void; onPurchase?: () => void; onData: () => void; onGuide: (onReturn: () => void) => void;
}) {
  const [mapTools, setMapTools] = React.useState(false);
  const { fontScale } = useWindowDimensions();
  const guideButton = React.useRef<View>(null);
  if (mapTools) return <ScrollView style={studioStyles.root} contentContainerStyle={studioStyles.content}>
    <StudioTitle title="地図を整える" back={{ label: 'その他に戻る', onPress: () => setMapTools(false) }} />
    {onArrange && <StudioRow title="カードを動かす" detail="マインドマップの配置を編集" icon="move-outline" onPress={onArrange} />}
    <StudioRow title="表示するメモを選ぶ" detail="範囲・まとまり・保存した地図" icon="layers-outline" onPress={onSavedMaps} />
  </ScrollView>;
  return <ScrollView style={studioStyles.root} contentContainerStyle={studioStyles.content}>
    <StudioTitle title="その他" />
    {(onAtelier || onCollection) && <View style={[styles.library, fontScale > 1.3 && styles.libraryStack]}>
      {onAtelier && <LibraryTile label="アトリエを開く" title="アトリエ" detail="メモから案をつくる" count={drafts} onPress={onAtelier}
        preview={<View aria-hidden style={styles.combine}>
          <StudioMaterialPreview slots={[0, 1]} /><Ionicons name="arrow-forward-outline" size={14} color={studioColors.green} />
          <StudioPaperPreview strips={[0, 1]} />
        </View>} />}
      {onCollection && <LibraryTile label="作品集を開く" title="作品集" detail="作品を残す・読み返す" count={works} onPress={onCollection}
        preview={<StudioPaperPreview strips={[0, 1]} bridge />} />}
    </View>}
    <View style={styles.rows}>
      <StudioRow label="地図の範囲・配置を編集" title="地図を整える" icon="git-network-outline" onPress={() => setMapTools(true)} />
      {onPurchase && <StudioRow label="購入と復元を試す" title="Plus の利用状態" icon="sparkles-outline" onPress={onPurchase} />}
      <StudioRow label="データを書き出す・削除する" title="データ管理" icon="folder-outline" onPress={onData} />
    </View>
    <StudioAction label="Plusの使い方" icon="help-circle-outline" focusRef={guideButton} plain onPress={() => onGuide(() => focusControl(guideButton.current))} />
  </ScrollView>;
}

const styles = StyleSheet.create({
  library: { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  libraryStack: { flexDirection: 'column' },
  tile: { flex: 1, minWidth: 0, minHeight: 100, padding: 12, gap: 5, backgroundColor: studioColors.surface,
    borderColor: studioColors.rule, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  tileTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  tileTitle: { color: studioColors.text, fontSize: 20, lineHeight: 28, fontWeight: '700', fontFamily: theme.fonts.serif },
  combine: { flexDirection: 'row', gap: 4, alignItems: 'center' },
  count: { color: studioColors.muted, fontSize: 12, fontWeight: '700' },
  rows: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: studioColors.rule },
});
