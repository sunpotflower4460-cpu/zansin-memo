import { KEYS, type StorageLike } from './gardenStorage';

// 「今回は見送る」で外した候補の組合せ（向きに依存しないペア）。画面設定で、メモの意味データではない。
// 手動の検索・接続は妨げない。「見送った候補を戻す」で解除できる。全データ削除の対象キーに含まれる。

type Storage = Pick<StorageLike, 'getItem' | 'setItem'>;

export const parseDismissed = (raw: string | null): Set<string> => {
  if (!raw) {
    return new Set();
  }
  try {
    const data: unknown = JSON.parse(raw);
    return new Set(Array.isArray(data) ? data.filter((item): item is string => typeof item === 'string') : []);
  } catch {
    return new Set();
  }
};

/** 読めなかったときは undefined。空とは区別して、保存済みの一覧を上書きしないようにする。 */
export const loadDismissed = async (storage: Storage): Promise<Set<string> | undefined> => {
  try {
    return parseDismissed(await storage.getItem(KEYS.dismissedSuggestions));
  } catch {
    return undefined;
  }
};

// 保存できなくても、そのセッション中は見送りが効く。保存できたかを返す。
export const saveDismissed = async (dismissed: Set<string>, storage: Storage): Promise<boolean> => {
  try {
    await storage.setItem(KEYS.dismissedSuggestions, JSON.stringify(Array.from(dismissed)));
    return true;
  } catch {
    return false;
  }
};

/** あるメモに関わる、見送り済みのペアのキー。 */
export const dismissedKeysFor = (dismissed: Set<string>, seedId: string): string[] =>
  Array.from(dismissed).filter((key) => {
    try {
      const pair: unknown = JSON.parse(key);
      return Array.isArray(pair) && pair.includes(seedId);
    } catch {
      return false;
    }
  });
