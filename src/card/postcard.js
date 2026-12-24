// 贺卡模式：一张深蓝雪夜里的冷光粒子冷杉贺卡。与星河模式分开成两套画面，切换时互不干扰。
// 背景、树、倒影只画一次；雪、树顶星光、金色烟花和枝叶上的闪光逐帧画。

const TAU = Math.PI * 2;

const COLORS = {
  ice: [203, 246, 255],
  cyan: [111, 208, 241],
  teal: [50, 124, 159],
  gold: [255, 205, 112],
  warm: [255, 235, 190],
  white: [255, 252, 241],
  red: [255, 111, 99],
  pink: [255, 158, 173],
  blue: [154, 215, 255],
};

const TREE_COLORS = [COLORS.ice, COLORS.ice, COLORS.cyan, COLORS.cyan, COLORS.teal, COLORS.gold];
const ORNAMENT_COLORS = [COLORS.gold, COLORS.gold, COLORS.red, COLORS.red, COLORS.pink, COLORS.ice];

const rgba = (color, alpha) => `rgba(${color[0]},${color[1]},${color[2]},${alpha})`;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (t) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

function makeRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const cubic = (b, t) => {
  const m = 1 - t;
  return {
    x: m * m * m * b.p0.x + 3 * m * m * t * b.p1.x + 3 * m * t * t * b.p2.x + t * t * t * b.p3.x,
    y: m * m * m * b.p0.y + 3 * m * m * t * b.p1.y + 3 * m * t * t * b.p2.y + t * t * t * b.p3.y,
  };
};

const cubicTangent = (b, t) => {
  const m = 1 - t;
  return {
    x: 3 * m * m * (b.p1.x - b.p0.x) + 6 * m * t * (b.p2.x - b.p1.x) + 3 * t * t * (b.p3.x - b.p2.x),
    y: 3 * m * m * (b.p1.y - b.p0.y) + 6 * m * t * (b.p2.y - b.p1.y) + 3 * t * t * (b.p3.y - b.p2.y),
  };
};

function starPath(ctx, outer, inner) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const radius = i % 2 === 0 ? outer : inner;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function makeLayout(w, h) {
  const portrait = w / h < 0.82;
  if (portrait) {
    const radius = Math.min(w * 0.4, h * 0.2);
    const top = h * 0.385;
    const bottom = h * 0.825;
    return {
      portrait,
      w,
      h,
      cx: w * 0.5,
      top,
      bottom,
      H: bottom - top,
      R: radius,
      u: Math.min(w / 390, h / 844),
      starY: top - w * 0.095,
      starR: w * 0.09,
      ground: bottom,
    };
  }
  const top = h * 0.235;
  const bottom = h * 0.805;
  return {
    portrait,
    w,
    h,
    cx: w * 0.5,
    top,
    bottom,
    H: bottom - top,
    R: Math.min(w * 0.18, h * 0.32),
    u: Math.min(w / 1600, h / 900),
    starY: top - h * 0.047,
    starR: Math.min(w * 0.028, h * 0.048),
    ground: bottom,
  };
}

export function mountPostcard(tree) {
  const canvas = tree?.querySelector('[data-postcard-canvas]');
  if (tree && canvas) new Postcard(tree, canvas);
}

class Postcard {
  constructor(tree, canvas) {
    this.tree = tree;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.active = false;
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.raf = 0;
    this.last = 0;
    this.clock = 0;
    this.w = 0;
    this.h = 0;
    this.dpr = 1;
    this.layout = null;
    this.background = null;
    this.sharp = null;
    this.glow = null;
    this.glints = [];
    this.ribbonGlints = [];
    this.flakes = [];
    this.fireworks = [];

    this.observer = new MutationObserver(() => this.#syncView());
    this.observer.observe(tree, { attributes: true, attributeFilter: ['data-view'] });
    this.resizer = new ResizeObserver(() => {
      if (this.active) this.#resize();
    });
    this.resizer.observe(canvas);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.#stop();
      else if (this.active) this.#start();
    });
    this.#syncView();
  }

  #syncView() {
    const active = this.tree.dataset.view === 'card';
    if (active === this.active && (active ? this.background : true)) return;
    this.active = active;
    if (!active) {
      this.#stop();
      return;
    }
    this.#resize();
    this.#start();
  }

  #start() {
    if (!this.active || this.raf) return;
    if (this.still) {
      this.#paint(0);
      return;
    }
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.#tick);
  }

  #stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  #tick = (time) => {
    if (!this.active) {
      this.raf = 0;
      return;
    }
    const dt = clamp((time - this.last) / 1000, 0, 0.05);
    this.last = time;
    this.clock += dt;
    this.#paint(dt);
    this.raf = requestAnimationFrame(this.#tick);
  };

  #resize() {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (!w || !h) return;
    if (w === this.w && h === this.h && dpr === this.dpr && this.background) return;
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.layout = makeLayout(w, h);
    this.#buildScene();
    if (this.still) this.#paint(0);
  }

  #makeCanvas() {
    const canvas = document.createElement('canvas');
    canvas.width = this.canvas.width;
    canvas.height = this.canvas.height;
    return canvas;
  }

  #buildScene() {
    const { layout, dpr } = this;
    const geometry = this.#buildGeometry();
    const sharp = this.#makeCanvas();
    const pen = sharp.getContext('2d');
    pen.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.#drawTree(pen, geometry);
    this.sharp = sharp;
    this.#seedSnow();
    this.#seedFireworks();
    this.glow = this.#buildGlow(sharp);
    this.background = this.#buildBackground(this.#buildReflection(sharp));
  }

  #buildGeometry() {
    const rng = makeRng(0x5a17c0de);
    const { cx, top, bottom, H, R, u } = this.layout;
    const branches = [];

    // 12 层伞状冷杉枝：每层从枝干向左右垂下来，外层越往下越宽，形成清楚的层叠轮廓
    const tiers = 12;
    for (let tier = 0; tier < tiers; tier++) {
      const tt = tier / (tiers - 1);
      const attach = top + H * (0.012 + 0.865 * Math.pow(tt, 1.08));
      const width = R * (0.055 + 0.945 * Math.pow((tier + 0.55) / tiers, 0.86));
      const depth = (H / tiers) * (1.02 + 0.72 * tt);
      for (const side of [-1, 1]) {
        const count = tier < 3 ? 6 : 9;
        for (let k = 0; k < count; k++) {
          const f = 0.24 + 0.79 * ((k + 0.15 + 0.7 * rng()) / count);
          const branch = {
            p0: { x: cx + side * width * 0.05, y: attach + (rng() - 0.5) * 3 * u },
            p1: { x: cx + side * width * f * 0.27, y: attach - depth * (0.16 + rng() * 0.1) },
            p2: { x: cx + side * width * f * 0.7, y: attach + depth * (0.12 + rng() * 0.1) },
            p3: {
              x: cx + side * width * f * (0.94 + rng() * 0.09),
              y: Math.min(bottom + 2 * u, attach + depth * (0.5 + 0.72 * f) + (rng() - 0.5) * 4 * u),
            },
            side,
            f,
            tier,
            width,
            twigs: [],
          };
          const twigs = tier < 3 ? 4 : 5;
          for (let q = 0; q < twigs; q++) {
            const at = 0.27 + rng() * 0.66;
            const p = cubic(branch, at);
            const out = side * (8 + 24 * branch.f * (0.45 + rng() * 0.6)) * u;
            const down = (11 + 26 * branch.f * (0.45 + rng() * 0.6)) * u;
            branch.twigs.push({
              p0: p,
              p1: { x: p.x + out * 0.2, y: p.y + down * 0.32 },
              p2: { x: p.x + out, y: p.y + down },
            });
          }
          branches.push(branch);
        }
      }
    }

    // 彩球：每层两边随机挑几根枝条，挂在枝条的外半段
    const ornaments = [];
    for (let tier = 0; tier < tiers; tier++) {
      for (const side of [-1, 1]) {
        const pool = branches.filter((branch) => branch.tier === tier && branch.side === side);
        const count = tier < 2 ? 1 : 2;
        for (let k = 0; k < count; k++) {
          const branch = pool[Math.floor(rng() * pool.length)];
          const at = 0.58 + rng() * 0.31;
          const p = cubic(branch, at);
          const color = ORNAMENT_COLORS[Math.floor(rng() * ORNAMENT_COLORS.length)];
          ornaments.push({
            x: p.x + (rng() - 0.5) * 4 * u,
            y: p.y + (rng() - 0.5) * 4 * u + 2 * u,
            r: (3.5 + rng() * 2.7) * u * (0.86 + 0.22 * (tier / tiers)),
            color,
          });
        }
      }
    }

    // 两条金色光带绕树盘旋；只画转到正面的部分，看起来像从枝层间穿过
    const ribbons = [];
    for (let ribbon = 0; ribbon < 2; ribbon++) {
      const phase = ribbon === 0 ? 0.52 : 2.45;
      const turns = ribbon === 0 ? 1.34 : 1.5;
      let segment = [];
      for (let j = 0; j <= 760; j++) {
        const t = j / 760;
        const e = 0.11 + 0.84 * t;
        const theta = phase + turns * TAU * t;
        const z = Math.sin(theta);
        if (z < 0.08) {
          if (segment.length > 3) ribbons.push(segment);
          segment = [];
          continue;
        }
        const radius = R * Math.pow(e, 0.93) * (1.012 + ribbon * 0.012);
        segment.push({
          x: cx + Math.cos(theta) * radius,
          y: top + H * (0.055 + 0.895 * e) + z * 7 * u,
          z,
        });
      }
      if (segment.length > 3) ribbons.push(segment);
    }

    return { branches, ornaments, ribbons, rng };
  }

  #drawTree(pen, geometry) {
    const { u } = this.layout;
    pen.save();
    pen.lineCap = 'round';
    pen.lineJoin = 'round';
    pen.globalCompositeOperation = 'lighter';

    // 枝干的弱光，用来把细碎的光点连成一根根松针
    pen.strokeStyle = 'rgba(134,218,246,.135)';
    pen.lineWidth = Math.max(0.6, 0.7 * u);
    pen.beginPath();
    for (const branch of geometry.branches) {
      pen.moveTo(branch.p0.x, branch.p0.y);
      pen.bezierCurveTo(branch.p1.x, branch.p1.y, branch.p2.x, branch.p2.y, branch.p3.x, branch.p3.y);
    }
    pen.stroke();
    pen.strokeStyle = 'rgba(120,208,242,.11)';
    pen.lineWidth = Math.max(0.45, 0.55 * u);
    pen.beginPath();
    for (const branch of geometry.branches) {
      for (const twig of branch.twigs) {
        pen.moveTo(twig.p0.x, twig.p0.y);
        pen.quadraticCurveTo(twig.p1.x, twig.p1.y, twig.p2.x, twig.p2.y);
      }
    }
    pen.stroke();

    // 光点按颜色和透明度装桶，每桶只 fill 一次
    const buckets = TREE_COLORS.map(() => Array.from({ length: 6 }, () => []));
    const addDot = (x, y, r, alpha) => {
      const q = geometry.rng();
      let colorIndex = 0;
      if (q < 0.36) colorIndex = 1;
      else if (q < 0.66) colorIndex = 2;
      else if (q < 0.83) colorIndex = 4;
      else if (q < 0.95) colorIndex = 5;
      else colorIndex = 0;
      const bucket = clamp(Math.floor(alpha * 6), 0, 5);
      buckets[colorIndex][bucket].push(x, y, r);
    };

    const glints = [];
    for (const branch of geometry.branches) {
      const dots = Math.round((48 + 26 * (branch.width / this.layout.R)) * (this.layout.portrait ? 0.9 : 1));
      for (let j = 0; j < dots; j++) {
        const at = 0.035 + 0.96 * ((j + geometry.rng()) / dots);
        const p = cubic(branch, at);
        const tangent = cubicTangent(branch, at);
        const length = Math.hypot(tangent.x, tangent.y) || 1;
        const spread = (0.85 + 2.35 * branch.f) * u;
        const jitter = (geometry.rng() * 2 - 1) * spread;
        const x = p.x + (-tangent.y / length) * jitter;
        const y = p.y + (tangent.x / length) * jitter;
        const radius = (0.48 + geometry.rng() * 1.12) * u * (0.8 + 0.3 * branch.f);
        const alpha = clamp(0.17 + geometry.rng() * 0.48 + 0.12 * branch.f, 0.16, 0.86);
        addDot(x, y, radius, alpha);
        if (glints.length < 185 && geometry.rng() < 0.0065) {
          glints.push({
            x,
            y,
            r: (1.3 + geometry.rng() * 1.55) * u,
            color: TREE_COLORS[Math.floor(geometry.rng() * 3)],
            phase: geometry.rng() * TAU,
            speed: 0.72 + geometry.rng() * 1.4,
            cross: geometry.rng() < 0.38,
            strength: 0.62 + geometry.rng() * 0.35,
          });
        }
      }
      for (const twig of branch.twigs) {
        for (let j = 0; j < 18; j++) {
          const at = (j + geometry.rng()) / 18;
          const m = 1 - at;
          const x = m * m * twig.p0.x + 2 * m * at * twig.p1.x + at * at * twig.p2.x + (geometry.rng() - 0.5) * 2.1 * u;
          const y = m * m * twig.p0.y + 2 * m * at * twig.p1.y + at * at * twig.p2.y + (geometry.rng() - 0.5) * 2.1 * u;
          const radius = (0.4 + geometry.rng() * 0.8) * u;
          const alpha = 0.14 + geometry.rng() * 0.44;
          addDot(x, y, radius, alpha);
        }
      }
    }

    // 枝层之间的细尘：把树的轮廓填成有体积的冷光，而不是几根孤立的线
    const { cx, top, H, R } = this.layout;
    for (let i = 0; i < 2600; i++) {
      const tt = Math.pow(geometry.rng(), 0.82);
      const y = top + H * (0.025 + 0.925 * tt) + (geometry.rng() - 0.5) * H * 0.03;
      const side = geometry.rng() < 0.5 ? -1 : 1;
      const x = cx + side * R * Math.pow(tt, 0.86) * Math.sqrt(geometry.rng()) * 0.97;
      addDot(x, y, (0.35 + geometry.rng() * 0.62) * u, 0.13 + geometry.rng() * 0.27);
    }
    this.glints = glints;

    for (let colorIndex = 0; colorIndex < buckets.length; colorIndex++) {
      const color = TREE_COLORS[colorIndex];
      for (let bucket = 0; bucket < buckets[colorIndex].length; bucket++) {
        const values = buckets[colorIndex][bucket];
        if (!values.length) continue;
        pen.fillStyle = rgba(color, 0.29 + bucket * 0.105);
        pen.beginPath();
        for (let i = 0; i < values.length; i += 3) {
          const x = values[i];
          const y = values[i + 1];
          const r = values[i + 2];
          pen.moveTo(x + r, y);
          pen.arc(x, y, r, 0, TAU);
        }
        pen.fill();
      }
    }

    this.#drawRibbons(pen, geometry.ribbons, geometry.rng);
    this.#drawOrnaments(pen, geometry.ornaments);
    pen.restore();
  }

  #drawRibbons(pen, ribbons, rng) {
    const { u } = this.layout;
    const glints = [];
    pen.save();
    pen.lineCap = 'round';
    pen.lineJoin = 'round';
    for (const segment of ribbons) {
      const path = () => {
        pen.beginPath();
        pen.moveTo(segment[0].x, segment[0].y);
        for (let i = 1; i < segment.length; i++) pen.lineTo(segment[i].x, segment[i].y);
      };
      pen.save();
      pen.shadowColor = 'rgba(255,187,76,.78)';
      pen.shadowBlur = 13 * u;
      pen.strokeStyle = 'rgba(255,181,72,.22)';
      pen.lineWidth = 11 * u;
      path();
      pen.stroke();
      pen.strokeStyle = 'rgba(255,204,108,.78)';
      pen.lineWidth = 5.1 * u;
      path();
      pen.stroke();
      pen.shadowBlur = 0;
      pen.strokeStyle = 'rgba(255,244,196,.88)';
      pen.lineWidth = 1.65 * u;
      path();
      pen.stroke();
      pen.restore();
      for (let i = 6; i < segment.length - 6; i += 9) {
        if (rng() > 0.34) continue;
        const p = segment[i];
        if (glints.length >= 58) break;
        glints.push({
          x: p.x,
          y: p.y,
          r: (1.6 + rng() * 1.7) * u,
          color: rng() < 0.65 ? COLORS.warm : COLORS.gold,
          phase: rng() * TAU,
          speed: 1 + rng() * 1.9,
          cross: true,
          strength: 0.86 + rng() * 0.12,
        });
      }
    }
    pen.restore();
    this.ribbonGlints = glints;
  }

  #drawOrnaments(pen, ornaments) {
    for (const ornament of ornaments) {
      const { x, y, r, color } = ornament;
      const halo = pen.createRadialGradient(x, y, 0, x, y, r * 3.7);
      halo.addColorStop(0, rgba(color, 0.34));
      halo.addColorStop(0.35, rgba(color, 0.13));
      halo.addColorStop(1, rgba(color, 0));
      pen.fillStyle = halo;
      pen.beginPath();
      pen.arc(x, y, r * 3.7, 0, TAU);
      pen.fill();

      const sphere = pen.createRadialGradient(x - r * 0.36, y - r * 0.4, r * 0.06, x, y, r * 1.06);
      sphere.addColorStop(0, 'rgba(255,253,244,.98)');
      sphere.addColorStop(0.23, rgba(color, 0.98));
      sphere.addColorStop(0.75, rgba(color.map((value) => value * 0.58), 0.95));
      sphere.addColorStop(1, rgba(color.map((value) => value * 0.27), 0.95));
      pen.fillStyle = sphere;
      pen.beginPath();
      pen.arc(x, y, r, 0, TAU);
      pen.fill();

      pen.fillStyle = 'rgba(255,255,248,.82)';
      pen.beginPath();
      pen.arc(x - r * 0.33, y - r * 0.38, Math.max(0.65, r * 0.25), 0, TAU);
      pen.fill();
    }
  }

  #buildGlow(sharp) {
    const glow = this.#makeCanvas();
    const pen = glow.getContext('2d');
    const blur = Math.max(4, 9 * this.layout.u * this.dpr);
    pen.filter = `blur(${blur}px)`;
    pen.drawImage(sharp, 0, 0);
    pen.filter = 'none';
    return glow;
  }

  #buildReflection(sharp) {
    const { ground } = this.layout;
    const dpr = this.dpr;
    const reflection = this.#makeCanvas();
    const pen = reflection.getContext('2d');
    const y = ground * dpr;
    pen.save();
    pen.translate(0, 2 * y);
    pen.scale(1, -1);
    pen.filter = `blur(${Math.max(1, 1.8 * dpr)}px)`;
    pen.globalAlpha = 0.72;
    pen.drawImage(sharp, 0, 0);
    pen.restore();

    pen.globalCompositeOperation = 'destination-in';
    const fade = pen.createLinearGradient(0, y, 0, this.canvas.height);
    fade.addColorStop(0, 'rgba(255,255,255,.78)');
    fade.addColorStop(0.38, 'rgba(255,255,255,.42)');
    fade.addColorStop(1, 'rgba(255,255,255,0)');
    pen.fillStyle = fade;
    pen.fillRect(0, y, this.canvas.width, this.canvas.height - y);
    return reflection;
  }

  #softBlob(pen, x, y, rx, ry, color, alpha) {
    pen.save();
    pen.translate(x, y);
    pen.scale(rx / ry, 1);
    const gradient = pen.createRadialGradient(0, 0, 0, 0, 0, ry);
    gradient.addColorStop(0, rgba(color, alpha));
    gradient.addColorStop(0.42, rgba(color, alpha * 0.42));
    gradient.addColorStop(1, rgba(color, 0));
    pen.fillStyle = gradient;
    pen.beginPath();
    pen.arc(0, 0, ry, 0, TAU);
    pen.fill();
    pen.restore();
  }

  #buildBackground(reflection) {
    const { w, h, cx, top, bottom, R, u, ground, portrait } = this.layout;
    const dpr = this.dpr;
    const background = this.#makeCanvas();
    const pen = background.getContext('2d');
    pen.setTransform(dpr, 0, 0, dpr, 0, 0);

    const night = pen.createLinearGradient(0, 0, 0, h);
    night.addColorStop(0, '#010812');
    night.addColorStop(0.38, '#031827');
    night.addColorStop(0.68, '#03111d');
    night.addColorStop(1, '#020a12');
    pen.fillStyle = night;
    pen.fillRect(0, 0, w, h);

    // 冷蓝夜空里的雾气和树后的光晕，让树从背景里浮出来
    this.#softBlob(pen, cx, top + (bottom - top) * 0.46, R * 2.2, R * 1.7, [42, 137, 164], 0.2);
    this.#softBlob(pen, w * 0.23, h * 0.4, w * 0.3, h * 0.26, [25, 77, 117], 0.15);
    this.#softBlob(pen, w * 0.77, h * 0.25, w * 0.25, h * 0.2, [22, 85, 112], 0.12);
    this.#softBlob(pen, cx, ground + h * 0.035, R * (portrait ? 2.15 : 2.5), Math.max(24, h * 0.075), [74, 155, 177], 0.1);

    // 星点：大多是微微发蓝的针尖，少数加一点十字星芒
    const rng = makeRng(0x51a7cafe);
    const starUnit = Math.max(0.62, Math.min(w / 1600, h / 900));
    const stars = portrait ? 125 : 215;
    for (let i = 0; i < stars; i++) {
      const x = rng() * w;
      const y = Math.pow(rng(), 1.3) * h * 0.95;
      const r = (0.34 + Math.pow(rng(), 3.3) * 1.35) * starUnit;
      const alpha = 0.08 + rng() * 0.56;
      pen.fillStyle = rgba([185, 226, 255], alpha);
      pen.beginPath();
      pen.arc(x, y, r, 0, TAU);
      pen.fill();
      if (r > 1.08 * starUnit && rng() < 0.19) {
        pen.strokeStyle = rgba([202, 237, 255], alpha * 0.62);
        pen.lineWidth = Math.max(0.45, 0.55 * starUnit);
        pen.beginPath();
        pen.moveTo(x - r * 3, y);
        pen.lineTo(x + r * 3, y);
        pen.moveTo(x, y - r * 3);
        pen.lineTo(x, y + r * 3);
        pen.stroke();
      }
    }

    // 倒影在树脚以下，被雪夜的深色往下吞没
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.globalAlpha = 0.64;
    pen.drawImage(reflection, 0, 0);
    pen.globalAlpha = 1;
    pen.globalCompositeOperation = 'source-over';
    const lower = pen.createLinearGradient(0, ground * dpr, 0, h * dpr);
    lower.addColorStop(0, 'rgba(2,9,16,0)');
    lower.addColorStop(0.55, 'rgba(2,9,16,.12)');
    lower.addColorStop(1, 'rgba(1,6,12,.58)');
    pen.fillStyle = lower;
    pen.fillRect(0, ground * dpr, this.canvas.width, this.canvas.height - ground * dpr);

    // 冷色暗角
    const pixelW = this.canvas.width;
    const pixelH = this.canvas.height;
    const vignette = pen.createRadialGradient(pixelW * 0.5, pixelH * 0.47, Math.min(pixelW, pixelH) * 0.24, pixelW * 0.5, pixelH * 0.47, Math.max(pixelW, pixelH) * 0.76);
    vignette.addColorStop(0, 'rgba(0,4,10,0)');
    vignette.addColorStop(0.68, 'rgba(0,4,10,.20)');
    vignette.addColorStop(1, 'rgba(0,3,8,.72)');
    pen.fillStyle = vignette;
    pen.fillRect(0, 0, pixelW, pixelH);
    return background;
  }

  #seedSnow() {
    const { w, h, u, portrait } = this.layout;
    const rng = makeRng(0x5f10cafe);
    const count = portrait ? 76 : 145;
    this.flakes = Array.from({ length: count }, () => ({
      x: rng() * 1.06 - 0.03,
      y: rng(),
      speed: (0.022 + rng() * 0.054) * (portrait ? 1.12 : 1),
      len: (2.2 + rng() * 8.6) * u,
      thick: Math.max(0.65, (0.6 + rng() * 1.05) * u),
      alpha: 0.16 + rng() * 0.54,
      sway: 0.002 + rng() * 0.009,
      phase: rng() * TAU,
      drift: 0.36 + rng() * 0.9,
      streak: rng() < 0.7,
    }));
  }

  #seedFireworks() {
    const { w, h, R, u, portrait } = this.layout;
    const rng = makeRng(0xf1a3e5);
    const specs = portrait
      ? [
          { x: w * 0.8, y: h * 0.295, r: w * 0.19, count: 110, start: -0.72, cycle: 3.5, hot: true, u: Math.max(0.7, u) },
          { x: w * 0.19, y: h * 0.32, r: w * 0.115, count: 52, start: 0.8, cycle: 4.4, hot: false, u: Math.max(0.62, u) },
        ]
      : [
          { x: w * 0.795, y: h * 0.294, r: Math.min(w * 0.1, h * 0.185), count: 180, start: -0.75, cycle: 3.45, hot: true, u },
          { x: w * 0.885, y: h * 0.165, r: Math.min(w * 0.052, h * 0.1), count: 66, start: 0.7, cycle: 4.35, hot: false, u: u * 0.84 },
          { x: w * 0.94, y: h * 0.43, r: Math.min(w * 0.036, h * 0.07), count: 42, start: 2.05, cycle: 5.15, hot: false, u: u * 0.72 },
        ];
    const hotPalette = [COLORS.gold, COLORS.gold, COLORS.warm, COLORS.warm, COLORS.white, COLORS.white, COLORS.pink];
    const coolPalette = [COLORS.gold, COLORS.warm, COLORS.white, COLORS.blue, COLORS.ice];
    this.fireworks = specs.map((spec) => {
      const palette = spec.hot ? hotPalette : coolPalette;
      const particles = Array.from({ length: spec.count }, () => ({
        angle: rng() * TAU,
        speed: spec.r * (0.7 + rng() * 1.47),
        life: 1.15 + rng() * 1.25,
        delay: rng() * 0.15,
        size: (0.72 + rng() * 1.45) * spec.u,
        color: palette[Math.floor(rng() * palette.length)],
        twinkle: rng() < 0.24,
        star: rng() < 0.045,
      }));
      return { ...spec, particles };
    });
  }

  #paint(dt) {
    if (!this.background) return;
    const { ctx, dpr, w, h, layout } = this;
    const time = this.still ? 1.35 : this.clock;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.background, 0, 0);

    // 树身外层的柔光轻轻呼吸
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.56 + 0.065 * Math.sin(time * 1.03);
    ctx.drawImage(this.glow, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.sharp, 0, 0);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    this.#drawTreeGlints(ctx, time);
    this.#drawSnow(ctx, dt, time);
    this.#drawFireworks(ctx, time);
    this.#drawStar(ctx, time);

    // 树脚贴着倒影的一层薄雾
    this.#softBlob(ctx, layout.cx, layout.ground + h * 0.012, layout.R * 1.65, Math.max(20, h * 0.042), [91, 172, 190], 0.09 + 0.025 * Math.sin(time * 0.8));

    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  #drawTreeGlints(ctx, time) {
    const all = this.glints.concat(this.ribbonGlints);
    for (const g of all) {
      const wave = 0.5 + 0.5 * Math.sin(time * g.speed + g.phase);
      const alpha = g.strength * (0.18 + 0.82 * Math.pow(wave, 2.8));
      const r = g.r * (0.74 + 0.5 * wave);
      ctx.fillStyle = rgba(g.color, alpha);
      ctx.beginPath();
      ctx.arc(g.x, g.y, r, 0, TAU);
      ctx.fill();
      if (g.cross) {
        ctx.strokeStyle = rgba(g.color, alpha * 0.64);
        ctx.lineWidth = Math.max(0.5, r * 0.32);
        ctx.beginPath();
        ctx.moveTo(g.x - r * 2.8, g.y);
        ctx.lineTo(g.x + r * 2.8, g.y);
        ctx.moveTo(g.x, g.y - r * 2.8);
        ctx.lineTo(g.x, g.y + r * 2.8);
        ctx.stroke();
      }
    }
  }

  #drawSnow(ctx, dt, time) {
    const { w, h, u } = this.layout;
    ctx.lineCap = 'round';
    for (const flake of this.flakes) {
      flake.y += flake.speed * dt;
      if (flake.y > 1.04) {
        flake.y = -0.04;
        flake.x = (flake.x * 1.618 + 0.137) % 1.06 - 0.03;
      }
      const x = (flake.x + Math.sin(time * flake.drift + flake.phase) * flake.sway) * w;
      const y = flake.y * h;
      const alpha = flake.alpha * (0.76 + 0.24 * Math.sin(time * 1.7 + flake.phase));
      const len = flake.len * (1 + 0.25 * Math.sin(time * 1.1 + flake.phase));
      ctx.strokeStyle = rgba([206, 238, 255], alpha);
      ctx.fillStyle = rgba([215, 241, 255], alpha);
      if (flake.streak) {
        ctx.lineWidth = flake.thick;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + len * 0.1, y + len);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(x, y, flake.thick * 0.85, 0, TAU);
        ctx.fill();
      }
    }
  }

  #fireworkPoint(burst, particle, t, out) {
    const distance = (particle.speed * (1 - Math.exp(-1.72 * t))) / 1.72;
    out.x = burst.x + Math.cos(particle.angle) * distance;
    out.y = burst.y + Math.sin(particle.angle) * distance + burst.gravity * t * t;
    return out;
  }

  #drawFireworks(ctx, time) {
    const point = { x: 0, y: 0 };
    ctx.lineCap = 'round';
    for (const burst of this.fireworks) {
      const age = ((time - burst.start) % burst.cycle + burst.cycle) % burst.cycle;
      if (age > 2.95) continue;
      if (age < 0.62) {
        const glow = ctx.createRadialGradient(burst.x, burst.y, 0, burst.x, burst.y, burst.r * 0.56);
        const strength = (1 - age / 0.62) * 0.34;
        glow.addColorStop(0, rgba([255, 222, 144], strength));
        glow.addColorStop(0.36, rgba([255, 184, 82], strength * 0.45));
        glow.addColorStop(1, 'rgba(255,170,60,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(burst.x, burst.y, burst.r * 0.56, 0, TAU);
        ctx.fill();
      }
      burst.gravity = burst.r * 0.18;
      for (const particle of burst.particles) {
        const t = age - particle.delay;
        if (t <= 0 || t >= particle.life) continue;
        const fade = Math.pow(1 - t / particle.life, 1.25);
        const tail = Math.max(0, t - 0.046);
        this.#fireworkPoint(burst, particle, t, point);
        const x1 = point.x;
        const y1 = point.y;
        this.#fireworkPoint(burst, particle, tail, point);
        const x0 = point.x;
        const y0 = point.y;
        ctx.strokeStyle = rgba(particle.color, Math.min(1, fade * 1.04 + 0.04));
        ctx.lineWidth = particle.size * (0.55 + 0.7 * fade);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
        if (particle.twinkle) {
          const twinkle = 0.4 + 0.6 * Math.sin(time * 18 + particle.angle * 13);
          if (twinkle > 0.25) {
            ctx.fillStyle = rgba(particle.color, fade * twinkle * 0.9);
            ctx.beginPath();
            ctx.arc(x1, y1, particle.size * 0.82, 0, TAU);
            ctx.fill();
          }
        }
        if (particle.star && fade > 0.3) {
          const arm = particle.size * 3.4 * fade;
          ctx.strokeStyle = rgba([255, 247, 212], fade * 0.8);
          ctx.lineWidth = Math.max(0.55, particle.size * 0.42);
          ctx.beginPath();
          ctx.moveTo(x1 - arm, y1);
          ctx.lineTo(x1 + arm, y1);
          ctx.moveTo(x1, y1 - arm);
          ctx.lineTo(x1, y1 + arm);
          ctx.stroke();
        }
      }
    }
  }

  #drawStar(ctx, time) {
    const { cx, starY, starR, u } = this.layout;
    const breath = 1 + 0.028 * Math.sin(time * 1.9) + 0.012 * Math.sin(time * 4.7 + 0.8);
    const outer = starR * breath;
    const inner = outer * 0.46;

    const halo = ctx.createRadialGradient(cx, starY, outer * 0.15, cx, starY, outer * 4.4);
    halo.addColorStop(0, 'rgba(255,221,133,.58)');
    halo.addColorStop(0.2, 'rgba(255,199,90,.27)');
    halo.addColorStop(0.48, 'rgba(255,170,62,.09)');
    halo.addColorStop(1, 'rgba(255,150,45,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, starY, outer * 4.4, 0, TAU);
    ctx.fill();

    // 细细的十字星芒
    const ray = outer * 3.5;
    const rays = [
      [cx - ray, starY, cx + ray, starY],
      [cx, starY - ray, cx, starY + ray],
    ];
    for (const [x0, y0, x1, y1] of rays) {
      const gradient = ctx.createLinearGradient(x0, y0, x1, y1);
      gradient.addColorStop(0, 'rgba(255,211,126,0)');
      gradient.addColorStop(0.5, 'rgba(255,240,190,.34)');
      gradient.addColorStop(1, 'rgba(255,211,126,0)');
      ctx.strokeStyle = gradient;
      ctx.lineWidth = Math.max(0.65, outer * 0.028);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(cx, starY);
    ctx.shadowColor = 'rgba(255,178,58,.96)';
    ctx.shadowBlur = outer * 1.12;
    const face = ctx.createLinearGradient(0, -outer, 0, outer);
    face.addColorStop(0, '#fffbd5');
    face.addColorStop(0.3, '#ffe594');
    face.addColorStop(0.64, '#ffc65a');
    face.addColorStop(1, '#e99a30');
    ctx.fillStyle = face;
    starPath(ctx, outer, inner);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,250,211,.92)';
    ctx.lineWidth = Math.max(0.8, outer * 0.055);
    ctx.lineJoin = 'round';
    starPath(ctx, outer, inner);
    ctx.stroke();

    // 星形的切面：内层亮面和几根细棱
    ctx.fillStyle = 'rgba(255,246,197,.26)';
    starPath(ctx, outer * 0.62, inner * 0.56);
    ctx.fill();
    ctx.strokeStyle = 'rgba(149,88,26,.38)';
    ctx.lineWidth = Math.max(0.55, outer * 0.026);
    for (const i of [0, 2, 4, 6, 8]) {
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,241,.92)';
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(1.1, outer * 0.085), 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}
