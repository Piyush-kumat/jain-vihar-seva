import React from 'react';
import { Text, StyleSheet } from 'react-native';
import { FONTS } from '../theme';

const DEVANAGARI_RE = /[\u0900-\u097F]/;

const BODY_DEVANAGARI = {
  fontFamily: FONTS.bodyDevanagari || 'Mukta_400Regular',
  letterSpacing: 0,
};

const DISPLAY_DEVANAGARI = {
  fontFamily: FONTS.displayDevanagari || 'Mukta_700Bold',
  letterSpacing: 0,
};

function hasDevanagari(children) {
  if (typeof children === 'string') return DEVANAGARI_RE.test(children);
  if (children == null || typeof children === 'number' || typeof children === 'boolean') return false;
  if (Array.isArray(children)) {
    for (let i = 0; i < children.length; i += 1) {
      const part = children[i];
      if (typeof part === 'string' && DEVANAGARI_RE.test(part)) return true;
    }
    return false;
  }
  return React.Children.toArray(children).some(
    (part) => typeof part === 'string' && DEVANAGARI_RE.test(part),
  );
}

// Choose by script so Marathi/Hindi names also render cleanly in the English UI.
const AppText = React.memo(function AppText({ children, style, ...props }) {
  if (!hasDevanagari(children)) {
    return <Text {...props} style={style}>{children}</Text>;
  }
  const flat = StyleSheet.flatten(style) || {};
  const strong = flat.fontFamily === FONTS.display || flat.fontFamily === FONTS.bold;
  const baseFace = strong ? DISPLAY_DEVANAGARI : BODY_DEVANAGARI;
  if (flat.fontSize && flat.lineHeight) {
    const minLineHeight = Math.ceil(flat.fontSize * 1.35);
    if (flat.lineHeight < minLineHeight) {
      return <Text {...props} style={[style, baseFace, { lineHeight: minLineHeight }]}>{children}</Text>;
    }
  }
  return <Text {...props} style={[style, baseFace]}>{children}</Text>;
});

export default AppText;
