// The whole picture: where the camera stands, where the cards lie, who sits where, and what a finger touches.

import { renewed } from '../fresh';
import * as THREE from 'three';
import { aim, breaksIn, cardOf, layColumns, layRows, move, parted, places, rowUnits, shown, tallest, without, type Column, type Gap, type Laid, type Shape } from '../ui/arrange';
import { Kind, Phase, type Card as Type, type Look, type Move } from '../engine/engine';
import { computed } from '@preact/signals';
import { jokers, lang } from '../lang';
import { four } from '../suits';
import type { Scene } from '../table/protocol';
import { played } from '../table/settings';
import { Burst } from './burst';
import { beside, Card, CELL, Deck, H, LAYER, LYING, pose, W, type Pose } from './card';
import { Disc, discWords, type DiscId } from './discs';
import { Egg, TALL, type Mood } from './eggs';
import { faces } from './faces';
import { Dusk, Lamp } from './lamp';
import { leaves } from './light';
import { atEnd, mates, others, seating, type Seating } from './seating';
import { Mats } from './mats';
import { Minds } from './minds';
import { press } from './pack';
import { HOP, Path } from './path';
import { PHONE } from './sized';
import { Rites } from './rites';
import { isStrong, throwOf } from './throw';
import { company, lookOf } from '../looks';
import { panOf } from '../ui/words';
import { Workshop } from './workshop';
import { World } from './world';

export type View = 'home' | 'room' | 'table' | 'self';
interface Shot { at: [number, number, number]; to: [number, number, number]; fov: number; side: number; shift?: number }
/** `side` is what must be seen left and right, as a share of the distance. */
const SHOTS: Record<View, Shot> = {
  home: { at: [0, 15, 44], to: [0, 6.2, -6], fov: 30, side: 0.38 },
  room: { at: [0, 46, 60], to: [0, 1, -6], fov: 32, side: 0.66, shift: 0.175 },
  table: { at: [0, 33, 43], to: [0, 0.5, -4], fov: 34, side: 0.56 },
  // one's own egg, face to face, left of the panel in which its looks are chosen
  self: { at: [0, 12, 47], to: [0, 5.2, 14], fov: 27, side: 0.26, shift: 0.29 },
};
/** Before the match, where six play: three and three face each other, and each has an opponent on either side. */
const ROOM: [number, number][] = [[0, 14], [22, 4], [13, -12], [0, -26], [-13, -12], [-22, 4]];
const SIZE = 1.62;
/** Beyond eight cards a play needs two rows to keep every printed corner in sight. */
const ROW = 8;
/** What is left free between one's own cards and those of the one opposite, which both lie a little askew. */
const CLEAR = 0.45;
/** Allow for the suit 3 cm below the top and for the height of the row in front. */
const ROW_STEP = 4.36;
/** The space between the fans of red backs, measured from the middle of the table. */
const PLAY_EDGE = 18.3;
/** Cards that stand one above the other, in cm: what is seen of the lowest, and of each above it. */
const LOW = 3.9;
const STRIP = 1.72;
/** How much of each row is visible, down past the suit. */
const FRONT = 3.6;
const RISE = 3.7;
/** Rank, suit and wild mark end within the first 75 of the face's 384 units. */
const INDEX = W / 5;
/** Where they stand one above the other it has the rank and the suit side by side, and needs more. */
const PLACE = 1.8;
const TAP = 20;
/** The room below the suit for the band around a play, in cm. */
const BAND = 0.85;
/** From the last column of one play to the first of the next, in widths of a card: the table is seen between them. */
const APART = 1.07;
const DISC_DEPTH = 25;
/** Extra pixels inside the safe area for the thickness of the discs and the bend of the cards. */
const EDGE = 6;
const FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const X = new THREE.Vector3(1, 0, 0);
const turn = (axis: THREE.Vector3, a: number) => new THREE.Quaternion().setFromAxisAngle(axis, a);
/** Always the same little disorder for the same thing. */
const noise = (n: number) => {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
};

/** The outline of a card that lies on the table, a hair larger than it is. */
type Flat = [x: number, z: number][];
const flat = ({ at, turn: q, size }: Pose): Flat => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
  const v = new THREE.Vector3(a * (W / 2 + 0.05) * size, b * (H / 2 + 0.05) * size, 0).applyQuaternion(q);
  return [at.x + v.x, at.z + v.z];
});
/** Whether two of them lie over each other: no edge of either has the other one wholly on its outer side. */
const touch = (a: Flat, b: Flat) => [a, b].every((of) => of.every(([x, z], i) => {
  const [X, Z_] = of[(i + 1) % 4];
  const reach = (p: Flat) => p.map(([u, v]) => (u - x) * (Z_ - z) - (v - z) * (X - x));
  const [p, q] = [reach(a), reach(b)];
  return Math.max(...p) > Math.min(...q) && Math.max(...q) > Math.min(...p);
}));

/** Played cards the way one reads them: what counts first, wild cards last. */
export function spread(m: Move, level: number): Type[] {
  const wild = level * 4 + 1;
  const low = [Kind.Straight, Kind.StraightFlush, Kind.Tube, Kind.Plate].includes(m.kind) && m.key === 0;
  const rank = (c: Type) => (c >= 52 ? c : low && c >> 2 === 12 ? -1 : c >> 2);
  const n = (c: Type) => m.cards.filter((x) => x >> 2 === c >> 2 && x !== wild).length;
  return [...m.cards].sort((a, b) => +(a === wild) - +(b === wild) || (m.kind === Kind.FullHouse ? n(b) - n(a) : 0) || rank(a) - rank(b) || a - b);
}

export interface Touches {
  tap(id: number): void;
  /** A finger went over several cards. */
  sweep(ids: number[], on: boolean): void;
  /** Whether a card is chosen at this moment: what is drawn can be a frame or more behind. */
  picked?(id: number): boolean;
  /** Chosen cards were thrown onto the table; only there if one wants to play like that. */
  toss?(): void;
  disc(id: DiscId): void;
  /** A finger rests on a disc. True if that means something; then it is not a press any more. */
  /** Of the cards that the finger goes over: those that it chooses. */
  means(ids: number[]): number[];
  hold(id: DiscId): boolean;
  /** A finger rests on a card: which ones it takes up. */
  lift(id: number): number[];
  /** They were put down elsewhere in the hand: see `move` in ui/arrange.ts. */
  drop(ids: number[], at: number, into: boolean): void;
  menu(cell: number): void;
  egg(at: number): void;
  /** Nothing was hit. */
  miss(): void;
  landed(strength: number, pan: number): void;
  /** Something that is not a card coming down. */
  cue(what: 'gift' | 'defy' | 'heart', pan: number): void;
  /** A side has come one level further, or as far as it gets. */
  hopped(last: boolean): void;
}

/** How much is spent on the picture: what the machine can do, less than that for the battery, or all there is. */
export type Drive = 'auto' | 'save' | 'full';
/** Seconds between two pictures while nothing but a little breathing is to be seen: less than a tenth of a pixel moves in them. */
const CALM = 1 / 20;
const LOOKING = 1 / 30;
/** When nobody has touched anything and nothing has come for so long, the device lies on the table. */
const LEFT = { after: 45, every: 1 / 10 };

/** How high the biggest bomb may be in the picture, and how much it leans towards whoever looks. */
const PRIZE = { high: 0.21, lean: 0.85 };
/** The system has taken the graphics chip away. */
export class Lost extends Error {
  override name = 'Lost';
}

export class Stage {
  readonly canvas = document.createElement('canvas');
  readonly discs: Record<DiscId, Disc>;
  touches: Partial<Touches> = {};
  /** Called when things have moved on the page: where the heads of the eggs are and so on. */
  onplace: (at: Places) => void = () => {};
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  // Nothing comes nearer than 4 cm. From 1 on, a depth buffer of 16 bits could not tell two cards on the table apart.
  private camera = new THREE.PerspectiveCamera(34, 2, 4, 400);
  /** Where the camera stands but for its swaying. */
  private base = new THREE.PerspectiveCamera(34, 2, 4, 400);
  private world: World;
  private burst = new Burst();
  private path = new Path();
  private lamp = new Lamp();
  private dusk = new Dusk();
  /** What happens a little later, by the clock of the picture. */
  private plans: { at: number; what: () => void }[] = [];
  private deck!: Deck;
  /** Who talks, as seen from one's own seat: 0 oneself, then to the right. */
  speaking: ReadonlySet<number> = new Set();
  /** As many as can sit at a table; those without a seat are not seen. */
  private eggs: Egg[] = [];
  /** Who sits where: as many as the scene has seats. */
  private sits: Seating = seating(4);
  private workshop!: Workshop;
  /** Which chairs are still empty. */
  private empty: boolean[] = [];
  private mats = new Mats();
  private size = { w: 1, h: 1 };
  private margins = { left: 0, right: 0, bottom: 0 };
  private view: View = 'home';
  private shot = { at: new THREE.Vector3(), to: new THREE.Vector3(), fov: 34 };
  private sway = new THREE.Vector2();
  private swayTo = new THREE.Vector2();
  private shake = 0;
  /** While a bomb is in the air the light goes down and one leans in; when it lands the light flares up. */
  private hush = { now: 0, to: 0, until: 0 };
  private flare = 0;
  /** How much narrower the picture is while one leans in: what is held shrinks as much, and so stays where it is. */
  private leant = 1;
  /** How far the place is moved to the left, as a share of the width. */
  private shift = 0;
  private last = 0;
  private clock = 0;
  private hand = new Map<number, Card>();
  private orphans: Card[] = [];
  private columns: Column[] = [];
  private chosen: ReadonlySet<number> = new Set();
  private swept = new Set<number>();
  private meant = new Set<number>();
  /** The card under the finger, the pointer or the keys. */
  over: number | null = null;
  private menu: { cell: number; card: Card }[] = [];
  private titles: Card[] = [];
  private spots = new Map<number, { i: number; cards: Card[] }>();
  private fans = new Map<number, Card[]>();
  private pile: Card[] = [];
  private rites!: Rites;
  private minds!: Minds;
  private shown: Scene | null = null;
  private over_ = false;
  private ray = new THREE.Raycaster();
  private gone = new AbortController();
  still = false;

  private constructor() {
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // from the beginning: a phone may take the chip away while everything is still on its way
    this.canvas.addEventListener('webglcontextlost', () => this.onlost(), { signal: this.gone.signal });
    press(this.renderer);
    this.canvas.className = 'world';
    // a phone: its picture is some 2100 pixels wide, and its memory is short
    this.world = new World(this.renderer, this.scene, 2048, PHONE ? 2048 : 4096);
    this.discs = { play: new Disc(this.renderer, 'play', '出', true), pass: new Disc(this.renderer, 'pass', '过', false), hint: new Disc(this.renderer, 'hint', '帮', false), sort: new Disc(this.renderer, 'sort', '理', false), group: new Disc(this.renderer, 'group', '组', false), ways: new Disc(this.renderer, 'ways', '摆', false), talk: new Disc(this.renderer, 'talk', '聊', false) };
    for (const d of Object.values(this.discs)) this.scene.add(d.mesh);
    this.scene.add(this.mats.group, this.burst.group, this.path.group, this.dusk.mesh, this.lamp.mesh);
    // in another language other words are carved
    const words = computed(() => `${lang.value} ${jokers.value} ${four.value}`);
    let now = words.peek();
    const follow = words.subscribe((next) => {
      if (next === now) return;
      now = next;
      for (const d of Object.values(this.discs)) d.say(d.word);
      void faces(this.renderer, this.sheet(), lang.peek(), jokers.peek()).then((made) => (now === next && !this.gone.signal.aborted ? this.deck.print(made) : made.dispose()), () => {});
    });
    this.gone.signal.addEventListener('abort', follow);
  }

  /** The event that tells it comes later than what fails because of it. */
  private get lost() {
    return this.renderer.getContext().isContextLost();
  }
  /** `looks` are those that will be seen first. Fails with `Lost` when the chip was taken away meanwhile. */
  static async open(host: HTMLElement, place: string, looks: string[]): Promise<Stage> {
    await document.fonts.load('80px "GD Display"', discWords());
    const s = new Stage();
    try {
      await s.fill(host, place, looks);
      if (!s.lost) return s;
    } catch (e) {
      if (!s.lost) throw (s.close(), e);
    }
    s.close();
    throw new Lost();
  }
  private async fill(host: HTMLElement, place: string, looks: string[]) {
    const s = this;
    Object.assign(s.canvas, { stage: s });
    const [picture, workshop] = await Promise.all([faces(s.renderer, s.sheet(), lang.peek(), jokers.peek()), Workshop.open(s.renderer, looks), s.world.enter(place, s.scene).catch(async () => (await renewed()) || s.world.enter('yard', s.scene))]);
    s.deck = new Deck(picture);
    s.scene.add(s.deck.mesh);
    s.rites = s.ritual();
    s.minds = new Minds(s.eggs, () => s.sits);
    s.workshop = workshop;
    s.populate(4);
    s.eggs.forEach((e, i) => looks[i] && e.wear(looks[i]));
    host.prepend(s.canvas);
    s.listen();
    s.look(true);
    s.seat();
    // All shaders at once, before the first picture. The tone mapping is part of them.
    s.renderer.toneMapping = s.world.tone;
    await s.renderer.compileAsync(s.scene, s.camera);
    await s.rehearse();
    workshop.warm = async (o) => {
      o.traverse((x) => {
        const m = (x as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        for (const t of [m?.map, m?.normalMap]) if (t) s.renderer.initTexture(t);
      });
      await s.renderer.compileAsync(o, s.camera, s.scene);
    };
    s.next();
  }
  /** There are always four; two more come when they are needed. */
  private populate(n: number) {
    while (this.eggs.length < n) {
      const egg: Egg = new Egg(this.workshop, () => (this.workshop.rest(this.eggs.map((e) => e.look)), this.stir(2)));
      egg.root.visible = false;
      this.eggs.push(egg);
      this.scene.add(egg.root);
    }
  }
  /** What is seen only later is drawn once behind the veil: its shaders would stop the first bomb and the last trick. */
  private async rehearse() {
    for (const e of this.eggs) e.end('gold');
    await this.renderer.compileAsync(this.scene, this.camera);
    this.burst.ring.visible = true;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
    this.burst.ring.visible = false;
    for (const e of this.eggs) e.end(null);
  }
  /** How wide the picture with the faces may be. */
  private sheet = () => Math.min(this.renderer.capabilities.maxTextureSize, PHONE ? 2880 : 3840);
  close() {
    cancelAnimationFrame(this.asked);
    clearTimeout(this.sleep);
    this.sleep = undefined;
    this.renderer.dispose();
    this.gone.abort();
    // else its memory waits for the garbage collector
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }

  /** `tell` hears how much of it has arrived. Fails where it cannot be had, and then one stays where one was. */
  async enter(place: string, tell?: (share: number) => void) {
    try {
      await this.world.enter(place, this.scene, tell);
    } catch (e) {
      // the stage that takes the place of this one goes there
      if (this.lost) return new Promise<never>(() => {});
      throw e;
    }
    this.cast = -1;
    this.stir();
  }
  get place() {
    return this.world.shown;
  }

  // ---- size and camera ----

  resize(w: number, h: number, margins: Stage['margins']) {
    this.size = { w, h };
    this.margins = margins;
    this.fit();
    // When the browser bar returns, the old positions can already be off screen.
    if (this.view === 'table') this.layHand(true);
    // a canvas of another size is empty
    this.stir();
  }
  private fit() {
    const { w, h } = this.size;
    const full = this.drive === 'full';
    const most = Math.min(devicePixelRatio, full ? 3 : w * h > 700_000 ? 2 : 2.5);
    const sharp = full ? 1 : this.drive === 'save' ? Math.min(0.72, this.sharp) : this.sharp;
    this.renderer.setPixelRatio(Math.max(1, Math.min(most, Math.sqrt((full ? 15e6 : 6.5e6) / (w * h))) * sharp));
    this.renderer.setSize(w, h, false);
    Object.assign(this.canvas.style, { width: `${w}px`, height: `${h}px` });
    this.look(true);
  }
  private drive: Drive = 'auto';
  setDrive(drive: Drive) {
    if (drive === this.drive) return;
    this.drive = drive;
    this.trial = null;
    this.sharp = 1;
    this.fit();
    this.stir();
  }
  setView(view: View) {
    if (view === this.view) return;
    this.stir(3);
    this.view = view;
    this.seat();
    // the page may have shown a round that is over already
    this.over_ = false;
    if (view === 'table') return void (this.shown && this.gather(this.shown));
    this.sweepTable();
    for (const c of this.hand.values()) c.fade = 0.3;
    this.hand.clear();
    this.columns = [];
    this.chosen = new Set();
    this.over = null;
  }
  private target() {
    const s = { ...SHOTS[this.view] };
    // on a small screen the hand takes more of it, and the table moves up
    if (this.view === 'table' && this.size.h < 360) s.to = [0, 0.5, -0.5];
    // Leave room for both rows of plays above a raised hand at the table for six.
    const many = this.sits.n > 4;
    if (this.view === 'table' && many) Object.assign(s, { at: [0, 36, 45], to: [0, 0.5, this.size.h < 360 ? -1.6 : -2.6], side: 0.57 });
    // on an upright page one looks down more steeply: what lies on the table fills the height
    const up = this.upright;
    if (up) Object.assign(s, many ? { at: [0, 36 + 16 * up, 45 - 9 * up], to: [0, 0.5, -2.6 + 5.6 * up], side: 0.57 - 0.01 * up } : { at: [0, 33 + 17 * up, 43 - 9 * up], to: [0, 0.5, -4 + 7.5 * up], side: 0.56 - 0.03 * up });
    if (this.view === 'table') s.to = [s.to[0], s.to[1], s.to[2] + this.lack];
    // when a round is over one leans back and looks at everybody
    if (this.view === 'table' && this.over_) Object.assign(s, this.final ? { at: [0, 19, 47], to: [0, 2.6, -3], side: 0.46 } : { at: [0.5, 36 + 17 * this.narrow, 49 - 12 * this.narrow], to: [0, 0.2, -1.6 + 4 * this.narrow], side: 0.56 });
    // where there is room beside the title, the menu is held there
    if (this.view === 'home') {
      s.shift = this.beside ? 0.17 : 0;
      if (!this.beside) Object.assign(s, { to: [0, 3.6, -6], side: 0.44, fov: 36 });
    }
    const aspect = this.size.w / this.size.h;
    // on an upright page the panel is below
    if (this.view === 'self' && aspect < 1) Object.assign(s, { at: [0, 9, 66], to: [0, -5.3, 14], shift: 0 });
    return { ...s, fov: THREE.MathUtils.radToDeg(2 * Math.atan(Math.max(Math.tan(THREE.MathUtils.degToRad(s.fov / 2)), s.side / aspect))) };
  }
  private get beside() {
    return this.size.w / this.size.h > 1.6;
  }
  /** Here the hand is held so near that it would leave the picture if one looked from further to the side. */
  private get tall() {
    return this.size.w / this.size.h < 1.4;
  }
  private readonly fromInv = new THREE.Matrix4();
  private readonly lookAtV = new THREE.Vector3();
  private readonly lookToV = new THREE.Vector3();
  private readonly lookSpin = new THREE.Quaternion();
  private readonly lookMove = new THREE.Matrix4();
  private readonly qA = new THREE.Quaternion();
  private readonly qB = new THREE.Quaternion();
  private readonly qC = new THREE.Quaternion();
  private readonly vScratch = new THREE.Vector3();
  private readonly pScratch: Pose = pose();
  /** How much the page is higher than wide, from none to all that matters. Then the plays lie larger and further apart, and the hand in two rows. */
  private get upright() {
    return this.view === 'table' && !this.over_ ? this.narrow : 0;
  }
  private get narrow() {
    return THREE.MathUtils.clamp((1 - this.size.w / this.size.h) / 0.2, 0, 1);
  }
  private spotZ(at: number): number {
    const [, z] = this.sits.spots[at];
    return z + (atEnd(at, this.sits.n) ? 5.4 : this.sits.n > 4 ? 1.2 : 0) * this.upright;
  }
  /** Where the play of a seat lies. */
  private spot(at: number): [number, number, number] {
    const [x, z, a] = this.sits.spots[at];
    return [x, z + (atEnd(at, this.sits.n) ? 5.4 : this.sits.n > 4 ? 1.2 : 0) * this.upright, a];
  }
  private look(now: boolean, dt = 0) {
    const hasHand = this.hand.size > 0;
    if (hasHand) this.fromInv.copy(this.camera.matrixWorldInverse);
    const t = this.target();
    const k = now ? 1 : 1 - Math.exp(-dt * 2.6);
    this.shot.at.lerp(this.lookAtV.set(...t.at), k);
    this.shot.to.lerp(this.lookToV.set(...t.to), k);
    this.shot.fov += (t.fov - this.shot.fov) * k;
    this.shift += ((t.shift ?? 0) - this.shift) * k;
    for (let ci = 0; ci < 2; ci++) {
      const c = ci ? this.camera : this.base;
      c.fov = this.shot.fov;
      c.aspect = this.size.w / this.size.h;
      c.position.copy(this.shot.at);
      c.lookAt(this.shot.to);
      if (Math.abs(this.shift) > 0.001) c.setViewOffset(this.size.w, this.size.h, this.shift * this.size.w, 0, this.size.w, this.size.h);
      else c.clearViewOffset();
      c.updateProjectionMatrix();
    }
    this.base.updateMatrixWorld();
    if (!this.still) {
      this.sway.lerp(this.swayTo, 1 - Math.exp(-dt * 3));
      this.camera.position.x += this.sway.x * (this.view !== 'table' ? 1.7 : this.tall ? 0 : 1.3) + Math.sin(this.clock * 0.31) * (this.view === 'table' && this.tall ? 0.07 : 0.22);
      this.camera.position.y += this.sway.y * 0.9 + Math.sin(this.clock * 0.23) * 0.16;
      this.camera.lookAt(this.shot.to);
      if (this.shake > 0.01) {
        this.camera.position.x += Math.sin(this.clock * 83) * this.shake * 0.5;
        this.camera.position.y += Math.sin(this.clock * 97 + 1) * this.shake * 0.7;
        this.camera.rotateZ(Math.sin(this.clock * 71) * this.shake * 0.007);
      }
    }
    const before = this.leant;
    this.leant = 1;
    if (this.hush.now > 0.002) {
      const wide = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
      this.camera.fov *= 1 - this.hush.now * 0.075;
      this.leant = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) / wide;
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld();
    // Follow the camera straight away, even when a bomb shakes the table.
    // Only the movement within the hand should ease towards its goal.
    if (hasHand) {
      const less = this.leant / before;
      const spin = this.lookSpin.setFromRotationMatrix(this.fromInv).premultiply(this.camera.quaternion);
      const move = this.lookMove.makeScale(less, less, 1).multiply(this.fromInv).premultiply(this.camera.matrixWorld);
      for (const c of this.hand.values()) if (!c.flight) {
        c.now.at.applyMatrix4(move);
        c.now.turn.premultiply(spin);
        c.now.size *= less;
        c._dirty = true;
      }
    }
  }

  /** Part of the full resolution: a slower machine gets fewer pixels rather than fewer frames. */
  private sharp = 1;
  private slow = 0;
  /** Another resolution is being tried, and the frames since then are counted. */
  private trial: { from: number; slow: number; n: number; sum: number } | null = null;
  /** When to try again, and how long to wait after the next try that did not help. */
  private retry = { down: 0, up: 20, wait: 20, rest: 90 };
  private pace(gone: number) {
    this.slow = this.slow * 0.97 + Math.min(gone, 0.1) * 0.03;
    const t = this.trial;
    const set = (sharp: number) => {
      this.sharp = sharp;
      this.fit();
    };
    if (t) {
      t.sum += gone;
      if (++t.n < 45) return;
      const now = t.sum / t.n;
      this.trial = null;
      this.slow = now;
      if (this.sharp < t.from) {
        // A phone that saves power draws half the frames whatever there is to draw: then better all the pixels.
        if (now > t.slow * 0.85) set(t.from), (this.retry.down = this.clock + this.retry.rest), (this.retry.rest *= 2);
        this.retry.up = this.clock + this.retry.wait;
      } else if (now > 0.021) {
        set(t.from);
        this.retry.wait *= 2;
        this.retry.up = this.clock + this.retry.wait;
      }
    } else if (this.slow > 0.023 && this.sharp > 0.55 && this.clock > this.retry.down) this.attempt(Math.max(0.55, this.sharp * 0.72), set);
    else if (this.slow < 0.0185 && this.sharp < 1 && this.clock > this.retry.up) this.attempt(Math.min(1, this.sharp / 0.8), set);
  }
  private attempt(sharp: number, set: (sharp: number) => void) {
    this.trial = { from: this.sharp, slow: this.slow, n: 0, sum: 0 };
    set(sharp);
  }
  private awake = 0;
  private rested = false;
  /** Full speed for a while: something moves or is touched. */
  private stir(seconds = 1.2) {
    this.news = this.clock;
    this.awake = Math.max(this.awake, this.clock + seconds);
    if (this.sleep) this.next();
  }
  private away = false;
  /** Nobody sees it yet: nothing is drawn. */
  hold(on: boolean) {
    this.away = on;
    this.canvas.hidden = on;
    cancelAnimationFrame(this.asked);
    clearTimeout(this.sleep);
    this.last = performance.now();
    if (!on) this.next();
  }
  private asked = 0;
  private sleep: ReturnType<typeof setTimeout> | undefined;
  /**
   * Asks for the next picture. To ask at every turn of the screen and draw nothing costs half as much as drawing, and keeps
   * the screen at its highest rate: so one sleeps until shortly before.
   */
  private next(wait = 0) {
    if (this.away) return;
    clearTimeout(this.sleep);
    cancelAnimationFrame(this.asked);
    this.sleep = undefined;
    const ask = () => {
      this.sleep = undefined;
      this.asked = requestAnimationFrame((t) => {
        try {
          this.frame(t);
        } finally {
          // whatever goes wrong in one picture, the table does not stand still from then on
          this.next(this.every() - (performance.now() - this.last) / 1000);
        }
      });
    };
    if (wait > 0.02) this.sleep = setTimeout(ask, wait * 1000 - 12);
    else ask();
  }
  /** When something was touched or came last. */
  private news = 0;
  /** When the shadows were drawn last. */
  private cast = -1;
  /** Seconds to the next picture, 0 for as soon as the screen takes one. */
  private every(): number {
    // behind the window of a train one would see every step, and in the face of somebody who speaks
    const lively = this.world.lively || this.speaking.size > 0;
    if (this.clock - this.news > LEFT.after) return lively ? LOOKING : LEFT.every;
    const save = this.drive === 'save';
    if (this.clock < this.awake) return save ? LOOKING : 0;
    if (this.drive === 'full') return 0;
    const calm = this.eggs.every((e) => !e.root.visible || (!e.turning && (e.mood === 'calm' || e.mood === 'away') && !e.nerve));
    return lively ? LOOKING : save ? 1 / 15 : calm ? CALM : LOOKING;
  }
  private frame(ms: number) {
    const gone = (ms - this.last) / 1000;
    // Whatever moves by itself has to be named here, or it is seen at the rate of a picture that rests.
    const moving = this.deck.busy || this.burst.busy || this.world.busy || this.shake > 0.02 || this.path.busy || this.lamp.busy || this.dusk.busy || this.plans.length > 0 || this.rites.busy || this.hush.to > 0 || this.hush.now > 0.01 || this.flare > 0.01 || this.eggs.some((e) => e.root.visible && e.busy);
    if (moving) this.stir(0.4);
    // the first hops of the winners are seen in full, not those of a whole evening
    const hops = this.eggs.some((e) => e.hops);
    if (hops && this.clock - this.news < 6) this.awake = Math.max(this.awake, this.clock + 0.1);
    // while nothing happens but a little swaying, a few pictures are enough, and the phone stays cool
    const every = this.every();
    // the screen is never quite on time
    if (gone > 0 && gone < every - 0.006) return;
    const woken = this.rested && !every;
    this.rested = every > 0;
    if (!every && !woken && gone < 0.2 && this.drive === 'auto') this.pace(gone);
    // What begins after a rest begins at its beginning. What is too slow goes slower, it does not jump.
    const dt = woken ? Math.min(0.017, gone) : Math.min(Math.max(0.05, every * 1.25), gone || 0.016);
    this.last = ms;
    this.clock += dt;
    if (!this.still) leaves.uWind.value.z = this.clock;
    this.shake *= Math.exp(-dt * 9);
    if (this.clock > this.hush.until) this.hush.to = 0;
    this.hush.now += (this.hush.to - this.hush.now) * (1 - Math.exp(-dt * (this.hush.to ? 9 : 13)));
    this.flare *= Math.exp(-dt * 5.5);
    this.look(false, dt);
    this.layHand();
    this.rites.step(dt);
    this.layPrize();
    this.deck.step(dt);
    this.minds.step(dt, this.rites.gaze, this.still);
    this.eggs.forEach((e, i) => {
      e.speaking = this.speaking.has(i);
      e.step(dt, this.clock);
    });
    this.world.step(dt, this.base);
    this.path.step(dt);
    this.lamp.strength = this.world.turn;
    this.lamp.step(dt, this.clock, this.still);
    this.dusk.step(dt, this.still);
    for (const p of this.plans.filter((x) => x.at <= this.clock)) this.plans.splice(this.plans.indexOf(p), 1), p.what();
    this.burst.step(dt);
    this.layDiscs(dt);
    this.follow();
    this.renderer.toneMapping = this.world.tone;
    this.renderer.toneMappingExposure = this.world.exposure * (1 - 0.55 * this.hush.now) * (1 - 0.1 * this.dusk.deep) * (1 + this.flare);
    // breathing moves a shadow by less than one can see
    if (moving || hops || Math.abs(this.clock - this.cast) > (every ? 0.09 : 0.03)) {
      this.renderer.shadowMap.needsUpdate = true;
      this.cast = this.clock;
    }
    this.renderer.render(this.scene, this.camera);
    this.tell();
  }

  // ---- where things are ----

  /** From the space of the camera, in cm, into the world. */
  private held(x: number, y: number, z: number, q: THREE.Quaternion, size = 1, frame = this.base): Pose {
    const p = pose(x * this.leant, y * this.leant, z, q.clone(), size * this.leant);
    p.at.applyMatrix4(frame.matrixWorld);
    p.turn.premultiply(frame.quaternion);
    return p;
  }
  private heldInto(out: Pose, x: number, y: number, z: number, q: THREE.Quaternion, size = 1, frame = this.base): Pose {
    out.at.set(x * this.leant, y * this.leant, z).applyMatrix4(frame.matrixWorld);
    out.turn.copy(frame.quaternion).multiply(q);
    out.size = size * this.leant;
    return out;
  }
  private frame_ = (far: number) => {
    const high = Math.tan(THREE.MathUtils.degToRad(this.base.fov / 2)) * far;
    return { high, wide: high * this.base.aspect, px: this.size.h / (2 * high) };
  };
  big = false;
  /** The discs one plays with lie under the left thumb. */
  private lefty = false;
  setLefty(on: boolean) {
    this.lefty = on;
    this.stir();
  }
  /** The hand is only looked at: held further away, in one row, so that there is room above it. */
  lookedAt = false;
  /** All hands lie open on the page: nobody holds anything. */
  open = false;
  /** What is tried does not count: then nobody goes further at the end, and the way to the ace is not laid out. */
  counts = true;

  private shape: Shape = 'auto';
  private gap: Gap = 1;
  setShape(shape: Shape, gap: Gap) {
    this.shape = shape;
    this.gap = gap;
    this.stir();
  }
  /** Cards that the finger has taken up, where it is on the page, and where they would go. */
  private carried: { ids: number[]; x: number; y: number; at: number; into: boolean } | null = null;
  /** The columns as they would be if the finger let go now. */
  private get held_() {
    const c = this.carried;
    return c ? move(this.columns, c.ids, c.at, c.into) : this.columns;
  }

  /** On an upright phone an edge tab can cover the bottom 24 px of the turned table. */
  private get handInset() {
    return Math.max(this.margins.bottom + EDGE, this.turned ? 26 : 0);
  }
  private rowGap(whole: boolean) {
    return (whole ? 0.75 : 0.28) * [0.25, 1, 1.7][this.gap];
  }
  /** How far away the hand is held: further where less than the whole corner of a card would be seen. */
  private get reach() {
    let far = this.held_far;
    if (this.lookedAt || !this.columns.length) return far;
    const least = this.shape === 'columns' ? PLACE : INDEX;
    for (let i = 0; i < 24; i++) {
      const { wide, px } = this.frame_(far);
      const room = 2 * wide - (this.margins.left + this.margins.right) / px - 2.25 - W;
      if (this.lay(this.held_, room, px).step >= least) break;
      far *= 1.03;
    }
    return far;
  }
  /** On a page that is not so wide a little further, until the rank of each of 27 cards is seen. */
  private get held_far() {
    if (this.lookedAt) return 40;
    const near = (this.big ? 24 : 27.5) * (1 - (this.shape === 'fan' ? 0 : 0.3) * this.upright);
    const { wide, high, px } = this.frame_(near);
    const edges = (this.margins.left + this.margins.right) / px;
    if (this.shape === 'columns' && this.columns.length) {
      // Fit even the top of a chosen column below the plays.
      const tall = (FRONT + 1.05 + STRIP * (Math.max(3, tallest(this.columns)) - 1)) / (high * (this.big ? 0.94 : 0.88) - this.handInset / px);
      const ends = breaksIn(this.columns);
      const broad = (2.25 + W + 1.45 * (places(this.columns) - 1 - ends) + (ends && W * APART) * ends) / (2 * wide - edges);
      return near * THREE.MathUtils.clamp(Math.max(tall, broad), 1, 2);
    }
    const step = (2 * wide - edges - 2.25 - W - 12 * 0.28) / 27;
    const broad = ((this.big ? 0.135 : 0.16) * W) / step;
    // On a short phone the two rows and the insets still need to leave room for the trick.
    const tall = this.view === 'table' && this.shape !== 'fan' ? (FRONT + RISE) / (high * (this.big ? 0.9 : 0.8) - this.handInset / px) : 0;
    const far = near * Math.max(Math.min(tall, 2), THREE.MathUtils.clamp(broad, 1, 1.35));
    // One row must show the whole index, even for pairs with no gap between them.
    // In Auto keep large cards large, and only move a normal hand back if it stays easy to tap.
    const cols = this.columns;
    const single = this.shape === 'fan' || cols.length === 1;
    if (!cols.length || (!single && (this.shape !== 'auto' || this.big || this.upright > 0.5))) return far;
    const gaps = (this.rowGap(cols.some((c) => c.whole)) + 0.55) * (cols.length - 1);
    const span = 2.25 + W + gaps + INDEX * (rowUnits(cols) - 1);
    const fit = (span * px) / Math.max(1, this.usableWidth - 1); // one pixel for rounding
    return single || INDEX * px >= TAP * fit ? Math.max(far, near * fit) : far;
  }
  /** From one play to the next, at least: less where the cards of one play would hide each other's corner. */
  private apart(cols: Column[], room: number) {
    const ends = breaksIn(cols);
    return THREE.MathUtils.clamp((room - (places(cols) - 1 - ends) * PLACE) / Math.max(1, ends), PLACE * 1.3, W * APART);
  }
  /** In how many rows they lie. That stays while a card is carried, or everything would jump under the finger. */
  private rows: 1 | 2 = 1;
  private laidCache: { cols: Column[]; shape: Shape; gap: Gap; room: number; px: number; lookedAt: boolean; laid: Laid } | null = null;
  /** Where the cards lie, in cm before the camera, from the middle of the hand. */
  private lay(cols: Column[], room: number, px: number): Laid {
    if (!this.carried && this.laidCache && this.laidCache.cols === cols && this.laidCache.shape === this.shape && this.laidCache.gap === this.gap && this.laidCache.room === room && this.laidCache.px === px && this.laidCache.lookedAt === this.lookedAt) {
      return this.laidCache.laid;
    }
    const whole = cols.some((c) => c.whole);
    let laid: Laid;
    if (this.lookedAt) laid = layRows(cols, { room, most: whole ? 1.5 : 2.3, least: 0, rows: 1, gap: () => 0.28 });
    else if (this.shape === 'columns') laid = layColumns(cols, { room, most: [3.4, 4.4, 4.4][this.gap], strip: STRIP, gap: this.gap === 2 ? 0.4 : 0, apart: [this.apart(cols, room), W * (APART + 0.2)] });
    else {
      const gap = this.rowGap(whole);
      laid = layRows(cols, {
        room, most: whole ? 1.5 : 2.3, least: Math.max(INDEX, TAP / px), rows: this.shape === 'rows' ? 2 : this.shape === 'fan' ? 1 : this.carried ? this.rows : undefined,
        gap: (a, b) => (parted(a, b) ? gap + 0.55 : Math.min(gap, 0.28)),
      });
    }
    if (!this.carried && !this.lookedAt) this.laidCache = { cols, shape: this.shape, gap: this.gap, room, px, lookedAt: this.lookedAt, laid };
    return laid;
  }
  /** Some of the cards are held as a play. */
  private get banded() {
    return !this.lookedAt && this.columns.some((c) => c.whole && c.ids.length > 1);
  }
  /** For the page, which writes on them: see `Places.hand`. */
  private marks: Places['hand'] = null;
  /** The curve of the hand, also used to decide which row a finger is pointing at. */
  private handArc(half: number, px: number, two: boolean) {
    const stacked = !this.lookedAt && this.shape === 'columns';
    // The suit ends 3 cm below the top (198 of 556 in art/faces/parts.mjs). Allow for the tilt.
    const inset = this.handInset / px;
    // a band with the name of the play lies below the suit, 15 px high at least (`marks` in layHand)
    const corner = 3.12 + inset + (this.banded ? Math.max(BAND, 16 / px) : 0);
    const seen = Math.max(FRONT + inset, this.banded ? corner : 0, stacked ? LOW : two ? FRONT : this.lookedAt ? 4.6 : 5.3);
    // Limit the drop at the outside corner, not just at the centre of the last card.
    const curve = Math.min(stacked ? 0.002 : two ? 0.004 : this.lookedAt ? 0.003 : 0.0067, (seen - corner) / (half * half));
    return { seen, curve };
  }
  private layHand(resized = false) {
    const far = this.reach;
    // what is held further away is drawn smaller instead, or the table would be before it
    const less = Math.min(1, 27.5 / far) * (this.tall ? 0.4 : 1);
    const { high, wide, px } = this.frame_(far);
    const left = -wide + this.margins.left / px + 1.25;
    const right = wide - this.margins.right / px - 1;
    if (this.view === 'home' && this.menu.length) {
      const n = this.menu.length;
      const beside = this.beside;
      const step = Math.min(beside ? 3.1 : 3.9, (right - left - W) / Math.max(1, n - 1));
      const bottom = this.margins.bottom / px;
      // Under the title the menu gets the lower third. Leave room for the outside cards, which hang lower the more there are.
      const end = ((n - 1) / 2) * step;
      const rise = H / 2 + Math.max(1.25, end * end * 0.0105 + Math.sin(end * 0.021) * (W / 2) + 0.6);
      const scale = beside ? 1 : THREE.MathUtils.clamp((high * 2 / 3 - bottom) / (rise + H / 2), 0.5, 1);
      const mid = beside ? (this.shift + 0.235) * 2 * wide : 0;
      const { qA, qB, pScratch } = this;
      qB.setFromAxisAngle(Y, 0.05);
      this.menu.forEach(({ cell, card }, i) => {
        const x = (i - (n - 1) / 2) * step;
        const a = -x * 0.021;
        const up = this.over === -cell ? 1.5 : 0;
        // Keep the lettering inside the safe area as the camera rocks. The menu stays in front of the table.
        const k = 0.3 * (1 - i * 0.07 / far);
        const cx = mid + (x + Math.sin(-a) * up) * scale;
        const cy = -high + bottom + (rise - x * x * 0.0105 + up) * scale;
        qA.setFromAxisAngle(Z, a).multiply(qB);
        card.to(this.heldInto(pScratch, cx * k, cy * k, -far * k, qA, scale * k, this.camera));
      });
      return;
    }
    const cols = this.held_;
    if (!cols.length) return;
    const laid = this.lay(cols, right - left - W, px);
    const mid = (left + right) / 2;
    const two = laid.rows > 1;
    this.rows = two ? 2 : 1;
    const stacked = !this.lookedAt && this.shape === 'columns';
    const { seen, curve } = this.handArc((right - left) / 2, px, two);
    // Leave the suit of the row behind in sight when a card in front is chosen.
    // while one looks back the strip lies right above them
    const lift = this.lookedAt ? 0.6 : stacked ? 0.85 : two ? 0.55 : 1.55;
    const fullLift = stacked || two ? lift : lift + 0.1;
    const c_ = this.carried;
    const { qA, qB, qC, pScratch, vScratch } = this;
    qB.setFromAxisAngle(Y, 0.05);
    qC.setFromAxisAngle(X, stacked ? 0.03 : -0.04);
    qB.multiply(qC);
    let order = 0;
    const page = (x: number, y: number): [number, number] => [Math.round(this.size.w / 2 + x * px), Math.round(this.size.h / 2 - y * px)];
    const stop = this.size.h - Math.round(Math.max(0, this.handInset - EDGE));
    this.marks = c_ || this.view !== 'table' || this.lookedAt ? null : { cols: cols.map(() => null), top: Math.min(stop - 15, Math.max(page(0, -high + seen - 3.1)[1], stop - Math.max(18, this.size.h / 34))), bottom: stop, wild: [], cm: Math.round(px * 10) / 10 };
    for (const part of laid.parts) {
      if (this.marks && !part.row) {
        const [l, r] = [page(mid + part.cards[0].x - W / 2, 0)[0], page(mid + part.cards[part.cards.length - 1].x + W / 2, 0)[0]];
        const was = this.marks.cols[part.col];
        this.marks.cols[part.col] = was ? [Math.min(was[0], l), Math.max(was[1], r)] : [l, r];
      }
      const c = cols[part.col];
      let raised = true;
      for (let ci = 0; ci < c.ids.length; ci++) if (!this.chosen.has(c.ids[ci])) { raised = false; break; }
      const back = part.row > 0;
      for (const { id, x, y } of part.cards) {
        const card = this.hand.get(id);
        // above another card only the strip at its top is seen
        if (card) {
          const word = (cardOf(id) === 52 || cardOf(id) === 53) && jokers.value !== 'zh';
          const free = (laid.step / W) * 384 - 5;
          card.corner = word ? [Math.min(1, (free - 18) / 164), 1, -1] : beside(free);
          card.besideTo = stacked && id !== part.cards[part.cards.length - 1].id ? 1 : 0;
        }
        const a = -2 * curve * x;
        const on = this.chosen.has(id);
        const i = c_ ? c_.ids.indexOf(id) : -1;
        const chosen = stacked ? (raised ? lift : 0.25) : raised && c.whole ? fullLift : lift;
        const hover = stacked ? 0.18 : 0.5;
        const up = y + (on ? chosen : this.over === id || this.meant.has(id) ? hover : 0);
        if (card && i >= 0) {
          // under the finger, before all the others
          const [fx, fy] = [(c_!.x / this.size.w * 2 - 1) * wide, (1 - c_!.y / this.size.h * 2) * high];
          const n = i - (c_!.ids.length - 1) / 2;
          const k = less * (1 - (3 + i * 0.07) / far);
          qA.setFromAxisAngle(Z, -n * 0.05 - 0.04).multiply(qC.setFromAxisAngle(X, -0.1));
          card.to(this.heldInto(pScratch, (fx + n * 1.3) * k, (fy + 1.4 - n * n * 0.03) * k, -far * k, qA, less * 0.86, this.camera));
          qC.setFromAxisAngle(X, stacked ? 0.03 : -0.04);
          card.glowTo = 1;
          card.swift = 30;
        } else if (card) {
          card.swift = 13;
          // As in the menu, moving a card in front of its neighbour must not push it out of the picture.
          const k = less * (1 - (order * 0.062 - (back ? 0.4 : 0)) / far);
          const cx = mid + x + Math.sin(-a) * up;
          const cy = -high + seen + (back ? RISE : 0) - H / 2 - curve * x * x + up * Math.cos(a);
          if (this.marks && card.cell >= CELL.wild) this.marks.wild.push([id, ...page(cx - W / 2, cy + H / 2), Math.round(Math.min(W, shown(laid, id)) * 10) / 10]);
          qA.setFromAxisAngle(Z, a).multiply(qB);
          const p = this.heldInto(pScratch, cx * k, cy * k, -far * k, qA, k, this.camera);
          if (resized && !card.flight) card.put(p);
          else card.to(p);
          card.glowTo = on ? 1 : 0;
        }
        order++;
      }
    }
    const seenTop = -high + seen + (two ? RISE : 0) + (stacked ? (Math.max(3, laid.tall) - 1) * STRIP : 0);
    this.top = seenTop;
    this.raisedTop = seenTop + fullLift;
    // the discs lie above what stands at the ends, not above the tallest
    const end = (side: number, margin: number) => {
      // A second tap on a lifted rank must lower it, even just below Pass.
      if (!stacked) return seenTop + lift;
      // Through the far edge of the Group or Hint disc, including its hit area (see layDiscs).
      const across = (side < 0 !== this.lefty ? 4.25 : 7.5) * this.discRadius;
      const edge = wide - (margin + EDGE + across) / px;
      const count = laid.parts.reduce((n, p) => (mid + p.cards[0].x) * side + W / 2 > edge ? Math.max(n, p.cards.length) : n, 1);
      return -high + seen + (count - 1) * STRIP;
    };
    this.ends[0] = end(-1, this.margins.left);
    this.ends[1] = end(1, this.margins.right);
    // what is said about a play stands above the hand, and the cards that one has played above that
    const strip = this.lookedAt ? (88 * THREE.MathUtils.clamp(Math.min(this.size.w / 844, this.size.h / 390), 0.82, 1.8)) / px : 0;
    const edge = vScratch.set(0, (strip ? this.raisedTop : seenTop) + strip, -far).applyMatrix4(this.base.matrixWorld).sub(this.base.position).normalize();
    const near = this.base.position.z - (edge.z / edge.y) * this.base.position.y;
    this.settle(near, far, (from, to) => {
      // only what stands right below them can hide them: a tall column at the side does not
      let top = -high;
      for (const part of laid.parts) for (const { x, y } of part.cards) {
        if (mid + x + W / 2 < from || mid + x - W / 2 > to) continue;
        top = Math.max(top, -high + seen + (part.row ? RISE : 0) - curve * x * x + y);
      }
      const ray = new THREE.Vector3(0, top, -far).applyMatrix4(this.base.matrixWorld).sub(this.base.position);
      return this.base.position.z - (ray.z / ray.y) * this.base.position.y;
    });
  }
  /**
   * Where one's own cards lie, and how large all plays are: before the hand and clear of what the one opposite plays. Where
   * that is not enough room they get smaller, and only then one's own lie over the lower edge of the others.
   * `hand` tells how near the table is seen above the hand, between two places across it.
   */
  private settle(whole: number, far: number, hand: (from: number, to: number) => number) {
    const many = this.sits.n > 4;
    const most = Math.min(this.playedMost, many ? 0.82 : 2);
    // Project the widest the play can be. Using its previous depth can put a tall column
    // inside this span on one frame and outside it on the next, moving the play forever.
    const closest = 3 + (many ? 11.5 : 7) * this.upright;
    const k = far / Math.abs(new THREE.Vector3(0, 0, closest).applyMatrix4(this.base.matrixWorldInverse).z);
    const near = this.lookedAt ? whole : hand((this.playCenter - this.playWidth / 2) * k, (this.playCenter + this.playWidth / 2) * k);
    // one card before the other, with a little between them
    const back = many ? -14.3 : -15.3;
    this.scaled = THREE.MathUtils.clamp((near - back - CLEAR) / (2 * H + 0.5), most * 0.74, most);
    // a hand that takes half of the page: one looks at the table from a little lower, and more of it comes out above the hand
    this.lack = this.over_ || this.lookedAt ? 0 : THREE.MathUtils.clamp(this.lack + (back + CLEAR + (2 * H + 0.5) * most * 0.84 - near) * 0.1, 0, 4.5);
    this.hand_ = near;
    this.mine = Math.min(closest, near - (H / 2 + 0.9) * this.scaled);
  }
  /** How near the table is seen above the hand. */
  private hand_ = 9;
  /** How far the eye is drawn towards the hand, in cm on the table. */
  private lack = 0;
  /** How large the plays are, as far as there is room. */
  private scaled = 1;
  /** The finger has moved with what it carries, or has just taken it up. */
  private carry(ids: number[], x: number, y: number) {
    const { wide, px } = this.frame_(this.reach);
    const [left, right] = [-wide + this.margins.left / px + 1.25, wide - this.margins.right / px - 1];
    this.carried = { ids, x, y, at: 0, into: false };
    const laid = this.lay(without(this.columns, ids), right - left - W, px);
    const at = (x / this.size.w * 2 - 1) * wide - (left + right) / 2;
    const { seen, curve } = this.handArc((right - left) / 2, px, laid.rows > 1);
    const up = (this.size.h - y) / px + curve * at * at;
    Object.assign(this.carried, aim(laid, at, laid.rows > 1 && up > seen + 0.3 ? 1 : 0, W));
    this.stir();
  }
  /** The upper edge of the hand, in the space of the camera. */
  private top = 0;
  /** Leave this much room above the hand even before a whole stack is chosen. */
  private raisedTop = 0;
  /** The same at its left and at its right end. */
  private ends = [0, 0];
  /** How near one's own played cards come: just before the hand would cover them. */
  private mine = 2;

  /** Cards are being dealt: nothing to do yet. */
  get dealing() {
    return this.hand.size > 5 && this.clock < this.dealt;
  }
  private dealt = 0;
  private get usableWidth() {
    return this.size.w - this.margins.left - this.margins.right;
  }
  private get discRadius() {
    // Leave the middle clear for the trick. Even on a short phone Pass takes a 44 px tap.
    return Math.max(20, Math.min(this.usableWidth / (32 - 5 * this.upright), 1.22 * this.frame_(DISC_DEPTH).px));
  }
  private layDiscs(dt: number) {
    const wait = this.view === 'table' && this.dealing;
    if (this.view === 'table') for (const d of Object.values(this.discs)) d.wait = wait;
    const far = DISC_DEPTH;
    const { high, wide, px } = this.frame_(far);
    const r = this.discRadius / px;
    // the two ends, seen from the side of the hand that plays
    const s = this.lefty ? -1 : 1;
    const edgeL = -wide + ((this.lefty ? this.margins.right : this.margins.left) + EDGE) / px;
    const edgeR = wide - ((this.lefty ? this.margins.left : this.margins.right) + EDGE) / px;
    // above the ends of the fan, where it hangs lower
    const [lineL, line] = (this.lefty ? [this.ends[1], this.ends[0]] : this.ends).map((top) => (top * far) / this.reach + r * 1.15);
    const { play, pass, hint, sort, group, ways, talk } = this.discs;
    const { qA, qB, vScratch } = this;
    qA.setFromAxisAngle(X, -0.3);
    // `near`: as large in the picture, but at a part of the distance
    const put = (d: Disc, x: number, y: number, size: number, near = 1) => {
      const k = this.leant * near;
      const press = d.step(dt, size * k);
      d.mesh.position.set(x * k, y * k, -far * near - Math.max(0, press) * 0.6).applyMatrix4(this.camera.matrixWorld);
      d.mesh.quaternion.copy(this.camera.quaternion).multiply(qA).multiply(qB.setFromAxisAngle(Y, x > 0 ? -0.16 : 0.16));
      const p = vScratch.copy(d.mesh.position).project(this.camera);
      d.seen.x = ((p.x + 1) / 2) * this.size.w;
      d.seen.y = ((1 - p.y) / 2) * this.size.h;
      d.seen.r = size * px;
    };
    if (this.view === 'room' || this.over_) {
      // here the big one is for going on
      const size = Math.max(2.3, 40 / px);
      // its rim is half a radius from the edge as it is; what is left beside it is for the biggest bomb
      const x = this.over_ ? s * (edgeR + EDGE / px - size * 1.5) : this.size.w / this.size.h > 1.6 ? 0.62 * wide : 0.7 * wide;
      // On a tall page, allow one radius perpendicular to the lower plane of the view.
      const lift = size * Math.max(1.25, Math.hypot(1, high / far));
      const y = -high + (this.margins.bottom + EDGE) / px + lift;
      // where its lower edge would still lie in the table, it comes nearer
      const low = vScratch.set(x, y - size * 1.15, -far).applyMatrix4(this.base.matrixWorld).y;
      const eye = this.base.position.y;
      put(play, x + this.shift * 2 * wide, y, size, Math.min(1, (eye - 1.5) / (eye - low)));
      pass.shown = hint.shown = sort.shown = group.shown = ways.shown = talk.shown = false;
      pass.step(dt, 1); hint.step(dt, 1); sort.step(dt, 1); group.step(dt, 1); ways.step(dt, 1); talk.step(dt, 1);
      return;
    }
    const g = r * 2.16;
    put(play, s * (edgeR - r * 1.55), line + r * 0.2, r * 1.32);
    put(pass, s * (edgeR - r * 1.55 - g * 1.2), line + r * 0.02, r);
    put(hint, s * (edgeR - r * 1.55 - g * 2.2), line + r * 0.16, r);
    put(sort, s * (edgeL + r * 1.15), lineL, r * 0.9);
    put(group, s * (edgeL + r * 1.15 + g * 0.95), lineL, r * 0.9);
    put(ways, s * (edgeL + r * 1.15 + g * 0.88), lineL - r * 0.14, r * 0.74);
    put(talk, s * (edgeL + r * 1.15), lineL + g * 0.95, r * 0.72);
  }

  /** One's own egg: on the front page it is the nearest of four who are all different. */
  dress(look: string) {
    const own = this.eggs[0];
    const other = own.look !== look;
    if (this.view === 'self') {
      own.wear(look);
      if (other) own.hop(0.8), this.stir(2);
    } else if (this.view === 'home') company(look).forEach((l, i) => this.eggs[i].wear(l));
  }
  private seat() {
    const six = this.view === 'room' && this.sits.n > 4;
    this.world.clear(this.view === 'table' && this.sits.n > 4);
    this.mats.lay(six ? ROOM : this.view === 'table' && this.sits.n > 4 ? this.sits.seats : []);
    if (this.view === 'self') {
      const own = this.eggs[0];
      own.sit(0, 14, SIZE, 0.16);
      own.end(null);
      own.mood = 'calm';
      own.eyesOn.set(4, 6, 60);
      own.root.visible = true;
      return;
    }
    const home = this.view === 'home';
    const at: [number, number][] = home ? [[-13.4, 3.4], [10.4, -1.5], [0.6, -15], [19, -9]] : six ? ROOM : this.sits.seats.map(([x, z]) => [x, z]);
    this.eggs.forEach((e, i) => {
      if (!at[i]) return void (e.root.visible = false);
      e.sit(...at[i], home ? 1.5 : SIZE);
      e.root.visible = home ? i < 4 : this.view === 'room' ? !this.empty[i] : i > 0;
      if (home) e.mood = 'calm';
    });
    if (this.view === 'room' && !six) this.eggs[0].sit(0, 14, SIZE);
    for (const c of this.titles) c.fade = 0.3;
    this.titles = [];
    if (home) {
      for (const [i, cell] of CELL.title.entries()) {
        const c = this.deck.add(cell, pose(i * 12 - 9, 30, -5));
        c.fly(pose([-5.9, 5.6][i], H * 0.98 - 0.25, [-4.6, -6.6][i], turn(Y, [0.2, -0.13][i]).multiply(turn(X, -0.2)).multiply(turn(Z, [0.05, -0.045][i])), 2), { seconds: 0.6, wait: 0.15 + i * 0.16, arc: 3, hard: true, landed: () => this.thump(0.45, 0) });
        this.titles.push(c);
      }
    }
  }

  // ---- what the page says ----

  /** The cards of the menu are held like a hand. */
  setMenu(cells: number[]) {
    for (const m of this.menu) if (!cells.includes(m.cell)) m.card.fade = 0.3;
    this.menu = cells.map((cell, i) => this.menu.find((m) => m.cell === cell) ?? { cell, card: this.deck.add(cell, this.held(i * 2 - 5, -16, -26, turn(Z, 0.2))) });
  }
  /** One of them is thrown on the table. */
  throwMenu(cell: number) {
    const m = this.menu.find((x) => x.cell === cell);
    if (!m) return;
    this.menu = this.menu.filter((x) => x !== m);
    m.card.fly(pose(0, 0.1, 6, FLAT.clone().premultiply(turn(Y, 0.1)), 1), { seconds: 0.34, arc: 4, hard: true, landed: () => this.thump(0.5, 0) });
    m.card.fade = 1.1;
    for (const x of this.menu) x.card.fade = 0.35;
    this.menu = [];
  }

  setHand(columns: Column[], chosen: ReadonlySet<number>, level: number, give?: Type[]) {
    this.stir();
    this.columns = columns;
    this.chosen = chosen;
    // what the finger holds may have been played by the clock
    if (this.carried?.ids.some((id) => !columns.some((c) => c.ids.includes(id)))) this.carried = null;
    const now = new Set(columns.flatMap((c) => c.ids));
    for (const [id, card] of this.hand) {
      if (now.has(id)) continue;
      this.hand.delete(id);
      card.glowTo = card.besideTo = 0;
      this.orphans.push(card);
    }
    const fresh = [...now].filter((id) => !this.hand.has(id));
    if (fresh.length > 5) this.dealt = this.clock + 0.7 + fresh.length * 0.034;
    fresh.forEach((id, i) => {
      const t = cardOf(id);
      const many = fresh.length > 5;
      const c = this.deck.add(t, many ? this.stack(this.dealing_(0, i).from) : pose(0, -30, 30));
      c.cell = t === level * 4 + 1 ? CELL.wild + level : t;
      // the way there is found in the next frame
      c.fly(c.now, { seconds: 0.5, wait: many ? this.dealing_(0, i).wait : 0.1, arc: many ? 7 : 2, spin: many ? 1.4 : 0 });
      this.hand.set(id, c);
      if (!many) this.rites.claim(c);
    });
    for (const [id, c] of this.hand) {
      // another round may be played for another rank
      const t = cardOf(id);
      c.cell = t === level * 4 + 1 ? CELL.wild + level : t;
      c.warm = t < 52 && t >> 2 === level && (t & 3) !== 1 ? 1 : 0;
    }
    for (const [id, c] of this.hand) c.dimTo = give && !give.includes(cardOf(id)) ? 1 : 0;
  }
  /** Dealt from the top, one after the other: when a card of a seat sets off, and how many lie below it until then. */
  private dealing_(at: number, i: number) {
    // the others show ten of theirs, spread over the time in which one's own come
    const when = (at: number, i: number) => 0.25 + (at ? i * 2.6 + at / 7 : i) * 0.034;
    const wait = when(at, i);
    let from = 0;
    for (let a = 0; a < this.sits.n; a++) for (let k = 0; k < (a ? 10 : 28); k++) if (when(a, k) > wait) from++;
    return { wait, from };
  }
  private stack = (i: number) => pose(noise(i) * 0.1, 0.06 + i * 0.056, -4 + noise(i + 9) * 0.1, FLAT.clone().multiply(turn(Y, Math.PI)));

  /**
   * Keep overlapping plays at different heights so the bent cards cannot cut through
   * one another. The nearer play goes on top, leaving the printed corners of both
   * rows visible even when the player at the back was the last to throw.
   */
  private pileUp() {
    const lain: { all: Flat[]; top: number }[] = [];
    const plays = [...this.spots.values()];
    plays.sort((a, b) => this.over_ ? a.i - b.i : a.cards[0].goal.at.z - b.cards[0].goal.at.z);
    for (const { cards } of plays) {
      const all = cards.map((c) => flat(c.goal));
      const under = lain.filter((x) => x.all.some((a) => all.some((b) => touch(a, b))));
      const from = under.length ? Math.max(...under.map((x) => x.top)) + 2 * LAYER : LAYER;
      cards.forEach((c, i) => { c.goal.at.y = from + i * LAYER; c._dirty = true; });
      lain.push({ all, top: from + (cards.length - 1) * LAYER });
    }
  }
  /** A place on the left, one in the middle and one on the right. Each is wide enough for a whole
   * play, so moving in to avoid a button cannot cover the neighbouring play's first rank. */
  private playCenter = 0;
  private playWidth = PLAY_EDGE * 2 / 3;
  private playX(x: number) {
    return this.playCenter + this.playWidth * Math.sign(x);
  }
  private hasFollowed = false;
  private readonly followedNums = new Int32Array(5);
  /** The rows follow when the discs or the window have moved. */
  private follow() {
    if (this.over_ || this.view !== 'table') return;
    const { hint, group } = this.discs;
    const w = this.size.w / 2;
    // At the near edge of the side plays a centimetre is widest on screen. The camera can
    // still be moving into place after the first deal, without a change of window or hand.
    const z = (this.sits.n > 4 ? 3 : 0) + 5.4 * this.upright;
    const { vScratch } = this;
    vScratch.set(0, 0, z).project(this.base);
    const [edgeX, edgeY] = [vScratch.x, vScratch.y];
    const bottom = (1 - edgeY) * this.size.h / 2;
    const px = w * (vScratch.set(1, 1, z).project(this.base).x - edgeX);
    const limit = (sign: number) => {
      const d = (sign > 0 !== this.lefty ? hint : group).seen;
      if (!d.r || d.y - d.r > bottom + 5) return PLAY_EDGE;
      return THREE.MathUtils.clamp((sign * (d.x - w) - d.r - 9) / px, 8, PLAY_EDGE);
    };
    const left = limit(-1), right = limit(1);
    const f = this.followedNums;
    const l0 = Math.round(left * 100), r0 = Math.round(right * 100), m0 = Math.round(this.mine * 100), p0 = Math.round(this.playedSize * 100), u0 = Math.round(this.upright * 100);
    if (this.hasFollowed && f[0] === l0 && f[1] === r0 && f[2] === m0 && f[3] === p0 && f[4] === u0) return;
    this.hasFollowed = true;
    f[0] = l0; f[1] = r0; f[2] = m0; f[3] = p0; f[4] = u0;
    this.playCenter = (right - left) / 2;
    this.playWidth = (left + right) / 3;
    for (const [at, { i, cards }] of this.spots) cards.forEach((c, n) => {
      const p = this.laid(at, cards.length, n, i * 13);
      if (c.flight) { c.goal.at.copy(p.at); c._dirty = true; }
      else c.to(p);
    });
    this.pileUp();
  }

  private get playedSize() {
    return this.over_ ? this.playedMost : Math.min(this.scaled, this.playedMost);
  }
  private get playedMost() {
    // On phones the plays share the strip between the controls.
    return this.size.h < 460 ? THREE.MathUtils.clamp(this.usableWidth / 800, 0.78, 0.88) : 1 + 0.22 * this.upright;
  }
  /** Before they go off, the cards of one's own hand come together as in a fist, lowered a little against the throw. */
  private fist(cards: Card[], seconds: number, strong: boolean) {
    const at = cards.map((c) => this.base.worldToLocal(c.now.at.clone()));
    const mean = (of: (v: THREE.Vector3) => number) => at.reduce((sum, v) => sum + of(v), 0) / at.length;
    const size = cards[0].now.size;
    const [x, y, z] = [mean((v) => v.x), mean((v) => v.y), Math.max(...at.map((v) => v.z))];
    const step = Math.min(strong ? 0.6 : 0.95, 4.2 / cards.length);
    cards.forEach((c, i) => {
      const n = i - (cards.length - 1) / 2;
      const p = pose(x * 0.94 + n * step * size, y + (strong ? -0.5 : 0.3) * size, z + (1.2 + i * 0.07) * size, turn(Z, -n * 0.045).multiply(turn(X, strong ? -0.3 : -0.2)), size);
      p.at.applyMatrix4(this.base.matrixWorld);
      p.turn.premultiply(this.base.quaternion);
      c.flight!.by = { at: p, seconds, t: 0 };
    });
  }
  private laid(at: number, n: number, i: number, seed: number, size = 1): Pose {
    const { n: people, shown, broad } = this.sits;
    const [x, far, a] = this.spot(at);
    const many = people > 4;
    const end = atEnd(at, people);
    const two = n > ROW && (many || !this.over_);
    const count = two ? Math.ceil(n / 2) : n;
    const back = i < count;
    const [k, of] = back ? [i, count] : [i - count, n - count];
    // At the end the path to the ace occupies the near half and everyone shows their cards beyond it.
    if (this.over_) {
      const [dx, z] = shown[at];
      size *= this.playedSize * (two ? 0.84 : 1);
      const step = Math.min(two ? 1.5 : 2.25, broad * (two ? 1.35 : 1) / Math.max(1, count - 1)) * size;
      const q = turn(Y, a + noise(seed) * (two ? 0.04 : 0.05) + noise(seed + i) * (two ? 0.01 : 0.014));
      const d = new THREE.Vector3((k - (of - 1) / 2) * step + dx, 0, two ? (back ? -1.5 : 1.1) * size : noise(seed + i * 3) * 0.12).applyQuaternion(q);
      return pose(x + d.x + (two ? 0 : noise(seed + 5) * 0.5), LAYER * (i + 1), z + d.z, q.multiply(FLAT), size);
    }

    // Let the cards come closer together before making them smaller. Leave space for the
    // turn of the throw and the full width of the rank and suit, even for the longest row.
    const mid = this.playX(x);
    const room = this.playWidth - 0.98;
    size *= Math.min(this.playedSize, room / (W + (INDEX + 0.2) * (count - 1)), two ? 0.72 : many ? 0.82 : this.playedSize);
    const step = Math.min((this.playedSize < 1 ? 1.86 : 2.24) * size, (room - W * size) / Math.max(1, count - 1));
    const shift = Math.max(0, room - W * size - (count - 1) * step) / 2;
    const cx = mid + THREE.MathUtils.clamp(x - mid + noise(seed + 5) * 0.5, -shift, shift);
    const q = turn(Y, a * 0.58 + noise(seed) * 0.024 + noise(seed + i) * 0.007);

    // At six seats the two side plays lie in front of the outer two on the far side.
    // When the rows need to overlap, put the nearer play on top of the one behind it.
    const front = !at || (many && end);
    const away = many ? -14.3 : -15.3;
    const top = (at ? far : this.mine) - (H + (two ? ROW_STEP : 0)) * size / 2;
    const behind = front ? this.spots.get(at ? at + Math.sign(x) : people / 2)?.cards.length ?? 0 : 0;
    const start = !many ? -8.6 : two || behind > ROW ? -7.65 : -6.55;
    // one's own lie clear of those behind them as long as the hand leaves room for that
    const clear = away + (behind > ROW ? (H + ROW_STEP) * Math.min(this.playedSize, 0.72) : H * Math.min(this.playedSize, many ? 0.82 : 2)) + CLEAR;
    const free = at ? start : Math.min(this.hand_ - 0.3 - (H + (two ? ROW_STEP : 0)) * size, clear);
    // smaller cards behind leave room further back
    const depth = front ? Math.max(top, at ? start : Math.min(start, clear), free) : Math.max(top, away);
    const d = new THREE.Vector3((k - (of - 1) / 2) * step, 0, (back ? 0 : ROW_STEP) * size + noise(seed + i * 3) * 0.07).applyQuaternion(q);
    return pose(cx + d.x, LAYER * (i + 1), depth + H * size / 2 + d.z, q.multiply(FLAT), size);
  }
  private fan(at: number, n: number, i: number): Pose {
    const [x] = this.sits.seats[at];
    const [fx, fz] = this.sits.feet[at];
    // Place the side hands just beyond the played cards. Leave room for the players to
    // lean in, and mirror the spread so the near edge clears both faces as the camera sways.
    const side = atEnd(at, this.sits.n) ? Math.sign(x) : 0;
    const yaw = turn(Y, side ? side * (Math.PI / 2 + 0.34) : Math.PI - x * 0.02);
    const foot = new THREE.Vector3(fx, side ? 0.65 : 0.35, fz);
    foot.addScaledVector(Z.clone().applyQuaternion(yaw), -i * 0.07);
    const spread = ((n - 1) / 2 - i) * Math.min(0.15, 0.9 / n);
    const q = yaw.multiply(turn(X, side ? 0.06 : 0.24)).multiply(turn(Z, side < 0 ? -spread : spread));
    const size = 0.52;
    const p = new THREE.Vector3(0, H * size * 0.78, 0).applyQuaternion(q);
    return pose(foot.x + p.x, foot.y + p.y - H * size * 0.28, foot.z + p.z, q, size);
  }
  private setFan(at: number, n: number) {
    const fan = this.fans.get(at) ?? [];
    while (fan.length > n) fan.pop()!.fade = 0.2;
    while (fan.length < n) {
      const i = fan.length;
      const { wait, from } = this.dealing_(at, i);
      const c = this.deck.add(CELL.back, this.stack(from));
      c.fly(c.now, { seconds: 0.45, wait, arc: 5 });
      fan.push(c);
    }
    fan.forEach((c, i) => c.to(this.fan(at, n, i)));
    this.fans.set(at, fan);
  }

  private discard(cards: Card[]) {
    // They are swept up together and turned over as one. So the last of them comes to lie lowest, and none passes through another.
    const s = cards[0].cell * 7 + this.pile.length + (this.swept_ = (this.swept_ + 1) % 97);
    const all = turn(Y, noise(s + 4) * 1.2);
    [...cards].reverse().forEach((c, k) => {
      const d = new THREE.Vector3((cards.length - 1 - k - (cards.length - 1) / 2) * 0.3, 0, noise(s + k) * 0.2).applyQuaternion(all);
      c.fly(pose(this.sits.pile[0] + noise(s) * 2 + d.x, 0, this.sits.pile[1] + noise(s + 2) * 1.4 + d.z, all.clone().multiply(FLAT).multiply(turn(Y, Math.PI + 0.01)), 0.86), { seconds: 0.5, arc: 2.5 + k * 0.45, flex: 0, turned: 0.7 });
      c.dimTo = c.curl = 0;
      this.pile.push(c);
    });
    const over = Math.max(0, this.pile.length - 34);
    // the heap sinks by those that go, and they with it
    this.pile.forEach((c, k) => (c.goal.at.y = LAYER * (k - over + 1)));
    for (const c of this.pile.splice(0, over)) c.fade = 0.2;
  }
  private swept_ = 0;
  private sweepTable() {
    for (const c of [...this.pile, ...this.orphans, ...[...this.spots.values()].flatMap((s) => s.cards), ...[...this.fans.values()].flat()]) c.fade = Math.min(c.fade, 0.35);
    this.pile = [];
    this.rites.clear();
    this.boast(null);
    this.orphans = [];
    this.spots.clear();
    this.fans.clear();
    this.shown = null;
    this.plans = [];
    this.path.clear();
    this.burst.hush();
    this.final = false;
    this.lamp.shown = false;
    this.dusk.to = 0;
    this.minds?.rest();
    for (const e of this.eggs) e.nerve = 0;
  }

  /** So many sit at the table. */
  private people(n: number) {
    if (n === this.sits.n) return false;
    this.populate(n);
    this.sits = seating(n);
    this.sweepTable();
    this.seat();
    return true;
  }
  /** Sets the eggs on their seats. In the room there is one for oneself as well. */
  setPeople(seats: { look: string; here: boolean; empty?: boolean }[], me: number) {
    this.stir();
    const n = seats.length;
    const other = this.people(n);
    const empty = seats.map((_, at) => !!seats[(at + me) % n].empty);
    const came = empty.map((x, at) => !x && !!this.empty[at]);
    if (other || empty.join() !== this.empty.join()) {
      this.empty = empty;
      this.seat();
      if (!this.still) came.forEach((x, at) => x && this.eggs[at].drop(14));
    }
    seats.forEach((s, i) => {
      if (s.empty) return;
      const e = this.eggs[(i - me + n) % n];
      e.wear(s.look);
      e.end(null);
      e.mood = s.here ? 'calm' : 'away';
      e.eyesOn.set(0, 3, -4);
    });
  }

  show(scene: Scene) {
    this.stir(2);
    const look = scene.look!;
    const n = scene.seats.length;
    this.people(n);
    const { seats } = this.sits;
    const all = scene.seats.map((_, i) => i);
    const before = this.shown?.look ?? null;
    // looking back, one also goes the other way
    const fresh = !before || before.round !== look.round || before.me !== look.me || look.log.length < before.log.length;
    if (fresh) {
      this.sweepTable();
      this.eggs[0].root.visible = false;
    }
    this.shown = scene;
    const rel = (s: number) => (s - look.me + n) % n;
    const over = look.phase >= Phase.RoundOver;
    if (over !== this.over_) this.gather(scene);
    // plays are counted from the beginning of the round, whether or not all of them are still told
    const gone = look.gone ?? 0;
    const begin = gone + (look.leads[look.leads.length - 1] ?? 0);
    const now = rel(look.current);
    if (over) this.lamp.shown = false;
    else if (now) this.lamp.light(seats[now][0] * 0.94, seats[now][1] + 2, 9.5, 7.5);
    else this.lamp.light(0, 6, 27, 10);

    this.tighten(look, before, fresh);

    // who is who, and in which mood
    for (const s of all) {
      const at = rel(s);
      const egg = this.eggs[at];
      const who = scene.seats[s];
      egg.wear(lookOf(who));
      const won = look.result && look.result.team === (s & 1);
      let mood: Mood = 'calm';
      if (who.kind === 'person' && !who.here) mood = 'away';
      else if (over) mood = won ? 'glad' : 'sad';
      else if (look.current === s) mood = 'think';
      else if (look.finished.includes(s as 0)) mood = 'glad';
      egg.mood = mood;
      if (look.phase !== Phase.MatchOver) egg.end(null);
      const eye = look.current === s || over ? (look.lastPlayer === null ? 0 : rel(look.lastPlayer)) : rel(look.current);
      const [x, z] = eye === at ? this.spot(at) : eye ? seats[eye] : over ? [0, 0] : [0, 30];
      // at the end they look at the one who sits here
      if (over) this.final ? egg.eyesOn.set(0, 12, 50) : egg.eyesOn.set(0, 4, 24);
      else egg.eyesOn.set(x, 3, z);
      if (!at) continue;
      if (!over && !this.open) this.setFan(at, look.left[s] === null ? 9 : Math.min(10, look.left[s]!));
      else this.setFan(at, 0);
    }

    // what lies there from earlier tricks goes away
    for (const [at, spot] of this.spots) if (spot.i < begin && (look.last !== null || played(look) > begin)) this.discard(spot.cards), this.spots.delete(at);

    // what has been played since
    const from = fresh ? begin : Math.max(gone, before ? played(before) : 0);
    look.log.slice(from - gone).forEach(({ p, m }, k) => {
      const i = from + k;
      const at = rel(p);
      const old = this.spots.get(at);
      if (old) this.discard(old.cards), this.spots.delete(at);
      if (m.kind === Kind.Pass) {
        if (at && !fresh) this.eggs[at].shake(1);
        return;
      }
      const order = spread(m, look.level);
      const strong = isStrong(m);
      const way = throwOf(m);
      // whose cards these beat: the last that were played in this trick
      const earlier = look.log.slice(begin - gone, i - gone).filter((x) => x.m.kind !== Kind.Pass);
      const beaten = earlier[earlier.length - 1];
      const hit = strong && beaten && (beaten.p & 1) !== (p & 1) ? rel(beaten.p) : null;
      if (strong && !fresh && !this.still) this.hush = { now: this.hush.now, to: m.kind === Kind.JokerBomb ? 1 : 0.7, until: this.clock + way.last };
      const own: Card[] = [];
      const cards = order.map((t, k) => {
        const cell = t === look.level * 4 + 1 ? CELL.wild + look.level : t;
        let c: Card | undefined;
        if (!at) {
          const o = this.orphans.findIndex((x) => x.cell === cell);
          if (o >= 0) own.push((c = this.orphans.splice(o, 1)[0]));
        }
        c ??= this.deck.add(cell, at ? this.fan(at, this.fans.get(at)?.length || 9, k + 0.5) : this.held(k * 0.9, -13, -26 + k * 0.09, turn(Z, 0)));
        c.warm = t < 52 && t >> 2 === look.level && (t & 3) !== 1 ? 1 : 0;
        c.glowTo = c.dimTo = 0;
        c.curl = LYING;
        const last = k === order.length - 1;
        c.fly(this.laid(at, order.length, k, i * 13), { seconds: way.seconds, wait: way.waits[k],
          // bent by the air they would cut through each other, so each flies a little above the one before
          arc: way.arc + k * (at && m.kind === Kind.Bomb ? 0.8 : 0.35), flex: at && m.kind === Kind.Bomb ? 0.004 : undefined, turned: at && order.length > 1 ? 0.6 : undefined, spin: at ? (atEnd(at, n) ? Math.sign(seats[at][0]) * 2.2 : 1) : 0.25, hard: true, landed: last ? () => this.land(m, at, hit) : strong && m.kind !== Kind.Bomb ? () => this.beat(m, at, k) : undefined });
        return c;
      });
      if (way.gather && own.length === cards.length && !fresh && !this.still) this.fist(cards, way.gather, strong);
      this.spots.set(at, { i, cards });
      if (!fresh) {
        this.minds.watch(cards[cards.length >> 1], way.last);
        // five cards together, or one of the highest: that is worth something to the partner
        const good = m.cards.length >= 5 || (!!beaten && m.cards[0] >= 52);
        const against = beaten && (beaten.p & 1) !== (p & 1) ? rel(beaten.p) : null;
        if (!strong && !this.still) this.later(way.last, () => this.minds.judge(at, against, good));
      }
      if (at && !fresh) this.eggs[at].hop(strong ? 1.25 : 0.5);
    });
    // A new play or a pass may change how many cards lie behind another row.
    this.hasFollowed = false;
    const pile = look.last ? this.spots.get(rel(look.lastPlayer))?.cards[0]?.goal.at : null;
    this.minds.set({ turn: over ? null : now, pile: pile?.clone() ?? null, short: all.filter((s) => look.left[s] && look.left[s]! <= 4).map(rel), playing: all.map((at) => look.left[(at + look.me) % n] !== 0) });
    // what is to be beaten lies in the light, what has been beaten in the shade
    const old = look.last === null && !over;
    for (const [at, s] of this.spots) for (const c of s.cards) c.dimTo = old ? 1 : over || at === rel(look.lastPlayer) ? 0 : 1;
    if (!over && look.finished.length > (fresh ? 0 : before!.finished.length)) this.out(rel(look.finished[look.finished.length - 1]), fresh);
    if (!over && look.finished.includes(look.me)) this.watch();
    // tribute: the cards change hands
    if (look.log.length || over) this.rites.away();
    else {
      const face = (t: number) => (t === look.level * 4 + 1 ? CELL.wild + look.level : t);
      const paid = look.tribute.filter((g) => !g.back).length;
      const given = this.rites.given;
      look.tribute.slice(given).forEach((g, k) => {
        const o = rel(g.from) ? -1 : this.orphans.findIndex((x) => x.cell === face(g.card));
        this.rites.give({ from: rel(g.from), to: rel(g.to), cell: face(g.card), back: g.back, aside: n > 4 && paid > 1 ? ((given + k) % paid) - (paid - 1) / 2 : undefined }, fresh, o < 0 ? undefined : this.orphans.splice(o, 1)[0]);
      });
      if (look.anti && fresh) {
        // the whole side would have paid where the other one took all the first places; who it was, the round before tells
        const order = before?.result?.order;
        const first = order?.[0] ?? look.current;
        const losers = all.filter((s) => (s ^ first) & 1);
        const swept = !order || order.slice(0, n / 2).every((s) => !((s ^ first) & 1));
        this.rites.defy((swept ? losers : [order![order!.length - 1]]).map(rel), 53, n / 2);
      }
    }

    // at the end everybody shows what is left
    if (over && look.rest && !before?.rest && !this.final) {
      for (const s of all) {
        const at = rel(s);
        const spot = this.spots.get(at);
        if (!look.rest[s].length) continue;
        if (spot) this.discard(spot.cards);
        const rest = [...look.rest[s]].sort((x, y) => y - x);
        const cards = rest.map((t, n) => {
          const o = at ? -1 : this.orphans.findIndex((x) => x.cell === t || x.cell === CELL.wild + look.level && t === look.level * 4 + 1);
          const c = o >= 0 ? this.orphans.splice(o, 1)[0] : this.deck.add(t, at ? this.fan(at, rest.length, n) : this.held(n * 0.9 - 5, -13, -26 + n * 0.09, turn(Z, 0)));
          c.glowTo = c.dimTo = 0;
          c.curl = LYING;
          c.fly(this.laid(at, rest.length, n, 77 + s, 0.9), { seconds: 0.5, wait: 0.9 + n * 0.03, arc: 4 + n * 0.1, flex: 0.006 });
          return c;
        });
        this.spots.set(at, { i: played(look), cards });
      }
    }
    for (const c of this.orphans) c.fade = 0.2;
    this.orphans = [];
    this.pileUp();
  }

  /**
   * How much hangs on the next cards: a side plays the ace, perhaps for the last time, or somebody will soon be out.
   * It is seen in the light and in the eggs, and heard as a heart; nothing is written anywhere.
   */
  private tighten(look: Look, before: Look | null, fresh: boolean) {
    const n = look.left.length;
    const rel = (s: number) => (s - look.me + n) % n;
    const ace = look.banker >= 0 && look.level === 12 && look.levels[look.banker as 0 | 1] === 12;
    const last = ace && look.fails[look.banker as 0 | 1] === 2;
    const short = look.left.map((_, s) => (look.left[s] ? Math.max(0, 1 - (look.left[s]! - 1) / 6) : 0));
    const most = Math.max(...short);
    const deep = this.over_ ? 0 : Math.min(1, (ace ? 0.5 : 0) + (last ? 0.25 : 0) + (most > 0.3 ? 0.7 * most : 0));
    const rose = deep > this.dusk.to + 0.1;
    this.dusk.to = deep;
    for (const s of short.keys()) this.eggs[rel(s)].nerve = this.over_ ? 0 : Math.max(short[s] > 0.3 ? short[s] : 0, last && (s & 1) === look.banker ? 0.7 : 0);
    if (this.over_) return;
    // one beat when it gets tighter, and one when somebody is on move who could end it
    const moved = !fresh && before?.current !== look.current;
    if (fresh) return void (ace && this.later(1.5, () => this.touches.cue?.('heart', 0)));
    if (rose || (moved && short[look.current] > 0.6)) this.later(0.35, () => this.touches.cue?.('heart', this.pan(rel(look.current))));
  }

  private ritual() {
    const pan = (at: number) => this.pan(at);
    return new Rites({
      place: (at) => (at ? this.sits.seats[at] : [0, 12]),
      deck: this.deck,
      eggs: this.eggs,
      still: () => this.still,
      held: (at) => (at ? this.fan(at, 9, 4) : this.held(0, this.top - 1.6, -this.reach + 2.4, turn(X, -0.04))),
      spot: (at) => {
        const p = this.laid(at, 1, 0, 40 + at);
        // where there is so little room that it touches one's own, it lies on it
        if (at === this.sits.n / 2) p.at.y += 2 * LAYER;
        return p;
      },
      own: (cell, not) => [...this.hand.values()].find((c) => c.cell === cell && !not?.includes(c)),
      stack: (i = 0) => this.stack(3 + i),
      cue: (what, at) => this.touches.cue?.(what, pan(at)),
      slam: (x, z) => {
        this.burst.at(x, z, 1.5, 'gold');
        this.flare = 0.4;
        this.thump(0.88, 0);
      },
      soft: (at) => this.thump(0.15, pan(at)),
    });
  }

  /** One card of those that come down one after the other. */
  private beat(m: Move, at: number, n: number) {
    const king = m.kind === Kind.JokerBomb;
    this.thump(king ? 0.5 + n * 0.06 : 0.12, this.pan(at));
    if (!this.still) this.burst.puff(...this.where(at), king ? 9 : 4, king ? 'gold' : 'petal');
  }
  private where(at: number): [number, number] {
    const cards = this.spots.get(at)?.cards;
    const p = cards?.[0].goal.at, q = cards?.[cards.length - 1]?.goal.at;
    if (p && q) return [(p.x + q.x) / 2, (p.z + q.z) / 2];
    return [this.sits.spots[at][0], at ? this.spot(at)[1] : this.mine];
  }
  /** From which side it is heard. */
  private pan = (at: number) => panOf(at, this.sits.n);
  private final = false;
  /** The biggest bomb of the match, where there is room for it between the title and the disc. */
  private prize: Card[] = [];
  /** Its left and right end as parts of the width, and its middle as a part of the height; null where there is none. */
  room: [number, number, number] | null = null;
  /** Its upper edge in px, and the middle of that. */
  private above: [number, number] | null = null;
  /** Whoever played it throws it once more; null takes it away. */
  boast(m: Move | null, level = 0, at = 0) {
    for (const c of this.prize) c.fade = 0.25;
    this.prize = [];
    this.above = null;
    if (!m || !this.final) return;
    this.stir(2);
    const from = this.eggs[at].root.position;
    this.prize = spread(m, level).map((t, n) => {
      const c = this.deck.add(t === level * 4 + 1 ? CELL.wild + level : t, pose(from.x, 4, from.z + 2, turn(X, -0.4), 0.5));
      if (!this.still) c.fly(c.now, { seconds: 0.46, wait: 0.12 + n * 0.035, arc: 6, hard: true, landed: n === m.cards.length - 1 ? () => this.boasted() : undefined });
      return c;
    });
    this.layPrize();
    if (this.still) for (const c of this.prize) Object.assign(c.now, copyPose(c.goal));
    else this.eggs[at].hop(1.1);
  }
  private boasted() {
    // another match may have begun while it was in the air
    if (!this.room || !this.prize.length) return;
    const { x, z } = this.prize[this.prize.length >> 1].goal.at;
    this.burst.at(x, z, 1, 'gold');
    this.flare = 0.2;
    this.thump(0.8, 0);
  }
  /** It stays at the same place of the picture, whatever shape that has. */
  private layPrize() {
    const n = this.prize.length;
    this.above = null;
    if (!n) return;
    if (!this.room) {
      for (const c of this.prize) {
        if (c.now.size !== 0.001) c._dirty = true;
        c.goal.size = c.now.size = 0.001;
      }
      return;
    }
    const [from, to, low] = this.room;
    const eye = this.base.position;
    const ray = this.vScratch.set(from + to - 1, 1 - low * 2, 0.5).unproject(this.base).sub(eye).normalize().clone();
    const at = (high: number) => eye.clone().addScaledVector(ray, (high - eye.y) / ray.y);
    const ahead = this.vScratch.set(0, 0, -1).applyQuaternion(this.base.quaternion);
    const far = this.frame_(at(1.5).sub(eye).dot(ahead));
    const wide = far.wide * 2 * (to - from);
    const size = Math.min((far.high * 2 * PRIZE.high) / H, wide / (W * (1 + (n - 1) * 0.5)));
    const step = W * size * 0.5;
    const rise = 0.25 + (H / 2) * size * Math.sin(PRIZE.lean);
    const mid = at(rise);
    const { qA, qB, pScratch, vScratch } = this;
    qB.setFromAxisAngle(X, PRIZE.lean - Math.PI / 2);
    const up = vScratch.set(0, 0, 1).applyQuaternion(qB);
    this.prize.forEach((c, i) => {
      const d = i - (n - 1) / 2;
      // each lies on the one before it, by more than the cards are bent
      pScratch.at.set(mid.x + d * step, rise, mid.z + d * d * step * 0.015).addScaledVector(up, i * 0.11 * size);
      pScratch.turn.copy(qA.setFromAxisAngle(Y, -d * 0.03)).multiply(qB);
      pScratch.size = size;
      c.to(pScratch);
    });
    const tops = [0, n >> 1, n - 1].map((i) => new THREE.Vector3(0, H / 2, 0).applyQuaternion(this.prize[i].goal.turn).multiplyScalar(size).add(this.prize[i].goal.at).project(this.base));
    this.above = [Math.round(((from + to) / 2) * this.size.w), Math.round(((1 - Math.max(...tops.map((v) => v.y))) / 2) * this.size.h)];
  }
  /** Somebody has no cards any more. */
  private out(at: number, fresh: boolean) {
    if (fresh || this.still) return;
    this.later(0.5, () => {
      const p = this.eggs[at].root.position;
      this.eggs[at].hop(1.2);
      this.eggs[at].feel('glad', 2.2);
      this.burst.puff(p.x, p.z + 3, 22, 'gold', 0.5);
    });
  }
  /** One's own egg, once its cards are gone, sits at the table and looks on. */
  private watch() {
    const own = this.eggs[0];
    if (own.root.visible) return;
    own.root.visible = true;
    const [x, z, home] = this.sits.watch;
    own.sit(x, z, SIZE, home);
    if (!this.still) own.drop(18);
  }
  private later(seconds: number, what: () => void) {
    this.plans.push({ at: this.clock + seconds, what });
  }
  /** One's own egg comes to the table when the round is over, or leaves it for the next. */
  private gather(scene: Scene) {
    const look = scene.look!;
    const over = look.phase >= Phase.RoundOver;
    const own = this.eggs[0];
    const looksOn = own.root.visible && this.view === 'table' && own.root.position.z < 20;
    this.plans = [];
    this.over_ = over;
    own.root.visible = over;
    if (!over) {
      for (const at of others(this.sits.n)) this.eggs[at].sit(...this.sits.seats[at], SIZE);
      if (this.sits.n > 4) this.mats.lay(this.sits.seats);
      return;
    }
    const r = look.result!;
    this.final = r.over;
    // the cloths go with them, and where the winners come forward there are none
    if (this.sits.n > 4) this.mats.lay(r.over ? [] : this.sits.seats.map((at, i) => {
      const to = this.sits.moved.find((m) => m[0] === i);
      return to ? [to[1], to[2]] : at;
    }));
    const wait = 0.35;
    // beside the partner, so that one sees its face
    for (const [at, x, z, home] of this.sits.moved) {
      if (at) this.eggs[at].sit(x, z, SIZE, home);
      else if (looksOn && !this.still) own.go(x, z, home!);
      else {
        own.sit(x, z, SIZE, home);
        if (!this.still) own.drop(16);
      }
    }
    // whoever was first in the last round of a short match may still have lost it
    if (this.final) this.later(wait, () => this.crown(look.winner === (look.me & 1)));
    else this.later(wait + 0.6, () => this.walk(r.before, r.after, look.me & 1));
  }
  /** The way from the 2 to the ace, and how far this round has brought them. */
  private walk(before: readonly number[], after: readonly number[], us: number) {
    for (const [at, spot] of this.spots) if (!this.shown?.look?.rest?.[((this.shown.look.me + at) % this.sits.n)].length) this.discard(spot.cards), this.spots.delete(at);
    const mine = (x: readonly number[]): [number, number] => [x[us], x[1 - us]];
    const [from, to] = [mine(before), mine(after)];
    if (!this.counts) {
      const side = to[0] > from[0] ? 0 : 1;
      if (!this.still) for (const at of this.side(side)) this.later(0.7, () => this.eggs[at].hop(1.1));
      return;
    }
    this.path.lay(this.deck, Math.max(...from), this.still);
    if (this.still) return this.path.stand(to);
    this.later(0.75, () => this.path.stand(from));
    for (const side of [0, 1] as const) {
      const way = to[side] - from[side];
      if (way < 0) this.later(1.5, () => this.path.hop(side, to[side], 0.9, 9, () => this.touches.hopped?.(true)));
      for (let k = 1; k <= way; k++) this.later(1.3 + k * (HOP + 0.06), () => this.path.hop(side, from[side] + k, HOP, 2.6, () => this.hopped(side, k === way)));
    }
  }
  /** Ours are 0, theirs are 1, each from the left to the right where they stand in a row. */
  private side(of: 0 | 1) {
    const { n } = this.sits;
    return of ? others(n).filter((at) => at & 1).reverse() : n > 4 ? [4, 0, 2] : [0, 2];
  }
  private hopped(side: 0 | 1, last: boolean) {
    this.touches.hopped?.(last);
    if (!last) return;
    for (const at of this.side(side)) this.eggs[at].hop(1.1);
  }
  /** The match is over: the winners come forward and turn to gold, the others stay behind and crack. */
  private crown(won: boolean) {
    for (const [at, spot] of this.spots) this.discard(spot.cards), this.spots.delete(at);
    const [front, back] = won ? [this.side(0), this.side(1)] : [this.side(1), this.side(0)];
    const end = () => {
      for (const at of front) this.eggs[at].end('gold');
      for (const at of back) this.eggs[at].end('cracked');
    };
    const places = [...this.sits.front, ...this.sits.back];
    [...front, ...back].forEach((at, i) => {
      const [x, z, home] = places[i];
      if (this.still) this.eggs[at].sit(x, z, SIZE, home);
      else this.eggs[at].go(x, z, home);
    });
    if (this.still) return end();
    // with the crack of the shells
    this.later(0.85, () => {
      end();
      this.flare = won ? 0.55 : 0.2;
      this.thump(won ? 1.2 : 0.3, 0);
      if (won) this.burst.at(0, 2, 2.4, 'gold');
    });
    if (!won) return;
    for (let k = 0; k < 42; k++) this.later(1.3 + k * 0.16, () => this.burst.rain(k < 20 ? 4 : 2));
    // with the last chord
    this.later(2.9, () => {
      for (const at of front) this.eggs[at].hop(1.15);
      this.burst.at(0, 2, 1.6, 'gold');
      this.flare = 0.3;
    });
  }

  private land(m: Move, at: number, hit: number | null) {
    const strong = m.kind === Kind.JokerBomb ? 2.4 : m.kind === Kind.Bomb ? Math.min(2.45, 0.95 + (m.cards.length - 4) * 0.25) : m.kind === Kind.StraightFlush ? 1.3 : 0.05 + m.cards.length * 0.025;
    if (strong > 0.7) {
      if (!this.still) {
        this.burst.at(...this.where(at), strong, m.kind === Kind.JokerBomb ? 'gold' : m.kind === Kind.StraightFlush ? 'petal' : 'shell');
        this.flare = Math.min(0.55, 0.16 + strong * 0.15);
        this.world.strike(this.where(at)[0], strong);
      }
      // everybody looks, whoever has been beaten starts back, and the partner is pleased
      this.eggs.forEach((e, i) => e.feel(i === hit ? 'startled' : mates(at, this.sits.n).includes(i) ? 'glad' : 'wide', i === hit ? 1.5 : 1.1));
    }
    this.thump(strong, this.pan(at));
  }
  /** Something came down on the table, and everything on it feels that. */
  thump(strength: number, pan: number) {
    if (!this.still) this.shake = Math.min(2.4, this.shake + strength);
    this.touches.landed?.(strength, pan);
    if (strength < 0.7) return;
    this.world.jolt(Math.min(1.4, strength));
    for (const e of this.eggs) e.hop(0.35 + strength * 0.45 + Math.random() * 0.2);
    // the higher it lies the higher it jumps: none passes through the one above it
    const all = [...this.pile, ...this.rites.lying];
    all.forEach((c, k) => c.flight || c.fly(copyPose(c.goal), { seconds: 0.32, flex: 0, arc: 0.6 + (1.6 * strength * (k + Math.random())) / all.length }));
  }

  // ---- fingers ----

  /** The page may be turned by a quarter: a phone that is held upright. */
  turned = false;
  private local(e: PointerEvent): [number, number] {
    return this.turned ? [e.clientY, document.documentElement.clientWidth - e.clientX] : [e.clientX, e.clientY];
  }
  private aim(x: number, y: number) {
    this.ray.setFromCamera(new THREE.Vector2((x / this.size.w) * 2 - 1, 1 - (y / this.size.h) * 2), this.camera);
  }
  private discAt(x: number, y: number): Disc | null {
    return Object.values(this.discs).find((d) => d.shown && !d.wait && Math.hypot(d.seen.x - x, d.seen.y - y) < d.seen.r * 1.12) ?? null;
  }
  /** The disc that a finger means there. A chosen card that stands up before the edge of one is the card, so that whoever puts it back does not pass. */
  private pressAt(x: number, y: number): Disc | null {
    const d = this.discAt(x, y);
    if (!d || Math.hypot(d.seen.x - x, d.seen.y - y) < d.seen.r * 0.7) return d;
    const id = this.view === 'table' ? this.cardAt(x, y) : null;
    return id !== null && this.chosen.has(id) ? null : d;
  }
  /** The card of the hand or of the menu under a point, the uppermost first. */
  private cardAt(x: number, y: number): number | null {
    this.aim(x, y);
    const all: [number, Card][] = this.view === 'home' ? this.menu.map((m) => [-m.cell, m.card]) : this.columns.flatMap((c) => c.ids.map((id) => [id, this.hand.get(id)!] as [number, Card]));
    const [o, d, q] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Quaternion()];
    for (let i = all.length - 1; i >= 0; i--) {
      const [id, c] = all[i];
      if (!c) continue;
      q.copy(c.now.turn).invert();
      o.copy(this.ray.ray.origin).sub(c.now.at).applyQuaternion(q).divideScalar(c.now.size);
      d.copy(this.ray.ray.direction).applyQuaternion(q);
      const t = -o.z / d.z;
      // a raised card does not give up the place where it was
      if (Math.abs(o.x + d.x * t) < W / 2 && o.y + d.y * t < H / 2 + 0.1 && o.y + d.y * t > -H / 2 - 2) return id;
    }
    return null;
  }
  private eggAt(x: number, y: number): number | null {
    this.aim(x, y);
    const hits = this.eggs.map((e, i) => {
      const at = e.root.position.clone().add(new THREE.Vector3(0, (TALL / 2) * SIZE, 0));
      return (e.root.visible || (this.view === 'room' && this.empty[i])) && this.ray.ray.distanceToPoint(at) < 3.1 * SIZE ? i : -1;
    });
    return hits.find((i) => i >= 0) ?? null;
  }
  /** Called when the system has taken the graphics chip away: everything has to be built again. */
  onlost: () => void = () => {};
  private listen() {
    const o = { signal: this.gone.signal };
    // Two thumbs are two gestures: one on a disc, one on the cards.
    let begin: { pointer: number; x: number; y: number; t: number; id: number; way: '' | 'along' | 'up'; on: boolean } | null = null;
    let disc: { pointer: number; d: Disc } | null = null;
    let rest = 0;
    for (const e of ['pointerdown', 'keydown']) window.addEventListener(e, () => (this.stir(), this.rites.hurry()), o);
    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      const [x, y] = this.local(e);
      const d = this.pressAt(x, y);
      if (d) {
        if (disc) return;
        disc = { pointer: e.pointerId, d };
        d.held = true;
        window.setTimeout(() => {
          if (disc?.d !== d || disc.pointer !== e.pointerId || !d.held || !this.touches.hold?.(d.id)) return;
          disc = null;
          d.held = false;
        }, 380);
        return;
      }
      if (begin) return;
      const id = this.cardAt(x, y);
      if (id !== null) {
        begin = { pointer: e.pointerId, x, y, t: performance.now(), id, way: '', on: !(this.touches.picked?.(id) ?? this.chosen.has(id)) };
        this.over = id;
        clearTimeout(rest);
        if (this.view === 'table') rest = window.setTimeout(() => {
          if (!begin || begin.pointer !== e.pointerId || begin.way) return;
          const ids = this.touches.lift?.(id);
          if (ids?.length) this.carry(ids, x, y);
        }, 260);
        return;
      }
      const egg = this.eggAt(x, y);
      if (egg !== null) this.eggs[egg].hop(0.7), this.touches.egg?.(egg);
      else this.touches.miss?.();
    }, o);
    window.addEventListener('pointermove', (e) => {
      this.stir();
      const [x, y] = this.local(e);
      if (e.pointerType === 'mouse') this.swayTo.set((x / this.size.w) * 2 - 1, 1 - (y / this.size.h) * 2);
      if (disc?.pointer === e.pointerId) {
        disc.d.held = this.discAt(x, y) === disc.d;
        return;
      }
      if (!begin) {
        if (e.pointerType !== 'mouse') return;
        const on = e.target === this.canvas;
        const d = on ? this.pressAt(x, y) : null;
        for (const q of Object.values(this.discs)) q.over = q === d;
        this.over = on && !d ? this.cardAt(x, y) : null;
        this.canvas.style.cursor = d || this.over !== null ? 'pointer' : '';
        return;
      }
      if (begin.pointer !== e.pointerId) return;
      if (this.carried) {
        if (Math.hypot(x - begin.x, y - begin.y) > 9) begin.way = 'along';
        return this.carry(this.carried.ids, x, y);
      }
      const [dx, dy] = [x - begin.x, y - begin.y];
      if (!begin.way && Math.hypot(dx, dy) > 11) begin.way = -dy > Math.abs(dx) * 1.3 ? 'up' : 'along';
      if (begin.way === 'along' && this.view !== 'home') {
        const id = this.cardAt(x, y) ?? this.cardAt(x, Math.max(y, begin.y));
        this.swept.add(begin.id);
        if (id !== null) this.swept.add(id);
        this.meant = new Set(begin.on ? this.touches.means?.([...this.swept]) ?? this.swept : this.swept);
      }
    }, o);
    const up = (e: PointerEvent) => {
      if (disc?.pointer === e.pointerId) {
        const { d } = disc;
        disc = null;
        if (d.held && e.type === 'pointerup') this.touches.disc?.(d.id);
        d.held = false;
        return;
      }
      if (begin?.pointer !== e.pointerId) return;
      const b = begin;
      const [, y] = this.local(e);
      begin = null;
      const swept = [...this.swept];
      this.swept.clear();
      this.meant.clear();
      clearTimeout(rest);
      const c = this.carried;
      this.carried = null;
      if (e.pointerType !== 'mouse') this.over = null;
      if (e.type === 'pointercancel') return;
      // taken up and not moved: a slow tap
      if (c && b.way) return this.touches.drop?.(c.ids, c.at, c.into);
      if (b.way === 'up' && b.y - y > 38) {
        if (this.view === 'home') return this.touches.menu?.(-b.id);
        // whoever has asked for it throws chosen cards onto the table with a long and quick stroke. Otherwise the disc alone
        // plays: a finger that slips upwards while it chooses must not send them off
        if (!b.on && b.y - y > Math.min(140, this.size.h * 0.24) && performance.now() - b.t < 420 && this.touches.toss) return this.touches.toss();
        return b.on ? this.touches.tap?.(b.id) : undefined;
      }
      if (this.view === 'home') return this.cardAt(...this.local(e)) === b.id ? this.touches.menu?.(-b.id) : undefined;
      if (b.way === 'along' && swept.length > 1) this.touches.sweep?.(swept, b.on);
      else this.touches.tap?.(b.id);
    };
    window.addEventListener('pointerup', up, o);
    window.addEventListener('pointercancel', up, o);
    document.addEventListener('visibilitychange', () => (this.last = 0), o);
  }

  // ---- for what the page writes beside things ----

  private readonly tellBuf = new Int32Array(128);
  private readonly toldBuf = new Int32Array(128);
  private toldLen = -1;
  private toldHand: Places['hand'] = null;
  private sameHand(a: Places['hand'], b: Places['hand']): boolean {
    if (a === b) return true;
    if (!a || !b || a.top !== b.top || a.bottom !== b.bottom || a.cm !== b.cm || a.cols.length !== b.cols.length || a.wild.length !== b.wild.length) return false;
    for (let i = 0; i < a.cols.length; i++) {
      const x = a.cols[i], y = b.cols[i];
      if (x === y) continue;
      if (!x || !y || x[0] !== y[0] || x[1] !== y[1]) return false;
    }
    for (let i = 0; i < a.wild.length; i++) {
      const x = a.wild[i], y = b.wild[i];
      if (x[0] !== y[0] || x[1] !== y[1] || x[2] !== y[2] || x[3] !== y[3]) return false;
    }
    return true;
  }
  private copyHand(h: Places['hand']): Places['hand'] {
    if (!h) return null;
    return {
      cols: h.cols.map((x) => (x ? [x[0], x[1]] as [number, number] : null)),
      top: h.top,
      bottom: h.bottom,
      wild: h.wild.map((x) => [x[0], x[1], x[2], x[3]] as [number, number, number, number]),
      cm: h.cm,
    };
  }
  private tell() {
    const { n, spots: lie, feet } = this.sits;
    const { w, h } = this.size;
    const { vScratch, tellBuf, toldBuf } = this;
    let k = 0;
    const putPt = (x: number, y: number, z: number) => {
      vScratch.set(x, y, z).project(this.base);
      tellBuf[k++] = Math.round(((vScratch.x + 1) / 2) * w);
      tellBuf[k++] = Math.round(((1 - vScratch.y) / 2) * h);
    };
    for (let i = 0; i < n; i++) {
      const e = this.eggs[i];
      const p = e.root.position;
      const sy = e.root.scale.y;
      putPt(p.x + 2.6 * sy, 0.5 * TALL * sy, p.z);
      putPt(p.x, (e.tall + 0.4) * sy, p.z);
      putPt(p.x, 0, p.z + 2);
      putPt(feet[i][0], 1.7, feet[i][1] + 1);
    }
    for (let i = 0; i < lie.length; i++) {
      const x = lie[i][0];
      // A pass on the far side belongs in the gap left by those cards. The controls
      // can push the next player's cards into the gap's original position.
      const pass = n > 4 && i > 1 && i < n - 1 && !this.over_ && !!this.shown?.look?.last && !this.spots.has(i);
      putPt(pass ? this.playX(x) : x, 0, i ? this.spotZ(i) : 0);
    }
    const { px } = this.frame_(this.reach);
    const top = Math.round(h / 2 - this.top * px);
    const raisedTop = Math.round(h / 2 - this.raisedTop * px);
    tellBuf[k++] = top;
    tellBuf[k++] = raisedTop;
    const mate = lie[n - 2];
    const leftX = lie[n - 1][0], leftZ = this.spotZ(n - 1);
    vScratch.set(mate[0] - 7.4, 0, mate[1]).project(this.base);
    const freeX = Math.round(((vScratch.x + 1) / 2) * w);
    vScratch.set(leftX, 0, leftZ - 5.6 - 1.6 * this.upright).project(this.base);
    const freeY = Math.round(((1 - vScratch.y) / 2) * h);
    tellBuf[k++] = freeX;
    tellBuf[k++] = freeY;
    if (this.above) {
      tellBuf[k++] = 1;
      tellBuf[k++] = this.above[0];
      tellBuf[k++] = this.above[1];
    } else {
      tellBuf[k++] = 0;
    }
    const { play, pass, hint, sort, group, ways, talk } = this.discs;
    const discList = [play, pass, hint, sort, group, ways, talk];
    for (let i = 0; i < 7; i++) {
      const s = discList[i].seen;
      tellBuf[k++] = Math.round(s.x);
      tellBuf[k++] = Math.round(s.y);
      tellBuf[k++] = Math.round(s.r);
    }
    // what lies there of one's own, from the upper left to the lower right: words keep clear of it
    const own = this.spots.get(0)?.cards;
    let hasMine = 0;
    let minX = 0, minY = 0, maxX = 0, maxY = 0;
    if (own?.length && !this.over_) {
      hasMine = 1;
      minX = minY = Infinity;
      maxX = maxY = -Infinity;
      for (const c of own) {
        const { at: p, size } = c.goal;
        for (let s = -1; s <= 1; s += 2) {
          vScratch.set(p.x + (s * W * size) / 2, 0, p.z + (s * H * size) / 2).project(this.base);
          const x = Math.round(((vScratch.x + 1) / 2) * w);
          const y = Math.round(((1 - vScratch.y) / 2) * h);
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }
    tellBuf[k++] = hasMine;
    if (hasMine) {
      tellBuf[k++] = minX;
      tellBuf[k++] = minY;
      tellBuf[k++] = maxX;
      tellBuf[k++] = maxY;
    }
    const hand = this.dealing ? null : this.marks;
    let changed = !this.sameHand(this.toldHand, hand);
    if (!changed) {
      if (k !== this.toldLen) changed = true;
      else {
        for (let i = 0; i < k; i++) {
          if (tellBuf[i] !== toldBuf[i]) {
            changed = true;
            break;
          }
        }
      }
    }
    if (!changed) return;
    this.toldLen = k;
    for (let i = 0; i < k; i++) toldBuf[i] = tellBuf[i];
    this.toldHand = this.copyHand(hand);
    let o = 0;
    const rd = (): [number, number] => [tellBuf[o++], tellBuf[o++]];
    const eggs = Array.from({ length: n }, () => ({ side: rd(), head: rd(), foot: rd(), plate: rd() }));
    const spots = Array.from({ length: lie.length }, () => rd());
    const topV = tellBuf[o++];
    const raisedTopV = tellBuf[o++];
    const free: [number, number] = [tellBuf[o++], tellBuf[o++]];
    const hasPrize = tellBuf[o++];
    const prize: [number, number] | null = hasPrize ? [tellBuf[o++], tellBuf[o++]] : null;
    const rdDisc = (): [number, number, number] => [tellBuf[o++], tellBuf[o++], tellBuf[o++]];
    const discs = { play: rdDisc(), pass: rdDisc(), hint: rdDisc(), sort: rdDisc(), group: rdDisc(), ways: rdDisc(), talk: rdDisc() };
    const mineFlag = tellBuf[o++];
    const mine: [number, number, number, number] | null = mineFlag ? [tellBuf[o++], tellBuf[o++], tellBuf[o++], tellBuf[o++]] : null;
    this.onplace({
      eggs,
      spots,
      mine,
      hand: this.toldHand,
      free,
      top: topV,
      raisedTop: raisedTopV,
      prize,
      discs,
    });
  }
  /** Where a card of the hand can be touched. For tests and for those who do not see the picture. */
  cardOn(id: number): [number, number] | null {
    const c = this.hand.get(id);
    if (!c) return null;
    const v = new THREE.Vector3(-W / 2 + 0.55, H / 2 - 0.9, 0).applyQuaternion(c.now.turn).multiplyScalar(c.now.size).add(c.now.at).project(this.camera);
    return [((v.x + 1) / 2) * this.size.w, ((1 - v.y) / 2) * this.size.h];
  }
  get busy() {
    return [...this.hand.values()].some((c) => c.flight);
  }
}
const copyPose = (p: Pose) => pose(p.at.x, p.at.y, p.at.z, p.turn.clone(), p.size);

export interface Places {
  /** The corner at the upper left in which nothing is played: how far it reaches to the right and down. */
  free: [number, number];
  eggs: { head: [number, number]; side: [number, number]; foot: [number, number]; /** where a name can stand with six at the table */ plate: [number, number] }[];
  spots: [number, number][];
  /** What one has played oneself, while it lies there: left, top, right and bottom. */
  mine: [number, number, number, number] | null;
  /** Where a name can stand on the cards of the nearest row: from where to where each column reaches, the room below the suits, the upper left corner of each wild card and how many cm of it are seen, and how many px a cm of a card has. */
  hand: { cols: ([number, number] | null)[]; top: number; bottom: number; wild: [number, number, number, number][]; cm: number } | null;
  /** The upper edge of the hand. */
  top: number;
  /** Where a selection can reach, so the sorting panel need not move during a tap. */
  raisedTop: number;
  /** The middle of the upper edge of the biggest bomb, at the end of a match. */
  prize: [number, number] | null;
  discs: Record<DiscId, [number, number, number]>;
}
export type { Look };
