const assert = require('node:assert/strict');
const { chromium } = require('playwright');

const comparisonUrl = process.env.COMPARISON_URL || 'http://127.0.0.1:8104/';
const productionUrl = process.env.FREE_E2E_URL || 'http://127.0.0.1:8102/';
const coreKey = 'kizashi-notes:garden:v2';
const previewKey = 'kizashi-plus-preview:kizashi-notes:garden:v3';

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXEC });
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 667 }, locale: 'ja-JP' });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const button = (name) => page.getByRole('button', { name, exact: true });
    const heading = (name) => page.getByRole('heading', { name, exact: true });
    const readStore = (key) => page.evaluate((value) => JSON.parse(localStorage.getItem(value)), key);

    await page.goto(productionUrl);
    await button('メモを書く').waitFor();
    assert.equal(await button('無料と Plus を比較').count(), 0);

    await page.goto(comparisonUrl);
    await button('メモを書く').click();
    const regularMemo = '比較の外で書いたメモ。';
    await page.getByLabel('メモの本文').fill(regularMemo);
    await button('保存する').click();
    await button('続けて書く').waitFor();
    await page.getByLabel('ホームタブ', { exact: true }).click();
    await button('無料と Plus を比較').click();
    const toggle = page.getByRole('switch', { name: 'Plus を試す', exact: true });
    await toggle.waitFor();
    assert.equal(await toggle.isChecked(), false);
    await button('例の庭を開く').click();
    await heading('無料版の地図').waitFor();
    await heading('散歩の記録').waitFor();
    assert.equal(await heading('考えの地図').count(), 0);
    assert.equal(await button('アトリエを開く').count(), 0);
    assert.equal(await button('作品集を開く').count(), 0);
    await page.getByLabel('リストで見る', { exact: true }).click();
    const examples = await readStore(previewKey);

    await toggle.click();
    await heading('考えの地図').waitFor();
    assert.equal(await toggle.isChecked(), true);
    assert.equal(await heading('無料版の地図').count(), 0);
    await button('Plusの使い方').click();
    await heading('Plusの使い方').waitFor();
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '使い方を閉じる');
    await button('使い方を閉じる').click();
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Plusの使い方');
    await button('Plusの使い方').click();
    await button('星座へ進む').click();
    await heading('話題の星座').waitFor();
    await button('Plusの使い方').click();
    await button('マインドマップへ進む').click();
    await button('庭の全体図を開く').waitFor();
    await page.getByRole('tab', { name: 'その他', exact: true }).click();
    await button('作品集を開く').click();
    await heading('作品集').waitFor();
    await button('その他に戻る').click();
    await button('アトリエを開く').click();
    await button('新しいアトリエ').click();
    const draft = page.getByLabel('アトリエの下書き', { exact: true });
    const text = '例の文章は無料に戻しても残る。';
    await draft.fill(text);
    await button('下書きを保存').click();
    await page.getByText('下書きを保存しました', { exact: true }).waitFor();
    await toggle.click();
    await page.getByText('無料版を表示中', { exact: true }).waitFor();
    assert.equal(await draft.inputValue(), text);
    assert.equal(await button('この版を残す').count(), 0);
    await button('アトリエを閉じる').click();
    assert.equal(await button('新しいアトリエ').count(), 0);
    await button('地図に戻る').click();
    await heading('無料版の地図').waitFor();

    await button('購入と復元を試す').click();
    await button('購入成功を試す').click();
    await page.getByText('試験用の利用権を反映しました', { exact: true }).waitFor();
    await button('確認画面を閉じる').click();
    await heading('考えの地図').waitFor();
    assert.equal(await toggle.isChecked(), true);
    await page.getByRole('tab', { name: 'その他', exact: true }).click();
    await button('購入と復元を試す').click();
    await button('試験条件を変える').click();
    await button('満了を表示').click();
    await button('確認画面を閉じる').click();
    await heading('無料版の地図').waitFor();
    assert.equal(await toggle.isChecked(), false);
    await button('比較を閉じる').click();
    await button('無料と Plus を比較').click();
    await button('アトリエを開く').click();
    await button(/を再開$/).click();
    assert.equal(await draft.inputValue(), text);
    assert.deepEqual((await readStore(previewKey)).seeds, examples.seeds);
    assert.deepEqual((await readStore(coreKey)).seeds.map((seed) => seed.body), [regularMemo]);
    const savedStorage = await page.evaluate(() => ({ local: { ...localStorage }, session: { ...sessionStorage } }));
    const openExample = (feature) => page.goto(new URL(`?plus=${feature}`, comparisonUrl).href);
    await openExample('map');
    await heading('庭の全体図').waitFor();
    await button('「雨の日の音」のまとまりを開く').waitFor();
    await openExample('map&view=mindmap');
    await page.getByTestId('studio-map-folded-branch').waitFor();
    await page.getByTestId('studio-map-node-example-2').waitFor();
    await page.setViewportSize({ width: 320, height: 568 });
    const canvas = page.getByTestId('studio-map-canvas');
    async function switchPattern(id, label, title) {
      await button('サンプルを切り替える').click();
      await heading('マインドマップのサンプル').waitFor();
      await button(`${label}例を開く`).click();
      await page.waitForURL((url) => url.searchParams.get('pattern') === id);
      await canvas.getByRole('button', { name: title, exact: true }).waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await switchPattern('spread', '中心から広がる', 'ベランダ菜園');
    assert.equal(await canvas.getByTestId(/^studio-map-node-/).count(), 5);
    await switchPattern('paths', '枝の先へ伸びる', '旅のしおり');
    await canvas.getByRole('button', { name: '港の写真', exact: true }).click();
    assert.equal(await canvas.getByTestId('studio-map-active-connection').count(), 2);
    await button('サンプルを切り替える').click();
    await button('サンプル選択を閉じる').click();
    assert.equal(await canvas.getByTestId('studio-map-active-connection').count(), 2);
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'サンプルを切り替える');
    await switchPattern('linked', '枝どうしがつながる', '読書会の準備');
    assert.equal(await canvas.getByTestId('studio-map-cross-connection').count(), 1);
    await switchPattern('groups', 'まとまりで見渡す', '文化祭の準備');
    await canvas.getByTestId('studio-map-folded-branch').waitFor();
    await button(/^続きの枝 \d+件を探す$/).click();
    for (const group of ['会場づくり', 'お知らせ', '当日の記録']) await button(`「${group}」のまとまりを開く`).waitFor();
    await page.setViewportSize({ width: 375, height: 667 });
    await openExample('stars');
    await heading('話題の星座').waitFor();
    await button('「街歩き」の星座を開く').waitFor();
    await openExample('connect');
    await heading('つながりの候補').waitFor();
    await page.getByText('写真を一枚選んで書く', { exact: true }).waitFor();
    await button('つながりを保存').click();
    await page.getByText('つながりを保存しました', { exact: true }).waitFor();
    await page.reload();
    await page.getByText('写真を一枚選んで書く', { exact: true }).waitFor();
    await openExample('atelier');
    await heading('アイデアの作業台').waitFor();
    await button('別案を引く').click();
    await button('レシピで引く').click();
    await button('レシピでもう一案').waitFor();
    await openExample('works');
    await heading('一枚から始まる日記').waitFor();
    await button('もとにした案と一節').click();
    await page.getByTestId('studio-craft-sources').getByText('写真を一枚選ぶ', { exact: true }).waitFor();
    assert.deepEqual(await page.evaluate(() => ({ local: { ...localStorage }, session: { ...sessionStorage } })), savedStorage);
    await button('紹介ページに戻る').click();
    await page.waitForURL('**/#feature-works');
    await openExample('map&view=mindmap&pattern=spread');
    await button('紹介ページに戻る').click();
    await page.waitForURL('**/#map-samples');

    await page.goto(new URL('?plus=map', productionUrl).href);
    await button('メモを書く').waitFor();
    assert.equal(await button('紹介ページに戻る').count(), 0);
    assert.deepEqual(errors, []);
    if (process.env.PLUS_REVIEW_SHELL) {
      const mobile = await browser.newPage({ isMobile: true, viewport: { width: 390, height: 740 },
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 Version/18.6 Mobile/15E148 Safari/604.1' });
      const url = new URL('?plus=map&view=mindmap', comparisonUrl).href;
      await mobile.route((asset) => /Ionicons[^/]*\.ttf$/.test(asset.pathname), (route) => route.abort());
      await mobile.route(url, (route) => route.fulfill({ path: process.env.PLUS_REVIEW_SHELL, contentType: 'text/html' }));
      await mobile.goto(url);
      await mobile.getByTestId('studio-map-folded-branch').waitFor();
      const embedded = await mobile.evaluate(async () => {
        await document.fonts.ready;
        const font = Array.from(document.fonts).find(({ family }) => family.replaceAll('"', '') === 'ionicons');
        return font?.status;
      });
      assert.equal(embedded, 'loaded', 'packaged icons render even when their HTTP font file cannot load');
      await mobile.close();
    }
    console.log('PASS production exclusion, Plus switch, guide focus, isolated review examples, and four switchable map patterns');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
