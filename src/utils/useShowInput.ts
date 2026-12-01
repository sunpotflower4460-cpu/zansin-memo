import * as React from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const KEYBOARD_SETTLE_MS = 350;
/** 入力欄の上に残しておく高さ。どのメモの入力かが分かるようにする。 */
const CONTEXT_HEIGHT = 80;

/**
 * 画面の下の方の入力欄を、キーボードが出きってから画面の上の方へ送る。
 * iOSの自動調整だけでは、入力欄や保存ボタンがキーボードに隠れて残ることがある。
 */
export const useShowInput = (scrollRef: React.RefObject<ScrollView | null>) => {
  const insets = useSafeAreaInsets();
  const offset = React.useRef(0);
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  React.useEffect(() => () => clearTimeout(timer.current), []);

  const onScroll = React.useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = event.nativeEvent.contentOffset.y;
  }, []);
  const showInput = React.useCallback(
    (target: View) => {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        const show = (top: number) =>
          target.measureInWindow((_x, y) => {
            scrollRef.current?.scrollTo({ y: Math.max(0, offset.current + y - top - CONTEXT_HEIGHT), animated: true });
          });
        // 画面の上に案内が出ていると、一覧の上端が下がる。決め打ちにせず測る。
        const frame = scrollRef.current?.getNativeScrollRef();
        if (frame) frame.measureInWindow((_x, top) => show(top));
        else show(insets.top);
      }, KEYBOARD_SETTLE_MS);
    },
    [scrollRef, insets.top],
  );
  return { onScroll, showInput };
};
