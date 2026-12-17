import React from 'react';
import { Text, StyleSheet } from 'react-native';
import { FONTS } from '../theme';

// Choose by script so Marathi names also render correctly in the English UI.
export default function AppText({ children, style, ...props }) {
  const devanagari = React.Children.toArray(children).some(
    part => typeof part === 'string' && /[\u0900-\u097F]/.test(part)
  );
  if (!devanagari) return <Text {...props} style={style}>{children}</Text>;
  const { fontFamily, fontSize, lineHeight } = StyleSheet.flatten(style) || {};
  const strong = fontFamily === FONTS.display || fontFamily === FONTS.bold;
  const face = {
    fontFamily: strong ? 'Mukta_700Bold' : 'Mukta_400Regular',
    letterSpacing: 0,
    ...(fontSize && lineHeight && { lineHeight: Math.max(lineHeight, Math.ceil(fontSize * 1.35)) }),
  };
  return <Text {...props} style={[style, face]}>{children}</Text>;
}
