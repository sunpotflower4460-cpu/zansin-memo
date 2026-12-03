import * as React from 'react';
import { AppState } from 'react-native';
import { createId } from '../utils/ids';

/** rejected は「書かれていないことが確かな失敗」。それ以外の失敗は、書けたかどうか分からない。 */
type SaveText = (text: string, expected: number, operationId: string) => Promise<{ revision: number } | { error: string; rejected?: boolean }>;

const mounted = new Set<() => Promise<boolean>>();
const idleSaveMs = 500;
const maximumSaveWaitMs = 1500;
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
  const firstEditAt = React.useRef<number>(undefined);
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

  const write = React.useCallback((): Promise<boolean> => {
    if (active.current) return active.current;
    const { input, persisted, revision } = state.current;
    const retry = operation.current;
    if (input === persisted && !retry) return Promise.resolve(true);
    // Settle an ambiguous older write before sending newer input from the same buffer.
    const attempt = retry ?? { input, revision, id: createId() };
    operation.current = attempt;
    const saveAttempt = saveRef.current;
    const job = Promise.resolve().then(() => saveAttempt(attempt.input, attempt.revision, attempt.id)).then((result) => {
      if ('error' in result) {
        // 拒否された操作を繰り返しても通らない。次は最新の番号と入力で書き直す。
        if (result.rejected) operation.current = undefined;
        if (result.rejected && state.current.revision > attempt.revision) return true;
        setMessage(result.error);
        return false;
      }
      state.current.persisted = attempt.input;
      state.current.revision = result.revision;
      operation.current = undefined;
      setMessage('');
      return true;
    }).catch(() => {
      setMessage('下書きを保存できませんでした。入力は残っています。');
      return false;
    }).finally(() => { active.current = undefined; });
    active.current = job;
    return job;
  }, []);

  const flush = React.useCallback(async (): Promise<boolean> => {
    do {
      clearTimeout(timer.current);
      timer.current = undefined;
      firstEditAt.current = undefined;
      if (!await write()) return false;
    } while (state.current.input !== state.current.persisted || operation.current);
    return true;
  }, [write]);

  const schedule = React.useCallback(function schedule() {
    const now = performance.now();
    firstEditAt.current ??= now;
    clearTimeout(timer.current);
    const delay = Math.max(0, Math.min(idleSaveMs, maximumSaveWaitMs - (now - firstEditAt.current)));
    timer.current = setTimeout(() => {
      timer.current = undefined;
      firstEditAt.current = undefined;
      void write().then((ok) => {
        // While a save is in flight, further keystrokes stay together in the next draft.
        if (ok && mounted.has(flush) && timer.current === undefined &&
            (state.current.input !== state.current.persisted || operation.current)) schedule();
      });
    }, delay);
  }, [flush, write]);

  const edit = (next: string | ((previous: string) => string)) => {
    const value = typeof next === 'string' ? next : next(state.current.input);
    if (value === state.current.input) return;
    editCount += 1;
    state.current.input = value;
    setText(value);
    schedule();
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
