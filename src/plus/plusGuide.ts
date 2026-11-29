import type { StudioIcon } from './StudioUI';

export type PlusGuideDestination = 'map' | 'stars' | 'connect' | 'atelier' | 'works';

export const plusMapPatterns = [
  { id: 'spread', title: '中心から広がる', example: 'ベランダ菜園', icon: 'git-network-outline' },
  { id: 'paths', title: '枝の先へ伸びる', example: '旅のしおり', icon: 'git-branch-outline' },
  { id: 'linked', title: '枝どうしがつながる', example: '読書会の準備', icon: 'link-outline' },
  { id: 'groups', title: 'まとまりで見渡す', example: '文化祭の準備', icon: 'layers-outline' },
] as const satisfies readonly { id: string; title: string; example: string; icon: StudioIcon }[];

export type PlusMapPattern = typeof plusMapPatterns[number]['id'];

export const plusGuide = [
  { id: 'map', title: 'マインドマップ', detail: 'メモを選んで枝の先を開く。全体図では枝ごとにたどれる。', icon: 'git-network-outline' },
  { id: 'stars', title: '星座', detail: '話題ごとに集まったメモを、一節から読む。', icon: 'sparkles-outline' },
  { id: 'connect', title: 'つなぐ', detail: '2枚の一節を比べて、共通する言葉や手がかりを見つける。', icon: 'link-outline' },
  { id: 'atelier', title: 'アトリエ', detail: '一節を素材にして案をつくる。気になる案は別案を引ける。', icon: 'construct-outline' },
  { id: 'works', title: '作品集', detail: '案を一枚の紙面に残す。使った素材を作品から見返す。', icon: 'albums-outline' },
] as const satisfies readonly { id: PlusGuideDestination; title: string; detail: string; icon: StudioIcon }[];
