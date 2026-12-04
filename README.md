# Kizashi Notes / きざしノート

思いつき・直感・違和感を「種」として残し、あとからつなげ、見えてきた可能性を育てる **iOS-first スマホアプリ**（Expo + React Native）です。

## 公開前に完成させる中核体験（2026-11-26 設計追加）

**なんとなく残す → あとからメモ同士をつなぐ → つながりを目で見る → 自分の可能性を芽として残す。**

書く時に分類を求めず、たくさん溜まっても検索・任意カテゴリ・局所マップから迷わずたどれる設計です。関連メモは考えを育てる「栄養」として使えます。2026-11-27時点でPhase 10.1〜10.5は実装記録があり、10.6の公開判定は実機・初見ユーザーの検証待ちです。実装済みと実機で検証済みを分けて、下記の記録を確認してください。

- [設計の入口・現状監査](docs/core-growth-loop.md)
- [画面・操作・文言](docs/core-growth-ux.md)
- [データ・保存・移行](docs/core-growth-data.md)
- [実装順・受入条件・公開判定](docs/core-growth-plan.md)
- [実装担当へ渡す短いスタートプロンプト](docs/core-growth-start-prompt.md)
- [実装・検証の記録（実装済み／検証済み／未検証）](docs/core-growth-progress.md)
- [統合検証・公開判定（D01〜D15・実機/初見ユーザーの記録表）](docs/core-growth-verification.md)

実装は既存Phase 0〜8を利用し、[Phase 10.1〜10.6](docs/core-growth-plan.md)で具体化しています。状態バッジの変更やテンプレ変換だけで「芽に育つ体験」が完成したとは判定しません。

## Plusの詳細設計と開発プレビュー

**自分の考えが見渡しやすい上質な地図を中心に、AIの提案、アトリエ、作品集を任意に使える有料体験**です。架空のメモを使う開発プレビューの手順と、Phase 11.0〜11.6の確認結果を記録しています。本番提供と実機・購入・AIの確認は下の進捗記録を参照してください。 [検証の再実行](scripts/e2e/README.md#plusの開発プレビュー)・[実装と検証の記録](docs/plus-implementation-plan.md)

- [まず読む: Plusの体験・無料との境界・初回の提供範囲](docs/plus-experience-design.md)
- [地図: 全体と周囲・見やすさ・位置保持・保存した見方](docs/plus-map-design.md)
- [アトリエと作品集: 材料・案の比較・自分の芽・美しい書出し](docs/plus-atelier-collection-design.md)
- [AIとデータ: 候補・本人の採用・送信許可・保存・移行](docs/plus-ai-data-contracts.md)
- [課金と品質: 利用権・失効後のアクセス・購入状態・受入条件](docs/plus-commerce-validation.md)
- [実装担当向け: Phase 11.0〜11.6の順序と完了条件](docs/plus-implementation-plan.md)
- [そのままコピーして渡す: Plus実装キックオフプロンプト](docs/plus-start-prompt.md)

有料設計の最新の優先順位はこの文書群を使います。旧blueprintの同期中心の計画と販売条件は更新し、無料の手動接続・基本地図・本人が書く芽・全件検索・データ権利を維持します。価格、試用、AI利用枠は未確定です。

内部配布の「きざし比較」は、ホームの「無料と Plus を比較」から試せます。自分で書いたメモと例のメモを使えます。
地図や「その他」の「Plusの使い方」から、目的に合う画面を直接開けます。紹介ページでも、5つの画面を例のメモで体験し、実機と販売条件の確認状況を見られます。[紹介ページのソース](review/plus/) · [紹介ページの書き出し手順](scripts/e2e/README.md#plusの紹介ページ)

- **マインドマップ**では「−」やピンチで縮小すると、中心から放射状に枝が広がります。「−」を最後まで押すと、中心から保存済みの線でたどれる全メモが表示されます。＋のついたメモを選んで「枝 +N」を押すと、枝の先のメモが色つきで見えます。右上の名前を押すと、ひとつ前に見ていた図へ戻れます。画面下の経路を開くと、中心からの道筋と分かれ道を線で見られ、途中の枝へ移れます。全体図の「一望」でも庭の枝やまとまりを見渡せます。[枝の操作を調べた資料](docs/plus-map-design.md#62-他のマインドマップに学んだ枝の操作)
- **星座**は話題名と星図を見て選べます。話題で集めるか、保存した線で集めるかは、切り替え前に図で分かります。「保存した線」の星座には、名前を付けて保存できます。星を選ぶと、つながる線に色がつき、同じ画面で一節を読めます。
- **読み比べ**では、全体図や星座、原文から選んだ2枚を並べて読めます。理由を添えてつなぐか、2枚を作業台に渡せます。
- **つなぐ**では、接点を見出しにして、2枚の原文を横に並べます。小さな候補カードを押すと、その候補の一節に切り替わります。自分の理由を添えてつなぐか、一節を作業台へ渡せます。対応するiPhoneでは端末内AIによる意味の照合も選べます。[候補を見比べる画面](docs/screenshots/plus-connection-review.jpg)
- **アトリエ**では、二つの素材から一枚の案ができる見本を押すと、作業台が開きます。「別案」で引いたカードは元の案と並べて選べます。対応するiPhoneでは、作業台の案や下書きから端末内AIでも別案を引けます。
- **作品づくり**では、一節を並べて自分の言葉を添えられます。画面右上の紙面を押すと、紙の色や文字の位置、出典、地図の場所を見本で選べます。

「記録」では日付ごとのメモ・つながり・作品と振り返りを見返せます。「その他」から保存した下書き、作品集、模擬購入・復元も開けます。[別案を引いて作品にするまでの6画面](docs/screenshots/plus-discovery-craft.jpg) · [比較版のビルドと動作確認](scripts/e2e/README.md#無料と-plus-の比較版)

## コンセプト
- 低圧で書ける（タイトル必須なし）
- 後から再会できる（今日の種）
- 育てられる（growthState / 変換アクション）
- タスク管理アプリ化しない

## MVP実装範囲（iOS向け）
- Home / Write / Seeds / Seed Detail / Garden
- Seed CRUD（ローカル保存）
- growthState: `seed | sprout | tree | archived`
- mood: `calm | excited | uncertain | heavy | bright`（任意）
- importance: `1..5`
- カテゴリUI（保存キーは `tags`）
- 今日の種（ランダム + 簡易スコア）
- 7日間の庭便り（新しい種・手入れ・変換・重なるテーマ）
- 変換アクション（問い / タスク / 記事案 / プロジェクト案）と保存

## UI/UX Polish（World-Class iOS Polish Pass）
- iOSアプリらしいタブバー・ヘッダー・カードUIに統一
- デザイントークン（theme.ts）でカラー・余白・角丸・影を管理
- 日本語UI統一（内部キーは英語のまま）
- 保存時の画面内トーストで低圧なフィードバック
- Safe Area / KeyboardAvoidingView 対応
- ハプティクス（保存・更新・削除）
- 空状態が上質（アイコン + メッセージ + CTA）
- 庭（Garden）画面の育ち状態別カラーアクセント
- accessibilityRole / accessibilityState 設定

## 最終ブラッシュアップ（App Store提出準備）
- 下部の二重余白を解消（Safe Area・タブバー・保存バー・トーストの位置を整理）
- 詳細画面で、変換候補を追加しても編集中の文章が消えない／未保存のまま戻るときは確認
- 「保存中…」「保存しました」の常時トーストを廃止し、失敗時のみ通知
- 「すべてのデータを削除」で内部の復元用コピーも消去
- ホームの設定類を折りたたみ、「新しい種を書く」を上部へ。書く画面は開くとすぐ入力可能
- タップ領域の拡大、文字コントラスト改善、VoiceOverラベルの具体化
- オリジナルのアプリアイコン／スプラッシュ、プライバシーマニフェスト、暗号化申告、EAS設定

## 和紙デザイン（Washi Pass）
- 生成り・和紙白・墨色の配色トークン（`src/styles/theme.ts`）に統一し、朱を差し色に
- 見出しと種の本文は明朝体（端末標準の書体のみ使用。追加フォントなし）
- 和紙の繊維テクスチャを全画面にごく薄く重ねる（`assets/paper*.png`、操作は妨げない）
- アイコン／スプラッシュは「和紙の地に、墨絵のような若い芽と朱の一点」。iOS・Android はOSのスプラッシュに芽を表示
- 育ち方（種・芽・木・保管）をアイコン付きバッジ、大切度を5つの点で表示。色だけに頼らない
- 「今日」「昨日」「3日前」の相対日付、育ち方の一言説明（ホームの設定内にも「種の育ち方」）

## 畑の世界観（Field Pass）
- コンセプトの「種を蒔いて育てる」を、光・水・土・植物で表現（手描き風イラスト、`assets/stage-*.png` `banner-field.png` `soil.png`）
- ホーム: 朱の太陽（光）としずく（水）と畝のバナー。「今日の種」は「今日、光をあてる種」
- ホーム「あなたの畑」: 書いた種が、土の上の種・芽・木として並ぶ（タップで庭へ）
- 庭: 種・芽・木・保管が、土の畝（土色→若草→深緑）に並ぶ
- 詳細: 変換候補は「この種に水をあげる」。書く画面は「種をまく」
- 動きは増やさず、静かな表現のみ（過剰な演出なし）

## はじめての人向け
- 初回起動時だけ、3ステップの短い案内（スキップ可・設定から再表示可）。すでに種がある人には出さない
- 空のホームは「ここに、最初の種をまきましょう」と案内
- 「書く」の入力例、大切度の意味（今日の種に選ばれやすくなる）、育ち方の一言説明、変換候補が何をするかの説明

## つながり（Link Pass）
- 種どうしを双方向につなげる（詳細の「つながり」。検索して選べる）。片方からつなぐと両方に表示
- 「続きを書く」: 元の種の続きとして書くと自動でつながり、詳細に時系列の「この話のながれ」が出る
- 「つながりそうな種」: 共通のカテゴリ・言葉から、理由つきで提案（自動ではつながない）
- 庭の「つながりのまとまり」（根でつながる種のまとまり）と「くり返し出てくる言葉」（タップで検索）
- 種一覧・ホーム・庭のカードに「つながり n」。今日の種の下に「つながる種」。つながる種が最近育つと再会しやすくなる

## 迷わないための工夫（Clarity Pass）
- 各画面の見出し横に「？」。タップで、その画面の見かた・使いかたを短く説明（今日の種・畑・書く・種一覧・庭・詳細）
- タップできる場所に「›」や「タップして開く」「庭で見る」を表示
- 詳細画面: 戻り先を明示（「‹ 種一覧」）、保存状態を常に表示（「未保存の変更があります」「保存済みです」）
- 種一覧: 育ち方のチップ（件数つき）を常に表示、カテゴリ・並び替えは折りたたみ（選択中の内容を要約）、絞り込み中は件数と「絞り込みを解除」
- 庭: 各畝に「一覧で見る」（その育ち方だけの種一覧へ）
- 書く: 種をまくボタンが押せないときは理由を表示。保存後・削除後のトーストで「どこに入ったか／どこから戻せるか」を案内

## メモの使い勝手
- 書きかけは自動で端末に退避され、アプリを閉じても続きから書ける
- 詳細画面は「戻る」で自動保存（本文が空のときだけ確認）
- 育ち方は詳細を開かなくても、詳細画面の上部ですぐ変えられる
- 提出用の文面・手順: [App Store Submission](docs/app-store-submission.md)

## 技術スタック
- Expo SDK 54
- React Native
- TypeScript
- AsyncStorage（ローカル永続化）
- expo-haptics（触感フィードバック）
- @expo/vector-icons（Ionicons）

## はじめかた
```bash
npm install
npm run typecheck
npm run start
```

iOSシミュレータで確認する場合:
```bash
npm run ios
```

> iOSシミュレータ起動には macOS + Xcode が必要です。

## 確認コマンド
| コマンド | 説明 |
|---|---|
| `npm install` | 依存パッケージのインストール |
| `npm run typecheck` | TypeScriptの型チェック |
| `npm run check:store` | App Store 提出前の文面・画像・URL・連絡先の確認（`-- --online` でURLの応答も確認） |
| `npm run start` | Expo DevServer起動 |
| `npm run ios` | iOSシミュレータ起動 |

## 未実装（将来フェーズ）
- AI本接続（Phase 8の準備を利用し、Phase 11.2で実装予定）
- 認証（未定）
- 課金（Phase 11.5で実装予定。販売条件は未確定）
- クラウド同期（未定）
- 通知（未定）
- Apple Developer の配布署名、App Store Connect の登録・提出。現状と手順は [公開準備の記録](docs/app-store-readiness.md) を参照

## 重要方針
- 認証・課金・クラウド同期は未実装
- AI/API連携は未実装（Phase 8準備としてインターフェースのみ）
- 秘密情報は保存しない

## Docs
- [Concept](docs/concept.md)
- [Product Vision](docs/product-vision.md)
- [Seed World](docs/seed-world.md)
- [Target Users](docs/target-users.md)
- [MVP](docs/mvp.md)
- [App Store Readiness](docs/app-store-readiness.md)
- [App Store Submission](docs/app-store-submission.md)
- [Privacy Policy](docs/privacy-policy.md)
- [UX Design](docs/ux-design.md)
- [Architecture](docs/architecture.md)
- [Phase Roadmap](docs/phase-roadmap.md)
- [Phase Contracts](docs/phase-contracts.md)
- [Final Execution Plan](docs/final-execution-plan.md)
- [Non-Goals](docs/non-goals.md)
- [Review Policy](docs/review-policy.md)
- [App Store Readiness](docs/app-store-readiness.md)
- [Product Quality & Subscription Blueprint](docs/product-quality-subscription-blueprint.md)
- [Plus Experience Design](docs/plus-experience-design.md)
- [Plus Implementation Plan](docs/plus-implementation-plan.md)
- [Core Growth Loop](docs/core-growth-loop.md)
- [Core Growth UX](docs/core-growth-ux.md)
- [Core Growth Data](docs/core-growth-data.md)
- [Core Growth Implementation & Validation](docs/core-growth-plan.md)
