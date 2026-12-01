import assert from 'node:assert/strict';
import test from 'node:test';
import { createAtelier } from '../domain/plus/atelier';
import { captureMapReturn, newMapView } from '../domain/plus/map';
import { buildPlusTextExport } from '../utils/plusExport';
import { buildTextExport } from '../utils/exportFormat';
import { loadGardenV3, PLUS_KEYS } from './gardenV3Storage';
import { GardenV3Writer } from './gardenV3Writer';
import { FakeStorage } from './testSupport';

const NOW = '2026-03-01T00:00:00.000Z';

const open = async (storage: FakeStorage) => {
  const loaded = await loadGardenV3(storage);
  assert.equal(loaded.status, 'ready');
  if (loaded.status !== 'ready') throw new Error('blocked');
  return new GardenV3Writer(storage, loaded.store, loaded);
};

test('a rubber-band (negative) scroll offset is never stored as a negative number', () => {
  assert.equal(captureMapReturn(newMapView('view', NOW), [], -0.33).listScrollOffset, 0);
});

test('a saved garden that already holds a negative scroll offset still loads', async () => {
  const storage = new FakeStorage();
  const writer = await open(storage);
  const returnContext = captureMapReturn(newMapView('view', NOW), [], 0);
  const created = await writer.run(createAtelier({ id: 'p', branchId: 'b', materials: [], originNavigation: returnContext, at: NOW }));
  assert.equal(created.ok, true);
  for (const key of [PLUS_KEYS.main, PLUS_KEYS.lastGood]) {
    const raw = storage.data.get(key)!;
    assert.ok(raw.includes('"listScrollOffset":0'));
    storage.data.set(key, raw.replace('"listScrollOffset":0', '"listScrollOffset":-0.33'));
  }
  const reopened = await open(storage);
  assert.equal(reopened.getSnapshot().atelierProjects[0].originNavigation?.listScrollOffset, 0);
});

test('the Plus text export says that it includes atelier and work drafts', async () => {
  const writer = await open(new FakeStorage());
  const text = buildPlusTextExport(writer.getSnapshot());
  assert.ok(text.includes('アトリエと作品の下書きも含まれます'));
  assert.ok(!text.includes('削除済みのメモと下書きは含まれません'));
  assert.ok(buildTextExport(writer.getSnapshot()).includes('削除済みのメモと下書きは含まれません'));
});
