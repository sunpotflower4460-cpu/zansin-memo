import assert from 'node:assert/strict';
import test from 'node:test';
import { captureSeed } from '../domain/gardenCommands';
import { durableStorage, unpad } from './durableStorage';
import { emptyStore, serializeStore } from './gardenModel';
import { KEYS, type StorageLike } from './gardenStorage';
import { GardenWriter } from './gardenWriter';

/** iOS の AsyncStorage と同じく、ディスクに書けなくても読み直しには新しい値を返す保存先。 */
const cachingStorage = () => {
  const disk = new Map<string, string>([[KEYS.main, serializeStore(emptyStore())]]);
  const memory = new Map(disk);
  const state = { full: false, failures: 0 };
  // 短い値は一つの索引にまとめて書かれるので、成功した書込みは控え全体をディスクへ写す。
  const flush = (message: string) => {
    if (state.full || state.failures > 0) {
      state.failures = Math.max(0, state.failures - 1);
      throw new Error(message);
    }
    disk.clear();
    for (const [key, value] of memory) disk.set(key, value);
  };
  const storage: StorageLike = {
    getItem: async (key) => memory.get(key) ?? null,
    setItem: async (key, value) => {
      memory.set(key, value);
      flush('Failed to write value.');
    },
    removeItem: async (key) => {
      memory.delete(key);
      flush('Failed to write manifest file.');
    },
    multiRemove: async (keys) => {
      for (const key of keys) memory.delete(key);
      flush('Failed to write manifest file.');
    },
    getAllKeys: async () => Array.from(memory.keys()),
  };
  return { storage, disk, state };
};

const capture = captureSeed({ commandId: 'c1', seedId: 'A', input: { body: '残したいメモ' }, now: '2026-03-01T00:00:00.000Z' });

test('a write that never reached the disk is not reported as saved', async () => {
  const { storage, disk, state } = cachingStorage();
  const writer = new GardenWriter(durableStorage(storage), emptyStore());
  state.full = true;
  const result = await writer.run(capture);
  assert.equal(result.ok, false);
  assert.equal(writer.getSnapshot().seeds.length, 0);
  state.full = false;
  assert.equal((await writer.run(capture)).ok, true);
  assert.match(disk.get(KEYS.main) ?? '', /残したいメモ/);
});

test('without that guard the same storage would claim success', async () => {
  const { storage, disk, state } = cachingStorage();
  const writer = new GardenWriter(storage, emptyStore());
  state.full = true;
  assert.equal((await writer.run(capture)).ok, true);
  assert.doesNotMatch(disk.get(KEYS.main) ?? '', /残したいメモ/);
});

test('failed writes and removals keep showing what is really on the device', async () => {
  const { storage, state } = cachingStorage();
  const guarded = durableStorage(storage);
  await guarded.setItem('kept', 'old');
  state.full = true;
  await assert.rejects(guarded.setItem('kept', 'new'));
  await assert.rejects(guarded.setItem('fresh', 'x'));
  assert.equal(await guarded.getItem('kept'), 'old');
  assert.equal(await guarded.getItem('fresh'), null);
  await assert.rejects(guarded.multiRemove(['kept']));
  assert.equal(await guarded.getItem('kept'), 'old');
  const keys = await guarded.getAllKeys();
  assert.ok(keys.includes('kept'));
  assert.ok(!keys.includes('fresh'));
  state.full = false;
  await guarded.removeItem('kept');
  assert.equal(await guarded.getItem('kept'), null);
});

test('a deletion that could not start is not written later by an unrelated save', async () => {
  const { storage, disk, state } = cachingStorage();
  const writer = new GardenWriter(durableStorage(storage), emptyStore());
  state.full = true;
  assert.equal((await writer.deleteAll()).ok, false);
  state.full = false;
  assert.equal((await writer.run(capture)).ok, true);
  assert.equal(disk.has(KEYS.deletingMarker), false);
  assert.match(disk.get(KEYS.main) ?? '', /残したいメモ/);
});

test('putting a failed value back never overwrites a later successful write', async () => {
  const { storage, disk, state } = cachingStorage();
  const guarded = durableStorage(storage);
  await guarded.setItem('kept', 'old');
  state.failures = 1;
  const first = guarded.setItem('kept', 'lost');
  const second = guarded.setItem('kept', 'latest');
  await assert.rejects(first);
  await second;
  assert.equal(await guarded.getItem('kept'), 'latest');
  assert.equal(unpad(disk.get('kept') ?? ''), 'latest');
});

/** 読めないファイルは、読んだ時に索引から外れる。外れた後の削除は、ファイルに触れない。 */
const withBrokenFile = () => {
  const base = cachingStorage();
  const indexed = new Set(['broken']);
  base.disk.set('broken', 'x');
  const storage: StorageLike = {
    ...base.storage,
    getItem: async (key) => {
      if (key === 'broken' && indexed.delete('broken')) throw new Error('Failed to read storage file.');
      return base.storage.getItem(key);
    },
    multiRemove: async (keys) => {
      if (keys.includes('broken') && indexed.delete('broken')) base.disk.delete('broken');
    },
  };
  return { ...base, storage };
};

test('a key that cannot be read once does not block later saves', async () => {
  const { storage, state } = withBrokenFile();
  const guarded = durableStorage(storage);
  state.full = true;
  await assert.rejects(guarded.setItem('broken', 'new'));
  state.full = false;
  assert.equal(await guarded.getItem('broken'), null);
  await guarded.setItem('broken', 'new');
  assert.equal(await guarded.getItem('broken'), 'new');
});

test('removing does not read first, so an unreadable file is not left behind', async () => {
  const { storage, disk } = withBrokenFile();
  await durableStorage(storage).multiRemove(['broken']);
  assert.equal(disk.has('broken'), false);
});

test('a retried removal is not reported as done until the index is really written', async () => {
  const { storage, disk, state } = cachingStorage();
  // 端末の保存部品は、控えに無い鍵の削除では何も書かない。
  const native: StorageLike = {
    ...storage,
    removeItem: async (key) => {
      if ((await storage.getItem(key)) !== null) await storage.removeItem(key);
    },
  };
  const guarded = durableStorage(native);
  await guarded.setItem('marker', 'pending');
  state.full = true;
  await assert.rejects(guarded.removeItem('marker'));
  await assert.rejects(guarded.removeItem('marker'));
  assert.equal(await guarded.getItem('marker'), 'pending');
  // 消し直しに失敗しても、消す鍵へ仮の中身を書かない。
  assert.notEqual(await storage.getItem('marker'), ' ');
  state.full = false;
  await guarded.removeItem('marker');
  assert.equal(disk.has('marker'), false);
  assert.equal(await guarded.getItem('marker'), null);
});

/**
 * 端末の保存部品の書き方をまねる。1024文字までは索引へ直接、それより長い値は鍵ごとのファイルへ。
 * 短くするときは先にファイルを消し、索引の書込みは後になる。
 */
const nativeLikeStorage = () => {
  const disk = { index: new Map<string, string | null>(), files: new Map<string, string>() };
  const state = { full: false, indexFull: false };
  const open = (): StorageLike => {
    const index = new Map(disk.index);
    const cache = new Map<string, string>();
    const writeIndex = () => {
      if (state.full || state.indexFull) throw new Error('Failed to write manifest file.');
      disk.index = new Map(index);
    };
    return {
      getItem: async (key) => {
        if (!index.has(key)) return null;
        return index.get(key) ?? cache.get(key) ?? disk.files.get(key) ?? null;
      },
      setItem: async (key, value) => {
        if (value.length <= 1024) {
          if (index.get(key) === null) {
            disk.files.delete(key);
            cache.delete(key);
          }
          index.set(key, value);
          writeIndex();
          return;
        }
        cache.set(key, value);
        if (state.full) throw new Error('Failed to write value.');
        disk.files.set(key, value);
        if (index.get(key) !== null) {
          index.set(key, null);
          writeIndex();
        }
      },
      removeItem: async (key) => {
        if (!index.has(key)) return;
        if (index.get(key) === null) {
          disk.files.delete(key);
          cache.delete(key);
        }
        index.delete(key);
        writeIndex();
      },
      multiRemove: async () => undefined,
      getAllKeys: async () => Array.from(index.keys()),
    };
  };
  return { open, state };
};

test('shortening a long value while the disk is full keeps the old one after relaunch', async () => {
  const long = JSON.stringify({ draft: 'あ'.repeat(2000) });
  const attempt = async (wrap: (storage: StorageLike) => StorageLike) => {
    const device = nativeLikeStorage();
    const storage = wrap(device.open());
    await storage.setItem('garden', long);
    device.state.full = true;
    await assert.rejects(storage.setItem('garden', '{}'));
    device.state.full = false;
    return wrap(device.open()).getItem('garden');
  };
  // 対策が無いと、元のファイルが先に消えて失われる。
  assert.equal(await attempt((storage) => storage), null);
  assert.equal(await attempt(durableStorage), long);
});

test('short values read back exactly as written, and older unpadded values still read', async () => {
  const device = nativeLikeStorage();
  const raw = device.open();
  await raw.setItem('old', 'saved before');
  const guarded = durableStorage(raw);
  assert.equal(await guarded.getItem('old'), 'saved before');
  await guarded.setItem('short', '3 ');
  assert.equal(await guarded.getItem('short'), '3 ');
  assert.equal(await durableStorage(device.open()).getItem('short'), '3 ');
  assert.equal(await guarded.getItem('missing'), null);
});

test('a save after an index write failure is not reported as saved until the index is on disk', async () => {
  const device = nativeLikeStorage();
  const raw = device.open();
  // 以前の版が書いた短い値は、索引に直接入っている。
  await raw.setItem('garden', 'old');
  const guarded = durableStorage(raw);
  device.state.indexFull = true;
  await assert.rejects(guarded.setItem('garden', 'new'));
  await assert.rejects(guarded.setItem('garden', 'new'));
  assert.equal(await guarded.getItem('garden'), 'old');
  device.state.indexFull = false;
  await guarded.setItem('garden', 'new');
  assert.equal(await durableStorage(device.open()).getItem('garden'), 'new');
});
