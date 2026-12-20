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
import { COLORS, FONTS } from '../theme';
import { useI18n } from '../store/AppContext';
import { PrimaryButton, SecondaryButton } from './ui';
import { fetchAuthedDataUrl } from './AuthedImage';
import { deleteTempFile, saveImageToGallery, shareImage, writeBase64Image } from '../services/media';

// A 4:5 (1080×1350) editorial Vihar commemorative card the admin can save or
// share to WhatsApp and Instagram. Drawn onto an HTML5 canvas inside a hidden
// WebView so exports come out at full resolution offline without a native
// screenshot dependency.
const W = 1080;
const H = 1350;
const HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 };
const ORIGIN_WHITELIST = ['*'];
const VALID_THEMES = ['sunrise', 'royal', 'ivory'];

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
  { id: 'sunrise', labelKey: 'poster_theme_sunrise', swatch: ['#cc3a05', '#ff9924'] },
  { id: 'royal', labelKey: 'poster_theme_royal', swatch: ['#1e130d', '#e5b246'] },
  { id: 'ivory', labelKey: 'poster_theme_ivory', swatch: ['#fcf1d4', '#c44708'] },
];

const clean = (value, max) => {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;
};

// JSON for embedding inside <script>; escape "<" so user text can never close
// the script tag.
const js = value => JSON.stringify(value).replace(/</g, '\\u003c');

export function posterHtml(poster, options = {}) {
  const theme = VALID_THEMES.includes(options.theme || poster.theme)
    ? (options.theme || poster.theme)
    : 'sunrise';
  const showPhoto = options.showPhoto !== undefined ? !!options.showPhoto : poster.showPhoto !== false;
  const rawPhoto = options.photoDataUrl ?? poster.photoDataUrl;
  const photoDataUrl = typeof rawPhoto === 'string' && rawPhoto.startsWith('data:image/')
    ? rawPhoto
    : '';
  const renderId = String(options.renderId ?? '');
  const sessionId = String(options.sessionId ?? '');
  const autoRender = options.autoRender !== false;

  const data = {
    theme,
    showPhoto,
    renderId,
    sessionId,
    photoDataUrl,
    title: clean(poster.title, 96),
    sadhuName: clean(poster.sadhuName, 76),
    sadhuCount: Math.max(0, Math.round(Number(poster.sadhuCount) || 0)),
    sadhviName: clean(poster.sadhviName, 76),
    sadhviCount: Math.max(0, Math.round(Number(poster.sadhviCount) || 0)),
    startSlotLabel: clean(poster.startSlotLabel, 24),
    route: clean(poster.route, 100),
    startCity: clean(poster.startCity, 42),
    destination: clean(poster.destination, 42),
    distanceKm: Number(poster.distanceKm) > 0 ? Number(poster.distanceKm) : 0,
    daysCount: Number(poster.daysCount) > 0 ? Math.round(Number(poster.daysCount)) : 0,
    sanghName: clean(poster.sanghName, 64),
    dates: clean(poster.dates, 64),
    status: clean(poster.status, 20) || 'completed',
    registered: Math.max(0, Number(poster.registered) || 0),
    present: Math.max(0, Number(poster.present) || 0),
    absent: Math.max(0, Number(poster.absent) || 0),
    presentNames: (poster.presentNames || []).map(name => clean(name, 34)).filter(Boolean),
    absentNames: (poster.absentNames || []).map(name => clean(name, 34)).filter(Boolean),
    labels: {
      jai: clean(poster.labels?.jai || 'Jai Jinendra', 30),
      brand: 'Vihar Hub',
      tagline: clean(poster.labels?.tagline || 'Jain Vihar Seva', 36),
      statusBadge: clean(poster.labels?.statusBadge || '', 36),
      sadhuLabel: clean(poster.labels?.sadhuLabel || 'Sadhu Ji', 28),
      sadhuCountBadge: clean(
        poster.labels?.sadhuCountBadge
          || (Number(poster.sadhuCount) > 0
            ? (Math.round(Number(poster.sadhuCount)) === 1
              ? '1 Sadhu'
              : Math.round(Number(poster.sadhuCount)) + ' Sadhus')
            : ''),
        32,
      ),
      sadhviLabel: clean(poster.labels?.sadhviLabel || 'Sadhvi Ji', 28),
      sadhviCountBadge: clean(
        poster.labels?.sadhviCountBadge
          || (Number(poster.sadhviCount) > 0
            ? (Math.round(Number(poster.sadhviCount)) === 1
              ? '1 Sadhvi'
              : Math.round(Number(poster.sadhviCount)) + ' Sadhvis')
            : ''),
        32,
      ),
      from: clean(poster.labels?.from || 'From', 18),
      to: clean(poster.labels?.to || 'To', 18),
      route: clean(poster.labels?.route || 'Route', 20),
      kmUnit: clean(poster.labels?.kmUnit || 'km', 12),
      registered: clean(poster.labels?.registered || 'Registered', 20),
      present: clean(poster.labels?.present || 'Present', 20),
      absent: clean(poster.labels?.absent || 'Absent', 20),
      presentHeading: clean(poster.labels?.presentHeading || poster.labels?.present || 'Present Sevaks', 32),
      absentHeading: clean(poster.labels?.absentHeading || poster.labels?.absent || 'Absent', 28),
      attendanceRate: clean(poster.labels?.attendanceRate || 'Attendance', 28),
      fullAttendance: clean(poster.labels?.fullAttendance || '100% Attendance · Every registered sevak participated', 76),
      moreWord: clean(poster.labels?.moreWord || 'more', 16),
      people: clean(poster.labels?.people || 'sevaks', 20),
      nonePresent: clean(poster.labels?.nonePresent || 'No attendance recorded', 60),
    },
  };

  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;background:#1a120d}canvas{display:block;width:100%;height:auto}</style>
<canvas id="c" width="${W}" height="${H}"></canvas>
<script>
const D=${js(data)};
const W=${W},H=${H},PAD=56,INNER=W-PAD*2;
const c=document.getElementById('c'),x=c.getContext('2d');
const DISPLAY='"Iowan Old Style","Palatino Linotype",Georgia,"Noto Serif","Noto Serif Devanagari","Kohinoor Devanagari",serif';
const UI='-apple-system,BlinkMacSystemFont,"SF Pro Display","Segoe UI",Roboto,"Noto Sans","Noto Sans Devanagari","Kohinoor Devanagari",sans-serif';

const PALETTES={
  sunrise:{
    dark:false,
    bgStops:['#fffef9','#fff7e2','#fcecc4'],
    heroStops:['#7c1a04','#bd3004','#eb590b','#ff9624'],
    heroText:'#ffffff',
    heroSub:'rgba(255,244,224,0.92)',
    heroMuted:'rgba(255,236,204,0.82)',
    heroPillBg:'rgba(255,255,255,0.16)',
    heroPillStroke:'rgba(255,235,196,0.42)',
    heroPillText:'#fff9ed',
    statusBg:'rgba(255,246,220,0.22)',
    statusStroke:'rgba(255,222,148,0.55)',
    statusText:'#fff9eb',
    cardBg:'#ffffff',
    cardStroke:'#ead7aa',
    cardShadow:'rgba(128,54,8,0.08)',
    rollBg:'rgba(255,255,255,0.88)',
    rollStroke:'#e8d4a2',
    ink:'#1f1712',
    muted:'#5b4a3d',
    faint:'#7f6b59',
    divider:'#e7d3a0',
    accent:'#cc3a05',
    accentBright:'#fa520f',
    gold:'#e59d1c',
    goldSoft:'#fff2cd',
    green:'#146c43',
    greenBg:'#e8f6ee',
    greenBorder:'#bce2cc',
    red:'#b33010',
    redBg:'#fdefea',
    redBorder:'#f2c5b6',
    regAccent:'#c96908',
    regBg:'#fff5e0',
    trackBg:'#f0e2be',
    frameOuter:'rgba(204,58,5,0.20)',
    frameInner:'rgba(218,162,56,0.34)',
  },
  royal:{
    dark:true,
    bgStops:['#150e0a','#23150e','#130c08'],
    heroStops:['#24140b','#361b0c','#23130b','#190f0a'],
    heroText:'#fff8eb',
    heroSub:'#f2d59c',
    heroMuted:'#c8af8c',
    heroPillBg:'rgba(244,196,84,0.12)',
    heroPillStroke:'rgba(244,196,84,0.45)',
    heroPillText:'#f8d47c',
    statusBg:'rgba(244,196,84,0.15)',
    statusStroke:'rgba(244,196,84,0.48)',
    statusText:'#f9d986',
    cardBg:'rgba(255,244,222,0.055)',
    cardStroke:'rgba(244,196,84,0.24)',
    cardShadow:'rgba(0,0,0,0.32)',
    rollBg:'rgba(255,244,222,0.045)',
    rollStroke:'rgba(244,196,84,0.22)',
    ink:'#fff9ef',
    muted:'#d6c2a5',
    faint:'#a18a6d',
    divider:'rgba(244,196,84,0.22)',
    accent:'#f4b942',
    accentBright:'#ff8924',
    gold:'#f5c555',
    goldSoft:'rgba(245,197,85,0.14)',
    green:'#4ade80',
    greenBg:'rgba(74,222,128,0.12)',
    greenBorder:'rgba(74,222,128,0.30)',
    red:'#fb8b6e',
    redBg:'rgba(251,139,110,0.11)',
    redBorder:'rgba(251,139,110,0.28)',
    regAccent:'#f5c555',
    regBg:'rgba(245,197,85,0.13)',
    trackBg:'rgba(255,244,222,0.10)',
    frameOuter:'rgba(235,184,72,0.52)',
    frameInner:'rgba(235,184,72,0.22)',
  },
  ivory:{
    dark:false,
    bgStops:['#fffef9','#fdf4db','#f7e5b9'],
    heroStops:['#fffdf6','#fdf2d3','#f9e6b8','#f7e1ad'],
    heroText:'#24150d',
    heroSub:'#8e2806',
    heroMuted:'#634e3e',
    heroPillBg:'rgba(204,58,5,0.08)',
    heroPillStroke:'rgba(204,58,5,0.30)',
    heroPillText:'#9e2805',
    statusBg:'#fff4d8',
    statusStroke:'#dfac48',
    statusText:'#9c2906',
    cardBg:'#ffffff',
    cardStroke:'#e4cda0',
    cardShadow:'rgba(120,66,12,0.07)',
    rollBg:'#ffffff',
    rollStroke:'#e4cda0',
    ink:'#201711',
    muted:'#5b493b',
    faint:'#7f6a58',
    divider:'#dfc58c',
    accent:'#b83206',
    accentBright:'#e8560b',
    gold:'#c98a18',
    goldSoft:'#fdf0c8',
    green:'#146c43',
    greenBg:'#e8f6ee',
    greenBorder:'#b9dfca',
    red:'#ac2c0d',
    redBg:'#fdefea',
    redBorder:'#f0c1b2',
    regAccent:'#a85d08',
    regBg:'#fdf3d8',
    trackBg:'#ede0be',
    frameOuter:'rgba(184,50,6,0.42)',
    frameInner:'rgba(201,138,24,0.48)',
  },
};

let T=PALETTES[D.theme]||PALETTES.sunrise;

const isLatin=s=>/^[\\x20-\\x7E\\u00A0-\\u024F·–—✦•✓→←]+$/.test(String(s||''));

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

// Bespoke Vihar Hub Lotus emblem (matches web/src/components/Brand.tsx)
function drawLotus(cx,cy,size,color,lw){
  const s=size/24;
  x.save();
  x.translate(cx-12*s,cy-12*s);
  x.scale(s,s);
  x.strokeStyle=color;
  x.lineWidth=lw||1.9;
  x.lineCap='round';
  x.lineJoin='round';
  // Center petal
  x.beginPath();
  x.moveTo(12,3.4);
  x.bezierCurveTo(14.5,6.2,14.8,8.8,12,11.6);
  x.bezierCurveTo(9.2,8.8,9.5,6.2,12,3.4);
  x.stroke();
  // Left petal
  x.beginPath();
  x.moveTo(12,11.4);
  x.bezierCurveTo(9.5,8.6,6.8,7.6,3.8,8.8);
  x.bezierCurveTo(4.7,12.1,7.3,14.1,10.5,14.2);
  x.stroke();
  // Right petal
  x.beginPath();
  x.moveTo(12,11.4);
  x.bezierCurveTo(14.5,8.6,17.2,7.6,20.2,8.8);
  x.bezierCurveTo(19.3,12.1,16.7,14.1,13.5,14.2);
  x.stroke();
  // Base cradle
  x.beginPath();
  x.moveTo(4.6,17.2);
  x.quadraticCurveTo(12,21.2,19.4,17.2);
  x.stroke();
  x.restore();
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
    // Small diamond dot at outer petal tip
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
  // Corner diamond jewel
  x.beginPath();
  x.moveTo(8,2);x.lineTo(14,8);x.lineTo(8,14);x.lineTo(2,8);x.closePath();
  x.fill();
  x.restore();
}

function drawHorizonScene(heroH){
  x.save();
  x.beginPath();
  x.rect(0,0,W,heroH);
  x.clip();
  const sunX=886,sunY=heroH-134;

  // Radiant solar glow
  const glow=x.createRadialGradient(sunX,sunY,18,sunX,sunY,320);
  if(D.theme==='sunrise'){
    glow.addColorStop(0,'rgba(255,244,196,0.62)');
    glow.addColorStop(0.38,'rgba(255,204,88,0.28)');
    glow.addColorStop(1,'rgba(255,152,36,0)');
  }else if(D.theme==='royal'){
    glow.addColorStop(0,'rgba(248,200,82,0.34)');
    glow.addColorStop(0.45,'rgba(230,132,26,0.14)');
    glow.addColorStop(1,'rgba(36,20,11,0)');
  }else{
    glow.addColorStop(0,'rgba(255,196,74,0.36)');
    glow.addColorStop(0.45,'rgba(244,142,32,0.14)');
    glow.addColorStop(1,'rgba(253,242,211,0)');
  }
  x.fillStyle=glow;
  x.fillRect(sunX-340,sunY-340,680,680);

  // Sacred lotus mandala centered behind the sun
  drawMandala(sunX,sunY,208,D.theme==='ivory'?'#c97714':'#ffe39b',D.theme==='sunrise'?0.13:D.theme==='royal'?0.10:0.12);

  // Sun disc
  x.beginPath();
  x.arc(sunX,sunY,50,0,Math.PI*2);
  x.fillStyle=D.theme==='sunrise'?'rgba(255,243,200,0.86)':D.theme==='royal'?'rgba(245,197,85,0.28)':'rgba(245,166,35,0.32)';
  x.fill();

  // Subtle birds
  const drawBird=(bx,by,sc)=>{
    x.save();
    x.strokeStyle=D.theme==='ivory'?'rgba(148,54,12,0.40)':'rgba(255,244,216,0.48)';
    x.lineWidth=2.2;x.lineCap='round';
    x.beginPath();
    x.moveTo(bx-13*sc,by+3*sc);
    x.quadraticCurveTo(bx-6*sc,by-5*sc,bx,by+1*sc);
    x.quadraticCurveTo(bx+6*sc,by-5*sc,bx+13*sc,by+3*sc);
    x.stroke();
    x.restore();
  };
  drawBird(742,heroH-226,1.0);
  drawBird(788,heroH-248,0.78);
  drawBird(958,heroH-238,0.85);

  // Distant soft mountain ridge
  x.beginPath();
  x.moveTo(460,heroH);
  x.quadraticCurveTo(640,heroH-88,805,heroH-64);
  x.quadraticCurveTo(940,heroH-128,W+10,heroH-74);
  x.lineTo(W+10,heroH+10);x.closePath();
  x.fillStyle=D.theme==='sunrise'?'rgba(150,36,6,0.34)':D.theme==='royal'?'rgba(244,196,84,0.09)':'rgba(214,132,32,0.13)';
  x.fill();

  // Jain Temple Shikhar silhouette on ridge (echoing assets/vihar-hub.png)
  const tx=934,ty=heroH-92;
  x.save();
  x.fillStyle=D.theme==='sunrise'?'rgba(116,24,4,0.48)':D.theme==='royal'?'rgba(244,196,84,0.22)':'rgba(176,66,14,0.22)';
  // Base plinth
  x.fillRect(tx-38,ty+14,76,22);
  // Left small dome
  x.beginPath();
  x.moveTo(tx-34,ty+14);x.quadraticCurveTo(tx-24,ty-10,tx-14,ty+14);x.closePath();x.fill();
  // Right small dome
  x.beginPath();
  x.moveTo(tx+14,ty+14);x.quadraticCurveTo(tx+24,ty-10,tx+34,ty+14);x.closePath();x.fill();
  // Main Shikhar spire
  x.beginPath();
  x.moveTo(tx-19,ty+14);
  x.quadraticCurveTo(tx-14,ty-22,tx,ty-44);
  x.quadraticCurveTo(tx+14,ty-22,tx+19,ty+14);
  x.closePath();x.fill();
  // Kalash & flagpole (dhvaja)
  x.strokeStyle=x.fillStyle;x.lineWidth=2.4;
  x.beginPath();x.moveTo(tx,ty-44);x.lineTo(tx,ty-62);x.stroke();
  x.beginPath();x.moveTo(tx,ty-62);x.lineTo(tx+16,ty-56);x.lineTo(tx,ty-50);x.closePath();x.fill();
  x.restore();

  // Foreground gentle sunlit hills + winding footpath
  x.beginPath();
  x.moveTo(520,heroH+4);
  x.quadraticCurveTo(730,heroH-52,912,heroH-48);
  x.quadraticCurveTo(1008,heroH-46,W+10,heroH-22);
  x.lineTo(W+10,heroH+10);x.closePath();
  x.fillStyle=D.theme==='sunrise'?'rgba(102,20,4,0.42)':D.theme==='royal'?'rgba(244,196,84,0.13)':'rgba(184,78,16,0.16)';
  x.fill();

  // Subtle winding path ribbon
  x.beginPath();
  x.moveTo(640,heroH+4);
  x.bezierCurveTo(730,heroH-24,812,heroH-12,922,heroH-66);
  x.strokeStyle=D.theme==='sunrise'?'rgba(255,222,138,0.48)':D.theme==='royal'?'rgba(245,197,85,0.26)':'rgba(204,58,5,0.22)';
  x.lineWidth=4;x.lineCap='round';
  x.stroke();

  x.restore();
}

// Crisp vector icons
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
  // Left print
  x.beginPath();x.ellipse(cx-3.8*k,cy+1.2*k,2.6*k,4.2*k,-0.18,0,Math.PI*2);x.fill();
  x.beginPath();x.arc(cx-4.6*k,cy-4.6*k,1.6*k,0,Math.PI*2);x.fill();
  // Right print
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

function drawStarIcon(cx,cy,s,color){
  const r=s/2;
  x.save();x.fillStyle=color;
  x.beginPath();
  x.moveTo(cx,cy-r);
  x.quadraticCurveTo(cx+r*0.18,cy-r*0.18,cx+r,cy);
  x.quadraticCurveTo(cx+r*0.18,cy+r*0.18,cx,cy+r);
  x.quadraticCurveTo(cx-r*0.18,cy+r*0.18,cx-r,cy);
  x.quadraticCurveTo(cx-r*0.18,cy-r*0.18,cx,cy-r);
  x.closePath();x.fill();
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

function drawPillBadge(px,py,text,opts){
  const {bg,stroke,color,font,tracking=1.4,padX=20,h=38,dotColor=null,check=false,star=false}=opts;
  x.save();
  x.font=font;
  const tw=measureTracked(text,tracking);
  const iconSpace=(dotColor||check||star)?22:0;
  const pw=padX*2+tw+iconSpace;
  rrect(px,py,pw,h,h/2);
  x.fillStyle=bg;x.fill();
  if(stroke){x.strokeStyle=stroke;x.lineWidth=1.5;x.stroke();}
  let tx=px+padX;
  const midY=py+h/2;
  if(check){
    drawCheckSmall(tx+6,midY,10,color);
    tx+=iconSpace;
  }else if(star){
    drawStarIcon(tx+6,midY,13,color);
    tx+=iconSpace;
  }else if(dotColor){
    x.beginPath();x.arc(tx+5,midY,5,0,Math.PI*2);x.fillStyle=dotColor;x.fill();
    tx+=iconSpace;
  }
  x.fillStyle=color;
  x.textBaseline='middle';
  drawTracked(text,tx,midY+1,tracking,'left');
  x.restore();
  return pw;
}

function drawBrandTopBar(yCenter,onHero){
  const badgeR=27;
  const badgeCx=PAD+badgeR;
  // Circular lotus emblem medallion
  x.save();
  x.beginPath();x.arc(badgeCx,yCenter,badgeR,0,Math.PI*2);
  if(onHero&&D.theme==='sunrise'){
    x.fillStyle='rgba(255,255,255,0.16)';x.fill();
    x.strokeStyle='rgba(255,235,196,0.52)';x.lineWidth=1.8;x.stroke();
    drawLotus(badgeCx,yCenter,31,'#fff9eb',1.9);
  }else if(D.theme==='royal'){
    x.fillStyle='rgba(245,197,85,0.14)';x.fill();
    x.strokeStyle='rgba(245,197,85,0.55)';x.lineWidth=1.8;x.stroke();
    drawLotus(badgeCx,yCenter,31,'#f7cf6c',1.9);
  }else{
    const g=x.createLinearGradient(badgeCx-badgeR,yCenter-badgeR,badgeCx+badgeR,yCenter+badgeR);
    g.addColorStop(0,'#cc3a05');g.addColorStop(1,'#ff8105');
    x.fillStyle=g;x.fill();
    drawLotus(badgeCx,yCenter,31,'#ffffff',1.9);
  }
  x.restore();

  // Brand name + sub-tagline
  const textX=PAD+badgeR*2+16;
  x.save();
  x.textBaseline='middle';
  x.fillStyle=onHero?T.heroText:T.ink;
  x.font='800 25px '+UI;
  drawTracked('VIHAR HUB',textX,yCenter-9,3.2,'left');
  x.fillStyle=onHero?T.heroMuted:T.faint;
  x.font='600 15px '+UI;
  drawTracked(D.labels.tagline.toUpperCase(),textX,yCenter+14,1.8,'left');
  x.restore();

  // Right: Jai Jinendra sacred pill
  x.save();
  const jaiText=D.labels.jai;
  x.font='600 21px '+UI;
  const jaiW=measureTracked(jaiText,0.6);
  const pillW=jaiW+60,pillH=44,pillX=W-PAD-pillW,pillY=yCenter-pillH/2;
  rrect(pillX,pillY,pillW,pillH,22);
  x.fillStyle=onHero?T.heroPillBg:(D.theme==='royal'?T.heroPillBg:'rgba(204,58,5,0.08)');
  x.fill();
  x.strokeStyle=onHero?T.heroPillStroke:(D.theme==='royal'?T.heroPillStroke:'rgba(204,58,5,0.28)');
  x.lineWidth=1.5;x.stroke();
  drawStarIcon(pillX+24,yCenter,13,onHero?(D.theme==='ivory'?T.accent:'#ffd875'):(D.theme==='royal'?'#f5c555':T.accent));
  x.fillStyle=onHero?T.heroPillText:(D.theme==='royal'?T.heroPillText:T.accent);
  x.textBaseline='middle';
  drawTracked(jaiText,pillX+38,yCenter+1,0.6,'left');
  x.restore();
}

function drawMetaStrip(startX,yCenter,maxW,color,iconColor){
  x.save();
  x.font='600 22px '+UI;
  x.textBaseline='middle';
  x.fillStyle=color;
  let cx=startX;
  const dateAndSlot=[D.dates,D.startSlotLabel].filter(Boolean).join(' · ');
  if(dateAndSlot){
    drawCalendarIcon(cx+10,yCenter,18,iconColor);
    cx+=28;
    const dateMax=D.sanghName?Math.min(maxW*0.54,420):maxW-28;
    const dStr=truncateText(dateAndSlot,dateMax);
    x.fillText(dStr,cx,yCenter+1);
    cx+=x.measureText(dStr).width;
  }
  if(D.sanghName){
    if(dateAndSlot){
      x.fillStyle=iconColor;
      x.beginPath();x.arc(cx+18,yCenter,3,0,Math.PI*2);x.fill();
      cx+=36;
    }
    const rem=startX+maxW-cx-28;
    if(rem>90){
      drawSanghIcon(cx+10,yCenter,18,iconColor);
      cx+=28;
      x.fillStyle=color;
      x.fillText(truncateText(D.sanghName,rem),cx,yCenter+1);
    }
  }
  x.restore();
}

function render(photoImg){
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

  // 1. Background parchment / obsidian gradient
  const bg=x.createLinearGradient(0,0,0,H);
  bg.addColorStop(0,T.bgStops[0]);
  bg.addColorStop(0.55,T.bgStops[1]);
  bg.addColorStop(1,T.bgStops[2]);
  x.fillStyle=bg;
  x.fillRect(0,0,W,H);

  // Subtle ambient warm glow on light themes
  if(!T.dark){
    const amb=x.createRadialGradient(W*0.18,H*0.62,20,W*0.18,H*0.62,560);
    amb.addColorStop(0,'rgba(255,198,84,0.14)');
    amb.addColorStop(1,'rgba(255,198,84,0)');
    x.fillStyle=amb;x.fillRect(0,0,W,H);
  }

  let cursorY=0;

  // 2. Hero Region
  if(hasPhoto){
    const framed=D.theme==='royal'||D.theme==='ivory';
    // Compact top brand header
    drawBrandTopBar(framed?70:62,false);

    // Framed editorial group photo hero card
    const px=PAD,py=framed?118:112,pw=INNER,ph=hasSaintStrip?(framed?362:370):(framed?386:394),pr=26;
    x.save();
    x.shadowColor=T.dark?'rgba(0,0,0,0.52)':'rgba(84,36,8,0.22)';
    x.shadowBlur=32;x.shadowOffsetY=14;
    rrect(px,py,pw,ph,pr);
    x.fillStyle='#1f1610';x.fill();
    x.restore();

    x.save();
    rrect(px,py,pw,ph,pr);
    x.clip();
    drawImageCover(photoImg,px,py,pw,ph,0.34);

    // Rich cinematic bottom scrim so overlaid white typography pops effortlessly
    const scrim=x.createLinearGradient(0,py+ph*0.26,0,py+ph);
    scrim.addColorStop(0,'rgba(18,10,5,0)');
    scrim.addColorStop(0.45,'rgba(18,10,5,0.48)');
    scrim.addColorStop(1,'rgba(16,9,4,0.92)');
    x.fillStyle=scrim;
    x.fillRect(px,py,pw,ph);

    // Overlaid status badge + headline + date/sangh inside bottom of photo
    const padIn=34;
    const titleMaxW=pw-padIn*2;
    let titleSize=46;
    x.font='700 '+titleSize+'px '+DISPLAY;
    let lines=wrapLines(D.title,titleMaxW,2);
    if(lines.length===2&&x.measureText(lines[0]).width>titleMaxW*0.92){
      titleSize=41;x.font='700 '+titleSize+'px '+DISPLAY;
      lines=wrapLines(D.title,titleMaxW,2);
    }
    const lineH=Math.round(titleSize*1.16);
    const metaY=py+ph-32;
    const titleBottom=metaY-34;
    const titleStart=titleBottom-(lines.length-1)*lineH;

    // Status pill above title
    const badgeLabel=(D.labels.statusBadge||'VIHAR SEVA').toUpperCase();
    drawPillBadge(px+padIn,titleStart-titleSize-46,badgeLabel,{
      bg:'rgba(250,82,15,0.88)',
      stroke:'rgba(255,222,156,0.55)',
      color:'#ffffff',
      font:'700 17px '+UI,
      tracking:2.2,
      padX:18,
      h:34,
      check:D.status==='completed',
      star:D.status==='planned',
      dotColor:D.status==='active'?'#ffd900':null,
    });

    // Title
    x.save();
    x.font='700 '+titleSize+'px '+DISPLAY;
    x.fillStyle='#ffffff';
    x.textBaseline='alphabetic';
    x.shadowColor='rgba(0,0,0,0.45)';x.shadowBlur=12;x.shadowOffsetY=2;
    lines.forEach((ln,i)=>x.fillText(ln,px+padIn,titleStart+i*lineH));
    x.restore();

    // Date & Sangh inside photo footer
    drawMetaStrip(px+padIn,metaY,titleMaxW,'rgba(255,244,224,0.94)','#ffd278');
    x.restore();

    // Crisp gold-cream border around photo frame
    rrect(px,py,pw,ph,pr);
    x.strokeStyle=T.dark?'rgba(245,197,85,0.45)':'rgba(234,210,158,0.9)';
    x.lineWidth=2;x.stroke();

    cursorY=py+ph+22;
  }else{
    // Graphic Sunrise / Royal / Ivory Editorial Hero
    const heroH=428;
    const hg=x.createLinearGradient(0,0,W,heroH);
    hg.addColorStop(0,T.heroStops[0]);
    hg.addColorStop(0.42,T.heroStops[1]);
    hg.addColorStop(0.78,T.heroStops[2]);
    hg.addColorStop(1,T.heroStops[3]);

    x.save();
    if(D.theme==='sunrise'){
      x.beginPath();
      x.moveTo(0,0);x.lineTo(W,0);x.lineTo(W,heroH-16);
      x.quadraticCurveTo(W*0.5,heroH+22,0,heroH-16);
      x.closePath();
      x.fillStyle=hg;x.fill();
      x.clip();
      drawHorizonScene(heroH+10);
      // Warm golden highlight line along the bottom curve
      x.beginPath();
      x.moveTo(0,heroH-18);
      x.quadraticCurveTo(W*0.5,heroH+20,W,heroH-18);
      x.strokeStyle='rgba(255,217,112,0.75)';
      x.lineWidth=4;x.stroke();
    }else{
      x.save();
      rrect(28,28,W-56,heroH-28,12);
      x.clip();
      x.fillStyle=hg;
      x.fillRect(28,28,W-56,heroH-28);
      drawHorizonScene(heroH);
      x.restore();
      // Ornamental hero bottom divider
      const dg=x.createLinearGradient(PAD,0,W-PAD,0);
      dg.addColorStop(0,'rgba(218,162,56,0.12)');
      dg.addColorStop(0.5,D.theme==='royal'?'rgba(245,197,85,0.58)':'rgba(184,50,6,0.38)');
      dg.addColorStop(1,'rgba(218,162,56,0.12)');
      x.strokeStyle=dg;x.lineWidth=2;
      x.beginPath();x.moveTo(PAD,heroH-1);x.lineTo(W-PAD,heroH-1);x.stroke();
    }
    x.restore();

    // Top bar
    drawBrandTopBar(74,true);

    // Status Eyebrow Pill
    const statusLabel=(D.labels.statusBadge||'VIHAR SEVA').toUpperCase();
    drawPillBadge(PAD,132,statusLabel,{
      bg:T.statusBg,
      stroke:T.statusStroke,
      color:T.statusText,
      font:'700 17px '+UI,
      tracking:2.2,
      padX:18,
      h:36,
      check:D.status==='completed',
      star:D.status==='planned',
      dotColor:D.status==='active'?(D.theme==='ivory'?'#cc3a05':'#ffd900'):null,
    });

    // Editorial Display Title (keeps clear of right-side sun/temple artwork!)
    const titleMaxW=740;
    let titleSize=56;
    x.font='700 '+titleSize+'px '+DISPLAY;
    let lines=wrapLines(D.title,titleMaxW,2);
    if(lines.length>=2&&D.title.length>34){
      titleSize=48;x.font='700 '+titleSize+'px '+DISPLAY;
      lines=wrapLines(D.title,titleMaxW,2);
    }
    if(lines.length>=2&&D.title.length>56){
      titleSize=42;x.font='700 '+titleSize+'px '+DISPLAY;
      lines=wrapLines(D.title,titleMaxW,2);
    }
    const lineH=Math.round(titleSize*1.18);
    const titleStartY=lines.length===1?254:238;

    x.save();
    x.font='700 '+titleSize+'px '+DISPLAY;
    x.fillStyle=T.heroText;
    x.textBaseline='alphabetic';
    if(D.theme!=='ivory'){
      x.shadowColor='rgba(40,10,2,0.30)';x.shadowBlur=14;x.shadowOffsetY=3;
    }
    lines.forEach((ln,i)=>x.fillText(ln,PAD,titleStartY+i*lineH));
    x.restore();

    // Date & Organising Sangh Strip
    const metaY=lines.length===1?338:366;
    const metaIconColor=D.theme==='sunrise'?'#ffd87a':D.theme==='royal'?'#f5c555':T.accent;
    drawMetaStrip(PAD,metaY,740,T.heroSub,metaIconColor);

    cursorY=heroH+26;
  }

  // Decorative architectural double border on Royal & Ivory themes (and subtle inner frame on Sunrise)
  if(D.theme==='royal'||D.theme==='ivory'){
    const m1=20,m2=28;
    rrect(m1,m1,W-m1*2,H-m1*2-14,18);
    x.strokeStyle=T.frameOuter;x.lineWidth=1.8;x.stroke();
    rrect(m2,m2,W-m2*2,H-m2*2-14,12);
    x.strokeStyle=T.frameInner;x.lineWidth=1;x.stroke();
    const flColor=D.theme==='royal'?'#f4c454':'#c98a18';
    const flAlpha=D.theme==='royal'?0.65:0.55;
    drawCornerFiligree(26,26,34,1,1,flColor,flAlpha);
    drawCornerFiligree(W-26,26,34,-1,1,flColor,flAlpha);
    drawCornerFiligree(26,H-40,34,1,-1,flColor,flAlpha);
    drawCornerFiligree(W-26,H-40,34,-1,-1,flColor,flAlpha);
  }

  // 2b. Sadhu Ji & Sadhvi Ji Honor Section (strictly separate cards)
  function drawFullSaintCard(label,name,count,countBadge){
    const cardH=74;
    drawCard(PAD,cursorY,INNER,cardH,20,T.cardBg,T.cardStroke,1.5,true);
    const midY=cursorY+cardH/2;

    // Subtle gold/saffron left accent bar
    rrect(PAD+12,cursorY+12,6,cardH-24,3);
    x.fillStyle=D.theme==='royal'?T.gold:T.accent;
    x.fill();

    // Left circular lotus medallion (r = 22)
    const medCx=PAD+52;
    x.save();
    x.beginPath();x.arc(medCx,midY,22,0,Math.PI*2);
    x.fillStyle=D.theme==='royal'?'rgba(245,197,85,0.14)':T.goldSoft;
    x.fill();
    x.strokeStyle=D.theme==='royal'?'rgba(245,197,85,0.42)':'#e8be66';
    x.lineWidth=1.4;x.stroke();
    drawLotus(medCx,midY,25,D.theme==='royal'?'#f7cf6c':T.accent,1.8);
    x.restore();

    // High-contrast right count pill badge when name & count are both present
    const showPill=count>0&&!!name&&!!countBadge;
    let pillReserved=0;
    if(showPill){
      x.save();
      x.font='700 18px '+UI;
      const pillText=truncateText(countBadge,240);
      const tw=x.measureText(pillText).width;
      const pillW=tw+36;
      const pillH=38;
      const pillX=PAD+INNER-24-pillW;
      const pillY=midY-pillH/2;
      rrect(pillX,pillY,pillW,pillH,pillH/2);
      x.fillStyle=D.theme==='royal'?'rgba(245,197,85,0.16)':T.goldSoft;
      x.fill();
      x.strokeStyle=T.gold;
      x.lineWidth=1.5;x.stroke();
      x.fillStyle=D.theme==='royal'?'#f8d47c':T.accent;
      x.textBaseline='middle';
      x.textAlign='center';
      x.fillText(pillText,pillX+pillW/2,midY+1);
      x.restore();
      pillReserved=pillW+20;
    }

    // Tracked eyebrow + main name (or count badge if name is absent)
    const textX=PAD+88;
    const textMaxW=Math.max(120,INNER-88-24-pillReserved);
    const mainLine=name||countBadge;
    x.save();
    x.textBaseline='alphabetic';
    x.textAlign='left';
    x.font='700 13px '+UI;
    x.fillStyle=T.faint;
    drawTracked(label.toUpperCase(),textX,cursorY+25,1.8,'left');
    x.font='700 26px '+DISPLAY;
    x.fillStyle=T.ink;
    x.fillText(truncateText(mainLine,textMaxW),textX,cursorY+56);
    x.restore();

    cursorY+=cardH+16;
  }

  function drawHalfSaintCard(bx,colW,cardH,label,name,count,countBadge){
    drawCard(bx,cursorY,colW,cardH,20,T.cardBg,T.cardStroke,1.5,true);
    const midY=cursorY+cardH/2;

    // Saffron/gold left accent bar
    rrect(bx+10,cursorY+12,5,cardH-24,2.5);
    x.fillStyle=D.theme==='royal'?T.gold:T.accent;
    x.fill();

    // Circular lotus medallion
    const medCx=bx+45;
    x.save();
    x.beginPath();x.arc(medCx,midY,20,0,Math.PI*2);
    x.fillStyle=D.theme==='royal'?'rgba(245,197,85,0.14)':T.goldSoft;
    x.fill();
    x.strokeStyle=D.theme==='royal'?'rgba(245,197,85,0.42)':'#e8be66';
    x.lineWidth=1.4;x.stroke();
    drawLotus(medCx,midY,22,D.theme==='royal'?'#f7cf6c':T.accent,1.8);
    x.restore();

    const contentX=bx+76;
    const contentW=colW-76-18;
    const topMidY=cursorY+25;

    // Top-right count pill badge when name & count are both present
    const showPill=count>0&&!!name&&!!countBadge;
    let pillReserved=0;
    if(showPill){
      x.save();
      x.font='700 14px '+UI;
      const pillText=truncateText(countBadge,175);
      const pillW=x.measureText(pillText).width+24;
      const pillH=26;
      const pillX=bx+colW-18-pillW;
      const pillY=topMidY-pillH/2;
      rrect(pillX,pillY,pillW,pillH,pillH/2);
      x.fillStyle=D.theme==='royal'?'rgba(245,197,85,0.16)':T.goldSoft;
      x.fill();
      x.strokeStyle=T.gold;
      x.lineWidth=1.3;x.stroke();
      x.fillStyle=D.theme==='royal'?'#f8d47c':T.accent;
      x.textBaseline='middle';
      x.textAlign='center';
      x.fillText(pillText,pillX+pillW/2,topMidY+1);
      x.restore();
      pillReserved=pillW+10;
    }

    // Top-left eyebrow + bottom bold name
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

    x.font='700 23px '+DISPLAY;
    x.fillStyle=T.ink;
    x.textBaseline='alphabetic';
    x.fillText(truncateText(mainLine,contentW),contentX,cursorY+66);
    x.restore();
  }

  if(hasSadhu&&hasSadhvi){
    const gap=16;
    const colW=(INNER-gap)/2;
    const cardH=86;
    drawHalfSaintCard(PAD,colW,cardH,D.labels.sadhuLabel,D.sadhuName,D.sadhuCount,D.labels.sadhuCountBadge);
    drawHalfSaintCard(PAD+colW+gap,colW,cardH,D.labels.sadhviLabel,D.sadhviName,D.sadhviCount,D.labels.sadhviCountBadge);
    cursorY+=cardH+16;
  }else if(hasSadhu){
    drawFullSaintCard(D.labels.sadhuLabel,D.sadhuName,D.sadhuCount,D.labels.sadhuCountBadge);
  }else if(hasSadhvi){
    drawFullSaintCard(D.labels.sadhviLabel,D.sadhviName,D.sadhviCount,D.labels.sadhviCountBadge);
  }

  // 3. Visual Journey Route Showcase Card
  const routeH=hasPhoto?104:112;
  drawCard(PAD,cursorY,INNER,routeH,22,T.cardBg,T.cardStroke,1.5,true);
  if(D.startCity&&D.destination){
    const midY=cursorY+routeH/2;
    const colW=310;
    const leftX=PAD+28;
    const rightX=PAD+INNER-28;

    // From label + city
    x.save();
    x.textBaseline='alphabetic';
    x.font='700 15px '+UI;
    x.fillStyle=T.faint;
    drawTracked(D.labels.from.toUpperCase(),leftX,midY-14,2,'left');
    x.font='700 28px '+UI;
    x.fillStyle=T.ink;
    x.fillText(truncateText(D.startCity,colW),leftX,midY+22);

    // To label + city
    x.font='700 15px '+UI;
    x.fillStyle=T.faint;
    drawTracked(D.labels.to.toUpperCase(),rightX,midY-14,2,'right');
    x.font='700 28px '+UI;
    x.fillStyle=T.ink;
    x.textAlign='right';
    x.fillText(truncateText(D.destination,colW),rightX,midY+22);
    x.restore();

    // Center walking trail + distance pill
    const trailL=PAD+348,trailR=PAD+INNER-348,trailMid=(trailL+trailR)/2;
    x.save();
    x.strokeStyle=T.divider;x.lineWidth=2.5;x.setLineDash([6,7]);
    x.beginPath();x.moveTo(trailL+10,midY);x.lineTo(trailR-14,midY);x.stroke();
    x.setLineDash([]);
    // Origin dot
    x.beginPath();x.arc(trailL+6,midY,7,0,Math.PI*2);
    x.fillStyle=T.accent;x.fill();
    // Destination arrow tip
    x.fillStyle=T.green;
    x.beginPath();
    x.moveTo(trailR-2,midY);x.lineTo(trailR-16,midY-8);x.lineTo(trailR-16,midY+8);
    x.closePath();x.fill();

    // Distance pill centered on the trail
    const kmStr=D.distanceKm>0?(Number.isInteger(D.distanceKm)?String(D.distanceKm):D.distanceKm.toFixed(1))+' '+D.labels.kmUnit:D.labels.route;
    x.font='700 21px '+UI;
    const kmW=x.measureText(kmStr).width;
    const badgeW=Math.min(trailR-trailL-44,kmW+68);
    const badgeH=44;
    rrect(trailMid-badgeW/2,midY-badgeH/2,badgeW,badgeH,22);
    x.fillStyle=D.theme==='royal'?'rgba(245,197,85,0.16)':T.goldSoft;
    x.fill();
    x.strokeStyle=D.theme==='royal'?'rgba(245,197,85,0.48)':'#e8be66';
    x.lineWidth=1.5;x.stroke();
    drawFootstepsIcon(trailMid-badgeW/2+26,midY+1,18,T.accent);
    x.fillStyle=D.theme==='royal'?'#f8d47c':T.accent;
    x.textBaseline='middle';
    x.textAlign='left';
    x.fillText(truncateText(kmStr,badgeW-52),trailMid-badgeW/2+44,midY+1);
    x.restore();
  }else{
    // Legacy fallback: single route string inside the styled route card
    const midY=cursorY+routeH/2;
    x.save();
    x.beginPath();x.arc(PAD+50,midY,24,0,Math.PI*2);
    x.fillStyle=T.goldSoft;x.fill();
    drawFootstepsIcon(PAD+50,midY+1,22,T.accent);
    x.textBaseline='alphabetic';
    x.font='700 15px '+UI;x.fillStyle=T.faint;
    drawTracked(D.labels.route.toUpperCase(),PAD+90,midY-12,2,'left');
    x.font='700 27px '+UI;x.fillStyle=T.ink;
    x.fillText(truncateText(D.route,INNER-120),PAD+90,midY+22);
    x.restore();
  }

  cursorY+=routeH+20;

  // 4. Three Sculptural Stat Cards
  const statH=hasPhoto?136:146;
  const statGap=20;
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
      cardTint:D.theme==='royal'?'rgba(74,222,128,0.06)':'#f8fdf9',
      border:T.greenBorder,
      icon:'check',
    },
    {
      value:D.absent,
      label:D.labels.absent,
      color:allPresent?T.gold:T.red,
      accent:allPresent?T.gold:T.red,
      tint:allPresent?T.goldSoft:T.redBg,
      cardTint:allPresent?(D.theme==='royal'?'rgba(245,197,85,0.05)':'#fffcf2'):T.cardBg,
      border:allPresent?(D.theme==='royal'?'rgba(245,197,85,0.34)':'#e8d194'):T.redBorder,
      icon:allPresent?'star':'minus',
    },
  ];

  statItems.forEach((st,i)=>{
    const bx=PAD+i*(statW+statGap);
    drawCard(bx,cursorY,statW,statH,22,st.cardTint,st.border,1.5,true);

    // Top color accent strip
    rrect(bx+22,cursorY+12,52,5,2.5);
    x.fillStyle=st.accent;x.fill();

    // Top-right circular icon medallion
    const icx=bx+statW-40,icy=cursorY+42;
    x.beginPath();x.arc(icx,icy,22,0,Math.PI*2);
    x.fillStyle=st.tint;x.fill();
    if(st.icon==='users')drawUsersIcon(icx,icy,22,st.accent);
    else if(st.icon==='check')drawCheckCircleIcon(icx,icy,21,st.accent);
    else if(st.icon==='star')drawStarIcon(icx,icy,20,st.accent);
    else drawMinusCircleIcon(icx,icy,21,st.accent);

    // Large editorial display numeral (strict alphabetic baseline — zero collision)
    x.save();
    x.textBaseline='alphabetic';
    x.textAlign='left';
    x.fillStyle=st.color;
    x.font='700 '+(hasPhoto?58:64)+'px '+DISPLAY;
    x.fillText(String(st.value),bx+24,cursorY+(hasPhoto?88:96));

    // Uppercase tracked label cleanly below numeral
    x.fillStyle=T.muted;
    x.font='700 18px '+UI;
    drawTracked(st.label.toUpperCase(),bx+24,cursorY+(hasPhoto?118:126),1.8,'left');
    x.restore();
  });

  cursorY+=statH+18;

  // 5. Attendance Progress Bar Strip
  const denom=Math.max(D.registered,D.present,1);
  const ratio=D.registered>0||D.present>0?Math.min(1,D.present/denom):0;
  const pct=Math.round(ratio*100);
  x.save();
  x.textBaseline='alphabetic';
  x.font='700 16px '+UI;
  x.fillStyle=T.faint;
  drawTracked(D.labels.attendanceRate.toUpperCase(),PAD+4,cursorY+16,1.8,'left');

  const summaryRight=D.registered>0||D.present>0
    ?pct+'% · '+D.present+' / '+Math.max(D.registered,D.present)+' '+D.labels.people
    :'0 '+D.labels.people;
  x.font='700 18px '+UI;
  x.fillStyle=allPresent?T.green:T.ink;
  x.textAlign='right';
  x.fillText(summaryRight,W-PAD-4,cursorY+16);
  x.restore();

  const barY=cursorY+26,barH=10;
  rrect(PAD,barY,INNER,barH,5);
  x.fillStyle=T.trackBg;x.fill();
  if(ratio>0){
    const fillW=Math.max(16,INNER*ratio);
    const pg=x.createLinearGradient(PAD,barY,PAD+fillW,barY);
    if(D.theme==='royal'){
      pg.addColorStop(0,'#2eb872');pg.addColorStop(1,'#f5c555');
    }else{
      pg.addColorStop(0,'#146c43');pg.addColorStop(0.75,'#289460');pg.addColorStop(1,'#e89a18');
    }
    rrect(PAD,barY,fillW,barH,5);
    x.fillStyle=pg;x.fill();
  }

  cursorY=barY+barH+20;

  // 6. Sevak Attendance Roll Panel (Strictly bounded above footer!)
  const footerLineY=H-116;
  const rollBottom=footerLineY-22;
  const rollH=rollBottom-cursorY;
  drawCard(PAD,cursorY,INNER,rollH,24,T.rollBg,T.rollStroke,1.5,true);

  const rollPadX=28,rollPadY=22;
  const rollInnerW=INNER-rollPadX*2;
  let ry=cursorY+rollPadY;

  function drawSectionHeader(py,title,count,dotColor,badgeBg,badgeFg){
    x.save();
    x.beginPath();x.arc(PAD+rollPadX+7,py+12,6,0,Math.PI*2);
    x.fillStyle=dotColor;x.fill();
    x.textBaseline='middle';
    x.font='700 19px '+UI;
    x.fillStyle=T.ink;
    drawTracked(title.toUpperCase(),PAD+rollPadX+24,py+13,1.8,'left');
    const titleW=measureTracked(title.toUpperCase(),1.8);
    // Count badge pill
    const cntStr=String(count);
    x.font='700 16px '+UI;
    const cw=Math.max(32,x.measureText(cntStr).width+18);
    const bx=PAD+rollPadX+24+titleW+12;
    rrect(bx,py,cw,26,13);
    x.fillStyle=badgeBg;x.fill();
    x.fillStyle=badgeFg;x.textAlign='center';
    x.fillText(cntStr,bx+cw/2,py+14);
    x.restore();
    return py+38;
  }

  function layoutChipRows(names,maxRows,cfg){
    if(!names.length||maxRows<=0)return {rows:[],overflow:0};
    x.font=cfg.font;
    const rows=[[]];
    let rowW=0;
    let placed=0;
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
        const used=lastRow.reduce((s,c)=>s+c.w,0)+Math.max(0,lastRow.length-1)*cfg.gapX;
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

  // Budget rows between Present & Absent so nothing can ever overflow the panel!
  const usableRollH=rollBottom-rollPadY-ry;
  const hasAbsent=D.absentNames.length>0;
  const celebrateFull=D.absentNames.length===0&&D.presentNames.length>0&&D.absent===0;
  const roomy=D.presentNames.length>0&&D.presentNames.length<=12&&!hasPhoto&&!hasSaintStrip;

  const presentCfg={
    h:roomy?46:42,gapX:roomy?12:10,gapY:roomy?13:10,padL:roomy?46:43,padR:roomy?20:18,maxChipTextW:250,avatar:true,
    font:roomy?'600 21px '+UI:'600 20px '+UI,
    moreFont:'700 18px '+UI,
    bg:T.greenBg,
    border:T.greenBorder,
    text:T.ink,
    avatarBg:D.theme==='royal'?'rgba(74,222,128,0.22)':T.green,
    avatarText:D.theme==='royal'?'#86efac':'#ffffff',
    moreBg:D.theme==='royal'?'rgba(245,197,85,0.16)':T.goldSoft,
    moreBorder:D.theme==='royal'?'rgba(245,197,85,0.45)':'#e4be6c',
    moreText:D.theme==='royal'?'#f8d47c':T.accent,
  };
  const absentCfg={
    h:roomy?40:36,gapX:10,gapY:8,padL:28,padR:16,maxChipTextW:220,avatar:false,
    font:roomy?'500 19px '+UI:'500 18px '+UI,
    moreFont:'700 17px '+UI,
    bg:T.redBg,
    border:T.redBorder,
    text:T.muted,
    dotColor:T.red,
    moreBg:T.redBg,
    moreBorder:T.redBorder,
    moreText:T.red,
  };

  let absentReserve=0;
  let maxAbsentRows=0;
  if(hasAbsent){
    // Check if absent fits in 1 row or needs 2 rows
    const probe=layoutChipRows(D.absentNames,2,absentCfg);
    maxAbsentRows=probe.rows.length>1?2:1;
    // Only take 2 rows for absent if Present still gets at least 2 full rows
    const twoRowCost=20+36+2*absentCfg.h+absentCfg.gapY;
    const oneRowCost=20+36+absentCfg.h;
    if(maxAbsentRows===2&&usableRollH-twoRowCost>=38+2*presentCfg.h+presentCfg.gapY){
      absentReserve=twoRowCost;
    }else{
      maxAbsentRows=1;
      absentReserve=oneRowCost;
    }
  }else if(celebrateFull){
    absentReserve=64;
  }

  const presentAvailH=Math.max(54,usableRollH-absentReserve-38);
  const maxPresentRows=Math.max(1,Math.floor((presentAvailH+presentCfg.gapY)/(presentCfg.h+presentCfg.gapY)));

  ry=drawSectionHeader(ry,D.labels.presentHeading,D.present,T.green,T.greenBg,T.green);
  if(D.presentNames.length>0){
    const laid=layoutChipRows(D.presentNames,maxPresentRows,presentCfg);
    ry=drawChipRows(ry,laid.rows,presentCfg);
  }else if(!hasAbsent){
    const emptyCy=ry+(rollBottom-rollPadY-ry)/2-14;
    x.beginPath();x.arc(W/2,emptyCy,32,0,Math.PI*2);
    x.fillStyle=D.theme==='royal'?'rgba(245,197,85,0.10)':T.goldSoft;x.fill();
    drawLotus(W/2,emptyCy,34,T.accent,1.7);
    x.save();
    x.font='500 22px '+UI;x.fillStyle=T.faint;x.textBaseline='top';x.textAlign='center';
    x.fillText(D.labels.nonePresent,W/2,emptyCy+46);
    x.restore();
    ry=rollBottom-rollPadY;
  }else{
    x.save();
    x.font='500 22px '+UI;x.fillStyle=T.faint;x.textBaseline='top';
    x.fillText(D.labels.nonePresent,PAD+rollPadX,ry+6);
    x.restore();
    ry+=46;
  }

  if(hasAbsent){
    const divY=Math.min(rollBottom-rollPadY-absentReserve+10,ry+8);
    x.save();
    x.strokeStyle=T.divider;x.lineWidth=1.2;
    x.beginPath();x.moveTo(PAD+rollPadX,divY);x.lineTo(W-PAD-rollPadX,divY);x.stroke();
    x.restore();
    let ay=divY+14;
    ay=drawSectionHeader(ay,D.labels.absentHeading,D.absent,T.red,T.redBg,T.red);
    const laidA=layoutChipRows(D.absentNames,maxAbsentRows,absentCfg);
    drawChipRows(ay,laidA.rows,absentCfg);
  }else if(celebrateFull){
    const banY=Math.min(rollBottom-rollPadY-50,ry+18);
    rrect(PAD+rollPadX,banY,rollInnerW,50,14);
    x.fillStyle=T.greenBg;x.fill();
    x.strokeStyle=T.greenBorder;x.lineWidth=1.3;x.stroke();
    drawStarIcon(PAD+rollPadX+24,banY+25,16,T.green);
    x.save();
    x.font='700 20px '+UI;x.fillStyle=T.green;x.textBaseline='middle';
    x.fillText(truncateText(D.labels.fullAttendance,rollInnerW-58),PAD+rollPadX+44,banY+26);
    x.restore();
  }

  // 7. Editorial Footer with Ornamental Center Diamond
  const footPad=D.theme==='royal'||D.theme==='ivory'?PAD+6:PAD;
  x.save();
  x.strokeStyle=T.divider;x.lineWidth=1.5;
  x.beginPath();x.moveTo(footPad,footerLineY);x.lineTo(W/2-18,footerLineY);x.stroke();
  x.beginPath();x.moveTo(W/2+18,footerLineY);x.lineTo(W-footPad,footerLineY);x.stroke();
  drawStarIcon(W/2,footerLineY,14,T.gold);
  x.restore();

  const footMidY=footerLineY+50;
  drawLotus(footPad+16,footMidY,26,T.accent,1.9);
  x.save();
  x.textBaseline='middle';
  x.font='800 23px '+UI;x.fillStyle=T.ink;
  drawTracked('VIHAR HUB',footPad+40,footMidY+1,2.2,'left');
  const brandW=measureTracked('VIHAR HUB',2.2);
  const footNote=D.sanghName||D.labels.tagline;
  if(footNote){
    x.font='500 20px '+UI;x.fillStyle=T.faint;
    x.fillText('·  '+truncateText(footNote,410),footPad+40+brandW+14,footMidY+1);
  }
  x.font='italic 600 24px '+DISPLAY;
  x.fillStyle=T.accent;
  x.textAlign='right';
  x.fillText(D.labels.jai,W-footPad,footMidY+1);
  x.restore();

  // 8. Signature Mistral / Vihar Hub Sunset Stripe along bottom edge
  const stripeH=16,stripeY=H-stripeH;
  const sg=x.createLinearGradient(0,0,W,0);
  sg.addColorStop(0,'#8c1d04');
  sg.addColorStop(0.22,'#cc3a05');
  sg.addColorStop(0.48,'#fa520f');
  sg.addColorStop(0.72,'#ff8105');
  sg.addColorStop(0.88,'#ffb83e');
  sg.addColorStop(1,'#ffd900');
  x.fillStyle=sg;
  x.fillRect(0,stripeY,W,stripeH);
  x.restore();

  const cacheKey=D.theme+':'+(D.showPhoto?'1':'0');
  try{
    const mime=hasPhoto?'image/jpeg':'image/png';
    const dataUrl=hasPhoto?c.toDataURL('image/jpeg',0.95):c.toDataURL('image/png');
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

let cachedPhotoImg=null;
let photoLoadState=D.photoDataUrl?'idle':'none';
let photoWaiters=[];

function ensurePhotoLoaded(cb){
  if(!D.photoDataUrl||photoLoadState==='error'||photoLoadState==='none'){
    cb(null);
    return;
  }
  if(photoLoadState==='loaded'){
    cb(cachedPhotoImg);
    return;
  }
  photoWaiters.push(cb);
  if(photoLoadState==='loading')return;
  photoLoadState='loading';
  const img=new Image();
  img.onload=()=>{
    cachedPhotoImg=img;
    photoLoadState='loaded';
    const list=photoWaiters;
    photoWaiters=[];
    for(let i=0;i<list.length;i++)list[i](img);
  };
  img.onerror=()=>{
    cachedPhotoImg=null;
    photoLoadState='error';
    const list=photoWaiters;
    photoWaiters=[];
    for(let i=0;i<list.length;i++)list[i](null);
  };
  img.src=D.photoDataUrl;
}

let activeRid='';
window.__renderPoster=function(theme,showPhoto,rid){
  const nextTheme=PALETTES[theme]?theme:'sunrise';
  const nextRid=String(rid??'');
  activeRid=nextRid;
  D.theme=nextTheme;
  D.showPhoto=!!showPhoto;
  D.renderId=nextRid;
  T=PALETTES[D.theme]||PALETTES.sunrise;
  if(D.showPhoto&&D.photoDataUrl){
    ensurePhotoLoaded(img=>{
      if(activeRid!==nextRid)return;
      render(img);
    });
  }else{
    render(null);
  }
};

if(D.photoDataUrl){
  ensurePhotoLoaded(()=>{});
}
send({type:'ready'});
if(${autoRender ? 'true' : 'false'}){
  window.__renderPoster(D.theme,D.showPhoto,D.renderId);
}
</script>`;
}

export const PosterSheet = React.memo(function PosterSheet({ visible, poster, photoSource, onClose }) {
  const { t } = useI18n();
  const reduced = useReducedMotion();
  const { width: screenW, height: screenH, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const stackThemes = screenW / fontScale < 330;
  const [theme, setTheme] = useState('sunrise');
  const [includePhoto, setIncludePhoto] = useState(true);
  const [photoDataUrl, setPhotoDataUrl] = useState(null);
  const [photoSettled, setPhotoSettled] = useState(true);
  const [rendered, setRendered] = useState(null); // { data, mime }
  const [rendering, setRendering] = useState(false);
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);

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
    setIncludePhoto(true);
    if (!photoUri) {
      setPhotoDataUrl(null);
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
  }, [visible, photoUri, photoAuth]);

  const posterKey = visible && poster ? JSON.stringify(poster) : '';

  // Build base HTML ONCE per open poster + photoDataUrl (never rebuilt on theme
  // or includePhoto toggle). The WebView stays mounted and redraws via
  // window.__renderPoster(...) using its in-memory cached Image object.
  const baseSpec = useMemo(() => {
    if (!visible || !posterKey || !photoSettled) return null;
    sessionSeqRef.current += 1;
    const sessionId = String(sessionSeqRef.current);
    return {
      sessionId,
      html: posterHtml(JSON.parse(posterKey), {
        theme: 'sunrise',
        showPhoto: !!photoDataUrl,
        photoDataUrl: photoDataUrl || '',
        sessionId,
        autoRender: false,
      }),
    };
  }, [visible, posterKey, photoSettled, photoDataUrl]);

  const webViewSource = useMemo(
    () => (baseSpec?.html ? { html: baseSpec.html } : null),
    [baseSpec],
  );

  const injectPosterRender = useCallback((nextTheme, nextShowPhoto, rid) => {
    const safeTheme = VALID_THEMES.includes(nextTheme) ? nextTheme : 'sunrise';
    const script =
      `if(window.__renderPoster){window.__renderPoster(${JSON.stringify(safeTheme)},${nextShowPhoto ? 'true' : 'false'},${JSON.stringify(rid)});}true;`;
    webViewRef.current?.injectJavaScript(script);
  }, []);

  // Reset per-poster render cache and WebView readiness whenever the base
  // poster identity or photo payload changes.
  useEffect(() => {
    renderCacheRef.current.clear();
    webViewReadyRef.current = false;
    pendingRenderRef.current = null;
    activeRenderIdRef.current = '';
    activeSessionRef.current = baseSpec?.sessionId || '';
    if (!baseSpec) {
      setRendered(null);
      setRendering(false);
    }
  }, [baseSpec]);

  const effectiveShowPhoto = includePhoto && !!photoDataUrl;

  // Serve cached theme/photo combinations instantaneously (0ms, zero WebView work),
  // otherwise dispatch an in-place canvas redraw to the persistent WebView.
  useEffect(() => {
    if (!visible || !baseSpec) return;
    const cacheKey = `${theme}:${effectiveShowPhoto ? '1' : '0'}`;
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
      injectPosterRender(theme, effectiveShowPhoto, rid);
    } else {
      pendingRenderRef.current = { theme, showPhoto: effectiveShowPhoto, rid };
    }
  }, [visible, baseSpec, theme, effectiveShowPhoto, injectPosterRender]);

  const handleWebViewMessage = useCallback(event => {
    try {
      const payload = JSON.parse(event.nativeEvent.data);
      if (payload.session && payload.session !== activeSessionRef.current) return;
      if (payload.type === 'ready') {
        webViewReadyRef.current = true;
        const pending = pendingRenderRef.current;
        if (pending) {
          pendingRenderRef.current = null;
          injectPosterRender(pending.theme, pending.showPhoto, pending.rid);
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

  const previewHeight = Math.max(240, Math.min(Math.round(screenH * 0.48), 440));

  const run = useCallback(async mode => {
    if (!rendered?.data || busy) return;
    setBusy(true);
    setStatus(null);
    let uri = null;
    try {
      const base64 = rendered.data.split(',')[1];
      const isPng = rendered.mime === 'image/png';
      uri = await writeBase64Image(base64, isPng ? 'png' : 'jpg');
      if (mode === 'share') {
        const shared = await shareImage(uri, isPng ? 'image/png' : 'image/jpeg', t('poster_share'));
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
      if (mode === 'save' && uri) {
        await deleteTempFile(uri);
      }
      setBusy(false);
    }
  }, [rendered, busy, t]);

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
            <Text style={s.title} accessibilityRole="header">{t('poster_card_title')}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('cancel')}
              hitSlop={HIT_SLOP}
              onPress={onClose}
              style={({ pressed }) => [s.close, pressed && s.pressed]}
            >
              <Ionicons name="close" size={28} color={COLORS.ink} />
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} bounces={false} contentContainerStyle={s.scrollBody}>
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

            <View style={[s.previewWrap, { height: previewHeight }]}>
              {rendered?.data ? (
                <Image
                  source={{ uri: rendered.data }}
                  style={s.previewImage}
                  contentFit="contain"
                  transition={reduced ? 0 : 150}
                  accessibilityLabel={t('poster_card_title')}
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

            {!!status && (
              <Text accessibilityRole={status.ok ? undefined : 'alert'} accessibilityLiveRegion="polite"
                style={[s.note, status.ok ? s.noteOk : s.noteError]}>{status.text}</Text>
            )}

            <PrimaryButton icon="download-outline" title={busy ? t('please_wait') : t('poster_download')}
              disabled={!rendered?.data || busy || rendering} onPress={handleSave} />
            <SecondaryButton icon="share-outline" title={t('poster_share')}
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
  scrollBody: { gap: 12, paddingBottom: 4 },
  themeRow: { flexDirection: 'row', gap: 8 },
  themeRowWrap: { flexWrap: 'wrap' },
  themePill: {
    flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingHorizontal: 10, paddingVertical: 10, borderRadius: 10,
    backgroundColor: COLORS.card, borderWidth: 1.5, borderColor: COLORS.border,
  },
  themePillStacked: { flexGrow: 1, flexBasis: '46%' },
  themePillActive: { borderColor: COLORS.primaryDeep, backgroundColor: COLORS.creamDeep },
  swatch: { width: 16, height: 16, borderRadius: 8, borderWidth: 2 },
  themeLabel: { fontFamily: FONTS.bold, fontSize: 15, color: COLORS.muted, flexShrink: 1 },
  themeLabelActive: { color: COLORS.ink },
  photoToggle: {
    minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingHorizontal: 14, paddingVertical: 12, borderRadius: 10,
    backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border,
  },
  photoToggleActive: { borderColor: COLORS.primaryDeep, backgroundColor: COLORS.cream },
  photoToggleText: { flex: 1, fontFamily: FONTS.medium, fontSize: 16, color: COLORS.ink },
  previewWrap: {
    width: '100%', alignItems: 'center', justifyContent: 'center',
    borderRadius: 16, overflow: 'hidden', backgroundColor: COLORS.creamDeep,
    borderWidth: 1, borderColor: COLORS.border,
  },
  previewImage: { width: '100%', height: '100%' },
  previewPlaceholder: { alignItems: 'center', justifyContent: 'center', gap: 12 },
  previewOverlay: {
    ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(20,14,10,0.32)',
    alignItems: 'center', justifyContent: 'center',
  },
  loadingText: { fontFamily: FONTS.medium, fontSize: 16, color: COLORS.muted },
  note: { fontFamily: FONTS.medium, fontSize: 16, lineHeight: 22, padding: 12, borderRadius: 10 },
  noteOk: { backgroundColor: COLORS.greenBg, color: COLORS.green },
  noteError: { backgroundColor: COLORS.redBg, color: COLORS.red },
  hidden: { width: 1, height: 1, opacity: 0, position: 'absolute', bottom: 0, left: 0 },
});
