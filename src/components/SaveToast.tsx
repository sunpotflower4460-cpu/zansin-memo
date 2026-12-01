import * as React from 'react';
import { AccessibilityInfo, Animated, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TAB_BAR_CONTENT_HEIGHT, tabBarBottomPadding } from './AppTabBar';
import { theme } from '../styles/theme';
import { FIXED_BAR_TEXT_SCALE } from '../styles/textScale';
import { motion } from '../utils/motion';

type SaveToastProps = {
  message: string;
  tone?: 'default' | 'error';
  /** タブバーの上に重ならないよう、表示位置を持ち上げる。 */
  aboveTabBar?: boolean;
  /** 解決するまで残る案内は、画面の下に場所を取って置き、保存などの操作に重ねない。 */
  inline?: boolean;
  /** 読み上げる文。表示の言い回しだけが変わるときに、何度も読み上げないようにする。 */
  spoken?: string;
};

const TOAST_GAP = 12;

export function SaveToast({ message, tone = 'default', aboveTabBar = false, inline = false, spoken = message }: SaveToastProps) {
  const insets = useSafeAreaInsets();
  const bottom = aboveTabBar
    ? TAB_BAR_CONTENT_HEIGHT + tabBarBottomPadding(insets.bottom) + TOAST_GAP
    : Math.max(insets.bottom, 12) + TOAST_GAP;
  const opacity = React.useRef(new Animated.Value(0)).current;
  const translateY = React.useRef(new Animated.Value(8)).current;

  React.useEffect(() => {
    opacity.setValue(0);
    translateY.setValue(8);
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: motion.fadeInMs,
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: motion.fadeInMs,
        useNativeDriver: true,
      }),
    ]).start();
    return () => {
      opacity.stopAnimation();
      translateY.stopAnimation();
    };
  }, [opacity, translateY, spoken]);

  // VoiceOver利用者にも結果が伝わるようにする。
  React.useEffect(() => {
    AccessibilityInfo.announceForAccessibility(spoken);
  }, [spoken]);

  return (
    <Animated.View
      style={[
        styles.toast,
        tone === 'error' ? styles.errorToast : styles.defaultToast,
        // タブバーの無い画面では、下のホームインジケーターを避ける。
        inline ? [styles.inline, { marginBottom: aboveTabBar ? 8 : Math.max(insets.bottom, 12) }] : [styles.floating, { bottom }],
        { opacity, transform: [{ translateY }] },
      ]}
      pointerEvents="none"
      accessibilityLiveRegion="polite"
    >
      <Text style={[styles.text, tone === 'error' ? styles.errorText : styles.defaultText]} maxFontSizeMultiplier={FIXED_BAR_TEXT_SCALE}>{message}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: {
    alignSelf: 'center',
    borderRadius: theme.radius.full,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: 10,
  },
  floating: {
    position: 'absolute',
    maxWidth: '90%',
    ...theme.shadows.floating,
  },
  inline: {
    alignSelf: 'stretch',
    borderRadius: theme.radius.md,
    marginHorizontal: theme.spacing.md,
    marginTop: 8,
  },
  defaultToast: {
    backgroundColor: theme.colors.primary,
  },
  errorToast: {
    backgroundColor: theme.colors.dangerBg,
    borderWidth: 1,
    borderColor: theme.colors.dangerText,
  },
  text: {
    fontSize: theme.typography.subbody,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 20,
  },
  defaultText: {
    color: '#ffffff',
  },
  errorText: {
    color: theme.colors.dangerText,
  },
});
