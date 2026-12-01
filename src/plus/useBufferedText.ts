import * as React from 'react';
import { AppState } from 'react-native';
import { createId } from '../utils/ids';

/** rejected は「書かれていないことが確かな失敗」。それ以外の失敗は、書けたかどうか分からない。 */
type SaveText = (text: string, expected: number, operationId: string) => Promise<{ revision: number } | { error: string; rejected?: boolean }>;

const mounted = new Set<() => Promise<boolean>>();
let editCount = 0;

/** 開いている入力欄があるか。 */
export const hasBufferedText = (): boolean => mounted.size > 0;
/** 入力のたびに増える番号。「前に失敗してから、入力が変わったか」を確かめる。 */
export const bufferedEditCount = (): number => editCount;

/** 画面全体を閉じる前に、開いているすべての入力欄を書き込む。 */
export const flushBufferedText = (): Promise<boolean> =>
  Promise.all([...mounted].map((flush) => flush())).then((results) => results.every(Boolean));

/** One draft buffer per mounted editor. A failed or uncertain write keeps the text and operation ID. */
export function useBufferedText(storedText: string, storedRevision: number, save: SaveText) {
  const [text, setText] = React.useState(storedText);
  const [message, setMessage] = React.useState('');
  const state = React.useRef({ input: storedText, persisted: storedText, revision: storedRevision });
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  const active = React.useRef<Promise<boolean>>(undefined);
  const operation = React.useRef<{ input: string; revision: number; id: string }>(undefined);
  const saveRef = React.useRef(save);
  saveRef.current = save;

  React.useEffect(() => {
    const current = state.current;
    if (!active.current && current.input === current.persisted && storedRevision >= current.revision) {
      state.current = { input: storedText, persisted: storedText, revision: storedRevision };
      setText(storedText);
    } else if (storedText === current.persisted && storedRevision > current.revision) {
      // 本文以外の操作（版を残す・一節の固定）で番号だけが進んだ。入力中の文は新しい番号で書く。
      current.revision = storedRevision;
    }
  }, [storedText, storedRevision]);

  const flush = React.useCallback(async function flush(): Promise<boolean> {
    if (timer.current !== undefined) { clearTimeout(timer.current); timer.current = undefined; }
    if (active.current) {
      const ok = await active.current;
      return ok && flush();
    }
    const { input, persisted, revision } = state.current;
    const retry = operation.current;
    if (input === persisted && !retry) return true;
    // Settle an ambiguous older write before sending newer input from the same buffer.
    const attempt = retry ?? { input, revision, id: createId() };
    operation.current = attempt;
    const job = saveRef.current(attempt.input, attempt.revision, attempt.id).then((result) => {
      if ('error' in result) {
        // 拒否された操作を繰り返しても通らない。次は最新の番号と入力で書き直す。
        if (result.rejected) operation.current = undefined;
        setMessage(result.error);
        return false;
      }
      state.current.persisted = attempt.input;
      state.current.revision = result.revision;
      operation.current = undefined;
      setMessage('');
      return true;
    }).finally(() => { active.current = undefined; });
    active.current = job;
    const ok = await job;
    // 書込みの間に番号が進んで拒否されたときは、新しい番号でもう一度書く。
    if (!ok && !operation.current && state.current.revision > attempt.revision) return flush();
    return ok && (state.current.input === state.current.persisted || flush());
  }, []);

  const edit = (value: string) => {
    editCount += 1;
    state.current.input = value;
    setText(value);
    if (timer.current !== undefined) clearTimeout(timer.current);
    timer.current = setTimeout(() => { timer.current = undefined; void flush(); }, 500);
  };

  React.useEffect(() => {
    mounted.add(flush);
    const subscription = AppState.addEventListener('change', (status) => { if (status !== 'active') void flush(); });
    return () => {
      subscription.remove();
      mounted.delete(flush);
      // 画面を移るときは、待機中の入力を書いてから離れる。
      void flush();
    };
  }, [flush]);

  return { text, edit, flush, message };
}
