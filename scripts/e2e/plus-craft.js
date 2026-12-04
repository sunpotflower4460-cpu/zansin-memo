const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');
const { makeConnection } = require('../../src/data/gardenModel.ts');
const { emptyStoreV3 } = require('../../src/data/gardenV3Model.ts');
const { buildPlusExample } = require('../../src/data/plusExample.ts');
const { buildSeed } = require('../../src/domain/gardenCommands.ts');

const url = process.env.COMPARISON_URL || 'http://127.0.0.1:8104/';
const key = 'kizashi-plus-preview:kizashi-notes:garden:v3';

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXEC });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ja-JP', reducedMotion: 'reduce' });
    const errors = [];
    const external = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => {
      if (/^https?:/.test(request.url()) && new URL(request.url()).origin !== new URL(url).origin) external.push(request.url());
    });
    const { seeds, connections } = buildPlusExample(64); // 60 in the largest connected component
    await page.addInitScript(({ key, data }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(data));
    }, { key, data: { ...emptyStoreV3(), seeds, connections } });
    const button = (name) => page.getByRole('button', { name, exact: true });
    const tab = (name) => page.getByRole('tab', { name, exact: true });
    const heading = (name) => page.getByRole('heading', { name, exact: true });
    const read = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key);
    const shot = async (file) => {
      if (process.env.STUDIO_SCREENSHOTS) await page.screenshot({ path: path.join(process.env.STUDIO_SCREENSHOTS, file + '.png') });
    };
    const enter = async () => {
      await button('無料と Plus を比較').click();
      await page.getByRole('switch', { name: 'Plus を試す' }).click();
    };
    await page.goto(url);
    await enter();
    const original = await read();
    await shot('craft-local');
    await tab('その他').click();
    await button('アトリエを開く').click();
    await page.getByTestId('studio-atelier-entry').getByText('メモを組み合わせる', { exact: true }).waitFor();
    await shot('craft-library');
    await button('アイデアの作業台を開く').click();
    assert.equal(await button('きっかけにメモを置く').isEnabled(), true);
    assert.equal(await button('ひと工夫にメモを置く').count(), 0);
    await button('作業台を閉じる').click();
    await button('その他に戻る').click();
    await tab('地図').click();
    await button('地図を拡大').click();
    await button('庭の全体図を開く').click();
    await button('枝をたどる').click();
    const branches = page.getByTestId('studio-atlas-branches');
    const rainBranch = branches.getByRole('button', { name: '「雨の日の音」のまとまりを開く' });
    const walkBranch = button('「散歩で見つけたもの」のまとまりを開く');
    const travel = rainBranch.getByTestId('studio-atlas-branch-preview');
    await travel.getByText('写真を一枚選ぶ', { exact: true }).waitFor();
    await travel.getByText('一日の便り', { exact: true }).waitFor();
    await walkBranch.getByText('56件', { exact: true }).waitFor();
    assert.equal(await branches.getByRole('button').count(), 2);
    for (const width of [320, 390, 768]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
      const [center, left, track, right] = await Promise.all([
        page.getByTestId('studio-atlas-origin').boundingBox(), rainBranch.boundingBox(),
        branches.getByTestId('studio-atlas-track').boundingBox(), walkBranch.boundingBox(),
      ]);
      assert.ok(center && left && track && right);
      assert.equal(left.y, right.y, 'the first two branches share a level');
      assert.ok(Math.abs(center.x + center.width / 2 - track.x - track.width / 2) < 1);
      assert.ok(left.x >= 0 && right.x + right.width <= width && left.x + left.width <= track.x && track.x + track.width <= right.x);
      assert.ok([left, right].every(({ width, height }) => width >= 44 && height >= 44));
      assert.equal(await branches.getByTestId('studio-atlas-track').locator('path').count(), 2);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await shot('craft-map');
    await button('別のまとまり 4件を見る').click();
    await button('「小さな遊びの入口」のまとまりを開く').waitFor();
    await button('「線でつながっていないメモ」のまとまりを開く').waitFor();
    await button('全体図のはじめへ戻る').click();
    await rainBranch.click();
    await button('「一日の便り」までの経路を見る').click();
    const route = page.getByTestId('studio-atlas-route');
    const routeBox = await route.boundingBox();
    const noteBox = await heading('一日の便り').boundingBox();
    assert.ok(routeBox && noteBox && routeBox.y < noteBox.y, 'the route is shown before the note');
    for (const item of ['散歩の記録', '思い出を呼び戻す手がかり', '雨の日の音', '同じ散歩を音と写真で記録した', '写真を一枚選ぶ', '便りに写真を添える', '一日の便り']) {
      await route.getByText(item, { exact: true }).waitFor();
    }
    await shot('craft-route');
    await route.getByRole('button', { name: '「雨の日の音」の原文を開く', exact: true }).click();
    await heading('元のメモ').waitFor();
    await button('素材に置く').click();
    await button('選んだ素材を開く').getByText('素材 1枚', { exact: true }).waitFor();
    await button('選んだ素材を開く').click();
    await heading('選んだ素材').waitFor();
    await button('素材を閉じる').click();
    await heading('元のメモ').waitFor();
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '選んだ素材を開く');
    await button('経路に戻る').click();
    await route.getByText('同じ散歩を音と写真で記録した', { exact: true }).waitFor();
    await button('この場所を中心に開く').click();
    await page.getByTestId('studio-map-node-example-3').getByText('中心', { exact: true }).waitFor();
    await button('前の中心へ戻る').click();
    await button('星座').click();
    await heading('話題の星座').waitFor();
    await shot('topic-gallery');
    await page.getByLabel('メモから星座を探す').fill('川辺の銀杏');
    await button('「街歩き」の星座を開く').getByText('一致 1件', { exact: true }).waitFor();
    await button('「街歩き」の星座を開く').click();
    await page.getByText('「街歩き」をカテゴリに選んだメモが集まっています。').waitFor();
    assert.equal(await page.getByLabel('この星座のメモを検索').inputValue(), '川辺の銀杏');
    await page.getByText('56件のうち 1件が一致').waitFor();
    await shot('topic-notes');
    await button('星「川辺の銀杏」を選ぶ').click();
    await button('素材に置く').click();
    await shot('craft-stars');
    const tray = button('選んだ素材を開く');
    await tray.getByText('素材 2枚', { exact: true }).waitFor();
    const trayBox = await tray.boundingBox();
    assert.ok(trayBox && trayBox.height >= 44);
    await tray.click();
    const materialReview = page.getByTestId('studio-material-review');
    await heading('メモを読み比べる').waitFor();
    await heading('雨の日の音').waitFor();
    await heading('川辺の銀杏').waitFor();
    await materialReview.getByText('写真に残したあとの印象。', { exact: true }).waitFor();
    await shot('materials-compare');
    for (const width of [320, 768]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 900 });
      for (const label of ['素材を閉じる', '素材を作業台へ持っていく', '理由を添えてつなぐ']) {
        const rect = await button(label).boundingBox();
        assert.ok(rect && rect.height >= 44 && rect.width >= 44 && rect.x >= 0 && rect.x + rect.width <= width);
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await page.setViewportSize({ width: 390, height: 844 });
    assert.deepEqual((await read()).connections, original.connections);
    await button('「川辺の銀杏」の全文を表示').click();
    await materialReview.getByText('川辺の銀杏。写真に残したあとの印象。', { exact: true }).waitFor();
    const relationNote = '雨の日の川辺を、音と景色で残す';
    await button('理由を添えてつなぐ').click();
    await page.getByLabel('つなぐ理由').fill(relationNote);
    await button('つながりを保存').click();
    await heading('保存したつながり').waitFor();
    await page.getByText(relationNote, { exact: true }).waitFor();
    await shot('materials-connected');
    await button('素材を作業台へ持っていく').click();
    await heading('アイデアの作業台').waitFor();
    const choices = page.getByTestId('studio-craft-choices');
    const flow = page.getByTestId('studio-craft-flow');
    const recipeBody = page.getByTestId('studio-craft-body');
    const workAction = button('この案を作品の紙面へ');
    const rain = 'きっかけ。雨の日の音';
    const photo = '手がかり。川辺の銀杏';
    await heading('耳でめくる写真帖').waitFor();
    await button('試してみる。音を足すと景色はどう変わる？').waitFor();
    await button('便りにする。音のあとに写真が届く便り').waitFor();
    assert.equal(await heading('音のあとに写真が届く便り').count(), 0);
    assert.deepEqual(await flow.getByText(/音を読む|景色を想像|写真をめくる/).allTextContents(), ['音を読む', '景色を想像', '写真をめくる']);
    assert.equal(await recipeBody.count(), 0);
    await button('きっかけの素材を編集').getByText('雨の日の音', { exact: true }).waitFor();
    await button('手がかりの素材を編集').getByText('川辺の銀杏', { exact: true }).waitFor();
    const swap = button('最初の2枚を入れ替える');
    await swap.press('Space');
    await button('きっかけの素材を編集').getByText('川辺の銀杏', { exact: true }).waitFor();
    await button('手がかりの素材を編集').getByText('雨の日の音', { exact: true }).waitFor();
    await swap.click();
    await button('きっかけの素材を編集').getByText('雨の日の音', { exact: true }).waitFor();
    await shot('materials-workbench');
    await button('試してみる。音を足すと景色はどう変わる？').press('Space');
    await heading('音を足すと景色はどう変わる？').waitFor();
    await flow.getByText('変化を比べる', { exact: true }).waitFor();
    const letter = button('便りにする。音のあとに写真が届く便り');
    await letter.click();
    assert.equal(await letter.getAttribute('aria-pressed'), 'true');
    await heading('音のあとに写真が届く便り').waitFor();
    await flow.getByText('写真を届ける', { exact: true }).waitFor();
    const readIdea = button('案を読む');
    await readIdea.click();
    await recipeBody.waitFor();
    assert.match(await recipeBody.innerText(), /その音の場面を写した写真を一枚届ける/);
    const showRoles = button('素材がどう活きたか');
    await showRoles.click();
    assert.equal(await recipeBody.count(), 0);
    await page.getByText('先に届く便りに音の手がかりを添える。', { exact: true }).waitFor();
    assert.equal(await button(rain).getAttribute('aria-pressed'), 'true');
    assert.equal(await page.getByText('返事が来たら、答え合わせに写真を届ける。', { exact: true }).count(), 0);
    await button(photo).click();
    await page.getByText('返事が来たら、答え合わせに写真を届ける。', { exact: true }).waitFor();
    assert.equal(await page.getByText('先に届く便りに音の手がかりを添える。', { exact: true }).count(), 0);
    const dockBefore = await workAction.boundingBox();
    assert.ok(dockBefore && dockBefore.y + dockBefore.height <= 844);
    await shot('craft-roles');
    const draw = button('別案を引く');
    const deck = page.getByTestId('studio-idea-deck');
    const deckTitle = deck.getByRole('heading').last();
    await draw.click();
    assert.equal(await deckTitle.textContent(), '音のあとに写真が届く便り');
    await shot('draw-original');
    await button('レシピで引く').click();
    const firstDraw = await deckTitle.textContent();
    await shot('draw-revealed');
    const another = button('レシピでもう一案');
    await another.evaluate((control) => {
      const random = Math.random;
      try { Math.random = () => 0; control.click(); control.click(); control.click(); }
      finally { Math.random = random; }
    });
    await page.waitForFunction(() => document.querySelector('[aria-label="レシピでもう一案"]')?.getAttribute('aria-disabled') === 'true');
    const lastDraw = await deckTitle.textContent();
    const hand = deck.getByTestId('studio-idea-hand');
    const middleCard = hand.getByRole('button').nth(2);
    await middleCard.press('Space');
    const middleDraw = await deckTitle.textContent();
    assert.equal(await middleCard.getAttribute('aria-pressed'), 'true');
    const drawn = [firstDraw, middleDraw, lastDraw];
    assert.equal(new Set(drawn).size, 3);
    assert.ok(drawn.every((title) => title.startsWith('音のあとに写真が届く便り・')));
    await button('元の案に戻る').click();
    assert.equal(await deckTitle.textContent(), '音のあとに写真が届く便り');
    await button(`${firstDraw}のカードを選ぶ`).click();
    assert.equal(await deckTitle.textContent(), firstDraw);
    await button('案を引く画面から作業台へ戻る').click();
    assert.equal(await heading(firstDraw).count(), 0);
    assert.equal((await read()).atelierProjects.length, 0);
    await button('作業台を閉じる').click();
    await heading('メモを読み比べる').waitFor();
    await button('「川辺の銀杏」を素材から外す').click();
    await button('「雨の日の音」を素材から外す').click();
    await button('素材を閉じる').click();
    await heading('川辺の銀杏').waitFor();
    await button('星座のメモへ戻る').click();
    assert.equal(await page.getByLabel('この星座のメモを検索').inputValue(), '川辺の銀杏');

    await tab('つなぐ').click();
    await button('言葉で探す').waitFor();
    await page.getByText('「散歩の写真は自然に撮り続けている。」', { exact: true }).waitFor();
    const insight = page.getByTestId('studio-insight-card');
    await insight.getByText('写真を一枚選んで書く', { exact: true }).waitFor();
    assert.deepEqual(await insight.getByTestId('studio-insight-term').allTextContents(), ['手軽', '写真']);
    const quotesFromInsight = ['帰り道の気づきを、もっと手軽に残してみたい。', '散歩の写真は自然に撮り続けている。'];
    assert.deepEqual(await insight.getByTestId('studio-insight-excerpt').allTextContents(), quotesFromInsight.map((quote) => '「' + quote + '」'));
    await button('端末内AIも使う').click();
    await page.getByText('この端末では、共通の言葉や話題から候補を表示します。', { exact: true }).waitFor();
    await button('言葉で探す').click();
    await shot('craft-insights');
    await button('この2枚でアイデアをつくる').click();
    assert.deepEqual((await read()).connections.filter(({ note }) => note !== relationNote), original.connections);
    const title = '一枚から始まる日記';
    await heading(title).waitFor();
    await shot('craft-diary');
    await page.setViewportSize({ width: 320, height: 568 });
    await shot('craft-compact');
    const slots = await Promise.all(['きっかけの素材を編集', '手がかりの素材を編集', 'ひと工夫にメモを置く'].map((label) => button(label).boundingBox()));
    assert.ok(slots.every((rect) => rect && rect.width >= 44 && rect.x >= 0 && rect.x + rect.width <= 320));
    for (const control of await choices.getByRole('button').all()) {
      const rect = await control.boundingBox();
      assert.ok(rect && rect.height >= 44 && rect.x >= 0 && rect.x + rect.width <= 320);
    }
    const dock = await workAction.boundingBox();
    assert.ok(dock && dock.height >= 44 && dock.y + dock.height <= 568);
    const drawBox = await draw.boundingBox();
    assert.ok(drawBox && drawBox.height >= 44 && drawBox.y + drawBox.height <= dock.y);
    for (const step of await flow.getByText(/一枚選ぶ|一言添える|翌日また探す/).all()) {
      const rect = await step.boundingBox();
      assert.ok(rect && rect.x >= 0 && rect.x + rect.width <= 320 && rect.y + rect.height <= dock.y,
        `craft step out of view: ${await step.textContent()} ${JSON.stringify({ rect, dock })}`);
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 320));
    await page.setViewportSize({ width: 390, height: 844 });
    await showRoles.click();
    await page.getByText('「帰り道の気づきを、もっと手軽に残してみたい。」', { exact: true }).last().waitFor();
    await showRoles.click();
    await button('きっかけの素材を編集').click();
    assert.equal(await button('帰り道の気づきを、もっと手軽に残してみたい。').getAttribute('aria-pressed'), 'true');
    await button('作業台に戻る').click();
    await button('ひと工夫にメモを置く').click();
    await page.getByLabel('作業台の素材を探す').fill('雨の日の音');
    await button('雨の日の音を素材に置く').click();
    await button('便りにする。散歩の記録からの往復便').click();
    await flow.getByText('返事に音を一言', { exact: true }).waitFor();
    await readIdea.click();
    await recipeBody.waitFor();
    assert.match(await recipeBody.innerText(), /追伸\n「軒下で聞いた音/);
    await button('試してみる。散歩の記録を試す一日').click();
    await flow.getByText('二行を比べる', { exact: true }).waitFor();
    await button('体験にする。' + title).click();
    await flow.getByText('音から場面を当てる', { exact: true }).waitFor();
    await shot('craft-workbench');
    const before = await read();
    assert.equal(before.atelierProjects.length, 0);
    assert.equal(before.collectionItems.length, 0);
    await draw.click();
    await button('レシピで引く').click();
    const chosenTitle = await deckTitle.textContent();
    assert.match(chosenTitle, /^一枚から始まる日記・/);
    await button('この案を作業台へ').click();
    await heading(chosenTitle).waitFor();
    await shot('draw-workbench');
    await workAction.click();
    const draft = await read();
    assert.equal(draft.atelierProjects.length, 1);
    assert.equal(draft.atelierRevisions.length, 1);
    assert.equal(draft.atelierSuggestions[0].evidence.length, 3);
    assert.deepEqual(draft.atelierSuggestions[0].evidence.slice(0, 2).map(({ quote }) => quote), quotesFromInsight);
    assert.equal(draft.collectionItems.length, 0);
    assert.equal(await page.getByLabel('作品の題名').inputValue(), chosenTitle);
    const assembly = page.getByTestId('studio-work-assembly');
    const strips = assembly.getByTestId('work-assembly-quote');
    const quotes = draft.atelierSuggestions[0].evidence.map(({ quote }) => quote);
    assert.deepEqual(await strips.allTextContents(), quotes);
    await page.setViewportSize({ width: 320, height: 568 });
    const move = button('「写真を一枚選ぶ」を一つ前へ');
    const moveBox = await move.boundingBox();
    assert.ok(moveBox && moveBox.width >= 44 && moveBox.height >= 44 && moveBox.x + moveBox.width <= 320);
    await move.press('Space');
    assert.equal(await assembly.getByTestId('work-assembly-placed').getByTestId('work-assembly-quote').textContent(), quotes[1]);
    await button('「雨の日の音」を紙面から外す').click();
    assert.deepEqual(await strips.allTextContents(), [quotes[1], quotes[0]]);
    await button('「雨の日の音」を紙面に加える').click();
    assert.deepEqual(await strips.allTextContents(), [quotes[1], quotes[0], quotes[2]]);
    await button('「雨の日の音」を紙面から外す').click();
    const bridge = '写真から、そのときの光を一行だけ書く。';
    const line = page.getByLabel('一節をつなぐ自分の言葉');
    await line.fill(bridge);
    await button('案を仕上げる').click();
    assert.equal(await page.getByLabel('作品に残す文章').inputValue(), draft.atelierRevisions[0].text);
    await button('一節を綴る').click();
    assert.deepEqual(await strips.allTextContents(), [quotes[1], quotes[0]]);
    assert.equal(await line.inputValue(), bridge);
    await button('紙面と出典を選ぶ').click();
    await button('白い紙').press('Space');
    assert.equal(await button('白い紙').getAttribute('aria-pressed'), 'true');
    await button('紙面と出典を閉じる').click();
    await page.setViewportSize({ width: 390, height: 844 });
    await shot('works-assembly');
    await button('紙面を確認').click();
    await heading('作品のプレビュー').waitFor();
    const paper = page.getByTestId('work-paper');
    const excerptPaper = paper.getByTestId('paper-assembled-excerpt');
    const expectedPaper = [quotes[1], bridge, quotes[0]];
    assert.deepEqual(await excerptPaper.allTextContents(), [quotes[1], quotes[0]]);
    const visiblePaper = await paper.innerText();
    assert.ok(expectedPaper.every((text, i) => visiblePaper.indexOf(text) >= 0 && (i === 0 || visiblePaper.indexOf(text) > visiblePaper.indexOf(expectedPaper[i - 1]))));
    await shot('craft-paper');
    const workSources = button('紙面に綴った一節');
    const materialLabels = ['きっかけ。散歩の記録', '手がかり。写真を一枚選ぶ', 'ひと工夫。雨の日の音'];
    await workSources.click();
    assert.equal(await button(materialLabels[1]).getAttribute('aria-pressed'), 'true');
    assert.equal(await button(materialLabels[2]).count(), 0);
    await workSources.click();
    await button('作品集に残す').click();
    await page.getByText('作品集に残しました', { exact: true }).waitFor();
    await page.waitForFunction((key) => JSON.parse(localStorage.getItem(key)).collectionItems.length === 1, key);
    await page.reload();
    await enter();
    await tab('その他').click();
    await button('作品集を開く').click();
    await button('作品を開く').click();
    const saved = await read();
    assert.equal(saved.collectionRevisions[0].textSnapshot, bridge);
    assert.equal(saved.collectionRevisions[0].layout.paper, 'white');
    assert.equal(saved.collectionRevisions[0].title, chosenTitle);
    assert.equal(saved.collectionRevisions[0].atelierRevisionId, saved.atelierRevisions[0].id);
    assert.deepEqual(saved.collectionRevisions[0].assembly, { suggestionId: saved.atelierSuggestions[0].id, order: [1, 0] });
    assert.deepEqual(saved.collectionRevisions[0].materialSnapshotIds, [saved.atelierRevisions[0].materialSnapshotIds[1], saved.atelierRevisions[0].materialSnapshotIds[0]]);
    assert.deepEqual(await excerptPaper.allTextContents(), [quotes[1], quotes[0]]);
    await workSources.click();
    const savedSources = page.getByTestId('studio-craft-sources');
    for (const i of [1, 0]) {
      await button(materialLabels[i]).click();
      await savedSources.getByText('「' + quotes[i] + '」', { exact: true }).waitFor();
    }
    await button(materialLabels[1]).click();
    await shot('craft-work-sources');
    assert.deepEqual(saved.seeds, original.seeds);
    const link = saved.connections.find(({ aSeedId, bSeedId }) => aSeedId === 'example-1' && bSeedId === 'example-63');
    assert.equal(link?.note, relationNote);
    assert.deepEqual(saved.connections.filter((edge) => edge !== link), original.connections);
    await button('作品集に戻る').click();
    await button('その他に戻る').click();
    await button('アトリエを開く').click();
    await button(chosenTitle + 'を再開').click();
    await button('残した版').click();
    await button('作業台で使った一節').click();
    for (const [i, { quote }] of saved.atelierSuggestions[0].evidence.entries()) {
      await button(materialLabels[i]).click();
      await page.getByText('「' + quote + '」', { exact: true }).last().waitFor();
    }
    await button('書く').click();
    await shot('draft-ai-entry');
    await button('下書きからAIで別案を引く').click();
    await deck.getByText('下書きの冒頭', { exact: true }).waitFor();
    await deck.getByText('端末内AIは対応するiPhoneで使えます。', { exact: true }).waitFor();
    assert.equal(await deckTitle.textContent(), chosenTitle);
    await shot('draft-draw');
    await button('案を引く画面から下書きへ戻る').click();
    assert.equal(await page.getByLabel('アトリエの下書き').inputValue(), saved.atelierRevisions[0].text);
    assert.deepEqual((await read()).atelierSuggestions, saved.atelierSuggestions);
    assert.deepEqual(external, []);
    assert.deepEqual(errors, []);
    await checkManyAtlasBranches(browser);
    await checkContinuousDraft(browser);
    console.log('PASS branch navigation, recipe draws, draft autosave and retry, saved work and its sources');
  } finally { await browser.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });

async function checkContinuousDraft(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 740 }, locale: 'ja-JP' });
  try {
    await page.addInitScript((key) => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (name === key && window.blockDraftWrite) throw new Error('draft save interrupted');
        return setItem.call(this, name, value);
      };
    }, key);
    await page.goto(url);
    const button = (name) => page.getByRole('button', { name, exact: true });
    await button('無料と Plus を比較').click();
    await button('例の庭を開く').click();
    await page.getByRole('switch', { name: 'Plus を試す' }).click();
    await page.getByRole('tab', { name: 'その他', exact: true }).click();
    await button('アトリエを開く').click();
    await button('新しいアトリエ').click();
    const input = page.getByLabel('アトリエの下書き');
    await input.waitFor();
    const read = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key)).atelierDrafts[0].text, key);
    await page.clock.install();
    await page.clock.pauseAt(Date.now() + 1000);
    let text = '';
    for (let i = 1; i <= 12; i++) {
      text += `窓辺で見たこと ${i}。\n`;
      await input.evaluate((field, value) => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(field, value);
        field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
      }, text);
      await page.clock.runFor(150);
    }
    assert.equal(await input.inputValue(), text);
    const saved = await read();
    assert.ok(saved && saved !== text && text.startsWith(saved), 'continuous typing is saved before the first pause');
    await page.evaluate(() => { window.blockDraftWrite = true; });
    await page.clock.resume();
    await button('下書きを保存').click();
    await page.getByText('下書きを保存できませんでした。入力は残っています。', { exact: true }).waitFor();
    assert.equal(await input.inputValue(), text);
    assert.equal(await read(), saved);
    await page.evaluate(() => { window.blockDraftWrite = false; });
    await button('下書きを保存').click();
    await page.getByText('下書きを保存しました', { exact: true }).waitFor();
    assert.equal(await read(), text);
  } finally {
    await page.close();
  }
}

async function checkManyAtlasBranches(browser) {
  const page = await browser.newPage({ viewport: { width: 320, height: 568 }, locale: 'ja-JP' });
  try {
    const { seeds, connections } = buildPlusExample(8);
    const center = seeds[0];
    for (let i = 1; i <= 13; i++) {
      const branch = buildSeed(`test-branch-${i}`, { title: `別の枝 ${i}`, body: `第${i}の枝にあるメモ。`, tags: [] }, center.createdAt);
      const leaf = buildSeed(`test-leaf-${i}`, { title: `その先 ${i}`, body: `第${i}の枝をたどった先にあるメモ。`, tags: [] }, center.createdAt);
      seeds.push(branch, leaf);
      connections.push(makeConnection(center.id, branch.id, 'manual', center.createdAt), makeConnection(branch.id, leaf.id, 'manual', center.createdAt));
    }
    await page.addInitScript(({ key, data }) => localStorage.setItem(key, JSON.stringify(data)), { key, data: { ...emptyStoreV3(), seeds, connections } });
    await page.goto(url);
    const button = (name) => page.getByRole('button', { name, exact: true });
    await button('無料と Plus を比較').click();
    await page.getByRole('switch', { name: 'Plus を試す' }).click();
    await button('庭の全体図を開く').click();
    const overview = page.getByTestId('studio-atlas-overview');
    await overview.getByText('14枝', { exact: true }).waitFor();
    assert.equal(await overview.getByRole('button').count(), 13);
    await button('残り2枝を見る').click();
    assert.equal(await overview.getByRole('button').count(), 14);
    assert.equal(await button('一望').getAttribute('aria-pressed'), 'true');
    const atlasCards = await overview.getByRole('button').all();
    for (const card of atlasCards) {
      const box = await card.boundingBox();
      assert.ok(box && box.width >= 44 && box.height >= 44 && box.x >= 0 && box.x + box.width <= 320);
    }
    await button('枝をたどる').click();
    const nodes = page.getByTestId('studio-atlas-branches').getByRole('button');
    assert.equal(await nodes.count(), 6);
    await button('ほかのまとまりを表示').click();
    await button('ほかのまとまりを表示').click();
    assert.equal(await nodes.count(), 14);
    const entry = nodes.last();
    const label = await entry.getAttribute('aria-label');
    await entry.click();
    await button('全体図のはじめへ戻る').click();
    await page.waitForFunction((label) => document.activeElement?.getAttribute('aria-label') === label, label);
    assert.equal(await nodes.count(), 14);
    const box = await entry.boundingBox();
    assert.ok(box && box.y >= 0 && box.y + box.height <= 568);
  } finally {
    await page.close();
  }
}
