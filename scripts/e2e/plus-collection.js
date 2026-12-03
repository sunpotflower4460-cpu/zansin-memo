const assert = require('node:assert/strict');
const { mkdirSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXEC });
  const out = process.env.PLUS_EXPORT_DIR || join(tmpdir(), 'kizashi-plus-files');
  mkdirSync(out, { recursive: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
    const button = (name) => page.getByRole('button', { name, exact: true });
    const read = () => page.evaluate(() => JSON.parse(localStorage.getItem('kizashi-plus-preview:kizashi-notes:garden:v3')));
    await page.goto(process.env.PLUS_E2E_URL || 'http://localhost:8101/');
    await button('例の庭を開く').click();
    await page.getByLabel('地図と全件を探す').fill('散歩の記録');
    await button('散歩の記録 · 選ぶ').first().click();
    await button('アトリエで開く').click();
    const text = '朝の気づきを一枚に。🌱\n見つけた光を、明日の言葉にする。';
    await page.getByLabel('アトリエの下書き').fill(text);
    await button('この版を残す').click();
    await button('この版を作品にする').click();
    await page.getByLabel('作品の題名').fill('散歩からの便り');
    await button('散歩の記録の当時の材料を作品に残す').click();
    await button('白い紙').press('Space');
    await button('文章を中央に置く').click();
    assert.equal(await button('文章を中央に置く').getAttribute('aria-pressed'), 'true');
    await button('紙面を確認').click();
    const paper = page.getByTestId('work-paper');
    assert.equal(await paper.evaluate((element) => getComputedStyle(element).backgroundColor), 'rgb(255, 253, 249)');
    assert.equal((await read()).collectionItems.length, 0);
    await button('作品集に残す').click();
    async function expectFocus(control) {
      const target = await control.elementHandle();
      try { await page.waitForFunction((element) => document.activeElement === element, target); }
      finally { await target.dispose(); }
    }
    const returnToWork = button('開いていた作品版に戻る');
    for (const [open, heading] of [['作ったときの材料を見る', '作ったときの材料'], ['現在の原文を開く', '現在の原文']]) {
      await button(open).press('Enter');
      await page.getByRole('heading', { name: heading, exact: true }).waitFor();
      await expectFocus(returnToWork);
      await page.keyboard.press('Enter');
      await expectFocus(button(open));
    }
    console.log('PASS keyboard focus returns to the same material control for historical and current text');
    async function exportFile(format, name) {
      await button(`${format}ファイルを作る`).click();
      await page.getByText('ファイルを用意しました', { exact: true }).waitFor();
      const [download] = await Promise.all([page.waitForEvent('download'), button('ファイルを取り出す・共有').click()]);
      const path = join(out, name);
      await download.saveAs(path);
      return readFileSync(path);
    }
    const png = await exportFile('PNG', 'card.png');
    assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16), 960);
    assert.equal(png.readUInt32BE(20), 1200);
    await button('作品集に戻る').click();
    await button('アトリエに戻る').click();
    await button('この版を作品にする').click();
    await page.getByLabel('作品の題名').fill('散歩と写真の地図');
    await button('地図と文章の1ページ').click();
    await button('散歩の記録を図に含める').click();
    await button('雨の日の音を図に含める').click();
    await button('図を文章の下に置く').press('Space');
    await button('紙面を確認').click();
    const composition = await paper.innerText();
    const textStart = composition.indexOf('朝の気づきを一枚に。');
    assert.ok(textStart >= 0 && textStart < composition.indexOf('実線は保存したときのつながり'));
    await button('作品集に残す').click();
    const pdf = await exportFile('PDF', 'page.pdf');
    assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
    const state = await read();
    assert.equal(state.collectionItems.length, 2);
    assert.equal(state.collectionExportReceipts.length, 2);
    assert.equal(state.collectionRevisions[0].layout.textAlign, 'center');
    assert.equal(state.collectionRevisions[1].layout.mapPosition, 'below');
    assert.equal(state.collectionRevisions[1].mapSnapshot.confirmedConnections.length, 1);
    assert.equal(state.seeds.some((seed) => seed.synthesis), false);
    assert.equal(state.connections.length, 60);
    console.log('PASS private works from a fixed revision, exact return, PNG and PDF downloads', out);
    if (process.env.PLUS_TEST_EXPIRY === '1') {
      await button('本文・題名を編集').click();
      const edit = page.getByLabel('保存済み作品の本文');
      const changed = '満了の前後も、自分の文章を残せる。🌱';
      await edit.fill(changed);
      await button('利用権の動作を試す').click();
      await button('満了を表示').click();
      await page.getByRole('heading', { name: '現在の試験状態 · 満了' }).waitFor();
      await button('確認画面を閉じる').click();
      assert.equal(await edit.inputValue(), changed);
      await button('変更を保存').click();
      const after = await exportFile('PDF', 'page-after-expiry.pdf');
      assert.notDeepEqual(after, pdf);
      const afterSave = await read();
      const fixed = afterSave.collectionRevisions[1];
      const revised = afterSave.collectionRevisions[2];
      assert.equal(revised.textSnapshot, changed);
      assert.equal(revised.previousRevisionId, fixed.id);
      assert.deepEqual(revised.mapSnapshot, fixed.mapSnapshot);
      assert.deepEqual(revised.layout, fixed.layout);
      assert.equal(afterSave.collectionExportReceipts.at(-1).collectionRevisionId, revised.id);
      assert.equal(afterSave.aiRequestReceipts.length, 0);
      console.log('PASS simulated expiry preserves input, saves a basic edit and regenerates the same PDF layout');
      await button('本文・題名を編集').click();
      const long = `${'長い日本語の作業メモです。🌱\n'.repeat(100)}ここが本文の最後の行です。`;
      await edit.fill(long);
      await button('変更を保存').click();
      await page.getByText('一枚には収まりません。文章を調整するか、テキストで取り出せます。', { exact: true }).waitFor();
      assert.equal(await button('PDFファイルを作る').isDisabled(), true);
      const savedText = await exportFile('テキスト', 'long-work.txt');
      assert.equal(savedText.toString('utf8').includes(long), true);
      console.log('PASS overflow blocks cropped paper output and keeps the entire text export');
    }
  } finally { await browser.close(); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
