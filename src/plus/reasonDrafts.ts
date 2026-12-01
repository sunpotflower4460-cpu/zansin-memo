import * as React from 'react';

/** 書きかけの「つなぐ理由」。二つのメモの組ごとに持ち、画面を移っても消さない。 */
export const ReasonDrafts = React.createContext<Map<string, string> | undefined>(undefined);

/** undefined は「入力欄を開いていない」。undefined を入れると書きかけを捨てる。 */
export function useReasonDraft(key: string) {
  const shared = React.useContext(ReasonDrafts);
  const [local] = React.useState(() => new Map<string, string>());
  const [, rerender] = React.useReducer((version: number) => version + 1, 0);
  const drafts = shared ?? local;
  const set = (next: string | undefined) => {
    if (next === undefined) drafts.delete(key);
    else drafts.set(key, next);
    rerender();
  };
  return [drafts.get(key), set] as const;
}
