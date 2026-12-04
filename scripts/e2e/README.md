# Web 動作確認の再実行手順（Playwright）

Phase 10.1〜10.6 の動作を、ブラウザ（Chromium）で確かめるスクリプト。製品のコードではなく、検証用。
`npm run check` には含まれない。**実機（iOS）・VoiceOver・初見ユーザーの確認の代わりにはならない。**
結果の記録は [core-growth-verification.md](../../docs/core-growth-verification.md)。

## 準備

```sh
npm install
npx expo export -p web          # dist/ を作る
npx serve dist -l 8099 &        # 任意の静的サーバーでよい（既定は http://localhost:8099/）
```

Playwright は依存パッケージに含めていない（検証用）。ローカルに入っているもの、または `npm i -D playwright` 等を使う。
`require('playwright')` が解決できない場合は `NODE_PATH` を指定する。

```sh
export NODE_PATH=$(npm root -g):$PWD/node_modules
export E2E_URL=http://localhost:8099/   # 省略時は同じ値
export E2E_OUT=/tmp/e2e-out             # スクリーンショットの出力先（省略時はOSの一時ディレクトリ）
```

## スクリプト

| ファイル | 内容 | 終了コード |
|---|---|---|
| `phase-10-1.js` | v1→v2移行、原本維持、下書き、再読込 | v1原本が変わったら失敗 |
| `phase-10-2.js` | 書く→後からつなぐ→マップ/リスト→外す→メモを足す→編集下書き | `FAIL` または画面エラーで終了コード1 |
| `phase-10-3.js` | 材料を選ぶ→芽→取り消し→再保存→材料の変更→考え直し | 同上 |
| `phase-10-4.js` | 空の状態の案内、練習（実データに触れない）、再体験 | 同上 |
| `phase-10-5.js [件数]` | 大量（既定2,000件）＋300本の中心の探索。例: `node scripts/e2e/phase-10-5.js 5000` | 同上 |
| `layout-keyboard.js` | 幅320/390/768の横はみ出し、Tab移動、検索の正規化、44px未満の要素の一覧 | 横はみ出し・Tab・検索・コンソールエラーが失敗なら終了コード1 |

各行は `PASS` / `FAIL` / `INFO` で出力される。`INFO` は合否ではなく、記録のための観測値。

## 限界

- WebのCSS pxと、iOSのpt・hitSlop・Dynamic Typeは同じではない。
- Webでは `Alert.alert` が動かない（削除・書出しの確認ダイアログは確認できない）。
- `localStorage` はAsyncStorageの代用。保存の速度・容量・書込み失敗は端末で異なる。
- テストデータは `scripts/make-testdata.ts` でも作れる（`node --import tsx scripts/make-testdata.ts 2000 out.json --hub=300`）。

## Plusの開発プレビュー

### 無料と Plus の比較版

内部配布の iOS ビルドは `npx --yes eas-cli@27.11.0 build --platform ios --profile comparison` で生成する。iPhone では「きざし比較」を開き、ホームの「無料と Plus を比較」から「例の庭を開く」か「自分でメモを書いて試す」を選び、「Plus を試す」をオンにする。メモ、デザイン設定、振り返り、アトリエと作品は比較を閉じた後も端末内に残る。アプリIDは `com.sunpotflower4460.kizashinotes.comparison`。その他の購入・復元は試験用の状態で動作する。

- 地図の「マインドマップ」「星座」「つながり一覧」を切り替える。メモをタップすると、画面下の「原文」「中心にする」「つながり」などが選んだメモに合わせて切り替わる。地図の左上に表示される前の中心の名前を押すと、そのとき選んでいたメモと拡大位置へ戻る。
- マインドマップは「−」やピンチで広げると、枝が中心から放射状に伸びる。「枝の先へ伸びる」の例では「−」を最後まで押すと全10件が現れ、遠いメモを押しても全件表示のまま中心からの経路をたどれる。「雨の日の音」を選び、「枝 +1」で「写真を一枚選ぶ」まで開く。そのメモの「枝 +1」から「一日の便り」へ進み、「経路」で中心からの線と理由を読む。右上には戻る場所の名前が表示され、押すと前の枝の倍率と位置に戻る。
- 「全体図」の「一望」は、中心の左右に枝の名前と件数を並べる。枝の多い庭では、残りの枝も同じ図に表示できる。「枝をたどる」では、途中の理由と遠くのメモへの経路を見られる。「一覧」では枝の矢印で開閉でき、閉じた枝や別のまとまりを含む全メモを検索できる。モードを切り替えて戻ると検索語が残る。
- 「星座」は「話題で集める」で開く。カテゴリと、カテゴリのないメモの本文に共通する言葉から探せる。「つながりで集める」は保存済みの線でまとまりを作る。話題一覧には小さな星図、件数、代表的なメモが出る。「写真」を開くと、題名のある二つの星が保存した線でつながる。星図とメモ一覧は切り替えられる。メモで一致した星座を開くと同じ検索語で絞り込まれる。同じ星座や別の星座から2枚を作業台に持ち込める。
- 「素材に置く」は全体図・星座・原文・マップの「メモの操作」で使える。経路の途中にあるメモも、題名を押すと原文を読める。画面下の「素材」を開いて、2枚の一節や全文を読み比べる。理由を添えてつなぐか、作業台に渡せる。素材の選択は比較用の庭を開いている間に使える。
- 検索結果は一致した語句の周辺を表示する。「原文」で内容を確かめ、検索語と結果を保ったまま戻れる。「地図へ」で中心を移す。検索欄が空のときは「最近見た中心」から直前までの地図に戻れる。
- 地図タブの右上の「地図の表示設定」で、マインドマップの配置編集を開ける。カードをドラッグして中心ごとに保存できる。「移動を元に戻す」「自動配置」で調整し、変更を破棄する前には確認が出る。編集後は元の表示に戻る。「その他」の「地図を整える」からも配置を開ける。「表示するメモを選ぶ」で絞り込みや保存した地図を使える。
- 「その他」→「アトリエ」→「メモを組み合わせる」で、一節を2〜3枚選ぶ。体験・実験・便りを切り替えると、選んだ案の題名と流れが出る。「案を読む」で全文を確認し、「使った素材」で素材カードを選んで使い道と一節を読む。画面下の「作品の紙面へ」でアトリエに版を残し、題名や見た目を調整してから作品集へ保存する。プレビューと保存後の作品では、紙面の下から使った一節を見返せる。
- 作業台の「別案を引く」から「レシピで引く」「レシピでもう一案」を押す。引いたカードを左右でめくり、「元の案に戻る」で比較する。「この案を作業台へ」で選んだカードを作業台へ戻し、紙面にできる。対応するiPhoneでは、作業台の「端末内AIで引く」と、下書きの「AIで別案を引く」でも同様に比較できる。下書きでは採用した案が文末に入る。
- `plus-craft.js` は続けてカードを引いても同じ別案が重ならないことと、アトリエで入力を続けながら途中まで保存されることを確認する。書込みを失敗させたあとも入力が残り、保存をやり直せることを確かめる。
- 「地図の表示設定」で和紙・藍・月夜を選べる。図はドラッグ・ピンチと拡大・縮小ボタンで操作し、「地図を画面に合わせる」で位置と倍率を戻せる。拡大・縮小中も「全体図」を開ける。全画面からも検索できる。文字が大きい設定ではマインドマップを検索できる一覧で開く。
- 「つなぐ」の「起点のメモ」を押すと起点を選び直せる。「候補一覧」で接点を見比べ、候補を開くと2枚の原文の一節と強調箇所を確認できる。題名を押すとどちらの原文にも進める。「地図」で点線を確認し、「理由を添える」で自分の理由を書いてからつなぐと、理由が実線と一緒に保存される。「作業台へ」は表示中の一節を渡す。iOS 17以降では「端末内AIも使う」で利用可能な言語モデルによる意味の照合を選べる。アトリエのAI別案には、iOS 26以降、日本語に対応したApple Intelligenceモデル、端末での有効化と新しい比較ビルドが必要。レシピはオフラインで動く。[Appleの端末内生成モデル](https://developer.apple.com/documentation/foundationmodels)
- 「記録」ではカレンダーと足あとを切り替え、日付ごとのメモ・つながり・作品を見返し、振り返りを保存できる。足あとを作品などの種類で絞れる。日付を押すとその日の記録の位置に移動し、つながりを押すと該当の二件が地図で強調される。「元の画面に戻る」で足あとに戻る。既存の振り返りは比較を無料に戻したあとも見返せる。
- 比較用の「メモを書く」は本文から始まる。題名やカテゴリが必要なら入力欄の下で開く。「メモを保存」は画面下に固定している。

ブラウザーの比較試験では同じチェックアウトから比較版・通常版の順に書き出す。Metro キャッシュを引き継いだ通常版で比較の入口が無効になり、比較でオフに戻したときに下書きが残ることを確認する。

```sh
EXPO_PUBLIC_KIZASHI_PLUS_COMPARISON=1 npx expo export -p web --output-dir /tmp/kizashi-comparison
EXPO_PUBLIC_KIZASHI_PLUS_COMPARISON=0 npx expo export -p web --output-dir /tmp/kizashi-standard
```

比較版を8104、通常版を8102で配信し、`node scripts/e2e/plus-comparison.js`、`node --import tsx scripts/e2e/plus-studio.js`、`node scripts/e2e/plus-more.js` を実行する。ポートを変更した場合は `COMPARISON_URL` と `FREE_E2E_URL` を指定する。「その他」ではアトリエから作品・PNG出力、データの書き出し、模擬購入と復元、地図の絞り込み、カードの移動・取消・再読込を確認する。地図は375px幅で中心、原文、経路、配色と表示の切り替えを確認する。320×568pxでは64件の架空メモを使い、件数つきの枝からメモを地図に表示する流れ、途中のメモから別のメモをつないで経路を表示する操作、星座の検索と星のタップ領域を確認する。追加の一周は `node --import tsx scripts/e2e/plus-craft.js` で確認する。64件を枝と理由から探し、3つ先までの経路と理由を確認する。経路上の原文と検索で見つけた星座から素材を集めて読み比べ、理由を添えてつなぐ。候補の引用からも作業台を開き、3枚目を加えて作品の保存・再読込・出典の再表示まで進む。iPhone実機では「つなぐ」の意味照合と、作業台の「端末内AIで別案をつくる」を確認する。

### Plusの紹介ページ

紹介ページのソースは `review/plus/`。比較版を同じ公開先の `/try/` に置くと、体験リンクから実際の画面へ直接進める。「地図の例」では、中心から広がる、枝の先へ伸びる、枝どうしがつながる、まとまりで見渡す地図を選べる。例の庭で行った変更は再読み込みや例の切り替えでリセットされる。書き出し時に体験ページへアイコンフォントを同梱する。

```sh
comparison_output=$(mktemp -d)
site_output=$(mktemp -d)
EXPO_PUBLIC_KIZASHI_PLUS_COMPARISON=1 npx expo export -p web --output-dir "$comparison_output"
node scripts/package-plus-review.mjs "$comparison_output" "$site_output"
```

比較版を配信した状態で `PLUS_REVIEW_SHELL="$site_output/try/index.html" node scripts/e2e/plus-comparison.js` を実行すると、外部のフォントファイルを取得できない場合もアイコンが表示されるか確認できる。

### Plus 専用の開発プレビュー

通常Webと、架空データ専用のPlus開発Webを別のポートで起動する。Playwrightは上の準備を参照。標準のChromiumがある場合は `CHROMIUM_EXEC` にパスを指定できる。

```sh
npx expo export -p web --output-dir dist
npx serve dist -l 8102
```

別のターミナルで実行する。

```sh
EXPO_PUBLIC_KIZASHI_PLUS_PREVIEW=1 npx expo start --web --port 8101 --offline
```

```sh
node scripts/e2e/plus-integration.js
node scripts/e2e/plus-storage.js
node --import tsx scripts/e2e/plus-map.js
PLUS_FIRST=1 node --import tsx scripts/e2e/plus-map.js
node --import tsx scripts/e2e/plus-map-dense.js
node scripts/e2e/plus-proposals.js
node scripts/e2e/plus-atelier.js
PLUS_TEST_EXPIRY=1 node scripts/e2e/plus-collection.js
```

`FREE_E2E_URL` と `PLUS_E2E_URL` で配信先を変更できる。作品の検証ファイルは `PLUS_EXPORT_DIR` に出力される。指定がなければ一時ディレクトリ下の `kizashi-plus-files` に出力する。失敗は非ゼロの終了コードになる。

`plus-map.js` は全体図と周辺図の表示、原文への往復、表示位置の復帰、配置の確認と元に戻す操作を確認する。`plus-map-dense.js` は50・500・2,000・5,000件の架空メモで、初回表示と20回の選択切替を測り、循環を含む周辺の展開と長文への到達を確認する。

プレビューの保存先は `kizashi-plus-preview:` で始まる別の領域。開発ビルドでは `EXPO_PUBLIC_KIZASHI_PLUS_PREVIEW_AI=0` などで機能への入口を個別に閉じられる。接尾辞は `MAP`、`AI`、`ATELIER`、`COLLECTION`、`COMMERCE`。保存済みの文章・作品の閲覧と持ち出しは引き続き利用できる。

Webでは保存するタブが一つずつ切り替わる。`plus-storage.js` は同一ブラウザー領域の二つのタブで引き継ぎと全削除を確認する。Web Locksが使えない場合は、各タブ専用の一時領域で例を試せる。

## 保存計測画面

通常・Plusのプレビューとは別の開発画面を起動する。ブラウザー試験は軽い条件で約60秒かかる。

```sh
EXPO_PUBLIC_KIZASHI_PLUS_STORAGE_MEASURE=1 npx expo start --web --port 8103 --offline
```

```sh
node scripts/e2e/plus-storage-measure.js
```

アドレスを変えた場合は `PLUS_STORAGE_MEASURE_URL` を設定する。実iPhoneでの起動と照合方法は [保存方式の判断記録](../../docs/plus-storage-adr.md#保存計測を実行できる開発画面) を参照。
