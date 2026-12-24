import Text from './AppText';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { WebView } from 'react-native-webview';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import brandLogo from '../../assets/vihar-hub.png';
import { COLORS, FONTS } from '../theme';
import { useI18n } from '../store/AppContext';
import { PrimaryButton, SecondaryButton } from './ui';
import { fetchAuthedDataUrl } from './AuthedImage';
import { deleteTempFile, saveImageToGallery, shareImage, writeBase64Image } from '../services/media';

// Editorial Vihar commemorative cards and WhatsApp / Instagram Story posters.
// Rendered onto an HTML5 canvas inside a hidden WebView at full 1080×1350 (4:5)
// or 1080×1920 (9:16) resolution offline without any native screenshot dependency.
const W = 1080;
const FEED_H = 1350;
const STORY_H = 1920;
const HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 };
const ORIGIN_WHITELIST = ['*'];
const VALID_THEMES = ['sunrise', 'royal', 'ivory'];
const VALID_FORMATS = ['feed', 'story'];
const VALID_MODES = ['user', 'admin'];

function hapticSelection() {
  if (Platform.OS === 'web') return;
  try {
    Promise.resolve(Haptics.selectionAsync()).catch(() => {});
  } catch { /* unsupported platform */ }
}

function hapticNotification(ok) {
  if (Platform.OS === 'web') return;
  try {
    Promise.resolve(
      Haptics.notificationAsync(
        ok ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error,
      ),
    ).catch(() => {});
  } catch { /* unsupported platform */ }
}

export const POSTER_THEMES = [
  { id: 'sunrise', labelKey: 'poster_theme_sunrise', swatch: ['#cc3a05', '#ffb83e'] },
  { id: 'royal', labelKey: 'poster_theme_royal', swatch: ['#1e130d', '#e4c178'] },
  { id: 'ivory', labelKey: 'poster_theme_ivory', swatch: ['#fff3d4', '#cc3a05'] },
];

export const POSTER_FORMATS = [
  { id: 'feed', labelKey: 'poster_format_feed', icon: 'albums-outline' },
  { id: 'story', labelKey: 'poster_format_story', icon: 'phone-portrait-outline' },
];

export const POSTER_MODES = [
  { id: 'user', labelKey: 'poster_mode_personal', icon: 'person-circle-outline' },
  { id: 'admin', labelKey: 'poster_mode_admin', icon: 'document-text-outline' },
];

const LOCAL_STRINGS = {
  poster_card_title_user: {
    en: 'Personal Seva Card',
    hi: 'व्यक्तिगत सेवा कार्ड',
    mr: 'वैयक्तिक सेवा कार्ड',
  },
  poster_format_label: {
    en: 'Card format',
    hi: 'कार्ड आकार',
    mr: 'कार्ड आकार',
  },
  poster_format_feed: {
    en: 'Card 4:5',
    hi: 'कार्ड 4:5',
    mr: 'कार्ड 4:5',
  },
  poster_format_story: {
    en: 'Story / Status 9:16',
    hi: 'स्टोरी / स्टेटस 9:16',
    mr: 'स्टोरी / स्टेटस 9:16',
  },
  poster_mode_label: {
    en: 'Card type',
    hi: 'कार्ड प्रकार',
    mr: 'कार्ड प्रकार',
  },
  poster_mode_personal: {
    en: 'Personal Card',
    hi: 'व्यक्तिगत कार्ड',
    mr: 'वैयक्तिक कार्ड',
  },
  poster_mode_admin: {
    en: 'Admin Report',
    hi: 'एडमिन रिपोर्ट',
    mr: 'ॲडमिन अहवाल',
  },
  poster_save_gallery: {
    en: 'Save to Gallery',
    hi: 'गैलरी में सहेजें',
    mr: 'गॅलरीत जतन करा',
  },
  poster_share_story_btn: {
    en: 'Share to WhatsApp / Story',
    hi: 'WhatsApp / स्टोरी पर साझा करें',
    mr: 'WhatsApp / स्टोरीवर शेअर करा',
  },
  poster_share_admin: {
    en: 'Share',
    hi: 'साझा करें',
    mr: 'शेअर करा',
  },
};

function resolveLabel(t, language, key) {
  const fromI18n = t(key);
  if (fromI18n && fromI18n !== key) return fromI18n;
  const pack = LOCAL_STRINGS[key];
  if (!pack) return key;
  return pack[language] || pack.en;
}

// Module-level cached loader for the real bundled Vihar Hub app logo
// (`assets/vihar-hub.png`). Zero external network dependency; decoded once
// per app launch and reused instantaneously on every subsequent open.
let cachedLogoDataUrl = '';
let logoLoadPromise = null;

async function loadBrandLogoDataUrl() {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;
  if (!logoLoadPromise) {
    logoLoadPromise = (async () => {
      try {
        const asset = Asset.fromModule(brandLogo);
        if (!asset.localUri) {
          await asset.downloadAsync();
        }
        const uri = asset.localUri || asset.uri;
        if (!uri) return '';
        if (uri.startsWith('data:image/')) {
          cachedLogoDataUrl = uri;
          return uri;
        }
        if (Platform.OS !== 'web' || uri.startsWith('file://')) {
          try {
            const base64 = await FileSystem.readAsStringAsync(uri, {
              encoding: FileSystem.EncodingType.Base64,
            });
            if (base64) {
              cachedLogoDataUrl = 'data:image/png;base64,' + base64;
              return cachedLogoDataUrl;
            }
          } catch { /* fall through to fetch fallback */ }
        }
        if (typeof fetch === 'function' && globalThis.FileReader) {
          const response = await fetch(uri);
          if (response.ok) {
            const blob = await response.blob();
            const dataUrl = await new Promise((resolve, reject) => {
              const reader = new globalThis.FileReader();
              reader.onloadend = () => (
                typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('logo decode failed'))
              );
              reader.onerror = () => reject(new Error('logo decode failed'));
              reader.readAsDataURL(blob);
            });
            if (dataUrl) {
              cachedLogoDataUrl = dataUrl;
              return cachedLogoDataUrl;
            }
          }
        }
        return '';
      } catch {
        return '';
      } finally {
        logoLoadPromise = null;
      }
    })();
  }
  return logoLoadPromise;
}

const clean = (value, max) => {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;
};

const safeDataUrl = value => (
  typeof value === 'string' && value.startsWith('data:image/') ? value : ''
);

// JSON for embedding inside <script>; escape "<" so user text can never close
// the script tag.
const js = value => JSON.stringify(value).replace(/</g, '\\u003c');

export function posterHtml(poster = {}, options = {}) {
  const safePoster = poster || {};
  const rawTheme = options.theme || safePoster.theme;
  const theme = VALID_THEMES.includes(rawTheme) ? rawTheme : 'sunrise';
  const rawFormat = options.format || safePoster.format;
  const format = VALID_FORMATS.includes(rawFormat) ? rawFormat : 'feed';
  // Default to 'admin' when omitted for backwards compatibility with existing
  // callers; user callers pass mode: 'user' explicitly on poster or options.
  const rawMode = options.mode || safePoster.mode;
  const mode = VALID_MODES.includes(rawMode) ? rawMode : 'admin';

  const showPhoto = options.showPhoto !== undefined ? !!options.showPhoto : safePoster.showPhoto !== false;
  const photoDataUrl = safeDataUrl(options.photoDataUrl ?? safePoster.photoDataUrl);
  const avatarDataUrl = safeDataUrl(options.avatarDataUrl ?? safePoster.avatarDataUrl);
  const logoDataUrl = safeDataUrl(options.logoDataUrl ?? safePoster.logoDataUrl);
  const renderId = String(options.renderId ?? '');
  const sessionId = String(options.sessionId ?? '');
  const autoRender = options.autoRender !== false;
  const initialH = format === 'story' ? STORY_H : FEED_H;

  const statusVal = clean(safePoster.status, 20) || 'completed';
  const statusBadgeVal = clean(
    safePoster.labels?.statusBadge
      || (statusVal === 'completed'
        ? 'Completed'
        : statusVal === 'active'
          ? 'Vihar Today'
          : 'Upcoming'),
    36,
  );
  const sevaCompletedDefault = statusVal === 'completed'
    ? 'Vihar Seva Completed'
    : (statusBadgeVal || 'Vihar Seva');

  const data = {
    theme,
    format,
    mode,
    showPhoto,
    renderId,
    sessionId,
    photoDataUrl,
    avatarDataUrl,
    logoDataUrl,
    previousCount: safePoster.previousCount,
    walkDate: clean(safePoster.walkDate, 40),
    walkKm: safePoster.walkKm,
    title: clean(safePoster.title, 96),
    sadhuName: clean(safePoster.sadhuName, 76),
    sadhuCount: Math.max(0, Math.round(Number(safePoster.sadhuCount) || 0)),
    sadhviName: clean(safePoster.sadhviName, 76),
    sadhviCount: Math.max(0, Math.round(Number(safePoster.sadhviCount) || 0)),
    startSlotLabel: clean(safePoster.startSlotLabel, 24),
    route: clean(safePoster.route, 100),
    startCity: clean(safePoster.startCity, 42),
    destination: clean(safePoster.destination, 42),
    distanceKm: Number(safePoster.distanceKm) > 0 ? Number(safePoster.distanceKm) : 0,
    daysCount: Number(safePoster.daysCount) > 0 ? Math.round(Number(safePoster.daysCount)) : 0,
    sanghName: clean(safePoster.sanghName, 64),
    dates: clean(safePoster.dates, 64),
    status: statusVal,
    downloaderName: clean(
      safePoster.downloaderName || safePoster.userName || safePoster.sevakName || safePoster.memberName || '',
      64,
    ),
    downloaderCity: clean(
      safePoster.downloaderCity || safePoster.userCity || safePoster.city || '',
      42,
    ),
    downloaderRole: clean(safePoster.downloaderRole || '', 32),
    registered: Math.max(0, Number(safePoster.registered) || 0),
    present: Math.max(0, Number(safePoster.present) || 0),
    absent: Math.max(0, Number(safePoster.absent) || 0),
    presentNames: (safePoster.presentNames || []).map(name => clean(name, 34)).filter(Boolean),
    absentNames: (safePoster.absentNames || []).map(name => clean(name, 34)).filter(Boolean),
    labels: {
      walked: clean(safePoster.labels?.walked || 'Distance walked', 40),
      previous: clean(safePoster.labels?.previous || 'Previous Vihars', 40),
      unrecorded: clean(safePoster.labels?.unrecorded || 'Not recorded', 40),
      jai: clean(safePoster.labels?.jai || 'Jai Jinendra', 30),
      brand: 'Vihar Hub',
      tagline: clean(safePoster.labels?.tagline || 'Jain Vihar Seva', 36),
      adminReportSubtitle: clean(
        safePoster.labels?.adminReport || safePoster.labels?.adminReportSubtitle || 'Admin Seva Report',
        36,
      ),
      statusBadge: statusBadgeVal,
      sevaCompleted: clean(safePoster.labels?.sevaCompleted || sevaCompletedDefault, 40),
      sevakRole: clean(safePoster.labels?.sevakRole || safePoster.downloaderRole || 'Vihar Sevak', 32),
      adminRole: clean(safePoster.labels?.adminRole || 'Admin', 24),
      blessingLine: clean(
        safePoster.labels?.sevaBlessing || safePoster.labels?.blessingLine || 'Walked with devotion in Jain Vihar Seva',
        96,
      ),
      storyQuote: clean(safePoster.labels?.storyQuote || 'Every step in Vihar Seva brings peace and merit.', 96),
      joinLine: clean(
        safePoster.labels?.joinCta || safePoster.labels?.joinLine || 'Join us on Vihar Hub',
        48,
      ),
      sadhuLabel: clean(safePoster.labels?.sadhuLabel || 'Sadhu Ji', 28),
      sadhuCountBadge: clean(
        safePoster.labels?.sadhuCountBadge
          || (Number(safePoster.sadhuCount) > 0
            ? (Math.round(Number(safePoster.sadhuCount)) === 1
              ? '1 Sadhu'
              : Math.round(Number(safePoster.sadhuCount)) + ' Sadhus')
            : ''),
        32,
      ),
      sadhviLabel: clean(safePoster.labels?.sadhviLabel || 'Sadhvi Ji', 28),
      sadhviCountBadge: clean(
        safePoster.labels?.sadhviCountBadge
          || (Number(safePoster.sadhviCount) > 0
            ? (Math.round(Number(safePoster.sadhviCount)) === 1
              ? '1 Sadhvi'
              : Math.round(Number(safePoster.sadhviCount)) + ' Sadhvis')
            : ''),
        32,
      ),
      from: clean(safePoster.labels?.from || 'From', 18),
      to: clean(safePoster.labels?.to || 'To', 18),
      route: clean(safePoster.labels?.route || 'Route', 20),
      kmUnit: clean(safePoster.labels?.kmUnit || 'km', 12),
      registered: clean(safePoster.labels?.registered || 'Registered', 20),
      present: clean(safePoster.labels?.present || 'Present', 20),
      absent: clean(safePoster.labels?.absent || 'Absent', 20),
      presentHeading: clean(safePoster.labels?.presentHeading || safePoster.labels?.present || 'Present Sevaks', 32),
      absentHeading: clean(safePoster.labels?.absentHeading || safePoster.labels?.absent || 'Absent', 28),
      attendanceRate: clean(safePoster.labels?.attendanceRate || 'Attendance', 28),
      fullAttendance: clean(safePoster.labels?.fullAttendance || '100% Attendance · Every registered sevak participated', 76),
      moreWord: clean(safePoster.labels?.moreWord || 'more', 16),
      people: clean(safePoster.labels?.people || 'sevaks', 20),
      nonePresent: clean(safePoster.labels?.nonePresent || 'No attendance recorded', 60),
    },
  };

  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;background:#1a120d}canvas{display:block;width:100%;height:auto}</style>
<canvas id="c" width="${W}" height="${initialH}"></canvas>
<script>
const D=${js(data)};
const W=${W},FEED_H=${FEED_H},STORY_H=${STORY_H},PAD=52,INNER=W-PAD*2;
let H=D.format==='story'?STORY_H:FEED_H;
const c=document.getElementById('c'),x=c.getContext('2d');
const DISPLAY='"Iowan Old Style","Palatino Linotype",Georgia,"Noto Serif","Noto Serif Devanagari","Kohinoor Devanagari",serif';
const UI='-apple-system,BlinkMacSystemFont,"SF Pro Display","Segoe UI",Roboto,"Noto Sans","Noto Sans Devanagari","Kohinoor Devanagari",sans-serif';

const PALETTES={
  sunrise:{
    dark:false,
    bgStops:['#FFFBF0','#FFF3D4','#FFE6B0'],
    heroStops:['#7A1A04','#B83004','#FA520F','#FFB83E'],
    heroLight:false,
    heroText:'#FFFFFF',
    heroSub:'rgba(255,244,224,0.94)',
    heroMuted:'rgba(255,234,198,0.86)',
    cardBg:'#FFFFFF',
    cardStroke:'#E4C178',
    cardShadow:'rgba(116,52,10,0.09)',
    rollBg:'rgba(255,255,255,0.92)',
    rollStroke:'#E4C178',
    blessingStops:['#FFF8E3','#FFECB8'],
    blessingStroke:'#E4C178',
    jaiPillBg:'#FFFFFF',
    jaiPillStroke:'#E5C27A',
    jaiPillText:'#1F1A14',
    jaiStar:'#FA520F',
    ink:'#1F1A14',
    muted:'#5D4B3B',
    faint:'#836E5A',
    divider:'#E4C178',
    accent:'#CC3A05',
    accentBright:'#FA520F',
    gold:'#FFB83E',
    goldDeep:'#D89216',
    goldBorder:'#E5C27A',
    goldSoft:'#FFF3D1',
    green:'#216344',
    greenBg:'#E9F5EE',
    greenBorder:'#B8DFC9',
    red:'#B8320A',
    redBg:'#FDEFEA',
    redBorder:'#F2C3B3',
    regAccent:'#CC6B08',
    regBg:'#FFF4DA',
    trackBg:'#EFE0B8',
    frameOuter:'rgba(204,58,5,0.22)',
    frameInner:'rgba(228,193,120,0.40)',
  },
  royal:{
    dark:true,
    bgStops:['#150E0A','#22150D','#120B07'],
    heroStops:['#24140B','#391D0D','#26140B','#190E08'],
    heroLight:false,
    heroText:'#FFF8EB',
    heroSub:'#F3D69D',
    heroMuted:'#CCB18C',
    cardBg:'rgba(255,244,222,0.062)',
    cardStroke:'rgba(228,193,120,0.30)',
    cardShadow:'rgba(0,0,0,0.36)',
    rollBg:'rgba(255,244,222,0.05)',
    rollStroke:'rgba(228,193,120,0.26)',
    blessingStops:['rgba(255,184,62,0.13)','rgba(228,193,120,0.06)'],
    blessingStroke:'rgba(228,193,120,0.40)',
    jaiPillBg:'rgba(255,244,222,0.09)',
    jaiPillStroke:'rgba(228,193,120,0.52)',
    jaiPillText:'#F9DA88',
    jaiStar:'#FFB83E',
    ink:'#FFF9EF',
    muted:'#D7C3A5',
    faint:'#A89172',
    divider:'rgba(228,193,120,0.28)',
    accent:'#FFB83E',
    accentBright:'#FA520F',
    gold:'#FFB83E',
    goldDeep:'#E4C178',
    goldBorder:'rgba(228,193,120,0.55)',
    goldSoft:'rgba(255,184,62,0.15)',
    green:'#4ADE80',
    greenBg:'rgba(74,222,128,0.12)',
    greenBorder:'rgba(74,222,128,0.32)',
    red:'#FB8B6E',
    redBg:'rgba(251,139,110,0.12)',
    redBorder:'rgba(251,139,110,0.30)',
    regAccent:'#FFB83E',
    regBg:'rgba(255,184,62,0.14)',
    trackBg:'rgba(255,244,222,0.11)',
    frameOuter:'rgba(228,193,120,0.54)',
    frameInner:'rgba(228,193,120,0.24)',
  },
  ivory:{
    dark:false,
    bgStops:['#FFFDF7','#FCF2D6','#F5E2B4'],
    heroStops:['#FFFDF6','#FCF0CE','#F7E2AE','#F2D694'],
    heroLight:true,
    heroText:'#1F1A14',
    heroSub:'#8E2906',
    heroMuted:'#634F3E',
    cardBg:'#FFFFFF',
    cardStroke:'#DFC082',
    cardShadow:'rgba(116,62,12,0.08)',
    rollBg:'#FFFFFF',
    rollStroke:'#DFC082',
    blessingStops:['#FFFBF0','#F9E9BE'],
    blessingStroke:'#DCBA76',
    jaiPillBg:'#FFFFFF',
    jaiPillStroke:'#DCBA76',
    jaiPillText:'#9E2905',
    jaiStar:'#CC3A05',
    ink:'#1F1A14',
    muted:'#5A483A',
    faint:'#7E6957',
    divider:'#DCBA76',
    accent:'#B83206',
    accentBright:'#FA520F',
    gold:'#D99416',
    goldDeep:'#B8770E',
    goldBorder:'#DCBA76',
    goldSoft:'#FDF0CA',
    green:'#216344',
    greenBg:'#E9F5EE',
    greenBorder:'#B8DFC9',
    red:'#AC2C0D',
    redBg:'#FDEFEA',
    redBorder:'#F0C1B2',
    regAccent:'#A85D08',
    regBg:'#FDF2D5',
    trackBg:'#ECE0BE',
    frameOuter:'rgba(184,50,6,0.40)',
    frameInner:'rgba(217,148,22,0.48)',
  },
};

let T=PALETTES[D.theme]||PALETTES.sunrise;

const isLatin=s=>/^[\\x20-\\x7E\\u00A0-\\u024F·–—•]+$/.test(String(s||''));

function rrect(px,py,pw,ph,r){
  const rad=Math.min(r,pw/2,ph/2);
  x.beginPath();
  x.moveTo(px+rad,py);
  x.lineTo(px+pw-rad,py);
  x.quadraticCurveTo(px+pw,py,px+pw,py+rad);
  x.lineTo(px+pw,py+ph-rad);
  x.quadraticCurveTo(px+pw,py+ph,px+pw-rad,py+ph);
  x.lineTo(px+rad,py+ph);
  x.quadraticCurveTo(px,py+ph,px,py+ph-rad);
  x.lineTo(px,py+rad);
  x.quadraticCurveTo(px,py,px+rad,py);
  x.closePath();
}

function drawCard(px,py,pw,ph,r,bg,stroke,lw=1.5,shadow=true){
  x.save();
  if(shadow){
    x.shadowColor=T.cardShadow;
    x.shadowBlur=24;
    x.shadowOffsetY=10;
  }
  rrect(px,py,pw,ph,r);
  x.fillStyle=bg||T.cardBg;
  x.fill();
  x.restore();
  if(stroke){
    rrect(px,py,pw,ph,r);
    x.strokeStyle=stroke;
    x.lineWidth=lw;
    x.stroke();
  }
}

function measureTracked(text,tracking){
  const str=String(text||'');
  if(!tracking||!isLatin(str)||str.length<=1)return x.measureText(str).width;
  let total=0;
  for(let i=0;i<str.length;i++){
    total+=x.measureText(str[i]).width+(i<str.length-1?tracking:0);
  }
  return total;
}

function drawTracked(text,px,py,tracking=0,align='left'){
  const str=String(text||'');
  if(!tracking||!isLatin(str)||str.length<=1){
    const prev=x.textAlign;
    x.textAlign=align;
    x.fillText(str,px,py);
    x.textAlign=prev;
    return;
  }
  const total=measureTracked(str,tracking);
  let cur=align==='right'?px-total:align==='center'?px-total/2:px;
  const prev=x.textAlign;
  x.textAlign='left';
  for(let i=0;i<str.length;i++){
    x.fillText(str[i],cur,py);
    cur+=x.measureText(str[i]).width+tracking;
  }
  x.textAlign=prev;
}

function truncateText(text,maxW){
  const str=String(text||'').trim();
  if(!str||maxW<=0)return '';
  if(x.measureText(str).width<=maxW)return str;
  const chars=Array.from(str);
  while(chars.length>1&&x.measureText(chars.join('')+'…').width>maxW){chars.pop();}
  return chars.join('').trimEnd()+'…';
}

function wrapLines(text,maxW,maxLines){
  const words=String(text||'').trim().split(/\\s+/).filter(Boolean);
  if(!words.length)return [];
  const lines=[];let cur='';
  for(let i=0;i<words.length;i++){
    const word=words[i];
    const next=cur?cur+' '+word:word;
    if(x.measureText(next).width<=maxW){
      cur=next;
    }else if(!cur){
      lines.push(truncateText(word,maxW));
      if(lines.length>=maxLines)return lines;
    }else{
      lines.push(cur);
      if(lines.length>=maxLines){
        const rest=words.slice(i).join(' ');
        lines[maxLines-1]=truncateText(lines[maxLines-1]+' '+rest,maxW);
        return lines;
      }
      cur=word;
    }
  }
  if(cur)lines.push(cur);
  if(lines.length>maxLines){
    lines.length=maxLines;
    lines[maxLines-1]=truncateText(lines[maxLines-1],maxW);
  }
  return lines;
}

function latinInitials(name){
  const parts=String(name||'').trim().split(/\\s+/).filter(Boolean);
  if(!parts.length)return '';
  const letters=parts.slice(0,2).map(p=>p[0]).join('');
  return /^[A-Za-z]{1,2}$/.test(letters)?letters.toUpperCase():'';
}

// Procedural lotus fallback when logoImg is unavailable
function drawLotus(cx,cy,size,color,lw){
  const s=size/24;
  x.save();
  x.translate(cx-12*s,cy-12*s);
  x.scale(s,s);
  x.strokeStyle=color;
  x.lineWidth=lw||1.9;
  x.lineCap='round';
  x.lineJoin='round';
  x.beginPath();
  x.moveTo(12,3.4);
  x.bezierCurveTo(14.5,6.2,14.8,8.8,12,11.6);
  x.bezierCurveTo(9.2,8.8,9.5,6.2,12,3.4);
  x.stroke();
  x.beginPath();
  x.moveTo(12,11.4);
  x.bezierCurveTo(9.5,8.6,6.8,7.6,3.8,8.8);
  x.bezierCurveTo(4.7,12.1,7.3,14.1,10.5,14.2);
  x.stroke();
  x.beginPath();
  x.moveTo(12,11.4);
  x.bezierCurveTo(14.5,8.6,17.2,7.6,20.2,8.8);
  x.bezierCurveTo(19.3,12.1,16.7,14.1,13.5,14.2);
  x.stroke();
  x.beginPath();
  x.moveTo(4.6,17.2);
  x.quadraticCurveTo(12,21.2,19.4,17.2);
  x.stroke();
  x.restore();
}

// Real Vihar Hub logo medallion (falls back cleanly to procedural lotus)
function drawLogoMedallion(lx,ly,size,rad,logoImg,shadow){
  x.save();
  if(shadow){
    x.shadowColor=T.dark?'rgba(0,0,0,0.44)':'rgba(128,54,8,0.16)';
    x.shadowBlur=14;
    x.shadowOffsetY=5;
  }
  rrect(lx,ly,size,size,rad);
  if(logoImg){
    x.fillStyle='#FDF8EE';
    x.fill();
    x.restore();

    x.save();
    rrect(lx+1.5,ly+1.5,size-3,size-3,Math.max(2,rad-1.5));
    x.clip();
    const iw=logoImg.naturalWidth||logoImg.width;
    const ih=logoImg.naturalHeight||logoImg.height;
    if(iw&&ih){
      const crop=0.085;
      x.drawImage(logoImg,iw*crop,ih*crop,iw*(1-crop*2),ih*(1-crop*2),lx+1.5,ly+1.5,size-3,size-3);
    }
    x.restore();

    rrect(lx,ly,size,size,rad);
    x.strokeStyle='#E5C27A';
    x.lineWidth=size>=50?2:1.4;
    x.stroke();
  }else{
    if(D.theme==='royal'){
      x.fillStyle='rgba(255,184,62,0.15)';
    }else{
      const g=x.createLinearGradient(lx,ly,lx+size,ly+size);
      g.addColorStop(0,'#CC3A05');g.addColorStop(1,'#FA520F');
      x.fillStyle=g;
    }
    x.fill();
    x.restore();
    rrect(lx,ly,size,size,rad);
    x.strokeStyle=D.theme==='royal'?'rgba(228,193,120,0.58)':'#E5C27A';
    x.lineWidth=size>=50?2:1.4;
    x.stroke();
    drawLotus(lx+size/2,ly+size/2,size*0.56,D.theme==='royal'?'#FFB83E':'#FFFFFF',size>=50?2:1.6);
  }
}

function drawMandala(cx,cy,radius,color,alpha){
  x.save();
  x.translate(cx,cy);
  x.strokeStyle=color;
  x.globalAlpha=alpha;
  x.lineWidth=1.4;
  [0.36,0.58,0.78,1].forEach((k,idx)=>{
    x.beginPath();
    x.arc(0,0,radius*k,0,Math.PI*2);
    x.lineWidth=idx===3?1.2:1.5;
    x.stroke();
  });
  const petals=16;
  for(let i=0;i<petals;i++){
    const a=(i/petals)*Math.PI*2;
    x.save();
    x.rotate(a);
    x.beginPath();
    x.moveTo(0,-radius*0.36);
    x.quadraticCurveTo(radius*0.13,-radius*0.64,0,-radius*0.96);
    x.quadraticCurveTo(-radius*0.13,-radius*0.64,0,-radius*0.36);
    x.stroke();
    x.beginPath();
    x.arc(0,-radius*1.03,2.2,0,Math.PI*2);
    x.fillStyle=color;
    x.fill();
    x.restore();
  }
  x.restore();
}

function drawCornerFiligree(px,py,size,sx,sy,color,alpha){
  x.save();
  x.translate(px,py);
  x.scale(sx,sy);
  x.strokeStyle=color;
  x.fillStyle=color;
  x.globalAlpha=alpha;
  x.lineWidth=2;
  x.beginPath();
  x.moveTo(0,size);x.lineTo(0,0);x.lineTo(size,0);
  x.stroke();
  x.lineWidth=1.2;
  x.beginPath();
  x.moveTo(8,size*0.68);x.lineTo(8,8);x.lineTo(size*0.68,8);
  x.stroke();
  x.beginPath();
  x.moveTo(8,2);x.lineTo(14,8);x.lineTo(8,14);x.lineTo(2,8);x.closePath();
  x.fill();
  x.restore();
}

function drawHorizonArtwork(px,py,pw,ph){
  x.save();
  const sunX=px+pw*0.76,sunY=py+ph*0.50;
  const glowR=Math.min(pw,ph)*0.62;
  const glow=x.createRadialGradient(sunX,sunY,18,sunX,sunY,glowR);
  if(D.theme==='sunrise'){
    glow.addColorStop(0,'rgba(255,244,196,0.58)');
    glow.addColorStop(0.42,'rgba(255,198,84,0.24)');
    glow.addColorStop(1,'rgba(255,152,36,0)');
  }else if(D.theme==='royal'){
    glow.addColorStop(0,'rgba(255,198,82,0.30)');
    glow.addColorStop(0.46,'rgba(228,142,30,0.12)');
    glow.addColorStop(1,'rgba(36,20,11,0)');
  }else{
    glow.addColorStop(0,'rgba(255,192,68,0.38)');
    glow.addColorStop(0.46,'rgba(244,142,32,0.14)');
    glow.addColorStop(1,'rgba(252,240,206,0)');
  }
  x.fillStyle=glow;
  x.fillRect(px,py,pw,ph);

  const mandR=Math.min(230,Math.max(150,ph*0.30));
  drawMandala(sunX,sunY,mandR,D.theme==='ivory'?'#C97714':'#FFE39B',D.theme==='sunrise'?0.15:D.theme==='royal'?0.11:0.13);

  // Radiant solar disc
  x.beginPath();
  x.arc(sunX,sunY,Math.min(60,mandR*0.28),0,Math.PI*2);
  x.fillStyle=D.theme==='sunrise'?'rgba(255,245,204,0.82)':D.theme==='royal'?'rgba(255,198,84,0.26)':'rgba(245,166,35,0.34)';
  x.fill();

  // Birds in flight
  const drawBird=(bx,by,sc)=>{
    x.save();
    x.strokeStyle=D.theme==='ivory'?'rgba(148,54,12,0.38)':'rgba(255,244,216,0.48)';
    x.lineWidth=2.2;x.lineCap='round';
    x.beginPath();
    x.moveTo(bx-13*sc,by+3*sc);
    x.quadraticCurveTo(bx-6*sc,by-5*sc,bx,by+1*sc);
    x.quadraticCurveTo(bx+6*sc,by-5*sc,bx+13*sc,by+3*sc);
    x.stroke();
    x.restore();
  };
  drawBird(sunX-152,sunY-96,1.0);
  drawBird(sunX-104,sunY-118,0.78);
  drawBird(sunX+76,sunY-104,0.85);

  // Soft distant hill ridge + Jain Temple Shikhar silhouette
  const baseY=py+ph;
  x.beginPath();
  x.moveTo(px,baseY);
  x.quadraticCurveTo(px+pw*0.30,baseY-ph*0.26,px+pw*0.58,baseY-ph*0.18);
  x.quadraticCurveTo(px+pw*0.82,baseY-ph*0.32,px+pw+10,baseY-ph*0.20);
  x.lineTo(px+pw+10,baseY+10);x.closePath();
  x.fillStyle=D.theme==='sunrise'?'rgba(130,28,4,0.34)':D.theme==='royal'?'rgba(228,193,120,0.10)':'rgba(208,128,28,0.15)';
  x.fill();

  const tx=px+pw*0.80,ty=baseY-ph*0.27;
  x.save();
  x.fillStyle=D.theme==='sunrise'?'rgba(104,20,4,0.48)':D.theme==='royal'?'rgba(228,193,120,0.22)':'rgba(176,66,14,0.24)';
  x.fillRect(tx-42,ty+14,84,26);
  x.beginPath();x.moveTo(tx-38,ty+14);x.quadraticCurveTo(tx-26,ty-12,tx-15,ty+14);x.closePath();x.fill();
  x.beginPath();x.moveTo(tx+15,ty+14);x.quadraticCurveTo(tx+26,ty-12,tx+38,ty+14);x.closePath();x.fill();
  x.beginPath();
  x.moveTo(tx-21,ty+14);
  x.quadraticCurveTo(tx-15,ty-24,tx,ty-48);
  x.quadraticCurveTo(tx+15,ty-24,tx+21,ty+14);
  x.closePath();x.fill();
  x.strokeStyle=x.fillStyle;x.lineWidth=2.4;
  x.beginPath();x.moveTo(tx,ty-48);x.lineTo(tx,ty-68);x.stroke();
  x.beginPath();x.moveTo(tx,ty-68);x.lineTo(tx+18,ty-61);x.lineTo(tx,ty-54);x.closePath();x.fill();
  x.restore();

  // Foreground sunlit ridge + winding footpath
  x.beginPath();
  x.moveTo(px+pw*0.22,baseY+4);
  x.quadraticCurveTo(px+pw*0.56,baseY-ph*0.16,px+pw*0.82,baseY-ph*0.13);
  x.quadraticCurveTo(px+pw*0.94,baseY-ph*0.11,px+pw+10,baseY-ph*0.07);
  x.lineTo(px+pw+10,baseY+10);x.closePath();
  x.fillStyle=D.theme==='sunrise'?'rgba(92,16,3,0.40)':D.theme==='royal'?'rgba(228,193,120,0.13)':'rgba(184,78,16,0.18)';
  x.fill();

  x.beginPath();
  x.moveTo(px+pw*0.42,baseY+4);
  x.bezierCurveTo(px+pw*0.58,baseY-ph*0.09,px+pw*0.68,baseY-ph*0.06,px+pw*0.79,baseY-ph*0.21);
  x.strokeStyle=D.theme==='sunrise'?'rgba(255,222,138,0.46)':D.theme==='royal'?'rgba(255,198,84,0.28)':'rgba(204,58,5,0.22)';
  x.lineWidth=4.5;x.lineCap='round';
  x.stroke();
  x.restore();
}

// Crisp canvas-drawn vector icons (zero Unicode symbol glyph tofu!)
function drawStarIcon(cx,cy,s,color){
  const r=s/2;
  x.save();x.fillStyle=color;
  x.beginPath();
  x.moveTo(cx,cy-r);
  x.quadraticCurveTo(cx+r*0.20,cy-r*0.20,cx+r,cy);
  x.quadraticCurveTo(cx+r*0.20,cy+r*0.20,cx,cy+r);
  x.quadraticCurveTo(cx-r*0.20,cy+r*0.20,cx-r,cy);
  x.quadraticCurveTo(cx-r*0.20,cy-r*0.20,cx,cy-r);
  x.closePath();x.fill();
  x.restore();
}

function drawCalendarIcon(cx,cy,s,color){
  const r=s/2;
  x.save();x.strokeStyle=color;x.lineWidth=2;x.lineCap='round';x.lineJoin='round';
  rrect(cx-r,cy-r+2,s,s-2,4);x.stroke();
  x.beginPath();
  x.moveTo(cx-r,cy-r+8);x.lineTo(cx+r,cy-r+8);
  x.moveTo(cx-r*0.45,cy-r-1);x.lineTo(cx-r*0.45,cy-r+4);
  x.moveTo(cx+r*0.45,cy-r-1);x.lineTo(cx+r*0.45,cy-r+4);
  x.stroke();
  x.restore();
}

function drawSanghIcon(cx,cy,s,color){
  const r=s/2;
  x.save();x.strokeStyle=color;x.lineWidth=2;x.lineCap='round';x.lineJoin='round';
  x.beginPath();
  x.moveTo(cx-r,cy+r);x.lineTo(cx+r,cy+r);
  x.moveTo(cx-r*0.72,cy+r);x.lineTo(cx-r*0.72,cy-r*0.05);
  x.moveTo(cx+r*0.72,cy+r);x.lineTo(cx+r*0.72,cy-r*0.05);
  x.moveTo(cx-r*0.86,cy-r*0.05);x.quadraticCurveTo(cx,cy-r*1.15,cx+r*0.86,cy-r*0.05);
  x.moveTo(cx,cy-r*0.66);x.lineTo(cx,cy-r*1.08);
  x.stroke();
  x.restore();
}

function drawFootstepsIcon(cx,cy,s,color){
  x.save();x.fillStyle=color;
  const k=s/20;
  x.beginPath();x.ellipse(cx-3.8*k,cy+1.2*k,2.6*k,4.2*k,-0.18,0,Math.PI*2);x.fill();
  x.beginPath();x.arc(cx-4.6*k,cy-4.6*k,1.6*k,0,Math.PI*2);x.fill();
  x.beginPath();x.ellipse(cx+3.8*k,cy-1.4*k,2.6*k,4.2*k,0.18,0,Math.PI*2);x.fill();
  x.beginPath();x.arc(cx+4.6*k,cy-7.0*k,1.6*k,0,Math.PI*2);x.fill();
  x.restore();
}

function drawUsersIcon(cx,cy,s,color){
  const k=s/22;
  x.save();x.strokeStyle=color;x.lineWidth=2.2;x.lineCap='round';x.lineJoin='round';
  x.beginPath();x.arc(cx-2.5*k,cy-4*k,3.6*k,0,Math.PI*2);x.stroke();
  x.beginPath();x.arc(cx+5.5*k,cy-3*k,2.6*k,0,Math.PI*2);x.stroke();
  x.beginPath();x.moveTo(cx-9.5*k,cy+7.5*k);x.quadraticCurveTo(cx-2.5*k,cy+1.2*k,cx+4.5*k,cy+7.5*k);x.stroke();
  x.beginPath();x.moveTo(cx+4.2*k,cy+3.2*k);x.quadraticCurveTo(cx+8.2*k,cy+3.4*k,cx+10.5*k,cy+7.5*k);x.stroke();
  x.restore();
}

function drawCheckCircleIcon(cx,cy,s,color){
  const r=s/2;
  x.save();x.strokeStyle=color;x.lineWidth=2.3;x.lineCap='round';x.lineJoin='round';
  x.beginPath();x.arc(cx,cy,r,0,Math.PI*2);x.stroke();
  x.beginPath();x.moveTo(cx-r*0.42,cy+r*0.02);x.lineTo(cx-r*0.08,cy+r*0.36);x.lineTo(cx+r*0.48,cy-r*0.34);x.stroke();
  x.restore();
}

function drawMinusCircleIcon(cx,cy,s,color){
  const r=s/2;
  x.save();x.strokeStyle=color;x.lineWidth=2.3;x.lineCap='round';
  x.beginPath();x.arc(cx,cy,r,0,Math.PI*2);x.stroke();
  x.beginPath();x.moveTo(cx-r*0.44,cy);x.lineTo(cx+r*0.44,cy);x.stroke();
  x.restore();
}

function drawCheckSmall(cx,cy,r,color){
  x.save();x.strokeStyle=color;x.lineWidth=2.4;x.lineCap='round';x.lineJoin='round';
  x.beginPath();
  x.moveTo(cx-r*0.46,cy+r*0.04);
  x.lineTo(cx-r*0.1,cy+r*0.40);
  x.lineTo(cx+r*0.50,cy-r*0.36);
  x.stroke();
  x.restore();
}

function drawImageCover(img,px,py,pw,ph,focalY=0.35){
  const iw=img.naturalWidth||img.width,ih=img.naturalHeight||img.height;
  if(!iw||!ih)return;
  const ir=iw/ih,br=pw/ph;
  let sx=0,sy=0,sw=iw,sh=ih;
  if(ir>br){
    sw=ih*br;sx=(iw-sw)/2;
  }else{
    sh=iw/br;sy=(ih-sh)*focalY;
  }
  x.drawImage(img,sx,sy,sw,sh,px,py,pw,ph);
}

function drawAvatarCircle(cx,cy,r,avatarImg,name,ringColor){
  x.save();
  x.shadowColor='rgba(0,0,0,0.42)';
  x.shadowBlur=18;
  x.shadowOffsetY=6;
  x.beginPath();
  x.arc(cx,cy,r,0,Math.PI*2);
  const ag=x.createLinearGradient(cx-r,cy-r,cx+r,cy+r);
  ag.addColorStop(0,'#FF9524');
  ag.addColorStop(0.55,'#FA520F');
  ag.addColorStop(1,'#B52B04');
  x.fillStyle=ag;
  x.fill();
  x.restore();

  if(avatarImg){
    x.save();
    x.beginPath();
    x.arc(cx,cy,r-2,0,Math.PI*2);
    x.clip();
    drawImageCover(avatarImg,cx-r,cy-r,r*2,r*2,0.24);
    x.restore();
  }else{
    const init=latinInitials(name);
    if(init){
      x.save();
      x.font='700 '+Math.round(r*0.76)+'px '+DISPLAY;
      x.fillStyle='#FFF9EE';
      x.textAlign='center';
      x.textBaseline='middle';
      x.fillText(init,cx,cy+2);
      x.restore();
    }else{
      drawLotus(cx,cy,r*1.12,'#FFF9EE',2.2);
    }
  }

  // Crisp outer gold ring
  x.save();
  x.beginPath();
  x.arc(cx,cy,r,0,Math.PI*2);
  x.strokeStyle=ringColor||'#FFB83E';
  x.lineWidth=3.5;
  x.stroke();
  x.restore();
}

function drawPillBadge(px,py,text,opts){
  const {
    bg,bgGrad=null,stroke,color,font,tracking=1.4,padX=20,h=38,
    dotColor=null,check=false,star=false,starColor=null,
    icon=null,iconColor=null,maxW=0,align='left',shadow=false,
  }=opts;
  x.save();
  x.font=font;
  const iconSpace=(dotColor||check||star||icon)?24:0;
  let displayText=String(text||'');
  if(maxW>0){
    const avail=Math.max(40,maxW-padX*2-iconSpace);
    if(measureTracked(displayText,tracking)>avail){
      displayText=truncateText(displayText,avail);
    }
  }
  const effectiveTracking=maxW>0&&measureTracked(displayText,tracking)>Math.max(40,maxW-padX*2-iconSpace)?0:tracking;
  const tw=measureTracked(displayText,effectiveTracking);
  const pw=padX*2+tw+iconSpace;
  const drawX=align==='right'?px-pw:align==='center'?px-pw/2:px;

  if(shadow){
    x.save();
    x.shadowColor='rgba(18,8,2,0.32)';
    x.shadowBlur=16;
    x.shadowOffsetY=5;
    rrect(drawX,py,pw,h,h/2);
    x.fillStyle=bg||'#FA520F';
    x.fill();
    x.restore();
  }

  rrect(drawX,py,pw,h,h/2);
  if(bgGrad){
    const g=x.createLinearGradient(drawX,py,drawX+pw,py);
    g.addColorStop(0,bgGrad[0]);
    g.addColorStop(1,bgGrad[1]);
    x.fillStyle=g;
  }else{
    x.fillStyle=bg;
  }
  x.fill();
  if(stroke){x.strokeStyle=stroke;x.lineWidth=1.5;x.stroke();}

  let tx=drawX+padX;
  const midY=py+h/2;
  if(check){
    drawCheckSmall(tx+6,midY,10,iconColor||color);
    tx+=iconSpace;
  }else if(star){
    drawStarIcon(tx+7,midY,14,starColor||iconColor||color);
    tx+=iconSpace;
  }else if(icon==='sangh'){
    drawSanghIcon(tx+8,midY,16,iconColor||color);
    tx+=iconSpace;
  }else if(icon==='calendar'){
    drawCalendarIcon(tx+8,midY,16,iconColor||color);
    tx+=iconSpace;
  }else if(dotColor){
    x.beginPath();x.arc(tx+5,midY,5,0,Math.PI*2);x.fillStyle=dotColor;x.fill();
    tx+=iconSpace;
  }
  x.fillStyle=color;
  x.textBaseline='middle';
  drawTracked(displayText,tx,midY+1,effectiveTracking,'left');
  x.restore();
  return pw;
}

function drawBrandTopBar(yCenter,isStory,isUser,logoImg){
  const logoSize=isStory?66:60;
  const logoR=isStory?17:15;
  const lx=PAD;
  const ly=yCenter-logoSize/2;

  drawLogoMedallion(lx,ly,logoSize,logoR,logoImg,true);

  const textX=lx+logoSize+18;
  x.save();
  x.textBaseline='middle';
  x.fillStyle=T.ink;
  x.font='800 '+(isStory?27:25)+'px '+UI;
  drawTracked('VIHAR HUB',textX,yCenter-10,3.2,'left');

  const subtitle=(isUser?D.labels.tagline:D.labels.adminReportSubtitle).toUpperCase();
  x.fillStyle=D.theme==='royal'?T.goldDeep:T.accent;
  x.font='700 '+(isStory?14:13)+'px '+UI;
  drawTracked(subtitle,textX,yCenter+14,2.2,'left');
  x.restore();

  // Right: elevated crisp Jai Jinendra pill with drawn 4-point diamond star
  x.save();
  const jaiText=D.labels.jai;
  x.font='700 '+(isStory?21:20)+'px '+UI;
  const jaiW=measureTracked(jaiText,0.6);
  const pillW=jaiW+60,pillH=isStory?46:44;
  const pillX=W-PAD-pillW,pillY=yCenter-pillH/2;
  x.save();
  x.shadowColor=T.dark?'rgba(0,0,0,0.34)':'rgba(128,54,8,0.10)';
  x.shadowBlur=16;x.shadowOffsetY=5;
  rrect(pillX,pillY,pillW,pillH,pillH/2);
  x.fillStyle=T.jaiPillBg;x.fill();
  x.restore();
  rrect(pillX,pillY,pillW,pillH,pillH/2);
  x.strokeStyle=T.jaiPillStroke;x.lineWidth=1.6;x.stroke();
  drawStarIcon(pillX+24,yCenter,15,T.jaiStar);
  x.fillStyle=T.jaiPillText;
  x.textBaseline='middle';
  drawTracked(jaiText,pillX+40,yCenter+1,0.6,'left');
  x.restore();
}

function drawMetaStrip(startX,yCenter,maxW,color,iconColor,fontSize=21){
  x.save();
  x.font='600 '+fontSize+'px '+UI;
  x.textBaseline='middle';
  x.fillStyle=color;
  let cx=startX;
  const dateAndSlot=[D.dates,D.startSlotLabel].filter(Boolean).join(' · ');
  if(dateAndSlot){
    drawCalendarIcon(cx+9,yCenter,17,iconColor);
    cx+=26;
    const dateMax=D.sanghName?Math.min(maxW*0.52,440):maxW-26;
    const dStr=truncateText(dateAndSlot,dateMax);
    x.fillText(dStr,cx,yCenter+1);
    cx+=x.measureText(dStr).width;
  }
  if(D.sanghName){
    if(dateAndSlot){
      x.fillStyle=iconColor;
      x.beginPath();x.arc(cx+16,yCenter,3,0,Math.PI*2);x.fill();
      cx+=32;
    }
    const rem=startX+maxW-cx-26;
    if(rem>90){
      drawSanghIcon(cx+9,yCenter,17,iconColor);
      cx+=26;
      x.fillStyle=color;
      x.fillText(truncateText(D.sanghName,rem),cx,yCenter+1);
    }
  }
  x.restore();
}

function drawSaintSection(startY,isStory,isUser,hasSadhu,hasSadhvi){
  let y=startY;

  function drawFullSaintCard(label,name,count,countBadge,cardH){
    drawCard(PAD,y,INNER,cardH,22,T.cardBg,T.cardStroke,1.6,true);
    const midY=y+cardH/2;

    // Saffron-to-gold vertical accent bar
    const barG=x.createLinearGradient(0,y+14,0,y+cardH-14);
    barG.addColorStop(0,'#FA520F');
    barG.addColorStop(1,'#FFB83E');
    rrect(PAD+14,y+14,6,cardH-28,3);
    x.fillStyle=barG;
    x.fill();

    // Soft golden 4-point star medallion
    const medR=cardH>=96?25:22;
    const medCx=PAD+56;
    x.save();
    x.beginPath();x.arc(medCx,midY,medR,0,Math.PI*2);
    x.fillStyle=T.goldSoft;x.fill();
    x.strokeStyle=T.goldBorder;x.lineWidth=1.5;x.stroke();
    drawStarIcon(medCx,midY,medR*0.92,D.theme==='royal'?'#FFB83E':'#FA520F');
    x.restore();

    // Gold count pill badge on right
    const showPill=count>0&&!!name&&!!countBadge;
    let pillReserved=0;
    if(showPill){
      x.save();
      x.font='700 '+(cardH>=96?19:17)+'px '+UI;
      const pillText=truncateText(countBadge,240);
      const tw=x.measureText(pillText).width;
      const pillW=tw+36;
      const pillH=cardH>=96?40:36;
      const pillX=PAD+INNER-24-pillW;
      const pillY=midY-pillH/2;
      rrect(pillX,pillY,pillW,pillH,pillH/2);
      x.fillStyle=T.goldSoft;x.fill();
      x.strokeStyle=T.goldBorder;x.lineWidth=1.5;x.stroke();
      x.fillStyle=D.theme==='royal'?'#F9DA88':T.accent;
      x.textBaseline='middle';
      x.textAlign='center';
      x.fillText(pillText,pillX+pillW/2,midY+1);
      x.restore();
      pillReserved=pillW+20;
    }

    const textX=PAD+56+medR+18;
    const textMaxW=Math.max(120,INNER-(textX-PAD)-24-pillReserved);
    const mainLine=name||countBadge;
    x.save();
    x.textBaseline='alphabetic';
    x.textAlign='left';
    x.font='700 '+(cardH>=96?14:13)+'px '+UI;
    x.fillStyle=T.faint;
    drawTracked(label.toUpperCase(),textX,y+(cardH>=96?34:27),2.0,'left');
    x.font='700 '+(cardH>=96?29:26)+'px '+DISPLAY;
    x.fillStyle=T.ink;
    x.fillText(truncateText(mainLine,textMaxW),textX,y+(cardH>=96?72:58));
    x.restore();

    y+=cardH;
  }

  function drawHalfSaintCard(bx,colW,cardH,label,name,count,countBadge){
    drawCard(bx,y,colW,cardH,22,T.cardBg,T.cardStroke,1.6,true);
    const midY=y+cardH/2;

    // Vertical saffron-to-gold gradient bar
    const barG=x.createLinearGradient(0,y+12,0,y+cardH-12);
    barG.addColorStop(0,'#FA520F');
    barG.addColorStop(1,'#FFB83E');
    rrect(bx+11,y+12,5.5,cardH-24,3);
    x.fillStyle=barG;
    x.fill();

    // Soft star medallion
    const medR=cardH>=92?22:19;
    const medCx=bx+47;
    x.save();
    x.beginPath();x.arc(medCx,midY,medR,0,Math.PI*2);
    x.fillStyle=T.goldSoft;x.fill();
    x.strokeStyle=T.goldBorder;x.lineWidth=1.4;x.stroke();
    drawStarIcon(medCx,midY,medR*0.92,D.theme==='royal'?'#FFB83E':'#FA520F');
    x.restore();

    const contentX=bx+47+medR+14;
    const contentW=colW-(contentX-bx)-18;
    const topMidY=y+(cardH>=92?29:25);

    const showPill=count>0&&!!name&&!!countBadge;
    let pillReserved=0;
    if(showPill){
      x.save();
      x.font='700 14px '+UI;
      const pillText=truncateText(countBadge,170);
      const pillW=x.measureText(pillText).width+24;
      const pillH=26;
      const pillX=bx+colW-18-pillW;
      const pillY=topMidY-pillH/2;
      rrect(pillX,pillY,pillW,pillH,pillH/2);
      x.fillStyle=T.goldSoft;x.fill();
      x.strokeStyle=T.goldBorder;x.lineWidth=1.3;x.stroke();
      x.fillStyle=D.theme==='royal'?'#F9DA88':T.accent;
      x.textBaseline='middle';
      x.textAlign='center';
      x.fillText(pillText,pillX+pillW/2,topMidY+1);
      x.restore();
      pillReserved=pillW+10;
    }

    const mainLine=name||countBadge;
    x.save();
    x.font='700 13px '+UI;
    x.fillStyle=T.faint;
    x.textBaseline='middle';
    x.textAlign='left';
    const eyebrowMaxW=Math.max(60,contentW-pillReserved);
    const eyebrowRaw=label.toUpperCase();
    const eyebrowText=measureTracked(eyebrowRaw,1.6)<=eyebrowMaxW?eyebrowRaw:truncateText(eyebrowRaw,eyebrowMaxW);
    drawTracked(eyebrowText,contentX,topMidY,measureTracked(eyebrowText,1.6)<=eyebrowMaxW?1.6:0,'left');

    x.font='700 '+(cardH>=92?25:23)+'px '+DISPLAY;
    x.fillStyle=T.ink;
    x.textBaseline='alphabetic';
    x.fillText(truncateText(mainLine,contentW),contentX,y+(cardH>=92?72:65));
    x.restore();
  }

  if(hasSadhu&&hasSadhvi){
    if(isStory&&isUser){
      // Generous stacked full-width honor cards on 9:16 Personal Story
      drawFullSaintCard(D.labels.sadhuLabel,D.sadhuName,D.sadhuCount,D.labels.sadhuCountBadge,102);
      y+=14;
      drawFullSaintCard(D.labels.sadhviLabel,D.sadhviName,D.sadhviCount,D.labels.sadhviCountBadge,102);
    }else{
      const gap=16;
      const colW=(INNER-gap)/2;
      const cardH=isStory?96:(isUser?98:84);
      drawHalfSaintCard(PAD,colW,cardH,D.labels.sadhuLabel,D.sadhuName,D.sadhuCount,D.labels.sadhuCountBadge);
      drawHalfSaintCard(PAD+colW+gap,colW,cardH,D.labels.sadhviLabel,D.sadhviName,D.sadhviCount,D.labels.sadhviCountBadge);
      y+=cardH;
    }
  }else if(hasSadhu){
    const cardH=isStory?(isUser?108:88):(isUser?86:74);
    drawFullSaintCard(D.labels.sadhuLabel,D.sadhuName,D.sadhuCount,D.labels.sadhuCountBadge,cardH);
  }else if(hasSadhvi){
    const cardH=isStory?(isUser?108:88):(isUser?86:74);
    drawFullSaintCard(D.labels.sadhviLabel,D.sadhviName,D.sadhviCount,D.labels.sadhviCountBadge,cardH);
  }

  return y;
}

function drawRouteCard(y,routeH){
  drawCard(PAD,y,INNER,routeH,22,T.cardBg,T.cardStroke,1.6,true);
  const midY=y+routeH/2;
  const big=routeH>=114;

  if(D.startCity&&D.destination){
    const colW=312;
    const leftX=PAD+30;
    const rightX=PAD+INNER-30;

    x.save();
    x.textBaseline='alphabetic';
    x.font='700 '+(big?15:14)+'px '+UI;
    x.fillStyle=T.faint;
    drawTracked(D.labels.from.toUpperCase(),leftX,midY-(big?16:13),2.2,'left');
    x.font='700 '+(big?31:27)+'px '+UI;
    x.fillStyle=T.ink;
    x.fillText(truncateText(D.startCity,colW),leftX,midY+(big?24:21));

    x.font='700 '+(big?15:14)+'px '+UI;
    x.fillStyle=T.faint;
    drawTracked(D.labels.to.toUpperCase(),rightX,midY-(big?16:13),2.2,'right');
    x.font='700 '+(big?31:27)+'px '+UI;
    x.fillStyle=T.ink;
    x.textAlign='right';
    x.fillText(truncateText(D.destination,colW),rightX,midY+(big?24:21));
    x.restore();

    const trailL=PAD+352,trailR=PAD+INNER-352,trailMid=(trailL+trailR)/2;
    x.save();
    x.strokeStyle=T.divider;x.lineWidth=2.6;x.setLineDash([6,7]);
    x.beginPath();x.moveTo(trailL+14,midY);x.lineTo(trailR-16,midY);x.stroke();
    x.setLineDash([]);

    // Origin halo + saffron dot
    x.beginPath();x.arc(trailL+8,midY,12,0,Math.PI*2);
    x.fillStyle=D.theme==='royal'?'rgba(255,184,62,0.20)':'rgba(250,82,15,0.14)';x.fill();
    x.beginPath();x.arc(trailL+8,midY,6.5,0,Math.PI*2);
    x.fillStyle=D.theme==='royal'?'#FFB83E':'#FA520F';x.fill();

    // Destination filled arrowhead (drawn via canvas path)
    x.fillStyle=T.green;
    x.beginPath();
    x.moveTo(trailR-1,midY);
    x.lineTo(trailR-17,midY-8.5);
    x.lineTo(trailR-17,midY+8.5);
    x.closePath();x.fill();

    // Centered distance pill
    const kmStr=D.distanceKm>0
      ?(Number.isInteger(D.distanceKm)?String(D.distanceKm):D.distanceKm.toFixed(1))+' '+D.labels.kmUnit
      :D.labels.route;
    x.font='700 '+(big?22:20)+'px '+UI;
    const kmW=x.measureText(kmStr).width;
    const badgeW=Math.min(trailR-trailL-48,kmW+68);
    const badgeH=big?46:42;
    rrect(trailMid-badgeW/2,midY-badgeH/2,badgeW,badgeH,badgeH/2);
    x.fillStyle=T.goldSoft;x.fill();
    x.strokeStyle=T.goldBorder;x.lineWidth=1.6;x.stroke();
    drawFootstepsIcon(trailMid-badgeW/2+26,midY+1,18,D.theme==='royal'?'#FFB83E':'#FA520F');
    x.fillStyle=D.theme==='royal'?'#F9DA88':T.accent;
    x.textBaseline='middle';
    x.textAlign='left';
    x.fillText(truncateText(kmStr,badgeW-52),trailMid-badgeW/2+44,midY+1);
    x.restore();
  }else{
    x.save();
    x.beginPath();x.arc(PAD+52,midY,24,0,Math.PI*2);
    x.fillStyle=T.goldSoft;x.fill();
    drawFootstepsIcon(PAD+52,midY+1,22,T.accent);
    x.textBaseline='alphabetic';
    x.font='700 15px '+UI;x.fillStyle=T.faint;
    drawTracked(D.labels.route.toUpperCase(),PAD+92,midY-12,2.2,'left');
    x.font='700 28px '+UI;x.fillStyle=T.ink;
    x.fillText(truncateText(D.route,INNER-124),PAD+92,midY+22);
    x.restore();
  }

  return y+routeH;
}

function drawWalkingStats(y,h){
  drawCard(PAD,y,INNER,h,22,T.cardBg,T.cardStroke,1.6,true);
  const width=INNER/2;
  const km=Number.isFinite(D.walkKm)?D.walkKm+' '+D.labels.kmUnit:D.labels.unrecorded;
  const metrics=[
    {label:[D.labels.walked,D.walkDate].filter(Boolean).join(' · '),value:km},
    {label:D.labels.previous,value:String(D.previousCount)},
  ];
  x.save();
  x.textAlign='center';
  x.textBaseline='middle';
  metrics.forEach((metric,index)=>{
    const cx=PAD+width*(index+0.5);
    x.font='600 22px '+UI;
    x.fillStyle=T.faint;
    x.fillText(metric.label,cx,y+h*0.3,width-32);
    x.font='700 33px '+UI;
    x.fillStyle=T.ink;
    x.fillText(metric.value,cx,y+h*0.7,width-32);
  });
  x.restore();
  return y+h;
}

function drawBlessingRibbon(y,h,isStory){
  x.save();
  x.shadowColor=T.cardShadow;
  x.shadowBlur=22;
  x.shadowOffsetY=8;
  rrect(PAD,y,INNER,h,22);
  const bg=x.createLinearGradient(PAD,y,PAD+INNER,y+h);
  bg.addColorStop(0,T.blessingStops[0]);
  bg.addColorStop(1,T.blessingStops[1]);
  x.fillStyle=bg;
  x.fill();
  x.restore();

  rrect(PAD,y,INNER,h,22);
  x.strokeStyle=T.blessingStroke;
  x.lineWidth=1.6;
  x.stroke();

  const cx=W/2;
  if(isStory){
    // Editorial quote + gold star hairline + JOIN US ON VIHAR HUB · SANGH
    const quoteText='\u201C'+D.labels.storyQuote+'\u201D';
    x.save();
    x.font='italic 600 28px '+DISPLAY;
    const qLines=wrapLines(quoteText,INNER-96,2);
    x.fillStyle=T.ink;
    x.textAlign='center';
    x.textBaseline='middle';
    if(qLines.length===1){
      x.fillText(qLines[0],cx,y+52);
    }else{
      x.fillText(qLines[0],cx,y+40);
      x.fillText(qLines[1],cx,y+74);
    }
    x.restore();

    const ruleY=y+106;
    x.save();
    x.strokeStyle=T.divider;x.lineWidth=1.3;
    x.beginPath();x.moveTo(PAD+96,ruleY);x.lineTo(cx-18,ruleY);x.stroke();
    x.beginPath();x.moveTo(cx+18,ruleY);x.lineTo(W-PAD-96,ruleY);x.stroke();
    drawStarIcon(cx,ruleY,14,D.theme==='royal'?'#FFB83E':'#FA520F');
    x.restore();

    const joinLabel=[D.labels.joinLine,D.sanghName].filter(Boolean).join(' · ').toUpperCase();
    x.save();
    x.font='700 16px '+UI;
    x.fillStyle=D.theme==='royal'?'#F9DA88':T.accent;
    x.textBaseline='middle';
    const maxJoinW=INNER-72;
    const joinFit=measureTracked(joinLabel,2.0)<=maxJoinW?joinLabel:truncateText(joinLabel,maxJoinW);
    drawTracked(joinFit,cx,y+138,measureTracked(joinFit,2.0)<=maxJoinW?2.0:0,'center');
    x.restore();
  }else{
    // 4:5 Personal Seva Blessing Ribbon
    const mainText=D.dates
      ?(D.labels.blessingLine+' · '+D.dates)
      :D.labels.blessingLine;
    x.save();
    x.font='italic 600 24px '+DISPLAY;
    const bLines=wrapLines(mainText,INNER-128,2);
    x.fillStyle=T.ink;
    x.textAlign='center';
    x.textBaseline='middle';
    if(bLines.length===1){
      x.fillText(bLines[0],cx,y+38);
      const subStr=[D.sanghName,D.startSlotLabel].filter(Boolean).join(' · ').toUpperCase()||D.labels.joinLine.toUpperCase();
      x.font='700 14px '+UI;
      x.fillStyle=D.theme==='royal'?'#F9DA88':T.accent;
      const subFit=truncateText(subStr,INNER-120);
      drawTracked(subFit,cx,y+76,measureTracked(subFit,2.0)<=INNER-120?2.0:0,'center');
    }else{
      x.fillText(bLines[0],cx,y+39);
      x.fillText(bLines[1],cx,y+73);
    }
    x.restore();

    // Flanking subtle 4-point gold stars
    drawStarIcon(PAD+36,y+h/2,16,D.theme==='royal'?'#FFB83E':'#FA520F');
    drawStarIcon(W-PAD-36,y+h/2,16,D.theme==='royal'?'#FFB83E':'#FA520F');
  }
}

function drawFooterAndStripe(footerLineY,isStory,logoImg){
  const footPad=D.theme==='royal'||D.theme==='ivory'?PAD+6:PAD;
  x.save();
  x.strokeStyle=T.divider;x.lineWidth=1.5;
  x.beginPath();x.moveTo(footPad,footerLineY);x.lineTo(W/2-18,footerLineY);x.stroke();
  x.beginPath();x.moveTo(W/2+18,footerLineY);x.lineTo(W-footPad,footerLineY);x.stroke();
  drawStarIcon(W/2,footerLineY,15,D.theme==='royal'?'#FFB83E':'#E5A124');
  x.restore();

  const footMidY=footerLineY+(isStory?62:48);
  const miniSize=isStory?38:34;
  drawLogoMedallion(footPad,footMidY-miniSize/2,miniSize,9,logoImg,false);

  const brandX=footPad+miniSize+14;
  x.save();
  x.textBaseline='middle';
  x.font='800 '+(isStory?23:22)+'px '+UI;
  x.fillStyle=T.ink;
  drawTracked('VIHAR HUB',brandX,footMidY+1,2.2,'left');
  const brandW=measureTracked('VIHAR HUB',2.2);
  const footNote=D.sanghName||D.labels.tagline;
  if(footNote){
    x.font='600 '+(isStory?20:19)+'px '+UI;
    x.fillStyle=T.faint;
    const avail=Math.max(120,W-footPad-brandX-brandW-220);
    x.fillText('·  '+truncateText(footNote,avail),brandX+brandW+14,footMidY+1);
  }
  x.font='italic 700 '+(isStory?27:25)+'px '+DISPLAY;
  x.fillStyle=D.theme==='royal'?'#FFB83E':'#CC3A05';
  x.textAlign='right';
  x.fillText(D.labels.jai,W-footPad,footMidY+1);
  x.restore();

  // Full-bleed edge-to-edge saffron-gold-vermilion bottom stripe
  const stripeH=isStory?20:16,stripeY=H-stripeH;
  const sg=x.createLinearGradient(0,0,W,0);
  sg.addColorStop(0,'#8C1D04');
  sg.addColorStop(0.20,'#CC3A05');
  sg.addColorStop(0.46,'#FA520F');
  sg.addColorStop(0.70,'#FF8105');
  sg.addColorStop(0.88,'#FFB83E');
  sg.addColorStop(1,'#FFD900');
  x.fillStyle=sg;
  x.fillRect(0,stripeY,W,stripeH);
}

function drawThemeFrame(isStory){
  if(D.theme!=='royal'&&D.theme!=='ivory')return;
  const stripeH=isStory?20:16;
  const m1=20,m2=28;
  rrect(m1,m1,W-m1*2,H-m1*2-stripeH,18);
  x.strokeStyle=T.frameOuter;x.lineWidth=1.8;x.stroke();
  rrect(m2,m2,W-m2*2,H-m2*2-stripeH,12);
  x.strokeStyle=T.frameInner;x.lineWidth=1;x.stroke();
  const flColor=D.theme==='royal'?'#E4C178':'#D99416';
  const flAlpha=D.theme==='royal'?0.65:0.55;
  drawCornerFiligree(26,26,34,1,1,flColor,flAlpha);
  drawCornerFiligree(W-26,26,34,-1,1,flColor,flAlpha);
  drawCornerFiligree(26,H-stripeH-26,34,1,-1,flColor,flAlpha);
  drawCornerFiligree(W-26,H-stripeH-26,34,-1,-1,flColor,flAlpha);
}

function drawHeroShell(px,py,pw,ph,pr,photoImg){
  x.save();
  x.shadowColor=T.dark?'rgba(0,0,0,0.54)':'rgba(94,40,8,0.22)';
  x.shadowBlur=34;x.shadowOffsetY=14;
  rrect(px,py,pw,ph,pr);
  x.fillStyle=photoImg?'#1F1610':T.heroStops[0];
  x.fill();
  x.restore();

  x.save();
  rrect(px,py,pw,ph,pr);
  x.clip();
  if(photoImg){
    drawImageCover(photoImg,px,py,pw,ph,0.36);
  }else{
    const hg=x.createLinearGradient(px,py,px+pw,py+ph);
    hg.addColorStop(0,T.heroStops[0]);
    hg.addColorStop(0.40,T.heroStops[1]);
    hg.addColorStop(0.76,T.heroStops[2]);
    hg.addColorStop(1,T.heroStops[3]);
    x.fillStyle=hg;
    x.fillRect(px,py,pw,ph);
    drawHorizonArtwork(px,py,pw,ph);
  }
  return ()=>{
    x.restore();
    rrect(px,py,pw,ph,pr);
    x.strokeStyle=T.dark?'rgba(228,193,120,0.48)':'#E4C178';
    x.lineWidth=2;x.stroke();
  };
}

function render(photoImg,avatarImg,logoImg){
  const isStory=D.format==='story';
  const isUser=D.mode==='user';
  H=isStory?STORY_H:FEED_H;
  if(c.width!==W)c.width=W;
  if(c.height!==H)c.height=H;

  x.setTransform(1,0,0,1,0,0);
  x.clearRect(0,0,W,H);
  x.save();
  x.globalAlpha=1;
  x.shadowColor='transparent';
  x.shadowBlur=0;
  x.shadowOffsetX=0;
  x.shadowOffsetY=0;
  x.textAlign='left';
  x.textBaseline='alphabetic';
  x.setLineDash([]);

  const hasPhoto=!!photoImg;
  const hasSadhu=!!(D.sadhuName||D.sadhuCount>0);
  const hasSadhvi=!!(D.sadhviName||D.sadhviCount>0);
  const hasSaintStrip=hasSadhu||hasSadhvi;

  // 1. Warm Parchment / Royal Obsidian Background
  const bg=x.createLinearGradient(0,0,0,H);
  bg.addColorStop(0,T.bgStops[0]);
  bg.addColorStop(0.54,T.bgStops[1]);
  bg.addColorStop(1,T.bgStops[2]);
  x.fillStyle=bg;
  x.fillRect(0,0,W,H);

  if(!T.dark){
    const amb=x.createRadialGradient(W*0.18,H*0.64,20,W*0.18,H*0.64,620);
    amb.addColorStop(0,'rgba(255,184,62,0.16)');
    amb.addColorStop(1,'rgba(255,184,62,0)');
    x.fillStyle=amb;x.fillRect(0,0,W,H);
  }

  // 2. Top Brand Header (Real Vihar Hub Logo + Jai Jinendra Pill)
  const framed=D.theme==='royal'||D.theme==='ivory';
  const headerY=isStory?(isUser?94:90):(framed?68:62);
  drawBrandTopBar(headerY,isStory,isUser,logoImg);

  const footerLineY=H-(isStory?148:116);

  if(isUser){
    // =========================================================================
    // USER MODE — PERSONAL SEVAK CARD (ZERO ATTENDANCE SECTIONS!)
    // =========================================================================
    const gap=isStory?20:16;
    const blessH=isStory?168:110;
    const routeH=isStory?132:112;
    let saintBlockH=0;
    if(hasSadhu&&hasSadhvi){
      saintBlockH=isStory?(102+14+102):98;
    }else if(hasSaintStrip){
      saintBlockH=isStory?108:86;
    }
    const statsH=Number.isInteger(D.previousCount)?(isStory?124:100):0;
    const belowTotal=(statsH?statsH+gap:0)+(saintBlockH>0?saintBlockH+gap:0)+routeH+gap+blessH+(isStory?24:18);

    const px=PAD,py=isStory?150:(framed?114:108),pw=INNER,pr=isStory?30:26;
    const ph=Math.max(460,footerLineY-belowTotal-py-(isStory?22:18));
    const endHero=drawHeroShell(px,py,pw,ph,pr,photoImg);

    const lightGraphic=!hasPhoto&&T.heroLight;
    const padIn=34;
    const heroInnerW=pw-padIn*2;

    if(hasPhoto){
      // Rich warm-dark TOP scrim over tree/sky area
      const topScrimH=Math.round(ph*(isStory?0.33:0.41));
      const topScrim=x.createLinearGradient(0,py,0,py+topScrimH);
      topScrim.addColorStop(0,'rgba(25,15,7,0.88)');
      topScrim.addColorStop(0.55,'rgba(25,15,7,0.54)');
      topScrim.addColorStop(1,'rgba(25,15,7,0)');
      x.fillStyle=topScrim;
      x.fillRect(px,py,pw,topScrimH);

      // Rich warm-dark BOTTOM scrim for badge + avatar + downloader spotlight
      const botScrimH=Math.round(ph*(isStory?0.38:0.46));
      const botStart=py+ph-botScrimH;
      const botScrim=x.createLinearGradient(0,botStart,0,py+ph);
      botScrim.addColorStop(0,'rgba(18,9,4,0)');
      botScrim.addColorStop(0.42,'rgba(18,9,4,0.56)');
      botScrim.addColorStop(0.78,'rgba(18,9,4,0.88)');
      botScrim.addColorStop(1,'rgba(18,9,4,0.95)');
      x.fillStyle=botScrim;
      x.fillRect(px,botStart,pw,botScrimH);
    }else if(!lightGraphic){
      const botSoft=x.createLinearGradient(0,py+ph*0.56,0,py+ph);
      botSoft.addColorStop(0,'rgba(20,8,2,0)');
      botSoft.addColorStop(1,'rgba(20,8,2,0.58)');
      x.fillStyle=botSoft;
      x.fillRect(px,py+ph*0.56,pw,ph*0.44);
    }

    // TOP OF HERO: Sangh Badge (top-left) & Date · Session Pill (top-right)
    const pillY=py+28;
    const dateSlotText=[D.dates,D.startSlotLabel].filter(Boolean).join(' · ');
    let datePillW=0;
    if(dateSlotText){
      datePillW=drawPillBadge(px+pw-padIn,pillY,dateSlotText,{
        bg:lightGraphic?'rgba(255,255,255,0.82)':'rgba(22,13,6,0.64)',
        stroke:lightGraphic?'rgba(204,58,5,0.28)':'rgba(255,242,216,0.36)',
        color:lightGraphic?'#3B2618':'#FFF9EE',
        font:'600 16px '+UI,
        tracking:0.4,
        padX:16,
        h:38,
        icon:'calendar',
        iconColor:lightGraphic?'#CC3A05':'#FFD478',
        maxW:D.sanghName?Math.round(heroInnerW*0.48):heroInnerW,
        align:'right',
      });
    }
    if(D.sanghName){
      const sanghMaxW=datePillW>0?Math.max(180,heroInnerW-datePillW-14):heroInnerW;
      drawPillBadge(px+padIn,pillY,D.sanghName,{
        bg:lightGraphic?'rgba(255,244,214,0.92)':'rgba(44,24,8,0.72)',
        stroke:lightGraphic?'rgba(217,148,22,0.56)':'rgba(255,204,98,0.58)',
        color:lightGraphic?'#8E2906':'#FFF4D6',
        font:'700 16px '+UI,
        tracking:0.4,
        padX:16,
        h:38,
        icon:'sangh',
        iconColor:lightGraphic?'#CC3A05':'#FFB83E',
        maxW:sanghMaxW,
        align:'left',
      });
    }

    // TOP OF HERO: Vihar Title prominently below top pills
    const titleTopY=py+(D.sanghName||dateSlotText?82:36);
    let titleSize=isStory?50:46;
    x.font='700 '+titleSize+'px '+DISPLAY;
    let tLines=wrapLines(D.title,heroInnerW,2);
    if(tLines.length===2&&D.title.length>36){
      titleSize=isStory?44:40;
      x.font='700 '+titleSize+'px '+DISPLAY;
      tLines=wrapLines(D.title,heroInnerW,2);
    }
    const titleLineH=Math.round(titleSize*1.16);
    x.save();
    x.font='700 '+titleSize+'px '+DISPLAY;
    x.fillStyle=lightGraphic?'#1F1A14':'#FFFFFF';
    x.textBaseline='top';
    if(!lightGraphic){
      x.shadowColor='rgba(0,0,0,0.48)';x.shadowBlur=14;x.shadowOffsetY=3;
    }
    tLines.forEach((ln,i)=>x.fillText(ln,px+padIn,titleTopY+i*titleLineH));
    x.restore();

    // BOTTOM OF HERO: Saffron Seva Completed Pill + Avatar & Downloader Name Spotlight
    const bottomPad=isStory?36:30;
    const hasDownloader=!!D.downloaderName;
    const avR=isStory?54:46;

    if(hasDownloader){
      const avCx=px+padIn+avR;
      const avCy=py+ph-bottomPad-avR;
      const pillBottomY=avCy-avR-20;

      // Warm saffron-orange gradient pill with 4-point star
      drawPillBadge(px+padIn,pillBottomY-40,D.labels.sevaCompleted.toUpperCase(),{
        bg:'#FA520F',
        bgGrad:['#FA520F','#FF9924'],
        stroke:'rgba(255,232,176,0.68)',
        color:'#FFFFFF',
        font:'700 '+(isStory?17:16)+'px '+UI,
        tracking:2.2,
        padX:20,
        h:40,
        star:true,
        starColor:'#FFF8D8',
        shadow:true,
      });

      // Circular Avatar (real avatarImg or warm saffron monogram/lotus)
      drawAvatarCircle(avCx,avCy,avR,avatarImg,D.downloaderName,'#FFB83E');

      // Large proud Downloader Name + Subtitle
      const nameX=avCx+avR+24;
      const nameMaxW=px+pw-padIn-nameX;
      let nameSize=isStory?56:50;
      x.font='700 '+nameSize+'px '+DISPLAY;
      while(nameSize>34&&x.measureText(D.downloaderName).width>nameMaxW){
        nameSize-=2;
        x.font='700 '+nameSize+'px '+DISPLAY;
      }
      const fitName=truncateText(D.downloaderName,nameMaxW);
      x.save();
      x.font='700 '+nameSize+'px '+DISPLAY;
      x.fillStyle=lightGraphic?'#1F1A14':'#FFFFFF';
      x.textBaseline='alphabetic';
      if(!lightGraphic){
        x.shadowColor='rgba(0,0,0,0.48)';x.shadowBlur=12;x.shadowOffsetY=3;
      }
      x.fillText(fitName,nameX,avCy+4);

      const subParts=[D.labels.sevakRole,D.downloaderCity].filter(Boolean);
      const subText=subParts.join(' · ');
      if(subText){
        x.shadowColor='transparent';x.shadowBlur=0;x.shadowOffsetY=0;
        x.font='600 '+(isStory?22:20)+'px '+UI;
        x.fillStyle=lightGraphic?'#8E2906':'#FFE4B0';
        x.fillText(truncateText(subText,nameMaxW),nameX,avCy+36);
      }
      x.restore();
    }else{
      // Graceful fallback when downloaderName is absent
      drawPillBadge(px+padIn,py+ph-bottomPad-44,D.labels.sevaCompleted.toUpperCase(),{
        bg:'#FA520F',
        bgGrad:['#FA520F','#FF9924'],
        stroke:'rgba(255,232,176,0.68)',
        color:'#FFFFFF',
        font:'700 17px '+UI,
        tracking:2.2,
        padX:20,
        h:42,
        star:true,
        starColor:'#FFF8D8',
        shadow:true,
      });
    }

    endHero();

    // Below Hero: Sadhu / Sadhvi Cards -> Route Card -> Personal Blessing Ribbon
    let cursorY=py+ph+(isStory?22:18);
    if(hasSaintStrip){
      cursorY=drawSaintSection(cursorY,isStory,true,hasSadhu,hasSadhvi)+gap;
    }
    cursorY=drawRouteCard(cursorY,routeH)+gap;
    if(statsH)cursorY=drawWalkingStats(cursorY,statsH)+gap;
    drawBlessingRibbon(cursorY,blessH,isStory);
  }else{
    // =========================================================================
    // ADMIN MODE — EXECUTIVE ATTENDANCE REPORT CARD
    // =========================================================================
    const gap=isStory?20:14;
    const px=PAD,py=isStory?144:(framed?112:106),pw=INNER,pr=isStory?28:24;
    const ph=isStory
      ?(hasSaintStrip?600:680)
      :(hasPhoto?(hasSaintStrip?362:402):(hasSaintStrip?342:382));

    const endHero=drawHeroShell(px,py,pw,ph,pr,photoImg);
    const lightGraphic=!hasPhoto&&T.heroLight;
    const padIn=32;
    const heroInnerW=pw-padIn*2;

    if(hasPhoto){
      // TOP SCRIM for Vihar Title + Date · Session · Sangh over upper trees/sky
      const topScrimH=Math.round(ph*(isStory?0.40:0.54));
      const topScrim=x.createLinearGradient(0,py,0,py+topScrimH);
      topScrim.addColorStop(0,'rgba(25,15,7,0.88)');
      topScrim.addColorStop(0.56,'rgba(25,15,7,0.52)');
      topScrim.addColorStop(1,'rgba(25,15,7,0)');
      x.fillStyle=topScrim;
      x.fillRect(px,py,pw,topScrimH);

      // BOTTOM SCRIM for Status Pill (left) + Admin · Name (right)
      const botScrimH=Math.round(ph*(isStory?0.26:0.36));
      const botStart=py+ph-botScrimH;
      const botScrim=x.createLinearGradient(0,botStart,0,py+ph);
      botScrim.addColorStop(0,'rgba(18,9,4,0)');
      botScrim.addColorStop(0.55,'rgba(18,9,4,0.62)');
      botScrim.addColorStop(1,'rgba(18,9,4,0.92)');
      x.fillStyle=botScrim;
      x.fillRect(px,botStart,pw,botScrimH);
    }else if(!lightGraphic){
      const botSoft=x.createLinearGradient(0,py+ph*0.64,0,py+ph);
      botSoft.addColorStop(0,'rgba(20,8,2,0)');
      botSoft.addColorStop(1,'rgba(20,8,2,0.50)');
      x.fillStyle=botSoft;
      x.fillRect(px,py+ph*0.64,pw,ph*0.36);
    }

    // TOP OF HERO: Vihar Title cleanly at TOP + Date · Session · Sangh beneath
    let titleSize=isStory?48:42;
    x.font='700 '+titleSize+'px '+DISPLAY;
    let tLines=wrapLines(D.title,heroInnerW,2);
    if(tLines.length===2&&D.title.length>38){
      titleSize=isStory?42:37;
      x.font='700 '+titleSize+'px '+DISPLAY;
      tLines=wrapLines(D.title,heroInnerW,2);
    }
    const titleTopY=py+26;
    const titleLineH=Math.round(titleSize*1.16);
    x.save();
    x.font='700 '+titleSize+'px '+DISPLAY;
    x.fillStyle=lightGraphic?'#1F1A14':'#FFFFFF';
    x.textBaseline='top';
    if(!lightGraphic){
      x.shadowColor='rgba(0,0,0,0.48)';x.shadowBlur=12;x.shadowOffsetY=2;
    }
    tLines.forEach((ln,i)=>x.fillText(ln,px+padIn,titleTopY+i*titleLineH));
    x.restore();

    const metaY=titleTopY+tLines.length*titleLineH+18;
    drawMetaStrip(
      px+padIn,
      metaY,
      heroInnerW,
      lightGraphic?'#6B2B08':'rgba(255,244,224,0.95)',
      lightGraphic?'#CC3A05':'#FFD478',
      isStory?22:20,
    );

    // BOTTOM OF HERO: Status Badge (left) + Admin · <downloaderName> (right)
    const botPillH=38;
    const botPillY=py+ph-24-botPillH;
    const statusLabel=(D.labels.statusBadge||'COMPLETED').toUpperCase();
    const statusW=drawPillBadge(px+padIn,botPillY,statusLabel,{
      bg:'#FA520F',
      bgGrad:D.status==='completed'?['#FA520F','#FF9624']:null,
      stroke:'rgba(255,228,166,0.62)',
      color:'#FFFFFF',
      font:'700 16px '+UI,
      tracking:2.0,
      padX:18,
      h:botPillH,
      check:D.status==='completed',
      star:D.status==='planned',
      dotColor:D.status==='active'?'#FFD900':null,
      shadow:true,
    });

    if(D.downloaderName){
      const adminMaxW=Math.max(180,heroInnerW-statusW-16);
      const adminLabel=D.labels.adminRole+' · '+D.downloaderName;
      drawPillBadge(px+pw-padIn,botPillY,adminLabel,{
        bg:lightGraphic?'rgba(255,255,255,0.86)':'rgba(22,13,6,0.70)',
        stroke:lightGraphic?'rgba(204,58,5,0.32)':'rgba(255,208,108,0.52)',
        color:lightGraphic?'#2C1C12':'#FFF6E2',
        font:'600 16px '+UI,
        tracking:0.3,
        padX:16,
        h:botPillH,
        star:true,
        starColor:lightGraphic?'#CC3A05':'#FFB83E',
        maxW:adminMaxW,
        align:'right',
      });
    }

    endHero();

    let cursorY=py+ph+(isStory?22:16);

    // Sadhu Ji & Sadhvi Ji Honor Card(s)
    if(hasSaintStrip){
      cursorY=drawSaintSection(cursorY,isStory,false,hasSadhu,hasSadhvi)+gap;
    }

    // Route Journey Card
    const routeH=isStory?118:96;
    cursorY=drawRouteCard(cursorY,routeH)+gap;

    // 3-Column Attendance KPI Cards
    const statH=isStory?148:122;
    const statGap=18;
    const statW=(INNER-statGap*2)/3;
    const allPresent=D.registered>0&&D.absent===0&&D.present>0;
    const statItems=[
      {
        value:D.registered,
        label:D.labels.registered,
        color:T.ink,
        accent:T.regAccent,
        tint:T.regBg,
        cardTint:T.cardBg,
        border:T.cardStroke,
        icon:'users',
      },
      {
        value:D.present,
        label:D.labels.present,
        color:T.green,
        accent:T.green,
        tint:T.greenBg,
        cardTint:D.theme==='royal'?'rgba(74,222,128,0.06)':'#F6FCF8',
        border:T.greenBorder,
        icon:'check',
      },
      {
        value:D.absent,
        label:D.labels.absent,
        color:allPresent?T.goldDeep:T.red,
        accent:allPresent?T.gold:T.red,
        tint:allPresent?T.goldSoft:T.redBg,
        cardTint:allPresent?(D.theme==='royal'?'rgba(255,184,62,0.06)':'#FFFDF4'):T.cardBg,
        border:allPresent?(D.theme==='royal'?'rgba(228,193,120,0.42)':'#E4C178'):T.redBorder,
        icon:allPresent?'star':'minus',
      },
    ];

    statItems.forEach((st,i)=>{
      const bx=PAD+i*(statW+statGap);
      drawCard(bx,cursorY,statW,statH,22,st.cardTint,st.border,1.5,true);

      rrect(bx+22,cursorY+12,50,5,2.5);
      x.fillStyle=st.accent;x.fill();

      const icx=bx+statW-38,icy=cursorY+(isStory?44:38);
      x.beginPath();x.arc(icx,icy,isStory?22:20,0,Math.PI*2);
      x.fillStyle=st.tint;x.fill();
      if(st.icon==='users')drawUsersIcon(icx,icy,20,st.accent);
      else if(st.icon==='check')drawCheckCircleIcon(icx,icy,20,st.accent);
      else if(st.icon==='star')drawStarIcon(icx,icy,19,st.accent);
      else drawMinusCircleIcon(icx,icy,20,st.accent);

      x.save();
      x.textBaseline='alphabetic';
      x.textAlign='left';
      x.fillStyle=st.color;
      x.font='700 '+(isStory?64:54)+'px '+DISPLAY;
      x.fillText(String(st.value),bx+22,cursorY+(isStory?96:78));

      x.fillStyle=T.muted;
      x.font='700 '+(isStory?18:16)+'px '+UI;
      drawTracked(st.label.toUpperCase(),bx+22,cursorY+(isStory?128:106),1.8,'left');
      x.restore();
    });

    cursorY+=statH+gap;

    // Slim Attendance Progress Bar
    const denom=Math.max(D.registered,D.present,1);
    const ratio=D.registered>0||D.present>0?Math.min(1,D.present/denom):0;
    const pct=Math.round(ratio*100);
    x.save();
    x.textBaseline='alphabetic';
    x.font='700 '+(isStory?17:15)+'px '+UI;
    x.fillStyle=T.faint;
    drawTracked(D.labels.attendanceRate.toUpperCase(),PAD+4,cursorY+16,1.8,'left');

    const summaryRight=D.registered>0||D.present>0
      ?pct+'% · '+D.present+' / '+Math.max(D.registered,D.present)+' '+D.labels.people
      :'0 '+D.labels.people;
    x.font='700 '+(isStory?19:17)+'px '+UI;
    x.fillStyle=allPresent?T.green:T.ink;
    x.textAlign='right';
    x.fillText(summaryRight,W-PAD-4,cursorY+16);
    x.restore();

    const barY=cursorY+(isStory?28:24),barH=10;
    rrect(PAD,barY,INNER,barH,5);
    x.fillStyle=T.trackBg;x.fill();
    if(ratio>0){
      const fillW=Math.max(16,INNER*ratio);
      const pg=x.createLinearGradient(PAD,barY,PAD+fillW,barY);
      if(D.theme==='royal'){
        pg.addColorStop(0,'#2EB872');pg.addColorStop(1,'#FFB83E');
      }else{
        pg.addColorStop(0,'#216344');pg.addColorStop(0.74,'#2F8A5E');pg.addColorStop(1,'#FFB83E');
      }
      rrect(PAD,barY,fillW,barH,5);
      x.fillStyle=pg;x.fill();
    }

    cursorY=barY+barH+(isStory?20:16);

    // Sevak Attendance Roll Panel (strictly bounded above footer!)
    const rollBottom=footerLineY-(isStory?24:18);
    const rollH=Math.max(160,rollBottom-cursorY);
    drawCard(PAD,cursorY,INNER,rollH,24,T.rollBg,T.rollStroke,1.5,true);

    const rollPadX=26,rollPadY=20;
    const rollInnerW=INNER-rollPadX*2;
    let ry=cursorY+rollPadY;

    function drawSectionHeader(pyH,title,count,dotColor,badgeBg,badgeFg){
      x.save();
      x.beginPath();x.arc(PAD+rollPadX+7,pyH+12,6,0,Math.PI*2);
      x.fillStyle=dotColor;x.fill();
      x.textBaseline='middle';
      x.font='700 18px '+UI;
      x.fillStyle=T.ink;
      drawTracked(title.toUpperCase(),PAD+rollPadX+24,pyH+13,1.8,'left');
      const titleW=measureTracked(title.toUpperCase(),1.8);
      const cntStr=String(count);
      x.font='700 15px '+UI;
      const cw=Math.max(30,x.measureText(cntStr).width+18);
      const bx=PAD+rollPadX+24+titleW+12;
      rrect(bx,pyH,cw,26,13);
      x.fillStyle=badgeBg;x.fill();
      x.fillStyle=badgeFg;x.textAlign='center';
      x.fillText(cntStr,bx+cw/2,pyH+14);
      x.restore();
      return pyH+36;
    }

    function layoutChipRows(names,maxRows,cfg){
      if(!names.length||maxRows<=0)return {rows:[],overflow:0};
      x.font=cfg.font;
      const rows=[[]];
      let rowW=0,placed=0;
      for(let i=0;i<names.length;i++){
        const label=truncateText(names[i],cfg.maxChipTextW);
        const cw=cfg.padL+x.measureText(label).width+cfg.padR;
        const needed=rowW===0?cw:rowW+cfg.gapX+cw;
        if(needed<=rollInnerW){
          rows[rows.length-1].push({label,name:names[i],w:cw,isMore:false});
          rowW=needed;
          placed++;
        }else if(rows.length<maxRows){
          rows.push([{label,name:names[i],w:cw,isMore:false}]);
          rowW=cw;
          placed++;
        }else{
          break;
        }
      }
      let overflow=names.length-placed;
      if(overflow>0){
        const lastRow=rows[rows.length-1];
        while(lastRow.length>0){
          const moreLabel='+'+overflow+' '+D.labels.moreWord;
          const moreW=28+x.measureText(moreLabel).width;
          const used=lastRow.reduce((s,ch)=>s+ch.w,0)+Math.max(0,lastRow.length-1)*cfg.gapX;
          if(used+(lastRow.length?cfg.gapX:0)+moreW<=rollInnerW){
            lastRow.push({label:moreLabel,w:moreW,isMore:true});
            break;
          }
          lastRow.pop();
          overflow++;
        }
        if(lastRow.length===0){
          const moreLabel='+'+overflow+' '+D.labels.moreWord;
          const moreW=28+x.measureText(moreLabel).width;
          lastRow.push({label:moreLabel,w:moreW,isMore:true});
        }
      }
      return {rows,overflow};
    }

    function drawChipRows(startY,rows,cfg){
      let cy=startY;
      for(const row of rows){
        let cx=PAD+rollPadX;
        for(const chip of row){
          rrect(cx,cy,chip.w,cfg.h,cfg.h/2);
          x.fillStyle=chip.isMore?cfg.moreBg:cfg.bg;
          x.fill();
          x.strokeStyle=chip.isMore?cfg.moreBorder:cfg.border;
          x.lineWidth=1.3;x.stroke();

          const midY=cy+cfg.h/2;
          if(chip.isMore){
            x.save();
            x.font=cfg.moreFont;
            x.fillStyle=cfg.moreText;
            x.textBaseline='middle';
            x.textAlign='center';
            x.fillText(chip.label,cx+chip.w/2,midY+1);
            x.restore();
          }else{
            if(cfg.avatar){
              const avR=14,avx=cx+21;
              x.beginPath();x.arc(avx,midY,avR,0,Math.PI*2);
              x.fillStyle=cfg.avatarBg;x.fill();
              const init=latinInitials(chip.name);
              if(init){
                x.save();
                x.font='700 13px '+UI;
                x.fillStyle=cfg.avatarText;
                x.textBaseline='middle';x.textAlign='center';
                x.fillText(init,avx,midY+1);
                x.restore();
              }else{
                drawCheckSmall(avx,midY,9,cfg.avatarText);
              }
            }else{
              x.beginPath();x.arc(cx+16,midY,4.5,0,Math.PI*2);
              x.fillStyle=cfg.dotColor;x.fill();
            }
            x.save();
            x.font=cfg.font;
            x.fillStyle=cfg.text;
            x.textBaseline='middle';
            x.textAlign='left';
            x.fillText(chip.label,cx+cfg.padL,midY+1);
            x.restore();
          }
          cx+=chip.w+cfg.gapX;
        }
        cy+=cfg.h+cfg.gapY;
      }
      return cy;
    }

    const usableRollH=rollBottom-rollPadY-ry;
    const hasAbsent=D.absentNames.length>0;
    const celebrateFull=D.absentNames.length===0&&D.presentNames.length>0&&D.absent===0;
    const roomy=isStory||(D.presentNames.length>0&&D.presentNames.length<=12&&!hasSaintStrip);

    const presentCfg={
      h:roomy?45:41,gapX:roomy?12:10,gapY:roomy?12:10,padL:roomy?45:42,padR:roomy?20:18,maxChipTextW:250,avatar:true,
      font:roomy?'600 20px '+UI:'600 19px '+UI,
      moreFont:'700 17px '+UI,
      bg:T.greenBg,
      border:T.greenBorder,
      text:T.ink,
      avatarBg:D.theme==='royal'?'rgba(74,222,128,0.22)':T.green,
      avatarText:D.theme==='royal'?'#86EFAC':'#FFFFFF',
      moreBg:T.goldSoft,
      moreBorder:T.goldBorder,
      moreText:D.theme==='royal'?'#F9DA88':T.accent,
    };
    const absentCfg={
      h:roomy?39:35,gapX:10,gapY:8,padL:28,padR:16,maxChipTextW:220,avatar:false,
      font:roomy?'500 18px '+UI:'500 17px '+UI,
      moreFont:'700 16px '+UI,
      bg:T.redBg,
      border:T.redBorder,
      text:T.muted,
      dotColor:T.red,
      moreBg:T.redBg,
      moreBorder:T.redBorder,
      moreText:T.red,
    };

    let absentReserve=0,maxAbsentRows=0;
    if(hasAbsent){
      const probe=layoutChipRows(D.absentNames,2,absentCfg);
      maxAbsentRows=probe.rows.length>1?2:1;
      const twoRowCost=18+36+2*absentCfg.h+absentCfg.gapY;
      const oneRowCost=18+36+absentCfg.h;
      if(maxAbsentRows===2&&usableRollH-twoRowCost>=36+2*presentCfg.h+presentCfg.gapY){
        absentReserve=twoRowCost;
      }else{
        maxAbsentRows=1;
        absentReserve=oneRowCost;
      }
    }else if(celebrateFull){
      absentReserve=62;
    }

    const presentAvailH=Math.max(48,usableRollH-absentReserve-36);
    const maxPresentRows=Math.max(1,Math.floor((presentAvailH+presentCfg.gapY)/(presentCfg.h+presentCfg.gapY)));

    ry=drawSectionHeader(ry,D.labels.presentHeading,D.present,T.green,T.greenBg,T.green);
    if(D.presentNames.length>0){
      const laid=layoutChipRows(D.presentNames,maxPresentRows,presentCfg);
      ry=drawChipRows(ry,laid.rows,presentCfg);
    }else if(!hasAbsent){
      const emptyCy=ry+(rollBottom-rollPadY-ry)/2-14;
      x.beginPath();x.arc(W/2,emptyCy,32,0,Math.PI*2);
      x.fillStyle=T.goldSoft;x.fill();
      drawLotus(W/2,emptyCy,34,T.accent,1.7);
      x.save();
      x.font='500 22px '+UI;x.fillStyle=T.faint;x.textBaseline='top';x.textAlign='center';
      x.fillText(D.labels.nonePresent,W/2,emptyCy+46);
      x.restore();
      ry=rollBottom-rollPadY;
    }else{
      x.save();
      x.font='500 21px '+UI;x.fillStyle=T.faint;x.textBaseline='top';
      x.fillText(D.labels.nonePresent,PAD+rollPadX,ry+6);
      x.restore();
      ry+=44;
    }

    if(hasAbsent){
      const divY=Math.min(rollBottom-rollPadY-absentReserve+8,ry+6);
      x.save();
      x.strokeStyle=T.divider;x.lineWidth=1.2;
      x.beginPath();x.moveTo(PAD+rollPadX,divY);x.lineTo(W-PAD-rollPadX,divY);x.stroke();
      x.restore();
      let ay=divY+12;
      ay=drawSectionHeader(ay,D.labels.absentHeading,D.absent,T.red,T.redBg,T.red);
      const laidA=layoutChipRows(D.absentNames,maxAbsentRows,absentCfg);
      drawChipRows(ay,laidA.rows,absentCfg);
    }else if(celebrateFull){
      const banY=Math.min(rollBottom-rollPadY-48,ry+14);
      rrect(PAD+rollPadX,banY,rollInnerW,48,14);
      x.fillStyle=T.greenBg;x.fill();
      x.strokeStyle=T.greenBorder;x.lineWidth=1.3;x.stroke();
      drawStarIcon(PAD+rollPadX+24,banY+24,16,T.green);
      x.save();
      x.font='700 19px '+UI;x.fillStyle=T.green;x.textBaseline='middle';
      x.fillText(truncateText(D.labels.fullAttendance,rollInnerW-58),PAD+rollPadX+44,banY+25);
      x.restore();
    }
  }

  // Ornamental Royal / Ivory Double Frame
  drawThemeFrame(isStory);

  // Editorial Footer & Full-Bleed Sunset Stripe
  drawFooterAndStripe(footerLineY,isStory,logoImg);
  x.restore();

  const hasAvatarKey=D.avatarDataUrl?'1':'0';
  const cacheKey=D.theme+':'+(D.showPhoto?'1':'0')+':'+D.format+':'+D.mode+':'+hasAvatarKey;
  try{
    const useJpeg=hasPhoto||!!avatarImg;
    const mime=useJpeg?'image/jpeg':'image/png';
    const dataUrl=useJpeg?c.toDataURL('image/jpeg',0.95):c.toDataURL('image/png');
    send({type:'image',mime,id:D.renderId,cacheKey,data:dataUrl});
  }catch(e){
    send({type:'error',id:D.renderId,cacheKey});
  }
}

function send(payload){
  try{
    const out=D.sessionId?Object.assign({},payload,{session:D.sessionId}):payload;
    window.ReactNativeWebView.postMessage(JSON.stringify(out));
  }catch(e){}
}

function createImageLoader(src){
  let cached=null;
  let state=src?'idle':'none';
  let waiters=[];
  return function ensure(cb){
    if(!src||state==='error'||state==='none'){cb(null);return;}
    if(state==='loaded'){cb(cached);return;}
    waiters.push(cb);
    if(state==='loading')return;
    state='loading';
    const img=new Image();
    img.onload=()=>{
      cached=img;state='loaded';
      const list=waiters;waiters=[];
      for(let i=0;i<list.length;i++)list[i](img);
    };
    img.onerror=()=>{
      cached=null;state='error';
      const list=waiters;waiters=[];
      for(let i=0;i<list.length;i++)list[i](null);
    };
    img.src=src;
  };
}

const ensurePhotoLoaded=createImageLoader(D.photoDataUrl);
const ensureAvatarLoaded=createImageLoader(D.avatarDataUrl);
const ensureLogoLoaded=createImageLoader(D.logoDataUrl);

let activeRid='';
window.__renderPoster=function(theme,showPhoto,formatOrRid,modeArg,ridArg){
  let nextFormat=D.format;
  let nextMode=D.mode;
  let nextRid='';
  if(arguments.length<=3){
    nextRid=String(formatOrRid??'');
  }else{
    nextFormat=formatOrRid==='story'?'story':'feed';
    nextMode=modeArg==='user'?'user':'admin';
    nextRid=String(ridArg??'');
  }
  const nextTheme=PALETTES[theme]?theme:'sunrise';
  activeRid=nextRid;
  D.theme=nextTheme;
  D.showPhoto=!!showPhoto;
  D.format=nextFormat;
  D.mode=nextMode;
  D.renderId=nextRid;
  T=PALETTES[D.theme]||PALETTES.sunrise;

  let photoRes=null,avatarRes=null,logoRes=null;
  let remaining=3;
  const finish=()=>{
    remaining-=1;
    if(remaining>0||activeRid!==nextRid)return;
    render(photoRes,avatarRes,logoRes);
  };

  if(D.showPhoto&&D.photoDataUrl){
    ensurePhotoLoaded(img=>{photoRes=img;finish();});
  }else{
    finish();
  }
  if(D.avatarDataUrl){
    ensureAvatarLoaded(img=>{avatarRes=img;finish();});
  }else{
    finish();
  }
  if(D.logoDataUrl){
    ensureLogoLoaded(img=>{logoRes=img;finish();});
  }else{
    finish();
  }
};

if(D.photoDataUrl)ensurePhotoLoaded(()=>{});
if(D.avatarDataUrl)ensureAvatarLoaded(()=>{});
if(D.logoDataUrl)ensureLogoLoaded(()=>{});
send({type:'ready'});
if(${autoRender ? 'true' : 'false'}){
  window.__renderPoster(D.theme,D.showPhoto,D.format,D.mode,D.renderId);
}
</script>`;
}

export const PosterSheet = React.memo(function PosterSheet({
  visible,
  poster,
  photoSource,
  avatarSource,
  mode,
  allowModeSwitch = false,
  onClose,
}) {
  const { t, language } = useI18n();
  const reduced = useReducedMotion();
  const { width: screenW, height: screenH, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const stackThemes = screenW / fontScale < 330;

  const defaultMode = VALID_MODES.includes(mode)
    ? mode
    : VALID_MODES.includes(poster?.mode)
      ? poster.mode
      : 'admin';

  const [theme, setTheme] = useState('sunrise');
  const [format, setFormat] = useState('feed');
  const [cardMode, setCardMode] = useState(defaultMode);
  const [includePhoto, setIncludePhoto] = useState(true);
  const [photoDataUrl, setPhotoDataUrl] = useState(null);
  const [photoSettled, setPhotoSettled] = useState(true);
  const [avatarDataUrl, setAvatarDataUrl] = useState(null);
  const [avatarSettled, setAvatarSettled] = useState(true);
  const [logoDataUrl, setLogoDataUrl] = useState(() => cachedLogoDataUrl || '');
  const [logoSettled, setLogoSettled] = useState(() => !!cachedLogoDataUrl);
  const [rendered, setRendered] = useState(null); // { data, mime }
  const [rendering, setRendering] = useState(false);
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);

  // Regular users NEVER switch into admin mode; admins can switch only when allowModeSwitch is true.
  const activeMode = allowModeSwitch ? cardMode : defaultMode;

  const webViewRef = useRef(null);
  const renderCacheRef = useRef(new Map());
  const renderSeqRef = useRef(0);
  const sessionSeqRef = useRef(0);
  const activeSessionRef = useRef('');
  const activeRenderIdRef = useRef('');
  const webViewReadyRef = useRef(false);
  const pendingRenderRef = useRef(null);

  const sheetOffset = useSharedValue(36);
  useEffect(() => {
    if (visible) {
      if (reduced) {
        sheetOffset.value = 0;
      } else {
        sheetOffset.value = 36;
        sheetOffset.value = withTiming(0, {
          duration: 220,
          easing: Easing.out(Easing.cubic),
        });
      }
    } else {
      sheetOffset.value = reduced ? 0 : 36;
    }
  }, [visible, reduced, sheetOffset]);

  const sheetAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: sheetOffset.value }],
  }));

  const photoUri = photoSource?.uri || '';
  const photoAuth = photoSource?.headers?.Authorization || '';
  const hasGroupPhoto = !!photoUri;

  const avatarUri = avatarSource?.uri || '';
  const avatarAuth = avatarSource?.headers?.Authorization || '';
  const inlineAvatarDataUrl = safeDataUrl(poster?.avatarDataUrl);

  // Load real bundled Vihar Hub logo once and cache at module level.
  useEffect(() => {
    if (!visible) return;
    if (cachedLogoDataUrl) {
      setLogoDataUrl(cachedLogoDataUrl);
      setLogoSettled(true);
      return;
    }
    let alive = true;
    setLogoSettled(false);
    loadBrandLogoDataUrl()
      .then(url => {
        if (alive) setLogoDataUrl(url || '');
      })
      .catch(() => {
        if (alive) setLogoDataUrl('');
      })
      .finally(() => {
        if (alive) setLogoSettled(true);
      });
    return () => { alive = false; };
  }, [visible]);

  // Reset modal session state & preload authenticated group photo when opened.
  useEffect(() => {
    if (!visible) {
      renderCacheRef.current.clear();
      webViewReadyRef.current = false;
      pendingRenderRef.current = null;
      activeRenderIdRef.current = '';
      activeSessionRef.current = '';
      setRendered(null);
      setStatus(null);
      setBusy(false);
      setRendering(false);
      setPhotoDataUrl(null);
      setPhotoSettled(true);
      return;
    }
    setCardMode(defaultMode);
    setIncludePhoto(true);
    if (!photoUri) {
      setPhotoDataUrl(null);
      setPhotoSettled(true);
      return;
    }
    if (photoUri.startsWith('data:image/')) {
      setPhotoDataUrl(photoUri);
      setPhotoSettled(true);
      return;
    }
    const controller = new AbortController();
    setPhotoSettled(false);
    setPhotoDataUrl(null);
    (async () => {
      try {
        const dataUrl = await fetchAuthedDataUrl(
          {
            uri: photoUri,
            headers: photoAuth ? { Authorization: photoAuth } : {},
          },
          controller.signal,
        );
        if (!controller.signal.aborted) setPhotoDataUrl(dataUrl);
      } catch {
        if (!controller.signal.aborted) setPhotoDataUrl(null);
      } finally {
        if (!controller.signal.aborted) setPhotoSettled(true);
      }
    })();
    return () => { controller.abort(); };
  }, [visible, photoUri, photoAuth, defaultMode]);

  // Preload optional authenticated avatar image just like group photo.
  useEffect(() => {
    if (!visible) {
      setAvatarDataUrl(null);
      setAvatarSettled(true);
      return;
    }
    if (inlineAvatarDataUrl) {
      setAvatarDataUrl(inlineAvatarDataUrl);
      setAvatarSettled(true);
      return;
    }
    if (!avatarUri) {
      setAvatarDataUrl(null);
      setAvatarSettled(true);
      return;
    }
    if (avatarUri.startsWith('data:image/')) {
      setAvatarDataUrl(avatarUri);
      setAvatarSettled(true);
      return;
    }
    const controller = new AbortController();
    setAvatarSettled(false);
    setAvatarDataUrl(null);
    (async () => {
      try {
        const dataUrl = await fetchAuthedDataUrl(
          {
            uri: avatarUri,
            headers: avatarAuth ? { Authorization: avatarAuth } : {},
          },
          controller.signal,
        );
        if (!controller.signal.aborted) setAvatarDataUrl(dataUrl);
      } catch {
        if (!controller.signal.aborted) setAvatarDataUrl(null);
      } finally {
        if (!controller.signal.aborted) setAvatarSettled(true);
      }
    })();
    return () => { controller.abort(); };
  }, [visible, avatarUri, avatarAuth, inlineAvatarDataUrl]);

  const [walkDate, setWalkDate] = useState(null);
  useEffect(() => { if (!visible) setWalkDate(null); }, [visible]);
  const walkingDays = poster?.walkingDays || [];
  const walkingDay = walkingDays.find(day => day.date === walkDate) || walkingDays[0];
  const posterKey = visible && poster ? JSON.stringify({
    ...poster,
    walkingDays: undefined,
    walkDate: walkingDay?.label,
    walkKm: walkingDay?.km,
  }) : '';
  const effectiveAvatarDataUrl = avatarDataUrl || inlineAvatarDataUrl || '';

  // Build base HTML ONCE per open poster + preloaded images (never rebuilt on
  // theme, format, mode, or includePhoto toggle). The WebView stays mounted and
  // redraws in-place via window.__renderPoster(...) using decoded Image objects.
  const baseSpec = useMemo(() => {
    if (!visible || !posterKey || !photoSettled || !avatarSettled || !logoSettled) return null;
    sessionSeqRef.current += 1;
    const sessionId = String(sessionSeqRef.current);
    return {
      sessionId,
      html: posterHtml(JSON.parse(posterKey), {
        theme: 'sunrise',
        format: 'feed',
        mode: defaultMode,
        showPhoto: !!photoDataUrl,
        photoDataUrl: photoDataUrl || '',
        avatarDataUrl: effectiveAvatarDataUrl,
        logoDataUrl: logoDataUrl || '',
        sessionId,
        autoRender: false,
      }),
    };
  }, [visible, posterKey, photoSettled, avatarSettled, logoSettled, photoDataUrl, effectiveAvatarDataUrl, logoDataUrl, defaultMode]);

  const webViewSource = useMemo(
    () => (baseSpec?.html ? { html: baseSpec.html } : null),
    [baseSpec],
  );

  const injectPosterRender = useCallback((nextTheme, nextShowPhoto, nextFormat, nextMode, rid) => {
    const safeTheme = VALID_THEMES.includes(nextTheme) ? nextTheme : 'sunrise';
    const safeFormat = VALID_FORMATS.includes(nextFormat) ? nextFormat : 'feed';
    const safeMode = VALID_MODES.includes(nextMode) ? nextMode : 'admin';
    const script =
      `if(window.__renderPoster){window.__renderPoster(${JSON.stringify(safeTheme)},${nextShowPhoto ? 'true' : 'false'},${JSON.stringify(safeFormat)},${JSON.stringify(safeMode)},${JSON.stringify(rid)});}true;`;
    webViewRef.current?.injectJavaScript(script);
  }, []);

  // Reset per-poster render cache and WebView readiness whenever the base
  // poster identity or preloaded media payload changes.
  useEffect(() => {
    renderCacheRef.current.clear();
    webViewReadyRef.current = false;
    pendingRenderRef.current = null;
    activeRenderIdRef.current = '';
    activeSessionRef.current = baseSpec?.sessionId || '';
    setRendered(null);
    if (!baseSpec) setRendering(false);
  }, [baseSpec]);

  const effectiveShowPhoto = includePhoto && !!photoDataUrl;
  const hasAvatar = !!effectiveAvatarDataUrl;

  // Serve cached theme/photo/format/mode/avatar combinations instantaneously (0ms),
  // otherwise dispatch an in-place canvas redraw to the persistent WebView.
  useEffect(() => {
    if (!visible || !baseSpec) return;
    const cacheKey = `${theme}:${effectiveShowPhoto ? '1' : '0'}:${format}:${activeMode}:${hasAvatar ? '1' : '0'}`;
    const cached = renderCacheRef.current.get(cacheKey);
    if (cached) {
      activeRenderIdRef.current = '';
      pendingRenderRef.current = null;
      setRendered(cached);
      setRendering(false);
      return;
    }
    renderSeqRef.current += 1;
    const rid = String(renderSeqRef.current);
    activeRenderIdRef.current = rid;
    setRendering(true);
    if (webViewReadyRef.current) {
      pendingRenderRef.current = null;
      injectPosterRender(theme, effectiveShowPhoto, format, activeMode, rid);
    } else {
      pendingRenderRef.current = {
        theme,
        showPhoto: effectiveShowPhoto,
        format,
        mode: activeMode,
        rid,
      };
    }
  }, [visible, baseSpec, theme, effectiveShowPhoto, format, activeMode, hasAvatar, injectPosterRender]);

  const handleWebViewMessage = useCallback(event => {
    try {
      const payload = JSON.parse(event.nativeEvent.data);
      if (payload.session && payload.session !== activeSessionRef.current) return;
      if (payload.type === 'ready') {
        webViewReadyRef.current = true;
        const pending = pendingRenderRef.current;
        if (pending) {
          pendingRenderRef.current = null;
          injectPosterRender(pending.theme, pending.showPhoto, pending.format, pending.mode, pending.rid);
        }
        return;
      }
      if ((payload.type === 'image' || payload.type === 'png') && payload.data) {
        const result = { data: payload.data, mime: payload.mime || 'image/jpeg' };
        if (payload.cacheKey) {
          renderCacheRef.current.set(payload.cacheKey, result);
        }
        if (!payload.id || payload.id === activeRenderIdRef.current) {
          setRendered(result);
          setRendering(false);
        }
      } else if (!payload.id || payload.id === activeRenderIdRef.current) {
        setRendering(false);
        setStatus({ ok: false, text: t('poster_failed') });
      }
    } catch {
      setRendering(false);
      setStatus({ ok: false, text: t('poster_failed') });
    }
  }, [injectPosterRender, t]);

  const handleWebViewError = useCallback(() => {
    setRendering(false);
    setStatus({ ok: false, text: t('poster_failed') });
  }, [t]);

  // Dynamic preview frame aspect ratio: exact 4/5 for feed card, exact 9/16
  // with bounded maxHeight for Story / WhatsApp Status.
  const isStoryFormat = format === 'story';
  const maxPreviewW = Math.max(200, Math.min(screenW - 40, 440));
  const maxPreviewH = isStoryFormat
    ? Math.max(280, Math.min(Math.round(screenH * 0.48), 470))
    : Math.max(240, Math.min(Math.round(screenH * 0.44), 410));
  const previewAspect = isStoryFormat ? 9 / 16 : 4 / 5;
  const previewBoxH = Math.min(maxPreviewH, Math.round(maxPreviewW / previewAspect));
  const previewBoxW = Math.round(previewBoxH * previewAspect);

  const shareButtonLabel = activeMode === 'user'
    ? (poster?.labels?.shareStoryBtn || resolveLabel(t, language, 'poster_share_story_btn'))
    : resolveLabel(t, language, 'poster_share_admin');

  const saveButtonLabel = resolveLabel(t, language, 'poster_save_gallery');

  const sheetTitle = activeMode === 'user'
    ? resolveLabel(t, language, 'poster_card_title_user')
    : t('poster_card_title');

  const run = useCallback(async action => {
    if (!rendered?.data || busy) return;
    setBusy(true);
    setStatus(null);
    let uri = null;
    try {
      const base64 = rendered.data.split(',')[1];
      const isPng = rendered.mime === 'image/png';
      uri = await writeBase64Image(base64, isPng ? 'png' : 'jpg');
      if (action === 'share') {
        const shared = await shareImage(uri, isPng ? 'image/png' : 'image/jpeg', shareButtonLabel);
        if (shared?.error) throw new Error(shared.error);
        hapticNotification(true);
      } else {
        const saved = await saveImageToGallery(uri);
        if (saved.error === 'permission') throw Object.assign(new Error('permission'), { code: 'permission' });
        setStatus({ ok: true, text: t('poster_saved') });
        hapticNotification(true);
      }
    } catch (error) {
      setStatus({ ok: false, text: error.code === 'permission' ? t('poster_gallery_permission') : t('poster_failed') });
      hapticNotification(false);
    } finally {
      if (action === 'save' && uri) {
        await deleteTempFile(uri);
      }
      setBusy(false);
    }
  }, [rendered, busy, shareButtonLabel, t]);

  const handleRequestClose = useCallback(() => {
    if (!busy) onClose();
  }, [busy, onClose]);

  const handleSave = useCallback(() => { run('save'); }, [run]);
  const handleShare = useCallback(() => { run('share'); }, [run]);
  const handleTogglePhoto = useCallback(() => {
    hapticSelection();
    setStatus(null);
    setIncludePhoto(v => !v);
  }, []);

  return (
    <Modal visible={visible} animationType={reduced ? 'none' : 'fade'} onRequestClose={handleRequestClose} transparent>
      <View style={s.backdrop}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('cancel')}
          onPress={handleRequestClose}
          style={StyleSheet.absoluteFill}
        />
        <Animated.View style={[s.sheet, { paddingBottom: Math.max(22, insets.bottom + 14) }, sheetAnimStyle]}>
          <View style={s.head}>
            <Text style={s.title} accessibilityRole="header">{sheetTitle}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('cancel')}
              hitSlop={HIT_SLOP}
              onPress={handleRequestClose}
              style={({ pressed }) => [s.close, pressed && s.pressed]}
            >
              <Ionicons name="close" size={28} color={COLORS.ink} />
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} bounces={false} contentContainerStyle={s.scrollBody}>
            {walkingDays.length > 1 && (
              <ScrollView horizontal contentContainerStyle={s.dateRow} accessibilityRole="radiogroup" accessibilityLabel={t('poster_day')}>
                {walkingDays.map(day => (
                  <Pressable
                    key={day.date}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: day.date === walkingDay.date }}
                    onPress={() => {
                      setStatus(null);
                      setWalkDate(day.date);
                    }}
                    style={[s.datePill, day.date === walkingDay.date && s.segmentPillActive]}
                  >
                    <Text style={s.segmentLabel}>{day.label}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}
            {allowModeSwitch && (
              <View
                style={s.segmentRow}
                accessibilityRole="radiogroup"
                accessibilityLabel={resolveLabel(t, language, 'poster_mode_label')}
              >
                {POSTER_MODES.map(item => {
                  const selected = item.id === activeMode;
                  const label = resolveLabel(t, language, item.labelKey);
                  return (
                    <Pressable
                      key={item.id}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      accessibilityLabel={label}
                      onPress={() => {
                        if (!selected) {
                          hapticSelection();
                          setStatus(null);
                          setCardMode(item.id);
                        }
                      }}
                      style={({ pressed }) => [
                        s.segmentPill,
                        selected && s.segmentPillActive,
                        pressed && s.pressed,
                      ]}
                    >
                      <Ionicons
                        name={item.icon}
                        size={18}
                        color={selected ? COLORS.primaryDeep : COLORS.muted}
                      />
                      <Text
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.8}
                        style={[s.segmentLabel, selected && s.segmentLabelActive]}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}

            <View
              style={s.segmentRow}
              accessibilityRole="radiogroup"
              accessibilityLabel={resolveLabel(t, language, 'poster_format_label')}
            >
              {POSTER_FORMATS.map(item => {
                const selected = item.id === format;
                const label = resolveLabel(t, language, item.labelKey);
                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    accessibilityLabel={label}
                    onPress={() => {
                      if (!selected) {
                        hapticSelection();
                        setStatus(null);
                        setFormat(item.id);
                      }
                    }}
                    style={({ pressed }) => [
                      s.segmentPill,
                      selected && s.segmentPillActive,
                      pressed && s.pressed,
                    ]}
                  >
                    <Ionicons
                      name={item.icon}
                      size={18}
                      color={selected ? COLORS.primaryDeep : COLORS.muted}
                    />
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.78}
                      style={[s.segmentLabel, selected && s.segmentLabelActive]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View
              style={[s.themeRow, stackThemes && s.themeRowWrap]}
              accessibilityRole="radiogroup"
              accessibilityLabel={t('poster_style_label')}
            >
              {POSTER_THEMES.map(item => {
                const selected = item.id === theme;
                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    accessibilityLabel={t(item.labelKey)}
                    onPress={() => {
                      if (!selected) {
                        hapticSelection();
                        setStatus(null);
                        setTheme(item.id);
                      }
                    }}
                    style={({ pressed }) => [
                      s.themePill,
                      stackThemes && s.themePillStacked,
                      selected && s.themePillActive,
                      pressed && s.pressed,
                    ]}
                  >
                    <View style={[s.swatch, { backgroundColor: item.swatch[0], borderColor: item.swatch[1] }]} />
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                      style={[s.themeLabel, selected && s.themeLabelActive]}
                    >
                      {t(item.labelKey)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {hasGroupPhoto && !!photoDataUrl && (
              <Pressable
                accessibilityRole="switch"
                accessibilityState={{ checked: includePhoto }}
                accessibilityLabel={t('poster_include_photo')}
                onPress={handleTogglePhoto}
                style={({ pressed }) => [s.photoToggle, includePhoto && s.photoToggleActive, pressed && s.pressed]}
              >
                <Ionicons
                  name={includePhoto ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={includePhoto ? COLORS.primaryDeep : COLORS.muted}
                />
                <Text style={s.photoToggleText}>{t('poster_include_photo')}</Text>
              </Pressable>
            )}

            <View style={s.previewTray}>
              <View style={[s.previewWrap, { width: previewBoxW, height: previewBoxH }]}>
                {rendered?.data ? (
                  <Image
                    source={{ uri: rendered.data }}
                    style={s.previewImage}
                    contentFit="contain"
                    transition={reduced ? 0 : 150}
                    accessibilityLabel={sheetTitle}
                  />
                ) : (
                  <View style={s.previewPlaceholder}>
                    <ActivityIndicator color={COLORS.primaryDeep} />
                    <Text style={s.loadingText}>{t('poster_creating')}</Text>
                  </View>
                )}
                {rendering && !!rendered?.data && (
                  <View style={s.previewOverlay} pointerEvents="none">
                    <ActivityIndicator color={COLORS.white} />
                  </View>
                )}
              </View>
            </View>

            {!!status && (
              <Text accessibilityRole={status.ok ? undefined : 'alert'} accessibilityLiveRegion="polite"
                style={[s.note, status.ok ? s.noteOk : s.noteError]}>{status.text}</Text>
            )}

            <PrimaryButton icon="download-outline" title={busy ? t('please_wait') : saveButtonLabel}
              disabled={!rendered?.data || busy || rendering} onPress={handleSave} />
            <SecondaryButton icon="share-social-outline" title={shareButtonLabel}
              disabled={!rendered?.data || busy || rendering} onPress={handleShare} />
          </ScrollView>

          {visible && !!webViewSource && (
            <WebView
              ref={webViewRef}
              source={webViewSource}
              originWhitelist={ORIGIN_WHITELIST}
              javaScriptEnabled
              style={s.hidden}
              onMessage={handleWebViewMessage}
              onError={handleWebViewError}
              onRenderProcessGone={handleWebViewError}
            />
          )}
        </Animated.View>
      </View>
    </Modal>
  );
});

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(24,18,12,0.62)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: COLORS.creamLight, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 20, paddingTop: 18, paddingBottom: 22, gap: 10, maxHeight: '94%',
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  title: { flexShrink: 1, fontFamily: FONTS.display, fontSize: 24, lineHeight: 30, color: COLORS.ink },
  close: { minWidth: 48, minHeight: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.72 },
  scrollBody: { gap: 10, paddingBottom: 4 },
  dateRow: { gap: 6 },
  datePill: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 9, backgroundColor: COLORS.creamDeep },
  segmentRow: {
    flexDirection: 'row', gap: 6, padding: 4, borderRadius: 12,
    backgroundColor: COLORS.creamDeep, borderWidth: 1, borderColor: COLORS.border,
  },
  segmentPill: {
    flex: 1, minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingHorizontal: 10, paddingVertical: 8, borderRadius: 9,
  },
  segmentPillActive: {
    backgroundColor: COLORS.card, borderWidth: 1.5, borderColor: COLORS.primaryDeep,
  },
  segmentLabel: { fontFamily: FONTS.bold, fontSize: 14, color: COLORS.muted, flexShrink: 1 },
  segmentLabelActive: { color: COLORS.ink },
  themeRow: { flexDirection: 'row', gap: 8 },
  themeRowWrap: { flexWrap: 'wrap' },
  themePill: {
    flex: 1, minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10,
    backgroundColor: COLORS.card, borderWidth: 1.5, borderColor: COLORS.border,
  },
  themePillStacked: { flexGrow: 1, flexBasis: '46%' },
  themePillActive: { borderColor: COLORS.primaryDeep, backgroundColor: COLORS.creamDeep },
  swatch: { width: 16, height: 16, borderRadius: 8, borderWidth: 2 },
  themeLabel: { fontFamily: FONTS.bold, fontSize: 15, color: COLORS.muted, flexShrink: 1 },
  themeLabelActive: { color: COLORS.ink },
  photoToggle: {
    minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10,
    backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border,
  },
  photoToggleActive: { borderColor: COLORS.primaryDeep, backgroundColor: COLORS.cream },
  photoToggleText: { flex: 1, fontFamily: FONTS.medium, fontSize: 15, color: COLORS.ink },
  previewTray: {
    width: '100%', alignItems: 'center', justifyContent: 'center',
    paddingVertical: 6, borderRadius: 16, backgroundColor: COLORS.creamDeep,
    borderWidth: 1, borderColor: COLORS.border,
  },
  previewWrap: {
    alignItems: 'center', justifyContent: 'center',
    borderRadius: 14, overflow: 'hidden', backgroundColor: '#1E150F',
    borderWidth: 1, borderColor: COLORS.border,
  },
  previewImage: { width: '100%', height: '100%' },
  previewPlaceholder: { alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 16 },
  previewOverlay: {
    ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(20,14,10,0.32)',
    alignItems: 'center', justifyContent: 'center',
  },
  loadingText: { fontFamily: FONTS.medium, fontSize: 15, color: COLORS.creamLight, textAlign: 'center' },
  note: { fontFamily: FONTS.medium, fontSize: 16, lineHeight: 22, padding: 12, borderRadius: 10 },
  noteOk: { backgroundColor: COLORS.greenBg, color: COLORS.green },
  noteError: { backgroundColor: COLORS.redBg, color: COLORS.red },
  hidden: { width: 1, height: 1, opacity: 0, position: 'absolute', bottom: 0, left: 0 },
});
