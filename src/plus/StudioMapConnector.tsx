import { Ionicons } from '@expo/vector-icons';
import * as React from 'react';
import { Keyboard, ScrollView, StyleSheet, Text, View } from 'react-native';
import { connectionId } from '../data/gardenModel';
import type { MapIndex } from '../domain/plus/map';
import type { Seed } from '../domain/types';
import { toSeedSnippet } from '../utils/seedText';
import { PlusInput } from './PlusUI';
import { useReasonDraft } from './reasonDrafts';
import { StudioNoteList } from './StudioNoteList';
import { StudioAction, StudioTitle, studioColors, studioStyles } from './StudioUI';

export function StudioMapConnector({ index, source, onSave, onClose, closeButton }: {
  index: MapIndex; source: Seed; onSave: (target: string, reason: string) => Promise<string | undefined>;
  onClose: () => void; closeButton: React.Ref<View>;
}) {
  const [targetId, setTarget] = React.useState<string>();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string>();
  const saving = React.useRef(false);
  const neighbors = index.adjacent.get(source.id);
  const choices = React.useMemo(() => index.live.flatMap(({ id }) => id !== source.id && !neighbors?.has(id) ? [id] : []),
    [index.live, neighbors, source.id]);
  const target = targetId && index.byId.get(targetId);
  const [reasonDraft, setReason] = useReasonDraft(targetId ? connectionId(source.id, targetId) : '');
  const reason = reasonDraft ?? '';

  function pick(id?: string) {
    Keyboard.dismiss(); setTarget(id); setError(undefined);
  }

  async function save() {
    if (!target || saving.current) return;
    saving.current = true; setBusy(true); setError(undefined);
    try {
      const failure = await onSave(target.id, reason);
      if (!failure) setReason(undefined);
      setError(failure);
    }
    finally { saving.current = false; setBusy(false); }
  }

  return <ScrollView style={studioStyles.root} contentContainerStyle={studioStyles.content}
    keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets onAccessibilityEscape={busy ? undefined : onClose}>
    <StudioTitle title="このメモからつなぐ" back={{ label: '地図の操作画面を閉じる', onPress: onClose, focusRef: closeButton, disabled: busy }} />
    <View style={styles.source}>
      <Ionicons name="git-branch-outline" size={20} color={studioColors.green} aria-hidden />
      <Text accessibilityRole="header" style={[studioStyles.subtitle, studioStyles.grow]}>{toSeedSnippet(source, 62)}</Text>
    </View>
    {target ? <View style={studioStyles.card}>
      <Text accessibilityRole="header" style={studioStyles.subtitle}>{toSeedSnippet(target, 62)}</Text>
      {target.title && <Text numberOfLines={2} style={studioStyles.muted}>{target.body}</Text>}
      <PlusInput accessibilityLabel="つなぐ理由" placeholder="つなぐ理由（任意）" value={reason} onChangeText={setReason} editable={!busy} maxLength={300} />
      {!!error && <Text accessibilityLiveRegion="polite" style={studioStyles.error}>{error}</Text>}
      <View style={studioStyles.wrap}>
        <StudioAction label="つながりを保存" title="つなぐ" icon="link-outline" primary disabled={busy} onPress={() => void save()} />
        <StudioAction label="メモを選び直す" disabled={busy} onPress={() => pick()} />
      </View>
    </View> : choices.length ? <StudioNoteList index={index} scope={choices} selected="" onPick={pick}
      hint="このメモとつなぐ候補として選びます" mapLabel="選ぶ" /> : <Text style={studioStyles.muted}>つなげられる別のメモはありません。</Text>}
  </ScrollView>;
}

const styles = StyleSheet.create({
  source: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 11, borderRadius: 13, backgroundColor: studioColors.soft },
});
