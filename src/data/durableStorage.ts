import type { StorageLike } from './gardenStorage';

/**
 * 端末の保存部品は、この文字数までの値を一つの索引ファイルへ直接書く。長い値を短くするときは、
 * 先に元のファイルを消すので、索引が書けないと元の内容も失われる。
 */
const INDEX_LIMIT = 1024;
/** 短い値を索引に入れず、鍵ごとのファイルにするための詰め物（見えない文字）。読むときに外す。 */
const PADDING = '\u2063';

const pad = (value: string): string => (value.length > INDEX_LIMIT ? value : value + PADDING.repeat(INDEX_LIMIT + 1 - value.length));

export const unpad = (value: string): string => {
  let end = value.length;
  while (end > 0 && value[end - 1] === PADDING) end -= 1;
  return value.slice(0, end);
};

/** 索引をディスクへ書き直すためだけの鍵。中身に意味はなく、アプリのデータではない。 */
const FLUSH_KEY = 'durable-storage:flush';

/**
 * iOS の AsyncStorage は、ディスクへの書込みに失敗しても、メモリ上の控えを新しい値にする。
 * そのまま読み直すと「書けていた」と判断して入力を消し、開き直すと失われる。
 * さらに短い値は一つの索引ファイルにまとめて書かれるため、控えに残った値は、
 * 後で別の鍵の保存が成功したときに一緒に書かれる（失敗した削除の指示が後から効いてしまう）。
 * そこで、値はどれもファイルになる長さにそろえ、書込みに失敗した鍵は控えを元の値へ戻して、
 * 次に成功するまで元の内容を返す。
 * 削除の失敗は戻さない（消す途中の内容を書き直さないため）。
 */
export function durableStorage(storage: StorageLike): StorageLike {
  /** 端末に残っていると分かっている内容。null は「無い」。 */
  const durable = new Map<string, string | null>();
  const failed = new Set<string>();
  /**
   * 失敗の後は、端末の控えの索引がディスクと違うことがある（値のファイルは書けて索引が書けない、
   * 控えからだけ消えた、など）。そのままの書き直しは索引を書かずに成功するので、一度書き直すまで覚える。
   */
  let indexStale = false;
  /** 戻す書込みが、後から来た書込みを上書きしないよう、一件ずつ進める。 */
  let tail: Promise<unknown> = Promise.resolve();

  const read = async (key: string): Promise<string | null> => {
    const value = await storage.getItem(key);
    return value === null ? null : unpad(value);
  };
  const write = (key: string, value: string): Promise<unknown> => storage.setItem(key, pad(value));

  // 書く前の内容を一度だけ読んでおく。読めなければ書かずに失敗にし、次の操作で読み直す。
  const remember = async (key: string): Promise<void> => {
    if (!durable.has(key)) durable.set(key, await read(key));
  };

  const restore = async (key: string): Promise<void> => {
    const before = durable.get(key) ?? null;
    try {
      await (before === null ? storage.removeItem(key) : write(key, before));
    } catch {
      // ディスクが書けないままでも、控えは戻る。
    }
  };

  const change = (keys: string[], next: string | null, apply: () => Promise<unknown>): Promise<void> => {
    const run = async (): Promise<void> => {
      // 削除の前には読まない。読めないファイルを読むと端末が索引から外し、消し残すため。
      if (next !== null) {
        for (const key of keys) await remember(key);
      }
      try {
        await apply();
        // 別の短い値を書くと索引が書き直される。書けるまでは、この操作も成功にしない。
        if (indexStale) await storage.setItem(FLUSH_KEY, ' ');
        indexStale = false;
      } catch (error) {
        indexStale = true;
        for (const key of keys) {
          if (durable.has(key)) failed.add(key);
        }
        if (next !== null) {
          for (const key of keys) await restore(key);
        }
        throw error;
      }
      for (const key of keys) {
        durable.set(key, next);
        failed.delete(key);
      }
    };
    const result = tail.then(run);
    tail = result.catch(() => undefined);
    return result;
  };

  return {
    getItem: async (key) => (failed.has(key) ? (durable.get(key) ?? null) : read(key)),
    setItem: (key, value) => change([key], value, () => write(key, value)),
    removeItem: (key) => change([key], null, () => storage.removeItem(key)),
    multiRemove: (keys) => change([...keys], null, () => storage.multiRemove(keys)),
    getAllKeys: async () => {
      const keys = new Set(await storage.getAllKeys());
      for (const key of failed) {
        if ((durable.get(key) ?? null) === null) keys.delete(key);
        else keys.add(key);
      }
      return Array.from(keys);
    },
  };
}
