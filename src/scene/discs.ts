// What one can do: turned wooden discs with the word for it carved on top, like the men of Chinese chess.

import * as THREE from 'three';
import { each, t } from '../lang';
import { shaded } from './light';
import { pack } from './pack';

export type DiscId = 'play' | 'pass' | 'hint' | 'sort' | 'group' | 'ways' | 'talk';

/** What is carved on them. They are known by the Chinese character, whatever the language. */
const CARVED: Record<string, string> = each(() => ({
  出: t('出牌|木饼'), 过: t('不出|木饼'), 帮: t('提示|木饼'), 理: t('理牌|木饼'), 组: t('成组|木饼'), 拆: t('拆开|木饼'), 聊: t('聊天|木饼'), 摆: t('排列|木饼'), 开: t('开始|木饼'), 续: t('继续|木饼'), 再: t('再来|木饼'), 重: t('重打|木饼'),
}));

/** Every character of them, for the font. */
export const discWords = () => Object.keys(CARVED).map((k) => CARVED[k]).join('');

const TURNED = [[0, 0.5], [0.8, 0.5], [0.845, 0.475], [0.9, 0.44], [0.96, 0.34], [1, 0.12], [1, -0.12], [0.96, -0.34], [0.86, -0.46], [0, -0.5]];

function grain(text: string, ink: string, wood: [string, string]): [THREE.Texture, THREE.Texture] {
  const n = 384;
  const make = () => {
    const c = document.createElement('canvas');
    c.width = c.height = n;
    return c;
  };
  const [color, height] = [make(), make()];
  const g = color.getContext('2d')!;
  const k = height.getContext('2d')!;
  const ground = g.createLinearGradient(0, 0, n, n);
  ground.addColorStop(0, wood[0]);
  ground.addColorStop(1, wood[1]);
  g.fillStyle = ground;
  g.fillRect(0, 0, n, n);
  k.fillStyle = '#808080';
  k.fillRect(0, 0, n, n);
  // year rings, cut lengthwise
  for (let i = 0; i < 90; i++) {
    const y = (i / 90) * n * 1.3 - n * 0.15 + Math.sin(i * 7.3) * 3;
    for (const [q, a] of [[g, 0.05 + 0.09 * Math.abs(Math.sin(i * 3.7))], [k, 0.1]] as const) {
      q.strokeStyle = `rgba(52,24,8,${a})`;
      q.lineWidth = 0.8 + 1.6 * Math.abs(Math.sin(i * 1.9));
      q.beginPath();
      for (let x = 0; x <= n; x += 16) q.lineTo(x, y + 9 * Math.sin(x / 95 + i * 0.05) + 15 * Math.exp(-(((x - n * 0.62) / 60) ** 2)) * Math.sin(i * 0.35));
      q.stroke();
    }
  }
  for (const [q, style, line] of [[g, ink, 9], [k, '#1c1c1c', 11]] as const) {
    q.strokeStyle = q.fillStyle = style;
    q.lineWidth = line;
    q.beginPath();
    if (text.length > 1) {
      // a word goes right across, and the ring makes way for it
      q.font = '100px "GD Display"';
      const size = Math.min(0.47, 79 / q.measureText(text).width) * n;
      const gap = Math.asin((size * 0.34 + n * 0.055) / (n * 0.365));
      q.arc(n / 2, n / 2, n * 0.365, Math.PI + gap, -gap);
      q.stroke();
      q.beginPath();
      q.arc(n / 2, n / 2, n * 0.365, gap, Math.PI - gap);
      q.stroke();
      q.font = `${size}px "GD Display"`;
      q.lineWidth = line * 0.7;
      q.lineJoin = 'round';
    } else {
      q.arc(n / 2, n / 2, n * 0.365, 0, 7);
      q.stroke();
      q.font = `${n * 0.5}px "GD Display"`;
    }
    q.textAlign = 'center';
    q.textBaseline = 'alphabetic';
    const m = q.measureText(text);
    const y = n / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    q.fillText(text, n / 2, y);
    if (text.length > 1) q.strokeText(text, n / 2, y);
  }
  const map = new THREE.CanvasTexture(color);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const raw = k.getImageData(0, 0, n, n).data;
  const red = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i++) red[i] = raw[i * 4];
  height.width = height.height = 0;
  const bump = new THREE.DataTexture(red, n, n, THREE.RedFormat);
  bump.generateMipmaps = true;
  bump.minFilter = THREE.LinearMipmapLinearFilter;
  bump.magFilter = THREE.LinearFilter;
  bump.needsUpdate = true;
  return [map, bump];
}

export class Disc {
  readonly mesh: THREE.Mesh;
  /** Where its middle is on the page and how large it is, in px. */
  readonly seen = { x: 0, y: 0, r: 0 };
  shown = false;
  /** Shown, but not yet. */
  wait = false;
  ready = true;
  held = false;
  over = false;
  private size = 0;
  private press = 0;
  private ink: string;
  private seq = 0;

  constructor(private readonly renderer: THREE.WebGLRenderer, readonly id: DiscId, private text: string, readonly strong: boolean) {
    const g = new THREE.LatheGeometry(TURNED.map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 64);
    // the character lies on the top: projected from above
    const [p, uv] = [g.getAttribute('position'), g.getAttribute('uv')];
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) * 0.5 + 0.5, -p.getZ(i) * 0.5 + 0.5);
    g.rotateX(Math.PI / 2);
    this.ink = strong ? '#f8eeda' : id === 'pass' ? '#1d3a33' : '#8c2014';
    this.mesh = new THREE.Mesh(g, shaded(new THREE.MeshPhysicalMaterial({ roughness: 0.5, clearcoat: 0.5, clearcoatRoughness: 0.28 })));
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.say(text);
  }
  say(text: string) {
    const m = this.mesh.material as THREE.MeshPhysicalMaterial;
    m.map?.dispose();
    m.bumpMap?.dispose();
    const [map, bump] = grain(CARVED[text] ?? text, this.ink, this.strong ? ['#c33422', '#96200f'] : ['#dcae74', '#b67c42']);
    [m.map, m.bumpMap] = [map, bump];
    m.bumpScale = 3.2;
    m.needsUpdate = true;
    this.text = text;
    const seq = ++this.seq;
    void pack(this.renderer, map).then((packed) => {
      if (packed === map) return;
      if (this.seq !== seq) return packed.dispose();
      m.map = packed;
      m.needsUpdate = true;
    }, () => {});
  }
  get word() {
    return this.text;
  }
  step(dt: number, size: number) {
    const k = 1 - Math.exp(-dt * 14);
    this.size += ((this.shown && !this.wait ? 1 : 0) - this.size) * k;
    this.press += ((this.held ? 1 : this.over ? -0.35 : 0) - this.press) * (1 - Math.exp(-dt * 26));
    this.mesh.visible = this.size > 0.02;
    this.mesh.scale.setScalar(size * this.size * (1 - 0.07 * Math.max(0, this.press)));
    const m = this.mesh.material as THREE.MeshPhysicalMaterial;
    const c = this.ready ? 1 : 0.5;
    const g = m.color.r + (c - m.color.r) * k;
    if (Math.abs(g - m.color.r) > 1e-5) m.color.setRGB(g, g, g);
    return this.press;
  }
}
