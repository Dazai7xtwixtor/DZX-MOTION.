import React, { useEffect, useState, useRef, useMemo } from 'react';
import {
  View as RNView,
  Text as RNText,
  TextInput as RNTextInput,
  ScrollView as RNScrollView,
  TouchableOpacity as RNTouchableOpacity,
  Image,
  StyleSheet,
  StatusBar,
  Alert,
  Modal as RNModal,
  Switch,
  PanResponder,
  Animated,
  Easing,
  Platform,
  Share,
  Linking,
  useWindowDimensions,
} from 'react-native';
import Svg, { Text as SvgText, G, Path, Rect, Ellipse, Circle, Defs, Pattern, Polygon, RadialGradient, LinearGradient, Image as SvgImage, Stop, ClipPath } from 'react-native-svg';

import { Ionicons as RNIonicons, MaterialCommunityIcons as RNMCIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useVideoPlayer, VideoView, createVideoPlayer } from 'expo-video';
import { Image as ExpoImage } from 'expo-image';
import * as DocumentPicker from 'expo-document-picker';
import { createAudioPlayer } from 'expo-audio';
import AsyncStorage from '@react-native-async-storage/async-storage';
let File, Directory, Paths;
if (Platform.OS !== 'web') {
  ({ File, Directory, Paths } = require('expo-file-system'));
}
// Máscaras e Dissolver no Android/iOS usam o MaskedView (npx expo install @react-native-masked-view/masked-view).
// Se o pacote não estiver instalado, o app continua a funcionar, só sem esses dois efeitos.
let MaskedView = null;
if (Platform.OS !== 'web') {
  try {
    MaskedView = require('@react-native-masked-view/masked-view').default;
  } catch (error) {
    MaskedView = null;
  }
}
const C = {
  bg: '#0C0B0A',
  panel: '#181412',
  purple: '#3B2B22',
  accent: '#8C6A4E',
  light: '#C9A97F',
  white: '#F5F0E8',
  gray: '#A89A91',
  line: '#2B2420',
  red: '#E5705F',
  green: '#829B83',
  orange: '#B98A61',
  sand: '#C9A97F',
  bandage: '#EFE8DC',
  hair: '#3B2B22',
  surface2: '#221C18',
  ink: '#17110C',
  teal: '#27B3C6',
  tealDeep: '#164B53',
  card: '#17120E',
  sheet: '#100D0B',
  gold: '#C19A6B',
};

// ---- Tema claro: troca só as cores da interface (o azul e os desenhos ficam) ----
const THEME = { light: false };
const LIGHT_MAP = {};
[
  ['#FFFFFF', ['#0C0B0A', '#181412', '#17120E', '#100D0B', '#141110', '#0F0C0A']],
  ['#F1F1F1', ['#221C18', '#261C19', '#241A15']],
  ['#111111', ['#F5F0E8', '#2B2420', '#2E251D', '#3A2B22', '#382923', '#4D3A2D']],
  ['#444444', ['#A89A91', '#A9876D']],
  ['#5A3E28', ['#C9A97F']],
  ['#E4F6F8', ['#0F1E21']],
  ['rgba(255,255,255,0.7)', ['rgba(12,11,10,0.55)', 'rgba(12,11,10,0.8)']],
].forEach(([to, list]) => list.forEach(from => { LIGHT_MAP[from.toLowerCase()] = to; }));
const lc = v => (typeof v === 'string' && LIGHT_MAP[v.toLowerCase()]) || v;
const lightStyle = style => {
  const flat = StyleSheet.flatten(style);
  if (!flat) return style;
  const out = { ...flat };
  Object.keys(out).forEach(k => { if (/color$/i.test(k)) out[k] = lc(out[k]); });
  return out;
};
const themed = Base => React.forwardRef((props, ref) => {
  if (!THEME.light) return <Base {...props} ref={ref} />;
  const p = { ...props };
  ['style', 'contentContainerStyle'].forEach(k => {
    if (!p[k]) return;
    const value = p[k];
    p[k] = typeof value === 'function' ? state => lightStyle(value(state)) : lightStyle(value);
  });
  ['color', 'placeholderTextColor'].forEach(k => { if (p[k]) p[k] = lc(p[k]); });
  return <Base {...p} ref={ref} />;
});
const View = themed(RNView);
const Text = themed(RNText);
const TextInput = themed(RNTextInput);
const ScrollView = themed(RNScrollView);
const TouchableOpacity = themed(RNTouchableOpacity);
const Modal = themed(RNModal);
const Ionicons = themed(RNIonicons);
const MaterialCommunityIcons = themed(RNMCIcons);

// ---- Medidor de quadros ----
const FrameMeter = ({ layers }) => {
  const [ms, setMs] = useState(0);
  useEffect(() => {
    let id; let start = null; let frames = 0;
    const tick = now => {
      if (start === null) start = now;
      else frames += 1;
      if (now - start >= 500 && frames) { setMs((now - start) / frames); start = now; frames = 0; }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, []);
  return (
    <RNView pointerEvents="none" style={{ position: 'absolute', top: 90, left: 8, zIndex: 999, elevation: 20, backgroundColor: 'rgba(0,0,0,0.75)', borderRadius: 8, padding: 8 }}>
      <RNText style={{ color: '#27B3C6', fontSize: 12, fontWeight: '700' }}>
        {ms.toFixed(1)} ms · {ms ? Math.round(1000 / ms) : 0} fps · {layers} camadas
      </RNText>
    </RNView>
  );
};

const PIXELS_PER_SECOND = 40;

// ---- Formas (desenhadas em SVG, caixa 100x100) ----
const makeStarPath = (spikes, outer = 46, inner = 19) => {
  const points = [];

  for (let i = 0; i < spikes * 2; i++) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = -Math.PI / 2 + (i * Math.PI) / spikes;

    points.push(
      `${(50 + radius * Math.cos(angle)).toFixed(1)} ${(50 + radius * Math.sin(angle)).toFixed(1)}`
    );
  }

  return `M${points.join(' L')} Z`;
};

// Polígono regular com N lados, encaixado na caixa 100x100 (primeiro vértice no topo)
const POLY_SHAPES = ['triângulo', 'losango', 'pentágono', 'hexágono', 'octógono'];
const POLY_DEFAULT_SIDES = {
  'triângulo': 3,
  'losango': 4,
  'pentágono': 5,
  'hexágono': 6,
  'octógono': 8,
};
// Polígonos com uma aresta reta no topo (como o Octógono do app de referência)
const FLAT_TOP_SHAPES = ['octógono'];

const makePolygonPath = (sides, flatTop = false) => {
  const n = Math.max(3, Math.min(16, Math.round(sides) || 3));
  const pts = [];
  const offset = flatTop ? Math.PI / n : 0;

  for (let i = 0; i < n; i++) {
    const angle = -Math.PI / 2 + offset + (i * 2 * Math.PI) / n;
    pts.push([Math.cos(angle), Math.sin(angle)]);
  }

  const xs = pts.map(p => p[0]);
  const ys = pts.map(p => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  const map = ([x, y]) =>
    `${(4 + ((x - minX) / (maxX - minX)) * 92).toFixed(1)} ${(4 + ((y - minY) / (maxY - minY)) * 92).toFixed(1)}`;

  return `M${pts.map(map).join(' L')} Z`;
};

// Estrelas editáveis: "Lados" = número de pontas, "Agudez das pontas" = quão
// fundo é o recorte entre as pontas (0.05 = pontas bem finas, 0.95 = quase um polígono).
const STAR_SHAPES = ['estrela', 'estrela6', 'estrela4', 'faísca'];
const STAR_DEFAULTS = {
  'estrela': { sides: 5, sharpness: 0.45 },
  'estrela6': { sides: 6, sharpness: 0.55 },
  'estrela4': { sides: 4, sharpness: 0.3 }, // projetos antigos (= Faísca)
  'faísca': { sides: 4, sharpness: 0.3 },
};

const makeStarShapePath = (points, sharpness) => {
  const n = Math.max(3, Math.min(16, Math.round(points) || 5));
  const inner = Math.max(0.05, Math.min(0.95, Number(sharpness) || 0.45));
  const pts = [];

  for (let i = 0; i < n * 2; i++) {
    const radius = i % 2 === 0 ? 1 : inner;
    const angle = -Math.PI / 2 + (i * Math.PI) / n;
    pts.push([radius * Math.cos(angle), radius * Math.sin(angle)]);
  }

  // Encaixa a estrela na caixa 100x100 (Largura/Altura abraçam a forma)
  const xs = pts.map(p => p[0]);
  const ys = pts.map(p => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  const map = ([x, y]) =>
    `${(4 + ((x - minX) / (maxX - minX)) * 92).toFixed(1)} ${(4 + ((y - minY) / (maxY - minY)) * 92).toFixed(1)}`;

  return `M${pts.map(map).join(' L')} Z`;
};

const defaultSidesOf = shape =>
  STAR_DEFAULTS[shape]?.sides ?? POLY_DEFAULT_SIDES[shape] ?? PARAM_DEFAULTS[shape]?.sides ?? 5;

// ===== Keyframes das formas (Largura, Altura, Lados, Agudez das pontas, Ângulo) =====
// layer.keyframes = { width: [{ t, v }], height: [...], sides: [...], sharpness: [...], rotation: [...] }
// "t" = segundos desde o INÍCIO da camada (continua certo se o clipe for movido).
const KF_PROPS = ['width', 'height', 'sides', 'sharpness', 'rotation', 'p1', 'p2', 'p3', 'p4', 'p5', 'lw', 'tw', 'hw', 'hl', 'thickness', 'outerR', 'innerR', 'corners', 'hole', 'spacing', 'tailX', 'tailY', 'tailW', 'color', 'gradC1', 'gradC2', 'gradAngle', 'fillOpacity', 'strokeColor', 'strokeAlpha', 'strokeW', 'shColor', 'shAlpha', 'shDist', 'shAngle', 'shBlur', 'x', 'y', 'z', 'scale', 'scaleX', 'scaleY', 'rotX', 'rotY', 'skewX', 'skewY', 'radius', 'tail', 'pinch', 'tipW', 'startAngle', 'endAngle', 'offset'];
// Propriedades de Mover e transformar (a curva entre os keyframes é layer.tfEasing)
const TF_KF_PROPS = ['x', 'y', 'z', 'scale', 'scaleX', 'scaleY', 'rotation', 'rotX', 'rotY', 'skewX', 'skewY'];
const KF_EPS = 1 / 30; // dois pontos a menos de 1 quadro contam como o mesmo
const fmtS = t => (Math.round(t * 100) / 100).toFixed(2).replace('.', ',') + 's';
const fmtOff = d =>
  (d > 0.004 ? '+' : d < -0.004 ? '-' : '') + Math.abs(Math.round(d * 100) / 100).toFixed(2).replace('.', ',') + 's';

const getKfList = (layer, prop) => {
  const list = layer && layer.keyframes && layer.keyframes[prop];
  return Array.isArray(list) ? list : [];
};

const hasKf = (layer, prop) => getKfList(layer, prop).length > 0;

const kfIndexAt = (layer, prop, t) =>
  getKfList(layer, prop).findIndex(kf => Math.abs(kf.t - t) <= KF_EPS);

// Interpola número ou ponto {x, y}
const lerpKfValue = (a, b, p) =>
  Array.isArray(a)
    ? a.map((v, i) => v + (b[i] - v) * p)
    : typeof a === 'string'
    ? lerpHex(a, b, p)
    : a && typeof a === 'object'
      ? { x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p }
      : a + (b - a) * p;

// Valor da propriedade no instante t (interpolação linear entre keyframes)
const getShapeValue = (layer, prop, t, fallback) => {
  // camada presa a um osso: posição e giro vêm do esqueleto
  if (layer.bone && (prop === 'x' || prop === 'y' || prop === 'rotation')) {
    const att = boneAttached(layer, t);
    if (att) return att[prop];
  }
  const base = layer[prop] ?? fallback;
  const list = getKfList(layer, prop);

  if (list.length === 0) return base;
  if (t <= list[0].t) return list[0].v;

  const last = list[list.length - 1];
  if (t >= last.t) return last.v;

  for (let i = 0; i < list.length - 1; i++) {
    const a = list[i];
    const b = list[i + 1];

    if (t >= a.t && t <= b.t) {
      const span = b.t - a.t;
      const raw = span > 0 ? (t - a.t) / span : 0;
      const p = FILL_KF_PROPS.includes(prop)
        ? applyFillEasing(layer.fillEasing, raw)
        : prop.startsWith('fx:')
          ? applyFillEasing(layer.effEasing, raw)
        : FX_KF_ALL.includes(prop)
          ? applyFillEasing(layer.fxEasing, raw)
          : TF_KF_PROPS.includes(prop)
            ? applyFillEasing(layer.tfEasing, raw)
            : applyFillEasing(layer.shEasing, raw);
      const v = lerpKfValue(a.v, b.v, p);

      // Lados é sempre inteiro (3, 4, 5...)
      return prop === 'sides' ? Math.round(v) : v;
    }
  }

  return base;
};

// Cria/atualiza o keyframe de `prop` no instante t
const withKf = (layer, prop, t, v) => {
  const list = [...getKfList(layer, prop)];
  const i = kfIndexAt(layer, prop, t);

  if (i >= 0) list[i] = { t: list[i].t, v };
  else list.push({ t, v });

  list.sort((a, b) => a.t - b.t);

  return { ...layer, keyframes: { ...(layer.keyframes || {}), [prop]: list } };
};

// Remove o keyframe de `prop` no instante t
const withoutKf = (layer, prop, t) => {
  const i = kfIndexAt(layer, prop, t);
  if (i < 0) return layer;

  const next = getKfList(layer, prop).filter((_, j) => j !== i);
  const kfs = { ...(layer.keyframes || {}) };

  if (next.length === 0) delete kfs[prop];
  else kfs[prop] = next;

  return { ...layer, keyframes: kfs };
};

const SHAPE_PATHS = {
  'círculo': 'M8 50 A42 42 0 1 0 92 50 A42 42 0 1 0 8 50 Z',
  'quadrado': 'M12 12 H88 V88 H12 Z',
    'arredondado':
    'M30 12 H70 Q88 12 88 30 V70 Q88 88 70 88 H30 Q12 88 12 70 V30 Q12 12 30 12 Z',
  'retângulo': 'M8 22 H92 V78 H8 Z',
  'triângulo': 'M50 8 L94 88 H6 Z',
  'losango': 'M50 4 L96 50 L50 96 L4 50 Z',
  'pentágono': 'M50 6 L94 38 L77 90 L23 90 L6 38 Z',
  'hexágono': 'M26 8 H74 L98 50 L74 92 H26 L2 50 Z',
  'octógono': makePolygonPath(8, true),
  'estrela': makeStarShapePath(5, 0.45),
  'estrela4': makeStarShapePath(4, 0.3),
  'estrela6': makeStarShapePath(6, 0.55),
  'faísca': makeStarShapePath(4, 0.3),
  'coração':
    'M50 90 C18 66 6 48 6 32 C6 18 17 10 29 10 C38 10 46 15 50 22 C54 15 62 10 71 10 C83 10 94 18 94 32 C94 48 82 66 50 90 Z',
  'seta': 'M6 38 H56 V16 L94 50 L56 84 V62 H6 Z',
  'linha': 'M4 43 H96 V57 H4 Z',
  'linhalarga': 'M4 30 H96 V70 H4 Z',
  'tranquilo': 'M14 82 L50 14 L86 82 Z',
  'trapézio': 'M25 10 H75 L96 90 H4 Z',
    'paralelogramo': 'M28 10 H96 L72 90 H4 Z',
  'lua': 'M68 8 C35 15 22 49 39 75 C50 92 73 96 91 84 C78 88 61 83 51 70 C35 50 42 23 68 8 Z',
  'cruz': 'M38 5 H62 V38 H95 V62 H62 V95 H38 V62 H5 V38 H38 Z',
  // compatibilidade com projetos antigos
    'polígono': 'M50 6 L88 28 L88 72 L50 94 L12 72 L12 28 Z',
};

// ---- Formas paramétricas (etapa 1) ----
const rad = deg => (deg * Math.PI) / 180;
const f1 = n => Number(n).toFixed(1);

const makeCrossPath = (t = 28) => {
  const a = 50 - t / 2;
  const b = 50 + t / 2;
  return `M${f1(a)} 4 H${f1(b)} V${f1(a)} H96 V${f1(b)} H${f1(b)} V96 H${f1(a)} V${f1(b)} H4 V${f1(a)} H${f1(a)} Z`;
};

const arcPoint = (deg, r) =>
  `${f1(50 + r * Math.cos(rad(deg)))} ${f1(50 + r * Math.sin(rad(deg)))}`;
  const makePiePath = (start = 0, end = 270) => {
  const sweep = (((end - start) % 360) + 360) % 360;
  if (sweep < 0.1 || sweep > 359.9) {
    return 'M4 50 A46 46 0 1 0 96 50 A46 46 0 1 0 4 50 Z';
  }
  return `M50 50 L${arcPoint(start, 46)} A46 46 0 ${sweep > 180 ? 1 : 0} 1 ${arcPoint(end, 46)} Z`;
};

// Arco fechado = segmento (corda); aberto = faixa curva com espessura
const makeArcPath = (start = 20, end = 250, closed = true, thickness = 12) => {
  const sweep = (((end - start) % 360) + 360) % 360;
  if (sweep < 0.1 || sweep > 359.9) {
    return 'M4 50 A46 46 0 1 0 96 50 A46 46 0 1 0 4 50 Z';
  }
  const large = sweep > 180 ? 1 : 0;
  if (closed) {
    return `M${arcPoint(start, 46)} A46 46 0 ${large} 1 ${arcPoint(end, 46)} Z`;
  }
  const ri = Math.max(2, 46 - thickness);
  return `M${arcPoint(start, 46)} A46 46 0 ${large} 1 ${arcPoint(end, 46)} L${arcPoint(end, ri)} A${ri} ${ri} 0 ${large} 0 ${arcPoint(start, ri)} Z`;
};

const makeTeardropPath = (tail = 80, pinch = 20) => {
  const r = 32;
  const cy = 62;
  const ty = 28 - (tail / 100) * 24;
  const d = cy - ty;
  const alpha = Math.acos(Math.min(0.99, r / d));
  const px = r * Math.sin(alpha);
  const py = cy - r * Math.cos(alpha);
  const midY = (ty + py) / 2;
  const cxR = 50 + (px / 2) * (1 - pinch / 100);
  const cxL = 100 - cxR;
  return `M50 ${f1(ty)} Q${f1(cxR)} ${f1(midY)} ${f1(50 + px)} ${f1(py)} A${r} ${r} 0 1 1 ${f1(50 - px)} ${f1(py)} Q${f1(cxL)} ${f1(midY)} 50 ${f1(ty)} Z`;
};

const makeMultifoilPath = (petals = 8, outer = 46, inner = 18) => {
  const n = Math.max(3, Math.min(20, Math.round(petals) || 8));
  const ro = Math.max(inner + 1, outer);
  const pts = [];
  const steps = 240;
  for (let i = 0; i < steps; i++) {
    const th = (i / steps) * Math.PI * 2 - Math.PI / 2;
    const r = inner + (ro - inner) * Math.abs(Math.cos((n * (th + Math.PI / 2)) / 2));
    pts.push(`${f1(50 + r * Math.cos(th))} ${f1(50 + r * Math.sin(th))}`);
  }
  return `M${pts.join(' L')} Z`;
};

// Multifoil em pixels: centro na origem, raios externo/interno em pixels
const makeMultifoilPathPx = (petals = 8, outer = 250, inner = 125) => {
  const n = Math.max(3, Math.min(20, Math.round(petals) || 8));
  const ri = Math.max(1, inner);
  const ro = Math.max(ri + 1, outer);
  const pts = [];
  const steps = 240;
  for (let i = 0; i < steps; i++) {
    const th = (i / steps) * Math.PI * 2 - Math.PI / 2;
    const r = ri + (ro - ri) * Math.abs(Math.cos((n * (th + Math.PI / 2)) / 2));
    pts.push(`${f1(r * Math.cos(th))} ${f1(r * Math.sin(th))}`);
  }
  return `M${pts.join(' L')} Z`;
};

// Cruz em pixels: Tamanho (w, h) + Largura do traço (t) em pixels
const makeCrossPathPx = (w, h, t = 125) => {
  const tv = Math.max(1, Math.min(t, w));
  const th = Math.max(1, Math.min(t, h));
  const x1 = (w - tv) / 2;
  const x2 = (w + tv) / 2;
  const y1 = (h - th) / 2;
  const y2 = (h + th) / 2;
  return `M${f1(x1)} 0 H${f1(x2)} V${f1(y1)} H${f1(w)} V${f1(y2)} H${f1(x2)} V${f1(h)} H${f1(x1)} V${f1(y2)} H0 V${f1(y1)} H${f1(x1)} Z`;
};

// Formas desenhadas em pixels (precisam de largura/altura reais)
const makeStampPath = (w, h, hole, spacing) => {
  const edge = (len) => {
    const n = Math.max(1, Math.round(len / Math.max(8, spacing)));
    const step = len / n;
    const r = Math.max(1, Math.min(hole, step / 2 - 1, Math.min(w, h) / 2 - 1));
    return { n, step, r };
  };
  const eh = edge(w);
  const ev = edge(h);
  let d = 'M0 0';
  for (let i = 0; i < eh.n; i++) {
    const c = (i + 0.5) * eh.step;
    d += ` L${f1(c - eh.r)} 0 A${f1(eh.r)} ${f1(eh.r)} 0 0 0 ${f1(c + eh.r)} 0`;
  }
  d += ` L${f1(w)} 0`;
  for (let i = 0; i < ev.n; i++) {
    const c = (i + 0.5) * ev.step;
    d += ` L${f1(w)} ${f1(c - ev.r)} A${f1(ev.r)} ${f1(ev.r)} 0 0 0 ${f1(w)} ${f1(c + ev.r)}`;
  }
  d += ` L${f1(w)} ${f1(h)}`;
  for (let i = eh.n - 1; i >= 0; i--) {
    const c = (i + 0.5) * eh.step;
    d += ` L${f1(c + eh.r)} ${f1(h)} A${f1(eh.r)} ${f1(eh.r)} 0 0 0 ${f1(c - eh.r)} ${f1(h)}`;
  }
  d += ` L0 ${f1(h)}`;
  for (let i = ev.n - 1; i >= 0; i--) {
    const c = (i + 0.5) * ev.step;
    d += ` L0 ${f1(c + ev.r)} A${f1(ev.r)} ${f1(ev.r)} 0 0 0 0 ${f1(c - ev.r)}`;
  }
  return `${d} Z`;
};

const makeBalloonPath = (w, h, corners, tailW, tailLen, tailPos) => {
  const bh = Math.max(4, h - tailLen);
  const r = Math.max(0, Math.min(corners, w / 2, bh / 2));
  const tw = Math.max(2, Math.min(tailW, w - 2 * r));
  const tx = Math.max(r + tw / 2, Math.min(w - r - tw / 2, (tailPos / 100) * w));
  return [
    `M${f1(r)} 0 H${f1(w - r)} Q${f1(w)} 0 ${f1(w)} ${f1(r)}`,
    `V${f1(bh - r)} Q${f1(w)} ${f1(bh)} ${f1(w - r)} ${f1(bh)}`,
    `H${f1(tx + tw / 2)} L${f1(tx)} ${f1(h)} L${f1(tx - tw / 2)} ${f1(bh)}`,
    `H${f1(r)} Q0 ${f1(bh)} 0 ${f1(bh - r)} V${f1(r)} Q0 0 ${f1(r)} 0 Z`,
  ].join(' ');
};


// ===== Selo e Balão novos (px): Tamanho (X,Y), Cantos, p deerfuração, cauda (X,Y) =====
// Selo: retângulo de cantos arredondados com perfurações (meias-luas) só nas partes retas das bordas.
const makeStampPathPx = (w, h, corners, hole, spacing) => {
  const r = Math.max(0, Math.min(corners, w / 2, h / 2));
  const sp = Math.max(8, spacing);
  const seg = (x0, y0, x1, y1) => {
    const L = Math.hypot(x1 - x0, y1 - y0);
    const ux = (x1 - x0) / (L || 1);
    const uy = (y1 - y0) / (L || 1);
    const n = L < 4 ? 0 : Math.max(1, Math.round(L / sp));
    const step = n ? L / n : 0;
    const rr = n ? Math.max(0.5, Math.min(hole, step / 2, Math.min(w, h) / 2 - 0.5)) : 0;
    let out = '';
    for (let i = 0; i < n; i++) {
      const c = (i + 0.5) * step;
      out += ` L${f1(x0 + ux * (c - rr))} ${f1(y0 + uy * (c - rr))} A${f1(rr)} ${f1(rr)} 0 0 0 ${f1(x0 + ux * (c + rr))} ${f1(y0 + uy * (c + rr))}`;
    }
    return out + ` L${f1(x1)} ${f1(y1)}`;
  };
  const corner = (x, y) => (r > 0 ? ` A${f1(r)} ${f1(r)} 0 0 1 ${f1(x)} ${f1(y)}` : '');
  return (
    `M${f1(r)} 0` +
    seg(r, 0, w - r, 0) + corner(w, r) +
    seg(w, r, w, h - r) + corner(w - r, h) +
    seg(w - r, h, r, h) + corner(0, h - r) +
    seg(0, h - r, 0, r) + corner(r, 0) +
    ' Z'
  );
};

// Balão: corpo w×h centrado na origem; a cauda sai do lado mais próximo da ponta (tx, ty),
// que fica em relação ao centro do corpo. Ponta dentro do corpo = sem cauda.
const makeBalloonPathPx = (w, h, corners, tailW, tx, ty) => {
  const hw = w / 2;
    const hh = h / 2;
  const r = Math.max(0, Math.min(corners, hw, hh));
  const dxo = Math.abs(tx) - hw;
  const dyo = Math.abs(ty) - hh;
  let side = null;
  if (dxo > 0 || dyo > 0) side = dyo >= dxo ? (ty < 0 ? 'top' : 'bottom') : (tx < 0 ? 'left' : 'right');
  const horiz = side === 'top' || side === 'bottom';
  const room = (horiz ? hw : hh) - r;
  const tw = Math.max(2, Math.min(tailW, 2 * room));
  const lim = Math.max(0, room - tw / 2);
  const bx = Math.max(-lim, Math.min(lim, tx));
  const by = Math.max(-lim, Math.min(lim, ty));
  const tip = ` L${f1(tx)} ${f1(ty)}`;
  const corner = (x, y) => (r > 0 ? ` A${f1(r)} ${f1(r)} 0 0 1 ${f1(x)} ${f1(y)}` : '');
  let d = `M${f1(-hw + r)} ${f1(-hh)}`;
  if (side === 'top') d += ` L${f1(bx - tw / 2)} ${f1(-hh)}${tip} L${f1(bx + tw / 2)} ${f1(-hh)}`;
  d += ` L${f1(hw - r)} ${f1(-hh)}` + corner(hw, -hh + r);
  if (side === 'right') d += ` L${f1(hw)} ${f1(by - tw / 2)}${tip} L${f1(hw)} ${f1(by + tw / 2)}`;
  d += ` L${f1(hw)} ${f1(hh - r)}` + corner(hw - r, hh);
  if (side === 'bottom') d += ` L${f1(bx + tw / 2)} ${f1(hh)}${tip} L${f1(bx - tw / 2)} ${f1(hh)}`;
  d += ` L${f1(-hw + r)} ${f1(hh)}` + corner(-hw, hh - r);
  if (side === 'left') d += ` L${f1(-hw)} ${f1(by + tw / 2)}${tip} L${f1(-hw)} ${f1(by - tw / 2)}`;
  d += ` L${f1(-hw)} ${f1(-hh + r)}` + corner(-hw + r, -hh);
  return `${d} Z`;
};

// ===== Formas redondas em pixels (Lágrima, Torta, Arco, Lua) =====
// Centro da forma = origem; ângulos em graus, 0° = direita, sentido anti-horário (como no app de referência).
const ROUND_PX_SHAPES = ['lágrima', 'torta', 'arco', 'lua'];
const ROUND_PX_KEYS = {
  'lágrima': ['radius', 'tail', 'pinch', 'tipW'],
  torta: ['radius', 'startAngle', 'endAngle'],
  arco: ['radius', 'startAngle', 'endAngle'],
  lua: ['radius', 'offset'],
};
const f2 = n => Number(n).toFixed(2);
const polarPx = (deg, r) => `${f2(r * Math.cos(rad(deg)))} ${f2(-r * Math.sin(rad(deg)))}`;
const circlePx = r => `M${f2(-r)} 0 A${f2(r)} ${f2(r)} 0 1 0 ${f2(r)} 0 A${f2(r)} ${f2(r)} 0 1 0 ${f2(-r)} 0 Z`;

// Torta: do ângulo inicial ao final, anti-horário
const makePiePathPx = (R, start, end) => {
  const diff = end - start;
  const sweep = ((diff % 360) + 360) % 360;
  if (sweep < 0.01) return diff === 0 ? 'M0 0' : circlePx(R);
  return `M0 0 L${polarPx(start, R)} A${f2(R)} ${f2(R)} 0 ${sweep > 180 ? 1 : 0} 0 ${polarPx(end, R)} Z`;
};

// Arco: do ângulo inicial ao final, horário. Fechado = fecha o caminho; aberto = sem fechar.
const makeArcPathPx = (R, start, end, closed) => {
  const diff = start - end;
  const sweep = ((diff % 360) + 360) % 360;
  if (sweep < 0.01) return diff === 0 ? 'M0 0' : circlePx(R);
  return `M${polarPx(start, R)} A${f2(R)} ${f2(R)} 0 ${sweep > 180 ? 1 : 0} 1 ${polarPx(end, R)}${closed ? ' Z' : ''}`;
};

// Lágrima: círculo de raio R + cauda (distância além do círculo), aperto (curvatura) e largura da ponta
const makeTeardropPathPx = (R, tail, pinch, tipW) => {
  if (tail < 0.5) return circlePx(R);
  const d = R + tail;
  const phi = Math.acos(Math.min(0.999, R / d));
  const tx = R * Math.sin(phi);
  const ty = -R * Math.cos(phi);
  const hw = Math.max(0, Math.min(tipW / 2, tx * 0.95));
  const bend = Math.max(0, Math.min(0.97, pinch / 6));
  const cx = ((hw + tx) / 2) * (1 - bend);
  const cy = (-d + ty) / 2;
  const top = hw > 0.01
    ? `M${f2(-hw)} ${f2(-d)} A${f2(hw)} ${f2(hw)} 0 0 1 ${f2(hw)} ${f2(-d)}`
    : `M0 ${f2(-d)}`;
      return `${top} Q${f2(cx)} ${f2(cy)} ${f2(tx)} ${f2(ty)} A${f2(R)} ${f2(R)} 0 1 1 ${f2(-tx)} ${f2(ty)} Q${f2(-cx)} ${f2(cy)} ${f2(-hw)} ${f2(-d)} Z`;
};

// Lua: círculo de raio R menos um círculo igual deslocado para a direita
const makeMoonPathPx = (R, offset) => {
  if (offset <= 0.01) return 'M0 0';
  if (offset >= 2 * R) return circlePx(R);
  const x0 = offset / 2;
  const y0 = Math.sqrt(Math.max(0, R * R - x0 * x0));
    return `M${f2(x0)} ${f2(-y0)} A${f2(R)} ${f2(R)} 0 1 0 ${f2(x0)} ${f2(y0)} A${f2(R)} ${f2(R)} 0 0 1 ${f2(x0)} ${f2(-y0)} Z`;
};

// Distância do centro até a borda mais distante (define o tamanho da caixa da forma)
const roundPxExtent = (shape, p) => {
  const R = Math.max(1, p.radius);
  return shape === 'lágrima' ? R + Math.max(0, p.tail) : R;
};

// Monta o caminho já multiplicado pela escala k da tela
const makeRoundPxPath = (shape, p, k) => {
  const R = Math.max(1, p.radius) * k;
  switch (shape) {
    case 'lágrima': return makeTeardropPathPx(R, p.tail * k, p.pinch, p.tipW * k);
    case 'torta': return makePiePathPx(R, p.startAngle, p.endAngle);
    case 'arco': return makeArcPathPx(R, p.startAngle, p.endAngle, p.closed);
    default: return makeMoonPathPx(R, p.offset * k);
  }
};

const PARAM_PX_SHAPES = ['selo', 'balão'];
const PARAM_100_SHAPES = ['cruz', 'torta', 'arco', 'lágrima', 'multifoil'];
const PARAM_SHAPES = [...PARAM_100_SHAPES, ...PARAM_PX_SHAPES];

const PARAM_DEFAULTS = {
  cruz: { thickness: 28 },
  torta: { startAngle: 0, endAngle: 270 },
  arco: { startAngle: 20, endAngle: 250, closed: true, thickness: 12 },
  'lágrima': { tail: 80, pinch: 20 },
  multifoil: { sides: 8, outerR: 46, innerR: 18 },
  selo: { hole: 25, spacing: 80 },
  'balão': { corners: 60, tailW: 90, tailLen: 90, tailPos: 25 },
};

// Controles exibidos em "Editar forma" para cada forma paramétrica
const PARAM_SLIDERS = {
  cruz: [{ key: 'thickness', label: 'Largura do traço', min: 5, max: 95 }],
  torta: [
    { key: 'startAngle', label: 'Ângulo inicial', min: 0, max: 360, unit: '°' },
    { key: 'endAngle', label: 'Ângulo final', min: 0, max: 360, unit: '°' },
  ],
  arco: [
    { key: 'startAngle', label: 'Ângulo inicial', min: 0, max: 360, unit: '°' },
    { key: 'endAngle', label: 'Ângulo final', min: 0, max: 360, unit: '°' },
    { key: 'closed', label: 'Fechado', toggle: true },
    { key: 'thickness', label: 'Espessura', min: 2, max: 44, hideWhenClosed: true },
  ],
  'lágrima': [
    { key: 'tail', label: 'Cauda', min: 0, max: 100 },
    { key: 'pinch', label: 'Aperto', min: 0, max: 100 },
  ],
  multifoil: [
    { key: 'outerR', label: 'Raio externo', min: 10, max: 48 },
    { key: 'innerR', label: 'Raio interno', min: 2, max: 47 },
  ],
  selo: [
    { key: 'hole', label: 'Tamanho da perfuração', min: 5, max: 100 },
    { key: 'spacing', label: 'Espaçamento', min: 20, max: 300 },
  ],
  'balão': [
    { key: 'corners', label: 'Cantos', min: 0, max: 250 },
    { key: 'tailW', label: 'Largura da cauda', min: 20, max: 400 },
    { key: 'tailLen', label: 'Comprimento da cauda', min: 20, max: 300 },
    { key: 'tailPos', label: 'Posição da cauda', min: 0, max: 100, unit: '%' },
  ],
};

// Controles das novas Cruz/Multifoil em pixels (layer.px = true)
const PARAM_SLIDERS_PX = {
  'lágrima': [
    { key: 'radius', label: 'Raio', min: 1, max: 1000, kf: true },
    { key: 'tail', label: 'Cauda', min: 0, max: 1000, kf: true },
    { key: 'pinch', label: 'Aperto', min: 0, max: 10, step: 0.01, decimals: 2, kf: true },
    { key: 'tipW', label: 'Largura da cauda', min: 0, max: 300, kf: true },
  ],
  torta: [
    { key: 'startAngle', label: 'Ângulo inicial', min: -360, max: 360, unit: '°', kf: true },
    { key: 'endAngle', label: 'Ângulo final', min: -360, max: 360, unit: '°', kf: true },
    { key: 'radius', label: 'Raio', min: 1, max: 1000, kf: true },
  ],
  arco: [
    { key: 'startAngle', label: 'Ângulo inicial', min: -360, max: 360, unit: '°', kf: true },
    { key: 'endAngle', label: 'Ângulo final', min: -360, max: 360, unit: '°', kf: true },
    { key: 'radius', label: 'Raio', min: 1, max: 1000, kf: true },
    { key: 'closed', label: 'Fechado', toggle: true },
  ],
  lua: [
    { key: 'radius', label: 'Raio', min: 1, max: 1000, kf: true },
    { key: 'offset', label: 'Deslocamento', min: 0, max: 1000, kf: true },
  ],
  selo: [
    { key: 'corners', label: 'Cantos', min: 0, max: 1000, step: 0.01, decimals: 2, kf: true },
        { key: 'hole', label: 'Tamanho da perfuração', min: 1, max: 500, step: 0.01, decimals: 2, kf: true },
    { key: 'spacing', label: 'Espaçamento', min: 8, max: 600, step: 0.01, decimals: 2, kf: true },
  ],
  'balão': [
    { key: 'corners', label: 'Cantos', min: 0, max: 1000, step: 0.01, decimals: 2, kf: true },
    { key: 'tailW', label: 'Largura da cauda', min: 2, max: 1000, step: 0.01, decimals: 2, kf: true },
  ],
  cruz: [{ key: 'thickness', label: 'Largura', min: 1, max: 1000, kf: true }],
  multifoil: [
    { key: 'outerR', label: 'Raio externo', min: 10, max: 1000, kf: true },
    { key: 'innerR', label: 'Raio interno', min: 1, max: 999, kf: true },
  ],
};

const getParam = (layerLike, shape, key) =>
  layerLike?.[key] ?? PARAM_DEFAULTS[shape]?.[key];

const makeParamPath100 = (shape, o = {}) => {
  const g = key => o[key] ?? PARAM_DEFAULTS[shape][key];
  switch (shape) {
    case 'cruz': return makeCrossPath(g('thickness'));
    case 'torta': return makePiePath(g('startAngle'), g('endAngle'));
    case 'arco': return makeArcPath(g('startAngle'), g('endAngle'), g('closed'), g('thickness'));
    case 'lágrima': return makeTeardropPath(g('tail'), g('pinch'));
    case 'multifoil': return makeMultifoilPath(g('sides'), g('outerR'), g('innerR'));
    default: return SHAPE_PATHS['retângulo'];
  }
};

// Formas que usam retângulo de verdade (permitem ajustar os cantos)
const RECT_SHAPES = ['retângulo', 'quadrado', 'arredondado'];

// Ícones das novas formas no painel
SHAPE_PATHS.cruz = makeCrossPath(28);
SHAPE_PATHS.torta = makePiePath(0, 270);
SHAPE_PATHS.arco = makeArcPath(20, 250, true, 12);
SHAPE_PATHS['lágrima'] = makeTeardropPath(80, 20);
SHAPE_PATHS.multifoil = makeMultifoilPath(8, 46, 18);
SHAPE_PATHS.selo = makeStampPath(100, 70, 7, 22);
SHAPE_PATHS['balão'] = makeBalloonPath(100, 100, 16, 22, 24, 25);
SHAPE_PATHS.quadrilatero = 'M24 14 H94 L76 86 H6 Z';
SHAPE_PATHS.pentagonoirregular = 'M12 24 L58 8 L94 42 L72 92 L10 74 Z';

const SHAPE_OPTIONS = [
  { id: 'círculo', label: 'Círculo' },
  { id: 'quadrado', label: 'Quadrado' },
  { id: 'arredondado', label: 'Arredondado' },
  { id: 'retângulo', label: 'Retângulo' },
  { id: 'triângulo', label: 'Triângulo' },
  { id: 'estrela', label: 'Estrela' },
  { id: 'coração', label: 'Coração' },
  { id: 'seta', label: 'Seta' },
  { id: 'linha', label: 'Linha' },
  { id: 'polígono', label: 'Polígono' },
  { id: 'losango', label: 'Losango' },
  { id: 'pentágono', label: 'Pentágono' },
  { id: 'hexágono', label: 'Hexágono' },
  { id: 'octógono', label: 'Octógono' },
  { id: 'estrela6', label: 'Estrela 6 pontas' },
  { id: 'faísca', label: 'Faísca' },
  { id: 'linhalarga', label: 'Linha larga' },
  { id: 'tranquilo', label: 'Tranquilo' },
  { id: 'trapézio', label: 'Trapézio' },
  { id: 'paralelogramo', label: 'Paralelogramo' },
  { id: 'lua', label: 'Lua' },
  { id: 'cruz', label: 'Mais (cruz)' },
  { id: 'multifoil', label: 'Multifoil' },
  { id: 'lágrima', label: 'Lágrima' },
  { id: 'torta', label: 'Torta' },
  { id: 'arco', label: 'Arco' },
  { id: 'selo', label: 'Selo' },
  { id: 'balão', label: 'Balão' },
  { id: 'quadrilatero', label: 'Quadrilátero' },
  { id: 'pentagonoirregular', label: 'Pentágono irregular' },
];

// Os ícones de linha aparecem na diagonal no painel (como no app de referência)
const SHAPE_ICON_ROTATION = { linha: -45, linhalarga: -45 };

// Tamanho inicial de cada forma (em unidades; a tela de referência tem 1920 de largura)
const SHAPE_DEFAULTS = {
  'círculo': { width: 500, height: 500, corners: 0 },
  'quadrado': { width: 500, height: 500, corners: 0 },
  'arredondado': { width: 500, height: 500, corners: 90 },
  'retângulo': { width: 700, height: 400, corners: 0 },
  'triângulo': { width: 500, height: 500, corners: 0, sides: 3 },
  'losango': { width: 500, height: 500, corners: 0, sides: 4 },
  'pentágono': { width: 500, height: 500, corners: 0, sides: 5 },
  'hexágono': { width: 500, height: 500, corners: 0, sides: 6 },
  'octógono': { width: 500, height: 500, corners: 0, sides: 8 },
  'estrela': { width: 500, height: 500, corners: 0, sides: 5, sharpness: 0.45 },
  'estrela6': { width: 500, height: 500, corners: 0, sides: 6, sharpness: 0.55 },
  'estrela4': { width: 500, height: 500, corners: 0, sides: 4, sharpness: 0.3 },
  'faísca': { width: 500, height: 500, corners: 0, sides: 4, sharpness: 0.3 },
  'linha': { width: 800, height: 60, corners: 0, p1: { x: -400, y: 0 }, p2: { x: 400, y: 0 } },
  'linhalarga': { width: 800, height: 150, corners: 0, p1: { x: -400, y: 0 }, p2: { x: 400, y: 0 }, lw: 100 },
  'seta': { width: 600, height: 400, corners: 0, p1: { x: -300, y: 0 }, p2: { x: 300, y: 0 }, tw: 100, hw: 200, hl: 150 },
  'tranquilo': { width: 600, height: 400, corners: 0, p1: { x: -250, y: 150 }, p2: { x: 0, y: -200 }, p3: { x: 250, y: 150 }, closed: true },
  'trapézio': { width: 600, height: 420, corners: 0 },
  'paralelogramo': { width: 600, height: 420, corners: 0 },
  'lua': { width: 500, height: 500, corners: 0, px: true, radius: 250, offset: 250 },
  'cruz': { width: 500, height: 500, corners: 0, px: true, thickness: 125 },
  'torta': { width: 500, height: 500, corners: 0, px: true, radius: 250, startAngle: 90, endAngle: 0 },
  'arco': { width: 500, height: 500, corners: 0, px: true, radius: 250, startAngle: 0, endAngle: 90, closed: false },
  'lágrima': { width: 500, height: 500, corners: 0, px: true, radius: 250, tail: 200, pinch: 2.5, tipW: 0 },
    'multifoil': { width: 500, height: 500, corners: 0, px: true, sides: 5, outerR: 250, innerR: 125 },
  'selo': { width: 700, height: 420, px: true, corners: 12.5, hole: 25, spacing: 80 },
    'balão': { width: 600, height: 450, px: true, corners: 60, tailW: 90, tailX: -125, tailY: 375 },
  'quadrilatero': { width: 600, height: 400, corners: 0, p1: { x: -250, y: -150 }, p2: { x: 150, y: -150 }, p3: { x: 250, y: 150 }, p4: { x: -150, y: 150 }, closed: true },
  'pentagonoirregular': { width: 600, height: 500, corners: 0, p1: { x: -250, y: -150 }, p2: { x: 100, y: -250 }, p3: { x: 300, y: 0 }, p4: { x: 150, y: 200 }, p5: { x: -250, y: 150 }, closed: true },
};
const SHAPE_FALLBACK = { width: 500, height: 500, corners: 0 };
const SHAPE_BASE = 1920;

const SHAPE_COLORS = [
  '#FFFFFF',
  '#C9A97F',
  '#E24B4A',
  '#EF9F27',
  '#1D9E75',
  '#378ADD',
  '#FFD23F',
];

// Desenha qualquer forma com largura, altura e cantos independentes (em pixels)
const ShapeViewBase = ({ shape, color, width, height, corners = 0, sides, sharpness, params, k = 1, fillDefs = null, stroke = null }) => {
  const w = Math.max(1, width);
  const h = Math.max(1, height);
  const S = stroke && stroke.width > 0 ? { stroke: stroke.color, strokeWidth: stroke.width, strokeLinejoin: 'round' } : {};
  const S100 = S.strokeWidth ? { ...S, strokeWidth: (S.strokeWidth * 100) / ((w + h) / 2) } : {};

  // Mais (cruz) novo: Tamanho (X,Y) + Largura, tudo em pixels
  if (shape === 'cruz' && params && params.px) {
    return (
      <Svg style={{ overflow: 'visible' }} width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
        {fillDefs}
        <Path d={makeCrossPathPx(w, h, (params.thickness ?? 125) * k)} fill={color} {...S} />
      </Svg>
    );
  }

  // Multifoil novo: Pontas, Raio externo, Raio interno (pixels) + Ângulo
  if (shape === 'multifoil' && params && params.px) {
    const ro = Math.max(2, (params.outerR ?? 250) * k);
    return (
      <Svg style={{ overflow: 'visible' }} width={w} height={h} viewBox={`${-ro} ${-ro} ${2 * ro} ${2 * ro}`}>
        {fillDefs}
        <Path
          d={makeMultifoilPathPx(sides ?? params.sides ?? 5, ro, (params.innerR ?? 125) * k)}
          fill={color}
          {...S}
        />
      </Svg>
    );
      }

  // Lágrima, Torta, Arco e Lua novos: tudo em pixels, centro na origem
  if (ROUND_PX_SHAPES.includes(shape) && params && params.px) {
    const e = Math.max(1, w / 2);
    return (
          <Svg style={{ overflow: 'visible' }} width={w} height={h} viewBox={`${-e} ${-e} ${2 * e} ${2 * e}`}>
              {fillDefs}
        <Path d={makeRoundPxPath(shape, params, k)} fill={color} {...S} />
      </Svg>
    );
  }
  // Selo novo: Tamanho (X,Y), Cantos, perfuração e espaçamento (px)
    if (shape === 'selo' && params && params.px) {
    return (
      <Svg style={{ overflow: 'visible' }} width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
        {fillDefs}
        <Path d={makeStampPathPx(w, h, params.corners * k, params.hole * k, params.spacing * k)} fill={color} {...S} />
      </Svg>
    );
  }

  // Balão novo: caixa simétrica ao redor do corpo para a cauda caber (corpo fica centralizado)
  if (shape === 'balão' && params && params.px) {
    return (
      <Svg style={{ overflow: 'visible' }} width={w} height={h} viewBox={`${-w / 2} ${-h / 2} ${w} ${h}`}>
        {fillDefs}
        <Path
          d={makeBalloonPathPx(params.bw * k, params.bh * k, params.corners * k, params.tailW * k, params.tailX * k, params.tailY * k)}
          fill={color}
          {...S}
        />
      </Svg>
    );
  }

  // Selo e Balão (antigos, já salvos): desenhados em pixels (medidas escaladas por k)
  if (PARAM_PX_SHAPES.includes(shape)) {
    const g = key => getParam(params, shape, key);
    const d =
      shape === 'selo'
        ? makeStampPath(w, h, g('hole') * k, g('spacing') * k)
        : makeBalloonPath(w, h, g('corners') * k, g('tailW') * k, g('tailLen') * k, g('tailPos'));
    return (
      <Svg style={{ overflow: 'visible' }} width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
        {fillDefs}
        <Path d={d} fill={color} {...S} />
      </Svg>
    );
  }

  if (shape === 'círculo') {
    return (
      <Svg style={{ overflow: 'visible' }} width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
        {fillDefs}
        <Ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} fill={color} {...S} />
      </Svg>
    );
  }

  if (RECT_SHAPES.includes(shape)) {
    const radius = Math.min(Math.max(0, corners), Math.min(w, h) / 2);

    return (
      <Svg style={{ overflow: 'visible' }} width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
        {fillDefs}
        <Rect
          x={0}
          y={0}
          width={w}
          height={h}
          rx={radius}
          ry={radius}
          fill={color}
          {...S}
        />
      </Svg>
    );
  }

  let pathData;

  if (STAR_SHAPES.includes(shape)) {
    pathData = makeStarShapePath(
      sides ?? STAR_DEFAULTS[shape].sides,
      sharpness ?? STAR_DEFAULTS[shape].sharpness
    );
  } else if (POLY_SHAPES.includes(shape)) {
    pathData = makePolygonPath(
      sides ?? POLY_DEFAULT_SIDES[shape],
      FLAT_TOP_SHAPES.includes(shape)
    );
  } else if (PARAM_100_SHAPES.includes(shape)) {
    pathData = makeParamPath100(shape, { ...(params || {}), sides });
  } else {
    pathData = SHAPE_PATHS[shape] || SHAPE_PATHS['retângulo'];
  }

  return (
    <Svg style={{ overflow: 'visible' }} width={w} height={h} viewBox="0 0 100 100" preserveAspectRatio="none">
      {fillDefs}
      <Path d={pathData} fill={color} {...S100} />
    </Svg>
  );
};

// ---- Sombra dentro do MESMO <svg> da forma ----
// A ordem de pintura de um <svg> é a ordem dos elementos (sem zIndex): a sombra vem
// primeiro e a forma depois, então a sombra SEMPRE fica atrás.
const injectShapeShadow = (el, sh) => {
  if (!sh || !sh.layers || sh.layers.length === 0 || !el || !el.props) return el;
  const vb = String(el.props.viewBox || '').trim().split(/[\s,]+/).map(Number);
  if (vb.length !== 4 || vb.some(n => !isFinite(n))) return el;

  const [vx, vy, vw, vh] = vb;
  const { w, h, sw, dx, dy, color, layers } = sh;
  const unit = (vw + vh) / (w + h); // pixels -> unidades do viewBox
  const cx = vx + vw / 2;
  const cy = vy + vh / 2;
  const kids = React.Children.toArray(el.props.children);
  const defs = kids.filter(c => c && c.type === Defs);
  const shapes = kids.filter(c => c && c.type !== Defs);
  const groups = [];

  layers.forEach((layer, i) => {
    const o = layer.offset;
    let sx = 1;
    let sy = 1;
    let strokeW = sw;

    if (o >= 0) {
      strokeW = sw + 2 * o; // silhueta "inchada"
    } else {
      sx = (w + sw + 2 * o) / (w + sw); // silhueta "encolhida"
      sy = (h + sw + 2 * o) / (h + sw);
      if (sx <= 0.02 || sy <= 0.02) return;
    }

    const tx = (dx * vw) / w;
    const ty = (dy * vh) / h;
    const transform = `translate(${tx} ${ty}) translate(${cx} ${cy}) scale(${sx} ${sy}) translate(${-cx} ${-cy})`;

    groups.push(
      <G key={'shadow' + i} opacity={layer.alpha} transform={transform}>
        {shapes.map((child, j) =>
          React.cloneElement(child, {
            key: 'shadow' + i + '_' + j,
            fill: color,
            stroke: strokeW > 0 ? color : undefined,
            strokeWidth: strokeW > 0 ? strokeW * unit : undefined,
            strokeLinejoin: 'round',
          })
        )}
      </G>
    );
  });

  return React.cloneElement(el, {}, ...defs, ...groups, ...shapes);
};

const ShapeView = props => injectShapeShadow(ShapeViewBase(props), props.shadow);

// ===== Formas por pontos (linha, linha larga, seta, tranquilo) =====
// Coordenadas em unidades da tela de referência (1920 de largura), origem no centro, Y para baixo.
const POINT_SHAPES = ['linha', 'linhalarga', 'seta', 'tranquilo', 'quadrilatero', 'pentagonoirregular'];
// Pontos de cada forma poligonal (editáveis, com opção "Fechado")
const POINT_KEYS = {
  tranquilo: ['p1', 'p2', 'p3'],
  quadrilatero: ['p1', 'p2', 'p3', 'p4'],
  pentagonoirregular: ['p1', 'p2', 'p3', 'p4', 'p5'],
};
const POINT_STROKE = 8;

const buildPointShape = (shape, v) => {
  const { p1, p2, p3 } = v;
  const P = pts =>
    pts.map((q, i) => `${i ? 'L' : 'M'}${q.x.toFixed(2)} ${q.y.toFixed(2)}`).join(' ');

  if (POINT_KEYS[shape]) {
    const pts = POINT_KEYS[shape].map(key => v[key]);
    return v.closed ? { d: P(pts) + ' Z', fill: true } : { d: P(pts), fill: false };
  }
  if (shape === 'linha') return { d: P([p1, p2]), fill: false };

  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;
  const off = (b, side, w) => ({ x: b.x + (nx * w * side) / 2, y: b.y + (ny * w * side) / 2 });

  if (shape === 'linhalarga') {
    return {
      d: P([off(p1, 1, v.lw), off(p2, 1, v.lw), off(p2, -1, v.lw), off(p1, -1, v.lw)]) + ' Z',
      fill: true,
    };
  }

  // seta
  const hl = Math.min(Math.max(0, v.hl), len);
  const base = { x: p2.x - ux * hl, y: p2.y - uy * hl };
  return {
    d:
      P([
        off(p1, 1, v.tw),
        off(base, 1, v.tw),
        off(base, 1, v.hw),
        p2,
        off(base, -1, v.hw),
        off(base, -1, v.tw),
        off(p1, -1, v.tw),
      ]) + ' Z',
    fill: true,
  };
};

const PointShapeView = ({ shape, color, values, ratio, selected, fillDefs = null, fallbackColor }) => {
  const H = 1920 / (ratio || 16 / 9);
  const g = buildPointShape(shape, values);
  const dots = POINT_KEYS[shape] || ['p1', 'p2'];

  return (
    <Svg width="100%" height="100%" viewBox={`-960 ${-H / 2} 1920 ${H}`}>
      {fillDefs}
      <Path
        d={g.d}
        fill={g.fill ? color : 'none'}
        stroke={g.fill ? 'none' : (fallbackColor || color)}
        strokeWidth={POINT_STROKE}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {selected &&
        dots.map(key => (
          <Circle
            key={key}
                        cx={values[key].x}
            cy={values[key].y}
            r={14}
            fill="#FFFFFF"
            stroke={C.teal}
            strokeWidth={4}
          />
        ))}
    </Svg>
      );
};

// Campo de ponto (X, Y) com área para deslizar e botão de keyframe
// ---- Decoração do tema DZX: listras estilo fita, esquina, anel e bolinha turquesa ----
const StripeLine = ({ height = 6, base = '#3C362E', stripe = '#5D5952', id = 'dzxLine', style, radius }) => (
  <View style={[{ flex: 1, height, borderRadius: radius ?? height / 2, overflow: 'hidden' }, style]}>
    <Svg width="100%" height={height}>
      <Defs>
        <Pattern id={id} patternUnits="userSpaceOnUse" width="8" height="8" patternTransform="rotate(45)">
          <Rect x="0" y="0" width="4" height="8" fill={stripe} />
        </Pattern>
      </Defs>
      <Rect x="0" y="0" width="100%" height={height} fill={base} />
      <Rect x="0" y="0" width="100%" height={height} fill={`url(#${id})`} />
    </Svg>
  </View>
);

const TapePiece = ({ style }) => (
  <View
    pointerEvents="none"
    style={[{ position: 'absolute', width: 56, height: 16, overflow: 'hidden', transform: [{ rotate: '-8deg' }] }, style]}
  >
    <Svg width="56" height="16">
      <Defs>
        <Pattern id="dzxTape" patternUnits="userSpaceOnUse" width="8" height="8" patternTransform="rotate(45)">
          <Rect x="0" y="0" width="4" height="8" fill="#CFC3AA" />
        </Pattern>
      </Defs>
      <Rect x="0" y="0" width="56" height="16" fill="#EFE7D6" />
      <Rect x="0" y="0" width="56" height="16" fill="url(#dzxTape)" />
    </Svg>
  </View>
);

const CornerRibbon = ({ size = 60 }) => {
  const pts = `0,0 ${size},0 ${size},${size}`;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, right: 0, width: size, height: size }}>
      <Svg width={size} height={size}>
        <Defs>
          <Pattern id="dzxCorner" patternUnits="userSpaceOnUse" width="9" height="9" patternTransform="rotate(-45)">
            <Rect x="0" y="0" width="4.5" height="9" fill="#CFC3AA" />
          </Pattern>
        </Defs>
        <Polygon points={pts} fill="#EFE7D6" />
        <Polygon points={pts} fill="url(#dzxCorner)" />
      </Svg>
    </View>
  );
};

const StripeRing = ({ size = 50, ring = 4, onPress, children }) => (
  <TouchableOpacity
    onPress={onPress}
    activeOpacity={0.8}
    style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}
  >
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
      <Defs>
        <Pattern id="dzxRing" patternUnits="userSpaceOnUse" width="8" height="8" patternTransform="rotate(45)">
          <Rect x="0" y="0" width="4" height="8" fill="#CFC3AA" />
        </Pattern>
      </Defs>
      <Rect x="0" y="0" width={size} height={size} fill="#EFE7D6" />
      <Rect x="0" y="0" width={size} height={size} fill="url(#dzxRing)" />
    </Svg>
        <View
      style={{
        width: size - ring * 2,
        height: size - ring * 2,
        borderRadius: (size - ring * 2) / 2,
        backgroundColor: C.panel,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {children}
    </View>
      </TouchableOpacity>
      );

const Bead = ({ size = 10, style }) => (
  <View
    style={[
      { width: size, height: size, borderRadius: size / 2, backgroundColor: C.teal, borderWidth: Math.max(1.5, size / 6), borderColor: C.orange },
      style,
    ]}
  />
);

// Brilho azulado suave no topo da tela inicial (gradiente radial em SVG, sem biblioteca extra)
const TopGlow = ({ height = 380 }) => (
  <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, height }}>
    <Svg width="100%" height={height}>
      <Defs>
        <RadialGradient id="dzxGlow" cx="80%" cy="22%" rx="95%" ry="85%">
          <Stop offset="0" stopColor="#27B3C6" stopOpacity={THEME.light ? 0.35 : 0.13} />
          <Stop offset="0.55" stopColor="#27B3C6" stopOpacity={THEME.light ? 0.15 : 0.05} />
          <Stop offset="1" stopColor="#27B3C6" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height={height} fill="url(#dzxGlow)" />
    </Svg>
  </View>
);

// Faixa listrada (estilo fita) usada no topo do painel Editar forma
const StripeBand = () => (
  <Svg width="100%" height={8}>
    <Defs>
      <Pattern id="dzxStripes" patternUnits="userSpaceOnUse" width="10" height="10" patternTransform="rotate(45)">
        <Rect x="0" y="0" width="5" height="10" fill="#8A7A66" />
      </Pattern>
    </Defs>
    <Rect x="0" y="0" width="100%" height="8" fill="#2B2420" />
    <Rect x="0" y="0" width="100%" height="8" fill="url(#dzxStripes)" opacity={0.75} />
  </Svg>
);

const PanelHeader = ({ title, onClose }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 16 }}>
    <View
      style={{
        width: 18,
        height: 18,
        borderRadius: 9,
        backgroundColor: C.teal,
        borderWidth: 2,
        borderColor: C.orange,
        marginRight: 12,
      }}
    />
    <Text style={{ flex: 1, color: C.orange, fontSize: 13, fontWeight: 'bold', letterSpacing: 4 }}>
      {title}
    </Text>
    <TouchableOpacity
      onPress={onClose}
      activeOpacity={0.7}
      style={{
        width: 40,
        height: 40,
        borderRadius: 20,
        borderWidth: 1,
        borderColor: C.accent,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: C.card,
      }}
    >
      <Ionicons name="close" size={20} color={C.light} />
    </TouchableOpacity>
  </View>
);

// ---- Painel "Forma selecionada" (aparece ao escolher/selecionar uma forma) ----
const ShapeToolCard = ({ icon, label, active, onPress, flex = 1 }) => (
  <TouchableOpacity
    onPress={onPress}
    activeOpacity={0.75}
    style={{
      flex,
      minHeight: 56,
      borderRadius: 16,
      borderWidth: active ? 2 : 1,
      borderColor: active ? C.teal : '#2E251D',
      backgroundColor: active ? '#0F1E21' : C.card,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 6,
      paddingVertical: 6,
    }}
  >
    <Ionicons name={icon} size={22} color={active ? C.teal : C.orange} />
    <Text style={{ color: C.white, fontSize: 11, fontWeight: 'bold', textAlign: 'center', marginTop: 2 }}>
      {label}
    </Text>
    {active && <Bead size={10} style={{ position: 'absolute', top: 7, right: 7 }} />}
  </TouchableOpacity>
);

const ShapeMiniButton = ({ children, onPress, disabled, style }) => (
  <TouchableOpacity
    onPress={onPress}
    disabled={disabled}
    activeOpacity={0.75}
    style={[
      {
        height: 40,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: '#2E251D',
        backgroundColor: C.card,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.4 : 1,
      },
      style,
    ]}
  >
    {children}
  </TouchableOpacity>
);

// Ferramentas do painel de foto / vídeo (cada tipo mostra as suas)
// ===== Mapa de profundidade (IA no próprio aparelho, dentro de uma WebView) =====
let DepthWebView = null;
if (Platform.OS !== 'web') {
  try { DepthWebView = require('react-native-webview').WebView; } catch (e) {}
}

const depthHtml = src => `<!doctype html><html><body><script type="module">
const send = m => { const t = JSON.stringify({ depthMap: true, ...m });
  window.ReactNativeWebView ? window.ReactNativeWebView.postMessage(t) : window.parent.postMessage(t, '*'); };
try {
  const { pipeline, RawImage } = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.5');
  send({ status: 'Baixando o modelo (só na primeira vez)...' });
  const run = await pipeline('depth-estimation', 'onnx-community/depth-anything-v2-small', { dtype: 'q8' });
  send({ status: 'Gerando o mapa...' });
  const img = await RawImage.read(${JSON.stringify(src)});
  const { depth } = await run(img);
  const c = document.createElement('canvas'); c.width = depth.width; c.height = depth.height;
  const g = c.getContext('2d');
  const d = g.createImageData(c.width, c.height);
  const paint = invert => {
    for (let i = 0; i < c.width * c.height; i++) {
      const v = invert ? 255 - depth.data[i] : depth.data[i];
      d.data.set([v, v, v, 255], i * 4);
    }
    g.putImageData(d, 0, 0);
    return c.toDataURL('image/jpeg', 0.92);
  };
  send({ normal: paint(false), inverted: paint(true) });
} catch (e) { send({ error: String((e && e.message) || e) }); }
<\/script></body></html>`;

const DEPTH_FX = { camX: 12, camY: 0, strength: 1, plane: 0.5, blur: 0, fog: 0, fogColor: '#B0C4DE', invert: false };

const depthFxHtml = (src, map) => `<!doctype html><html><body style="margin:0;overflow:hidden;background:transparent">
<canvas id="c" style="width:100vw;height:100vh;object-fit:contain"></canvas><script>
const c = document.getElementById('c'), g = c.getContext('webgl', { premultipliedAlpha: false });
const load = u => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = u; });
let P = null, U = null;
const draw = () => {
  if (!P || !U) return;
  const n = parseInt(P.fogColor.slice(1), 16);
  g.uniform2f(U('cam'), P.camX / 768, P.camY / 768);
  ['strength', 'plane', 'blur', 'fog'].forEach(k => g.uniform1f(U(k), P[k]));
  g.uniform1f(U('inv'), P.invert ? 1 : 0);
  g.uniform3f(U('fc'), (n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
  g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
};
window.setP = p => { P = p; draw(); };
window.addEventListener('message', e => e.data && e.data.depthFx && window.setP(e.data.depthFx));
Promise.all([load(${JSON.stringify(src)}), load(${JSON.stringify(map)})]).then(imgs => {
  const k = Math.min(1, 1024 / Math.max(imgs[0].width, imgs[0].height));
  c.width = imgs[0].width * k; c.height = imgs[0].height * k;
  g.viewport(0, 0, c.width, c.height);
  const pr = g.createProgram();
  const sh = (type, code) => { const x = g.createShader(type); g.shaderSource(x, code); g.compileShader(x); g.attachShader(pr, x); };
  sh(g.VERTEX_SHADER, 'attribute vec2 a;varying vec2 v;void main(){v=vec2(a.x+1.,1.-a.y)/2.;gl_Position=vec4(a,0.,1.);}');
  sh(g.FRAGMENT_SHADER, 'precision mediump float;varying vec2 v;uniform sampler2D img,map;uniform vec2 cam;uniform vec3 fc;uniform float strength,plane,blur,fog,inv;' +
    'void main(){float d=mix(texture2D(map,v).r,1.-texture2D(map,v).r,inv);vec2 u=v-cam*strength*(d-plane);' +
    'float r=blur*abs(d-plane)*.012;vec4 s=vec4(0.);for(int i=0;i<24;i++){float f=float(i);s+=texture2D(img,u+vec2(cos(f*2.4),sin(f*2.4))*r*sqrt(f/24.));}s/=24.;' +
    's.rgb=mix(s.rgb,fc,clamp(fog*(1.-d),0.,1.));gl_FragColor=s;}');
  g.linkProgram(pr); g.useProgram(pr);
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
  const a = g.getAttribLocation(pr, 'a'); g.enableVertexAttribArray(a); g.vertexAttribPointer(a, 2, g.FLOAT, false, 0, 0);
  imgs.forEach((im, i) => {
    g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, g.createTexture());
    [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T].forEach(w => g.texParameteri(g.TEXTURE_2D, w, g.CLAMP_TO_EDGE));
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, im);
  });
  U = name => g.getUniformLocation(pr, name);
  g.uniform1i(U('map'), 1);
  draw();
});
<\/script></body></html>`;

// Foto com o efeito de profundidade (mostra a original enquanto carrega)
const DepthFxView = ({ uri, map, fx }) => {
  const [src, setSrc] = useState(null);
  const [ready, setReady] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    let alive = true;
    setReady(false);
    if (Platform.OS === 'web' || uri.startsWith('data:') || uri.startsWith('http')) setSrc(uri);
    else new File(uri).base64().then(b => alive && setSrc('data:image/jpeg;base64,' + b)).catch(() => {});
    return () => { alive = false; };
  }, [uri]);
  const html = useMemo(() => (src ? depthFxHtml(src, map) : null), [src, map]);
  const push = () => {
    if (!ref.current) return;
    if (Platform.OS === 'web') ref.current.contentWindow && ref.current.contentWindow.postMessage({ depthFx: fx }, '*');
    else ref.current.injectJavaScript(`window.setP && window.setP(${JSON.stringify(fx)}); true;`);
  };
  useEffect(push);
  const loaded = () => { push(); setReady(true); };
  const usable = html && (Platform.OS === 'web' || DepthWebView);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {!ready || !usable ? <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="contain" /> : null}
      {!usable ? null : Platform.OS === 'web'
        ? React.createElement('iframe', { ref, srcDoc: html, onLoad: loaded, style: { position: 'absolute', width: '100%', height: '100%', border: 0, pointerEvents: 'none' } })
        : <DepthWebView ref={ref} originWhitelist={['*']} source={{ html }} onLoadEnd={loaded} scrollEnabled={false} style={{ backgroundColor: 'transparent' }} />}
    </View>
  );
};

const DepthSheet = ({ layer, onClose, onUse, fx, onFx }) => {
  const [regen, setRegen] = useState(false);
  const [html, setHtml] = useState(null);
  const [status, setStatus] = useState('');
  const [maps, setMaps] = useState(null);
  const [invert, setInvert] = useState(false);

  const receive = text => {
    let m;
    try { m = JSON.parse(text); } catch (e) { return; }
    if (!m || !m.depthMap) return;
    if (m.status) setStatus(m.status);
    if (m.error) { setHtml(null); setStatus('Não deu certo: ' + m.error); }
    if (m.normal) { setMaps(m); setHtml(null); setStatus(''); }
  };
  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    const listen = e => typeof e.data === 'string' && receive(e.data);
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, []);

  const generate = async () => {
    if (Platform.OS !== 'web' && !DepthWebView) { setStatus('Falta instalar o react-native-webview.'); return; }
    setStatus('Preparando...');
    try {
      let src = layer.uri;
      if (Platform.OS !== 'web' && !src.startsWith('data:') && !src.startsWith('http')) {
        src = 'data:image/jpeg;base64,' + (await new File(src).base64());
      }
      setHtml(depthHtml(src));
    } catch (e) { setStatus('Não consegui ler a imagem.'); }
  };

  const isImage = layer.type === 'image';
  const map = maps && (invert ? maps.inverted : maps.normal);
  const button = (label, onPress, primary) => (
    <TouchableOpacity onPress={onPress} style={{ flex: 1, margin: 4, paddingVertical: 12, borderRadius: 20, alignItems: 'center', backgroundColor: primary ? C.teal : C.card }}>
      <Text style={{ color: C.white, fontWeight: '700' }}>{label}</Text>
    </TouchableOpacity>
  );
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 70, elevation: 70, padding: 16, backgroundColor: C.panel, borderTopLeftRadius: 16, borderTopRightRadius: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
        <Text style={{ flex: 1, color: C.white, fontWeight: '700', fontSize: 15 }}>Mapa de profundidade</Text>
        <TouchableOpacity onPress={onClose}><Ionicons name="close" size={22} color={C.light} /></TouchableOpacity>
      </View>
      {fx && !regen && !map ? (
        <ScrollView style={{ maxHeight: 250 }}>
          {[['camX', 'Câmera X', 4, -60, 60], ['camY', 'Câmera Y', 4, -60, 60], ['strength', 'Força', 0.25, 0, 4], ['plane', 'Plano parado', 0.1, 0, 1], ['blur', 'Desfoque', 0.5, 0, 6], ['fog', 'Névoa', 0.1, 0, 1]].map(([key, label, step, min, max]) => (
            <View key={key} style={{ flexDirection: 'row', alignItems: 'center', height: 38 }}>
              <Text style={{ flex: 1, color: C.white }}>{label}</Text>
              {[-1, 1].map(dir => (
                <TouchableOpacity
                  key={dir}
                  onPress={() => onFx({ [key]: Math.round(Math.min(max, Math.max(min, fx[key] + dir * step)) * 100) / 100 })}
                  style={{ order: dir < 0 ? 1 : 3, width: 40, alignItems: 'center' }}
                >
                  <Ionicons name={dir < 0 ? 'remove-circle-outline' : 'add-circle-outline'} size={26} color={C.teal} />
                </TouchableOpacity>
              )).reduce((a, b) => [a, <Text key="v" style={{ width: 48, textAlign: 'center', color: C.light }}>{fx[key]}</Text>, b])}
            </View>
          ))}
          <View style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 6 }}>
            <Text style={{ flex: 1, color: C.white }}>Cor da névoa</Text>
            {['#B0C4DE', '#FFFFFF', '#000000', '#FF4444', '#C9A97F', '#27B3C6'].map(color => (
              <TouchableOpacity key={color} onPress={() => onFx({ fogColor: color })} style={{ width: 24, height: 24, marginLeft: 6, borderRadius: 12, backgroundColor: color, borderWidth: fx.fogColor === color ? 3 : 1, borderColor: C.teal }} />
            ))}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={{ flex: 1, color: C.white }}>Inverter mapa</Text>
            <Switch value={fx.invert} onValueChange={invertMap => onFx({ invert: invertMap })} trackColor={{ true: C.teal }} />
          </View>
          <View style={{ flexDirection: 'row' }}>
            {button('Zerar', () => onFx(DEPTH_FX))}
            {button('Gerar novo mapa', () => setRegen(true))}
          </View>
        </ScrollView>
      ) : map ? (
        <>
          <Image source={{ uri: map }} resizeMode="contain" style={{ height: 150, marginBottom: 8 }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
            <Text style={{ flex: 1, color: C.white }}>Inverter cores (preto = perto)</Text>
            <Switch value={invert} onValueChange={setInvert} trackColor={{ true: C.teal }} />
          </View>
          <View style={{ flexDirection: 'row' }}>
            {button('Descartar', () => setMaps(null))}
            {button('Usar', () => { onUse(map); setMaps(null); setRegen(false); }, true)}
          </View>
        </>
      ) : (
        <>
          <Text style={{ color: C.gray, marginBottom: 10 }}>
            {isImage ? 'Cria um mapa (branco = perto, preto = longe) numa camada nova e escondida. A primeira vez precisa de internet.' : 'Por enquanto funciona só em fotos. Vídeo vem numa próxima etapa.'}
          </Text>
          {status ? <Text style={{ color: C.light, marginBottom: 8 }}>{status}</Text> : null}
          {isImage && !html ? <View style={{ flexDirection: 'row' }}>{button('Gerar mapa de profundidade', generate, true)}</View> : null}
        </>
      )}
      {html ? (
        <View style={{ width: 1, height: 1, opacity: 0.01 }}>
          {Platform.OS === 'web'
            ? React.createElement('iframe', { srcDoc: html, style: { width: 1, height: 1, border: 0 } })
            : <DepthWebView originWhitelist={['*']} javaScriptEnabled source={{ html, baseUrl: 'https://localhost' }} onMessage={e => receive(e.nativeEvent.data)} />}
        </View>
      ) : null}
    </View>
  );
};

const MEDIA_TOOLS = {
  image: [
    [['border', 'Borda e sombra', 'browsers-outline'], ['opacity', 'Mistura e opacidade', 'water-outline'], ['animate', 'Animar', 'star-outline'], ['depth', 'Profundidade', 'layers-outline']],
    [['transform', 'Mover e transformar', 'move-outline'], ['puppet', 'Puppet', 'brush-outline'], ['bones', 'Ossos', 'git-commit-outline'], ['effects', 'Efeitos', 'sparkles-outline'], ['replace', 'Substituir', 'swap-horizontal-outline']],
  ],
  video: [
    [['opacity', 'Mistura e opacidade', 'water-outline'], ['animate', 'Animar', 'star-outline'], ['puppet', 'Puppet', 'brush-outline'], ['cutbg', 'Recortar fundo', 'cut-outline'], ['depth', 'Profundidade', 'layers-outline']],
    [['transform', 'Mover e transformar', 'move-outline'], ['track', 'Rastrear movimento', 'scan-outline'], ['bones', 'Ossos', 'git-commit-outline'], ['effects', 'Efeitos', 'sparkles-outline'], ['replace', 'Substituir', 'swap-horizontal-outline']],
  ],
  bone: [
    [['opacity', 'Mistura e opacidade', 'water-outline'], ['animate', 'Animar', 'star-outline']],
    [['transform', 'Mover e transformar', 'move-outline'], ['puppet', 'Puppet', 'brush-outline'], ['bones', 'Ossos', 'git-commit-outline'], ['effects', 'Efeitos', 'sparkles-outline']],
  ],
  other: [
    [['opacity', 'Mistura e opacidade', 'water-outline'], ['animate', 'Animar', 'star-outline'], ['transform', 'Mover e transformar', 'move-outline'], ['effects', 'Efeitos', 'sparkles-outline']],
  ],
};

// Moldura das folhas de baixo (mesmo visual do "Editar forma")
const ShapeSheetFrame = ({ title, onClose, children, maxHeight = 330 }) => (
  <View
    style={{
      position: 'absolute',
      bottom: 0,
      left: 0,
      right: 0,
      backgroundColor: C.sheet,
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      borderWidth: 1,
      borderColor: '#2B2420',
      paddingBottom: 24,
      overflow: 'hidden',
      zIndex: 60,
      elevation: 60,
    }}
  >
    <StripeBand />
    <PanelHeader title={title} onClose={onClose} />
    <ScrollView style={{ maxHeight }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  </View>
);

// ======================= ANIMAR =======================
// x/y = fração da largura do preview | scale = multiplicador | rotation = graus | fillOpacity = 0-100
const SLIDE_DIRS = [
  ['da esquerda', -1, 0], ['da direita', 1, 0], ['de cima', 0, -1], ['de baixo', 0, 1],
  ['do canto sup. esq.', -1, -1], ['do canto sup. dir.', 1, -1],
  ['do canto inf. esq.', -1, 1], ['do canto inf. dir.', 1, 1],
];
const SLIDE_DISTS = [['curto', 0.3], ['', 0.8], ['longo', 1.5]];

const ANIM_PRESETS = [
  // ---- Bounce ----
  { id: 'baixo', cat: 'Bounce', name: 'Mola de baixo', from: { y: 0.8 }, bounce: true },
  { id: 'cima', cat: 'Bounce', name: 'Mola de cima', from: { y: -0.8 }, bounce: true },
  { id: 'esq', cat: 'Bounce', name: 'Mola da esquerda', from: { x: -0.8 }, bounce: true },
  { id: 'dir', cat: 'Bounce', name: 'Mola da direita', from: { x: 0.8 }, bounce: true },
  { id: 'pop', cat: 'Bounce', name: 'Pop elástico', from: { scale: 0 }, bounce: true },
  { id: 'girando', cat: 'Bounce', name: 'Pop girando', from: { scale: 0, rotation: -180 }, bounce: true },
  { id: 'pop-baixo', cat: 'Bounce', name: 'Pop de baixo', from: { scale: 0, y: 0.5 }, bounce: true },
  { id: 'pop-cima', cat: 'Bounce', name: 'Pop de cima', from: { scale: 0, y: -0.5 }, bounce: true },
  { id: 'salto', cat: 'Bounce', name: 'Salto', from: { y: 0.3, fillOpacity: 0 }, bounce: true },
  // ---- Deslizar (direção x distância x com/sem fade) ----
  ...[false, true].flatMap(fade =>
    SLIDE_DISTS.flatMap(([distLabel, dist]) =>
      SLIDE_DIRS.map(([dirLabel, dx, dy]) => {
        const from = {};
        if (dx) from.x = dx * dist;
        if (dy) from.y = dy * dist;
        if (fade) from.fillOpacity = 0;
        return {
          id: `slide-${dirLabel}-${distLabel}-${fade ? 'f' : 'n'}`,
          cat: 'Deslizar',
          name: `Deslizar${distLabel ? ' ' + distLabel : ''}${fade ? ' + fade' : ''} ${dirLabel}`,
          from,
        };
      })
    )
  ),
  // ---- Zoom ----
  { id: 'zoom', cat: 'Zoom', name: 'Zoom de dentro', from: { scale: 0.3, fillOpacity: 0 } },
  { id: 'zoom-fora', cat: 'Zoom', name: 'Zoom de fora', from: { scale: 2, fillOpacity: 0 } },
  { id: 'zoom-suave', cat: 'Zoom', name: 'Zoom suave', from: { scale: 0.7, fillOpacity: 0 } },
  // ---- Girar ----
  { id: 'girar', cat: 'Girar', name: 'Girar entrando', from: { rotation: -90, fillOpacity: 0 } },
  { id: 'girar-inv', cat: 'Girar', name: 'Girar inverso', from: { rotation: 90, fillOpacity: 0 } },
  { id: 'giro-total', cat: 'Girar', name: 'Giro completo', from: { rotation: -360, scale: 0.3 } },
  // ---- Fade ----
  { id: 'fade', cat: 'Fade', name: 'Fade', from: { fillOpacity: 0 } },
];

// Ênfase: a camada se mexe no meio do clipe e volta ao normal.
// scale/fillOpacity = multiplicador do valor atual | rotation = soma em graus | x/y = soma (fração da largura)
const EMPH_PRESETS = [
  { id: 'e-pulso', cat: 'Pulsar', name: 'Pulsar', emph: { scale: [1, 1.15, 1, 1.15, 1] } },
  { id: 'e-batida', cat: 'Pulsar', name: 'Batida', emph: { scale: [1, 1.3, 1] } },
  { id: 'e-coracao', cat: 'Pulsar', name: 'Batimento', emph: { scale: [1, 1.25, 1.05, 1.25, 1] } },
  { id: 'e-balancar', cat: 'Balanço', name: 'Balançar', emph: { rotation: [0, -12, 12, -8, 8, 0] } },
  { id: 'e-pendulo', cat: 'Balanço', name: 'Pêndulo', emph: { rotation: [0, -25, 25, -25, 25, 0] } },
  { id: 'e-tremer', cat: 'Tremor', name: 'Tremer', emph: { x: [0, 0.03, -0.03, 0.03, -0.03, 0] } },
  { id: 'e-pular', cat: 'Pular', name: 'Pular', emph: { y: [0, -0.15, 0, -0.1, 0] } },
  { id: 'e-piscar', cat: 'Piscar', name: 'Piscar', emph: { fillOpacity: [1, 0.2, 1, 0.2, 1] } },
];
const ANIM_PROPS = ['x', 'y', 'scale', 'rotation', 'fillOpacity'];
const ANIM_DEFAULTS = { x: 0, y: 0, scale: 100, rotation: 0, fillOpacity: 100 };

// Gera os keyframes de um preset pronto, partindo do valor atual da camada
const ANIM_BASE = 1; // duração natural (s) quando Duração = 1×

const buildPresetKfs = (layer, preset, width, mult, bounce, mode) => {
  const len = layer.duration || 5;
  const d = Math.min(ANIM_BASE * mult, len);
  const out = {};

  // Ênfase: valores sobem e descem no meio do clipe
  if (preset.emph) {
    const t0 = Math.max(0, (len - d) / 2);
    Object.entries(preset.emph).forEach(([prop, steps]) => {
      const rest = layer[prop] ?? ANIM_DEFAULTS[prop];
      out[prop] = steps.map((f, i) => {
        const t = t0 + (d * i) / Math.max(steps.length - 1, 1);
        let v;
        if (prop === 'scale') v = rest * f;
        else if (prop === 'fillOpacity') v = Math.max(0, Math.min(100, rest * f));
        else if (prop === 'rotation') v = rest + f;
        else v = rest + f * width; // x / y
        return { t, v };
      });
    });
    return out;
  }

  // Entrada / Saída
  Object.entries(preset.from).forEach(([prop, f]) => {
    const rest = layer[prop] ?? ANIM_DEFAULTS[prop];
    const from = prop === 'scale' ? rest * f
      : prop === 'fillOpacity' ? f
      : prop === 'rotation' ? rest + f
      : rest + f * width;
    const list = [{ t: 0, v: from }];
    if (bounce > 0) {
      const lim = v => (prop === 'fillOpacity' ? Math.max(0, Math.min(100, v)) : v);
      const swing = rest - from;
      list.push({ t: d * 0.7, v: lim(rest + swing * 0.12 * bounce) });
      list.push({ t: d * 0.85, v: lim(rest - swing * 0.04 * bounce) });
    }
    list.push({ t: d, v: rest });
    out[prop] = mode === 'out' ? list.map(k => ({ t: len - k.t, v: k.v })).reverse() : list;
  });
  return out;
};

// Mescla a animação nova com a que a forma já tem: mantém os keyframes
// fora do trecho coberto pela nova e troca só o que cai dentro dele
// (entrada + saída convivem; reaplicar a mesma troca só ela).
const mergeAnimKfs = (layer, incoming) => {
  const out = {};
  Object.entries(incoming).forEach(([p, list]) => {
    const old = getKfList(layer, p);
    if (!old.length || !list.length) {
      out[p] = list;
      return;
    }
    const a = Math.min(...list.map(k => k.t));
    const b = Math.max(...list.map(k => k.t));
    const kept = old.filter(k => k.t < a - KF_EPS || k.t > b + KF_EPS);
    out[p] = [...kept, ...list].sort((x, y) => x.t - y.t);
  });
  return out;
};

const ANIM_LABELS = {
  x: 'Posição X',
  y: 'Posição Y',
  scale: 'Escala',
  rotation: 'Rotação',
  fillOpacity: 'Opacidade',
};

// Limites do valor de cada propriedade animada
const animRangeOf = (prop, width) =>
  prop === 'x' || prop === 'y'
    ? { min: -Math.round(width * 1.5), max: Math.round(width * 1.5), unit: '' }
    : prop === 'scale'
      ? { min: 0, max: 300, unit: '%' }
      : prop === 'rotation'
        ? { min: -360, max: 360, unit: '°' }
        : { min: 0, max: 100, unit: '%' };

// Janela de tempo visível: do primeiro ao último keyframe, com folga
const ANIM_ND = Platform.OS !== 'web';

// Quadradinho que repete a animação do preset, como nos cards do vídeo
const AnimPreview = ({ item, mode }) => {
  const p = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const isOut = mode === 'out';
    const easing = item.emph ? Easing.inOut(Easing.quad)
      : item.bounce ? (isOut ? Easing.in(Easing.back(1.6)) : Easing.out(Easing.back(2.4)))
      : (isOut ? Easing.in(Easing.cubic) : Easing.out(Easing.cubic));
    p.setValue(0);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(p, { toValue: 1, duration: item.emph ? 1100 : 900, easing, useNativeDriver: ANIM_ND }),
        Animated.delay(650),
        Animated.timing(p, { toValue: 0, duration: 0, useNativeDriver: ANIM_ND }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [item.id, mode]);

  const transforms = [];
  let opacity = 1;
  const isOut = mode === 'out';

  if (item.emph) {
    const lerpSteps = (steps, mapper) => ({
      inputRange: steps.map((_, i) => i / Math.max(steps.length - 1, 1)),
      outputRange: steps.map(mapper),
    });
    const e = item.emph;
    if (e.scale) transforms.push({ scale: p.interpolate(lerpSteps(e.scale, v => v)) });
    if (e.rotation) transforms.push({ rotate: p.interpolate(lerpSteps(e.rotation, v => `${v}deg`)) });
    if (e.x) transforms.push({ translateX: p.interpolate(lerpSteps(e.x, v => v * 120)) });
    if (e.y) transforms.push({ translateY: p.interpolate(lerpSteps(e.y, v => v * 120)) });
    if (e.fillOpacity) opacity = p.interpolate({ ...lerpSteps(e.fillOpacity, v => v), extrapolate: 'clamp' });
  } else if (item.from) {
    const f = item.from;
    const range = (a, b) => (isOut ? [b, a] : [a, b]);
    if (f.x !== undefined) transforms.push({ translateX: p.interpolate({ inputRange: [0, 1], outputRange: range(f.x * 60, 0).map(v => v) }) });
    if (f.y !== undefined) transforms.push({ translateY: p.interpolate({ inputRange: [0, 1], outputRange: range(f.y * 60, 0) }) });
    if (f.scale !== undefined) transforms.push({ scale: p.interpolate({ inputRange: [0, 1], outputRange: range(f.scale, 1) }) });
    if (f.rotation !== undefined) transforms.push({ rotate: p.interpolate({ inputRange: [0, 1], outputRange: range(f.rotation, 0).map(v => `${v}deg`) }) });
    if (f.fillOpacity !== undefined) {
      opacity = p.interpolate({ inputRange: [0, 1], outputRange: range(f.fillOpacity / 100, 1), extrapolate: 'clamp' });
    }
  }

  return (
    <View style={{ height: 96, borderRadius: 14, backgroundColor: '#0E1A1D', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      <Animated.View
        style={{
          width: 44, height: 44, borderRadius: 11, backgroundColor: C.teal,
          borderWidth: 2, borderColor: '#7FE0EC', opacity, transform: transforms,
        }}
      >
        <View style={{ position: 'absolute', top: 6, left: 6, width: 9, height: 9, borderRadius: 5, backgroundColor: '#FFFFFF' }} />
      </Animated.View>
    </View>
  );
};

const AnimatePanel = ({ layer, width, onApply, onClose }) => {
  const [mode, setMode] = useState('in'); // in | emph | out
  const [cat, setCat] = useState('Todos');
  const [favs, setFavs] = useState([]);
  const [mine, setMine] = useState([]);
  const [name, setName] = useState('');

  // Favoritos e criações ficam no aparelho: valem para todos os projetos
  useEffect(() => {
    AsyncStorage.multiGet(['dzx_anim_favs', 'dzx_anim_mine'])
      .then(([[, f], [, m]]) => {
        if (f) setFavs(JSON.parse(f));
        if (m) setMine(JSON.parse(m));
      })
      .catch(() => {});
  }, []);
  const persist = (key, setter, list) => {
    setter(list);
    AsyncStorage.setItem(key, JSON.stringify(list)).catch(() => {});
  };
  const toggleFav = id =>
    persist('dzx_anim_favs', setFavs, favs.includes(id) ? favs.filter(f => f !== id) : [...favs, id]);

  // Salva os keyframes da forma selecionada como criação
  const saveCreation = () => {
    const kfs = {};
    ANIM_PROPS.forEach(p => {
      const list = getKfList(layer, p);
      if (list.length) kfs[p] = p === 'x' || p === 'y' ? list.map(k => ({ t: k.t, v: k.v / width })) : list;
    });
    if (!Object.keys(kfs).length) {
      Alert.alert('Animar', 'Crie keyframes em Mover e transformar antes de salvar.');
      return;
    }
    const item = { id: 'c' + Date.now(), name: name.trim() || 'Minha animação ' + (mine.length + 1), cat: 'Criações', kfs };
    persist('dzx_anim_mine', setMine, [...mine, item]);
    setName('');
  };

  // As escolhas ficam guardadas na própria camada (layer.anim)
  const slots = layer.anim?.slots || {};
  const cfg = slots[mode] || {};
  const findItem = id => [...ANIM_PRESETS, ...EMPH_PRESETS, ...mine].find(i => i.id === id);
  const mult = cfg.mult ?? 1;
  const bounce = cfg.bounce ?? (findItem(cfg.id)?.bounce ? 1 : 0);

  // Refaz a animação a partir dos keyframes originais, para não sobrar resto do efeito anterior
  const update = (patch, live) => {
    const current = layer.keyframes || {};
    const intact = !!layer.anim && layer.anim.sig === JSON.stringify(current);
    const base = intact ? layer.anim.base : current;
    // Se os keyframes foram editados à mão, não sobrescreve os efeitos antigos
    const kept = intact ? slots : Object.fromEntries(
      Object.entries(slots).map(([m, { id, ...rest }]) => [m, rest])
    );
    const next = { ...kept, [mode]: { ...kept[mode], ...patch } };
    let kfs = base;
    let fresh = {};
    ['in', 'emph', 'out'].forEach(m => {
      const c = next[m];
      const item = findItem(c?.id);
      if (!item) return;
      const target = { ...layer, keyframes: kfs };
      const k = c.mult ?? 1;
      let out = {};
      if (!item.kfs) out = buildPresetKfs(target, item, width, k, c.bounce ?? (item.bounce ? 1 : 0), m);
      else {
        Object.entries(item.kfs).forEach(([p, list]) => {
          out[p] = list.map(q => ({ t: q.t * k, v: p === 'x' || p === 'y' ? q.v * width : q.v }));
        });
      }
      if (m === mode) fresh = out;
      kfs = { ...kfs, ...mergeAnimKfs(target, out) };
    });
    onApply(kfs, { base, slots: next, sig: JSON.stringify(kfs) }, live, fresh);
  };

  const apply = item => update({ id: item.id }, false);
  const changeMult = v => update({ mult: v }, true);
  const changeBounce = v => update({ bounce: v }, true);

  const remove = item =>
    Alert.alert('Apagar', `Apagar "${item.name}"?`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Apagar',
        style: 'destructive',
        onPress: () => {
          persist('dzx_anim_mine', setMine, mine.filter(m => m.id !== item.id));
          persist('dzx_anim_favs', setFavs, favs.filter(f => f !== item.id));
        },
      },
    ]);

  const pool = mode === 'emph' ? EMPH_PRESETS : ANIM_PRESETS;
  const cats = ['Todos', ...pool.reduce((acc, i) => (acc.includes(i.cat) ? acc : [...acc, i.cat]), [])];
  const countOf = c => (c === 'Todos' ? pool.length : pool.filter(i => i.cat === c).length);
  const chipList = [...cats.map(c => [c, `${c}`, countOf(c)]), ['__fav', 'Favoritos', null], ['__mine', 'Criações', null]];

  const items = cat === '__mine' ? mine
    : cat === '__fav' ? [...ANIM_PRESETS, ...EMPH_PRESETS, ...mine].filter(i => favs.includes(i.id))
    : cat === 'Todos' ? pool
    : pool.filter(i => i.cat === cat);

  const MODES = [['in', 'Entrada', 'log-in-outline'], ['emph', 'Ênfase', 'sparkles-outline'], ['out', 'Saída', 'log-out-outline']];

  return (
    <View
      style={{
        position: 'absolute', bottom: 0, left: 0, right: 0,
        backgroundColor: C.sheet, borderTopLeftRadius: 24, borderTopRightRadius: 24,
        borderWidth: 1, borderColor: C.line, paddingBottom: 16, overflow: 'hidden',
        zIndex: 60, elevation: 60,
      }}
    >
      {/* Cabeçalho: seta + Animar */}
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 10 }}>
        <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Ionicons name="arrow-back" size={24} color={C.white} />
        </TouchableOpacity>
        <Text style={{ color: C.white, fontSize: 17, fontWeight: '600', marginLeft: 18 }}>Animar</Text>
      </View>

      <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {/* Duração e Bounce */}
        <View style={{ marginHorizontal: 12, borderRadius: 16, backgroundColor: C.card, paddingBottom: 12 }}>
          <ShapeSlider label="Duração" value={mult} min={0.2} max={3} step={0.1} decimals={1} unit="×" onChange={changeMult} />
          <Text style={{ color: C.gray, fontSize: 12, paddingHorizontal: 16 }}>
            Mais longo = mais lento, mais curto = mais rápido. Mesma curva.
          </Text>
          {mode === 'in' && (
            <>
              <ShapeSlider label="Bounce na chegada" value={bounce} min={0} max={2} step={0.1} decimals={1} onChange={changeBounce} />
              <Text style={{ color: C.gray, fontSize: 12, paddingHorizontal: 16 }}>
                Acrescenta um quique de mola quando a entrada chega. 0 = igual ao original.
              </Text>
            </>
          )}
        </View>

        {/* Movimento */}
        <View style={{ paddingHorizontal: 16, marginTop: 18 }}>
          <Text style={{ color: C.white, fontSize: 20, fontWeight: '800' }}>Movimento</Text>
          <Text style={{ color: C.gray, fontSize: 13, marginTop: 6, lineHeight: 19 }}>
            Escolha como a camada entra, se mexe e sai. Toque num quadro para usar.
          </Text>

          <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
            {MODES.map(([id, label, icon]) => {
              const on = mode === id;
              return (
                <TouchableOpacity
                  key={id}
                  onPress={() => { setMode(id); setCat('Todos'); }}
                  style={{
                    flex: 1, height: 44, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
                    backgroundColor: on ? C.teal : C.card,
                  }}
                >
                  <Ionicons name={icon} size={18} color={on ? C.ink : C.gray} />
                  <Text style={{ color: on ? C.ink : C.white, fontSize: 14, fontWeight: '700', marginLeft: 6 }}>{label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Categorias */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 12 }}>
          {chipList.map(([id, label, count]) => {
            const on = cat === id;
            return (
              <TouchableOpacity
                key={id}
                onPress={() => setCat(id)}
                style={{
                  height: 36, paddingHorizontal: 14, borderRadius: 18, marginRight: 8, flexDirection: 'row', alignItems: 'center',
                  borderWidth: 2, borderColor: on ? '#E5705F' : 'transparent', backgroundColor: on ? C.tealDeep : 'transparent',
                }}
              >
                <Text style={{ color: on ? C.white : C.gray, fontSize: 14, fontWeight: on ? '700' : '500' }}>{label}</Text>
                {count !== null && <Text style={{ color: on ? C.white : C.gray, fontSize: 14, fontWeight: '700', marginLeft: 6 }}>{count}</Text>}
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {cat === '__mine' && (
          <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16, marginBottom: 10 }}>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Nome da criação"
              placeholderTextColor="#A89A91"
              style={{ flex: 1, height: 40, borderRadius: 12, backgroundColor: C.card, color: '#F5F0E8', paddingHorizontal: 12 }}
            />
            <TouchableOpacity onPress={saveCreation} style={{ height: 40, paddingHorizontal: 16, borderRadius: 12, backgroundColor: C.tealDeep, justifyContent: 'center' }}>
              <Text style={{ color: '#7FE0EC', fontWeight: '700' }}>Salvar</Text>
            </TouchableOpacity>
          </View>
        )}

        {!items.length && <Text style={{ color: C.gray, paddingHorizontal: 16, paddingVertical: 12 }}>Nada aqui ainda.</Text>}

        {/* Cards */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', paddingHorizontal: 16 }}>
          {items.map(item => {
            const on = cfg.id === item.id;
            return (
              <TouchableOpacity
                key={item.id}
                activeOpacity={0.8}
                onPress={() => apply(item)}
                onLongPress={item.kfs ? () => remove(item) : undefined}
                style={{ width: '48.5%', marginBottom: 14 }}
              >
                <View style={{ borderRadius: 16, borderWidth: 2, borderColor: on ? C.teal : 'transparent' }}>
                  {item.kfs
                    ? <View style={{ height: 96, borderRadius: 14, backgroundColor: '#0E1A1D', alignItems: 'center', justifyContent: 'center' }}>
                        <Ionicons name="color-wand-outline" size={30} color={C.teal} />
                      </View>
                    : <AnimPreview item={item} mode={mode} />}
                  <TouchableOpacity onPress={() => toggleFav(item.id)} hitSlop={10} style={{ position: 'absolute', top: 6, right: 6 }}>
                    <Ionicons name={favs.includes(item.id) ? 'star' : 'star-outline'} size={18} color="#C9A97F" />
                  </TouchableOpacity>
                </View>
                <Text numberOfLines={2} style={{ color: C.white, fontSize: 15, fontWeight: '700', marginTop: 8 }}>{item.name}</Text>
                <Text style={{ color: '#E5705F', fontSize: 13, fontWeight: '600', marginTop: 2 }}>{(item.cat || 'Criações').toLowerCase()}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
};

const SHAPE_SWATCHES = ['#FFD23F', '#FFFFFF', '#050505', '#D75B50', '#B98A61', '#C9A97F', '#829B83', '#087F91', '#27B3C6', '#9657E8', '#4D7CFF', '#E8A0BF'];

// ======================= PREENCHIMENTO (Nenhum / Sólido / Gradiente / Imagem) =======================
const HEX6 = /^#[0-9A-Fa-f]{6}$/;

const normalizeHex = text => {
  let t = String(text || '').trim().replace(/[^0-9a-fA-F#]/g, '');
  if (!t.startsWith('#')) t = '#' + t;
  if (/^#[0-9a-fA-F]{3}$/.test(t)) t = '#' + t[1] + t[1] + t[2] + t[2] + t[3] + t[3];
  return HEX6.test(t) ? t.toUpperCase() : null;
};

const hexToRgb = hex => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
};

const rgbToHex = (r, g, b) =>
  '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();

const lerpHex = (a, b, p) => {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  if (!A || !B) return a;
  return rgbToHex(A.r + (B.r - A.r) * p, A.g + (B.g - A.g) * p, A.b + (B.b - A.b) * p);
};

const hexToHsv = hex => {
  const c = hexToRgb(hex) || { r: 255, g: 255, b: 255 };
  const r = c.r / 255, g = c.g / 255, b = c.b / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max ? (d / max) * 100 : 0, v: max * 100 };
};

const hsvToHex = (h, s, v) => {
  const S = s / 100, V = v / 100;
  const f = n => {
    const k = (n + h / 60) % 6;
    return V - V * S * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return rgbToHex(f(5) * 255, f(3) * 255, f(1) * 255);
};

const hexToRgba = (hex, alpha = 100) => {
  const c = hexToRgb(hex);
  if (!c) return hex || '#FFFFFF';
  return `rgba(${c.r},${c.g},${c.b},${Math.max(0, Math.min(100, alpha)) / 100})`;
};

// Propriedades de preenchimento que podem ser animadas (keyframes) e a curva entre elas
const FILL_KF_PROPS = ['color', 'gradC1', 'gradC2', 'gradAngle', 'fillOpacity'];
const FILL_EASINGS = [
  ['linear', 'Linear'],
  ['suave', 'Suave'],
    ['entrada', 'Entrada'],
  ['saida', 'Saída'],
  ['degrau', 'Degrau'],
];

const applyFillEasing = (mode, p) => {
  switch (mode) {
    case 'suave': return p * p * (3 - 2 * p);
    case 'entrada': return p * p;
        case 'saida': return 1 - (1 - p) * (1 - p);
    case 'degrau': return p >= 1 ? 1 : 0;
    default: return p;
  }
  };

// Monta a cor final da forma (e as definições SVG do gradiente/imagem) no instante atual.
// `val(prop, fallback)` devolve o valor já animado pelos keyframes.
const buildFill = (layer, val) => {
  const mode = layer.fillMode || 'solid';
  const alpha = val('fillOpacity', layer.fillOpacity ?? 100);
  const base = val('color', layer.color || '#FFFFFF');
  const id = `fill_${layer.id}`;
    const clear = 'rgba(0,0,0,0)';

  if (mode === 'none') return { color: clear, fallback: clear, defs: null };

  if (mode === 'gradient') {
    const c1 = val('gradC1', layer.gradC1 ?? base);
    const c2 = val('gradC2', layer.gradC2 ?? '#9657E8');
    const rad = ((val('gradAngle', layer.gradAngle ?? 90) % 360) * Math.PI) / 180;
    const dx = Math.sin(rad) / 2;
    const dy = -Math.cos(rad) / 2;
    const pct = n => `${(n * 100).toFixed(1)}%`;
    const a = Math.max(0, Math.min(100, alpha)) / 100;

    return {
      color: `url(#${id})`,
      fallback: hexToRgba(c1, alpha),
      defs: (
        <Defs>
          <LinearGradient id={id} x1={pct(0.5 - dx)} y1={pct(0.5 - dy)} x2={pct(0.5 + dx)} y2={pct(0.5 + dy)}>
            <Stop offset="0" stopColor={c1} stopOpacity={a} />
            <Stop offset="1" stopColor={c2} stopOpacity={a} />
          </LinearGradient>
        </Defs>
      ),
    };
  }

  if (mode === 'image') {
    if (!layer.fillUri) return { color: clear, fallback: clear, defs: null };

    return {
      color: `url(#${id})`,
      fallback: hexToRgba('#FFFFFF', alpha),
      defs: (
        <Defs>
          <Pattern id={id} patternUnits="objectBoundingBox" patternContentUnits="objectBoundingBox" x="0" y="0" width="1" height="1">
            <SvgImage
              x="0"
              y="0"
              width="1"
              height="1"
              href={{ uri: layer.fillUri }}
              preserveAspectRatio="xMidYMid slice"
              opacity={Math.max(0, Math.min(100, alpha)) / 100}
            />
          </Pattern>
        </Defs>
      ),
    };
  }

  const solid = alpha >= 100 ? base : hexToRgba(base, alpha);
  return { color: solid, fallback: solid, defs: null };
};

// Símbolo de keyframe: losango com "+" dentro
const CurveIcon = ({ size = 26, color = '#F5F0E8' }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M3 3 H21 V21 H3 Z M9 3 V21 M15 3 V21 M3 9 H21 M3 15 H21" stroke={color} strokeOpacity={0.3} strokeWidth={1} fill="none" />
    <Path d="M4 20 C14 20 10 4 20 4" stroke={color} strokeWidth={2} strokeLinecap="round" fill="none" />
    <Path d="M2 20 a2 2 0 1 0 4 0 a2 2 0 1 0 -4 0 M18 4 a2 2 0 1 0 4 0 a2 2 0 1 0 -4 0" fill={color} />
  </Svg>
);

const FillKeyframeIcon = ({ state = 'none', size = 26 }) => {
  const on = state === 'on';
  const has = state === 'has';
  const body = on ? C.teal : has ? 'none' : C.white;
  const stroke = on || has ? C.teal : C.white;
  const plus = on ? C.sheet : has ? C.teal : C.sheet;

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M10 4 L17.5 12 L10 20 L2.5 12 Z" fill={body} stroke={stroke} strokeWidth={1.8} strokeLinejoin="round" />
      <Path d="M10 9 V15 M7 12 H13" stroke={plus} strokeWidth={1.8} strokeLinecap="round" fill="none" />
      <Path d="M16.5 4.5 L22 12 L16.5 19.5" stroke={stroke} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
};

const FillPanel = ({
  layer,
  val,
  kfStateOf,
  onClose,
  begin,
  setProp,
  setProps,
  toggleKfs,
  projectColors = [],
  savedColors = [],
  onSaveColor,
  onPickImage,
  onDefaultColor,
  onEyedrop,
}) => {
  const [pop, setPop] = useState(false);
  const [tool, setTool] = useState('palette'); // 'palette' | 'project' | 'adjust'
  const [stop, setStop] = useState(1); // ponta do gradiente em edição

  const mode = layer.fillMode || 'solid';
  const base = val('color', layer.color || '#FFFFFF');
  const c1 = val('gradC1', layer.gradC1 ?? base);
  const c2 = val('gradC2', layer.gradC2 ?? '#9657E8');
  const angle = val('gradAngle', layer.gradAngle ?? 90);
  const alpha = Math.round(val('fillOpacity', layer.fillOpacity ?? 100));

  const editing = String(mode === 'gradient' ? (stop === 1 ? c1 : c2) : base).toUpperCase();
  const editProp = mode === 'gradient' ? (stop === 1 ? 'gradC1' : 'gradC2') : 'color';

  const writeColor = hex => {
    setProp(editProp, hex);
    if (mode !== 'gradient' && onDefaultColor) onDefaultColor(hex);
  };
  const applyColor = hex => {
    begin();
    writeColor(hex);
  };

  const changeMode = m => {
    if (m === mode) return;

    if (m === 'image' && !layer.fillUri) {
      onPickImage();
      return;
    }

    begin();
    if (m === 'gradient') {
      setProps({
        fillMode: m,
        gradC1: layer.gradC1 ?? base,
        gradC2: layer.gradC2 ?? '#9657E8',
        gradAngle: layer.gradAngle ?? 90,
      });
    } else {
      setProp('fillMode', m);
    }
  };

  // Keyframe: liga/desliga nas propriedades de preenchimento do modo atual
  const kfPairs =
    mode === 'solid'
      ? [['color', base], ['fillOpacity', alpha]]
      : mode === 'gradient'
        ? [['gradC1', c1], ['gradC2', c2], ['gradAngle', angle], ['fillOpacity', alpha]]
        : mode === 'image'
          ? [['fillOpacity', alpha]]
          : [];
  const kfState = kfPairs.length ? kfStateOf(layer, kfPairs[0][0]) : 'none';

  const easing = layer.fillEasing || 'linear';
  const easingLabel = (FILL_EASINGS.find(([id]) => id === easing) || FILL_EASINGS[0])[1];
  const cycleEasing = () => {
    const i = FILL_EASINGS.findIndex(([id]) => id === easing);
    begin();
    setProp('fillEasing', FILL_EASINGS[(i + 1) % FILL_EASINGS.length][0]);
  };

  const hsv = hexToHsv(editing);

  const luminance = hex => {
    const c = hexToRgb(hex) || { r: 255, g: 255, b: 255 };
    return (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255;
  };
  const barText = luminance(editing) > 0.6 ? '#17110C' : '#F5F0E8';

  const tabs = [
    ['none', 'ban-outline'],
    ['solid', 'water-outline'],
    ['gradient', 'color-filter-outline'],
    ['image', 'image-outline'],
  ];

  const tools = [
    ['adjust', 'options-outline'],
    ['palette', 'color-palette-outline'],
  ];

  return (
    <View
      style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        flexDirection: 'row',
        backgroundColor: C.sheet,
        borderTopLeftRadius: 22,
        borderTopRightRadius: 22,
        borderWidth: 1,
        borderColor: '#2B2420',
        paddingBottom: 18,
        overflow: 'hidden',
        zIndex: 60,
        elevation: 60,
      }}
    >
      {/* ---- Coluna da esquerda: voltar, keyframe, curva ---- */}
      <View
        style={{
          width: 52,
          alignItems: 'center',
          justifyContent: 'space-between',
                    paddingTop: 18,
          paddingBottom: 12,
          borderRightWidth: 1,
          borderRightColor: '#2B2420',
        }}
      >
        <TouchableOpacity onPress={onClose} activeOpacity={0.7} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Ionicons name="arrow-back" size={24} color={C.light} />
        </TouchableOpacity>
        
        <View style={{ alignItems: 'center', gap: 18 }}>
          <TouchableOpacity
            activeOpacity={0.7}
            disabled={!kfPairs.length}
            onPress={() => toggleKfs(kfPairs)}
            style={{ opacity: kfPairs.length ? 1 : 0.35 }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <FillKeyframeIcon state={kfState} />
          </TouchableOpacity>

          <TouchableOpacity activeOpacity={0.7} onPress={cycleEasing} style={{ alignItems: 'center' }}>
            <CurveIcon size={24} color={easing === 'linear' ? C.gray : C.teal} />
            <Text style={{ color: easing === 'linear' ? C.gray : C.teal, fontSize: 9, marginTop: 2 }}>{easingLabel}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* ---- Centro: abas, barra de cor e conteúdo ---- */}
      <View style={{ flex: 1, minWidth: 0 }}>
        <ScrollView
          style={{ maxHeight: 330 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 10 }}
        >
          <View
            style={{
              flexDirection: 'row',
              backgroundColor: C.card,
              borderWidth: 1,
              borderColor: '#2B2420',
              borderRadius: 12,
              overflow: 'hidden',
            }}
          >
            {tabs.map(([id, icon]) => {
              const active = mode === id;
              return (
                <TouchableOpacity
                  key={id}
                  activeOpacity={0.8}
                  onPress={() => changeMode(id)}
                  style={{
                                      flex: 1,
                    alignItems: 'center',
                    paddingVertical: 11,
                    backgroundColor: active ? C.tealDeep : 'transparent',
                    borderBottomWidth: 2,
                                        borderBottomColor: active ? C.teal : 'transparent',
                  }}
                >
                  <Ionicons name={icon} size={21} color={active ? C.teal : C.gray} />
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Barra de cor */}
          <View
            style={{
              marginTop: 10,
              height: 42,
              borderRadius: 12,
              overflow: 'hidden',
              borderWidth: 1,
              borderColor: '#2B2420',
              backgroundColor: C.card,
            }}
          >
            {mode === 'solid' && (
              <TouchableOpacity activeOpacity={0.9} onPress={() => setPop(true)} style={{ flex: 1, backgroundColor: editing, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: barText, fontSize: 14, fontWeight: 'bold' }}>{editing} ({alpha}%)</Text>
              </TouchableOpacity>
            )}

            {mode === 'gradient' && (
              <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 }}>
                <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
                  <Defs>
                    <LinearGradient id="fillPreviewBar" x1="0%" y1="0%" x2="100%" y2="0%">
                      <Stop offset="0" stopColor={c1} />
                      <Stop offset="1" stopColor={c2} />
                    </LinearGradient>
                  </Defs>
                  <Rect x="0" y="0" width="100%" height="100%" fill="url(#fillPreviewBar)" />
                </Svg>

                {[[1, c1], [2, c2]].map(([n, c]) => (
                  <React.Fragment key={n}>
                    {n === 2 && (
                      <View style={{ flex: 1, alignItems: 'center' }} pointerEvents="none">
                        <Text
                          style={{
                            color: '#F5F0E8',
                            fontSize: 12,
                            fontWeight: 'bold',
                            backgroundColor: 'rgba(0,0,0,0.45)',
                            borderRadius: 8,
                            paddingHorizontal: 10,
                            paddingVertical: 3,
                            overflow: 'hidden',
                          }}
                        >
                          Ponta {stop} · {Math.round(angle)}°
                        </Text>
                      </View>
                    )}
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() => { setStop(n); setPop(true); }}
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 14,
                        backgroundColor: c,
                        borderWidth: 2,
                        borderColor: stop === n ? C.teal : '#F5F0E8',
                      }}
                    />
                  </React.Fragment>
                ))}
              </View>
            )}

            {mode === 'image' && (
              <TouchableOpacity activeOpacity={0.8} onPress={onPickImage} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10 }}>
                {layer.fillUri ? (
                  <ExpoImage source={{ uri: layer.fillUri }} style={{ width: 28, height: 28, borderRadius: 6 }} contentFit="cover" />
                ) : (
                  <Ionicons name="image-outline" size={22} color={C.light} />
                )}
                <Text style={{ flex: 1, textAlign: 'center', color: C.white, fontSize: 14 }}>
                  {layer.fillUri ? 'Trocar imagem' : 'Escolher imagem'}
                </Text>
                <Ionicons name="chevron-forward" size={18} color={C.gray} />
              </TouchableOpacity>
            )}

            {mode === 'none' && (
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: C.gray, fontSize: 13 }}>Sem preenchimento</Text>
                              </View>
            )}
          </View>

          {mode === 'none' && (
            <Text style={{ color: C.gray, fontSize: 12, textAlign: 'center', marginTop: 14 }}>
              Escolha Sólido, Gradiente ou Imagem para preencher a forma.
            </Text>
          )}

          {mode === 'image' && (
            <ShapeSlider label="Opacidade" value={alpha} min={0} max={100} unit="%" onStart={begin} onChange={v => setProp('fillOpacity', Math.round(v))} />
          )}

          {(mode === 'solid' || mode === 'gradient') && (
            <>
              {mode === 'gradient' && (
                <ShapeSlider label="Ângulo" value={Math.round(angle)} min={0} max={360} unit="°" onStart={begin} onChange={v => setProp('gradAngle', Math.round(v))} />
              )}

              {pop && (
                <ColorModal value={editing} saved={[...savedColors, ...projectColors]} begin={begin} onPick={writeColor} onSave={onSaveColor} onEyedrop={onEyedrop} onClose={() => setPop(false)} />
              )}

              {tool === 'adjust' && (
                <>
                  <ShapeSlider label="Matiz" value={Math.round(hsv.h)} min={0} max={360} unit="°" onStart={begin} onChange={v => writeColor(hsvToHex(v, hsv.s || 60, hsv.v || 80))} />
                  <ShapeSlider label="Saturação" value={Math.round(hsv.s)} min={0} max={100} unit="%" onStart={begin} onChange={v => writeColor(hsvToHex(hsv.h, v, hsv.v))} />
                  <ShapeSlider label="Brilho" value={Math.round(hsv.v)} min={0} max={100} unit="%" onStart={begin} onChange={v => writeColor(hsvToHex(hsv.h, hsv.s, v))} />
                  <ShapeSlider label="Opacidade" value={alpha} min={0} max={100} unit="%" onStart={begin} onChange={v => setProp('fillOpacity', Math.round(v))} />
                </>
              )}
            </>
          )}
        </ScrollView>
      </View>

      {/* ---- Coluna da direita: conta-gotas, ajustes, paleta ---- */}
      <View style={{ width: 52, paddingTop: 10, paddingRight: 8, gap: 8 }}>
        {tools.map(([id, icon]) => {
          const active = tool === id;
          return (
            <TouchableOpacity
              key={id}
              activeOpacity={0.8}
              onPress={() => { setTool(id); if (id === 'palette') setPop(true); }}
              style={{
                height: 52,
                borderRadius: 12,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: active ? C.tealDeep : C.surface2,
                borderWidth: 1,
                                borderColor: active ? C.teal : '#2B2420',
                opacity: mode === 'solid' || mode === 'gradient' ? 1 : 0.35,
              }}
            >
              <Ionicons name={icon} size={22} color={active ? C.teal : C.light} />
            </TouchableOpacity>
          );
        })}
      </View>
          </View>
  );
};


// ===== Borda e sombra =====
// Propriedades da camada: strokeColor/strokeAlpha/strokeW (borda) e
// shOn/shColor/shAlpha/shDist/shAngle/shBlur (sombra). Todas animáveis com keyframes.
const FX_DEFAULTS = {
  strokeColor: '#F0B044',
  strokeAlpha: 100,
  strokeW: 0,
  shColor: '#000000',
  shAlpha: 50,
  shDist: 12,
  shAngle: 45,
  shBlur: 10,
  shGrow: 0,
};
const FX_KF_BORDER = ['strokeColor', 'strokeAlpha', 'strokeW'];
const FX_KF_SHADOW = ['shColor', 'shAlpha', 'shDist', 'shAngle', 'shBlur'];
const FX_KF_ALL = [...FX_KF_BORDER, ...FX_KF_SHADOW];
const FX_PRESETS = [
  ['Suave', { shDist: 8, shBlur: 9.5, shAlpha: 50 }],
  ['Média', { shDist: 16, shBlur: 18, shAlpha: 65 }],
  ['Forte', { shDist: 28, shBlur: 30, shAlpha: 85 }],
  ['Neon', { shDist: 0, shBlur: 22, shAlpha: 100, shGrow: 12 }],
];
const FX_SWATCHES = ['#EE4444', '#F0B044', '#F5E060', '#22D422', '#14E0E0', '#4B4BEE', '#DD44E0', '#FFFFFF', '#BBBBBB', '#888888', '#444444', '#000000', '#5BB4E0', '#99CC99'];

const getFx = (layer, val) => ({
  strokeColor: val('strokeColor', layer.strokeColor ?? FX_DEFAULTS.strokeColor),
  strokeAlpha: val('strokeAlpha', layer.strokeAlpha ?? FX_DEFAULTS.strokeAlpha),
    strokeW: val('strokeW', layer.strokeW ?? FX_DEFAULTS.strokeW),
  shOn: !!layer.shOn,
  shColor: val('shColor', layer.shColor ?? FX_DEFAULTS.shColor),
  shAlpha: val('shAlpha', layer.shAlpha ?? FX_DEFAULTS.shAlpha),
  shDist: val('shDist', layer.shDist ?? FX_DEFAULTS.shDist),
  shAngle: val('shAngle', layer.shAngle ?? FX_DEFAULTS.shAngle),
  shBlur: val('shBlur', layer.shBlur ?? FX_DEFAULTS.shBlur),
  shGrow: layer.shGrow ?? 0,
});

// ---- Sombra com desfoque gaussiano ----
// O react-native-svg não tem filtro de blur em todas as versões/plataformas, então o
// desfoque é montado com camadas empilhadas da silhueta da forma. Cada camada é a forma
// "inchada" (borda extra) ou "encolhida" (escala) por um deslocamento `offset`, e a
// opacidade de cada uma é calculada para que a soma reproduza a curva de um blur gaussiano
// CENTRADO na borda (50% da opacidade exatamente na borda, como no app de referência).
const gaussCdf = x => {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp((-x * x) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
};

// Devolve [{ offset, alpha }] da camada mais externa para a mais interna.
// alphaPct = opacidade da sombra (0-100); blurPx = Suavidade já em pixels da tela.
const buildShadowLayers = (alphaPct, blurPx) => {
  const A = Math.max(0, Math.min(1, alphaPct / 100));
  if (A <= 0) return [];
  if (blurPx < 0.6) return [{ offset: 0, alpha: A }];

  const sigma = blurPx / 2; // mesma convenção do blur do CSS
  const reach = sigma * 2.4; // até onde a sombra se espalha (para fora e para dentro)
  const n = Math.max(8, Math.min(24, Math.round(reach * 2.5)));
  const step = (2 * reach) / (n - 1);
  const layers = [];
  let prev = 0; // cobertura acumulada até a camada anterior

  for (let i = 0; i < n; i++) {
    const offset = reach - i * step;
    // cobertura desejada na faixa coberta por esta camada (ponto médio da faixa)
    const target =
      i === n - 1 ? A : A * gaussCdf(-(offset - step / 2) / sigma);
    const t = Math.max(prev, Math.min(A, target));
        const alpha = 1 - (1 - t) / Math.max(1e-6, 1 - prev);
    if (alpha > 0.002) layers.push({ offset, alpha });
    prev = t;
  }

  return layers;
};

// Desenha a forma com borda e sombra. A sombra é desenhada DENTRO do mesmo <svg>,
// antes da forma, então fica sempre atrás dela (não depende de zIndex).
// `part` existe só por compatibilidade: 'shadow' não desenha nada (a sombra já vai junto).
const ShapeFxView = ({ fx, part = 'both', ...p }) => {
  if (part === 'shadow') return null;

  const k = p.k || 1;
  const sw = Math.max(0, fx.strokeW) * k;
  const w = Math.max(1, p.width);
  const h = Math.max(1, p.height);
  const border = sw > 0 ? { color: hexToRgba(fx.strokeColor, fx.strokeAlpha), width: sw } : null;
  let shadow = null;

  if (fx.shOn && fx.shAlpha > 0) {
    const ang = (fx.shAngle * Math.PI) / 180;
    const dx = Math.cos(ang) * fx.shDist * k;
    const dy = Math.sin(ang) * fx.shDist * k;
    const grow = Math.max(0, fx.shGrow || 0) * k; // Neon: empurra o brilho para fora
    const layers = buildShadowLayers(fx.shAlpha, Math.max(0, fx.shBlur) * k).map(l => ({
      ...l,
      offset: l.offset + grow,
    }));

    shadow = { layers, w, h, sw, dx, dy, color: fx.shColor };
  }

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
      <ShapeView {...p} stroke={border} shadow={shadow} />
    </View>
  );
};

const BorderPanel = ({
  layer,
  val,
  kfStateOf,
  onClose,
  begin,
  setProp,
  setProps,
  toggleKfs,
  projectColors = [],
  savedColors = [],
  onSaveColor,
  onEyedrop,
}) => {
  const [pop, setPop] = useState(false);
  const [tab, setTab] = useState('border'); // 'border' | 'shadow'
  const [tool, setTool] = useState('palette'); // 'project' | 'adjust' | 'palette'

  const fx = getFx(layer, val);
  const isB = tab === 'border';
  const colorProp = isB ? 'strokeColor' : 'shColor';
  const alphaProp = isB ? 'strokeAlpha' : 'shAlpha';
  const color = String(isB ? fx.strokeColor : fx.shColor).toUpperCase();
  const alpha = Math.round(isB ? fx.strokeAlpha : fx.shAlpha);
  const hsv = hexToHsv(color);

  const writeColor = hex => {
    // Escolher cor da borda com espessura 0 liga a borda automaticamente
    if (isB && fx.strokeW <= 0) setProps({ strokeColor: hex, strokeW: 11 });
    else setProp(colorProp, hex);
  };
  const applyColor = hex => {
    begin();
    writeColor(hex);
  };

  const luminance = hex => {
    const c = hexToRgb(hex) || { r: 255, g: 255, b: 255 };
    return (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255;
  };
  const barText = luminance(color) > 0.6 ? '#17110C' : '#F5F0E8';

  // Keyframe da aba atual (liga/desliga todas as propriedades da aba)
  const kfPairs = isB
    ? [['strokeColor', color], ['strokeAlpha', alpha], ['strokeW', fx.strokeW]]
    : [['shColor', color], ['shAlpha', alpha], ['shDist', fx.shDist], ['shAngle', fx.shAngle], ['shBlur', fx.shBlur]];
  const kfState = kfStateOf(layer, kfPairs[0][0]);

  const easing = layer.fxEasing || 'linear';
  const easingLabel = (FILL_EASINGS.find(([id]) => id === easing) || FILL_EASINGS[0])[1];
  const cycleEasing = () => {
    const i = FILL_EASINGS.findIndex(([id]) => id === easing);
    begin();
    setProp('fxEasing', FILL_EASINGS[(i + 1) % FILL_EASINGS.length][0]);
  };

  const slider = (label, prop, value, min, max, opts = {}) => (
    <ShapeSlider
      label={label}
      value={value}
      min={min}
      max={max}
      unit={opts.unit || ''}
      step={opts.step || 1}
      decimals={opts.decimals || 0}
      onStart={begin}
      kfState={kfStateOf(layer, prop)}
      onKeyframe={() => toggleKfs([[prop, value]])}
      onChange={v => setProp(prop, opts.decimals ? Math.round(v * 100) / 100 : Math.round(v))}
    />
  );

  const tabs = [
    ['border', 'Borda', 'scan-outline'],
    ['shadow', 'Sombra', 'copy-outline'],
  ];
  const tools = [
    ['adjust', 'options-outline'],
    ['palette', 'color-palette-outline'],
  ];

    const presetActive = ([name]) => fx.shOn && layer.shPreset === name;

  const isPointShape = POINT_SHAPES.includes(layer.shape);

  return (
    <View
      style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        flexDirection: 'row',
        backgroundColor: C.sheet,
        borderTopLeftRadius: 22,
        borderTopRightRadius: 22,
        borderWidth: 1,
        borderColor: '#2B2420',
        paddingBottom: 18,
        overflow: 'hidden',
        zIndex: 60,
        elevation: 60,
      }}
    >
      {/* ---- Esquerda: voltar, keyframe, curva ---- */}
      <View
        style={{
          width: 52,
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingTop: 18,
          paddingBottom: 12,
          borderRightWidth: 1,
          borderRightColor: '#2B2420',
        }}
      >
        <TouchableOpacity onPress={onClose} activeOpacity={0.7} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Ionicons name="arrow-back" size={24} color={C.light} />
        </TouchableOpacity>

        <View style={{ alignItems: 'center', gap: 18 }}>
          <TouchableOpacity activeOpacity={0.7} onPress={() => toggleKfs(kfPairs)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <FillKeyframeIcon state={kfState} />
          </TouchableOpacity>
          <TouchableOpacity activeOpacity={0.7} onPress={cycleEasing} style={{ alignItems: 'center' }}>
            <CurveIcon size={24} color={easing === 'linear' ? C.gray : C.teal} />
                        <Text style={{ color: easing === 'linear' ? C.gray : C.teal, fontSize: 9, marginTop: 2 }}>{easingLabel}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* ---- Centro ---- */}
      <View style={{ flex: 1, minWidth: 0 }}>
        <ScrollView
          style={{ maxHeight: 330 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 10 }}
        >
          {/* Abas Borda | Sombra */}
          <View
            style={{
              flexDirection: 'row',
              backgroundColor: C.card,
              borderWidth: 1,
              borderColor: '#2B2420',
              borderRadius: 12,
              overflow: 'hidden',
            }}
          >
            {tabs.map(([id, label, icon]) => {
              const active = tab === id;
              return (
                <TouchableOpacity
                  key={id}
                  activeOpacity={0.8}
                  onPress={() => {
                    setTab(id);
                  }}
                  style={{
                    flex: 1,
                    flexDirection: 'row',
                                        alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    paddingVertical: 11,
                                        backgroundColor: active ? C.tealDeep : 'transparent',
                    borderBottomWidth: 2,
                    borderBottomColor: active ? C.teal : 'transparent',
                                      }}
                >
                  <Ionicons name={icon} size={20} color={active ? C.teal : C.gray} />
                  {active && <Text style={{ color: C.teal, fontWeight: 'bold', fontSize: 14 }}>{label}</Text>}
                </TouchableOpacity>
              );
            })}
          </View>

          {isPointShape && (
            <Text style={{ color: C.gray, fontSize: 12, textAlign: 'center', marginTop: 14 }}>
              Borda e sombra ainda não estão disponíveis para linhas e formas por pontos.
            </Text>
          )}

          {!isPointShape && (
            <>
              {/* Predefinições + liga/desliga (só Sombra) */}
              {!isB && (
                <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10, gap: 6 }}>
                  {FX_PRESETS.map(preset => {
                    const active = presetActive(preset);
                    return (
                      <TouchableOpacity
                        key={preset[0]}
                        activeOpacity={0.8}
                        onPress={() => {
                          begin();
                          const extra = {};
                          if (preset[0] === 'Neon') {
                            // brilho na cor da própria forma (se ela for escura demais, usa ciano)
                            const base = String(layer.color || '');
                            const m = /^#([0-9a-f]{6})$/i.exec(base);
                            const lum = m
                              ? 0.299 * parseInt(m[1].slice(0, 2), 16) + 0.587 * parseInt(m[1].slice(2, 4), 16) + 0.114 * parseInt(m[1].slice(4, 6), 16)
                              : 0;
                            extra.shColor = m && lum > 70 ? base : '#14E0E0';
                          }
                                                    setProps({ shOn: true, shGrow: 0, shPreset: preset[0], ...preset[1], ...extra });
                        }}
                        style={{
                          flex: 1,
                          alignItems: 'center',
                          paddingVertical: 8,
                          borderRadius: 18,
                          borderWidth: 1,
                          borderColor: active ? C.teal : '#2B2420',
                          backgroundColor: active ? C.tealDeep : 'transparent',
                        }}
                      >
                        <Text style={{ color: active ? C.teal : C.light, fontWeight: 'bold', fontSize: 13 }}>{preset[0]}</Text>
                      </TouchableOpacity>
                    );
                  })}
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => {
                      begin();
                      setProp('shOn', !fx.shOn);
                    }}
                    style={{
                      width: 52,
                      height: 30,
                      borderRadius: 15,
                      backgroundColor: fx.shOn ? C.teal : '#3A312B',
                      justifyContent: 'center',
                      paddingHorizontal: 3,
                      alignItems: fx.shOn ? 'flex-end' : 'flex-start',
                    }}
                  >
                    <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: '#FFFFFF' }} />
                  </TouchableOpacity>
                </View>
              )}

              {/* Barra de cor (toque para mostrar/esconder a paleta) */}
              <TouchableOpacity
                activeOpacity={0.9}
                onPress={() => setPop(true)}
                style={{
                  marginTop: 10,
                  height: 42,
                  borderRadius: 12,
                  overflow: 'hidden',
                  borderWidth: 1,
                  borderColor: '#2B2420',
                  backgroundColor: color,
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingHorizontal: 10,
                  opacity: !isB && !fx.shOn ? 0.5 : 1,
                }}
              >
                <Text style={{ flex: 1, textAlign: 'center', color: barText, fontSize: 14, fontWeight: 'bold' }}>
                  {color} ({alpha}%)
                </Text>
              </TouchableOpacity>

              {pop && (
                <ColorModal value={color} saved={[...savedColors, ...projectColors]} begin={begin} onPick={writeColor} onSave={onSaveColor} onEyedrop={onEyedrop} onClose={() => setPop(false)} />
              )}

              {tool === 'adjust' && (
                <>
                  <ShapeSlider label="Matiz" value={Math.round(hsv.h)} min={0} max={360} unit="°" onStart={begin} onChange={v => writeColor(hsvToHex(v, hsv.s || 60, hsv.v || 80))} />
                  <ShapeSlider label="Saturação" value={Math.round(hsv.s)} min={0} max={100} unit="%" onStart={begin} onChange={v => writeColor(hsvToHex(hsv.h, v, hsv.v))} />
                  <ShapeSlider label="Brilho" value={Math.round(hsv.v)} min={0} max={100} unit="%" onStart={begin} onChange={v => writeColor(hsvToHex(hsv.h, hsv.s, v))} />
                  <ShapeSlider label="Opacidade" value={alpha} min={0} max={100} unit="%" onStart={begin} kfState={kfStateOf(layer, alphaProp)} onKeyframe={() => toggleKfs([[alphaProp, alpha]])} onChange={v => setProp(alphaProp, Math.round(v))} />
                </>
              )}

              {/* Controles numéricos */}
              {isB ? (
                slider('Espessura', 'strokeW', Math.round(fx.strokeW * 100) / 100, 0, 100, { decimals: 2, step: 0.5 })
              ) : (
                <>
                  {slider('Distância', 'shDist', Math.round(fx.shDist * 100) / 100, 0, 200, { decimals: 2, step: 0.5 })}
                                    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <View
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 22,
                        backgroundColor: C.card,
                        borderWidth: 1,
                        borderColor: '#2B2420',
                        marginLeft: 6,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <View style={{ width: 36, height: 36, transform: [{ rotate: `${fx.shAngle}deg` }] }}>
                        <View style={{ position: 'absolute', right: 3, top: 16, width: 6, height: 6, borderRadius: 3, backgroundColor: C.teal }} />
                      </View>
                    </View>
                    <View style={{ flex: 1 }}>{slider('Ângulo', 'shAngle', Math.round(((((fx.shAngle + 180) % 360) + 360) % 360) - 180), -180, 180, { unit: '°' })}</View>
                  </View>
                  {slider('Suavidade', 'shBlur', Math.round(fx.shBlur * 100) / 100, 0, 100, { decimals: 2, step: 0.5 })}
                </>
              )}
            </>
          )}
        </ScrollView>
      </View>

      {/* ---- Direita: ferramentas de cor ---- */}
      <View style={{ width: 52, paddingTop: 10, paddingRight: 8, gap: 8 }}>
        {tools.map(([id, icon]) => {
          const active = tool === id;
          return (
            <TouchableOpacity
              key={id}
                            activeOpacity={0.8}
              onPress={() => { setTool(id); if (id === 'palette') setPop(true); }}
              style={{
                height: 52,
                                borderRadius: 12,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: active ? C.tealDeep : C.surface2,
                borderWidth: 1,
                borderColor: active ? C.teal : '#2B2420',
              }}
            >
                          <Ionicons name={icon} size={22} color={active ? C.teal : C.light} />
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

const PointPad = ({ label, value, onChange, onStart, onEnd, kfState = 'none', onKeyframe }) => {
  const latest = useRef({});
  latest.current = { value, onChange, onStart, onEnd };
  const startV = useRef({ x: 0, y: 0 });
  const round2 = n => Math.round(n * 100) / 100;

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        startV.current = { ...latest.current.value };
        if (latest.current.onStart) latest.current.onStart();
      },
      onPanResponderMove: (_, gesture) => {
        latest.current.onChange({
          x: round2(startV.current.x + gesture.dx * 3),
          y: round2(startV.current.y + gesture.dy * 3),
        });
      },
      onPanResponderRelease: () => latest.current.onEnd && latest.current.onEnd(),
      onPanResponderTerminate: () => latest.current.onEnd && latest.current.onEnd(),
    })
  ).current;

  const numBox = axis => (
    <TextInput
      key={axis + value[axis]}
      defaultValue={String(round2(value[axis])).replace('.', ',')}
      keyboardType="numbers-and-punctuation"
      selectTextOnFocus
      onEndEditing={e => {
        const n = parseFloat(String(e.nativeEvent.text).replace(',', '.'));
        if (Number.isFinite(n)) onChange({ ...value, [axis]: round2(n) });
      }}
      style={{
        flex: 1,
        color: C.light,
        fontSize: 13,
        fontWeight: 'bold',
        textAlign: 'center',
        backgroundColor: C.card,
        borderWidth: 1,
        borderColor: C.line,
        borderRadius: 8,
        paddingVertical: 4,
        marginLeft: 8,
      }}
    />
  );

  return (
    <View style={{ paddingHorizontal: 16, marginTop: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ color: C.white, fontSize: 13, width: 92 }}>{label}</Text>
        {numBox('x')}
        {numBox('y')}
        {onKeyframe && <KeyframeButton state={kfState} onPress={onKeyframe} />}
      </View>
      <View
        {...pan.panHandlers}
        style={{
          height: 44,
          marginTop: 8,
          borderRadius: 12,
          backgroundColor: C.card,
          borderWidth: 1,
          borderStyle: 'dashed',
          borderColor: C.accent,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ color: C.gray, fontSize: 11 }}>Deslize aqui para mover o ponto</Text>
      </View>
    </View>
  );
};

// Controle deslizante (arrastar ou tocar na barra)
// Botão de keyframe (losango). state: 'none' = sem animação, 'has' = animado
// (sem keyframe neste instante), 'on' = tem keyframe exatamente aqui
const KeyframeButton = ({ state = 'none', onPress }) => (
  <TouchableOpacity
    onPress={onPress}
    activeOpacity={0.6}
    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
    style={{ marginLeft: 10 }}
  >
    <Svg width={22} height={22} viewBox="0 0 24 24">
      <Path
        d="M12 2 L22 12 L12 22 L2 12 Z"
        fill={state === 'on' ? C.teal : 'none'}
        stroke={state === 'none' ? C.gray : C.teal}
        strokeWidth={1.8}
        strokeLinejoin="round"
              />
      {state === 'has' && (
        <Path d="M12 8 L16 12 L12 16 L8 12 Z" fill={C.teal} />
      )}
    </Svg>
  </TouchableOpacity>
);

// Barra para arrastar e aumentar/diminuir a tela de visualização
// ---------- Navegador de efeitos ----------
const FX_BANNERS = [
  { id: 'cor', name: 'Cor', ratio: 2.173, titled: true, img: require('./cor.jpg') },
  { id: 'desfoque', name: 'Desfoque', ratio: 1.776, titled: true, img: require('./desfoque.jpg') },
  { id: 'distorcao', name: 'Distorção', ratio: 1.776, titled: true, img: require('./distorcao.jpg') },
  { id: 'estilizar', name: 'Estilizar', ratio: 3.000, titled: true, img: require('./estilizar.jpg') },
  { id: 'recorte', name: 'Recorte', ratio: 2.578, titled: true, img: require('./recorte.jpg') },
  { id: 'procedural', name: 'Procedural', ratio: 2.943, titled: true, img: require('./procedural.jpg') },
  { id: 'repeticao', name: 'Repetição', ratio: 3.462, titled: true, img: require('./repeticao.jpg') },
  { id: '3d', name: '3D', ratio: 2.992, titled: true, img: require('./3d.jpg') },
  { id: 'desenho', name: 'Desenho', ratio: 2.169, titled: false, img: require('./desenho.jpg') },
  { id: 'texto', name: 'Texto', ratio: 3.000, titled: true, img: require('./texto.jpg') },
  { id: 'audio', name: 'Áudio', ratio: 2.160, titled: true, img: require('./audio.jpg') },
  { id: 'opacidade', name: 'Opacidade', ratio: 3.000, titled: true, img: require('./opacidade.jpg') },
  { id: 'transicao', name: 'Transição', ratio: 2.160, titled: true, img: require('./transicao.jpg') },
];
// Usa os componentes originais (RN...) para o tema claro não trocar as cores desta tela
const FX_ORDER = ['Meus efeitos', 'cor', 'Looks de cinema', 'desfoque', 'Tempo', 'distorcao', 'estilizar', 'recorte', 'procedural', 'repeticao', 'Transformação', '3d', 'desenho', 'texto', 'audio', 'opacidade', 'transicao', 'Outros', 'Tendências', 'Personalizados', 'Expressão', 'Gerar', 'Key', 'Light'];
const FX_TILES = FX_ORDER.map(id => FX_BANNERS.find(c => c.id === id) || { id, name: id });
const FX_COLORS = { 'Looks de cinema': '#8C6A4E', Tempo: '#8A3F34' };

// ===== Efeito Cor: Camada de ajuste =====
// A camada deixa de mostrar a própria mídia e passa a mostrar o fundo (tudo que está abaixo dela).
// Como o fundo fica "dentro" da camada, mover, girar ou escalar a camada transforma o fundo.
const AL_NAME = 'Camada de ajuste';
const AL_DESC = 'Captura o fundo para dentro da camada, permitindo que os efeitos seguintes (como o Tremor) transformem o conteúdo do fundo.';
const hasAdjust = layer => (layer.effects || []).some(e => e.name === AL_NAME && !e.hidden);

// Lista do modo compacto (os efeitos ainda vão ser programados)
const FX_NAMES = {
  cor: ['Gradiente 3 cores', 'Gradiente 4 cores', 'Layer Norm', 'Aberração Cromática Radial', 'Ajuste de Cor+', 'Correção de Cor Básica', 'Brilho e contraste', 'Brilho e contraste 3', 'Brilho e contraste (estilo BCC)', 'Brilho e contraste (VEGAS)', 'Brilho e contraste 2', 'Brilho/contraste (AM)', 'Camada de ajuste', 'Advanced Color Grading', 'Apply Color LUT', 'Arithmetic', 'BCC Colorize', 'BCC DV Fixer', 'Balanço de cor', 'Brightness & Contrast (AE)'],
};
const FX_COUNT = Object.values(FX_NAMES).flat().length;

// 2. Imagem de prévia do efeito
// capa: antes (arte do app) e depois (o gradiente padrão do efeito, inteiro na metade direita)
const G3Thumb = ({ size }) => {
  const sky = ['#4A8FE0', '#F6C27C'];
  const bars = ['#E53935', '#43A047', '#1E88E5', '#FDD835'];
  const gray = ['#000000', '#E8E8E8'];
  return coverSvg(size, 'g3', [sky, sky], ['#E2A886', '#E2A886'], [...bars, ...bars], [gray, gray], null,
    <G>
      <Defs>
        <LinearGradient id="g3fx" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#FF00FF" stopOpacity="1" />
          <Stop offset="0.5" stopColor="#FF00FF" stopOpacity="0" />
          <Stop offset="0.5" stopColor="#00FFFF" stopOpacity="0" />
          <Stop offset="1" stopColor="#00FFFF" stopOpacity="1" />
        </LinearGradient>
      </Defs>
      <Rect x="50" width="50" height="100" fill="url(#g3fx)" />
    </G>);
};

// ===== Efeito Cor: Gradiente de 4 cores =====
const G4_NAME = 'Gradiente 4 cores';
// Posições a partir do centro, sem limite: ±500 são as bordas da imagem
const G4_DEFAULTS = {
  c1: '#8C6A4E', px1: -500, py1: -500,
  c2: '#27B3C6', px2: 500, py2: -500,
  c3: '#8A3F34', px3: 500, py3: 500,
  c4: '#C9A97F', px4: -500, py4: 500,
  spread: 100, alpha: 75, brightness: 100, blend: 'normal', alphaBlend: 100,
};
const g4Light = (hex, k) => '#' + [1, 3, 5].map(i =>
  Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k)).toString(16).padStart(2, '0')
).join('');

// Fundo com a média das 4 cores + um brilho radial suave em cada posição
const G4Svg = ({ id, w, h, p, opacity }) => {
  const colors = [1, 2, 3, 4].map(n => g4Light(p['c' + n], p.brightness / 100));
  const base = g3Mix(g3Mix(colors[0], colors[1], 0.5), g3Mix(colors[2], colors[3], 0.5), 0.5);
  const r = Math.max(1, Math.hypot(w, h) * 0.8 * (p.spread / 100));
  return (
    <Svg width={w} height={h} opacity={opacity}>
      <Defs>
        {colors.map((c, i) => (
          <RadialGradient key={i} id={id + i} gradientUnits="userSpaceOnUse"
            cx={w * (0.5 + p['px' + (i + 1)] / 1000)} cy={h * (0.5 + p['py' + (i + 1)] / 1000)}
            fx={w * (0.5 + p['px' + (i + 1)] / 1000)} fy={h * (0.5 + p['py' + (i + 1)] / 1000)} r={r}>
            <Stop offset="0" stopColor={c} stopOpacity={1} />
            <Stop offset="0.25" stopColor={c} stopOpacity={0.8} />
            <Stop offset="0.6" stopColor={c} stopOpacity={0.3} />
            <Stop offset="1" stopColor={c} stopOpacity={0} />
          </RadialGradient>
        ))}
      </Defs>
      <Rect x="0" y="0" width={w} height={h} fill={base} />
      {colors.map((c, i) => <Rect key={i} x="0" y="0" width={w} height={h} fill={`url(#${id + i})`} />)}
    </Svg>
  );
};

const G4Thumb = ({ size }) => <G4Svg id="g4thumb" w={size} h={size} p={G4_DEFAULTS} opacity={1} />;

// ===== Efeito Cor: Layer Norm =====
// Mistura a imagem com a posição de cada ponto da camada (x e y vão de 0 a 1):
// resultado = imagem × (1 − intensidade) + (x, y, 1) × intensidade
const LN_NAME = 'Layer Norm';
const LN_DEFAULTS = { alpha: 50 };
const LN_STRIPS = 64; // faixas horizontais: o vermelho varia em cada uma, o verde de uma para a outra
const LnSvg = ({ id, w, h, opacity }) => (
  <Svg width={w} height={h} opacity={opacity}>
    <Defs>
      {Array.from({ length: LN_STRIPS }, (_, i) => {
        const g = Math.round((255 * (i + 0.5)) / LN_STRIPS);
        return (
          <LinearGradient key={i} id={id + '-' + i} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={`rgb(0,${g},255)`} />
            <Stop offset="1" stopColor={`rgb(255,${g},255)`} />
          </LinearGradient>
        );
      })}
    </Defs>
    {Array.from({ length: LN_STRIPS }, (_, i) => (
      // cada faixa passa 1px por baixo da seguinte, para não aparecer emenda
      <Rect key={i} x="0" y={(h * i) / LN_STRIPS} width={w}
        height={Math.min(h / LN_STRIPS + 1, h - (h * i) / LN_STRIPS)} fill={`url(#${id}-${i})`} />
    ))}
  </Svg>
);
const LnThumb = ({ size }) => <LnSvg id="lnthumb" w={size} h={size} opacity={1} />;
// Tocar no número abre a janela para digitar; o valor para no mínimo e no máximo do controle.
const NumBox = ({ label, value, min = -Infinity, max = Infinity, dec = 2, scale = 1, onSet, onOpen, style, children }) => {
  const [text, setText] = useState(null); // null = janela fechada
  const open = () => { if (onOpen) onOpen(); setText((value * scale).toFixed(dec).replace('.', ',')); };
  const close = () => setText(null);
  const apply = () => {
    const n = parseFloat(String(text).replace(',', '.'));
    close();
    if (!Number.isFinite(n)) return;
    const f = Math.pow(10, dec);
    const v = Math.max(min, Math.min(max, Math.round(n * f) / f / scale));
    if (v !== value) onSet(v);
  };
  return (
    <>
      <RNTouchableOpacity accessibilityLabel={`Digitar ${label}`} onPress={open} style={style}>{children}</RNTouchableOpacity>
      {text !== null ? (
        <RNModal visible transparent animationType="fade" onRequestClose={close}>
          <RNView style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 36 }}>
            <RNView style={{ borderRadius: 20, backgroundColor: '#221C18', padding: 18, gap: 14 }}>
              <RNText style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '800' }}>{label}</RNText>
              <RNTextInput autoFocus selectTextOnFocus value={text} onChangeText={setText} onSubmitEditing={apply}
                keyboardType={Platform.OS === 'android' ? 'numeric' : 'numbers-and-punctuation'}
                style={{ height: 52, borderRadius: 10, borderWidth: 2, borderColor: '#27B3C6', color: '#FFFFFF', fontSize: 15, paddingHorizontal: 14 }} />
              <RNView style={{ flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 22 }}>
                <RNText onPress={close} style={{ color: '#A89A91', fontWeight: '700', paddingVertical: 10 }}>Cancelar</RNText>
                <RNTouchableOpacity onPress={apply} style={{ borderRadius: 20, backgroundColor: '#27B3C6', paddingHorizontal: 20, paddingVertical: 10 }}>
                  <RNText style={{ color: '#FFFFFF', fontWeight: '800' }}>Aplicar</RNText>
                </RNTouchableOpacity>
              </RNView>
            </RNView>
          </RNView>
        </RNModal>
      ) : null}
    </>
  );
};

const LnControls = ({ effect, begin, set }) => {
  const p = { ...LN_DEFAULTS, ...effect.params };
  return (
    <View style={{ padding: 8, borderRadius: 14, backgroundColor: 'transparent' }}>
      <View style={g3Row}>
        <G3Label text="Intensidade" active />
        <EsRuler accent={C.light} value={p.alpha} min={0} max={100} ppu={2} decimals={0} active onStart={begin} onChange={v => set({ alpha: v })} />
        <NumBox label="Intensidade" value={p.alpha} min={0} max={100} dec={0} onSet={v => { begin(); set({ alpha: v }); }}>
          <RNText style={{ width: 50, paddingBottom: 6, textAlign: 'right', color: C.white, fontSize: 13, borderBottomWidth: 1.5, borderBottomColor: '#4A3D34' }}>{Math.round(p.alpha)}%</RNText>
        </NumBox>
      </View>
    </View>
  );
};

// ===== Efeito Cor: Aberração Cromática Radial (WebGL dentro de uma WebView) =====
// O verde fica no lugar; o vermelho e o azul se afastam em sentidos opostos a partir do centro.
// deslocamento = 1.25 × intensidade × distância_do_centro ^ expoente  (tudo de 0 a 1)
const CA_NAME = 'Aberração Cromática Radial';
const CA_DEFAULTS = { amount: 0.02, power: 2, cx: 0.5, cy: 0.5 };

// ---- Ajuste de Cor+ (roda no mesmo shader da aberração) ----
const AD_NAME = 'Ajuste de Cor+';
const fxLabel = n => (n === AD_NAME ? 'AdjHidden+' : n === 'Advanced Color Grading' ? 'Gradação de Cor Avançada' : n === 'Brightness & Contrast (AE)' ? 'Brilho e contraste (AE)' : n === 'Brilho e contraste 3' ? 'Brilho e contraste' : n);
const AD_DEFAULTS = { expo: 0, gamma: 1, bright: 0, contrast: 0, high: 100, shadow: 100, offset: 0,
  sat: 0, vib: 1, hue: 360, temp: 6500, red: 1, green: 1, blue: 1, mr: 0, mg: 1, mb: 2, ma: 3, alpha: 100 };

// ---- Advanced Color Grading ----
const CG_NAME = 'Advanced Color Grading';
const CG_DESC = 'Gradação de cor profissional com controle de sombras, meios-tons e realces.';
const CG_CODE = String.raw`<?xml version='1.0' encoding='UTF-8' ?>
<effect
    id="com.alightcreative.effects.colorgrade"
    name="Advanced Color Grading"
    desc="Professional color grading with shadows, midtones, and highlights control"
    category="color"
    tags="color,grade,cinematic,lut"
    thumb="thumb/advcolors.webp">

    <params>
        <!-- Basic Adjustments -->
        <section text="BASIC ADJUSTMENTS"/>
        <spinner id="EXPOSURE" label="Exposure" default="0.0" min="-2.0" max="2.0" step="0.1" type="float"/>
        <spinner id="CONTRAST" label="Contrast" default="1.0" min="0.0" max="2.0" step="0.1" type="float"/>
        <spinner id="SATURATION" label="Saturation" default="1.0" min="0.0" max="2.0" step="0.1" type="float"/>
        <spinner id="VIBRANCE" label="Vibrance" default="0.0" min="-1.0" max="1.0" step="0.1" type="float"/>
        
        <!-- Color Wheels -->
        <section text="COLOR WHEELS"/>
        <color id="SHADOWS_COLOR" label="Shadows Tint" default="#203060" alpha="false"/>
        <spinner id="SHADOWS_STRENGTH" label="Shadows Strength" default="0.3" min="0.0" max="1.0" step="0.01" type="percent"/>
        <color id="MIDTONES_COLOR" label="Midtones Tint" default="#CCA080" alpha="false"/>
        <spinner id="MIDTONES_STRENGTH" label="Midtones Strength" default="0.3" min="0.0" max="1.0" step="0.01" type="percent"/>
        <color id="HIGHLIGHTS_COLOR" label="Highlights Tint" default="#FFF8E0" alpha="false"/>
        <spinner id="HIGHLIGHTS_STRENGTH" label="Highlights Strength" default="0.3" min="0.0" max="1.0" step="0.01" type="percent"/>
        
        <!-- Temperature and Tint -->
        <section text="WHITE BALANCE"/>
        <spinner id="TEMPERATURE" label="Temperature" default="0.0" min="-1.0" max="1.0" step="0.1" type="float"/>
        <spinner id="TINT" label="Tint" default="0.0" min="-1.0" max="1.0" step="0.1" type="float"/>
        
        <!-- Film Look -->
        <section text="FILM LOOK"/>
        <spinner id="GRAIN" label="Film Grain" default="0.1" min="0.0" max="0.5" step="0.01" type="percent"/>
        <spinner id="VIGNETTE" label="Vignette" default="0.2" min="0.0" max="1.0" step="0.01" type="percent"/>
        <spinner id="FADE" label="Fade" default="0.05" min="0.0" max="0.5" step="0.01" type="percent"/>
        
        <texture id="inputImg" srcType="content"/>
    </params>

    <shader type="fragment" precision="high"><![CDATA[
    // Utility functions
    vec3 rgb2hsv(vec3 c) {
        vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
        vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
        vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
        
        float d = q.x - min(q.w, q.y);
        float e = 1.0e-10;
        return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
    }

    vec3 hsv2rgb(vec3 c) {
        vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
        vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
        return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
    }

    // Random function for grain
    float random(vec2 st) {
        return fract(sin(dot(st.xy, vec2(12.9898, 78.233))) * 43758.5453123);
    }

    void main() {
        vec2 uv = acScreenNorm;
        vec4 color = texture2DCv(inputImg.texture, uv);
        
        // Apply temperature and tint
        vec3 rgb = color.rgb;
        if (TEMPERATURE != 0.0) {
            float t = TEMPERATURE * 0.05;
            rgb.r += t;
            rgb.b -= t;
        }
        if (TINT != 0.0) {
            float t = TINT * 0.05;
            rgb.g += t;
        }
        
        // Apply exposure
        rgb *= pow(2.0, EXPOSURE);
        
        // Split into shadows, midtones, and highlights
        float luminance = dot(rgb, vec3(0.299, 0.587, 0.114));
        float shadowsMask = 1.0 - smoothstep(0.0, 0.5, luminance);
        float highlightsMask = smoothstep(0.5, 1.0, luminance);
        float midtonesMask = 1.0 - shadowsMask - highlightsMask;
        
        // Apply color wheel tints
        vec3 shadowsColor = mix(vec3(1.0), SHADOWS_COLOR.rgb, SHADOWS_STRENGTH);
        vec3 midtonesColor = mix(vec3(1.0), MIDTONES_COLOR.rgb, MIDTONES_STRENGTH);
        vec3 highlightsColor = mix(vec3(1.0), HIGHLIGHTS_COLOR.rgb, HIGHLIGHTS_STRENGTH);
        
        rgb = rgb * shadowsColor * shadowsMask + 
              rgb * midtonesColor * midtonesMask + 
              rgb * highlightsColor * highlightsMask;
        
        // Apply contrast
        rgb = mix(vec3(0.5), rgb, CONTRAST);
        
        // Convert to HSV for saturation and vibrance
        vec3 hsv = rgb2hsv(rgb);
        
        // Apply saturation
        hsv.y *= SATURATION;
        
        // Apply vibrance (saturation that protects skin tones)
        if (VIBRANCE != 0.0) {
            float sat = hsv.y;
            hsv.y = mix(sat, pow(sat, 0.25), VIBRANCE);
        }
        
        // Convert back to RGB
        rgb = hsv2rgb(hsv);
        
        // Apply film grain
        if (GRAIN > 0.0) {
            float grain = random(uv * acTime) * 2.0 - 1.0;
            rgb += grain * GRAIN;
        }
        
        // Apply vignette
        if (VIGNETTE > 0.0) {
            vec2 center = uv - 0.5;
            float vignette = 1.0 - dot(center, center) * 1.5 * VIGNETTE;
            rgb *= clamp(vignette, 0.0, 1.0);
        }
        
        // Apply fade
        if (FADE > 0.0) {
            rgb = mix(rgb, vec3(0.5, 0.5, 0.5), FADE);
        }
        
        gl_FragColor = vec4(rgb, color.a);
    }
    ]]></shader>
</effect>`;

// lê os <params> do XML: cria os controles e as seções
const xmlControls = xml => {
  const list = [];
  let section = '';
  (xml.split('<shader')[0].match(/<(section|spinner|color)\b[^>]*>/g) || []).forEach(tag => {
    const at = k => (tag.match(new RegExp('\\s' + k + '="([^"]*)"')) || [])[1];
    if (tag.startsWith('<section')) { section = at('text') || ''; return; }
    const base = { section, id: at('id'), label: at('label') || at('id') };
    if (tag.startsWith('<color')) list.push({ ...base, type: 'cor', def: at('default').toUpperCase() });
    else list.push({ ...base, type: 'slider', def: Number(at('default')), min: Number(at('min')), max: Number(at('max')), percent: at('type') === 'percent' });
  });
  return list;
};
const CG_CONTROLS = xmlControls(CG_CODE);
// o shader é o do próprio XML; aqui só entra o que o Alight Motion fornece por fora
const CG_SHADER = CG_CODE.split('<![CDATA[')[1].split(']]>')[0].replace(/inputImg\.texture/g, 'img');
const CG_UNI = CG_CONTROLS.map(c => `uniform ${c.type === 'cor' ? 'vec4' : 'float'} ${c.id};`).join('') + 'uniform float acTime;';
const CG_GLSL = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n' +
  '#define texture2DCv texture2D\n#define acScreenNorm v\nvarying vec2 v;uniform sampler2D img;' + CG_UNI + CG_SHADER;
// versão Skia (Android/iOS) do mesmo texto
const CG_SKSL = ('uniform shader img; uniform float2 origin, size;' + CG_UNI +
  'float4 acTex(float2 uv) { return float4(img.eval(origin + uv * size)); }\n' + CG_SHADER)
  .replace(/texture2DCv\(img,\s*/g, 'acTex(')
  .replace(/void\s+main\s*\(\s*\)\s*\{/, 'half4 main(float2 xy) { float2 acScreenNorm = (xy - origin) / size; if (acScreenNorm.x < 0.0 || acScreenNorm.y < 0.0 || acScreenNorm.x > 1.0 || acScreenNorm.y > 1.0) return half4(0.0);')
  .replace(/gl_FragColor\s*=\s*([^;]+);/, 'float4 acOut = $1; acOut = clamp(acOut, 0.0, 1.0); return half4(float4(acOut.rgb * acOut.a, acOut.a));')
  .replace(/\bvec([234])\b/g, 'float$1');
let cgCfgCache = {};
AsyncStorage.getItem('dzx_fxui_cg').then(raw => { if (raw) cgCfgCache = JSON.parse(raw); }).catch(() => {});
// valores que vão para o shader: o que está na camada, senão o padrão salvo, senão o original
const cgValues = e => CG_CONTROLS.reduce((o, base) => {
  const c = ((e.cfg && e.cfg.custom) || []).find(x => x.id === base.id);
  return { ...o, [base.id]: (e.params || {})[base.id] ?? (c ? c.def : base.def) };
}, {});
const cgUniforms = (values, time = 0) => CG_CONTROLS.reduce((o, c) => {
  const x = values[c.id] ?? c.def;
  return { ...o, [c.id]: c.type === 'cor' ? [...uxRgb(x), 1] : x };
}, { acTime: time + 1 }); // começa em 1: com 0 o granulado do código não aparece
// cor aproximada de uma temperatura em Kelvin (aproximação de corpo negro, 0..1)
const kelvin = k => {
  const [a, b, c] = k <= 6500
    ? [[0, -2902.196, -8257.8], [0, 1669.58, 2575.283], [1, 1.33027, 1.89938]]
    : [[1745.043, 1216.617, -8257.8], [-2666.347, -2173.101, 2575.283], [0.55995, 0.70381, 1.89938]];
  return [0, 1, 2].map(i => Math.max(0, Math.min(1, a[i] / (k + b[i]) + c[i])));
};

// ===== Apply Color LUT (igual ao do After Effects) =====
const LUT_NAME = 'Apply Color LUT';
const LUT_DESC = 'O Apply Color LUT do After Effects: aplica um LUT .cube à camada. Os presets do AE trazem o LUT dentro deles.';
const LUT_CODE = `<?xml version="1.0" encoding="utf-8"?>
<effect
    id="nova.effect.aeapplycolorlut"
    name="Apply Color LUT"
    name-en="Apply Color LUT"
    desc="O Apply Color LUT do After Effects: aplica um LUT .cube à camada. Os presets do AE trazem o LUT dentro deles."
    desc-en="After Effects' Apply Color LUT: applies a .cube LUT to the layer. AE presets carry the LUT inside them."
    category="color"
    tags="lut,cube,apply color lut,aplicar lut,color grading,correção de cor,after effects"
    screen-scale="safe">

    <params>
        <texture id="inputImg" src="content" />
        <lut id="lut" label="LUT" />
    </params>

    <shader><![CDATA[
void main() {
    ivec2 T = textureSize(inputImg, 0);
    vec4 fonte = texelFetch(inputImg, ivec2(min(floor(acScreenNorm * vec2(T)), vec2(T) - 1.0)), 0);
    fragColor = vec4(clamp(lutAplicar(fonte.rgb, true), 0.0, 1.0), fonte.a);
}
]]></shader>
</effect>`;
let lutCfgCache = {};
AsyncStorage.getItem('dzx_fxui_lut').then(raw => { if (raw) lutCfgCache = JSON.parse(raw); }).catch(() => {});
const useLutCfg = () => {
  const [cfg, setCfg] = useState(lutCfgCache);
  useEffect(() => {
    AsyncStorage.getItem('dzx_fxui_lut').then(raw => { if (raw) { lutCfgCache = JSON.parse(raw); setCfg(lutCfgCache); } }).catch(() => {});
  }, []);
  const save = next => { lutCfgCache = next; setCfg(next); AsyncStorage.setItem('dzx_fxui_lut', JSON.stringify(next)).catch(() => {}); };
  return [cfg, save];
};

// interpolação tetraédrica; LUTAT() é trocado em cada motor
const LUT_BODY = `
float3 lutAplicar(float3 cor) {
  float3 q = clamp(cor, 0.0, 1.0) * (lutN - 1.0);
  float3 i = min(floor(q), float3(lutN - 2.0));
  float3 f = q - i;
  float3 a, b;
  float x, y, z;
  if (f.r >= f.g) {
    if (f.g >= f.b) { a = float3(1.0, 0.0, 0.0); b = float3(1.0, 1.0, 0.0); x = f.r; y = f.g; z = f.b; }
    else if (f.r >= f.b) { a = float3(1.0, 0.0, 0.0); b = float3(1.0, 0.0, 1.0); x = f.r; y = f.b; z = f.g; }
    else { a = float3(0.0, 0.0, 1.0); b = float3(1.0, 0.0, 1.0); x = f.b; y = f.r; z = f.g; }
  } else {
    if (f.b >= f.g) { a = float3(0.0, 0.0, 1.0); b = float3(0.0, 1.0, 1.0); x = f.b; y = f.g; z = f.r; }
    else if (f.b >= f.r) { a = float3(0.0, 1.0, 0.0); b = float3(0.0, 1.0, 1.0); x = f.g; y = f.b; z = f.r; }
    else { a = float3(0.0, 1.0, 0.0); b = float3(1.0, 1.0, 0.0); x = f.g; y = f.r; z = f.b; }
  }
  return LUTAT(i) * (1.0 - x) + LUTAT(i + a) * (x - y) + LUTAT(i + b) * (y - z) + LUTAT(i + float3(1.0)) * z;
}`;
const LUT_GLSL = '#define float3 vec3\n#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n' +
  'varying vec2 v;uniform sampler2D img;uniform sampler2D lutTex;uniform float lutN;\n' +
  'vec3 lutAt(vec3 p){return texture2D(lutTex,vec2((p.r+p.b*lutN+0.5)/(lutN*lutN),(p.g+0.5)/lutN)).rgb;}' +
  LUT_BODY.replace(/LUTAT/g, 'lutAt') +
  '\nvoid main(){vec4 s=texture2D(img,v);if(lutN<2.0||s.a<=0.0){gl_FragColor=s;return;}gl_FragColor=vec4(clamp(lutAplicar(s.rgb/s.a),0.0,1.0)*s.a,s.a);}';
const LUT_SKSL = 'uniform shader img; uniform shader lutImg; uniform float2 origin, size; uniform float lutN;\n' +
  'float3 lutAt(float3 p) { return float3(lutImg.eval(float2(p.r + p.b * lutN + 0.5, p.g + 0.5)).rgb); }' +
  LUT_BODY.replace(/LUTAT/g, 'lutAt') +
  '\nhalf4 main(float2 xy) { float4 s = float4(img.eval(xy)); if (lutN < 2.0 || s.a <= 0.0) return half4(s); return half4(float4(clamp(lutAplicar(s.rgb / s.a), 0.0, 1.0) * s.a, s.a)); }';
const lutUniforms = lut => ({ lutN: lut ? lut.size : 0, __lut: lut || null });

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const lutB64 = bytes => {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) { // sempre múltiplo de 3 (RGB)
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
  }
  return out;
};
// bytes RGBA na disposição da textura (n*n de largura, n de altura)
const lutBytes = lut => {
  const d = lut.data, out = new Uint8Array((d.length / 4) * 4);
  for (let i = 0, o = 0; i < d.length; i += 4, o += 4) {
    const n = (B64.indexOf(d[i]) << 18) | (B64.indexOf(d[i + 1]) << 12) | (B64.indexOf(d[i + 2]) << 6) | B64.indexOf(d[i + 3]);
    out[o] = (n >> 16) & 255; out[o + 1] = (n >> 8) & 255; out[o + 2] = n & 255; out[o + 3] = 255;
  }
  return out;
};
// lê o texto do .cube (1D ou 3D) e guarda com no máximo 33 pontos por eixo
const parseCube = text => {
  let n3 = 0, n1 = 0, lo = [0, 0, 0], hi = [1, 1, 1];
  const rows = [];
  String(text).split(/\r?\n/).forEach(line => {
    const p = line.trim().split(/\s+/);
    if (p[0] === 'LUT_3D_SIZE') n3 = +p[1];
    else if (p[0] === 'LUT_1D_SIZE') n1 = +p[1];
    else if (p[0] === 'DOMAIN_MIN') lo = p.slice(1, 4).map(Number);
    else if (p[0] === 'DOMAIN_MAX') hi = p.slice(1, 4).map(Number);
    else if (p.length >= 3 && /^[-+.\d]/.test(p[0])) rows.push([+p[0], +p[1], +p[2]]);
  });
  const m = n3 || n1;
  if (!(m >= 2) || rows.length < (n3 ? m * m * m : m) || rows.some(r => r.some(x => !Number.isFinite(x)))) throw new Error('Esse arquivo não é um .cube válido.');
  const n = n3 ? Math.min(n3, 33) : 33;
  const at = c => {
    const q = c.map((x, k) => Math.max(0, Math.min(1, (x - lo[k]) / (hi[k] - lo[k] || 1))) * (m - 1));
    const i = q.map(x => Math.min(Math.floor(x), m - 2));
    const f = q.map((x, k) => x - i[k]);
    if (!n3) return [0, 1, 2].map(k => rows[i[k]][k] * (1 - f[k]) + rows[i[k] + 1][k] * f[k]);
    const out = [0, 0, 0];
    for (let c8 = 0; c8 < 8; c8++) {
      const s = [c8 & 1, (c8 >> 1) & 1, (c8 >> 2) & 1];
      const w = s.reduce((a, on, k) => a * (on ? f[k] : 1 - f[k]), 1);
      const row = rows[i[0] + s[0] + m * (i[1] + s[1]) + m * m * (i[2] + s[2])];
      for (let k = 0; k < 3; k++) out[k] += row[k] * w;
    }
    return out;
  };
  const bytes = [];
  for (let g = 0; g < n; g++) for (let b = 0; b < n; b++) for (let r = 0; r < n; r++) {
    at([r / (n - 1), g / (n - 1), b / (n - 1)]).forEach(x => bytes.push(Math.round(Math.max(0, Math.min(1, x)) * 255)));
  }
  return { size: n, data: lutB64(bytes) };
};

// painel do efeito: o LUT e os controles criados no editor
const LutControls = ({ effect, begin, set }) => {
  const [msg, setMsg] = useState('');
  const lut = (effect.params || {}).lut;
  const cfg = effect.cfg || {};
  const choose = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
      if (res.canceled) return;
      const a = res.assets[0];
      if (!/\.cube$/i.test(a.name || '')) { setMsg('Escolha um arquivo .cube.'); return; }
      setMsg('Lendo…');
      const text = Platform.OS === 'web' ? await (a.file ? a.file.text() : (await fetch(a.uri)).text()) : await new File(a.uri).text();
      const parsed = parseCube(text);
      begin();
      set({ lut: { ...parsed, name: a.name, id: a.name + '-' + Date.now() } });
      setMsg('');
    } catch (e) { setMsg((e && e.message) || 'Não consegui ler o arquivo.'); }
  };
  return (
    <View style={{ padding: 12, borderRadius: 14, backgroundColor: 'transparent', borderWidth: cfg.accent ? 1 : 0, borderColor: cfg.accent || 'transparent' }}>
      <RNText style={{ color: C.gray, fontSize: 11 }}>LUT</RNText>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 }}>
        <RNText numberOfLines={1} style={{ flex: 1, color: C.white, fontSize: 14 }}>{lut ? lut.name : 'Nenhum'}</RNText>
        <RNText onPress={choose} style={{ color: cfg.accent || C.teal, fontWeight: '800', paddingVertical: 10 }}>Escolher .cube</RNText>
      </View>
      {msg ? <RNText style={{ color: C.light, fontSize: 12 }}>{msg}</RNText> : null}
      {[...new Set((cfg.custom || []).map(c => c.section || ''))].map(section => (
        <View key={section || '_'}>
          {section ? <RNText style={{ color: C.light, fontWeight: '800', marginTop: 10 }}>{section.toUpperCase()}</RNText> : null}
          {cfg.custom.filter(c => (c.section || '') === section).map(c => (
            <UxControl key={c.id} c={{ ...c, color: c.color || cfg.accent }} value={uxValue(c, effect.params || {})} begin={begin} set={v => set({ [c.id]: v })} />
          ))}
        </View>
      ))}
    </View>
  );
};

// ===== Arithmetic (igual ao do After Effects) =====
const AR_NAME = 'Arithmetic';
const AR_DESC = 'O Arithmetic do AE: 10 operadores exatos entre canal e valor (AND/OR/XOR/ADD/SUB/MUL/SCREEN/DIFF/LIGHTER/DARKER). EXATO.';
const AR_CODE = String.raw`<?xml version="1.0" encoding="utf-8"?>
<!--
  Arithmetic (After Effects nativo).
  EXATO — formulas publicas do Adobe AE Effects Reference § Channel › Arithmetic:
    AND:       bitwise (round(c * 255) & valor) / 255
    OR:        (round(c * 255) | valor) / 255
    XOR:       (round(c * 255) ^ valor) / 255
    ADD:       clamp(c + valor/255, 0, 1)
    SUBTRACT:  clamp(c - valor/255, 0, 1)
    MULTIPLY:  c * (valor/255)
    SCREEN:    1 - (1 - c) * (1 - valor/255)
    DIFFERENCE: abs(c - valor/255)
    LIGHTER:   max(c, valor/255)
    DARKER:    min(c, valor/255)
  "Clip Result Values" fica ligado no default do AE — ja incluido no clamp.
-->
<effect
    id="nova.effect.ae.arithmetic"
    name="Arithmetic"
    name-en="Arithmetic"
    desc="O Arithmetic do AE: 10 operadores exatos entre canal e valor (AND/OR/XOR/ADD/SUB/MUL/SCREEN/DIFF/LIGHTER/DARKER). EXATO."
    desc-en="AE's Arithmetic: 10 exact operators between channel and value. EXACT."
    category="color"
    tags="arithmetic,aritmetica,canal,operador,bitwise,ae,adobe">
    <params>
        <texture id="inputImg" src="content" />
        <slider id="op"    label="Operator (0=AND 1=OR 2=XOR 3=ADD 4=SUB 5=MUL 6=SCREEN 7=DIFF 8=LIGHTER 9=DARKER)" default="3.0" min="0.0" max="9.0" step="1.0" snap="3.0" />
        <slider id="red"   label="Red Value"   default="128.0" min="0.0" max="255.0" step="1.0" snap="0.0,128.0,255.0" />
        <slider id="green" label="Green Value" default="128.0" min="0.0" max="255.0" step="1.0" snap="0.0,128.0,255.0" />
        <slider id="blue"  label="Blue Value"  default="128.0" min="0.0" max="255.0" step="1.0" snap="0.0,128.0,255.0" />
    </params>
    <preview amostra="personagem" />
    <shader><![CDATA[
float applyOp(float c, float v255, int op) {
    float v = v255 / 255.0;
    if (op == 0) { // AND
        int ic = int(floor(c * 255.0 + 0.5));
        int iv = int(v255);
        return float(ic & iv) / 255.0;
    }
    if (op == 1) { // OR
        int ic = int(floor(c * 255.0 + 0.5));
        int iv = int(v255);
        return float(ic | iv) / 255.0;
    }
    if (op == 2) { // XOR
        int ic = int(floor(c * 255.0 + 0.5));
        int iv = int(v255);
        return float(ic ^ iv) / 255.0;
    }
    if (op == 3) return clamp(c + v, 0.0, 1.0);          // ADD
    if (op == 4) return clamp(c - v, 0.0, 1.0);          // SUBTRACT
    if (op == 5) return c * v;                           // MULTIPLY
    if (op == 6) return 1.0 - (1.0 - c) * (1.0 - v);     // SCREEN
    if (op == 7) return abs(c - v);                      // DIFFERENCE
    if (op == 8) return max(c, v);                       // LIGHTER
    return min(c, v);                                    // DARKER
}
void main() {
    vec4 src = texture(inputImg, acScreenNorm);
    int o = int(clamp(op, 0.0, 9.0));
    fragColor = vec4(
        applyOp(src.r, red,   o),
        applyOp(src.g, green, o),
        applyOp(src.b, blue,  o),
        src.a
    );
}
    ]]></shader>
</effect>`;
const AR_CONTROLS = (AR_CODE.match(/<slider\b[^>]*>/g) || []).map(tag => {
  const at = k => (tag.match(new RegExp('\\s' + k + '="([^"]*)"')) || [])[1];
  return { section: '', id: at('id'), label: at('label'), type: 'slider', def: Number(at('default')), min: Number(at('min')), max: Number(at('max')) };
});
// o celular não tem & | ^ nos shaders: as operações de bit são feitas bit a bit com contas
const AR_BODY = `
float bits(float a, float b, float op) {
  float r = 0.0, p = 1.0;
  for (int i = 0; i < 8; i++) {
    float x = mod(floor(a / p), 2.0), y = mod(floor(b / p), 2.0);
    float z = op < 0.5 ? x * y : op < 1.5 ? max(x, y) : abs(x - y);
    r += z * p;
    p *= 2.0;
  }
  return r;
}
float applyOp(float c, float v255, float o) {
  float v = v255 / 255.0;
  if (o < 2.5) return bits(floor(c * 255.0 + 0.5), floor(v255), o) / 255.0;
  if (o < 3.5) return clamp(c + v, 0.0, 1.0);
  if (o < 4.5) return clamp(c - v, 0.0, 1.0);
  if (o < 5.5) return c * v;
  if (o < 6.5) return 1.0 - (1.0 - c) * (1.0 - v);
  if (o < 7.5) return abs(c - v);
  if (o < 8.5) return max(c, v);
  return min(c, v);
}`;
const AR_UNI = 'uniform float op, red, green, blue;';
const AR_MAIN = 'float o = floor(clamp(op, 0.0, 9.0) + 0.5);';
const AR_GLSL = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\nvarying vec2 v;uniform sampler2D img;' + AR_UNI + AR_BODY +
  '\nvoid main(){vec4 s=texture2D(img,v);if(s.a<=0.0){gl_FragColor=s;return;}vec3 c=s.rgb/s.a;' + AR_MAIN +
  'gl_FragColor=vec4(vec3(applyOp(c.r,red,o),applyOp(c.g,green,o),applyOp(c.b,blue,o))*s.a,s.a);}';
const AR_SKSL = 'uniform shader img; uniform float2 origin, size;' + AR_UNI + AR_BODY +
  '\nhalf4 main(float2 xy) { float4 s = float4(img.eval(xy)); if (s.a <= 0.0) return half4(s); float3 c = s.rgb / s.a; ' + AR_MAIN +
  ' return half4(float4(float3(applyOp(c.r, red, o), applyOp(c.g, green, o), applyOp(c.b, blue, o)) * s.a, s.a)); }';
let arCfgCache = {};
AsyncStorage.getItem('dzx_fxui_ar').then(raw => { if (raw) arCfgCache = JSON.parse(raw); }).catch(() => {});
const useArCfg = () => {
  const [cfg, setCfg] = useState(arCfgCache);
  useEffect(() => {
    AsyncStorage.getItem('dzx_fxui_ar').then(raw => { if (raw) { arCfgCache = JSON.parse(raw); setCfg(arCfgCache); } }).catch(() => {});
  }, []);
  const save = next => { arCfgCache = next; setCfg(next); AsyncStorage.setItem('dzx_fxui_ar', JSON.stringify(next)).catch(() => {}); };
  return [cfg, save];
};
// valor da camada, senão o padrão salvo, senão o original
const arValues = e => AR_CONTROLS.reduce((o, base) => {
  const c = ((e.cfg && e.cfg.custom) || []).find(x => x.id === base.id);
  return { ...o, [base.id]: (e.params || {})[base.id] ?? (c ? c.def : base.def) };
}, {});

// ===== BCC Colorize (aproximado) =====
const CZ_NAME = 'BCC Colorize';
const CZ_DESC = 'O Colorize do BCC: recolore a imagem passando por tres cores (escuro, meio, claro) pela luminancia. APROXIMADO.';
const CZ_CODE = String.raw`<?xml version="1.0" encoding="utf-8"?>
<effect id="nova.effect.bcccolorize" name="BCC Colorize" name-en="BCC Colorize"
    desc="O Colorize do BCC: recolore a imagem passando por tres cores (escuro, meio, claro) pela luminancia. APROXIMADO."
    desc-en="BCC's Colorize: recolors through three colors (dark, mid, light) based on luminance. APPROXIMATE."
    category="color" tags="bcc colorize,colorize,recolorir,tres cores,gradient,boris,bcc,after effects">
    <params>
        <texture id="inputImg" src="content" />
        <color  id="darkColor"  label="Dark Color"  default="#1A1A3E" />
        <color  id="midColor"   label="Mid Color"   default="#B07040" />
        <color  id="lightColor" label="Light Color" default="#FFE9A8" />
        <slider id="midPoint"   label="Mid Point" default="0.5" min="0.05" max="0.95" step="0.01" snap="0.5" />
        <slider id="amount"     label="Amount"    default="1.0" min="0.0" max="1.0"  step="0.01" snap="0.0,1.0" />
        <slider id="saturation" label="Saturation" default="0.0" min="0.0" max="1.0" step="0.01" snap="0.0,1.0" />
    </params>
    <preview amostra="personagem">
        <set param="amount" value="0.9" />
    </preview>
    <shader><![CDATA[
void main() {
    vec4 src = texture(inputImg, acScreenNorm);
    float a = src.a;
    vec3 reta = a > 0.0 ? src.rgb / a : vec3(0.0);
    float l = dot(reta, vec3(0.299, 0.587, 0.114));
    float mp = clamp(midPoint, 0.05, 0.95);
    vec3 cor = l < mp
        ? mix(darkColor.rgb,  midColor.rgb,   smoothstep(0.0, mp, l))
        : mix(midColor.rgb,   lightColor.rgb, smoothstep(mp, 1.0, l));
    vec3 desat = mix(vec3(l), reta, clamp(saturation, 0.0, 1.0));
    vec3 saida = mix(desat, cor, clamp(amount, 0.0, 1.0));
    fragColor = vec4(saida * a, a);
}
    ]]></shader>
</effect>`;
const CZ_CONTROLS = xmlControls(CZ_CODE.replace(/<slider\b/g, '<spinner'));
const CZ_UNI = 'uniform vec4 darkColor, midColor, lightColor; uniform float midPoint, amount, saturation;';
const CZ_BODY = 'float l = dot(c, vec3(0.299, 0.587, 0.114)); float mp = clamp(midPoint, 0.05, 0.95);' +
  'vec3 cor = l < mp ? mix(darkColor.rgb, midColor.rgb, smoothstep(0.0, mp, l)) : mix(midColor.rgb, lightColor.rgb, smoothstep(mp, 1.0, l));' +
  'vec3 o = mix(mix(vec3(l), c, clamp(saturation, 0.0, 1.0)), cor, clamp(amount, 0.0, 1.0));';
const CZ_GLSL = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\nvarying vec2 v;uniform sampler2D img;' + CZ_UNI +
  '\nvoid main(){vec4 s=texture2D(img,v);vec3 c=s.a>0.0?s.rgb/s.a:vec3(0.0);' + CZ_BODY + 'gl_FragColor=vec4(o*s.a,s.a);}';
const czSk = t => t.replace(/\bvec([34])\b/g, 'float$1');
const CZ_SKSL = 'uniform shader img; uniform float2 origin, size;' + czSk(CZ_UNI) +
  '\nhalf4 main(float2 xy) { float4 s = float4(img.eval(xy)); float3 c = s.a > 0.0 ? s.rgb / s.a : float3(0.0); ' + czSk(CZ_BODY) + ' return half4(float4(o * s.a, s.a)); }';
let czCfgCache = {};
AsyncStorage.getItem('dzx_fxui_cz').then(raw => { if (raw) czCfgCache = JSON.parse(raw); }).catch(() => {});
const useCzCfg = () => {
  const [cfg, setCfg] = useState(czCfgCache);
  useEffect(() => {
    AsyncStorage.getItem('dzx_fxui_cz').then(raw => { if (raw) { czCfgCache = JSON.parse(raw); setCfg(czCfgCache); } }).catch(() => {});
  }, []);
  const save = next => { czCfgCache = next; setCfg(next); AsyncStorage.setItem('dzx_fxui_cz', JSON.stringify(next)).catch(() => {}); };
  return [cfg, save];
};
const czUniforms = e => CZ_CONTROLS.reduce((o, base) => {
  const c = ((e.cfg && e.cfg.custom) || []).find(x => x.id === base.id);
  const x = (e.params || {})[base.id] ?? (c ? c.def : base.def);
  return { ...o, [base.id]: base.type === 'cor' ? [...uxRgb(x), 1] : x };
}, {});
// ===== BCC DV Fixer (aproximado) =====
const DV_NAME = 'BCC DV Fixer';
const DV_DESC = "O DV Fixer do BCC: corrige cor 'esticada' e chroma bleed de video DV antigo. APROXIMADO.";
const DV_DESC_EN = "BCC's DV Fixer: corrects 'stretched' colors and chroma bleed from old DV footage. APPROXIMATE.";
const DV_CODE = `<effect id="nova.effect.bccdvfixer" name="BCC DV Fixer" name-en="BCC DV Fixer"
    desc="${DV_DESC}"
    desc-en="${DV_DESC_EN}"
    category="color" tags="bcc dv fixer,dv fixer,chroma bleed,artefatos,video antigo,boris,bcc">
    <params>
        <texture id="inputImg" src="content" />
        <slider id="rangeFix" label="Range Fix (16-235 to 0-255)" default="1.0" min="0.0" max="1.0" step="0.01" snap="0.0,1.0" />
        <slider id="chromaBleed" label="Chroma Bleed Fix" default="0.5" min="0.0" max="1.0" step="0.01" snap="0.5" />
    </params>
    <preview amostra="personagem" />
    <shader><![CDATA[
vec3 rgbToYCbCr(vec3 c) {
    float Y  = dot(c, vec3(0.299, 0.587, 0.114));
    float Cb = (c.b - Y) * 0.564 + 0.5;
    float Cr = (c.r - Y) * 0.713 + 0.5;
    return vec3(Y, Cb, Cr);
}
vec3 ycbcrToRgb(vec3 c) {
    float Y = c.x, Cb = c.y - 0.5, Cr = c.z - 0.5;
    return vec3(Y + 1.402*Cr, Y - 0.344*Cb - 0.714*Cr, Y + 1.772*Cb);
}
void main() {
    vec4 src = texture(inputImg, acScreenNorm);
    vec2 px = vec2(1.0) / max(acResolution, vec2(1.0));
    vec3 c0 = rgbToYCbCr(src.rgb);
    vec3 cL = rgbToYCbCr(texture(inputImg, acScreenNorm + vec2(-px.x, 0.0)).rgb);
    vec3 cR = rgbToYCbCr(texture(inputImg, acScreenNorm + vec2( px.x, 0.0)).rgb);
    vec3 fix;
    fix.x  = c0.x;
    fix.yz = mix(c0.yz, (cL.yz + c0.yz + cR.yz) / 3.0, clamp(chromaBleed, 0.0, 1.0));
    vec3 corrigido = ycbcrToRgb(fix);
    vec3 esticado = clamp((corrigido - 16.0/255.0) * (255.0/219.0), 0.0, 1.0);
    vec3 saida = mix(corrigido, esticado, clamp(rangeFix, 0.0, 1.0));
    fragColor = vec4(saida, src.a);
}
    ]]></shader>
</effect>`;
const DV_CONTROLS = xmlControls(DV_CODE.replace(/<slider\b/g, '<spinner'));
const DV_FUNCS = 'vec3 toY(vec3 c){float Y=dot(c,vec3(0.299,0.587,0.114));return vec3(Y,(c.b-Y)*0.564+0.5,(c.r-Y)*0.713+0.5);}' +
  'vec3 toRgb(vec3 c){float Y=c.x,Cb=c.y-0.5,Cr=c.z-0.5;return vec3(Y+1.402*Cr,Y-0.344*Cb-0.714*Cr,Y+1.772*Cb);}';
const DV_BODY = 'vec3 c0=toY(s.rgb),cL=toY(l.rgb),cR=toY(r.rgb);' +
  'vec3 f=vec3(c0.x,mix(c0.yz,(cL.yz+c0.yz+cR.yz)/3.0,clamp(chromaBleed,0.0,1.0)));vec3 k=toRgb(f);' +
  'vec3 o=mix(k,clamp((k-16.0/255.0)*(255.0/219.0),0.0,1.0),clamp(rangeFix,0.0,1.0));';
const DV_GLSL = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\nvarying vec2 v;uniform sampler2D img;uniform vec2 texel;uniform float rangeFix,chromaBleed;' + DV_FUNCS +
  '\nvoid main(){vec4 s=texture2D(img,v),l=texture2D(img,v-vec2(texel.x,0.0)),r=texture2D(img,v+vec2(texel.x,0.0));' + DV_BODY + 'gl_FragColor=vec4(o,s.a);}';
const dvSk = t => t.replace(/\bvec([234])\b/g, 'float$1');
const DV_SKSL = 'uniform shader img; uniform float2 origin, size; uniform float rangeFix, chromaBleed;' + dvSk(DV_FUNCS) +
  '\nhalf4 main(float2 xy){float4 s=float4(img.eval(xy)),l=float4(img.eval(xy-float2(1.0,0.0))),r=float4(img.eval(xy+float2(1.0,0.0)));' + dvSk(DV_BODY) + 'return half4(float4(o,s.a));}';
let dvCfgCache = {};
AsyncStorage.getItem('dzx_fxui_dv').then(raw => { if (raw) dvCfgCache = JSON.parse(raw); }).catch(() => {});
const useDvCfg = () => {
  const [cfg, setCfg] = useState(dvCfgCache);
  useEffect(() => {
    AsyncStorage.getItem('dzx_fxui_dv').then(raw => { if (raw) { dvCfgCache = JSON.parse(raw); setCfg(dvCfgCache); } }).catch(() => {});
  }, []);
  const save = next => { dvCfgCache = next; setCfg(next); AsyncStorage.setItem('dzx_fxui_dv', JSON.stringify(next)).catch(() => {}); };
  return [cfg, save];
};
const dvUniforms = e => DV_CONTROLS.reduce((o, base) => {
  const c = ((e.cfg && e.cfg.custom) || []).find(x => x.id === base.id);
  return { ...o, [base.id]: (e.params || {})[base.id] ?? (c ? c.def : base.def) };
}, {});
// capa provisória, só formas: antes (faixa 16-235) e depois (faixa esticada)
const dvHex = hex => '#' + [1, 3, 5].map(i => Math.round(Math.max(0, Math.min(255, (parseInt(hex.slice(i, i + 2), 16) - 16) * 255 / 219))).toString(16).padStart(2, '0')).join('');
const DvThumb = ({ size }) => {
  const sky = ['#6E94C4', '#D9B896'];
  const bars = ['#B8524F', '#5C9460', '#4F7FB5', '#C9B85A'];
  const gray = [['#202020', '#808080'], ['#808080', '#DCDCDC']];
  return coverSvg(size, 'dv', [sky, sky.map(dvHex)], ['#CDA48C', dvHex('#B98E78')],
    [...bars, ...bars.map(dvHex)], [gray[0], gray[1].map(dvHex)], null);
};

// ===== Brightness & Contrast (AE) — aproximado =====
const BN_NAME = 'Brightness & Contrast (AE)';
const BN_DESC = 'O Brightness and Contrast do AE: nova conta (nao lava pretos/brancos) ou Legacy. APROXIMADO.';
const BN_DESC_EN = "AE's Brightness and Contrast: new math (doesn't wash black/white) or Legacy. APPROXIMATE.";
const BN_CODE = "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<!--\n  Brightness & Contrast (After Effects nativo).\n\n  MEDIDO NO AE 2023 (11/12/2026, `tools/brightnesscontrast/medir.jsx`, 8 bpc, gradiente 0..255): no modo normal o\n  brilho e o contraste são CURVAS por canal que nunca estouram — o brilho é quase linear embaixo (ganho ≈ 2^(b/110))\n  e faz um joelho suave até o branco; o contraste é um S em volta de 128. A conta de antes\n  (c + b/255 · (1 − |2c − 1|)) passava de 1 acima de Brightness ≈ 127 e deixava meia imagem BRANCA (relato do\n  #iphone-bug-report, 11/12/2026: \"fica com uma parte branca\"; o AE com 150 leva 128 a 239).\n  Agora as curvas medidas estão em `brightnesscontrast/curvas_ae.png` (em assets/): 31 linhas de brilho (−150..150 de 10 em 10)\n  e 16 de contraste (−50..100 de 10 em 10), 256 colunas; a ordem é contraste(brilho(c)). Interpolando entre as\n  linhas e as colunas, o erro contra o AE fica em 1 nível de 255.\n  Modo legacy (checkbox \"Use Legacy\"): c' = c + brightness/255; c'' = (c' − 0,5)·(1 + contrast/100) + 0,5.\n-->\n<effect\n    id=\"nova.effect.ae.brightnesscontrast\"\n    name=\"Brightness &amp; Contrast (AE)\"\n    name-en=\"Brightness &amp; Contrast (AE)\"\n    desc=\"O Brightness and Contrast do AE: nova conta (nao lava pretos/brancos) ou Legacy. APROXIMADO.\"\n    desc-en=\"AE's Brightness and Contrast: new math (doesn't wash black/white) or Legacy. APPROXIMATE.\"\n    category=\"color\"\n    tags=\"brightness contrast,brilho,contraste,ae,adobe\">\n    <params>\n        <texture id=\"inputImg\" src=\"content\" />\n        <texture id=\"curvas\" src=\"image\" files=\"brightnesscontrast/curvas_ae.png\" />\n        <slider id=\"brightness\" label=\"Brightness\" default=\"0.0\" min=\"-150.0\" max=\"150.0\" step=\"1.0\" snap=\"0.0\" />\n        <slider id=\"contrast\"   label=\"Contrast\"   default=\"0.0\" min=\"-50.0\" max=\"100.0\" step=\"1.0\" snap=\"0.0\" />\n        <slider id=\"legacy\"     label=\"Use Legacy\" default=\"0.0\" min=\"0.0\" max=\"1.0\" step=\"1.0\" snap=\"0.0,1.0\" />\n    </params>\n    <preview amostra=\"personagem\" />\n    <shader><![CDATA[\n/** O valor da linha `linha` da tabela na posição contínua `v` (0..1), interpolado entre as colunas. */\nfloat naLinha(int linha, float v) {\n    float x = clamp(v, 0.0, 1.0) * 255.0;\n    int i = int(floor(x));\n    int j = min(i + 1, 255);\n    return mix(texelFetch(curvas, ivec2(i, linha), 0).r, texelFetch(curvas, ivec2(j, linha), 0).r, x - float(i));\n}\n\n/** A curva medida: `primeira` linha da família, `n` linhas, de `de` em passos de 10, no valor `p` do controle. */\nfloat curva(int primeira, int n, float de, float p, float v) {\n    float k = clamp((p - de) / 10.0, 0.0, float(n - 1));\n    int a = int(floor(k));\n    int b = min(a + 1, n - 1);\n    return mix(naLinha(primeira + a, v), naLinha(primeira + b, v), k - float(a));\n}\n\nvec3 aplicar(vec3 c, float br, float ct, float leg) {\n    if (leg > 0.5) {\n        vec3 b = c + vec3(br / 255.0);\n        return clamp((b - 0.5) * (1.0 + ct / 100.0) + 0.5, 0.0, 1.0);\n    }\n    vec3 r;\n    for (int k = 0; k < 3; k++) {\n        float b = curva(0, 31, -150.0, br, c[k]);\n        r[k] = curva(31, 16, -50.0, ct, b);\n    }\n    return r;\n}\nvoid main() {\n    vec4 src = texture(inputImg, acScreenNorm);\n    fragColor = vec4(aplicar(src.rgb, brightness, contrast, step(0.5, legacy)), src.a);\n}\n    ]]></shader>\n</effect>\n";
const BN_CONTROLS = xmlControls(BN_CODE.replace(/<!--[\s\S]*?-->/g, '').replace(/<slider\b/g, '<spinner'));
// Adaptação separada do código acima: o curvas_ae.png original não veio, então as curvas foram medidas
// num vídeo do app de referência (aproximadas). Cada linha: [valor do controle, saída para a entrada 0, 16, ... 255].
const BN_B = [[-150, [0, 9, 15, 19, 25, 31, 37, 42, 50, 56, 63, 70, 80, 90, 105, 129, 255]], [-88, [0, 9, 18, 29, 38, 47, 55, 63, 75, 84, 95, 105, 121, 136, 158, 184, 255]], [-58, [0, 10, 21, 35, 46, 56, 67, 77, 89, 100, 112, 125, 143, 160, 180, 205, 255]], [-18, [0, 12, 28, 46, 59, 73, 87, 98, 116, 129, 145, 157, 175, 190, 207, 225, 255]], [0, [0, 16, 32, 48, 64, 80, 96, 112, 128, 143, 159, 175, 191, 207, 223, 239, 255]], [22, [0, 17, 36, 58, 76, 93, 110, 128, 149, 165, 183, 197, 214, 226, 238, 246, 255]], [32, [0, 17, 36, 61, 79, 97, 116, 134, 155, 171, 189, 203, 218, 229, 242, 248, 255]], [73, [0, 22, 48, 80, 102, 126, 150, 169, 189, 203, 217, 226, 236, 242, 248, 251, 255]], [130, [0, 28, 63, 107, 137, 166, 191, 209, 226, 235, 242, 246, 249, 252, 252, 253, 255]], [150, [0, 33, 76, 132, 166, 194, 215, 227, 238, 243, 248, 250, 251, 253, 253, 254, 255]]];
const BN_C = [[-50, [0, 19, 40, 62, 77, 91, 104, 115, 128, 138, 152, 163, 180, 197, 215, 231, 255]], [0, [0, 16, 32, 48, 64, 80, 96, 112, 128, 143, 159, 175, 191, 207, 223, 239, 255]], [80, [0, 8, 18, 32, 46, 63, 82, 103, 130, 152, 176, 193, 211, 225, 238, 247, 255]], [100, [0, 7, 16, 27, 41, 58, 79, 100, 130, 155, 180, 197, 216, 229, 242, 248, 255]]];
const bnRow = (rows, p) => {
  const i = Math.max(1, rows.findIndex(r => r[0] >= p));
  const [a, ya] = rows[i - 1], [b, yb] = rows[i];
  const t = Math.max(0, Math.min(1, (p - a) / (b - a)));
  return ya.map((v, k) => v + (yb[k] - v) * t);
};
const bnAt = (row, v) => { const x = Math.max(0, Math.min(1, v / 255)) * 16, i = Math.min(15, Math.floor(x)); return row[i] + (row[i + 1] - row[i]) * (x - i); };
// curva final (contraste depois do brilho) em 33 pontos, de 0 a 1
const bnCurve = (br, ct) => {
  const rb = bnRow(BN_B, br), rc = bnRow(BN_C, ct);
  return Array.from({ length: 33 }, (_, i) => bnAt(rc, bnAt(rb, i * 255 / 32)) / 255);
};
const bnUniforms = e => {
  const p = BN_CONTROLS.reduce((o, base) => {
    const c = ((e.cfg && e.cfg.custom) || []).find(x => x.id === base.id);
    return { ...o, [base.id]: (e.params || {})[base.id] ?? (c ? c.def : base.def) };
  }, {});
  const t = bnCurve(p.brightness, p.contrast);
  const out = { brightness: p.brightness, contrast: p.contrast, legacy: p.legacy };
  for (let i = 0; i < 9; i++) out['t' + i] = [0, 1, 2, 3].map(k => t[Math.min(32, i * 4 + k)]);
  return out;
};
const BN_IDS = [0, 1, 2, 3, 4, 5, 6, 7, 8];
const BN_UNI = 'uniform float brightness, contrast, legacy;' + BN_IDS.map(i => `uniform vec4 t${i};`).join('');
const BN_FN = 'float curve(float v){float p=clamp(v,0.0,1.0)*32.0;return ' +
  BN_IDS.map(i => `dot(t${i},max(vec4(1.0)-abs(vec4(p)-vec4(${[0, 1, 2, 3].map(k => i * 4 + k + '.0').join(',')})),vec4(0.0)))`).join('+') + ';}' +
  'vec3 applyBn(vec3 c){if(legacy>=0.5){vec3 b=c+vec3(brightness/255.0);return clamp((b-0.5)*(1.0+contrast/100.0)+0.5,0.0,1.0);}return vec3(curve(c.r),curve(c.g),curve(c.b));}';
const BN_GLSL = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\nvarying vec2 v;uniform sampler2D img;' + BN_UNI + BN_FN +
  '\nvoid main(){vec4 s=texture2D(img,v);gl_FragColor=vec4(applyBn(s.rgb),s.a);}';
const BN_SKSL = ('uniform shader img; uniform float2 origin, size;' + BN_UNI + BN_FN).replace(/\bvec([234])\b/g, 'float$1') +
  '\nhalf4 main(float2 xy){float4 s=float4(img.eval(xy));return half4(float4(applyBn(s.rgb),s.a));}';
let bnCfgCache = {};
AsyncStorage.getItem('dzx_fxui_bn').then(raw => { if (raw) bnCfgCache = JSON.parse(raw); }).catch(() => {});
const useBnCfg = () => {
  const [cfg, setCfg] = useState(bnCfgCache);
  useEffect(() => {
    AsyncStorage.getItem('dzx_fxui_bn').then(raw => { if (raw) { bnCfgCache = JSON.parse(raw); setCfg(bnCfgCache); } }).catch(() => {});
  }, []);
  const save = next => { bnCfgCache = next; setCfg(next); AsyncStorage.setItem('dzx_fxui_bn', JSON.stringify(next)).catch(() => {}); };
  return [cfg, save];
};
// capa: paisagem com o sol no meio; à esquerda sem o efeito, à direita com as curvas do efeito (mais brilho e contraste)
const bnHex = hex => { const t = bnCurve(45, 100); return '#' + [1, 3, 5].map(i => Math.round(t[Math.round(parseInt(hex.slice(i, i + 2), 16) * 32 / 255)] * 255).toString(16).padStart(2, '0')).join(''); };
const BnThumb = ({ size }) => {
  const scene = (id, f) => (
    <G key={id}>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={f('#4A5A80')} /><Stop offset="1" stopColor={f('#C09A8C')} /></LinearGradient>
      </Defs>
      <Rect width="100" height="100" fill={`url(#${id})`} />
      {[0, 30, 60, 90, 120, 150, 180].map(a => (
        <Path key={a} d={`M50 46 L${(50 - 44 * Math.cos(a * Math.PI / 180)).toFixed(1)} ${(46 - 44 * Math.sin(a * Math.PI / 180)).toFixed(1)}`} stroke={f('#E6C9A0')} strokeWidth="2" strokeLinecap="round" opacity="0.55" />
      ))}
      <Path d="M28 46 A22 22 0 1 1 72 46 A22 22 0 1 1 28 46 Z" fill={f('#D9A66C')} />
      <Path d="M35 46 A15 15 0 1 1 65 46 A15 15 0 1 1 35 46 Z" fill={f('#EBCB8E')} />
      <Path d="M0 68 L22 50 L40 66 L62 46 L100 72 L100 100 L0 100 Z" fill={f('#6A6480')} />
      <Path d="M0 82 L30 66 L55 84 L78 70 L100 82 L100 100 L0 100 Z" fill={f('#4A4A5E')} />
    </G>
  );
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <ClipPath id="bnLeft"><Rect width="50" height="100" /></ClipPath>
        <ClipPath id="bnRight"><Rect x="50" width="50" height="100" /></ClipPath>
      </Defs>
      <G clipPath="url(#bnLeft)">{scene('bnBefore', c => c)}</G>
      <G clipPath="url(#bnRight)">{scene('bnAfter', bnHex)}</G>
      <Rect x="49.4" width="1.2" height="100" fill="#E8E8E8" />
    </Svg>
  );
};

// ===== Balanço de cor =====
const BC_NAME = 'Balanço de cor';
const BC_DESC = 'Temperatura, matiz e correção por faixa de brilho.';
const BC_DESC_EN = 'Temperature, tint, lift, gamma and gain.';
const BC_CODE = "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<!--\n  Balanço de cor no esquema lift / gamma / gain.\n\n  Os três controles não são redundantes: cada um mexe numa faixa diferente do\n  brilho. `lift` levanta as sombras sem tocar nas luzes, `gamma` empurra só os\n  tons médios, `gain` multiplica as luzes. É o mesmo trio de qualquer sala de\n  correção de cor, e é o motivo de dar para clarear uma sombra sem estourar o\n  céu.\n-->\n<effect\n    id=\"nova.effect.color-balance\"\n    name=\"Balanço de cor\"\n    name-en=\"Color Balance\"\n    desc=\"Temperatura, matiz e correção por faixa de brilho.\"\n    desc-en=\"Temperature, tint, lift, gamma and gain.\"\n    category=\"color\"\n    blend=\"true\"\n    tags=\"cor,temperatura,correcao,quente,frio,cinema\">\n\n    <params>\n        <texture id=\"inputImg\" src=\"content\" />\n\n        <slider id=\"temperature\" label=\"Temperatura\"\n                default=\"0.0\" min=\"-1.0\" max=\"1.0\" step=\"0.01\" snap=\"0.0\" />\n\n        <slider id=\"tint\" label=\"Matiz\"\n                default=\"0.0\" min=\"-1.0\" max=\"1.0\" step=\"0.01\" snap=\"0.0\" />\n\n        <slider id=\"lift\" label=\"Sombras\"\n                default=\"0.0\" min=\"-0.5\" max=\"0.5\" step=\"0.01\" snap=\"0.0\" />\n\n        <slider id=\"gammaValue\" label=\"Médios\"\n                default=\"1.0\" min=\"0.2\" max=\"3.0\" step=\"0.01\" snap=\"1.0\" />\n\n        <slider id=\"gain\" label=\"Luzes\"\n                default=\"1.0\" min=\"0.0\" max=\"3.0\" step=\"0.01\" snap=\"1.0\" />\n    </params>\n\n    <!--\n      Só para a MINIATURA do catálogo.\n\n      O padrão deste efeito é neutro de propósito: aplicá-lo não pode mudar a\n      imagem antes de a pessoa mexer em alguma coisa. Mas uma miniatura neutra\n      sai idêntica à imagem de amostra e diz \"este efeito não faz nada\".\n    -->\n    <preview>\n        <set param=\"temperature\" value=\"0.65\" />\n        <set param=\"tint\" value=\"-0.25\" />\n    </preview>\n\n    <shader><![CDATA[\n\nvoid main() {\n    vec4 color = texture(inputImg, acScreenNorm);\n    vec3 col = color.rgb;\n\n    // Temperatura empurra vermelho e azul em sentidos opostos: é assim que a\n    // imagem \"esquenta\" sem virar simplesmente mais clara.\n    //\n    // Era 0,12/0,10 — no máximo do controle (±100%) isso somava só ±0,12 num\n    // canal de 0 a 1, quase imperceptível. Relato do snow (25/09/2026): \"isso\n    // acontece com basicamente todos os efeitos\" — este e o \"Temperatura de\n    // cor\" tinham o mesmo problema, cada um com seu próprio multiplicador\n    // fraco. Com 0,5/0,4 o máximo empurra de verdade (e o `clamp` final\n    // continua garantindo que não estoura nem inverte).\n    col.r += temperature * 0.5;\n    col.b -= temperature * 0.5;\n    col.g += tint * 0.4;\n\n    col = col + lift * 0.2 * (1.0 - col);\n    col = pow(max(col, 0.0), vec3(1.0 / max(gammaValue, 0.05)));\n    col = col * gain;\n\n    fragColor = vec4(clamp(col, 0.0, 1.0), color.a);\n}\n\n    ]]></shader>\n</effect>";
const bcRead = t => xmlControls(t.replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ').replace(/<slider\b/g, '<spinner'));
const BC_CONTROLS = [...bcRead(BC_CODE), ...bcRead('<params><slider id="layerMix" label="Mistura com a camada" default="1.0" min="0.0" max="1.0" step="0.01" snap="1.0" /></params>')];
const BC_UNI = 'uniform float temperature, tint, lift, gammaValue, gain, layerMix, blendMode;';
const BC_FN = 'float lum(vec3 c){return dot(c,vec3(0.3,0.59,0.11));}' +
  'vec3 setL(vec3 c,float l){c+=l-lum(c);float L=lum(c),n=min(c.r,min(c.g,c.b)),x=max(c.r,max(c.g,c.b));if(n<0.0)c=L+(c-L)*L/max(L-n,0.0001);if(x>1.0)c=L+(c-L)*(1.0-L)/max(x-L,0.0001);return c;}' +
  'float sat(vec3 c){return max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b));}' +
  'vec3 setS(vec3 c,float v){float n=min(c.r,min(c.g,c.b)),d=sat(c);return d>0.0?(c-n)*v/d:vec3(0.0);}' +
  'float burn(float b,float s){return s<=0.0?0.0:max(0.0,1.0-(1.0-b)/s);}' +
  'float dodge(float b,float s){return s>=1.0?1.0:min(1.0,b/(1.0-s));}' +
  'float hard(float b,float s){return s<=0.5?2.0*b*s:1.0-2.0*(1.0-b)*(1.0-s);}' +
  'float soft(float b,float s){float d=b<=0.25?((16.0*b-12.0)*b+4.0)*b:sqrt(b);return s<=0.5?b-(1.0-2.0*s)*b*(1.0-b):b+(2.0*s-1.0)*(d-b);}' +
  'float chan(float b,float s,int m){' +
  'if(m==1)return b*s;if(m==2)return min(b,s);if(m==4)return burn(b,s);if(m==5)return max(0.0,b+s-1.0);' +
  'if(m==6)return b+s-b*s;if(m==7)return max(b,s);if(m==9)return dodge(b,s);if(m==10)return min(1.0,b+s);' +
  'if(m==11)return hard(s,b);if(m==12)return soft(b,s);if(m==13)return hard(b,s);' +
  'if(m==14)return b<=0.5?b*(s+0.5):1.0-(1.0-b)*(1.5-s);if(m==15)return s<=0.5?burn(b,2.0*s):dodge(b,2.0*s-1.0);if(m==16)return clamp(b+2.0*s-1.0,0.0,1.0);' +
  'if(m==17)return s<=0.5?min(b,2.0*s):max(b,2.0*s-1.0);if(m==18)return abs(b-s);if(m==19)return b+s-2.0*b*s;' +
  'if(m==20)return max(0.0,b-s);if(m==21)return s<=0.0?1.0:min(1.0,b/s);return s;}' +
  'vec3 blendIt(vec3 b,vec3 s){int m=int(blendMode+0.5);' +
  'if(m==3)return lum(s)<lum(b)?s:b;if(m==8)return lum(s)>lum(b)?s:b;' +
  'if(m==21){float g=min(1.0,lum(b)/max(lum(s),0.004));return vec3(s.r<0.02?g:min(1.0,b.r/s.r),s.g<0.02?g:min(1.0,b.g/s.g),s.b<0.02?g:min(1.0,b.b/s.b));}' +
  'if(m==22)return setL(setS(sat(s)<0.004?vec3(1.0,0.0,0.0):s,sat(b)),lum(b));if(m==23)return setL(setS(b,sat(s)),lum(b));' +
  'if(m==24)return setL(s,lum(b));if(m==25)return setL(b,lum(s));' +
  'return vec3(chan(b.r,s.r,m),chan(b.g,s.g,m),chan(b.b,s.b,m));}';
const BC_BODY = 'vec3 col=c.rgb;col.r+=temperature*0.5;col.b-=temperature*0.5;col.g+=tint*0.4;col=col+lift*0.2*(1.0-col);' +
  'col=pow(max(col,0.0),vec3(1.0/max(gammaValue,0.05)));col=col*gain;col=mix(c.rgb,blendIt(c.rgb,clamp(col,0.0,1.0)),clamp(layerMix,0.0,1.0));';
const BC_GLSL = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\nvarying vec2 v;uniform sampler2D img;' + BC_UNI + BC_FN +
  '\nvoid main(){vec4 c=texture2D(img,v);' + BC_BODY + 'gl_FragColor=vec4(col,c.a);}';
const bcSk = t => t.replace(/\bvec([34])\b/g, 'float$1');
const BC_SKSL = 'uniform shader img; uniform float2 origin, size;' + BC_UNI + bcSk(BC_FN) +
  '\nhalf4 main(float2 xy){float4 c=float4(img.eval(xy));' + bcSk(BC_BODY) + 'return half4(float4(col,c.a));}';
let bcCfgCache = {};
AsyncStorage.getItem('dzx_fxui_bc').then(raw => { if (raw) bcCfgCache = JSON.parse(raw); }).catch(() => {});
const useBcCfg = () => {
  const [cfg, setCfg] = useState(bcCfgCache);
  useEffect(() => {
    AsyncStorage.getItem('dzx_fxui_bc').then(raw => { if (raw) { bcCfgCache = JSON.parse(raw); setCfg(bcCfgCache); } }).catch(() => {});
  }, []);
  const save = next => { bcCfgCache = next; setCfg(next); AsyncStorage.setItem('dzx_fxui_bc', JSON.stringify(next)).catch(() => {}); };
  return [cfg, save];
};
const bcUniforms = e => BC_CONTROLS.reduce((o, base) => {
  const c = ((e.cfg && e.cfg.custom) || []).find(x => x.id === base.id);
  return { ...o, [base.id]: (e.params || {})[base.id] ?? (c ? c.def : base.def) };
}, { blendMode: (e.params || {}).blendMode || 0 });
// capa provisória com os valores da miniatura de referência (temperatura 0,65, matiz -0,25)
const bcHex = hex => '#' + [0.325, -0.1, -0.325].map((d, i) => Math.round(Math.max(0, Math.min(255, parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) + d * 255))).toString(16).padStart(2, '0')).join('');
const BcThumb = ({ size }) => {
  const sky = ['#6E94C4', '#D9B896'];
  const bars = ['#B8524F', '#5C9460', '#4F7FB5', '#C9B85A'];
  return coverSvg(size, 'bc', [sky, sky.map(bcHex)], ['#CDA48C', bcHex('#B98E78')],
    [...bars, ...bars.map(bcHex)], [['#202020', '#808080'], ['#808080', '#DCDCDC'].map(bcHex)], null);
};

// ===== Correção de Cor Básica (NodeVideo) =====
const BCC_NAME = 'Correção de Cor Básica';
const BCC_DESC = "Temperatura, matiz, exposição, gama, contraste, luzes, sombras, saturação e nitidez.";
const BCC_DESC_EN = "Temperature, tint, exposure, gamma, contrast, highlights, shadows, saturation and sharpen.";
// código do app de referência, sem nenhuma alteração
const BCC_CODE = `<?xml version="1.0" encoding="utf-8"?>
<!--
  NodeVideo/Effect_basic_color_correction
  Gerado automaticamente do data.unity3d do NodeVideo (HLSLcc → GLSL ES 300).
  Entradas renomeadas: _SourceTex → inputImg, vs_TEXCOORD0 → acScreenNorm,
  SV_Target0 → fragColor. Faixas dos sliders são palpites por nome — ajuste conforme o visual.
-->
<effect
    id="nv.effect.nodevideo-effect-basic-color-correction"
    name="Effect Basic Color Correction (NV)"
    name-en="Effect Basic Color Correction (NV)"
    desc="NodeVideo effect 'NodeVideo/Effect_basic_color_correction', decompiled do bundle .unity3d."
    desc-en="NodeVideo effect 'NodeVideo/Effect_basic_color_correction', decompiled do bundle .unity3d."
    category="nodevideo"
    tags="nodevideo,nv,unity,asset-store">

    <params>
        <texture id="inputImg" src="content" />
        <texture id="Mask" src="content" empty="transparent" />
        <slider id="_use_inner_mask" type="integer" label="Use Inner Mask" default="0" min="0" max="1" step="1" />
        <slider id="_b_clip_mask" type="integer" label="B Clip Mask" default="0" min="0" max="1" step="1" />
        <slider id="_show_inner_mask" type="integer" label="Show Inner Mask" default="0" min="0" max="1" step="1" />
        <slider id="_temperature" label="Temperature" default="0" min="-1" max="1" step="0.01" />
        <slider id="_tint" label="Tint" default="0" min="-1" max="1" step="0.01" />
        <slider id="_exposure" label="Exposure" default="0" min="-1" max="1" step="0.01" />
        <slider id="_gamma" label="Gamma" default="0" min="-1" max="1" step="0.01" />
        <slider id="_contrast" label="Contrast" default="0" min="-1" max="1" step="0.01" />
        <slider id="_highlights" label="Highlights" default="0" min="-1" max="1" step="0.01" />
        <slider id="_shadows" label="Shadows" default="0" min="-1" max="1" step="0.01" />
        <slider id="_whites" label="Whites" default="0" min="-1" max="1" step="0.01" />
        <slider id="_blacks" label="Blacks" default="0" min="-1" max="1" step="0.01" />
        <slider id="_saturation" label="Saturation" default="0" min="-1" max="1" step="0.01" />
        <slider id="_sharpen" label="Sharpen" default="0" min="0" max="2" step="0.01" />
    </params>

    <!-- A miniatura do catálogo: o padrão do Node é neutro (o efeito não faz nada até mexer). -->
    <preview>
        <set param="_temperature" value="0.5" />
        <set param="_contrast" value="0.4" />
        <set param="_saturation" value="0.5" />
    </preview>

    <shader><![CDATA[
// globais do Node ligados ao motor (tools/nodevideo/ligar_globais.py)
#define _resolution acTamanhoDaTela
vec4 u_xlat0;
vec4 u_xlat1;
bool u_xlatb1;
vec4 u_xlat2;
bvec3 u_xlatb2;
vec4 u_xlat3;
bool u_xlatb3;
vec4 u_xlat4;
vec4 u_xlat5;
bvec2 u_xlatb5;
vec3 u_xlat6;
bvec2 u_xlatb7;
float u_xlat9;
bvec2 u_xlatb9;
float u_xlat10;
bool u_xlatb10;
float u_xlat11;
bool u_xlatb11;
vec2 u_xlat12;
bool u_xlatb12;
vec3 u_xlat13;
float u_xlat18;
bool u_xlatb18;
vec2 u_xlat19;
bvec2 u_xlatb19;
bool u_xlatb21;
float u_xlat25;
float u_xlat26;
bool u_xlatb26;
float u_xlat27;
bool u_xlatb27;
float u_xlat28;
void main()
{
    u_xlat0 = texture(inputImg, acScreenNorm.xy);
    u_xlatb1 = 0.00100000005<_sharpen;
    if(u_xlatb1){
        u_xlat1.xy = vec2(1.0, 1.0) / _resolution.xy;
        u_xlat2.xy = (-u_xlat1.yx);
        u_xlat2.z = 0.0;
        u_xlat2 = u_xlat2.zxyz + acScreenNorm.xyxy;
        u_xlat3.xyz = texture(inputImg, u_xlat2.xy).xyz;
        u_xlat3.xyz = u_xlat0.xyz * vec3(5.0, 5.0, 5.0) + (-u_xlat3.xyz);
        u_xlat2.xyz = texture(inputImg, u_xlat2.zw).xyz;
        u_xlat2.xyz = (-u_xlat2.xyz) + u_xlat3.xyz;
        u_xlat1.z = 0.0;
        u_xlat1 = u_xlat1.xzzy + acScreenNorm.xyxy;
        u_xlat3.xyz = texture(inputImg, u_xlat1.xy).xyz;
        u_xlat2.xyz = u_xlat2.xyz + (-u_xlat3.xyz);
        u_xlat1.xyz = texture(inputImg, u_xlat1.zw).xyz;
        u_xlat1.xyz = (-u_xlat1.xyz) + u_xlat2.xyz;
        u_xlat1.xyz = (-u_xlat0.xyz) + u_xlat1.xyz;
        u_xlat1.xyz = vec3(vec3(_sharpen, _sharpen, _sharpen)) * u_xlat1.xyz + u_xlat0.xyz;
    } else {
        u_xlat1.xyz = u_xlat0.xyz;
    }
    u_xlat25 = _temperature * 1.66666675;
    u_xlat2.xy = vec2(vec2(_exposure, _exposure)) * vec2(0.971000016, 0.971000016) + vec2(0.00899999961, 1.00899994);
    u_xlatb18 = u_xlat2.x<0.0;
    u_xlat3.xyz = u_xlat1.xyz * u_xlat2.yyy;
    u_xlat4.xyz = u_xlat2.yyy * (-u_xlat1.xyz) + u_xlat1.xyz;
    u_xlat4.xyz = (-u_xlat4.xyz) * vec3(0.899999976, 0.899999976, 0.899999976) + vec3(1.0, 1.0, 1.0);
    u_xlat3.xyz = u_xlat3.xyz / u_xlat4.xyz;
    u_xlat3.xyz = min(u_xlat3.xyz, vec3(1.0, 1.0, 1.0));
    u_xlat4.xyz = (-u_xlat1.xyz) + vec3(1.0, 1.0, 1.0);
    u_xlat4.xyz = u_xlat2.xxx * u_xlat4.xyz + u_xlat1.xyz;
    u_xlat5.xyz = log2(abs(u_xlat1.xyz));
    u_xlat5.xyz = u_xlat5.xyz * vec3(1.42857146, 1.42857146, 1.42857146);
    u_xlat5.xyz = exp2(u_xlat5.xyz);
    u_xlat5.xyz = u_xlat5.xyz + vec3(-1.0, -1.0, -1.0);
    u_xlat2.xyw = u_xlat2.xxx * u_xlat5.xyz + vec3(1.0, 1.0, 1.0);
    u_xlat4.xyz = (-u_xlat4.xyz) + vec3(1.0, 1.0, 1.0);
    u_xlat2.xyw = u_xlat4.xyz / u_xlat2.xyw;
    u_xlat2.xyw = (-u_xlat2.xyw) + vec3(1.0, 1.0, 1.0);
    u_xlat2.xyw = max(u_xlat2.xyw, vec3(0.0, 0.0, 0.0));
    u_xlat2.xyz = (bool(u_xlatb18)) ? u_xlat3.xyz : u_xlat2.xyw;
    u_xlat26 = min(u_xlat1.y, u_xlat1.x);
    u_xlat26 = min(u_xlat1.z, u_xlat26);
    u_xlat3.x = max(u_xlat1.y, u_xlat1.x);
    u_xlat3.x = max(u_xlat1.z, u_xlat3.x);
    u_xlatb11 = u_xlat26<u_xlat3.x;
    if(u_xlatb11){
        u_xlat11 = min(u_xlat2.y, u_xlat2.x);
        u_xlat11 = min(u_xlat2.z, u_xlat11);
        u_xlat19.x = max(u_xlat2.y, u_xlat2.x);
        u_xlat19.x = max(u_xlat2.z, u_xlat19.x);
        u_xlat4.z = (-u_xlat11) + u_xlat19.x;
        u_xlatb11 = u_xlat1.x==u_xlat26;
        u_xlatb19.x = u_xlat1.z==u_xlat3.x;
        u_xlatb27 = u_xlatb19.x && u_xlatb11;
        if(u_xlatb27){
            u_xlat27 = u_xlat1.y + (-u_xlat26);
            u_xlat27 = u_xlat4.z * u_xlat27;
            u_xlat5.x = (-u_xlat26) + u_xlat3.x;
            u_xlat4.y = u_xlat27 / u_xlat5.x;
            u_xlat4.x = 0.0;
        } else {
            u_xlatb5.xy = equal(u_xlat1.yxyy, u_xlat3.xxxx).xy;
            u_xlatb11 = u_xlatb11 && u_xlatb5.x;
            u_xlat5.xzw = u_xlat1.zxy + (-vec3(u_xlat26));
            u_xlat5.xzw = u_xlat4.zzz * u_xlat5.xzw;
            u_xlat1.x = (-u_xlat26) + u_xlat3.x;
            u_xlatb9.xy = equal(u_xlat1.yzyy, vec4(u_xlat26)).xy;
            u_xlatb26 = u_xlatb19.x && u_xlatb9.x;
            u_xlatb9.x = u_xlatb5.y && u_xlatb9.x;
            u_xlatb9.y = u_xlatb5.y && u_xlatb9.y;
            u_xlat3.xzw = u_xlat5.zwx / u_xlat1.xxx;
            u_xlat4.y = 0.0;
            u_xlat4.xw = u_xlat3.zx;
            u_xlat5.xyz = (u_xlatb9.y) ? u_xlat4.zxy : u_xlat4.wzy;
            u_xlat3.xz = u_xlat4.yz;
            u_xlat1.xyz = (u_xlatb9.x) ? u_xlat3.zxw : u_xlat5.xyz;
            u_xlat1.xyz = (bool(u_xlatb26)) ? u_xlat4.wyz : u_xlat1.xyz;
            u_xlat4.xyz = (bool(u_xlatb11)) ? u_xlat3.xzw : u_xlat1.xyz;
        }
    } else {
        u_xlat4.x = float(0.0);
        u_xlat4.y = float(0.0);
        u_xlat4.z = float(0.0);
    }
    u_xlat1.x = dot(u_xlat2.xyz, vec3(0.298999995, 0.587000012, 0.114));
    u_xlat9 = dot(u_xlat4.xyz, vec3(0.298999995, 0.587000012, 0.114));
    u_xlat1.x = (-u_xlat9) + u_xlat1.x;
    u_xlat1.xyz = u_xlat1.xxx + u_xlat4.xyz;
    u_xlat2.xy = u_xlat1.xy * vec2(0.298999995, 0.587000012);
    u_xlat2.x = u_xlat2.y + u_xlat2.x;
    u_xlat2.x = u_xlat1.z * 0.114 + u_xlat2.x;
    u_xlat10 = min(u_xlat1.y, u_xlat1.x);
    u_xlat10 = min(u_xlat1.z, u_xlat10);
    u_xlat18 = max(u_xlat1.y, u_xlat1.x);
    u_xlat18 = max(u_xlat1.z, u_xlat18);
    u_xlatb26 = u_xlat10<0.0;
    u_xlat3.xyz = u_xlat1.xyz + (-u_xlat2.xxx);
    u_xlat3.xyz = u_xlat2.xxx * u_xlat3.xyz;
    u_xlat10 = (-u_xlat10) + u_xlat2.x;
    u_xlat3.xyz = u_xlat3.xyz / vec3(u_xlat10);
    u_xlat3.xyz = u_xlat2.xxx + u_xlat3.xyz;
    u_xlat1.xyz = (bool(u_xlatb26)) ? u_xlat3.xyz : u_xlat1.xyz;
    u_xlatb10 = 1.0<u_xlat18;
    u_xlat3.xyz = (-u_xlat2.xxx) + u_xlat1.xyz;
    u_xlat26 = (-u_xlat2.x) + 1.0;
    u_xlat3.xyz = vec3(u_xlat26) * u_xlat3.xyz;
    u_xlat18 = (-u_xlat2.x) + u_xlat18;
    u_xlat3.xyz = u_xlat3.xyz / vec3(u_xlat18);
    u_xlat2.xzw = u_xlat2.xxx + u_xlat3.xyz;
    u_xlat1.xyz = (bool(u_xlatb10)) ? u_xlat2.xzw : u_xlat1.xyz;
    u_xlat2.x = _gamma + 1.0;
    u_xlat2.x = (-u_xlat2.x) * 0.5 + 1.0;
    u_xlat10 = u_xlat2.x + u_xlat2.x;
    u_xlatb18 = u_xlat2.x>=0.5;
    u_xlat2.x = u_xlat2.x * 2.0 + -1.0;
    u_xlat26 = (-u_xlat2.x) + 1.0;
    u_xlat2.x = u_xlat2.x * 0.933200002;
    u_xlat2.x = u_xlat26 * 0.5 + u_xlat2.x;
    u_xlat2.x = log2(u_xlat2.x);
    u_xlat2.x = u_xlat2.x * 0.693147182;
    u_xlat2.x = -0.693147182 / u_xlat2.x;
    u_xlat2.x = (u_xlatb18) ? u_xlat2.x : u_xlat10;
    u_xlat2.x = max(u_xlat2.x, 0.00100000005);
    u_xlat2.x = min(u_xlat2.x, 10.0);
    u_xlat1.xyz = log2(abs(u_xlat1.xyz));
    u_xlat1.xyz = u_xlat1.xyz * u_xlat2.xxx;
    u_xlat1.xyz = exp2(u_xlat1.xyz);
    u_xlatb2.x = _contrast<0.0;
    u_xlat10 = _contrast * 0.5;
    u_xlat2.x = (u_xlatb2.x) ? u_xlat10 : _contrast;
    u_xlat3.x = dot(vec3(0.377225906, 0.469278336, 0.159005448), u_xlat1.xyz);
    u_xlat3.y = dot(vec3(-0.0909328535, 1.02429903, 0.0768049061), u_xlat1.xyz);
    u_xlat3.z = dot(vec3(-0.0341310538, 0.14288865, 0.866726279), u_xlat1.xyz);
    u_xlat1.x = u_xlat0.w * u_xlat2.x;
    u_xlat2.xyz = u_xlat3.xyz + vec3(-0.5, -0.5, -0.5);
    u_xlat1.xyz = u_xlat1.xxx * u_xlat2.xyz + vec3(0.5, 0.5, 0.5);
    u_xlatb2.xyz = lessThan(u_xlat3.xyzx, vec4(0.5, 0.5, 0.5, 0.0)).xyz;
    u_xlat26 = dot(u_xlat1.xx, u_xlat3.xx);
    u_xlat4.xyz = (-u_xlat3.xyz) + vec3(1.0, 1.0, 1.0);
    u_xlat4.xyz = u_xlat4.xyz + u_xlat4.xyz;
    u_xlat5.xyz = (-u_xlat1.xyz) + vec3(1.0, 1.0, 1.0);
    u_xlat4.xyz = (-u_xlat4.xyz) * u_xlat5.xyz + vec3(1.0, 1.0, 1.0);
    u_xlat5.x = (u_xlatb2.x) ? u_xlat26 : u_xlat4.x;
    u_xlat1.x = dot(u_xlat1.yy, u_xlat3.yy);
    u_xlat5.y = (u_xlatb2.y) ? u_xlat1.x : u_xlat4.y;
    u_xlat1.x = dot(u_xlat1.zz, u_xlat3.zz);
    u_xlat5.z = (u_xlatb2.z) ? u_xlat1.x : u_xlat4.z;
    u_xlat1.x = dot(vec3(2.36973262, -1.03786719, -0.342769116), u_xlat5.xyz);
    u_xlat1.y = dot(vec3(0.205922827, 0.89830929, -0.11738126), u_xlat5.xyz);
    u_xlat1.z = dot(vec3(0.0593699813, -0.188965991, 1.15962029), u_xlat5.xyz);
    u_xlatb2.xyz = lessThan(vec4(0.00100000005, 0.00100000005, 0.00100000005, 0.0), abs(vec4(_highlights, _shadows, _whites, _highlights))).xyz;
    u_xlatb2.x = u_xlatb2.y || u_xlatb2.x;
    if(u_xlatb2.x){
        u_xlat2.x = dot(u_xlat0.xyz, vec3(0.298999995, 0.587000012, 0.114));
        u_xlat2.x = (-u_xlat2.x) + 1.0;
        u_xlat10 = (-_highlights) + _shadows;
        u_xlat2.x = u_xlat2.x * u_xlat10 + _highlights;
        u_xlat2.x = u_xlat0.w * u_xlat2.x;
        u_xlatb10 = u_xlat2.x<0.0;
        u_xlat26 = u_xlat2.x + u_xlat2.x;
        u_xlat2.x = (u_xlatb10) ? u_xlat26 : u_xlat2.x;
        u_xlat3.xyz = (-u_xlat1.xyz) + vec3(1.0, 1.0, 1.0);
        u_xlat3.xyz = u_xlat2.xxx * u_xlat3.xyz + u_xlat1.xyz;
        u_xlat4.xyz = log2(abs(u_xlat1.xyz));
        u_xlat4.xyz = u_xlat4.xyz * vec3(1.42857146, 1.42857146, 1.42857146);
        u_xlat4.xyz = exp2(u_xlat4.xyz);
        u_xlat4.xyz = u_xlat4.xyz + vec3(-1.0, -1.0, -1.0);
        u_xlat2.xyw = u_xlat2.xxx * u_xlat4.xyz + vec3(1.0, 1.0, 1.0);
        u_xlat3.xyz = (-u_xlat3.xyz) + vec3(1.0, 1.0, 1.0);
        u_xlat2.xyw = u_xlat3.xyz / u_xlat2.xyw;
        u_xlat2.xyw = (-u_xlat2.xyw) + vec3(1.0, 1.0, 1.0);
        u_xlat2.xyw = max(u_xlat2.xyw, vec3(0.0, 0.0, 0.0));
        u_xlat3.x = min(u_xlat1.y, u_xlat1.x);
        u_xlat3.x = min(u_xlat1.z, u_xlat3.x);
        u_xlat11 = max(u_xlat1.y, u_xlat1.x);
        u_xlat3.y = max(u_xlat1.z, u_xlat11);
        u_xlatb19.x = u_xlat3.x<u_xlat3.y;
        if(u_xlatb19.x){
            u_xlat19.x = min(u_xlat2.y, u_xlat2.x);
            u_xlat19.x = min(u_xlat2.w, u_xlat19.x);
            u_xlat27 = max(u_xlat2.y, u_xlat2.x);
            u_xlat27 = max(u_xlat2.w, u_xlat27);
            u_xlat4.z = (-u_xlat19.x) + u_xlat27;
            u_xlatb19.xy = equal(u_xlat1.xzxz, u_xlat3.xyxy).xy;
            u_xlatb5.x = u_xlatb19.y && u_xlatb19.x;
            if(u_xlatb5.x){
                u_xlat5.x = u_xlat1.y + (-u_xlat3.x);
                u_xlat5.x = u_xlat4.z * u_xlat5.x;
                u_xlat13.x = (-u_xlat3.x) + u_xlat3.y;
                u_xlat4.y = u_xlat5.x / u_xlat13.x;
                u_xlat4.x = 0.0;
            } else {
                u_xlatb5.xy = equal(u_xlat1.yxyy, u_xlat3.yyyy).xy;
                u_xlatb19.x = u_xlatb19.x && u_xlatb5.x;
                u_xlat5.xzw = u_xlat1.zxy + (-u_xlat3.xxx);
                u_xlat5.xzw = u_xlat4.zzz * u_xlat5.xzw;
                u_xlat11 = (-u_xlat3.x) + u_xlat3.y;
                u_xlat6.z = u_xlat5.x / u_xlat11;
                u_xlatb7.xy = equal(u_xlat1.yzyy, u_xlat3.xxxx).xy;
                u_xlatb3 = u_xlatb19.y && u_xlatb7.x;
                u_xlatb5.x = u_xlatb5.y && u_xlatb7.x;
                u_xlatb5.y = u_xlatb5.y && u_xlatb7.y;
                u_xlat4.xy = u_xlat5.zw / vec2(u_xlat11);
                u_xlat4.w = 0.0;
                u_xlat13.xyz = (u_xlatb5.y) ? u_xlat4.zyw : u_xlat4.xzw;
                u_xlat6.xy = u_xlat4.wz;
                u_xlat5.xyz = (u_xlatb5.x) ? u_xlat6.yxz : u_xlat13.xyz;
                u_xlat3.xyw = (bool(u_xlatb3)) ? u_xlat4.xwz : u_xlat5.xyz;
                u_xlat4.xyz = (u_xlatb19.x) ? u_xlat6.xyz : u_xlat3.xyw;
            }
        } else {
            u_xlat4.x = float(0.0);
            u_xlat4.y = float(0.0);
            u_xlat4.z = float(0.0);
        }
        u_xlat2.x = dot(u_xlat2.xyw, vec3(0.298999995, 0.587000012, 0.114));
        u_xlat10 = dot(u_xlat4.xyz, vec3(0.298999995, 0.587000012, 0.114));
        u_xlat2.x = (-u_xlat10) + u_xlat2.x;
        u_xlat2.xyw = u_xlat2.xxx + u_xlat4.xyz;
        u_xlat3.xy = u_xlat2.xy * vec2(0.298999995, 0.587000012);
        u_xlat3.x = u_xlat3.y + u_xlat3.x;
        u_xlat3.x = u_xlat2.w * 0.114 + u_xlat3.x;
        u_xlat11 = min(u_xlat2.y, u_xlat2.x);
        u_xlat11 = min(u_xlat2.w, u_xlat11);
        u_xlat19.x = max(u_xlat2.y, u_xlat2.x);
        u_xlat19.x = max(u_xlat2.w, u_xlat19.x);
        u_xlatb27 = u_xlat11<0.0;
        u_xlat4.xyz = u_xlat2.xyw + (-u_xlat3.xxx);
        u_xlat4.xyz = u_xlat3.xxx * u_xlat4.xyz;
        u_xlat11 = (-u_xlat11) + u_xlat3.x;
        u_xlat4.xyz = u_xlat4.xyz / vec3(u_xlat11);
        u_xlat4.xyz = u_xlat3.xxx + u_xlat4.xyz;
        u_xlat2.xyw = (bool(u_xlatb27)) ? u_xlat4.xyz : u_xlat2.xyw;
        u_xlatb11 = 1.0<u_xlat19.x;
        u_xlat4.xyz = (-u_xlat3.xxx) + u_xlat2.xyw;
        u_xlat27 = (-u_xlat3.x) + 1.0;
        u_xlat4.xyz = vec3(u_xlat27) * u_xlat4.xyz;
        u_xlat19.x = (-u_xlat3.x) + u_xlat19.x;
        u_xlat4.xyz = u_xlat4.xyz / u_xlat19.xxx;
        u_xlat3.xzw = u_xlat3.xxx + u_xlat4.xyz;
        u_xlat1.xyz = (bool(u_xlatb11)) ? u_xlat3.xzw : u_xlat2.xyw;
        u_xlat2.xyw = u_xlat1.xyz;
    } else {
        u_xlat2.xyw = u_xlat1.xyz;
    }
    u_xlatb3 = 0.00100000005<abs(_blacks);
    u_xlatb18 = u_xlatb2.z || u_xlatb3;
    if(u_xlatb18){
        u_xlat18 = max(u_xlat1.z, u_xlat1.y);
        u_xlat18 = max(u_xlat1.x, u_xlat18);
        u_xlat3.x = min(u_xlat1.z, u_xlat1.y);
        u_xlat3.x = min(u_xlat1.x, u_xlat3.x);
        u_xlat18 = u_xlat18 + u_xlat3.x;
        u_xlat3.x = u_xlat18 * 0.5;
        u_xlat3.y = u_xlat3.x * u_xlat3.x;
        u_xlat19.xy = u_xlat3.xy * u_xlat3.yy;
        u_xlat4.xyz = u_xlat3.yyy * vec3(0.666424334, 2.81294537, -3.41849589);
        u_xlat4.xyz = vec3(u_xlat18) * vec3(0.00266838935, -0.0940516368, 0.418836355) + u_xlat4.xyz;
        u_xlat4.xyz = u_xlat19.xxx * vec3(3.02376127, -14.9509687, 8.07805443) + u_xlat4.xyz;
        u_xlat4.xyz = u_xlat19.yyy * vec3(-6.99441338, 33.4941635, -12.0993872) + u_xlat4.xyz;
        u_xlat28 = u_xlat3.y * u_xlat19.x;
        u_xlat4.xyz = vec3(u_xlat28) * vec3(3.29398704, -34.3302498, 9.52031612) + u_xlat4.xyz;
        u_xlat5.x = (-u_xlat18) * 0.5 + 1.0;
        u_xlat4.x = min(u_xlat4.x, u_xlat5.x);
        u_xlat13.x = u_xlat19.x * u_xlat19.x;
        u_xlat12.xy = u_xlat13.xx * vec2(13.1430817, -2.91934061) + u_xlat4.yz;
        u_xlat12.x = max((-u_xlat3.x), u_xlat12.x);
        u_xlatb21 = _whites>=0.0;
        u_xlat4.x = u_xlat4.x * _whites + u_xlat3.x;
        u_xlat6.xyz = u_xlat1.xyz * u_xlat4.xxx;
        u_xlat6.xyz = u_xlat6.xyz / u_xlat3.xxx;
        u_xlat4.x = (-u_xlat12.x) * _whites + u_xlat3.x;
        u_xlat1.xyz = u_xlat1.xyz * u_xlat4.xxx;
        u_xlat1.xyz = u_xlat1.xyz / u_xlat3.xxx;
        u_xlat1.xyz = (bool(u_xlatb21)) ? u_xlat6.xyz : u_xlat1.xyz;
        u_xlat1.xyz = clamp(u_xlat1.xyz, 0.0, 1.0);
        u_xlat4.x = min(u_xlat5.x, u_xlat12.y);
        u_xlatb12 = 0.460000008>=u_xlat18;
        u_xlat18 = u_xlat18 * -4.88368559 + 0.508865297;
        u_xlat18 = u_xlat3.y * 49.1070557 + u_xlat18;
        u_xlat18 = u_xlat19.x * -121.215088 + u_xlat18;
        u_xlat18 = u_xlat19.y * 160.620529 + u_xlat18;
        u_xlat18 = u_xlat28 * -108.566086 + u_xlat18;
        u_xlat18 = u_xlat13.x * 29.3158226 + u_xlat18;
        u_xlat18 = (u_xlatb12) ? (-u_xlat3.x) : u_xlat18;
        u_xlat18 = max((-u_xlat3.x), u_xlat18);
        u_xlatb11 = _blacks>=0.0;
        u_xlat19.x = u_xlat4.x * _blacks + u_xlat3.x;
        u_xlat4.xyz = u_xlat1.xyz * u_xlat19.xxx;
        u_xlat4.xyz = u_xlat4.xyz / u_xlat3.xxx;
        u_xlat18 = (-u_xlat18) * _blacks + u_xlat3.x;
        u_xlat1.xyz = u_xlat1.xyz * vec3(u_xlat18);
        u_xlat1.xyz = u_xlat1.xyz / u_xlat3.xxx;
        u_xlat2.xyw = (bool(u_xlatb11)) ? u_xlat4.xyz : u_xlat1.xyz;
        u_xlat2.xyw = clamp(u_xlat2.xyw, 0.0, 1.0);
    }
    u_xlat1.x = dot(u_xlat2.xyw, vec3(0.298999995, 0.587000012, 0.114));
    u_xlat1.xyz = (-u_xlat2.xyw) + u_xlat1.xxx;
    u_xlat1.xyz = (-vec3(vec3(_saturation, _saturation, _saturation))) * u_xlat1.xyz + u_xlat2.xyw;
    u_xlatb2.x = _temperature<0.0;
    u_xlat2.x = (u_xlatb2.x) ? 0.100000001 : 0.0500000007;
    u_xlat25 = (-u_xlat25) * u_xlat2.x + 0.312709987;
    u_xlat2.x = u_xlat25 * u_xlat25;
    u_xlat2.x = u_xlat2.x * 3.0;
    u_xlat2.x = u_xlat25 * 2.86999989 + (-u_xlat2.x);
    u_xlat2.x = u_xlat2.x + -0.275095075;
    u_xlat2.x = _tint * 0.0833333358 + u_xlat2.x;
    u_xlat10 = u_xlat25 / u_xlat2.x;
    u_xlat25 = (-u_xlat25) + 1.0;
    u_xlat25 = (-u_xlat2.x) + u_xlat25;
    u_xlat25 = u_xlat25 / u_xlat2.x;
    u_xlat2.xyz = vec3(u_xlat10) * vec3(0.732800007, -0.703599989, 0.00300000003) + vec3(0.4296, 1.69749999, 0.0136000002);
    u_xlat2.x = (-u_xlat25) * 0.162400007 + u_xlat2.x;
    u_xlat2.yz = vec2(u_xlat25) * vec2(0.00609999988, 0.983399987) + u_xlat2.yz;
    u_xlat3.xyz = vec3(0.949236989, 1.03541994, 1.08728004) / u_xlat2.xyz;
    u_xlat2.x = dot(vec3(0.390404999, 0.549941003, 0.00892631989), u_xlat1.xyz);
    u_xlat2.y = dot(vec3(0.070841603, 0.963172019, 0.00135775004), u_xlat1.xyz);
    u_xlat2.z = dot(vec3(0.0231081992, 0.128021002, 0.936245024), u_xlat1.xyz);
    u_xlat2.xyz = u_xlat3.xyz * u_xlat2.xyz;
    u_xlat3.x = dot(vec3(2.85846996, -1.62879002, -0.0248910002), u_xlat2.xyz);
    u_xlat3.y = dot(vec3(-0.210181996, 1.15820003, 0.000324280991), u_xlat2.xyz);
    u_xlat3.z = dot(vec3(-0.0418119989, -0.118169002, 1.06867003), u_xlat2.xyz);
    u_xlat2.xyz = (-u_xlat1.xyz) + u_xlat3.xyz;
    u_xlat1.xyz = u_xlat0.www * u_xlat2.xyz + u_xlat1.xyz;
    if(int(_use_inner_mask) != 0) {
        u_xlatb2.xy = equal(ivec4(int(_show_inner_mask), int(_b_clip_mask), int(_show_inner_mask), int(_show_inner_mask)), ivec4(1, 1, 0, 0)).xy;
        u_xlat1.w = u_xlat0.w;
        u_xlat3 = (u_xlatb2.x) ? vec4(1.0, 0.0, 1.0, 1.0) : u_xlat1;
        u_xlat4 = texture(Mask, acScreenNorm.xy);
        u_xlat5 = (-u_xlat4) + vec4(1.0, 1.0, 1.0, 1.0);
        u_xlat5 = u_xlat0 * u_xlat5;
        u_xlat3 = u_xlat3 * u_xlat4 + u_xlat5;
        u_xlat0.x = u_xlat4.x * u_xlat3.w;
        fragColor.w = (u_xlatb2.y) ? u_xlat0.x : u_xlat3.w;
        fragColor.xyz = u_xlat3.xyz;
    } else {
        fragColor.xyz = u_xlat1.xyz;
        fragColor.w = u_xlat0.w;
    }
    return;
}
    ]]></shader>
</effect>`;
let BCC_LIST;
const bccList = () => BCC_LIST || (BCC_LIST = bcRead(BCC_CODE));
// Adaptação para rodar no app: o BCC_CODE fica intacto; aqui só muda o que a referência fornece por fora.
const BCC_PARTS = () => {
  const src = BCC_CODE.split('<![CDATA[')[1].split(']]>')[0]
    .replace(/#define _resolution acTamanhoDaTela/, '')
    .replace(/\b_(use_inner_mask|b_clip_mask|show_inner_mask|temperature|tint|exposure|gamma|contrast|highlights|shadows|whites|blacks|saturation|sharpen)\b/g, '$1');
  const [head, body] = src.split(/void\s+main\s*\(\s*\)/);
  return { head, body: body.slice(body.indexOf('{') + 1, body.lastIndexOf('}')) };
};
const BCC_UNI = 'uniform float use_inner_mask, b_clip_mask, show_inner_mask, temperature, tint, exposure, gamma, contrast, highlights, shadows, whites, blacks, saturation, sharpen;\n';
// web e prévia no celular (WebGL). A textura "Mask" do XML é a própria imagem (src="content").
const BCC_GLSL = (() => {
  const { head, body } = BCC_PARTS();
  return '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n' +
    'varying vec2 v;uniform sampler2D img;uniform vec2 texel;\n' + BCC_UNI + head +
    'void main(){' + body
      .replace(/return;/g, '')
      .replace(/texture\((inputImg|Mask),/g, 'texture2D(img,')
      .replace(/_resolution\.xy/g, '(vec2(1.0) / texel)')
      .replace(/acScreenNorm/g, 'v')
      .replace(/fragColor/g, 'gl_FragColor') +
    // como na referência: o recorte aparece sobre preto, sem mostrar a camada de baixo
    'if(use_inner_mask>0.5&&b_clip_mask>0.5){gl_FragColor.rgb=clamp(gl_FragColor.rgb,0.0,1.0)*gl_FragColor.a;gl_FragColor.a=texture2D(img,v).a;}}';
})();
// Android/iOS (Skia): mesmo texto, com os tipos e a leitura da imagem do SkSL
const BCC_SKSL = (() => {
  const { head, body } = BCC_PARTS();
  const sk = t => t.replace(/\bvec([234])\b/g, 'float$1').replace(/\bbvec([234])\b/g, 'bool$1').replace(/\bivec([234])\b/g, 'int$1');
  return 'uniform shader img; uniform float2 origin, size;\n' + BCC_UNI +
    'float4 acTex(float2 uv) { float4 c = img.eval(origin + clamp(uv, 0.0, 1.0) * size); if (c.a > 0.0) c.rgb /= c.a; return c; }\n' +
    'half4 main(float2 xy) { float2 acScreenNorm = (xy - origin) / size; if (acScreenNorm.x < 0.0 || acScreenNorm.y < 0.0 || acScreenNorm.x > 1.0 || acScreenNorm.y > 1.0) return half4(0.0);\n' +
    'float4 fragColor;\n' + sk(head + body
      .replace(/return;/g, '')
      .replace(/texture\((inputImg|Mask),\s*/g, 'acTex(')
      .replace(/_resolution\.xy/g, 'size')) +
    'float outA = (use_inner_mask > 0.5 && b_clip_mask > 0.5) ? acTex(acScreenNorm).a : fragColor.a;\n' +
    'return half4(clamp(fragColor.rgb, 0.0, 1.0) * fragColor.a, outA); }';
})();
let bccCfgCache = {};
AsyncStorage.getItem('dzx_fxui_bcc').then(raw => { if (raw) bccCfgCache = JSON.parse(raw); }).catch(() => {});
const useBccCfg = () => {
  const [cfg, setCfg] = useState(bccCfgCache);
  useEffect(() => { AsyncStorage.getItem('dzx_fxui_bcc').then(raw => { if (raw) { bccCfgCache = JSON.parse(raw); setCfg(bccCfgCache); } }).catch(() => {}); }, []);
  const save = next => { bccCfgCache = next; setCfg(next); AsyncStorage.setItem('dzx_fxui_bcc', JSON.stringify(next)).catch(() => {}); };
  return [cfg, save];
};
const bccUniforms = e => bccList().reduce((o, base) => {
  const c = ((e.cfg && e.cfg.custom) || []).find(x => x.id === base.id);
  return { ...o, [base.id.slice(1)]: (e.params || {})[base.id] ?? (c ? c.def : base.def) };
}, {});
// capa: antes e depois, com a mesma conta do shader nos valores do <preview> do XML
// (temperatura 0,5 · contraste 0,4 · saturação 0,5; os outros ficam neutros)
const bccHex = hex => {
  const P = Object.fromEntries((BCC_CODE.match(/<set [^>]*>/g) || []).map(t => [t.match(/param="_(\w+)"/)[1], Number(t.match(/value="([^"]+)"/)[1])]));
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const lum = c => dot(c, [0.299, 0.587, 0.114]);
  const mul = (m, c) => m.map(row => dot(row, c));
  const src = [0, 1, 2].map(i => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255);
  // exposição neutra (a referência aplica 0,009 mesmo em zero), mantendo o matiz
  const k = 0.009;
  const lit = src.map(v => Math.max(0, 1 - (1 - (v + k * (1 - v))) / (k * (Math.pow(v, 1.42857146) - 1) + 1)));
  const lo = Math.min(...src), hi = Math.max(...src), range = Math.max(...lit) - Math.min(...lit);
  let c = src.map(v => (hi > lo ? (v - lo) * range / (hi - lo) : 0));
  const d = lum(lit) - lum(c);
  c = c.map(v => v + d);
  const L = lum(c), n = Math.min(...c), x = Math.max(...c);
  if (n < 0) c = c.map(v => L + (v - L) * L / (L - n));
  if (x > 1) c = c.map(v => L + (v - L) * (1 - L) / (x - L));
  // contraste (luz suave)
  const a = mul([[0.377225906, 0.469278336, 0.159005448], [-0.0909328535, 1.02429903, 0.0768049061], [-0.0341310538, 0.14288865, 0.866726279]], c.map(Math.abs));
  const m = a.map(v => { const b = P.contrast * (v - 0.5) + 0.5; return v < 0.5 ? 2 * v * b : 1 - 2 * (1 - v) * (1 - b); });
  c = mul([[2.36973262, -1.03786719, -0.342769116], [0.205922827, 0.89830929, -0.11738126], [0.0593699813, -0.188965991, 1.15962029]], m);
  const gray = lum(c);
  c = c.map(v => v + P.saturation * (v - gray));
  // temperatura
  const X = 0.312709987 - P.temperature * 1.66666675 * 0.05;
  const Y = 2.86999989 * X - 3 * X * X - 0.275095075;
  const u = X / Y, z = (1 - X - Y) / Y;
  const gain = [0.949236989 / (0.4296 + 0.732800007 * u - 0.162400007 * z), 1.03541994 / (1.69749999 - 0.703599989 * u + 0.00609999988 * z), 1.08728004 / (0.0136 + 0.003 * u + 0.983399987 * z)];
  const lms = mul([[0.390404999, 0.549941003, 0.00892631989], [0.070841603, 0.963172019, 0.00135775004], [0.0231081992, 0.128021002, 0.936245024]], c).map((v, i) => v * gain[i]);
  c = mul([[2.85846996, -1.62879002, -0.024891], [-0.210181996, 1.15820003, 0.000324280991], [-0.041811999, -0.118169002, 1.06867003]], lms);
  return '#' + c.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
};
const BccThumb = ({ size }) => {
  const sky = ['#6E94C4', '#D9B896'];
  const bars = ['#B8524F', '#5C9460', '#4F7FB5', '#C9B85A'];
  return coverSvg(size, 'bcc', [sky, sky.map(bccHex)], ['#CDA48C', bccHex('#CDA48C')],
    [...bars, ...bars.map(bccHex)], [['#202020', '#808080'], ['#808080', '#DCDCDC'].map(bccHex)], null);
};

// ===== Brilho e contraste (Alight Motion brightcont) =====
const BB_NAME = 'Brilho e contraste';
const BB_DESC = 'Ajusta o brilho ou o contraste de uma camada. Funciona melhor com vídeos ou fotografias.';
const BB_DESC_EN = 'Adjusts the brightness or contrast of a layer. This is best used with video or photographic images.';
// código original, sem alterações
const BB_CODE = String.raw`<?xml version='1.0' encoding='UTF-8' ?>
<effect id="com.alightcreative.effects.brightcont" name="@am:string/effect_brightnessContrast_name" desc="@am:string/effect_brightnessContrast_desc" category="color" tags="color,colorGrading, raster" thumb="thumb/contrast.jpg" deprecated="true">

    <!--<strings>-->
        <!--<locale lang="en">-->
            <!--<string name="name">Brightness / Contrast</string>-->
            <!--<string name="desc">Adjusts the brightness or contrast of a layer. This is best used with video or photographic images.</string>-->
            <!--<string name="brightness">Brightness</string>-->
            <!--<string name="contrast">Contrast</string>-->
            <!--<string name="saturation">Saturation</string>-->
            <!--<string name="hue">Hue Shift</string>-->
            <!--<string name="vibrance">Vibrance</string>-->
        <!--</locale>-->
    <!--</strings>-->

    <params>
        <texture id="inputImg" srcType="content" />
        <!--<slider id="brightness" default="0.0" min="-1.0" max="1.0" label="@string/brightness" ticks="0.0" snap="0.0" step="0.01" />-->
        <!--<slider id="contrast" default="0.0" min="-1.0" max="3.0" label="@string/contrast" ticks="-1.0,0.0,1.0,3.0" snap="0.0,1.0" step="0.01" />-->
        <spinner id="brightness" default="0.0" min="-1.0" max="1.0" label="@am:string/effect_param_brightness" ticks="0.0" snap="0.0" step="0.01" type="relative-percent" />
        <spinner id="contrast" default="0.0" min="-1.0" max="3.0" label="@am:string/effect_param_contrast" ticks="-1.0,0.0,1.0,3.0" snap="0.0,1.0" step="0.01" type="relative-percent" />
    </params>

    <shader type="fragment"><![CDATA[

        void main() {
            //float hue = 0.0;
            highp mat3 rgb2yuv = mat3(
                 0.299,     0.587,    0.114,
                -0.14713,  -0.28886,  0.436,
                 0.615,    -0.51499, -0.10001
            );
            highp mat3 yuv2rgb = mat3(
                1.0,  0.0,      1.13983,
                1.0, -0.39465, -0.58060,
                1.0,  2.03211,  0.0
            );
            //float rad = hue * 0.0174533;
            //highp mat3 huemat = mat3(
            //    1.0,  0.0,       0.0,
            //    0.0,  cos(rad),  sin(rad),
            //    0.0,  -sin(rad), cos(rad)
            //);
            vec4 texColor = texture2DCv(inputImg.texture,acScreenNorm);
            highp vec3 rgb = texColor.rgb;
            lowp float a = texColor.a;
            highp vec3 yuv = rgb * rgb2yuv;

            //-- Vibrance 1 --
            //float origSat = min(1.0,length(yuv.yz)*2.5); //
            //vec2 satUV = yuv.yz * vib;
            //yuv.yz = mix(satUV,yuv.yz,origSat);
            //--------------

            //-- Vibrance 2 --
            //float origSat = min(1.0,length(yuv.yz)*2.5); //
            //vec2 satUV = yuv.yz * pow(origSat+1.0,vib);
            //yuv.yz = mix(satUV,yuv.yz,origSat);
            //--------------

            //yuv.yz = yuv.yz * (saturation+1.0);
            //yuv = yuv * huemat;
            yuv.x = (yuv.x-0.5*a) * (contrast+1.0) + 0.5*a + brightness*a;
            rgb = yuv * yuv2rgb;
            //rgb = (rgb - 0.5) * (contrast+1.0) + 0.5 + brightness;
            gl_FragColor = vec4(rgb,a);
        }

    ]]></shader>

</effect>
`;
let BB_LIST;
const bbList = () => BB_LIST || (BB_LIST = bcRead(BB_CODE).map(c => ({ ...c, label: c.id === 'brightness' ? 'Brilho' : 'Contraste', percent: true })));
// adaptação para web e celular, separada do original
const BB_BODY = BB_CODE.split('<![CDATA[')[1].split(']]>')[0];
const BB_UNI = 'uniform float brightness, contrast;';
const BB_GLSL = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n#define texture2DCv texture2D\n#define acScreenNorm v\nvarying vec2 v;uniform sampler2D img;' + BB_UNI + BB_BODY.replace('inputImg.texture', 'img');
const BB_SKSL = 'uniform shader img; uniform float2 origin, size;' + BB_UNI + BB_BODY
  .replace('void main()', 'half4 main(float2 xy)')
  .replace('texture2DCv(inputImg.texture,acScreenNorm)', 'float4(img.eval(xy))')
  .replace(/\b(highp|lowp) /g, '').replace(/\bvec([234])\b/g, 'float$1').replace(/\bmat3\b/g, 'float3x3')
  .replace('gl_FragColor = float4(rgb,a);', 'return half4(float4(rgb,a));');
let bbCfgCache = {};
AsyncStorage.getItem('dzx_fxui_bb').then(raw => { if (raw) bbCfgCache = JSON.parse(raw); }).catch(() => {});
const useBbCfg = () => {
  const [cfg, setCfg] = useState(bbCfgCache);
  useEffect(() => { AsyncStorage.getItem('dzx_fxui_bb').then(raw => { if (raw) { bbCfgCache = JSON.parse(raw); setCfg(bbCfgCache); } }).catch(() => {}); }, []);
  const save = next => { bbCfgCache = next; setCfg(next); AsyncStorage.setItem('dzx_fxui_bb', JSON.stringify(next)).catch(() => {}); };
  return [cfg, save];
};
const bbUniforms = e => bbList().reduce((o, base) => {
  const c = ((e.cfg && e.cfg.custom) || []).find(x => x.id === base.id);
  return { ...o, [base.id]: (e.params || {})[base.id] ?? (c ? c.def : base.def) };
}, {});
// capa: antes e depois com a mesma conta do shader (brilho 10%, contraste 40%)
const bbHex = hex => {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const d = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] - 0.5) * 0.4 + 0.1;
  return '#' + c.map(v => Math.round(Math.max(0, Math.min(1, v + d)) * 255).toString(16).padStart(2, '0')).join('');
};
const BbThumb = ({ size }) => {
  const sky = ['#4A8FE0', '#F6C27C'];
  const bars = ['#B8524F', '#5C9460', '#4F7FB5', '#C9B85A'];
  const gray = ['#202020', '#D0D0D0'];
  return coverSvg(size, 'bb', [sky, sky.map(bbHex)], ['#C8967C', bbHex('#C8967C')],
    [...bars, ...bars.map(bbHex)], [gray, gray.map(bbHex)], null);
};

// ===== Brilho e contraste 2 (Alight Motion brightcont2) =====
const B2_NAME = 'Brilho e contraste 2';
const B2_DESC = 'Ajusta o brilho ou o contraste de uma camada. Funciona melhor com vídeos ou fotografias.';
const B2_DESC_EN = 'Adjusts the brightness or contrast of a layer. This is best used with video or photographic images.';
// código original, sem alterações
const B2_CODE = String.raw`<?xml version='1.0' encoding='UTF-8' ?>
<effect
    afxver="2"
    id="com.alightcreative.effects.brightcont2"
    name="@am:string/effect_brightnessContrast_name"
    desc="@am:string/effect_brightnessContrast_desc"
    category="color"
    tags="color,colorGrading,raster"
    thumb="thumb/contrast.jpg"
    affinity="media"
>

    <params>
        <texture id="inputImg" srcType="content" />
        <spinner id="brightness" default="0.0" min="-1.0" max="1.0" label="@am:string/effect_param_brightness" ticks="0.0" snap="0.0" step="0.01" type="relative-percent" />
        <spinner id="contrast" default="0.0" min="-1.0" max="3.0" label="@am:string/effect_param_contrast" ticks="-1.0,0.0,1.0,3.0" snap="0.0,1.0" step="0.01" type="relative-percent" />
    </params>

    <shader type="fragment"><![CDATA[

        void main() {
            mat3 rgb2yuv = mat3(
                 0.299,     0.587,    0.114,
                -0.14713,  -0.28886,  0.436,
                 0.615,    -0.51499, -0.10001
            );
            mat3 yuv2rgb = mat3(
                1.0,  0.0,      1.13983,
                1.0, -0.39465, -0.58060,
                1.0,  2.03211,  0.0
            );
            vec4 texColor = texture2DCv(inputImg.texture,acScreenNorm);
            vec3 rgb = texColor.rgb;
            float a = texColor.a;
            vec3 yuv = rgb * rgb2yuv;

            yuv.x = (yuv.x-0.5*a) * (contrast+1.0) + 0.5*a + brightness*a;
            rgb = yuv * yuv2rgb;
            // ENABLE THE FOLLOWING TWO LINES FOR EFFECT TESTING
            //float s = max(sin(acScreenNorm.x*200.),0.);
            //return vec4(rgb,a*s);
            gl_FragColor = vec4(rgb,a);
        }

    ]]></shader>

</effect>
`;
let B2_LIST;
const b2List = () => B2_LIST || (B2_LIST = bcRead(B2_CODE).map(c => ({ ...c, label: c.id === 'brightness' ? 'Brilho' : 'Contraste', percent: true })));
// adaptação para web e celular, separada do original
const B2_BODY = B2_CODE.split('<![CDATA[')[1].split(']]>')[0];
const B2_UNI = 'uniform float brightness, contrast;';
const B2_GLSL = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n#define texture2DCv texture2D\n#define acScreenNorm v\nvarying vec2 v;uniform sampler2D img;' + B2_UNI + B2_BODY.replace('inputImg.texture', 'img');
const B2_SKSL = 'uniform shader img; uniform float2 origin, size;' + B2_UNI + B2_BODY
  .replace('void main()', 'half4 main(float2 xy)')
  .replace('texture2DCv(inputImg.texture,acScreenNorm)', 'float4(img.eval(xy))')
  .replace(/\b(highp|lowp) /g, '').replace(/\bvec([234])\b/g, 'float$1').replace(/\bmat3\b/g, 'float3x3')
  .replace('gl_FragColor = float4(rgb,a);', 'return half4(float4(rgb,a));');
let b2CfgCache = {};
AsyncStorage.getItem('dzx_fxui_b2').then(raw => { if (raw) b2CfgCache = JSON.parse(raw); }).catch(() => {});
const useB2Cfg = () => {
  const [cfg, setCfg] = useState(b2CfgCache);
  useEffect(() => { AsyncStorage.getItem('dzx_fxui_b2').then(raw => { if (raw) { b2CfgCache = JSON.parse(raw); setCfg(b2CfgCache); } }).catch(() => {}); }, []);
  const save = next => { b2CfgCache = next; setCfg(next); AsyncStorage.setItem('dzx_fxui_b2', JSON.stringify(next)).catch(() => {}); };
  return [cfg, save];
};
const b2Uniforms = e => b2List().reduce((o, base) => {
  const c = ((e.cfg && e.cfg.custom) || []).find(x => x.id === base.id);
  return { ...o, [base.id]: (e.params || {})[base.id] ?? (c ? c.def : base.def) };
}, {});
// capa: antes e depois com a mesma conta do shader (brilho -5%, contraste 80%)
const b2Hex = hex => {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const d = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] - 0.5) * 0.8 - 0.05;
  return '#' + c.map(v => Math.round(Math.max(0, Math.min(1, v + d)) * 255).toString(16).padStart(2, '0')).join('');
};
const B2Thumb = ({ size }) => {
  const sky = ['#4A8FE0', '#F6C27C'];
  const bars = ['#B8524F', '#5C9460', '#4F7FB5', '#C9B85A'];
  const gray = ['#202020', '#D0D0D0'];
  return coverSvg(size, 'b2', [sky, sky.map(b2Hex)], ['#C8967C', b2Hex('#C8967C')],
    [...bars, ...bars.map(b2Hex)], [gray, gray.map(b2Hex)], null);
};

// ===== Brilho/contraste (AM) (nova.effect.am-brightness-contrast) =====
const B5_NAME = 'Brilho/contraste (AM)';
const B5_DESC = 'Ajusta o brilho e o contraste da camada (o Brightness / Contrast do Alight Motion).';
const B5_DESC_EN = "Adjusts the brightness and contrast of the layer (Alight Motion's Brightness / Contrast).";
// código do app de referência, sem alterações
const B5_CODE = String.raw`<?xml version="1.0" encoding="utf-8"?>
<!--
  ============================================================================
   BRILHO/CONTRASTE (AM) — o Brightness / Contrast do Alight Motion, conta por conta (0.556.0)
  ============================================================================

  Pedido do snow (15/10/2026): "faz o brilho/contraste 100% parecido com o do alight motion", da série "100%
  iguais ao AM". Mesmos parâmetros, mesmos ids, faixas, passos, marcas e padrões do
  ${"`"}com.alightcreative.effects.brightcont2${"`"} do AM 5.0.281 (um projeto do AM importado cai direto aqui). O
  ${"`"}com.alightcreative.effects.brightcont${"`"}, o antigo, escondido no AM (${"`"}deprecated${"`"}), tem os mesmos parâmetros e a
  mesma conta, só que em ${"`"}highp${"`"}: quando a importação de projeto do AM existir (${"`"}docs/ROADMAP-IMPORTAR-PROJETO-AM.md${"`"}),
  os dois vêm para cá. "(AM)" no nome porque o "Brilho e contraste" do Nova (${"`"}brightness-contrast.xml${"`"}) já existia.
  A conta foi LIDA do efeito do AM (${"`"}assets/effects/brightness-contrast-2.xml${"`"} do APK descompactado) e escrita de novo
  aqui; o arquivo do AM não entra no repositório. A conferência é ${"`"}python tools/ambrilho/comparar.py${"`"}: o efeito do
  AM rodado na GPU do PC ao lado deste.

  O QUE O EFEITO DO AM FAZ (e este repete, na mesma ordem):

  - A cor vai para Y'UV (BT.601, as matrizes do AM, que não são a inversa exata uma da outra) e só o Y muda:
    Y = (Y − 0,5 · alfa) · (Contraste + 1) + 0,5 · alfa + Brilho · alfa. O U e o V voltam como estavam.
  - Brilho de −100% a 100% (padrão 0): soma ao Y. Contraste de −100% a 300% (padrão 0): estica o Y em volta do
    meio; −100% deixa tudo cinza médio (o Y vira 0,5 · alfa + Brilho · alfa).
  - Tudo na cor PRÉ-MULTIPLICADA (p = cor × alfa), como o AM: o "meio" do contraste é 0,5 × alfa e o brilho
    entra × alfa — na borda suave a conta acompanha o alfa. O resultado é cortado em 0 e 1 (o buffer de 8 bits do
    AM) e só então volta para a cor reta do Nova. Com o Brilho alto, a borda de alfa parcial passa do alfa no AM (o
    pré-multiplicado cabe no buffer) e a cor reta do Nova corta em 1: por cima de branco dá igual; por cima de
    preto, a borda do AM sai mais clara. A mesma diferença do Colorizar e da Exposição/gama.
  - A camada do AM chega pré-multiplicada EM 8 BITS: arredondada aqui do mesmo jeito (o premul do Android), com o
    k/255 exato da textura (${"`"}oitoBits${"`"}, do Equilíbrio de cor). A conta é linear: fica fora do ${"`"}SO_NO_COMECO${"`"} da
    cor junta, como o Deslocar matiz.
  - A precisão: o ${"`"}<shader>${"`"} do AM não pede ${"`"}precision${"`"}, e aí o AM compila com ${"`"}precision mediump float${"`"} (${"`"}ssl/BI${"`"}):
    no celular, meia precisão. As variáveis daqui levam o mesmo ${"`"}mediump${"`"}, uma por uma (um ${"`"}precision${"`"} global
    vazaria para os efeitos da cor junta). A GPU do PC ignora a precisão; o celular, não.
  - Os valores em % saem como o AM escreve (${"`"}relative-percent${"`"} com passo 0,01 → "50%"); as marcas (${"`"}ticks${"`"}) são as
    do AM; o ${"`"}snap${"`"} o ${"`"}<spinner>${"`"} do AM não lê (${"`"}readSpinnerParam${"`"}), então aqui também não há.
  - Não mede pixel nem distância: a prévia pode rodar em qualquer resolução.
-->
<effect
    id="nova.effect.am-brightness-contrast"
    name="Brilho/contraste (AM)"
    name-en="Brightness / Contrast (AM)"
    desc="Ajusta o brilho e o contraste da camada (o Brightness / Contrast do Alight Motion)."
    desc-en="Adjusts the brightness and contrast of the layer (Alight Motion's Brightness / Contrast)."
    category="color"
    tags="brilho,contraste,brilho/contraste,clarear,escurecer,luminosidade,brightness,contrast,alight motion">

    <params>
        <texture id="inputImg" src="content" />

        <spinner id="brightness" label="Brilho" default="0.0" min="-1.0" max="1.0" step="0.01" ticks="0.0"
            type="relative-percent" />
        <spinner id="contrast" label="Contraste" default="0.0" min="-1.0" max="3.0" step="0.01"
            ticks="-1.0,0.0,1.0,3.0" type="relative-percent" />
    </params>

    <!-- Na vitrine, com os padrões (0) a camada sai como entrou: a amostra mostra o contraste puxado. -->
    <preview>
        <set param="contrast" value="0.6" />
    </preview>

    <shader><![CDATA[
// k ÷ 255 com o arredondamento certo: o float EXATO que a textura de 8 bits devolve ao AM (ver ${"`"}am-color-balance.xml${"`"}).
float oitoBits(float k) {
    uint n = uint(k);
    if (n == 0u) return 0.0;
    if (n == 255u) return 1.0;
    int j = 0;                                                    // o bit mais alto de n
    for (int i = 1; i < 8; i++) if (n >= (1u << uint(i))) j = i;
    int e = 31 - j;
    uint q = ((n << uint(e)) + 127u) / 255u;                      // entre 2^23 e 2^24
    return uintBitsToFloat((uint(150 - e) << 23) + (q - 0x800000u));
}

void main() {
    vec4 camada = texture(inputImg, acScreenNorm);
    float alfa = camada.a;
    // A camada do AM chega pré-multiplicada EM 8 BITS: arredondada aqui do mesmo jeito (o premul do Android). No
    // opaco a cor já é o float da textura, bit a bit.
    vec3 p = camada.rgb;
    if (alfa < 1.0) {
        vec3 k = floor(camada.rgb * alfa * 255.0 + 0.5);
        p = vec3(oitoBits(k.r), oitoBits(k.g), oitoBits(k.b));
    }

    // A conta do AM, na mesma forma (vetor × matriz, as matrizes dele) e na mesma precisão (${"`"}mediump${"`"}, o padrão do
    // AM para shader sem ${"`"}precision${"`"}).
    mediump mat3 rgbParaYuv = mat3(
         0.299,     0.587,    0.114,
        -0.14713,  -0.28886,  0.436,
         0.615,    -0.51499, -0.10001
    );
    mediump mat3 yuvParaRgb = mat3(
        1.0,  0.0,      1.13983,
        1.0, -0.39465, -0.58060,
        1.0,  2.03211,  0.0
    );
    mediump vec3 rgb = p;
    mediump float a = alfa;
    mediump float brilho = brightness;
    mediump float contraste = contrast;
    mediump vec3 yuv = rgb * rgbParaYuv;
    yuv.x = (yuv.x - 0.5 * a) * (contraste + 1.0) + 0.5 * a + brilho * a;
    rgb = yuv * yuvParaRgb;

    vec3 saida = clamp(rgb, 0.0, 1.0);                           // o buffer de 8 bits do AM corta em 0 e 1
    fragColor = alfa > 0.0 ? vec4(min(saida / alfa, vec3(1.0)), alfa) : vec4(0.0);
}
    ]]></shader>
</effect>
`;
let B5_LIST;
const b5List = () => B5_LIST || (B5_LIST = bcRead(B5_CODE).map(c => ({ ...c, percent: true })));
// adaptação para web e celular, separada do original: o oitoBits usa inteiros de 32 bits, que o WebGL 1 e o SkSL
// não têm; k / 255.0 dá o mesmo valor
const B5_BODY = B5_CODE.split('<![CDATA[')[1].split(']]>')[0]
  .replace(/float oitoBits[\s\S]*?\n}\n/, 'float oitoBits(float k) { return k / 255.0; }\n');
const B5_UNI = 'uniform float brightness, contrast;';
const B5_GLSL = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\nvarying vec2 v;uniform sampler2D img;' + B5_UNI +
  B5_BODY.replace('texture(inputImg, acScreenNorm)', 'texture2D(img,v)').replace('fragColor =', 'gl_FragColor =');
// no celular a imagem chega pré-multiplicada: volta para a cor reta antes da conta e multiplica de novo na saída
const B5_SKSL = 'uniform shader img; uniform float2 origin, size;' + B5_UNI + B5_BODY
  .replace('void main() {', 'half4 main(float2 xy) {')
  .replace('vec4 camada = texture(inputImg, acScreenNorm);', 'vec4 camada = float4(img.eval(xy)); if (camada.a > 0.0) camada.rgb /= camada.a;')
  .replace(/fragColor = ([^;]+);/, 'vec4 fim = $1; return half4(float4(fim.rgb * fim.a, fim.a));')
  .replace(/\bmediump /g, '').replace(/\bvec([34])\b/g, 'float$1').replace(/\bmat3\b/g, 'float3x3');
let b5CfgCache = {};
AsyncStorage.getItem('dzx_fxui_b5').then(raw => { if (raw) b5CfgCache = JSON.parse(raw); }).catch(() => {});
const useB5Cfg = () => {
  const [cfg, setCfg] = useState(b5CfgCache);
  useEffect(() => { AsyncStorage.getItem('dzx_fxui_b5').then(raw => { if (raw) { b5CfgCache = JSON.parse(raw); setCfg(b5CfgCache); } }).catch(() => {}); }, []);
  const save = next => { b5CfgCache = next; setCfg(next); AsyncStorage.setItem('dzx_fxui_b5', JSON.stringify(next)).catch(() => {}); };
  return [cfg, save];
};
const b5Uniforms = e => b5List().reduce((o, base) => {
  const c = ((e.cfg && e.cfg.custom) || []).find(x => x.id === base.id);
  return { ...o, [base.id]: (e.params || {})[base.id] ?? (c ? c.def : base.def) };
}, {});
// capa: antes e depois com a conta do shader e o valor de <preview> (contraste 60%)
const b5Hex = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const y = (0.299 * r + 0.587 * g + 0.114 * b - 0.5) * 1.6 + 0.5;
  const u = -0.14713 * r - 0.28886 * g + 0.436 * b;
  const w = 0.615 * r - 0.51499 * g - 0.10001 * b;
  return '#' + [y + 1.13983 * w, y - 0.39465 * u - 0.5806 * w, y + 2.03211 * u]
    .map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
};
// selo do Alight Motion: um ícone por cima da capa, fora da arte
const AmBadge = () => (
  <View pointerEvents="none" style={{ position: 'absolute', left: '4%', top: '4%', paddingHorizontal: 4, paddingVertical: 1, borderRadius: 4, backgroundColor: '#1D1B2E' }}>
    <RNText allowFontScaling={false} style={{ color: '#2EE6A0', fontSize: 9, fontWeight: 'bold' }}>AM</RNText>
  </View>
);
const B5Thumb = ({ size }) => {
  const sky = ['#4A8FE0', '#F6C27C'];
  const bars = ['#B8524F', '#5C9460', '#4F7FB5', '#C9B85A'];
  const gray = ['#202020', '#D0D0D0'];
  return (
    <View style={{ width: size, aspectRatio: 1 }}>
      {coverSvg('100%', 'b5', [sky, sky.map(b5Hex)], ['#C8967C', b5Hex('#C8967C')],
        [...bars, ...bars.map(b5Hex)], [gray, gray.map(b5Hex)], null)}
      <AmBadge />
    </View>
  );
};

// ===== Brilho e contraste 3 (nova.effect.brightcontrast) =====
const B3_NAME = 'Brilho e contraste 3';
const B3_DESC = 'Ajusta o brilho e o contraste da camada.';
const B3_DESC_EN = 'The two basic corrections, in one pass.';
// código do app de referência, sem alterações
const B3_CODE = String.raw`<?xml version="1.0" encoding="utf-8"?>
<!--
  O efeito mais simples possível. Comece por aqui para entender o formato.

  Três partes:
    1. os atributos do <effect>  → como ele aparece no catálogo
    2. os <params>               → viram sliders na UI E uniforms no shader
    3. o <shader>                → o que roda para cada pixel

  Note que o shader usa ${"`"}brightness${"`"} e ${"`"}contrast${"`"} sem declarar nada. As
  declarações são geradas a partir dos <params> pelo ShaderPrelude.
-->
<effect
    id="nova.effect.brightcontrast"
    name="Brilho e contraste"
    name-en="Brightness and Contrast"
    desc="Ajusta o brilho e o contraste da camada."
    desc-en="The two basic corrections, in one pass."
    category="color"
    blend="true"
    tags="cor,básico,correção">

    <params>
        <!-- Toda cadeia começa lendo o que a camada desenhou. -->
        <texture id="inputImg" src="content" />

        <slider id="brightness" label="Brilho"
                default="0.0" min="-1.0" max="1.0" step="0.01"
                snap="0.0" ticks="-1.0,0.0,1.0" type="relative-percent" />

        <slider id="contrast" label="Contraste"
                default="0.0" min="-1.0" max="3.0" step="0.01"
                snap="0.0" ticks="-1.0,0.0,1.0,3.0" type="relative-percent" />
    </params>

    <!--
      Só para a MINIATURA do catálogo.

      O padrão deste efeito é neutro de propósito: aplicá-lo não pode mudar a
      imagem antes de a pessoa mexer em alguma coisa. Mas uma miniatura neutra
      sai idêntica à imagem de amostra e diz "este efeito não faz nada".
    -->
    <preview>
        <set param="contrast" value="0.9" />
        <set param="brightness" value="0.08" />
    </preview>
    <!-- Presets oficiais (redesign da biblioteca, 19/11/2026): cada um diz o que faz (desc) e quando usar (uso). -->
    <presets>
        <preset id="highContrast" name="Alto contraste" name-en="High Contrast"
                desc="Pretos mais fundos e claros mais fortes." desc-en="Deeper blacks and stronger whites."
                uso="Ação, anime e cenas que precisam de impacto." uso-en="Action, anime and shots that need impact.">
            <value param="brightness" value="0" />
            <value param="contrast" value="0.45" />
        </preset>
        <preset id="moodyContrast" name="Contraste sombrio" name-en="Moody Contrast"
                desc="Imagem mais escura com contraste firme." desc-en="Darker image with firm contrast."
                uso="Dark MMV e climas pesados." uso-en="Dark MMV and heavy moods.">
            <value param="brightness" value="-0.12" />
            <value param="contrast" value="0.3" />
        </preset>
        <preset id="softFade" name="Desbotado suave" name-en="Soft Fade"
                desc="Contraste baixo e leve clareada, como foto antiga." desc-en="Low contrast and slight lift, like an old photo."
                uso="Romance, memórias e clima nostálgico." uso-en="Romance, memories and nostalgic moods.">
            <value param="brightness" value="0.05" />
            <value param="contrast" value="-0.2" />
        </preset>
    </presets>

    <shader><![CDATA[

void main() {
    vec4 color = texture(inputImg, acScreenNorm);

    // Contraste é uma escala em torno do cinza médio (0.5). Escalar em torno do
    // zero clarearia a imagem em vez de aumentar contraste — erro clássico.
    vec3 rgb = (color.rgb - 0.5) * (contrast + 1.0) + 0.5;

    // O brilho como no After Effects/Photoshop (sem o "Use Legacy"): o preto fica preto e o branco fica branco, só
    // os tons do meio sobem ou descem (uma curva de gama). Era ${"`"}rgb += brightness${"`"}, que somava o mesmo a todo pixel:
    // com 21% o preto virava cinza e a imagem ficava "esbranquiçada", como um véu (relato de 02/12/2026).
    // +100% leva o meio-tom 0,5 a ~0,8; -100%, a ~0,12.
    rgb = pow(clamp(rgb, 0.0, 1.0), vec3(exp2(-brightness * 1.6)));

    // O clamp evita que valores estourados virem NaN mais adiante na cadeia.
    fragColor = vec4(clamp(rgb, 0.0, 1.0), color.a);
}

    ]]></shader>
</effect>
`;
let B3_LIST;
const b3List = () => B3_LIST || (B3_LIST = [...bcRead(B3_CODE.split('<preview>')[0] + '</effect>').map(c => ({ ...c, percent: true })),
  ...bcRead('<params><slider id="layerMix" label="Mistura com a camada" default="1.0" min="0.0" max="1.0" step="0.01" snap="1.0" /></params>').map(c => ({ ...c, section: 'Mesclagem' }))]);
const B3_PRESETS = [
  { name: 'Alto contraste', desc: 'Pretos mais fundos e claros mais fortes.', uso: 'Ação, anime e cenas que precisam de impacto.', v: { brightness: 0, contrast: 0.45 } },
  { name: 'Contraste sombrio', desc: 'Imagem mais escura com contraste firme.', uso: 'Dark MMV e climas pesados.', v: { brightness: -0.12, contrast: 0.3 } },
  { name: 'Desbotado suave', desc: 'Contraste baixo e leve clareada, como foto antiga.', uso: 'Romance, memórias e clima nostálgico.', v: { brightness: 0.05, contrast: -0.2 } },
];
let b3Pick = null; // preset escolhido na prévia
const B3Presets = ({ params, onPick, sample }) => {
  const on = B3_PRESETS.find(p => params && p.v.brightness === params.brightness && p.v.contrast === params.contrast);
  return (
    <View style={{ padding: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <Text style={{ color: C.white, fontSize: 13, fontWeight: 'bold' }}>Presets oficiais · 3</Text>
        <RNTouchableOpacity onPress={() => onPick(null)} style={{ paddingVertical: 7, paddingHorizontal: 14, borderRadius: 16, backgroundColor: '#2B2420' }}>
          <Text style={{ color: '#B5A99F', fontSize: 12 }}>Sem preset</Text>
        </RNTouchableOpacity>
      </View>
      {sample ? <Text style={{ color: '#B5A99F', fontSize: 11, marginBottom: 6 }}>Prévia ilustrativa: a amostra não muda com o preset.</Text> : null}
      {B3_PRESETS.map(p => (
        <RNTouchableOpacity key={p.name} onPress={() => onPick(p.v)} style={{ padding: 8, marginBottom: 6, borderRadius: 10, borderWidth: 1, borderColor: on === p ? '#27B3C6' : '#2B2420' }}>
          <Text style={{ color: C.white, fontWeight: 'bold', fontSize: 13 }}>{(on === p ? '✓ ' : '') + p.name}</Text>
          <Text style={{ color: '#B5A99F', fontSize: 12 }}>{p.desc}</Text>
          <Text style={{ color: '#C9A97F', fontSize: 11 }}>{'Quando usar: ' + p.uso}</Text>
        </RNTouchableOpacity>
      ))}
    </View>
  );
};
// presets no painel da camada: botões lado a lado, com a explicação do escolhido embaixo
const B3Chips = ({ params, onPick }) => {
  const on = B3_PRESETS.find(p => params && p.v.brightness === params.brightness && p.v.contrast === params.contrast);
  return (
    <View style={{ paddingHorizontal: 8, paddingTop: 8, paddingBottom: 6 }}>
      <Text style={{ color: '#8D8178', fontSize: 11, marginBottom: 6 }}>PRESETS</Text>
      <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false}>
        {B3_PRESETS.map(p => (
          <RNTouchableOpacity key={p.name} onPress={() => onPick(p.v)} style={{ paddingVertical: 8, paddingHorizontal: 14, marginRight: 6, borderRadius: 18, backgroundColor: on === p ? '#27B3C6' : '#2B2420' }}>
            <Text style={{ color: on === p ? '#0C0B0A' : C.white, fontSize: 12, fontWeight: on === p ? 'bold' : 'normal' }}>{(on === p ? '✓ ' : '') + p.name}</Text>
          </RNTouchableOpacity>
        ))}
      </ScrollView>
      {on ? <Text style={{ color: C.white, fontSize: 12, marginTop: 6 }}>{on.desc}</Text> : null}
      {on ? <Text style={{ color: '#B5A99F', fontSize: 11, marginTop: 2 }}>{'Quando usar: ' + on.uso}</Text> : null}
    </View>
  );
};
// adaptação para web e celular, separada do original (com a mesclagem do Balanço de cor)
const B3_BODY = B3_CODE.split('void main() {')[1].split('fragColor =')[0].replace(/\/\/.*$/gm, '') +
  'vec3 col=mix(color.rgb,blendIt(color.rgb,clamp(rgb,0.0,1.0)),clamp(layerMix,0.0,1.0));';
const B3_UNI = 'uniform float brightness, contrast, layerMix, blendMode;';
const B3_GLSL = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n#define exp2(x) pow(2.0,x)\nvarying vec2 v;uniform sampler2D img;' + B3_UNI + BC_FN +
  '\nvoid main(){' + B3_BODY.replace('texture(inputImg, acScreenNorm)', 'texture2D(img,v)') + 'gl_FragColor=vec4(col,color.a);}';
const B3_SKSL = 'uniform shader img; uniform float2 origin, size;' + B3_UNI + bcSk(BC_FN) +
  '\nhalf4 main(float2 xy){' + bcSk(B3_BODY.replace('texture(inputImg, acScreenNorm)', 'float4(img.eval(xy))')) + 'return half4(float4(col,color.a));}';
let b3CfgCache = {};
AsyncStorage.getItem('dzx_fxui_b3').then(raw => { if (raw) b3CfgCache = JSON.parse(raw); }).catch(() => {});
const useB3Cfg = () => {
  const [cfg, setCfg] = useState(b3CfgCache);
  useEffect(() => { AsyncStorage.getItem('dzx_fxui_b3').then(raw => { if (raw) { b3CfgCache = JSON.parse(raw); setCfg(b3CfgCache); } }).catch(() => {}); }, []);
  const save = next => { b3CfgCache = next; setCfg(next); AsyncStorage.setItem('dzx_fxui_b3', JSON.stringify(next)).catch(() => {}); };
  return [cfg, save];
};
const b3Uniforms = e => b3List().reduce((o, base) => {
  const c = ((e.cfg && e.cfg.custom) || []).find(x => x.id === base.id);
  return { ...o, [base.id]: (e.params || {})[base.id] ?? (c ? c.def : base.def) };
}, { blendMode: (e.params || {}).blendMode || 0 });
// capa: antes e depois com a conta do shader e os valores de <preview>
const b3Hex = hex => '#' + [1, 3, 5].map(i => {
  const v = Math.max(0, Math.min(1, (parseInt(hex.slice(i, i + 2), 16) / 255 - 0.5) * 1.9 + 0.5));
  return Math.round(Math.pow(v, Math.pow(2, -0.08 * 1.6)) * 255).toString(16).padStart(2, '0');
}).join('');
const B3Thumb = ({ size }) => {
  const sky = ['#7FB2E5', '#E8A766'];
  const bars = ['#4050C0', '#4F9A50', '#D08838', '#40C0E0'];
  const gray = ['#303030', '#D8D8D8'];
  return coverSvg(size, 'b3', [sky, sky.map(b3Hex)], ['#86A8DC', b3Hex('#86A8DC')],
    [...bars, ...bars.map(b3Hex)], [gray, gray.map(b3Hex)], null);
};

// ===== Brilho e contraste (estilo BCC) (nova.effect.bccbrightnesscontrast) =====
const B4_NAME = 'Brilho e contraste (estilo BCC)';
const B4_DESC = 'Brilho, contraste com centro ajustável e gamma, nas escalas de -100 a 100.';
const B4_DESC_EN = 'Brightness, contrast around an adjustable centre and gamma, on -100 to 100 scales.';
// código do app de referência, sem alterações
const B4_CODE = String.raw`<?xml version="1.0" encoding="utf-8"?>
<!--
  BRIGHTNESS-CONTRAST (estilo BCC) — implementação própria do Nova, escrita do zero.

  Inspirado no comportamento público do BCC Brightness-Contrast (Boris FX Continuum): brilho e
  contraste em -100..100, um Gamma e o centro do contraste ajustável (o cinza em torno do qual a
  imagem abre ou fecha). Não usa nada do plugin: é a ideia, não a conta.

  Nasce neutro (todos os controles no padrão não mudam um pixel), por isso tem <preview>.
  O conversor do .aep liga o ${"`"}BCC3Brightness-Contrast${"`"} a este efeito com os padrões.
-->
<effect
    id="nova.effect.bccbrightnesscontrast"
    name="Brilho e contraste (estilo BCC)"
    name-en="Brightness-Contrast (BCC style)"
    desc="Brilho, contraste com centro ajustável e gamma, nas escalas de -100 a 100."
    desc-en="Brightness, contrast around an adjustable centre and gamma, on -100 to 100 scales."
    category="color"
    blend="true"
    tags="bcc,boris,continuum,brilho,contraste,gamma,brightness,contrast,cor,correção">

    <params>
        <texture id="inputImg" src="content" />
        <slider id="bccBrightness" label="Brightness" default="0.0" min="-100.0" max="100.0" step="1.0" snap="0.0" />
        <slider id="bccContrast" label="Contrast" default="0.0" min="-100.0" max="100.0" step="1.0" snap="0.0" />
        <slider id="bccGamma" label="Gamma" default="1.0" min="0.1" max="5.0" step="0.01" snap="1.0" />
        <slider id="contrastCenter" label="Contrast Center" default="0.5" min="0.0" max="1.0" step="0.01" snap="0.5" />
    </params>

    <preview>
        <set param="bccContrast" value="35.0" />
        <set param="bccBrightness" value="8.0" />
    </preview>

    <shader><![CDATA[
void main() {
    vec4 c = texture(inputImg, acScreenNorm);
    vec3 rgb = c.rgb;

    // Contraste: escala em torno do centro escolhido. -100 achata tudo no centro; +100 dobra.
    float k = 1.0 + clamp(bccContrast, -100.0, 100.0) / 100.0;
    rgb = (rgb - contrastCenter) * k + contrastCenter;

    // Brilho: desloca por inteiro. ±100 = ±metade da escala.
    rgb += clamp(bccBrightness, -100.0, 100.0) / 200.0;

    // Gamma depois: 1 não muda nada; acima de 1 clareia os meios-tons.
    rgb = pow(clamp(rgb, 0.0, 1.0), vec3(1.0 / max(bccGamma, 0.1)));

    fragColor = vec4(clamp(rgb, 0.0, 1.0), c.a);
}
]]></shader>
</effect>
`;
let B4_LIST;
const b4List = () => B4_LIST || (B4_LIST = [...bcRead(B4_CODE),
  ...bcRead('<params><slider id="layerMix" label="Mistura com a camada" default="1.0" min="0.0" max="1.0" step="0.01" snap="1.0" /></params>').map(c => ({ ...c, section: 'Mesclagem' }))]);
// adaptação para web e celular, separada do original (com a mesclagem do Balanço de cor)
const B4_BODY = B4_CODE.split('void main() {')[1].split('fragColor =')[0].replace(/\/\/.*$/gm, '') +
  'vec3 col=mix(c.rgb,blendIt(c.rgb,clamp(rgb,0.0,1.0)),clamp(layerMix,0.0,1.0));';
const B4_UNI = 'uniform float bccBrightness, bccContrast, bccGamma, contrastCenter, layerMix, blendMode;';
const B4_GLSL = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\nvarying vec2 v;uniform sampler2D img;' + B4_UNI + BC_FN +
  '\nvoid main(){' + B4_BODY.replace('texture(inputImg, acScreenNorm)', 'texture2D(img,v)') + 'gl_FragColor=vec4(col,c.a);}';
const B4_SKSL = 'uniform shader img; uniform float2 origin, size;' + B4_UNI + bcSk(BC_FN) +
  '\nhalf4 main(float2 xy){' + bcSk(B4_BODY.replace('texture(inputImg, acScreenNorm)', 'float4(img.eval(xy))')) + 'return half4(float4(col,c.a));}';
let b4CfgCache = {};
AsyncStorage.getItem('dzx_fxui_b4').then(raw => { if (raw) b4CfgCache = JSON.parse(raw); }).catch(() => {});
const useB4Cfg = () => {
  const [cfg, setCfg] = useState(b4CfgCache);
  useEffect(() => { AsyncStorage.getItem('dzx_fxui_b4').then(raw => { if (raw) { b4CfgCache = JSON.parse(raw); setCfg(b4CfgCache); } }).catch(() => {}); }, []);
  const save = next => { b4CfgCache = next; setCfg(next); AsyncStorage.setItem('dzx_fxui_b4', JSON.stringify(next)).catch(() => {}); };
  return [cfg, save];
};
const b4Uniforms = e => b4List().reduce((o, base) => {
  const c = ((e.cfg && e.cfg.custom) || []).find(x => x.id === base.id);
  return { ...o, [base.id]: (e.params || {})[base.id] ?? (c ? c.def : base.def) };
}, { blendMode: (e.params || {}).blendMode || 0 });
// capa: antes e depois com a conta do shader e os valores de <preview>
const b4Hex = hex => '#' + [1, 3, 5].map(i => {
  const v = (parseInt(hex.slice(i, i + 2), 16) / 255 - 0.5) * 1.35 + 0.5 + 8 / 200;
  return Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0');
}).join('');
const B4Thumb = ({ size }) => {
  const sky = ['#7FB2E5', '#E8A766'];
  const bars = ['#4050C0', '#4F9A50', '#D08838', '#40C0E0'];
  const gray = ['#303030', '#D8D8D8'];
  return coverSvg(size, 'b4', [sky, sky.map(b4Hex)], ['#86A8DC', b4Hex('#86A8DC')],
    [...bars, ...bars.map(b4Hex)], [gray, gray.map(b4Hex)], ['Boris FX', '#FFFFFF', '#1E4E8C', 32]);
};

const VB_NAME = 'Brilho e contraste (VEGAS)';
const VB_DESC = 'O Brilho e contraste do VEGAS Pro, com a mesma conta. EXATO.';
const VB_DESC_EN = "VEGAS Pro's Brightness and Contrast, with the same math. EXACT.";
// código do app de referência, sem alterações
const VB_CODE = String.raw`<?xml version="1.0" encoding="utf-8"?>
<!--
  Brightness and Contrast (VEGAS Pro).
  EXATO: medido no próprio VEGAS 22 (tools/vegas/rodar_oraculo.py fotos, numa rampa de cinza, 05/12/2026):
    y = clamp((x + Brightness − Centro) · k + Centro)
    k = 1 / (1 − Contrast) com Contrast ≥ 0 (em 1 vira degrau no centro); k = 1 + Contrast com Contrast < 0
  O brilho soma antes do contraste e não há corte entre os dois (−0,25 de brilho com −0,5 de contraste leva o preto
  a 0,125, não a 0,25). Os três canais iguais; o alfa não muda.
-->
<effect
    id="nova.effect.vegasbrightnesscontrast"
    name="Brilho e contraste (VEGAS)"
    name-en="Brightness and Contrast (VEGAS)"
    desc="O Brilho e contraste do VEGAS Pro, com a mesma conta. EXATO."
    desc-en="VEGAS Pro's Brightness and Contrast, with the same math. EXACT."
    category="color"
    blend="true"
    tags="vegas,brilho,contraste,brightness,contrast,cor">
    <params>
        <texture id="inputImg" src="content" />
        <slider id="brightness" label="Brilho" default="0.0" min="-1.0" max="1.0" step="0.01" snap="0.0" />
        <slider id="contrast" label="Contraste" default="0.0" min="-1.0" max="1.0" step="0.01" snap="0.0" />
        <slider id="center" label="Centro" default="0.5" min="0.0" max="1.0" step="0.01" snap="0.5" />
    </params>
    <preview>
        <set param="contrast" value="0.4" />
        <set param="brightness" value="0.05" />
    </preview>
    <shader><![CDATA[
void main() {
    vec4 c = texture(inputImg, acScreenNorm);
    float k = contrast >= 0.0 ? 1.0 / max(1.0 - contrast, 1e-6) : 1.0 + contrast;
    vec3 rgb = (c.rgb + brightness - center) * k + center;
    fragColor = vec4(clamp(rgb, 0.0, 1.0), c.a);
}
    ]]></shader>
</effect>
`;
let VB_LIST;
const vbList = () => VB_LIST || (VB_LIST = [...bcRead(VB_CODE.split('<preview>')[0] + '</effect>'),
  ...bcRead('<params><slider id="layerMix" label="Mistura com a camada" default="1.0" min="0.0" max="1.0" step="0.01" snap="1.0" /></params>').map(c => ({ ...c, section: 'Mesclagem' }))]);
// adaptação para web e celular, separada do original (com a mesclagem do Balanço de cor)
// Matiz e Saturação como no app de referência: a conta é em HSV (conferido no vídeo). Os outros modos são os do Balanço de cor.
const VB_HSV = 'vec3 toHsv(vec3 c){float x=max(c.r,max(c.g,c.b)),d=x-min(c.r,min(c.g,c.b)),h=0.0;' +
  'if(d>0.00001){if(x==c.r)h=mod((c.g-c.b)/d,6.0);else if(x==c.g)h=(c.b-c.r)/d+2.0;else h=(c.r-c.g)/d+4.0;}return vec3(h/6.0,x>0.0?d/x:0.0,x);}' +
  'vec3 fromHsv(vec3 k){vec3 p=clamp(abs(mod(k.x*6.0+vec3(0.0,4.0,2.0),6.0)-3.0)-1.0,0.0,1.0);return k.z*mix(vec3(1.0),p,k.y);}' +
  'vec3 vbBlend(vec3 b,vec3 s){int m=int(blendMode+0.5);vec3 o=toHsv(b),n=toHsv(s);' +
  'if(m==22)return fromHsv(vec3(n.x,o.y,o.z));if(m==23)return fromHsv(vec3(o.x,n.y,o.z));return blendIt(b,s);}';
const VB_BODY = VB_CODE.split('void main() {')[1].split('fragColor =')[0] +
  'vec3 col=mix(c.rgb,vbBlend(c.rgb,clamp(rgb,0.0,1.0)),clamp(layerMix,0.0,1.0));';
const VB_UNI = 'uniform float brightness, contrast, center, layerMix, blendMode;';
const VB_GLSL = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n#define exp2(x) pow(2.0,x)\nvarying vec2 v;uniform sampler2D img;' + VB_UNI + BC_FN + VB_HSV +
  '\nvoid main(){' + VB_BODY.replace('texture(inputImg, acScreenNorm)', 'texture2D(img,v)') + 'gl_FragColor=vec4(col,c.a);}';
const VB_SKSL = 'uniform shader img; uniform float2 origin, size;' + VB_UNI + bcSk(BC_FN + VB_HSV) +
  '\nhalf4 main(float2 xy){' + bcSk(VB_BODY.replace('texture(inputImg, acScreenNorm)', 'float4(img.eval(xy))')) + 'return half4(float4(col,c.a));}';
let vbCfgCache = {};
AsyncStorage.getItem('dzx_fxui_vb').then(raw => { if (raw) vbCfgCache = JSON.parse(raw); }).catch(() => {});
const useVbCfg = () => {
  const [cfg, setCfg] = useState(vbCfgCache);
  useEffect(() => { AsyncStorage.getItem('dzx_fxui_vb').then(raw => { if (raw) { vbCfgCache = JSON.parse(raw); setCfg(vbCfgCache); } }).catch(() => {}); }, []);
  const save = next => { vbCfgCache = next; setCfg(next); AsyncStorage.setItem('dzx_fxui_vb', JSON.stringify(next)).catch(() => {}); };
  return [cfg, save];
};
const vbUniforms = e => vbList().reduce((o, base) => {
  const c = ((e.cfg && e.cfg.custom) || []).find(x => x.id === base.id);
  return { ...o, [base.id]: (e.params || {})[base.id] ?? (c ? c.def : base.def) };
}, { blendMode: (e.params || {}).blendMode || 0 });
// capa: antes e depois com a conta do código e os valores de <preview> (contraste 0,4 e brilho 0,05)
const vbHex = hex => '#' + [1, 3, 5].map(i => {
  const v = Math.max(0, Math.min(1, (parseInt(hex.slice(i, i + 2), 16) / 255 + 0.05 - 0.5) / 0.6 + 0.5));
  return Math.round(v * 255).toString(16).padStart(2, '0');
}).join('');
const VbThumb = ({ size }) => {
  const sky = ['#7FB2E5', '#E8A766'];
  const bars = ['#4050C0', '#4F9A50', '#D08838', '#40C0E0'];
  const gray = ['#303030', '#D8D8D8'];
  return coverSvg(size, 'vb', [sky, sky.map(vbHex)], ['#86A8DC', vbHex('#86A8DC')],
    [...bars, ...bars.map(vbHex)], [gray, gray.map(vbHex)], null);
};

// controles que aceitam keyframe, por efeito
const numCtl = (defs, ids) => ids.map(id => ({ id, def: defs[id], label: id }));
const kfControls = name => (name === CG_NAME ? CG_CONTROLS.filter(c => c.type === 'slider' || c.type === 'cor')
  : name === AD_NAME ? numCtl(AD_DEFAULTS, Object.keys(AD_DEFAULTS).filter(k => typeof AD_DEFAULTS[k] === 'number'))
  : name === CA_NAME ? numCtl(CA_DEFAULTS, Object.keys(CA_DEFAULTS))
  : name === G3_NAME ? G3_CONTROLS.filter(c => c.id !== 'amountGrad')
  : name === G4_NAME ? numCtl(G4_DEFAULTS, [...Object.keys(G4_DEFAULTS).filter(k => /^(c|p[xy])\d$/.test(k)), 'spread', 'alpha', 'brightness', 'alphaBlend'])
  : name === LN_NAME ? numCtl(LN_DEFAULTS, ['alpha'])
  : name === AR_NAME ? AR_CONTROLS : name === CZ_NAME ? CZ_CONTROLS.filter(c => c.type === 'slider' || c.type === 'cor') : name === DV_NAME ? DV_CONTROLS : name === BC_NAME ? BC_CONTROLS : name === BCC_NAME ? bccList() : name === VB_NAME ? vbList() : name === B4_NAME ? b4List() : name === B3_NAME ? b3List() : name === B5_NAME ? b5List() : name === B2_NAME ? b2List() : name === BB_NAME ? bbList() : name === BN_NAME ? BN_CONTROLS : []);

// controles do efeito + os criados pela pessoa
const kfList = e => {
  const own = ((e.cfg && e.cfg.custom) || []).filter(c => ['slider', 'cor', 'ponto', 'chave', 'lista'].includes(c.type));
  return [...own, ...kfControls(e.name).filter(b => !own.some(c => c.id === b.id))];
};

// ---- keyframes de efeito: layer.keyframes['fx:<id do efeito>:<controle>'] ----
const fxKfKey = (effectId, id) => `fx:${effectId}:${id}`;
// efeitos com os valores do instante t (contado do começo da camada)
const fxAt = (layer, t) => (layer.effects || []).map(e => {
  const moving = kfList(e).filter(c => hasKf(layer, fxKfKey(e.id, c.id)));
  if (!moving.length) return e;
  const params = { ...e.params };
  moving.forEach(c => { const x = getShapeValue(layer, fxKfKey(e.id, c.id), t, c.def); params[c.id] = c.type === 'chave' || c.type === 'lista' || e.name === AR_NAME || (e.name === BCC_NAME && /_mask$/.test(c.id)) ? Math.round(x) : x; });
  return { ...e, params };
});
// apagar, duplicar ou zerar um efeito leva os keyframes junto
const fxSyncKfs = (layer, effects) => {
  const kfs = {};
  Object.entries(layer.keyframes || {}).forEach(([k, list]) => { if (!k.startsWith('fx:')) kfs[k] = list; });
  effects.forEach(e => kfList(e).forEach(c => {
    const list = getKfList(layer, fxKfKey(e.kfFrom || e.id, c.id));
    if (list.length && !e.kfReset) kfs[fxKfKey(e.id, c.id)] = list;
  }));
  return { ...layer, effects: effects.map(({ kfFrom, kfReset, ...e }) => e), keyframes: kfs };
};

// junta os efeitos visíveis da camada; null = nenhum
const fxParams = (effects, time = 0) => {
  const find = n => (effects || []).find(e => e.name === n && !e.hidden);
  const ca = find(CA_NAME), ad = find(AD_NAME);
  if (!ca && !ad && !find(CG_NAME) && !find(LUT_NAME) && !find(AR_NAME) && !find(CZ_NAME) && !find(DV_NAME) && !find(BC_NAME) && !find(BCC_NAME) && !find(B3_NAME) && !find(B4_NAME) && !find(VB_NAME) && !find(B5_NAME) && !find(B2_NAME) && !find(BB_NAME) && !find(BN_NAME) && !find(G3_NAME)) return null;
  const own = ad && ad.cfg;
  const custom = own ? { __code: own.code || UX_DEFAULT, __custom: own.custom || [] } : null;
  const passes = [];
  (effects || []).filter(e => !e.hidden).forEach(e => {
    if (e.name === G3_NAME) passes.push({ g3: g3Uniforms(e) });
    else if (e.name === CG_NAME) passes.push({ cg: cgValues(e) });
    else if (e.name === AR_NAME) passes.push({ ar: arValues(e) });
    else if (e.name === CZ_NAME) passes.push({ cz: czUniforms(e) });
    else if (e.name === DV_NAME) passes.push({ dv: dvUniforms(e) });
    else if (e.name === BB_NAME) passes.push({ bb: bbUniforms(e) });
    else if (e.name === B5_NAME) passes.push({ b5: b5Uniforms(e) });
    else if (e.name === B2_NAME) passes.push({ b2: b2Uniforms(e) });
    else if (e.name === B3_NAME) passes.push({ b3: b3Uniforms(e) });
    else if (e.name === B4_NAME) passes.push({ b4: b4Uniforms(e) });
    else if (e.name === VB_NAME) passes.push({ vb: vbUniforms(e) });
    else if (e.name === BCC_NAME) passes.push({ bcc: bccUniforms(e) });
    else if (e.name === BC_NAME) passes.push({ bc: bcUniforms(e) });
    else if (e.name === BN_NAME) passes.push({ bn: bnUniforms(e) });
    else if (e.name === LUT_NAME) passes.push({ lut: (e.params || {}).lut || null });
    else if (e === ad) passes.push({ ad: { ...AD_DEFAULTS, ...ad.params, ...custom } });
    else if (e === ca) passes.push({ fx: { ...CA_DEFAULTS, ...ca.params, ...AD_DEFAULTS, ad: 0, __custom: [] } });
  });
  return { ...CA_DEFAULTS, ...(ca ? ca.params : { amount: 0 }), ...AD_DEFAULTS, ...(ad && ad.params), ad: ad ? 1 : 0, ...custom, __passes: passes, __time: time };
};
const passList = p => p.__passes || [{ fx: p }];
const passUniforms = p => passList(p).map(x => (x.vb ? x.vb : x.g3 ? x.g3 : x.bn ? x.bn : x.bb ? x.bb : x.b5 ? x.b5 : x.b2 ? x.b2 : x.b4 ? x.b4 : x.b3 ? x.b3 : x.bcc ? x.bcc : x.bc ? x.bc : x.dv ? x.dv : x.cz ? x.cz : x.ar ? x.ar : x.lut !== undefined ? lutUniforms(x.lut) : x.cg ? cgUniforms(x.cg, p.__time) : x.ad ? adUniforms(x.ad) : fxUniforms(x.fx)));
const passSources = p => passList(p).map(x => (x.vb ? VB_GLSL : x.g3 ? G3_GLSL : x.bn ? BN_GLSL : x.bb ? BB_GLSL : x.b5 ? B5_GLSL : x.b2 ? B2_GLSL : x.b4 ? B4_GLSL : x.b3 ? B3_GLSL : x.bcc ? BCC_GLSL : x.bc ? BC_GLSL : x.dv ? DV_GLSL : x.cz ? CZ_GLSL : x.ar ? AR_GLSL : x.lut !== undefined ? LUT_GLSL : x.cg ? CG_GLSL : x.ad ? adGlsl(x.ad.__code, x.ad.__custom) : fxGlsl(UX_DEFAULT, [])));

// mantém a prévia montada com o efeito desligado, para ligar/desligar sem recarregar
const fxKeep = (effects, time) => {
  const all = fxParams((effects || []).map(e => ({ ...e, hidden: false })));
  if (!all) return null;
  const now = fxParams(effects, time);
  return { on: !!now, params: { ...(now || all), __code: all.__code, __custom: all.__custom } };
};

const fxUniforms = q => {
  const p = { ...CA_DEFAULTS, ...AD_DEFAULTS, ...q };
  const k = kelvin(p.temp);
  return {
    center: [p.cx, p.cy], amount: p.amount, power: p.power,
    la: [p.expo, p.gamma, p.bright / 100, p.contrast / 100],
    lb: [p.high / 100, p.shadow / 100, p.offset, p.sat / 100],
    lc: [p.vib, (p.hue * Math.PI) / 180, p.alpha / 100, p.ad ? 1 : 0],
    ...uxValues(p),
    gain: k.map(v => 1 + 0.8 * (v - 1)),
    rgbg: [p.red, p.green, p.blue],
    chan: [p.mr, p.mg, p.mb, p.ma],
  };
};

// ---- AdjHidden+: roda o shader do XML do efeito ----
const AD_XML_SHADER = String.raw`
        const vec3 luminanceWeighting = vec3(0.2126, 0.7152, 0.0722);
        
        vec3 colorTemperatureToRGB(const in float temperature){
            mat3 m = (temperature <= 6500.0) ? mat3(vec3(0.0, -2902.1955373783176, -8257.7997278925690),
                                                  vec3(0.0, 1669.5803561666639, 2575.2827530017594),
                                                  vec3(1.0, 1.3302673723350029, 1.8993753891711275)) :
                                             mat3(vec3(1745.0425298314172, 1216.6168361476490, -8257.7997278925690),
                                                  vec3(-2666.3474220535695, -2173.1012343082230, 2575.2827530017594),
                                                  vec3(0.55995389139931482, 0.70381203140554553, 1.8993753891711275));
            return mix(clamp(vec3(m[0] / (vec3(clamp(temperature, 1000.0, 40000.0)) + m[1]) + m[2]), vec3(0.0), vec3(1.0)), vec3(1.0), smoothstep(1000.0, 0.0, temperature));
        }
        
        vec3 rotUV( vec3 yuv, float degrees ) {
            float rad = degrees * 0.0174533;
            mat3 rmat = mat3(
                1.0,  0.0,       0.0,
                0.0,  cos(rad),  sin(rad),
                0.0,  -sin(rad), cos(rad)
            );
            return yuv * rmat;
        }

        vec3 hsv2rgb(vec3 c)
        {
            vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
            vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
            return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
        }

        void main() {
        
        if( acPass == 0 ) {
            gl_FragColor = texture2DCv(inputImg.texture, acScreenNorm.st);
            }
        else if( acPass==1 ) {

            highp mat3 rgb2yuv = mat3(
                 0.299,     0.587,    0.114,
                -0.14713,  -0.28886,  0.436,
                 0.615,    -0.51499, -0.10001
            );
            highp mat3 yuv2rgb = mat3(
                1.0,  0.0,      1.13983,
                1.0, -0.39465, -0.58060,
                1.0,  2.03211,  0.0
            );
            float rad = hue * 0.0174533;
            highp mat3 huemat = mat3(
                1.0,  0.0,       0.0,
                0.0,  cos(rad),  sin(rad),
                0.0,  -sin(rad), cos(rad)
            );
            
            vec4 channel;
            vec4 texColor = texture2DCv(inputImg.texture,acScreenNorm);
            vec4 lift = mix(texture2DCv(comp.texture,acScreenNorm)*texColor.a,texColor,0.0);
            
            vec4 realTexture = mode? lift : texColor;
            
            float luminanceX = dot(realTexture.rgb, luminanceWeighting);
            vec2 s = step(vec2(0.,0.), acLayerNorm) - step(vec2(1.,1.), acLayerNorm);
            float maskFactor = s.x * s.y;
            vec4 outColor = vec4(0.0);

            if( realTexture.a > 0.0 )
                realTexture.rgb /= realTexture.a;

            if( red==0 ) {
                outColor.r = realTexture.r;
            } else if( red==1 ) {
                outColor.r = realTexture.g;
            } else if( red==2 ) {
                outColor.r = realTexture.b;
            } else if( red==3 ) {
                outColor.r = realTexture.a;
            } else if( red==4 ) {
                outColor.r = luminanceX;
            } else if( red==5 ) {
                outColor.r = 0.0;
            } else {
                outColor.r = 1.0;
            }

            if( green==0 ) {
                outColor.g = realTexture.r;
            } else if( green==1 ) {
                outColor.g = realTexture.g;
            } else if( green==2 ) {
                outColor.g = realTexture.b;
            } else if( green==3 ) {
                outColor.g = realTexture.a;
            } else if( green==4 ) {
                outColor.g = luminanceX;
            } else if( green==5 ) {
                outColor.g = 0.0;
            } else {
                outColor.g = 1.0;
            }

            if( blue==0 ) {
                outColor.b = realTexture.r;
            } else if( blue==1 ) {
                outColor.b = realTexture.g;
            } else if( blue==2 ) {
                outColor.b = realTexture.b;
            } else if( blue==3 ) {
                outColor.b = realTexture.a;
            } else if( blue==4 ) {
                outColor.b = luminanceX;
            } else if( blue==5 ) {
                outColor.b = 0.0;
            } else {
                outColor.b = 1.0;
            }

            if( alphay==0 ) {
                outColor.a = realTexture.r;
            } else if( alphay==1 ) {
                outColor.a = realTexture.g;
            } else if( alphay==2 ) {
                outColor.a = realTexture.b;
            } else if( alphay==3 ) {
                outColor.a = realTexture.a;
            } else if( alphay==4 ) {
                outColor.a = luminanceX;
            } else if( alphay==5 ) {
                outColor.a = 0.0;
            } else {
                outColor.a = 1.0;
            }

            outColor.rgb *= outColor.a;

            channel = outColor * maskFactor;

                    vec4 highshadow;
                    // vec4 source = texture2DCv(inputImg.texture,acScreenNorm);
                    float luminance = dot(channel.rgb, luminanceWeighting);
        
                    float clampedShadows = clamp(shadows,1.0,2.0);
                    float shadow = clamp((pow(luminance, 1.0/clampedShadows) + (-0.76)*pow(luminance, 2.0/clampedShadows)) - luminance, 0.0, 1.0);
                    float highlight = clamp((1.0 - (pow(1.0-luminance, 1.0/(2.0-highlights)) + (-0.8)*pow(1.0-luminance, 2.0/(2.0-highlights)))) - luminance, -1.0, 0.0);
                    lowp vec3 result = vec3(0.0, 0.0, 0.0) + ((luminance + shadow + highlight) - 0.0) * ((channel.rgb - vec3(0.0, 0.0, 0.0))/(luminance - 0.0));
        
                    float contrastedLuminance = ((luminance - 0.5) * 1.5) + 0.5;
                    float whiteInterp = contrastedLuminance*contrastedLuminance*contrastedLuminance;
                    float whiteTarget = clamp(highlights, 1.0, 2.0) - 1.0;
                    result = mix(result, vec3(1.0), whiteInterp*whiteTarget);
        
                    float invContrastedLuminance = 1.0 - contrastedLuminance;
                    float blackInterp = invContrastedLuminance*invContrastedLuminance*invContrastedLuminance;
                    float blackTarget = 1.0 - clamp(shadows, 0.0, 1.0);
                    result = mix(result, vec3(0.0), blackInterp*blackTarget);
        
                    highshadow = vec4(result.rgb, channel.a);

            
            vec4 exsat;
            // vec4 texColor = texture2DCv(inputImg.texture,acScreenNorm);
            
            vec4 afterHs = mix(channel,highshadow,1.0) * channel.a;
            afterHs.rgb = pow(afterHs.rgb,vec3(1.0/redGamma,1.0/greenGamma,1.0/blueGamma));
            
            highp vec3 rgb = afterHs.rgb;
            lowp float a = afterHs.a;
            highp vec3 yuv = rgb * rgb2yuv;
            // yuv.x = (yuv.x-0.5*a) * (contrast+1.0) + 0.5*a + brightness*a;

            float origSat = min(1.0,length(yuv.yz)*2.5); //
            vec2 satUV = yuv.yz * vib;
            
            yuv.yz = mix(satUV,yuv.yz,origSat);
            // yuv = yuv * huemat;
            yuv.yz = yuv.yz * (saturation+1.0);
            
            rgb = yuv * yuv2rgb;
            rgb = rgb + vec3(offset)*a;
            rgb = pow(rgb,vec3(1.0/gamma));
            rgb = rgb * pow(2.0,exposure);
            rgb = mix(rgb, rgb * colorTemperatureToRGB(temperature * 1000.0), 0.8);
            //////////////////////////
            
            exsat = vec4(rgb,a);
            
                vec4 bright;
                vec3 rgbx = exsat.rgb;
                float ax = exsat.a;
                vec3 yuvbc = rgbx * rgb2yuv;
    
                yuvbc.x = (yuvbc.x-0.5*ax) * (contrast+1.0) + 0.5*ax + brightness*ax;
                rgbx = yuvbc * yuv2rgb;
                bright = vec4(rgbx,a);
                
            vec4 huecolor;
    	    highp vec3 rgbxx = bright.rgb;
            lowp float axx = bright.a;
            highp vec3 yuvhue = rgbxx * rgb2yuv;

            yuvhue = yuvhue * huemat;
            rgbxx = yuvhue * yuv2rgb;

            huecolor = vec4(rgbxx,a);
                                    
            gl_FragColor = huecolor; }
            // gl_FragColor = mix(texColor, huecolor, alphax) * texColor.a; }
            // gl_FragColor = huecolor;
            
        }
`;
const AD_UNIFORMS = ['exposure', 'gamma', 'brightness', 'contrast', 'highlights', 'shadows', 'offset', 'saturation', 'vib', 'hue', 'temperature', 'redGamma', 'greenGamma', 'blueGamma', 'red', 'green', 'blue', 'alphay', 'alphax'];
// do código original só muda o que o WebGL exige: uma passagem, seletores como número e a saída
const adShader = () => AD_XML_SHADER
  .replace(/if\( acPass == 0 \) \{[\s\S]*?\}\s*else if\( acPass==1 \) \{/, '{')
  .replace(/\b(red|green|blue|alphay)==(\d)/g, '$1==$2.0')
  .replace(/(comp|inputImg)\.texture/g, 'img')
  // contas sem resultado (0 ÷ 0 e potência de número negativo) deixavam contornos pretos em alguns aparelhos
  .replace('/(luminance - 0.0)', '/max(luminance, 0.00001)')
  .replace('pow(1.0-luminance, 1.0/', 'pow(max(1.0-luminance, 0.0), 1.0/')
  .replace('pow(1.0-luminance, 2.0/', 'pow(max(1.0-luminance, 0.0), 2.0/')
  .replace('pow(afterHs.rgb,', 'pow(max(afterHs.rgb, 0.0),')
  .replace('pow(rgb,vec3(1.0/gamma))', 'pow(max(rgb, 0.0),vec3(1.0/gamma))');
// a "minha etapa" do usuário entra depois do efeito; alpha em 0 esconde a camada (como no script do XML)
const AD_END = 'vec4 acOut = clamp(meu(clamp(huecolor, 0.0, 1.0), acScreenNorm), 0.0, 1.0); if (alphax <= 0.0001) { acOut = vec4(0.0); }';
const adHead = list => list.map(c => `uniform ${UX_TYPES[c.type]} ${c.id};`).join('') + AD_UNIFORMS.map(n => `uniform float ${n};`).join('');
const adGlsl = (code = adCfgCache.code || UX_DEFAULT, list = adCfgCache.custom || []) =>
  '#define float2 vec2\n#define float3 vec3\n#define float4 vec4\n#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n' +
  '#define texture2DCv texture2D\n#define acScreenNorm v\n#define acLayerNorm v\nvarying vec2 v;uniform sampler2D img;const bool mode = false;' +
  adHead(list) + '\n' + code + '\n' +
  adShader().replace('gl_FragColor = huecolor;', () => AD_END + ' gl_FragColor = acOut;');
const adSksl = (code = adCfgCache.code || UX_DEFAULT, list = adCfgCache.custom || []) =>
  ('uniform shader img; uniform float2 origin, size; const bool mode = false;' + adHead(list) +
  'float4 acTex(float2 uv) { return float4(img.eval(origin + uv * size)); }\n' + code + '\n' +
  adShader().replace('gl_FragColor = huecolor;', () => AD_END + ' return half4(acOut);'))
    .replace(/texture2DCv\(img,\s*/g, 'acTex(')
    .replace(/void\s+main\s*\(\s*\)\s*\{/, 'half4 main(float2 xy) { float2 acScreenNorm = (xy - origin) / size; if (acScreenNorm.x < 0.0 || acScreenNorm.y < 0.0 || acScreenNorm.x > 1.0 || acScreenNorm.y > 1.0) return half4(0.0);')
    .replace(/acLayerNorm/g, 'acScreenNorm')
    .replace(/\bmat3\b/g, 'float3x3')
    .replace(/\bvec([234])\b/g, 'float$1');
// os valores do painel vão para os nomes usados no XML
const adUniforms = p => ({
  exposure: p.expo, gamma: p.gamma, brightness: p.bright / 100, contrast: p.contrast / 100,
  highlights: p.high / 100, shadows: p.shadow / 100, offset: p.offset, saturation: p.sat / 100,
  vib: p.vib, hue: p.hue, temperature: p.temp / 1000, redGamma: p.red, greenGamma: p.green, blueGamma: p.blue,
  red: p.mr, green: p.mg, blue: p.mb, alphay: p.ma, alphax: p.alpha / 100,
  ...uxValues(p),
});

// mesmo código no WebGL e no Skia; SAMPLE() é trocado em cada um
const FX_BODY = `
float pick(float i, float4 k) {
  if (i < 0.5) return k.r;
  if (i < 1.5) return k.g;
  if (i < 2.5) return k.b;
  if (i < 3.5) return k.a;
  if (i < 4.5) return dot(k.rgb, float3(0.299, 0.587, 0.114));
  return i < 5.5 ? 0.0 : 1.0;
}
float4 fx(float2 p) {
  float4 s = SAMPLE(p);
  float3 w = float3(0.2126, 0.7152, 0.0722);
  // 1) troca de canais
  float4 k = float4(pick(chan.x, s), pick(chan.y, s), pick(chan.z, s), pick(chan.w, s));
  // 2) sombras e realces
  float l = dot(k.rgb, w);
  float sh = max(lb.y, 1.0), hi = max(2.0 - lb.x, 0.001), inv = max(1.0 - l, 0.0);
  float up = clamp(pow(max(l, 0.0), 1.0 / sh) - 0.76 * pow(max(l, 0.0), 2.0 / sh) - l, 0.0, 1.0);
  float down = clamp(1.0 - (pow(inv, 1.0 / hi) - 0.8 * pow(inv, 2.0 / hi)) - l, -1.0, 0.0);
  float3 c = k.rgb * ((l + up + down) / max(l, 0.001));
  float m = (l - 0.5) * 1.5 + 0.5;
  c = mix(c, float3(1.0), m * m * m * clamp(lb.x - 1.0, 0.0, 1.0));
  c = mix(c, float3(0.0), (1.0 - m) * (1.0 - m) * (1.0 - m) * (1.0 - clamp(lb.y, 0.0, 1.0)));
  // 3) gama de cada canal (RED, GREEN, BLUE)
  c = pow(max(c, float3(0.0)), float3(1.0) / rgbg);
  // 4) vibração e saturação
  float y = dot(c, float3(0.299, 0.587, 0.114));
  float2 uv = float2(dot(c, float3(-0.14713, -0.28886, 0.436)), dot(c, float3(0.615, -0.51499, -0.10001)));
  uv = mix(uv * lc.x, uv, min(1.0, length(uv) * 2.5)) * (1.0 + lb.w);
  c = float3(y + 1.13983 * uv.y, y - 0.39465 * uv.x - 0.5806 * uv.y, y + 2.03211 * uv.x);
  // 5) deslocamento, gama, exposição e temperatura
  c = pow(max(c + lb.z, float3(0.0)), float3(1.0 / la.y)) * pow(2.0, la.x) * gain;
  // 6) contraste e brilho na luminância, depois o matiz
  y = (dot(c, float3(0.299, 0.587, 0.114)) - 0.5) * (1.0 + la.w) + 0.5 + la.z;
  uv = float2(dot(c, float3(-0.14713, -0.28886, 0.436)), dot(c, float3(0.615, -0.51499, -0.10001)));
  uv = float2(uv.x * cos(lc.y) + uv.y * sin(lc.y), uv.y * cos(lc.y) - uv.x * sin(lc.y));
  c = float3(y + 1.13983 * uv.y, y - 0.39465 * uv.x - 0.5806 * uv.y, y + 2.03211 * uv.x);
  float4 o = float4(clamp(c, 0.0, 1.0), k.a * lc.z);
  return lc.w > 0.5 ? clamp(meu(o, p), 0.0, 1.0) : o;
}`;
const FX_UNI = 'uniform float2 center; uniform float amount, power; uniform float4 la, lb, lc, chan; uniform float3 gain, rgbg;';
const UX_DEFAULT = `float4 meu(float4 cor, float2 uv) {
  return cor;
}`;
const UX_TYPES = { slider: 'float', chave: 'float', lista: 'float', cor: 'float3', ponto: 'float2' };
const uxRgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const uxValue = (c, p) => (p[c.id] == null ? c.def : p[c.id]);
const uxValues = p => (p.__custom || adCfgCache.custom || []).reduce((o, c) => ({ ...o, [c.id]: c.type === 'cor' ? uxRgb(uxValue(c, p)) : uxValue(c, p) }), {});
// corpo do shader: uniforms dos controles novos + função do usuário + o ajuste
const fxBody = (code, list) => list.map(c => `uniform ${UX_TYPES[c.type]} ${c.id};`).join('') + '\n' +
  FX_BODY.replace('float4 fx(float2 p) {', () => code + '\nfloat4 fx(float2 p) {');
const fxGlsl = (code = adCfgCache.code || UX_DEFAULT, list = adCfgCache.custom || []) =>
  '#define float2 vec2\n#define float3 vec3\n#define float4 vec4\n#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\nvarying vec2 v;uniform sampler2D img;\n' +
  FX_UNI + fxBody(code, list).replace('SAMPLE(p)', 'texture2D(img, p)') +
  'void main(){vec2 d=v-center;float r=length(d);vec2 o=r>0.0001?d/r*(1.25*amount*pow(r,power)):vec2(0.);' +
  'vec4 m=fx(v);gl_FragColor=vec4(fx(v+o).r,m.g,fx(v-o).b,m.a);}';
const fxApply = (g, pr, u) => Object.keys(u).forEach(n => {
  const x = u[n];
  g['uniform' + (x.length || 1) + 'f'](g.getUniformLocation(pr, n), ...[].concat(x));
});

const GL_CHAIN = `function (g, sources) {
  const VS = 'attribute vec2 a;uniform float flip;varying vec2 v;void main(){v=vec2(a.x+1.,1.-a.y*flip)/2.;gl_Position=vec4(a,0.,1.);}';
  let bad = '';
  const programs = sources.map(code => {
    const pr = g.createProgram();
    [[g.VERTEX_SHADER, VS], [g.FRAGMENT_SHADER, code]].forEach(pair => {
      const x = g.createShader(pair[0]); g.shaderSource(x, pair[1]); g.compileShader(x);
      if (!g.getShaderParameter(x, g.COMPILE_STATUS)) bad = 'Erro no código: ' + g.getShaderInfoLog(x);
      g.attachShader(pr, x);
    });
    g.bindAttribLocation(pr, 0, 'a'); g.linkProgram(pr);
    return pr;
  });
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW);
  g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
  const texture = () => {
    const t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t);
    [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T].forEach(k => g.texParameteri(g.TEXTURE_2D, k, g.CLAMP_TO_EDGE));
    g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR);
    return t;
  };
  g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
  const input = texture();
  const steps = sources.slice(1).map(() => ({ t: texture(), f: g.createFramebuffer() }));
  const luts = {};
  const useLut = (pr, lut) => {
    const key = lut ? lut.id : 'none';
    g.activeTexture(g.TEXTURE1);
    if (!luts[key]) {
      const n = lut ? lut.size : 1;
      const px = new Uint8Array(n * n * n * 4);
      if (lut) {
        const raw = atob(lut.data);
        for (let i = 0, o = 0; i < raw.length; i += 3, o += 4) { px[o] = raw.charCodeAt(i); px[o + 1] = raw.charCodeAt(i + 1); px[o + 2] = raw.charCodeAt(i + 2); px[o + 3] = 255; }
      }
      luts[key] = g.createTexture();
      g.bindTexture(g.TEXTURE_2D, luts[key]);
      [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T].forEach(k => g.texParameteri(g.TEXTURE_2D, k, g.CLAMP_TO_EDGE));
      [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER].forEach(k => g.texParameteri(g.TEXTURE_2D, k, g.NEAREST));
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, n * n, n, 0, g.RGBA, g.UNSIGNED_BYTE, px);
    }
    g.bindTexture(g.TEXTURE_2D, luts[key]);
    g.uniform1i(g.getUniformLocation(pr, 'lutTex'), 1);
    g.activeTexture(g.TEXTURE0);
  };
  const draw = (source, w, h, uniforms) => {
    g.viewport(0, 0, w, h);
    g.bindTexture(g.TEXTURE_2D, input);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, source);
    let from = input;
    programs.forEach((pr, i) => {
      const step = steps[i];
      g.bindFramebuffer(g.FRAMEBUFFER, step ? step.f : null);
      if (step) {
        g.bindTexture(g.TEXTURE_2D, step.t);
        if (step.w !== w || step.h !== h) { g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, w, h, 0, g.RGBA, g.UNSIGNED_BYTE, null); step.w = w; step.h = h; }
        g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, step.t, 0);
      }
      g.useProgram(pr);
      g.uniform2f(g.getUniformLocation(pr, 'texel'), 1 / w, 1 / h);
      g.bindTexture(g.TEXTURE_2D, from);
      g.uniform1f(g.getUniformLocation(pr, 'flip'), step ? -1 : 1);
      const u = uniforms[i] || {};
      if ('__lut' in u) useLut(pr, u.__lut);
      Object.keys(u).forEach(n => { if (n === '__lut') return; const x = [].concat(u[n]); g['uniform' + x.length + 'f'](g.getUniformLocation(pr, n), ...x); });
      g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
      if (step) from = step.t;
    });
  };
  return { draw, error: () => bad };
}`;

const caHtml = (src, sources) => `<!doctype html><html><body style="margin:0;overflow:hidden;background:transparent">
<canvas id="c" style="width:100vw;height:100vh;object-fit:contain"></canvas><script>
const c = document.getElementById('c'), g = c.getContext('webgl', { premultipliedAlpha: true });
let P = null, chain = null;
const im = new Image();
const send = m => { const t = JSON.stringify({ caStatus: m }); window.ReactNativeWebView ? window.ReactNativeWebView.postMessage(t) : window.parent.postMessage(t, '*'); };
window.onerror = m => send('Erro na prévia: ' + m);
if (!g) send('Este aparelho não abriu o WebGL.');
const draw = () => {
  if (!P || !chain) return;
  chain.draw(im, c.width, c.height, P);
  send(chain.error() || 'ok');
};
window.setP = p => { P = p; draw(); };
window.addEventListener('message', e => e.data && e.data.caFx && window.setP(e.data.caFx));
im.onload = () => {
  const k = Math.min(1, 1440 / Math.max(im.width, im.height));
  c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
  chain = (${GL_CHAIN})(g, ${JSON.stringify(sources)});
  draw();
};
im.onerror = () => send('Não consegui carregar a foto.');
im.src = ${JSON.stringify(src)};
<\/script></body></html>`;

// ---- Aberração em vídeo ----
let Sk = null, Rea = null;
if (Platform.OS !== 'web') {
  try { Sk = require('@shopify/react-native-skia'); Rea = require('react-native-reanimated'); } catch (e) { Sk = null; }
}

// Web: desenha foto ou vídeo num canvas WebGL (preview e exportação)
const caRenderer = (canvas, sources) => {
  const g = canvas.getContext('webgl', { premultipliedAlpha: true });
  if (!g) return null;
  const chain = new Function('return ' + GL_CHAIN)()(g, sources);
  const render = (source, sw, sh, p) => {
    const k = Math.min(1, 1440 / Math.max(sw, sh));
    const w = Math.round(sw * k), h = Math.round(sh * k);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    chain.draw(source, w, h, passUniforms(p));
    return canvas;
  };
  render.error = chain.error;
  return render;
};

const ChromaVideoWeb = ({ layer, time, playing, params }) => {
  const canvasRef = useRef(null);
  const videoRef = useRef(null);
  const live = useRef({});
  live.current = { ...CA_DEFAULTS, ...params };
  useEffect(() => {
    const v = document.createElement('video');
    v.crossOrigin = 'anonymous'; v.playsInline = true; v.preload = 'auto'; v.src = layer.uri;
    videoRef.current = v;
    const render = caRenderer(canvasRef.current, passSources(live.current));
    let id;
    const tick = () => {
      if (render && v.readyState >= 2) { try { render(v, v.videoWidth, v.videoHeight, live.current); } catch (e) {} }
      id = requestAnimationFrame(tick);
    };
    tick();
    return () => { cancelAnimationFrame(id); v.pause(); v.removeAttribute('src'); v.load(); };
  }, [layer.uri, passSources(params || {}).join('\n')]);
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const target = Math.max(0, time - (layer.start || 0)) + (layer.trimIn || 0);
    if (!playing || Math.abs(v.currentTime - target) > 0.4) v.currentTime = target;
    if (playing) { const r = v.play(); if (r && r.catch) r.catch(() => {}); } else v.pause();
  }, [time, playing, layer.uri]);
  return React.createElement('canvas', { ref: canvasRef, style: { position: 'absolute', width: '100%', height: '100%', objectFit: 'contain' } });
};

// Android/iOS: os quadros vêm do Skia
const caSksl = (code = adCfgCache.code || UX_DEFAULT, list = adCfgCache.custom || []) => 'uniform shader img; uniform float2 origin, size;' + FX_UNI + fxBody(code, list).replace('SAMPLE(p)', 'img.eval(origin + (p) * size)') + `
half4 main(float2 xy) {
  float2 v = (xy - origin) / size;
  if (v.x < 0.0 || v.y < 0.0 || v.x > 1.0 || v.y > 1.0) return half4(0.0);
  float2 d = v - center;
  float r = length(d);
  float2 o = r > 0.0001 ? d / r * (1.25 * amount * pow(r, power)) : float2(0.0);
  float4 m = fx(v);
  return half4(float4(fx(v + o).r, m.g, fx(v - o).b, 1.0) * m.a);
}`;
const skiaCache = {};

// retângulo da mídia dentro da caixa (igual ao resizeMode "contain")
const caFit = (box, sw, sh) => {
  const k = Math.min(box.w / sw, box.h / sh) || 0;
  return { x: (box.w - sw * k) / 2, y: (box.h - sh * k) / 2, w: sw * k, h: sh * k };
};

const ChromaVideoNative = ({ layer, time, playing, scrubbing, params }) => {
  const { Canvas, Fill, Shader, ImageShader, Skia, useVideo, fitbox, rect } = Sk;
  const effectFor = sksl => skiaCache[sksl] || (skiaCache[sksl] = Skia.RuntimeEffect.Make(sksl));
  const [box, setBox] = useState({ w: 0, h: 0 });
  const paused = Rea.useSharedValue(true);
  const seek = Rea.useSharedValue(null);
  const volume = Rea.useSharedValue(1);
  const { currentFrame, size, rotation } = useVideo(layer.uri, { paused, seek, volume, looping: false });
  const target = Math.max(0, time - (layer.start || 0)) + (layer.trimIn || 0);
  const wasPlaying = useRef(false);
  useEffect(() => {
    // o Skia trabalha em milissegundos; ao tocar, só reposiciona no começo
    if (!playing || !wasPlaying.current) seek.value = target * 1000;
    paused.value = !playing;
    wasPlaying.current = playing;
  }, [playing, time, size.width]);
  const turned = rotation === 90 || rotation === 270;
  const sw = size.width || 1, sh = size.height || 1;
  const r = caFit(box, turned ? sh : sw, turned ? sw : sh);
  const p = { ...CA_DEFAULTS, ...params };
  return (
    <RNView style={StyleSheet.absoluteFill} onLayout={e => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {r.w > 0 && size.width > 0 ? (
        <Canvas style={{ flex: 1 }}>
          <Fill>
            {passList(p).reduce((child, x) => {
              if (x.lut !== undefined) {
                const lutEffect = effectFor(LUT_SKSL);
                if (!lutEffect || !x.lut) return child;
                const n = x.lut.size;
                const lutImage = Skia.Image.MakeImage({ width: n * n, height: n, colorType: 4, alphaType: 1 }, Skia.Data.fromBytes(lutBytes(x.lut)), n * n * 4);
                return (
                  <Shader source={lutEffect} uniforms={{ origin: [r.x, r.y], size: [r.w, r.h], lutN: n }}>
                    {child}
                    <ImageShader image={lutImage} x={0} y={0} width={n * n} height={n} fit="none" sampling={{ filter: 0, mipmap: 0 }} />
                  </Shader>
                );
              }
              const source = effectFor(x.vb ? VB_SKSL : x.g3 ? G3_SKSL : x.bn ? BN_SKSL : x.bb ? BB_SKSL : x.b5 ? B5_SKSL : x.b2 ? B2_SKSL : x.b4 ? B4_SKSL : x.b3 ? B3_SKSL : x.bcc ? BCC_SKSL : x.bc ? BC_SKSL : x.dv ? DV_SKSL : x.cz ? CZ_SKSL : x.ar ? AR_SKSL : x.cg ? CG_SKSL : x.ad ? adSksl(x.ad.__code, x.ad.__custom) : caSksl(UX_DEFAULT, []));
              const values = x.vb ? x.vb : x.g3 ? x.g3 : x.bn ? x.bn : x.bb ? x.bb : x.b5 ? x.b5 : x.b2 ? x.b2 : x.b4 ? x.b4 : x.b3 ? x.b3 : x.bcc ? x.bcc : x.bc ? x.bc : x.dv ? x.dv : x.cz ? x.cz : x.ar ? x.ar : x.cg ? cgUniforms(x.cg, p.__time) : x.ad ? adUniforms(x.ad) : fxUniforms(x.fx);
              return source ? <Shader source={source} uniforms={{ origin: [r.x, r.y], size: [r.w, r.h], ...values }}>{child}</Shader> : child;
            }, (
              <ImageShader image={currentFrame} x={0} y={0} width={sw} height={sh} fit="fill" tx="clamp" ty="clamp"
                transform={fitbox('fill', rect(0, 0, sw, sh), rect(r.x, r.y, r.w, r.h), rotation)} />
            ))}
          </Fill>
        </Canvas>
      ) : null}
    </RNView>
  );
};

// Alvo arrastável sobre a tela, mostrando onde está o centro
const CaTarget = ({ uri, isVideo, params, scale, angle, begin, set }) => {
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [dim, setDim] = useState(null);
  useEffect(() => {
    setDim(null);
    if (!isVideo) Image.getSize(uri, (w, h) => setDim({ w, h }), () => {});
    else if (Platform.OS === 'web') {
      const v = document.createElement('video');
      v.onloadedmetadata = () => setDim({ w: v.videoWidth, h: v.videoHeight });
      v.src = uri;
    } else {
      const pl = createVideoPlayer({ uri });
      const sub = pl.addListener('sourceLoad', e => {
        const t = e.availableVideoTracks && e.availableVideoTracks[0];
        if (t) setDim({ w: t.size.width, h: t.size.height });
      });
      return () => { sub.remove(); pl.release(); };
    }
  }, [uri, isVideo]);
  const p = { ...CA_DEFAULTS, ...params };
  const r = caFit(box, dim ? dim.w : box.w || 1, dim ? dim.h : box.h || 1);
  const live = useRef({});
  live.current = { p, r, scale, angle, begin, set };
  const from = useRef({ x: 0, y: 0 });
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onStartShouldSetPanResponderCapture: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { const L = live.current; from.current = { x: L.p.cx, y: L.p.cy }; L.begin(); },
    onPanResponderMove: (_, g) => {
      const L = live.current;
      const a = (-L.angle * Math.PI) / 180;
      const dx = (g.dx * Math.cos(a) - g.dy * Math.sin(a)) / L.scale;
      const dy = (g.dx * Math.sin(a) + g.dy * Math.cos(a)) / L.scale;
      const fix = n => Math.round(Math.max(0, Math.min(1, n)) * 1000) / 1000;
      L.set({ cx: fix(from.current.x + dx / (L.r.w || 1)), cy: fix(from.current.y + dy / (L.r.h || 1)) });
    },
  })).current;
  return (
    <RNView pointerEvents="box-none" style={StyleSheet.absoluteFill} onLayout={e => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      <RNView {...pan.panHandlers} style={{ position: 'absolute', left: r.x + p.cx * r.w - 22, top: r.y + p.cy * r.h - 22, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
        <RNView style={{ width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, borderColor: C.teal, backgroundColor: 'rgba(12,11,10,0.65)', alignItems: 'center', justifyContent: 'center' }}>
          <RNIonicons name="add" size={11} color={C.white} />
        </RNView>
      </RNView>
    </RNView>
  );
};

// Foto com a aberração (mostra a original enquanto carrega)
const ChromaViewWeb = ({ uri, params: given, on = true }) => {
  const last = useRef(given);
  if (given) last.current = given;
  const params = last.current;
  const p = { ...CA_DEFAULTS, ...params };
  const canvasRef = useRef(null);
  const render = useRef(null);
  const photo = useRef(null);
  const [image, setImage] = useState(null);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState('');
  const key = params ? passSources(p).join('\n') : '';
  useEffect(() => {
    let alive = true;
    const im = new window.Image();
    if (/^https?:/.test(uri)) im.crossOrigin = 'anonymous';
    im.onload = () => { if (alive) setImage(im); };
    im.onerror = () => { if (alive) setStatus('Não consegui carregar a foto.'); };
    setImage(null); setReady(false); setStatus('');
    im.src = uri;
    return () => { alive = false; };
  }, [uri]);
  useEffect(() => { render.current = null; setReady(false); }, [key]);
  useEffect(() => {
    if (!on || !image || !key || !canvasRef.current) return;
    if (!render.current) render.current = caRenderer(canvasRef.current, passSources(p));
    if (!render.current) { setStatus('Este aparelho não abriu o WebGL.'); return; }
    // processa no tamanho em que a foto aparece na tela, para o navegador não reamostrar o traço depois
    const box = canvasRef.current, d = window.devicePixelRatio || 1;
    const fit = Math.min(box.clientWidth * d / image.width, box.clientHeight * d / image.height);
    const k = Math.min(fit > 0 ? fit : 1, 1440 / Math.max(image.width, image.height));
    const w = Math.round(image.width * k), h = Math.round(image.height * k);
    if (!photo.current || photo.current.image !== image || photo.current.width !== w || photo.current.height !== h) {
      const c = document.createElement('canvas'); c.width = w; c.height = h; c.image = image;
      const q = c.getContext('2d');
      q.imageSmoothingEnabled = true; q.imageSmoothingQuality = 'high';
      q.drawImage(image, 0, 0, w, h);
      photo.current = c;
    }
    render.current(photo.current, w, h, p);
    const bad = render.current.error();
    setStatus(bad);
    setReady(!bad);
  });
  const shown = on && ready;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Image source={{ uri }} fadeDuration={0} style={[StyleSheet.absoluteFill, { opacity: shown ? 0 : 1 }]} resizeMode="contain" />
      {React.createElement('canvas', { ref: canvasRef, style: { position: 'absolute', width: '100%', height: '100%', objectFit: 'contain', opacity: shown ? 1 : 0 } })}
      {status ? <RNText style={{ position: 'absolute', top: 4, left: 4, right: 4, color: '#fff', backgroundColor: 'rgba(160,30,30,0.85)', fontSize: 10, padding: 4 }}>{status}</RNText> : null}
    </View>
  );
};

const ChromaViewNative = ({ uri, params: given, on = true }) => {
  const last = useRef(given); // lembra o efeito apagado, para não recarregar ao voltar
  if (given) last.current = given;
  const params = last.current;
  const [src, setSrc] = useState(null);
  const [status, setStatus] = useState('');
  const ref = useRef(null);
  const p = { ...CA_DEFAULTS, ...params };
  useEffect(() => {
    let alive = true;
    const done = v => alive && setSrc(v);
    const fail = () => alive && setStatus('Não consegui ler a foto.');
    setStatus('');
    if (uri.startsWith('data:')) done(uri);
    else if (Platform.OS === 'web') {
      // o iframe nem sempre pode ler blob:/http, então a foto vai embutida
      fetch(uri).then(r => r.blob()).then(blob => { const f = new FileReader(); f.onload = () => done(f.result); f.onerror = fail; f.readAsDataURL(blob); }).catch(fail);
    } else if (uri.startsWith('http')) done(uri);
    else new File(uri).base64().then(b => done('data:image/jpeg;base64,' + b)).catch(fail);
    return () => { alive = false; };
  }, [uri]);
  const html = useMemo(() => (src && params ? caHtml(src, passSources(p)) : null), [src, passSources(p).join('\n')]);
  const [ready, setReady] = useState(null); // página que já desenhou
  const page = useRef(html);
  page.current = html;
  const receive = text => {
    try {
      const m = JSON.parse(text);
      if (!m.caStatus) return;
      setStatus(m.caStatus);
      if (m.caStatus === 'ok') requestAnimationFrame(() => requestAnimationFrame(() => setReady(page.current)));
    } catch (e) {}
  };
  const shown = on && !!html && ready === html;
  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    const listen = e => { if (ref.current && e.source === ref.current.contentWindow) receive(e.data); };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, []);
  const push = () => {
    if (!ref.current) return;
    // desligado: deixa a foto original desenhada, para não aparecer o ajuste antigo ao voltar
    if (!on && p.__passes) return;
    const u = passUniforms(on ? p : { ...p, ...AD_DEFAULTS, amount: 0, ad: 0 });
    if (Platform.OS === 'web') ref.current.contentWindow && ref.current.contentWindow.postMessage({ caFx: u }, '*');
    else ref.current.injectJavaScript(`window.setP && window.setP(${JSON.stringify(u)}); true;`);
  };
  useEffect(push);
  const usable = html && (Platform.OS === 'web' || DepthWebView);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Image source={{ uri }} fadeDuration={0} style={[StyleSheet.absoluteFill, { opacity: shown ? 0 : 1 }]} resizeMode="contain" />
      <RNView collapsable={false} needsOffscreenAlphaCompositing style={[StyleSheet.absoluteFill, { opacity: shown ? 1 : 0 }]}>
      {!usable ? null : Platform.OS === 'web'
        ? React.createElement('iframe', { ref, srcDoc: html, onLoad: push, style: { position: 'absolute', width: '100%', height: '100%', border: 0, pointerEvents: 'none', colorScheme: 'normal' } })
        : <DepthWebView ref={ref} originWhitelist={['*']} source={{ html }} onLoadEnd={push} onMessage={e => receive(e.nativeEvent.data)} scrollEnabled={false} style={{ backgroundColor: 'transparent' }} containerStyle={{ backgroundColor: 'transparent' }} />}
      </RNView>
      {status && status !== 'ok' ? <RNText style={{ position: 'absolute', top: 4, left: 4, right: 4, color: '#fff', backgroundColor: 'rgba(160,30,30,0.85)', fontSize: 10, padding: 4 }}>{status}</RNText> : null}
    </View>
  );
};

const ChromaView = Platform.OS === 'web' ? ChromaViewWeb : ChromaViewNative;

const CaThumb = ({ size }) => (
  <Svg width={size} height={size} viewBox="0 0 100 100">
    <Rect x="0" y="0" width="100" height="100" fill="#0C0B0A" />
    {[['#FF2D2D', -6], ['#2DFF5A', 0], ['#2D6BFF', 6]].map(([color, dx]) => (
      <Circle key={color} cx={50 + dx} cy={50} r={27} fill="none" stroke={color} strokeWidth={5} opacity={0.85} />
    ))}
  </Svg>
);

const CaControls = ({ effect, begin, set }) => {
  const p = { ...CA_DEFAULTS, ...effect.params };
  const [picked, pickCtl] = useFxActive('amount');
  const [axis, setAxis] = useState('cx');
  const active = picked === 'cx' || picked === 'cy' ? 'center' : picked;
  const setActive = k => pickCtl(k === 'center' ? axis : k);
  const num = v => v.toFixed(2).replace('.', ',');
  const box = { borderBottomWidth: 1.5, borderBottomColor: '#4A3D34', alignItems: 'center', justifyContent: 'center' };
  const label = (key, text) => (
    <RNTouchableOpacity onPress={() => setActive(key)}><G3Label text={text} active={active === key} /></RNTouchableOpacity>
  );
  const ruler = (key, min, max, ppu, decimals, group = key) => (
    <EsRuler accent={C.light} key={key} limits value={p[key]} min={min} max={max} ppu={ppu} decimals={decimals} active={active === group}
      onGrab={() => setActive(group)} onStart={begin} onChange={v => set({ [key]: v })} />
  );
  const row = (key, text, min, max, ppu) => (
    <View style={g3Row}>
      {label(key, text)}
      {ruler(key, min, max, ppu, 2)}
      <NumBox label={text} value={p[key]} min={min} max={max} dec={2} onOpen={() => setActive(key)} onSet={v => { begin(); set({ [key]: v }); }} style={[box, { width: 62, height: 44 }]}><RNText style={{ color: C.white, fontSize: 13 }}>{num(p[key])}</RNText></NumBox>
    </View>
  );
  return (
    <View style={{ padding: 8, borderRadius: 14, backgroundColor: 'transparent' }}>
      {row('amount', 'Intensidade', 0, 0.1, 2000)}
      {row('power', 'Expoente', 1, 4, 60)}
      <View style={g3Row}>
        {label('center', 'Centro')}
        {ruler(axis, 0, 1, 300, 3, 'center')}
        <View style={{ width: 72, gap: 3 }}>
          {[['cx', 'X'], ['cy', 'Y']].map(([k, n]) => (
            <NumBox key={k} label={'Centro ' + n} value={p[k]} min={0} max={1} dec={3} onOpen={() => { setAxis(k); pickCtl(k); }} onSet={v => { begin(); set({ [k]: v }); }}
              style={[box, { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 7, height: 25 }]}>
              <RNText style={{ color: C.gray, fontSize: 11 }}>{n}:</RNText>
              <RNText style={{ color: axis === k ? C.light : C.white, fontSize: 12 }}>{p[k].toFixed(3).replace('.', ',')}</RNText>
            </NumBox>
          ))}
        </View>
        <RNTouchableOpacity accessibilityLabel="Recentralizar" onPress={() => { begin(); set({ cx: 0.5, cy: 0.5 }); }}>
          <RNIonicons name="move" size={20} color={C.light} />
        </RNTouchableOpacity>
      </View>
    </View>
  );
};

const AD_SECTIONS = [
  ['Iluminação', [['expo', 'Exposição', -2, 2, 60, 2], ['gamma', 'Gama', 0.01, 9.99, 30, 3], ['bright', 'Brilho', -100, 100, 1.5, 0, '%'],
    ['contrast', 'Contraste', -100, 300, 1, 0, '%'], ['high', 'Realces', 0, 200, 1.5, 0, '%'], ['shadow', 'Sombras', 0, 200, 1.5, 0, '%'], ['offset', 'Deslocamento', -0.9, 0.9, 150, 2]]],
  ['Cores', [['sat', 'Saturação', -100, 100, 1.5, 0, '%'], ['vib', 'Vibração', 1, 2, 200, 2], ['hue', 'Mudança de matiz', 0, 3600, 1, 1, 'º'],
    ['temp', 'Temperatura', 1000, 15000, 0.05, 0, 'K'], ['red', 'RED', 0.01, 9.99, 30, 3], ['green', 'GREEN', 0.01, 9.99, 30, 3], ['blue', 'BLUE', 0.01, 9.99, 30, 3]]],
  ['Canais', [['alpha', 'Alpha', 0, 100, 2, 0, '%']]],
];

// ---- Aparência dos controles (editável ao segurar o efeito) ----
let adCfgCache = {};
AsyncStorage.getItem('dzx_fxui_ad').then(raw => { if (raw) adCfgCache = JSON.parse(raw); }).catch(() => {});
const useAdCfg = () => {
  const [cfg, setCfg] = useState(adCfgCache);
  useEffect(() => {
    AsyncStorage.getItem('dzx_fxui_ad').then(raw => { if (raw) { adCfgCache = JSON.parse(raw); setCfg(adCfgCache); } }).catch(() => {});
  }, []);
  const save = next => { adCfgCache = next; setCfg(next); AsyncStorage.setItem('dzx_fxui_ad', JSON.stringify(next)).catch(() => {}); };
  return [cfg, save];
};
const adDefs = cfg => Object.keys(cfg).reduce((o, k) => (cfg[k].def == null ? o : { ...o, [k]: cfg[k].def }), {});
// aplica nome, limites, aparência e ordem salvos (sem passar dos limites do efeito)
const adRows = (rows, cfg) => rows.map(([key, name, min, max, ppu, dec, unit = ''], i) => {
  const c = cfg[key] || {};
  const lo = Math.max(min, c.min == null ? min : c.min);
  const hi = Math.min(max, c.max == null ? max : c.max);
  const ok = hi > lo;
  return { key, name: c.name || name, min: ok ? lo : min, max: ok ? hi : max, ppu: ok ? (ppu * (max - min)) / (hi - lo) : ppu,
    dec, unit, look: c.look || 'regua', color: c.color, track: c.track, hidden: !!c.hidden, ord: c.ord == null ? i : c.ord };
}).sort((a, b) => a.ord - b.ord);

const trackColors = t => String(t || '').split('|').map(x => x.trim()).filter(x => /^#[0-9a-f]{6}$/i.test(x));
const TRACKS = [['Arco-íris', '#FF0000|#FFFF00|#00FF00|#00FFFF|#0000FF|#FF00FF|#FF0000'], ['Temperatura', '#4D7CFF|#FFFFFF|#FF8A3D'], ['Preto ao branco', '#000000|#FFFFFF'], ['Sem cores', '']];
const Track = ({ colors, height = 8 }) => (
  <Svg width="100%" height={height}>
    <Defs><LinearGradient id={'tk' + colors.join('').replace(/#/g, '')} x1="0" y1="0" x2="1" y2="0">
      {colors.map((c, i) => <Stop key={i} offset={i / (colors.length - 1)} stopColor={c} />)}
    </LinearGradient></Defs>
    <Rect width="100%" height={height} rx={4} fill={`url(#tk${colors.join('').replace(/#/g, '')})`} />
  </Svg>
);

const CHANNELS = [['mr', 'R'], ['mg', 'G'], ['mb', 'B'], ['ma', 'A']];
const CH_OPTS = ['R', 'G', 'B', 'A', 'Y', '0', '1'];
const chRows = cfg => CHANNELS.map(([key, name], i) => {
  const c = cfg[key] || {};
  return { key, name: c.name || name, look: c.look || 'lado', color: c.color, hidden: !!c.hidden, ord: c.ord == null ? i : c.ord };
}).sort((a, b) => a.ord - b.ord);

const AdInput = ({ track, look, color, value, min, max, ppu, dec, active, onGrab, onStart, onChange }) => {
  const [w, setW] = useState(1);
  const live = useRef({});
  live.current = { look, value, min, max, dec, w, onGrab, onStart, onChange };
  const from = useRef(0);
  const send = v => { const L = live.current; const f = Math.pow(10, L.dec); L.onChange(Math.round(Math.max(L.min, Math.min(L.max, v)) * f) / f); };
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: e => {
      const L = live.current;
      L.onGrab(); L.onStart();
      from.current = L.look === 'barra' ? L.min + (e.nativeEvent.locationX / L.w) * (L.max - L.min) : L.value;
      if (L.look === 'barra') send(from.current);
    },
    onPanResponderMove: (_, g) => {
      const L = live.current;
      const move = L.look === 'barra' ? g.dx / L.w : (g.dx - g.dy) / 200;
      send(from.current + move * (L.max - L.min));
    },
  })).current;
  const tint = color || C.teal;
  if (look === 'regua') {
    return <EsRuler limits accent={color} value={value} min={min} max={max} ppu={ppu} decimals={dec} active={active} onGrab={onGrab} onStart={onStart} onChange={onChange} />;
  }
  const part = Math.max(0, Math.min(1, (value - min) / (max - min)));
  const frame = { flex: 1, height: 52, borderRadius: 12, backgroundColor: '#0F0C0A', alignItems: 'center', justifyContent: 'center' };
  if (look === 'numero') {
    return (
      <View style={[frame, { flexDirection: 'row', justifyContent: 'space-around' }]}>
        {[['remove', -1], ['add', 1]].map(([icon, dir]) => (
          <RNTouchableOpacity key={icon} style={{ padding: 12 }} onPress={() => { onGrab(); onStart(); send(value + dir * Math.max(Math.pow(10, -dec), (max - min) / 100)); }}>
            <RNIonicons name={icon} size={24} color={tint} />
          </RNTouchableOpacity>
        ))}
      </View>
    );
  }
  if (look === 'giro') {
    return (
      <View style={frame}>
        <View {...pan.panHandlers} style={{ width: 46, height: 46, borderRadius: 23, borderWidth: 3, borderColor: tint, transform: [{ rotate: `${part * 270 - 135}deg` }], alignItems: 'center' }}>
          <View pointerEvents="none" style={{ width: 3, height: 18, marginTop: 2, backgroundColor: C.white }} />
        </View>
      </View>
    );
  }
  return (
    <View style={[frame, { paddingHorizontal: 12, alignItems: 'stretch' }]}>
      <View {...pan.panHandlers} onLayout={e => setW(e.nativeEvent.layout.width || 1)} style={{ height: 40, justifyContent: 'center' }}>
        <View pointerEvents="none">
          {trackColors(track).length > 1 ? <Track colors={trackColors(track)} /> : (
            <View style={{ height: 5, borderRadius: 3, backgroundColor: C.line }}>
              <View style={{ width: `${part * 100}%`, height: 5, borderRadius: 3, backgroundColor: tint }} />
            </View>
          )}
        </View>
        <View pointerEvents="none" style={{ position: 'absolute', left: `${part * 100}%`, marginLeft: -9, width: 18, height: 18, borderRadius: 9, backgroundColor: C.white }} />
      </View>
    </View>
  );
};

const UX_COLORS = ['#FFFFFF', '#FF4D4D', '#FF8A3D', '#FFC24B', '#6BE06B', '#27B3C6', '#4D7CFF', '#B86BFF', '#000000'];
const UX_LOOKS = {
  lista: [['lista', 'Lista'], ['lado', 'Botões lado a lado'], ['fichas', 'Fichas']],
  cor: [['amostra', 'Amostra'], ['roda', 'Roda de cor'], ['paleta', 'Paleta'], ['faixa', 'Faixa de matiz']],
  ponto: [['quadro', 'Quadro'], ['numeros', 'Dois números']],
  chave: [['chave', 'Chave'], ['botao', 'Botão'], ['caixinha', 'Caixinha']],
  slider: [['regua', 'Régua'], ['barra', 'Barra'], ['giro', 'Botão giratório'], ['numero', 'Número com − e +']],
};
// ---- Roda de cor embutida: amostra + disco + barra de brilho + cores prontas ----
const WHEEL_DOTS = ['#FF4D4D', '#FF8C3D', '#FFC24B', '#FFE761', '#7BE05A', '#2FD3A5', '#4FD1FF', '#3D6BF2', '#8A5CF6', '#D94FD9', '#FFFFFF', '#000000'];
const WheelDisc = React.memo(({ size }) => {
  const r = size / 2;
  const pt = d => `${r + r * Math.cos((d * Math.PI) / 180)} ${r + r * Math.sin((d * Math.PI) / 180)}`;
  return (
    <Svg width={size} height={size} pointerEvents="none">
      <Defs>
        <RadialGradient id="whiteCenter" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity="1" />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      {Array.from({ length: 72 }, (_, i) => (
        <Path key={i} d={`M ${r} ${r} L ${pt(i * 5)} A ${r} ${r} 0 0 1 ${pt(i * 5 + 6)} Z`} fill={hsvToHex(i * 5 + 2.5, 100, 100)} />
      ))}
      <Circle cx={r} cy={r} r={r} fill="url(#whiteCenter)" />
    </Svg>
  );
});
const InlineColorWheel = ({ value, begin, set }) => {
  const SIZE = 132;
  const [hsv, setHsv] = useState(() => hexToHsv(value) || { h: 0, s: 0, v: 100 });
  const last = useRef(value);
  useEffect(() => {
    if (value !== last.current) { last.current = value; setHsv(hexToHsv(value) || { h: 0, s: 0, v: 100 }); }
  }, [value]);
  const emit = next => {
    setHsv(next);
    const hex = hsvToHex(next.h, next.s, next.v).toUpperCase();
    last.current = hex;
    live.current.set(hex);
  };
  const live = useRef({});
  live.current = { hsv, set, begin, emit };
  const from = useRef([0, 0]);
  const drag = pick => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: e => {
      from.current = [e.nativeEvent.locationX, e.nativeEvent.locationY];
      live.current.begin();
      pick(...from.current);
    },
    onPanResponderMove: (_, g) => pick(from.current[0] + g.dx, from.current[1] + g.dy),
  });
  const disc = useRef(drag((x, y) => {
    const dx = x - SIZE / 2, dy = y - SIZE / 2;
    const c = live.current.hsv;
    live.current.emit({ h: (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360, s: Math.min(100, Math.hypot(dx, dy) / (SIZE / 2) * 100), v: c.v || 100 });
  })).current;
  const bar = useRef(drag((x, y) => {
    live.current.emit({ ...live.current.hsv, v: Math.max(0, Math.min(100, 100 - (y / SIZE) * 100)) });
  })).current;
  const a = (hsv.h * Math.PI) / 180, d = (hsv.s / 100) * (SIZE / 2);
  const full = hsvToHex(hsv.h, hsv.s, 100);
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ alignItems: 'center', gap: 6 }}>
          <View style={{ width: 64, height: 32, borderRadius: 6, backgroundColor: value, borderWidth: 1, borderColor: C.line }} />
          <RNText style={{ color: C.white, fontSize: 12 }}>{value.toUpperCase()}</RNText>
        </View>
        <View {...disc.panHandlers} style={{ width: SIZE, height: SIZE }}>
          <WheelDisc size={SIZE} />
          <View pointerEvents="none" style={{ position: 'absolute', left: SIZE / 2 + d * Math.cos(a) - 9, top: SIZE / 2 + d * Math.sin(a) - 9, width: 18, height: 18, borderRadius: 9, borderWidth: 2.5, borderColor: '#FFFFFF' }} />
        </View>
        <View {...bar.panHandlers} style={{ width: 28, height: SIZE, alignItems: 'center' }}>
          <View pointerEvents="none">
            <Svg width={14} height={SIZE}>
              <Defs>
                <LinearGradient id="valueBar" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={full} />
                  <Stop offset="1" stopColor="#000000" />
                </LinearGradient>
              </Defs>
              <Rect width={14} height={SIZE} rx={7} fill="url(#valueBar)" />
            </Svg>
          </View>
          <View pointerEvents="none" style={{ position: 'absolute', top: (1 - hsv.v / 100) * (SIZE - 10), width: 22, height: 10, borderRadius: 5, borderWidth: 2, borderColor: '#FFFFFF' }} />
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', rowGap: 8 }}>
        {WHEEL_DOTS.map(col => (
          <View key={col} style={{ width: '16.66%', alignItems: 'center' }}>
            <RNTouchableOpacity onPress={() => { begin(); set(col); }} style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: col, borderWidth: value === col ? 2.5 : 1, borderColor: value === col ? C.white : C.line }} />
          </View>
        ))}
      </View>
    </View>
  );
};

const FxSel = React.createContext(null);
const useFxActive = initial => {
  const ctx = React.useContext(FxSel);
  const [local, setLocal] = useState(initial);
  useEffect(() => { if (ctx && ctx.id == null && initial) ctx.select(initial); }, []);
  return [(ctx && ctx.id) || local, id => { setLocal(id); if (ctx) ctx.select(id); }];
};

const UxControl = ({ c, value, begin, set }) => {
  const fxSel = React.useContext(FxSel);
  const [open, setOpen] = useState(false);
  const [w, setW] = useState(1);
  const look = c.look || UX_LOOKS[c.type][0][0];
  const tint = c.color || C.accent;
  const pick = v => { begin(); set(v); };
  const chip = (key, text, on, onPress, color, grow) => (
    <RNTouchableOpacity key={key} onPress={onPress} style={{ flex: grow ? 1 : undefined, minWidth: 30, height: 32, paddingHorizontal: 10, borderRadius: 16, justifyContent: 'center', alignItems: 'center', backgroundColor: color || (on ? tint : C.surface2), borderWidth: color && on ? 3 : 0, borderColor: C.white }}>
      <RNText numberOfLines={1} style={{ color: C.white, fontSize: 12 }}>{text}</RNText>
    </RNTouchableOpacity>
  );
  const input = (kind, v, min, max, onChange) => <AdInput look={kind} track={c.track} color={c.color} value={v} min={min} max={max} ppu={200 / (max - min)} dec={2} onGrab={() => {}} onStart={begin} onChange={onChange} />;
  const row = child => <View style={{ flexDirection: 'row' }}>{child}</View>;
  let body = null;
  if (c.type === 'slider') body = row(<>
    {input(look, value, c.min, c.max, set)}
    <NumBox label={c.label} value={value} min={c.min} max={c.max} onSet={pick} style={{ width: 56, alignItems: 'flex-end', justifyContent: 'center' }}>
      <RNText style={{ color: C.white, fontSize: 13 }}>{Number(value).toFixed(2).replace('.', ',')}</RNText>
    </NumBox>
  </>);
  if (c.type === 'ponto') {
    const touch = e => set([[e.nativeEvent.locationX, w], [e.nativeEvent.locationY, w * 9 / 16]].map(([p, size]) => Math.round(Math.max(0, Math.min(1, p / size)) * 100) / 100));
    body = look === 'numeros'
      ? [0, 1].map(i => <View key={i} style={{ flexDirection: 'row' }}>{input('numero', value[i], 0, 1, n => set(value.map((x, k) => (k === i ? n : x))))}<RNText style={{ color: C.white, alignSelf: 'center', width: 48, textAlign: 'right' }}>{(i ? 'Y ' : 'X ') + value[i].toFixed(2)}</RNText></View>)
      : (
        <View onLayout={e => setW(e.nativeEvent.layout.width || 1)} onStartShouldSetResponder={() => true} onResponderTerminationRequest={() => false} onResponderGrant={e => { begin(); touch(e); }} onResponderMove={touch}
          style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 10, backgroundColor: C.surface2 }}>
          <View pointerEvents="none" style={{ position: 'absolute', left: `${value[0] * 100}%`, top: `${value[1] * 100}%`, marginLeft: -9, marginTop: -9, width: 18, height: 18, borderRadius: 9, borderWidth: 3, borderColor: tint }} />
        </View>
      );
  }
  if (c.type === 'chave') {
    body = look === 'botao' ? row(chip('b', value ? 'Ligado' : 'Desligado', !!value, () => pick(value ? 0 : 1), null, true))
      : look === 'caixinha' ? <RNIonicons name={value ? 'checkbox' : 'square-outline'} size={30} color={tint} onPress={() => pick(value ? 0 : 1)} />
      : <Switch value={!!value} onValueChange={on => pick(on ? 1 : 0)} trackColor={{ true: tint }} />;
  }
  if (c.type === 'lista') {
    body = look === 'lista'
      ? <View style={{ gap: 4 }}>
          {chip('sel', `${c.options[value] || ''}  ▾`, false, () => setOpen(!open))}
          {open ? c.options.map((t, i) => chip(t + i, t, value === i, () => { setOpen(false); pick(i); })) : null}
        </View>
      : <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{c.options.map((t, i) => chip(t + i, t, value === i, () => pick(i), null, look === 'lado'))}</View>;
  }
  if (c.type === 'cor') {
    body = look === 'paleta' ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{UX_COLORS.map(col => chip(col, '', value === col, () => pick(col), col))}</View>
      : look === 'faixa' ? row(<AdInput look="barra" track={TRACKS[0][1]} value={hexToHsv(value).h} min={0} max={360} ppu={1} dec={0} onGrab={() => {}} onStart={begin} onChange={h => set(hsvToHex(h, 100, 100))} />)
      : look === 'roda' ? <InlineColorWheel value={value} begin={begin} set={set} />
      : <View>
          <RNTouchableOpacity onPress={() => setOpen(true)} style={{ height: 36, width: '100%', borderRadius: 10, backgroundColor: value, borderWidth: 2, borderColor: C.line }} />
          {open ? <ColorModal value={value} begin={begin} onPick={set} onClose={() => setOpen(false)} /> : null}
        </View>;
  }
  return (
    <View onTouchStart={fxSel ? () => fxSel.select(c.id) : undefined} style={{ marginTop: 10, gap: 6 }}>
      <RNText style={{ color: fxSel && fxSel.id === c.id ? '#C9A97F' : C.white, fontSize: 12 }}>{c.label}{c.type === 'slider' ? `: ${Number(value).toFixed(2)}` : ''}</RNText>
      {body}
    </View>
  );
};

// compila antes de salvar; devolve o erro ou null
const uxCheck = (code, list) => {
  try {
    if (Platform.OS === 'web') {
      const g = document.createElement('canvas').getContext('webgl');
      const x = g.createShader(g.FRAGMENT_SHADER);
      g.shaderSource(x, adGlsl(code, list)); g.compileShader(x);
      return g.getShaderParameter(x, g.COMPILE_STATUS) ? null : g.getShaderInfoLog(x);
    }
    if (!Sk) return 'Instale o Skia para validar o código no celular.';
    return Sk.Skia.RuntimeEffect.Make(adSksl(code, list)) ? null : 'O código não compilou.';
  } catch (e) { return String(e.message || e); }
};

const UX_RESERVED = [...AD_UNIFORMS, 'mode', 'acTex', 'acOut', 'luminanceWeighting', 'cg', 'cga', 'cgb', 'cgc', 'cgs', 'cgm', 'cgh', 'cgGrade', 'img', 'center', 'amount', 'power', 'la', 'lb', 'lc', 'chan', 'gain', 'rgbg', 'fx', 'meu', 'pick', 'cor', 'uv', 'ad', 'main', 'origin', 'size', 'float', 'int', 'bool', 'if', 'for', 'return', 'v'];
const UX_CARDS = [
  ['slider', 'Slider', 'options', 'Um número para arrastar: força, tamanho.'],
  ['cor', 'Cor', 'color-palette', 'Uma cor para escolher: tinta, brilho.'],
  ['ponto', 'Ponto', 'locate', 'Um lugar na tela: centro, origem.'],
  ['chave', 'Chave', 'toggle', 'Liga ou desliga uma parte do efeito.'],
  ['lista', 'Lista', 'list', 'Escolhe entre modos.'],
];
const uxPill = (text, onPress, on) => (
  <RNTouchableOpacity key={text} onPress={onPress} style={{ paddingHorizontal: 16, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center', backgroundColor: on ? UI.accent : UI.card }}>
    <RNText style={{ color: C.white, fontWeight: '700', fontSize: 13 }}>{text}</RNText>
  </RNTouchableOpacity>
);
const uxField = (label, value, onChangeText) => (
  <View key={label} style={{ borderWidth: 1, borderColor: '#4D3A2D', borderRadius: 10, marginTop: 6 }}>
    <RNText style={{ position: 'absolute', top: -8, left: 10, paddingHorizontal: 4, backgroundColor: C.panel, color: C.gray, fontSize: 11 }}>{label}</RNText>
    <RNTextInput value={value} onChangeText={onChangeText} autoCapitalize="none" style={{ height: 48, color: '#FFFFFF', paddingHorizontal: 14 }} />
  </View>
);
const UI = { bg: C.bg, panel: C.panel, card: C.card, box: '#0F0C0A', accent: C.accent, soft: C.light };
const UI_SWATCHES = [null, C.light, C.teal, C.red, C.green, C.orange, C.white];
const LOOK_HELP = { regua: 'Régua: arraste para o lado.', barra: 'Um trilho de ponta a ponta: toque onde quer o valor.', giro: 'Um botão que gira: arraste para cima ou para a direita para aumentar.', numero: 'Só o número, com − e + do lado.' };
const xml = t => String(t).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const fxDoc = (name, cfg, code) => {
  const list = cfg.custom || [];
  const spin = (id, label, def, min, max) => `    <spinner id="${id}" label="${xml(label)}" default="${def}" min="${min}" max="${max}" />`;
  const channels = chRows(cfg).map(r => spin(r.key, r.name, (cfg[r.key] && cfg[r.key].def) ?? AD_DEFAULTS[r.key], 0, 6));
  const params = AD_SECTIONS.flatMap(([title, rows]) => [`    <!-- ${title} -->`,
    ...adRows(rows, cfg).map(r => spin(r.key, r.name, (cfg[r.key] && cfg[r.key].def) ?? AD_DEFAULTS[r.key], r.min, r.max))]);
  const mine = list.map(c => (c.type === 'slider' ? spin(c.id, c.label, c.def, c.min, c.max) : `    <${c.type} id="${c.id}" label="${xml(c.label)}" default="${c.def}" />`));
  const shader = adGlsl(`\n// <minha-etapa>\n${code}\n// </minha-etapa>`, list).replace(/;(?=uniform |float |vec2 |vec4 |gl_)/g, ';\n');
  return [`<?xml version="1.0" encoding="UTF-8" ?>`, `<effect name="${xml(cfg.title || name)}" category="color" desc="${xml(cfg.desc || '')}">`,
    '  <params>', '    <texture id="img" />', ...params, ...channels, ...mine, '  </params>', '  <shader><![CDATA[', shader, '  ]]></shader>', '</effect>'].join('\n');
};
const CODE_PARTS = /(<\/?[\w?]+|\/?>|"[^"]*"|\/\/.*$|<!--.*?-->|\b(?:float[234]?|vec[234]|uniform|return|void|if|precision|mediump|sampler2D)\b)/;
const codeColor = t => (t[0] === '"' ? C.green : t.startsWith('//') || t.startsWith('<!--') ? '#6E625A' : t[0] === '<' || t.endsWith('>') ? C.teal : C.light);
const mono = Platform.OS === 'ios' ? 'Menlo' : 'monospace';
const CodeView = ({ text }) => (
  <View>
    {text.split('\n').map((line, n) => (
      <View key={n} style={{ flexDirection: 'row' }}>
        <RNText style={{ width: 30, color: '#6E625A', fontSize: 11, fontFamily: mono }}>{n + 1}</RNText>
        <RNText style={{ flex: 1, color: C.white, fontSize: 11, lineHeight: 16, fontFamily: mono }}>
          {line.split(CODE_PARTS).map((t, i) => (i % 2 ? <RNText key={i} style={{ color: codeColor(t) }}>{t}</RNText> : t))}
        </RNText>
      </View>
    ))}
  </View>
);
// demonstração animada: o "dedo" mexe no controle e o quadro da direita reage
const SHAPES_DEMO = [['Círculo', 'ellipse'], ['Quadrado', 'square'], ['Triângulo', 'triangle'], ['Estrela', 'star'], ['Anel', 'ellipse-outline']];
const ease = p => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
// relógio no ritmo da tela (60 fps ou mais), com o tempo em segundos
const useClock = () => {
  const [t, setT] = useState(0);
  useEffect(() => {
    let id, start = null;
    const tick = now => { if (start === null) start = now; setT((now - start) / 1000); id = requestAnimationFrame(tick); };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, []);
  return t;
};
const Finger = ({ x, y, press }) => <View pointerEvents="none" style={{ position: 'absolute', left: x, top: y, marginLeft: -9, marginTop: -9, width: 18, height: 18, borderRadius: 9, backgroundColor: 'rgba(255,255,255,0.3)', borderWidth: 1.5, borderColor: C.white, transform: [{ scale: press ? 0.8 : 1 }] }} />;
// bolinha com halo suave
const Glow = ({ color, r = 9, x = 21, y = 21, power = 1 }) => {
  const id = useRef('gl' + Math.random().toString(36).slice(2)).current;
  return (
    <Svg width={42} height={42}>
      <Defs><RadialGradient id={id} cx="50%" cy="50%" r="50%">
        <Stop offset="0" stopColor={color} stopOpacity={0.8 * power} /><Stop offset="1" stopColor={color} stopOpacity={0} />
      </RadialGradient></Defs>
      <Circle cx={x} cy={y} r={r * 2.2} fill={`url(#${id})`} />
      <Circle cx={x} cy={y} r={r} fill={color} />
    </Svg>
  );
};
const arc = deg => { const a = ((deg - 90) * Math.PI) / 180; return `${(22 + 17 * Math.cos(a)).toFixed(2)} ${(22 + 17 * Math.sin(a)).toFixed(2)}`; };
const Demo = ({ type, look, color, track }) => {
  const colors = trackColors(track);
  const t = useClock();
  const [w, setW] = useState(100);
  const tint = color || C.teal;
  const v = 0.5 - 0.5 * Math.cos(t * 1.8);
  const beat = 1.2;
  const step = Math.floor(t / beat);
  const phase = (t % beat) / beat;
  const move = ease(Math.min(1, phase / 0.4)); // anda no começo e depois para
  const press = phase > 0.4 && phase < 0.6;
  const mix = (a, b) => a + (b - a) * move;
  const txt = (value, style) => <RNText style={[{ color: C.white, fontSize: 10, fontWeight: '700' }, style]}>{value}</RNText>;
  const abs = (x, y, width, height, extra) => ({ position: 'absolute', left: x, top: y, width, height, ...extra });
  let left, right;
  if (type === 'slider') {
    const x = 9 + v * (w - 18);
    const value = txt(Math.round(v * 100), { position: 'absolute', top: 0, alignSelf: 'center' });
    if (look === 'barra') {
      left = <>{value}{colors.length > 1 ? <View style={abs(0, 24, w, 8)}><Track colors={colors} /></View> : <><View style={abs(0, 25, w, 5, { borderRadius: 3, backgroundColor: C.line })} /><View style={abs(0, 25, x, 5, { borderRadius: 3, backgroundColor: tint })} /></>}<View style={abs(x - 7, 20.5, 14, 14, { borderRadius: 7, backgroundColor: C.white })} /><Finger x={x} y={28} /></>;
    } else if (look === 'giro') {
      const end = -135 + v * 270;
      left = <>
        <View style={abs(w / 2 - 30, 3, 44, 44)}>
          <Svg width={44} height={44}>
            <Path d={`M${arc(-135)} A17 17 0 1 1 ${arc(135)}`} stroke={C.line} strokeWidth={3} fill="none" strokeLinecap="round" />
            <Path d={`M${arc(-135)} A17 17 0 ${v * 270 > 180 ? 1 : 0} 1 ${arc(end + 0.1)}`} stroke={tint} strokeWidth={3} fill="none" strokeLinecap="round" />
            <Circle cx={22} cy={22} r={12} fill={C.surface2} />
            <Path d={`M22 22 L${arc(end)}`} stroke={C.white} strokeWidth={2} strokeLinecap="round" />
          </Svg>
        </View>
        {txt(Math.round(v * 100), { position: 'absolute', top: 38, left: w / 2 - 15, fontSize: 8 })}
        <Finger x={w / 2 + 28} y={40 - v * 30} />
      </>;
    } else if (look === 'numero') {
      const plus = Math.sin(t * 1.8) > 0;
      const tap = (t * 4) % 1 < 0.45;
      const key = (label, on) => <View style={{ width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: on && tap ? tint : C.surface2 }}>{txt(label, { fontSize: 13 })}</View>;
      left = <>
        <View style={abs(0, 15, w, 20, { flexDirection: 'row', justifyContent: 'center', gap: 5 })}>
          {key('−', !plus)}<View style={{ width: 42, height: 20, borderRadius: 6, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' }}>{txt(v.toFixed(1).replace('.', ','))}</View>{key('+', plus)}
        </View>
        <Finger x={w / 2 + (plus ? 36 : -36)} y={27} press={tap} />
      </>;
    } else {
      const offset = (v * 70) % 7;
      left = <>{value}
        {Array.from({ length: Math.ceil(w / 7) }, (_, n) => { const px = n * 7 + 7 - offset; return <View key={n} style={abs(px, 21, 1.2, 13, { backgroundColor: C.light, opacity: Math.max(0, 1 - Math.abs(px - w / 2) / (w / 2)) })} />; })}
        <View style={abs(w / 2 - 1, 16, 2.5, 23, { borderRadius: 2, backgroundColor: tint })} />
        <Finger x={w / 2 + (0.5 - v) * w * 0.6} y={40} />
      </>;
    }
    right = <Glow color={tint} r={5 + v * 7} power={0.3 + v * 0.7} />;
  } else if (type === 'cor') {
    const hues = [265, 340, 40, 150, 200, 20];
    const at = n => hsvToHex(hues[n % 6], 60, 100);
    const col = look === 'faixa' ? hsvToHex(v * 330, 70, 100) : move > 0.5 ? at(step) : at(step + 5);
    if (look === 'faixa') {
      left = <><View style={abs(0, 21, w, 8)}><Track colors={TRACKS[0][1].split('|')} /></View><View style={abs(v * (w - 14), 18, 14, 14, { borderRadius: 7, borderWidth: 2, borderColor: C.white, backgroundColor: col })} /><Finger x={7 + v * (w - 14)} y={25} /></>;
    } else if (look === 'paleta') {
      const cell = w / 6;
      left = <>{hues.map((_, n) => <View key={n} style={abs(n * cell + 1, 25 - cell / 2 + 1, cell - 2, cell - 2, { borderRadius: 4, backgroundColor: at(n) })} />)}<Finger x={mix(((step + 5) % 6 + 0.5) * cell, (step % 6 + 0.5) * cell)} y={25} press={press} /></>;
    } else if (look === 'roda') {
      // mesmo desenho da roda real: o marcador desliza pelo disco
      const hue = (t * 70) % 360, sat = 0.55 + 0.3 * Math.sin(t * 1.7), a = (hue * Math.PI) / 180;
      const x = w / 2 - 8 + 23 * sat * Math.cos(a), y = 25 + 23 * sat * Math.sin(a);
      const full = hsvToHex(hue, sat * 100, 100);
      left = <>
        <View style={abs(w / 2 - 31, 2, 46, 46)}><WheelDisc size={46} /></View>
        <View style={abs(w / 2 + 23, 2, 7, 46, { borderRadius: 4, backgroundColor: full })} />
        <View style={abs(x - 5, y - 5, 10, 10, { borderRadius: 5, borderWidth: 2, borderColor: C.white })} />
        <Finger x={x + 4} y={y + 6} />
      </>;
    } else {
      left = <><View style={abs(w / 2 - 21, 10, 42, 30, { borderRadius: 9, borderWidth: 2, borderColor: C.white, backgroundColor: col })} /><Finger x={w / 2} y={25} press={press} /></>;
    }
    right = <Glow color={look === 'roda' ? hsvToHex((t * 70) % 360, (0.55 + 0.3 * Math.sin(t * 1.7)) * 100, 100) : col} r={press ? 11 : 9} />;
  } else if (type === 'ponto') {
    const px = 0.5 + 0.4 * Math.sin(t * 1.5);
    const py = 0.5 + 0.38 * Math.sin(t * 2.1 + 1);
    const pad = w - 34;
    const numbers = <View style={abs(look === 'numeros' ? 0 : pad + 6, 12, look === 'numeros' ? w : 28, 30, { alignItems: 'center' })}>{txt(px.toFixed(2).replace('.', ','))}{txt(py.toFixed(2).replace('.', ','))}</View>;
    left = look === 'numeros' ? numbers : <>
      <View style={abs(0, 2, pad, 46, { borderRadius: 8, backgroundColor: C.surface2, overflow: 'hidden' })}>
        {[1, 2, 3].map(n => <View key={'v' + n} style={abs((pad * n) / 4, 0, 1, 46, { backgroundColor: C.line })} />)}
        {[1, 2].map(n => <View key={'h' + n} style={abs(0, (46 * n) / 3, pad, 1, { backgroundColor: C.line })} />)}
        <View style={abs(px * pad, 0, 1, 46, { backgroundColor: tint, opacity: 0.7 })} />
        <View style={abs(0, py * 46, pad, 1, { backgroundColor: tint, opacity: 0.7 })} />
        <View style={abs(px * pad - 4, py * 46 - 4, 8, 8, { borderRadius: 4, backgroundColor: tint })} />
      </View>
      <Finger x={px * pad} y={2 + py * 46} />
      {numbers}
    </>;
    right = <Glow color={tint} r={5} x={8 + px * 26} y={8 + py * 26} />;
  } else if (type === 'chave') {
    const on = step % 2 === 0;
    const k = on ? move : 1 - move;
    const label = txt(on ? 'Ligado' : 'Desligado', { position: 'absolute', left: 46, top: 18 });
    if (look === 'botao') {
      left = <><View style={abs(w / 2 - 36, 13, 72, 24, { borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? tint : C.surface2, transform: [{ scale: press ? 0.94 : 1 }] })}>{txt(on ? 'Ligado' : 'Desligado')}</View><Finger x={w / 2 + 24} y={30} press={press} /></>;
    } else if (look === 'caixinha') {
      left = <><View style={abs(8, 14, 22, 22, { borderRadius: 5, borderWidth: 2, borderColor: on ? tint : C.gray, backgroundColor: on ? tint : 'transparent', alignItems: 'center', justifyContent: 'center' })}>{on ? <RNIonicons name="checkmark" size={16} color={C.bg} /> : null}</View>{label}<Finger x={25} y={31} press={press} /></>;
    } else {
      left = <><View style={abs(2, 15, 40, 20, { borderRadius: 10, backgroundColor: k > 0.5 ? tint : C.surface2 })} /><View style={abs(5 + k * 20, 18, 14, 14, { borderRadius: 7, backgroundColor: C.white })} />{label}<Finger x={12 + k * 20} y={28} press={press} /></>;
    }
    right = on
      ? <><Glow color={tint} r={6} power={k} /><View style={{ position: 'absolute', transform: [{ rotate: `${t * 40}deg` }] }}><RNIonicons name="sunny-outline" size={32} color={tint} /></View></>
      : <Glow color={C.gray} r={6} power={0} />;
  } else {
    const items = SHAPES_DEMO.slice(0, look === 'fichas' ? 5 : 3);
    const n = step % items.length;
    const prev = (step + items.length - 1) % items.length;
    if (look === 'lado') {
      const cell = w / 3;
      const pill = mix(prev, n) * cell;
      left = <>
        <View style={abs(0, 14, w, 22, { borderRadius: 11, backgroundColor: C.surface2 })} />
        <View style={abs(pill, 14, cell, 22, { borderRadius: 11, backgroundColor: tint })} />
        {items.map(([label], m) => <View key={label} style={abs(m * cell, 14, cell, 22, { alignItems: 'center', justifyContent: 'center' })}>{txt(label, { fontSize: 7, color: m === n ? C.bg : C.white })}</View>)}
        <Finger x={pill + cell / 2} y={29} press={press} />
      </>;
    } else if (look === 'fichas') {
      const cell = w / 3;
      const spot = m => [(m % 3 + 0.5) * cell, m < 3 ? 14 : 36];
      left = <>
        {items.map(([label], m) => <View key={label} style={abs(spot(m)[0] - cell / 2 + 1, spot(m)[1] - 9, cell - 2, 18, { borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: m === n && move > 0.6 ? tint : C.surface2 })}>{txt(label, { fontSize: 7, color: m === n && move > 0.6 ? C.bg : C.white })}</View>)}
        <Finger x={mix(spot(prev)[0], spot(n)[0])} y={mix(spot(prev)[1], spot(n)[1]) + 3} press={press} />
      </>;
    } else {
      left = <>
        <View style={abs(0, 12, w, 26, { borderRadius: 8, backgroundColor: C.surface2, alignItems: 'center', justifyContent: 'center' })}>{txt(items[n][0])}</View>
        <View style={abs(w - 24, 16, 18, 18, { borderRadius: 9, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' })}><RNIonicons name="caret-down" size={10} color={tint} /></View>
        <Finger x={w - 15} y={25} press={phase < 0.2} />
      </>;
    }
    right = <View style={{ transform: [{ scale: 0.6 + 0.4 * move }] }}><RNIonicons name={items[n][1]} size={28} color={tint} /></View>;
  }
  return (
    <View pointerEvents="none" style={{ flexDirection: 'row', gap: 8, borderRadius: 12, backgroundColor: UI.box, padding: 8, alignItems: 'center' }}>
      <View style={{ flex: 1, height: 50 }} onLayout={e => setW(e.nativeEvent.layout.width || 100)}>{left}</View>
      <View style={{ width: 42, height: 42, borderRadius: 10, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>{right}</View>
    </View>
  );
};

const uxNum = (t, d) => { const n = parseFloat(String(t == null ? '' : t).replace(',', '.')); return Number.isFinite(n) ? n : d; };
const uxBuild = dlg => {
  const type = dlg.type, look = dlg.look || UX_LOOKS[type][0][0];
  const min = uxNum(dlg.min, 0), max = Math.max(min + 0.01, uxNum(dlg.max, 1));
  const options = (dlg.options || 'Um|Dois').split('|').filter(Boolean);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const def = {
    slider: clamp(uxNum(dlg.def, max), min, max),
    chave: uxNum(dlg.def, 0) ? 1 : 0,
    lista: clamp(Math.round(uxNum(dlg.def, 0)), 0, options.length - 1),
    cor: /^#[0-9a-f]{6}$/i.test(dlg.def || '') ? dlg.def.toUpperCase() : '#FFFFFF',
    ponto: [clamp(uxNum(dlg.dx, 0.5), 0, 1), clamp(uxNum(dlg.dy, 0.5), 0, 1)],
  }[type];
  const id = (dlg.id || '').trim();
  return { id, type, label: dlg.label || id, labelEn: (dlg.labelEn || '').trim(), min, max, options, def, look, color: dlg.color, track: dlg.track, section: (dlg.section || '').trim() };
};

const uxIdOk = (id, list) => /^[a-zA-Z]\w*$/.test(id) && !id.includes('__') && !id.startsWith('gl_') && !UX_RESERVED.includes(id) && !(id in AD_DEFAULTS) && !list.some(x => x.id === id);
// controle novo já vem com id e padrão preenchidos
const uxBlank = (type, title, list) => {
  const base = { slider: 'valor', cor: 'tinta', ponto: 'centro', chave: 'ligar', lista: 'modo' }[type];
  let id = base;
  for (let n = 2; list.some(x => x.id === id); n += 1) id = base + n;
  return { isNew: true, type, title, id, def: { slider: '0.5', cor: '#FFFFFF', chave: '0', lista: '0' }[type], min: '0', max: '1' };
};
const uxEdit = c => ({ ...c, isCustom: true, title: c.label, def: String(c.def), min: String(c.min), max: String(c.max), options: (c.options || ['Um', 'Dois']).join('|'), dx: String((c.def || [])[0] ?? 0.5), dy: String((c.def || [])[1] ?? 0.5) });

// janela de configuração do controle (usada pelo AdjHidden+ e pela Camada de ajuste)
const UxDialog = ({ dlg, setDlg, onDone, children }) => {
  const set = key => t => setDlg({ ...dlg, [key]: t });
  return (
    <RNView style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'center', padding: 24 }]}>
      <RNScrollView style={{ flexGrow: 0, maxHeight: '90%', borderRadius: 26, backgroundColor: UI.panel }} contentContainerStyle={{ padding: 18, gap: 12 }} keyboardShouldPersistTaps="handled">
        <RNText style={{ color: C.white, fontSize: 20 }}>{dlg.isNew ? `Novo controle: ${dlg.title}` : dlg.isCustom ? dlg.title : dlg.type === 'lista' ? 'Lista' : 'Slider'}</RNText>
        {dlg.isNew ? uxField('Id (o nome no código)', dlg.id || '', set('id')) : <RNText style={{ color: C.gray, fontSize: 12 }}>Id no código: {dlg.key || dlg.id}</RNText>}
        {dlg.key ? uxField('Rótulo', dlg.name, set('name')) : uxField('Rótulo', dlg.label || '', set('label'))}
        {!dlg.key ? uxField('Rótulo em inglês', dlg.labelEn || '', set('labelEn')) : null}
        {dlg.type === 'lista' && !dlg.key ? uxField('Opções, separadas por |', dlg.options ?? 'Um|Dois', set('options')) : null}
        {dlg.type === 'ponto'
          ? <View style={{ flexDirection: 'row', gap: 8 }}><View style={{ flex: 1 }}>{uxField('X (0 a 1)', dlg.dx ?? '0.5', set('dx'))}</View><View style={{ flex: 1 }}>{uxField('Y (0 a 1)', dlg.dy ?? '0.5', set('dy'))}</View></View>
          : uxField(dlg.type === 'cor' ? 'Padrão (#RRGGBB)' : dlg.type === 'chave' ? 'Padrão (1 ligado, 0 desligado)' : dlg.type === 'lista' ? (dlg.key ? 'Padrão (0=R 1=G 2=B 3=A 4=Y 5=zero 6=um)' : 'Padrão (número da opção, começa em 0)') : 'Padrão', dlg.def ?? '', set('def'))}
        {dlg.type === 'slider' ? <View style={{ flexDirection: 'row', gap: 8 }}><View style={{ flex: 1 }}>{uxField('Mínimo', dlg.min ?? '0', set('min'))}</View><View style={{ flex: 1 }}>{uxField('Máximo', dlg.max ?? '1', set('max'))}</View></View> : null}
        <RNText style={{ color: C.gray, fontSize: 12 }}>Aparência no painel</RNText>
        <Demo type={dlg.type} look={dlg.look || UX_LOOKS[dlg.type][0][0]} color={dlg.color} track={dlg.track} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {UX_LOOKS[dlg.type].map(([id, t]) => uxPill(t, () => set('look')(id), (dlg.look || UX_LOOKS[dlg.type][0][0]) === id))}
        </View>
        {dlg.type === 'slider' ? <RNText style={{ color: C.gray, fontSize: 11 }}>{LOOK_HELP[dlg.look || 'regua']}</RNText> : null}
        {dlg.type === 'slider' && dlg.look === 'barra' ? (
          <>
            {uxField('Cores do trilho (opcional, separadas por |)', dlg.track || '', set('track'))}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{TRACKS.map(([t, v]) => uxPill(t, () => set('track')(v), (dlg.track || '') === v))}</View>
          </>
        ) : null}
        <RNText style={{ color: C.gray, fontSize: 12 }}>Cor de destaque deste controle</RNText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {UI_SWATCHES.map(color => (color ? (
            <RNTouchableOpacity key={color} onPress={() => set('color')(color)} style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: color, borderWidth: dlg.color === color ? 3 : 0, borderColor: UI.accent }} />
          ) : <View key="padrao">{uxPill('Padrão', () => set('color')(null), !dlg.color)}</View>))}
        </View>
        {!dlg.key ? uxField('Seção (controles com a mesma seção ficam juntos)', dlg.section || '', set('section')) : null}
        {dlg.error ? <RNText style={{ color: C.red, fontSize: 12 }}>{dlg.error}</RNText> : null}
        {children}
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
          {uxPill('Cancelar', () => setDlg(null))}
          {uxPill('Pronto', onDone, true)}
        </View>
      </RNScrollView>
    </RNView>
  );
};

const FxPeek = ({ name, layer, onClose, onApply }) => {
  const [saved, persist] = useAdCfg();
  const [work, setWork] = useState(null); // mudanças ainda não salvas
  const cfg = work || saved;
  const save = next => setWork(next);
  // restaurar e apagar valem na hora: no rascunho e no que está salvo
  const revert = change => { persist(change(saved)); if (work) setWork(change(work)); };
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState('controles');
  const [draft, setDraft] = useState(null);
  const [msg, setMsg] = useState('');
  const [dlg, setDlg] = useState(null); // controle aberto na janela
  const [before, setBefore] = useState(false);
  const [sample, setSample] = useState(false);
  const [favs, toggleFav] = useFxFavs();
  const list = cfg.custom || [];
  const doc = draft == null ? fxDoc(name, cfg, cfg.code || UX_DEFAULT) : draft;
  const [typing, setTyping] = useState(false);
  const params = name === AD_NAME ? fxParams([{ name, cfg, params: adDefs(cfg) }]) : name === CA_NAME ? fxParams([{ name }]) : null;
  const hasImage = !!layer && layer.type === 'image';
  const onImage = hasImage && !sample;
  const preview = size => (params
    ? <PeekImage key={onImage ? 'img' : 'sample'} size={size} uri={onImage ? layer.uri : AD_SAMPLE} params={params} before={before} setBefore={setBefore} /> : null);
  const put = (key, patch) => save({ ...cfg, [key]: { ...cfg[key], ...patch } });
  const move = (rows, i, d) => {
    const next = [...rows];
    if (!next[i + d]) return;
    [next[i], next[i + d]] = [next[i + d], next[i]];
    save(next.reduce((o, r, n) => ({ ...o, [r.key]: { ...o[r.key], ord: n } }), { ...cfg }));
  };
  const copy = () => {
    if (Platform.OS === 'web') navigator.clipboard.writeText(doc).then(() => setMsg('Código copiado.')).catch(() => setMsg('Não deu para copiar.'));
    else Share.share({ message: doc });
  };
  const store = () => {
    if (draft == null) { persist(cfg); setWork(null); setMsg('Salvo.'); return true; }
    const m = draft.match(/\/\/ <minha-etapa>\n([\s\S]*?)\n\/\/ <\/minha-etapa>/);
    const error = m ? uxCheck(m[1], list) : 'Mantenha as marcas <minha-etapa> no shader.';
    if (error) { setTab('codigo'); setMsg(error); return false; }
    const next = { ...cfg, code: m[1] };
    const un = t => t.replace(/&lt;/g, '<').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    for (const [, id, label, def, min, max] of draft.matchAll(/<spinner id="(\w+)" label="([^"]*)" default="([^"]*)" min="([^"]*)" max="([^"]*)"/g)) {
      const v = { def: Number(def), min: Number(min), max: Number(max) };
      if (!Object.values(v).every(Number.isFinite)) continue;
      if (id in AD_DEFAULTS) next[id] = { ...next[id], ...v, name: un(label) };
      else next.custom = (next.custom || []).map(c => (c.id === id ? { ...c, ...v, label: un(label) } : c));
    }
    persist(next); setWork(null); setDraft(null); setTyping(false); setMsg('Salvo.'); return true;
  };
  const done = () => {
    if (dlg.isNew || dlg.isCustom) {
      const c = uxBuild(dlg);
      if (dlg.isNew && !uxIdOk(c.id, list)) {
        setDlg({ ...dlg, error: 'Esse id não pode ser usado. Use letras e números, sem repetir.' }); return;
      }
      save({ ...cfg, custom: dlg.isNew ? [...list, c] : list.map(x => (x.id === c.id ? c : x)) });
    } else {
      put(dlg.key, { name: (dlg.name || '').trim(), def: dlg.type === 'lista' ? uxBuild(dlg).def : uxNum(dlg.def, null), min: uxNum(dlg.min, null), max: uxNum(dlg.max, null), look: dlg.look, color: dlg.color, track: dlg.track });
    }
    setDlg(null);
  };
  const open = r => setDlg({ key: r.key, type: 'slider', name: r.name, hidden: r.hidden, track: r.track, def: String((cfg[r.key] && cfg[r.key].def) ?? AD_DEFAULTS[r.key]), min: String(r.min), max: String(r.max), look: r.look, color: r.color });
  const openCustom = c => setDlg(uxEdit(c));
  const remove = () => {
    const rest = list.filter(x => x.id !== dlg.id);
    const drop = c => ({ ...c, custom: (c.custom || []).filter(x => x.id !== dlg.id) });
    if (uxCheck(cfg.code || UX_DEFAULT, rest) || uxCheck(saved.code || UX_DEFAULT, drop(saved).custom)) { setDlg({ ...dlg, error: 'O código ainda usa este controle. Restaure o código antes de apagar.' }); return; }
    revert(drop); setDlg(null);
  };
  const rowCard = (title, sub, onPress, right) => (
    <RNTouchableOpacity key={sub} onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 16, padding: 12, marginBottom: 6, borderRadius: 14, backgroundColor: UI.card }}>
      <View style={{ flex: 1 }}>
        <RNText style={{ color: C.white, fontWeight: '700' }}>{title}</RNText>
        <RNText style={{ color: C.gray, fontSize: 11, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' }}>{sub}</RNText>
      </View>
      {right}
    </RNTouchableOpacity>
  );

  return (
    <RNModal visible transparent animationType="fade" onRequestClose={dlg ? () => setDlg(null) : editing ? () => setEditing(false) : onClose}>
      {!editing ? (
        <RNView style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', padding: 28 }}>
          <RNView style={{ borderRadius: 26, backgroundColor: UI.panel, padding: 16, gap: 10, borderWidth: 1, borderColor: C.line }}>
            {params ? (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {hasImage ? uxPill('Na imagem', () => setSample(false), onImage) : null}
                {uxPill('Amostra', () => setSample(true), !onImage)}
              </View>
            ) : null}
            {preview('100%')}
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <RNText style={{ flex: 1, color: C.white, fontSize: 17, fontWeight: '800' }}>{(name === AD_NAME && cfg.title) || fxLabel(name)}</RNText>
              <RNIonicons accessibilityLabel="Favoritar" name={favs.includes(name) ? 'star' : 'star-outline'} size={24} color={favs.includes(name) ? '#E8C15A' : C.gray} onPress={() => toggleFav(name)} />
            </View>
            <RNText style={{ color: UI.soft, fontSize: 12, fontWeight: '700' }}>Cor</RNText>
            {name === AD_NAME ? <RNText style={{ color: C.white, fontSize: 13 }}>{cfg.desc || AD_DESC}</RNText> : null}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>{uxPill('Fechar', onClose)}</View>
              <View style={{ flex: 1 }}>{uxPill('Aplicar', () => onApply(cfg), true)}</View>
            </View>
            {name === AD_NAME ? (
              <RNText onPress={() => setEditing(true)} style={{ color: UI.soft, textAlign: 'center', fontWeight: '700', padding: 8 }}>Editar controles e código</RNText>
            ) : null}
          </RNView>
        </RNView>
      ) : (
        <RNView style={{ flex: 1, backgroundColor: UI.bg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, paddingTop: 44, backgroundColor: UI.panel }}>
            <RNIonicons name="arrow-back" size={22} color={C.white} onPress={() => setEditing(false)} />
            <RNText numberOfLines={1} style={{ flex: 1, color: C.white, fontSize: 16, fontWeight: '800' }}>{fxLabel(name)}</RNText>
            <RNText onPress={copy} style={{ color: UI.soft, fontWeight: '700' }}>Copiar</RNText>
            <RNText onPress={store} style={{ color: UI.soft, fontWeight: '700' }}>Salvar</RNText>
            {uxPill('Aplicar', () => {
              if (draft == null) { onApply(cfg); return; }
              setTab('codigo'); setMsg('Você editou o código: toque em Salvar antes de aplicar.');
            }, true)}
          </View>
          {preview(220)}
          <View style={{ flexDirection: 'row', gap: 8, padding: 10 }}>
            {uxPill('Código', () => setTab('codigo'), tab === 'codigo')}
            {uxPill('Controles', () => setTab('controles'), tab === 'controles')}
          </View>
          {msg ? <RNText style={{ color: UI.soft, fontSize: 12, paddingHorizontal: 12, paddingBottom: 6 }}>{msg}</RNText> : null}
          <RNScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 12, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
            {tab === 'codigo' ? (
              <>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
                  <RNText onPress={() => setTyping(!typing)} style={{ color: UI.soft, fontWeight: '700' }}>{typing ? 'Ver com cores' : 'Editar código'}</RNText>
                  <RNText onPress={() => { setDraft(null); revert(c => ({ ...c, code: UX_DEFAULT })); setMsg('Minha etapa voltou ao original.'); }} style={{ color: C.red, fontWeight: '700' }}>Restaurar minha etapa</RNText>
                </View>
                {typing ? (
                  <>
                    <RNText style={{ color: C.gray, fontSize: 11, marginBottom: 6 }}>Ao salvar, valem os valores de spinner e o trecho entre as marcas minha-etapa.</RNText>
                    <RNTextInput multiline value={doc} onChangeText={setDraft} autoCapitalize="none" autoCorrect={false} spellCheck={false}
                      style={{ height: 420, textAlignVertical: 'top', borderRadius: 12, backgroundColor: UI.box, color: C.white, padding: 10, fontSize: 11, fontFamily: mono }} />
                  </>
                ) : <CodeView text={doc} />}
              </>
            ) : (
              <>
                <View style={{ gap: 14, marginBottom: 14 }}>
                  {uxField('Nome', cfg.title ?? fxLabel(name), t => save({ ...cfg, title: t }))}
                  {uxField('Nome em inglês', cfg.titleEn || FX_EN[AD_NAME][0], t => save({ ...cfg, titleEn: t }))}
                  {uxField('Descrição', cfg.desc ?? AD_DESC, t => save({ ...cfg, desc: t }))}
                  {uxField('Descrição em inglês', cfg.descEn ?? FX_EN[AD_NAME][1], t => save({ ...cfg, descEn: t }))}
                </View>
                <RNText style={{ color: C.gray, fontSize: 12, marginBottom: 8 }}>Toque num controle para mudar o desenho dele no painel. As setas mudam a ordem.</RNText>
                {AD_SECTIONS.filter(([, rows]) => rows.length > 1).map(([title, rows]) => {
                  const shown = adRows(rows, cfg);
                  return (
                    <View key={title}>
                      <RNText style={{ color: UI.soft, fontWeight: '800', marginVertical: 8 }}>{title}</RNText>
                      {shown.map((r, i) => rowCard(r.name + (r.hidden ? ' (oculto)' : ''), `Slider · ${r.key}`, () => open(r), (
                        <>
                          <RNIonicons name="caret-up" size={18} color={C.gray} onPress={() => move(shown, i, -1)} />
                          <RNIonicons name="caret-down" size={18} color={C.gray} onPress={() => move(shown, i, 1)} />
                        </>
                      )))}
                    </View>
                  );
                })}
                <RNText style={{ color: UI.soft, fontWeight: '800', marginVertical: 8 }}>Canais</RNText>
                {chRows(cfg).map((r, i, all) => rowCard(r.name + (r.hidden ? ' (oculto)' : ''), `Lista · ${r.key}`,
                  () => setDlg({ ...r, type: 'lista', options: CH_OPTS.join('|'), def: String((cfg[r.key] && cfg[r.key].def) ?? AD_DEFAULTS[r.key]) }), (
                    <>
                      <RNIonicons name="caret-up" size={18} color={C.gray} onPress={() => move(all, i, -1)} />
                      <RNIonicons name="caret-down" size={18} color={C.gray} onPress={() => move(all, i, 1)} />
                    </>
                  )))}
                {adRows(AD_SECTIONS[2][1], cfg).map(r => rowCard(r.name + (r.hidden ? ' (oculto)' : ''), `Slider · ${r.key}`, () => open(r), null))}
                {list.length ? <RNText style={{ color: UI.soft, fontWeight: '800', marginVertical: 8 }}>Meus controles</RNText> : null}
                {list.map(c => rowCard(c.label, `${c.type} · ${c.id}`, () => openCustom(c), <RNIonicons name="chevron-forward" size={18} color={C.gray} />))}
                <RNText style={{ color: C.gray, marginVertical: 10 }}>Adicionar</RNText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {UX_CARDS.map(([type, title, icon, text]) => (
                    <RNTouchableOpacity key={type} onPress={() => setDlg(uxBlank(type, title, list))} style={{ width: '48%', padding: 12, borderRadius: 16, backgroundColor: UI.card, gap: 6 }}>
                      <Demo type={type} />
                      <RNText style={{ color: C.white, fontWeight: '800' }}>+ {title}</RNText>
                      <RNText style={{ color: C.gray, fontSize: 11 }}>{text}</RNText>
                    </RNTouchableOpacity>
                  ))}
                </View>
              </>
            )}
          </RNScrollView>
          {dlg ? (
            <UxDialog dlg={dlg} setDlg={setDlg} onDone={done}>
              {dlg.key ? (
                <>
                  <RNText onPress={() => { put(dlg.key, { hidden: !dlg.hidden }); setDlg(null); }} style={{ color: C.red, fontWeight: '700' }}>{dlg.hidden ? 'Mostrar este controle' : 'Remover este controle do painel'}</RNText>
                  <RNText onPress={() => { revert(c => ({ ...c, [dlg.key]: {} })); setDlg(null); }} style={{ color: UI.soft, fontWeight: '700' }}>Restaurar este controle</RNText>
                </>
              ) : dlg.isCustom ? <RNText onPress={remove} style={{ color: C.red, fontWeight: '700' }}>Apagar este controle</RNText> : null}
            </UxDialog>
          ) : null}
        </RNView>
      )}
    </RNModal>
  );
};

const AD_DESC = 'Cansado de escolher sempre o mesmo efeito? Agora há uma solução.';
const AD_SAMPLE = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient></defs>' +
  ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5', '#8e24aa'].map((c, i) => `<rect x="${i * 100}" width="100" height="400" fill="${c}"/>`).join('') +
  '<circle cx="300" cy="200" r="110" fill="#e0ac8a"/><rect y="400" width="600" height="200" fill="url(#g)"/></svg>');

let favCache = [];
const favSubs = new Set();
const useFxFavs = () => {
  const [favs, setFavs] = useState(favCache);
  useEffect(() => {
    favSubs.add(setFavs);
    AsyncStorage.getItem('dzx_fx_favnames').then(v => { if (v) { favCache = JSON.parse(v); setFavs(favCache); } }).catch(() => {});
    return () => { favSubs.delete(setFavs); };
  }, []);
  const toggle = n => {
    favCache = favCache.includes(n) ? favCache.filter(x => x !== n) : [n, ...favCache];
    favSubs.forEach(f => f(favCache));
    AsyncStorage.setItem('dzx_fx_favnames', JSON.stringify(favCache)).catch(() => {});
  };
  return [favs, toggle];
};

// prévia: segure para ver o antes
const PeekImage = ({ uri, params, before, setBefore, size }) => (
  <RNTouchableOpacity activeOpacity={1} onPressIn={() => setBefore(true)} onPressOut={() => setBefore(false)} style={{ width: size, aspectRatio: 1, alignSelf: 'center' }}>
    <ChromaView uri={uri} on={!(before && params && params.__passes)} params={before && !(params && params.__passes) ? { ...CA_DEFAULTS, amount: 0, ...AD_DEFAULTS } : params} />
    <RNText style={{ position: 'absolute', bottom: 6, alignSelf: 'center', color: C.white, fontSize: 11, backgroundColor: 'rgba(0,0,0,0.6)', paddingHorizontal: 8, borderRadius: 8 }}>Segure para ver o antes</RNText>
  </RNTouchableOpacity>
);

const fxSecHead = (title, open, onPress, n) => (
  <RNTouchableOpacity onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 14, paddingHorizontal: 12, marginHorizontal: -8, backgroundColor: '#17120E', borderBottomWidth: 2, borderBottomColor: '#2B2420' }}>
    <RNIonicons name={open ? 'chevron-down' : 'chevron-forward'} size={16} color="#27B3C6" />
    <RNText style={{ color: G3_UI.text, fontSize: 14, fontWeight: 'bold' }}>{title}</RNText>
    <RNText style={{ color: C.gray, fontSize: 11 }}>{n === 1 ? '1 ajuste' : n + ' ajustes'}</RNText>
  </RNTouchableOpacity>
);

const AdjControls = ({ effect, begin, set }) => {
  const p = { ...AD_DEFAULTS, ...effect.params };
  const [open, setOpen] = useState(null);
  const [active, setActive] = useFxActive('expo');
  const [saved] = useAdCfg();
  const cfg = effect.cfg || saved;
  // sem seção, o controle criado vai para Canais
  const secOf = c => {
    const name = (c.section || '').trim();
    const known = AD_SECTIONS.find(([t]) => t.toLowerCase() === name.toLowerCase());
    return known ? known[0] : name || 'Canais';
  };
  const mine = title => (cfg.custom || []).filter(c => secOf(c) === title)
    .map(c => <UxControl key={c.id} c={c} value={uxValue(c, p)} begin={begin} set={v => set({ [c.id]: v })} />);
  const box = { borderBottomWidth: 1.5, borderBottomColor: '#4A3D34', alignItems: 'center', justifyContent: 'center' };
  return (
    <View style={{ paddingHorizontal: 8, paddingBottom: 8, borderRadius: 14, backgroundColor: 'transparent' }}>
      {AD_SECTIONS.map(([title, rows]) => (
        <View key={title}>
          {fxSecHead(title, open === title, () => setOpen(open === title ? null : title), (title === 'Canais' ? chRows(cfg).filter(r => !r.hidden).length : 0) + adRows(rows, cfg).filter(r => !r.hidden).length + mine(title).length)}
          {open === title && title === 'Canais' && chRows(cfg).filter(r => !r.hidden).map(r => (
            <UxControl key={r.key} c={{ type: 'lista', label: r.name, options: CH_OPTS, look: r.look, color: r.color }} value={p[r.key]} begin={begin} set={v => set({ [r.key]: v })} />
          ))}
          {open === title && adRows(rows, cfg).filter(r => !r.hidden).map(({ key, name, min, max, ppu, dec, unit, look, color, track }) => {
            const turns = key === 'hue' && p.hue > 360 ? Math.floor(p.hue / 360) : 0;
            return (
              <View key={key} style={g3Row}>
                <RNTouchableOpacity onPress={() => setActive(key)}><G3Label text={name} active={active === key} /></RNTouchableOpacity>
                <AdInput look={look} color={color} track={track} value={p[key]} min={min} max={max} ppu={ppu} dec={dec} active={active === key}
                  onGrab={() => setActive(key)} onStart={begin} onChange={v => set({ [key]: v })} />
                <NumBox label={name} value={p[key]} min={min} max={max} dec={dec} onOpen={() => setActive(key)} onSet={v => { begin(); set({ [key]: v }); }} style={[box, { width: 66, height: 44 }]}>
                  {turns ? <RNText style={{ color: C.gray, fontSize: 9 }}>{turns}× +</RNText> : null}
                  <RNText style={{ color: C.white, fontSize: 13 }}>{(p[key] - turns * 360).toFixed(dec).replace('.', ',') + unit}</RNText>
                </NumBox>
              </View>
            );
          })}
          {open === title && mine(title)}
        </View>
      ))}
      {[...new Set((cfg.custom || []).map(secOf))].filter(t => !AD_SECTIONS.some(([x]) => x === t)).map(title => (
        <View key={title}>
          {fxSecHead(title, open === title, () => setOpen(open === title ? null : title), mine(title).length)}
          {open === title && mine(title)}
        </View>
      ))}
    </View>
  );
};

// Miniatura do AdjHidden+: metade esquerda "antes" (cinza), metade direita "depois" (cor)
const AdThumb = ({ size }) => (
  <Svg width={size} height={size} viewBox="0 0 100 100">
    <Defs>
      <LinearGradient id="adsky" x1="0" y1="0" x2="0" y2="1">
        <Stop offset="0" stopColor="#5B9BE8" />
        <Stop offset="1" stopColor="#F29A45" />
      </LinearGradient>
      <LinearGradient id="adgray" x1="0" y1="0" x2="0" y2="1">
        <Stop offset="0" stopColor="#8E8E8E" />
        <Stop offset="1" stopColor="#B4B4B4" />
      </LinearGradient>
    </Defs>
    <Rect width="50" height="100" fill="url(#adgray)" />
    <Rect x="50" width="50" height="100" fill="url(#adsky)" />
    <Circle cx="50" cy="38" r="20" fill="#E8B48C" opacity="0.85" />
    {['#E53935', '#FB8C00', '#FDD835', '#43A047', '#1E88E5', '#8E24AA'].map((c, i) => (
      <Rect key={c} x={(i * 100) / 6} y="64" width={100 / 6 + 0.5} height="36" fill={i < 3 ? ['#555555', '#8A8A8A', '#C4C4C4'][i] : c} />
    ))}
    <Rect x="49.2" width="1.6" height="100" fill="#FFFFFF" />
  </Svg>
);
const AL_CODE = `<?xml version='1.0' encoding='UTF-8' ?>
<effect
    id="com.alightcreative.effects.adjustment_layer"
    name="Adjustment Layer"
    desc="Captures the background into the layer, allowing subsequent effects (like Shake) to transform the background content."
    category="color"
    tags="color,composite,adjustment,background"
    thumb="thumb/adjustmentlayer.webp">

    <params>
        <texture id="inputImg" srcType="content" />
        <texture id="comp" srcType="comp" />
    </params>

    <shader type="fragment" precision="high"><![CDATA[
        void main(){
            // Use local UV coordinates (acLayerNorm) which are built-in.
            // This maps the full screen background to the 0-1 range of this layer.
            // When the layer is transformed (moved/scaled/shaken), the coordinates move with it.
            vec4 bg = texture2DCv(comp.texture, acLayerNorm);
            gl_FragColor = bg;
        }
    ]]></shader>

</effect>`;

let alCfgCache = {};
AsyncStorage.getItem('dzx_fxui_al').then(raw => { if (raw) alCfgCache = JSON.parse(raw); }).catch(() => {});
const useAlCfg = () => {
  const [cfg, setCfg] = useState(alCfgCache);
  useEffect(() => {
    AsyncStorage.getItem('dzx_fxui_al').then(raw => { if (raw) { alCfgCache = JSON.parse(raw); setCfg(alCfgCache); } }).catch(() => {});
  }, []);
  const save = next => { alCfgCache = next; setCfg(next); AsyncStorage.setItem('dzx_fxui_al', JSON.stringify(next)).catch(() => {}); };
  return [cfg, save];
};

// tamanho original da foto ou do vídeo (para a captura ocupar exatamente a área da camada)
const useMediaSize = (uri, isVideo) => {
  const [dim, setDim] = useState(null);
  useEffect(() => {
    let alive = true;
    const done = (w, h) => alive && w && h && setDim({ w, h });
    setDim(null);
    let clean = () => {};
    if (!isVideo) Image.getSize(uri, done, () => {});
    else if (Platform.OS === 'web') {
      const v = document.createElement('video');
      v.onloadedmetadata = () => done(v.videoWidth, v.videoHeight);
      v.src = uri;
    } else {
      const pl = createVideoPlayer({ uri });
      const sub = pl.addListener('sourceLoad', e => {
        const t = e.availableVideoTracks && e.availableVideoTracks[0];
        if (t) done(t.size.width, t.size.height);
      });
      clean = () => { sub.remove(); pl.release(); };
    }
    return () => { alive = false; clean(); };
  }, [uri, isVideo]);
  return dim;
};

const AdjustmentNode = ({ layer, below, look, transform, backgroundColor }) => {
  const [box, setBox] = useState({ w: 0, h: 0 });
  const dim = useMediaSize(layer.uri, layer.type === 'video');
  const r = caFit(box, dim ? dim.w : box.w || 1, dim ? dim.h : box.h || 1);
  return (
    <RNView pointerEvents="none" style={[StyleSheet.absoluteFill, look, { transform }]}
      onLayout={e => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {r.w > 0 ? (
        <RNView style={{ position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h, overflow: 'hidden', backgroundColor }}>
          <RNView style={{ position: 'absolute', left: (r.w - box.w) / 2, top: (r.h - box.h) / 2, width: box.w, height: box.h, transform: [{ scaleX: r.w / box.w }, { scaleY: r.h / box.h }] }}>
            {below}
          </RNView>
        </RNView>
      ) : null}
    </RNView>
  );
};

// capas no estilo "antes | depois"
const coverSvg = (size, id, sky, ball, bars, gray, badge, extra) => (
  <Svg width={size} height={size} viewBox="0 0 100 100">
    <Defs>
      {sky.map((c, i) => <LinearGradient key={i} id={id + 's' + i} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={c[0]} /><Stop offset="1" stopColor={c[1]} /></LinearGradient>)}
      {gray.map((c, i) => <LinearGradient key={i} id={id + 'g' + i} x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={c[0]} /><Stop offset="1" stopColor={c[1]} /></LinearGradient>)}
    </Defs>
    <Rect width="50" height="55" fill={`url(#${id}s0)`} />
    <Rect x="50" width="50" height="55" fill={`url(#${id}s1)`} />
    <Path d="M50 22 A17 17 0 0 0 50 56 Z" fill={ball[0]} />
    <Path d="M50 22 A17 17 0 0 1 50 56 Z" fill={ball[1]} />
    {bars.map((c, i) => <Rect key={i} x={i * 12.5} y={i === 3 || i === 4 ? 56 : 55} width="12.6" height={i === 3 || i === 4 ? 29 : 30} fill={c} />)}
    <Rect y="85" width="50" height="15" fill={`url(#${id}g0)`} />
    <Rect x="50" y="85" width="50" height="15" fill={`url(#${id}g1)`} />
    {extra}
    <Rect x="49.4" width="1.2" height="100" fill="#E8E8E8" />
    {badge ? <G>
    <Rect x="2.5" y="2.5" width={badge[3] || 18} height="10" rx="2.5" fill={badge[2]} />
    <SvgText x={2.5 + (badge[3] || 18) / 2} y="10" fill={badge[1]} fontSize="7" fontWeight="bold" textAnchor="middle">{badge[0]}</SvgText>
    </G> : null}
  </Svg>
);
const CgThumb = ({ size }) => coverSvg(size, 'cg',
  [['#4A8FE0', '#F6C27C'], ['#4A7AB5', '#C9A06E']], ['#E2A886', '#D2987A'],
  ['#E53935', '#43A047', '#1E88E5', '#FDD835', '#D32F2F', '#388E3C', '#1976D2', '#E0BE35'],
  [['#000000', '#808080'], ['#858585', '#E8E8E8']], null,
  <G>
    {Array.from({ length: 420 }, (_, i) => <Rect key={i} x={50 + ((i * 37) % 997) / 20} y={((i * 613) % 1009) / 10.1} width="0.9" height="0.9" fill={i % 2 ? '#FFFFFF' : '#000000'} opacity="0.28" />)}
    <Circle cx="89" cy="89" r="7.5" fill="#000000" opacity="0.55" />
    <Path d="M87 85.5 L93 89 L87 92.5 Z" fill="#FFFFFF" />
  </G>);
const LutThumb = ({ size }) => coverSvg(size, 'lut',
  [['#E39150', '#74C0F4'], ['#B0A08C', '#8CF0FF']], ['#83A8E0', '#8FD3FF'],
  ['#3339E0', '#46A043', '#E58A1A', '#33D6FF', '#525FB8', '#5C9E72', '#AC8F5C', '#66FFFF'],
  [['#000000', '#808080'], ['#8A9098', '#A8C8D4']], null);

// capa do Arithmetic: o lado direito é a arte com ADD 128 (o padrão do efeito)
const ArThumb = ({ size }) => (
  <Image source={require('./arithmetic.jpg')} style={{ width: size, height: size }} resizeMode="cover" />
);

// capa: antes (preto e branco) e depois (o efeito), com a arte do app
const CzThumb = ({ size }) => (
  <Image source={require('./bcc_colorize.jpg')} style={{ width: size, aspectRatio: 1 }} resizeMode="cover" />
);

const useCgCfg = () => {
  const [cfg, setCfg] = useState(cgCfgCache);
  useEffect(() => {
    AsyncStorage.getItem('dzx_fxui_cg').then(raw => { if (raw) { cgCfgCache = JSON.parse(raw); setCfg(cgCfgCache); } }).catch(() => {});
  }, []);
  const save = next => { cgCfgCache = next; setCfg(next); AsyncStorage.setItem('dzx_fxui_cg', JSON.stringify(next)).catch(() => {}); };
  return [cfg, save];
};

const AlThumb = ({ size }) => (
  <Svg width={size} height={size} viewBox="0 0 100 100">
    <Rect width="100" height="100" fill="#07140F" />
    {[24, 12, 0].map((dy, i) => (
      <Path key={dy} d={`M50 ${22 + dy} L84 ${40 + dy} L50 ${58 + dy} L16 ${40 + dy} Z`} fill={i === 2 ? '#1FE0A0' : 'none'} fillOpacity={0.35} stroke="#2BF0B0" strokeWidth={2.5} strokeOpacity={0.4 + i * 0.3} />
    ))}
  </Svg>
);

const AL_COLORS = [null, C.teal, C.orange, C.red, C.green, C.light, C.white];

const G3_NAME = 'Gradiente 3 cores';
// nome e descrição em inglês (textos originais de cada efeito)
const FX_EN = {
  [G3_NAME]: ['3 Color Gradient+', 'Amazing New Extra FX from the Modder'],
  [AL_NAME]: ['Adjustment Layer', 'Captures the background into the layer, allowing subsequent effects (like Shake) to transform the background content.'],
  [CG_NAME]: ['Advanced Color Grading', 'Professional color grading with shadows, midtones, and highlights control'],
  [BC_NAME]: ['Color Balance', BC_DESC_EN],
  [BCC_NAME]: ['Basic Color Correction', BCC_DESC_EN],
  [B3_NAME]: ['Brightness and Contrast', B3_DESC_EN],
  [B4_NAME]: ['Brightness-Contrast (BCC style)', B4_DESC_EN],
  [VB_NAME]: ['Brightness and Contrast (VEGAS)', VB_DESC_EN],
  [B5_NAME]: ['Brightness / Contrast (AM)', B5_DESC_EN],
  [B2_NAME]: ['Brightness / Contrast 2', B2_DESC_EN],
  [BB_NAME]: ['Brightness / Contrast', BB_DESC_EN],
  [DV_NAME]: ['BCC DV Fixer', DV_DESC_EN],
  [BN_NAME]: ['Brightness & Contrast (AE)', BN_DESC_EN],
  [CZ_NAME]: ['BCC Colorize', "BCC's Colorize: recolors through three colors (dark, mid, light) based on luminance. APPROXIMATE."],
  [AR_NAME]: ['Arithmetic', "AE's Arithmetic: 10 exact operators between channel and value. EXACT."],
  [LUT_NAME]: ['Apply Color LUT', "After Effects' Apply Color LUT: applies a .cube LUT to the layer. AE presets carry the LUT inside them."],
  [AD_NAME]: ['AdjHidden+', "Are you tired of choosing the same effect? Now there's a solution."],
};

const AlPeek = ({ layer, onClose, onApply, name = AL_NAME }) => {
  const isCg = name === CG_NAME || name === G3_NAME;
  const isG3 = name === G3_NAME;
  const isLut = name === LUT_NAME;
  const isAr = name === AR_NAME;
  const isCz = name === CZ_NAME;
  const isDv = name === DV_NAME;
  const isBn = name === BN_NAME;
  const isBc = name === BC_NAME;
  const isBcc = name === BCC_NAME;
  const [, setB3] = useState(0);
  useEffect(() => { b3Pick = null; }, []);
  const isB3 = name === B3_NAME;
  const isB4 = name === B4_NAME;
  const isVb = name === VB_NAME;
  const isB5 = name === B5_NAME;
  const isB2 = name === B2_NAME;
  const isBb = name === BB_NAME;
  const base = isG3 ? G3_CONTROLS : isBn ? BN_CONTROLS : isBb ? bbList() : isB5 ? b5List() : isB2 ? b2List() : isB4 ? b4List() : isB3 ? b3List() : isVb ? vbList() : isBcc ? bccList() : isBc ? BC_CONTROLS : isDv ? DV_CONTROLS : isCz ? CZ_CONTROLS : isAr ? AR_CONTROLS : isCg ? CG_CONTROLS : [];
  const about = isG3 ? FX_DESC[G3_NAME] : isBn ? BN_DESC : isBb ? BB_DESC : isB5 ? B5_DESC : isB2 ? B2_DESC : isB4 ? B4_DESC : isB3 ? B3_DESC : isVb ? VB_DESC : isBcc ? BCC_DESC : isBc ? BC_DESC : isDv ? DV_DESC : isCz ? CZ_DESC : isAr ? AR_DESC : isLut ? LUT_DESC : isCg ? CG_DESC : AL_DESC;
  const code = isG3 ? G3_CODE : isBn ? BN_CODE : isBb ? BB_CODE : isB5 ? B5_CODE : isB2 ? B2_CODE : isB4 ? B4_CODE : isB3 ? B3_CODE : isVb ? VB_CODE : isBcc ? BCC_CODE : isBc ? BC_CODE : isDv ? DV_CODE : isCz ? CZ_CODE : isAr ? AR_CODE : isLut ? LUT_CODE : isCg ? CG_CODE : AL_CODE;
  const [saved, persist] = (isG3 ? useG3Cfg : isBn ? useBnCfg : isBb ? useBbCfg : isB5 ? useB5Cfg : isB2 ? useB2Cfg : isB4 ? useB4Cfg : isB3 ? useB3Cfg : isVb ? useVbCfg : isBcc ? useBccCfg : isBc ? useBcCfg : isDv ? useDvCfg : isCz ? useCzCfg : isAr ? useArCfg : isLut ? useLutCfg : isCg ? useCgCfg : useAlCfg)();
  const [work, setWork] = useState(null);
  const cfg = work || saved;
  const save = patch => setWork({ ...cfg, ...patch });
  // igual ao AdjHidden+: apagar vale na hora, no rascunho e no padrão salvo
  const erase = id => {
    const drop = c => ({ ...c, custom: (c.custom || base).filter(x => x.id !== id) });
    persist(drop(saved));
    if (work) setWork(drop(work));
  };
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState('codigo');
  const [dlg, setDlg] = useState(null); // controle aberto na janela
  const [msg, setMsg] = useState('');
  const [before, setBefore] = useState(false);
  const [favs, toggleFav] = useFxFavs();
  const hasImage = !!layer && layer.type === 'image';
  const [sample, setSample] = useState(false);
  const onImage = hasImage && !sample;
  const list = (cfg.custom || base).filter(c => c.id !== 'amountGrad');
  const title = cfg.title || fxLabel(name);
  const full = { ...cfg, custom: list };
  const removed = base.filter(b => !list.some(c => c.id === b.id));
  // restaurar: volta ao original na hora, no rascunho e no padrão salvo
  const restore = items => {
    const back = c => {
      const now = c.custom || base;
      const next = now.map(x => items.find(b => b.id === x.id) || x);
      return { ...c, custom: [...next, ...items.filter(b => !now.some(x => x.id === b.id))] };
    };
    persist(back(saved));
    if (work) setWork(back(work));
  };
  const accent = cfg.accent || UI.soft;
  const preview = size => (
    <View style={{ width: size, aspectRatio: 1, alignSelf: 'center', backgroundColor: '#000' }}>
      {isG3 && !onImage && !editing ? <G3Thumb size="100%" /> : isBb && !onImage && !editing ? <BbThumb size="100%" /> : isB5 && !onImage && !editing ? <B5Thumb size="100%" /> : isB2 && !onImage && !editing ? <B2Thumb size="100%" /> : isB4 && !onImage && !editing ? <B4Thumb size="100%" /> : isB3 && !onImage && !editing ? <B3Thumb size="100%" /> : isVb && !onImage && !editing ? <VbThumb size="100%" /> : isBcc && !onImage && !editing ? <BccThumb size="100%" /> : isBn && !onImage && !editing ? <BnThumb size="100%" /> : isBc && !onImage && !editing ? <BcThumb size="100%" /> : isDv && !onImage && !editing ? <DvThumb size="100%" /> : isCz && !onImage && !editing ? <CzThumb size="100%" /> : isCg || isAr || isCz || isDv || isBc || isBcc || isB3 || isB4 || isVb || isB5 || isB2 || isBb || isBn
        ? <PeekImage uri={onImage ? layer.uri : AD_SAMPLE} params={fxParams([{ name, cfg: full, params: isB3 && b3Pick ? b3Pick : undefined }])} before={before} setBefore={setBefore} size="100%" />
        : <Image source={{ uri: onImage ? layer.uri : AD_SAMPLE }} style={StyleSheet.absoluteFill} resizeMode="contain" />}
    </View>
  );
  const copy = () => {
    if (Platform.OS === 'web') navigator.clipboard.writeText(code).then(() => setMsg('Código copiado.')).catch(() => setMsg('Não deu para copiar.'));
    else Share.share({ message: code });
  };
  const done = () => {
    const c = uxBuild(dlg);
    if (dlg.isNew && !uxIdOk(c.id, list)) { setDlg({ ...dlg, error: 'Esse id não pode ser usado. Use letras e números, sem repetir.' }); return; }
    save({ custom: dlg.isNew ? [...list, c] : list.map(x => (x.id === c.id ? { ...x, ...c } : x)) });
    setDlg(null);
  };
  const move = (i, d) => {
    if (!list[i + d]) return;
    const next = [...list];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    save({ custom: next });
  };
  return (
    <RNModal visible transparent animationType="fade" onRequestClose={dlg ? () => setDlg(null) : editing ? () => setEditing(false) : onClose}>
      {!editing ? (
        <RNView style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'center', padding: 28 }}>
          <RNView style={{ borderRadius: 26, backgroundColor: UI.panel, padding: 16, gap: 10, borderWidth: 1, borderColor: C.line }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {hasImage ? uxPill('Na imagem', () => setSample(false), onImage) : null}
              {uxPill('Amostra', () => setSample(true), !onImage)}
            </View>
            {preview('100%')}
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <RNText style={{ flex: 1, color: C.white, fontSize: 17, fontWeight: '800' }}>{title}</RNText>
              <RNIonicons accessibilityLabel="Favoritar" name={favs.includes(name) ? 'star' : 'star-outline'} size={24} color={favs.includes(name) ? '#E8C15A' : C.gray} onPress={() => toggleFav(name)} />
            </View>
            <RNText style={{ color: accent, fontSize: 12, fontWeight: '700' }}>Cor</RNText>
            {isG3 ? null : <RNText style={{ color: C.white, fontSize: 13 }}>{cfg.desc || about}</RNText>}
            {isB3 ? <ScrollView style={{ maxHeight: 190 }}><B3Presets params={b3Pick} sample={!onImage} onPick={v => { b3Pick = v; setB3(n => n + 1); }} /></ScrollView> : null}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>{uxPill('Fechar', onClose)}</View>
              <View style={{ flex: 1 }}>{uxPill(isB3 && b3Pick ? 'Aplicar com “' + B3_PRESETS.find(x => x.v === b3Pick).name + '”' : 'Aplicar', () => onApply(full), true)}</View>
            </View>
            <RNText onPress={() => setEditing(true)} style={{ color: UI.soft, textAlign: 'center', fontWeight: '700', padding: 8 }}>Editar uma cópia do código</RNText>
          </RNView>
        </RNView>
      ) : (
        <RNView style={{ flex: 1, backgroundColor: UI.bg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, paddingTop: 44, backgroundColor: UI.panel }}>
            <RNIonicons name="arrow-back" size={22} color={C.white} onPress={() => setEditing(false)} />
            <RNText numberOfLines={1} style={{ flex: 1, color: C.white, fontSize: 16, fontWeight: '800' }}>{title}</RNText>
            <RNText onPress={copy} style={{ color: UI.soft, fontWeight: '700' }}>Copiar</RNText>
            <RNText onPress={() => { persist(full); setWork(null); setMsg('Salvo.'); }} style={{ color: UI.soft, fontWeight: '700' }}>Salvar</RNText>
            {uxPill('Aplicar', () => onApply(full), true)}
          </View>
          {preview(220)}
          <View style={{ flexDirection: 'row', gap: 8, padding: 10 }}>
            {uxPill('Código', () => setTab('codigo'), tab === 'codigo')}
            {uxPill('Controles', () => setTab('controles'), tab === 'controles')}
          </View>
          {msg ? <RNText style={{ color: UI.soft, fontSize: 12, paddingHorizontal: 12, paddingBottom: 6 }}>{msg}</RNText> : null}
          <RNScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 12, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
            {tab === 'codigo' ? <CodeView text={code} /> : (
              <>
                <View style={{ gap: 14, marginBottom: 14 }}>
                  {uxField('Nome', cfg.title ?? fxLabel(name), t => save({ title: t }))}
                  {uxField('Nome em inglês', cfg.titleEn || FX_EN[name][0], t => save({ titleEn: t }))}
                  {isG3 ? null : uxField('Descrição', cfg.desc ?? about, t => save({ desc: t }))}
                  {isG3 ? null : uxField('Descrição em inglês', cfg.descEn ?? FX_EN[name][1], t => save({ descEn: t }))}
                </View>
                <RNText style={{ color: C.gray, fontSize: 12, marginBottom: 8 }}>Cor de destaque do painel</RNText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
                  {AL_COLORS.map(color => (color ? (
                    <RNTouchableOpacity key={color} onPress={() => save({ accent: color })} style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: color, borderWidth: cfg.accent === color ? 3 : 0, borderColor: UI.accent }} />
                  ) : <View key="padrao">{uxPill('Padrão', () => save({ accent: null }), !cfg.accent)}</View>))}
                </View>
                <RNText style={{ color: C.white, fontWeight: '800', marginBottom: 6 }}>Controles</RNText>
                {list.length === 0 ? <RNText style={{ color: C.gray, fontSize: 12 }}>Nenhum controle ainda.</RNText> : null}
                {list.map((c, i) => (
                  <RNTouchableOpacity key={c.id} onPress={() => setDlg(uxEdit(c))} style={{ flexDirection: 'row', alignItems: 'center', gap: 16, padding: 12, marginTop: 6, borderRadius: 14, backgroundColor: UI.card }}>
                    <View style={{ flex: 1 }}>
                      <RNText style={{ color: C.white, fontWeight: '700' }}>{c.label}</RNText>
                      <RNText style={{ color: C.gray, fontSize: 11, fontFamily: mono }}>{`${c.type} · ${c.id}`}</RNText>
                    </View>
                    <RNIonicons name="caret-up" size={18} color={C.gray} onPress={() => move(i, -1)} />
                    <RNIonicons name="caret-down" size={18} color={C.gray} onPress={() => move(i, 1)} />
                  </RNTouchableOpacity>
                ))}
                <RNText style={{ color: C.gray, marginVertical: 10 }}>Adicionar</RNText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {UX_CARDS.map(([type, name, icon, text]) => (
                    <RNTouchableOpacity key={type} onPress={() => setDlg(uxBlank(type, name, list))} style={{ width: '48%', padding: 12, borderRadius: 16, backgroundColor: UI.card, gap: 6 }}>
                      <Demo type={type} />
                      <RNText style={{ color: C.white, fontWeight: '800' }}>+ {name}</RNText>
                      <RNText style={{ color: C.gray, fontSize: 11 }}>{text}</RNText>
                    </RNTouchableOpacity>
                  ))}
                </View>
                <RNText style={{ color: C.gray, fontSize: 11, marginTop: 10 }}>{isCg || isAr || isCz || isDv || isBc || isBcc || isB3 || isB4 || isVb || isB5 || isB2 || isBb || isBn ? 'Controles novos aparecem no painel, mas não alteram a imagem: o código do efeito não os usa.' : 'Os controles aparecem no painel da camada, mas ainda não alteram a imagem.'}</RNText>
                {removed.length ? <RNText onPress={() => restore(removed)} style={{ color: UI.soft, fontWeight: '700', paddingVertical: 12 }}>Restaurar controles removidos ({removed.length})</RNText> : null}
              </>
            )}
          </RNScrollView>
          {dlg ? (
            <UxDialog dlg={dlg} setDlg={setDlg} onDone={done}>
              {dlg.isCustom ? <RNText onPress={() => { erase(dlg.id); setDlg(null); }} style={{ color: C.red, fontWeight: '700' }}>Apagar este controle</RNText> : null}
              {dlg.isCustom && base.some(b => b.id === dlg.id) ? <RNText onPress={() => { restore(base.filter(b => b.id === dlg.id)); setDlg(null); }} style={{ color: UI.soft, fontWeight: '700' }}>Restaurar este controle</RNText> : null}
            </UxDialog>
          ) : null}
        </RNView>
      )}
    </RNModal>
  );
};

const FX_DESC = {
  [AL_NAME]: AL_DESC,
  [CG_NAME]: CG_DESC,
  [LUT_NAME]: 'Aplica um LUT .cube à camada',
  [AR_NAME]: AR_DESC,
  [CZ_NAME]: CZ_DESC,
  [DV_NAME]: DV_DESC,
  [BN_NAME]: BN_DESC,
  [BC_NAME]: BC_DESC,
  [BCC_NAME]: BCC_DESC,
  [B3_NAME]: B3_DESC,
  [B4_NAME]: B4_DESC,
  [VB_NAME]: VB_DESC,
  [B5_NAME]: B5_DESC,
  [B2_NAME]: B2_DESC,
  [BB_NAME]: BB_DESC,
  [G3_NAME]: 'Novo efeito extra incrível, feito pelo modder.',
  [G4_NAME]: 'Quatro cores posicionadas na imagem.',
  [LN_NAME]: 'Colore conforme a posição de cada ponto.',
  [CA_NAME]: 'Separa o vermelho e o azul nas bordas.',
  [AD_NAME]: 'Ajusta luz, cores e canais.',
};
const FxThumb = ({ name, size }) => (
  name === BN_NAME ? <BnThumb size={size} /> : name === BB_NAME ? <BbThumb size={size} /> : name === B5_NAME ? <B5Thumb size={size} /> : name === B2_NAME ? <B2Thumb size={size} /> : name === B3_NAME ? <B3Thumb size={size} /> : name === B4_NAME ? <B4Thumb size={size} /> : name === VB_NAME ? <VbThumb size={size} /> : name === BCC_NAME ? <BccThumb size={size} /> : name === BC_NAME ? <BcThumb size={size} /> : name === DV_NAME ? <DvThumb size={size} /> : name === CZ_NAME ? <CzThumb size={size} /> : name === AR_NAME ? <ArThumb size={size} /> : name === LUT_NAME ? <LutThumb size={size} /> : name === CG_NAME ? <CgThumb size={size} /> : name === AL_NAME ? <AlThumb size={size} /> : name === AD_NAME ? <AdThumb size={size} /> : name === CA_NAME ? <CaThumb size={size} /> : name === LN_NAME ? <LnThumb size={size} /> : name === G4_NAME ? <G4Thumb size={size} /> : <G3Thumb size={size} />
);
// bolinha preta transparente com o nome da categoria
const FxTag = ({ text }) => (
  <RNView pointerEvents="none" style={{ position: 'absolute', left: 5, bottom: 5, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.55)' }}>
    <RNText style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '800' }}>{text}</RNText>
  </RNView>
);

const FxSheet = ({ onClose, onExpand, onPick, onPeek }) => {
  const { width, height } = useWindowDimensions();
  const [cat, setCat] = useState('cor');
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  // Layout igual ao BlurrApp: abas fixas no topo e grade de efeitos que rola na vertical
  const list = (q ? Object.values(FX_NAMES).flat() : FX_NAMES[cat] || []).filter(n => fxLabel(n).toLowerCase().includes(q));
  const COLS = 4;
  const GAP = 8;
  const PAD = 10;
  const tile = Math.floor((width - PAD * 2 - GAP * (COLS - 1)) / COLS);
  const button = (name, label, onPress) => (
    <RNTouchableOpacity accessibilityLabel={label} onPress={onPress} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
      <RNIonicons name={name} size={21} color="#C9A97F" />
    </RNTouchableOpacity>
  );
  return (
    <RNView style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: Math.round(Math.min(Math.max(height * 0.42, 300), 380)), zIndex: 60, elevation: 30, backgroundColor: '#181412', borderTopLeftRadius: 22, borderTopRightRadius: 22, borderTopWidth: 1, borderColor: '#2B2420' }}>
      <RNView style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#4D3A2D', marginTop: 8 }} />
      <RNView style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6 }}>
        {button('search', 'Buscar', () => { setSearching(!searching); setQuery(''); })}
        <RNScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }}>
          {FX_TILES.map(c => (
            <RNTouchableOpacity key={c.id} onPress={() => { setCat(c.id); setQuery(''); }} style={{ paddingHorizontal: 10, paddingVertical: 10, borderBottomWidth: 2, borderColor: cat === c.id && !q ? '#27B3C6' : 'transparent' }}>
              <RNText style={{ color: cat === c.id && !q ? '#F5F0E8' : '#A89A91', fontWeight: '700', fontSize: 13 }}>{c.name}</RNText>
            </RNTouchableOpacity>
          ))}
        </RNScrollView>
        {button('grid-outline', 'Ver em grade', onExpand)}
        {button('close', 'Fechar', onClose)}
      </RNView>
      {searching && (
        <RNTextInput autoFocus value={query} onChangeText={setQuery} placeholder="Buscar efeito" placeholderTextColor="#A89A91"
          style={{ marginHorizontal: 10, marginBottom: 4, height: 38, borderRadius: 10, backgroundColor: '#0C0B0A', color: '#F5F0E8', paddingHorizontal: 12 }} />
      )}
      <RNScrollView
        style={{ flex: 1 }}
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: GAP, rowGap: 12, paddingHorizontal: PAD, paddingTop: 8, paddingBottom: 28 }}
      >
        {list.map(name => (
          <RNTouchableOpacity key={name} onPress={() => onPick(name)} onLongPress={() => onPeek(name)} style={{ width: tile, alignItems: 'center', gap: 4 }}>
            <RNView style={{ width: tile, height: tile, borderRadius: 12, backgroundColor: '#2B2420', overflow: 'hidden' }}>
              <FxThumb name={name} size={tile} />
              <FxTag text={FX_TILES.find(c => FX_NAMES[c.id]?.includes(name))?.name} />
            </RNView>
            <RNText numberOfLines={1} style={{ alignSelf: 'stretch', color: '#F5F0E8', fontSize: 12, fontWeight: '700' }}>{fxLabel(name)}</RNText>
            {name === G3_NAME ? null : <RNText numberOfLines={2} ellipsizeMode="tail" style={{ alignSelf: 'stretch', color: '#A89A91', fontSize: 11, lineHeight: 15, height: 30 }}>{name === AD_NAME ? AD_DESC : FX_DESC[name]}</RNText>}
          </RNTouchableOpacity>
        ))}
        {list.length === 0 && <RNText style={{ color: '#A89A91', padding: 14 }}>Nada aqui ainda.</RNText>}
      </RNScrollView>
    </RNView>
  );
};

const EffectsBrowser = ({ visible, onClose, onPick, onPeek, children }) => {
  const [openCat, setOpenCat] = useState(null);
  const [layout, setLayout] = useState('grid');
  useEffect(() => {
    AsyncStorage.getItem('dzx_fx_layout').then(v => v && setLayout(v)).catch(() => {});
  }, []);
  const changeLayout = v => {
    setLayout(v);
    AsyncStorage.setItem('dzx_fx_layout', v).catch(() => {});
  };
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState('all');
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [saved, setSaved] = useState({ recent: [], favs: [] });
  useEffect(() => {
    AsyncStorage.getItem('dzx_fx_saved')
      .then(v => v && setSaved(JSON.parse(v)))
      .catch(() => {});
  }, []);
  const store = next => {
    setSaved(next);
    AsyncStorage.setItem('dzx_fx_saved', JSON.stringify(next)).catch(() => {});
  };
  const [favNames] = useFxFavs();
  const byId = ids => ids.map(id => FX_TILES.find(c => c.id === id)).filter(Boolean);
  const pool = tab === 'recent' ? byId(saved.recent) : tab === 'favs' ? byId(saved.favs) : FX_TILES;
  const shown = pool.filter(c => c.name.toLowerCase().includes(query.trim().toLowerCase()));
  const recent = byId(saved.recent);
  const open = c => {
    store({ ...saved, recent: [c.id, ...saved.recent.filter(id => id !== c.id)].slice(0, 4) });
    if (FX_NAMES[c.id]) setOpenCat(c);
    else Alert.alert(c.name, 'Os efeitos desta categoria serão adicionados na próxima etapa.');
  };
  const toggleFav = c =>
    store({ ...saved, favs: saved.favs.includes(c.id) ? saved.favs.filter(id => id !== c.id) : [...saved.favs, c.id] });
  const tileW = (Math.min(width, 600) - 3) / 2;
  const tileH = Math.round(tileW * 0.3);
  const icon = (name, label, onPress, color = '#F5F0E8') => (
    <RNTouchableOpacity accessibilityLabel={label} onPress={onPress} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
      <RNIonicons name={name} size={25} color={color} />
    </RNTouchableOpacity>
  );
  if (layout === 'sheet') {
    return <>{visible ? <FxSheet onClose={onClose} onPick={onPick} onPeek={onPeek} onExpand={() => changeLayout('grid')} /> : null}{children}</>;
  }
  return (
    <RNModal visible={visible} animationType="slide" onRequestClose={openCat ? () => setOpenCat(null) : onClose}>
      <RNView style={{ flex: 1, backgroundColor: '#0C0B0A', alignItems: 'center' }}>
        <RNView style={{ width: '100%', flexDirection: 'row', alignItems: 'center', backgroundColor: '#181412', paddingHorizontal: 6, paddingTop: Platform.OS === 'web' ? 10 : 40, paddingBottom: 10 }}>
          {icon('close', 'Fechar', onClose)}
          <RNView style={{ width: 88 }} />
          <RNView style={{ flex: 1, alignItems: 'center' }}>
            <RNText numberOfLines={1} adjustsFontSizeToFit style={{ color: '#F5F0E8', fontSize: 16, fontWeight: '800' }}>Navegador de efeito</RNText>
            <RNText style={{ color: '#A89A91', fontSize: 12 }}>{FX_COUNT} {FX_COUNT === 1 ? 'efeito' : 'efeitos'}</RNText>
          </RNView>
          {icon(tab === 'favs' ? 'star' : 'star-outline', 'Favoritos', () => setTab(tab === 'favs' ? 'all' : 'favs'), tab === 'favs' ? '#C9A97F' : '#F5F0E8')}
          {icon('albums-outline', 'Modo compacto', () => changeLayout('sheet'))}
          {icon('search', 'Buscar', () => { setSearching(!searching); setQuery(''); })}
        </RNView>
        {searching && (
          <RNTextInput autoFocus value={query} onChangeText={setQuery} placeholder="Buscar categoria" placeholderTextColor="#A89A91"
            style={{ alignSelf: 'stretch', margin: 8, height: 42, borderRadius: 12, backgroundColor: '#181412', color: '#F5F0E8', paddingHorizontal: 14 }} />
        )}
        <RNView style={{ alignSelf: 'stretch', flexDirection: 'row', gap: 8, padding: 10 }}>
          {[['all', 'Todos'], ['recent', 'Recentes'], ['favs', 'Favoritos']].map(([id, label]) => (
            <RNTouchableOpacity key={id} onPress={() => setTab(id)} style={{ paddingHorizontal: 18, paddingVertical: 11, borderRadius: 24, backgroundColor: tab === id ? '#8C6A4E' : '#181412' }}>
              <RNText style={{ color: '#F5F0E8', fontWeight: '700' }}>{label}</RNText>
            </RNTouchableOpacity>
          ))}
        </RNView>
        {openCat && (
          <RNScrollView style={{ alignSelf: 'stretch', flex: 1 }} contentContainerStyle={{ padding: 10, gap: 8 }}>
            <RNTouchableOpacity onPress={() => setOpenCat(null)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8 }}>
              <RNIonicons name="chevron-back" size={20} color="#C9A97F" />
              <RNText style={{ color: '#F5F0E8', fontWeight: '800', fontSize: 16 }}>{openCat.name}</RNText>
            </RNTouchableOpacity>
            <RNView style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {FX_NAMES[openCat.id].map(name => {
                const w = Math.floor((Math.min(width, 600) - 36) / 3);
                return (
                  <RNTouchableOpacity key={name} onPress={() => { setOpenCat(null); onPick(name); }} onLongPress={() => onPeek(name)} style={{ width: w, borderRadius: 12, overflow: 'hidden', backgroundColor: '#181412', borderWidth: 1, borderColor: '#2B2420' }}>
                    <RNView style={{ width: w - 2, height: w - 2 }}>
                      <FxThumb name={name} size={w - 2} />
                      <FxTag text={openCat.name} />
                    </RNView>
                    <RNView style={{ paddingHorizontal: 9, paddingVertical: 9, gap: 4 }}>
                      <RNText numberOfLines={1} style={{ color: '#F5F0E8', fontSize: 13, fontWeight: '700' }}>{fxLabel(name)}</RNText>
                      {name === G3_NAME ? null : <RNText numberOfLines={2} ellipsizeMode="tail" style={{ alignSelf: 'stretch', color: '#A89A91', fontSize: 11, lineHeight: 15, height: 30 }}>{name === AD_NAME ? AD_DESC : FX_DESC[name]}</RNText>}
                    </RNView>
                  </RNTouchableOpacity>
                );
              })}
            </RNView>
          </RNScrollView>
        )}
        <RNScrollView style={{ alignSelf: 'stretch', display: openCat ? 'none' : 'flex' }} contentContainerStyle={{ alignItems: 'center' }}>
          {tab === 'favs' && favNames.map(n => (
            <RNTouchableOpacity key={n} onPress={() => onPick(n)} onLongPress={() => onPeek(n)} style={{ alignSelf: 'stretch', marginHorizontal: 12, marginBottom: 8, padding: 14, borderRadius: 12, backgroundColor: '#181412' }}>
              <RNText style={{ color: '#F5F0E8', fontWeight: '700' }}>★  {fxLabel(n)}</RNText>
            </RNTouchableOpacity>
          ))}
          {tab === 'all' && !query && recent.length > 0 && (
            <RNView style={{ alignSelf: 'stretch', padding: 12, gap: 10 }}>
              <RNText style={{ color: '#A89A91', fontWeight: '700' }}>◷  Usados recentemente</RNText>
              <RNView style={{ flexDirection: 'row', gap: 10 }}>
                {recent.map(c => (
                  <RNTouchableOpacity key={c.id} onPress={() => open(c)} style={{ width: 74, alignItems: 'center', gap: 6 }}>
                    <RNView style={{ width: 66, height: 66, borderRadius: 10, overflow: 'hidden', backgroundColor: '#2B2420' }}>
                      {c.img ? <Image source={c.img} style={{ width: 66, height: 66 }} resizeMode="cover" /> : null}
                    </RNView>
                    <RNText numberOfLines={2} style={{ color: '#A89A91', fontSize: 11, textAlign: 'center' }}>{c.name}</RNText>
                  </RNTouchableOpacity>
                ))}
              </RNView>
            </RNView>
          )}
          <RNView style={{ width: tileW * 2 + 3, flexDirection: 'row', flexWrap: 'wrap', gap: 3 }}>
            {shown.map(c => (
              <RNTouchableOpacity key={c.id} onPress={() => open(c)} onLongPress={() => toggleFav(c)}
                style={{ width: tileW, height: tileH, overflow: 'hidden', backgroundColor: FX_COLORS[c.id] || '#2B2420', alignItems: 'center', justifyContent: 'center' }}>
                {c.img ? <Image source={c.img} style={{ position: 'absolute', width: tileW, height: tileH }} resizeMode="cover" /> : null}
                {c.img ? <RNView style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(12,11,10,0.45)' }} /> : null}
                <RNText style={{ color: '#FFFFFF', fontSize: 17, fontWeight: '800', textShadowColor: '#000', textShadowRadius: 4 }}>{c.name}</RNText>
                <RNText style={{ position: 'absolute', right: 8, bottom: 4, color: '#D8CFC8', fontSize: 12, fontWeight: '700' }}>{(FX_NAMES[c.id] || []).length}</RNText>
                {saved.favs.includes(c.id) ? <RNText style={{ position: 'absolute', left: 8, top: 4, color: '#C9A97F' }}>★</RNText> : null}
              </RNTouchableOpacity>
            ))}
          </RNView>
          {shown.length === 0 && !(tab === 'favs' && favNames.length) && <RNText style={{ color: '#A89A91', padding: 24 }}>Nada aqui ainda.</RNText>}
        </RNScrollView>
      </RNView>
      {children}
    </RNModal>
  );
};

// Presets da biblioteca: t vai de 0 a 1; x/y em fração da largura; scale/rotation somam ao valor atual
const FX_LIBRARY = [
  { id: 'lib-zoom', name: 'Zoom suave', kfs: { scale: [[0, 0], [1, 25]] } },
  { id: 'lib-shake', name: 'Shake', kfs: { x: [[0, 0], [0.2, -0.03], [0.4, 0.03], [0.6, -0.02], [0.8, 0.02], [1, 0]] } },
  { id: 'lib-giro', name: 'Balanço', kfs: { rotation: [[0, 0], [0.25, -6], [0.75, 6], [1, 0]] } },
];

// ===== Efeito Cor: Gradiente de 3 cores =====

// XML do app de referência, sem alterações
const G3_CODE = String.raw`<?xml version='1.0' encoding='UTF-8' ?>
<effect
    id="com.alightcreative.3colorgrad"
    name="3 Color Gradient+"
    desc="Amazing New Extra FX from the Modder"
    category="color" 
    tags="color"
    thumb="thumb/3color.webp"
    experimental="false">

    <params>
        <texture id="inputImg" srcType="content" />
        <!-- <texture id="black" srcType="image" src="textures/black.png" /> -->
        <color id="color1" default="#FFFF00FF" label="First Color" alpha="true" />
        <color id="color2" default="#00000000" label="Middle Color" alpha="true" />
        <color id="color3" default="#FF00FFFF" label="End Color" alpha="true" />
        <!-- <selector id="amountGrad" style="radio" default="1" label="Amount"> -->
            <!-- <choice label="2 COLOR" value="0" /> -->
            <!-- <choice label="3 COLOR" value="1" /> -->
        <!-- </selector> -->
        <spinner id="progressa" label="FirstCol Step" default="0.5" min="0.01" max="2.0" step="0.01" type="percent" ticks="0.5" snap="0.5"/>
        <spinner id="progressb" label="EndCol Step" default="0.5" min="0.01" max="2.0" step="0.01" type="percent" ticks="0.5" snap="0.5"/>
        <spinner id="offsetx" label="Offset" default="0.0" min="-1000.0" max="1000.0" step="1.0" type="integer" ticks="0" snap="0"/>
        <spinner id="scale" default="1.0" min="0.1" max="5.0" step="0.01" label="Scale" type="percent" />
        <spinner id="alpha" default="1.0" min="0.0" max="1.0" step="0.01" label="Alpha" type="percent" />
        <spinner id="angle" default="0.0" min="-3600" max="3600" ticks="-180,-135,-90,-45,-30,-15,0,15,30,45,90,135,180" label="Rotate" step="0.5" type="angle" />
        <spinner id="bright" default="1.0" min="1.0" max="3.0" step="0.01" label="Thickness" type="percent" />
        <!-- <slider id="alphab" default="0.0" min="0.0" max="1.0" step="0.01" label="Alpha Blend" type="percent" /> -->
        <selector id="blendMode" style="dropdown" default="0" label="@am:string/effect_param_blendmode">
            <choice label="NORMAL" value="0" />
            <choice label="MULTIPLY" value="1" />
            <choice label="SCREEN" value="2" />
            <choice label="OVERLAY" value="3" />
            <choice label="COLOR" value="4" />
            <choice label="LIGHTEN" value="5" />
            <choice label="LIGHTEN COLOR" value="13" />
            <choice label="COLOR DODGE" value="6" />
            <choice label="COLOR BURN" value="7" />
            <choice label="LINEAR DODGE" value="8" />
            <choice label="LINEAR BURN" value="9" />
            <choice label="LINEAR LIGHT" value="10" />
            <choice label="DARKEN" value="11" />
            <choice label="DARKEN COLOR" value="12" />
            <choice label="SOFT LIGHT" value="14" />
            <choice label="SOFT OVERLAY" value="15" />
            <choice label="HARD LIGHT" value="16" />
            <choice label="VIVID LIGHT" value="21" />
            <choice label="PIN LIGHT" value="22" />
            <choice label="HUE" value="17" />
            <choice label="DIFFERENT" value="18" />
            <choice label="LUMINANCE" value="19" />
            <choice label="SATURATION" value="20" />
            <choice label="DIVIDE" value="23" />
            <choice label="SUBSTRACT" value="24" />
        </selector>
        <spinner id="alphab" default="1.0" min="0.0" max="1.0" step="0.01" label="Alpha Blend" type="percent" />
        <section text="MOD BY SATRIYA ID" />

    </params>
    
    <shader type="fragment" precision="high"><![CDATA[
    
    vec4 newLayer( vec4 a, vec4 b) {
    return a * (1. - b.a) + b;
    }
    
    mat2 rot2m(float a){
        
	float s = sin(a);
	float c = cos(a);
	
	return mat2(c, -s, s, c);
    }
    
    vec2 l2s( vec2 v ) {
        return (vec4(v,0.,1.)*acLayerToScreen).xy;
    }
    
   #define fragCoord gl_FragCoord
    
   /////////////////////////
        const vec3 luminanceWeighting = vec3(0.2126, 0.7152, 0.0722);
   
        vec3 hsv2rgb(vec3 c)
        {
            vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
            vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
            return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
        }

        vec3 rgb2hsv(vec3 c)
        {
            vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
            vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
            vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));

            float d = q.x - min(q.w, q.y);
            float e = 1.0e-10;
            return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + e)), d / (q.x + e), q.x);
        }
   
   /////////////////////////
    void main ()
    {
            
        vec4 texColor = texture2DCv(inputImg.texture,acScreenNorm);
        vec4 texColorX = vec4(0.0,0.0,0.0,1.0) * texColor.a;
        
        vec2 satriyaid;
        // if (adaptive) { 
        // satriyaid = acScreenNorm; 
        // }
        // else { 
        // Camada sem tamanho (ajuste, grupo): acLayerSize 0 dava NaN e o pixel saía transparente (tela preta).
        vec2 tamanhoSeguro = max(acLayerSize, vec2(1.0));
        satriyaid = ((vec2(acScreenNorm.x,1.0-acScreenNorm.y)*acScreenSize)-acLayerCenter)/tamanhoSeguro;
        satriyaid.y*=tamanhoSeguro.y/tamanhoSeguro.x;
        // satriyaid = acLayerNorm; satriyaid -= 0.5; satriyaid += 0.5;
        // }

        satriyaid /= scale;
        satriyaid *= rot2m((0.0+angle)*0.0174533);
        satriyaid += vec2((-250.0+offsetx), 0.0)*vec2(-1.,1.)/500.;

        
        /////////////////////////
        
        // if(progressa <= 0.0) { gl_FragColor = texture2DCv(inputImg.texture,acScreenNorm); }
        // else if(progressa >= 0.0001) { 

    	vec4 fragColor;
    	
            highp mat3 rgb2yuv = mat3(
                 0.299,     0.587,    0.114,
                -0.14713,  -0.28886,  0.436,
                 0.615,    -0.51499, -0.10001
            );
            highp mat3 yuv2rgb = mat3(
                1.0,  0.0,      1.13983,
                1.0, -0.39465, -0.58060,
                1.0,  2.03211,  0.0
            );

    	
       vec4 firstColor = color1;
       vec4 middleColor = color2;
       vec4 endColor = color3;
       
          vec2 xy = satriyaid;
          // vec4 yyramp;
          // if( amountGrad==0 ) { yyramp = vec4(mix(firstColor, endColor, (xy.x - (progressa-0.5)))); }
          // else if( amountGrad==1 ) { 
          vec4 yyramp = mix(mix(firstColor, middleColor, xy.x/progressa), mix(middleColor, endColor, (xy.x - progressb)/0.5), step(0.5, xy.x)); 
          // }
          fragColor = yyramp;
        
          // const vec3 luminanceWeighting = vec3(0.2126, 0.7152, 0.0722);
            // vec4 gradmap;
            // float luminance = dot(fragColor.rgb, luminanceWeighting);
            // gradmap = mix(color1,color2,luminance)*fragColor.a;
        
    	// vec4 factorx = mix(fragColor,gradmap,alphab);
    	vec4 factor = mix(texColorX,fragColor,1.0);

        vec4 resultfinal;
        if( blendMode==0 ) {                // normal
            resultfinal = newLayer(texColor, (factor * bright)) * texColor.a;
        } else if( blendMode==1 ) {         // multiply
            factor *= bright;
            vec4 c = factor + vec4(1.)*(1.-factor.a);
            resultfinal = vec4((texColor.rgb/max(texColor.a,1e-5))*c.rgb,1.0) * texColor.a;
        } else if( blendMode==2 ) {         // screen
            factor *= bright;
            resultfinal = vec4( 1.-((1.-(texColor.rgb/max(texColor.a,1e-5)))*(1.-factor.rgb)),1.0) * texColor.a;
        } else if(blendMode==3 ) {
            factor *= bright;
            vec3 t = step(0.5,texColor.rgb);
            vec3 result =
                    t * (1. - (1.-2.*(texColor.rgb-0.5)) * (1.-factor.rgb)) +
                    (1.-t) * ((2.*texColor.rgb) * factor.rgb);
            resultfinal = vec4(result, texColor.a) * texColor.a;
        } else if(blendMode==4 ) {
            vec3 colorBlend = vec3( (texColor.rgb * rgb2yuv).r, (factor.rgb * rgb2yuv).gb) * yuv2rgb;
            resultfinal = vec4(colorBlend,texColor.a) * texColor.a;
        } else if(blendMode==5 ) {
            factor *=bright;
            resultfinal = max(factor,texColor) * texColor.a;
        } else if(blendMode==6 ) {
            factor *=bright;
            resultfinal = texColor / max(1.0-factor, vec4(1e-4)) * texColor.a;
        } else if(blendMode==7 ) {
            factor *=bright;
            resultfinal = (1. - (1.-texColor) / max(factor, vec4(1e-4))) * texColor.a;
        } else if(blendMode==8 ) {
            factor *=bright;
            resultfinal = (texColor + factor) * texColor.a;
        } else if(blendMode==9 ) {
            factor *=bright;
            resultfinal = (texColor + factor - 1.0) * texColor.a;
        } else if(blendMode==10 ) {
            vec3 t = step(0.5,factor.rgb);
            vec3 linearLight =
                    t * (texColor.rgb + 2.*(factor.rgb-0.5)) +
                    (1.-t) * (texColor.rgb + 2.*factor.rgb - 1.);
            resultfinal = vec4(linearLight,texColor.a) * texColor.a;
        } else if(blendMode==11 ) {
            factor *=bright;
            resultfinal = min(factor,texColor) * texColor.a;
        } else if(blendMode==12 ) {
            factor *=bright;
            vec3 darkenColor = length(luminanceWeighting * factor.rgb) > length(luminanceWeighting * texColor.rgb) ? texColor.rgb : factor.rgb;
            resultfinal = vec4(darkenColor,texColor.a) * texColor.a;
        } else if(blendMode==13 ) {
            factor *=bright;
            vec3 lightenColor = length(luminanceWeighting * factor.rgb) > length(luminanceWeighting * texColor.rgb) ? factor.rgb : texColor.rgb;
            resultfinal = vec4(lightenColor,texColor.a) * texColor.a;
        } else if(blendMode==14 ) {
            factor *=bright;
            vec3 t = step(0.5,factor.rgb);
            vec3 softLight =
                    t * (1. - (1.-texColor.rgb) * (1.-(factor.rgb-0.5))) +
                    (1.-t) * (texColor.rgb * (factor.rgb+0.5));
            resultfinal = vec4(softLight,texColor.a) * texColor.a;
        } else if(blendMode==15 ) {
            factor *=bright;
            vec3 t = step(0.5,texColor.rgb);
            vec3 softOver =
                    t * (1. - (1.-texColor.rgb) * (1.-(factor.rgb-0.5))) +
                    (1.-t) * (texColor.rgb * (factor.rgb+0.5));
            resultfinal = vec4(softOver,texColor.a) * texColor.a;
        } else if(blendMode==16 ) {
            factor *=bright;
            vec3 t = step(0.5,factor.rgb);
            vec3 hardLight =
                    t * (1. - (1.-texColor.rgb) * (1.-2.*(factor.rgb-0.5))) +
                    (1.-t) * (texColor.rgb * (2.*factor.rgb));
            resultfinal = vec4(hardLight,texColor.a) * texColor.a;
        } else if(blendMode==17 ) {
            factor *=bright;
            vec3 hueB = hsv2rgb(vec3(rgb2hsv(factor.rgb).r, rgb2hsv(texColor.rgb).gb));
            resultfinal = vec4(hueB,texColor.a) * texColor.a;
        } else if(blendMode==18 ) {
            factor *=bright;
            resultfinal = vec4(abs(texColor.rgb*texColor.a - factor.rgb),texColor.a);
        } else if(blendMode==19 ) {
            factor *=bright;
            vec3 lumin = vec3( (factor.rgb * rgb2yuv).r, (texColor.rgb * rgb2yuv).gb) * yuv2rgb;
            resultfinal = vec4(lumin,texColor.a) * texColor.a;
        } else if(blendMode==20 ) {
            factor *=bright;
            vec3 bot_hsv = rgb2hsv(texColor.rgb);
            vec3 satBlend = hsv2rgb(vec3(bot_hsv.r, rgb2hsv(factor.rgb).g, bot_hsv.b));
            resultfinal = vec4(satBlend,texColor.a) * texColor.a;
        } else if(blendMode==21 ) {
            factor *=bright;
            vec3 t = step(0.5,factor.rgb);
            vec3 vividLight =
                    t * (1. - (1.-texColor.rgb) * (2.*(factor.rgb-0.5))) +
                    (1.-t) * (texColor.rgb * (1.-2.*factor.rgb));
            resultfinal = vec4(vividLight,texColor.a) * texColor.a;
        } else if(blendMode==22 ) {
            factor *=bright;
            vec3 t = step(0.5,factor.rgb);
            vec3 pinLight =
                    t * (max(texColor.rgb,2.*(factor.rgb-0.5))) +
                    (1.-t) * (min(texColor.rgb,2.*factor.rgb));
            resultfinal = vec4(pinLight,texColor.a) * texColor.a;
        } else if(blendMode==23 ) {
            factor *=bright;
            resultfinal = (texColor / max(factor, vec4(1e-4))) * texColor.a;
        } else if(blendMode==24 ) {
            factor *=bright;
            resultfinal = (texColor - factor) * texColor.a;
        }

    	vec4 xnxx = mix(factor, resultfinal, alphab) * texColor.a;
    	gl_FragColor = mix(texColor, xnxx, alpha) * texColor.a;
    	// }
    }


    ]]></shader>

</effect>`;
const g3c = (id, label, def, min, max, percent) => ({ section: '', id, label, type: 'slider', def, min, max, percent });
const G3_CONTROLS = [
  { section: '', id: 'color1', label: 'First Color', type: 'cor', def: '#FF00FF', a: 1 },
  { section: '', id: 'color2', label: 'Middle Color', type: 'cor', def: '#000000', a: 0 },
  { section: '', id: 'color3', label: 'End Color', type: 'cor', def: '#00FFFF', a: 1 },
  g3c('progressa', 'FirstCol Step', 0.5, 0.01, 2, true), g3c('progressb', 'EndCol Step', 0.5, 0.01, 2, true),
  g3c('offsetx', 'Offset', 0, -1000, 1000), g3c('scale', 'Scale', 1, 0.1, 5, true), g3c('alpha', 'Alpha', 1, 0, 1, true),
  g3c('angle', 'Rotate', 0, -3600, 3600), g3c('bright', 'Thickness', 1, 1, 3, true),
  { section: '', id: 'blendMode', label: 'Modo de Mesclagem', type: 'lista', def: 0, look: 'lista',
    options: [...G3_CODE.matchAll(/<choice label="([^"]*)" value="(\d+)"/g)].slice(2).reduce((o, m) => { o[m[2]] = m[1]; return o; }, []) },
  g3c('alphab', 'Alpha Blend', 1, 0, 1, true),
];
// ordem das opções igual à do XML
const G3_MODE_LIST = [...G3_CODE.matchAll(/<choice label="([^"]*)" value="(\d+)"/g)].slice(2).map(m => [Number(m[2]), m[1]]);

// adaptação para web e celular (o XML acima continua intacto)
const G3_NUM = G3_CONTROLS.filter(c => c.id !== 'amountGrad' && c.type !== 'cor').map(c => (c.id === 'blendMode' ? 'blendModeF' : c.id));
const G3_UNI = 'uniform vec4 color1, color2, color3;uniform float ' + G3_NUM.join(', ') + ';';
const G3_BODY = G3_CODE.split('<![CDATA[')[1].split(']]>')[0]
  .replace(/\/\/.*$/gm, '').replace(/^\s*#define.*$/m, '').replace(/vec2 l2s\([\s\S]*?\n\s*\}/, '').replace(/inputImg\.texture/g, 'img')
  .replace(/void main \(\)\s*\{/, 'void main () {\n int blendMode = int(blendModeF + 0.5);\n vec2 acScreenNorm = vec2(AC_UV.x, 1.0 - AC_UV.y);\n vec2 acScreenSize = AC_SIZE; vec2 acLayerSize = AC_SIZE; vec2 acLayerCenter = AC_SIZE * 0.5;')
  // Igual ao app de referência: alpha abaixo de 1 mostra a cor como saiu (sem furar a camada) e alpha acima de 1 divide a cor.
  // Só a saída do shader é adaptada; o XML continua intacto.
  .replace(/gl_FragColor\s*=\s*([^;]+);/, 'vec4 acRaw = $1;\n vec3 acRgb = clamp(acRaw.a > 1.0 ? acRaw.rgb / acRaw.a : acRaw.rgb, 0.0, 1.0);\n gl_FragColor = vec4(acRgb, texColor.a);');
const G3_GLSL = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n' +
  'varying vec2 v;uniform sampler2D img;uniform vec2 texel;' + G3_UNI +
  'vec4 texture2DCv(sampler2D t, vec2 p) { return texture2D(t, vec2(p.x, 1.0 - p.y)); }\n' +
  G3_BODY.replace(/AC_UV/g, 'v').replace(/AC_SIZE/g, '(1.0 / texel)');
const G3_SKSL = ('uniform shader img; uniform float2 origin, size;' + G3_UNI +
  'float4 acTex(float2 p) { return float4(img.eval(origin + float2(p.x, 1.0 - p.y) * size)); }\n' + G3_BODY)
  .replace(/texture2DCv\(img,\s*/g, 'acTex(')
  .replace(/void main \(\) \{/, 'half4 main(float2 pos) { float2 uv = (pos - origin) / size; if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return half4(0.0);')
  .replace(/gl_FragColor\s*=\s*([^;]+);/, 'float4 acOut = clamp($1, 0.0, 1.0); return half4(float4(acOut.rgb * acOut.a, acOut.a));')
  .replace(/AC_UV/g, 'uv').replace(/AC_SIZE/g, 'size').replace(/highp /g, '')
  .replace(/\bvec([234])\b/g, 'float$1').replace(/\bmat([23])\b/g, 'float$1x$1');
let g3CfgCache = {};
AsyncStorage.getItem('dzx_fxui_g3').then(raw => { if (raw) g3CfgCache = JSON.parse(raw); }).catch(() => {});
const useG3Cfg = () => {
  const [cfg, setCfg] = useState(g3CfgCache);
  useEffect(() => {
    AsyncStorage.getItem('dzx_fxui_g3').then(raw => { if (raw) { g3CfgCache = JSON.parse(raw); setCfg(g3CfgCache); } }).catch(() => {});
  }, []);
  const save = next => { g3CfgCache = next; setCfg(next); AsyncStorage.setItem('dzx_fxui_g3', JSON.stringify(next)).catch(() => {}); };
  return [cfg, save];
};
const g3Uniforms = e => G3_CONTROLS.reduce((o, base) => {
  if (base.id === 'amountGrad') return o;
  const c = ((e.cfg && e.cfg.custom) || []).find(x => x.id === base.id) || base;
  const q = e.params || {};
  const x = q[base.id] ?? c.def;
  return { ...o, [base.id === 'blendMode' ? 'blendModeF' : base.id]: base.type === 'cor' ? [...uxRgb(x), q[base.id + 'A'] ?? base.a] : x };
}, {});
const G3_DEFAULTS = {
  first: '#FF00FF', middle: '#000000', middleAlpha: 0, end: '#00FFFF',
  firstStep: 50, endStep: 50, offset: 0, scale: 100, alpha: 100,
  rotate: 0, thickness: 100, blend: 'normal', alphaBlend: 100,
};
// Só os modos que o React Native / navegador suportam de verdade
const G3_BLENDS = [
  ['normal', 'Normal'], ['multiply', 'Multiplicar'], ['screen', 'Tela'], ['overlay', 'Sobrepor'],
  ['darken', 'Escurecer'], ['lighten', 'Clarear'], ['color-dodge', 'Subexposição de cor'],
  ['color-burn', 'Superexposição de cor'], ['plus-lighter', 'Adição linear'], ['soft-light', 'Luz suave'],
  ['hard-light', 'Luz direta'], ['difference', 'Diferença'], ['hue', 'Matiz'],
  ['saturation', 'Saturação'], ['color', 'Cor'], ['luminosity', 'Luminosidade'],
];
const g3Mix = (a, b, k) => '#' + [1, 3, 5].map(i => {
  const x = parseInt(a.slice(i, i + 2), 16);
  const y = parseInt(b.slice(i, i + 2), 16);
  return Math.round(x + (y - x) * k).toString(16).padStart(2, '0');
}).join('');

// Paradas do gradiente. 50% = transição linear; abaixo disso a cor do meio chega antes;
// acima, a cor da ponta domina e aparece um corte no centro.
const g3Stops = p => {
  const flat = (Math.max(0, p.thickness - 100) / 100) * 0.15; // faixa sólida da cor do meio
  const mA = p.middleAlpha / 100;
  const side = (color, step) => {
    const s = Math.max(0.001, step / 100);
    const k = 0.5 / s;
    const span = 0.5 - flat;
    return k >= 1
      ? [[0, color, 1], [(span * s) / 0.5, p.middle, mA], [0.5, p.middle, mA]]
      : [[0, color, 1], [span, g3Mix(color, p.middle, k * mA), 1 + (mA - 1) * k], [span, p.middle, mA], [0.5, p.middle, mA]];
  };
  return [
    ...side(p.first, p.firstStep),
    ...side(p.end, p.endStep).reverse().map(([t, c, o]) => [1 - t, c, o]),
  ];
};

const Gradient3Overlay = ({ uri, effects }) => {
  const [box, setBox] = useState(null);
  const [natural, setNatural] = useState(null);
  useEffect(() => {
    let alive = true;
    setNatural(null);
    if (uri) Image.getSize(uri, (w, h) => alive && setNatural({ w, h }), () => {});
    return () => { alive = false; };
  }, [uri]);

  // Área realmente ocupada pela foto (resizeMode="contain")
  let rect = null;
  if (box) {
    const k = natural ? Math.min(box.w / natural.w, box.h / natural.h) : 0;
    const w = natural ? natural.w * k : box.w;
    const h = natural ? natural.h * k : box.h;
    rect = { x: (box.w - w) / 2, y: (box.h - h) / 2, w, h, px: natural ? k : 1 };
  }

  return (
    <>
      <RNView
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
        onLayout={e => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      />
      {rect && effects.map(e => {
        if (e.name === LN_NAME) {
          const ln = { ...LN_DEFAULTS, ...e.params };
          return (
            <RNView key={e.id} pointerEvents="none" style={{ position: 'absolute', left: rect.x, top: rect.y, width: rect.w, height: rect.h }}>
              <LnSvg id={'ln' + e.id} w={rect.w} h={rect.h} opacity={ln.alpha / 100} />
            </RNView>
          );
        }
        if (e.name === G4_NAME) {
          const q4 = { ...G4_DEFAULTS, ...e.params };
          return (
            <RNView
              key={e.id}
              pointerEvents="none"
              style={{ position: 'absolute', left: rect.x, top: rect.y, width: rect.w, height: rect.h, mixBlendMode: q4.blend }}
              collapsable={false}
            >
              <G4Svg id={'g4' + e.id} w={rect.w} h={rect.h} p={q4} opacity={(q4.alpha / 100) * (q4.alphaBlend / 100)} />
            </RNView>
          );
        }
        const p = { ...G3_DEFAULTS, ...e.params };
        const a = (p.rotate * Math.PI) / 180;
        const dx = Math.cos(a);
        const dy = Math.sin(a);
        const half = (rect.w * p.scale) / 200;
        const cx = rect.w / 2 + dx * p.offset * rect.px;
        const cy = rect.h / 2 + dy * p.offset * rect.px;
        const id = 'g3' + e.id;
        return (
          <RNView
            key={e.id}
            pointerEvents="none"
            style={{ position: 'absolute', left: rect.x, top: rect.y, width: rect.w, height: rect.h, mixBlendMode: p.blend }}
            collapsable={false}
          >
            <Svg width={rect.w} height={rect.h} opacity={(p.alpha / 100) * (p.alphaBlend / 100)}>
              <Defs>
                <LinearGradient id={id} gradientUnits="userSpaceOnUse" x1={cx - dx * half} y1={cy - dy * half} x2={cx + dx * half} y2={cy + dy * half}>
                  {g3Stops(p).map(([t, c, o], i) => <Stop key={i} offset={t} stopColor={c} stopOpacity={o} />)}
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width={rect.w} height={rect.h} fill={`url(#${id})`} />
            </Svg>
          </RNView>
        );
      })}
    </>
  );
};

const G3_UI = { panel: '#181412', row: '#2B2420', chip: '#0C0B0A', green: '#C9A97F', text: '#F5F0E8' };

const G3Label = ({ text, active }) => (
  <View style={{ width: 82, minHeight: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: active ? G3_UI.chip : 'transparent' }}>
    <RNText numberOfLines={2} ellipsizeMode="tail" style={{ color: active ? G3_UI.green : G3_UI.text, fontSize: 12, textAlign: 'center' }}>{text}</RNText>
  </View>
);
const g3Row = { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 };

// painel do Advanced Color Grading: seções que abrem e fecham
const BC_MODES = [['NORMAL', ['Normal']], ['ESCURECER', ['Multiplicar', 'Escurecer', 'Cor mais escura', 'Queima de cor', 'Queima linear']],
  ['CLAREAR', ['Tela', 'Clarear', 'Cor mais clara', 'Subexposição de cores', 'Subexposição linear']],
  ['CONTRASTE', ['Sobreposição', 'Luz suave', 'Luz intensa', 'Sobreposição suave', 'Luz forte', 'Luz linear', 'Ponto de Luz']],
  ['DIFERENÇA', ['Diferença', 'Exclusão', 'Subtrair', 'Dividir']], ['COR', ['Matiz', 'Saturação', 'Cor', 'Luminância']]];
const BC_FLAT = BC_MODES.flatMap(g => g[1]);
// menu flutuante que abre PARA CIMA do botão, por cima da prévia
const UpMenu = ({ groups, value, onPick, children, style }) => {
  const anchor = useRef(null);
  const [pos, setPos] = useState(null);
  const [h, setH] = useState(0);
  const openMenu = () => anchor.current.measureInWindow((x, y, w) => { sel.current = {}; setPos({ x, y, w }); });
  const close = () => { setPos(null); setH(0); };
  // a lista abre já na opção selecionada
  const list = useRef(null);
  const sel = useRef({});
  const goSel = () => {
    const { group, item } = sel.current;
    if (group != null && item != null && list.current) list.current.scrollTo({ y: Math.max(0, group + item - 100), animated: false });
  };
  return (
    <RNView ref={anchor} collapsable={false} style={style}>
      <RNTouchableOpacity onPress={openMenu}>{children}</RNTouchableOpacity>
      {pos ? (
        <RNModal transparent visible animationType="fade" onRequestClose={close}>
          <RNView style={{ flex: 1 }} onLayout={e => setH(e.nativeEvent.layout.height)}>
            <RNTouchableOpacity activeOpacity={1} onPress={close} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
            {h ? (
              <RNView style={{ position: 'absolute', right: 12, width: Math.min(Math.max(pos.w * 0.65, 220), 300), bottom: h - pos.y + 4, maxHeight: Math.min(380, pos.y - 40), borderRadius: 12, backgroundColor: G3_UI.chip, borderWidth: 1, borderColor: G3_UI.row, overflow: 'hidden', elevation: 12 }}>
                <RNScrollView ref={list} onContentSizeChange={goSel}>
                  {groups.map(([title, items]) => (
                    <RNView key={title || '_'} onLayout={items.some(([id]) => id === value) ? e => { sel.current.group = e.nativeEvent.layout.y; goSel(); } : undefined}>
                      {title ? <RNText style={{ color: G3_UI.green, fontSize: 11, fontWeight: 'bold', paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4 }}>{title}</RNText> : null}
                      {items.map(([id, label]) => (
                        <RNTouchableOpacity key={id} onLayout={value === id ? e => { sel.current.item = e.nativeEvent.layout.y; goSel(); } : undefined} onPress={() => { onPick(id); close(); }} style={{ paddingHorizontal: 14, paddingVertical: 12, borderLeftWidth: 3, borderLeftColor: value === id ? '#27B3C6' : 'transparent', backgroundColor: value === id ? G3_UI.row : 'transparent' }}>
                          <RNText style={{ color: value === id ? '#27B3C6' : G3_UI.text, fontSize: 14 }}>{label}</RNText>
                        </RNTouchableOpacity>
                      ))}
                    </RNView>
                  ))}
                </RNScrollView>
              </RNView>
            ) : null}
          </RNView>
        </RNModal>
      ) : null}
    </RNView>
  );
};

const BcBlend = ({ value, onPick }) => (
  <UpMenu value={value} onPick={onPick} groups={BC_MODES.map(([t, m]) => [t, m.map(x => [BC_FLAT.indexOf(x), x])])}>
    <View style={[g3Row, { justifyContent: 'space-between', height: 40, paddingHorizontal: 12, borderRadius: 8, backgroundColor: G3_UI.chip }]}>
      <RNText style={{ color: G3_UI.text, fontSize: 13 }}>Mesclar</RNText>
      <RNText style={{ color: G3_UI.green, fontSize: 13, fontWeight: 'bold' }}>{BC_FLAT[value] + '  ▴'}</RNText>
    </View>
  </UpMenu>
);

// Gradiente 3 cores: mesmo menu do Balanço de cor; o número é o "value" do XML do efeito
const G3_MODE_GROUPS = [
  ['NORMAL', [[0, 'Normal']]],
  ['ESCURECER', [[1, 'Multiplicar'], [11, 'Escurecer'], [12, 'Cor mais escura'], [7, 'Queima de cor'], [9, 'Queima linear']]],
  ['CLAREAR', [[2, 'Tela'], [5, 'Clarear'], [13, 'Cor mais clara'], [6, 'Subexposição de cores'], [8, 'Subexposição linear']]],
  ['CONTRASTE', [[3, 'Sobreposição'], [14, 'Luz suave'], [16, 'Luz intensa'], [15, 'Sobreposição suave'], [21, 'Luz forte'], [10, 'Luz linear'], [22, 'Ponto de Luz']]],
  ['DIFERENÇA', [[18, 'Diferença'], [24, 'Subtrair'], [23, 'Dividir']]],
  ['COR', [[17, 'Matiz'], [20, 'Saturação'], [4, 'Cor'], [19, 'Luminância']]],
];
const G3Blend = ({ value, onPick }) => (
  <UpMenu value={value} onPick={onPick} groups={G3_MODE_GROUPS}>
    <View style={[g3Row, { justifyContent: 'space-between', height: 40, paddingHorizontal: 12, borderRadius: 8, backgroundColor: G3_UI.chip }]}>
      <RNText style={{ color: G3_UI.text, fontSize: 13 }}>Mesclar</RNText>
      <RNText style={{ color: G3_UI.green, fontSize: 13, fontWeight: 'bold' }}>{G3_MODE_GROUPS.flatMap(g => g[1]).find(m => m[0] === value)?.[1] + '  ▴'}</RNText>
    </View>
  </UpMenu>
);

// seções do Balanço de cor
const BC_SECTIONS = { temperature: 'Cor', tint: 'Cor', lift: 'Luz', gammaValue: 'Luz', gain: 'Luz', layerMix: 'Mesclagem' };

// ajuste 0/1 como no app de referência: linha do meio e um traço só; toque alterna, arraste escolhe
const BccOnOff = ({ value, active, label, onGrab, onPick }) => {
  const x0 = useRef(0);
  const line = color => ({ position: 'absolute', width: 2, borderRadius: 1, backgroundColor: color });
  return (
    <RNView accessibilityLabel={label} style={{ flex: 1, height: 40, alignItems: 'center', justifyContent: 'center' }}
      onStartShouldSetResponder={() => true}
      onResponderGrant={e => { x0.current = e.nativeEvent.pageX; onGrab(); }}
      onResponderRelease={e => { const dx = e.nativeEvent.pageX - x0.current; onPick(dx < -8 ? 1 : dx > 8 ? 0 : value ? 0 : 1); }}>
      <RNView pointerEvents="none" style={[line(active ? '#27B3C6' : '#C9A97F'), { height: 36 }]} />
      <RNView pointerEvents="none" style={[line('#6B5540'), { height: 26, transform: [{ translateX: value ? -10 : 10 }] }]} />
    </RNView>
  );
};

const CgControls = ({ effect, colorTools, begin, set, layer, time, onFxKf }) => {
  const isAr = effect.name === AR_NAME;
  const list = ((effect.cfg && effect.cfg.custom) || (isAr ? AR_CONTROLS : effect.name === CZ_NAME ? CZ_CONTROLS : effect.name === DV_NAME ? DV_CONTROLS : effect.name === BCC_NAME ? bccList() : effect.name === B3_NAME ? b3List() : effect.name === B4_NAME ? b4List() : effect.name === VB_NAME ? vbList() : effect.name === B5_NAME ? b5List() : effect.name === B2_NAME ? b2List() : effect.name === BB_NAME ? bbList() : effect.name === BN_NAME ? BN_CONTROLS : effect.name === BC_NAME ? BC_CONTROLS : effect.name === G3_NAME ? G3_CONTROLS : CG_CONTROLS)).filter(c => c.id !== 'amountGrad');
  const accent = (effect.cfg && effect.cfg.accent) || C.light;
  const secOf = c => c.section || (effect.name === BC_NAME && BC_SECTIONS[c.id]) || '';
  const sections = [...new Set(list.map(secOf))];
  const [open, setOpen] = useState(null); // começam fechadas
  const [active, setActive] = useFxActive(effect.name === VB_NAME || effect.name === BN_NAME || effect.name === BB_NAME || effect.name === B5_NAME || effect.name === B2_NAME || effect.name === B3_NAME ? 'brightness' : effect.name === B4_NAME ? 'bccBrightness' : effect.name === G3_NAME ? 'progressa' : effect.name === AR_NAME ? 'op' : effect.name === CZ_NAME ? 'midPoint' : effect.name === DV_NAME ? 'rangeFix' : effect.name === BC_NAME ? 'temperature' : effect.name === BCC_NAME ? '_use_inner_mask' : null);
  const [colorOpen, setColorOpen] = useState(null);
  const isBcc = effect.name === BCC_NAME;
  const row = c => {
    const value = uxValue(c, effect.params || {});
    const look = c.look || UX_LOOKS[c.type][0][0];
    const tint = c.color || accent;
    if (c.type === 'cor' && look === 'amostra') {
      return <G3Color key={c.id} label={c.label} value={value} open={colorOpen === c.id} onToggle={() => { setActive(c.id); setColorOpen(colorOpen === c.id ? null : c.id); }} onPick={v => set({ [c.id]: v, ...(c.a != null ? { [c.id + 'A']: 1 } : null) })} onClear={c.a != null ? () => { begin(); set({ [c.id + 'A']: 0 }); } : null} begin={begin} {...colorTools} />;
    }
    if (effect.name === G3_NAME && c.id === 'blendMode') {
      return <G3Blend key={c.id} value={value} onPick={v => { setActive(c.id); begin(); set({ blendMode: v }); }} />;
    }
    if (c.type !== 'slider') return <UxControl key={c.id} c={{ ...c, color: tint }} value={value} begin={begin} set={v => set({ [c.id]: v })} />;
    const whole = (isAr && AR_CONTROLS.some(b => b.id === c.id)) || (effect.name === BCC_NAME && /_mask$/.test(c.id)) || effect.name === BN_NAME || (effect.name === B4_NAME && (c.id === 'bccBrightness' || c.id === 'bccContrast')); // Arithmetic anda de 1 em 1
    const change = v => set({ [c.id]: whole ? Math.round(v) : v });
    const span = c.max - c.min || 1;
    return (
      <View key={c.id} style={g3Row}>
        <RNTouchableOpacity onPress={() => setActive(c.id)}><G3Label text={c.label} active={active === c.id} /></RNTouchableOpacity>
        {isBcc && whole ? (
          <BccOnOff label={c.label} value={Math.round(value)} active={active === c.id} onGrab={() => { setActive(c.id); }}
            onPick={v => { if (v !== Math.round(value)) { begin(); change(v); } }} />
        ) : (
        /* a régua precisa ficar direto na linha: dentro de outra View ela some */
        <AdInput look={look} track={c.track} color={tint} value={value} min={c.min} max={c.max} ppu={whole && span <= 1 ? TF_TICK_GAP : (c.percent ? 300 : 240) / span} dec={2} active={active === c.id}
          onGrab={() => setActive(c.id)} onStart={begin} onChange={change} />
        )}
        <NumBox label={c.label} value={value} min={c.min} max={c.max} dec={whole ? 0 : 2} scale={c.percent ? 100 : 1} onOpen={() => setActive(c.id)} onSet={v => { begin(); change(v); }}
          style={{ width: 50, height: 34, borderBottomWidth: 1.5, borderBottomColor: '#4A3D34', alignItems: 'flex-end', justifyContent: 'center' }}>
          <RNText style={{ color: C.white, fontSize: 13 }}>{effect.name === B4_NAME ? Number(value).toFixed(Math.abs(value) < 10 ? 2 : Math.abs(value) < 100 ? 1 : 0).replace('.', ',') : effect.name === BN_NAME && BN_CONTROLS.some(b => b.id === c.id) ? (value === 0 ? '0,00' : Math.abs(value) < 100 ? value.toFixed(1).replace('.', ',') : String(value)) : c.percent ? `${Math.round(value * 100)}%` : Number(value).toFixed(whole && c.id !== 'op' ? 0 : 2).replace('.', ',')}</RNText>
        </NumBox>
      </View>
    );
  };
  return (
    <View style={{ flexGrow: 1, backgroundColor: '#221C18', paddingBottom: 8 }}>
      {effect.name === B3_NAME ? <B3Chips params={effect.params} onPick={v => { begin(); set(v); }} /> : null}
      {sections.map(section => {
        const items = list.filter(c => secOf(c) === section);
        const shown = !section || open === section;
        return (
          <View key={section || '_'} style={section ? { backgroundColor: '#17120E', borderBottomWidth: 2, borderBottomColor: '#2B2420' } : { paddingHorizontal: 8 }}>
            {section ? (
              <RNTouchableOpacity onPress={() => setOpen(open === section ? null : section)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 14, paddingHorizontal: 12 }}>
                <RNIonicons name={shown ? 'chevron-down' : 'chevron-forward'} size={16} color={C.teal} />
                <RNText style={{ color: G3_UI.text, fontSize: 14, fontWeight: 'bold' }}>{section}</RNText>
                <RNText style={{ color: C.gray, fontSize: 11 }}>{items.length === 1 ? '1 ajuste' : items.length + ' ajustes'}</RNText>
              </RNTouchableOpacity>
            ) : null}
            {shown ? (
              <View style={section ? { paddingHorizontal: 6, paddingBottom: 8, backgroundColor: '#221C18' } : null}>
                {items.map(c => (c.id === 'layerMix' && (effect.name === BC_NAME || effect.name === B3_NAME || effect.name === B4_NAME || effect.name === VB_NAME) ? (
                  <View key="mesclagem">
                    <BcBlend value={(effect.params || {}).blendMode || 0} onPick={v => { begin(); set({ blendMode: v }); }} />
                    {row(c)}
                  </View>
                ) : row(c)))}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
};

// Telinha de cor única do app: usada em todas as escolhas de cor
const ColorModal = ({ value, saved = [], onPick, onClose, onSave, onEyedrop, onClear, begin }) => {
  const [tab, setTab] = useState('grid');
  const [extra, setExtra] = useState([]); // cores salvas com + quando a tela não guarda lista própria
  const { height } = useWindowDimensions();
  const started = useRef(false);
  // um único passo no desfazer para cada vez que a telinha é aberta
  const start = () => { if (!started.current) { started.current = true; if (begin) begin(); } };
  const change = v => { start(); onPick(v); };
  const current = String(value).toUpperCase();
  const colors = Array.from(new Set([...FX_SWATCHES, ...saved, ...extra].map(c => String(c).toUpperCase())));
  const head = (icon, name, onPress, on) => (
    <RNTouchableOpacity accessibilityLabel={name} onPress={onPress} style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? 'rgba(255,255,255,0.28)' : 'transparent' }}>
      <RNIonicons name={icon} size={17} color="#FFFFFF" />
    </RNTouchableOpacity>
  );
  return (
    <RNModal transparent visible animationType="fade" onRequestClose={onClose}>
      <RNView style={{ flex: 1, justifyContent: 'flex-end', alignItems: 'center', paddingBottom: Math.round(height * 0.3) }}>
        <RNTouchableOpacity accessibilityLabel="Fechar cores" activeOpacity={1} onPress={onClose} style={StyleSheet.absoluteFill} />
        <RNView style={{ width: 252, borderRadius: 14, overflow: 'hidden', backgroundColor: G3_UI.panel, borderWidth: 1, borderColor: '#4D3A2D' }}>
          <RNView style={{ flexDirection: 'row', alignItems: 'center', height: 42, paddingHorizontal: 8, backgroundColor: value }}>
            {/* toque no código para digitar */}
            <RNTextInput
              key={current}
              defaultValue={current}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={7}
              onEndEditing={e => { const hex = normalizeHex(e.nativeEvent.text); if (hex && hex.toUpperCase() !== current) change(hex.toUpperCase()); }}
              style={{ flex: 1, minWidth: 0, color: '#FFFFFF', fontWeight: '800', fontSize: 13, textShadowColor: '#000', textShadowRadius: 3 }}
            />
            {head('add', 'Salvar cor', () => { if (onSave) onSave(current); else setExtra(l => [...l, current]); setTab('grid'); })}
            {head('grid-outline', 'Amostras', () => setTab('grid'), tab === 'grid')}
            {head('color-palette-outline', 'Paleta', () => setTab('wheel'), tab === 'wheel')}
            {onEyedrop && head('eyedrop-outline', 'Conta-gotas', () => { onClose(); onEyedrop(hex => { if (begin) begin(); onPick(hex); }); })}
          </RNView>
          {tab === 'wheel' ? (
            <RNView style={{ alignItems: 'center', padding: 8 }}>
              <ColorPopup bare color={/^#[0-9A-F]{6}$/.test(current) ? current : '#000000'} alpha={100} onChange={change} />
            </RNView>
          ) : (
            <RNView style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 10 }}>
              {colors.map(c => (
                <RNTouchableOpacity key={c} accessibilityLabel={c} onPress={() => change(c)} style={{ width: 26, height: 26, borderRadius: 6, backgroundColor: c, borderWidth: 2, borderColor: current === c ? '#FFFFFF' : '#00000055' }} />
              ))}
              {onClear && (
                <RNTouchableOpacity onPress={onClear} style={{ height: 26, paddingHorizontal: 10, borderRadius: 6, backgroundColor: G3_UI.row, justifyContent: 'center' }}>
                  <RNText style={{ color: G3_UI.text, fontSize: 12 }}>Transparente</RNText>
                </RNTouchableOpacity>
              )}
            </RNView>
          )}
        </RNView>
      </RNView>
    </RNModal>
  );
};

// Barra de cor que abre a telinha
const ColorField = ({ value, style, ...tools }) => {
  const [open, setOpen] = useState(false);
  return (
    <View style={style}>
      <RNTouchableOpacity accessibilityLabel="Escolher cor" onPress={() => setOpen(true)} style={{ height: 36, borderRadius: 10, borderWidth: 1, borderColor: '#4D3A2D', backgroundColor: value, alignItems: 'center', justifyContent: 'center' }}>
        <RNText style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 13, textShadowColor: '#000', textShadowRadius: 3 }}>{String(value).toUpperCase()}</RNText>
      </RNTouchableOpacity>
      {open && <ColorModal value={value} {...tools} onClose={() => setOpen(false)} />}
    </View>
  );
};

const G3Color = ({ label, value, open, onToggle, onPick, onClear, saved = [], onSave, onEyedrop, begin }) => {
  return (
    <View>
      <View style={g3Row}>
        <G3Label text={label} active={open} />
        <RNTouchableOpacity accessibilityLabel={label} onPress={onToggle} style={{ flex: 1, height: 28, borderRadius: 6, backgroundColor: value }} />
        <RNText style={{ width: 62, color: G3_UI.text, fontSize: 12 }}>{value}</RNText>
      </View>
      {open && (
        <ColorModal value={value} saved={saved} onPick={onPick} onClose={onToggle} onSave={onSave} onEyedrop={onEyedrop} onClear={onClear} begin={begin} />
      )}
    </View>
  );
};

// set(mudança): altera sem criar passo no desfazer; begin() cria o passo
const G3Controls = ({ effect, begin, set, colorTools }) => {
  const p = { ...G3_DEFAULTS, ...effect.params };
  const [color, setColor] = useState(null);
  const [active, setActive] = useFxActive('firstStep');
  const [menu, setMenu] = useState(false);
  const pick = patch => { begin(); set(patch); };
  const picker = (key, label, extra = {}) => (
    <G3Color label={label} value={p[key]} open={color === key} onToggle={() => { setActive(key); setColor(color === key ? null : key); }}
      begin={begin} {...colorTools} onPick={v => set({ [key]: v, ...extra })} onClear={key === 'middle' ? () => pick({ middleAlpha: 0 }) : null} />
  );
  const slider = (key, label, min, max, unit = '%', ppu = 2, decimals = 0) => (
    <View style={g3Row}>
      <G3Label text={label} active={active === key} />
      <EsRuler accent={C.light} value={p[key]} min={min} max={max} ppu={ppu} decimals={decimals} active={active === key}
        onGrab={() => setActive(key)} onStart={begin} onChange={v => set({ [key]: v })} />
      <NumBox label={label} value={p[key]} min={min} max={max} dec={decimals} onOpen={() => setActive(key)} onSet={v => { begin(); set({ [key]: v }); }}>
        <RNText style={{ width: 50, paddingBottom: 6, textAlign: 'right', color: C.white, fontSize: 13, borderBottomWidth: 1.5, borderBottomColor: '#4A3D34' }}>{Number(p[key]).toFixed(decimals).replace('.', ',')}{unit}</RNText>
      </NumBox>
    </View>
  );
  const blendName = (G3_BLENDS.find(b => b[0] === p.blend) || G3_BLENDS[0])[1];
  return (
    <View style={{ padding: 8, borderRadius: 14, backgroundColor: 'transparent' }}>
      {picker('first', 'First Color')}
      {picker('middle', 'Middle Color', { middleAlpha: 100 })}
      {picker('end', 'End Color')}
      {slider('firstStep', 'FirstCol Step', 0, 150)}
      {slider('endStep', 'EndCol Step', 0, 150)}
      {slider('offset', 'Offset', -1000, 1000, '', 0.5)}
      {slider('scale', 'Scale', 10, 500, '%', 1)}
      {slider('alpha', 'Alpha', 0, 100)}
      {slider('rotate', 'Rotate', -360, 360, '°', 1, 1)}
      {slider('thickness', 'Thickness', 100, 300)}
      <View style={g3Row}>
        <G3Label text="Modo de Mesclagem" />
        <UpMenu style={{ flex: 1 }} value={p.blend} onPick={id => pick({ blend: id })} groups={[['', G3_BLENDS]]}>
          <View style={{ height: 36, borderRadius: 8, backgroundColor: G3_UI.chip, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6, paddingHorizontal: 12 }}>
            <RNText style={{ color: G3_UI.green, fontSize: 12, textTransform: 'uppercase' }}>{blendName}</RNText>
            <RNIonicons name="chevron-up" size={16} color="#27B3C6" />
          </View>
        </UpMenu>
      </View>
      {slider('alphaBlend', 'Alpha Blend', 0, 100)}
    </View>
  );
};

const G4Controls = ({ effect, begin, set, colorTools }) => {
  const p = { ...G4_DEFAULTS, ...effect.params };
  const [color, setColor] = useState(null);
  const [active, setActive] = useFxActive('px1');
  const [axis, setAxis] = useState({ 1: 'x', 2: 'x', 3: 'x', 4: 'x' });
  const [menu, setMenu] = useState(false);
  const pick = patch => { begin(); set(patch); };
  const slider = (key, label, min, max, unit = '%', ppu = 2) => (
    <View style={g3Row}>
      <G3Label text={label} active={active === key} />
      <EsRuler accent={C.light} value={p[key]} min={min} max={max} ppu={ppu} decimals={0} active={active === key}
        onGrab={() => setActive(key)} onStart={begin} onChange={v => set({ [key]: v })} />
      <NumBox label={label} value={p[key]} min={min} max={max} dec={0} onOpen={() => setActive(key)} onSet={v => { begin(); set({ [key]: v }); }}>
        <RNText style={{ width: 50, paddingBottom: 6, textAlign: 'right', color: C.white, fontSize: 13, borderBottomWidth: 1.5, borderBottomColor: '#4A3D34' }}>{Math.round(p[key])}{unit}</RNText>
      </NumBox>
    </View>
  );
  const position = n => {
    const key = 'p' + axis[n] + n;
    const on = active === 'px' + n || active === 'py' + n;
    return (
      <View style={g3Row}>
        <G3Label text={'Posição ' + n} active={on} />
        <EsRuler accent={C.light} value={p[key]} ppu={1} decimals={0} active={on}
          onGrab={() => setActive(key)} onStart={begin} onChange={v => set({ [key]: v })} />
        <View style={{ gap: 4 }}>
          {['x', 'y'].map(ax => (
            <NumBox key={ax} label={`Posição ${n} ${ax.toUpperCase()}`} value={p['p' + ax + n]} dec={0}
              onSet={v => { begin(); set({ ['p' + ax + n]: v }); }}
              onOpen={() => { setAxis({ ...axis, [n]: ax }); setActive('p' + ax + n); }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <RNText style={{ color: '#A89A91', fontSize: 11 }}>{ax.toUpperCase()}:</RNText>
              <View style={{ width: 54, height: 24, borderRadius: 6, backgroundColor: G3_UI.row, alignItems: 'flex-end', justifyContent: 'center', paddingHorizontal: 6, borderWidth: 1, borderColor: axis[n] === ax ? G3_UI.green : G3_UI.row }}>
                <RNText style={{ color: axis[n] === ax ? G3_UI.green : G3_UI.text, fontSize: 12 }}>{Math.round(p['p' + ax + n])}</RNText>
              </View>
            </NumBox>
          ))}
        </View>
      </View>
    );
  };
  const blendName = (G3_BLENDS.find(b => b[0] === p.blend) || G3_BLENDS[0])[1];
  return (
    <View style={{ padding: 8, borderRadius: 14, backgroundColor: 'transparent' }}>
      {[1, 2, 3, 4].map(n => (
        <View key={n}>
          <G3Color label={'Cor ' + n} value={p['c' + n]} open={color === n} onToggle={() => { setActive('c' + n); setColor(color === n ? null : n); }}
            begin={begin} {...colorTools} onPick={v => set({ ['c' + n]: v })} />
          {position(n)}
        </View>
      ))}
      {slider('spread', 'Blend', 20, 200)}
      {slider('alpha', 'Alfa', 0, 100)}
      {slider('brightness', 'Brilho', 0, 300, '%', 1)}
      <View style={g3Row}>
        <G3Label text="Modo de Mesclagem" />
        <UpMenu style={{ flex: 1 }} value={p.blend} onPick={id => pick({ blend: id })} groups={[['', G3_BLENDS]]}>
          <View style={{ height: 36, borderRadius: 8, backgroundColor: G3_UI.chip, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6, paddingHorizontal: 12 }}>
            <RNText style={{ color: G3_UI.green, fontSize: 12, textTransform: 'uppercase' }}>{blendName}</RNText>
            <RNIonicons name="chevron-up" size={16} color="#27B3C6" />
          </View>
        </UpMenu>
      </View>
      {slider('alphaBlend', 'Alpha Blend', 0, 100)}
    </View>
  );
};

// ---------- Folha de efeitos da camada (cadeia, presets e ações) ----------
const EffectsSheet = ({ layer, width, clipboard, onCopy, onChange, onApplyPreset, onAdd, onClose, onBeginEdit, onParams, savedColors, onSaveColor, onEyedrop, time, onFxKf }) => {
  const [openFx, setOpenFx] = useState(null);
  const [fxMenu, setFxMenu] = useState(null);
  const [details, setDetails] = useState(null);
  const [view, setView] = useState('chain'); // 'chain' | 'presets' | 'actions'
  const [presets, setPresets] = useState([]);
  const [msg, setMsg] = useState('');
  const [menu, setMenu] = useState(false);
  const effects = layer.effects || [];
  const [sel, setSel] = useState({});
  const [resetMenu, setResetMenu] = useState(false);
  const has = effects.length > 0;
  const allHidden = has && effects.every(e => e.hidden);
  const [fit, setFit] = useState(true);
  const [tab, setTab] = useState('saved'); // saved | recent | fav | folders | library
  const [recents, setRecents] = useState([]);
  const [folderFor, setFolderFor] = useState(null);
  const [folderName, setFolderName] = useState('');
  const animated = ANIM_PROPS.some(p => getKfList(layer, p).length > 0);
  const newId = () => String(Date.now()) + Math.random().toString(36).slice(2, 7);
  const fresh = list => list.map(e => ({ ...e, id: newId() }));

  useEffect(() => {
    AsyncStorage.getItem('dzx_fx_presets').then(v => v && setPresets(JSON.parse(v))).catch(() => {});
    AsyncStorage.getItem('dzx_fx_recents').then(v => v && setRecents(JSON.parse(v))).catch(() => {});
    AsyncStorage.getItem('dzx_fx_fit').then(v => v !== null && setFit(v === '1')).catch(() => {});
  }, []);
  const toggleFit = () => {
    setFit(!fit);
    AsyncStorage.setItem('dzx_fx_fit', fit ? '0' : '1').catch(() => {});
  };
  const storePresets = next => {
    setPresets(next);
    AsyncStorage.setItem('dzx_fx_presets', JSON.stringify(next)).catch(() => {});
  };
  const done = text => { setMsg(text); setView('chain'); };
  const move = (i, step) => {
    const next = [...effects];
    [next[i], next[i + step]] = [next[i + step], next[i]];
    onChange(next);
  };
  const savePreset = () => {
    const n = Math.max(0, ...presets.map(p => p.n || 0)) + 1;
    const kfs = {};
    ANIM_PROPS.forEach(p => {
      const list = getKfList(layer, p);
      if (list.length) kfs[p] = p === 'x' || p === 'y' ? list.map(k => ({ ...k, v: k.v / width })) : list;
    });
    storePresets([{ id: newId(), n, name: `Preset ${n}`, effects, kfs }, ...presets]);
    done(`Salvo como Preset ${n}`);
  };

  const applyPreset = p => {
    const len = layer.duration || 5;
    const out = {};
    if (p.id.startsWith('lib-')) {
      // Sem ajuste, o preset da biblioteca dura 1 s
      const dur = fit ? len : Math.min(1, len);
      Object.entries(p.kfs).forEach(([prop, list]) => {
        const cur = getKfList(layer, prop)[0]?.v ?? layer[prop] ?? ANIM_DEFAULTS[prop];
        out[prop] = list.map(([t, v]) => ({ t: t * dur, v: cur + (prop === 'x' ? v * width : v) }));
      });
    } else {
      const entries = Object.entries(p.kfs || {});
      const last = Math.max(0, ...entries.flatMap(([, list]) => list.map(k => k.t)));
      const k = fit && last > 0 ? len / last : 1;
      entries.forEach(([prop, list]) => {
        out[prop] = list.map(q => ({ ...q, t: q.t * k, v: prop === 'x' || prop === 'y' ? q.v * width : q.v }));
      });
    }
    onApplyPreset([...effects, ...fresh(p.effects || [])], out);
    const next = [p.id, ...recents.filter(id => id !== p.id)].slice(0, 10);
    setRecents(next);
    AsyncStorage.setItem('dzx_fx_recents', JSON.stringify(next)).catch(() => {});
    done(`${p.name} aplicado`);
  };
  const patchPreset = (id, patch) => storePresets(presets.map(p => (p.id === id ? { ...p, ...patch } : p)));

  const small = (icon, onPress, color = C.light, disabled = false) => (
    <TouchableOpacity onPress={onPress} disabled={disabled} hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }} style={{ width: 32, height: 36, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.25 : 1 }}>
      <Ionicons name={icon} size={18} color={color} />
    </TouchableOpacity>
  );
  const actions = [
    ['copy-outline', 'Copiar todos os efeitos', has, () => { onCopy(effects); done('Efeitos copiados'); }],
    ['clipboard-outline', 'Colar efeitos', clipboard.length > 0, () => { onChange([...effects, ...fresh(clipboard)]); done('Efeitos colados'); }],
    ['bookmark-outline', 'Salvar como preset', has || animated, savePreset],
    [allHidden ? 'eye-outline' : 'eye-off-outline', allHidden ? 'Mostrar todos os efeitos' : 'Esconder todos os efeitos', has, () => { onChange(effects.map(e => ({ ...e, hidden: !allHidden }))); done(allHidden ? 'Efeitos visíveis' : 'Efeitos escondidos'); }],
    ['trash-outline', 'Remover todos os efeitos', has, () => { onChange([]); done('Efeitos removidos (dá para desfazer)'); }, C.red],
  ];
  const title = view === 'presets' ? 'Presets' : 'Efeitos';
  // com as opções de um efeito abertas, a barra de baixo some para sobrar mais timeline
  const editing = view === 'chain' && effects.some(e => e.id === openFx);
  // fechar o efeito também fecha a descrição
  useEffect(() => { setDetails(null); }, [openFx, view]);

  const renderOpen = e => {
    const live = fxAt(layer, time).find(x => x.id === e.id);
    const select = id => setSel({ fx: e.id, id });
    const custom = (e.cfg && e.cfg.custom) || [];
    const keys = kfList(e);
    const chosen = sel.fx === e.id ? sel.id : null;
    const kf = keys.find(c => c.id === chosen) || (chosen ? null : keys[0]);
    const def = custom.find(c => c.id === chosen) || keys.find(c => c.id === chosen);
    const full = kf && (custom.find(c => c.id === kf.id) || kf);
    const key = kf && fxKfKey(e.id, kf.id);
    const state = !kf || !hasKf(layer, key) ? 'none' : kfIndexAt(layer, key, time) >= 0 ? 'on' : 'has';
    // voltar ao padrão: só o ajuste selecionado (os parâmetros originais ficam nos três pontos do cabeçalho)
    const resetOne = () => {
      const v = e.name === AD_NAME && chosen in AD_DEFAULTS ? adDefs(e.cfg || adCfgCache)[chosen] : def && def.def;
      if (v !== undefined) { onBeginEdit(); onParams(e.id, { [chosen]: v }); }
    };
    return (
      <View style={{ flexDirection: 'row', height: 210, borderRadius: 14, overflow: 'hidden', backgroundColor: '#17120E' }}>
        <View style={{ width: 42, alignItems: 'center', justifyContent: 'space-evenly', backgroundColor: '#141110', borderRightWidth: 1, borderRightColor: '#2B2420' }}>
          <TouchableOpacity accessibilityLabel="Voltar" onPress={() => { setResetMenu(false); setOpenFx(null); }} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Ionicons name="arrow-back" size={24} color="#27B3C6" />
          </TouchableOpacity>
          <RNTouchableOpacity accessibilityLabel="Keyframe" disabled={!kf} style={{ opacity: kf ? 1 : 0.35 }} onPress={() => onFxKf(e.id, kf.id, uxValue(full, live.params || {}))}>
            <FillKeyframeIcon state={state} size={28} />
          </RNTouchableOpacity>
          <RNTouchableOpacity accessibilityLabel="Curva de animação" disabled={!keys.length} style={{ alignItems: 'center', opacity: keys.length ? 1 : 0.35 }} onPress={() => onFxKf(e.id, '__easing')}>
            <CurveIcon color={layer.effEasing && layer.effEasing !== 'linear' ? C.light : C.gray} />
            <RNText style={{ color: C.gray, fontSize: 8 }}>{(FILL_EASINGS.find(m => m[0] === (layer.effEasing || 'linear')) || FILL_EASINGS[0])[1]}</RNText>
          </RNTouchableOpacity>
          <RNTouchableOpacity accessibilityLabel="Mais opções" onPress={() => setResetMenu(!resetMenu)}>
            <RNIonicons name="ellipsis-horizontal" size={24} color="#27B3C6" />
          </RNTouchableOpacity>
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', height: 48, paddingLeft: 12, paddingRight: 4, backgroundColor: '#221C18', borderBottomWidth: 1, borderBottomColor: '#2B2420' }}>
            <Text numberOfLines={1} onPress={() => setOpenFx(null)} style={{ flex: 1, color: e.hidden ? C.gray : C.white, fontSize: 14, fontWeight: 'bold' }}>{[G3_NAME, G4_NAME, LN_NAME, CA_NAME, AD_NAME, AL_NAME, CG_NAME, LUT_NAME, AR_NAME, CZ_NAME, DV_NAME, BC_NAME, BCC_NAME, VB_NAME, B3_NAME, B4_NAME, B5_NAME, B2_NAME, BB_NAME, BN_NAME].includes(e.name) ? <Text style={{ color: C.teal }}>{openFx === e.id ? '▾ ' : '▸ '}</Text> : ''}{((e.name === AL_NAME || e.name === CG_NAME || e.name === LUT_NAME || e.name === AR_NAME || e.name === CZ_NAME || e.name === DV_NAME || e.name === BB_NAME || e.name === B5_NAME || e.name === B2_NAME || e.name === B3_NAME || e.name === B4_NAME || e.name === VB_NAME || e.name === BCC_NAME || e.name === BC_NAME) && e.cfg && e.cfg.title) || fxLabel(e.name)}</Text>
            {small(e.hidden ? 'eye-off-outline' : 'eye-outline', () => onChange(effects.map(x => (x.id === e.id ? { ...x, hidden: !x.hidden } : x))), e.hidden ? C.gray : '#27B3C6')}
            {small('ellipsis-vertical', ev => {
              const { pageY, locationY } = ev.nativeEvent;
              setFxMenu({ id: e.id, top: Math.max(8, pageY - (locationY || 0) - (openFx === e.id ? 239 : 195)) });
            }, '#27B3C6')}
            {small('trash-outline', () => onChange(effects.filter(x => x.id !== e.id)), '#27B3C6')}
          </View>
          <FxSel.Provider key={e.id} value={{ id: chosen, select }}>
          <RNScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" onScrollBeginDrag={() => setResetMenu(false)} style={{ backgroundColor: '#221C18' }} contentContainerStyle={{ flexGrow: 1 }}>
          {details === e.id && (
            <View style={{ marginBottom: 6, padding: 12, borderRadius: 12, backgroundColor: C.surface2, gap: 4 }}>
              {e.name === AD_NAME ? <Text style={{ color: C.white, fontSize: 13, fontWeight: 'bold' }}>{(e.cfg && e.cfg.desc) || AD_DESC}</Text> : null}
              {e.name === CG_NAME ? <Text style={{ color: C.white, fontSize: 13, fontWeight: 'bold' }}>{(e.cfg && e.cfg.desc) || CG_DESC}</Text> : null}
              {e.name === AR_NAME ? <Text style={{ color: C.white, fontSize: 13, fontWeight: 'bold' }}>{(e.cfg && e.cfg.desc) || AR_DESC}</Text> : null}
              {e.name === BCC_NAME ? <Text style={{ color: C.white, fontSize: 13, fontWeight: 'bold' }}>{(e.cfg && e.cfg.desc) || BCC_DESC}</Text> : null}
              {e.name === BC_NAME ? <Text style={{ color: C.white, fontSize: 13, fontWeight: 'bold' }}>{(e.cfg && e.cfg.desc) || BC_DESC}</Text> : null}
              {e.name === BB_NAME ? <Text style={{ color: C.white, fontSize: 13, fontWeight: 'bold' }}>{(e.cfg && e.cfg.desc) || BB_DESC}</Text> : null}
              {e.name === B5_NAME ? <Text style={{ color: C.white, fontSize: 13, fontWeight: 'bold' }}>{(e.cfg && e.cfg.desc) || B5_DESC}</Text> : null}
              {e.name === B2_NAME ? <Text style={{ color: C.white, fontSize: 13, fontWeight: 'bold' }}>{(e.cfg && e.cfg.desc) || B2_DESC}</Text> : null}
              {e.name === VB_NAME ? <Text style={{ color: C.white, fontSize: 13, fontWeight: 'bold' }}>{(e.cfg && e.cfg.desc) || VB_DESC}</Text> : null}
              {e.name === B4_NAME ? <Text style={{ color: C.white, fontSize: 13, fontWeight: 'bold' }}>{(e.cfg && e.cfg.desc) || B4_DESC}</Text> : null}
              {e.name === B3_NAME ? <Text style={{ color: C.white, fontSize: 13, fontWeight: 'bold' }}>{(e.cfg && e.cfg.desc) || B3_DESC}</Text> : null}
              {e.name === BN_NAME ? <Text style={{ color: C.white, fontSize: 13, fontWeight: 'bold' }}>{(e.cfg && e.cfg.desc) || BN_DESC}</Text> : null}
              {e.name === DV_NAME ? <Text style={{ color: C.white, fontSize: 13, fontWeight: 'bold' }}>{(e.cfg && e.cfg.desc) || DV_DESC}</Text> : null}
              {e.name === CZ_NAME ? <Text style={{ color: C.white, fontSize: 13, fontWeight: 'bold' }}>{(e.cfg && e.cfg.desc) || CZ_DESC}</Text> : null}
              {e.name === LUT_NAME ? <Text style={{ color: C.white, fontSize: 13, fontWeight: 'bold' }}>{(e.cfg && e.cfg.desc) || LUT_DESC}</Text> : null}
              {e.name === AL_NAME ? <Text style={{ color: C.white, fontSize: 13, fontWeight: 'bold' }}>{(e.cfg && e.cfg.desc) || AL_DESC}</Text> : null}
              <Text style={{ color: C.gray, fontSize: 11 }}>
                {e.name === AD_NAME ? `Categoria: Cor · ${Object.keys(AD_DEFAULTS).length + ((e.cfg && e.cfg.custom) || []).length} parâmetros` : 'Categoria: Cor'}
              </Text>
            </View>
          )}
          {e.name === CA_NAME && (
            <CaControls key={e.id} effect={live} begin={onBeginEdit} set={patch => onParams(e.id, patch)} />
          )}
          {e.name === AD_NAME && (
            <AdjControls key={e.id} effect={live} begin={onBeginEdit} set={patch => onParams(e.id, patch)} />
          )}
          {(e.name === G3_NAME || e.name === CG_NAME || e.name === AR_NAME || e.name === CZ_NAME || e.name === DV_NAME || e.name === BB_NAME || e.name === B5_NAME || e.name === B2_NAME || e.name === B3_NAME || e.name === B4_NAME || e.name === VB_NAME || e.name === BCC_NAME || e.name === BC_NAME || e.name === BN_NAME) && (
            <CgControls key={e.id} layer={layer} time={time} onFxKf={onFxKf} effect={live} colorTools={{ saved: savedColors, onSave: onSaveColor, onEyedrop }} begin={onBeginEdit} set={patch => onParams(e.id, patch)} />
          )}
          {e.name === LUT_NAME && (
            <LutControls key={e.id} effect={live} begin={onBeginEdit} set={patch => onParams(e.id, patch)} />
          )}
          {e.name === AL_NAME && (
            <View style={{ marginBottom: 10, padding: 8, minHeight: 60, borderRadius: 14, backgroundColor: 'transparent', borderWidth: e.cfg && e.cfg.accent ? 1 : 0, borderColor: (e.cfg && e.cfg.accent) || 'transparent' }}>
              {[...new Set(((e.cfg && e.cfg.custom) || []).map(c => c.section || ''))].map(section => (
                <View key={section || '_'}>
                  {section ? <RNText style={{ color: C.light, fontWeight: '800', marginTop: 10 }}>{section.toUpperCase()}</RNText> : null}
                  {e.cfg.custom.filter(c => (c.section || '') === section).map(c => (
                    <UxControl key={c.id} c={{ ...c, color: c.color || e.cfg.accent }} value={uxValue(c, live.params || {})} begin={onBeginEdit} set={v => onParams(e.id, { [c.id]: v })} />
                  ))}
                </View>
              ))}
            </View>
          )}
          {e.name === LN_NAME && (
            <LnControls key={e.id} effect={live} begin={onBeginEdit} set={patch => onParams(e.id, patch)} />
          )}
          {e.name === G4_NAME && (
            <G4Controls key={e.id} effect={live} colorTools={{ saved: savedColors, onSave: onSaveColor, onEyedrop }} begin={onBeginEdit} set={patch => onParams(e.id, patch)} />
          )}
          </RNScrollView>
          </FxSel.Provider>
        </View>
        {resetMenu ? (
          <View style={{ position: 'absolute', left: 46, bottom: 8, borderRadius: 10, backgroundColor: '#221C18', borderWidth: 1, borderColor: '#4D3A2D', elevation: 8, zIndex: 20 }}>
            {[['Voltar ao padrão', resetOne]].map(([label, run]) => (
              <TouchableOpacity key={label} onPress={() => { setResetMenu(false); run(); }} style={{ paddingVertical: 12, paddingHorizontal: 16 }}>
                <Text style={{ color: C.white, fontSize: 14 }}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: C.sheet, borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1, borderColor: '#2B2420', paddingHorizontal: 12, paddingBottom: 14, zIndex: 58, elevation: 58 }}>
      <View style={{ alignSelf: 'center', width: 44, height: 4, borderRadius: 2, backgroundColor: '#4A3C33', marginTop: 8 }} />

      {!editing && (
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8 }}>
        <TouchableOpacity onPress={view === 'chain' ? onClose : () => setView('chain')} style={{ width: 40, height: 40, borderRadius: 14, backgroundColor: C.card, borderWidth: 1, borderColor: '#2E251D', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="chevron-back" size={22} color={C.light} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={{ color: C.white, fontSize: 17, fontWeight: 'bold' }}>{title}</Text>
          <Text numberOfLines={1} style={{ color: msg ? C.teal : C.gray, fontSize: 11 }}>
            {msg || `${effects.length} na cadeia`}
          </Text>
        </View>
        {view === 'presets' && (
          <TouchableOpacity accessibilityRole="switch" accessibilityState={{ checked: fit }} onPress={toggleFit} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 20, backgroundColor: C.card, paddingVertical: 6, paddingLeft: 12, paddingRight: 6 }}>
            <Text style={{ color: C.white, fontSize: 12 }}>Ajustar ao clipe</Text>
            <View style={{ width: 40, height: 24, borderRadius: 12, padding: 3, backgroundColor: fit ? C.teal : C.line, alignItems: fit ? 'flex-end' : 'flex-start' }}>
              <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: fit ? '#08181A' : C.gray }} />
            </View>
          </TouchableOpacity>
        )}
      </View>
      )}
      {editing && <View style={{ height: 8 }} />}
      {editing && renderOpen(effects.find(x => x.id === openFx))}

      {!editing && <ScrollView keyboardShouldPersistTaps="handled" style={{ height: view === 'presets' ? 300 : 120 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, paddingBottom: 6 }}>
        {view === 'chain' && !has && (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 18, borderWidth: 1, borderStyle: 'dashed', borderColor: '#3A2F27', padding: 16 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {['image-outline', 'sparkles-outline', 'sparkles-outline', 'eye-outline'].map((icon, i) => (
                <React.Fragment key={i}>
                  {i > 0 && <View style={{ width: 14, height: 2, backgroundColor: '#4A3C33' }} />}
                  <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={icon} size={18} color={icon === 'sparkles-outline' ? C.teal : C.orange} />
                  </View>
                </React.Fragment>
              ))}
            </View>
            <Text style={{ color: C.white, fontSize: 14, fontWeight: 'bold', marginTop: 14 }}>Monte sua cadeia</Text>
            <Text style={{ color: C.gray, fontSize: 12, textAlign: 'center', marginTop: 4 }}>
              Cada efeito age sobre o resultado do anterior, na ordem da lista.
            </Text>
          </View>
        )}
        {view === 'chain' && effects.map((e, i) => (
          <React.Fragment key={e.id}>
          <View style={{ flexDirection: 'row', alignItems: 'center', height: 48, marginBottom: 6, borderRadius: 14, backgroundColor: openFx === e.id ? '#221C18' : C.card, borderWidth: 1, borderColor: openFx === e.id ? '#2B2420' : '#2E251D', paddingHorizontal: 8 }}>
            {editing && openFx === e.id ? (
              <TouchableOpacity accessibilityLabel="Voltar" onPress={() => setOpenFx(null)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 6 }} style={{ width: 26, height: 26, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="chevron-back" size={22} color={C.teal} />
              </TouchableOpacity>
            ) : (
            <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: C.hair, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: C.light, fontSize: 12, fontWeight: 'bold' }}>{i + 1}</Text>
            </View>
            )}
            <Text numberOfLines={1} onPress={[G3_NAME, G4_NAME, LN_NAME, CA_NAME, AD_NAME, AL_NAME, CG_NAME, LUT_NAME, AR_NAME, CZ_NAME, DV_NAME, BC_NAME, BCC_NAME, VB_NAME, B3_NAME, B4_NAME, B5_NAME, B2_NAME, BB_NAME, BN_NAME].includes(e.name) ? () => setOpenFx(openFx === e.id ? null : e.id) : undefined} style={{ flex: 1, marginLeft: 10, color: e.hidden ? C.gray : C.white, fontSize: 14, fontWeight: 'bold' }}>{[G3_NAME, G4_NAME, LN_NAME, CA_NAME, AD_NAME, AL_NAME, CG_NAME, LUT_NAME, AR_NAME, CZ_NAME, DV_NAME, BC_NAME, BCC_NAME, VB_NAME, B3_NAME, B4_NAME, B5_NAME, B2_NAME, BB_NAME, BN_NAME].includes(e.name) ? <Text style={{ color: C.teal }}>{openFx === e.id ? '▾ ' : '▸ '}</Text> : ''}{((e.name === AL_NAME || e.name === CG_NAME || e.name === LUT_NAME || e.name === AR_NAME || e.name === CZ_NAME || e.name === DV_NAME || e.name === BB_NAME || e.name === B5_NAME || e.name === B2_NAME || e.name === B3_NAME || e.name === B4_NAME || e.name === VB_NAME || e.name === BCC_NAME || e.name === BC_NAME) && e.cfg && e.cfg.title) || fxLabel(e.name)}</Text>
            {small('arrow-up', () => move(i, -1), C.teal, i === 0)}
            {small('arrow-down', () => move(i, 1), C.teal, i === effects.length - 1)}
            {small(e.hidden ? 'eye-off-outline' : 'eye-outline', () => onChange(effects.map(x => (x.id === e.id ? { ...x, hidden: !x.hidden } : x))), e.hidden ? C.gray : C.teal)}
            {editing && openFx === e.id && small('ellipsis-vertical', ev => {
              const { pageY, locationY } = ev.nativeEvent;
              // 4 itens de 44 = 176; o menu termina logo acima do cartão do efeito
              setFxMenu({ id: e.id, top: Math.max(8, pageY - (locationY || 0) - 195) });
            }, C.teal)}
            {small('trash-outline', () => onChange(effects.filter(x => x.id !== e.id)), C.teal)}
          </View>
          </React.Fragment>
        ))}

        {view === 'presets' && (() => {
          const all = [...presets, ...FX_LIBRARY];
          const list = tab === 'saved' ? presets
            : tab === 'library' ? FX_LIBRARY
            : tab === 'recent' ? recents.map(id => all.find(p => p.id === id)).filter(Boolean)
            : tab === 'fav' ? presets.filter(p => p.fav)
            : presets.filter(p => p.folder).sort((x, y) => x.folder.localeCompare(y.folder));
          const empty = {
            saved: 'Você ainda não salvou nenhum preset',
            recent: 'Nenhum preset usado ainda',
            fav: 'Toque na estrela de um preset para favoritar',
            folders: 'Segure um preset salvo para colocar numa pasta',
          };
          return (
            <View>
              <TouchableOpacity onPress={() => setTab('library')} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: C.sand, borderRadius: 20, padding: 14 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: C.ink, fontSize: 17, fontWeight: 'bold' }}>Biblioteca de presets</Text>
                  <Text style={{ color: C.ink, fontSize: 12 }}>Zoom, shake e balanço prontos para aplicar</Text>
                </View>
                <Ionicons name="chevron-forward" size={22} color={C.ink} />
              </TouchableOpacity>

              <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderColor: C.line, marginTop: 10, marginBottom: 10 }}>
                {[['saved', 'bookmark', 'Salvos'], ['recent', 'time', 'Recentes'], ['fav', 'star', 'Favoritos'], ['folders', 'folder', 'Pastas']].map(([id, icon, label]) => (
                  <TouchableOpacity key={id} onPress={() => { setTab(id); setFolderFor(null); }} style={{ flex: 1, alignItems: 'center', paddingVertical: 8, borderBottomWidth: 3, borderColor: tab === id ? C.teal : 'transparent' }}>
                    <Ionicons name={icon} size={20} color={tab === id ? C.teal : C.gray} />
                    <Text style={{ color: tab === id ? C.white : C.gray, fontSize: 11, marginTop: 3 }}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {list.length === 0 && (
                <Text style={{ color: C.gray, fontSize: 13, textAlign: 'center', marginVertical: 24 }}>{empty[tab]}</Text>
              )}
              {list.map(p => (
                <View key={p.id} style={{ marginBottom: 6, borderRadius: 14, backgroundColor: C.card, borderWidth: 1, borderColor: C.line, paddingHorizontal: 12, paddingVertical: 4 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44 }}>
                    <TouchableOpacity style={{ flex: 1 }} onPress={() => applyPreset(p)}
                      onLongPress={p.id.startsWith('lib-') ? undefined : () => { setFolderFor(p.id); setFolderName(p.folder || ''); }}>
                      <Text style={{ color: C.white, fontSize: 14, fontWeight: 'bold' }}>{p.name}</Text>
                      <Text numberOfLines={1} style={{ color: C.gray, fontSize: 11 }}>
                        {(p.folder ? p.folder + ': ' : '') + ((p.effects || []).map(e => fxLabel(e.name)).join(' › ') || 'Animação')}
                      </Text>
                    </TouchableOpacity>
                    {!p.id.startsWith('lib-') && small(p.fav ? 'star' : 'star-outline', () => patchPreset(p.id, { fav: !p.fav }), C.sand)}
                    {!p.id.startsWith('lib-') && small('trash-outline', () => storePresets(presets.filter(x => x.id !== p.id)), C.red)}
                  </View>
                  {folderFor === p.id && (
                    <TextInput autoFocus value={folderName} onChangeText={setFolderName} placeholder="Nome da pasta" placeholderTextColor={C.gray}
                      onSubmitEditing={() => { patchPreset(p.id, { folder: folderName.trim() }); setFolderFor(null); }}
                      style={{ color: C.white, borderTopWidth: 1, borderColor: C.line, paddingVertical: 8 }} />
                  )}
                </View>
              ))}

              {tab === 'saved' && (has || animated) && (
                <TouchableOpacity onPress={savePreset} style={{ height: 44, borderRadius: 14, backgroundColor: C.tealDeep, alignItems: 'center', justifyContent: 'center', marginTop: 4 }}>
                  <Text style={{ color: C.teal, fontWeight: 'bold' }}>Salvar como preset</Text>
                </TouchableOpacity>
              )}

              <View style={{ marginTop: 10, borderRadius: 18, backgroundColor: C.panel, padding: 14, opacity: 0.6 }}>
                <Text style={{ color: C.white, fontWeight: 'bold' }}>Importar presets (em breve)</Text>
                <Text style={{ color: C.gray, fontSize: 11, marginTop: 4 }}>After Effects, Alight Motion, Node Video e VEGAS Pro</Text>
              </View>
            </View>
          );
        })()}

      </ScrollView>}

      {!editing && (
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
        <TouchableOpacity accessibilityLabel="Mais opções" onPress={() => setMenu(!menu)}
          style={{ width: 46, height: 46, borderRadius: 23, borderWidth: 1, borderColor: menu ? C.teal : C.line, backgroundColor: menu ? C.tealDeep : C.card, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="ellipsis-horizontal" size={22} color={menu ? C.teal : C.light} />
        </TouchableOpacity>
        <TouchableOpacity onPress={() => { setMsg(''); setMenu(false); setView(view === 'presets' ? 'chain' : 'presets'); }}
          style={{ flex: 1, height: 46, flexDirection: 'row', gap: 6, borderRadius: 16, borderWidth: 1, borderColor: view === 'presets' ? C.teal : C.line, backgroundColor: view === 'presets' ? C.tealDeep : C.card, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="bookmarks-outline" size={18} color={view === 'presets' ? C.teal : C.orange} />
          <Text style={{ color: view === 'presets' ? C.teal : C.white, fontSize: 13, fontWeight: 'bold' }}>Presets</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={onAdd} style={{ flex: 1.4, height: 46, flexDirection: 'row', gap: 4, borderRadius: 16, backgroundColor: C.teal, alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="add" size={20} color="#08181A" />
          <Text style={{ color: '#08181A', fontSize: 14, fontWeight: 'bold' }}>Efeito</Text>
        </TouchableOpacity>
      </View>
      )}

      {fxMenu && effects.filter(e => e.id === fxMenu.id).map(e => (
        <Modal key={e.id} transparent visible statusBarTranslucent animationType="fade" onRequestClose={() => setFxMenu(null)}>
          <TouchableOpacity accessibilityLabel="Fechar menu" activeOpacity={1} onPress={() => setFxMenu(null)} style={StyleSheet.absoluteFill} />
          <View style={{ position: 'absolute', right: 20, top: fxMenu.top, borderRadius: 12, backgroundColor: C.surface2, borderWidth: 1, borderColor: C.line, elevation: 8 }}>
            {[
              ['Detalhes do efeito', () => setDetails(details === e.id ? null : e.id)],
              ['Voltar aos parâmetros originais', () => onChange(effects.map(x => (x.id === e.id ? { ...x, kfReset: true, params: x.name === AD_NAME ? adDefs(x.cfg || adCfgCache) : {} } : x)))],
              ['Duplicar', () => onChange(effects.flatMap(x => (x.id === e.id ? [x, { ...x, id: newId(), kfFrom: x.id }] : [x])))],
              ['Copiar efeito', () => { onCopy([e]); setMsg('Efeito copiado'); }],
            ].map(([label, run]) => (
              <TouchableOpacity key={label} onPress={() => { setFxMenu(null); run(); }} style={{ height: 44, justifyContent: 'center', paddingHorizontal: 16 }}>
                <Text style={{ color: C.white, fontSize: 13 }}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </Modal>
      ))}

      {menu && !editing && (
        <View style={{ position: 'absolute', left: 12, bottom: 68, width: 260, borderRadius: 16, backgroundColor: C.surface2, borderWidth: 1, borderColor: C.line, overflow: 'hidden', elevation: 8 }}>
          {actions.map(([icon, label, enabled, onPress, color], n) => (
            <TouchableOpacity key={icon.replace('eye-off', 'eye')} disabled={!enabled} onPress={() => { setMenu(false); onPress(); }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, height: 48, paddingHorizontal: 16, borderTopWidth: n ? 1 : 0, borderColor: C.line, opacity: enabled ? 1 : 0.4 }}>
              <Ionicons name={icon} size={18} color={color || C.orange} />
              <Text style={{ color: color || C.white, fontSize: 14 }}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
    </View>
  );
};

const PreviewHandle = ({ zoom, baseH, maxZoom, onChange, onEnd }) => {
  const latest = useRef({});
  latest.current = { zoom, baseH, maxZoom, onChange, onEnd };
  const start = useRef(1);
  const last = useRef(1);
  const [dragging, setDragging] = useState(false);
  const finish = () => {
    setDragging(false);
    latest.current.onEnd(last.current);
  };
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        start.current = last.current = latest.current.zoom;
        setDragging(true);
      },
      onPanResponderMove: (_, g) => {
        const L = latest.current;
        last.current = Math.min(L.maxZoom, Math.max(0.5, start.current + g.dy / L.baseH));
        L.onChange(last.current);
      },
      onPanResponderRelease: finish,
      onPanResponderTerminate: finish,
    })
  ).current;
  const color = dragging ? C.teal : C.gray;
  return (
    <View
      {...pan.panHandlers}
      style={[
        { height: 26, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: C.bg },
        Platform.OS === 'web' ? { touchAction: 'none', cursor: 'ns-resize' } : null,
      ]}
    >
      <Ionicons name="chevron-expand" size={14} color={color} />
      <View style={{ width: 52, height: 5, borderRadius: 3, backgroundColor: color }} />
      <Ionicons name="chevron-expand" size={14} color={color} />
    </View>
  );
};

const ShapeSlider = ({ label, value, min, max, onChange, onStart, onEnd, unit = '', step = 1, decimals = 0, kfState = 'none', onKeyframe }) => {
  const widthRef = useRef(1);
  const startValue = useRef(0);
  const latest = useRef({});
  latest.current = { min, max, onChange, onStart, onEnd, step };

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: () => latest.current.onEnd && latest.current.onEnd(),
      onPanResponderTerminate: () => latest.current.onEnd && latest.current.onEnd(),
      onPanResponderGrant: event => {
        const { min: lo, max: hi, onChange: change, onStart: start, step: st } =
          latest.current;
        if (start) start();

        const x = event.nativeEvent.locationX || 0;
        const ratio = Math.min(1, Math.max(0, x / widthRef.current));
        const next = Number((Math.round((lo + ratio * (hi - lo)) / st) * st).toFixed(4));

        startValue.current = next;
        change(next);
      },
      onPanResponderMove: (_, gesture) => {
        const { min: lo, max: hi, onChange: change, step: st } = latest.current;
        const next =
          startValue.current + (gesture.dx / widthRef.current) * (hi - lo);
        const bounded = Math.min(hi, Math.max(lo, next));

        change(Number((Math.round(bounded / st) * st).toFixed(4)));
      },
    })
  ).current;

  const clamped = Math.min(max, Math.max(min, value));
  const ratio = max > min ? (clamped - min) / (max - min) : 0;

  return (
    <View style={{ paddingHorizontal: 16, marginTop: 14 }}>
          <View
        style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}
      >
        <Text style={{ color: C.white, fontSize: 13 }}>{label}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ color: C.light, fontSize: 13, fontWeight: 'bold', backgroundColor: C.card, borderWidth: 1, borderColor: C.line, overflow: 'hidden', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 2, overflow: 'hidden' }}>
            {decimals > 0
              ? clamped.toFixed(decimals).replace('.', ',')
              : Math.round(clamped)}
                          {unit}
          </Text>
          {onKeyframe && <KeyframeButton state={kfState} onPress={onKeyframe} />}
        </View>
      </View>

      <View
        {...pan.panHandlers}
        onLayout={event => {
          widthRef.current = event.nativeEvent.layout.width || 1;
        }}
        style={{ height: 34, justifyContent: 'center' }}
      >
        <View pointerEvents="none" style={{ justifyContent: 'center' }}>
          <View
            style={{
              height: 6,
              borderRadius: 3,
              backgroundColor: C.line,
                          }}
          />
          <View
            style={{
              position: 'absolute',
              left: 0,
              width: `${ratio * 100}%`,
              height: 6,
              borderRadius: 3,
              backgroundColor: C.teal,
            }}
          />
          <View
            style={{
              position: 'absolute',
              left: `${ratio * 100}%`,
              marginLeft: -9,
              width: 18,
              height: 18,
              borderRadius: 9,
              backgroundColor: C.light,
              borderWidth: 2,
              borderColor: C.teal,
            }}
          />
        </View>
      </View>
    </View>
  );
};

// ======================= MISTURA (modos de mesclagem) =======================
// SUBSTITUA todo o bloco antigo, desde "// ===== MISTURA" até o fim de
// "const BlendOpacitySheet = ... };" (linhas ~2559 a ~2757 do App.js).
//
// Formato de cada modo: [id, rótulo, mixBlendMode nativo, cor da interseção no ícone]
// O React Native só suporta estes mixBlendMode: normal, multiply, screen, overlay,
// darken, lighten, color-dodge, color-burn, hard-light, soft-light, difference,
// exclusion, hue, saturation, color, luminosity, plus-lighter.
// Modos sem equivalente nativo usam a aproximação mais próxima (marcada com ~).

const BLEND_GROUPS = [
  { id: 'normal', label: 'Normal', modes: [['normal', 'Normal', 'normal', '#E8A94A']] },
  {
    id: 'dissolve',
    label: 'Dissolução',
    modes: [
      ['dissolve', 'Dissolver', 'normal', '#E8A94A'], // ~ sem equivalente
      ['dancingDissolve', 'Dissolver dançante', 'normal', '#E8A94A'], // ~
    ],
  },
  {
    id: 'dark',
    label: 'Escurecer',
    modes: [
      ['multiply', 'Multiplicar', 'multiply', '#5B4A32'],
      ['darken', 'Escurecer', 'darken', '#3E8E4A'],
      ['darkerColor', 'Cor mais escura', 'darken', '#3E8E4A'], // ~
      ['colorBurn', 'Queimar cor', 'color-burn', '#E5382F'],
      ['classicColorBurn', 'Queimar cor clássico', 'color-burn', '#E5382F'], // ~
      ['linearBurn', 'Superexposição linear', 'multiply', '#C0482F'], // ~
    ],
  },
  {
    id: 'light',
    label: 'Clarear',
    modes: [
      ['screen', 'Tela', 'screen', '#F0B05A'],
      ['lighten', 'Clarear', 'lighten', '#D58CF0'],
      ['lighterColor', 'Cor mais clara', 'lighten', '#D58CF0'], // ~
      ['colorDodge', 'Subexpor cor', 'color-dodge', '#FFE8D0'],
      ['classicColorDodge', 'Subexpor cor clássico', 'color-dodge', '#FFE8D0'], // ~
      ['linearDodge', 'Subexposição linear', 'plus-lighter', '#FFF2E0'],
      ['add', 'Adicionar', 'plus-lighter', '#FFF2E0'],
    ],
  },
  {
    id: 'contrast',
    label: 'Contraste',
    modes: [
      ['overlay', 'Sobrepor', 'overlay', '#F28A4A'],
      ['softLight', 'Luz suave', 'soft-light', '#F28A4A'],
      ['hardLight', 'Luz forte', 'hard-light', '#4A8AF2'],
      ['linearOverlay', 'Sobreposição linear', 'overlay', '#F28A4A'], // ~
            ['vividLight', 'Luz intensa', 'hard-light', '#FFFFFF'], // ~
      ['linearLight', 'Luz linear', 'hard-light', '#4A8AF2'], // ~
      ['pinLight', 'Luz pontual', 'hard-light', '#E8A94A'], // ~
            ['hardMix', 'Mistura forte', 'hard-light', '#4A8AF2'], // ~
    ],
  },
  {
    id: 'diff',
    label: 'Diferença',
    modes: [
      ['difference', 'Diferença', 'difference', '#C03CD0'],
      ['classicDifference', 'Diferença clássica', 'difference', '#C03CD0'],
      ['exclusion', 'Exclusão', 'exclusion', '#9A7AC0'],
      ['subtract', 'Subtrair', 'difference', '#C03CD0'], // ~
      ['divide', 'Divisão', 'exclusion', '#E8A94A'], // ~
    ],
  },
  {
    id: 'colorGroup',
    label: 'Cor',
    modes: [
      ['hue', 'Matiz', 'hue', '#2E9BD6'],
      ['saturation', 'Saturação', 'saturation', '#E8A94A'],
      ['color', 'Cor', 'color', '#2E9BD6'],
      ['luminosity', 'Luminosidade', 'luminosity', '#E8A94A'],
    ],
  },
  {
    id: 'mask',
    label: 'Máscara',
    modes: [
      ['stencilAlpha', 'Máscara', 'normal', '#9AA'], // ~ precisa de MaskedView
      ['stencilLuma', 'Estêncil luma', 'normal', '#9AA'], // ~
      ['silhouetteAlpha', 'Excluir', 'normal', '#9AA'], // ~
      ['silhouetteLuma', 'Silhueta luma', 'normal', '#9AA'], // ~
    ],
  },
  {
    id: 'utility',
    label: 'Utilitário',
    modes: [
      ['alphaAdd', 'Adição de alfa', 'plus-lighter', '#E8A94A'], // ~
      ['luminescentPremul', 'Luminescente pré-multiplicado', 'plus-lighter', '#E8A94A'], // ~
    ],
  },
];

// Mapas gerados a partir da tabela acima (mantêm blendCss() funcionando no resto do app)
const BLEND_CSS = {};
BLEND_GROUPS.forEach(g => g.modes.forEach(m => { BLEND_CSS[m[0]] = m[2]; }));
const blendCss = id => BLEND_CSS[id] || 'normal';

// Ícone: dois quadrados (amarelo + azul) com a interseção na cor do modo
const BlendIcon = ({ overlap }) => (
  <View style={{ width: 34, height: 32 }}>
    <View style={{ position: 'absolute', left: 1, top: 1, width: 21, height: 21, borderRadius: 6, backgroundColor: '#E8A94A' }} />
    <View style={{ position: 'absolute', left: 11, top: 9, width: 21, height: 21, borderRadius: 6, backgroundColor: C.teal }} />
    {/* interseção */}
    <View style={{ position: 'absolute', left: 11, top: 9, width: 11, height: 13, borderTopLeftRadius: 6, backgroundColor: overlap }} />
  </View>
);

// Ícone de meia-lua (contraste) que fica à esquerda do slider
const HalfCircleIcon = () => (
  <Svg width={26} height={26} viewBox="0 0 26 26">
    <Circle cx={13} cy={13} r={11.5} fill="none" stroke={C.white} strokeWidth={2} />
    <Path d="M13 1.5 A11.5 11.5 0 0 0 13 24.5 Z" fill={C.white} />
  </Svg>
);

// Ícone do keyframe (losango com +) e da curva "Linear", desenhados em SVG
const KeyframePlusIcon = () => <FillKeyframeIcon size={30} />;
const LinearCurveIcon = () => <CurveIcon size={30} />;

// Linha da opacidade: ícone + slider grosso + pílula com o valor (igual à imagem)
const OpacityRow = ({ value, onChange, onStart, onEnd }) => {
  const widthRef = useRef(1);
  const startValue = useRef(0);
  const latest = useRef({});
  latest.current = { onChange, onStart, onEnd };

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: () => latest.current.onEnd && latest.current.onEnd(),
      onPanResponderTerminate: () => latest.current.onEnd && latest.current.onEnd(),
      onPanResponderGrant: e => {
        latest.current.onStart && latest.current.onStart();
        const x = e.nativeEvent.locationX || 0;
        const v = Math.round(Math.min(1, Math.max(0, x / widthRef.current)) * 100);
        startValue.current = v;
        latest.current.onChange(v);
      },
      onPanResponderMove: (_, g) => {
              const v = Math.round(Math.min(100, Math.max(0, startValue.current + (g.dx / widthRef.current) * 100)));
        latest.current.onChange(v);
      },
    })
  ).current;

  const ratio = Math.min(100, Math.max(0, value)) / 100;

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingTop: 12, paddingBottom: 8 }}>
      <HalfCircleIcon />
      <View
        {...pan.panHandlers}
        onLayout={e => { widthRef.current = e.nativeEvent.layout.width || 1; }}
        style={{ flex: 1, height: 34, justifyContent: 'center', marginHorizontal: 12 }}
      >
        <View pointerEvents="none" style={{ justifyContent: 'center' }}>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: '#1B2A2D' }} />
          <View style={{ position: 'absolute', left: 0, width: `${ratio * 100}%`, height: 8, borderRadius: 4, backgroundColor: '#1E93A5' }} />
          <View style={{ position: 'absolute', left: `${ratio * 100}%`, marginLeft: -13, width: 26, height: 26, borderRadius: 13, backgroundColor: C.white, borderWidth: 3, borderColor: C.teal }} />
        </View>
      </View>
      <View style={{ backgroundColor: C.tealDeep, borderRadius: 16, minWidth: 66, height: 30, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#4FD4E4', fontSize: 16, fontWeight: 'bold' }}>{Math.round(value)}%</Text>
      </View>
    </View>
  );
};

// Moldura igual à imagem: coluna lateral (voltar / keyframe / Linear) + conteúdo à direita.
// A altura é ~43% da tela, para não cobrir a prévia nem a linha do tempo.
const BlendSheetFrame = ({ onClose, children }) => {
  const { height: winH } = useWindowDimensions();
  return (
    <View
      style={{
        position: 'absolute', bottom: 0, left: 0, right: 0, height: Math.round(winH * 0.43),
        backgroundColor: C.sheet, borderTopLeftRadius: 24, borderTopRightRadius: 24,
        borderWidth: 1, borderColor: C.line, overflow: 'hidden',
        flexDirection: 'row', zIndex: 60, elevation: 60,
      }}
    >
      <View style={{ width: 46, borderRightWidth: 1, borderRightColor: C.line, alignItems: 'center', paddingTop: 22, paddingBottom: 8, justifyContent: 'space-between' }}>
        <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Ionicons name="arrow-back" size={22} color={C.light} />
        </TouchableOpacity>
        <View style={{ alignItems: 'center' }}>
          <KeyframePlusIcon />
          <View style={{ height: 12 }} />
          <LinearCurveIcon />
          <Text style={{ color: C.gray, fontSize: 9, marginTop: 1 }}>Linear</Text>
        </View>
      </View>
      <View style={{ flex: 1 }}>{children}</View>
    </View>
  );
};

const BlendOpacitySheet = ({ layer, onClose, onStart, onEnd, setProp }) => {
  const current = layer.blendMode || 'normal';
  const currentGroup = BLEND_GROUPS.find(g => g.modes.some(m => m[0] === current)) || BLEND_GROUPS[0];
  const [openGroup, setOpenGroup] = useState(currentGroup.id);

  const pick = id => {
    onStart && onStart();
    setProp('blendMode', id);
    onEnd && onEnd();
  };

  return (
    <BlendSheetFrame onClose={onClose}>
      {/* Opacidade fixa no topo; só a lista de modos rola */}
      <OpacityRow
        value={layer.opacity ?? 100}
        onStart={onStart}
        onEnd={onEnd}
        onChange={v => setProp('opacity', v)}
      />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 16 }}>
        <View style={{ paddingHorizontal: 10, paddingTop: 2 }}>
          {BLEND_GROUPS.map(group => {
            const single = group.modes.length === 1;
            const isOpen = openGroup === group.id && !single;
            const isCurrent = group.id === currentGroup.id;
            const currentLabel = (group.modes.find(m => m[0] === current) || [])[1];

            return (
              <View
                key={group.id}
                style={{
                  marginBottom: 7, borderRadius: 14, borderWidth: 1,
                  borderColor: isOpen ? C.teal : C.line, backgroundColor: C.card, overflow: 'hidden',
                }}
              >
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={() => (single ? (pick(group.modes[0][0]), setOpenGroup(group.id)) : setOpenGroup(isOpen ? null : group.id))}
                  style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, height: 40 }}
                >
                  <Text style={{ color: C.white, fontSize: 15, fontWeight: 'bold', flex: 1 }}>{group.label}</Text>
                  {isCurrent && !!currentLabel && (
                    <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: C.tealDeep, borderRadius: 14, paddingHorizontal: 9, paddingVertical: 3, marginRight: 8 }}>
                      <Ionicons name="checkmark-circle" size={13} color={C.teal} />
                      <Text style={{ color: C.teal, fontSize: 12, fontWeight: 'bold', marginLeft: 4 }}>{currentLabel}</Text>
                    </View>
                  )}
                  {!single && <Ionicons name={isOpen ? 'chevron-down' : 'chevron-forward'} size={16} color={C.gray} />}
                </TouchableOpacity>

                {isOpen && (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: 8 }}>
                    {group.modes.map(([id, label, , overlap]) => {
                      const active = current === id;
                      return (
                                              <TouchableOpacity key={id} activeOpacity={0.8} onPress={() => pick(id)} style={{ width: 68, alignItems: 'center', marginHorizontal: 3 }}>
                          <View
                                                      style={{
                              width: 68, height: 62, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
                              backgroundColor: active ? C.tealDeep : '#0F0C0A',
                              borderWidth: 2, borderColor: active ? C.teal : 'transparent',
                            }}
                          >
                            <BlendIcon overlap={overlap} />
                          </View>
                          <Text numberOfLines={1} style={{ color: active ? C.teal : C.gray, fontSize: 11, marginTop: 4, width: 68, textAlign: 'center' }}>
                            {label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                )}
              </View>
            );
          })}
        </View>
      </ScrollView>
    </BlendSheetFrame>
  );
};


                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                

// ======================= MOVER E TRANSFORMAR =======================
// Folha com 4 abas (Mover / Girar / Escala / Inclinar), igual ao design de referência.
// Propriedades da camada (todas animáveis com keyframes):
//   x, y, z (profundidade)          -> Mover
//   rotX, rotY, rotation (Z)        -> Girar
//   scale (geral), scaleX, scaleY   -> Escala  (scaleLock=false = "Eixo livre")
//   skewX, skewY                    -> Inclinar
//   tfEasing                        -> curva entre os keyframes (botão "Linear")
const TF_PERSPECTIVE = 1000;
const tfClamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const tfRound = (n, d = 2) => {
  const m = Math.pow(10, d);
  return Math.round(n * m) / m;
};
const tfFmt = (n, d = 2) => (Number.isFinite(n) ? n : 0).toFixed(d).replace('.', ',');

// Lista de transformações do React Native para a forma (a ordem importa:
// posição -> giro 3D -> giro Z -> inclinação -> escala, assim a escala e a
// inclinação acontecem nos eixos da própria forma, como nos editores de vídeo).
const tfTransform = (layer, val) => {
  const z = tfClamp(val(layer, 'z', 0), -3000, TF_PERSPECTIVE - 100);
  const depth = TF_PERSPECTIVE / (TF_PERSPECTIVE - z); // Z maior = mais perto = maior
  const uni = val(layer, 'scale', 100) / 100;
  const sx = Math.max(0.001, uni * (val(layer, 'scaleX', 100) / 100) * depth);
  const sy = Math.max(0.001, uni * (val(layer, 'scaleY', 100) / 100) * depth);
  const rotX = val(layer, 'rotX', 0);
  const rotY = val(layer, 'rotY', 0);
  const skewX = tfClamp(val(layer, 'skewX', 0), -80, 80);
  const skewY = tfClamp(val(layer, 'skewY', 0), -80, 80);
  const list = [];

  if (rotX || rotY) list.push({ perspective: TF_PERSPECTIVE });
  list.push({ translateX: val(layer, 'x', 0) }, { translateY: val(layer, 'y', 0) });
  if (rotX) list.push({ rotateX: `${rotX}deg` });
  if (rotY) list.push({ rotateY: `${rotY}deg` });
  list.push({ rotate: `${val(layer, 'rotation', 0)}deg` });
  if (skewX) list.push({ skewX: `${skewX}deg` });
  if (skewY) list.push({ skewY: `${skewY}deg` });
  list.push({ scaleX: sx }, { scaleY: sy });

  return list;
};

const TF_TAB_PROPS = {
  move: [['x', 0], ['y', 0], ['z', 0]],
  rotate: [['rotX', 0], ['rotY', 0], ['rotation', 0]],
  scale: [['scale', 100], ['scaleX', 100], ['scaleY', 100]],
    skew: [['skewX', 0], ['skewY', 0]],
};

const TfSkewIcon = ({ color, size = 26 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M8 6 H21 L16 18 H3 Z" fill="none" stroke={color} strokeWidth={1.8} strokeLinejoin="round" />
  </Svg>
);

const TfTabButton = ({ label, active, onPress, children }) => (
  <TouchableOpacity
    activeOpacity={0.8}
    onPress={onPress}
    style={{
      width: 52,
      height: 54,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: active ? C.tealDeep : C.card,
      borderWidth: 1.5,
      borderColor: active ? C.teal : C.line,
    }}
  >
    {children}
    <Text style={{ color: active ? C.white : C.light, fontSize: 10, fontWeight: 'bold', marginTop: 3 }}>{label}</Text>
  </TouchableOpacity>
);

// Caixinha numérica (toque para digitar). `active` = eixo selecionado (aba Girar).
const TfNumBox = ({ value, decimals = 2, unit = '', active = false, onCommit, onFocus }) => (
  <TextInput
    key={String(value)}
    defaultValue={tfFmt(value, decimals) + unit}
    keyboardType="numbers-and-punctuation"
    selectTextOnFocus
    onFocus={onFocus}
    onEndEditing={e => {
      const n = parseFloat(String(e.nativeEvent.text).replace(',', '.').replace(/[^0-9.\-]/g, ''));
      if (Number.isFinite(n)) onCommit(n);
    }}
    style={{
      height: 44,
      borderRadius: 12,
      textAlign: 'center',
      fontSize: 17,
      fontWeight: 'bold',
      color: active ? C.white : C.teal,
      backgroundColor: active ? C.tealDeep : C.card,
      borderWidth: 1.5,
      borderColor: active ? C.teal : C.line,
      paddingVertical: 0,
    }}
  />
);

// Área de arrastar (aba Mover)
const TfPad = ({ onStart, onMove, onEnd, hint, depth }) => {
  const latest = useRef({});
  latest.current = { onStart, onMove, onEnd };

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => latest.current.onStart && latest.current.onStart(),
      onPanResponderMove: (_, g) => latest.current.onMove(g.dx, g.dy),
      onPanResponderRelease: () => latest.current.onEnd && latest.current.onEnd(),
      onPanResponderTerminate: () => latest.current.onEnd && latest.current.onEnd(),
    })
  ).current;

  const corner = pos => (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        width: 26,
        height: 26,
        borderColor: C.gold,
        ...pos,
      }}
    />
  );

  return (
    <View
      {...pan.panHandlers}
      style={{
        flex: 1,
                marginTop: 10,
        marginBottom: 12,
        borderRadius: 18,
        borderWidth: 1,
        borderStyle: 'dashed',
        borderColor: C.line,
        backgroundColor: '#0F0C0A',
        alignItems: 'center',
                justifyContent: 'center',
      }}
    >
      {corner({ top: 8, left: 8, borderTopWidth: 2, borderLeftWidth: 2, borderTopLeftRadius: 6 })}
      {corner({ top: 8, right: 8, borderTopWidth: 2, borderRightWidth: 2, borderTopRightRadius: 6 })}
      {corner({ bottom: 8, left: 8, borderBottomWidth: 2, borderLeftWidth: 2, borderBottomLeftRadius: 6 })}
      {corner({ bottom: 8, right: 8, borderBottomWidth: 2, borderRightWidth: 2, borderBottomRightRadius: 6 })}
      <Ionicons name={depth ? 'swap-vertical' : 'move'} size={34} color={C.teal} />
      <Text style={{ color: C.gray, fontSize: 14, marginTop: 8, textAlign: 'center', paddingHorizontal: 20 }}>{hint}</Text>
    </View>
  );
};

// Mostrador circular (aba Girar): gira quantas voltas quiser
const TfDial = ({ value, onChange, onStart, onEnd, size = 176 }) => {
  const latest = useRef({});
  latest.current = { value, onChange, onStart, onEnd };
  const st = useRef({ prev: 0, total: 0 });
  const c = size / 2;
  const R = 62;

  const angleAt = e => {
    const ne = e.nativeEvent || {};
    return (Math.atan2((ne.locationY || 0) - c, (ne.locationX || 0) - c) * 180) / Math.PI;
  };

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: e => {
        st.current.prev = angleAt(e);
        st.current.total = latest.current.value || 0;
        latest.current.onStart && latest.current.onStart();
      },
      onPanResponderMove: e => {
        const a = angleAt(e);
        let d = a - st.current.prev;
        if (d > 180) d -= 360;
        if (d < -180) d += 360;
        st.current.prev = a;
        st.current.total += d;
        latest.current.onChange(tfRound(st.current.total, 2));
      },
      onPanResponderRelease: () => latest.current.onEnd && latest.current.onEnd(),
      onPanResponderTerminate: () => latest.current.onEnd && latest.current.onEnd(),
    })
  ).current;

  let ticks = '';
  for (let i = 0; i < 72; i++) {
    const a = (i * 5 * Math.PI) / 180;
    const long = i % 6 === 0;
    const r1 = R + 8;
    const r2 = R + (long ? 20 : 14);
    ticks += `M${(c + r1 * Math.sin(a)).toFixed(1)} ${(c - r1 * Math.cos(a)).toFixed(1)} L${(c + r2 * Math.sin(a)).toFixed(1)} ${(c - r2 * Math.cos(a)).toFixed(1)} `;
  }

  const v = Number.isFinite(value) ? value : 0;
  const turns = Math.trunc(v / 360);
  const rest = v - turns * 360;
  const ta = (v * Math.PI) / 180;

  return (
    <View {...pan.panHandlers} style={{ width: size, height: size, alignSelf: 'center' }}>
      <Svg width={size} height={size} pointerEvents="none">
        <Path d={ticks} stroke="#5A4636" strokeWidth={2.5} strokeLinecap="round" />
        <Circle cx={c} cy={c} r={R} fill="#0F0C0A" stroke="#2B2420" strokeWidth={2} />
        <Circle cx={c + R * Math.sin(ta)} cy={c - R * Math.cos(ta)} r={8} fill={C.teal} />
      </Svg>
      <View pointerEvents="none" style={{ ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: C.gray, fontSize: 14 }}>{turns}×</Text>
        <Text style={{ color: C.teal, fontSize: 28, fontWeight: 'bold' }}>{tfFmt(rest, 2)}°</Text>
      </View>
    </View>
  );
};

// Régua infinita: a agulha fica parada no centro e as marcas rolam por baixo.
//  mode="scale"  -> arrastar multiplica o valor (sem limite, igual ao app de referência)
//  mode="linear" -> arrastar soma/subtrai (use min/max se precisar limitar)
const TF_TICK_GAP = 12;
const TfRuler = ({ label, value, mode = 'linear', pxPerUnit = 6, min = -Infinity, max = Infinity, onChange, onStart, onEnd }) => {
  const [w, setW] = useState(240);
  const startPos = useRef(0);
  const latest = useRef({});
  latest.current = { value, mode, pxPerUnit, min, max, onChange, onStart, onEnd };

  const toPos = (v, m, k) => (m === 'scale' ? Math.log(Math.max(0.01, v)) * 80 : v * k);
  const fromPos = (p, m, k) => (m === 'scale' ? Math.exp(p / 80) : p / k);

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        const L = latest.current;
        startPos.current = toPos(L.value, L.mode, L.pxPerUnit);
        L.onStart && L.onStart();
      },
      onPanResponderMove: (_, g) => {
        const L = latest.current;
        const next = fromPos(startPos.current - g.dx, L.mode, L.pxPerUnit);
        L.onChange(tfRound(tfClamp(next, L.min, L.max), 1));
      },
      onPanResponderRelease: () => latest.current.onEnd && latest.current.onEnd(),
      onPanResponderTerminate: () => latest.current.onEnd && latest.current.onEnd(),
    })
  ).current;

  const c = w / 2;
  const pos0 = toPos(value, mode, pxPerUnit);
  const k0 = Math.floor((pos0 - c) / TF_TICK_GAP);
  const k1 = Math.ceil((pos0 + c) / TF_TICK_GAP);
  const ticks = [];
  for (let k = k0; k <= k1; k++) {
    const x = c + (k * TF_TICK_GAP - pos0);
    const big = (((k % 5) + 5) % 5) === 0;
    ticks.push(
      <View
        key={k}
        style={{
          position: 'absolute',
          left: x - 0.75,
          top: big ? 6 : 11,
          width: 1.5,
          height: big ? 34 : 24,
          backgroundColor: '#8C6A4E',
          opacity: Math.max(0.08, 1 - Math.abs(x - c) / c),
        }}
      />
    );
  }

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        height: 46,
        marginTop: 10,
        borderRadius: 14,
        backgroundColor: '#0F0C0A',
        paddingLeft: 12,
        paddingRight: 10,
      }}
    >
      <Text style={{ color: C.light, fontSize: 15, fontWeight: 'bold', width: 34 }}>{label}</Text>
      <View
        {...pan.panHandlers}
        onLayout={e => setW(e.nativeEvent.layout.width || 240)}
        style={{ flex: 1, height: 46, overflow: 'hidden' }}
      >
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {ticks}
          <View
            style={{
              position: 'absolute',
              left: c - 2,
              top: 4,
              width: 4,
              height: 38,
              borderRadius: 2,
              backgroundColor: C.teal,
            }}
          />
        </View>
      </View>
    </View>
  );
};



const TransformSheet = ({ layer, val, kfStateOf, onClose, onStart, onEnd, setProp, setProps, toggleKfs }) => {
  const { height: winH } = useWindowDimensions();
  const [tab, setTab] = useState('move');
  const [rotAxis, setRotAxis] = useState('z');
  const [zMode, setZMode] = useState(false);
  const startV = useRef({ x: 0, y: 0, z: 0 });

  const lock = layer.scaleLock !== false;
  const run = fn => {
    onStart();
    fn();
    onEnd();
  };

  // ---- Keyframe (losango) e curva da aba atual ----
  const tabProps = TF_TAB_PROPS[tab];
  const states = tabProps.map(([p]) => kfStateOf(layer, p));
  const kfState = states.some(s => s === 'on') ? 'on' : states.every(s => s === 'none') ? 'none' : 'has';
  // Em cima de um keyframe: remove os que estão ali. Fora dele: cria no instante atual.
  const onKeyframe = () =>
    toggleKfs(
      kfState === 'on'
        ? tabProps.filter(([p]) => kfStateOf(layer, p) === 'on')
        : tabProps.filter(([p]) => kfStateOf(layer, p) !== 'on')
    );

  const easing = layer.tfEasing || 'linear';
  const easingLabel = (FILL_EASINGS.find(([id]) => id === easing) || FILL_EASINGS[0])[1];
  const cycleEasing = () => {
    const i = FILL_EASINGS.findIndex(([id]) => id === easing);
    run(() => setProp('tfEasing', FILL_EASINGS[(i + 1) % FILL_EASINGS.length][0]));
  };

  // ---- Aba Mover ----
  const renderMove = () => (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
        {[['x', 'X'], ['y', 'Y'], ['z', 'Z']].map(([prop, label]) => (
          <View key={prop} style={{ flex: 1, alignItems: 'center' }}>
            <View style={{ alignSelf: 'stretch' }}>
              <TfNumBox
                value={val(prop, 0)}
                onCommit={n => run(() => setProps({ [prop]: tfRound(prop === 'z' ? tfClamp(n, -3000, 900) : n) }))}
              />
            </View>
            <TouchableOpacity
              disabled={prop !== 'z'}
              onPress={() => setZMode(m => !m)}
              hitSlop={{ top: 6, bottom: 6, left: 14, right: 14 }}
            >
              <Text style={{ color: prop === 'z' && zMode ? C.teal : C.gray, fontSize: 14, marginTop: 6, fontWeight: prop === 'z' && zMode ? 'bold' : 'normal' }}>
                {label}
              </Text>
            </TouchableOpacity>
          </View>
        ))}
      </View>
      <TfPad
        depth={zMode}
        hint={zMode ? 'Deslize para cima/baixo para ajustar a profundidade (Z)' : 'Deslize aqui para mover a camada'}
        onStart={() => {
          startV.current = { x: val('x', 0), y: val('y', 0), z: val('z', 0) };
          onStart();
        }}
        onMove={(dx, dy) =>
          zMode
            ? setProps({ z: tfRound(tfClamp(startV.current.z - dy * 2, -3000, 900)) })
            : setProps({ x: tfRound(startV.current.x + dx), y: tfRound(startV.current.y + dy) })
        }
        onEnd={onEnd}
      />
    </View>
  );

  // ---- Aba Girar ----
  const rotProp = { x: 'rotX', y: 'rotY', z: 'rotation' }[rotAxis];
  const renderRotate = () => (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
        {[['x', 'rotX', 'X'], ['y', 'rotY', 'Y'], ['z', 'rotation', 'Z']].map(([axis, prop, label]) => (
          <View key={axis} style={{ flex: 1, alignItems: 'center' }}>
            <View style={{ alignSelf: 'stretch' }}>
              <TfNumBox
                value={val(prop, 0)}
                active={rotAxis === axis}
                                onFocus={() => setRotAxis(axis)}
                onCommit={n => run(() => setProps({ [prop]: tfRound(n) }))}
              />
            </View>
            <TouchableOpacity onPress={() => setRotAxis(axis)} hitSlop={{ top: 6, bottom: 6, left: 14, right: 14 }}>
              <Text style={{ color: rotAxis === axis ? C.teal : C.gray, fontSize: 14, marginTop: 6 }}>{label}</Text>
            </TouchableOpacity>
          </View>
        ))}
      </View>
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <TfDial
          value={val(rotProp, 0)}
          onStart={onStart}
          onEnd={onEnd}
          onChange={v => setProps({ [rotProp]: v })}
        />
      </View>
    </View>
  );

  // ---- Aba Escala ----
  const baseW = Math.max(1, val('width', 500));
    const baseH = Math.max(1, val('height', 500));
  const uni = Math.max(1, val('scale', 100));
  const mx = Math.max(1, val('scaleX', 100));
  const my = Math.max(1, val('scaleY', 100));
  const effX = (uni * mx) / 100; // % efetivo no eixo X
  const effY = (uni * my) / 100;

  const commitSize = (axis, size) => {
    const eff = Math.max(1, (size / (axis === 'w' ? baseW : baseH)) * 100);
    run(() => {
      if (lock) setProp('scale', tfRound((eff * 100) / (axis === 'w' ? mx : my), 1));
      else setProp(axis === 'w' ? 'scaleX' : 'scaleY', tfRound((eff * 100) / uni, 1));
    });
  };

  const toggleLock = () => run(() => setProp('scaleLock', !lock));

  const renderScale = () => (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', marginTop: 14 }}>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <View style={{ alignSelf: 'stretch' }}>
            <TfNumBox value={(baseW * effX) / 100} decimals={1} onCommit={n => commitSize('w', n)} />
          </View>
          <Text style={{ color: C.gray, fontSize: 14, marginTop: 6 }}>Largura</Text>
        </View>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={toggleLock}
          style={{
            width: 42,
            height: 44,
            marginHorizontal: 6,
            borderRadius: 12,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: lock ? C.tealDeep : C.card,
            borderWidth: 1.5,
            borderColor: lock ? C.teal : C.line,
          }}
        >
          <MaterialCommunityIcons name={lock ? 'link-variant' : 'link-variant-off'} size={22} color={lock ? C.teal : C.gray} />
        </TouchableOpacity>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <View style={{ alignSelf: 'stretch' }}>
            <TfNumBox value={(baseH * effY) / 100} decimals={1} onCommit={n => commitSize('h', n)} />
          </View>
          <Text style={{ color: C.gray, fontSize: 14, marginTop: 6 }}>Altura</Text>
        </View>
      </View>

      <TouchableOpacity
        activeOpacity={0.8}
        onPress={toggleLock}
        style={{
          alignSelf: 'flex-start',
          flexDirection: 'row',
          alignItems: 'center',
          marginTop: 12,
          paddingHorizontal: 16,
          height: 42,
          borderRadius: 12,
          backgroundColor: lock ? C.tealDeep : C.card,
          borderWidth: 1,
          borderColor: lock ? C.tealDeep : C.line,
        }}
      >
        <MaterialCommunityIcons name={lock ? 'link-variant' : 'link-variant-off'} size={20} color={lock ? C.teal : C.gray} />
        <Text style={{ color: lock ? C.white : C.light, fontSize: 17, fontWeight: 'bold', marginLeft: 8 }}>
          {lock ? 'Proporcional' : 'Eixo livre'}
        </Text>
      </TouchableOpacity>

      {lock ? (
        <TfRuler
          label="XY"
          mode="scale"
          value={uni}
          onStart={onStart}
          onEnd={onEnd}
          onChange={v => setProp('scale', Math.max(1, v))}
        />
      ) : (
        <>
          <TfRuler
            label="X"
            value={effX}
            mode="scale"
            onStart={onStart}
            onEnd={onEnd}
            onChange={v => setProp('scaleX', tfRound((Math.max(1, v) * 100) / uni, 1))}
          />
          <TfRuler
            label="Y"
            value={effY}
            mode="scale"
            onStart={onStart}
            onEnd={onEnd}
            onChange={v => setProp('scaleY', tfRound((Math.max(1, v) * 100) / uni, 1))}
          />
        </>
      )}
    </View>
  );

  // ---- Aba Inclinar ----
  const renderSkew = () => (
    <View style={{ flex: 1 }}>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
        {[['skewX', 'Inclinação X'], ['skewY', 'Inclinação Y']].map(([prop, label]) => (
          <View key={prop} style={{ flex: 1, alignItems: 'center' }}>
            <View style={{ alignSelf: 'stretch' }}>
              <TfNumBox
                value={val(prop, 0)}
                unit="°"
                onCommit={n => run(() => setProps({ [prop]: tfRound(tfClamp(n, -80, 80)) }))}
              />
            </View>
            <Text style={{ color: C.gray, fontSize: 14, marginTop: 6 }}>{label}</Text>
          </View>
        ))}
      </View>
  <TfRuler label="X" mode="linear" pxPerUnit={6} value={val('skewX', 0)} min={-80} max={80} onStart={onStart} onEnd={onEnd} onChange={v => setProps({ skewX: v })} />
<TfRuler label="Y" mode="linear" pxPerUnit={6} value={val('skewY', 0)} min={-80} max={80} onStart={onStart} onEnd={onEnd} onChange={v => setProps({ skewY: v })} />
    </View>
  );

  const body = tab === 'move' ? renderMove() : tab === 'rotate' ? renderRotate() : tab === 'scale' ? renderScale() : renderSkew();
  const iconColor = t => (tab === t ? C.teal : C.light);

  return (
    <View
      style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        height: Math.round(winH * 0.43),
        backgroundColor: C.sheet,
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        borderWidth: 1,
        borderColor: C.line,
        overflow: 'hidden',
        flexDirection: 'row',
        zIndex: 60,
        elevation: 60,
      }}
    >
      {/* Alça decorativa */}
      <View pointerEvents="none" style={{ position: 'absolute', top: 8, left: 0, right: 0, alignItems: 'center' }}>
        <View style={{ width: 60, height: 5, borderRadius: 3, backgroundColor: '#3B2B22' }} />
      </View>

      {/* Coluna da esquerda: voltar / keyframe / curva */}
      <View style={{ width: 46, borderRightWidth: 1, borderRightColor: C.line, alignItems: 'center', paddingTop: 22, paddingBottom: 8, justifyContent: 'space-between' }}>
        <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Ionicons name="arrow-back" size={22} color={C.light} />
        </TouchableOpacity>
        <View style={{ alignItems: 'center' }}>
          <TouchableOpacity onPress={onKeyframe} activeOpacity={0.7} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <FillKeyframeIcon state={kfState} size={30} />
          </TouchableOpacity>
          <View style={{ height: 14 }} />
          <TouchableOpacity onPress={cycleEasing} activeOpacity={0.7} style={{ alignItems: 'center' }} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            {easing === 'linear' ? (
              <LinearCurveIcon />
            ) : (
              <CurveIcon size={28} color={C.teal} />
            )}
            <Text style={{ color: easing === 'linear' ? C.gray : C.teal, fontSize: 9, marginTop: 1 }}>{easingLabel}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Conteúdo da aba */}
      <View style={{ flex: 1, paddingHorizontal: 10, paddingTop: 6 }}>{body}</View>

      {/* Coluna da direita: abas */}
      <View style={{ width: 66, alignItems: 'center', paddingTop: 20, paddingRight: 6, gap: 8 }}>
        <TfTabButton label="Mover" active={tab === 'move'} onPress={() => setTab('move')}>
          <Ionicons name="move" size={24} color={iconColor('move')} />
        </TfTabButton>
        <TfTabButton label="Girar" active={tab === 'rotate'} onPress={() => setTab('rotate')}>
          <Ionicons name="reload" size={24} color={iconColor('rotate')} />
        </TfTabButton>
        <TfTabButton label="Escala" active={tab === 'scale'} onPress={() => setTab('scale')}>
          <Ionicons name="resize" size={24} color={iconColor('scale')} />
        </TfTabButton>
        <TfTabButton label="Inclinar" active={tab === 'skew'} onPress={() => setTab('skew')}>
          <TfSkewIcon color={iconColor('skew')} size={24} />
        </TfTabButton>
      </View>
    </View>
  );
};

// ======================= EDITAR FORMA (novo design) =======================
// Cada linha: [botão com o nome] [régua infinita] [caixa de valor]
// A linha selecionada (verde) é a que o losango (keyframe) da coluna esquerda controla.
const EsRuler = ({ value, ppu = 4, min = -Infinity, max = Infinity, decimals = 0, active, onGrab, onChange, onStart, onEnd, limits, accent }) => {
  const [w, setW] = useState(150);
  const startPos = useRef(0);
  const latest = useRef({});
  latest.current = { value, ppu, min, max, decimals, onGrab, onChange, onStart, onEnd };

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      // só assume o toque quando o gesto é horizontal (assim a lista ainda rola na vertical)
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 3 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        const L = latest.current;
        startPos.current = (L.value || 0) * L.ppu;
        L.onGrab && L.onGrab();
        L.onStart && L.onStart();
      },
      onPanResponderMove: (_, g) => {
        const L = latest.current;
        const next = (startPos.current - g.dx) / L.ppu;
        L.onChange(tfRound(tfClamp(next, L.min, L.max), L.decimals));
      },
            onPanResponderRelease: () => latest.current.onEnd && latest.current.onEnd(),
      onPanResponderTerminate: () => latest.current.onEnd && latest.current.onEnd(),
    })
  ).current;

  const c = w / 2;
  const pos0 = (value || 0) * ppu;
  const k0 = Math.floor((pos0 - c) / TF_TICK_GAP);
  const k1 = Math.ceil((pos0 + c) / TF_TICK_GAP);
  const ticks = [];
  for (let k = k0; k <= k1; k++) {
    // com limites, não há riscos além do mínimo e do máximo
    if (limits && (k * TF_TICK_GAP < min * ppu - 0.01 || k * TF_TICK_GAP > max * ppu + 0.01)) continue;
    const x = c + (k * TF_TICK_GAP - pos0);
    const big = (((k % 5) + 5) % 5) === 0;
    ticks.push(
      <View
        key={k}
        style={{
          position: 'absolute',
          left: x - 0.75,
          top: big ? 6 : 12,
          width: 1.5,
          height: big ? 40 : 28,
          backgroundColor: '#8C6A4E',
          opacity: Math.max(0.08, 1 - Math.abs(x - c) / c),
        }}
      />
    );
  }

  return (
    <View
      {...pan.panHandlers}
      onLayout={e => setW(e.nativeEvent.layout.width || 150)}
      style={{ flex: 1, minWidth: 0, height: 52, borderRadius: 12, backgroundColor: '#0F0C0A', overflow: 'hidden' }}
    >
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {ticks}
        <View
          style={{
            position: 'absolute',
            left: c - 1.5,
            top: 2,
            width: 3,
            height: 48,
            borderRadius: 2,
            backgroundColor: active ? C.teal : (accent || C.white),
          }}
        />
      </View>
    </View>
  );
};

// Caixa de valor pequena. 1º toque = só seleciona; toque de novo (já selecionada) = abre o teclado
const EsBox = ({ value, decimals = 0, unit = '', active = false, height = 52, onSelect, onFocus, onCommit }) => (
  <View style={{ flex: 1, minWidth: 0, height }}>
      <TextInput
            key={String(value)}
                  defaultValue={tfFmt(value, decimals) + unit}
                        keyboardType="numbers-and-punctuation"
                              selectTextOnFocus
                                    onFocus={onFocus}
                                          onEndEditing={e => {
                                                  const n = parseFloat(String(e.nativeEvent.text).replace(',', '.').replace(/[^0-9.\-]/g, ''));
                                                          if (Number.isFinite(n)) onCommit(n);
                                                                }}
                                                                      style={{
                                                                              width: '100%',
                                                                                      height: '100%',
                                                                                              borderRadius: 10,
                                                                                                      textAlign: 'center',
                                                                                                              fontSize: height < 40 ? 14 : 17,
                                                                                                                      fontWeight: 'bold',
                                                                                                                              color: active ? C.teal : C.white,
                                                                                                                                      backgroundColor: C.card,
                                                                                                                                              borderWidth: 1,
                                                                                                                                                      borderColor: active ? C.tealDeep : C.line,
                                                                                                                                                              paddingVertical: 0,
                                                                                                                                                                      paddingHorizontal: 2,
                                                                                                                                                                            }}
                                                                                                                                                                                />
                                                                                                                                                                                    {!active && (
                                                                                                                                                                                          <TouchableOpacity
                                                                                                                                                                                                  activeOpacity={1}
                                                                                                                                                                                                          onPress={onSelect}
                                                                                                                                                                                                                  style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
                                                                                                                                                                                                                        />
                                                                                                                                                                                                                            )}
                                                                                                                                                                                                                              </View>
                                                                                                                                                                                                                              );

// Passo da régua (pixels por unidade) conforme o tamanho da faixa de valores
const esPpu = (min, max) => {
  const r = max - min;
  if (!Number.isFinite(r)) return 1;
  if (r <= 2) return 250;
  if (r <= 20) return 20;
  if (r <= 130) return 5;
  if (r <= 400) return 1.6;
  return 0.8;
};

const EditShapeSheet = ({ layer, val, kfStateOf, onClose, onStart, onEnd, setProp, setProps, toggleKfs }) => {
  const { height: winH } = useWindowDimensions();
  const [activeId, setActiveId] = useState(null);
  const [axisOf, setAxisOf] = useState({});

  const L = layer;
  const D = SHAPE_DEFAULTS[L.shape] || {};
  const rows = [];
  const num = o => rows.push({ kind: 'num', decimals: 0, ...o });
  const pair = o => rows.push({ kind: 'pair', decimals: 0, min: -6000, max: 6000, ppu: 1, ...o });
  const toggle = o => rows.push({ kind: 'toggle', ...o });
  const run = fn => {
    onStart();
    fn();
    onEnd();
  };

  const pointPair = (key, label) => {
    const pt = val(key, D[key]) || { x: 0, y: 0 };
    pair({ id: key, label, read: [pt.x, pt.y], entries: (axis, v) => ({ [key]: { ...pt, [axis]: v } }), kf: [[key, D[key]]] });
  };
  const pointNum = (key, label, max) =>
    num({ id: key, label, key, value: val(key, D[key]), min: 1, max, kf: [[key, D[key]]] });

  if (POINT_SHAPES.includes(L.shape)) {
    if (L.shape === 'linha') {
      pointPair('p1', 'Ponto 1');
      pointPair('p2', 'Ponto 2');
    } else if (L.shape === 'linhalarga') {
      pointPair('p1', 'Ponto inicial');
      pointPair('p2', 'Ponto final');
      pointNum('lw', 'Largura', 1000);
    } else if (L.shape === 'seta') {
      pointPair('p1', 'Ponto inicial');
      pointPair('p2', 'Ponto final');
      pointNum('tw', 'Largura da cauda', 600);
      pointNum('hw', 'Largura da ponta', 800);
      pointNum('hl', 'Comprimento da ponta', 1000);
    } else {
      pointPair('p1', 'Ponto 1');
      pointPair('p2', 'Ponto 2');
      pointPair('p3', 'Ponto 3');
      (POINT_KEYS[L.shape] || []).slice(3).forEach((key, i) => pointPair(key, `Ponto ${i + 4}`));
      toggle({ id: 'closed', label: 'Fechado', key: 'closed', on: !!(L.closed ?? D.closed) });
    }
  } else {
    const sizeKeys = ['width', 'height'];
    if (!L.px || L.shape === 'cruz' || L.shape === 'selo' || L.shape === 'balão') {
      pair({
        id: 'size',
        label: 'Tamanho',
        read: [val('width', 500), val('height', 500)],
        entries: (axis, v) => ({ [axis === 'x' ? 'width' : 'height']: Math.max(1, v) }),
        min: 1,
        max: 6000,
        kf: [['width', 500], ['height', 500]],
      });
    }
    if (L.px && L.shape === 'balão') {
      pair({
        id: 'tail',
        label: 'Cauda',
        read: [val('tailX', D.tailX), val('tailY', D.tailY)],
        entries: (axis, v) => ({ [axis === 'x' ? 'tailX' : 'tailY']: v }),
        kf: [['tailX', D.tailX], ['tailY', D.tailY]],
      });
    }
    if (POLY_SHAPES.includes(L.shape) || STAR_SHAPES.includes(L.shape) || L.shape === 'multifoil') {
      const def = defaultSidesOf(L.shape);
      num({
        id: 'sides',
        label: L.shape === 'multifoil' ? 'Pontas' : 'Lados',
        key: 'sides',
        value: val('sides', def),
        min: 3,
        max: L.shape === 'multifoil' ? 20 : 16,
        kf: [['sides', def]],
      });
    }
    if (STAR_SHAPES.includes(L.shape)) {
      const def = STAR_DEFAULTS[L.shape].sharpness;
      num({ id: 'sharpness', label: 'Agudez das pontas', key: 'sharpness', value: val('sharpness', def), min: 0.05, max: 0.95, decimals: 2, kf: [['sharpness', def]] });
    }
    if (RECT_SHAPES.includes(L.shape)) {
      const cmax = Math.max(1, Math.round(Math.min(val('width', 500), val('height', 500)) / 2));
      num({ id: 'corners', label: 'Cantos', key: 'corners', value: val('corners', 0), min: 0, max: cmax, kf: [['corners', 0]] });
    }
    ((L.px ? PARAM_SLIDERS_PX[L.shape] : PARAM_SLIDERS[L.shape]) || []).forEach(ctl => {
      if (ctl.hideWhenClosed && (L.closed ?? PARAM_DEFAULTS[L.shape].closed)) return;
      if (ctl.toggle) {
        toggle({ id: ctl.key, label: ctl.label, key: ctl.key, on: !!(L[ctl.key] ?? PARAM_DEFAULTS[L.shape][ctl.key]) });
        return;
      }
      const def = ctl.kf ? SHAPE_DEFAULTS[L.shape][ctl.key] : PARAM_DEFAULTS[L.shape][ctl.key];
      num({
        id: ctl.key,
        label: ctl.label,
        key: ctl.key,
        value: ctl.kf ? val(ctl.key, def) : L[ctl.key] ?? def,
        min: ctl.min,
        max: ctl.max,
        decimals: ctl.decimals || 0,
        unit: ctl.unit || '',
        kf: ctl.kf ? [[ctl.key, def]] : [],
      });
    });
    num({
      id: 'rotation',
      label: L.shape === 'multifoil' ? 'Ângulo' : 'Ângulo da forma',
      key: 'rotation',
      value: val('rotation', 0),
      min: -360,
      max: 360,
      decimals: 2,
      unit: '°',
      ppu: 1.5,
      kf: [['rotation', 0]],
    });
  }

  const active = rows.find(r => r.id === activeId) || rows.find(r => r.kind !== 'toggle') || rows[0];
  const kfProps = (active && active.kf) || [];
  const states = kfProps.map(([p]) => kfStateOf(L, p));
  const kfState = !kfProps.length || states.every(s => s === 'none') ? 'none' : states.every(s => s === 'on') ? 'on' : 'has';
  const onKeyframe = () => {
    if (!kfProps.length) return;
    toggleKfs(kfState === 'on' ? kfProps : kfProps.filter(([p]) => kfStateOf(L, p) !== 'on'));
  };

  const easeProp = kfProps.length && TF_KF_PROPS.includes(kfProps[0][0]) ? 'tfEasing' : 'shEasing';
  const easing = L[easeProp] || 'linear';
  const easingLabel = (FILL_EASINGS.find(([id]) => id === easing) || FILL_EASINGS[0])[1];
  const cycleEasing = () => {
    const i = FILL_EASINGS.findIndex(([id]) => id === easing);
    run(() => setProp(easeProp, FILL_EASINGS[(i + 1) % FILL_EASINGS.length][0]));
  };

  const renderRow = row => {
    const isActive = active && row.id === active.id;
    const labelBtn = (
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={() => setActiveId(row.id)}
        style={{
          width: 84,
          height: 52,
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 4,
          backgroundColor: isActive ? C.tealDeep : C.card,
          borderWidth: 1.5,
          borderColor: isActive ? C.teal : C.line,
        }}
      >
        <Text numberOfLines={2} style={{ color: isActive ? C.teal : C.light, fontSize: 12, fontWeight: 'bold', textAlign: 'center' }}>
          {row.label}
        </Text>
      </TouchableOpacity>
    );

    if (row.kind === 'toggle') {
      return (
        <View key={row.id} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
          {labelBtn}
          <View style={{ flex: 1 }} />
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => run(() => setProp(row.key, !row.on))}
            style={{ width: 52, height: 30, borderRadius: 15, backgroundColor: row.on ? C.teal : C.surface2, justifyContent: 'center', paddingHorizontal: 3 }}
          >
            <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: C.white, alignSelf: row.on ? 'flex-end' : 'flex-start' }} />
          </TouchableOpacity>
        </View>
      );
    }

    if (row.kind === 'pair') {
      const axis = axisOf[row.id] || 'x';
      const idx = axis === 'x' ? 0 : 1;
      const set = (ax, v) => setProps(row.entries(ax, v));
      return (
        <View key={row.id} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8, gap: 6 }}>
          {labelBtn}
          <EsRuler
            value={row.read[idx]}
            ppu={row.ppu}
            min={row.min}
            max={row.max}
                        decimals={row.decimals}
            active={isActive}
            onGrab={() => setActiveId(row.id)}
            onStart={onStart}
            onEnd={onEnd}
            onChange={v => set(axis, v)}
          />
          <View style={{ width: 88, gap: 4, overflow: 'hidden' }}>
            {[['x', 'X'], ['y', 'Y']].map(([ax, lb]) => (
              <View key={ax} style={{ flexDirection: 'row', alignItems: 'center', height: 24 }}>
                <Text style={{ color: C.gray, fontSize: 11, width: 14 }}>{lb}</Text>
                <EsBox
                  value={row.read[ax === 'x' ? 0 : 1]}
                  decimals={row.decimals}
                  height={24}
                  active={isActive && axis === ax}
                                    onSelect={() => {
                                                          setActiveId(row.id);
                                                                              setAxisOf(m => ({ ...m, [row.id]: ax }));
                                                                                                }}
                                    
                  onFocus={() => {
                    setActiveId(row.id);
                    setAxisOf(m => ({ ...m, [row.id]: ax }));
                  }}
                  onCommit={n => run(() => set(ax, tfRound(tfClamp(n, row.min, row.max), row.decimals)))}
                />
              </View>
            ))}
          </View>
        </View>
      );
    }

    return (
      <View key={row.id} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8, gap: 6 }}>
        {labelBtn}
        <EsRuler
          value={row.value}
          ppu={row.ppu || esPpu(row.min, row.max)}
          min={row.min}
          max={row.max}
          decimals={row.decimals}
          active={isActive}
          onGrab={() => setActiveId(row.id)}
          onStart={onStart}
          onEnd={onEnd}
          onChange={v => setProp(row.key, v)}
        />
        <View style={{ width: 88 }}>
          <EsBox
            value={row.value}
            decimals={row.decimals}
            unit={row.unit || ''}
            active={isActive}
                        onSelect={() => setActiveId(row.id)}
            onFocus={() => setActiveId(row.id)}
            onCommit={n => run(() => setProp(row.key, tfRound(tfClamp(n, row.min, row.max), row.decimals)))}
          />
        </View>
      </View>
    );
  };

  return (
    <View
      style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        height: Math.round(winH * 0.43),
        backgroundColor: C.sheet,
        borderTopLeftRadius: 24,
        borderTopRightRadius: 24,
        borderWidth: 1,
        borderColor: C.line,
        overflow: 'hidden',
        flexDirection: 'row',
        zIndex: 60,
        elevation: 60,
      }}
    >
      <View pointerEvents="none" style={{ position: 'absolute', top: 8, left: 0, right: 0, alignItems: 'center' }}>
        <View style={{ width: 60, height: 5, borderRadius: 3, backgroundColor: '#3B2B22' }} />
      </View>

      {/* Coluna da esquerda: voltar / keyframe / curva */}
      <View style={{ width: 46, borderRightWidth: 1, borderRightColor: C.line, alignItems: 'center', paddingTop: 22, paddingBottom: 8, justifyContent: 'space-between' }}>
        <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Ionicons name="arrow-back" size={22} color={C.light} />
        </TouchableOpacity>
        <View style={{ alignItems: 'center' }}>
          <TouchableOpacity
            onPress={onKeyframe}
            disabled={!kfProps.length}
            activeOpacity={0.7}
            style={{ opacity: kfProps.length ? 1 : 0.35 }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <FillKeyframeIcon state={kfState} size={30} />
          </TouchableOpacity>
          <View style={{ height: 14 }} />
          <TouchableOpacity
            onPress={cycleEasing}
            disabled={!kfProps.length}
            activeOpacity={0.7}
            style={{ alignItems: 'center', opacity: kfProps.length ? 1 : 0.35 }}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            {easing === 'linear' ? <LinearCurveIcon /> : <CurveIcon size={28} color={C.teal} />}
            <Text style={{ color: easing === 'linear' ? C.gray : C.teal, fontSize: 9, marginTop: 1 }}>{easingLabel}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Linhas */}
      <View style={{ flex: 1 }}>
        <Text style={{ color: C.gold, fontSize: 11, fontWeight: 'bold', letterSpacing: 1.5, marginTop: 20, marginLeft: 12, marginBottom: 8 }}>
          EDITAR FORMA
        </Text>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingHorizontal: 10, paddingBottom: 16 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {rows.map(renderRow)}
        </ScrollView>
      </View>
    </View>
  );
};

// ======================= MOLDURA DE SELEÇÃO DE TAMANHO FIXO =======================
// A moldura e as alças são desenhadas na tela (fora da forma), então continuam do
// mesmo tamanho mesmo quando a forma é ampliada, girada ou inclinada.
const tfProject = (layer, val, px, py) => {
  const R = Math.PI / 180;
    const z = tfClamp(val(layer, 'z', 0), -3000, TF_PERSPECTIVE - 100);
      const depth = TF_PERSPECTIVE / (TF_PERSPECTIVE - z);
        const uni = val(layer, 'scale', 100) / 100;
          const sx = Math.max(0.001, uni * (val(layer, 'scaleX', 100) / 100) * depth);
            const sy = Math.max(0.001, uni * (val(layer, 'scaleY', 100) / 100) * depth);
              const rotX = val(layer, 'rotX', 0) * R;
                const rotY = val(layer, 'rotY', 0) * R;
                  const rotZ = val(layer, 'rotation', 0) * R;
                    const tx = Math.tan(tfClamp(val(layer, 'skewX', 0), -80, 80) * R);
                      const ty = Math.tan(tfClamp(val(layer, 'skewY', 0), -80, 80) * R);

                        let x = px * sx;
                          let y = py * sy;
                            y = y + ty * x;
                              x = x + tx * y;
                                const xz = x * Math.cos(rotZ) - y * Math.sin(rotZ);
                                  const yz = x * Math.sin(rotZ) + y * Math.cos(rotZ);
                                    const x4 = xz * Math.cos(rotY);
                                      const z4 = -xz * Math.sin(rotY);
                                        const y5 = yz * Math.cos(rotX) - z4 * Math.sin(rotX);
                                          const z5 = yz * Math.sin(rotX) + z4 * Math.cos(rotX);
                                            const f = rotX || rotY ? TF_PERSPECTIVE / Math.max(50, TF_PERSPECTIVE - z5) : 1;

                                              return { x: x4 * f + val(layer, 'x', 0), y: y5 * f + val(layer, 'y', 0) };
                                              };

                                              const ShapeSelection = ({ layer, info, val, kp }) => {
                                                const SZ = 2400;
                                                  const P = (px, py) => tfProject(layer, val, px, py);
                                                    const sw = 1.5;
                                                      let body = null;

                                                        if (info.point) {
                                                            const dots = POINT_KEYS[layer.shape] || ['p1', 'p2'];
                                                                body = dots.map(key => {
                                                                      const q = P(info.values[key].x * kp, info.values[key].y * kp);
                                                                            return <Circle key={key} cx={q.x} cy={q.y} r={6} fill="#FFFFFF" stroke={C.teal} strokeWidth={2} />;
                                                                                });
                                                                                  } else {
                                                                                      const hw = info.w / 2;
                                                                                          const hh = info.h / 2;
                                                                                              const c = [P(-hw, -hh), P(hw, -hh), P(hw, hh), P(-hw, hh)];
                                                                                                  const m = [P(0, -hh), P(hw, 0), P(0, hh), P(-hw, 0)];
                                                                                                      const ctr = P(0, 0);
                                                                                                          const away = (edge, from) => {
                                                                                                                const dx = edge.x - from.x;
                                                                                                                      const dy = edge.y - from.y;
                                                                                                                            const d = Math.hypot(dx, dy) || 1;
                                                                                                                                  return { x: edge.x + (dx / d) * 20, y: edge.y + (dy / d) * 20 };
                                                                                                                                      };
                                                                                                                                          const rTop = away(m[0], m[2]);
                                                                                                                                              const rBot = away(m[2], m[0]);
                                                                                                                                                  const ang = (a, b) => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
                                                                                                                                                      const pts = c.map(q => `${q.x},${q.y}`).join(' ');

                                                                                                                                                          body = (
                                                                                                                                                                <>
                                                                                                                                                                        <Polygon points={pts} fill="none" stroke={C.teal} strokeWidth={sw} />
                                                                                                                                                                                <Path d={`M${m[0].x} ${m[0].y} L${rTop.x} ${rTop.y} M${m[2].x} ${m[2].y} L${rBot.x} ${rBot.y}`} stroke={C.teal} strokeWidth={1} />
                                                                                                                                                                                        {[rTop, rBot].map((q, i) => (
                                                                                                                                                                                                  <Circle key={'r' + i} cx={q.x} cy={q.y} r={3.5} fill="#FFFFFF" />
                                                                                                                                                                                                          ))}
                                                                                                                                                                                                                  {m.map((q, i) => (
                                                                                                                                                                                                                            <Rect
                                                                                                                                                                                                                                        key={'m' + i}
                                                                                                                                                                                                                                                    x={q.x - 3.5}
                                                                                                                                                                                                                                                                y={q.y - 3.5}
                                                                                                                                                                                                                                                                            width={7}
                                                                                                                                                                                                                                                                                        height={7}
                                                                                                                                                                                                                                                                                                    fill="#FFFFFF"
                                                                                                                                                                                                                                                                                                                stroke={C.teal}
                                                                                                                                                                                                                                                                                                                            strokeWidth={1}
                                                                                                                                                                                                                                                                                                                                        transform={`rotate(${ang(c[i], c[(i + 1) % 4])} ${q.x} ${q.y})`}
                                                                                                                                                                                                                                                                                                                                                  />
                                                                                                                                                                                                                                                                                                                                                          ))}
                                                                                                                                                                                                                                                                                                                                                                  {c.map((q, i) => (
                                                                                                                                                                                                                                                                                                                                                                            <Circle key={'c' + i} cx={q.x} cy={q.y} r={4.5} fill="#FFFFFF" stroke={C.teal} strokeWidth={1.5} />
                                                                                                                                                                                                                                                                                                                                                                                    ))}
                                                                                                                                                                                                                                                                                                                                                                                            <Rect x={ctr.x - 3} y={ctr.y - 3} width={6} height={6} fill="none" stroke="#E0A040" strokeWidth={1} />
                                                                                                                                                                                                                                                                                                                                                                                                  </>
                                                                                                                                                                                                                                                                                                                                                                                                      );
                                                                                                                                                                                                                                                                                                                                                                                                        }

                                                                                                                                                                                                                                                                                                                                                                                                          return (
                                                                                                                                                                                                                                                                                                                                                                                                              <View pointerEvents="none" style={{ position: 'absolute', left: '50%', top: '50%', width: 0, height: 0 }}>
                                                                                                                                                                                                                                                                                                                                                                                                                    <Svg
                                                                                                                                                                                                                                                                                                                                                                                                                            width={SZ}
                                                                                                                                                                                                                                                                                                                                                                                                                                    height={SZ}
                                                                                                                                                                                                                                                                                                                                                                                                                                            viewBox={`${-SZ / 2} ${-SZ / 2} ${SZ} ${SZ}`}
                                                                                                                                                                                                                                                                                                                                                                                                                                                    pointerEvents="none"
                                                                                                                                                                                                                                                                                                                                                                                                                                                            style={{ position: 'absolute', left: -SZ / 2, top: -SZ / 2 }}
                                                                                                                                                                                                                                                                                                                                                                                                                                                                  >
                                                                                                                                                                                                                                                                                                                                                                                                                                                                          {body}
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                </Svg>
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    </View>
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      );
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      };

// Lê x/y do toque tanto no celular (nativeEvent.pageX) quanto na web (touches[0].pageX)
const getTouchPoint = event => {
  const ne = (event && event.nativeEvent) || {};
  const touch =
    (ne.touches && ne.touches[0]) ||
    (ne.changedTouches && ne.changedTouches[0]) ||
    ne;

  const x = Number.isFinite(touch.pageX) ? touch.pageX : touch.clientX;
  const y = Number.isFinite(touch.pageY) ? touch.pageY : touch.clientY;

  return {
    x: Number.isFinite(x) ? x : 0,
    y: Number.isFinite(y) ? y : 0,
  };
};

// Corrige camadas salvas com valores inválidos (NaN vira null no JSON)
const sanitizeLayer = layer => ({
  ...layer,
  start:
    Number.isFinite(layer.start) && layer.start >= 0 ? layer.start : 0,
  duration:
    Number.isFinite(layer.duration) &&
    layer.duration >= (layer.type === 'video' ? 0.5 : 0.001)
      ? layer.duration
      : 5,
  ...(layer.type === 'video' && layer.duration < 0.5 ? { probed: false } : null),
});

// ---- Armazenamento permanente das mídias ----
// O ImagePicker devolve um endereço TEMPORÁRIO (cache no celular / blob: na web).
// Ele deixa de existir quando o app é fechado, por isso a foto sumia.
// Aqui copiamos o arquivo para um local permanente e guardamos só a chave (mediaKey).
const MEDIA_DIR =
  Platform.OS === 'web' ? null : new Directory(Paths.document, 'media');

const IDB_NAME = 'dzx_motion_media';
const IDB_STORE = 'files';
const blobUrlCache = {};

const openMediaDb = () =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(IDB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(IDB_STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const idbPut = async (key, blob) => {
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(blob, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
};

const idbGet = async key => {
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const request = db
      .transaction(IDB_STORE, 'readonly')
            .objectStore(IDB_STORE)
      .get(key);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
};

const idbDelete = async key => {
  const db = await openMediaDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
};

// Apaga os arquivos permanentes de uma lista de mediaKeys.
const deleteStoredMedia = async keys => {
  for (const key of keys) {
    try {
      if (Platform.OS === 'web') {
        await idbDelete(key);
        delete blobUrlCache[key];
      } else {
        const file = new File(MEDIA_DIR, key);
        if (file.exists) file.delete();
      }
    } catch (error) {
      console.log('Erro ao apagar mídia:', error);
    }
  }
};

const projectMediaKeys = project =>
  [
    ...(project.layers || []),
    ...(project.mediaLibrary || []),
    ...(project.audioLibrary || []),
  ]
    .map(item => item && item.mediaKey)
    .filter(Boolean);

const guessExtension = (uri, name, kind) => {
  const fromName = /\.([A-Za-z0-9]{2,5})$/.exec(String(name || ''));
  if (fromName) return fromName[1].toLowerCase();

  const clean = String(uri || '').split('?')[0];
  const fromUri = /\.([A-Za-z0-9]{2,5})$/.exec(clean);
  if (fromUri) return fromUri[1].toLowerCase();

  if (kind === 'video') return 'mp4';
  if (kind === 'audio') return 'mp3';
  return 'jpg';
};

// Copia a mídia para um local permanente. Devolve { uri, mediaKey }.
const persistMedia = async (uri, name, kind) => {
  const id = String(Date.now()) + Math.random().toString(36).slice(2, 7);

  try {
    if (Platform.OS === 'web') {
      const blob = await (await fetch(uri)).blob();
      await idbPut(id, blob);
      blobUrlCache[id] = URL.createObjectURL(blob);
      return { uri: blobUrlCache[id], mediaKey: id };
    }

    if (!MEDIA_DIR.exists) {
      MEDIA_DIR.create({ intermediates: true, idempotent: true });
    }

    const fileName = `${id}.${guessExtension(uri, name, kind)}`;
    const destination = new File(MEDIA_DIR, fileName);
    new File(uri).copy(destination);

    return { uri: destination.uri, mediaKey: fileName };
  } catch (error) {
    console.log('Erro ao salvar mídia permanente:', error);
        return { uri, mediaKey: null };
  }
};

// Recria o uri válido de um item salvo a partir da mediaKey.
const resolveMediaUri = async item => {
  if (!item || !item.mediaKey) return item;

  try {
    if (Platform.OS === 'web') {
      if (!blobUrlCache[item.mediaKey]) {
        const blob = await idbGet(item.mediaKey);
        if (!blob) return item;
        blobUrlCache[item.mediaKey] = URL.createObjectURL(blob);
      }
      return { ...item, uri: blobUrlCache[item.mediaKey] };
    }
    return { ...item, uri: new File(MEDIA_DIR, item.mediaKey).uri };
  } catch (error) {
    console.log('Erro ao restaurar mídia:', error);
    return item;
  }
};

const rehydrateProject = async project => ({
  ...project,
  layers: await Promise.all(
    (project.layers || []).map(async layer => {
      const restored = await resolveMediaUri(layer);
            if (!layer || !layer.fillMediaKey) return restored;
      const fill = await resolveMediaUri({ mediaKey: layer.fillMediaKey, uri: layer.fillUri });
      return { ...restored, fillUri: fill.uri };
    })
  ),
  mediaLibrary: await Promise.all(
    (project.mediaLibrary || []).map(resolveMediaUri)
  ),
  audioLibrary: await Promise.all(
    (project.audioLibrary || []).map(resolveMediaUri)
  ),
});

// ===== DISSOLVER E MÁSCARA (web) =====
const MASK_MODES = ['stencilAlpha', 'stencilLuma', 'silhouetteAlpha', 'silhouetteLuma'];
const noiseCache = {};
const noiseUrl = (pct, seed) => {
  const key = pct + '_' + seed;
  if (!noiseCache[key]) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    let n = 1234 + seed * 7919;
    for (let y = 0; y < 128; y++)
      for (let x = 0; x < 128; x++) {
        n = (n * 16807) % 2147483647;
        if ((n % 100) < pct) ctx.fillRect(x, y, 1, 1);
      }
    noiseCache[key] = c.toDataURL();
  }
  return `url(${noiseCache[key]})`;
};

const layerLook = (layer, time) => {
  const opacity = (layer.opacity ?? 100) / 100;
  const mode = layer.blendMode;
  if (Platform.OS === 'web' && (mode === 'dissolve' || mode === 'dancingDissolve') && opacity < 1) {
    const seed = mode === 'dancingDissolve' ? Math.floor(time * 12) % 12 : 0;
    const url = noiseUrl(Math.round(opacity * 100), seed);
    return { opacity: 1, maskImage: url, WebkitMaskImage: url, maskSize: '128px 128px', WebkitMaskSize: '128px 128px' };
  }
  if (Platform.OS !== 'web' && MaskedView && (mode === 'dissolve' || mode === 'dancingDissolve') && opacity < 1) {
    return { opacity: 1 };
  }
  return { opacity, mixBlendMode: blendCss(mode) };
};

const maskCss = urls => urls.length ? {
  maskImage: urls.join(','), WebkitMaskImage: urls.join(','),
  maskSize: '100% 100%', WebkitMaskSize: '100% 100%',
  maskComposite: 'intersect', WebkitMaskComposite: 'source-in',
} : null;

// Transforma o desenho da camada de máscara em uma imagem do tamanho da tela
const buildMask = (root, mode, opacity) => {
  const box = root && root.firstElementChild;
  if (!box) return null;
  const W = root.offsetWidth, H = root.offsetHeight;
  const w = box.offsetWidth, h = box.offsetHeight;
  const t = getComputedStyle(box).transform;
  let inner = '';
  box.querySelectorAll('svg').forEach(svg => {
    if (svg.parentElement.closest('svg')) return;
    const css = getComputedStyle(svg);
    let x = parseFloat(css.left) || 0, y = parseFloat(css.top) || 0;
    for (let el = svg.parentElement; el && el !== box; el = el.parentElement) {
      x += el.offsetLeft; y += el.offsetTop;
    }
    const copy = svg.cloneNode(true);
    copy.removeAttribute('style');
    copy.removeAttribute('class');
    copy.setAttribute('x', x);
    copy.setAttribute('y', y);
    copy.setAttribute('width', parseFloat(css.width));
    copy.setAttribute('height', parseFloat(css.height));
    copy.setAttribute('overflow', 'visible');
    inner += new XMLSerializer().serializeToString(copy);
    svg.style.opacity = '0';
  });
  const luma = mode.endsWith('Luma');
  const cut = mode.startsWith('silhouette');
  const filter =
    (luma ? '<feColorMatrix in="SourceGraphic" type="luminanceToAlpha" result="m"/>' : '<feOffset in="SourceGraphic" result="m"/>') +
    (cut ? '<feFlood flood-color="white"/><feComposite operator="out" in2="m"/>' : '<feMerge><feMergeNode in="m"/></feMerge>');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">` +
    `<filter id="dzxm" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}" color-interpolation-filters="sRGB">${filter}</filter>` +
    `<g filter="url(#dzxm)"><g opacity="${opacity}" transform="translate(${box.offsetLeft + w / 2} ${box.offsetTop + h / 2}) ${t === 'none' ? '' : t} translate(${-w / 2} ${-h / 2})">${inner}</g></g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
};

const MaskStep = ({ layer, below, children, onMedia }) => {
  const ref = useRef(null);
  const [url, setUrl] = useState(null);
  useEffect(() => {
    const next = buildMask(ref.current, layer.blendMode, (layer.opacity ?? 100) / 100);
    if (next !== url) { setUrl(next); onMedia(layer.id, next); }
  });
  useEffect(() => () => {
    onMedia(layer.id, null);
    ref.current?.querySelectorAll('svg').forEach(svg => { svg.style.opacity = ''; });
  }, []);
  const full = [StyleSheet.absoluteFill, { zIndex: 'auto' }];
  return (
    <>
      <View style={[full, maskCss(url ? [url] : [])]}>{below}</View>
      <View ref={ref} style={full}>{children}</View>
    </>
  );
};

// Cada máscara recorta tudo o que está abaixo dela
// ---- Versão nativa (Android/iOS) de Dissolver e Máscara ----
// Dissolver: máscara de pontos aleatórios (grade 40x40 esticada sobre o preview).
// Máscara / Estêncil: MaskedView recorta tudo o que está abaixo pelo alfa da camada.
// Excluir / Silhueta: pinta a cor de fundo do projeto no formato da camada (equivale a apagar).
// Os modos "luma" usam o alfa da camada (aproximação: o MaskedView não lê luminância).
const NATIVE_STENCIL_MODES = ['stencilAlpha', 'stencilLuma'];
const NATIVE_CUT_MODES = ['silhouetteAlpha', 'silhouetteLuma'];
const NOISE_GRID = 40;
const noisePathCache = {};
const noisePath = (pct, seed) => {
  const key = pct + '_' + seed;
  if (!noisePathCache[key]) {
    let n = 1234 + seed * 7919;
    let d = '';
    for (let y = 0; y < NOISE_GRID; y++)
      for (let x = 0; x < NOISE_GRID; x++) {
        n = (n * 16807) % 2147483647;
        if ((n % 100) < pct) d += `M${x} ${y}h1v1h-1z`;
      }
    noisePathCache[key] = d;
  }
  return noisePathCache[key];
};

const NoiseMaskElement = ({ pct, seed }) => (
  <View style={StyleSheet.absoluteFill}>
    <Svg width="100%" height="100%" viewBox={`0 0 ${NOISE_GRID} ${NOISE_GRID}`} preserveAspectRatio="none">
      <Path d={noisePath(pct, seed)} fill="#000" />
    </Svg>
  </View>
);

// native = { base, backgroundColor, time } (só no Android/iOS; na web fica undefined)
const composeLayers = (layers, nodes, onMedia, native, adjust) => {
  const useNative = Platform.OS !== 'web' && !!MaskedView && !!native;

  return layers.reduce((below, layer, i) => {
    const mode = layer.blendMode;

    // Camada de ajuste: desenha uma cópia de tudo que está abaixo dentro da área da camada
    if (adjust && hasAdjust(layer)) {
      return [...below, (
        <AdjustmentNode key={'adj' + layer.id} layer={layer} below={below}
          look={layerLook(layer, adjust.time)} transform={tfTransform(layer, adjust.val)}
          backgroundColor={adjust.backgroundColor} />
      )];
    }

    if (Platform.OS === 'web') {
      return MASK_MODES.includes(mode)
        ? [<MaskStep key={'mask' + layer.id} layer={layer} below={below} onMedia={onMedia}>{nodes[i]}</MaskStep>]
        : [...below, nodes[i]];
    }

    if (!useNative) return [...below, nodes[i]];

    if (NATIVE_STENCIL_MODES.includes(mode)) {
      return [
        <MaskedView
          key={'nmask' + layer.id}
          style={StyleSheet.absoluteFill}
                    maskElement={<View style={StyleSheet.absoluteFill}>{nodes[i]}</View>}
        >
                  <View style={StyleSheet.absoluteFill}>{below}</View>
        </MaskedView>,
      ];
    }

    if (NATIVE_CUT_MODES.includes(mode)) {
      return [
        ...below,
        <MaskedView
          key={'ncut' + layer.id}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
          maskElement={<View style={StyleSheet.absoluteFill}>{nodes[i]}</View>}
        >
          <View style={[StyleSheet.absoluteFill, { backgroundColor: native.backgroundColor }]} />
        </MaskedView>,
      ];
    }

    const opacity = (layer.opacity ?? 100) / 100;
    if ((mode === 'dissolve' || mode === 'dancingDissolve') && opacity < 1) {
      const seed = mode === 'dancingDissolve' ? Math.floor((native.time || 0) * 12) % 12 : 0;
      return [
        ...below,
        <MaskedView
          key={'ndis' + layer.id}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
          maskElement={<NoiseMaskElement pct={Math.round(opacity * 100)} seed={seed} />}
        >
          {nodes[i]}
        </MaskedView>,
      ];
    }

    return [...below, nodes[i]];
  }, useNative ? [native.base] : []);
};

// Lê a duração real do vídeo e gera uma miniatura (web e celular)
const probeVideo = uri => new Promise(resolve => {
  let finished = false;
  let timer = null;
  const end = (duration, thumb, cleanup) => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    try { cleanup && cleanup(); } catch (e) {}
    resolve({ duration: Number.isFinite(duration) && duration > 0 ? duration : null, thumb: thumb || null });
  };

  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const v = document.createElement('video');
    v.preload = 'auto';
    v.muted = true;
    v.playsInline = true;
    const cleanup = () => { v.removeAttribute('src'); v.load(); };
    timer = setTimeout(() => end(v.duration, null, cleanup), 10000);
    v.onerror = () => end(null, null, cleanup);
    v.onloadedmetadata = () => {
      try {
        v.currentTime = Math.min(1, (v.duration || 1) / 2);
      } catch (e) {
        end(v.duration, null, cleanup);
      }
    };
    v.onseeked = () => {
      let thumb = null;
      try {
        const w = 160;
        const h = Math.max(1, Math.round((w * (v.videoHeight || 9)) / (v.videoWidth || 16)));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d').drawImage(v, 0, 0, w, h);
        thumb = canvas.toDataURL('image/jpeg', 0.6);
      } catch (e) {}
      end(v.duration, thumb, cleanup);
    };
    v.src = uri;
    return;
  }

  let p = null;
  try {
    p = createVideoPlayer({ uri });
  } catch (e) {
    end(null, null);
    return;
  }
  const cleanup = () => { try { p.release(); } catch (e) {} };
  timer = setTimeout(() => end(p ? p.duration : null, null, cleanup), 10000);
  const handle = async () => {
    const d = p.duration;
    let thumb = null;
    try {
      if (typeof p.generateThumbnailsAsync === 'function') {
        const list = await p.generateThumbnailsAsync([Math.min(1, (d || 1) / 2)], { maxWidth: 320 });
        thumb = list && list[0] ? list[0] : null;
      }
    } catch (e) {}
    end(d, thumb, cleanup);
  };
  const sub = p.addListener('statusChange', ({ status }) => {
    if (status === 'readyToPlay') { sub.remove(); handle(); }
    else if (status === 'error') end(null, null, cleanup);
  });
  if (p.status === 'readyToPlay') handle();
});

// Miniatura pode ser texto (web) ou objeto (celular)
const thumbSource = t => (typeof t === 'string' ? { uri: t } : t);

// Vídeo/imagem do preview (usado na web e no Android/iOS)
const PreviewMedia = ({ layer, player }) =>
  layer && layer.type === 'video' ? (
    <VideoView
      key={layer.uri}
      player={player}
      style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }}
      contentFit="contain"
      nativeControls={false}
      surfaceType="textureView"
    />
  ) : layer && layer.type === 'image' ? (
    <Image
      source={{ uri: layer.uri }}
      style={StyleSheet.absoluteFill}
      resizeMode="contain"
    />
  ) : null;

// ===================== PUPPET: alfinetes que deformam a foto / o vídeo =====================
// layer.puppet = { enabled, pins:[{ id, rx, ry, x, y, kf:[{t,x,y}] }], engine, meshMode, density, expansion, showMesh, numberPins, sway }
// rx/ry = posição de repouso do alfinete (0..1 dentro da imagem); x/y = onde ele está agora; kf = quadros-chave (t em segundos da camada).
const PUP_DEFAULT = {
  enabled: true,
  pins: [],
  engine: 'advanced',
  meshMode: 'contour',
  density: 18,
  expansion: 4,
  showMesh: true,
  numberPins: false,
  sway: { on: false, force: 30, speed: 1 },
  physics: [],
  sways: [],
  contourTick: 0,
};
const PUP_COLORS = ['#E5705F', '#27B3C6', '#E0A040', '#829B83', '#C9A97F', '#B98A61'];
const PUP_CLIP = { data: null };
const PUP_NAT = {};

const pupClamp = (v, a, b) => Math.max(a, Math.min(b, v));

const pupGet = layer => {
  const raw = (layer && layer.puppet) || {};
  return { ...PUP_DEFAULT, ...raw, pins: raw.pins || [], physics: raw.physics || [], sways: raw.sways || [], sway: { ...PUP_DEFAULT.sway, ...(raw.sway || {}) } };
};
const pupActive = layer => !!(layer && layer.puppet && layer.puppet.enabled !== false && layer.puppet.pins && layer.puppet.pins.length > 0);

// Onde o alfinete está no instante t. Com quadros-chave, interpola suavemente.
const pupPinPos = (pin, t) => {
  const k = pin.kf;
  if (!k || !k.length) return { x: pin.x, y: pin.y };
  if (t <= k[0].t) return { x: k[0].x, y: k[0].y };
  const last = k[k.length - 1];
  if (t >= last.t) return { x: last.x, y: last.y };
  for (let i = 0; i < k.length - 1; i++) {
    const a = k[i];
    const b = k[i + 1];
    if (t >= a.t && t <= b.t) {
      const f = (t - a.t) / Math.max(1e-6, b.t - a.t);
      const e = f * f * (3 - 2 * f);
      return { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e };
    }
  }
  return { x: last.x, y: last.y };
};

// Arrastar um alfinete: sem quadros-chave muda a posição; com quadros-chave grava um no instante t.
const pupSetPos = (pin, t, x, y) => {
  if (!pin.kf || !pin.kf.length) return { ...pin, x, y };
  const kf = pin.kf.filter(k => Math.abs(k.t - t) >= 0.02);
  kf.push({ t, x, y });
  kf.sort((a, b) => a.t - b.t);
  return { ...pin, kf };
};

// Física: cadeia de alfinetes (raiz -> ponta). A raiz segue a sua própria animação; os outros seguem a raiz
// presos por molas, com gravidade e vento. A simulação roda sempre do início em passos fixos (1/60 s) e fica
// em cache, então arrastar a timeline dá sempre o mesmo resultado.
const PUP_PHYS = { key: '' };
const pupPhysics = (puppet, t, aspect) => {
  const groups = (puppet.physics || []).filter(g => g.on !== false);
  if (!groups.length) return null;
  const byId = {};
  puppet.pins.forEach(p => { byId[p.id] = p; });
  const chains = groups
    .map(g => ({ g, ids: (g.pins || []).filter(id => byId[id]) }))
    .filter(c => c.ids.length >= 2);
  if (!chains.length) return null;
  const key = aspect.toFixed(3) + JSON.stringify([
    puppet.pins.map(p => [p.id, p.rx, p.ry, p.x, p.y, p.kf]),
    chains.map(c => [c.ids, c.g.stiffness, c.g.damping, c.g.gravity, c.g.wind]),
  ]);
  const dt = 1 / 60;
  const user = (id, tau) => {
    const c = pupPinPos(byId[id], tau);
    return [c.x * aspect, c.y];
  };
  if (PUP_PHYS.key !== key) {
    const order = [];
    chains.forEach(c => c.ids.slice(1).forEach(id => order.push(id)));
    const pos = new Float64Array(order.length * 2);
    order.forEach((id, i) => { const u = user(id, 0); pos[2 * i] = u[0]; pos[2 * i + 1] = u[1]; });
    PUP_PHYS.key = key;
    PUP_PHYS.order = order;
    PUP_PHYS.pos = pos;
    PUP_PHYS.vel = new Float64Array(order.length * 2);
    PUP_PHYS.steps = [Float64Array.from(pos)];
    PUP_PHYS.k = 0;
  }
  const C = PUP_PHYS;
  const want = Math.min(Math.max(0, Math.floor(t / dt)), 7200);
  while (C.k < want) {
    const tau = C.k * dt;
    let o = 0;
    chains.forEach(ch => {
      const g = ch.g;
      const k = 8 + (g.stiffness == null ? 50 : g.stiffness) * 0.6;
      const c = 0.4 + (g.damping == null ? 40 : g.damping) * 0.07;
      const grav = (g.gravity == null ? 30 : g.gravity) * 0.02;
      const wind = (g.wind || 0) * 0.03;
      let prevSim = user(ch.ids[0], tau);
      for (let i = 1; i < ch.ids.length; i++, o++) {
        // distância fixa entre os alfinetes (da pose parada); só a raiz anima
        const u0 = user(ch.ids[i], 0);
        const p0 = user(ch.ids[i - 1], 0);
        const tx = prevSim[0] + (u0[0] - p0[0]);
        const ty = prevSim[1] + (u0[1] - p0[1]);
        const gust = 0.6 + 0.4 * Math.sin(Math.PI * tau + i);
        const ax = k * (tx - C.pos[2 * o]) - c * C.vel[2 * o] + wind * gust;
        const ay = k * (ty - C.pos[2 * o + 1]) - c * C.vel[2 * o + 1] + grav;
        C.vel[2 * o] += ax * dt;
        C.vel[2 * o + 1] += ay * dt;
        C.pos[2 * o] += C.vel[2 * o] * dt;
        C.pos[2 * o + 1] += C.vel[2 * o + 1] * dt;
        prevSim = [C.pos[2 * o], C.pos[2 * o + 1]];
      }
    });
    C.k++;
    C.steps.push(Float64Array.from(C.pos));
  }
  const snap = C.steps[Math.min(want, C.steps.length - 1)];
  const out = {};
  C.order.forEach((id, i) => { out[id] = [snap[2 * i] / aspect, snap[2 * i + 1]]; });
  return out;
};

// Balanço: a ponta da cadeia balança em onda (a raiz fica parada). A força pode ser animada com quadros-chave.
const pupForceAt = (g, t) => {
  const k = g.forceKf;
  if (!k || !k.length) return g.force == null ? 30 : g.force;
  if (t <= k[0].t) return k[0].v;
  const last = k[k.length - 1];
  if (t >= last.t) return last.v;
  for (let i = 0; i < k.length - 1; i++) {
    if (t >= k[i].t && t <= k[i + 1].t) {
      const f = (t - k[i].t) / Math.max(1e-6, k[i + 1].t - k[i].t);
      return k[i].v + (k[i + 1].v - k[i].v) * f * f * (3 - 2 * f);
    }
  }
  return last.v;
};
const pupForceKfState = (g, t) => {
  const k = g.forceKf;
  if (!k || !k.length) return 'none';
  return k.some(x => Math.abs(x.t - t) < 0.03) ? 'on' : 'has';
};
const pupApplySway = (cur, out, idx, force, speed, t, aspect) => {
  for (let n = 1; n < idx.length; n++) {
    const a = cur[idx[n - 1]], b = cur[idx[n]];
    const dx = (b.x - a.x) * aspect;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1e-6;
    const amp = len * (force / 100) * (n / (idx.length - 1));
    const wave = Math.sin(Math.PI * speed * t - n * 0.7);
    out[idx[n]].x += ((-dy / len) * amp * wave) / aspect;
    out[idx[n]].y += (dx / len) * amp * wave;
  }
};

// Posições-alvo de todos os alfinetes (com a física e o balanço: cada alfinete depois do primeiro balança em onda)
const pupTargets = (puppet, t, aspect) => {
  const cur = puppet.pins.map(p => pupPinPos(p, t));
  const phys = pupPhysics(puppet, t, aspect);
  if (phys) {
    puppet.pins.forEach((p, i) => {
      if (phys[p.id]) cur[i] = { x: phys[p.id][0], y: phys[p.id][1] };
    });
  }
  const out = cur.map(c => ({ x: c.x, y: c.y }));
  let any = false;
  const sw = puppet.sway;
  if (sw && sw.on && cur.length >= 2) {
    pupApplySway(cur, out, cur.map((_, i) => i), sw.force, sw.speed, t, aspect);
    any = true;
  }
  (puppet.sways || []).forEach(g => {
    if (g.on === false) return;
    const idx = (g.pins || []).map(id => puppet.pins.findIndex(p => p.id === id)).filter(i => i >= 0);
    if (idx.length < 2) return;
    pupApplySway(cur, out, idx, pupForceAt(g, t), g.speed == null ? 1 : g.speed, t, aspect);
    any = true;
  });
  return any ? out : cur;
};

// Função de deformação: (u,v) de repouso -> (x,y) deformado (tudo em 0..1 da imagem).
// Avançado = mínimos quadrados móveis (a figura gira e dobra inteira). Legado = média ponderada dos deslocamentos.
const pupMakeWarp = (puppet, t, aspect) => {
  const P = puppet.pins.map(p => [p.rx * aspect, p.ry]);
  const T = pupTargets(puppet, t, aspect).map(c => [c.x * aspect, c.y]);
  const n = P.length;
  const adv = puppet.engine !== 'legacy';
  const W = new Array(n);
  return (u, v) => {
    if (!n) return [u, v];
    const X = u * aspect;
    const Y = v;
    let sw = 0, px = 0, py = 0, qx = 0, qy = 0;
    for (let i = 0; i < n; i++) {
      const dx = X - P[i][0];
      const dy = Y - P[i][1];
      const d2 = dx * dx + dy * dy;
      if (d2 < 1e-10) return [T[i][0] / aspect, T[i][1]];
      const w = adv ? 1 / Math.pow(d2, 1.5) : 1 / d2;
      W[i] = w;
      sw += w;
      px += w * P[i][0];
      py += w * P[i][1];
      qx += w * T[i][0];
      qy += w * T[i][1];
    }
    if (!adv) {
      let ox = 0, oy = 0;
      for (let i = 0; i < n; i++) {
        ox += W[i] * (T[i][0] - P[i][0]);
        oy += W[i] * (T[i][1] - P[i][1]);
      }
      return [(X + ox / sw) / aspect, Y + oy / sw];
    }
    px /= sw; py /= sw; qx /= sw; qy /= sw;
    let nr = 0, ni = 0, mu = 0;
    for (let i = 0; i < n; i++) {
      const ax = P[i][0] - px, ay = P[i][1] - py;
      const bx = T[i][0] - qx, by = T[i][1] - qy;
      nr += W[i] * (ax * bx + ay * by);
      ni += W[i] * (ax * by - ay * bx);
      mu += W[i] * (ax * ax + ay * ay);
    }
    if (mu < 1e-12) return [(X + qx - px) / aspect, Y + qy - py];
    const lr = nr / mu, li = ni / mu;
    const dX = X - px, dY = Y - py;
    return [(qx + lr * dX - li * dY) / aspect, qy + li * dX + lr * dY];
  };
};

// Grade da malha: "densidade" = células no lado menor do desenho; a expansão estende a malha além da borda.
const pupGrid = (puppet, aspect) => {
  const d = pupClamp(Math.round(puppet.density), 4, 48);
  const cols = aspect >= 1 ? Math.max(2, Math.round(d * aspect)) : d;
  const rows = aspect >= 1 ? d : Math.max(2, Math.round(d / aspect));
  const e = pupClamp(puppet.expansion, 0, 30) / 100;
  return { cols, rows, u0: -e, u1: 1 + e, v0: -e * aspect, v1: 1 + e * aspect };
};

// Tamanho original da mídia (cache por arquivo)
const usePupNat = layer => {
  const [nat, setNat] = useState(PUP_NAT[layer.uri] || null);
  useEffect(() => {
    if (PUP_NAT[layer.uri]) { setNat(PUP_NAT[layer.uri]); return undefined; }
    let dead = false;
    const done = (w, h) => {
      if (w && h) {
        PUP_NAT[layer.uri] = { w, h };
        if (!dead) setNat({ w, h });
      }
    };
    if (layer.type === 'image') {
      Image.getSize(layer.uri, done, () => {});
    } else if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const v = document.createElement('video');
      v.preload = 'metadata';
      v.onloadedmetadata = () => {
        done(v.videoWidth, v.videoHeight);
        try { v.removeAttribute('src'); v.load(); } catch (e) {}
      };
      v.src = layer.uri;
    }
    return () => { dead = true; };
  }, [layer.uri]);
  return nat;
};

// Mapa de transparência (só imagens): no modo "Contorno" a malha ignora as células vazias
const pupAlphaMap = (src, sw, sh, tick) => {
  if (src.__pupAlpha !== undefined && src.__pupTick === tick) return src.__pupAlpha;
  let fn = null;
  try {
    const cw = 48;
    const ch = Math.max(2, Math.round((cw * sh) / sw));
    const c = document.createElement('canvas');
    c.width = cw;
    c.height = ch;
    const x = c.getContext('2d');
    x.drawImage(src, 0, 0, cw, ch);
    const d = x.getImageData(0, 0, cw, ch).data;
    fn = (u0, v0, u1, v1) => {
      const xa = pupClamp(Math.floor(u0 * cw) - 1, 0, cw - 1);
      const xb = pupClamp(Math.ceil(u1 * cw) + 1, 0, cw - 1);
      const ya = pupClamp(Math.floor(v0 * ch) - 1, 0, ch - 1);
      const yb = pupClamp(Math.ceil(v1 * ch) + 1, 0, ch - 1);
      for (let yy = ya; yy <= yb; yy++) {
        for (let xx = xa; xx <= xb; xx++) {
          if (d[(yy * cw + xx) * 4 + 3] > 12) return true;
        }
      }
      return false;
    };
  } catch (e) {
    fn = null;
  }
  src.__pupAlpha = fn;
  src.__pupTick = tick;
  return fn;
};

// Desenha a imagem/vídeo deformado num canvas (web): cada triângulo da malha recebe a sua transformação afim.
const pupDraw = (ctx, src, sw, sh, W, H, dpr, puppet, t, editing, isVideo) => {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W * dpr, H * dpr);
  if (!sw || !sh) return;
  const fit = Math.min(W / sw, H / sh);
  const rw = sw * fit, rh = sh * fit;
  const rx = (W - rw) / 2, ry = (H - rh) / 2;
  const aspect = rw / rh;
  const warp = pupMakeWarp(puppet, t, aspect);
  const g = pupGrid(puppet, aspect);
  const gx = g.cols + 1, gy = g.rows + 1;
  const du = (g.u1 - g.u0) / g.cols, dv = (g.v1 - g.v0) / g.rows;
  const D = new Float32Array(gx * gy * 2);
  for (let j = 0; j < gy; j++) {
    for (let i = 0; i < gx; i++) {
      const w = warp(g.u0 + i * du, g.v0 + j * dv);
      const k = (j * gx + i) * 2;
      D[k] = (rx + w[0] * rw) * dpr;
      D[k + 1] = (ry + w[1] * rh) * dpr;
    }
  }
  const alpha = puppet.meshMode === 'contour' && !isVideo ? pupAlphaMap(src, sw, sh, puppet.contourTick || 0) : null;

  const tri = (i0, j0, i1, j1, i2, j2) => {
    const s0x = (g.u0 + i0 * du) * sw, s0y = (g.v0 + j0 * dv) * sh;
    const s1x = (g.u0 + i1 * du) * sw, s1y = (g.v0 + j1 * dv) * sh;
    const s2x = (g.u0 + i2 * du) * sw, s2y = (g.v0 + j2 * dv) * sh;
    const k0 = (j0 * gx + i0) * 2, k1 = (j1 * gx + i1) * 2, k2 = (j2 * gx + i2) * 2;
    const d0x = D[k0], d0y = D[k0 + 1], d1x = D[k1], d1y = D[k1 + 1], d2x = D[k2], d2y = D[k2 + 1];
    const det = (s1x - s0x) * (s2y - s0y) - (s2x - s0x) * (s1y - s0y);
    if (Math.abs(det) < 1e-9) return;
    const a = ((d1x - d0x) * (s2y - s0y) - (d2x - d0x) * (s1y - s0y)) / det;
    const b = ((d1y - d0y) * (s2y - s0y) - (d2y - d0y) * (s1y - s0y)) / det;
    const c = ((d2x - d0x) * (s1x - s0x) - (d1x - d0x) * (s2x - s0x)) / det;
    const d = ((d2y - d0y) * (s1x - s0x) - (d1y - d0y) * (s2x - s0x)) / det;
    const e = d0x - a * s0x - c * s0y;
    const f = d0y - b * s0x - d * s0y;
    const bx0 = Math.max(0, Math.floor(Math.min(s0x, s1x, s2x)));
    const by0 = Math.max(0, Math.floor(Math.min(s0y, s1y, s2y)));
    const bx1 = Math.min(sw, Math.ceil(Math.max(s0x, s1x, s2x)));
    const by1 = Math.min(sh, Math.ceil(Math.max(s0y, s1y, s2y)));
    if (bx1 <= bx0 || by1 <= by0) return;
    const cx = (d0x + d1x + d2x) / 3, cy = (d0y + d1y + d2y) / 3;
    const grow = (x, y) => {
      const dx = x - cx, dy = y - cy;
      const l = Math.hypot(dx, dy) || 1;
      const k = 1 + (0.7 * dpr) / l;
      return [cx + dx * k, cy + dy * k];
    };
    const g0 = grow(d0x, d0y), g1 = grow(d1x, d1y), g2 = grow(d2x, d2y);
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(g0[0], g0[1]);
    ctx.lineTo(g1[0], g1[1]);
    ctx.lineTo(g2[0], g2[1]);
    ctx.closePath();
    ctx.clip();
    ctx.setTransform(a, b, c, d, e, f);
    ctx.drawImage(src, bx0, by0, bx1 - bx0, by1 - by0, bx0, by0, bx1 - bx0, by1 - by0);
    ctx.restore();
  };

  for (let j = 0; j < g.rows; j++) {
    for (let i = 0; i < g.cols; i++) {
      const ua = g.u0 + i * du, ub = ua + du, va = g.v0 + j * dv, vb = va + dv;
      if (ub <= 0 || ua >= 1 || vb <= 0 || va >= 1) continue;
      if (alpha && !alpha(ua, va, ub, vb)) continue;
      tri(i, j, i + 1, j, i, j + 1);
      tri(i + 1, j, i + 1, j + 1, i, j + 1);
    }
  }

  if (editing && puppet.showMesh) {
    ctx.save();
    ctx.lineWidth = Math.max(1, dpr * 0.6);
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath();
    for (let j = 0; j < gy; j++) {
      for (let i = 0; i < gx; i++) {
        const k = (j * gx + i) * 2;
        if (i) ctx.lineTo(D[k], D[k + 1]); else ctx.moveTo(D[k], D[k + 1]);
      }
    }
    for (let i = 0; i < gx; i++) {
      for (let j = 0; j < gy; j++) {
        const k = (j * gx + i) * 2;
        if (j) ctx.lineTo(D[k], D[k + 1]); else ctx.moveTo(D[k], D[k + 1]);
      }
    }
    ctx.stroke();
    ctx.strokeStyle = '#E0A040';
    ctx.lineWidth = Math.max(1.5, dpr * 1.4);
    ctx.beginPath();
    for (let i = 0; i < gx; i++) { const k = i * 2; if (i) ctx.lineTo(D[k], D[k + 1]); else ctx.moveTo(D[k], D[k + 1]); }
    for (let j = 1; j < gy; j++) { const k = (j * gx + gx - 1) * 2; ctx.lineTo(D[k], D[k + 1]); }
    for (let i = gx - 2; i >= 0; i--) { const k = ((gy - 1) * gx + i) * 2; ctx.lineTo(D[k], D[k + 1]); }
    for (let j = gy - 2; j >= 0; j--) { const k = (j * gx) * 2; ctx.lineTo(D[k], D[k + 1]); }
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }
};

// Web: canvas com a imagem/vídeo deformado. O vídeo usa um <video> próprio, sincronizado com a timeline.
const PuppetWebView = ({ layer, time, playing, editing }) => {
  const puppet = pupGet(layer);
  const isVideo = layer.type === 'video';
  const t = Math.max(0, time - (layer.start || 0));
  const srcT = t + (layer.trimIn || 0);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const canvasRef = useRef(null);
  const srcRef = useRef(null);
  const latest = useRef({});
  latest.current.puppet = puppet;
  latest.current.t = t;
  latest.current.size = size;
  latest.current.editing = editing;

  latest.current.draw = () => {
    const c = canvasRef.current;
    const s = srcRef.current;
    const { puppet: pp, t: tt, size: sz, editing: ed } = latest.current;
    if (!c || !s || !sz.w || !sz.h) return;
    const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    const w = Math.round(sz.w * dpr), h = Math.round(sz.h * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const sw = isVideo ? s.videoWidth : s.naturalWidth;
    const sh = isVideo ? s.videoHeight : s.naturalHeight;
    try {
      pupDraw(c.getContext('2d'), s, sw, sh, sz.w, sz.h, dpr, pp, tt, ed, isVideo);
    } catch (e) {}
  };

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    let el;
    const redraw = () => latest.current.draw && latest.current.draw();
    if (isVideo) {
      el = document.createElement('video');
      el.playsInline = true;
      el.preload = 'auto';
      ['loadeddata', 'loadedmetadata', 'seeked'].forEach(ev => el.addEventListener(ev, redraw));
    } else {
      el = new window.Image();
      el.onload = redraw;
    }
    el.src = layer.uri;
    srcRef.current = el;
    return () => {
      if (isVideo) {
        try { el.pause(); el.removeAttribute('src'); el.load(); } catch (e) {}
      }
      srcRef.current = null;
    };
  }, [layer.uri, isVideo]);

  useEffect(() => {
    const el = srcRef.current;
    if (!isVideo || !el) return;
    try {
      if (playing) {
        if (Math.abs(el.currentTime - srcT) > 0.4) el.currentTime = srcT;
        if (el.paused) { const pr = el.play(); if (pr && pr.catch) pr.catch(() => {}); }
      } else {
        if (!el.paused) el.pause();
        if (Math.abs(el.currentTime - srcT) > 0.03) el.currentTime = srcT;
      }
    } catch (e) {}
  }, [playing, t, isVideo, layer.uri]);

  useEffect(() => {
    latest.current.draw();
  }, [t, size.w, size.h, layer.puppet, editing]);

  return (
    <View
      style={StyleSheet.absoluteFill}
      onLayout={e => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      <canvas ref={canvasRef} style={{ position: 'absolute', left: 0, top: 0, width: '100%', height: '100%' }} />
    </View>
  );
};

// Celular (só foto): a imagem é dividida em células e cada uma recebe uma transformação afim.
const PuppetCellsView = ({ layer, time }) => {
  const puppet = pupGet(layer);
  const nat = usePupNat(layer);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const t = Math.max(0, time - (layer.start || 0));
  const cells = [];
  if (size.w && size.h && nat) {
    const fit = Math.min(size.w / nat.w, size.h / nat.h);
    const rw = nat.w * fit, rh = nat.h * fit;
    const rx = (size.w - rw) / 2, ry = (size.h - rh) / 2;
    const aspect = rw / rh;
    const warp = pupMakeWarp(puppet, t, aspect);
    const N = pupClamp(Math.round(puppet.density / 2), 4, 10);
    const cols = aspect >= 1 ? Math.max(2, Math.round(N * aspect)) : N;
    const rows = aspect >= 1 ? N : Math.max(2, Math.round(N / aspect));
    const cw = rw / cols, ch = rh / rows;
    const pts = [];
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        const w = warp(i / cols, j / rows);
        pts.push([rx + w[0] * rw, ry + w[1] * rh]);
      }
    }
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const p00 = pts[j * (cols + 1) + i];
        const p10 = pts[j * (cols + 1) + i + 1];
        const p01 = pts[(j + 1) * (cols + 1) + i];
        const a = (p10[0] - p00[0]) / cw, b = (p10[1] - p00[1]) / cw;
        const c = (p01[0] - p00[0]) / ch, d = (p01[1] - p00[1]) / ch;
        const hx = cw / 2, hy = ch / 2;
        const tx = p00[0] + a * hx + c * hy - hx;
        const ty = p00[1] + b * hx + d * hy - hy;
        cells.push(
          <View
            key={j * cols + i}
            pointerEvents="none"
            style={{
              position: 'absolute', left: 0, top: 0, width: cw + 0.6, height: ch + 0.6, overflow: 'hidden',
              transform: [{ matrix: [a, b, 0, 0, c, d, 0, 0, 0, 0, 1, 0, tx, ty, 0, 1] }],
            }}
          >
            <Image source={{ uri: layer.uri }} style={{ position: 'absolute', left: -i * cw, top: -j * ch, width: rw, height: rh }} />
          </View>
        );
      }
    }
  }
  return (
    <View
      style={StyleSheet.absoluteFill}
      onLayout={e => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      {cells}
    </View>
  );
};

const PuppetView = ({ layer, time, playing, scrubbing, editing }) => {
  if (Platform.OS === 'web') return <PuppetWebView layer={layer} time={time} playing={playing} editing={editing} />;
  if (layer.type === 'image') return <PuppetCellsView layer={layer} time={time} />;
  // Vídeo no celular: precisa de GL/Skia para deformar; por enquanto toca normal
  return <VideoLayerView layer={layer} time={time} playing={playing} scrubbing={scrubbing} />;
};

// Editor na prévia: toque no vazio = põe um alfinete; arraste um alfinete = deforma.
const PuppetEditor = ({ layer, time, zoom, selId, onSelect, onBegin, onChange }) => {
  const puppet = pupGet(layer);
  const nat = usePupNat(layer);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const t = Math.max(0, time - (layer.start || 0));
  const S = useRef({});
  S.current = { puppet, nat, size, t, zoom: zoom || 1, onSelect, onBegin, onChange };
  const drag = useRef(null);

  const geo = () => {
    const { nat: n, size: sz } = S.current;
    if (!n) return { rx: 0, ry: 0, rw: sz.w || 1, rh: sz.h || 1 };
    const fit = Math.min(sz.w / n.w, sz.h / n.h);
    const rw = n.w * fit, rh = n.h * fit;
    return { rx: (sz.w - rw) / 2, ry: (sz.h - rh) / 2, rw, rh };
  };

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: evt => {
        const { puppet: pp, t: tt, zoom: z } = S.current;
        const g = geo();
        const k = Platform.OS === 'web' ? 1 / Math.max(0.01, z) : 1;
        const lx = evt.nativeEvent.locationX * k;
        const ly = evt.nativeEvent.locationY * k;
        let hit = null;
        let best = 28;
        pp.pins.forEach(p => {
          const c = pupPinPos(p, tt);
          const dist = Math.hypot(g.rx + c.x * g.rw - lx, g.ry + c.y * g.rh - ly);
          if (dist < best) { best = dist; hit = p; }
        });
        drag.current = { id: hit ? hit.id : null, lx, ly, moved: false, began: false, start: hit ? pupPinPos(hit, tt) : null };
        if (hit) S.current.onSelect(hit.id);
      },
      onPanResponderMove: (evt, gs) => {
        const d = drag.current;
        if (!d) return;
        const z = Math.max(0.01, S.current.zoom);
        const dx = gs.dx / z, dy = gs.dy / z;
        if (!d.moved && Math.hypot(dx, dy) < 5) return;
        d.moved = true;
        if (d.id == null) return;
        const g = geo();
        if (!d.began) { d.began = true; S.current.onBegin(); }
        const nx = pupClamp(d.start.x + dx / g.rw, -0.5, 1.5);
        const ny = pupClamp(d.start.y + dy / g.rh, -0.5, 1.5);
        const tt = S.current.t;
        S.current.onChange(p => ({ ...p, pins: p.pins.map(pin => (pin.id === d.id ? pupSetPos(pin, tt, nx, ny) : pin)) }));
      },
      onPanResponderRelease: () => {
        const d = drag.current;
        drag.current = null;
        if (!d || d.moved || d.id != null) return;
        const g = geo();
        const x = (d.lx - g.rx) / g.rw;
        const y = (d.ly - g.ry) / g.rh;
        if (x < 0 || x > 1 || y < 0 || y > 1) return;
        const id = 'pin' + Date.now().toString(36);
        S.current.onBegin();
        S.current.onChange(p => ({ ...p, pins: [...p.pins, { id, rx: x, ry: y, x, y, kf: [] }] }));
        S.current.onSelect(id);
      },
    })
  ).current;

  const g = size.w ? geo() : null;
  return (
    <View
      style={[StyleSheet.absoluteFill, { zIndex: 30 }]}
      onLayout={e => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      // na web o toque vira um clique que sobe até a prévia e desmarcaria a camada (fechando o painel)
      {...(Platform.OS === 'web' ? { onClick: e => e.stopPropagation() } : null)}
      {...pan.panHandlers}
    >
      {g && puppet.pins.map((p, i) => {
        const c = pupPinPos(p, t);
        const sel = p.id === selId;
        return (
          <View
            key={p.id}
            pointerEvents="none"
            style={{
              position: 'absolute', left: g.rx + c.x * g.rw - 11, top: g.ry + c.y * g.rh - 11, width: 22, height: 22,
              borderRadius: 11, borderWidth: 2, borderColor: sel ? C.teal : '#E0A040',
              backgroundColor: 'rgba(0,0,0,0.4)', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: PUP_COLORS[i % PUP_COLORS.length] }} />
            {puppet.numberPins && (
              <Text style={{ position: 'absolute', top: -15, color: '#FFFFFF', fontSize: 11, fontWeight: 'bold' }}>{i + 1}</Text>
            )}
          </View>
        );
      })}
    </View>
  );
};

// Painel do Puppet
const PuppetSheet = ({ layer, time, selId, onSelect, onClose, setPuppet, begin }) => {
  const p = pupGet(layer);
  const t = Math.max(0, time - (layer.start || 0));
  const hasPins = p.pins.length > 0;

  const chip = (active, text, onPress) => (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onPress}
      style={{
        paddingHorizontal: 16, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', marginRight: 8,
        backgroundColor: active ? C.teal : C.card, borderWidth: 1, borderColor: active ? C.teal : C.line,
      }}
    >
      <Text style={{ color: active ? '#06201F' : C.gray, fontSize: 13, fontWeight: 'bold' }}>{text}</Text>
    </TouchableOpacity>
  );
  const head = text => (
    <Text style={{ color: C.teal, fontSize: 12, fontWeight: 'bold', letterSpacing: 1, marginTop: 16, marginBottom: 6 }}>{text}</Text>
  );
  const hint = text => <Text style={{ color: C.gray, fontSize: 12, lineHeight: 17, marginTop: 4 }}>{text}</Text>;
  const rowSwitch = (text, value, onValueChange) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
      <Text style={{ color: C.white, fontSize: 14, flex: 1 }}>{text}</Text>
      <Switch value={value} onValueChange={onValueChange} trackColor={{ false: '#2B2420', true: C.tealDeep }} thumbColor={value ? C.teal : C.gray} />
    </View>
  );
  const btn = (text, onPress) => (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onPress}
      style={{ alignSelf: 'flex-start', paddingHorizontal: 16, height: 34, borderRadius: 17, justifyContent: 'center', backgroundColor: C.card, borderWidth: 1, borderColor: C.line, marginTop: 8, marginRight: 8 }}
    >
      <Text style={{ color: C.light, fontSize: 13, fontWeight: 'bold' }}>{text}</Text>
    </TouchableOpacity>
  );

  const toggleKf = pin => setPuppet(prev => ({
    ...prev,
    pins: prev.pins.map(q => {
      if (q.id !== pin.id) return q;
      const at = q.kf.findIndex(k => Math.abs(k.t - t) < 0.03);
      if (at >= 0) {
        const left = q.kf.filter((_, i) => i !== at);
        return left.length ? { ...q, kf: left } : { ...q, kf: [], x: q.kf[at].x, y: q.kf[at].y };
      }
      const c = pupPinPos(q, t);
      return { ...q, kf: [...q.kf, { t, x: c.x, y: c.y }].sort((a, b) => a.t - b.t) };
    }),
  }));

  const removePin = pin => setPuppet(prev => ({
    ...prev,
    pins: prev.pins.filter(q => q.id !== pin.id),
    physics: prev.physics
      .map(g => ({ ...g, pins: g.pins.filter(id => id !== pin.id) }))
      .filter(g => g.pins.length >= 2),
    sways: prev.sways
      .map(g => ({ ...g, pins: g.pins.filter(id => id !== pin.id) }))
      .filter(g => g.pins.length >= 2),
  }));
  const inPhysics = id => p.physics.some(g => g.pins.includes(id));
  const inSway = id => p.sways.some(g => g.pins.includes(id));
  const freeSway = p.pins.filter(q => !inSway(q.id));
  const setSwayG = (id, patch, undo = true) => setPuppet(prev => ({
    ...prev,
    sways: prev.sways.map(g => (g.id === id ? { ...g, ...patch } : g)),
  }), undo);
  const setForce = (g, v) => setPuppet(prev => ({
    ...prev,
    sways: prev.sways.map(x => {
      if (x.id !== g.id) return x;
      if (!x.forceKf || !x.forceKf.length) return { ...x, force: v };
      const kf = x.forceKf.filter(k => Math.abs(k.t - t) >= 0.03);
      kf.push({ t, v });
      kf.sort((a, b) => a.t - b.t);
      return { ...x, forceKf: kf };
    }),
  }), false);
  const toggleForceKf = g => setPuppet(prev => ({
    ...prev,
    sways: prev.sways.map(x => {
      if (x.id !== g.id) return x;
      const kf = x.forceKf || [];
      const at = kf.findIndex(k => Math.abs(k.t - t) < 0.03);
      if (at >= 0) {
        const left = kf.filter((_, i) => i !== at);
        return left.length ? { ...x, forceKf: left } : { ...x, forceKf: [], force: kf[at].v };
      }
      return { ...x, forceKf: [...kf, { t, v: pupForceAt(x, t) }].sort((a, b) => a.t - b.t) };
    }),
  }));
  const nat = usePupNat(layer);
  const meshInfo = nat ? (() => {
    const g = pupGrid(p, nat.w / nat.h);
    return `${(g.cols + 1) * (g.rows + 1)} vértices · ${g.cols * g.rows * 2} triângulos`;
  })() : null;
  const freePins = p.pins.filter(q => !inPhysics(q.id));
  const setPhys = (id, patch, undo = true) => setPuppet(prev => ({
    ...prev,
    physics: prev.physics.map(g => (g.id === id ? { ...g, ...patch } : g)),
  }), undo);

  const set = patch => setPuppet(prev => ({ ...prev, ...patch }));
  const setLive = patch => setPuppet(prev => ({ ...prev, ...patch }), false);

  return (
    <BlendSheetFrame onClose={onClose}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Ionicons name="pulse-outline" size={20} color={C.teal} />
            <Text style={{ color: C.white, fontSize: 18, fontWeight: 'bold', marginLeft: 8 }}>Puppet</Text>
          </View>
          <Switch value={p.enabled !== false} onValueChange={v => set({ enabled: v })} trackColor={{ false: '#2B2420', true: C.tealDeep }} thumbColor={p.enabled !== false ? C.teal : C.gray} />
        </View>
        {hint('Toque na imagem para pôr um alfinete. Arraste um alfinete para deformar. Os parados seguram.')}

        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {hasPins && btn('Copiar puppet', () => {
            PUP_CLIP.data = JSON.parse(JSON.stringify(layer.puppet));
            Alert.alert('Puppet', 'Puppet copiado. Abra outra foto ou vídeo e toque em "Colar puppet".');
          })}
          {!hasPins && PUP_CLIP.data && btn('Colar puppet', () => setPuppet(() => JSON.parse(JSON.stringify(PUP_CLIP.data))))}
          {hasPins && btn('Tirar o puppet', () => setPuppet(() => null))}
        </View>

        {head(`ALFINETES (${p.pins.length})`)}
        {!hasPins && hint('Nenhum alfinete ainda. Toque na imagem para colocar o primeiro.')}
        {p.pins.map((pin, i) => {
          const keyed = pin.kf.some(k => Math.abs(k.t - t) < 0.03);
          const sel = pin.id === selId;
          return (
            <TouchableOpacity
              key={pin.id}
              activeOpacity={0.8}
              onPress={() => onSelect(pin.id)}
              style={{
                flexDirection: 'row', alignItems: 'center', height: 44, borderRadius: 12, paddingHorizontal: 12, marginBottom: 6,
                backgroundColor: sel ? C.tealDeep : C.card, borderWidth: 1, borderColor: sel ? C.teal : C.line,
              }}
            >
              <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: PUP_COLORS[i % PUP_COLORS.length], marginRight: 10 }} />
              <Text style={{ color: C.white, fontSize: 14, flex: 1 }}>{`Pino ${i + 1}${pin.kf.length ? ' · animado' : ''}${inPhysics(pin.id) ? ' · física' : ''}${inSway(pin.id) ? ' · balanço' : ''}`}</Text>
              <TouchableOpacity onPress={() => toggleKf(pin)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={{ marginRight: 14 }}>
                <FillKeyframeIcon state={keyed ? 'on' : 'none'} size={20} />
              </TouchableOpacity>
              <TouchableOpacity onPress={() => removePin(pin)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Ionicons name="trash-outline" size={18} color={C.teal} />
              </TouchableOpacity>
            </TouchableOpacity>
          );
        })}
        {hasPins && hint('Toque no losango para pôr um quadro-chave no alfinete e arraste-o com o cabeçote em outro instante: assim a deformação vira animação.')}

        {head('MOTOR')}
        <View style={{ flexDirection: 'row' }}>
          {chip(p.engine !== 'legacy', 'Avançado', () => set({ engine: 'advanced' }))}
          {chip(p.engine === 'legacy', 'Legado', () => set({ engine: 'legacy' }))}
        </View>
        {hint(p.engine === 'legacy'
          ? 'Cada alfinete puxa a área ao redor, sem girar a figura.'
          : 'A figura gira e dobra inteira, como no Puppet do After Effects: cada alfinete fica exatamente onde você soltar.')}

        {head('MALHA')}
        <View style={{ flexDirection: 'row' }}>
          {chip(p.meshMode !== 'rect', 'Contorno', () => set({ meshMode: 'contour' }))}
          {chip(p.meshMode === 'rect', 'Retângulo', () => set({ meshMode: 'rect' }))}
        </View>
        {hint('Contorno só deforma onde o desenho existe (ignora o fundo transparente). Retângulo usa a imagem inteira.')}
        {meshInfo && hint(meshInfo)}
        {p.meshMode !== 'rect' && btn('Ler o contorno de novo', () => set({ contourTick: (p.contourTick || 0) + 1 }))}
        <View style={{ marginTop: 8 }}>
          <ShapeSlider label="Densidade" value={p.density} min={6} max={40} onStart={begin} onChange={v => setLive({ density: Math.round(v) })} />
          {hint(`${Math.round(p.density)} células no lado menor do desenho. Mais células = deformação mais suave e mais pesada.`)}
          <ShapeSlider label="Expansão" value={p.expansion} min={0} max={20} unit="%" onStart={begin} onChange={v => setLive({ expansion: Math.round(v) })} />
          {hint('Estende a malha além da borda para o desenho poder se mover para fora de onde ele estava.')}
        </View>
        {rowSwitch('Mostrar a malha na prévia', p.showMesh, v => set({ showMesh: v }))}
        {hint('Âmbar é a borda onde a malha termina. As linhas brancas acompanham a deformação quando você arrasta um alfinete.')}
        {rowSwitch('Numerar os alfinetes', p.numberPins, v => set({ numberPins: v }))}

        {head('BALANÇO')}
        {hint('Faz a mecha balançar sozinha, como o AutoSway do After Effects: ponha os alfinetes da raiz até a ponta; a raiz fica parada e a ponta balança mais.')}
        {p.sways.map((g, gi) => (
          <View key={g.id} style={{ borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: C.card, padding: 10, marginTop: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ color: C.white, fontSize: 14, flex: 1 }}>{`Balanço ${gi + 1} · ${g.pins.length} alfinetes`}</Text>
              <Switch value={g.on !== false} onValueChange={v => setSwayG(g.id, { on: v })} trackColor={{ false: '#2B2420', true: C.tealDeep }} thumbColor={g.on !== false ? C.teal : C.gray} />
              <TouchableOpacity
                onPress={() => setPuppet(prev => ({ ...prev, sways: prev.sways.filter(x => x.id !== g.id) }))}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={{ marginLeft: 12 }}
              >
                <Ionicons name="trash-outline" size={18} color={C.teal} />
              </TouchableOpacity>
            </View>
            {g.on !== false && (
              <View style={{ marginTop: 6 }}>
                <ShapeSlider label="Força" value={Math.round(pupForceAt(g, t))} min={0} max={100} unit="%" onStart={begin} kfState={pupForceKfState(g, t)} onKeyframe={() => toggleForceKf(g)} onChange={v => setForce(g, Math.round(v))} />
                <ShapeSlider label="Velocidade" value={g.speed} min={0.2} max={4} step={0.1} decimals={1} onStart={begin} onChange={v => setSwayG(g.id, { speed: v }, false)} />
              </View>
            )}
          </View>
        ))}
        {freeSway.length >= 2
          ? btn(`Criar balanço com ${freeSway.length} alfinetes`, () => setPuppet(prev => {
              const used = prev.sways.flatMap(g => g.pins);
              const ids = prev.pins.filter(q => !used.includes(q.id)).map(q => q.id);
              if (ids.length < 2) return prev;
              return { ...prev, sways: [...prev.sways, { id: 'sw' + Date.now().toString(36), pins: ids, on: true, force: 30, speed: 1, forceKf: [] }] };
            }))
          : hint('Precisa de pelo menos 2 alfinetes que ainda não estejam num balanço.')}

        {head('FÍSICA')}
        {hint('Cabelo, roupa e fita que reagem sozinhos: a ponta continua balançando depois que a cabeça para, cai com a gravidade e voa com o vento. Ponha os alfinetes da raiz até a ponta, nessa ordem.')}
        {p.physics.map((g, gi) => (
          <View key={g.id} style={{ borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: C.card, padding: 10, marginTop: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={{ color: C.white, fontSize: 14, flex: 1 }}>{`Física ${gi + 1} · ${g.pins.length} alfinetes`}</Text>
              <Switch value={g.on !== false} onValueChange={v => setPhys(g.id, { on: v })} trackColor={{ false: '#2B2420', true: C.tealDeep }} thumbColor={g.on !== false ? C.teal : C.gray} />
              <TouchableOpacity
                onPress={() => setPuppet(prev => ({ ...prev, physics: prev.physics.filter(x => x.id !== g.id) }))}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                style={{ marginLeft: 12 }}
              >
                <Ionicons name="trash-outline" size={18} color={C.teal} />
              </TouchableOpacity>
            </View>
            {g.on !== false && (
              <View style={{ marginTop: 6 }}>
                <ShapeSlider label="Rigidez" value={g.stiffness} min={0} max={100} unit="%" onStart={begin} onChange={v => setPhys(g.id, { stiffness: Math.round(v) }, false)} />
                <ShapeSlider label="Amortecimento" value={g.damping} min={0} max={100} unit="%" onStart={begin} onChange={v => setPhys(g.id, { damping: Math.round(v) }, false)} />
                <ShapeSlider label="Gravidade" value={g.gravity} min={0} max={100} unit="%" onStart={begin} onChange={v => setPhys(g.id, { gravity: Math.round(v) }, false)} />
                <ShapeSlider label="Vento" value={g.wind} min={0} max={100} unit="%" onStart={begin} onChange={v => setPhys(g.id, { wind: Math.round(v) }, false)} />
              </View>
            )}
          </View>
        ))}
        {freePins.length >= 2
          ? btn(`Criar física com ${freePins.length} alfinetes`, () => setPuppet(prev => {
              const used = prev.physics.flatMap(g => g.pins);
              const ids = prev.pins.filter(q => !used.includes(q.id)).map(q => q.id);
              if (ids.length < 2) return prev;
              return { ...prev, physics: [...prev.physics, { id: 'ph' + Date.now().toString(36), pins: ids, on: true, stiffness: 50, damping: 40, gravity: 30, wind: 0 }] };
            }))
          : hint('Precisa de pelo menos 2 alfinetes que ainda não estejam numa física. O primeiro é a raiz (fica onde você o puser); os outros seguem a raiz.')}
      </ScrollView>
    </BlendSheetFrame>
  );
};

// ===================== EXPORTAR (navegador) =====================
// Desenha cada quadro num canvas (fundo, fotos, vídeos, Puppet) e grava com MediaRecorder, junto com o som.
// Roda em tempo real: um vídeo de 20 s leva 20 s. Formas, textos e efeitos ainda não saem no arquivo.
const EXPORT_SIZES = {
  '720p': { '16:9': [1280, 720], '9:16': [720, 1280], '4:5': [576, 720], '1:1': [720, 720], '21:9': [1680, 720] },
  '1080p': { '16:9': [1920, 1080], '9:16': [1080, 1920], '4:5': [864, 1080], '1:1': [1080, 1080], '21:9': [2520, 1080] },
  '2K': { '16:9': [2560, 1440], '9:16': [1440, 2560], '4:5': [1152, 1440], '1:1': [1440, 1440], '21:9': [3360, 1440] },
  '4K': { '16:9': [3840, 2160], '9:16': [2160, 3840], '4:5': [1728, 2160], '1:1': [2160, 2160], '21:9': [5040, 2160] },
};
const exportSize = (resolution, ratio, customW, customH) => {
  const table = EXPORT_SIZES[resolution] || EXPORT_SIZES['1080p'];
  if (table[ratio]) return table[ratio];
  const h = { '720p': 720, '1080p': 1080, '2K': 1440, '4K': 2160 }[resolution] || 1080;
  const cw = Number(customW), ch = Number(customH);
  const r = cw > 0 && ch > 0 ? cw / ch : 16 / 9;
  return [2 * Math.round((h * r) / 2), h];
};

const exportBlendOp = mode => {
  const css = blendCss(mode);
  if (!css || css === 'normal') return 'source-over';
  if (css === 'plus-lighter') return 'lighter';
  return css;
};

// Chrome grava o MP4 sem a duração no cabeçalho; a galeria mostra 1 s. Aqui a duração real é escrita nos cabeçalhos.
const fixMp4Duration = async (blob, seconds) => {
  try {
    const buf = await blob.arrayBuffer();
    const dv = new DataView(buf);
    const name = o => String.fromCharCode(dv.getUint8(o + 4), dv.getUint8(o + 5), dv.getUint8(o + 6), dv.getUint8(o + 7));
    const put = (o, big, ts) => {
      const val = Math.round(seconds * ts);
      if (big) { dv.setUint32(o, Math.floor(val / 4294967296)); dv.setUint32(o + 4, val >>> 0); }
      else dv.setUint32(o, Math.min(val, 4294967295));
    };
    let movieTs = 1000;
    const walk = (start, end) => {
      let o = start;
      while (o + 8 <= end) {
        let size = dv.getUint32(o);
        let head = 8;
        if (size === 1) { size = Number(dv.getBigUint64(o + 8)); head = 16; }
        else if (size === 0) size = end - o;
        if (size < head || o + size > end) break;
        const type = name(o);
        const big = dv.getUint8(o + 8) === 1;
        if (type === 'moov' || type === 'trak' || type === 'mdia' || type === 'mvex') walk(o + head, o + size);
        else if (type === 'mvhd') { movieTs = dv.getUint32(o + (big ? 28 : 20)) || 1000; put(o + (big ? 32 : 24), big, movieTs); }
        else if (type === 'mehd') put(o + 12, big, movieTs);
        else if (type === 'tkhd') put(o + (big ? 36 : 28), big, movieTs);
        else if (type === 'mdhd') put(o + (big ? 32 : 24), big, dv.getUint32(o + (big ? 28 : 20)) || 1000);
        o += size;
      }
    };
    walk(0, buf.byteLength);
    return new Blob([buf], { type: blob.type });
  } catch (e) {
    return blob;
  }
};

// ---- Formas no arquivo: o mesmo desenho da prévia vira uma imagem SVG e é pintado no canvas ----
const SVG_TAGS = new Map([
  [Svg, 'svg'], [G, 'g'], [Path, 'path'], [Rect, 'rect'], [Ellipse, 'ellipse'], [Circle, 'circle'],
  [Defs, 'defs'], [Pattern, 'pattern'], [Polygon, 'polygon'], [RadialGradient, 'radialGradient'],
  [LinearGradient, 'linearGradient'], [SvgImage, 'image'], [Stop, 'stop'],
]);
const SVG_KEEP = new Set(['viewBox', 'gradientUnits', 'gradientTransform', 'patternUnits', 'patternContentUnits', 'patternTransform', 'preserveAspectRatio', 'spreadMethod', 'clipPathUnits']);
const svgEsc = v => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const svgNode = el => {
  if (el == null || el === false || el === true) return '';
  if (typeof el === 'string' || typeof el === 'number') return svgEsc(el);
  if (Array.isArray(el)) return el.map(svgNode).join('');
  if (!el.type) return '';
  if (el.type === React.Fragment) return svgNode(el.props.children);
  const tag = SVG_TAGS.get(el.type);
  if (!tag) {
    if (typeof el.type === 'function') {
      try { return svgNode(el.type(el.props)); } catch (e) { return ''; }
    }
    return svgNode(el.props && el.props.children);
  }
  let attrs = '';
  Object.keys(el.props || {}).forEach(key => {
    if (key === 'children' || key === 'style' || key === 'key' || key === 'ref') return;
    let v = el.props[key];
    if (v == null || v === false || typeof v === 'function') return;
    if (key === 'href' || key === 'xlinkHref') v = typeof v === 'object' ? v.uri : v;
    if (typeof v === 'object') return;
    const name = SVG_KEEP.has(key) ? key : key.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
    attrs += ` ${name}="${svgEsc(v)}"`;
  });
  return `<${tag}${attrs}>${svgNode(el.props && el.props.children)}</${tag}>`;
};
const svgDoc = (el, w, h, m) => {
  const inner = svgNode(el).replace(/^<svg/, `<svg x="${m}" y="${m}" overflow="visible"`);
  const T = w + 2 * m;
  const U = h + 2 * m;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${T}" height="${U}" viewBox="0 0 ${T} ${U}">${inner}</svg>`;
};

// Mesma conta da prévia (formas animadas, cantos, estrela, balão...), no instante lt da camada
const exportShapeSvg = (layer, lt, W, H) => {
  const val = (prop, fallback) => getShapeValue(layer, prop, lt, fallback);
  const k = W / SHAPE_BASE;
  const fillOf = buildFill(layer, val);
  if (POINT_SHAPES.includes(layer.shape)) {
    const D = SHAPE_DEFAULTS[layer.shape];
    const values = {
      p1: val('p1', D.p1), p2: val('p2', D.p2), p3: val('p3', D.p3), p4: val('p4', D.p4), p5: val('p5', D.p5),
      lw: val('lw', D.lw), tw: val('tw', D.tw), hw: val('hw', D.hw), hl: val('hl', D.hl),
      closed: layer.closed ?? D.closed,
    };
    const el = PointShapeView({ shape: layer.shape, color: fillOf.color, fillDefs: fillOf.defs, fallbackColor: fillOf.fallback, values, ratio: W / H, selected: false });
    return { svg: svgDoc(el, W, H, 0), w: W, h: H, m: 0, point: true };
  }
  const pxShape = layer.px && (layer.shape === 'cruz' || layer.shape === 'multifoil');
  const animParams = pxShape
    ? (() => {
        const inner = val('innerR', 125);
        const outer = Math.max(val('outerR', 250), inner + 1);
        return { ...layer, thickness: val('thickness', 125), outerR: outer, innerR: inner };
      })()
    : layer;
  const sbPx = layer.px && (layer.shape === 'selo' || layer.shape === 'balão');
  const sbParams = sbPx
    ? (() => {
        const SD = SHAPE_DEFAULTS[layer.shape];
        const o = { px: true };
        ['corners', 'hole', 'spacing', 'tailW', 'tailX', 'tailY'].forEach(key => {
          if (SD[key] !== undefined) o[key] = val(key, SD[key]);
        });
        o.bw = Math.max(2, val('width', SD.width));
        o.bh = Math.max(2, val('height', SD.height));
        return o;
      })()
    : null;
  const roundPx = layer.px && ROUND_PX_SHAPES.includes(layer.shape);
  const roundParams = roundPx
    ? (() => {
        const RD = SHAPE_DEFAULTS[layer.shape];
                            const o = { px: true, closed: layer.closed ?? RD.closed };
        ROUND_PX_KEYS[layer.shape].forEach(key => {
          o[key] = val(key, RD[key]);
        });
        return o;
      })()
    : null;
  const isMf = pxShape && layer.shape === 'multifoil';
  const isBalPx = sbPx && layer.shape === 'balão';
  const w = isBalPx
                  ? Math.max(2, Math.max(sbParams.bw / 2, Math.abs(sbParams.tailX)) * 2 * k)
    : roundPx
    ? Math.max(2, roundPxExtent(layer.shape, roundParams) * 2 * k)
    : isMf
    ? Math.max(2, animParams.outerR * 2 * k)
    : Math.max(2, val('width', 500) * k);
  const h = isBalPx
    ? Math.max(2, Math.max(sbParams.bh / 2, Math.abs(sbParams.tailY)) * 2 * k)
    : roundPx || isMf
    ? w
    : Math.max(2, val('height', 500) * k);
  const animSides = val('sides');
  const animSharpness = STAR_SHAPES.includes(layer.shape)
    ? val('sharpness', STAR_DEFAULTS[layer.shape].sharpness)
    : layer.sharpness;
  const animRotation = val('rotation', 0);
  const fx = getFx(layer, val);
  const sw = Math.max(0, fx.strokeW) * k;
  const border = sw > 0 ? { color: hexToRgba(fx.strokeColor, fx.strokeAlpha), width: sw } : null;
  let shadow = null;
  if (fx.shOn && fx.shAlpha > 0) {
    const ang = (fx.shAngle * Math.PI) / 180;
    const grow = Math.max(0, fx.shGrow || 0) * k;
    const shLayers = buildShadowLayers(fx.shAlpha, Math.max(0, fx.shBlur) * k).map(l => ({ ...l, offset: l.offset + grow }));
    shadow = { layers: shLayers, w, h, sw, dx: Math.cos(ang) * fx.shDist * k, dy: Math.sin(ang) * fx.shDist * k, color: fx.shColor };
  }
  const el = ShapeView({
    shape: layer.shape, color: fillOf.color, fillDefs: fillOf.defs, width: w, height: h,
    corners: val('corners', layer.corners ?? 0) * k, sides: animSides, sharpness: animSharpness,
    params: sbPx ? sbParams : roundPx ? roundParams : animParams, k, stroke: border, shadow,
  });
  const reach = shadow ? (Math.max(0, fx.shBlur) + Math.abs(fx.shDist) + Math.max(0, fx.shGrow || 0)) * k : 0;
  const m = Math.ceil(0.3 * Math.max(w, h) + reach + sw + 4);
  return { svg: svgDoc(el, w, h, m), w, h, m, point: false };
};

const exportWebVideo = async ({ layers, W, H, fps, duration, bg, k, onProgress, isCancelled }) => {
  if (typeof document === 'undefined' || typeof MediaRecorder === 'undefined') {
    throw new Error('Este navegador não consegue gravar vídeo.');
  }
  // de baixo para cima (a lista tem a camada de cima primeiro)
  const list = layers
    .filter(l => l.visible !== false && (l.type === 'shape' || (l.uri && (l.type === 'image' || l.type === 'video' || l.type === 'audio'))))
    .slice()
    .reverse();

  const srcs = {};
  // pedaços contínuos do mesmo vídeo/áudio usam o mesmo elemento (sem travar no corte)
  const leaderOf = l => list.find(o => o.type === l.type && o.uri === l.uri &&
    Math.abs(((o.start || 0) - (o.trimIn || 0)) - ((l.start || 0) - (l.trimIn || 0))) < 0.02 &&
    (o === l || (o.start || 0) + (o.duration || 0) <= (l.start || 0) + 0.001 || (l.start || 0) + (l.duration || 0) <= (o.start || 0) + 0.001)) || l;
  const shares = l => (l.type === 'video' || l.type === 'audio') && leaderOf(l) !== l;

  await Promise.all(list.map(l => new Promise(resolve => {
    if (l.type === 'shape' || shares(l)) { resolve(); return; }
    let el;
    if (l.type === 'image') {
      el = new window.Image();
      el.onload = () => { srcs[l.id] = el; resolve(); };
    } else {
      el = document.createElement(l.type === 'video' ? 'video' : 'audio');
      el.preload = 'auto';
      if (l.type === 'video') el.playsInline = true;
      el.onloadeddata = () => { srcs[l.id] = el; resolve(); };
    }
    el.onerror = () => resolve();
    el.src = l.uri;
    setTimeout(resolve, 20000);
  })));
  list.filter(shares).forEach(l => { srcs[l.id] = srcs[leaderOf(l).id]; });

  // som: tudo vai para um destino de áudio que entra na gravação (não toca no alto-falante)
  const AC = window.AudioContext || window.webkitAudioContext;
  let actx = null;
  let dest = null;
  const hasSound = list.some(l => (l.type === 'video' || l.type === 'audio') && srcs[l.id]);
  if (AC && hasSound) {
    try {
      actx = new AC();
      dest = actx.createMediaStreamDestination();
      // fonte muda: mantém a faixa de áudio sempre com dados, senão o gravador pode cortar o vídeo
      const osc = actx.createOscillator();
      const mute = actx.createGain();
      mute.gain.value = 0;
      osc.connect(mute);
      mute.connect(dest);
      osc.start();
    } catch (e) { actx = null; dest = null; }
  }
  if (actx) {
    list.forEach(l => {
      const el = srcs[l.id];
      if (el && (l.type === 'video' || l.type === 'audio')) {
        try { actx.createMediaElementSource(el).connect(dest); } catch (e) {}
      }
    });
  }

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const tmp = document.createElement('canvas');
  tmp.width = W;
  tmp.height = H;
  const tctx = tmp.getContext('2d');

  let caExport = null;
  const syncMedia = (l, el, t) => {
    const start = l.start || 0;
    const active = t >= start && t < start + (l.duration || 0);
    const target = t - start + (l.trimIn || 0);
    try {
      if (active) {
        if (Math.abs(el.currentTime - target) > 0.35) el.currentTime = target;
        if (el.paused) { const pr = el.play(); if (pr && pr.catch) pr.catch(() => {}); }
      } else if (!list.some(o => srcs[o.id] === el && t >= (o.start || 0) && t < (o.start || 0) + (o.duration || 0))) {
        if (!el.paused) el.pause();
        // prepara o próximo pedaço antes de ele entrar
        const ahead = start - t;
        if (ahead > 0 && ahead < 1 && Math.abs(el.currentTime - (l.trimIn || 0)) > 0.05 && !el.seeking) el.currentTime = l.trimIn || 0;
      }
    } catch (e) {}
  };

  // formas: cada uma vira uma imagem SVG que só é recarregada quando o desenho muda
  const shapeSt = {};
  const pullShape = (l, t) => {
    const st = shapeSt[l.id] || (shapeSt[l.id] = { loaded: null, key: null, pending: false });
    const lt = Math.max(0, Math.min(l.duration || 0, t - (l.start || 0)));
    let info = null;
    try { info = exportShapeSvg(l, lt, W, H); } catch (e) { info = null; }
    if (info && !st.pending && info.svg !== st.key) {
      st.pending = true;
      const im = new window.Image();
      im.onload = () => { st.loaded = { img: im, w: info.w, h: info.h, m: info.m, point: info.point }; st.key = info.svg; st.pending = false; };
      im.onerror = () => { st.key = info.svg; st.pending = false; };
      im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(info.svg);
    }
    return st;
  };

  // textos: empilhados no centro, como na prévia
  const textLayers = layers.filter(l => l.visible !== false && l.type === 'text');
  const drawTexts = t => {
    const act = textLayers.filter(l => t >= (l.start || 0) && t < (l.start || 0) + (l.duration || 0));
    if (!act.length) return;
    const rows = act.map(l => {
      const fs = (l.fontSize || 28) * k;
      const lines = String(l.text || l.name || '').split('\n');
      return { l, fs, lines, h: lines.length * fs * 1.25 + 10 * k };
    });
    let y = H / 2 - rows.reduce((sum, r) => sum + r.h, 0) / 2;
    rows.forEach(r => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, (r.l.opacity == null ? 100 : r.l.opacity) / 100));
      ctx.globalCompositeOperation = 'source-over';
      ctx.translate(W / 2, y + r.h / 2);
      ctx.rotate(((r.l.rotation || 0) * Math.PI) / 180);
      const sc = (r.l.scale == null ? 100 : r.l.scale) / 100;
      ctx.scale(sc, sc);
      ctx.font = `bold ${r.fs}px -apple-system, system-ui, Roboto, "Segoe UI", Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = '#000000';
      ctx.shadowOffsetX = 1 * k;
      ctx.shadowOffsetY = 2 * k;
      ctx.shadowBlur = 4 * k;
      ctx.fillStyle = r.l.color || r.l.textColor || C.white;
      r.lines.forEach((line, i) => ctx.fillText(line, 0, (i - (r.lines.length - 1) / 2) * r.fs * 1.25));
      ctx.restore();
      y += r.h;
    });
  };

  const drawFrame = t => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = bg || '#000000';
    ctx.fillRect(0, 0, W, H);
    list.forEach(l => {
      const el = srcs[l.id];
      if (l.type === 'audio') { if (el) syncMedia(l, el, t); return; }
      if (l.type === 'video' && el) syncMedia(l, el, t);
      const start = l.start || 0;
      if (t < start || t >= start + (l.duration || 0)) return;
      const lt = Math.max(0, Math.min(l.duration || 0, t - start));
      const v = (prop, fb) => getShapeValue(l, prop, lt, fb);
      let st = null;
      let sw = 0;
      let sh = 0;
      if (l.type === 'shape') {
        st = pullShape(l, t);
        if (!st.loaded) return;
      } else {
        if (!el) return;
        sw = l.type === 'video' ? el.videoWidth : el.naturalWidth;
        sh = l.type === 'video' ? el.videoHeight : el.naturalHeight;
        if (!sw || !sh) return;
      }
      const z = Math.max(-3000, Math.min(TF_PERSPECTIVE - 100, v('z', 0)));
      const depth = TF_PERSPECTIVE / (TF_PERSPECTIVE - z);
      const uni = v('scale', 100) / 100;
      const sx = Math.max(0.001, uni * (v('scaleX', 100) / 100) * depth);
      const sy = Math.max(0.001, uni * (v('scaleY', 100) / 100) * depth);
      const skewX = Math.max(-80, Math.min(80, v('skewX', 0)));
      const skewY = Math.max(-80, Math.min(80, v('skewY', 0)));
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, (l.opacity == null ? 100 : v('opacity', l.opacity)) / 100));
      ctx.globalCompositeOperation = exportBlendOp(l.blendMode);
      ctx.translate(W / 2 + v('x', 0) * k, H / 2 + v('y', 0) * k);
      ctx.rotate((v('rotation', 0) * Math.PI) / 180);
      if (skewX || skewY) ctx.transform(1, Math.tan((skewY * Math.PI) / 180), Math.tan((skewX * Math.PI) / 180), 1, 0, 0);
      ctx.scale(sx, sy);
      ctx.translate(-W / 2, -H / 2);
      try {
        if (st) {
          const L = st.loaded;
          if (L.point) ctx.drawImage(L.img, 0, 0, W, H);
          else ctx.drawImage(L.img, W / 2 - L.w / 2 - L.m, H / 2 - L.h / 2 - L.m, L.w + 2 * L.m, L.h + 2 * L.m);
        } else if (pupActive(l)) {
          pupDraw(tctx, el, sw, sh, W, H, 1, pupGet(l), lt, false, l.type === 'video');
          ctx.drawImage(tmp, 0, 0);
        } else {
          const fit = Math.min(W / sw, H / sh);
          const ca = fxParams(fxAt(l, Math.max(0, t - (l.start || 0))), Math.max(0, t - (l.start || 0)));
          const key = ca ? passSources(ca).join('\n') : null;
          if (ca && (!caExport || caExport.key !== key)) {
            const draw = caRenderer(document.createElement('canvas'), passSources(ca));
            caExport = draw ? { key, draw } : null;
          }
          const src = ca && caExport ? caExport.draw(el, sw, sh, ca) : el;
          ctx.drawImage(src, (W - sw * fit) / 2, (H - sh * fit) / 2, sw * fit, sh * fit);
        }
      } catch (e) {}
      ctx.restore();
    });
    drawTexts(t);
  };

  // carrega as formas do começo antes de gravar
  await Promise.all(list.filter(l => l.type === 'shape').map(l => new Promise(resolve => {
    const st = pullShape(l, l.start || 0);
    const t1 = performance.now();
    const check = () => { if (st.loaded || performance.now() - t1 > 3000) resolve(); else setTimeout(check, 30); };
    check();
  })));

  // coloca os vídeos no começo antes de gravar, para o primeiro quadro não sair preto
  await Promise.all(list.filter(l => l.type === 'video' && srcs[l.id] && (l.start || 0) <= 0).map(l => new Promise(resolve => {
    const el = srcs[l.id];
    const fin = () => { el.removeEventListener('seeked', fin); resolve(); };
    el.addEventListener('seeked', fin);
    try { el.currentTime = l.trimIn || 0; } catch (e) { resolve(); }
    setTimeout(resolve, 1500);
  })));

  const types = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  const mime = types.find(m => MediaRecorder.isTypeSupported(m)) || '';
  const vstream = canvas.captureStream(0);
  const vtrack = vstream.getVideoTracks()[0];
  const pushFrame = () => { try { if (vtrack && vtrack.requestFrame) vtrack.requestFrame(); } catch (e) {} };
  const tracks = [...vstream.getVideoTracks(), ...(dest ? dest.stream.getAudioTracks() : [])];
  const rec = new MediaRecorder(new MediaStream(tracks), {
    ...(mime ? { mimeType: mime } : {}),
    videoBitsPerSecond: Math.round(Math.min(40e6, Math.max(4e6, W * H * fps * 0.1))),
  });
  const chunks = [];
  rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise(resolve => { rec.onstop = resolve; });

  if (actx && actx.state === 'suspended') { try { await actx.resume(); } catch (e) {} }
  drawFrame(0);
  rec.start(250);
  pushFrame();
  const t0 = performance.now();
  let cancelled = false;
  let frames = 0;
  await new Promise(resolve => {
    const frame = () => {
      if (isCancelled && isCancelled()) { cancelled = true; resolve(); return; }
      const t = (performance.now() - t0) / 1000;
      if (t >= duration) { resolve(); return; }
      drawFrame(t);
      pushFrame();
      frames += 1;
      if (onProgress) onProgress(Math.min(99, Math.round((t / duration) * 100)));
      requestAnimationFrame(frame);
    };
    frame();
  });

  list.forEach(l => {
    const el = srcs[l.id];
    if (el && el.pause) { try { el.pause(); } catch (e) {} }
  });
  await new Promise(resolve => setTimeout(resolve, 400)); // deixa o codificador terminar os últimos quadros
  try { rec.stop(); } catch (e) {}
  await stopped;
  if (actx) { try { actx.close(); } catch (e) {} }
  if (cancelled) return null;
  const type = mime ? mime.split(';')[0] : 'video/webm';
  let blob = new Blob(chunks, { type });
  if (type.includes('mp4')) blob = await fixMp4Duration(blob, Math.min(duration, (performance.now() - t0) / 1000));
  return { url: URL.createObjectURL(blob), ext: type.includes('mp4') ? 'mp4' : 'webm', size: blob.size, frames, realSeconds: (performance.now() - t0) / 1000 };
};

// ===================== OSSOS: esqueleto que move as camadas presas nele =====================
// Um osso é uma camada especial (type 'bone'): { parent, x, y (só a raiz), angle (giro), length }.
// Coordenadas em px da prévia, a partir do centro. Giro 0° = para cima, positivo = sentido horário.
// O giro de um filho soma ao do pai: girar o pai leva os filhos e tudo que está preso neles.
const BONE_CTX = { byId: {} };
const boneVal = (bone, prop, abs, fb) => getShapeValue(bone, prop, abs - (bone.start || 0), fb);
const boneWorld = (bone, abs, depth = 0) => {
  const L = Math.max(1, boneVal(bone, 'length', abs, 150));
  const a = boneVal(bone, 'angle', abs, 0);
  const parent = bone.parent && depth < 30 ? BONE_CTX.byId[bone.parent] : null;
  let bx, by, wa;
  if (parent) {
    const pw = boneWorld(parent, abs, depth + 1);
    bx = pw.tx; by = pw.ty; wa = pw.angle + a;
  } else {
    bx = boneVal(bone, 'x', abs, 0); by = boneVal(bone, 'y', abs, 0); wa = a;
  }
  const r = (wa * Math.PI) / 180;
  return { bx, by, angle: wa, tx: bx + Math.sin(r) * L, ty: by - Math.cos(r) * L, length: L };
};
// Posição e giro de uma camada presa a um osso (t = segundos desde o início da camada)
const boneAttached = (layer, t) => {
  const b = BONE_CTX.byId[layer.bone.id];
  if (!b) return null;
  const w = boneWorld(b, t + (layer.start || 0));
  const r = (w.angle * Math.PI) / 180;
  const c = Math.cos(r), s = Math.sin(r);
  return {
    x: w.bx + c * layer.bone.lx - s * layer.bone.ly,
    y: w.by + s * layer.bone.lx + c * layer.bone.ly,
    rotation: w.angle + layer.bone.lrot,
  };
};
const boneNorm = a => { let v = a % 360; if (v > 180) v -= 360; if (v <= -180) v += 360; return v; };

// ---- Aparência do osso: losango afilado (como um osso de armadura), com junta na base e ponta ----
const BONE_STYLES = {
  osso: { name: 'Osso', shoulder: 0.18, hw: 3.5 }, // meia-largura fixa em px (não cresce com o comprimento)
};
const BONE_LOOK_DEFAULT = { style: 'osso', color: '#00FF88', alpha: 100, thick: 100, show: true };

// Contorno do osso: base -> ombro (parte mais larga, perto da base) -> ponta
const boneShape = (w, look, cx, cy) => {
  const st = BONE_STYLES[look.style] || BONE_STYLES.osso;
  const bx = cx + w.bx, by = cy + w.by, tx = cx + w.tx, ty = cy + w.ty;
  const L = Math.max(1, Math.hypot(tx - bx, ty - by));
  const ux = (tx - bx) / L, uy = (ty - by) / L;
  const nx = -uy, ny = ux;
  const hw = Math.min(st.hw, L * 0.5) * (look.thick / 100);
  const sx = bx + ux * L * st.shoulder, sy = by + uy * L * st.shoulder;
  const d = `M ${f1(bx)} ${f1(by)} L ${f1(sx + nx * hw)} ${f1(sy + ny * hw)} L ${f1(tx)} ${f1(ty)} L ${f1(sx - nx * hw)} ${f1(sy - ny * hw)} Z`;
  return { d, bx, by, tx, ty, hw };
};
const distToSeg = (px, py, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
};

// Editor na prévia: mostra o esqueleto e recebe os toques para desenhar
const BonesEditor = ({ bones, time, zoom, mode, selId, rootPt, look, onTap }) => {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const S = useRef({});
  S.current = { bones, time, zoom: zoom || 1, size, onTap, mode };
  const drag = useRef(null);
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: evt => {
        const { zoom: z, size: sz } = S.current;
        const k = Platform.OS === 'web' ? 1 / Math.max(0.01, z) : 1;
        drag.current = { x: evt.nativeEvent.locationX * k - sz.w / 2, y: evt.nativeEvent.locationY * k - sz.h / 2, moved: false };
      },
      onPanResponderMove: (evt, gs) => {
        if (drag.current && Math.hypot(gs.dx, gs.dy) > 6) drag.current.moved = true;
      },
      onPanResponderRelease: () => {
        const d = drag.current;
        drag.current = null;
        if (!d || d.moved) return;
        let tip = null, body = null, bestTip = 28, bestBody = 20;
        S.current.bones.forEach(b => {
          const w = boneWorld(b, S.current.time);
          const dt = Math.hypot(w.tx - d.x, w.ty - d.y);
          if (dt < bestTip) { bestTip = dt; tip = b.id; }
          const db = distToSeg(d.x, d.y, w.bx, w.by, w.tx, w.ty);
          if (db < bestBody) { bestBody = db; body = b.id; }
        });
        // no modo desenho só a ponta conta (para continuar dali); fora dele, o corpo todo seleciona
        S.current.onTap({ x: d.x, y: d.y }, tip || (S.current.mode === 'draw' ? null : body));
      },
    })
  ).current;
  const cx = size.w / 2, cy = size.h / 2;
  const dark = '#0B1F1A';
  return (
    <View
      style={[StyleSheet.absoluteFill, { zIndex: 30 }]}
      dataSet={{ noeyedrop: '1' }}
      onLayout={e => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      // na web o toque vira um clique que sobe até a prévia e desmarcaria a camada (fechando o painel)
      {...(Platform.OS === 'web' ? { onClick: e => e.stopPropagation() } : null)}
      {...pan.panHandlers}
    >
      {size.w > 0 && (
        <Svg width={size.w} height={size.h} pointerEvents="none" style={StyleSheet.absoluteFill}>
          {bones.map(b => {
            const w = boneWorld(b, time);
            const sh = boneShape(w, look, cx, cy);
            const sel = b.id === selId;
            const col = sel ? look.color : hexToRgba(look.color, 75);
            const st = BONE_STYLES[look.style] || BONE_STYLES.osso;
            return (
              <G key={b.id} opacity={look.alpha / 100}>
                <Path d={sh.d} fill={hexToRgba(look.color, sel ? 32 : 20)} stroke={col} strokeWidth={1} strokeLinejoin="round" />
              {b.parent ? (
                <Circle cx={sh.bx} cy={sh.by} r={3} fill={dark} stroke={col} strokeWidth={1} />
              ) : (
                <Rect x={sh.bx - 3} y={sh.by - 3} width={6} height={6} fill={dark} stroke={col} strokeWidth={1} />
              )}
              <Circle cx={sh.tx} cy={sh.ty} r={3} fill={dark} stroke={col} strokeWidth={1} />
              </G>
            );
          })}
          {mode === 'draw' && rootPt && (
            <G>
              <Circle cx={cx + rootPt.x} cy={cy + rootPt.y} r={10} fill="none" stroke={look.color} strokeWidth={2.5} />
              <Circle cx={cx + rootPt.x} cy={cy + rootPt.y} r={3} fill={look.color} />
            </G>
          )}
        </Svg>
      )}
    </View>
  );
};

// ===================== Conta-gotas: lê a cor do ponto tocado na prévia (web) =====================
// Desenha num canvas de 1x1 tudo o que está sob o dedo, na mesma ordem e com as mesmas transformações.
const sampleDom = (root, px, py) => {
  const cv = document.createElement('canvas');
  cv.width = 1; cv.height = 1;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 1, 1);
  const use = m => ctx.setTransform(new DOMMatrix().translate(-px, -py).multiply(m));
  const num = v => parseFloat(v) || 0;

  const media = (el, w, h, fit) => {
    const iw = el.naturalWidth || el.videoWidth || el.width || 0;
    const ih = el.naturalHeight || el.videoHeight || el.height || 0;
    if (!iw || !ih) return;
    let dw = w, dh = h;
    if (fit === 'cover' || fit === 'contain') {
      const k = (fit === 'cover' ? Math.max : Math.min)(w / iw, h / ih);
      dw = iw * k; dh = ih * k;
    }
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();
    ctx.drawImage(el, (w - dw) / 2, (h - dh) / 2, dw, dh);
    ctx.restore();
  };

  const paint = (svg, el, value) => {
    const ref = /url\(["']?#([^"')]+)/.exec(value);
    if (!ref) return value;
    const g = svg.querySelector('[id="' + ref[1] + '"]');
    if (!g || !/gradient/i.test(g.tagName)) return null;
    const user = g.getAttribute('gradientUnits') === 'userSpaceOnUse';
    const bb = el.getBBox();
    const at = (name, def, size, start) => {
      const raw = g.getAttribute(name) ?? def;
      const v = String(raw).endsWith('%') ? num(raw) / 100 : num(raw);
      return user ? v : start + v * size;
    };
    const gr = /radial/i.test(g.tagName)
      ? ctx.createRadialGradient(at('cx', 0.5, bb.width, bb.x), at('cy', 0.5, bb.height, bb.y), 0, at('cx', 0.5, bb.width, bb.x), at('cy', 0.5, bb.height, bb.y), Math.max(1, at('r', 0.5, Math.max(bb.width, bb.height), 0)))
      : ctx.createLinearGradient(at('x1', 0, bb.width, bb.x), at('y1', 0, bb.height, bb.y), at('x2', 1, bb.width, bb.x), at('y2', 0, bb.height, bb.y));
    g.querySelectorAll('stop').forEach(st => {
      const cs = getComputedStyle(st);
      const c = cs.stopColor.match(/[\d.]+/g) || [0, 0, 0];
      const alpha = (c[3] === undefined ? 1 : num(c[3])) * num(cs.stopOpacity);
      gr.addColorStop(Math.max(0, Math.min(1, st.offset.baseVal)), `rgba(${c[0]},${c[1]},${c[2]},${alpha})`);
    });
    return gr;
  };

  const svgNode = (svg, el, m, alpha) => {
    const tag = el.tagName.toLowerCase();
    if (['defs', 'clippath', 'mask', 'pattern', 'lineargradient', 'radialgradient'].includes(tag)) return;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return;
    const t = el.transform && el.transform.baseVal.consolidate();
    const mm = t ? m.multiply(DOMMatrix.fromMatrix(t.matrix)) : m;
    const op = alpha * (cs.opacity === '' ? 1 : num(cs.opacity));
    if (tag === 'g' || tag === 'svg') {
      Array.from(el.children).forEach(c => svgNode(svg, c, mm, op));
      return;
    }
    use(mm);
    const v = k => (el[k] ? el[k].baseVal.value : 0);
    if (tag === 'image') {
      const href = el.getAttribute('href') || el.getAttribute('xlink:href');
      const img = new window.Image();
      img.src = href || '';
      if (img.complete && img.naturalWidth) {
        ctx.globalAlpha = op;
        ctx.save(); ctx.translate(v('x'), v('y'));
        media(img, v('width'), v('height'), 'cover');
        ctx.restore();
      }
      return;
    }
    let p = new Path2D();
    if (tag === 'path') p = new Path2D(el.getAttribute('d') || '');
    else if (tag === 'rect') p.rect(v('x'), v('y'), v('width'), v('height'));
    else if (tag === 'circle') p.arc(v('cx'), v('cy'), v('r'), 0, Math.PI * 2);
    else if (tag === 'ellipse') p.ellipse(v('cx'), v('cy'), v('rx'), v('ry'), 0, 0, Math.PI * 2);
    else if (tag === 'polygon' || tag === 'polyline') p = new Path2D('M' + el.getAttribute('points') + (tag === 'polygon' ? 'Z' : ''));
    else return;
    if (cs.fill !== 'none') {
      const f = paint(svg, el, cs.fill);
      if (f) { ctx.globalAlpha = op * num(cs.fillOpacity); ctx.fillStyle = f; ctx.fill(p, cs.fillRule === 'evenodd' ? 'evenodd' : 'nonzero'); }
    }
    if (cs.stroke !== 'none' && num(cs.strokeWidth) > 0) {
      const st = paint(svg, el, cs.stroke);
      if (st) { ctx.globalAlpha = op * num(cs.strokeOpacity); ctx.strokeStyle = st; ctx.lineWidth = num(cs.strokeWidth); ctx.stroke(p); }
    }
  };

  const node = (el, m, alpha) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || el.dataset.noeyedrop) return;
    const isSvg = el.tagName.toLowerCase() === 'svg';
    const w = isSvg ? el.clientWidth || num(cs.width) : el.offsetWidth;
    const h = isSvg ? el.clientHeight || num(cs.height) : el.offsetHeight;
    const op = alpha * num(cs.opacity);
    if (op <= 0) return;
    ctx.save();
    ctx.filter = cs.filter || 'none';
    ctx.globalCompositeOperation = cs.mixBlendMode === 'normal' ? 'source-over' : cs.mixBlendMode;
    ctx.globalAlpha = op;
    use(m);
    const shown = cs.visibility !== 'hidden';
    const radius = Math.min(num(cs.borderTopLeftRadius), w / 2, h / 2);
    const box = () => { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(0, 0, w, h, radius); else ctx.rect(0, 0, w, h); };
    if (cs.overflow === 'hidden') { box(); ctx.clip(); }
    if (shown && isSvg) {
      const vb = el.viewBox.baseVal;
      let sm = m;
      if (vb && vb.width) {
        let sx = w / vb.width, sy = h / vb.height;
        if (el.getAttribute('preserveAspectRatio') !== 'none') sx = sy = Math.min(sx, sy);
        sm = m.translate((w - vb.width * sx) / 2, (h - vb.height * sy) / 2).scale(sx, sy).translate(-vb.x, -vb.y);
      }
      Array.from(el.children).forEach(c => svgNode(el, c, sm, op));
      ctx.restore();
      return;
    }
    if (shown) {
      box(); ctx.fillStyle = cs.backgroundColor; ctx.fill();
      const bg = /url\(["']?(.*?)["']?\)/.exec(cs.backgroundImage);
      if (bg) {
        const img = new window.Image();
        img.src = bg[1];
        if (img.complete && img.naturalWidth) media(img, w, h, cs.backgroundSize);
      }
      if (['IMG', 'VIDEO', 'CANVAS'].includes(el.tagName)) media(el, w, h, cs.objectFit);
      const text = Array.from(el.childNodes).filter(n => n.nodeType === 3).map(n => n.textContent).join('');
      if (text.trim()) {
        ctx.fillStyle = cs.color; ctx.font = cs.font; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
        ctx.fillText(text, w / 2, h / 2);
      }
    }
    const kids = Array.from(el.children)
      .map((c, i) => ({ c, i, z: parseInt(getComputedStyle(c).zIndex, 10) || 0 }))
      .sort((a, b) => a.z - b.z || a.i - b.i);
    kids.forEach(({ c }) => {
      const k = getComputedStyle(c);
      let x, y;
      if (c.offsetLeft === undefined) { x = num(k.left) + num(k.marginLeft); y = num(k.top) + num(k.marginTop); }
      else if (c.offsetParent === el) { x = c.offsetLeft + el.clientLeft; y = c.offsetTop + el.clientTop; }
      else { x = c.offsetLeft - el.offsetLeft; y = c.offsetTop - el.offsetTop; }
      let cm = m.translate(x, y);
      if (k.transform && k.transform !== 'none') {
        const [ox, oy] = k.transformOrigin.split(' ').map(num);
        cm = cm.translate(ox, oy).multiply(new DOMMatrix(k.transform)).translate(-ox, -oy);
      }
      node(c, cm, op);
    });
    ctx.restore();
  };

  const r = root.getBoundingClientRect();
  node(root, new DOMMatrix().translate(r.left, r.top).scale(r.width / root.offsetWidth, r.height / root.offsetHeight), 1);
  const d = ctx.getImageData(0, 0, 1, 1).data; // falha se houver imagem de outro site sem permissão (CORS)
  return '#' + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
};

// Camada por cima da prévia: toque ou arraste, a lupa mostra a cor, ao soltar ela é aplicada
const EyeDropperOverlay = ({ onPick, onCancel, onError }) => {
  const [mark, setMark] = useState(null);
  const [scale, setScale] = useState(1);
  const hex = useRef(null);
  const P = useRef({});
  P.current = { onPick, onCancel, onError };
  const measure = () => {
    const el = document.getElementById('eyedropLayer');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { r, k: r.width / (el.offsetWidth || 1) || 1 };
  };
  useEffect(() => { const m = measure(); if (m) setScale(m.k); }, []);
  const look = evt => {
    const m = measure();
    const root = document.getElementById('previewRoot');
    if (!m || !root) return;
    const x = evt.nativeEvent.pageX - window.scrollX, y = evt.nativeEvent.pageY - window.scrollY;
    const cx = Math.max(m.r.left + 1, Math.min(m.r.right - 1, x));
    const cy = Math.max(m.r.top + 1, Math.min(m.r.bottom - 1, y));
    try {
      hex.current = sampleDom(root, cx, cy);
      setScale(m.k);
      setMark({ x: (cx - m.r.left) / m.k, y: (cy - m.r.top) / m.k, hex: hex.current });
    } catch (e) {
      hex.current = null;
      P.current.onError();
    }
  };
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: look,
    onPanResponderMove: look,
    onPanResponderRelease: () => { if (hex.current) P.current.onPick(hex.current); },
  })).current;
  return (
    <View dataSet={{ noeyedrop: '1' }} style={[StyleSheet.absoluteFill, { zIndex: 40 }]} onClick={e => e.stopPropagation()}>
      <View nativeID="eyedropLayer" style={[StyleSheet.absoluteFill, { touchAction: 'none' }]} {...pan.panHandlers} />
      <View pointerEvents="box-none" style={{ position: 'absolute', top: 6, left: 0, right: 0, alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, transform: [{ scale: 1 / scale }] }}>
          <View style={{ backgroundColor: 'rgba(0,0,0,0.85)', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7 }}>
            <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: 'bold' }}>Toque ou arraste na prévia para pegar a cor</Text>
          </View>
          <TouchableOpacity onPress={onCancel} style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(0,0,0,0.85)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="close" size={16} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </View>
      {mark && (
        <View pointerEvents="none" style={{ position: 'absolute', left: mark.x - 40, top: mark.y - 36, width: 80, alignItems: 'center', transform: [{ scale: 1 / scale }] }}>
          <View style={{ width: 72, height: 72, borderRadius: 36, borderWidth: 3, borderColor: '#FFFFFF', backgroundColor: mark.hex, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 8, height: 8, borderWidth: 1, borderColor: '#FFFFFF' }} />
          </View>
          <View style={{ marginTop: 6, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(0,0,0,0.85)', borderRadius: 10, paddingHorizontal: 7, paddingVertical: 4 }}>
            <View style={{ width: 9, height: 9, borderRadius: 2, borderWidth: 1, borderColor: '#FFFFFF', backgroundColor: mark.hex }} />
            <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: 'bold' }}>{mark.hex}</Text>
          </View>
        </View>
      )}
    </View>
  );
};

// Telinha de cor (igual ao vídeo de referência): quadrado saturação/brilho + anel de matiz
// O HSV fica no próprio componente: assim a matiz não "pula" quando o S ou o V vai a zero
const ColorPopup = ({ color, alpha, onChange, onEyedrop, bare }) => {
  const [hsv, setHsv] = useState(() => hexToHsv(color) || { h: 0, s: 0, v: 100 });
  const [sq, setSq] = useState(0);
  const [ring, setRing] = useState(0);
  const lastOut = useRef(color.toUpperCase());
  useEffect(() => {
    // só sincroniza quando a cor muda por fora (ex.: toque numa amostra), não pelo próprio arraste
    if (color.toUpperCase() !== lastOut.current) {
      lastOut.current = color.toUpperCase();
      setHsv(hexToHsv(color) || { h: 0, s: 0, v: 100 });
    }
  }, [color]);
  const R = useRef({});
  R.current = { sq, ring, hsv, onChange };
  const SIZE = 96;
  const hueHex = hsvToHex(hsv.h || 0, 100, 100);
  const emit = next => {
    setHsv(next);
    const hex = hsvToHex(next.h, next.s, next.v).toUpperCase();
    lastOut.current = hex;
    R.current.onChange(hex);
  };
  const pickSV = (x, y) => {
    const { sq: w, hsv: c } = R.current;
    if (!w) return;
    emit({ h: c.h || 0, s: Math.max(0, Math.min(100, (x / w) * 100)), v: Math.max(0, Math.min(100, 100 - (y / w) * 100)) });
  };
  const pickHue = (x, y) => {
    const { ring: w, hsv: c } = R.current;
    if (!w) return;
    const ang = (Math.atan2(y - w / 2, x - w / 2) * 180) / Math.PI;
    emit({ h: (ang + 360) % 360, s: c.s || 0, v: c.v || 0 });
  };
  const svPan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: e => pickSV(e.nativeEvent.locationX, e.nativeEvent.locationY),
    onPanResponderMove: e => pickSV(e.nativeEvent.locationX, e.nativeEvent.locationY),
  })).current;
  const ringPan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: e => pickHue(e.nativeEvent.locationX, e.nativeEvent.locationY),
    onPanResponderMove: e => pickHue(e.nativeEvent.locationX, e.nativeEvent.locationY),
  })).current;

  // Anel: 36 fatias de 10°, matiz 0° à direita e crescendo no sentido horário
  const cx = ring / 2, cy = ring / 2, RO = ring / 2 - 3, RI = RO * 0.62;
  const pt = (deg, r) => [cx + r * Math.cos((deg * Math.PI) / 180), cy + r * Math.sin((deg * Math.PI) / 180)];
  const slices = [];
  if (ring > 0) {
    for (let i = 0; i < 36; i++) {
      const a0 = i * 10 - 0.6, a1 = i * 10 + 10.6;
      const [o0x, o0y] = pt(a0, RO), [o1x, o1y] = pt(a1, RO);
      const [i0x, i0y] = pt(a0, RI), [i1x, i1y] = pt(a1, RI);
      slices.push(
        <Path
          key={i}
          d={`M ${o0x} ${o0y} A ${RO} ${RO} 0 0 1 ${o1x} ${o1y} L ${i1x} ${i1y} A ${RI} ${RI} 0 0 0 ${i0x} ${i0y} Z`}
          fill={hsvToHex(i * 10 + 5, 100, 100)}
        />
      );
    }
  }
  const [kx, ky] = pt(hsv.h || 0, (RO + RI) / 2);

  return (
    <View style={{ width: 232, borderRadius: 14, backgroundColor: '#111820', borderWidth: 1, borderColor: '#1F2A33', overflow: 'hidden' }}>
      {!bare && <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, height: 36, backgroundColor: '#0B1116' }}>
        <Text style={{ color: C.white, fontWeight: 'bold', fontSize: 13 }}>{`${color.toUpperCase()} (${Math.round(alpha)}%)`}</Text>
        <TouchableOpacity
          onPress={onEyedrop}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          style={{ width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' }}
        >
          <Ionicons name="eyedrop-outline" size={16} color={C.light} />
        </TouchableOpacity>
      </View>}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', padding: 8 }}>
        <View
          onLayout={e => setSq(e.nativeEvent.layout.width)}
          {...svPan.panHandlers}
          style={{ width: SIZE, height: SIZE, borderRadius: 10, overflow: 'hidden' }}
        >
          {sq > 0 && (
            <Svg width={sq} height={sq} pointerEvents="none">
              <Defs>
                <LinearGradient id="cpS" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor="#FFFFFF" stopOpacity="1" />
                  <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
                </LinearGradient>
                <LinearGradient id="cpV" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor="#000000" stopOpacity="0" />
                  <Stop offset="1" stopColor="#000000" stopOpacity="1" />
                </LinearGradient>
              </Defs>
              <Rect x={0} y={0} width={sq} height={sq} fill={hueHex} />
              <Rect x={0} y={0} width={sq} height={sq} fill="url(#cpS)" />
              <Rect x={0} y={0} width={sq} height={sq} fill="url(#cpV)" />
              <Circle cx={(hsv.s / 100) * sq} cy={(1 - hsv.v / 100) * sq} r={6} fill="none" stroke="#FFFFFF" strokeWidth={2} />
            </Svg>
          )}
        </View>
        <View
          onLayout={e => setRing(e.nativeEvent.layout.width)}
          {...ringPan.panHandlers}
          style={{ width: SIZE, height: SIZE }}
        >
          {ring > 0 && (
            <Svg width={ring} height={ring} pointerEvents="none">
              {slices}
              <Circle cx={cx} cy={cy} r={RI} fill="#0A1014" />
              <Circle cx={kx} cy={ky} r={6} fill={hueHex} stroke="#FFFFFF" strokeWidth={2} />
            </Svg>
          )}
          <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: C.white, fontWeight: 'bold', fontSize: 11 }}>{color.toUpperCase()}</Text>
            <Text style={{ color: C.white, fontWeight: 'bold', fontSize: 11 }}>{`(${Math.round(alpha)}%)`}</Text>
          </View>
        </View>
      </View>
    </View>
  );
};

// Painel dos Ossos (mesmo desenho do painel de Sombra: esquerda, abas + conteúdo, direita)
const BonesSheet = ({ bones, layers, time, selId, mode, hasRoot, attachOpen, look, setLook, onClose, onDraw, onDone, onCreate, onChild, onSelect, onDelete, onProp, onKf, kfStateOf: kfS, onEasing, easingLabel, onAttachToggle, onAttach, onDetach, begin, customColors, setCustomColors, onEyedrop, initialView = 'bones' }) => {
  const [view, setView] = useState(initialView); // 'bones' | 'anim' | 'art' | 'look'
  const [showPop, setShowPop] = useState(false);
  const sel = bones.find(b => b.id === selId) || null;
  const attached = sel ? layers.filter(l => l.bone && l.bone.id === sel.id) : [];
  const attachable = layers.filter(l => ['image', 'video', 'shape'].includes(l.type) && !(l.bone && sel && l.bone.id === sel.id));
  const angle = sel ? Math.round(boneVal(sel, 'angle', time, 0)) : 0;
  const kfPairs = sel ? [['angle', 0], ['length', 150], ...(sel.parent ? [] : [['x', 0], ['y', 0]])] : [];
  const tabs = [['bones', 'Ossos', 'git-commit-outline'], ['anim', 'Animar', 'pulse-outline'], ['art', 'Arte', 'attach-outline']];
  const tools = [
    ['draw', mode === 'draw' ? 'checkmark-outline' : 'create-outline', mode === 'draw', mode === 'draw' ? onDone : onDraw],
    ['child', 'git-branch-outline', false, () => { if (sel) onChild(); }],
    ['look', 'color-palette-outline', view === 'look', () => setView(v => (v === 'look' ? 'bones' : 'look'))],
    ['del', 'trash-outline', false, () => { if (sel) onDelete(sel.id); }],
  ];
  const lum = hex => {
    const c = hexToRgb(hex) || { r: 255, g: 255, b: 255 };
    return (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255;
  };
  const hint = text => <Text style={{ color: C.gray, fontSize: 12, lineHeight: 17, marginTop: 10, paddingHorizontal: 4 }}>{text}</Text>;
  const head = text => (
    <Text style={{ color: C.teal, fontSize: 12, fontWeight: 'bold', letterSpacing: 1, marginTop: 16, marginBottom: 4, paddingHorizontal: 4 }}>{text}</Text>
  );
  const chip = (label, active, onPress, grow = true) => (
    <TouchableOpacity
      key={label}
      activeOpacity={0.8}
      onPress={onPress}
      style={{
        flex: grow ? 1 : 0, alignItems: 'center', paddingVertical: 8, paddingHorizontal: grow ? 4 : 14, borderRadius: 18, borderWidth: 1,
        borderColor: active ? C.teal : '#2B2420', backgroundColor: active ? C.tealDeep : 'transparent',
      }}
    >
      <Text style={{ color: active ? C.teal : C.light, fontWeight: 'bold', fontSize: 13 }}>{label}</Text>
    </TouchableOpacity>
  );
  const bar = text => (
    <TouchableOpacity
      activeOpacity={0.9}
      onPress={() => setShowPop(true)}
      style={{
        marginTop: 10, height: 42, borderRadius: 12, borderWidth: 1, borderColor: '#2B2420', backgroundColor: look.color,
        flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10,
      }}
    >
      <Text style={{ flex: 1, textAlign: 'center', color: lum(look.color) > 0.6 ? '#17110C' : '#F5F0E8', fontSize: 14, fontWeight: 'bold' }}>{text}</Text>
    </TouchableOpacity>
  );

  return (
    <View
      style={{
        position: 'absolute', bottom: 0, left: 0, right: 0, flexDirection: 'row', backgroundColor: C.sheet,
        borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1, borderColor: '#2B2420', paddingBottom: 18,
        overflow: 'visible', zIndex: 60, elevation: 60,
      }}
    >
      {/* Esquerda: voltar, quadro-chave, curva */}
      <View style={{ width: 52, alignItems: 'center', justifyContent: 'space-between', paddingTop: 18, paddingBottom: 12, borderRightWidth: 1, borderRightColor: '#2B2420' }}>
        <TouchableOpacity onPress={onClose} activeOpacity={0.7} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
          <Ionicons name="arrow-back" size={24} color={C.light} />
        </TouchableOpacity>
        <View style={{ alignItems: 'center', gap: 18 }}>
          <TouchableOpacity activeOpacity={0.7} onPress={() => { if (sel) onKf(sel.id, kfPairs); }} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={{ opacity: sel ? 1 : 0.4 }}>
            <FillKeyframeIcon state={sel ? kfS(sel, 'angle') : 'none'} />
          </TouchableOpacity>
          <TouchableOpacity activeOpacity={0.7} onPress={() => { if (sel) onEasing(sel.id); }} style={{ alignItems: 'center', opacity: sel ? 1 : 0.4 }}>
            <CurveIcon size={24} color={easingLabel === 'Linear' ? C.gray : C.teal} />
            <Text style={{ color: easingLabel === 'Linear' ? C.gray : C.teal, fontSize: 9, marginTop: 2 }}>{easingLabel}</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Centro */}
      <View style={{ flex: 1, minWidth: 0 }}>
        <ScrollView style={{ maxHeight: 330 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 10 }}>
          <View style={{ flexDirection: 'row', backgroundColor: C.card, borderWidth: 1, borderColor: '#2B2420', borderRadius: 12, overflow: 'hidden' }}>
            {tabs.map(([id, label, icon]) => {
              const active = view === id;
              return (
                <TouchableOpacity
                  key={id}
                  activeOpacity={0.8}
                  onPress={() => setView(id)}
                  style={{
                    flex: active ? 2 : 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 11,
                    backgroundColor: active ? C.tealDeep : 'transparent', borderBottomWidth: 2, borderBottomColor: active ? C.teal : 'transparent',
                  }}
                >
                  <Ionicons name={icon} size={20} color={active ? C.teal : C.gray} />
                  {active && <Text style={{ color: C.teal, fontWeight: 'bold', fontSize: 14 }}>{label}</Text>}
                </TouchableOpacity>
              );
            })}
          </View>

          {view === 'bones' && (
            <View>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10, gap: 6 }}>
                {chip(mode === 'draw' ? 'Pronto' : 'Desenhar', mode === 'draw', mode === 'draw' ? onDone : onDraw)}
                {chip('Criar osso', false, onCreate)}
                {chip('Filho', false, () => { if (sel) onChild(); })}
              </View>
              {hint(
                mode === 'draw'
                  ? (sel ? 'Cada toque cria o próximo osso a partir da ponta do escolhido. Toque na ponta de outro osso para continuar dali.'
                    : hasRoot ? 'Agora toque onde termina o primeiro osso.' : 'Toque onde a armadura começa (o quadril, o ombro).')
                  : 'Toque em "Desenhar" e marque as juntas na prévia, uma por toque. Toque num osso para escolher.'
              )}
              {head(`OSSOS (${bones.length})`)}
              {bones.length === 0 && hint('Nenhum osso ainda.')}
              {bones.map(b => (
                <TouchableOpacity
                  key={b.id}
                  activeOpacity={0.8}
                  onPress={() => onSelect(b.id)}
                  style={{
                    flexDirection: 'row', alignItems: 'center', height: 44, borderRadius: 12, paddingHorizontal: 12, marginTop: 6,
                    backgroundColor: b.id === selId ? C.tealDeep : C.card, borderWidth: 1, borderColor: b.id === selId ? C.teal : '#2B2420',
                  }}
                >
                  <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: look.color, marginRight: 10 }} />
                  <Text style={{ color: C.white, fontSize: 14, flex: 1 }}>{b.name}{b.parent ? '  (filho)' : ''}</Text>
                  <TouchableOpacity onPress={() => onDelete(b.id)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                    <Ionicons name="trash-outline" size={18} color={C.teal} />
                  </TouchableOpacity>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {view === 'anim' && (
            <View>
              {!sel && hint('Escolha um osso na aba Ossos (ou toque nele na prévia) para animar.')}
              {sel && (
                <View style={{ marginTop: 6 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.card, borderWidth: 1, borderColor: '#2B2420', marginLeft: 6, alignItems: 'center', justifyContent: 'center' }}>
                      <View style={{ width: 36, height: 36, transform: [{ rotate: `${angle}deg` }] }}>
                        <View style={{ position: 'absolute', left: 15, top: 3, width: 6, height: 6, borderRadius: 3, backgroundColor: C.teal }} />
                      </View>
                    </View>
                    <View style={{ flex: 1 }}>
                      <ShapeSlider label="Giro" value={angle} min={-180} max={180} unit="°" onStart={begin} kfState={kfS(sel, 'angle')} onKeyframe={() => onKf(sel.id, [['angle', 0]])} onChange={v => onProp(sel.id, 'angle', Math.round(v))} />
                    </View>
                  </View>
                  {!sel.parent && (
                    <View>
                      <ShapeSlider label="Posição X" value={Math.round(boneVal(sel, 'x', time, 0))} min={-600} max={600} onStart={begin} kfState={kfS(sel, 'x')} onKeyframe={() => onKf(sel.id, [['x', 0], ['y', 0]])} onChange={v => onProp(sel.id, 'x', Math.round(v))} />
                      <ShapeSlider label="Posição Y" value={Math.round(boneVal(sel, 'y', time, 0))} min={-600} max={600} onStart={begin} kfState={kfS(sel, 'y')} onKeyframe={() => onKf(sel.id, [['x', 0], ['y', 0]])} onChange={v => onProp(sel.id, 'y', Math.round(v))} />
                    </View>
                  )}
                  <ShapeSlider label="Comprimento" value={Math.round(boneVal(sel, 'length', time, 150))} min={20} max={800} unit=" px" onStart={begin} kfState={kfS(sel, 'length')} onKeyframe={() => onKf(sel.id, [['length', 150]])} onChange={v => onProp(sel.id, 'length', Math.round(v))} />
                </View>
              )}
            </View>
          )}

          {view === 'art' && (
            <View>
              {!sel && hint('Escolha um osso para prender uma camada nele.')}
              {sel && (
                <View>
                  {head(`ARTE PRESA EM ${sel.name.toUpperCase()} (${attached.length})`)}
                  {attached.map(l => (
                    <View key={l.id} style={{ flexDirection: 'row', alignItems: 'center', height: 44, borderRadius: 12, paddingHorizontal: 12, marginTop: 6, backgroundColor: C.card, borderWidth: 1, borderColor: '#2B2420' }}>
                      <Text style={{ color: C.white, fontSize: 14, flex: 1 }}>{l.name || l.type}</Text>
                      <TouchableOpacity onPress={() => onDetach(l.id)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                        <Text style={{ color: C.teal, fontWeight: 'bold', fontSize: 13 }}>Soltar</Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                  <View style={{ flexDirection: 'row', marginTop: 10 }}>{chip(attachOpen ? 'Fechar a lista' : 'Prender camada…', attachOpen, onAttachToggle)}</View>
                  {attachOpen && attachable.map(l => (
                    <TouchableOpacity
                      key={l.id}
                      activeOpacity={0.8}
                      onPress={() => onAttach(l.id, sel.id)}
                      style={{ flexDirection: 'row', alignItems: 'center', height: 44, borderRadius: 12, paddingHorizontal: 12, marginTop: 6, backgroundColor: C.tealDeep, borderWidth: 1, borderColor: C.teal }}
                    >
                      <Text style={{ color: C.white, fontSize: 14, flex: 1 }}>{l.name || l.type}</Text>
                      {l.bone ? <Text style={{ color: C.gray, fontSize: 11 }}>presa em outro osso</Text> : null}
                    </TouchableOpacity>
                  ))}
                  {attachOpen && attachable.length === 0 && hint('Não há outra foto, vídeo ou forma para prender.')}
                </View>
              )}
            </View>
          )}

          {view === 'look' && (
            <View>
              {bar(`${look.color.toUpperCase()} (${Math.round(look.alpha)}%)`)}
              <ShapeSlider label="Espessura" value={Math.round(look.thick)} min={30} max={200} unit="%" onChange={v => setLook({ ...look, thick: Math.round(v) })} />
              <ShapeSlider label="Opacidade" value={Math.round(look.alpha)} min={10} max={100} unit="%" onChange={v => setLook({ ...look, alpha: Math.round(v) })} />
              {hint('Só muda como os ossos aparecem na edição. Eles não saem no vídeo exportado.')}
            </View>
          )}
        </ScrollView>
      </View>

      {showPop && view === 'look' && (
        <ColorModal value={look.color} saved={['#00FF88', ...customColors]} onPick={c => setLook({ ...look, color: c })} onSave={c => setCustomColors(l => (l.includes(c) ? l : [...l, c]))} onEyedrop={onEyedrop} onClose={() => setShowPop(false)} />
      )}

      {/* Direita: ferramentas */}
      <View style={{ width: 52, paddingTop: 10, paddingRight: 8, gap: 8 }}>
        {tools.map(([id, icon, active, onPress]) => (
          <TouchableOpacity
            key={id}
            activeOpacity={0.8}
            onPress={onPress}
            style={{
              height: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
              backgroundColor: active ? C.tealDeep : C.surface2, borderWidth: 1, borderColor: active ? C.teal : '#2B2420',
              opacity: (id === 'child' || id === 'del') && !sel ? 0.4 : 1,
            }}
          >
            <Ionicons name={icon} size={22} color={active ? C.teal : id === 'del' ? C.red : C.light} />
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
};

// ---- Corte ----
// Desloca os tempos ({ t }) de keyframes/puppet para a segunda parte de um corte.
// Tempos negativos são mantidos para a animação continuar igual depois do corte.
const shiftTimes = (node, delta) => {
  if (Array.isArray(node)) return node.map(n => shiftTimes(n, delta));
  if (!node || typeof node !== 'object') return node;
  const out = {};
  Object.keys(node).forEach(key => {
    out[key] = key === 't' && typeof node[key] === 'number' ? node[key] - delta : shiftTimes(node[key], delta);
  });
  return out;
};

// Pedaços contínuos do mesmo vídeo usam a mesma chave (= o mesmo player),
// então o vídeo não recarrega quando a agulha passa pelo corte.
const mediaKey = (layer, all) => {
  if (layer.type !== 'video') return layer.id;
  const offset = l => (l.start || 0) - (l.trimIn || 0);
  const group = all
    .filter(l => l.type === 'video' && l.uri === layer.uri && Math.abs(offset(l) - offset(layer)) < 0.02)
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  const leader = group[0] || layer;
  const overlaps = group.some(l => l !== layer && l.id !== layer.id &&
    (l.start || 0) < (layer.start || 0) + (layer.duration || 0) - 0.001 &&
    (layer.start || 0) < (l.start || 0) + (l.duration || 0) - 0.001);
  return overlaps ? layer.id : leader.id;
};

// Um vídeo da pilha: player próprio, sincronizado com a timeline
const VideoLayerView = ({ layer, time, playing, scrubbing }) => {
  const player = useVideoPlayer(layer.uri, p => {
    p.loop = false;
    p.muted = false;
    p.volume = 1;
  });
  const lastSeek = useRef(0);
  const seekTimer = useRef(null);
  const target = Math.max(0, time - (layer.start || 0)) + (layer.trimIn || 0);

  useEffect(() => {
    try {
      player.seekTolerance = scrubbing
        ? { toleranceBefore: 0.1, toleranceAfter: 0.1 }
        : { toleranceBefore: 0, toleranceAfter: 0 };
      player.scrubbingModeOptions = { scrubbingModeEnabled: scrubbing };
    } catch (error) {}
  }, [scrubbing, player]);

  useEffect(() => {
    clearTimeout(seekTimer.current);
    try {
      if (playing) {
        if (Math.abs(player.currentTime - target) > 0.4) player.currentTime = target;
        if (!player.playing) player.play();
      } else {
        player.pause();
        const seek = () => {
          lastSeek.current = Date.now();
          try { player.currentTime = target; } catch (e) {}
        };
        const wait = 80 - (Date.now() - lastSeek.current);
        if (wait <= 0) seek();
        else seekTimer.current = setTimeout(seek, wait);
      }
    } catch (error) {}
    return () => clearTimeout(seekTimer.current);
  }, [playing, time, scrubbing, player]);

  useEffect(() => () => { try { player.pause(); } catch (e) {} }, [player]);

  return (
    <VideoView
      player={player}
      style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }}
      contentFit="contain"
      nativeControls={false}
      surfaceType="textureView"
    />
  );
};

export default function App() {
    useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;

    const style = document.createElement('style');
    style.innerHTML =
      '* { -webkit-user-select: none !important; user-select: none !important; -webkit-touch-callout: none !important; -webkit-tap-highlight-color: transparent !important; } ' +
      'input, textarea { -webkit-user-select: text !important; user-select: text !important; }';
    document.head.appendChild(style);

    const blockMenu = event => event.preventDefault();

    const blockSelect = event => {
      const node = event.target && event.target.nodeType === 3
        ? event.target.parentElement
        : event.target;
      const tag = node && node.tagName ? node.tagName : '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      event.preventDefault();
    };

    document.addEventListener('contextmenu', blockMenu);
    document.addEventListener('selectstart', blockSelect);

    return () => {
      style.remove();
      document.removeEventListener('contextmenu', blockMenu);
      document.removeEventListener('selectstart', blockSelect);
    };
  }, []);
  const [screen, setScreen] = useState('home');
  const [mediaMasks, setMediaMasks] = useState({});
  const onMediaMask = (id, url) =>
    setMediaMasks(m => (m[id] || null) === url ? m : { ...m, [id]: url });
  const [homeTab, setHomeTab] = useState('home');
  const [userProfile, setUserProfile] = useState({ name: '', email: '', photo: null, banner: null });
  const [editingProfile, setEditingProfile] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [communityTab, setCommunityTab] = useState('presets');
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const [prefs, setPrefs] = useState({ language: 'pt', lightOn: false, sendPresets: true, fitPresets: true });

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem('dzx_prefs');
        if (raw) setPrefs(prev => ({ ...prev, ...JSON.parse(raw) }));
      } catch (error) {
        console.log('Erro ao carregar preferências:', error);
      } finally {
        setPrefsLoaded(true);
      }
    })();
  }, []);

  useEffect(() => {
    if (!prefsLoaded) return;
    AsyncStorage.setItem('dzx_prefs', JSON.stringify(prefs)).catch(() => {});
  }, [prefs, prefsLoaded]);

  const updatePrefs = changes => setPrefs(prev => ({ ...prev, ...changes }));
  THEME.light = !!prefs.lightOn;
  const [perfOpen, setPerfOpen] = useState(false);

  // Relatórios de erro: guarda o erro e oferece o envio na próxima abertura
  useEffect(() => {
    if (!prefsLoaded || prefs.errorReports === false || !global.ErrorUtils) return;
    const previous = global.ErrorUtils.getGlobalHandler();
    global.ErrorUtils.setGlobalHandler((error, fatal) => {
      const report = `${new Date().toISOString()} (${Platform.OS} ${Platform.Version})\n${error?.stack || error}`;
      AsyncStorage.setItem('dzx_crash', report).catch(() => {});
      previous(error, fatal);
    });
    AsyncStorage.getItem('dzx_crash').then(report => {
      if (!report) return;
      AsyncStorage.removeItem('dzx_crash');
      Alert.alert('O app teve um erro', 'Quer enviar o relatório para a equipe?', [
        { text: 'Não', style: 'cancel' },
        { text: 'Enviar', onPress: () => Share.share({ message: report }) },
      ]);
    }).catch(() => {});
    return () => global.ErrorUtils.setGlobalHandler(previous);
  }, [prefsLoaded, prefs.errorReports]);

  const autoAdjust = () => {
    let start = null; let frames = 0;
    const tick = now => {
      if (start === null) start = now;
      if (frames++ < 60) return requestAnimationFrame(tick);
      const slow = (now - start) / 60 > 22;
      updatePrefs({ limit30: slow, lightThumbs: slow });
      Alert.alert('Ajuste automático', slow ? 'Celular mais lento: ativei 30 quadros e miniaturas leves.' : 'Este celular aguenta tudo no máximo.');
    };
    requestAnimationFrame(tick);
  };

  // Perfil: carrega uma vez e salva sempre que muda (só depois de carregar,
  // para os valores padrão não sobrescreverem o que estava salvo).
  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem('dzx_profile');
        if (raw) {
          const saved = JSON.parse(raw);
          const photo = await resolveMediaUri({ mediaKey: saved.photoKey, uri: saved.photo });
          const banner = await resolveMediaUri({ mediaKey: saved.bannerKey, uri: saved.banner });
          setUserProfile(prev => ({
            ...prev,
            ...saved,
            photo: (photo && photo.uri) || null,
            banner: (banner && banner.uri) || null,
          }));
        }
      } catch (error) {
        console.log('Erro ao carregar perfil:', error);
      } finally {
        setProfileLoaded(true);
      }
    })();
  }, []);

  useEffect(() => {
    if (!profileLoaded) return;
    AsyncStorage.setItem('dzx_profile', JSON.stringify(userProfile)).catch(() => {});
  }, [userProfile, profileLoaded]);

  const updateProfile = changes => setUserProfile(prev => ({ ...prev, ...changes }));

  const pickProfileImage = async field => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: field === 'photo' ? [1, 1] : [16, 9],
        quality: 0.8,
      });
      if (result.canceled) return;

      const asset = result.assets[0];
      // Guarda a imagem num lugar permanente (celular ou navegador) e só a chave no perfil
      const saved = await persistMedia(asset.uri, asset.fileName, 'image');
      const oldKey = userProfile[`${field}Key`];
      updateProfile({ [field]: saved.uri, [`${field}Key`]: saved.mediaKey });
      if (oldKey && oldKey !== saved.mediaKey) deleteStoredMedia([oldKey]);
    } catch (error) {
      Alert.alert('Perfil', 'Não foi possível usar essa imagem. Tente outra.');
    }
  };
  const [fxPeek, setFxPeek] = useState(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState('MP4');
    const [exportResolution, setExportResolution] = useState('1080p');
  const [exportDuration, setExportDuration] = useState('60');
  const [exportProgress, setExportProgress] = useState(0);
  const [exportResult, setExportResult] = useState(null);
  const exportCancel = useRef(false);
const [exporting, setExporting] = useState(false);

  const [projectName, setProjectName] = useState('Meu Projeto');
  const [ratio, setRatio] = useState('16:9');
  const [customRatioOpen, setCustomRatioOpen] = useState(false);
  const [resolution, setResolution] = useState('1080p');
  const [resolutionOpen, setResolutionOpen] = useState(false);
  const [customWidth, setCustomWidth] = useState('1920');
const [customHeight, setCustomHeight] = useState('1080');
  const [fps, setFps] = useState('60');
  const [fpsOpen, setFpsOpen] = useState(false);
  const [colorOpen, setColorOpen] = useState(false);
const [customColorOpen, setCustomColorOpen] = useState(false);
  const [backgroundColor, setBackgroundColor] = useState('#050505');
  const [customColor, setCustomColor] = useState('#050505');
  const timelineDrag = useRef(null);
  const [isDraggingLayer, setIsDraggingLayer] = useState(false);
  const [reorderingId, setReorderingId] = useState(null);
  const [reorderDy, setReorderDy] = useState(0);
  
  const [media, setMedia] = useState(null);
  const [projects, setProjects] = useState([]);
  const [projectsLoaded, setProjectsLoaded] = useState(false);
  const [coverThumbs, setCoverThumbs] = useState({});
  const coverRequested = useRef({});
  const [projectFilter, setProjectFilter] = useState('Tudo');
  const [projectMenu, setProjectMenu] = useState(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedProjectIds, setSelectedProjectIds] = useState([]);
  const { width: winW, height: winH } = useWindowDimensions();
  const [mediaLibrary, setMediaLibrary] = useState([]);
  const [videoThumbnails, setVideoThumbnails] = useState({});
const [audioLibrary, setAudioLibrary] = useState([]);
const audioPlayersRef = useRef({});
const audioStartingRef = useRef({});
const timelineScrollRef = useRef(null);
const [timelineViewportWidth, setTimelineViewportWidth] = useState(0);
const playheadDrag = useRef(null);
const clipPressTimer = useRef(null);
const clipTouchedRef = useRef(false);
const timelineTap = useRef(null);
const lastVideoUriRef = useRef(null);
  const [currentProjectId, setCurrentProjectId] = useState(null);

  const [selectedClip, setSelectedClip] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(600);
  const [isPlaying, setIsPlaying] = useState(false);

  const [layers, setLayers] = useState([]);
  const [pastLayers, setPastLayers] = useState([]);
const [futureLayers, setFutureLayers] = useState([]);
  const [newLayerText, setNewLayerText] = useState('');
  const [showTextInput, setShowTextInput] = useState(false);
  const [selectedLayerId, setSelectedLayerId] = useState(null);
  const [selectedLayerIds, setSelectedLayerIds] = useState([]);
  const [addPanelOpen, setAddPanelOpen] = useState(false);
  const [layerMenuOpen, setLayerMenuOpen] = useState(false);
  const [layerClipboard, setLayerClipboard] = useState([]);
  const [depthLayerId, setDepthLayerId] = useState(null);
  // posição do botão de camadas e da área da tela, para o menu abrir junto do botão
  const layerButtonRef = useRef(null);
  const layerOverlayRef = useRef(null);
  const [layerAnchor, setLayerAnchor] = useState(null);
  const [layerArea, setLayerArea] = useState(null);
const [addCategory, setAddCategory] = useState('Mídia');
const [libraryFilter, setLibraryFilter] = useState('Tudo');
  const [layerType, setLayerType] = useState('video');

  const [selectedTool, setSelectedTool] = useState('fill');
  const [fillMode, setFillMode] = useState('solid');
    const [fillColor, setFillColor] = useState('#9657E8');
  const [hexColor, setHexColor] = useState('#9657E8');
  const [fillImage, setFillImage] = useState(null);

  const [opacity, setOpacity] = useState(100);
  const [scale, setScale] = useState(100);
  const [rotation, setRotation] = useState(0);
  const [borderSize, setBorderSize] = useState(0);
  const [shadowEnabled, setShadowEnabled] = useState(false);

  const [selectedShape, setSelectedShape] = useState('retângulo');
  const [shapeColor, setShapeColor] = useState('#FFD23F');
  const [savedColors, setSavedColors] = useState([]);

  // Cores salvas com o botão "+" do painel de cor (ficam guardadas no aparelho)
  useEffect(() => {
    AsyncStorage.getItem('dzx_saved_colors')
      .then(value => {
        if (!value) return;
        try {
          const list = JSON.parse(value);
          if (Array.isArray(list)) setSavedColors(list.filter(c => /^#[0-9A-Fa-f]{6}$/.test(c)));
        } catch (error) {}
      })
      .catch(() => {});
  }, []);
  const [editShapeOpen, setEditShapeOpen] = useState(false);
  const [shapeSheet, setShapeSheet] = useState(null); // 'fill' | 'opacity' | 'transform' | null
  const [shapeTool, setShapeTool] = useState('edit');
  const [shapeDragging, setShapeDragging] = useState(false);
  const [sidesOpen, setSidesOpen] = useState(false);
  const [overlayW, setOverlayW] = useState(300);
  const [previewZoom, setPreviewZoom] = useState(1);
  const [previewBox, setPreviewBox] = useState({ w: 300, h: 245 });
  const [previewMaxW, setPreviewMaxW] = useState(360);
  useEffect(() => {
    AsyncStorage.getItem('dzx_preview_zoom')
      .then(v => v && setPreviewZoom(Number(v) || 1))
      .catch(() => {});
  }, []);

  const [blur, setBlur] = useState(0);
  const [brightness, setBrightness] = useState(100);
  const [noise, setNoise] = useState(0);
  const [distortion, setDistortion] = useState(0);
  
  const layerTypes = [
    { id: 'video', name: 'Vídeo', icon: 'videocam-outline' },
    { id: 'image', name: 'Imagem', icon: 'image-outline' },
    { id: 'text', name: 'Texto', icon: 'text-outline' },
    { id: 'audio', name: 'Áudio', icon: 'musical-notes-outline' },
    { id: 'shape', name: 'Forma', icon: 'shapes-outline' },
  ];
  const timelineReorder = useRef(null);
const timelineResize = useRef(null);

const currentTimeRef = useRef(0);
currentTimeRef.current = currentTime;
const durationRef = useRef(600);
durationRef.current = duration;
const scrubStartTime = useRef(0);
const [isScrubbing, setIsScrubbing] = useState(false);
const lastSeekRef = useRef(0);
const seekTimerRef = useRef(null);
// ---- Zoom da timeline (pinça ou botões) e arraste de keyframes ----
const [tlZoom, setTlZoom] = useState(1);
const ppsRef = useRef(PIXELS_PER_SECOND);
ppsRef.current = PIXELS_PER_SECOND * tlZoom;
const pinchRef = useRef({ d: 0, z: 1 });
const applyTlZoom = z => {
  const nz = Math.max(0.1, Math.min(4, z));
  ppsRef.current = PIXELS_PER_SECOND * nz;
  setTlZoom(nz);
};
const kfDragRef = useRef(null);
const kfPressTimer = useRef(null);
const [kfDrag, setKfDrag] = useState(null);
// ---- Rolagem vertical das trilhas ----
const TRACK_ROW_H = 42;
const RULER_H = 34;
const [trackScrollY, setTrackScrollY] = useState(0);
const [timelineViewportHeight, setTimelineViewportHeight] = useState(0);
const trackMaxScroll = Math.max(
  0,
  layers.length * TRACK_ROW_H - Math.max(0, timelineViewportHeight - RULER_H)
);
const trackMaxScrollRef = useRef(0);
trackMaxScrollRef.current = trackMaxScroll;
const trackScrollRef = useRef(0);
const trackScrollYClamped = Math.min(trackScrollY, trackMaxScroll);
trackScrollRef.current = trackScrollYClamped;
const trackScrollStart = useRef(0);
const panModeRef = useRef('h');
const reorderPressTimer = useRef(null);
const viewportWidthRef = useRef(0);
viewportWidthRef.current = timelineViewportWidth;
const dragLayerToRef = useRef(null);
const edgeScrollTimer = useRef(null);

const timelinePan = useRef(
  PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_, gesture) => {
      if (kfDragRef.current && kfDragRef.current.armed) return false;
      if (gesture.numberActiveTouches >= 2 && !(timelineDrag.current && timelineDrag.current.armed)) {
        panModeRef.current = 'pinch';
        return true;
      }
      // Se um clip está sendo arrastado/redimensionado, não rola a timeline
      if (
        (timelineDrag.current && timelineDrag.current.armed) ||
                (timelineReorder.current && timelineReorder.current.armed) ||
        timelineResize.current
      ) {
        return false;
      }

      if (
        Math.abs(gesture.dx) > 6 &&
        Math.abs(gesture.dx) > Math.abs(gesture.dy)
      ) {
        panModeRef.current = 'h';
        return true;
      }

      if (
        trackMaxScrollRef.current > 0 &&
        Math.abs(gesture.dy) > 6 &&
        Math.abs(gesture.dy) > Math.abs(gesture.dx)
      ) {
        panModeRef.current = 'v';
        return true;
      }

      return false;
    },
    onPanResponderGrant: () => {
      pinchRef.current = { d: 0, z: ppsRef.current / PIXELS_PER_SECOND };
      scrubStartTime.current = currentTimeRef.current;
      trackScrollStart.current = trackScrollRef.current;
      if (panModeRef.current === 'h') {
          setIsPlaying(false);
          setIsScrubbing(true);
        }
    },
    onPanResponderMove: (evt, gesture) => {
      const touches = evt.nativeEvent && evt.nativeEvent.touches;
      if (touches && touches.length >= 2) {
        const d = Math.hypot(touches[0].pageX - touches[1].pageX, touches[0].pageY - touches[1].pageY);
        if (panModeRef.current !== 'pinch' || !pinchRef.current.d) {
          panModeRef.current = 'pinch';
          pinchRef.current = { d, z: ppsRef.current / PIXELS_PER_SECOND };
          return;
        }
        applyTlZoom(pinchRef.current.z * (d / pinchRef.current.d));
        return;
      }
      if (panModeRef.current === 'pinch') return;
      if (panModeRef.current === 'v') {
        setTrackScrollY(
          Math.max(
            0,
            Math.min(
              trackMaxScrollRef.current,
              trackScrollStart.current - gesture.dy
            )
          )
        );
        return;
      }

      const nextTime =
        scrubStartTime.current - gesture.dx / ppsRef.current;

      setCurrentTime(
        Math.max(
          0,
          Math.min(
            Number.isFinite(durationRef.current) ? durationRef.current : 600,
            nextTime
          )
        )
      );
    },
    onPanResponderRelease: () => setIsScrubbing(false),
    onPanResponderTerminate: () => setIsScrubbing(false),
    onPanResponderTerminationRequest: () => true,
  })
).current;
const newProject = () => {
    setScreen('setup');
  };
  const createProject = () => {
    const project = {
      id: String(Date.now()),
      name: projectName.trim() || 'Meu Projeto',
      ratio,
resolution,
fps,
customWidth,
customHeight,
backgroundColor,
mediaLibrary: [],
      audioLibrary: [],
      layers: [],
    };
    setCurrentProjectId(project.id);
    setMediaLibrary([]);
    setAudioLibrary([]);
    setProjects(previous => [project, ...previous]);
    setCurrentTime(0);
    playheadDrag.current = null;
    setDuration(600);
    setLayers([]);
    setPastLayers([]);
    setFutureLayers([]);
    setMedia(null);
    setSelectedLayerId(null);
    setScreen('editor');
  };

  // Camada de vídeo/imagem que está sob o playhead agora (null = fora de qualquer clip)
  const activeMediaLayer =
    layers.find(
      layer =>
        (layer.type === 'video' || layer.type === 'image') &&
        layer.uri &&
        layer.visible !== false &&
        currentTime >= (layer.start || 0) &&
        currentTime < (layer.start || 0) + (layer.duration || 0)
    ) || null;

  const activeVideoLayer =
    activeMediaLayer && activeMediaLayer.type === 'video'
      ? activeMediaLayer
      : null;

  // Mantém a última fonte de vídeo para o player não ser recriado ao sair do clip
  if (activeVideoLayer) {
    lastVideoUriRef.current = activeVideoLayer.uri;
  } else if (
    lastVideoUriRef.current &&
    !layers.some(
      layer => layer.type === 'video' && layer.uri === lastVideoUriRef.current
    )
  ) {
    lastVideoUriRef.current = null;
  }

  // Cada vídeo da prévia tem o seu próprio player (ver VideoLayerView)
  const player = null;

  // Descobre a duração real e a miniatura de cada vídeo da timeline
  const probingRef = useRef({});
  useEffect(() => {
    layers.forEach(layer => {
      if (layer.type !== 'video' || !layer.uri) return;
      if (layer.probed && videoThumbnails[layer.uri]) return;
      if (probingRef.current[layer.uri]) return;
      probingRef.current[layer.uri] = true;
      probeVideo(layer.uri).then(({ duration: real, thumb }) => {
        if (thumb) setVideoThumbnails(previous => ({ ...previous, [layer.uri]: thumb }));
        setLayers(previous =>
          previous.map(item => {
            if (item.type !== 'video' || item.uri !== layer.uri || item.probed) return item;
            const useReal = real && Math.abs((item.duration || 0) - 5) < 0.001;
            return { ...item, probed: true, duration: useReal ? real : item.duration };
          })
        );
        if (real) setDuration(previous => Math.max(previous, real));
      });
    });
  }, [layers, videoThumbnails]);

  // Régua memorizada: não recria 600+ Views a cada evento de scroll
    const rulerTicks = useMemo(() => {
    const w = PIXELS_PER_SECOND * tlZoom;
    const labelEvery = tlZoom > 1.5 ? Math.max(1, Math.ceil(44 / w)) : 0;
    return Array.from(
      { length: Math.max(600, Math.ceil(Number.isFinite(duration) ? duration : 600)) + 1 },
      (_, index) => (
        <View
          key={index}
          style={{ width: w, height: 34, alignItems: 'flex-start', justifyContent: 'flex-end' }}
        >
          {labelEvery > 0 && index % labelEvery === 0 ? (
            <Text numberOfLines={1} style={[s.rulerLabel, { position: 'absolute', left: 2, top: 2, width: 44 }]}>
              {index + 's'}
            </Text>
          ) : null}
          <View style={[s.rulerTick, index % 30 === 0 && s.rulerMajorTick]} />
        </View>
      )
    );
  }, [duration, tlZoom]);
  
  useEffect(() => {
  const audioLayers = layers.filter(
    layer => layer.type === 'audio' && layer.uri
  );

  audioLayers.forEach(layer => {
    if (!audioPlayersRef.current[layer.id]) {
      try {
        const audioPlayer = createAudioPlayer({
          uri: layer.uri,
        });

        audioPlayer.loop = false;

audioPlayersRef.current[layer.id] = audioPlayer;

const subscription = audioPlayer.addListener(
  'playbackStatusUpdate',
  status => {
    if (
      status.isLoaded &&
      Number.isFinite(status.duration) &&
      status.duration > 0
    ) {
      updateLayers(previous =>
        previous.map(item =>
          item.id === layer.id
            ? {
                ...item,
                duration: status.duration,
              }
            : item
        )
      );

      setDuration(previous =>
        Math.max(
          previous,
          (layer.start || 0) + status.duration
        )
      );

      subscription.remove();
    }
  }
);
      } catch (error) {
        console.log('Erro ao criar player de áudio:', error);
      }
    }
      });

  Object.keys(audioPlayersRef.current).forEach(id => {
    const stillExists = audioLayers.some(
      layer => layer.id === id
    );

    if (!stillExists) {
      audioPlayersRef.current[id].pause();
      audioPlayersRef.current[id].remove();
      delete audioPlayersRef.current[id];
    }
  });
}, [layers]);
  
  useEffect(() => {
  const loadProjects = async () => {
    try {
      const savedProjects = await AsyncStorage.getItem(
        '@dzx_motion_projects'
      );

      if (savedProjects) {
        const parsedProjects = JSON.parse(savedProjects);

        if (Array.isArray(parsedProjects)) {
          const restoredProjects = await Promise.all(
            parsedProjects.map(rehydrateProject)
          );
          setProjects(restoredProjects);
        }
      }
    } catch (error) {
      console.log('Erro ao carregar projetos:', error);
    } finally {
      setProjectsLoaded(true);
    }
      };

  loadProjects();
}, []);

useEffect(() => {
  if (!projectsLoaded) return;

  const saveProjects = async () => {
    try {
          await AsyncStorage.setItem(
        '@dzx_motion_projects',
        JSON.stringify(projects)
      );
          } catch (error) {
      console.log('Erro ao salvar projetos:', error);
    }
  };

  saveProjects();
}, [projects, projectsLoaded]);
  
  useEffect(() => {
  if (!player) return;

  const updateVideoDuration = () => {
    const videoDuration = player.duration;

    if (
      Number.isFinite(videoDuration) &&
      videoDuration > 0
    ) {
      setDuration(previous => Math.max(previous, videoDuration));
      const activeUri = lastVideoUriRef.current;
      if (activeUri) {
        setLayers(previous =>
          previous.map(item =>
            item.type === 'video' && item.uri === activeUri && !item.probed
              ? {
                  ...item,
                  probed: true,
                  duration: Math.abs((item.duration || 0) - 5) < 0.001 ? videoDuration : item.duration,
                }
              : item
          )
        );
      }
    }
  };

  updateVideoDuration();

  const subscription = player.addListener(
    'statusChange',
    ({ status }) => {
      if (status === 'readyToPlay') {
        updateVideoDuration();
      }
    }
  );
  
  return () => subscription.remove();
}, [player, media]);
  
useEffect(() => {
  return () => {
    clearInterval(edgeScrollTimer.current);
    clearTimeout(clipPressTimer.current);
  };
}, []);

useEffect(() => {
  if (!Number.isFinite(duration)) setDuration(600);
}, [duration]);

useEffect(() => {
  if (!Number.isFinite(currentTime)) setCurrentTime(0);
}, [currentTime]);

// Modo de arraste: faz o player mostrar os quadros enquanto a timeline se move
useEffect(() => {
  if (!player) return;
  try {
    player.seekTolerance = isScrubbing
      ? { toleranceBefore: 0.1, toleranceAfter: 0.1 }
      : { toleranceBefore: 0, toleranceAfter: 0 };
    player.scrubbingModeOptions = { scrubbingModeEnabled: isScrubbing };
  } catch (error) {
    console.log('Modo de arraste indisponível:', error);
  }
}, [isScrubbing, player]);

useEffect(() => {
  clearTimeout(seekTimerRef.current);
  if (!player) return;
  if (!activeVideoLayer) {
    player.pause();
    return;
  }

  const target = Math.max(
    0,
    currentTime - (activeVideoLayer.start || 0)
  );

  try {
    if (isPlaying) {
      if (Math.abs(player.currentTime - target) > 0.4) {
              player.currentTime = target;
      }
      if (!player.playing) player.play();
    } else {
      player.pause();
      // Limita os pulos: um seek novo a cada movimento cancela o anterior
      // antes de o quadro aparecer
      const seek = () => {
        lastSeekRef.current = Date.now();
        try {
          player.currentTime = target;
        } catch (e) {}
      };
      const wait = 80 - (Date.now() - lastSeekRef.current);
      if (wait <= 0) seek();
      else seekTimerRef.current = setTimeout(seek, wait);
    }
  } catch (error) {
    console.log('Erro ao sincronizar vídeo:', error);
  }
}, [isPlaying, currentTime, activeVideoLayer?.id, isScrubbing, player]);


useEffect(() => {
  const audioLayers = layers.filter(
    layer => layer.type === 'audio' && layer.uri
  );

  audioLayers.forEach(layer => {
    const audioPlayer = audioPlayersRef.current[layer.id];

    if (!audioPlayer) return;

    const layerStart = layer.start || 0;
    const layerDuration = layer.duration || 5;
    const localTime = currentTime - layerStart;
    const audioTime = localTime + (layer.trimIn || 0);

    const isInsideLayer =
      localTime >= 0 && localTime < layerDuration;

    if (isPlaying && isInsideLayer) {
      if (
        !audioPlayer.playing &&
        !audioStartingRef.current[layer.id]
      ) {
        audioStartingRef.current[layer.id] = true;

        audioPlayer.seekTo(audioTime)
          .then(() => {
            audioPlayer.play();
            audioStartingRef.current[layer.id] = false;
          })
          .catch(error => {
            audioStartingRef.current[layer.id] = false;
            console.log('Erro ao sincronizar áudio:', error);
          });
      }
    } else {
      audioPlayer.pause();
      audioStartingRef.current[layer.id] = false;
    }
  });
}, [isPlaying, currentTime, layers]);

useEffect(() => {
    if (!isPlaying) return;

      const contentEnd = layers.reduce(
          (maximum, layer) =>
                Math.max(maximum, (layer.start || 0) + (layer.duration || 0)),
                    0
                      );
                        const endTime = contentEnd > 0 ? Math.min(contentEnd, duration) : duration;

                          let rafId;
                            let last = null;

                              const tick = now => {
                                  if (last === null) last = now;
        if (prefs.limit30 && now > last && now - last < 32) { rafId = requestAnimationFrame(tick); return; }
                                      const delta = (now - last) / 1000;
                                          last = now;

                                              setCurrentTime(previous => {
                                                    const nextTime = previous + delta;
                                                          if (nextTime >= endTime) {
                                                                  setIsPlaying(false);
                                                                          return endTime;
                                                                                }
                                                                                      return nextTime;
                                                                                          });

                                                                                              rafId = requestAnimationFrame(tick);
                                                                                                };

                                                                                                  rafId = requestAnimationFrame(tick);
                                                                                                    return () => cancelAnimationFrame(rafId);
                                                                                                    }, [isPlaying, layers, duration, prefs.limit30]);






  const selectedLayer =
    layers.find(layer => layer.id === selectedLayerId) || null;

  // Camadas que abrem o painel de baixo (forma, foto, vídeo, grupo, nulo)
  const hasToolPanel = !!selectedLayer && ['shape', 'image', 'video', 'group', 'null', 'nulo', 'bone'].includes(selectedLayer.type);
  const isShapeLayer = !!selectedLayer && selectedLayer.type === 'shape';
  const [pupSel, setPupSel] = useState(null);
  const [boneMode, setBoneMode] = useState(null);
  const [boneSel, setBoneSel] = useState(null);
  const [boneView, setBoneView] = useState('bones');
  const [boneRoot, setBoneRoot] = useState(null);
  const [boneAttachOpen, setBoneAttachOpen] = useState(false);
  const [boneLook, setBoneLook] = useState(BONE_LOOK_DEFAULT);
  const [boneColors, setBoneColors] = useState([]);
  const [eyedrop, setEyedrop] = useState(false);
  const [fxEyedrop, setFxEyedrop] = useState(null);
  const [eyedropMsg, setEyedropMsg] = useState('');
  useEffect(() => {
    if (!eyedropMsg) return undefined;
    const t = setTimeout(() => setEyedropMsg(''), 2000);
    return () => clearTimeout(t);
  }, [eyedropMsg]);
  const bonesList = layers.filter(l => l.type === 'bone');
  BONE_CTX.byId = {};
  bonesList.forEach(b => { BONE_CTX.byId[b.id] = b; });
  const bonesOpen = hasToolPanel && shapeSheet === 'bones' && !!selectedLayer;
  const puppetEditing = hasToolPanel && shapeSheet === 'puppet' && !!selectedLayer && (selectedLayer.type === 'image' || selectedLayer.type === 'video') && !!selectedLayer.uri;

  // Ao trocar de camada, volta para o painel principal da forma
  useEffect(() => {
    setShapeSheet(null);
  }, [selectedLayerId]);
    
      // ----- Keyframes da forma selecionada -----
  // Tempo atual relativo ao início da camada (limitado à duração dela)
  const shapeT = layer =>
      Math.max(0, Math.min(layer.duration || 0, currentTime - (layer.start || 0)));
    
    
  // Valor (animado ou fixo) da propriedade no instante atual
  const shapeVal = (layer, prop, fallback) =>
    getShapeValue(layer, prop, shapeT(layer), fallback);

  // Estado do losango: 'none' | 'has' | 'on'
  const kfStateOf = (layer, prop) =>
    !hasKf(layer, prop)
      ? 'none'
      : kfIndexAt(layer, prop, shapeT(layer)) >= 0
        ? 'on'
        : 'has';

    // Identifica as formas que devem aparecer no instante atual.
  const visibleShapeLayers = layers.filter(
    layer =>
      layer.type === 'shape' &&
      layer.visible !== false &&
      currentTime >= layer.start &&
      currentTime < layer.start + layer.duration
  );

  // Identifica os textos que devem aparecer no instante atual.
  const visibleTextLayers = layers.filter(
    layer =>
      layer.type === 'text' &&
      layer.visible !== false &&
      currentTime >= layer.start &&
      currentTime < layer.start + layer.duration
  );
  
  
const updateLayers = updater => {
  const nextLayers =
    typeof updater === 'function'
      ? updater(layers)
      : updater;

  setPastLayers(previous => [
    ...previous.slice(-19),
    layers,
  ]);
  setFutureLayers([]);
  setLayers(nextLayers);

  setProjects(previous =>
    previous.map(project =>
      project.id === currentProjectId
        ? { ...project, layers: nextLayers, updatedAt: Date.now() }
        : project
    )
  );
};

const undo = () => {
  if (pastLayers.length === 0) return;

  const previous = pastLayers[pastLayers.length - 1];

  setFutureLayers(current => [layers, ...current]);
  setPastLayers(current => current.slice(0, -1));
  setLayers(previous);
  setProjects(current =>
      current.map(project =>
      project.id === currentProjectId
        ? { ...project, layers: previous }
        : project
    )
  );
};

const redo = () => {
  if (futureLayers.length === 0) return;

  const next = futureLayers[0];

  setPastLayers(current => [...current, layers]);
  setFutureLayers(current => current.slice(1));
  setLayers(next);
  setProjects(current =>
    current.map(project =>
      project.id === currentProjectId
        ? { ...project, layers: next }
        : project
    )
  );
};

const addLayer = (type, name, extra = {}) => {
    const newLayer = {
      id: String(Date.now()) + Math.random().toString(36).slice(2, 7),
      type,
            name,
      start: currentTime,
      duration: 5,
      x: 0,
      y: 0,
      scale: 100,
      rotation: 0,
      opacity: 100,
      locked: false,
      visible: true,
      ...extra,
    };

    updateLayers(previous => [newLayer, ...previous]);
    setSelectedLayerId(newLayer.id);

    setDuration(previous =>
      Math.max(previous, currentTime + newLayer.duration)
    );
  };

  const selectLayer = id => {
  if (selectedLayerIds.includes(id)) {
    setSelectedLayerIds([]);
    setSelectedLayerId(null);
  } else {
    setSelectedLayerId(id);
    setSelectedLayerIds([id]);
  }
};
  const cutSelectedLayer = mode => {
    const layer = selectedLayer;
    if (!layer) return;
    if (layer.locked) {
      Alert.alert('Camada trancada', 'Destranque a camada para cortar.');
      return;
    }
    if (layer.type === 'bone') {
      Alert.alert('Cortar', 'Ossos não podem ser cortados.');
      return;
    }
    const cut = currentTime - (layer.start || 0);
    if (cut < 0.05 || cut > (layer.duration || 0) - 0.05) {
      Alert.alert('Cortar', 'Coloque a agulha dentro da camada selecionada.');
      return;
    }

    const left = { ...layer, duration: cut };
    const right = {
      ...layer,
      id: mode === 'split' ? String(Date.now()) + Math.random().toString(36).slice(2, 7) : layer.id,
      start: currentTime,
      duration: layer.duration - cut,
    };
    if (layer.type === 'video' || layer.type === 'audio') right.trimIn = (layer.trimIn || 0) + cut;
    if (layer.keyframes) right.keyframes = shiftTimes(layer.keyframes, cut);
    if (layer.puppet) right.puppet = shiftTimes(layer.puppet, cut);
    // o gerador de animação recriaria os keyframes com a duração antiga
    delete left.anim;
    delete right.anim;

    const parts = mode === 'before' ? [right] : mode === 'after' ? [left] : [right, left];
    updateLayers(layers.flatMap(l => (l.id === layer.id ? parts : [l])));
    setSelectedLayerId(parts[0].id);
    setSelectedLayerIds([parts[0].id]);
  };

  const removeSelectedLayer = () => {
  if (!selectedLayer) return;
  if (selectedLayer.locked) {
    Alert.alert('Camada trancada', 'Destranque a camada para apagar.');
    return;
  }
  if (selectedLayer.type === 'bone') {
    deleteBone(selectedLayer.id);
    setSelectedLayerId(null);
    setSelectedLayerIds([]);
    setShapeSheet(null);
    return;
  }

  const remainingLayers = layers.filter(
    layer => layer.id !== selectedLayerId
  );

  updateLayers(remainingLayers);

  const newDuration = remainingLayers.reduce(
    (maximum, layer) =>
          Math.max(maximum, layer.start + layer.duration),
    0
  );

  setDuration(Math.max(600, newDuration));

  if (selectedLayer.type === 'video') {
    setMedia(null);
    setIsPlaying(false);
  }

  if (currentTime > newDuration) {
    setCurrentTime(newDuration);
  }

  setSelectedLayerId(null);
  setSelectedLayerIds([]);
  setShapeSheet(null);
};

const duplicateLayer = () => {
    if (!selectedLayer) return;
    const copy = {
      ...selectedLayer,
      id: String(Date.now()) + Math.random().toString(36).slice(2, 7),
      name: selectedLayer.name + ' (cópia)',
      start: selectedLayer.start + 1,
    };

    updateLayers(previous => [copy, ...previous]);
    setSelectedLayerId(copy.id);

    setDuration(previous =>
      Math.max(previous, copy.start + copy.duration)
    );
  };

  const adjustLayerValue = (property, amount) => {
    if (!selectedLayer) return;

    updateLayers(previous =>
  previous.map(layer => {

        const minimum = property === 'duration' ? 0.5 : 0;

        return {
          ...layer,
          [property]: Math.max(
            minimum,
            layer[property] + amount
          ),
        };
      })
    );

    if (property === 'start' || property === 'duration') {
      setDuration(previous =>
        Math.max(
          previous,
          selectedLayer.start +
            (property === 'start'
              ? amount
              : selectedLayer.duration + amount)
        )
      );
    }
  };

  const moveLayer = direction => {
    const index = layers.findIndex(
      layer => layer.id === selectedLayerId
    );

    const target = index + direction;

    if (index < 0 || target < 0 || target >= layers.length) return;

    const updated = [...layers];

    [updated[index], updated[target]] = [
      updated[target],
      updated[index],
    ];

    updateLayers(updated);
  };
  
    const srcDurRef = useRef({});
    const sourceDurationOf = layer => {
      if (layer.type !== 'video' && layer.type !== 'audio') return Infinity;
      const item = mediaLibrary.find(m => m.uri === layer.uri || (m.mediaKey && m.mediaKey === layer.mediaKey));
      return layer.sourceDuration || (item && item.duration) || srcDurRef.current[layer.uri] || Infinity;
    };
    // projetos antigos sem a duração salva: descobre ao tocar na setinha
    const loadSourceDuration = layer => {
      if (layer.type !== 'video' || !layer.uri || sourceDurationOf(layer) !== Infinity) return;
      probeVideo(layer.uri).then(r => { if (r.duration) srcDurRef.current[layer.uri] = r.duration; });
    };

    // Setinha da esquerda: move o começo (volta ou avança o que foi cortado)
    const trimLayerStart = (orig, deltaTime) => {
      if (!Number.isFinite(deltaTime)) return;
      const timed = orig.type === 'video' || orig.type === 'audio';
      const lowest = Math.max(-(orig.start || 0), timed ? -(orig.trimIn || 0) : -Infinity);
      const d = Math.min(orig.duration - 0.1, Math.max(lowest, deltaTime));
      const next = { ...orig, start: (orig.start || 0) + d, duration: orig.duration - d };
      if (timed) next.trimIn = (orig.trimIn || 0) + d;
      if (orig.keyframes) next.keyframes = shiftTimes(orig.keyframes, d);
      if (orig.puppet) next.puppet = shiftTimes(orig.puppet, d);
      delete next.anim;
      updateLayers(previous => previous.map(l => (l.id === orig.id ? next : l)));
    };

    const resizeLayerTo = (layerId, newDuration) => {
    if (!Number.isFinite(newDuration)) return;

    const current = layers.find(layer => layer.id === layerId);
    const maxDuration = current ? sourceDurationOf(current) - (current.trimIn || 0) : Infinity;
    const safeDuration = Math.min(maxDuration, Math.max(0.1, newDuration));

    updateLayers(previous =>
      previous.map(layer =>
        layer.id === layerId
          ? {
              ...layer,
              duration: safeDuration,
            }
          : layer
      )
    );

    const targetLayer = layers.find(
      layer => layer.id === layerId
          );

    if (targetLayer) {
      setDuration(previous =>
        Math.max(
          previous,
          targetLayer.start + safeDuration
        )
      );
          }
  };
  
  const reorderLayer = (layerId, targetIndex) => {
  updateLayers(previous => {
      const updated = [...previous];

    const currentIndex = updated.findIndex(
      layer => layer.id === layerId
    );

    if (
          currentIndex < 0 ||
      targetIndex < 0 ||
      targetIndex >= updated.length ||
      currentIndex === targetIndex
    ) {
      return previous;
    }

    const [movedLayer] = updated.splice(currentIndex, 1);
    updated.splice(targetIndex, 0, movedLayer);

    return updated;
  });
};
  
    const dragLayerTo = (layerId, newStart) => {
  if (!Number.isFinite(newStart)) return;

  const targetLayer = layers.find(
    layer => layer.id === layerId
  );

  if (targetLayer) {
    const layerEnd =
      Math.max(0, newStart) + (targetLayer.duration || 0);

    if (layerEnd > duration) {
      setDuration(layerEnd);
    }
  }

  updateLayers(previous =>
    previous.map(layer =>
      layer.id === layerId
        ? {
            ...layer,
            start: Math.max(0, newStart),
          }
        : layer
    )
  );
};

dragLayerToRef.current = dragLayerTo;

    const importLayerMedia = async type => {
  try {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: type === 'video' ? ['videos'] : ['images'],
      allowsEditing: false,
      quality: 1,
    });

    if (result.canceled || !result.assets?.length) return;

    const picked = result.assets[0];
    const stored = await persistMedia(
      picked.uri,
      picked.fileName,
      picked.type === 'video' ? 'video' : 'image'
    );
    const asset = { ...picked, uri: stored.uri, mediaKey: stored.mediaKey };

const mediaType = asset.type === 'video' ? 'video' : 'image';

const mediaDuration =
  mediaType === 'video' ? (await probeVideo(asset.uri)).duration || 5 : 5;

const newMedia = {
  id: String(Date.now()),
  uri: asset.uri,
  mediaKey: asset.mediaKey,
  type: mediaType,
  name: asset.fileName || (mediaType === 'video' ? 'Vídeo' : 'Imagem'),
  duration: mediaDuration,
};


const updatedLibrary = [...mediaLibrary, newMedia];
setMediaLibrary(updatedLibrary);
if (mediaType === 'video') {
  let thumbnailPlayer;

  try {
    thumbnailPlayer = createVideoPlayer({
      uri: asset.uri,
    });

    if (
          typeof thumbnailPlayer.generateThumbnailsAsync === 'function'
    ) {
      const thumbnails =
        await thumbnailPlayer.generateThumbnailsAsync(
          [1],
          { maxWidth: 320 }
        );
              if (thumbnails?.[0]) {
        setVideoThumbnails(previous => ({
          ...previous,
          [newMedia.id]: thumbnails[0],
        }));
      }
          }
  } catch (error) {
    console.log('Erro ao gerar miniatura:', error);
  } finally {
    thumbnailPlayer?.release();
  }
}

setProjects(previous =>
  previous.map(project =>
    project.id === currentProjectId
      ? { ...project, mediaLibrary: updatedLibrary }
      : project
  )
);

    

    setMedia({
      uri: asset.uri,
      type: mediaType,
      name: asset.fileName || (mediaType === 'video' ? 'Vídeo' : 'Imagem'),
    });

    addLayer(
      mediaType,
      asset.fileName || (mediaType === 'video' ? 'Vídeo' : 'Imagem'),
      {
        uri: asset.uri,
        mediaKey: asset.mediaKey,
        mediaType,
        duration: mediaDuration,
      }
    );
  } catch (error) {
    Alert.alert('Erro', 'Não foi possível importar a mídia.');
  }
};

const importAudio = async () => {
  try {
      const result = await DocumentPicker.getDocumentAsync({
      type: 'audio/*',
      copyToCacheDirectory: true,
      multiple: false,
    });

    if (result.canceled || !result.assets?.length) return;

    const picked = result.assets[0];
    const stored = await persistMedia(picked.uri, picked.name, 'audio');
    const asset = { ...picked, uri: stored.uri, mediaKey: stored.mediaKey };
    const audioDuration = asset.duration
  ? asset.duration / 1000
  : 5;

    const newAudio = {
      id: String(Date.now()),
      uri: asset.uri,
      mediaKey: asset.mediaKey,
      name: asset.name || 'Áudio',
      type: 'audio',
      duration: audioDuration,
    };

    const updatedAudioLibrary = [
      ...audioLibrary,
      newAudio,
    ];

    setAudioLibrary(updatedAudioLibrary);

    addLayer(
      'audio',
      newAudio.name,
      {
        uri: newAudio.uri,
        mediaKey: newAudio.mediaKey,
        mediaType: 'audio',
        duration: audioDuration,
      }
    );

    setProjects(previous =>
      previous.map(project =>
        project.id === currentProjectId
          ? {
              ...project,
              audioLibrary: updatedAudioLibrary,
            }
          : project
      )
    );
  } catch (error) {
    Alert.alert('Erro', 'Não foi possível importar o áudio.');
  }
};

  const createTextLayer = () => {
    if (!newLayerText.trim()) {
      Alert.alert('Atenção', 'Digite um texto primeiro.');
      return;
    }
    addLayer('text', newLayerText.trim(), {
      text: newLayerText.trim(),
      color: C.white,
      fontSize: 28,
    });

    setNewLayerText('');
    setShowTextInput(false);
  };

  const addShapeLayer = () => {
    addLayer('shape', (SHAPE_OPTIONS.find(o => o.id === selectedShape) || {}).label || selectedShape, {
      shape: selectedShape,
      color: shapeColor,
      ...(SHAPE_DEFAULTS[selectedShape] || SHAPE_FALLBACK),
    });
  };

  // Fecha o painel e tira a seleção da forma
  const closeShapePanel = () => {
    setShapeSheet(null);
    setEditShapeOpen(false);
    setSidesOpen(false);
    setSelectedLayerId(null);
    setSelectedLayerIds([]);
  };

  // Botões do painel "Forma selecionada"
  const [fxBrowser, setFxBrowser] = useState(false);
  const [fxClipboard, setFxClipboard] = useState([]);
  const setLayerEffects = effects => {
    beginShapeEdit();
    commitShapeLayers(layers.map(l => (l.id === selectedLayerId ? fxSyncKfs(l, effects) : l)));
  };
  const pickEffect = (name, temp) => {
    setFxBrowser(false);
    if (!selectedLayer) return;
    if ([G3_NAME, G4_NAME, LN_NAME].includes(name) && selectedLayer.type !== 'image' && selectedLayer.type !== 'video') {
      Alert.alert(name, 'Por enquanto este efeito funciona só em fotos e vídeos.');
      return;
    }
    if ((name === CA_NAME || name === AD_NAME) && selectedLayer.type !== 'image' && selectedLayer.type !== 'video') {
      Alert.alert(name, 'Por enquanto este efeito funciona só em fotos e vídeos.');
      return;
    }
    if ((name === AL_NAME || name === CG_NAME || name === LUT_NAME || name === AR_NAME || name === CZ_NAME || name === DV_NAME || name === BB_NAME || name === B5_NAME || name === B2_NAME || name === B3_NAME || name === B4_NAME || name === VB_NAME || name === BCC_NAME || name === BC_NAME || name === BN_NAME) && selectedLayer.type !== 'image' && selectedLayer.type !== 'video') {
      Alert.alert(name, 'Por enquanto este efeito funciona só em fotos e vídeos.');
      return;
    }
    setLayerEffects([...(selectedLayer.effects || []), { ...(name === AL_NAME ? { cfg: temp || alCfgCache, params: {} } : null), ...(name === LUT_NAME ? { cfg: temp || lutCfgCache, params: {} } : null), ...(name === AR_NAME ? { cfg: { ...(temp || arCfgCache), custom: (temp || arCfgCache).custom || AR_CONTROLS }, params: {} } : null), ...(name === BB_NAME ? { cfg: { ...(temp || bbCfgCache), custom: (temp || bbCfgCache).custom || bbList() }, params: {} } : null), ...(name === B5_NAME ? { cfg: { ...(temp || b5CfgCache), custom: (temp || b5CfgCache).custom || b5List() }, params: {} } : null), ...(name === B2_NAME ? { cfg: { ...(temp || b2CfgCache), custom: (temp || b2CfgCache).custom || b2List() }, params: {} } : null), ...(name === B3_NAME ? { cfg: { ...(temp || b3CfgCache), custom: (temp || b3CfgCache).custom || b3List() }, params: { ...b3Pick } } : null), ...(name === B4_NAME ? { cfg: { ...(temp || b4CfgCache), custom: (temp || b4CfgCache).custom || b4List() }, params: {} } : null), ...(name === VB_NAME ? { cfg: { ...(temp || vbCfgCache), custom: (temp || vbCfgCache).custom || vbList() }, params: {} } : null), ...(name === BCC_NAME ? { cfg: { ...(temp || bccCfgCache), custom: (temp || bccCfgCache).custom || bccList() }, params: {} } : null), ...(name === BC_NAME ? { cfg: { ...(temp || bcCfgCache), custom: (temp || bcCfgCache).custom || BC_CONTROLS }, params: {} } : null), ...(name === BN_NAME ? { cfg: { ...(temp || bnCfgCache), custom: (temp || bnCfgCache).custom || BN_CONTROLS }, params: {} } : null), ...(name === DV_NAME ? { cfg: { ...(temp || dvCfgCache), custom: (temp || dvCfgCache).custom || DV_CONTROLS }, params: {} } : null), ...(name === CZ_NAME ? { cfg: { ...(temp || czCfgCache), custom: (temp || czCfgCache).custom || CZ_CONTROLS }, params: {} } : null), ...(name === G3_NAME ? { cfg: { ...(temp || g3CfgCache), custom: (temp || g3CfgCache).custom || G3_CONTROLS }, params: {} } : null), ...(name === CG_NAME ? { cfg: { ...(temp || cgCfgCache), custom: (temp || cgCfgCache).custom || CG_CONTROLS }, params: {} } : null), id: String(Date.now()), name, hidden: false, ...(name === AD_NAME ? { cfg: temp || adCfgCache, params: adDefs(temp || adCfgCache) } : null) }]);
  };
  const openShapeTool = (id, label) => {
    if (!isShapeLayer && (id === 'fill' || id === 'border' || id === 'edit')) {
      Alert.alert(label, 'Esta ferramenta é só para formas.');
      return;
    }
    setShapeTool(id);
    if (id === 'effects') {
      setShapeSheet('effects');
    } else if (id === 'edit') {
          setEditShapeOpen(true);
    } else if (id === 'fill' || id === 'border' || id === 'opacity' || id === 'transform' || id === 'animate') {
      setShapeSheet(id);
    } else {
      Alert.alert(label, 'Esta ferramenta será implementada na próxima etapa.');
          }
  };

  // Troca a mídia (foto ou vídeo) da camada selecionada mantendo as animações
  const replaceLayerMedia = async () => {
    if (!selectedLayer) return;
    const type = selectedLayer.type === 'video' ? 'video' : 'image';
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: type === 'video' ? ['videos'] : ['images'],
        allowsEditing: false,
        quality: 1,
      });
      if (result.canceled || !result.assets?.length) return;
      const picked = result.assets[0];
      const stored = await persistMedia(picked.uri, picked.fileName, type);
      beginShapeEdit();
      commitShapeLayers(
        layers.map(l =>
          l.id === selectedLayerId
            ? { ...l, uri: stored.uri, mediaKey: stored.mediaKey, ...(type === 'video' ? { probed: false } : null) }
            : l
        )
      );
    } catch (error) {
      Alert.alert('Substituir', 'Não foi possível trocar a mídia.');
    }
  };

  // Botões do painel de foto / vídeo
  const openMediaTool = (id, label) => {
    if (selectedLayer?.type === 'bone') {
      // giro, posição e comprimento (com quadros-chave) ficam na aba Animar dos Ossos
      if (id === 'bones' || id === 'animate' || id === 'transform') {
        setShapeTool(id);
        setBoneSel(selectedLayer.id);
        setBoneView(id === 'bones' ? 'bones' : 'anim');
        setBoneMode(null);
        setBoneRoot(null);
        setBoneAttachOpen(false);
        setShapeSheet('bones');
      } else {
        Alert.alert(label, 'O osso não aparece no vídeo. Use esta ferramenta na foto ou vídeo preso a ele.');
      }
      return;
    }
    setBoneView('bones');
    if (id === 'depth') {
      setDepthLayerId(selectedLayerId);
    } else if (id === 'replace') {
      setShapeTool(id);
      replaceLayerMedia();
    } else if (id === 'bones') {
      setShapeTool(id);
      setBoneMode(null);
      setBoneRoot(null);
      setBoneAttachOpen(false);
      setShapeSheet('bones');
    } else if (id === 'puppet') {
      setShapeTool(id);
      setPupSel(null);
      setShapeSheet('puppet');
    } else if (id === 'opacity' || id === 'animate' || id === 'transform' || id === 'effects') {
      openShapeTool(id, label);
    } else {
      Alert.alert(label, 'Esta ferramenta será implementada na próxima etapa.');
    }
  };

  // Alinha a forma selecionada na pré-visualização
  const alignSelectedShape = mode => {
    const L = selectedLayer;
    if (!L || L.type !== 'shape') return;

    if (mode === 'center') {
      beginShapeEdit();
      setShapeProps({ x: 0 });
      return;
    }

    if (POINT_SHAPES.includes(L.shape) || (L.px && L.shape !== 'cruz')) {
          Alert.alert('Alinhar', 'Para esta forma, só o alinhamento ao centro está disponível por enquanto.');
      return;
    }

    const k = overlayW / SHAPE_BASE;
    const half = ((shapeVal(L, 'width', 500) * k) / 2) * ((shapeVal(L, 'scale', 100) / 100) * (shapeVal(L, 'scaleX', 100) / 100));
    beginShapeEdit();
    setShapeProps({ x: mode === 'left' ? -(overlayW / 2) + half : overlayW / 2 - half });
  };

  const addAudioLayer = () => {
    importAudio();
  };

  const changeBackgroundColor = color => {
  if (color === 'transparent') {
    setBackgroundColor('transparent');
    return;
  }
  
  setBackgroundColor(color);
  setCustomColor(color);
};

  const updateSelectedLayer = (property, value) => {
    if (!selectedLayer) return;

    updateLayers(previous =>
      previous.map(layer =>
        layer.id === selectedLayerId
          ? { ...layer, [property]: value }
          : layer
      )
    );
  };

  // Edição de forma: salva UM ponto no desfazer ao começar a arrastar
  const startShapeDrag = () => {
    beginShapeEdit();
    setShapeDragging(true);
  };
  const endShapeDrag = () => setShapeDragging(false);

  // Pilha da prévia: a linha de cima da timeline fica por cima (como nos editores de vídeo).
  // Vídeo, foto e forma são empilhados juntos, só as camadas visíveis e sob o playhead.
  const stackLayers = layers
    .filter(
      layer =>
        layer.visible !== false &&
        currentTime >= (layer.start || 0) &&
        currentTime < (layer.start || 0) + (layer.duration || 0) &&
        (layer.type === 'shape' ||
          ((layer.type === 'video' || layer.type === 'image') && layer.uri))
    )
    .reverse();

  // Vídeos e fotos vizinhos (antes E depois do playhead) ficam carregados e escondidos,
  // para não piscar em branco ao arrastar nos dois sentidos
  const activeKeys = new Set(stackLayers.map(l => mediaKey(l, layers)));
  const distanceTo = l => Math.max((l.start || 0) - currentTime, currentTime - (l.start || 0) - (l.duration || 0), 0);
  let preloadedVideos = 0;
  const preloadLayers = layers
    .filter(l => (l.type === 'video' || l.type === 'image') && l.uri && l.visible !== false)
    .sort((a, b) => distanceTo(a) - distanceTo(b))
    .filter(l => {
      const key = mediaKey(l, layers);
      if (activeKeys.has(key)) return false;
      // limite de vídeos escondidos para não pesar no celular
      if (l.type === 'video' && ++preloadedVideos > 4) return false;
      activeKeys.add(key);
      return true;
    });

  const renderMediaNode = (layer, hidden) => (
    <View
      key={mediaKey(layer, layers)}
      pointerEvents="none"
      style={{
        ...StyleSheet.absoluteFillObject,
        ...layerLook(layer, currentTime),
        transform: tfTransform(layer, shapeVal),
        ...(hidden === true ? { opacity: 0 } : null),
      }}
    >
      {pupActive(layer) ? (
        <PuppetView layer={layer} time={Math.min(currentTime, (layer.start || 0) + (layer.duration || 0))} playing={isPlaying && hidden !== true} scrubbing={isScrubbing} editing={puppetEditing && layer.id === selectedLayerId} />
      ) : layer.type === 'video' && fxParams(layer.effects) && (Platform.OS === 'web' || Sk) ? (
        React.createElement(Platform.OS === 'web' ? ChromaVideoWeb : ChromaVideoNative, {
          layer, params: fxParams(fxAt(layer, Math.max(0, Math.min(currentTime, (layer.start || 0) + (layer.duration || 0)) - (layer.start || 0))), Math.max(0, Math.min(currentTime, (layer.start || 0) + (layer.duration || 0)) - (layer.start || 0))),
          time: Math.min(currentTime, (layer.start || 0) + (layer.duration || 0)), playing: isPlaying && hidden !== true, scrubbing: isScrubbing,
        })
      ) : layer.type === 'video' ? (
        <VideoLayerView layer={layer} time={Math.min(currentTime, (layer.start || 0) + (layer.duration || 0))} playing={isPlaying && hidden !== true} scrubbing={isScrubbing} />
      ) : (
        fxParams(layer.effects) || !layer.depthMapId ? (
          <ChromaView uri={layer.uri} {...(fxKeep(fxAt(layer, Math.max(0, currentTime - (layer.start || 0))), Math.max(0, currentTime - (layer.start || 0))) || { on: false })} />
        ) : layer.depthMapId && layers.some(l => l.id === layer.depthMapId) ? (
          <DepthFxView uri={layer.uri} map={layers.find(l => l.id === layer.depthMapId).uri} fx={{ ...DEPTH_FX, ...layer.depthFx }} />
        ) : (
          <Image source={{ uri: layer.uri }} style={StyleSheet.absoluteFill} resizeMode="contain" />
        )
      )}
      {(layer.effects || []).some(e => ([G4_NAME, LN_NAME].includes(e.name)) && !e.hidden) && (
        <Gradient3Overlay
          uri={layer.type === 'video' ? null : layer.uri}
          effects={fxAt(layer, Math.max(0, currentTime - (layer.start || 0))).filter(e => ([G4_NAME, LN_NAME].includes(e.name)) && !e.hidden)}
        />
      )}
    </View>
  );

  const beginShapeEdit = () => {
    setPastLayers(previous => [...previous.slice(-19), layers]);
    setFutureLayers([]);
  };

  const commitShapeLayers = nextLayers => {
    setLayers(nextLayers);
    setProjects(previous =>
      previous.map(project =>
        project.id === currentProjectId
          ? { ...project, layers: nextLayers, updatedAt: Date.now() }
          : project
      )
    );
  };

  // Puppet: troca o puppet da camada selecionada (undo = guarda um ponto no desfazer)
  const setPuppet = (fn, undo = true) => {
    if (!selectedLayerId) return;
    if (undo) beginShapeEdit();
    commitShapeLayers(layers.map(l => (l.id === selectedLayerId ? { ...l, puppet: fn(pupGet(l)) } : l)));
  };

  // ----- Ossos -----
  const addBone = extra => {
    const nums = bonesList.map(b => Number(String(b.name).replace(/\D/g, '')) || 0);
    const n = Math.max(0, ...nums) + 1;
    const end = layers.filter(l => l.type !== 'bone').reduce((m, l) => Math.max(m, (l.start || 0) + (l.duration || 0)), 5);
    const bone = {
      id: String(Date.now()) + Math.random().toString(36).slice(2, 7),
      type: 'bone', name: `Osso ${n}`, start: 0, duration: Math.max(5, Math.ceil(end)),
      x: 0, y: 0, angle: 0, length: 150, parent: null,
      scale: 100, rotation: 0, opacity: 100, locked: false, visible: true, ...extra,
    };
    beginShapeEdit();
    commitShapeLayers([bone, ...layers]);
    setBoneSel(bone.id);
    return bone;
  };

  const onBoneTap = (pt, hitId) => {
    if (hitId) { setBoneSel(hitId); return; }
    if (boneMode !== 'draw') return;
    const sel = bonesList.find(b => b.id === boneSel);
    const deg = (dx, dy) => (Math.atan2(dx, -dy) * 180) / Math.PI;
    if (sel) {
      const w = boneWorld(sel, currentTime);
      const dx = pt.x - w.tx, dy = pt.y - w.ty;
      const L = Math.hypot(dx, dy);
      if (L < 12) return;
      addBone({ parent: sel.id, angle: Math.round(boneNorm(deg(dx, dy) - w.angle)), length: Math.round(L) });
    } else if (!boneRoot) {
      setBoneRoot(pt);
    } else {
      const dx = pt.x - boneRoot.x, dy = pt.y - boneRoot.y;
      const L = Math.hypot(dx, dy);
      if (L < 12) return;
      addBone({ x: Math.round(boneRoot.x), y: Math.round(boneRoot.y), angle: Math.round(deg(dx, dy)), length: Math.round(L) });
      setBoneRoot(null);
    }
  };

  const setBoneProp = (id, prop, value) => {
    commitShapeLayers(layers.map(l => {
      if (l.id !== id) return l;
      if (hasKf(l, prop)) return withKf(l, prop, Math.max(0, currentTime - (l.start || 0)), value);
      return { ...l, [prop]: value };
    }));
  };

  const toggleBoneKf = (id, pairs) => {
    const target = layers.find(l => l.id === id);
    if (!target) return;
    beginShapeEdit();
    const t = Math.max(0, currentTime - (target.start || 0));
    const updated = pairs.reduce((acc, [prop, fb]) => {
      const cur = getShapeValue(acc, prop, t, fb);
      if (kfIndexAt(acc, prop, t) >= 0) {
        let out = withoutKf(acc, prop, t);
        if (!hasKf(out, prop)) out = { ...out, [prop]: cur };
        return out;
      }
      return withKf(acc, prop, t, cur);
    }, target);
    commitShapeLayers(layers.map(l => (l.id === id ? updated : l)));
  };

  // Solta a camada do osso mantendo onde ela está agora
  const bakeFromBone = (l, atTime) => {
    const tL = Math.max(0, atTime - (l.start || 0));
    const { bone, ...rest } = l;
    return {
      ...rest,
      x: getShapeValue(l, 'x', tL, 0),
      y: getShapeValue(l, 'y', tL, 0),
      rotation: getShapeValue(l, 'rotation', tL, 0),
    };
  };

  const attachToBone = (layerId, boneId) => {
    const b = BONE_CTX.byId[boneId];
    const l = layers.find(x => x.id === layerId);
    if (!b || !l) return;
    beginShapeEdit();
    const base = l.bone ? bakeFromBone(l, currentTime) : l;
    const tL = Math.max(0, currentTime - (base.start || 0));
    const px = getShapeValue(base, 'x', tL, 0);
    const py = getShapeValue(base, 'y', tL, 0);
    const pr = getShapeValue(base, 'rotation', tL, 0);
    const w = boneWorld(b, currentTime);
    const r = (w.angle * Math.PI) / 180;
    const c = Math.cos(r), s = Math.sin(r);
    const dx = px - w.bx, dy = py - w.by;
    const bone = { id: boneId, lx: c * dx + s * dy, ly: -s * dx + c * dy, lrot: pr - w.angle };
    commitShapeLayers(layers.map(x => (x.id === layerId ? { ...base, bone } : x)));
    Alert.alert('Ossos', `${base.name || 'Camada'} pendurada em ${b.name}.`);
  };

  const detachFromBone = layerId => {
    beginShapeEdit();
    commitShapeLayers(layers.map(x => (x.id === layerId && x.bone ? bakeFromBone(x, currentTime) : x)));
  };

  const cycleBoneEasing = id => {
    const l = layers.find(x => x.id === id);
    if (!l) return;
    const cur = l.tfEasing || 'linear';
    const i = FILL_EASINGS.findIndex(([e]) => e === cur);
    const next = FILL_EASINGS[(i + 1) % FILL_EASINGS.length][0];
    beginShapeEdit();
    commitShapeLayers(layers.map(x => (x.id === id ? { ...x, tfEasing: next, shEasing: next } : x)));
  };

  const deleteBone = id => {
    const doomed = new Set([id]);
    let grew = true;
    while (grew) {
      grew = false;
      bonesList.forEach(b => {
        if (b.parent && doomed.has(b.parent) && !doomed.has(b.id)) { doomed.add(b.id); grew = true; }
      });
    }
    beginShapeEdit();
    commitShapeLayers(
      layers
        .map(l => (l.bone && doomed.has(l.bone.id) ? bakeFromBone(l, currentTime) : l))
        .filter(l => !(l.type === 'bone' && doomed.has(l.id)))
    );
    if (boneSel && doomed.has(boneSel)) setBoneSel(null);
  };

  const setShapeProp = (property, value) => {
    if (!selectedLayerId) return;

    const nextLayers = layers.map(layer => {
      if (layer.id !== selectedLayerId) return layer;

      // Propriedade já animada: mexer no controle cria/atualiza o keyframe
      // do instante atual (igual ao app de referência)
      if (KF_PROPS.includes(property) && hasKf(layer, property)) {
        return withKf(layer, property, shapeT(layer), value);
      }

      return { ...layer, [property]: value };
    });

    commitShapeLayers(nextLayers);
  };

  // Toque no losango: liga/desliga o keyframe da propriedade no instante atual
  const toggleShapeKeyframe = (prop, fallback) => {
    if (!selectedLayerId) return;

    const target = layers.find(layer => layer.id === selectedLayerId);
    if (!target) return;

    beginShapeEdit();

    const t = shapeT(target);
    const current = getShapeValue(target, prop, t, fallback);
    let updated;

    if (kfIndexAt(target, prop, t) >= 0) {
      updated = withoutKf(target, prop, t);
      // Se era o último keyframe, o valor fixo passa a ser o dele
      if (!hasKf(updated, prop)) updated = { ...updated, [prop]: current };
    } else {
      updated = withKf(target, prop, t, current);
    }

    commitShapeLayers(layers.map(layer => (layer.id === target.id ? updated : layer)));
  };

  // Altera várias propriedades de uma vez (ex.: Tamanho X,Y = largura + altura)
  const setShapeProps = entries => {
    if (!selectedLayerId) return;

    const nextLayers = layers.map(layer => {
      if (layer.id !== selectedLayerId) return layer;

      return Object.keys(entries).reduce((acc, prop) => {
        if (KF_PROPS.includes(prop) && hasKf(acc, prop)) {
          return withKf(acc, prop, shapeT(layer), entries[prop]);
        }
        return { ...acc, [prop]: entries[prop] };
      }, layer);
    });

    commitShapeLayers(nextLayers);
  };

  // Losango de várias propriedades de uma vez (Tamanho = largura + altura)
  const toggleShapeKeyframes = pairs => {
    if (!selectedLayerId) return;

    const target = layers.find(layer => layer.id === selectedLayerId);
    if (!target) return;

    beginShapeEdit();

    const t = shapeT(target);
    const updated = pairs.reduce((acc, [prop, fallback]) => {
      const current = getShapeValue(acc, prop, t, fallback);

      if (kfIndexAt(acc, prop, t) >= 0) {
        let out = withoutKf(acc, prop, t);
        if (!hasKf(out, prop)) out = { ...out, [prop]: current };
                return out;
      }
            return withKf(acc, prop, t, current);
    }, target);

    commitShapeLayers(layers.map(layer => (layer.id === target.id ? updated : layer)));
  };

  const pickEyedrop = apply => {
    if (Platform.OS !== 'web') { Alert.alert('Conta-gotas', 'Por enquanto o conta-gotas só funciona na versão web.'); return; }
    setFxEyedrop(() => apply);
  };

  const saveFillColor = color => {
    const hex = String(color || '').toUpperCase();
    if (!/^#[0-9A-F]{6}$/.test(hex)) return;
    setSavedColors(previous => {
      const next = [hex, ...previous.filter(c => c !== hex)].slice(0, 14);
      AsyncStorage.setItem('dzx_saved_colors', JSON.stringify(next)).catch(() => {});
      return next;
    });
  };

  // Escolhe uma imagem da galeria para preencher a forma
  const pickFillImage = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 1,
      });

      if (result.canceled || !result.assets?.length) return;

      const picked = result.assets[0];
      const stored = await persistMedia(picked.uri, picked.fileName, 'image');

      beginShapeEdit();
      setShapeProps({ fillMode: 'image', fillUri: stored.uri, fillMediaKey: stored.mediaKey });
    } catch (error) {
      Alert.alert('Imagem', 'Não foi possível carregar a imagem.');
    }
  };

  const toggleLayerVisibility = id => {
    updateLayers(previous =>
      previous.map(layer =>
        layer.id === id
          ? { ...layer, visible: layer.visible === false }
          : layer
      )
    );
  };

  const toggleLayerLock = id => {
    updateLayers(previous =>
      previous.map(layer =>
        layer.id === id
          ? { ...layer, locked: !layer.locked }
          : layer
      )
    );
  };

  

const setTimelineTime = nextTime => {
  const numericTime = Number(nextTime);

  if (!Number.isFinite(numericTime)) return;

  const safeTime = Math.max(
    0,
    Math.min(Number.isFinite(duration) ? duration : 600, numericTime)
  );

  setCurrentTime(safeTime);
};



  const changeTime = amount => {
    const nextTime = Math.max(0, Math.min(duration, currentTime + amount));

    setTimelineTime(nextTime);
  };

  // ---- Toques no clip: toque = selecionar | segurar = arrastar | arrastar = rolar a timeline ----
  // Segurando o clip perto da lateral, a timeline corre sozinha e o clip acompanha o dedo.
  const EDGE_ZONE = 56; // px da borda onde a timeline começa a correr
  const MAX_EDGE_SPEED = 30; // segundos de timeline por segundo, bem na borda

  const stopEdgeScroll = () => {
    clearInterval(edgeScrollTimer.current);
    edgeScrollTimer.current = null;
  };

  const applyLayerDrag = drag => {
    const nowTime = currentTimeRef.current;

    let newStart =
      drag.originalStart +
      (drag.lastX - drag.startX) / ppsRef.current +
      (nowTime - drag.startTime);

    newStart = Math.max(0, newStart);

    // Imã no playhead só quando a timeline não está correndo
    if (!drag.edgeSpeed && Math.abs(newStart - nowTime) < 0.4) {
      newStart = nowTime;
    }

    if (dragLayerToRef.current) {
      dragLayerToRef.current(drag.layerId, newStart);
    }
  };

  const updateEdgeScroll = drag => {
    const width = viewportWidthRef.current;
    const x = drag.lastX;
    let speed = 0;

    if (width > 0) {
      if (x < EDGE_ZONE) {
        speed = -Math.max(
          3,
          MAX_EDGE_SPEED * (1 - Math.max(0, x) / EDGE_ZONE)
        );
      } else if (x > width - EDGE_ZONE) {
        speed = Math.max(
          3,
          MAX_EDGE_SPEED * (1 - Math.max(0, width - x) / EDGE_ZONE)
        );
      }
    }
        drag.edgeSpeed = speed;

    if (speed === 0) {
      stopEdgeScroll();
            return;
    }

    if (edgeScrollTimer.current) return;

    drag.lastTick = Date.now();

    edgeScrollTimer.current = setInterval(() => {
      const current = timelineDrag.current;

      if (!current || !current.armed || !current.edgeSpeed) {
        stopEdgeScroll();
        return;
      }

      const now = Date.now();
      const dt = Math.min(0.1, (now - current.lastTick) / 1000);
      
        current.lastTick = now;

      const maxTime = Number.isFinite(durationRef.current)
        ? durationRef.current
        : 600;

      const nextTime = Math.max(
        0,
        Math.min(maxTime, currentTimeRef.current + current.edgeSpeed * dt)
              );

      // Chegou no começo ou no fim da timeline
      if (nextTime === currentTimeRef.current) return;

      currentTimeRef.current = nextTime;
      setCurrentTime(nextTime);
      applyLayerDrag(current);
    }, 33);
  };

  // ----- Losangos (keyframes) na camada: segurar um pouco e arrastar -----
  const kfColumnsOf = layer => {
    const times = [];
    Object.values(layer.keyframes || {}).forEach(list =>
      (Array.isArray(list) ? list : []).forEach(k => {
        if (!times.some(x => Math.abs(x - k.t) <= 0.001)) times.push(k.t);
      })
    );
    return times.sort((a, b) => a - b);
  };

  const moveKfColumn = (layer, t0, t) => {
    const kfs = {};
    Object.entries(layer.keyframes || {}).forEach(([p, list]) => {
      kfs[p] = Array.isArray(list)
        ? list.map(k => (Math.abs(k.t - t0) <= 0.001 ? { ...k, t } : k)).sort((a, b) => a.t - b.t)
        : list;
    });
    return { ...layer, keyframes: kfs };
  };

  const kfTouchStart = (event, layer, t) => {
    event.stopPropagation();
    const { x } = getTouchPoint(event);
    const cols = kfColumnsOf(layer);
    const i = cols.findIndex(c => Math.abs(c - t) <= 0.001);
    kfDragRef.current = {
      layerId: layer.id,
      base: layer,
      t0: t,
      cur: t,
      startX: x,
      armed: false,
      moved: false,
      lo: i > 0 ? cols[i - 1] + KF_EPS : 0,
      hi: i >= 0 && i < cols.length - 1 ? cols[i + 1] - KF_EPS : layer.duration || t,
    };
    clearTimeout(kfPressTimer.current);
    kfPressTimer.current = setTimeout(() => {
      const d = kfDragRef.current;
      if (d && !d.moved) {
        d.armed = true;
        beginShapeEdit();
        setKfDrag({ t0: d.t0, t: d.t0, start: layer.start || 0, dur: layer.duration || 1 });
      }
    }, 300);
  };

  const kfTouchMove = (event, layer) => {
    const d = kfDragRef.current;
    if (!d || d.layerId !== layer.id) return;
    event.stopPropagation();
    const { x } = getTouchPoint(event);
    if (!d.armed) {
      if (Math.abs(x - d.startX) > 8) {
        d.moved = true;
        clearTimeout(kfPressTimer.current);
      }
      return;
    }
    const lo = Math.min(d.lo, d.hi);
    const hi = Math.max(d.lo, d.hi);
    const raw = d.t0 + (x - d.startX) / ppsRef.current;
    const t = Math.round(Math.min(hi, Math.max(lo, raw)) * 60) / 60;
    if (t === d.cur) return;
    d.cur = t;
    const moved = moveKfColumn(d.base, d.t0, t);
    commitShapeLayers(layers.map(l => (l.id === d.layerId ? moved : l)));
    setKfDrag(prev => (prev ? { ...prev, t } : prev));
  };

  const kfTouchEnd = (event, layer) => {
    event.stopPropagation();
    clearTimeout(kfPressTimer.current);
    const d = kfDragRef.current;
    kfDragRef.current = null;
    setKfDrag(null);
    // Toque simples: leva o cursor até o losango
    if (d && !d.armed && !d.moved) {
      setSelectedLayerId(layer.id);
      setSelectedLayerIds([layer.id]);
      setTimelineTime((layer.start || 0) + d.t0);
    }
  };

  const kfTouchCancel = () => {
    clearTimeout(kfPressTimer.current);
    kfDragRef.current = null;
    setKfDrag(null);
  };

  const clipTouchStart = (event, layer) => {
    clipTouchedRef.current = true;

    const { x: pageX, y: pageY } = getTouchPoint(event);

    timelineDrag.current = {
      layerId: layer.id,
      startX: pageX,
      startY: pageY,
      lastX: pageX,
      originalStart: Number.isFinite(layer.start) ? layer.start : 0,
      startTime: currentTimeRef.current,
      edgeSpeed: 0,
      lastTick: 0,
      armed: false,
      moved: false,
    };

    clearTimeout(clipPressTimer.current);
    stopEdgeScroll();

        if (layer.locked) return; // trancada: só seleciona, não arrasta


    clipPressTimer.current = setTimeout(() => {
      const drag = timelineDrag.current;

      if (drag && drag.layerId === layer.id && !drag.moved) {
        drag.armed = true;
        setSelectedLayerId(layer.id);
        setSelectedLayerIds([layer.id]);
        setIsDraggingLayer(true);
        updateEdgeScroll(drag);
      }
    }, 350);
      };

  const clipTouchMove = (event, layer) => {
    const drag = timelineDrag.current;
    if (!drag || drag.layerId !== layer.id) return;

    const { x: pageX, y: pageY } = getTouchPoint(event);
    drag.lastX = pageX;

    if (!drag.armed) {
      if (
        Math.abs(pageX - drag.startX) > 8 ||
        Math.abs(pageY - drag.startY) > 8
      ) {
        drag.moved = true;
        clearTimeout(clipPressTimer.current);
      }
      return;
    }

    updateEdgeScroll(drag);
    applyLayerDrag(drag);
  };

  const clipTouchEnd = layer => {
    clearTimeout(clipPressTimer.current);
    stopEdgeScroll();

    const drag = timelineDrag.current;
    timelineDrag.current = null;
    setIsDraggingLayer(false);

    if (drag && drag.layerId === layer.id && !drag.armed && !drag.moved) {
            setSelectedLayerId(layer.id);
                  setSelectedLayerIds([layer.id]);
    }
  };

  const clipTouchCancel = () => {
    clearTimeout(clipPressTimer.current);
    stopEdgeScroll();
    timelineDrag.current = null;
    setIsDraggingLayer(false);
  };

  const movePlayhead = pageX => {
      const drag = playheadDrag.current;
    if (!drag) return;

    const deltaX = pageX - drag.startX;
    const nextTime =
      drag.startTime + deltaX / ppsRef.current;

    setTimelineTime(nextTime);
  };

  
const formatTime = time => {
  const safeTime = Number.isFinite(Number(time))
    ? Math.max(0, Number(time))
    : 0;

  const hours = Math.floor(safeTime / 3600);
  const minutes = Math.floor((safeTime % 3600) / 60);
  const seconds = Math.floor(safeTime % 60);

  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
};


  const startExport = async () => {
    if (Platform.OS !== 'web') {
      Alert.alert('Exportar', 'No celular a exportação de vídeo será feita no app instalado (próxima etapa). No navegador já funciona.');
      return;
    }
    const visibles = layers.filter(l => l.visible !== false);
    const contentEnd = visibles.filter(l => l.type !== 'bone').reduce((m, l) => Math.max(m, (l.start || 0) + (l.duration || 0)), 0);
    if (!contentEnd) {
      Alert.alert('Exportar', 'Não há nada visível na linha do tempo para exportar.');
      return;
    }
    const seconds = contentEnd;
    const skipped = 0;
    const [W, H] = exportSize(exportResolution, ratio, customWidth, customHeight);
    exportCancel.current = false;
    setExportResult(null);
    setExportProgress(0);
    setExporting(true);
    try {
      const out = await exportWebVideo({
        layers,
        W,
        H,
        fps: Math.min(Number(fps) || 30, 30),
        duration: seconds,
        bg: backgroundColor,
        k: W / Math.max(1, previewBox.w),
        onProgress: setExportProgress,
        isCancelled: () => exportCancel.current,
      });
      if (out) {
        setExportResult({ ...out, skipped, W, H, seconds });
        setExportProgress(100);
      } else {
        setExportProgress(0);
      }
    } catch (e) {
      Alert.alert('Exportar', String((e && e.message) || e));
      setExportProgress(0);
    }
    setExporting(false);
  };

  const downloadExport = () => {
    if (!exportResult || typeof document === 'undefined') return;
    const a = document.createElement('a');
    a.href = exportResult.url;
    a.download = `${projectName || 'video'}.${exportResult.ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const exportProject = () => {
    Alert.alert(
          'Exportar',
      'A exportação de vídeo será conectada em uma próxima etapa.'
    );
  };

  const openProject = project => {
    const savedLayers = (project.layers || []).map(sanitizeLayer);
        const savedMediaLayer = savedLayers.find(
      layer =>
        (layer.type === 'video' || layer.type === 'image') &&
        layer.uri
    );
    const savedDuration = savedLayers.reduce(
      (maximum, layer) =>
        Math.max(maximum, (layer.start || 0) + (layer.duration || 0)),
      600
    );

    setCurrentProjectId(project.id);
    setProjectName(project.name);
    setMediaLibrary(project.mediaLibrary || []);
    setAudioLibrary(project.audioLibrary || []);
    setRatio(project.ratio || '16:9');
    setCustomWidth(project.customWidth || '1920');
    setCustomHeight(project.customHeight || '1080');
    setResolution(project.resolution || '1080p');
    setFps(project.fps || '60');
    setBackgroundColor(project.backgroundColor || '#050505');
    setCustomColor(
      project.backgroundColor === 'transparent'
        ? '#050505'
        : project.backgroundColor || '#050505'
    );
    setLayers(savedLayers);
    setPastLayers([]);
    setFutureLayers([]);
    setMedia(
      savedMediaLayer
        ? {
            uri: savedMediaLayer.uri,
            type: savedMediaLayer.type,
            name: savedMediaLayer.name,
          }
        : null
    );
    setDuration(savedDuration);
    setCurrentTime(0);
    playheadDrag.current = null;
    setSelectedLayerId(null);
    setScreen('editor');
  };
    const addPreset = preset => {
    const presets = {
      cinema: {
        brightness: 90,
        blur: 0,
        noise: 5,
        distortion: 0,
      },
      
      vintage: {
        brightness: 85,
        blur: 1,
        noise: 25,
        distortion: 0,
      },
      dark: {
        brightness: 70,
        blur: 0,
                noise: 8,
        distortion: 2,
      },
      clean: {
        brightness: 100,
                blur: 0,
        noise: 0,
        distortion: 0,
      },
    };
    const selected = presets[preset];
    if (!selected) return;

    setBrightness(selected.brightness);
    setBlur(selected.blur);
    setNoise(selected.noise);
    setDistortion(selected.distortion);
  };
    const renderToolControls = () => {
    if (selectedTool === 'fill') {
      return (
        <View style={s.toolContent}>
          <Text style={s.toolSubtitle}>COR DE FUNDO</Text>

          <ColorField value={backgroundColor === 'transparent' ? '#050505' : backgroundColor} saved={savedColors} onSave={saveFillColor} onPick={changeBackgroundColor} onEyedrop={pickEyedrop} />
        </View>
      );
    }
    
           
    if (selectedTool === 'transform') {
      return (
        <View style={s.toolContent}>
          <Text style={s.toolSubtitle}>TRANSFORMAÇÃO</Text>

          <Text style={s.toolLabel}>Escala: {scale}%</Text>
          <View style={s.controlButtons}>
            <TouchableOpacity
              style={s.smallButton}
              onPress={() => setScale(value => Math.max(10, value - 10))}
            >
              <Text style={s.smallButtonText}>−</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={s.smallButton}
              onPress={() => setScale(value => Math.min(300, value + 10))}
            >
              <Text style={s.smallButtonText}>+</Text>
            </TouchableOpacity>
          </View>
          <Text style={s.toolLabel}>Rotação: {rotation}°</Text>
          <View style={s.controlButtons}>
            <TouchableOpacity
              style={s.smallButton}
              onPress={() => setRotation(value => value - 15)}
            >
              <Text style={s.smallButtonText}>−</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={s.smallButton}
              onPress={() => setRotation(value => value + 15)}
            >
                          <Text style={s.smallButtonText}>+</Text>
            </TouchableOpacity>
          </View>

          <Text style={s.toolLabel}>Opacidade: {opacity}%</Text>
          <View style={s.controlButtons}>
            <TouchableOpacity
              style={s.smallButton}
              onPress={() => setOpacity(value => Math.max(0, value - 10))}
            >
              <Text style={s.smallButtonText}>−</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={s.smallButton}
              onPress={() => setOpacity(value => Math.min(100, value + 10))}
            >
              <Text style={s.smallButtonText}>+</Text>
            </TouchableOpacity>
          </View>
        </View>
      );
    }
    
    if (selectedTool === 'effects') {
      return (
        <View style={s.toolContent}>
          <Text style={s.toolSubtitle}>EFEITOS</Text>

          <Text style={s.toolLabel}>Brilho: {brightness}%</Text>
          <View style={s.controlButtons}>
            <TouchableOpacity
              style={s.smallButton}
              onPress={() => setBrightness(value => Math.max(0, value - 10))}
            >
              <Text style={s.smallButtonText}>−</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={s.smallButton}
              onPress={() => setBrightness(value => Math.min(200, value + 10))}
            >
              <Text style={s.smallButtonText}>+</Text>
            </TouchableOpacity>
          </View>

          <Text style={s.toolLabel}>Desfoque: {blur}</Text>
          <View style={s.controlButtons}>
            <TouchableOpacity
              style={s.smallButton}
              onPress={() => setBlur(value => Math.max(0, value - 1))}
            >
                          <Text style={s.smallButtonText}>−</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={s.smallButton}
              onPress={() => setBlur(value => Math.min(20, value + 1))}
            >
              <Text style={s.smallButtonText}>+</Text>
                          </TouchableOpacity>
          </View>

          <Text style={s.toolLabel}>Ruído: {noise}</Text>
          <View style={s.controlButtons}>
            <TouchableOpacity
              style={s.smallButton}
              onPress={() => setNoise(value => Math.max(0, value - 1))}
            >
              <Text style={s.smallButtonText}>−</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={s.smallButton}
              onPress={() => setNoise(value => Math.min(100, value + 1))}
            >
                      <Text style={s.smallButtonText}>+</Text>
            </TouchableOpacity>
          </View>
        </View>
      );
    }
    return (
      <View style={s.toolContent}>
        <Text style={s.toolSubtitle}>SELECIONE UMA FERRAMENTA</Text>
        <Text style={s.hint}>
          Escolha uma ferramenta acima para visualizar seus controles.
        </Text>
      </View>
    );
  };
    

  // ---------- Ajudantes ----------
    const projectStamp = project =>
    project.updatedAt || Number(project.id) || 0;

  const projectDuration = project =>
    (project.layers || []).reduce(
      (maximum, layer) =>
        Math.max(maximum, (layer.start || 0) + (layer.duration || 0)),
      0
    );

  const formatClock = seconds => {
    const total = Math.max(0, Math.round(seconds || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const sec = total % 60;
    return [h, m, sec].map(v => String(v).padStart(2, '0')).join(':');
  };

  // Capa = primeira imagem ou vídeo do projeto
  const projectCoverSource = project => {
    const first = (project.layers || []).find(
      layer =>
        (layer.type === 'image' || layer.type === 'video') && layer.uri
    );

    if (!first) return null;
    if (first.type === 'image') return { uri: first.uri };
    return coverThumbs[first.uri] || null;
  };

  const sortedProjects = [...projects].sort(
    (a, b) => projectStamp(b) - projectStamp(a)
  );

  const visibleProjects =
    projectFilter === 'Recentes'
      ? sortedProjects.filter(
          project =>
            Date.now() - projectStamp(project) < 7 * 24 * 3600 * 1000
        )
      : sortedProjects;

  // Gera as capas dos vídeos que ainda não têm miniatura
  useEffect(() => {
    if (screen === 'editor') return;

    projects.forEach(project => {
      const layer = (project.layers || []).find(
        item => item.type === 'video' && item.uri
      );

      if (!layer) return;
      if (coverThumbs[layer.uri] || coverRequested.current[layer.uri]) return;

      if (prefs.lightThumbs) return;

      coverRequested.current[layer.uri] = true;

      (async () => {
        let thumbPlayer;

        try {
          thumbPlayer = createVideoPlayer({ uri: layer.uri });
                    if (typeof thumbPlayer.generateThumbnailsAsync === 'function') {
                                const thumbs = await thumbPlayer.generateThumbnailsAsync(
              [1],
                            { maxWidth: 480 }
            );

            if (thumbs?.[0]) {
              setCoverThumbs(previous => ({
                ...previous,
                [layer.uri]: thumbs[0],
              }));
            }
          }
        } catch (error) {
          console.log('Erro ao gerar capa:', error);
        } finally {
          thumbPlayer?.release();
        }
      })();
    });
  }, [projects, screen]);

  // ---------- Menu ⋮ ----------
  const openProjectMenu = (project, event) => {
    const y = event?.nativeEvent?.pageY ?? winH / 2;
    const menuHeight = 330;
    const opensUp = y > winH * 0.5;
    const wanted = opensUp ? y - menuHeight - 8 : y + 24;
    const top = Math.max(50, Math.min(wanted, winH - menuHeight - 90));

    setProjectMenu({ id: project.id, top });
  };

  const closeProjectMenu = () => setProjectMenu(null);

  const startSelect = id => {
    setSelectMode(true);
    setSelectedProjectIds([id]);
        closeProjectMenu();
  };

  const toggleSelectProject = id =>
    setSelectedProjectIds(previous =>
      previous.includes(id)
        ? previous.filter(item => item !== id)
        : [...previous, id]
    );

  const cancelSelect = () => {
    setSelectMode(false);
    setSelectedProjectIds([]);
  };

  const shareProject = async project => {
    closeProjectMenu();

    try {
      await Share.share({
        message: `Projeto "${project.name}" · ${project.ratio} · ${project.resolution} · ${project.fps} FPS — feito no DZX MOTION`,
      });
    } catch (error) {}
  };

  const exportFromMenu = project => {
    closeProjectMenu();
    openProject(project);
        setExportOpen(true);
  };

  const duplicateProject = project => {
    closeProjectMenu();

    const copy = {
      ...project,
      id: String(Date.now()),
      name: `${project.name} (cópia)`,
      updatedAt: Date.now(),
    };

    setProjects(previous => [copy, ...previous]);
  };

  const sendToCloud = () => {
    closeProjectMenu();
    Alert.alert(
      'Em breve',
      'O envio para a nuvem será adicionado numa próxima etapa.'
    );
  };

  const [deleteConfirm, setDeleteConfirm] = useState(null);

  // Abre a janela de confirmação (Alert.alert com botões não funciona na web)
  const deleteProjects = ids => {
    closeProjectMenu();
    setDeleteConfirm(ids);
  };

  const confirmDeleteProjects = () => {
    const ids = deleteConfirm || [];
    setDeleteConfirm(null);

    if (ids.length === 0) return;

    const remaining = projects.filter(project => !ids.includes(project.id));
    const removed = projects.filter(project => ids.includes(project.id));

    // Só apaga arquivos que nenhum outro projeto (ex.: cópia) ainda usa
    const stillUsed = new Set(remaining.flatMap(projectMediaKeys));
    const orphanKeys = [
      ...new Set(removed.flatMap(projectMediaKeys)),
    ].filter(key => !stillUsed.has(key));

    setProjects(remaining);

    if (ids.includes(currentProjectId)) {
      setCurrentProjectId(null);
    }

    cancelSelect();
    deleteStoredMedia(orphanKeys);
  };

  // ---------- Card de projeto (capa + info + ⋮) ----------
  const [viewMode, setViewMode] = useState('grid');

  const shownProjects =
    projectFilter === 'Recentes'
      ? sortedProjects.filter(
          project =>
            Date.now() - projectStamp(project) < 7 * 24 * 3600 * 1000
        )
      : projectFilter === 'Favoritos'
      ? sortedProjects.filter(project => project.favorite)
      : sortedProjects;

  const toggleFavorite = id =>
    setProjects(previous =>
      previous.map(project =>
        project.id === id
          ? { ...project, favorite: !project.favorite }
          : project
      )
    );

  // Importa uma foto/vídeo da galeria e já cria um projeto com ela
  const importAsProject = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        allowsEditing: false,
        quality: 1,
      });

      if (result.canceled || !result.assets?.length) return;

      const picked = result.assets[0];
      const stored = await persistMedia(
        picked.uri,
        picked.fileName,
        picked.type === 'video' ? 'video' : 'image'
      );
      const asset = { ...picked, uri: stored.uri, mediaKey: stored.mediaKey };
      const isVideo = asset.type === 'video';
      const type = isVideo ? 'video' : 'image';
      const mediaDuration = isVideo
        ? (await probeVideo(asset.uri)).duration || 5
        : 5;
      const stamp = Date.now();
      const mediaName = asset.fileName || (isVideo ? 'Vídeo' : 'Imagem');

      const layer = {
        id: String(stamp) + 'm',
        type,
        name: mediaName,
        start: 0,
        duration: mediaDuration,
        x: 0,
        y: 0,
        scale: 100,
        rotation: 0,
        opacity: 100,
        locked: false,
        visible: true,
        uri: asset.uri,
        mediaKey: asset.mediaKey,
        mediaType: type,
      };
      
      const project = {
        id: String(stamp),
        name: 'Projeto importado',
        ratio: asset.height > asset.width ? '9:16' : '16:9',
        resolution: '1080p',
        fps: '30',
        customWidth: '1920',
        customHeight: '1080',
        backgroundColor: '#050505',
        mediaLibrary: [
          {
            id: String(stamp),
            uri: asset.uri,
            mediaKey: asset.mediaKey,
            type,
            name: mediaName,
            duration: mediaDuration,
          },
        ],
        audioLibrary: [],
        layers: [layer],
        updatedAt: stamp,
      };

      setProjects(previous => [project, ...previous]);
    } catch (error) {
      Alert.alert('Erro', 'Não foi possível importar o arquivo.');
    }
  };

  // mode: 'featured' | 'grid' | 'list'
  const renderProjectCard = (project, mode) => {
    const featured = mode === 'featured';
    const listMode = mode === 'list';
    const cover = projectCoverSource(project);
    const selected = selectedProjectIds.includes(project.id);
    const menuOpen = projectMenu?.id === project.id;
    const editedToday =
      new Date(projectStamp(project)).toDateString() ===
      new Date().toDateString();
          return (
      <TouchableOpacity
        key={project.id}
        activeOpacity={0.85}
        onPress={() =>
          selectMode ? toggleSelectProject(project.id) : openProject(project)
        }
        onLongPress={() => {
          if (!selectMode) startSelect(project.id);
        }}
        style={[
          pj.card,
          featured ? pj.cardFeatured : listMode ? pj.cardList : pj.cardGrid,
                    selected && pj.cardSelected,
        ]}
      >
        <View
          style={[
            pj.cover,
            listMode ? pj.coverList : { height: featured ? 168 : 120 },
          ]}
                  >
          {cover ? (
            <ExpoImage
              source={cover}
              style={StyleSheet.absoluteFill}
                            contentFit="cover"
            />
          ) : (
            <>
              <View style={[pj.deco1, featured && pj.deco1Big]} />
              <View style={[pj.deco2, featured && pj.deco2Big]} />
              {featured && <View style={pj.bandage} />}
            </>
          )}

          {featured && (
            <View style={pj.tag}>
              <Text style={pj.tagText}>
                {editedToday ? 'EDITADO HOJE' : 'MAIS RECENTE'}
              </Text>
            </View>
          )}

          {!listMode && (
            <View style={pj.durationChip}>
              <Text style={pj.durationText}>
                {formatClock(projectDuration(project))}
              </Text>
            </View>
          )}

          {featured && !selectMode && (
            <View style={pj.playBadge} pointerEvents="none">
              <Ionicons name="play" size={18} color={C.ink} />
            </View>
          )}

          {selectMode ? (
            <View style={[pj.checkbox, selected && pj.checkboxOn]}>
              {selected && (
                <Ionicons name="checkmark" size={16} color={C.ink} />
              )}
            </View>
          ) : (
            <TouchableOpacity
              onPress={() => toggleFavorite(project.id)}
              style={pj.favButton}
            >
                          <Ionicons
                name={project.favorite ? 'star' : 'star-outline'}
                size={18}
                color={project.favorite ? C.sand : C.bandage}
              />
            </TouchableOpacity>
          )}
        </View>

        <View style={pj.cardInfo}>
          <View style={{ flex: 1 }}>
            <Text
              style={featured ? pj.cardNameBig : pj.cardName}
              numberOfLines={1}
            >
              {project.name}
            </Text>
                        <Text style={pj.cardMeta} numberOfLines={1}>
              {listMode
                ? `${formatClock(projectDuration(project))} · `
                : ''}
              {project.ratio} · {project.resolution} · {project.fps}fps
            </Text>
          </View>

          {!selectMode && (
            <TouchableOpacity
              onPress={event => openProjectMenu(project, event)}
              style={[pj.dotsButton, menuOpen && pj.dotsButtonOn]}
            >
              <Ionicons name="ellipsis-vertical" size={20} color={C.gray} />
            </TouchableOpacity>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  // ---------- Barra inferior (nova) ----------
  const bottomNav = (
    <View style={pj.nav}>
    
      {[
        { id: 'home', label: 'Início', icon: 'home-outline' },
        { id: 'projects', label: 'Projetos', icon: 'folder-outline' },
        { id: 'create' },
        { id: 'presets', label: 'Presets', icon: 'color-filter-outline' },
        { id: 'profile', label: 'Perfil', icon: 'person-outline' },
      ].map(item =>
              item.id === 'create' ? (
          <View key="create" style={pj.navItem}>
            <TouchableOpacity onPress={newProject} style={pj.navCreate}>
              <Ionicons name="add" size={32} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity
            key={item.id}
            style={pj.navItem}
            onPress={() => {
              cancelSelect();
              setProjectMenu(null);
              setHomeTab(item.id);
            }}
          >
            <Ionicons
              name={item.icon}
              size={22}
              color={homeTab === item.id ? C.bandage : C.gray}
            />
            <Text
              style={[pj.navText, homeTab === item.id && pj.navTextOn]}
            >
              {item.label}
            </Text>
            {homeTab === item.id && (
                          <View style={{ position: 'absolute', bottom: -8, width: 28, height: 3, borderRadius: 2, backgroundColor: C.teal }} />
            )}
          </TouchableOpacity>
        )
      )}
    </View>
  );


      const home = (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: 18,
          paddingTop: 20,
          paddingBottom: 25,
        }}
      >
        <TopGlow />
        {/* CABEÇALHO */}
<View
  style={{
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 24,
  }}
>
  {/* LOGOTIPO E SUBTÍTULO */}
  <View>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Text
        style={{
          color: '#F5F0E8',
          fontSize: 27,
          fontWeight: '600',
          fontFamily: 'serif',
          letterSpacing: 4,
        }}
      >
        DZX
      </Text>
      <Text
        style={{
          color: '#C9A97F',
          fontSize: 27,
          fontWeight: '600',
          fontFamily: 'serif',
          letterSpacing: 4,
        }}
      >
        {' MOTION'}
      </Text>
    </View>

    <Text
      style={{
        color: C.gray,
        fontSize: 9,
        letterSpacing: 2.6,
        marginTop: 4,
      }}
    >
          EDITOR DE VÍDEO PROFISSIONAL
    </Text>
  </View>
  
    {/* ÍCONE DE PERFIL */}
  <TouchableOpacity
    onPress={() => setHomeTab('profile')}
      style={{
          width: 43,
              height: 43,
                  borderRadius: 25,
                      borderWidth: 1,
                          borderColor: C.accent,
                              backgroundColor: C.panel,
                                  alignItems: 'center',
                                      justifyContent: 'center',
                                        }}
                                        >
                                          <Ionicons name="person-outline" size={21} color={C.light} />
                                          </TouchableOpacity>
</View>
{/* BANNER PRINCIPAL */}
        <View
          style={{
            height: 243,
            borderRadius: 25,
            borderWidth: 1,
            borderColor: '#8C6A4E',
            overflow: 'hidden',
            marginBottom: 30,
            backgroundColor: '#1B100D',
          }}
        >
          <Image
            source={require('./file_00000000ccb8820ebdf159089be5fc7a.png')}
            style={{
              position: 'absolute',
              width: '100%',
              height: '100%',
            }}
            resizeMode="cover"
          />
                    <View
            style={{
              flex: 1,
              padding: 18,
              backgroundColor: 'rgba(0,0,0,0.10)',
              justifyContent: 'space-between',
            }}
          >
            
            {/* TEXTO PRINCIPAL */}
            <View
              style={{
                flex: 1,
                flexDirection: 'row',
                alignItems: 'center',
              }}
            >
              {/* JAPONÊS E LINHA ABAIXO */}
              <View
                style={{
                                  width: 22,
                  height: 150,
                  alignItems: 'center',
                  justifyContent: 'flex-start',
                  marginRight: 5,
                                  }}
              >
                <Text
                  style={{
                    color: '#C99B7C',
                    fontSize: 13,
                    lineHeight: 20,
                    fontFamily: 'serif',
                    textAlign: 'center',
                    marginTop: -15,
                  }}
                >
                 {'太\n宰\n治'}
                </Text>
                {/* LINHA DECORATIVA */}
                <View
                  style={{
                    width: 1.3,
                                        height: 13,
                    backgroundColor: '#C99B7C',
                    marginTop: 2,
                    alignSelf: 'flex-start',
                    marginLeft: 1,
                  }}
                />

                <View
                  style={{
                    width: 1.3,
                    height: 68,
                    backgroundColor: '#C99B7C',
                    marginTop: 11,
                    alignSelf: 'flex-start',
                    marginLeft: 1,
                  }}
                />

              
              </View>

              {/* TEXTOS DO BANNER */}
              <View
                style={{
                    flex: 1,
    justifyContent: 'center',
paddingLeft: 0,
marginLeft: 0,
paddingTop: 55,
  }}
>
                <View
                  style={{
                    alignSelf: 'flex-start',
                    backgroundColor: 'rgba(12,16,18,0.55)',
                    borderWidth: 1,
                    borderColor: '#8C6A4E',
                    borderRadius: 10,
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 6,
                    paddingVertical: 2,
                    marginBottom: 2,
                    transform: [
  { translateX: -13 },
  { translateY: -13 },
],
                  }}
                >
                  <Bead size={8} style={{ marginRight: 5 }} />
                  <Text
                                      style={{
                      color: '#E5D3B8',
fontSize: 6.5,
lineHeight: 8,
fontWeight: 'bold',
letterSpacing: 1.3,
                    }}
                  >
                    DZX CREATIVE STUDIO
                  </Text>
                </View>
                <Text
                
                                style={{
    color: '#F5F0E8',
    fontSize: 21,
lineHeight: 22,
fontWeight: 'normal',
fontFamily: 'serif',
letterSpacing: -0.1,
transform: [
  { translateX: -16 },
  { translateY: -3 },
],
  }}
>
  {'Dê vida às\nsuas ideias.'}
</Text>

    <Text
  style={{
    color: '#D9C7BA',
    fontSize: 10,
    lineHeight: 13,
    marginTop: 1,
    maxWidth: 190,
    transform: [
      { translateX: -16 },
      { translateY: -4 },
    ],
  }}
>
  {'Crie, edite e transforme seus vídeos\nem projetos únicos.'}
</Text>

              </View>
            </View>
          
{/* BOTÃO PRINCIPAL */}
<TouchableOpacity
  onPress={newProject}
  style={{
    height: 35,
    width: '100%',
    borderRadius: 12,
    backgroundColor: '#C19A6B',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#D8B589',
  }}
>
  <View
    pointerEvents="none"
    style={{ position: 'absolute', top: 3, left: 3, right: 3, bottom: 3, borderRadius: 9, borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(33,20,15,0.55)' }}
  />
  <Ionicons
    name="add"
    size={23}
    color="#21140F"
    style={{ marginRight: 9 }}
  />

  <Text
    style={{
      color: '#21140F',
      fontSize: 12,
      fontWeight: '700',
      letterSpacing: 2.2,
    }}
  >
  CRIAR NOVO PROJETO
  </Text>
  </TouchableOpacity>
          </View>
        </View>
        
                {/* SEU ESTÚDIO */}
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 14 }}>
          <Text style={{ color: '#A8875C', fontSize: 13, fontWeight: 'bold', letterSpacing: 4 }}>
            SEU ESTÚDIO
          </Text>
        
        </View>

        <View
          style={{
            flexDirection: 'row',
            gap: 12,
            marginBottom: 29,
          }}
        >
          <TouchableOpacity
            onPress={() => setHomeTab('projects')}
            style={{
              flex: 1,
              backgroundColor: C.card,
              borderWidth: 1,
              borderColor: '#2E251D',
              borderRadius: 20,
              padding: 16,
              minHeight: 105,
                                        }}
          >
            <Ionicons
              name="folder-outline"
              size={25}
              color={C.gold}
            />
            <Text
              style={{
                color: C.white,
                fontSize: 13,
                fontWeight: 'bold',
                marginTop: 12,
              }}
            >
              Projetos
            </Text>
                        <Text
              style={{
                color: C.gray,
                fontSize: 10,
                marginTop: 4,
              }}
            >
              Seus trabalhos
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setHomeTab('tools')}
            style={{
              flex: 1,
              backgroundColor: C.card,
              borderWidth: 1,
              borderColor: '#2E251D',
              borderRadius: 20,
              padding: 16,
              minHeight: 105,
            }}
          >
          <Ionicons
              name="options-outline"
              size={25}
                            color={C.gold}
            />

            <Text
              style={{
                              color: C.white,
                fontSize: 13,
                fontWeight: 'bold',
                marginTop: 12,
              }}
            >
              Ferramentas
            </Text>
            
             <Text
              style={{
                color: C.gray,
                fontSize: 10,
                marginTop: 4,
                              }}
            >
              Recursos de edição
            </Text>
          </TouchableOpacity>
                  </View>

        {/* PROJETOS RECENTES */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 14,
          }}
        >
          <Text
            style={{
              color: '#A8875C',
              fontSize: 13,
              fontWeight: 'bold',
              letterSpacing: 4,
            }}
          >
          PROJETOS RECENTES
          </Text>
          

          <TouchableOpacity
            onPress={() => setHomeTab('projects')}
          >
            <Text
              style={{
                color: C.gold,
                fontSize: 12,
                fontWeight: '600',
              }}
            >
              Ver todos
            </Text>
                      </TouchableOpacity>
        </View>

        {projects.length === 0 ? (
          <View
            style={{
              backgroundColor: C.panel,
              borderWidth: 1,
              borderColor: C.line,
              borderRadius: 12,
              paddingVertical: 27,
              paddingHorizontal: 15,
              alignItems: 'center',
            }}
          >
            <Ionicons
              name="folder-open-outline"
              size={31}
              color={C.accent}
            />

            <Text
              style={{
                color: C.white,
                fontSize: 13,
                fontWeight: 'bold',
                marginTop: 12,
              }}
            >
            Nenhum projeto ainda
            </Text>
            
                        <Text
              style={{
                color: C.gray,
                fontSize: 11,
                marginTop: 6,
              }}
            >
              Seus projetos aparecerão aqui.
            </Text>
          </View>
        ) : (
          projects.slice(0, 4).map((project, index) => {
            const cover = projectCoverSource(project);
            return (
              <TouchableOpacity
                key={project.id}
                onPress={() => openProject(project)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  backgroundColor: C.card,
                  borderWidth: 1,
                  borderColor: '#2E251D',
                  borderRadius: 20,
                  padding: 12,
                  marginBottom: 12,
                }}
              >
                <View
                  style={{
                    width: 46,
                    height: 46,
                    borderRadius: 14,
                    overflow: 'hidden',
                    backgroundColor: C.hair,
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginRight: 14,
                  }}
                >
                  {cover ? (
                    <ExpoImage source={cover} style={StyleSheet.absoluteFill} contentFit="cover" />
                  ) : (
                    <Ionicons name="film-outline" size={20} color={C.accent} />
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: C.white, fontWeight: 'bold', fontSize: 14 }} numberOfLines={1}>
                    {project.name}
                  </Text>
                  <Text style={{ color: C.gray, fontSize: 11, marginTop: 4 }}>
                    {project.ratio} · {project.resolution} · {project.fps} FPS
                  </Text>
                </View>
                {index === 0 && <Bead size={14} />}
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>
      {bottomNav}
    </View>
  );
  const setup = (
    <ScrollView
      style={{
  position: 'absolute',
  left: 0,
  right: 0,
  bottom: 0,
  height: '88%',
  zIndex: 10,
elevation: 10,
  backgroundColor: '#141110',
  borderTopLeftRadius: 26,
  borderTopRightRadius: 26,
  borderWidth: 1,
  borderColor: '#8C6A4E',
}}
      contentContainerStyle={{
        padding: 20,
        paddingBottom: 45,
      }}
            showsVerticalScrollIndicator={false}
      nestedScrollEnabled={true}
>
    <View
    style={{
      width: 42,
      height: 5,
      borderRadius: 10,
      backgroundColor: '#C9A97F',
      alignSelf: 'center',
      marginTop: 4,
      marginBottom: 24,
    }}
  />

  <TouchableOpacity
    onPress={() => setScreen('home')}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 9,
          marginBottom: 20,
        }}
      >
        <Ionicons name="arrow-back" size={22} color={C.light} />
        <Text style={{ color: C.light, fontSize: 14 }}>Voltar</Text>
      </TouchableOpacity>

        <Text
  style={{
    color: '#F5F0E8',
    fontSize: 25,
    fontWeight: 'bold',
        marginBottom: 7,
  }}
>
  Criar Projeto
</Text>

<Text
  style={{
    color: '#A99789',
    fontSize: 14,
    marginBottom: 28,
      }}
>
  Configure seu projeto para começar a editar
</Text>
    
      <Text
        style={{
          color: '#A9876D',
          fontSize: 10,
          letterSpacing: 1.5,
          fontWeight: 'bold',
          marginBottom: 10,
        }}
      >
      NOME DO PROJETO
      </Text>

      <View
  style={{
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#181412',
    borderColor: '#2B2420',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 15,
    height: 35,
    marginBottom: 15,
  }}
>
  <Ionicons
    name="pencil"
    size={22}
    color="#C9A97F"
    style={{ marginRight: 14 }}
  />

  <TextInput
    value={projectName}
    onChangeText={setProjectName}
    placeholder="Meu Projeto"
    placeholderTextColor="#817064"
    selectionColor="#C9A97F"
    style={{
      flex: 1,
      color: '#F5F0E8',
      fontSize: 16,
      height: '100%',
    }}
  />
</View>


<Text style={s.setupLabel}>PROPORÇÃO</Text>

<View
  style={{
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 7,
  }}
>
  {[
    { name: '16:9', w: 23, h: 13 },
        { name: '9:16', w: 10, h: 18 },
    { name: '4:5', w: 14, h: 18 },
    { name: '1:1', w: 17, h: 17 },
    { name: '21:9', w: 28, h: 12 },
  ].map(item => (
    <TouchableOpacity
          key={item.name}
      onPress={() => setRatio(item.name)}
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 11,
        paddingHorizontal: 2,
        backgroundColor:
          ratio === item.name ? '#38271D' : '#181412',
        borderWidth: 1,
        borderColor:
          ratio === item.name ? '#C49A75' : '#2B2420',
        borderRadius: 11,
      }}
    >
      <View
        style={{
          width: item.w,
          height: item.h,
          backgroundColor:
            ratio === item.name ? '#F5F0E8' : '#817064',
          borderRadius: 2,
          marginBottom: 7,
        }}
      />
      <Text
        style={{
          fontSize: 11,
          fontWeight: ratio === item.name ? 'bold' : 'normal',
          color: ratio === item.name ? '#F5F0E8' : '#A89A91',
        }}
      >
              {item.name}
      </Text>
    </TouchableOpacity>
  ))}
</View>

<TouchableOpacity
  onPress={() => setCustomRatioOpen(!customRatioOpen)}
  style={{
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ratio === 'custom' ? '#382923' : '#181412',
    borderWidth: 1,
    borderColor: ratio === 'custom' ? '#C9A97F' : '#2B2420',
    borderRadius: 10,
    padding: 15,
    marginTop: 12,
  }}
>
  <Ionicons name="pencil" size={18} color="#C9A97F" />

  <Text
    style={{
      color: '#F5F0E8',
      fontSize: 13,
      marginLeft: 10,
      fontWeight: 'bold',
    }}
  >
    {ratio === 'custom'
      ? `${customWidth} × ${customHeight} PX`
      : 'TAMANHO PERSONALIZADO'}
  </Text>

  <Ionicons
    name={customRatioOpen ? 'chevron-up' : 'chevron-down'}
    size={18}
    color="#C9A97F"
    style={{ marginLeft: 10 }}
  />
</TouchableOpacity>
{customRatioOpen && (
  <View
    style={{
      backgroundColor: '#181412',
      borderWidth: 1,
      borderColor: '#2B2420',
      borderRadius: 10,
      padding: 14,
      marginTop: 10,
    }}
  >
    <Text
      style={{
        color: '#A9876D',
        fontSize: 11,
        fontWeight: 'bold',
        letterSpacing: 1,
        marginBottom: 12,
      }}
    >
      DIMENSÕES EM PIXELS
    </Text>

    <View style={{ flexDirection: 'row', gap: 12 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: '#A89A91', fontSize: 11, marginBottom: 7 }}>
          LARGURA
        </Text>
        <TextInput
          value={customWidth}
                    onChangeText={setCustomWidth}
          keyboardType="numeric"
          placeholder="1920"
          placeholderTextColor="#817064"
          style={{
            backgroundColor: '#141110',
            borderWidth: 1,
            borderColor: '#2B2420',
            borderRadius: 8,
            padding: 12,
            color: '#F5F0E8',
          }}
        />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: '#A89A91', fontSize: 11, marginBottom: 7 }}>
          ALTURA
        </Text>
        <TextInput
          value={customHeight}
          onChangeText={setCustomHeight}
                    keyboardType="numeric"
          placeholder="1080"
          placeholderTextColor="#817064"
          style={{
            backgroundColor: '#141110',
            borderWidth: 1,
            borderColor: '#2B2420',
            borderRadius: 8,
            padding: 12,
            color: '#F5F0E8',
          }}
        />
      </View>
    </View>

    <TouchableOpacity
      onPress={() => {
        const width = Number(customWidth);
        const height = Number(customHeight);

        if (
          Number.isInteger(width) &&
          Number.isInteger(height) &&
          width > 0 &&
          height > 0 &&
          width <= 7680 &&
          height <= 7680
        ) {
          setRatio('custom');
          setCustomRatioOpen(false);
        }
      }}
      style={{
        backgroundColor: '#382923',
        borderWidth: 1,
        borderColor: '#A9876D',
        borderRadius: 8,
        padding: 13,
        alignItems: 'center',
        marginTop: 14,
      }}
    >
      <Text
              style={{
          color: '#F5F0E8',
          fontSize: 12,
          fontWeight: 'bold',
          letterSpacing: 1,
        }}
      >
        APLICAR TAMANHO
              </Text>
    </TouchableOpacity>
  </View>
)}
<View
  style={{
    flexDirection: 'row',
        alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#181412',
    borderWidth: 1,
    borderColor: '#2B2420',
    borderRadius: 13,
    padding: 12,
    marginTop: 18,
  }}
>
<Ionicons
    name="desktop-outline"
    size={25}
    color="#C9A97F"
    style={{ marginRight: 13 }}
  />
  <View style={{ flex: 1 }}>
    <Text style={{
      color: '#F5F0E8',
      fontSize: 14,
      fontWeight: 'bold',
    }}>
      Resolução
    </Text>
        <Text style={{
      color: '#A89A91',
      fontSize: 11,
      marginTop: 5,
    }}>
      Tamanho da composição
    </Text>
    <Text
  style={{
    color: '#A89A91',
    fontSize: 11,
    marginTop: 5,
    fontWeight: 'normal',
  }}
>
  {({
    '720p': {
      '16:9': '1280 × 720 px',
      '9:16': '720 × 1280 px',
      '4:5': '576 × 720 px',
      '1:1': '720 × 720 px',
      '21:9': '1680 × 720 px',
    },
        '1080p': {
      '16:9': '1920 × 1080 px',
      '9:16': '1080 × 1920 px',
      '4:5': '864 × 1080 px',
      '1:1': '1080 × 1080 px',
            '21:9': '2520 × 1080 px',
    },
    '2K': {
      '16:9': '2560 × 1440 px',
      '9:16': '1440 × 2560 px',
      '4:5': '1152 × 1440 px',
      '1:1': '1440 × 1440 px',
      '21:9': '3360 × 1440 px',
    },
    '4K': {
      '16:9': '3840 × 2160 px',
      '9:16': '2160 × 3840 px',
      '4:5': '1728 × 2160 px',
      '1:1': '2160 × 2160 px',
      '21:9': '5040 × 2160 px',
    },
  })[resolution]?.[ratio] || ''}
</Text>
  </View>
  
    <TouchableOpacity
    onPress={() => setResolutionOpen(!resolutionOpen)}
    style={{
      width: '46%',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: '#141110',
      borderRadius: 10,
      padding: 12,
    }}
  >
    <Text style={{ color: '#F5F0E8', fontSize: 13 }}>
      {resolution}
    </Text>

    <Ionicons
      name={resolutionOpen ? 'chevron-up' : 'chevron-down'}
      size={18}
      color="#C9A97F"
    />
  </TouchableOpacity>
</View>
{resolutionOpen && (
  <View
    style={{
          backgroundColor: '#181412',
      borderWidth: 1,
      borderColor: '#8C6A4E',
      borderRadius: 10,
      marginTop: 6,
      overflow: 'hidden',
    }}
  >
   {['720p', '1080p', '2K', '4K'].map(item => (
      <TouchableOpacity
        key={item}
        onPress={() => {
          setResolution(item);
          setResolutionOpen(false);
        }}
        style={{
          padding: 14,
          borderBottomWidth: 1,
          borderBottomColor: '#2B2420',
          flexDirection: 'row',
          justifyContent: 'space-between',
                    alignItems: 'center',
        }}
      >
        <Text style={{ color: '#F5F0E8', fontSize: 13 }}>
          {item}
        </Text>

        {resolution === item && (
          <Ionicons name="checkmark" size={18} color="#C9A97F" />
        )}
      </TouchableOpacity>
    ))}
  </View>
)}
<View
  style={{
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#181412',
    borderWidth: 1,
    borderColor: '#2B2420',
    borderRadius: 13,
    padding: 12,
    marginTop: 12,
  }}
>
<Ionicons
    name="speedometer-outline"
    size={25}
    color="#C9A97F"
    style={{ marginRight: 13 }}
  />
  
  <View style={{ flex: 1 }}>
    <Text style={{
      color: '#F5F0E8',
      fontSize: 14,
      fontWeight: 'bold',
    }}>
      Quadros por segundo
    </Text>
    <Text
  style={{
    color: '#A89A91',
    fontSize: 11,
    marginTop: 5,
  }}
>
  Velocidade da composição
</Text>
  </View>

  <TouchableOpacity
    onPress={() => setFpsOpen(!fpsOpen)}
    style={{
      width: '46%',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: '#141110',
      borderRadius: 10,
      padding: 12,
    }}
  >
    <Text style={{ color: '#F5F0E8', fontSize: 13 }}>
      {fps} FPS
    </Text>

    <Ionicons
      name={fpsOpen ? 'chevron-up' : 'chevron-down'}
      size={18}
      color="#C9A97F"
    />
  </TouchableOpacity>
  </View>

{fpsOpen && (
  <View
    style={{
      backgroundColor: '#181412',
      borderWidth: 1,
      borderColor: '#8C6A4E',
            borderRadius: 10,
      marginTop: 6,
      overflow: 'hidden',
    }}
  >
    {['24', '30', '60', '120'].map(item => (
      <TouchableOpacity
        key={item}
        onPress={() => {
          setFps(item);
          setFpsOpen(false);
        }}
        style={{
          padding: 14,
          borderBottomWidth: 1,
          borderBottomColor: '#2B2420',
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
      
<Text style={{ color: '#F5F0E8', fontSize: 13 }}>
          {item} FPS
        </Text>

        {fps === item && (
          <Ionicons name="checkmark" size={18} color="#C9A97F" />
        )}
      </TouchableOpacity>
    ))}
  </View>
)}
<View
  style={{
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#181412',
    borderWidth: 1,
    borderColor: '#2B2420',
    borderRadius: 13,
    padding: 12,
    marginTop: 12,
  }}
>
<Ionicons
  name="color-palette-outline"
  size={25}
  color="#C9A97F"
  style={{ marginRight: 13 }}
/>
  <View style={{ flex: 1 }}>
  <Text
    style={{
      color: '#F5F0E8',
      fontSize: 14,
            fontWeight: 'bold',
    }}
  >
    Plano de fundo
  </Text>

  <Text
    style={{
      color: '#A89A91',
      fontSize: 11,
      marginTop: 5,
    }}
  >
    Cor de fundo da composição
  </Text>
</View>

<TouchableOpacity
    onPress={() => setColorOpen(!colorOpen)}
    style={{
      width: '46%',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: '#141110',
      borderRadius: 10,
      padding: 12,
    }}
  >
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View
        style={{
          width: 19,
          height: 19,
          borderRadius: 5,
          backgroundColor:
            backgroundColor === 'transparent'
              ? '#181412'
              
                : backgroundColor,
          borderWidth: 1,
          borderColor: '#A9876D',
        }}
      />
      
      <Text style={{ color: '#F5F0E8', fontSize: 12 }}>
        {backgroundColor === 'transparent'
          ? 'TRANSP.'
          : backgroundColor === '#050505'
          ? 'PRETO'
          : backgroundColor === '#383838'
          ? 'CINZA'
          : backgroundColor === '#BDBDBD'
          ? 'CINZA CLARO'
          : backgroundColor === '#FFFFFF'
          ? 'BRANCO'
          : backgroundColor === '#27834A'
          ? 'VERDE'
          : backgroundColor === '#2864B4'
          ? 'AZUL'
          : 'PERSONALIZADA'}
      </Text>
    </View>
    <Ionicons
      name={colorOpen ? 'chevron-up' : 'chevron-down'}
      size={18}
      color="#C9A97F"
    />
  </TouchableOpacity>
</View>

{colorOpen && (
  <View
    style={{
      backgroundColor: '#181412',
      borderWidth: 1,
      borderColor: '#8C6A4E',
      borderRadius: 10,
      marginTop: 6,
      overflow: 'hidden',
    }}
  >
  {[
      { name: 'PRETO', value: '#050505' },
      { name: 'CINZA ESCURO', value: '#383838' },
      { name: 'CINZA CLARO', value: '#BDBDBD' },
      { name: 'BRANCO', value: '#FFFFFF' },
      { name: 'VERDE', value: '#27834A' },
      { name: 'AZUL', value: '#2864B4' },
            { name: 'TRANSPARENTE', value: 'transparent' },
      { name: 'PERSONALIZADA', value: 'custom' },
    ].map(item => (
      <TouchableOpacity
        key={item.value}
        onPress={() => {
          if (item.value === 'custom') {
            setCustomColorOpen(true);
          } else {
            setCustomColorOpen(false);
            changeBackgroundColor(item.value);
          }
          setColorOpen(false);
        }}
        style={{
          padding: 14,
          borderBottomWidth: 1,
          borderBottomColor: '#2B2420',
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
              >
        <Text style={{ color: '#F5F0E8', fontSize: 13 }}>
          {item.name}
        </Text>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          {item.value !== 'custom' && (
            <View
              style={{
                width: 20,
                height: 20,
                borderRadius: 5,
                backgroundColor:
                  item.value === 'transparent' ? '#181412' : item.value,
                borderWidth: 1,
                                borderColor: '#A9876D',
              }}
            />
          )}

          {((item.value === 'custom' && customColorOpen) ||
            (item.value !== 'custom' && backgroundColor === item.value)) && (
            <Ionicons name="checkmark" size={18} color="#C9A97F" />
          )}
        </View>
      </TouchableOpacity>
    ))}
  </View>
)}
{customColorOpen && (
  <ColorModal
    value={/^#[0-9A-Fa-f]{6}$/.test(customColor) ? customColor : '#050505'}
    saved={savedColors}
    onSave={saveFillColor}
    onPick={value => { setCustomColor(value); changeBackgroundColor(value); }}
    onClose={() => setCustomColorOpen(false)}
  />
)}
{/* CARTÃO DE COLABORAÇÃO */}
<View
  style={{
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#181412',
    borderWidth: 1,
    borderColor: '#2B2420',
    borderRadius: 12,
    padding: 15,
    marginTop: 24,
    gap: 13,
  }}
>
  <Ionicons name="people-outline" size={24} color="#C9A97F" />

  <View style={{ flex: 1 }}>
    <Text style={{ color: '#F5F0E8', fontSize: 12, fontWeight: 'bold' }}>
      COLABORAÇÃO
    </Text>
    <Text style={{ color: '#A89A91', fontSize: 10, marginTop: 5 }}>
      Crie projetos e compartilhe suas ideias.
    </Text>
  </View>

  <Ionicons name="chevron-forward" size={18} color="#A9876D" />
</View>

<TouchableOpacity
  onPress={createProject}
  style={{
  alignSelf: 'center',
  backgroundColor: '#C49A75',
  paddingVertical: 13,
  paddingHorizontal: 32,
  marginTop: 18,
  marginBottom: 5,
  borderRadius: 12,
}}
>
  <Text
    style={{
      color: '#141110',
      fontSize: 15,
      fontWeight: 'bold',
      letterSpacing: 0.5,
          }}
  >
    CRIAR PROJETO
  </Text>
</TouchableOpacity>
</ScrollView>
  );
    const previewRatio = () => {
  if (ratio === 'custom') {
    const width = Number(customWidth);
    const height = Number(customHeight);
        if (width > 0 && height > 0) {
      return width / height;
    }

    return 16 / 9;
  }

  if (ratio === '9:16') return 9 / 16;
  if (ratio === '1:1') return 1;
  if (ratio === '4:5') return 4 / 5;
  if (ratio === '21:9') return 21 / 9;

  return 16 / 9;
};

  const selBoxes = {};

  const editor = (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={s.editorHeader}>
        <TouchableOpacity onPress={() => setScreen('home')}>
          <Ionicons name="arrow-back" size={23} color={C.light} />
        </TouchableOpacity>

        <View style={{ flex: 1, marginLeft: 14 }}>
          <Text style={s.editorProjectName}>{projectName}</Text>
          <Text style={s.editorProjectInfo}>
            {resolution} · {fps} FPS · {ratio}
          </Text>
        </View>
        
        
        <TouchableOpacity
  onPress={() => setExportOpen(true)}
  style={s.exportButton}
>
          <Text style={s.exportButtonText}>EXPORTAR</Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity
  activeOpacity={1}
  onPress={() => {
    // com o painel de Ossos ou de Puppet aberto, tocar na prévia não desmarca a camada
    if (shapeSheet === 'bones' || shapeSheet === 'puppet') return;
    setSelectedLayerIds([]);
    setSelectedLayerId(null);
  }}
  style={s.previewContainer}
  >
        <View
          style={{ height: previewBox.h * Math.min(previewZoom, previewMaxW / previewBox.w), alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' }}
          onLayout={e => setPreviewMaxW(e.nativeEvent.layout.width || 360)}
        >
        <View
          style={[
            s.previewArea,
            
                        {
  aspectRatio: previewRatio(),
  width: previewRatio() > 1 ? '100%' : undefined,
  height: previewRatio() <= 1 ? 245 : undefined,
  backgroundColor,
  transform: [{ scale: Math.min(previewZoom, previewMaxW / previewBox.w) }],
}
]}
          nativeID="previewRoot"
          onLayout={e => {
            const { width: w, height: h } = e.nativeEvent.layout;
            if (w && h) setPreviewBox({ w, h });
          }}
        >

                    {/* Formas ativas aparecem sobre a pré-visualização. */}
          <View
            pointerEvents="none"
            style={[s.textOverlay, Platform.OS === 'web' && { zIndex: 'auto' }]}
            onLayout={event =>
              setOverlayW(event.nativeEvent.layout.width || 300)
            }
          >
            {[...composeLayers(stackLayers, stackLayers.map(layer => {
              if (layer.type !== 'shape') return renderMediaNode(layer);
              const k = overlayW / SHAPE_BASE;
              const pxShape = layer.px && (layer.shape === 'cruz' || layer.shape === 'multifoil');
              const animParams = pxShape
                ? (() => {
                    const inner = shapeVal(layer, 'innerR', 125);
                    const outer = Math.max(shapeVal(layer, 'outerR', 250), inner + 1);
                    return { ...layer, thickness: shapeVal(layer, 'thickness', 125), outerR: outer, innerR: inner };
                  })()
                : layer;
              const sbPx = layer.px && (layer.shape === 'selo' || layer.shape === 'balão');
              const sbParams = sbPx
                ? (() => {
                    const SD = SHAPE_DEFAULTS[layer.shape];
                    const o = { px: true };
                    ['corners', 'hole', 'spacing', 'tailW', 'tailX', 'tailY'].forEach(key => {
                      if (SD[key] !== undefined) o[key] = shapeVal(layer, key, SD[key]);
                    });
                    o.bw = Math.max(2, shapeVal(layer, 'width', SD.width));
                    o.bh = Math.max(2, shapeVal(layer, 'height', SD.height));
                    return o;
                  })()
                : null;
              const roundPx = layer.px && ROUND_PX_SHAPES.includes(layer.shape);
              const roundParams = roundPx
                ? (() => {
                    const RD = SHAPE_DEFAULTS[layer.shape];
                                        const o = { px: true, closed: layer.closed ?? RD.closed };
                    ROUND_PX_KEYS[layer.shape].forEach(key => {
                      o[key] = shapeVal(layer, key, RD[key]);
                    });
                    return o;
                  })()
                : null;
              const isMf = pxShape && layer.shape === 'multifoil';
              const isBalPx = sbPx && layer.shape === 'balão';
              const w = isBalPx
                              ? Math.max(2, Math.max(sbParams.bw / 2, Math.abs(sbParams.tailX)) * 2 * k)
                : roundPx
                ? Math.max(2, roundPxExtent(layer.shape, roundParams) * 2 * k)
                : isMf
                ? Math.max(2, animParams.outerR * 2 * k)
                : Math.max(2, shapeVal(layer, 'width', 500) * k);
              const h = isBalPx
                ? Math.max(2, Math.max(sbParams.bh / 2, Math.abs(sbParams.tailY)) * 2 * k)
                : roundPx || isMf
                ? w
                : Math.max(2, shapeVal(layer, 'height', 500) * k);
              const animSides = shapeVal(layer, 'sides');
              const animSharpness = STAR_SHAPES.includes(layer.shape)
                ? shapeVal(layer, 'sharpness', STAR_DEFAULTS[layer.shape].sharpness)
                : layer.sharpness;
              const animRotation = shapeVal(layer, 'rotation', 0);
              const selected = layer.id === selectedLayerId;
              const fillOf = buildFill(layer, (prop, fallback) => shapeVal(layer, prop, fallback));
              selBoxes[layer.id] = { w, h };

              if (POINT_SHAPES.includes(layer.shape)) {
                const D = SHAPE_DEFAULTS[layer.shape];
                const values = {
                  p1: shapeVal(layer, 'p1', D.p1),
                  p2: shapeVal(layer, 'p2', D.p2),
                  p3: shapeVal(layer, 'p3', D.p3),
                  p4: shapeVal(layer, 'p4', D.p4),
                  p5: shapeVal(layer, 'p5', D.p5),
                  lw: shapeVal(layer, 'lw', D.lw),
                  tw: shapeVal(layer, 'tw', D.tw),
                  hw: shapeVal(layer, 'hw', D.hw),
                  hl: shapeVal(layer, 'hl', D.hl),
                  closed: layer.closed ?? D.closed,
                };
                                  selBoxes[layer.id] = { point: true, values };
                

                return (
                  <View
                    key={layer.id}
                    pointerEvents="none"
                    style={{
                      ...StyleSheet.absoluteFillObject,
                      ...layerLook(layer, currentTime),
                      transform: tfTransform(layer, shapeVal),
                    }}
                  >
                    <PointShapeView
                      shape={layer.shape}
                      color={fillOf.color}
                      fillDefs={fillOf.defs}
                      fallbackColor={fillOf.fallback}
                      values={values}
                      ratio={previewRatio()}
                                      selected={false}
                    />
                  </View>
                );
              }

              return (
                <View
                  key={layer.id}
                  style={{
                    position: 'absolute',
                    left: '50%',
                    top: '50%',
                    width: w,
                    height: h,
                    marginLeft: -w / 2,
                    marginTop: -h / 2,
                                        ...layerLook(layer, currentTime),
                    transform: tfTransform(layer, shapeVal),
                  }}
                >
                  <ShapeFxView
                    fx={getFx(layer, (prop, fb) => shapeVal(layer, prop, fb))}
                    shape={layer.shape}
                    color={fillOf.color}
                                        fillDefs={fillOf.defs}
                    width={w}
                    height={h}
                    corners={shapeVal(layer, 'corners', layer.corners ?? 0) * k}
                    sides={animSides}
                    sharpness={animSharpness}
                    params={sbPx ? sbParams : roundPx ? roundParams : animParams}
                    k={k}
                  />

                                    {false && selected && !shapeDragging && (
                    <View pointerEvents="none" style={{ ...StyleSheet.absoluteFillObject, zIndex: 5 }}>
                      <View
                                              pointerEvents="none"
                        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderWidth: 1, borderColor: C.teal }}
                      />
                      {/* cantos (círculos) */}
                      {[
                        { top: -4, left: -4 },
                        { top: -4, right: -4 },
                        { bottom: -4, left: -4 },
                        { bottom: -4, right: -4 },
                      ].map((pos, index) => (
                        <View key={'c' + index} style={{ position: 'absolute', width: 8, height: 8, borderRadius: 4, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: C.teal, ...pos }} />
                      ))}
                      {/* meio dos lados (quadradinhos) */}
                                            {[
                        { top: -3, left: '50%', marginLeft: -3 },
                        { bottom: -3, left: '50%', marginLeft: -3 },
                        { left: -3, top: '50%', marginTop: -3 },
                        { right: -3, top: '50%', marginTop: -3 },
                      ].map((pos, index) => (
                        <View key={'m' + index} style={{ position: 'absolute', width: 6, height: 6, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: C.teal, ...pos }} />
                      ))}
                      {/* alças de rotação (em cima e embaixo) */}
                      {[{ top: -18 }, { bottom: -18 }].map((pos, index) => (
                        <View key={'r' + index} style={{ position: 'absolute', left: '50%', marginLeft: -3, width: 6, height: 6, borderRadius: 3, backgroundColor: '#FFFFFF', ...pos }} />
                      ))}
                      {/* centro */}
                      <View style={{ position: 'absolute', left: '50%', top: '50%', marginLeft: -3, marginTop: -3, width: 6, height: 6, borderWidth: 1, borderColor: '#E0A040' }} />
                    </View>
                  )}
                </View>
              );
            }), onMediaMask, Platform.OS !== 'web' && MaskedView ? {
              base: <View key="preview-base" pointerEvents="none" style={StyleSheet.absoluteFill} />,
              backgroundColor,
              time: currentTime,
            } : undefined, { time: currentTime, val: shapeVal, backgroundColor }), ...preloadLayers.map(l => renderMediaNode(l, true))]}
            {shapeSheet === 'effects' && !fxBrowser && stackLayers.filter(l => l.id === selectedLayerId && l.type !== 'shape').map(l => {
              const e = (l.effects || []).find(x => x.name === CA_NAME && !x.hidden);
              if (!e) return null;
              return (
                <RNView key="ca-target" pointerEvents="box-none" style={[StyleSheet.absoluteFill, { zIndex: 40, transform: tfTransform(l, shapeVal) }]}>
                  <CaTarget uri={l.uri} isVideo={l.type === 'video'} params={e.params}
                    scale={(shapeVal(l, 'scale', 100) / 100) || 1} angle={shapeVal(l, 'rotation', 0)} begin={beginShapeEdit}
                    set={patch => commitShapeLayers(layers.map(x => (x.id === l.id
                      ? { ...x, effects: x.effects.map(f => (f.id === e.id ? { ...f, params: { ...f.params, ...patch } } : f)) }
                      : x)))} />
                </RNView>
              );
            })}
                        {!shapeDragging && selectedLayerId && selBoxes[selectedLayerId] && visibleShapeLayers.some(l => l.id === selectedLayerId) && (
                                        <ShapeSelection
                                                        layer={visibleShapeLayers.find(l => l.id === selectedLayerId)}
                                                                        info={selBoxes[selectedLayerId]}
                                                                                        val={shapeVal}
                                                                                                        kp={overlayW / 1920}
                                                                                                                      />
                                                                                                                                  )}
          </View>

          {bonesOpen && (
            <BonesEditor
              bones={bonesList}
              time={currentTime}
              zoom={Math.min(previewZoom, previewMaxW / previewBox.w)}
              mode={boneMode}
              selId={boneSel}
              rootPt={boneRoot}
              look={boneLook}
              onTap={onBoneTap}
            />
          )}
          {bonesOpen && eyedrop && (
            <EyeDropperOverlay
              onCancel={() => setEyedrop(false)}
              onError={() => { setEyedrop(false); setEyedropMsg('Não foi possível ler essa imagem'); }}
              onPick={hex => {
                setBoneLook(l => ({ ...l, color: hex }));
                setBoneColors(list => (list.includes(hex) ? list : [...list, hex]));
                setEyedrop(false);
                setEyedropMsg('Cor guardada em Minhas cores');
              }}
            />
          )}
          {fxEyedrop && (
            <EyeDropperOverlay
              onCancel={() => setFxEyedrop(null)}
              onError={() => { setFxEyedrop(null); setEyedropMsg('Não foi possível ler essa imagem'); }}
              onPick={hex => { fxEyedrop(hex.toUpperCase()); setFxEyedrop(null); }}
            />
          )}
          {!!eyedropMsg && (
            <View pointerEvents="none" style={{ position: 'absolute', top: 6, left: 0, right: 0, alignItems: 'center', zIndex: 41 }}>
              <View style={{ backgroundColor: '#1C2540', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 }}>
                <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: 'bold' }}>{eyedropMsg}</Text>
              </View>
            </View>
          )}
          {puppetEditing && (
            <PuppetEditor
              layer={selectedLayer}
              time={currentTime}
              zoom={Math.min(previewZoom, previewMaxW / previewBox.w)}
              selId={pupSel}
              onSelect={setPupSel}
              onBegin={beginShapeEdit}
              onChange={fn => setPuppet(fn, false)}
            />
          )}

          {/* Textos ativos aparecem sobre a pré-visualização. */}
          <View
            pointerEvents="none"
            style={s.textOverlay}
          >
            {visibleTextLayers.map(layer => (
              <Text
                key={layer.id}
                style={[
                  s.previewText,
                  {
                    color: layer.color || layer.textColor || C.white,
                    fontSize: layer.fontSize || 28,
                                        opacity: (layer.opacity ?? 100) / 100,
                    transform: [
                      { scale: (layer.scale ?? 100) / 100 },
                      { rotate: `${layer.rotation ?? 0}deg` },
                    ],
                  },
                ]}
              >
                {layer.text || layer.name}
              </Text>
            ))}
          </View>
              </View>
        </View>
                    </TouchableOpacity>
      <PreviewHandle
        zoom={Math.min(previewZoom, previewMaxW / previewBox.w)}
        baseH={previewBox.h}
        maxZoom={Math.min(2, previewMaxW / previewBox.w)}
        onChange={setPreviewZoom}
        onEnd={z => AsyncStorage.setItem('dzx_preview_zoom', String(z)).catch(() => {})}
      />

      <View style={s.playbackControls}>

  <View style={s.historyControls}>

  <TouchableOpacity
    style={s.historyButton}
    onPress={undo}
    disabled={pastLayers.length === 0}
      >
    <Svg width={23} height={23} viewBox="0 0 24 24">
      <Path
        d="M18 17 C18 12 15 9 10 9 H5 M5 9 L10 4 M5 9 L10 14"
        stroke={pastLayers.length === 0 ? C.gray : C.light}
        strokeWidth={1.5}
                strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      
    </Svg>
  </TouchableOpacity>

  <TouchableOpacity
    style={s.historyButton}
    onPress={redo}
    disabled={futureLayers.length === 0}
  >
    <Svg width={23} height={23} viewBox="0 0 24 24">
      <Path
        d="M6 17 C6 12 9 9 14 9 H19 M19 9 L14 4 M19 9 L14 14"
        stroke={futureLayers.length === 0 ? C.gray : C.light}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      
    </Svg>
  </TouchableOpacity>

</View>

  <TouchableOpacity
    onPress={() => changeTime(-5)}
    style={s.transportButton}
  >
    <Ionicons name="play-back" size={22} color={C.light} />
  </TouchableOpacity>

  <TouchableOpacity
    onPress={() => setIsPlaying(value => !value)}
    style={s.playButton}
  >
    <Ionicons
      name={isPlaying ? 'pause' : 'play'}
      size={25}
      color={C.white}
    />
  </TouchableOpacity>

  <TouchableOpacity
    onPress={() => changeTime(5)}
    style={s.transportButton}
  >
    <Ionicons name="play-forward" size={22} color={C.light} />
  </TouchableOpacity>
  
  <TouchableOpacity
  ref={layerButtonRef}
  onPress={() => {
    if (!layerButtonRef.current) return;
    layerButtonRef.current.measureInWindow((x, y, w, h) => {
      setLayerAnchor({ x, y, w, h });
      setLayerMenuOpen(true);
    });
  }}
  style={s.transportButton}
>
  
  <Svg
  width={32}
  height={32}
  viewBox="0 0 32 32"
>
  <Path
    d="
      M19 3
      L29 8
      L19 13
      L9 8
      Z
      M9 13
            L19 18
      L29 13
      M9 18
      L19 23
      L29 18
      M4 18
      V25
      M0.5 21.5
      H7.5
    "
    stroke={C.light}
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    fill="none"
  />
</Svg>
</TouchableOpacity>
</View>

<View
  style={{
    alignItems: 'center',
    justifyContent: 'center',
    height: 30,
  }}
>
  <View
    style={{
      backgroundColor: '#050505',
      paddingHorizontal: 12,
      paddingVertical: 4,
      borderRadius: 5,
    }}
  >
    <Text style={s.timeText}>
      {formatTime(currentTime)}
    </Text>
  </View>
</View>

<View
  style={{ flex: 1, position: 'relative' }}
  onTouchStart={event => {
    timelineTap.current = clipTouchedRef.current
      ? null
      : { x: getTouchPoint(event).x, y: getTouchPoint(event).y };
    clipTouchedRef.current = false;
  }}
  onTouchEnd={event => {
    const tap = timelineTap.current;
        timelineTap.current = null;

    if (
      tap &&
      Math.abs(getTouchPoint(event).x - tap.x) < 8 &&
      Math.abs(getTouchPoint(event).y - tap.y) < 8
    ) {
      setSelectedLayerIds([]);
      setSelectedLayerId(null);
    }
  }}
>
  
<View
  {...timelinePan.panHandlers}
  onLayout={event => {
    setTimelineViewportWidth(event.nativeEvent.layout.width);
    setTimelineViewportHeight(event.nativeEvent.layout.height);
  }}
  style={[
    { flex: 1, overflow: 'hidden' },
    Platform.OS === 'web' ? { touchAction: 'none' } : null,
  ]}
>

  <View
    style={{
      position: 'absolute',
      left: 0,
      top: 0,
      width:
        timelineViewportWidth / 2 +
        Math.max(900, duration * ppsRef.current + 200),
      transform: [{ translateX: -currentTime * ppsRef.current }],
    }}
  >
    <View
      style={{
        width: timelineViewportWidth / 2 + Math.max(900, duration * ppsRef.current + 200),
        height: 34,
        flexDirection: 'row',
        position: 'relative',
      }}
    >
      <View style={{ width: timelineViewportWidth / 2 }} />

      {rulerTicks}

      
    </View> 
    
    <View
      style={{
        height:
          timelineViewportHeight > 0
            ? Math.max(0, timelineViewportHeight - RULER_H)
            : undefined,
        overflow: 'hidden',
      }}
    >
    <View
      style={{
        backgroundColor: '#0C0B0A',
        transform: [{ translateY: -trackScrollYClamped }],
      }}
                >
      {layers.length === 0 ? (
  null
) : (
        layers.map(layer => (
          <View
            key={layer.id}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              height: TRACK_ROW_H,
              zIndex: reorderingId === layer.id ? 50 : 0,
              backgroundColor:
                reorderingId === layer.id
                                  ? 'rgba(255,255,255,0.08)'
                  : 'transparent',
              transform:
                reorderingId === layer.id
                  ? [{ translateY: reorderDy }]
                  : [],
            }}
          >
            {/* Coluna da esquerda: segure ~0,4s e arraste para reordenar a trilha */}
            <View
              onTouchStart={event => {
                if (layer.locked) return;

                const index = layers.findIndex(
                  item => item.id === layer.id
                );

                const reorder = {
                  layerId: layer.id,
                  startY: getTouchPoint(event).y,
                  originalIndex: index,
                  lastIndex: index,
                  armed: false,
                };

                timelineReorder.current = reorder;

                clearTimeout(reorderPressTimer.current);
                reorderPressTimer.current = setTimeout(() => {
                  if (timelineReorder.current === reorder) {
                    reorder.armed = true;
                  }
                }, 400);
              }}
              onTouchMove={event => {
                const drag = timelineReorder.current;

                if (!drag || drag.layerId !== layer.id) return;

                const deltaY = getTouchPoint(event).y - drag.startY;

                // Moveu antes de segurar: é rolagem, não reordenação
                if (!drag.armed) {
                                  if (Math.abs(deltaY) > 8) {
                    clearTimeout(reorderPressTimer.current);
                    timelineReorder.current = null;
                  }
                  return;
                }
                
                const offset = Math.round(deltaY / TRACK_ROW_H);

                const targetIndex = Math.max(
                  0,
                  Math.min(layers.length - 1, drag.originalIndex + offset)
                );

                if (targetIndex !== drag.lastIndex) {
                  drag.lastIndex = targetIndex;
                  reorderLayer(layer.id, targetIndex);
                }
              }}
              onTouchEnd={() => {
                clearTimeout(reorderPressTimer.current);
                timelineReorder.current = null;
              }}
              onTouchCancel={() => {
                clearTimeout(reorderPressTimer.current);
                timelineReorder.current = null;
              }}
              style={{
                // Fixa na borda esquerda da tela (acompanha a rolagem)
                position: 'absolute',
                left: currentTime * ppsRef.current,
                top: 0,
                height: TRACK_ROW_H,
                width: 64,
                zIndex: 20,
                elevation: 20,
                backgroundColor: C.bg,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-around',
              }}
            >
              <TouchableOpacity
                onPress={() => toggleLayerVisibility(layer.id)}
              >
                <Ionicons
                  name={
                    layer.visible === false
                      ? 'eye-off-outline'
                      : 'eye-outline'
                  }
                  size={16}
                  color={C.gray}
                />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => toggleLayerLock(layer.id)}
              >
                <Ionicons
                  name={
                    layer.locked
                      ? 'lock-closed-outline'
                      : 'lock-open-outline'
                  }
                  size={16}
                  color={C.gray}
                />
              </TouchableOpacity>
            </View>
            <View
  style={{
    width: timelineViewportWidth / 2,
  }}
/>

            <View
              style={{
                width: Math.max(900, duration * ppsRef.current + 200),
                height: 34,
                justifyContent: 'center',
                                backgroundColor: 'transparent',
              }}
            >
              {/* Clip da camada */}
              <View
  onTouchStart={event => clipTouchStart(event, layer)}
  onTouchMove={event => clipTouchMove(event, layer)}
  onTouchEnd={() => clipTouchEnd(layer)}
  onTouchCancel={clipTouchCancel}
  style={{
    position: 'absolute',
    left: layer.start * ppsRef.current,
    width: Math.max(4, layer.duration * ppsRef.current),
        height: 34,
        borderRadius: 6,
    marginHorizontal: 1,
    backgroundColor: selectedLayerIds.includes(layer.id)
      ? C.accent
      : layer.type === 'video'
        ? '#493329'
        : layer.type === 'image'
          ? '#3B302B'
          : layer.type === 'text'
            ? '#40352F'
            : layer.type === 'audio'
              ? '#49402D'
              : '#34302D',
    borderWidth: selectedLayerIds.includes(layer.id) ? 2 : 1,
    borderColor: selectedLayerIds.includes(layer.id)
      ? C.teal
      : C.line,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 0,
    opacity:
      layer.visible === false
        ? 0.35
        : isDraggingLayer &&
            timelineDrag.current &&
            timelineDrag.current.armed &&
            timelineDrag.current.layerId === layer.id
          ? 0.7
          : 1,
  }}
>
<View
  style={{
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 4,
    borderTopLeftRadius: 6,
    overflow: 'hidden',
    borderBottomLeftRadius: 6,
    backgroundColor:
      layer.type === 'video'
        ? '#D5A98B'
        : layer.type === 'image'
          ? '#C6A995'
          : layer.type === 'text'
            ? '#E8D5C4'
            : layer.type === 'audio'
              ? '#D9BD79'
              : '#B9B0AA',
  }}
/>

{(layer.type === 'image' && layer.uri) || (layer.type === 'video' && videoThumbnails[layer.uri]) ? (
  <View
  pointerEvents="none"
    style={{
      position: 'absolute',
      left: 0,
      top: 0,
      width: '100%',
      height: '100%',
      flexDirection: 'row',
      overflow: 'hidden',
    }}
  >
      {Array.from({
      length: Math.ceil(
        Math.max(4, layer.duration * ppsRef.current) / 56
      ),
    }).map((_, index) => (
      layer.type === 'video' ? (
        <ExpoImage
          key={index}
          source={thumbSource(videoThumbnails[layer.uri])}
          style={{ width: 56, height: '100%' }}
          contentFit="cover"
        />
      ) : (
        <Image
          key={index}
          source={{ uri: layer.uri }}
          style={{
            width: 56,
            height: '100%',
          }}
          resizeMode="cover"
        />
      )
    ))}
  </View>
) : (
  <Ionicons
    name={
      layer.type === 'text'
        ? 'text-outline'
        : layer.type === 'video'
          ? 'videocam-outline'
          : layer.type === 'audio'
            ? 'musical-notes-outline'
            : layer.type === 'bone'
              ? 'git-commit-outline'
              : 'shapes-outline'
    }
    size={15}
    color={C.light}
  />
)}
{(layer.type === 'shape' || layer.type === 'bone' || Object.keys(layer.keyframes || {}).some(k => k.startsWith('fx:'))) && layer.keyframes
  ? (() => {
      const clipW = Math.max(4, layer.duration * ppsRef.current);
      const sel = selectedLayerIds.includes(layer.id);
      return kfColumnsOf(layer)
        .filter(t => t >= -0.001 && t <= layer.duration + 0.001)
        .slice(0, 300)
        .map((t, idx) => {
          const x = (t / Math.max(layer.duration, 0.01)) * clipW;
          const active = !!kfDrag && sel && Math.abs(kfDrag.t - t) <= 0.001;
          return (
            <View
              key={idx}
              pointerEvents={sel ? 'auto' : 'none'}
              onTouchStart={e => kfTouchStart(e, layer, t)}
              onTouchMove={e => kfTouchMove(e, layer)}
              onTouchEnd={e => kfTouchEnd(e, layer)}
              onTouchCancel={kfTouchCancel}
              style={{
                position: 'absolute',
                top: 0,
                height: 34,
                width: 22,
                left: Math.min(Math.max(0, clipW - 22), Math.max(0, x - 11)),
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <View
                style={{
                  width: active ? 11 : 9,
                  height: active ? 11 : 9,
                  transform: [{ rotate: '45deg' }],
                  backgroundColor: active ? C.teal : C.white,
                  borderWidth: 0.5,
                  borderColor: C.line,
                }}
              />
            </View>
          );
        });
    })()
  : null}
        {selectedLayerIds.includes(layer.id) && !layer.locked ? (
<>
<View
  onTouchStart={event => {
    event.stopPropagation();
    timelineDrag.current = null;
    timelineReorder.current = null;
    loadSourceDuration(layer);
    timelineResize.current = { layerId: layer.id, side: 'left', trim: { ...layer }, startX: getTouchPoint(event).x, originalDuration: layer.duration };
    setIsDraggingLayer(true);
  }}
  onTouchMove={event => {
    const resize = timelineResize.current;
    if (!resize || resize.layerId !== layer.id || resize.side !== 'left') return;
    const deltaX = getTouchPoint(event).x - resize.startX;
    trimLayerStart(resize.trim, deltaX / ppsRef.current);
  }}
  onTouchEnd={() => { timelineResize.current = null; setIsDraggingLayer(false); }}
  onTouchCancel={() => { timelineResize.current = null; setIsDraggingLayer(false); }}
  style={{
    position: 'absolute', left: -22, top: -2, bottom: -2, width: 20, zIndex: 5,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: C.card, borderWidth: 2, borderColor: C.light,
    borderTopLeftRadius: 10, borderBottomLeftRadius: 10,
    borderTopRightRadius: 3, borderBottomRightRadius: 3,
  }}
>
  <Ionicons name="chevron-back" size={15} color={C.light} />
</View>
<View
  onTouchStart={event => {
    event.stopPropagation();
    timelineDrag.current = null;
    timelineReorder.current = null;
    loadSourceDuration(layer);
    timelineResize.current = { layerId: layer.id, side: 'right', startX: getTouchPoint(event).x, originalDuration: layer.duration };
    setIsDraggingLayer(true);
  }}
  onTouchMove={event => {
    const resize = timelineResize.current;
    if (!resize || resize.layerId !== layer.id || resize.side !== 'right') return;
    const deltaX = getTouchPoint(event).x - resize.startX;
    resizeLayerTo(layer.id, resize.originalDuration + deltaX / ppsRef.current);
  }}
  onTouchEnd={() => { timelineResize.current = null; setIsDraggingLayer(false); }}
  onTouchCancel={() => { timelineResize.current = null; setIsDraggingLayer(false); }}
  style={{
    position: 'absolute', right: -22, top: -2, bottom: -2, width: 20, zIndex: 5,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: C.card, borderWidth: 2, borderColor: C.light,
    borderTopRightRadius: 10, borderBottomRightRadius: 10,
    borderTopLeftRadius: 3, borderBottomLeftRadius: 3,
  }}
>
  <Ionicons name="chevron-forward" size={15} color={C.light} />
</View>
</>
) : null}
</View>
            </View>

            {/* Alça ≡ fixa na borda direita: arraste para cima/baixo para trocar a trilha */}
    <View
      onTouchStart={event => {
        if (layer.locked) return;

        event.stopPropagation();

        clearTimeout(clipPressTimer.current);
        clearTimeout(reorderPressTimer.current);
                timelineDrag.current = null;
        timelineResize.current = null;

        const index = layers.findIndex(item => item.id === layer.id);
        
        timelineReorder.current = {
          layerId: layer.id,
          startY: getTouchPoint(event).y,
          originalIndex: index,
          lastIndex: index,
                    armed: true,
        };

        setReorderDy(0);
        setReorderingId(layer.id);
      }}
      onTouchMove={event => {
        const drag = timelineReorder.current;

        if (!drag || drag.layerId !== layer.id) return;

        event.stopPropagation();

        const dy = getTouchPoint(event).y - drag.startY;
        const offset = Math.round(dy / TRACK_ROW_H);

        const targetIndex = Math.max(
          0,
          Math.min(layers.length - 1, drag.originalIndex + offset)
        );

        if (targetIndex !== drag.lastIndex) {
          drag.lastIndex = targetIndex;
          reorderLayer(layer.id, targetIndex);
        }

        // A trilha acompanha o dedo mesmo depois de trocar de posição
        setReorderDy(
          dy - (drag.lastIndex - drag.originalIndex) * TRACK_ROW_H
        );
      }}
      onTouchEnd={event => {
        event.stopPropagation();
        timelineReorder.current = null;
        setReorderingId(null);
        setReorderDy(0);
      }}
      onTouchCancel={() => {
        timelineReorder.current = null;
        setReorderingId(null);
        setReorderDy(0);
      }}
      style={{
        position: 'absolute',
        // Fixa na borda direita da tela (compensa o deslocamento da timeline)
        left: currentTime * ppsRef.current + timelineViewportWidth - 34,
        top: 0,
        width: 34,
        height: TRACK_ROW_H,
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 20,
      }}
    >
      <Ionicons name="reorder-three" size={22} color={C.gray} />
    </View>
          </View>
        ))
      )}
    </View>
    </View>
  </View>
</View>

<View
  pointerEvents="none"
  style={{
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: timelineViewportWidth / 2 - 1,
        width: 2,
    zIndex: 30,
    alignItems: 'center',
  }}
>
    <View style={s.playheadIndicator} />
</View>

{kfDrag && (
  <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 40 }}>
    <View style={{ alignItems: 'center', marginTop: 2 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: '#14100D',
          borderRadius: 10,
          borderWidth: 1,
          borderColor: C.line,
          paddingHorizontal: 10,
          paddingVertical: 3,
        }}
      >
        <FillKeyframeIcon size={14} />
        <Text style={{ color: C.white, fontSize: 11, marginLeft: 5, marginRight: 12 }}>
          {fmtS(kfDrag.t) + ' (' + ((kfDrag.t / Math.max(kfDrag.dur, 0.01)) * 100).toFixed(1).replace('.', ',') + '%)'}
        </Text>
        <Ionicons name="swap-horizontal" size={14} color={C.light} />
        <Text style={{ color: C.white, fontSize: 11, marginLeft: 5 }}>{fmtOff(kfDrag.t - kfDrag.t0)}</Text>
      </View>
    </View>
    <View
      style={{
        position: 'absolute',
        top: 22,
        left: timelineViewportWidth / 2 + (kfDrag.start + kfDrag.t - currentTime) * ppsRef.current - 8,
        width: 16,
        height: 16,
        borderRadius: 3,
        backgroundColor: C.white,
        transform: [{ rotate: '45deg' }],
      }}
    />
  </View>
)}

<View
  style={{
    position: 'absolute',
    right: 6,
    bottom: 6,
    zIndex: 40,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(20,16,13,0.92)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.line,
  }}
>
  <TouchableOpacity onPress={() => applyTlZoom(tlZoom / 1.6)} style={{ padding: 7 }}>
    <Ionicons name="remove" size={16} color={C.light} />
  </TouchableOpacity>
  <Text style={{ color: C.white, fontSize: 11, minWidth: 40, textAlign: 'center' }}>
    {Math.round(tlZoom * 100) + '%'}
  </Text>
  <TouchableOpacity onPress={() => applyTlZoom(tlZoom * 1.6)} style={{ padding: 7 }}>
    <Ionicons name="add" size={16} color={C.light} />
  </TouchableOpacity>
</View>

</View>
        
      
         <View style={[s.toolsHeader, { marginTop: 'auto' }]}>
  <Text style={s.sectionTitle}>ESTÚDIO CRIATIVO</Text>
</View>

<View
  style={{
    flexDirection: 'row',
    paddingHorizontal: 7,
    paddingVertical: 10,
    gap: 6,
    backgroundColor: '#100B09',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#8C6A4E',
  }}
>
  {[
    ...(selectedLayer && selectedLayer.type === 'shape'
      ? [{ id: 'editshape', label: 'EDITAR FORMA', icon: 'shapes-outline' }]
      : []),
    { id: 'add', label: 'ADICIONAR', icon: 'add-circle-outline' },
    { id: 'upscale', label: 'UPSCALE', icon: 'diamond-outline' },
    { id: 'captions', label: 'LEGENDAS', icon: 'chatbox-ellipses-outline' },
    { id: 'removebg', label: 'REMOVER BG', icon: 'scan-outline' },
    { id: 'colorize', label: 'COLORIZAR', icon: 'color-palette-outline' },
  ].map(item => (
    <TouchableOpacity
      key={item.id}
      onPress={() => {
  if (item.id === 'editshape') {
    setEditShapeOpen(true);
  } else if (item.id === 'add') {
    setAddPanelOpen(true);
  } else if (item.id === 'captions') {
      setShowTextInput(true);
  } else if (item.id === 'colorize') {
    setSelectedTool('effects');
  } else {
    Alert.alert(
      item.label,
      'Esta ferramenta será implementada na próxima etapa.'
    );
  }
}}
      style={{
        flex: 1,
        minWidth: 0,
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 8,
        paddingHorizontal: 2,
        borderRadius: 9,
        backgroundColor: '#211711',
        borderWidth: 1,
        borderColor: '#8C6A4E',
      }}
    >
      <Ionicons
        name={item.icon}
        size={21}
        color="#C9A97F"
      />
      <Text
        style={{
          color: '#E8D4C5',
          fontSize: 8,
          fontWeight: 'bold',
          marginTop: 7,
          textAlign: 'center',
        }}
        numberOfLines={1}
      >
        {item.label}
      </Text>
    </TouchableOpacity>
))}
</View>

      
      {editShapeOpen && selectedLayer && selectedLayer.type === 'shape' && (
        <EditShapeSheet
          layer={selectedLayer}
          val={(prop, fallback) => shapeVal(selectedLayer, prop, fallback)}
          kfStateOf={kfStateOf}
          onClose={() => {
            setEditShapeOpen(false);
            setSidesOpen(false);
          }}
          onStart={startShapeDrag}
          onEnd={endShapeDrag}
          setProp={setShapeProp}
          setProps={setShapeProps}
          toggleKfs={toggleShapeKeyframes}
        />
      )}

      {false && editShapeOpen && selectedLayer && selectedLayer.type === 'shape' && (
        <View
          style={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
            backgroundColor: C.sheet,
            borderTopLeftRadius: 22,
            borderTopRightRadius: 22,
            borderWidth: 1,
            borderColor: '#2B2420',
            paddingBottom: 24,
            overflow: 'hidden',
            zIndex: 60,
            elevation: 60,
          }}
        >
          <StripeBand />
          <PanelHeader
            title="EDITAR FORMA"
            onClose={() => {
              setEditShapeOpen(false);
              setSidesOpen(false);
            }}
          />
          
          <ScrollView
            style={{ maxHeight: 330 }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
          {POINT_SHAPES.includes(selectedLayer.shape) ? (
            (() => {
              const L = selectedLayer;
              const D = SHAPE_DEFAULTS[L.shape];
              const pad = (key, label) => (
                <PointPad
                  key={key}
                  label={label}
                  value={shapeVal(L, key, D[key])}
                  onStart={startShapeDrag}
                  onEnd={endShapeDrag}
                  onChange={v => setShapeProp(key, v)}
                  kfState={kfStateOf(L, key)}
                  onKeyframe={() => toggleShapeKeyframe(key, D[key])}
                />
              );
              const slider = (key, label, max) => (
                <ShapeSlider
                  key={key}
                  label={label}
                  value={shapeVal(L, key, D[key])}
                  min={1}
                  max={max}
                  onStart={startShapeDrag}
                  onEnd={endShapeDrag}
                  onChange={v => setShapeProp(key, v)}
                  kfState={kfStateOf(L, key)}
                  onKeyframe={() => toggleShapeKeyframe(key, D[key])}
                />
              );
              const closedOn = L.closed ?? D.closed;

              if (L.shape === 'linha') {
                return <>{pad('p1', 'Ponto 1')}{pad('p2', 'Ponto 2')}</>;
              }
              if (L.shape === 'linhalarga') {
                return <>{pad('p1', 'Ponto inicial')}{pad('p2', 'Ponto final')}{slider('lw', 'Largura', 1000)}</>;
              }
              if (L.shape === 'seta') {
                return (
                  <>
                    {pad('p1', 'Ponto inicial')}
                    {pad('p2', 'Ponto final')}
                    {slider('tw', 'Largura da cauda', 600)}
                    {slider('hw', 'Largura da ponta', 800)}
                    {slider('hl', 'Comprimento da ponta', 1000)}
                  </>
                );
              }
              return (
                <>
                                  {pad('p1', 'Ponto 1')}
                  {pad('p2', 'Ponto 2')}
                  {pad('p3', 'Ponto 3')}
                  {(POINT_KEYS[L.shape] || []).slice(3).map((key, i) => pad(key, `Ponto ${i + 4}`))}
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, marginTop: 14 }}>
                    <Text style={{ color: C.white, fontSize: 13 }}>Fechado</Text>
                                        <TouchableOpacity
                      activeOpacity={0.7}
                      onPress={() => {
                        beginShapeEdit();
                        setShapeProp('closed', !closedOn);
                      }}
                                            style={{ width: 46, height: 26, borderRadius: 13, backgroundColor: closedOn ? C.teal : C.surface2, justifyContent: 'center', paddingHorizontal: 3 }}
                    >
                      <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: C.white, alignSelf: closedOn ? 'flex-end' : 'flex-start' }} />
                    </TouchableOpacity>
                  </View>
                </>
              );
            })()
          ) : (
          <>
          {selectedLayer.px && (selectedLayer.shape === 'cruz' || selectedLayer.shape === 'selo' || selectedLayer.shape === 'balão') && (
            <PointPad
              label="Tamanho"
              value={{
                x: shapeVal(selectedLayer, 'width', 500),
                y: shapeVal(selectedLayer, 'height', 500),
              }}
              onStart={startShapeDrag}
              onEnd={endShapeDrag}
              onChange={v => setShapeProps({ width: Math.max(10, v.x), height: Math.max(10, v.y) })}
              kfState={kfStateOf(selectedLayer, 'width')}
              onKeyframe={() => toggleShapeKeyframes([['width', 500], ['height', 500]])}
            />
          )}
          {selectedLayer.px && selectedLayer.shape === 'balão' && (
            <PointPad
              label="Cauda"
              value={{
                x: shapeVal(selectedLayer, 'tailX', SHAPE_DEFAULTS['balão'].tailX),
                y: shapeVal(selectedLayer, 'tailY', SHAPE_DEFAULTS['balão'].tailY),
              }}
              onStart={startShapeDrag}
              onEnd={endShapeDrag}
              onChange={v => setShapeProps({ tailX: v.x, tailY: v.y })}
              kfState={kfStateOf(selectedLayer, 'tailX')}
              onKeyframe={() =>
                toggleShapeKeyframes([
                  ['tailX', SHAPE_DEFAULTS['balão'].tailX],
                  ['tailY', SHAPE_DEFAULTS['balão'].tailY],
                ])
              }
            />
          )}
          {!selectedLayer.px && (
          <>
          <ShapeSlider
            label="Largura"
                        value={shapeVal(selectedLayer, 'width', 500)}
            min={10}
            max={2000}
            onStart={startShapeDrag}
            onEnd={endShapeDrag}
            onChange={value => setShapeProp('width', value)}
            kfState={kfStateOf(selectedLayer, 'width')}
            onKeyframe={() => toggleShapeKeyframe('width', 500)}
          />
          <ShapeSlider
            label="Altura"
            value={shapeVal(selectedLayer, 'height', 500)}
            min={10}
            max={2000}
            onStart={startShapeDrag}
            onEnd={endShapeDrag}
            onChange={value => setShapeProp('height', value)}
            kfState={kfStateOf(selectedLayer, 'height')}
                        onKeyframe={() => toggleShapeKeyframe('height', 500)}
          />
          </>
          )}
          {(POLY_SHAPES.includes(selectedLayer.shape) ||
            STAR_SHAPES.includes(selectedLayer.shape) ||
            selectedLayer.shape === 'multifoil') && (
            <View style={{ paddingHorizontal: 16, marginTop: 14 }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <Text style={{ color: C.white, fontSize: 13 }}>
                  {selectedLayer.shape === 'multifoil' ? 'Pontas' : 'Lados'}
                </Text>
                <KeyframeButton
                  state={kfStateOf(selectedLayer, 'sides')}
                  onPress={() =>
                    toggleShapeKeyframe('sides', defaultSidesOf(selectedLayer.shape))
                  }
                />
              </View>

              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => setSidesOpen(open => !open)}
                style={{
                  marginTop: 6,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  backgroundColor: C.card,
                  borderWidth: 1,
                  borderColor: C.line,
                  borderRadius: 10,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                }}
              >
                <Text style={{ color: C.light, fontSize: 14, fontWeight: 'bold' }}>
                  {shapeVal(selectedLayer, 'sides', defaultSidesOf(selectedLayer.shape))}
                </Text>
                <Ionicons
                  name={sidesOpen ? 'chevron-up' : 'chevron-down'}
                  size={18}
                  color={C.gray}
                />
              </TouchableOpacity>

              {sidesOpen && (
                <View
                                  style={{
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    gap: 6,
                    marginTop: 8,
                  }}
                >
                  {Array.from({ length: selectedLayer.shape === 'multifoil' ? 18 : 14 }, (_, index) => index + 3).map(
                    count => {
                      const current =
                        shapeVal(
                          selectedLayer,
                          'sides',
                          defaultSidesOf(selectedLayer.shape)
                        ) === count;

                      return (
                        <TouchableOpacity
                          key={count}
                          activeOpacity={0.7}
                          onPress={() => {
                            beginShapeEdit();
                            setShapeProp('sides', count);
                                                        setSidesOpen(false);
                          }}
                          style={{
                            width: 40,
                            height: 34,
                            borderRadius: 8,
                            alignItems: 'center',
                            justifyContent: 'center',
                            backgroundColor: current ? C.tealDeep : C.card,
                            borderWidth: 1,
                            borderColor: current ? C.teal : C.line,
                          }}
                        >
                          <Text style={{ color: C.white, fontSize: 13 }}>
                            {count}
                          </Text>
                        </TouchableOpacity>
                      );
                    }
                  )}
                </View>
              )}
            </View>
          )}
          {STAR_SHAPES.includes(selectedLayer.shape) && (
            <ShapeSlider
              label="Agudez das pontas"
              value={shapeVal(
                selectedLayer,
                'sharpness',
                STAR_DEFAULTS[selectedLayer.shape].sharpness
              )}
              min={0.05}
              max={0.95}
              step={0.01}
              decimals={2}
              onStart={startShapeDrag}
              onEnd={endShapeDrag}
              onChange={value => setShapeProp('sharpness', value)}
                            kfState={kfStateOf(selectedLayer, 'sharpness')}
              onKeyframe={() =>
                toggleShapeKeyframe(
                  'sharpness',
                  STAR_DEFAULTS[selectedLayer.shape].sharpness
                )
              }
            />
          )}
          {RECT_SHAPES.includes(selectedLayer.shape) && (
            <ShapeSlider
              label="Cantos"
              value={selectedLayer.corners ?? 0}
              min={0}
              max={Math.max(
                1,
                Math.round(
                  Math.min(
                    selectedLayer.width ?? 500,
                    selectedLayer.height ?? 500
                  ) / 2
                )
              )}
                            onStart={startShapeDrag}
            onEnd={endShapeDrag}
              onChange={value => setShapeProp('corners', value)}
            />
          )}
          {((selectedLayer.px ? PARAM_SLIDERS_PX[selectedLayer.shape] : PARAM_SLIDERS[selectedLayer.shape]) || []).map(ctl => {
            if (ctl.hideWhenClosed && (selectedLayer.closed ?? PARAM_DEFAULTS[selectedLayer.shape].closed)) {
              return null;
            }
            if (ctl.toggle) {
              const on = selectedLayer[ctl.key] ?? PARAM_DEFAULTS[selectedLayer.shape][ctl.key];
              return (
                <View
                  key={ctl.key}
                  style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, marginTop: 14 }}
                >
                  <Text style={{ color: C.white, fontSize: 13 }}>{ctl.label}</Text>
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={() => {
                      beginShapeEdit();
                      setShapeProp(ctl.key, !on);
                    }}
                    style={{ width: 46, height: 26, borderRadius: 13, backgroundColor: on ? C.teal : C.surface2, justifyContent: 'center', paddingHorizontal: 3 }}
                  >
                    <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: C.white, alignSelf: on ? 'flex-end' : 'flex-start' }} />
                  </TouchableOpacity>
                </View>
              );
            }
            return (
              <ShapeSlider
                key={ctl.key}
                label={ctl.label}
                                value={
                  ctl.kf
                    ? shapeVal(selectedLayer, ctl.key, SHAPE_DEFAULTS[selectedLayer.shape][ctl.key])
                    : selectedLayer[ctl.key] ?? PARAM_DEFAULTS[selectedLayer.shape][ctl.key]
                }
                min={ctl.min}
                                max={ctl.max}
                unit={ctl.unit || ''}
                step={ctl.step || 1}
                decimals={ctl.decimals || 0}
                onStart={startShapeDrag}
            onEnd={endShapeDrag}
                onChange={value => setShapeProp(ctl.key, value)}
                kfState={ctl.kf ? kfStateOf(selectedLayer, ctl.key) : 'none'}
                onKeyframe={
                  ctl.kf
                    ? () => toggleShapeKeyframe(ctl.key, SHAPE_DEFAULTS[selectedLayer.shape][ctl.key])
                    : undefined
                }
              />
            );
          })}
          <ShapeSlider
            label={selectedLayer.shape === 'multifoil' ? 'Ângulo' : 'Ângulo da forma'}
            value={shapeVal(selectedLayer, 'rotation', 0)}
            min={-180}
            max={180}
            decimals={2}
            unit="°"
            onStart={startShapeDrag}
            onEnd={endShapeDrag}
            onChange={value => setShapeProp('rotation', value)}
            kfState={kfStateOf(selectedLayer, 'rotation')}
            onKeyframe={() => toggleShapeKeyframe('rotation', 0)}
          />
          </>
          )}
          </ScrollView>
        </View>
      )}

      {/* ---------- Painel FORMA SELECIONADA ---------- */}
      {isShapeLayer && !addPanelOpen && !editShapeOpen && !shapeSheet && (
        <View
          style={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
            backgroundColor: C.sheet,
            borderTopLeftRadius: 22,
            borderTopRightRadius: 22,
            borderWidth: 1,
            borderColor: '#2B2420',
            paddingBottom: 12,
            overflow: 'hidden',
            zIndex: 55,
            elevation: 55,
          }}
        >
          <View style={{ alignSelf: 'center', width: 44, height: 4, borderRadius: 2, backgroundColor: '#4A3C33', marginTop: 8 }} />

          <View style={{ paddingHorizontal: 12, paddingTop: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <TouchableOpacity onPress={closeShapePanel} activeOpacity={0.7} style={{ width: 36, height: 40, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="close" size={22} color={C.light} />
              </TouchableOpacity>
              <ShapeMiniButton
                style={{ width: 48 }}
                onPress={() => Alert.alert('Velocidade', 'Esta ferramenta será implementada na próxima etapa.')}
              >
                <Ionicons name="speedometer-outline" size={22} color={C.orange} />
              </ShapeMiniButton>

              <View
                style={{
                  flex: 1,
                  flexDirection: 'row',
                  height: 40,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: '#2E251D',
                  backgroundColor: C.card,
                  overflow: 'hidden',
                }}
              >
                {[
                  ['left', 'align-horizontal-left'],
                  ['center', 'align-horizontal-center'],
                  ['right', 'align-horizontal-right'],
                ].map(([mode, icon], index) => (
                  <TouchableOpacity
                    key={mode}
                    activeOpacity={0.75}
                    onPress={() => alignSelectedShape(mode)}
                    style={{
                      flex: 1,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderLeftWidth: index ? 1 : 0,
                      borderLeftColor: '#2E251D',
                    }}
                  >
                    <MaterialCommunityIcons name={icon} size={22} color={C.orange} />
                  </TouchableOpacity>
                ))}
              </View>

              <ShapeMiniButton style={{ width: 48 }} disabled>
                <Ionicons name="volume-high-outline" size={20} color={C.gray} />
              </ShapeMiniButton>
              <ShapeMiniButton style={{ width: 48 }} onPress={removeSelectedLayer}>
                <Ionicons name="trash-outline" size={20} color={C.teal} />
              </ShapeMiniButton>
            </View>

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
              {[
                ['fill', 'Cor e preenchimento', 'color-fill-outline'],
                ['border', 'Borda e sombra', 'browsers-outline'],
                ['opacity', 'Mistura e opacidade', 'water-outline'],
              ].map(([id, label, icon]) => (
                <ShapeToolCard
                  key={id}
                  icon={icon}
                  label={label}
                  active={shapeTool === id}
                  onPress={() => openShapeTool(id, label)}
                />
              ))}
            </View>

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
              {[
                              ['transform', 'Mover e transformar', 'move-outline', 1],
                ['edit', 'Editar forma', 'shapes-outline', 1],
                ['animate', 'Animar', 'star-outline', 1],
                ['effects', 'Efeitos', 'sparkles-outline', 1],
              ].map(([id, label, icon, flex]) => (
                <ShapeToolCard
                  key={id}
                  icon={icon}
                  label={label}
                  flex={flex}
                  active={shapeTool === id}
                  onPress={() => openShapeTool(id, label)}
                />
              ))}
            </View>
          </View>
        </View>
      )}

      {/* ---------- Painel FOTO / VÍDEO / GRUPO / NULO ---------- */}
      {hasToolPanel && !isShapeLayer && !addPanelOpen && !editShapeOpen && !shapeSheet && (
        <View
          style={{
            position: 'absolute',
            bottom: 0,
            left: 0,
            right: 0,
            backgroundColor: C.sheet,
            borderTopLeftRadius: 22,
            borderTopRightRadius: 22,
            borderWidth: 1,
            borderColor: '#2B2420',
            paddingBottom: 12,
            overflow: 'hidden',
            zIndex: 55,
            elevation: 55,
          }}
        >
          <View style={{ alignSelf: 'center', width: 44, height: 4, borderRadius: 2, backgroundColor: '#4A3C33', marginTop: 8 }} />

          <View style={{ paddingHorizontal: 12, paddingTop: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <TouchableOpacity onPress={closeShapePanel} activeOpacity={0.7} style={{ width: 36, height: 40, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="close" size={22} color={C.light} />
              </TouchableOpacity>
              <ShapeMiniButton
                style={{ width: 48 }}
                onPress={() => Alert.alert('Velocidade', 'Esta ferramenta será implementada na próxima etapa.')}
              >
                <Ionicons name="speedometer-outline" size={22} color={C.orange} />
              </ShapeMiniButton>

              <View
                style={{
                  flex: 1,
                  flexDirection: 'row',
                  height: 40,
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: '#2E251D',
                  backgroundColor: C.card,
                  overflow: 'hidden',
                }}
              >
                {[
                  ['before', 'Dividir e apagar antes', 'align-horizontal-left'],
                  ['split', 'Dividir', 'align-horizontal-center'],
                  ['after', 'Dividir e apagar depois', 'align-horizontal-right'],
                ].map(([mode, label, icon], index) => (
                  <TouchableOpacity
                    key={mode}
                    activeOpacity={0.75}
                    onPress={() => cutSelectedLayer(mode)}
                    style={{
                      flex: 1,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderLeftWidth: index ? 1 : 0,
                      borderLeftColor: '#2E251D',
                    }}
                  >
                    <MaterialCommunityIcons name={icon} size={22} color={C.orange} />
                  </TouchableOpacity>
                ))}
              </View>

              <ShapeMiniButton
                style={{ width: 48 }}
                disabled={selectedLayer.type !== 'video'}
                onPress={() => Alert.alert('Volume', 'Esta ferramenta será implementada na próxima etapa.')}
              >
                <Ionicons name="volume-high-outline" size={20} color={selectedLayer.type === 'video' ? C.orange : C.gray} />
              </ShapeMiniButton>
              <ShapeMiniButton style={{ width: 48 }} onPress={removeSelectedLayer}>
                <Ionicons name="trash-outline" size={20} color={C.teal} />
              </ShapeMiniButton>
            </View>

            {(MEDIA_TOOLS[selectedLayer.type] || MEDIA_TOOLS.other).map((row, rowIndex) => (
              <View key={rowIndex} style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                {row.map(([id, label, icon]) => (
                  <ShapeToolCard
                    key={id}
                    icon={icon}
                    label={label}
                    active={shapeTool === id}
                    onPress={() => openMediaTool(id, label)}
                  />
                ))}
              </View>
            ))}
          </View>
        </View>
      )}

      <EffectsBrowser visible={fxBrowser} onClose={() => setFxBrowser(false)} onPick={pickEffect} onPeek={setFxPeek}>
        {fxPeek === G3_NAME || fxPeek === AL_NAME || fxPeek === CG_NAME || fxPeek === LUT_NAME || fxPeek === AR_NAME || fxPeek === CZ_NAME || fxPeek === DV_NAME || fxPeek === BC_NAME || fxPeek === BB_NAME || fxPeek === B5_NAME || fxPeek === B2_NAME || fxPeek === B3_NAME || fxPeek === B4_NAME || fxPeek === VB_NAME || fxPeek === BCC_NAME || fxPeek === BN_NAME ? <AlPeek name={fxPeek} layer={selectedLayer} onClose={() => setFxPeek(null)} onApply={temp => { setFxPeek(null); pickEffect(fxPeek, temp); }} />
          : fxPeek ? <FxPeek name={fxPeek} layer={selectedLayer} onClose={() => setFxPeek(null)} onApply={temp => { setFxPeek(null); pickEffect(fxPeek, temp); }} /> : null}
      </EffectsBrowser>

      {/* ---------- Folha: Efeitos ---------- */}
      {hasToolPanel && shapeSheet === 'effects' && !fxBrowser && (
        <EffectsSheet
          savedColors={savedColors}
          onSaveColor={saveFillColor}
          onEyedrop={pickEyedrop}
          layer={selectedLayer}
          clipboard={fxClipboard}
          onCopy={setFxClipboard}
          width={overlayW}
          onChange={setLayerEffects}
          time={shapeT(selectedLayer)}
          onFxKf={(effectId, id, value) => {
            if (id === '__easing') {
              const i = FILL_EASINGS.findIndex(([m]) => m === (selectedLayer.effEasing || 'linear'));
              beginShapeEdit();
              commitShapeLayers(layers.map(l => (l.id === selectedLayerId ? { ...l, effEasing: FILL_EASINGS[(i + 1) % FILL_EASINGS.length][0] } : l)));
              return;
            }
            const key = fxKfKey(effectId, id), t = shapeT(selectedLayer);
            beginShapeEdit();
            commitShapeLayers(layers.map(l => {
              if (l.id !== selectedLayerId) return l;
              if (kfIndexAt(l, key, t) < 0) return withKf(l, key, t, value);
              const next = withoutKf(l, key, t);
              // tirou o último: o valor atual fica fixo
              return hasKf(next, key) ? next : { ...next, effects: next.effects.map(e => (e.id === effectId ? { ...e, params: { ...e.params, [id]: value } } : e)) };
            }));
          }}
          onBeginEdit={beginShapeEdit}
          onParams={(id, patch) => commitShapeLayers(layers.map(l => {
            if (l.id !== selectedLayerId) return l;
            const t = shapeT(selectedLayer), fixed = {};
            let next = l;
            // controle animado grava no keyframe do instante; os outros, no efeito
            Object.entries(patch).forEach(([k, v]) => {
              if (hasKf(l, fxKfKey(id, k))) next = withKf(next, fxKfKey(id, k), t, v);
              else fixed[k] = v;
            });
            return { ...next, effects: next.effects.map(e => (e.id === id ? { ...e, params: { ...e.params, ...fixed } } : e)) };
          }))}
          onApplyPreset={(effects, kfs) => {
            beginShapeEdit();
            commitShapeLayers(layers.map(l => (l.id === selectedLayerId ? { ...l, effects, keyframes: { ...(l.keyframes || {}), ...kfs } } : l)));
          }}
          onAdd={() => setFxBrowser(true)}
          onClose={() => setShapeSheet(null)}
        />
      )}

      {/* ---------- Folha: Animar ---------- */}
      {hasToolPanel && shapeSheet === 'animate' && (
        <AnimatePanel
          layer={selectedLayer}
          width={overlayW}
          onClose={() => setShapeSheet(null)}
          onApply={(kfs, anim, live, fresh) => {
              if (!live) beginShapeEdit();
                commitShapeLayers(
                    layers.map(l => (l.id === selectedLayerId ? { ...l, keyframes: kfs, anim } : l))
                      );
                        if (live) return;
                          const times = [];
          
            Object.values(fresh).forEach(list => (list || []).forEach(k => times.push(k.t)));
            if (times.length) {
              const lo = Math.min(...times);
              const hi = Math.max(...times);
              const span = Math.max(hi - lo, 0.3);
              applyTlZoom((timelineViewportWidth * 0.5) / (span * PIXELS_PER_SECOND));
              setTimelineTime((selectedLayer.start || 0) + (lo + hi) / 2);
            }
          }}
        />
      )}

      {/* ---------- Folha: Cor e preenchimento ---------- */}
      {selectedLayer && selectedLayer.type === 'shape' && shapeSheet === 'fill' && (
        <FillPanel
          layer={selectedLayer}
          val={(prop, fallback) => shapeVal(selectedLayer, prop, fallback)}
          kfStateOf={kfStateOf}
          onClose={() => setShapeSheet(null)}
          begin={beginShapeEdit}
          setProp={setShapeProp}
          setProps={setShapeProps}
          toggleKfs={toggleShapeKeyframes}
                    projectColors={Array.from(
            new Set(
              layers
                .filter(l => l.id !== selectedLayerId)
                .flatMap(l => [l.color, l.gradC1, l.gradC2])
                .filter(c => /^#[0-9A-Fa-f]{6}$/.test(c || ''))
                .map(c => c.toUpperCase())
            )
          )}
          savedColors={savedColors}
          onSaveColor={saveFillColor}
          onPickImage={pickFillImage}
          onDefaultColor={setShapeColor}
          onEyedrop={pickEyedrop}
        />
      )}

      {/* ---------- Folha: Borda e sombra ---------- */}
      {selectedLayer && selectedLayer.type === 'shape' && shapeSheet === 'border' && (
        <BorderPanel
          layer={selectedLayer}
          val={(prop, fallback) => shapeVal(selectedLayer, prop, fallback)}
          kfStateOf={kfStateOf}
          onClose={() => setShapeSheet(null)}
          begin={beginShapeEdit}
          setProp={setShapeProp}
          setProps={setShapeProps}
          toggleKfs={toggleShapeKeyframes}
          projectColors={Array.from(
            new Set(
              layers
                .flatMap(l => [l.color, l.gradC1, l.gradC2, l.strokeColor, l.shColor])
                .filter(c => /^#[0-9A-Fa-f]{6}$/.test(c || ''))
                .map(c => c.toUpperCase())
            )
          )}
          savedColors={savedColors}
          onSaveColor={saveFillColor}
          onEyedrop={pickEyedrop}
        />
      )}

      {/* ---------- Folha: Opacidade e mesclagem ---------- */}
            {hasToolPanel && shapeSheet === 'opacity' && (
                      <BlendOpacitySheet
                                layer={selectedLayer}
                                          onClose={() => setShapeSheet(null)}
                                                    onStart={startShapeDrag}
                                                              onEnd={endShapeDrag}
                                                                        setProp={setShapeProp}
                                                                                />
                                                                                      )}
            

      {/* ---------- Folha: Ossos ---------- */}
      {bonesOpen && (
        <BonesSheet
          initialView={boneView}
          bones={bonesList}
          layers={layers}
          time={currentTime}
          selId={boneSel}
          mode={boneMode}
          hasRoot={!!boneRoot}
          attachOpen={boneAttachOpen}
          look={boneLook}
          setLook={setBoneLook}
          customColors={boneColors}
          setCustomColors={setBoneColors}
          onEyedrop={pickEyedrop}
          onClose={() => { setShapeSheet(null); setBoneMode(null); setBoneRoot(null); }}
          onDraw={() => { setBoneMode('draw'); setBoneRoot(null); setBoneSel(null); }}
          onDone={() => { setBoneMode(null); setBoneRoot(null); }}
          onCreate={() => addBone({})}
          onChild={() => { if (boneSel) addBone({ parent: boneSel, angle: 0, length: 120 }); }}
          onSelect={setBoneSel}
          onDelete={deleteBone}
          onProp={setBoneProp}
          onKf={toggleBoneKf}
          kfStateOf={kfStateOf}
          onEasing={cycleBoneEasing}
          easingLabel={(FILL_EASINGS.find(([e]) => e === ((bonesList.find(b => b.id === boneSel) || {}).tfEasing || 'linear')) || FILL_EASINGS[0])[1]}
          onAttachToggle={() => setBoneAttachOpen(v => !v)}
          onAttach={attachToBone}
          onDetach={detachFromBone}
          begin={beginShapeEdit}
        />
      )}

      {/* ---------- Folha: Puppet ---------- */}
      {puppetEditing && (
        <PuppetSheet
          layer={selectedLayer}
          time={currentTime}
          selId={pupSel}
          onSelect={setPupSel}
          onClose={() => setShapeSheet(null)}
          setPuppet={setPuppet}
          begin={beginShapeEdit}
        />
      )}

      {/* ---------- Folha: Movimentação e transformação ---------- */}
      {hasToolPanel && shapeSheet === 'transform' && (
        <TransformSheet
          layer={selectedLayer}
          val={(prop, fallback) => shapeVal(selectedLayer, prop, fallback)}
          kfStateOf={kfStateOf}
          onClose={() => setShapeSheet(null)}
          onStart={startShapeDrag}
          onEnd={endShapeDrag}
          setProp={setShapeProp}
          setProps={setShapeProps}
          toggleKfs={toggleShapeKeyframes}
        />
      )}

      {addPanelOpen && (
  <>
    {/* Fundo escurecido: tocar fecha a folha */}
    <TouchableOpacity
      activeOpacity={1}
      onPress={() => setAddPanelOpen(false)}
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: 'rgba(0,0,0,0.4)',
        zIndex: 49,
        elevation: 49,
      }}
    />

    <View
      style={{
        position: 'absolute',
        bottom: 0,
        left: 0,
        right: 0,
        height: '66%',
        backgroundColor: '#141110',
        borderTopLeftRadius: 22,
                borderTopRightRadius: 22,
        borderWidth: 1,
                borderColor: '#2B2420',
        zIndex: 50,
        elevation: 50,
      }}
    >
      {/* Alça */}
      <View style={{ alignItems: 'center', paddingTop: 8 }}>
              <View
          style={{
            width: 36,
            height: 4,
            borderRadius: 2,
            backgroundColor: '#2B2420',
          }}
        />
      </View>

      {/* Cabeçalho */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 16,
          paddingTop: 8,
          paddingBottom: 12,
        }}
      >
        <Text style={{ color: '#F5F0E8', fontSize: 18, fontWeight: 'bold' }}>
          Adicionar
        </Text>

        <TouchableOpacity
          onPress={() => setAddPanelOpen(false)}
          activeOpacity={0.7}
          style={{
            width: 36,
            height: 36,
            borderRadius: 18,
            backgroundColor: '#241A15',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="close" size={20} color="#C9A97F" />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
      >
        {/* Ações principais */}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {[
            { id: 'Mídia', icon: 'images-outline' },
            { id: 'Áudio', icon: 'musical-note-outline' },
            { id: 'Texto', icon: 'text-outline' },
          ].map(item => {
            const active = addCategory === item.id;

            return (
              <TouchableOpacity
                key={item.id}
                activeOpacity={0.7}
                onPress={() => {
                  if (item.id === 'Texto') {
                    setAddPanelOpen(false);
                    setShowTextInput(true);
                  } else {
                    setAddCategory(item.id);
                  }
                }}
                style={{
                  flex: 1,
                  alignItems: 'center',
                  backgroundColor: active ? '#3A2B22' : '#241A15',
                  borderWidth: 1,
                  borderColor: active ? '#C9A97F' : '#2B2420',
                  borderRadius: 14,
                  paddingVertical: 12,
                }}
              >
                <View
                  style={{
                    width: 40,
                    height: 40,
                                        borderRadius: 20,
                    backgroundColor: '#3A2B22',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Ionicons name={item.icon} size={22} color="#C9A97F" />
                </View>

                <Text style={{ color: '#F5F0E8', fontSize: 13, marginTop: 8 }}>
                  {item.id}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Outras categorias */}
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 8,
            marginTop: 12,
            marginBottom: 18,
          }}
        >
          {[
            { id: 'Forma', icon: 'shapes-outline' },
            { id: 'Elemento', icon: 'flower-outline' },
            { id: 'Templates', icon: 'sparkles-outline' },
            { id: 'Desenhar', icon: 'pencil-outline' },
            { id: 'Ajuste', icon: 'options-outline' },
            { id: 'Nulo', icon: 'scan-outline' },
                      ].map(chip => {
            const active = addCategory === chip.id;

            return (
              <TouchableOpacity
                key={chip.id}
                activeOpacity={0.7}
                onPress={() => setAddCategory(chip.id)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  paddingVertical: 8,
                  paddingHorizontal: 12,
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: active ? '#C9A97F' : '#2B2420',
                  backgroundColor: active ? '#C9A97F' : 'transparent',
                }}
              >
                <Ionicons
                  name={chip.icon}
                                    size={16}
                  color={active ? '#141110' : '#C9A97F'}
                />
                <Text
                  style={{
                    color: active ? '#141110' : '#F5F0E8',
                    fontSize: 13,
                  }}
                >
                  {chip.id}
                </Text>
                              </TouchableOpacity>
            );
          })}
        </View>

        {addCategory === 'Mídia' ? (
          <>
            {/* Título + filtro */}
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 10,
              }}
            >
              <Text
                style={{ color: '#F5F0E8', fontSize: 16, fontWeight: 'bold' }}
              >
                Biblioteca
              </Text>

              <View
                style={{
                  flexDirection: 'row',
                  backgroundColor: '#241A15',
                  borderRadius: 10,
                  padding: 3,
                  width: 190,
                }}
              >
                {['Tudo', 'Imagem', 'Vídeo'].map(filter => (
                  <TouchableOpacity
                    key={filter}
                    onPress={() => setLibraryFilter(filter)}
                    style={{
                      flex: 1,
                      alignItems: 'center',
                      paddingVertical: 7,
                      borderRadius: 8,
                      backgroundColor:
                        libraryFilter === filter ? '#C9A97F' : 'transparent',
                    }}
                  >
                    <Text
                      style={{
                        color: libraryFilter === filter ? '#141110' : '#C9A98F',
                        fontSize: 12,
                        fontWeight: libraryFilter === filter ? 'bold' : 'normal',
                      }}
                    >
                      {filter}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
                        {/* Grade: células de importar + mídias */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {libraryFilter !== 'Vídeo' && (
                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={() => importLayerMedia('image')}
                                    style={{
                    width: '30%',
                    aspectRatio: 1,
                    borderRadius: 10,
                    borderWidth: 1,
                    borderStyle: 'dashed',
                    borderColor: '#8A6A55',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Ionicons name="image-outline" size={24} color="#C9A97F" />
                  <Text style={{ color: '#F5F0E8', fontSize: 12, marginTop: 4 }}>
                    + Foto
                  </Text>
                </TouchableOpacity>
              )}

              {libraryFilter !== 'Imagem' && (
                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={() => importLayerMedia('video')}
                  style={{
                    width: '30%',
                    aspectRatio: 1,
                    borderRadius: 10,
                    borderWidth: 1,
                    borderStyle: 'dashed',
                    borderColor: '#8A6A55',
                    alignItems: 'center',
                                        justifyContent: 'center',
                                      }}
                >
                  <Ionicons name="videocam-outline" size={24} color="#C9A97F" />
                  <Text style={{ color: '#F5F0E8', fontSize: 12, marginTop: 4 }}>
                    + Vídeo
                  </Text>
                </TouchableOpacity>
              )}
              
              {mediaLibrary.filter(item =>
  libraryFilter === 'Tudo' ||
  (libraryFilter === 'Imagem' && item.type === 'image') ||
  (libraryFilter === 'Vídeo' && item.type === 'video')
).map(item => (          <TouchableOpacity
  key={item.id}
  onPress={() => {
    setMedia({
      uri: item.uri,
      type: item.type,
      name: item.name,
    });

    addLayer(
      item.type,
      item.name,
      {
        uri: item.uri,
        mediaKey: item.mediaKey,
        mediaType: item.type,
                duration: item.duration || 5,
      }
    );
  }}
  style={{
    width: '30%',
    aspectRatio: 1,
    backgroundColor: '#2B2420',
    borderRadius: 10,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  }}
>
            {item.type === 'image' ? (
              <Image
                source={{ uri: item.uri }}
                style={{ width: '100%', height: '100%' }}
                resizeMode="cover"
              />
            ) : (
              
                <View
    style={{
      width: '100%',
      height: '100%',
      alignItems: 'center',
      justifyContent: 'center',
    }}
  >
    {videoThumbnails[item.id] || videoThumbnails[item.uri] ? (
  <ExpoImage
    source={thumbSource(videoThumbnails[item.id] || videoThumbnails[item.uri])}
    style={{ width: '100%', height: '100%' }}
    contentFit="cover"
  />
) : (
  <Ionicons name="videocam" size={30} color="#C9A97F" />
)}
    <View
      style={{
        position: 'absolute',
        bottom: 5,
        right: 5,
        backgroundColor: '#141110',
        paddingHorizontal: 6,
        paddingVertical: 3,
        borderRadius: 5,
      }}
    >
      <Text style={{ color: '#F5F0E8', fontSize: 10 }}>
        {`${String(Math.floor((item.duration || 0) / 60)).padStart(2, '0')}:${String(Math.floor((item.duration || 0) % 60)).padStart(2, '0')}`}
      </Text>
    </View>
  </View>
)}

          </TouchableOpacity>
        ))}
            </View>

            {mediaLibrary.length === 0 && (
              <Text
                style={{
                  color: '#A9876D',
                  fontSize: 12,
                  textAlign: 'center',
                  marginTop: 16,
                }}
              >
                Importe uma foto ou vídeo para começar.
              </Text>
            )}
          </>
                  ) : addCategory === 'Áudio' ? (
          <>
      <TouchableOpacity
        onPress={importAudio}
        style={{
          backgroundColor: '#2B2420',
          borderRadius: 12,
          padding: 15,
          alignItems: 'center',
          marginBottom: 15,
        }}
      >
        <Ionicons
          name="cloud-upload-outline"
          size={26}
          color="#C9A97F"
        />
        <Text style={{
          color: '#F5F0E8',
          fontSize: 13,
          marginTop: 6,
        }}>
          Importar áudio
        </Text>
      </TouchableOpacity>

      {audioLibrary.length > 0 ? (
        audioLibrary.map(item => (
<TouchableOpacity
  key={item.id}
  onPress={() => {
    addLayer(
      'audio',
      item.name,
      {
        uri: item.uri,
        mediaKey: item.mediaKey,
        mediaType: 'audio',
        duration: item.duration || 5,
      }
    );
  }}
  style={{
      flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2B2420',
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
  }}
>
  <Ionicons
    name="musical-note"
        size={23}
    color="#C9A97F"
  />
  <Text
    numberOfLines={1}
    style={{
      color: '#F5F0E8',
      fontSize: 13,
      marginLeft: 10,
      flex: 1,
    }}
  >
    {item.name}
  </Text>
  <Ionicons
    name="add-circle-outline"
    size={21}
    color="#C9A97F"
  />
</TouchableOpacity>
        ))
      ) : (
        <Text style={{
          color: '#92847C',
          fontSize: 12,
          textAlign: 'center',
          marginTop: 12,
        }}>
          Seus áudios aparecerão aqui
        </Text>
      )}

          </>
        ) : addCategory === 'Forma' ? (
          <>
            <View
              style={{
                              flexDirection: 'row',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                rowGap: 8,
              }}
            >
              {SHAPE_OPTIONS.map(option => {
                const active = selectedShape === option.id;
                                return (
                  <TouchableOpacity
                    key={option.id}
                    activeOpacity={0.7}
                    onPress={() => {
                      setSelectedShape(option.id);
                      setAddPanelOpen(false);
                      addLayer('shape', option.label, {
                        shape: option.id,
                        color: shapeColor,
                        ...(SHAPE_DEFAULTS[option.id] || SHAPE_FALLBACK),
                      });
                    }}
                    style={{
                      width: '18%',
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: active ? '#3A2B22' : '#241A15',
                                            borderWidth: 1,
                      borderColor: active ? '#C9A97F' : '#2B2420',
                      borderRadius: 10,
                      paddingTop: 8,
                      paddingBottom: 7,
                      minHeight: 70,
                    }}
                  >
                    <Svg width={34} height={34} viewBox="0 0 100 100">
                      <Path
                        d={SHAPE_PATHS[option.id]}
                        fill="#C9A97F"
                        rotation={SHAPE_ICON_ROTATION[option.id] || 0}
                        origin="50, 50"
                      />
                    </Svg>

                    <Text
                      numberOfLines={1}
                      style={{
                        color: '#F5F0E8',
                        fontSize: 10,
                        marginTop: 4,
                        fontWeight: '500',
                        textAlign: 'center',
                      }}
                    >
                      {option.label}
                    </Text>
                  </TouchableOpacity>
                                  );
              })}
            </View>

            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                marginTop: 16,
                              }}
            >
              <Text style={{ color: '#C9A98F', fontSize: 12, width: 36 }}>
                Cor
              </Text>

              <ColorField
                style={{ flex: 1 }}
                value={shapeColor}
                saved={savedColors}
                onSave={saveFillColor}
                onEyedrop={pickEyedrop}
                onPick={color => {
                  setShapeColor(color);
                  if (selectedLayer && selectedLayer.type === 'shape') {
                    updateLayers(previous => previous.map(layer => (layer.id === selectedLayer.id ? { ...layer, color } : layer)));
                  }
                }}
              />
            </View>

            <Text style={{ color: '#A9876D', fontSize: 12, marginTop: 14 }}>
              Toque numa forma para colocá-la na timeline. O painel FORMA SELECIONADA abre em seguida.
            </Text>
          </>
        ) : (
          <View style={{ alignItems: 'center', paddingVertical: 28 }}>
            <Ionicons
              name={
                {
                  Elemento: 'flower-outline',
                  Templates: 'sparkles-outline',
                  Desenhar: 'pencil-outline',
                  Ajuste: 'options-outline',
                  Nulo: 'scan-outline',
                }[addCategory] || 'construct-outline'
              }
              size={34}
              color="#C9A97F"
            />

            <Text
              style={{
                color: '#F5F0E8',
                fontSize: 15,
                fontWeight: 'bold',
                marginTop: 10,
              }}
            >
              {addCategory} em breve
            </Text>

            <Text
              style={{
                color: '#A9876D',
                fontSize: 12,
                textAlign: 'center',
                marginTop: 4,
              }}
            >
              Essa área ainda está sendo preparada.
            </Text>
          </View>
        )}
      </ScrollView>
    </View>
  </>
)}


      


{layers.some(l => l.id === depthLayerId) && (
  <DepthSheet
    key={depthLayerId}
    layer={layers.find(l => l.id === depthLayerId)}
    onClose={() => setDepthLayerId(null)}
    fx={layers.some(m => m.id === layers.find(l => l.id === depthLayerId).depthMapId)
      ? { ...DEPTH_FX, ...layers.find(l => l.id === depthLayerId).depthFx } : null}
    onFx={change => {
      beginShapeEdit();
      commitShapeLayers(layers.map(l => (l.id === depthLayerId ? { ...l, depthFx: { ...DEPTH_FX, ...l.depthFx, ...change } } : l)));
    }}
    onUse={uri => {
      const index = layers.findIndex(l => l.id === depthLayerId);
      const source = layers[index];
      const map = { ...source, id: 'depth-' + Date.now(), uri, name: 'Profundidade', visible: false, depthOf: source.id };
      delete map.effects;
      delete map.puppet;
      delete map.mediaKey;
      delete map.depthMapId;
      delete map.depthFx;
      const next = layers.map(l => (l.id === source.id ? { ...l, depthMapId: map.id, depthFx: { ...DEPTH_FX } } : l));
      next.splice(index, 0, map);
      updateLayers(next.filter(l => l.id !== source.depthMapId));
    }}
  />
)}

{layerMenuOpen && (() => {
  const chosen = layers.filter(l => selectedLayerIds.includes(l.id) && l.type !== 'bone');
  const count = chosen.length;
  const newId = () => String(Date.now()) + Math.random().toString(36).slice(2, 7);
  const insert = list => {
    if (!list.length) return;
    updateLayers([...list, ...layers]);
    setSelectedLayerIds(list.map(l => l.id));
    setSelectedLayerId(list[0].id);
    setDuration(previous => Math.max(previous, ...list.map(l => (l.start || 0) + (l.duration || 0))));
  };
  const paste = () => {
    const first = Math.min(...layerClipboard.map(l => l.start || 0));
    insert(layerClipboard.map(l => ({ ...l, id: newId(), start: currentTime + (l.start || 0) - first })));
  };
  const pasteStyle = () => {
    const source = layerClipboard[0];
    const style = {};
    ['opacity', 'blendMode', 'effects', 'scale', 'rotation', 'x', 'y'].forEach(key => {
      if (source[key] !== undefined) style[key] = source[key];
    });
    updateLayers(layers.map(l => (chosen.some(c => c.id === l.id) && !l.locked ? { ...l, ...style } : l)));
  };
  const canReplace = count === 1 && !chosen[0].locked && (chosen[0].type === 'image' || chosen[0].type === 'video');
  const items = [
    ['scan-outline', 'Selecionar todas as camadas', layers.length > 0, () => {
      setSelectedLayerIds(layers.map(l => l.id));
      setSelectedLayerId(layers[0].id);
    }],
    ['copy-outline', `Duplicar ${count} camadas`, count > 0, () => insert(chosen.map(l => ({ ...l, id: newId() })))],
    ['documents-outline', `Copiar ${count} camadas`, count > 0, () => setLayerClipboard(chosen), '(incluindo estilo)'],
    ['clipboard-outline', `Colar ${layerClipboard.length} camadas`, layerClipboard.length > 0, paste],
    ['color-fill-outline', 'Colar estilo', layerClipboard.length > 0 && count > 0, pasteStyle],
    ['swap-horizontal-outline', 'Substituir mídia', canReplace, replaceLayerMedia],
  ];
  // acima do botão quando cabe; senão, abaixo. Borda direita alinhada ao botão
  const menuPosition = () => {
    if (!layerAnchor || !layerArea) return { opacity: 0 };
    const height = items.length * 44 + 14;
    const above = layerAnchor.y - layerArea.y - height - 4;
    const top = above >= 0 ? above : layerAnchor.y - layerArea.y + layerAnchor.h + 4;
    const left = layerAnchor.x - layerArea.x + layerAnchor.w - 240;
    return {
      top: Math.max(8, Math.min(top, layerArea.h - height - 8)),
      left: Math.max(8, Math.min(left, layerArea.w - 248)),
    };
  };
  return (
    <View
      ref={layerOverlayRef}
      collapsable={false}
      onLayout={() => layerOverlayRef.current && layerOverlayRef.current.measureInWindow((x, y, w, h) => setLayerArea({ x, y, w, h }))}
      style={[StyleSheet.absoluteFill, { zIndex: 60, elevation: 60 }]}
    >
      <TouchableOpacity activeOpacity={1} style={StyleSheet.absoluteFill} onPress={() => setLayerMenuOpen(false)} />
      <View style={{ position: 'absolute', ...menuPosition(), width: 240, paddingVertical: 6, borderRadius: 8, backgroundColor: C.panel, borderWidth: 1, borderColor: C.line }}>
        {items.map(([icon, label, enabled, run, sub]) => (
          <TouchableOpacity
            key={icon}
            disabled={!enabled}
            onPress={() => { setLayerMenuOpen(false); run(); }}
            style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingHorizontal: 14, opacity: enabled ? 1 : 0.4 }}
          >
            <Ionicons name={icon} size={19} color={C.light} />
            <View style={{ flex: 1, marginLeft: 14 }}>
              <Text style={{ color: C.white, fontSize: 13 }}>{label}</Text>
              {sub ? <Text style={{ color: C.gray, fontSize: 11 }}>{sub}</Text> : null}
            </View>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
})()}

</View>

);
const projectsScreen = (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        contentContainerStyle={pj.content}
        showsVerticalScrollIndicator={false}
      >
              <TopGlow />
        <View style={pj.header}>
          <Text style={pj.brand}>
            DZX <Text style={{ color: C.sand }}>MOTION</Text>
          </Text>

          <TouchableOpacity
            style={pj.avatar}
            onPress={() => setHomeTab('profile')}
          >
            <Text style={pj.avatarText}>D</Text>
          </TouchableOpacity>
        </View>

        {selectMode ? (
          <View style={pj.selectBar}>
                      <Text style={pj.selectCount}>
              {selectedProjectIds.length} selecionado(s)
            </Text>
                        <View style={{ flexDirection: 'row', gap: 8 }}>
              <TouchableOpacity style={pj.selectBtn} onPress={cancelSelect}>
                <Text style={pj.selectBtnText}>Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[pj.selectBtn, { borderColor: C.red }]}
                disabled={selectedProjectIds.length === 0}
                onPress={() => deleteProjects(selectedProjectIds)}
              >
                <Text style={[pj.selectBtnText, { color: C.red }]}>
                  Excluir
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <>
            <Text style={pj.title}>Seus projetos</Text>
            <Text style={pj.subtitle}>Continue de onde você parou.</Text>

            <View style={pj.actionsRow}>
              <TouchableOpacity style={pj.newButton} onPress={newProject}>
  <View
    pointerEvents="none"
    style={{ position: 'absolute', top: 3, left: 3, right: 3, bottom: 3, borderRadius: 11, borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(33,20,15,0.55)' }}
  />
  <Ionicons name="add" size={22} color="#21140F" />
  <Text style={pj.newButtonText}>Novo projeto</Text>
</TouchableOpacity>

              <TouchableOpacity
                style={pj.squareButton}
                onPress={() => setProjectFilter('Recentes')}
              >
                <Ionicons name="time-outline" size={22} color={C.bandage} />
              </TouchableOpacity>

              <TouchableOpacity
                style={pj.squareButton}
                onPress={importAsProject}
              >
                <Ionicons
                  name="download-outline"
                  size={22}
                  color={C.bandage}
                />
              </TouchableOpacity>
            </View>
          </>
        )}
        
        <View style={pj.chipsRow}>
          {['Tudo', 'Recentes', 'Favoritos'].map(filter => (
            <TouchableOpacity
              key={filter}
              onPress={() => setProjectFilter(filter)}
              style={[pj.chip, projectFilter === filter && pj.chipOn]}
            >
              <Text
                style={[
                  pj.chipText,
                  projectFilter === filter && pj.chipTextOn,
                ]}
              >
                {filter}
                              </Text>
            </TouchableOpacity>
          ))}

          <View style={{ flex: 1 }} />

          <TouchableOpacity
            style={pj.viewButton}
            onPress={() =>
              setViewMode(mode => (mode === 'grid' ? 'list' : 'grid'))
            }
          >
                      <Ionicons
                          name={viewMode === 'grid' ? 'list-outline' : 'grid-outline'}
              size={20}
              color={C.bandage}
            />
          </TouchableOpacity>
        </View>

        {shownProjects.length === 0 ? (
          <View style={pj.empty}>
            <Ionicons name="folder-open-outline" size={34} color={C.sand} />
            <Text style={pj.emptyTitle}>Nenhum projeto aqui</Text>
            <Text style={pj.emptyText}>
              {projectFilter === 'Favoritos'
                ? 'Toque na estrela de um projeto para favoritá-lo.'
                : 'Toque em "Novo projeto" para começar.'}
            </Text>
          </View>
        ) : viewMode === 'list' ? (
          <View style={{ gap: 12 }}>
            {shownProjects.map(project => renderProjectCard(project, 'list'))}
          </View>
        ) : (
          <>
            {renderProjectCard(shownProjects[0], 'featured')}

            {shownProjects.length > 1 && (
              <View style={pj.grid}>
                {shownProjects
                  .slice(1)
                  .map(project => renderProjectCard(project, 'grid'))}
              </View>
            )}
          </>
        )}
      </ScrollView>

      {projectMenu &&
        (() => {
          const project = projects.find(item => item.id === projectMenu.id);
          if (!project) return null;

          const items = [
            { label: 'Selecionar', icon: 'checkbox-outline', onPress: () => startSelect(project.id) },
            { label: 'Compartilhar', icon: 'share-social-outline', onPress: () => shareProject(project) },
            { label: 'Exportar vídeo', icon: 'arrow-up-circle-outline', onPress: () => exportFromMenu(project) },
            { label: 'Duplicar', icon: 'copy-outline', onPress: () => duplicateProject(project) },
            { label: 'Enviar para a nuvem', icon: 'cloud-upload-outline', onPress: sendToCloud },
          ];

          return (
            <View style={[StyleSheet.absoluteFill, { zIndex: 20, elevation: 20 }]}>
              <TouchableOpacity
                activeOpacity={1}
                style={StyleSheet.absoluteFill}
                onPress={closeProjectMenu}
              />

              <View style={[pj.menu, { top: projectMenu.top }]}>
                {items.map(item => (
                  <TouchableOpacity
                    key={item.label}
                    style={pj.menuItem}
                    onPress={item.onPress}
                  >
                    <Ionicons name={item.icon} size={20} color={C.bandage} />
                    <Text style={pj.menuText}>{item.label}</Text>
                  </TouchableOpacity>
                ))}

                <View style={pj.menuDivider} />

                <TouchableOpacity
                  style={pj.menuItem}
                  onPress={() => deleteProjects([project.id])}
                >
                  <Ionicons name="trash-outline" size={20} color={C.teal} />
                  <Text style={[pj.menuText, { color: C.red }]}>Excluir</Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        })()}

      {deleteConfirm && (
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              zIndex: 40,
              elevation: 40,
              backgroundColor: 'rgba(0,0,0,0.65)',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 28,
            },
          ]}
        >
          <View
            style={{
              width: '100%',
              maxWidth: 340,
              backgroundColor: C.panel,
              borderWidth: 1,
              borderColor: C.line,
              borderRadius: 18,
              padding: 20,
            }}
          >
            <Text
              style={{ color: C.white, fontSize: 17, fontWeight: 'bold' }}
            >
              {deleteConfirm.length > 1 ? 'Excluir projetos' : 'Excluir projeto'}
            </Text>

            <Text
              style={{ color: C.gray, fontSize: 13, marginTop: 8, lineHeight: 19 }}
            >
              {deleteConfirm.length > 1
                ? `Excluir ${deleteConfirm.length} projetos? Essa ação não pode ser desfeita.`
                : 'Excluir este projeto? Essa ação não pode ser desfeita.'}
            </Text>

            <View style={{ flexDirection: 'row', gap: 10, marginTop: 20 }}>
              <TouchableOpacity
                onPress={() => setDeleteConfirm(null)}
                style={{
                  flex: 1,
                  height: 42,
                  borderRadius: 11,
                  backgroundColor: C.surface2,
                  borderWidth: 1,
                  borderColor: C.line,
                  alignItems: 'center',
                  justifyContent: 'center',
                                  }}
              >
                <Text style={{ color: C.white, fontWeight: 'bold' }}>
                  Cancelar
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                              onPress={confirmDeleteProjects}
                style={{
                  flex: 1,
                  height: 42,
                  borderRadius: 11,
                  backgroundColor: C.red,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: C.ink, fontWeight: 'bold' }}>
                  Excluir
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}
            {bottomNav}
    </View>
  );

  const comingSoon = title => Alert.alert(title, 'Em breve no DZX MOTION.');
  const profileInitial = (userProfile.name.trim()[0] || 'D').toUpperCase();

  const profileBadge = (label, icon, count) => (
    <TouchableOpacity style={pf.iconButton} accessibilityLabel={label} onPress={() => comingSoon(label)}>
      <Ionicons name={icon} size={23} color={C.white} />
      {count > 0 && (
        <View style={pf.badge}><Text style={pf.badgeText}>{count}</Text></View>
      )}
    </TouchableOpacity>
  );

  const profileButton = (label, onPress, { icon, style, textStyle } = {}) => (
    <TouchableOpacity style={[pf.button, style]} onPress={onPress}>
      {icon && <Ionicons name={icon} size={16} color={C.white} />}
      <Text style={[pf.buttonText, textStyle]}>{label}</Text>
    </TouchableOpacity>
  );

  const profileStats = items => (
    <View style={pf.row}>
      {items.map(([label, value, icon]) => (
        <View key={label} style={pf.stat}>
          {icon && <Ionicons name={icon} size={18} color={C.gray} />}
          <Text style={pf.statValue}>{value}</Text>
          <Text style={pf.small}>{label}</Text>
        </View>
      ))}
    </View>
  );

  const profileMenu = [
    ['person-outline', 'Minha conta', 'Email, entrada e saída, créditos'],
    ['people-outline', 'Seu perfil na comunidade', 'Seus presets, boards, cores, foto e banner'],
    ['settings-outline', 'Preferências', 'Tema, idioma, presets e contribuições'],
    ['color-palette-outline', 'Aparência', 'Temas, cores, fundo, formas e cartões'],
    ['speedometer-outline', 'Desempenho', 'O que dá para trocar por velocidade'],
    ['server-outline', 'Armazenamento', 'Cache de vídeo 4K, miniaturas e ativos'],
    ['library-outline', 'Biblioteca DZX MOTION', 'Seus recursos salvos'],
    ['help-circle-outline', 'Ajuda e suporte', 'Tutoriais, dúvidas e fale com a gente'],
    ['information-circle-outline', 'Sobre o app', 'Versão e informações do app'],
  ];

  const confirmLogout = () =>
    Alert.alert('Sair da conta', 'Tem certeza que quer sair da conta?', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Sair',
        style: 'destructive',
        onPress: () => {
          deleteStoredMedia([userProfile.photoKey, userProfile.bannerKey].filter(Boolean));
          setUserProfile({ name: '', email: '', photo: null, banner: null, photoKey: null, bannerKey: null });
          setEditingProfile(false);
          setHomeTab('home');
        },
      },
    ]);

  const confirmDeleteAccount = () =>
    Alert.alert('Apagar conta', 'Isso apaga seu perfil e suas preferências deste aparelho. Essa ação não pode ser desfeita.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Apagar',
        style: 'destructive',
        onPress: () => {
          deleteStoredMedia([userProfile.photoKey, userProfile.bannerKey].filter(Boolean));
          setUserProfile({ name: '', email: '', photo: null, banner: null, photoKey: null, bannerKey: null });
          setPrefs({ language: 'pt', lightOn: false, sendPresets: true, fitPresets: true });
          setAccountOpen(false);
          setEditingProfile(false);
          setHomeTab('home');
        },
      },
    ]);

  const onProfileMenuPress = title => {
    if (title === 'Minha conta') {
      setAccountOpen(true);
      return;
    }
    if (title === 'Seu perfil na comunidade') {
      setCommunityTab('presets');
      setHomeTab('presets');
      return;
    }
    if (title === 'Preferências') {
      setPrefsOpen(true);
      return;
    }
    if (title === 'Desempenho') {
      setPerfOpen(true);
      return;
    }
    if (title === 'Sobre o app') {
      Alert.alert('Sobre o app', 'DZX MOTION\n\nArte da capa do BCC Colorize: 淳伊ナツ (@natu_1303)\nhttps://x.com/natu_1303', [
        { text: 'Abrir perfil', onPress: () => Linking.openURL('https://x.com/natu_1303').catch(() => {}) },
        { text: 'Fechar', style: 'cancel' },
      ]);
      return;
    }
    comingSoon(title);
  };


  const presetItems = [
    { id: 'cinema', label: 'CINEMATOGRÁFICO', icon: 'film-outline' },
    { id: 'vintage', label: 'VINTAGE', icon: 'camera-outline' },
    { id: 'dark', label: 'DARK', icon: 'moon-outline' },
    { id: 'clean', label: 'CLEAN', icon: 'sparkles-outline' },
  ];

  const communityStats = [['0', 'presets'], ['0', 'downloads'], ['0', 'curtidas'], ['—', 'notas']];

  const presetsScreen = (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 150 }}>
        <View style={sh.cover}>
          {userProfile.banner ? (
            <ExpoImage source={{ uri: userProfile.banner }} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : (
            <View style={[StyleSheet.absoluteFill, { backgroundColor: C.surface2 }]}>
              <View style={[pj.deco1, pj.deco1Big]} />
              <View style={[pj.deco2, pj.deco2Big]} />
            </View>
          )}
          <View style={sh.coverShade} />
          <TouchableOpacity style={sh.coverBtn} onPress={() => pickProfileImage('banner')}>
            <Ionicons name="camera-outline" size={16} color={C.white} />
            <Text style={sh.coverBtnText}>Trocar banner</Text>
          </TouchableOpacity>
        </View>

        <View style={sh.idRow}>
          <View>
            <View style={sh.avatarBox}>
              {userProfile.photo ? (
                <ExpoImage source={{ uri: userProfile.photo }} style={StyleSheet.absoluteFill} contentFit="cover" />
              ) : (
                <Text style={sh.avatarBoxText}>{profileInitial}</Text>
              )}
            </View>
            <TouchableOpacity style={sh.avatarCam} accessibilityLabel="Trocar foto" onPress={() => pickProfileImage('photo')}>
              <Ionicons name="camera" size={15} color={C.bg} />
            </TouchableOpacity>
          </View>
          <View style={{ flex: 1, paddingBottom: 6, gap: 6 }}>
            <Text style={sh.userName} numberOfLines={1}>{userProfile.name || 'Seu nome'}</Text>
            <View style={sh.sincePill}>
              <Ionicons name="planet-outline" size={13} color={C.sand} />
              <Text style={sh.sinceText}>Na comunidade desde 2026</Text>
            </View>
          </View>
        </View>

        <Text style={sh.bio}>Conte quem você é: toque em “Editar perfil”.</Text>

        <View style={sh.actions}>
          <TouchableOpacity
            style={[sh.actionBtn, { backgroundColor: C.sand, borderColor: C.sand }]}
            onPress={() => { setHomeTab('profile'); setEditingProfile(true); }}
          >
            <Ionicons name="create-outline" size={18} color={C.ink} />
            <Text style={[sh.actionText, { color: C.ink }]}>Editar perfil</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[sh.actionBtn, { borderColor: C.teal }]} onPress={() => comingSoon('Personalizar')}>
            <Ionicons name="color-palette-outline" size={18} color={C.teal} />
            <Text style={[sh.actionText, { color: C.teal }]}>Personalizar</Text>
          </TouchableOpacity>
        </View>

        <View style={sh.statsCard}>
          {communityStats.map(([value, label], index) => (
            <View key={label} style={[sh.statCell, index > 0 && sh.statDivider]}>
              <Text style={sh.statNum}>{value}</Text>
              <Text style={sh.statLabel}>{label}</Text>
            </View>
          ))}
        </View>

        <View style={sh.tabs}>
          {[['presets', `Presets · ${presetItems.length}`], ['boards', 'Boards · 0']].map(([id, label]) => (
            <TouchableOpacity key={id} style={[sh.tabBtn, communityTab === id && sh.tabBtnOn]} onPress={() => setCommunityTab(id)}>
              <Text style={[sh.tabText, communityTab === id && sh.tabTextOn]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {communityTab === 'presets' ? (
          <View style={{ paddingHorizontal: 20, gap: 12, marginTop: 16 }}>
            {presetItems.map(preset => (
              <TouchableOpacity
                key={preset.id}
                style={sh.presetCard}
                onPress={() => {
                  addPreset(preset.id);
                  setHomeTab('home');
                }}
              >
                <View style={sh.presetIcon}>
                  <Ionicons name={preset.icon} size={22} color={C.sand} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={sh.presetName}>{preset.label}</Text>
                  <Text style={sh.presetDesc}>Aplicar ajustes do preset</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={C.light} />
              </TouchableOpacity>
            ))}
            <Text style={sh.note}>Você ainda não publicou presets. Envie um pela nuvem, no alto desta aba.</Text>
          </View>
        ) : (
          <Text style={[sh.note, { marginTop: 36 }]}>Você ainda não criou boards.</Text>
        )}
      </ScrollView>
      {bottomNav}
    </View>
  );

  const languageOptions = [['auto', 'Automático'], ['pt', 'Português'], ['en', 'English'], ['ar', 'العربية'], ['es', 'Español']];

  const accountSheet = (
    <Modal visible={accountOpen} transparent animationType="slide" onRequestClose={() => setAccountOpen(false)}>
      <TouchableOpacity style={sh.backdrop} activeOpacity={1} onPress={() => setAccountOpen(false)} />
      <View style={sh.sheet}>
        <View style={sh.handle} />
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingBottom: 24 }}>
          <View style={{ alignItems: 'center', gap: 6, marginTop: 8 }}>
            <View style={sh.sheetAvatar}>
              {userProfile.photo ? (
                <ExpoImage source={{ uri: userProfile.photo }} style={StyleSheet.absoluteFill} contentFit="cover" />
              ) : (
                <Text style={sh.sheetAvatarText}>{profileInitial}</Text>
              )}
            </View>
            <Text style={sh.sheetName}>{userProfile.name || 'Seu nome'}</Text>
            <Text style={sh.sheetEmail}>{userProfile.email || 'seu@email.com'}</Text>
          </View>

          <View style={[sh.card, { flexDirection: 'row', justifyContent: 'space-between' }]}>
            <View>
              <Text style={sh.cardLabel}>Plano</Text>
              <Text style={sh.cardBig}>Free</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={sh.cardLabel}>Créditos</Text>
              <Text style={[sh.cardBig, { color: C.teal, fontSize: 34 }]}>10</Text>
            </View>
          </View>

          <TouchableOpacity style={[sh.card, sh.cardRow]} onPress={() => comingSoon('Pagamentos')}>
            <Ionicons name="card-outline" size={26} color={C.teal} />
            <View style={{ flex: 1 }}>
              <Text style={sh.cardTitle}>Pagamentos</Text>
              <Text style={sh.cardLabel}>Plano, créditos e histórico</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={C.gray} />
          </TouchableOpacity>

          <TouchableOpacity style={sh.logoutBtn} onPress={() => { setAccountOpen(false); setTimeout(confirmLogout, 300); }}>
            <Ionicons name="log-out-outline" size={22} color={C.red} />
            <Text style={sh.logoutText}>Sair da conta</Text>
          </TouchableOpacity>

          <TouchableOpacity style={{ alignItems: 'center', padding: 10 }} onPress={confirmDeleteAccount}>
            <Text style={sh.deleteText}>Apagar conta</Text>
          </TouchableOpacity>
        </ScrollView>
      </View>
    </Modal>
  );

  const toggleRow = (icon, title, description, value, onChange) => (
    <View style={sh.toggleCard}>
      <View style={sh.toggleIcon}>
        <Ionicons name={icon} size={22} color={C.sand} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={sh.toggleTitle}>{title}</Text>
        {!!description && <Text style={sh.toggleDesc}>{description}</Text>}
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: '#2E251D', true: C.teal }}
        thumbColor={C.bandage}
      />
    </View>
  );

  const prefsSheet = (
    <Modal visible={prefsOpen} transparent animationType="slide" onRequestClose={() => setPrefsOpen(false)}>
      <TouchableOpacity style={sh.backdrop} activeOpacity={1} onPress={() => setPrefsOpen(false)} />
      <View style={[sh.sheet, { maxHeight: '90%' }]}>
        <View style={sh.handle} />
        <View style={sh.sheetHead}>
          <Text style={sh.sheetTitle}>Preferências</Text>
          <TouchableOpacity style={sh.closeBtn} accessibilityLabel="Fechar" onPress={() => setPrefsOpen(false)}>
            <Ionicons name="close" size={20} color={C.white} />
          </TouchableOpacity>
        </View>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30 }}>
          <Text style={sh.section}>IDIOMA</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingVertical: 4 }}>
            {languageOptions.map(([id, label]) => (
              <TouchableOpacity
                key={id}
                style={[sh.chip, prefs.language === id && sh.chipOn]}
                onPress={() => updatePrefs({ language: id })}
              >
                <Text style={[sh.chipText, prefs.language === id && sh.chipTextOn]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          <Text style={sh.section}>APARÊNCIA</Text>
          {toggleRow(
            prefs.lightOn ? 'sunny-outline' : 'moon-outline',
            'Tema claro',
            'Editor claro atrapalha o julgamento de cor — use só se precisar.',
            prefs.lightOn,
            v => updatePrefs({ lightOn: v })
          )}

          <Text style={sh.section}>PRESETS</Text>
          <View style={{ gap: 10 }}>
            {toggleRow(
              'cloud-upload-outline',
              'Enviar meus presets para a biblioteca',
              'Ao salvar um preset, ele também vai para a biblioteca da comunidade, com a prévia de capa. Precisa de conta.',
              prefs.sendPresets,
              v => updatePrefs({ sendPresets: v })
            )}
            {toggleRow(
              'resize-outline',
              'Ajustar presets ao clipe',
              'Ao aplicar um preset, os quadros-chave dele esticam ou encolhem até o fim do clipe, sem mudar o ritmo entre eles.',
              prefs.fitPresets,
              v => updatePrefs({ fitPresets: v })
            )}
          </View>
        </ScrollView>
      </View>
    </Modal>
  );

  const perfSheet = (
    <Modal visible={perfOpen} transparent animationType="slide" onRequestClose={() => setPerfOpen(false)}>
      <TouchableOpacity style={sh.backdrop} activeOpacity={1} onPress={() => setPerfOpen(false)} />
      <View style={[sh.sheet, { maxHeight: '90%' }]}>
        <View style={sh.handle} />
        <View style={sh.sheetHead}>
          <Text style={sh.sheetTitle}>Desempenho</Text>
          <TouchableOpacity style={sh.closeBtn} accessibilityLabel="Fechar" onPress={() => setPerfOpen(false)}>
            <Ionicons name="close" size={20} color={C.white} />
          </TouchableOpacity>
        </View>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 30, gap: 10, paddingTop: 16 }}>
          <TouchableOpacity style={sh.card} onPress={autoAdjust}>
            <Text style={sh.cardTitle}>Ajuste automático pelo celular</Text>
            <Text style={sh.cardLabel}>Toque para medir este aparelho e ajustar.</Text>
          </TouchableOpacity>
          {[
            ['speedometer-outline', 'meter', 'Medidor de quadros', 'Milissegundos, fps e camadas sobre o editor.'],
            ['timer-outline', 'limit30', 'Limitar a 30 quadros', 'Menos desenhos por segundo na reprodução.'],
            ['images-outline', 'lightThumbs', 'Miniaturas leves', 'Não gera novas capas de vídeo nos projetos.'],
            ['bug-outline', 'errorReports', 'Relatórios de erro', 'Guarda o erro e pergunta se quer enviar.'],
          ].map(([icon, key, title, sub]) => (
            <View key={key}>
              {toggleRow(icon, title, sub, key === 'errorReports' ? prefs[key] !== false : !!prefs[key], v => updatePrefs({ [key]: v }))}
            </View>
          ))}
          <Text style={sh.section}>AINDA NÃO DISPONÍVEL</Text>
          {['Resolução da prévia', 'Multiamostragem do 3D', 'Guardar a prévia ao tocar', 'Guardar a prévia parado', 'Guardar parado em rajadas', 'Proxy dos vídeos 4K'].map(title => (
            <View key={title} style={[sh.card, { opacity: 0.55 }]}>
              <Text style={sh.cardTitle}>{title}</Text>
              <Text style={sh.cardLabel}>Precisa de um motor de vídeo nativo.</Text>
            </View>
          ))}
        </ScrollView>
      </View>
    </Modal>
  );

  const profileScreen = (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        contentContainerStyle={[pj.content, { gap: 14 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <TopGlow />

        <View style={pf.header}>
          <Text style={pf.brand}>
            DZX <Text style={{ color: C.sand }}>MOTION</Text>
          </Text>
          <TouchableOpacity style={pf.roundBtn} accessibilityLabel="Importar" onPress={() => comingSoon('Importar')}>
            <Ionicons name="download-outline" size={22} color={C.white} />
          </TouchableOpacity>
          {profileBadge('Notificações', 'notifications-outline', 0)}
          <View style={pj.avatar}>
            <Text style={pj.avatarText}>{profileInitial}</Text>
          </View>
        </View>

        <View style={pf.header}>
          <Text style={[pj.title, { flex: 1 }]}>Perfil</Text>
          {profileBadge('Mensagens', 'chatbubble-outline', 0)}
        </View>

        <View style={pf.hero}>
          {userProfile.banner ? (
            <>
              <ExpoImage source={{ uri: userProfile.banner }} style={StyleSheet.absoluteFill} contentFit="cover" />
              <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(12,11,10,0.55)' }]} />
            </>
          ) : (
            <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
              <Defs>
                <RadialGradient id="dzxHero" cx="80%" cy="22%" rx="95%" ry="85%">
                  <Stop offset="0" stopColor={C.teal} stopOpacity="0.4" />
                  <Stop offset="0.6" stopColor={C.teal} stopOpacity="0.1" />
                  <Stop offset="1" stopColor={C.teal} stopOpacity="0" />
                </RadialGradient>
              </Defs>
              <Rect x="0" y="0" width="100%" height="100%" fill="url(#dzxHero)" />
            </Svg>
          )}

          {profileButton('Trocar banner', () => pickProfileImage('banner'), { icon: 'camera-outline', style: { alignSelf: 'flex-end' } })}

          <View style={[pf.row, { alignItems: 'center', gap: 16 }]}>
            <View>
              <View style={pf.photo}>
                {userProfile.photo ? (
                  <ExpoImage source={{ uri: userProfile.photo }} style={StyleSheet.absoluteFill} contentFit="cover" />
                ) : (
                  <Text style={pf.photoText}>{profileInitial}</Text>
                )}
              </View>
              <TouchableOpacity style={pf.camera} accessibilityLabel="Trocar foto" onPress={() => pickProfileImage('photo')}>
                <Ionicons name="camera" size={18} color={C.bg} />
              </TouchableOpacity>
            </View>

            <View style={{ flex: 1, gap: 6 }}>
              {editingProfile ? (
                <>
                  <TextInput
                    style={s.toolInput}
                    value={userProfile.name}
                    onChangeText={name => updateProfile({ name })}
                    placeholder="Seu nome"
                    placeholderTextColor={C.gray}
                  />
                  <TextInput
                    style={s.toolInput}
                    value={userProfile.email}
                    onChangeText={email => updateProfile({ email })}
                    placeholder="seu@email.com"
                    placeholderTextColor={C.gray}
                    keyboardType="email-address"
                    autoCapitalize="none"
                  />
                </>
              ) : (
                <>
                  <Text style={pf.name} numberOfLines={1}>{userProfile.name || 'Seu nome'}</Text>
                  <Text style={pf.small} numberOfLines={1}>{userProfile.email || 'seu@email.com'}</Text>
                  {!userProfile.name && <Text style={pf.small}>Escolha seu username para participar.</Text>}
                </>
              )}
            </View>
          </View>

          <View style={pf.row}>
            {profileButton('Seja PRO', () => comingSoon('Seja PRO'), { style: { flex: 1 }, textStyle: { color: C.sand } })}
            {profileButton('Conta', () => comingSoon('Conta'), { icon: 'person-outline', style: { flex: 1 } })}
          </View>
        </View>

        {profileStats([
          ['Projetos', projects.length, 'film-outline'],
          ['Editando', '—', 'time-outline'],
          ['Créditos', '—', 'storefront-outline'],
        ])}
        {profileStats([['Publicações', 0], ['Seguidores', 0], ['Seguindo', 0]])}

        <View style={pf.row}>
          {profileButton(editingProfile ? 'Concluir' : 'Editar perfil', () => setEditingProfile(v => !v), { style: { flex: 1 } })}
          {profileButton('Criar publicação', () => comingSoon('Criar publicação'), {
            style: { flex: 1, backgroundColor: C.gold, borderColor: C.gold },
            textStyle: { color: C.ink },
          })}
        </View>

        <Text style={pf.empty}>Você ainda não publicou nada. Crie a sua primeira publicação.</Text>

        <View style={pf.menu}>
          {profileMenu.map(([icon, title, description]) => (
            <TouchableOpacity key={title} style={pf.menuRow} onPress={() => onProfileMenuPress(title)}>
              <Ionicons name={icon} size={22} color={C.white} />
              <View style={{ flex: 1 }}>
                <Text style={pj.cardName}>{title}</Text>
                <Text style={pj.cardMeta} numberOfLines={1}>{description}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={C.light} />
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity style={[pf.menu, pf.logoutRow]} onPress={confirmLogout}>
          <Ionicons name="log-out-outline" size={22} color={C.red} />
          <Text style={[pj.cardName, { color: C.red, flex: 1 }]}>Sair da conta</Text>
        </TouchableOpacity>
      </ScrollView>
      {accountSheet}
      {prefsSheet}
      {perfSheet}
      {bottomNav}
    </View>
  );

  const toolsScreen = (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={{ flex: 1, padding: 20 }}>
      <Text style={s.sectionTitle}>FERRAMENTAS</Text>
      <TouchableOpacity
        onPress={() => {
          newProject();
        }}
        style={s.projectCard}
      >
        <Text style={s.projectCardTitle}>Abrir editor</Text>
        <Text style={s.projectCardInfo}>
          Crie um projeto para acessar as ferramentas.
        </Text>
      </TouchableOpacity>
      </View>
      {bottomNav}
    </View>
  );
    return (
        <View style={s.app}>
      <StatusBar barStyle={prefs.lightOn ? 'dark-content' : 'light-content'} backgroundColor={prefs.lightOn ? '#FFFFFF' : C.bg} />
      {prefs.meter && <FrameMeter layers={layers.length} />}
      
      {exportOpen && (
  <View
    style={{
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      zIndex: 100,
      elevation: 100,
      backgroundColor: 'rgba(0,0,0,0.88)',
      justifyContent: 'center',
            padding: 20,
    }}
  >
        <ScrollView
      style={{
        backgroundColor: '#141110',
        borderWidth: 1,
        borderColor: '#8C6A4E',
        borderRadius: 18,
        flexGrow: 0,
        maxHeight: '100%',
      }}
      contentContainerStyle={{
        padding: 22,
        paddingBottom: 30,
      }}
      showsVerticalScrollIndicator={true}
    >
      <Text
        style={{
          color: '#F5F0E8',
          fontSize: 20,
          fontWeight: 'bold',
          letterSpacing: 2,
          marginBottom: 8,
        }}
      >
      EXPORTAÇÃO
      </Text>
      
      <Text
        style={{
          color: '#A89A91',
          fontSize: 12,
          marginBottom: 22,
        }}
      >
        CONFIGURAÇÕES DO VÍDEO
      </Text>

      <Text style={{ color: '#F5F0E8', marginBottom: 14 }}>
        PROPORÇÃO: {ratio}
      </Text>

      <Text style={{ color: '#F5F0E8', marginBottom: 14 }}>
  RESOLUÇÃO DE EXPORTAÇÃO: {exportResolution}
</Text>

      <Text style={{ color: '#F5F0E8', marginBottom: 14 }}>
        FPS: {fps}
      </Text>

      {ratio === 'custom' && (
        <Text style={{ color: '#F5F0E8', marginBottom: 14 }}>
          DIMENSÕES: {customWidth} × {customHeight} px
        </Text>
      )}

      
<View style={{ marginBottom: 22 }}>
  <Text
    style={{
      color: '#F5F0E8',
      marginBottom: 12,
      fontSize: 13,
      letterSpacing: 1,
    }}
  >
    FORMATO DE EXPORTAÇÃO
  </Text>

  <View style={{ flexDirection: 'row', gap: 10 }}>
    {['MP4', 'MOV'].map(format => (
      <TouchableOpacity
        key={format}
        onPress={() => setExportFormat(format)}
        style={{
          flex: 1,
          padding: 14,
          alignItems: 'center',
          borderRadius: 10,
          borderWidth: 1,
          borderColor:
                      exportFormat === format ? '#C9A97F' : '#2B2420',
          backgroundColor:
            exportFormat === format ? '#2B2420' : '#181412',
        }}
      >
        <Text
          style={{
                      color: '#F5F0E8',
            fontWeight: 'bold',
            letterSpacing: 1,
          }}
        >
          {format}
                  </Text>
      </TouchableOpacity>
    ))}
  </View>
</View>
<View style={{ marginBottom: 22 }}>
  <Text
    style={{
      color: '#F5F0E8',
      marginBottom: 12,
      fontSize: 13,
      letterSpacing: 1,
    }}
      >
    RESOLUÇÃO DE EXPORTAÇÃO
  </Text>

  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
    {[
      { value: '720p', label: 'HD' },
      { value: '1080p', label: 'FULL HD' },
      { value: '1440p', label: '2K' },
      { value: '2160p', label: '4K' },
    ].map(item => (
      <TouchableOpacity
        key={item.value}
        onPress={() => setExportResolution(item.value)}
        style={{
          width: '48%',
          flexGrow: 1,
          padding: 13,
          alignItems: 'center',
          borderRadius: 10,
          borderWidth: 1,
          borderColor:
            exportResolution === item.value ? '#C9A97F' : '#2B2420',
          backgroundColor:
            exportResolution === item.value ? '#2B2420' : '#181412',
        }}
      >
        <Text
          style={{
            color: '#F5F0E8',
            fontWeight: 'bold',
            fontSize: 15,
          }}
        >
          {item.value}
        </Text>

        <Text
                  style={{
            color: '#A9876D',
            fontSize: 10,
            marginTop: 3,
          }}
        >
          {item.label}
        </Text>
      </TouchableOpacity>
    ))}
  </View>
</View>

<View
  style={{
    backgroundColor: '#181412',
    borderWidth: 1,
    borderColor: '#8C6A4E',
    borderRadius: 10,
    padding: 15,
    marginBottom: 20,
  }}
>
  <Text
      style={{
      color: '#A9876D',
            fontSize: 12,
      letterSpacing: 1,
      marginBottom: 8,
    }}
  >
  TAMANHO ESTIMADO DO ARQUIVO
  </Text>

  <Text
    style={{
      color: '#F5F0E8',
      fontSize: 23,
      fontWeight: 'bold',
    }}
      >
    {(
      (({ '720p': 5, '1080p': 8, '1440p': 16, '2160p': 35 }[exportResolution] || 8) *
              (Number(fps) / 30) *
        Math.max(1, layers.filter(l => l.visible !== false && l.type !== 'bone').reduce((m, l) => Math.max(m, (l.start || 0) + (l.duration || 0)), 0))) / 8
    ).toFixed(1)} MB
  </Text>

  <Text
    style={{
      color: '#A89A91',
      fontSize: 10,
      marginTop: 5,
    }}
  >
      ESTIMATIVA APROXIMADA
  </Text>
</View>

<View style={{ marginBottom: 22 }}>
  <Text
    style={{
      color: '#F5F0E8',
      fontSize: 13,
      letterSpacing: 1,
      marginBottom: 12,
    }}
  >
    PROGRESSO DA EXPORTAÇÃO
  </Text>

  <View
    style={{
      height: 10,
      backgroundColor: '#181412',
      borderRadius: 10,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: '#2B2420',
    }}
  >
    <View
      style={{
        width: `${exportProgress}%`,
        height: '100%',
        backgroundColor: '#C9A97F',
        borderRadius: 10,
      }}
    />
  </View>
  <View
    style={{
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: 9,
    }}
  >
    <Text style={{ color: '#A9876D', fontSize: 11 }}>
      {exportProgress === 100
        ? 'CONCLUÍDO'
        : exporting
        ? 'EXPORTANDO...'
        : 'AGUARDANDO'}
    </Text>

    <Text style={{ color: '#F5F0E8', fontSize: 12 }}>
      {exportProgress}%
    </Text>
  </View>

  <TouchableOpacity
    disabled={exporting}
    onPress={startExport}
    style={{
      backgroundColor: exporting ? '#2B2420' : '#8C6A4E',
      borderRadius: 10,
      padding: 15,
      alignItems: 'center',
      marginTop: 16,
      opacity: exporting ? 0.7 : 1,
    }}
  >
    <Text
      style={{
        color: '#FFFFFF',
        fontWeight: 'bold',
        letterSpacing: 1,
      }}
    >
           {exporting
        ? 'EXPORTANDO...'
        : exportProgress === 100
        ? 'EXPORTAR DE NOVO'
        : 'INICIAR EXPORTAÇÃO'}
    </Text>
  </TouchableOpacity>
</View>
{exportProgress === 100 && !exporting && (
  <View
    style={{
      backgroundColor: '#181412',
      borderWidth: 1,
      borderColor: '#A9876D',
      borderRadius: 14,
      padding: 20,
      alignItems: 'center',
      marginBottom: 18,
    }}
  >
    <Text
      style={{
        color: '#C9A97F',
        fontSize: 38,
        marginBottom: 10,
      }}
    >
      ✓
    </Text>

    <Text
      style={{
        color: '#F5F0E8',
        fontSize: 19,
        fontWeight: 'bold',
        letterSpacing: 1,
        marginBottom: 8,
      }}
    >
      EXPORTAÇÃO CONCLUÍDA
    </Text>

    <Text
      style={{
        color: '#A89A91',
        fontSize: 12,
        textAlign: 'center',
        marginBottom: 18,
      }}
    >
      {exportResult ? `Vídeo pronto: ${exportResult.W} × ${exportResult.H}, ${Math.round(exportResult.seconds)} s, ${(exportResult.size / 1048576).toFixed(1)} MB (${exportResult.ext.toUpperCase()}). ${exportResult.frames} quadros gravados (${(exportResult.frames / Math.max(0.1, exportResult.seconds)).toFixed(0)} por segundo).` : 'Exportação concluída.'}
    </Text>
        <Text style={{ color: '#F5F0E8', marginBottom: 8 }}>
      FORMATO: {exportFormat}
    </Text>

    <Text style={{ color: '#F5F0E8', marginBottom: 8 }}>
      RESOLUÇÃO: {exportResolution}
          </Text>

    <Text style={{ color: '#F5F0E8', marginBottom: 18 }}>
      STATUS: 100%
    </Text>

    {exportResult && (
      <TouchableOpacity
        onPress={downloadExport}
        style={{ backgroundColor: '#C9A97F', borderRadius: 10, padding: 14, width: '100%', alignItems: 'center', marginBottom: 12 }}
      >
        <Text style={{ color: '#2B2420', fontWeight: 'bold', letterSpacing: 1 }}>BAIXAR VÍDEO</Text>
      </TouchableOpacity>
    )}
    {exportResult && exportResult.frames / Math.max(0.1, exportResult.seconds) < 12 && (
      <Text style={{ color: '#E0A040', fontSize: 12, textAlign: 'center', marginBottom: 14 }}>
        O aparelho está lento para desenhar nessa resolução. Tente 720p para sair mais fluido.
      </Text>
    )}
    {exportResult && exportResult.skipped > 0 && (
      <Text style={{ color: '#A89A91', fontSize: 12, textAlign: 'center', marginBottom: 14 }}>
        {`${exportResult.skipped} forma(s) ou texto(s) ainda não saem no arquivo.`}
      </Text>
    )}
        
    <TouchableOpacity
      onPress={() => setExportOpen(false)}
      style={{
        backgroundColor: '#8C6A4E',
        borderRadius: 10,
        padding: 14,
        width: '100%',
        alignItems: 'center',
      }}
    >
      <Text
        style={{
          color: '#FFFFFF',
          fontWeight: 'bold',
          letterSpacing: 1,
        }}
      >
        VOLTAR AO EDITOR
      </Text>
    </TouchableOpacity>
  </View>
)}
<TouchableOpacity
  onPress={() => setExportOpen(false)}
  style={{
    backgroundColor: '#382923',
    borderWidth: 1,
    borderColor: '#A9876D',
    borderRadius: 10,
    padding: 15,
    alignItems: 'center',
  }}
>
  <Text
    style={{
      color: '#F5F0E8',
      fontWeight: 'bold',
      letterSpacing: 1,
    }}
  >
    FECHAR
  </Text>
</TouchableOpacity>

  </ScrollView>
  </View>
)}


      {screen === 'setup' ? (
  <View style={{ flex: 1 }}>
  <View
      pointerEvents="none"
    style={StyleSheet.absoluteFill}
  >
    {home}
  </View>

  {setup}
</View>
) : screen === 'editor' ? (
  editor
) : homeTab === 'projects' ? (
        projectsScreen
      ) : homeTab === 'presets' ? (
        presetsScreen
      ) : homeTab === 'profile' ? (
        profileScreen
      ) : homeTab === 'tools' ? (
        toolsScreen
            ) : (
        home
      )}
</View>
);
}
const s = StyleSheet.create({
  app: {
    flex: 1,
    backgroundColor: C.bg,
  },
  
    setupLabel: {
    color: C.light,
    fontSize: 11,
    fontWeight: 'bold',
    letterSpacing: 1.5,
    marginTop: 25,
    marginBottom: 10,
  },

  setupInput: {
    backgroundColor: C.panel,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 9,
    padding: 13,
        color: C.white,
    fontSize: 14,
  },

  setupOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 9,
  },

  setupOption: {
    backgroundColor: C.panel,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 15,
  },

  setupOptionSelected: {
    backgroundColor: C.purple,
    borderColor: C.accent,
  },

  setupOptionText: {
    color: C.gray,
    fontSize: 12,
    fontWeight: 'bold',
  },

  colorOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginVertical: 10,
  },
  colorCircle: {
    width: 30,
    height: 30,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.line,
  },

  colorCircleSelected: {
    borderWidth: 3,
    borderColor: C.light,
  },

  createProjectButton: {
    backgroundColor: C.accent,
    padding: 16,
    borderRadius: 9,
    alignItems: 'center',
    marginTop: 30,
  },
  
  createProjectButtonText: {
    color: C.white,
    fontSize: 13,
    fontWeight: 'bold',
    letterSpacing: 1,
  },

  
editorHeader: {
  flexDirection: 'row',
  alignItems: 'center',
  paddingHorizontal: 11,
  paddingVertical: 8,
  backgroundColor: '#261C19',
  borderBottomWidth: 1,
  borderBottomColor: '#2B2420',
},


  editorProjectName: {
    color: C.white,
    fontSize: 14,
    fontWeight: 'bold',
  },

  editorProjectInfo: {
  color: C.gray,
  fontSize: 9,
  marginTop: 2,
},

  exportButton: {
  backgroundColor: C.accent,
  paddingVertical: 7,
  paddingHorizontal: 10,
  borderRadius: 7,
},

exportButtonText: {
    color: C.white,
    fontSize: 10,
    fontWeight: 'bold',
  },
  
  
previewContainer: {
  padding: 7,
  alignItems: 'center',
  justifyContent: 'center',
  backgroundColor: '#0C0B0A',
},


previewArea: {
  maxWidth: '100%',
  backgroundColor: '#0C0B0A',
  borderWidth: 0,
  borderColor: 'transparent',
  borderRadius: 5,
  overflow: 'hidden',
    alignItems: 'center',
  justifyContent: 'center',
},

  previewEmpty: {
    alignItems: 'center',
    justifyContent: 'center',
  },
    previewEmptyText: {
    color: C.gray,
    fontSize: 11,
    marginTop: 8,
  },
  
   // Área transparente que posiciona os textos sobre a mídia.
  textOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
  },

  previewText: {
    color: C.white,
    fontSize: 28,
    fontWeight: 'bold',
        textAlign: 'center',
    marginVertical: 5,
    textShadowColor: '#000000',
    textShadowOffset: { width: 1, height: 2 },
    textShadowRadius: 4,
  },

  






playbackControls: {
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'space-between',
  marginHorizontal: 0,
  marginTop: 3,
  marginBottom: 3,
  paddingHorizontal: 34,
  paddingVertical: 7,
  backgroundColor: '#261C19',
  borderTopWidth: 1,
  borderBottomWidth: 1,
  borderColor: '#2B2420',
  borderRadius: 0,
  shadowOpacity: 0,
  elevation: 0,
},

historyControls: {
  flexDirection: 'row',
  alignItems: 'center',
    backgroundColor: 'transparent',
  borderWidth: 0,
  padding: 0,
  gap: 20,
},

historyButton: {
  width: 23,
  height: 23,
  borderRadius: 12,
  alignItems: 'center',
  justifyContent: 'center',
},

transportButton: {
  width: 23,
  height: 27,
  alignItems: 'center',
  justifyContent: 'center',
},

playButton: {
  width: 34,
    height: 34,
  borderRadius: 17,
  backgroundColor: C.bg,
  borderWidth: 0,
  alignItems: 'center',
  justifyContent: 'center',
  shadowColor: '#E9A477',
  shadowOpacity: 0,
  shadowRadius: 6,
  elevation: 0,
},

timeText: {
  color: C.light,
  fontSize: 9,
  fontVariant: ['tabular-nums'],
  backgroundColor: C.bg,
  borderWidth: 0,
borderColor: 'transparent',
  borderRadius: 15,
  paddingHorizontal: 5,
  paddingVertical: 4,
  overflow: 'hidden',
  textAlign: 'center',
},

timelineRuler: {
  height: 34,
  flexGrow: 0,
  backgroundColor: '#1B1412',
    borderBottomWidth: 1,
  borderBottomColor: '#2B2420',
},

timelineRulerContent: {
  flexDirection: 'row',
  alignItems: 'flex-end',
  minWidth: 900,
  position: 'relative',
},

playheadIndicator: {
  width: 2,
  height: '100%',
  backgroundColor: C.light,
  },


rulerLabel: {
  color: C.gray,
  fontSize: 9,
  height: 14,
},

rulerTick: {
  width: 1,
  height: 7,
  backgroundColor: C.gray,
},

rulerMajorTick: {
  height: 13,
  width: 1.5,
  backgroundColor: C.light,
},


  sectionTitle: {
    color: C.light,
    fontSize: 12,
    fontWeight: 'bold',
    letterSpacing: 1.5,
  },

  addTextButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: C.purple,
    paddingVertical: 8,
    paddingHorizontal: 11,
        borderRadius: 7,
  },

  addTextButtonText: {
    color: C.light,
    fontSize: 11,
  },

  textInputArea: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 12,
    paddingBottom: 10,
  },
  textInput: {
    flex: 1,
    backgroundColor: C.panel,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 7,
    padding: 10,
    color: C.white,
    fontSize: 13,
  },
  
  confirmTextButton: {
    backgroundColor: C.accent,
    borderRadius: 7,
    paddingHorizontal: 12,
    justifyContent: 'center',
  },

  confirmTextButtonText: {
    color: C.white,
    fontSize: 10,
    fontWeight: 'bold',
  },

  emptyLayersText: {
  color: C.gray,
  fontSize: 11,
  padding: 8,
},


  layerInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  
  layerName: {
    color: C.white,
    fontSize: 12,
    flex: 1,
  },
  layerActions: {
    flexDirection: 'row',
    gap: 15,
    marginLeft: 10,
  },
  
   selectedLayerPanel: {
  backgroundColor: '#261C19',
  borderTopWidth: 1,
  borderTopColor: '#2B2420',
  padding: 8,
  maxHeight: 155,
},
  selectedLayerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },

  toolLabel: {
    color: C.gray,
    fontSize: 11,
    marginTop: 8,
    marginBottom: 5,
  },
  
  controlButtons: {
    flexDirection: 'row',
    gap: 8,
  },

  smallButton: {
    backgroundColor: C.purple,
        borderWidth: 1,
    borderColor: C.line,
    width: 35,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 5,
      },

  smallButtonText: {
    color: C.light,
    fontSize: 18,
  },

  layerManageButtons: {
    flexDirection: 'row',
    gap: 7,
    marginTop: 12,
  },

  layerManageButton: {
    flex: 1,
    backgroundColor: C.purple,
        padding: 9,
    borderRadius: 5,
    alignItems: 'center',
  },

  layerManageButtonText: {
    color: C.light,
    fontSize: 9,
    fontWeight: 'bold',
  },
  
  addLayerBar: {
  flexDirection: 'row',
  justifyContent: 'space-around',
  paddingVertical: 7,
  borderTopWidth: 1,
  borderBottomWidth: 1,
  borderColor: C.line,
  backgroundColor: C.panel,
},

  addLayerItem: {
    alignItems: 'center',
    gap: 3,
  },

  addLayerText: {
    color: C.gray,
    fontSize: 10,
  },

  toolsHeader: {
  paddingHorizontal: 10,
  paddingTop: 7,
  paddingBottom: 5,
  backgroundColor: '#261C19',
},

toolsList: {
  flexDirection: 'row',
  gap: 9,
  paddingHorizontal: 12,
  paddingBottom: 10,
  backgroundColor: '#261C19',
},

  toolButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: C.panel,
    borderWidth: 1,
    borderColor: C.line,
    paddingVertical: 9,
    paddingHorizontal: 12,
        borderRadius: 7,
  },

  toolButtonSelected: {
    backgroundColor: C.purple,
    borderColor: C.accent,
  },

  toolButtonText: {
    color: C.light,
    fontSize: 11,
  },

  toolControlsScroll: {
    maxHeight: 125,
  },
  
  
  toolContent: {
  padding: 13,
  backgroundColor: '#30231F',
  marginHorizontal: 12,
  marginBottom: 15,
  borderRadius: 8,
  borderWidth: 1,
  borderColor: '#2B2420',
},

  toolSubtitle: {
    color: C.light,
        fontSize: 11,
    fontWeight: 'bold',
    letterSpacing: 1,
    marginBottom: 8,
  },
  toolInput: {
    backgroundColor: C.bg,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 6,
    color: C.white,
    padding: 10,
    fontSize: 12,
  },

  hint: {
    color: C.gray,
    fontSize: 12,
    marginTop: 9,
    lineHeight: 19,
  },

  projectCard: {
    backgroundColor: C.panel,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 9,
    padding: 15,
    marginTop: 12,
  },

  projectCardTitle: {
    color: C.white,
    fontSize: 14,
    fontWeight: 'bold',
  },

  projectCardInfo: {
    color: C.gray,
    fontSize: 11,
    marginTop: 6,
  },
  
layersAddIcon: {
  position: 'relative',
  width: 29,
  height: 29,
  alignItems: 'center',
  justifyContent: 'center',
},

layersAddBadge: {
  position: 'absolute',
  left: 2,
  bottom: 1,
  width: 11,
  height: 11,
  borderRadius: 3,
  alignItems: 'center',
  justifyContent: 'center',
  
},
layersAddMask: {
  position: 'absolute',
  width: 8,
  height: 6,
  left: 3,
  bottom: 3,
  backgroundColor: '#261C19',
  borderRadius: 1,
  
},
layersAddPlus: {
  color: C.light,
  fontSize: 12,
  fontWeight: '400',
  lineHeight: 13,
},

});
  
  
  
  

const pf = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brand: { flex: 1, color: C.white, fontSize: 19, fontWeight: '600', fontFamily: 'serif', letterSpacing: 2 },
  roundBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: '#2E251D', backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' },
  iconButton: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', right: 0, top: 2, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: C.bg, fontSize: 11, fontWeight: '800' },
  button: { height: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: '#2E251D', backgroundColor: C.card, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  buttonText: { color: C.white, fontSize: 12, fontWeight: '700' },
  hero: { backgroundColor: C.card, borderWidth: 1, borderColor: '#2E251D', borderRadius: 24, padding: 14, gap: 14, overflow: 'hidden' },
  row: { flexDirection: 'row', gap: 10 },
  photo: { width: 84, height: 84, borderRadius: 42, backgroundColor: C.gold, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  photoText: { color: C.ink, fontSize: 30, fontWeight: '800' },
  camera: { position: 'absolute', right: -8, bottom: -8, width: 40, height: 40, borderRadius: 20, borderWidth: 3, borderColor: C.card, backgroundColor: C.teal, alignItems: 'center', justifyContent: 'center' },
  name: { color: C.white, fontSize: 19, fontWeight: '800' },
  small: { color: C.gray, fontSize: 11 },
  stat: { flex: 1, backgroundColor: C.card, borderWidth: 1, borderColor: '#2E251D', borderRadius: 18, padding: 12, gap: 4 },
  statValue: { color: C.white, fontSize: 22, fontWeight: '800' },
  empty: { color: C.gray, fontSize: 13, lineHeight: 20, textAlign: 'center', paddingHorizontal: 20 },
  menu: { backgroundColor: C.card, borderWidth: 1, borderColor: '#2E251D', borderRadius: 18, overflow: 'hidden' },
  menuRow: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: C.line },
  logoutRow: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 14 },
});

const pj = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 30 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 },
  brand: { color: C.white, fontSize: 27, fontWeight: '600', fontFamily: 'serif', letterSpacing: 4 },
  avatar: { width: 43, height: 43, borderRadius: 22, borderWidth: 1, borderColor: C.accent, backgroundColor: C.panel, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: C.light, fontWeight: '800' },
  title: { color: C.white, fontSize: 30, fontWeight: '800' },
  subtitle: { color: C.gray, fontSize: 13, marginTop: 4 },
  actionsRow: { flexDirection: 'row', gap: 10, marginTop: 16 },
    newButton: { flex: 1, height: 48, borderRadius: 14, backgroundColor: '#C19A6B', borderWidth: 1, borderColor: '#D8B589', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  newButtonText: { color: '#21140F', fontSize: 14, fontWeight: '700', letterSpacing: 0.5 },
    squareButton: { width: 48, height: 48, borderRadius: 16, borderWidth: 1, borderColor: '#2E251D', backgroundColor: C.card, alignItems: 'center', justifyContent: 'center' },
  chipsRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 16, marginBottom: 16 },
    chip: { height: 36, paddingHorizontal: 16, borderRadius: 18, borderWidth: 1, borderColor: '#2E251D', justifyContent: 'center' },
      chipOn: { backgroundColor: '#0F1E21', borderColor: C.teal },
        chipText: { color: C.gray, fontSize: 13, fontWeight: '700' },
          chipTextOn: { color: C.teal, fontWeight: '800' },
  viewButton: { width: 36, height: 36, borderRadius: 12, backgroundColor: C.line, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: 14, rowGap: 14 },
      card: { backgroundColor: C.card, borderWidth: 1, borderColor: '#2E251D', overflow: 'hidden' },
  cardFeatured: { borderRadius: 22 },
  cardGrid: { width: '48%', borderRadius: 20 },
  cardList: { borderRadius: 18, flexDirection: 'row', alignItems: 'center' },
    cardSelected: { borderColor: C.teal, borderWidth: 2 },
  cover: { width: '100%', backgroundColor: C.hair, overflow: 'hidden' },
  coverList: { width: 112, height: 84, borderRadius: 14, margin: 10 },
  deco1: { position: 'absolute', right: -20, top: -30, width: 120, height: 120, borderRadius: 60, backgroundColor: '#4D3A2D' },
  deco1Big: { right: -30, top: -40, width: 200, height: 200, borderRadius: 100 },
  deco2: { position: 'absolute', right: 26, top: 26, width: 50, height: 50, borderRadius: 25, backgroundColor: '#8C6A4E' },
  deco2Big: { right: 50, top: 36, width: 90, height: 90, borderRadius: 45 },
    bandage: { position: 'absolute', left: -30, top: 84, width: 250, height: 16, backgroundColor: C.bandage, opacity: 0.9, transform: [{ rotate: '-14deg' }] },
  tag: { position: 'absolute', left: 14, top: 14, height: 26, paddingHorizontal: 10, borderRadius: 13, backgroundColor: C.sand, justifyContent: 'center' },
  tagText: { color: C.ink, fontSize: 11, fontWeight: '800', letterSpacing: 0.5 },
  durationChip: { position: 'absolute', left: 12, bottom: 10, height: 24, paddingHorizontal: 9, borderRadius: 12, backgroundColor: 'rgba(12,11,10,0.8)', justifyContent: 'center' },
  durationText: { color: C.white, fontSize: 11, fontWeight: '700' },
  playBadge: { position: 'absolute', right: 14, bottom: 14, width: 44, height: 44, borderRadius: 22, backgroundColor: C.bandage, alignItems: 'center', justifyContent: 'center' },
  favButton: { position: 'absolute', right: 8, top: 8, width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(12,11,10,0.55)', alignItems: 'center', justifyContent: 'center' },
  checkbox: { position: 'absolute', right: 12, top: 12, width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: C.bandage, backgroundColor: 'rgba(12,11,10,0.6)', alignItems: 'center', justifyContent: 'center' },
  checkboxOn: { backgroundColor: C.sand, borderColor: C.sand },
    cardInfo: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingLeft: 12, paddingVertical: 6 },
  cardName: { color: C.white, fontSize: 14, fontWeight: '800' },
  cardNameBig: { color: C.white, fontSize: 16, fontWeight: '800' },
  cardMeta: { color: C.gray, fontSize: 11, marginTop: 2 },
  dotsButton: { width: 40, height: 44, marginRight: 2, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  dotsButtonOn: { backgroundColor: C.purple },
  empty: { backgroundColor: C.panel, borderWidth: 1, borderColor: C.line, borderRadius: 20, padding: 28, alignItems: 'center' },
  emptyTitle: { color: C.white, fontSize: 14, fontWeight: '800', marginTop: 12 },
  emptyText: { color: C.gray, fontSize: 12, marginTop: 6, textAlign: 'center' },
  menu: { position: 'absolute', right: 20, width: 236, padding: 8, backgroundColor: C.surface2, borderWidth: 1, borderColor: C.purple, borderRadius: 20, zIndex: 30, elevation: 30 },
  menuItem: { height: 50, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 12, borderRadius: 12 },
  menuText: { color: C.white, fontSize: 15, fontWeight: '700' },
  menuDivider: { height: 1, backgroundColor: C.purple, marginVertical: 4, marginHorizontal: 8 },
  nav: { height: 72, borderTopWidth: 0, backgroundColor: '#0C0907', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  navItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4 },
    navText: { color: C.gray, fontSize: 11, fontWeight: '700' },
  navTextOn: { color: C.white, fontWeight: '800' },
  navCreate: { width: 64, height: 64, marginTop: -36, borderRadius: 32, backgroundColor: C.teal, borderWidth: 6, borderColor: '#B58B5E', alignItems: 'center', justifyContent: 'center' },
  selectBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  selectCount: { color: C.white, fontSize: 16, fontWeight: '800' },
  selectBtn: { height: 40, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: C.line, justifyContent: 'center' },
  selectBtnText: { color: C.white, fontSize: 13, fontWeight: '700' },
});








  
  
  
  
  
  
  
  










  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  

const sh = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: { backgroundColor: C.panel, borderTopLeftRadius: 28, borderTopRightRadius: 28, borderTopWidth: 1, borderColor: '#2E251D', paddingHorizontal: 20, paddingTop: 12, paddingBottom: 10, maxHeight: '88%' },
  handle: { alignSelf: 'center', width: 46, height: 5, borderRadius: 3, backgroundColor: '#4D3A2D', marginBottom: 8 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 },
  sheetTitle: { color: C.white, fontSize: 24, fontWeight: '600', fontFamily: 'serif', letterSpacing: 1 },
  closeBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: C.surface2, alignItems: 'center', justifyContent: 'center' },
  sheetAvatar: { width: 96, height: 96, borderRadius: 48, backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  sheetAvatarText: { color: C.ink, fontSize: 36, fontWeight: '800' },
  sheetName: { color: C.white, fontSize: 24, fontWeight: '800' },
  sheetEmail: { color: C.gray, fontSize: 15 },
  card: { backgroundColor: C.card, borderWidth: 1, borderColor: '#2E251D', borderRadius: 20, padding: 18 },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  cardLabel: { color: C.gray, fontSize: 14 },
  cardBig: { color: C.white, fontSize: 26, fontWeight: '800' },
  cardTitle: { color: C.white, fontSize: 18, fontWeight: '700' },
  logoutBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, borderWidth: 1.5, borderColor: C.red, borderRadius: 20, paddingVertical: 16 },
  logoutText: { color: C.red, fontSize: 18, fontWeight: '700' },
  deleteText: { color: C.gray, fontSize: 15 },
  section: { color: C.sand, fontSize: 13, fontWeight: '800', letterSpacing: 2, marginTop: 22, marginBottom: 10 },
  chip: { height: 40, paddingHorizontal: 18, borderRadius: 20, borderWidth: 1, borderColor: '#2E251D', backgroundColor: C.card, justifyContent: 'center' },
  chipOn: { backgroundColor: '#0F1E21', borderColor: C.teal },
  chipText: { color: C.gray, fontSize: 14, fontWeight: '700' },
  chipTextOn: { color: C.teal, fontWeight: '800' },
  toggleCard: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: C.card, borderWidth: 1, borderColor: '#2E251D', borderRadius: 20, padding: 14 },
  toggleIcon: { width: 44, height: 44, borderRadius: 14, backgroundColor: C.surface2, borderWidth: 1, borderColor: '#2E251D', alignItems: 'center', justifyContent: 'center' },
  toggleTitle: { color: C.white, fontSize: 16, fontWeight: '800' },
  toggleDesc: { color: C.gray, fontSize: 12, lineHeight: 18, marginTop: 3 },
  cover: { height: 160, marginHorizontal: 16, marginTop: 20, borderRadius: 28, overflow: 'hidden', justifyContent: 'flex-end', alignItems: 'flex-end', padding: 12, borderWidth: 1, borderColor: '#2E251D' },
  coverShade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 80, backgroundColor: 'rgba(12,11,10,0.55)' },
  coverBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: 'rgba(12,11,10,0.8)', borderWidth: 1, borderColor: '#2E251D' },
  coverBtnText: { color: C.white, fontSize: 12, fontWeight: '700' },
  idRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 14, paddingHorizontal: 28, marginTop: -38 },
  avatarBox: { width: 92, height: 92, borderRadius: 30, backgroundColor: C.gold, borderWidth: 4, borderColor: C.bg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarBoxText: { color: C.ink, fontSize: 36, fontWeight: '800' },
  avatarCam: { position: 'absolute', right: -6, bottom: -6, width: 34, height: 34, borderRadius: 17, backgroundColor: C.teal, borderWidth: 3, borderColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  userName: { color: C.white, fontSize: 26, fontWeight: '800' },
  sincePill: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, height: 26, paddingHorizontal: 10, borderRadius: 13, borderWidth: 1, borderColor: '#3B2B22', backgroundColor: C.surface2 },
  sinceText: { color: C.sand, fontSize: 11, fontWeight: '700' },
  bio: { color: C.gray, fontSize: 14, lineHeight: 21, paddingHorizontal: 28, marginTop: 16 },
  actions: { flexDirection: 'row', gap: 10, paddingHorizontal: 20, marginTop: 18 },
  actionBtn: { flex: 1, height: 46, borderRadius: 23, borderWidth: 1.5, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  actionText: { fontSize: 14, fontWeight: '800' },
  statsCard: { flexDirection: 'row', backgroundColor: C.card, borderWidth: 1, borderColor: '#2E251D', borderRadius: 22, marginHorizontal: 20, marginTop: 18, paddingVertical: 14 },
  statCell: { flex: 1, alignItems: 'center', gap: 2 },
  statDivider: { borderLeftWidth: 1, borderLeftColor: '#2E251D' },
  statNum: { color: C.sand, fontSize: 22, fontWeight: '800' },
  statLabel: { color: C.gray, fontSize: 12 },
  tabs: { flexDirection: 'row', marginHorizontal: 20, marginTop: 22, borderBottomWidth: 1, borderBottomColor: C.line },
  tabBtn: { flex: 1, alignItems: 'center', paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: 'transparent', marginBottom: -1 },
  tabBtnOn: { borderBottomColor: C.teal },
  tabText: { color: C.gray, fontSize: 15, fontWeight: '700' },
  tabTextOn: { color: C.white, fontWeight: '800' },
  presetCard: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: C.card, borderWidth: 1, borderColor: '#2E251D', borderRadius: 20, padding: 14 },
  presetIcon: { width: 48, height: 48, borderRadius: 16, backgroundColor: C.surface2, borderWidth: 1, borderColor: '#2E251D', alignItems: 'center', justifyContent: 'center' },
  presetName: { color: C.white, fontSize: 15, fontWeight: '800', letterSpacing: 0.5 },
  presetDesc: { color: C.gray, fontSize: 12, marginTop: 2 },
  note: { color: C.gray, fontSize: 13, lineHeight: 20, textAlign: 'center', paddingHorizontal: 20, marginTop: 8 },
});
