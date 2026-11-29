import type { StudioIcon } from './StudioUI';

export type PlusGuideDestination = 'map' | 'stars' | 'connect' | 'atelier' | 'works';

export const plusGuide = [
  { id: 'map', title: 'マインドマップ', detail: '保存した線をたどる。全体図で遠くのメモまで見渡す。', icon: 'git-network-outline' },
  { id: 'stars', title: '星座', detail: '話題ごとに集まったメモを、一節から読む。', icon: 'sparkles-outline' },
  { id: 'connect', title: 'つなぐ', detail: '2枚の一節を比べて、共通する言葉や手がかりを見つける。', icon: 'link-outline' },
  { id: 'atelier', title: 'アトリエ', detail: '一節を素材にして案をつくる。気になる案は別案を引ける。', icon: 'construct-outline' },
  { id: 'works', title: '作品集', detail: '案を一枚の紙面に残す。使った素材を作品から見返す。', icon: 'albums-outline' },
] as const satisfies readonly { id: PlusGuideDestination; title: string; detail: string; icon: StudioIcon }[];
