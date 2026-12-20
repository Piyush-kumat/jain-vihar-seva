import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  FadeOutDown,
  cubicBezier,
  useReducedMotion,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import Ionicons from '@expo/vector-icons/Ionicons';
import Text from './AppText';
import { COLORS, FONTS } from '../theme';

// Reanimated 4 motion tokens (Emil Kowalski's animate-expo curves & springs).
export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
export const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);
export const EASE_SHEET = Easing.bezier(0.32, 0.72, 0, 1);
export const SPRING_SETTLE = { duration: 400, dampingRatio: 1 };
export const SPRING_SHEET = { duration: 300, dampingRatio: 0.8 };

export const CSS_EASE_OUT = cubicBezier(0.23, 1, 0.32, 1);
export const CSS_EASE_SHEET = cubicBezier(0.32, 0.72, 0, 1);

// Safe haptic wrappers: never crash on simulators, web, or unsupported devices.
export function hapticSelection() {
  try {
    Haptics.selectionAsync()?.catch?.(() => {});
  } catch { /* unsupported platform */ }
}

export function hapticLight() {
  try {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)?.catch?.(() => {});
  } catch { /* unsupported platform */ }
}

export function hapticMedium() {
  try {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)?.catch?.(() => {});
  } catch { /* unsupported platform */ }
}

export function hapticSuccess() {
  try {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)?.catch?.(() => {});
  } catch { /* unsupported platform */ }
}

export function hapticError() {
  try {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)?.catch?.(() => {});
  } catch { /* unsupported platform */ }
}

export function hapticWarning() {
  try {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)?.catch?.(() => {});
  } catch { /* unsupported platform */ }
}

function fireHaptic(kind) {
  if (!kind || kind === 'none') return;
  if (kind === 'selection') hapticSelection();
  else if (kind === 'medium') hapticMedium();
  else if (kind === 'light') hapticLight();
  else if (kind === 'success') hapticSuccess();
  else if (kind === 'error') hapticError();
  else if (kind === 'warning') hapticWarning();
}

const ReanimatedPressable = Animated.createAnimatedComponent(Pressable);

const DEFAULT_PRESS_RETENTION = 16;

// Module-scope CSS transition & common scale transforms avoid per-render allocations.
const PRESS_TRANSITION = {
  transitionProperty: 'transform',
  transitionDuration: '120ms',
  transitionTimingFunction: CSS_EASE_OUT,
};

const SCALE_REST = { transform: [{ scale: 1 }] };
const SCALE_CACHE = new Map([
  [1, SCALE_REST],
  [0.96, { transform: [{ scale: 0.96 }] }],
  [0.97, { transform: [{ scale: 0.97 }] }],
  [0.985, { transform: [{ scale: 0.985 }] }],
]);

function scaleStyleFor(scale) {
  let entry = SCALE_CACHE.get(scale);
  if (!entry) {
    entry = { transform: [{ scale }] };
    if (SCALE_CACHE.size < 16) SCALE_CACHE.set(scale, entry);
  }
  return entry;
}

const REDUCED_PRESSED = { opacity: 0.78 };

export const AnimatedPressable = React.memo(function AnimatedPressable({
  pressScale = 0.97,
  haptic = 'none',
  hapticTrigger = 'press',
  disabled = false,
  hitSlop,
  pressRetentionOffset = DEFAULT_PRESS_RETENTION,
  onPress,
  onPressIn,
  onPressOut,
  style,
  children,
  ...props
}) {
  const reduced = useReducedMotion();
  const [pressed, setPressed] = useState(false);

  const handlePressIn = useCallback((event) => {
    if (!disabled) {
      setPressed(true);
      if (hapticTrigger === 'pressIn') fireHaptic(haptic);
    }
    onPressIn?.(event);
  }, [disabled, haptic, hapticTrigger, onPressIn]);

  const handlePressOut = useCallback((event) => {
    setPressed(false);
    onPressOut?.(event);
  }, [onPressOut]);

  const handlePress = useCallback((event) => {
    if (disabled) return;
    if (hapticTrigger !== 'pressIn') fireHaptic(haptic);
    onPress?.(event);
  }, [disabled, haptic, hapticTrigger, onPress]);

  const activePressed = pressed && !disabled;
  const resolvedStyle = typeof style === 'function' ? style({ pressed: activePressed }) : style;
  const motionStyle = disabled
    ? undefined
    : reduced
      ? (activePressed ? REDUCED_PRESSED : undefined)
      : [PRESS_TRANSITION, activePressed ? scaleStyleFor(pressScale) : SCALE_REST];

  return (
    <ReanimatedPressable
      {...props}
      disabled={disabled}
      hitSlop={hitSlop}
      pressRetentionOffset={pressRetentionOffset}
      onPress={onPress ? handlePress : undefined}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={[resolvedStyle, motionStyle]}
    >
      {typeof children === 'function' ? children({ pressed: activePressed }) : children}
    </ReanimatedPressable>
  );
});

const SKELETON_PULSE = {
  from: { opacity: 0.45 },
  to: { opacity: 0.9 },
};

const SKELETON_ANIM = {
  animationName: SKELETON_PULSE,
  animationDuration: '1200ms',
  animationTimingFunction: 'ease-in-out',
  animationIterationCount: 'infinite',
  animationDirection: 'alternate',
};

const SKELETON_STATIC = { opacity: 0.72 };

export const SkeletonBox = React.memo(function SkeletonBox({
  width = '100%',
  height = 16,
  radius = 8,
  style,
}) {
  const reduced = useReducedMotion();
  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.skeleton,
        { width, height, borderRadius: radius },
        reduced ? SKELETON_STATIC : SKELETON_ANIM,
        style,
      ]}
    />
  );
});

const NOTICE_ENTER = FadeInDown.duration(260).easing(EASE_OUT);
const NOTICE_EXIT = FadeOutDown.duration(200).easing(EASE_OUT);

const NOTICE_TONES = {
  ok: {
    bg: COLORS.greenBg,
    border: COLORS.green,
    fg: COLORS.green,
    icon: 'checkmark-circle',
  },
  success: {
    bg: COLORS.greenBg,
    border: COLORS.green,
    fg: COLORS.green,
    icon: 'checkmark-circle',
  },
  error: {
    bg: COLORS.redBg,
    border: COLORS.red,
    fg: COLORS.red,
    icon: 'alert-circle-outline',
  },
  offline: {
    bg: COLORS.redBg,
    border: COLORS.red,
    fg: COLORS.red,
    icon: 'cloud-offline-outline',
  },
  warning: {
    bg: COLORS.amberBg,
    border: COLORS.border,
    fg: '#92400E',
    icon: 'warning-outline',
  },
  info: {
    bg: COLORS.cream,
    border: COLORS.border,
    fg: COLORS.ink,
    icon: 'information-circle-outline',
  },
};

export const NoticeBanner = React.memo(function NoticeBanner({
  tone = 'info',
  icon,
  text,
  children,
  style,
  accessibilityRole,
  accessibilityLiveRegion = 'polite',
}) {
  const reduced = useReducedMotion();
  const palette = NOTICE_TONES[tone] || NOTICE_TONES.info;
  const iconName = icon || palette.icon;

  return (
    <Animated.View
      entering={reduced ? undefined : NOTICE_ENTER}
      exiting={reduced ? undefined : NOTICE_EXIT}
      accessibilityRole={accessibilityRole}
      accessibilityLiveRegion={accessibilityLiveRegion}
      style={[
        styles.notice,
        { backgroundColor: palette.bg, borderColor: palette.border },
        style,
      ]}
    >
      {children != null ? children : (
        <View style={styles.noticeRow}>
          <Ionicons accessible={false} name={iconName} size={20} color={palette.fg} />
          <Text style={[styles.noticeText, { color: palette.fg }]}>{text}</Text>
        </View>
      )}
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  skeleton: {
    backgroundColor: COLORS.creamDeep,
  },
  notice: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  noticeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  noticeText: {
    flex: 1,
    fontFamily: FONTS.bold,
    fontSize: 15,
    lineHeight: 21,
  },
});
