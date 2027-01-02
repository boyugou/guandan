// What tests/browser/solid.mjs does inside the page: the clock of the table in its hands, and every thing there as triangles.
/** Runs in the page. `depth` in cm and `seen` in px: what is less is not told. */
export function measure({ depth: DEPTH, seen: SEEN, shots }) {
  const s = document.querySelector('canvas.world').stage;
  const V = s.camera.position.constructor, M = s.camera.matrixWorld.constructor;
  s.away = true;
  cancelAnimationFrame(s.asked), clearTimeout(s.sleep);
  const draw = s.renderer.render.bind(s.renderer);
  // what packs pictures for the chip draws as well
  s.renderer.render = (what, by) => what !== s.scene && draw(what, by);
  let ms = performance.now();
  s.last = ms;

  // ---- triangles in a tree of boxes ----
  const trees = new WeakMap();
  function plant(T) {
    const n = T.length / 9, order = Uint32Array.from({ length: n }, (_, i) => i), nodes = [];
    const mid = (i, k) => T[i * 9 + k] + T[i * 9 + 3 + k] + T[i * 9 + 6 + k];
    const grow = (a, z) => {
      const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (let i = a; i < z; i++) for (let j = 0; j < 9; j++) { const v = T[order[i] * 9 + j], k = j % 3; if (v < box[k]) box[k] = v; if (v > box[k + 3]) box[k + 3] = v; }
      const me = nodes.push({ box, a, z, l: -1, r: -1 }) - 1;
      if (z - a > 6) {
        const k = [0, 1, 2].sort((p, q) => box[q + 3] - box[q] - box[p + 3] + box[p])[0];
        order.subarray(a, z).sort((p, q) => mid(p, k) - mid(q, k));
        const m = (a + z) >> 1;
        nodes[me].l = grow(a, m), nodes[me].r = grow(m, z);
      }
      return me;
    };
    if (n) grow(0, n);
    return { T, order, nodes, n };
  }
  function treeOf(g) {
    let t = trees.get(g);
    if (t) return t;
    const at = g.getAttribute('position'), ix = g.index, n = (ix ? g.userData.far ?? ix.count : at.count) /* the coarser lists behind it are the same thing once more */, v = new V(), T = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) v.fromBufferAttribute(at, ix ? ix.getX(i) : i).toArray(T, i * 3);
    trees.set(g, (t = plant(T)));
    return t;
  }
  const touch = (a, b) => a[0] <= b[3] && b[0] <= a[3] && a[1] <= b[4] && b[1] <= a[4] && a[2] <= b[5] && b[2] <= a[5];
  /** All triangles whose boxes touch this one. */
  function near(t, box, each) {
    const todo = t.n ? [0] : [];
    while (todo.length) {
      const o = t.nodes[todo.pop()];
      if (!touch(o.box, box)) continue;
      if (o.l < 0) for (let i = o.a; i < o.z; i++) each(t.order[i]);
      else todo.push(o.l, o.r);
    }
  }
  const tri = (T, i) => [[T[i * 9], T[i * 9 + 1], T[i * 9 + 2]], [T[i * 9 + 3], T[i * 9 + 4], T[i * 9 + 5]], [T[i * 9 + 6], T[i * 9 + 7], T[i * 9 + 8]]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const boxOf = (ps) => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (const p of ps) for (let k = 0; k < 3; k++) b[k] = Math.min(b[k], p[k]), b[k + 3] = Math.max(b[k + 3], p[k]); return b; };
  /** Where a ray meets a triangle, as a part of its length, or -1. */
  function meets(o, d, [a, b, c]) {
    const e = sub(b, a), f = sub(c, a), h = cross(d, f), det = dot(e, h);
    if (Math.abs(det) < 1e-12) return -1;
    const q = sub(o, a), u = dot(q, h) / det;
    if (u < 0 || u > 1) return -1;
    const r = cross(q, e), v = dot(d, r) / det;
    return v < 0 || u + v > 1 ? -1 : dot(f, r) / det;
  }
  /** The line in which two triangles meet. */
  function line(p, q) {
    const at = [];
    for (const [x, y] of [[p, q], [q, p]]) for (let i = 0; i < 3; i++) {
      const d = sub(x[(i + 1) % 3], x[i]), t = meets(x[i], d, y);
      if (t >= 0 && t <= 1) at.push([x[i][0] + d[0] * t, x[i][1] + d[1] * t, x[i][2] + d[2] * t]);
    }
    if (at.length < 2) return null;
    let best = null, far = 1e-10;
    for (let i = 0; i < at.length; i++) for (let k = i + 1; k < at.length; k++) { const e = sub(at[i], at[k]), l = dot(e, e); if (l > far) far = l, best = [at[i], at[k]]; }
    return best;
  }
  /** Through how many triangles a ray goes, or whether it meets one before `most`. */
  function shoot(t, o, d, most, any) {
    let n = 0;
    const todo = t.n ? [0] : [];
    while (todo.length) {
      const q = t.nodes[todo.pop()];
      let a = 0, z = most;
      for (let k = 0; k < 3; k++) {
        const i = 1 / d[k];
        let [u, v] = [(q.box[k] - o[k]) * i, (q.box[k + 3] - o[k]) * i];
        if (u > v) [u, v] = [v, u];
        if (u > a) a = u;
        if (v < z) z = v;
      }
      if (!(a <= z)) continue;
      if (q.l >= 0) { todo.push(q.l, q.r); continue; }
      for (let i = q.a; i < q.z; i++) { const x = meets(o, d, tri(t.T, t.order[i])); if (x > 0 && x < most) { if (any) return 1; n++; } }
    }
    return n;
  }
  const WAYS = [[0.31, 0.93, 0.17], [-0.71, 0.23, 0.66], [0.55, -0.35, -0.76]];
  const inside = (t, p) => WAYS.reduce((n, d) => n + (shoot(t, p, d, 1e4) & 1), 0) > 1;
  function closest(p, [a, b, c]) {
    const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap), on = (u, v) => [a[0] + ab[0] * u + ac[0] * v, a[1] + ab[1] * u + ac[1] * v, a[2] + ab[2] * u + ac[2] * v];
    if (d1 <= 0 && d2 <= 0) return a;
    const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
    if (d3 >= 0 && d4 <= d3) return b;
    const vc = d1 * d4 - d3 * d2;
    if (vc <= 0 && d1 >= 0 && d3 <= 0) return on(d1 / (d1 - d3), 0);
    const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
    if (d6 >= 0 && d5 <= d6) return c;
    const vb = d5 * d2 - d1 * d6;
    if (vb <= 0 && d2 >= 0 && d6 <= 0) return on(0, d2 / (d2 - d6));
    const va = d3 * d6 - d5 * d4;
    if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + d5 - d6); return on(1 - w, w); }
    const q = 1 / (va + vb + vc);
    return on(vb * q, vc * q);
  }
  /** How far it is to the surface. */
  function away(t, p) {
    let best = 1e9;
    const gap = (b) => { let d = 0; for (let k = 0; k < 3; k++) { const x = Math.max(b[k] - p[k], 0, p[k] - b[k + 3]); d += x * x; } return d; };
    const todo = [0];
    while (todo.length) {
      const q = t.nodes[todo.pop()];
      if (gap(q.box) >= best) continue;
      if (q.l < 0) for (let i = q.a; i < q.z; i++) { const e = sub(p, closest(p, tri(t.T, t.order[i]))); const d = dot(e, e); /* not a number: a triangle that is no more than a line */ if (d < best) best = d; }
      else if (gap(t.nodes[q.l].box) < gap(t.nodes[q.r].box)) todo.push(q.r, q.l);
      else todo.push(q.l, q.r);
    }
    return Math.sqrt(best);
  }

  // ---- what there is ----
  const [W, H] = [5.8, 8.4];
  const XS = [-2.9, -2.6, -1.3, 0, 1.3, 2.6, 2.9];
  const SHEET = XS.map((x) => [x, H / 2 - (Math.abs(x) > 2.8 ? 0.42 : Math.abs(x) > 2.5 ? 0.04 : 0)]);
  const GRID = [-2.85, -2.2, -1.1, 0, 1.1, 2.2, 2.85].flatMap((x) => [-4.1, -3.4, -2.3, -1.15, 0, 1.15, 2.3, 3.4, 4.1].map((y) => [x, y]));
  const apply = (m, [x, y, z]) => { const e = m.elements; return [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]]; };
  const turn = (m, [x, y, z]) => { const e = m.elements; return [e[0] * x + e[4] * y + e[8] * z, e[1] * x + e[5] * y + e[9] * z, e[2] * x + e[6] * y + e[10] * z]; };
  const around = (m, b) => boxOf([0, 1, 2, 3, 4, 5, 6, 7].map((i) => apply(m, [b[i & 1 ? 3 : 0], b[i & 2 ? 4 : 1], b[i & 4 ? 5 : 2]])));
  const kept = new WeakMap();
  /** With a number that changes when it moves. */
  function stamp(key, print, make) {
    const was = kept.get(key);
    if (was && was.print.every((x, i) => Math.abs(x - print[i]) < 1e-4)) return was;
    const o = make();
    o.print = [...print], o.version = (was?.version ?? 0) + 1, o.id = was?.id ?? ++many;
    kept.set(key, o);
    return o;
  }
  let many = 0, few = false;
  function solid(mesh, m, of, part, key = mesh) {
    return stamp(key, m.elements, () => { const tree = treeOf(mesh.geometry), to = m.clone(); return { tree, to, back: to.clone().invert(), box: around(to, tree.nodes[0].box), of, part }; });
  }
  function sheet(c, of, part) {
    const { at, turn: q, size } = c.now;
    const o = stamp(c, [at.x, at.y, at.z, q.x, q.y, q.z, q.w, size, c.bend], () => {
      const to = new M().compose(at, q, new V(size, size, size)), up = (x, y) => apply(to, [x, y, c.bend * x * x]);
      const T = new Float32Array((SHEET.length - 1) * 18);
      const e = SHEET.map(([x, h]) => [up(x, -h), up(x, h)]);
      for (let i = 0; i + 1 < e.length; i++) T.set([...e[i][0], ...e[i + 1][0], ...e[i][1], ...e[i][1], ...e[i + 1][0], ...e[i + 1][1]], i * 18);
      return { card: c, tree: plant(T), to: new M(), back: new M(), box: boxOf(e.flat()), from: to.clone().invert(), grid: GRID.map(([x, y]) => up(x, y)), size };
    });
    // it may have gone to somebody else
    o.of = of, o.part = part;
    return o;
  }
  const shape = new M();
  function all() {
    s.scene.updateMatrixWorld();
    const out = [], skip = new Set([s.deck.mesh, s.world.catcher, s.dusk.mesh, s.lamp.mesh, s.burst.group]);
    const discs = new Map(Object.values(s.discs).map((d) => [d.mesh, d.id])), eggs = new Map(s.eggs.map((e, i) => [e.root, i])), pawns = new Map(s.path.pawns.map((p, i) => [p.mesh, i]));
    const walk = (o, of, part) => {
      if (!o.visible || skip.has(o)) return;
      if (discs.has(o)) [of, part] = [`disc ${discs.get(o)}`, 'disc'];
      else if (eggs.has(o)) [of, part] = [`egg${eggs.get(o)}`, 'egg'];
      else if (pawns.has(o)) [of, part] = [`pawn${pawns.get(o)}`, 'pawn'];
      else if (o === s.mats.group) [of, part] = ['mat', 'mat'];
      else if (o === s.world.group) [of, part] = ['place', 'place'];
      if (o.isInstancedMesh) { for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, shape); out.push(solid(o, shape.premultiply(o.matrixWorld), `seed`, 'seed', s.world.seeds[i].now)); } }
      else if (o.isMesh && o.material.colorWrite !== false && !o.material.isShaderMaterial && !/^(layer|sky)/.test(o.name)) {
        const p = part === 'egg' ? o.userData.part ?? 'shell' : part === 'place' ? o.name || o.parent.name : part;
        out.push(solid(o, o.matrixWorld, part === 'place' ? p : of, p));
      }
      for (const c of o.children) walk(c, of, part);
    };
    walk(s.scene, '', 'rest');
    const whose = new Map();
    for (const c of s.orphans) whose.set(c, 'gone');
    for (const c of s.hand.values()) whose.set(c, 'hand');
    for (const [at, { cards }] of s.spots) for (const c of cards) whose.set(c, `play${at}`);
    for (const [at, cards] of s.fans) for (const c of cards) whose.set(c, `fan${at}`);
    for (const c of s.pile) whose.set(c, 'heap');
    for (const { card } of [...s.rites.gifts, ...s.rites.kings]) whose.set(card, 'gift');
    for (const c of s.path.cards) whose.set(c, 'way');
    for (const c of s.prize) whose.set(c, 'prize');
    for (const c of s.titles) whose.set(c, 'title');
    for (const m of s.menu) whose.set(m.card, 'menu');
    if (few) for (const o of out.splice(0)) o.of !== 'seed' && out.push(o);
    for (const c of few ? [...s.fans.values()].flat() : s.deck.cards) {
      if (c.fade * 4 < 0.5 || c.now.size < 0.05 || c.now.at.y < -12) continue;
      const of = whose.get(c) ?? 'leaving';
      out.push(sheet(c, of, c.flight ? (c.flight.wait > 0 ? 'waits' : 'flies') : 'lies'));
    }
    return out;
  }

  // ---- two of them ----
  /** The lines in which they meet, in the world. */
  function lines(a, b) {
    if (a.tree.n > b.tree.n) [a, b] = [b, a];
    const m = new M().multiplyMatrices(b.back, a.to), out = [];
    const box = around(a.back, b.box);
    near(a.tree, box, (i) => {
      const t = tri(a.tree.T, i).map((p) => apply(m, p));
      near(b.tree, boxOf(t), (k) => { const l = line(t, tri(b.tree.T, k)); if (l) out.push(l.map((p) => apply(b.to, p))); });
    });
    return out;
  }
  /** How deep the points of one are in the other, in cm. */
  function sunk(points, b) {
    let most = 0;
    const scale = Math.cbrt(Math.abs(b.to.determinant()));
    for (const p of points) {
      if (!(p[0] > b.box[0] && p[0] < b.box[3] && p[1] > b.box[1] && p[1] < b.box[4] && p[2] > b.box[2] && p[2] < b.box[5])) continue;
      const q = apply(b.back, p);
      if (inside(b.tree, q)) most = Math.max(most, away(b.tree, q) * scale);
    }
    return most;
  }
  function corners(a, box) {
    const out = [];
    near(a.tree, around(a.back, box), (i) => out.push(i));
    const step = Math.max(1, Math.floor(out.length / 150));
    return out.filter((_, k) => !(k % step)).map((i) => apply(a.to, tri(a.tree.T, i)[0]));
  }
  /** Two cards: how far the smaller part of one comes out on the other side of the other. */
  function through(a, b) {
    const part = (x, y) => {
      let [up, down] = [0, 0];
      for (const p of x.grid) {
        const q = apply(y.from, p);
        if (Math.abs(q[0]) > W / 2 || Math.abs(q[1]) > H / 2) continue;
        const z = (q[2] - y.card.bend * q[0] * q[0]) * y.size;
        up = Math.max(up, z), down = Math.max(down, -z);
      }
      return Math.min(up, down);
    };
    return Math.max(part(a, b), part(b, a));
  }
  const egg = (o) => /^egg\d/.test(o.of);
  /** What is made to touch, or is measured elsewhere. */
  function apart(a, b) {
    if (a.of === b.of && (!a.card || a.of === 'hand' || a.of === 'heap')) return true;
    const t = a.of + ' ' + b.of;
    if (/table/.test(t)) return !(a.card || b.card);
    if (/\bmat\b/.test(t)) return true;
    // the water on the market's table is no more than its surface, and what lies there lies in it
    if (/seed/.test(t) && /\bwet\b/.test(t)) return true;
    // an egg and the cards in the picture of the next: cards that lie are looked at by lie.mjs
    if (a.card && b.card && !a.card.flight && !b.card.flight && Math.abs(new V(0, 0, 1).applyQuaternion(a.card.now.turn).dot(new V(0, 0, 1).applyQuaternion(b.card.now.turn))) > 0.995) return true;
    return !a.card && !b.card && !egg(a) && !egg(b) && !/disc|seed|pawn/.test(t);
  }
  function seen(ls, things) {
    const { w, h } = s.size, eye = s.camera.position.toArray(), v = new V();
    const page = (p) => { v.set(...p).project(s.camera); return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h, v.z]; };
    const step = Math.max(1, Math.floor(ls.length / 24));
    let px = 0, at = null, most = 0;
    for (let i = 0; i < ls.length; i += step) {
      const [p, q] = ls[i], [a, b] = [page(p), page(q)];
      const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], on = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if (on[0] < 0 || on[1] < 0 || on[0] > w || on[1] > h || a[2] > 1) continue;
      const d = sub(mid, eye), far = Math.hypot(...d);
      if (things.some((o) => {
        // whether the ray comes near its box at all
        let [u, z] = [0, 1];
        for (let k = 0; k < 3; k++) { let [x, y] = [(o.box[k] - eye[k]) / d[k], (o.box[k + 3] - eye[k]) / d[k]]; if (x > y) [x, y] = [y, x]; u = Math.max(u, x), z = Math.min(z, y); }
        return u <= z && shoot(o.tree, apply(o.back, eye), turn(o.back, d), 1 - 0.08 / far, true);
      })) continue;
      const l = Math.hypot(a[0] - b[0], a[1] - b[1]) * step;
      px += l;
      if (l > most) most = l, at = on;
    }
    return { px, at };
  }
  const cache = new Map();
  function cuts() {
    const things = all(), out = [];
    for (let i = 0; i < things.length; i++) for (let k = i + 1; k < things.length; k++) {
      const [a, b] = [things[i], things[k]];
      if (!touch(a.box, b.box) || apart(a, b)) continue;
      const key = `${a.id} ${b.id}`, was = cache.get(key), mark = a.version * 1e6 + b.version;
      const now = was?.mark === mark ? was : { mark, lines: lines(a, b), depth: 0 };
      if (now !== was) {
        if (now.lines.length) {
          const table = a.of === 'table' ? b : b.of === 'table' ? a : null;
          now.depth = table ? Math.max(0, ...table.grid.map((p) => -p[1])) : a.card && b.card ? through(a, b) : Math.max(sunk(a.card ? a.grid : corners(a, b.box), b.card ? { ...b, tree: { ...b.tree, n: 0 }, box: [1, 1, 1, -1, -1, -1] } : b), a.card ? 0 : sunk(b.card ? b.grid : corners(b, a.box), a));
        }
        cache.set(key, now);
      }
      if (now.depth < DEPTH) continue;
      const { px, at } = seen(now.lines, things);
      if (px < SEEN) continue;
      out.push({ a, b, depth: now.depth, px, at });
    }
    return out;
  }

  /** What a loose seed goes through, seen or not. Some things are open below, so to be inside of them says nothing by itself. */
  function seeds() {
    const things = all(), out = [];
    for (const a of things) if (a.part === 'seed') for (const b of things) if (b.part !== 'seed' && touch(a.box, b.box) && !apart(a, b) && lines(a, b).length) {
      const depth = Math.max(0.01, sunk(corners(a, b.box), b.card ? { ...b, box: [1, 1, 1, -1, -1, -1] } : b), sunk(b.card ? b.grid : corners(b, a.box), a));
      out.push({ name: label(b), depth, at: [(a.box[0] + a.box[3]) / 2, a.box[1], (a.box[2] + a.box[5]) / 2].map((x) => x.toFixed(1)).join(' ') });
    }
    return out;
  }

  // ---- how long, and what was worst ----
  let found = new Map(), pictures = 0;
  const label = (o) => (o.card ? `${o.of} ${o.part}` : egg(o) ? `${o.of}.${o.part}` : o.of);
  const describe = (o) => (o.card ? `cell ${o.card.cell} at ${o.card.now.at.toArray().map((x) => x.toFixed(1))}${o.card.flight ? ` t ${o.card.flight.t.toFixed(2)}` : ''}` : egg(o) ? `${s.eggs[+o.of[3]].look} ${s.eggs[+o.of[3]].mood}` : '');
  function shot(f) {
    s.renderer.shadowMap.needsUpdate = true;
    draw(s.scene, s.camera);
    const from = s.canvas, k = from.width / s.size.w, c = document.createElement('canvas'), g = c.getContext('2d');
    const wide = Math.min(170, s.size.h / 2);
    c.width = 1100, c.height = 480;
    g.drawImage(from, 480, 0, 620, (620 * s.size.h) / s.size.w);
    const [x, y] = [Math.min(Math.max(f.at[0] - wide / 2, 0), s.size.w - wide), Math.min(Math.max(f.at[1] - wide / 2, 0), s.size.h - wide)];
    g.drawImage(from, x * k, y * k, wide * k, wide * k, 0, 0, 480, 480);
    g.strokeStyle = '#0ff', g.lineWidth = 2;
    g.strokeRect(480 + (x * 620) / s.size.w, (y * 620) / s.size.w, (wide * 620) / s.size.w, (wide * 620) / s.size.w);
    g.beginPath(), g.arc(((f.at[0] - x) * 480) / wide, ((f.at[1] - y) * 480) / wide, 26, 0, 7), g.stroke();
    return c.toDataURL('image/jpeg', 0.85);
  }
  window.solid = {
    stage: s, cuts, all, seeds,
    /** Every clock and all that eggs and seeds have been doing begins anew, so that the same chance leads to the same. */
    begin() {
      const on = 100 - s.clock;
      for (const p of s.plans) p.at += on;
      for (const k of ['clock', 'awake', 'news']) s[k] += on;
      s.cast = -1, s.sway.set(0, 0, 0), s.swayTo.set(0, 0, 0);
      for (const e of s.eggs) Object.assign(e, { seed: Math.random() * 100, blink: 2, yaw: e.home, felt: null, doze: false }), ['glance', 'lean', 'roll', 'up', 'speed', 'squash', 'jolt', 'sleep', 'pitch', 'tight', 'chat'].forEach((k) => (e[k] = 0));
      Object.assign(s.minds, { clock: 0, since: 0, fidget: 11, dozing: null, thrown: null }), s.minds.glance.forEach((g, i) => ((g.at = null), (g.until = 3 + i * 1.3)));
      for (const x of s.world.seeds) x.at.y = -9, x.now.rotation.y = Math.random() * 7;
      s.world.keep(s.world.taken);
    },
    /** Only what stands: eggs, the things of the place, and what the others hold. Without the other cards it is some ten times as fast. */
    few(on) { few = on; },
    step() { s.stir(1), s.frame((ms += 1000 / 60)); },
    look() {
      pictures++;
      const now = new Map();
      for (const f of cuts()) {
        const name = [label(f.a), label(f.b)].sort().join(' - '), was = now.get(name);
        const more = f.px * Math.min(1, f.depth);
        if (!was || more > was.more) now.set(name, { ...f, more });
      }
      for (const [name, f] of found) if (!now.has(name)) f.run = 0;
      for (const [name, f] of now) {
        let o = found.get(name);
        if (!o) found.set(name, (o = { name, depth: 0, seen: 0, all: 0, run: 0, long: 0, more: 0, how: '' }));
        o.all++, o.long = Math.max(o.long, ++o.run), o.depth = Math.max(o.depth, f.depth), o.seen = Math.max(o.seen, f.px);
        if (f.more > o.more * 1.25) {
          o.more = f.more, o.how = [describe(f.a), describe(f.b)].filter(Boolean).join(' | ');
          if (shots) o.shot = shot(f);
        }
      }
    },
    go(seconds, every = 1) { for (let i = 0; i < seconds * 60; i++) { this.step(); if (!(i % every)) this.look(); } },
    found() {
      const out = { pictures, found: [...found.values()].sort((a, b) => b.more * b.all - a.more * a.all) };
      found = new Map(), pictures = 0, cache.clear();
      return out;
    },
    /** The picture as it is now, for the page. */
    draw() { s.renderer.shadowMap.needsUpdate = true, draw(s.scene, s.camera); },
  };
}
