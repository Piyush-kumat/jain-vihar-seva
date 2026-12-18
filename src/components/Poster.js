import Text from './AppText';
import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, Modal, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, FONTS } from '../theme';
import { useApp } from '../store/AppContext';
import { PrimaryButton, SecondaryButton } from './ui';
import { saveImageToGallery, shareImage, writeBase64Image } from '../services/media';

// A square 1080×1080 poster the admin can post to Instagram or WhatsApp after
// a Vihar: who was present, who was absent, and the route. Drawn on a canvas
// inside a WebView so the PNG comes out at full resolution without shipping a
// screenshot library; the app only receives the finished image.
const W = 1080;

const clean = (value, max) => {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;
};

// JSON for embedding inside <script>; escape "<" so user text can never close
// the script tag.
const js = value => JSON.stringify(value).replace(/</g, '\\u003c');

export function posterHtml(poster) {
  const data = {
    title: clean(poster.title, 90),
    route: clean(poster.route, 90),
    dates: clean(poster.dates, 60),
    registered: Number(poster.registered) || 0,
    present: Number(poster.present) || 0,
    absent: Number(poster.absent) || 0,
    presentNames: (poster.presentNames || []).map(name => clean(name, 40)),
    absentNames: (poster.absentNames || []).map(name => clean(name, 40)),
    labels: {
      jai: clean(poster.labels?.jai, 30),
      registered: clean(poster.labels?.registered, 20),
      present: clean(poster.labels?.present, 20),
      absent: clean(poster.labels?.absent, 20),
      people: clean(poster.labels?.people, 20),
      nonePresent: clean(poster.labels?.nonePresent, 60),
      brand: 'Vihar Hub',
    },
  };
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;background:#fffaeb}canvas{display:block;width:100%;height:auto}</style>
<canvas id="c" width="${W}" height="${W}"></canvas>
<script>
const D=${js(data)};
const c=document.getElementById('c'),x=c.getContext('2d');
const FONT='system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",sans-serif';
const INK='#1f1f1f',MUTED='#4a4a4a',BRAND='#cc3a05',CREAM='#fffaeb',CREAM_DEEP='#fff0c2',GREEN='#216344',RED='#a62d0a',LINE='#e6d5a8';
x.fillStyle=CREAM;x.fillRect(0,0,${W},${W});

// Header band
x.fillStyle=BRAND;x.fillRect(0,0,${W},142);
x.fillStyle='#ffffff';x.font='700 26px '+FONT;
x.textBaseline='middle';
x.fillText('VIHAR HUB',64,72);
x.textAlign='right';x.font='500 30px '+FONT;
x.fillText(D.labels.jai,${W}-64,72);
x.textAlign='left';

// Title, wrapped to two lines
let y=232;
x.fillStyle=INK;x.font='700 58px '+FONT;
const words=D.title.split(' ');let line='',lines=[];
for(const word of words){
  const next=line?line+' '+word:word;
  if(x.measureText(next).width>${W}-128&&line){lines.push(line);line=word;}else{line=next;}
}
if(line)lines.push(line);
for(const entry of lines.slice(0,2)){x.fillText(entry,64,y);y+=70;}
if(lines.length>2){/* the ellipsis in clean() already marks truncation */}
y+=6;
x.fillStyle=MUTED;x.font='500 32px '+FONT;
x.fillText(D.route,64,y);y+=46;
x.font='400 30px '+FONT;
x.fillStyle='#6a6a6a';
x.fillText(D.dates,64,y);

// Divider
y+=36;
x.strokeStyle=LINE;x.lineWidth=2;x.beginPath();x.moveTo(64,y);x.lineTo(${W}-64,y);x.stroke();

// Three stat blocks
const boxY=y+34,boxH=206,boxW=(${W}-128-48)/3;
const stats=[[D.registered,D.labels.registered,INK],[D.present,D.labels.present,GREEN],[D.absent,D.labels.absent,RED]];
stats.forEach((entry,i)=>{
  const bx=64+i*(boxW+24);
  x.fillStyle='#ffffff';x.strokeStyle=LINE;x.lineWidth=2;
  x.beginPath();
  const r=28;
  x.moveTo(bx+r,boxY);x.lineTo(bx+boxW-r,boxY);x.quadraticCurveTo(bx+boxW,boxY,bx+boxW,boxY+r);
  x.lineTo(bx+boxW,boxY+boxH-r);x.quadraticCurveTo(bx+boxW,boxY+boxH,bx+boxW-r,boxY+boxH);
  x.lineTo(bx+r,boxY+boxH);x.quadraticCurveTo(bx,boxY+boxH,bx,boxY+boxH-r);
  x.lineTo(bx,boxY+r);x.quadraticCurveTo(bx,boxY,bx+r,boxY);
  x.closePath();x.fill();x.stroke();
  x.fillStyle=entry[2];x.font='700 110px '+FONT;
  x.fillText(String(entry[0]),bx+34,boxY+128);
  x.fillStyle=MUTED;x.font='700 26px '+FONT;
  x.fillText(entry[1].toUpperCase(),bx+34,boxY+176);
});

// Names
y=boxY+boxH+64;
function names(list,heading,color,empty){
  x.fillStyle=color;x.font='700 30px '+FONT;
  x.fillText(heading,64,y);y+=44;
  x.fillStyle=INK;x.font='400 28px '+FONT;
  if(!list.length){x.fillStyle='#6a6a6a';x.fillText(empty,64,y);y+=46;return;}
  const text=list.join(' · ');
  const parts=text.split(' ');let row='',rows=[];
  for(const word of parts){
    const next=row?row+' '+word:word;
    if(x.measureText(next).width>${W}-128&&row){rows.push(row);row=word;}else{row=next;}
  }
  if(row)rows.push(row);
  for(const entry of rows.slice(0,3)){x.fillText(entry,64,y);y+=42;}
  if(rows.length>3){x.fillStyle='#6a6a6a';x.fillText('…',64,y);y+=42;}
  y+=8;
}
names(D.presentNames,D.labels.present,GREEN,D.labels.nonePresent);
names(D.absentNames,D.labels.absent,RED,D.labels.nonePresent);

// Footer
const footerY=${W}-64;
x.strokeStyle=LINE;x.lineWidth=2;x.beginPath();x.moveTo(64,footerY-46);x.lineTo(${W}-64,footerY-46);x.stroke();
x.fillStyle=BRAND;x.font='700 28px '+FONT;
x.fillText(D.labels.brand,64,footerY);
x.fillStyle='#6a6a6a';x.font='400 26px '+FONT;
x.textAlign='right';x.fillText(D.labels.jai,${W}-64,footerY);
x.textAlign='left';

const send=payload=>{try{window.ReactNativeWebView.postMessage(JSON.stringify(payload));}catch(e){}};
try{send({type:'png',data:c.toDataURL('image/jpeg',0.92)});}catch(e){send({type:'error'});}
</script>`;
}

export function PosterSheet({ visible, poster, onClose }) {
  const { t } = useApp();
  const html = useMemo(() => (visible && poster ? posterHtml(poster) : ''), [visible, poster]);
  const [image, setImage] = useState(null);
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (!visible) { setImage(null); setStatus(null); setBusy(false); } }, [visible]);

  async function run(mode) {
    if (!image || busy) return;
    setBusy(true);
    setStatus(null);
    try {
      const base64 = image.split(',')[1];
      const uri = await writeBase64Image(base64, 'jpg');
      if (mode === 'share') {
        await shareImage(uri, 'image/jpeg', t('poster_share'));
      } else {
        const saved = await saveImageToGallery(uri);
        if (saved.error === 'permission') throw Object.assign(new Error('permission'), { code: 'permission' });
        setStatus({ ok: true, text: t('poster_saved') });
      }
    } catch (error) {
      setStatus({ ok: false, text: error.code === 'permission' ? t('poster_gallery_permission') : t('poster_failed') });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} transparent>
      <View style={s.backdrop}>
        <View style={s.sheet}>
          <View style={s.head}>
            <Text style={s.title} accessibilityRole="header">{t('poster_card_title')}</Text>
            <Text accessibilityRole="button" accessibilityLabel={t('cancel')} onPress={onClose} style={s.close}>
              <Ionicons name="close" size={28} color={COLORS.ink} />
            </Text>
          </View>

          {image ? (
            <Image source={{ uri: image }} style={s.preview} resizeMode="contain" accessibilityLabel={t('poster_card_title')} />
          ) : (
            <View style={s.previewLoading}>
              <ActivityIndicator color={COLORS.primaryDeep} />
              <Text style={s.loadingText}>{t('poster_creating')}</Text>
            </View>
          )}

          {!!status && (
            <Text accessibilityRole={status.ok ? undefined : 'alert'} accessibilityLiveRegion="polite"
              style={[s.note, status.ok ? s.noteOk : s.noteError]}>{status.text}</Text>
          )}

          <PrimaryButton icon="download-outline" title={busy ? t('please_wait') : t('poster_download')}
            disabled={!image || busy} onPress={() => run('save')} />
          <SecondaryButton icon="share-outline" title={t('poster_share')} disabled={!image || busy}
            onPress={() => run('share')} />

          {!!html && (
            <WebView
              source={{ html }}
              originWhitelist={['*']}
              javaScriptEnabled
              style={s.hidden}
              onMessage={event => {
                try {
                  const payload = JSON.parse(event.nativeEvent.data);
                  if (payload.type === 'png' && payload.data) setImage(payload.data);
                  else setStatus({ ok: false, text: t('poster_failed') });
                } catch { setStatus({ ok: false, text: t('poster_failed') }); }
              }}
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(27,24,18,0.55)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: COLORS.creamLight, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    padding: 20, gap: 12, maxHeight: '94%',
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  title: { flexShrink: 1, fontFamily: FONTS.display, fontSize: 24, lineHeight: 30, color: COLORS.ink },
  close: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  preview: { width: '100%', aspectRatio: 1, borderRadius: 16, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border },
  previewLoading: { width: '100%', aspectRatio: 1, borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: COLORS.card, borderWidth: 1, borderColor: COLORS.border },
  loadingText: { fontFamily: FONTS.medium, fontSize: 16, color: COLORS.muted },
  note: { fontFamily: FONTS.medium, fontSize: 16, lineHeight: 22, padding: 12, borderRadius: 10 },
  noteOk: { backgroundColor: COLORS.greenBg, color: COLORS.green },
  noteError: { backgroundColor: COLORS.redBg, color: COLORS.red },
  hidden: { width: 1, height: 1, opacity: 0, position: 'absolute', bottom: 0, left: 0 },
});