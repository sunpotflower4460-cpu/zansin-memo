import { buildSeed } from '../domain/gardenCommands';
import type { StudioPreferences } from '../domain/plus/contracts';
import { plusMapPatterns, type PlusMapPattern } from '../plus/plusGuide';
import { makeConnection } from './gardenModel';

type Note = [title: string, body: string];
type Link = [from: number, to: number, reason: string];
type Example = { center: string; notes: Note[]; links: Link[]; palette: StudioPreferences['palette'] };

const festival: { reason: string; notes: Note[] }[] = [
  { reason: '会場づくり', notes: [
    ['入口の案内', '正門から会場まで、曲がる場所に案内を置く。'],
    ['展示机の配置', '通路を広く取り、入口から展示全体が見えるようにする。'],
    ['照明の向き', '紙の作品に照明が反射しない角度を試す。'],
    ['作品の名札', '作品名と作った人の名前を、小さなカードに書く。'],
    ['休憩の椅子', '立ったまま見続けなくていいように椅子を置く。'],
    ['雨の日の入口', '雨のときは屋根のある東側から入ってもらう。'],
  ] },
  { reason: 'お知らせ', notes: [
    ['ポスター', '会場と時間を大きく載せ、遠くから読める大きさにする。'],
    ['校内放送', '昼休みに、展示の見どころを一つ紹介する。'],
    ['招待のことば', '家族や友達が来やすいように、短い案内文を考える。'],
    ['館内マップ', '入口に、作品の場所が分かる手描きの地図を置く。'],
    ['SNS用の写真', '準備の様子が伝わる写真を一枚選ぶ。'],
    ['終了時刻の案内', '最終入場と片付けの時間が伝わるようにする。'],
  ] },
  { reason: '当日の記録', notes: [
    ['来場者の声', '印象に残った一言を、閉会後に振り返れるようにする。'],
    ['準備の写真', '開場前に、作品を並べ終えた会場を撮る。'],
    ['案内の質問', 'よく聞かれたことをメモして、次回の案内に生かす。'],
    ['人が集まる時間', 'どの時間に会場が混み合ったかを記録する。'],
    ['片付けの日誌', '手間のかかった作業を残して、次の担当者に渡す。'],
    ['次に試すこと', '来場者の感想から、次回に取り入れたい案を一つ選ぶ。'],
  ] },
];
// Alternate the three reasons so the first few cards sample different parts of the event.
const festivalNotes = festival[0].notes.flatMap((_, row) => festival.map(({ reason, notes }) => ({ reason, note: notes[row] })));

const examples: Record<PlusMapPattern, Example> = {
  spread: { center: '初めて野菜を育てる。置き場所や道具から考えてみる。', palette: 'paper', notes: [
    ['日当たり', '午前によく日が当たる場所を見つける。'],
    ['鉢の大きさ', '手すりより低く、根が深く張れる鉢を選ぶ。'],
    ['水やり', '朝の外出前に土の乾き具合を見ておく。'],
    ['育てる野菜', '収穫してすぐ食べられるミニトマトや大葉を育てたい。'],
  ], links: [[0, 1, '育てる場所を決める'], [0, 2, '根が育つ場所を用意する'], [0, 3, '毎日の手入れを考える'], [0, 4, '植えたいものを選ぶ']] },
  paths: { center: '海辺の町へ一泊する。土地の朝と市場を楽しみたい。', palette: 'indigo', notes: [
    ['朝の散歩', '宿から港まで、朝の光の中を歩く。'],
    ['町の市場', '午前中に開く市場で、この町の食べものを探す。'],
    ['港の写真', '港で見たものを、写真と短い一言で残す。'],
    ['おみやげ', '市場で小さな焼き菓子を一つ選ぶ。'],
    ['旅の便り', '港の写真を一枚選んで、その日の空気を友人に伝える。'],
    ['便りの宛名', '同じ町に行きたいと話していた友人に送る。'],
    ['次の旅の約束', '便りが届いたら、次に一緒に歩く町を相談する。'],
    ['便りの題名', '写真を開く前に、港の色が思い浮かぶ言葉を選ぶ。'],
    ['便りの書き出し', '朝の港の色や音を思い出して、最初の一文を書く。'],
  ], links: [[0, 1, '朝の過ごし方'], [0, 2, '土地の味を探す'], [1, 3, '歩いた景色を覚えておく'],
    [2, 4, '気に入った味を持ち帰る'], [3, 5, '写真に言葉を添える'], [5, 6, '写真を届ける相手を決める'],
    [6, 7, '次に会うきっかけにする'], [5, 8, '港を思い出す題名を選ぶ'], [8, 9, '題名から最初の一文を書く']] },
  linked: { center: '数人で短い物語を読んで、それぞれが気になったことを聞く。', palette: 'night', notes: [
    ['読む本', '一晩で読み切れる短編を選ぶ。'],
    ['好きな一節', '本の中で、印象に残った一節を一つ持ち寄る。'],
    ['開催場所', '声が響きすぎない小さな部屋を探す。'],
    ['話す時間', '全員が一度話せるように、最初は一人三分にする。'],
  ], links: [[0, 1, '何を読むか決める'], [0, 2, '話し始めるきっかけ'], [0, 3, '集まる場所を決める'],
    [0, 4, '当日の進め方'], [1, 2, 'この本から気になった一節を選ぶ']] },
  groups: { center: '文化祭の展示に向け、会場とお知らせを準備し、当日の様子も残す。', palette: 'paper',
    notes: festivalNotes.map(({ note }) => note), links: festivalNotes.map(({ reason }, i) => [0, i + 1, reason]) },
};

export function buildPlusMapExample(pattern: PlusMapPattern) {
  const { center, notes, links, palette } = examples[pattern];
  const title = plusMapPatterns.find(({ id }) => id === pattern)!.example;
  const at = '2026-11-28T00:00:00.000Z';
  const all: Note[] = [[title, center], ...notes];
  const seeds = all.map(([title, body], i) => buildSeed(`example-${i}`, { title, body }, at));
  const connections = links.map(([from, to, reason]) => makeConnection(seeds[from].id, seeds[to].id, 'manual', at, reason));
  return { seeds, connections, palette };
}
