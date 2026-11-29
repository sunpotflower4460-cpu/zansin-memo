import * as React from 'react';
import { ScrollView, type View } from 'react-native';
import { plusGuide, type PlusGuideDestination } from './plusGuide';
import { focusControl } from './PlusUI';
import { StudioRow, StudioTitle, studioStyles } from './StudioUI';

export function PlusGuideScreen({ available, onSelect, onBack }: {
  available: Record<PlusGuideDestination, boolean>; onSelect: (id: PlusGuideDestination) => void; onBack: () => void;
}) {
  const back = React.useRef<View>(null);
  React.useEffect(() => {
    const frame = requestAnimationFrame(() => focusControl(back.current));
    return () => cancelAnimationFrame(frame);
  }, []);
  return <ScrollView accessibilityViewIsModal onAccessibilityEscape={onBack} style={studioStyles.root} contentContainerStyle={studioStyles.content}>
    <StudioTitle title="Plusの使い方" back={{ label: '使い方を閉じる', onPress: onBack, focusRef: back }} />
    {plusGuide.filter(({ id }) => available[id]).map(({ id, icon, title, detail }) =>
      <StudioRow key={id} label={`${title}へ進む`} title={title} icon={icon} detail={detail} onPress={() => onSelect(id)} />)}
  </ScrollView>;
}
