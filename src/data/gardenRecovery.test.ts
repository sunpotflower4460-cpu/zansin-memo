import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bloomSeed, captureAndConnect, captureSeed, connectSeeds, promoteToSprout, setArchived, softDeleteSeed, undoPromotion, updateSeedFields,
} from '../domain/gardenCommands';
import { buildTextExport } from '../utils/exportFormat';
import { toSeedSnippet, buildMatchExcerpt } from '../utils/seedText';
import { parseTags } from '../utils/seedUtils';
import { emptyStore, parseStoreV2, serializeStore } from './gardenModel';
import { KEYS, loadGarden } from './gardenStorage';
import { GardenWriter } from './gardenWriter';
import { FakeStorage, makeSeed } from './testSupport';

const NOW = '2026-03-01T00:00:00.000Z';
const LATER = '2026-03-01T00:01:00.000Z';

const make = (storage = new FakeStorage()) => {
  const scheduled: Array<() => void> = [];
  const writer = new GardenWriter(storage, emptyStore(), {
    draftDebounceMs: 1,
    schedule: (fn) => scheduled.push(fn),
    cancel: () => undefined,
  });
  return { storage, writer, scheduled };
};
const capture = (id: string, body = `本文${id}`) => captureSeed({ commandId: `cmd-${id}`, seedId: id, input: { body }, now: NOW });
const stored = (storage: FakeStorage) => {
  const parsed = parseStoreV2(storage.data.get(KEYS.main) ?? '');
  assert.equal(parsed.ok, true);
  return parsed.ok ? parsed.store : emptyStore();
};
const draft = { id: 'd1', kind: 'new' as const, body: '書きかけ', updatedAt: NOW };

// ---- 全データ削除: marker が残っているのに保存を再開しない ----

test('delete-all: when a retry cannot rewrite the marker but the old marker remains, saving stays stopped', async () => {
  const { storage, writer } = make();
  await writer.run(capture('A'));
  storage.failNext('multiRemove');
  assert.equal((await writer.deleteAll()).ok, false);
  storage.failNext('setItem', KEYS.deletingMarker);
  assert.equal((await writer.retryDeleteAll()).ok, false);

  const saved = await writer.run(capture('B'));
  assert.equal(saved.ok, false); // 保存できたと返すと、次の起動で消える
  assert.equal(writer.getStatus().deleting, true);
});

test('delete-all: a marker that was written although the call failed also keeps saving stopped', async () => {
  const { storage, writer } = make();
  await writer.run(capture('A'));
  storage.failNext('setItem', KEYS.deletingMarker, 1, true);
  assert.equal((await writer.deleteAll()).ok, false);
  assert.equal((await writer.run(capture('B'))).ok, false);
});

test('delete-all: when the marker was never written, saving resumes and unsaved drafts are not thrown away', async () => {
  const { storage, writer } = make();
  writer.saveDraft(draft);
  storage.failNext('setItem', KEYS.deletingMarker);
  assert.equal((await writer.deleteAll()).ok, false);
  assert.deepEqual(writer.getDrafts().map((item) => item.id), ['d1']);
  await writer.flushDrafts();
  assert.deepEqual(stored(storage).drafts.map((item) => item.id), ['d1']);
  assert.equal((await writer.run(capture('B'))).ok, true);
});

// ---- 壊れた保存データ ----

test('recovery: if the damaged data cannot be set aside, it is not replaced by the backup', async () => {
  const backup = serializeStore({ ...emptyStore(), seeds: [makeSeed('B')] });
  const storage = new FakeStorage({ [KEYS.main]: '{broken', [KEYS.lastGood]: backup });
  storage.failNext('setItem', new RegExp(`^${KEYS.corruptBackupPrefix}`));
  const result = await loadGarden(storage);
  assert.equal(result.status, 'blocked');
  assert.equal(storage.data.get(KEYS.main), '{broken');
});

test('recovery: relaunching with the same damaged data keeps a single copy of it', async () => {
  const storage = new FakeStorage({ [KEYS.main]: '{broken' });
  await loadGarden(storage);
  await new Promise((resolve) => setTimeout(resolve, 5));
  await loadGarden(storage);
  const copies = Array.from(storage.data.keys()).filter((key) => key.startsWith(KEYS.corruptBackupPrefix));
  assert.equal(copies.length, 1);
});

// ---- 結果が分からなかった保存の再試行 ----

const failUnconfirmed = (storage: FakeStorage) => {
  storage.failNext('setItem', KEYS.main, 1, true);
  storage.failNext('getItem', KEYS.main);
};

test('retry: edits made after an unconfirmed new memo save are kept, without a duplicate', async () => {
  const { storage, writer } = make();
  failUnconfirmed(storage);
  const input = { body: '最初の文' };
  assert.equal((await writer.run(captureSeed({ commandId: 'try1', seedId: 'A', input, now: NOW }))).ok, false);
  const retried = await writer.run(captureSeed({ commandId: 'try2', seedId: 'A', input: { body: '直した文', tags: ['日々'] }, now: LATER }));
  assert.equal(retried.ok, true);
  const seeds = stored(storage).seeds;
  assert.equal(seeds.length, 1);
  assert.equal(seeds[0].body, '直した文');
  assert.deepEqual(seeds[0].tags, ['日々']);
  assert.equal(seeds[0].createdAt, NOW);
});

test('retry: a memo edited or deleted elsewhere in the meantime is not overwritten by the old write screen', async () => {
  for (const change of ['edit', 'delete'] as const) {
    const { storage, writer } = make();
    failUnconfirmed(storage);
    assert.equal((await writer.run(captureSeed({ commandId: 'try1', seedId: 'A', input: { body: '書く画面の古い文' }, now: NOW }))).ok, false);
    await writer.run(change === 'edit'
      ? updateSeedFields({ commandId: 'edit', seedId: 'A', patch: { body: '詳細で直した文' }, now: LATER })
      : softDeleteSeed({ commandId: 'delete', seedId: 'A', now: LATER }));
    const retried = await writer.run(captureSeed({ commandId: 'try2', seedId: 'A', input: { body: '書く画面でさらに直した文' }, now: LATER }));
    assert.deepEqual(retried.ok ? undefined : [retried.reason, retried.detail], ['rejected', 'conflict']);
    assert.equal(stored(storage).seeds[0].body, change === 'edit' ? '詳細で直した文' : '書く画面の古い文');
    if (change === 'delete') {
      // 同じ入力でも、削除済みのメモへ「保存した」とは返さない。新しいIDなら別のメモになる。
      const same = await writer.run(captureSeed({ commandId: 'try3', seedId: 'A', input: { body: '書く画面の古い文' }, now: LATER }));
      assert.equal(same.ok, false);
      assert.equal((await writer.run(captureSeed({ commandId: 'try4', seedId: 'A2', input: { body: '書く画面の古い文' }, now: LATER }))).ok, true);
    }
  }
});

test('retry: the input can be corrected more than once before the save is confirmed', async () => {
  const { storage, writer } = make();
  for (const [commandId, body] of [['try1', '一回目'], ['try2', '二回目'], ['try3', '三回目']]) {
    failUnconfirmed(storage);
    await writer.run(captureSeed({ commandId, seedId: 'A', input: { body }, now: commandId === 'try1' ? NOW : LATER }));
  }
  assert.equal((await writer.run(captureSeed({ commandId: 'try4', seedId: 'A', input: { body: '確定' }, now: LATER }))).ok, true);
  assert.deepEqual(stored(storage).seeds.map((seed) => seed.body), ['確定']);
});

test('retry: the same applies to a memo added with a connection', async () => {
  const { storage, writer } = make();
  await writer.run(capture('C'));
  failUnconfirmed(storage);
  const first = captureAndConnect({ commandId: 'try1', seedId: 'A', centerId: 'C', input: { body: '最初の文' }, now: NOW });
  assert.equal((await writer.run(first)).ok, false);
  const second = captureAndConnect({ commandId: 'try2', seedId: 'A', centerId: 'C', input: { body: '直した文' }, now: LATER });
  assert.equal((await writer.run(second)).ok, true);
  const store = stored(storage);
  assert.equal(store.seeds.find((seed) => seed.id === 'A')?.body, '直した文');
  assert.equal(store.connections.length, 1);
});

test('retry: a changed sprout sentence or material after an unconfirmed save is kept', async () => {
  const { storage, writer } = make();
  await writer.run(capture('C'));
  await writer.run(capture('M'));
  const promote = (commandId: string, statement: string, withMaterial: boolean) => promoteToSprout({
    commandId, centerId: 'C', synthesisId: 'y', statement, centerBodyText: '本文C',
    materials: withMaterial ? [{ seedId: 'M', sourcePart: 'body', expectedText: '本文M' }] : [], now: NOW,
  });
  failUnconfirmed(storage);
  assert.equal((await writer.run(promote('try1', '最初の案', false))).ok, false);
  assert.equal((await writer.run(promote('try2', '直した案', false))).ok, true);
  assert.equal(stored(storage).seeds.find((seed) => seed.id === 'C')?.synthesis?.statement, '直した案');
  assert.equal((await writer.run(promote('try3', '直した案', true))).ok, true);
  assert.equal(stored(storage).seeds.find((seed) => seed.id === 'C')?.synthesis?.sources.length, 2);
});

test('draft warning: a later successful save schedules another attempt for a draft that failed', async () => {
  const { storage, writer, scheduled } = make();
  await writer.run(capture('A'));
  await writer.run(capture('B'));
  writer.saveDraft(draft);
  storage.failNext('setItem', KEYS.main);
  await writer.flushDrafts();
  scheduled.length = 0;
  await writer.run(connectSeeds({ commandId: 'link', a: 'A', b: 'B', now: NOW }));
  assert.equal(scheduled.length, 1);
  await writer.flushDrafts();
  assert.deepEqual(stored(storage).drafts.map((item) => item.id), ['d1']);
});

test('draft warning: another failed save does not hide that a draft is still unwritten', async () => {
  const { storage, writer } = make();
  await writer.run(capture('A'));
  writer.saveDraft(draft);
  storage.failNext('setItem', KEYS.main, 2);
  await writer.flushDrafts();
  assert.equal(writer.getStatus().draftsUnsaved, true);
  await writer.run(capture('B'));
  assert.equal(writer.getStatus().draftsUnsaved, true);
  await writer.flushDrafts();
  assert.equal(writer.getStatus().draftsUnsaved, false);
  assert.deepEqual(stored(storage).drafts.map((item) => item.id), ['d1']);
});

test('draft warning: a draft that failed stays reported while another one succeeds, and is retried', async () => {
  const { storage, writer, scheduled } = make();
  await writer.run(capture('A'));
  const release = storage.hold('setItem', KEYS.main);
  storage.failNext('setItem', KEYS.main);
  writer.saveDraft(draft);
  const first = writer.flushDrafts();
  writer.saveDraft({ ...draft, id: 'd2' });
  const second = writer.flushDrafts();
  release();
  await first;
  scheduled.length = 0;
  await second;
  assert.equal(writer.getStatus().draftsUnsaved, true);
  assert.equal(scheduled.length, 1);
  await writer.flushDrafts();
  assert.equal(writer.getStatus().draftsUnsaved, false);
  assert.deepEqual(stored(storage).drafts.map((item) => item.id).sort(), ['d1', 'd2']);
});

// ---- 芽と花 ----

test('rewriting the sentence of an archived flower keeps it a flower, and the text export keeps its bloom note', async () => {
  const { storage, writer } = make();
  await writer.run(capture('C'));
  const promote = (commandId: string, statement: string, review: boolean) => promoteToSprout({
    commandId, centerId: 'C', synthesisId: 'y', statement, centerBodyText: '本文C', materials: [], review, now: NOW,
    keepExistingSources: review,
  });
  await writer.run(promote('p', '考え', false));
  await writer.run(bloomSeed({ commandId: 'b', seedId: 'C', note: '試せた', now: NOW }));
  await writer.run(setArchived({ commandId: 'a', seedId: 'C', archived: true }));
  assert.ok(buildTextExport(stored(storage)).includes('試せた'));
  assert.equal((await writer.run(promote('r', '考え直した', true))).ok, true);
  const seed = stored(storage).seeds[0];
  assert.equal(seed.growthState, 'tree');
  assert.equal(seed.bloom?.note, '試せた');
});

test('undo of a sprout is not blocked by an older draft that was postponed before the save', async () => {
  const { storage, writer } = make();
  await writer.run(capture('C'));
  writer.saveDraft({ id: 'old', kind: 'synthesis', targetSeedId: 'C', body: '前の下書き', updatedAt: '2026-02-01T00:00:00.000Z' });
  await writer.flushDrafts();
  await writer.run(promoteToSprout({ commandId: 'p', centerId: 'C', synthesisId: 'y', statement: '考え', centerBodyText: '本文C', materials: [], now: NOW }));
  const undone = await writer.run(undoPromotion({
    commandId: 'u', seedId: 'C', savedSynthesisId: 'y', savedSynthesisUpdatedAt: NOW, savedGrowthState: 'sprout', previous: { growthState: 'seed' },
  }));
  assert.equal(undone.ok, true);
  assert.deepEqual(stored(storage).drafts.map((item) => item.id), ['old']);
});

// ---- 日本語の入力 ----

test('categories split on Japanese commas as well as ASCII ones', () => {
  assert.deepEqual(parseTags('仕事、アイデア，散歩､写真, 日々'), ['仕事', 'アイデア', '散歩', '写真', '日々']);
});

test('snippets and search excerpts never cut an emoji or a surrogate-pair kanji in half', () => {
  const lone = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
  for (let pad = 0; pad < 4; pad += 1) {
    const body = `${'あ'.repeat(pad)}${'🌱'.repeat(60)}ことば${'𠮷'.repeat(60)}`;
    for (const length of [35, 36]) assert.doesNotMatch(toSeedSnippet({ body }, length), lone);
    const excerpt = buildMatchExcerpt(makeSeed('e', { body }), 'ことば');
    assert.ok(excerpt?.text.includes('ことば'));
    assert.doesNotMatch(excerpt!.text, lone);
  }
});
