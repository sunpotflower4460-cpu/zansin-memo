import { Ionicons } from '@expo/vector-icons';
import * as React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { theme } from '../styles/theme';
import { focusControl } from './PlusUI';
import { StudioAction, StudioRow, StudioTitle, studioColors, studioStyles, type StudioIcon } from './StudioUI';

function LibraryTile({ label, title, detail, icon, count, warm, onPress }: {
  label: string; title: string; detail: string; icon: StudioIcon; count: number; warm?: boolean; onPress: () => void;
}) {
  const ink = warm ? '#754b37' : studioColors.green;
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={count ? `${detail}。保存済み${count}件` : detail} onPress={onPress}
    style={({ pressed }) => [styles.tile, pressed && studioStyles.quiet]}>
    <View style={styles.tileTop}>
      <Ionicons aria-hidden name={icon} size={23} color={ink} />
      <Ionicons aria-hidden name="chevron-forward" size={16} color={studioColors.muted} />
    </View>
    <Text style={styles.tileTitle}>{title}</Text>
    <Text style={[studioStyles.muted, styles.tileDetail]}>{detail}</Text>
    {count > 0 && <Text style={[styles.count, { color: ink }]}>{count}件</Text>}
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
      {onAtelier && <LibraryTile label="アトリエを開く" title="アトリエ" detail="メモから案をつくる" icon="construct-outline" count={drafts} onPress={onAtelier} />}
      {onCollection && <LibraryTile label="作品集を開く" title="作品集" detail="作品を残す・読み返す" icon="albums-outline" count={works} warm onPress={onCollection} />}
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
  tile: { flex: 1, minWidth: 0, minHeight: 108, padding: 12, gap: 3, backgroundColor: studioColors.surface,
    borderColor: studioColors.rule, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  tileTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  tileTitle: { color: studioColors.text, fontSize: 20, lineHeight: 28, fontWeight: '700', fontFamily: theme.fonts.serif },
  tileDetail: { flexGrow: 1 },
  count: { fontSize: 12, fontWeight: '700', paddingTop: 2 },
  rows: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: studioColors.rule },
});
