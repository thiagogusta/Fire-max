import * as THREE from 'three';

export interface TextureBundle {
  concreteMap: THREE.CanvasTexture;
  concreteRoughness: THREE.CanvasTexture;
  groundMap: THREE.CanvasTexture;
  groundRoughness: THREE.CanvasTexture;
  desertMap: THREE.CanvasTexture;
  containerRedMap: THREE.CanvasTexture;
  containerBlueMap: THREE.CanvasTexture;
  containerOliveMap: THREE.CanvasTexture;
  containerBump: THREE.CanvasTexture;
  metalBrushedMap: THREE.CanvasTexture;
  metalRoughness: THREE.CanvasTexture;
  crateMap: THREE.CanvasTexture;
  hazardMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  sparkMap: THREE.CanvasTexture;
  dispose: () => void;
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function buildConcrete(aniso: number): { map: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const [c, ctx] = makeCanvas(512, 512);
  const [rc, rctx] = makeCanvas(512, 512);
  const rand = seededRand(101);

  ctx.fillStyle = '#9c978d';
  ctx.fillRect(0, 0, 512, 512);
  rctx.fillStyle = '#d4d4d4';
  rctx.fillRect(0, 0, 512, 512);

  // Subtle weathered patches
  for (let i = 0; i < 60; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 30 + rand() * 85;
    const grad = ctx.createRadialGradient(x, y, 4, x, y, r);
    const dark = rand() > 0.45;
    grad.addColorStop(0, dark ? 'rgba(92,88,80,0.22)' : 'rgba(182,175,163,0.18)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);

    rctx.fillStyle = dark ? 'rgba(235,235,235,0.22)' : 'rgba(180,180,180,0.22)';
    rctx.beginPath();
    rctx.arc(x, y, r * 0.7, 0, Math.PI * 2);
    rctx.fill();
  }

  // Fine aggregate speckles
  for (let i = 0; i < 5500; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const v = 110 + Math.floor(rand() * 70);
    ctx.fillStyle = `rgba(${v},${v - 4},${v - 10},0.22)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Formwork seams and tie-rod holes
  ctx.strokeStyle = 'rgba(58,54,48,0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, 509, 509);
  ctx.beginPath();
  ctx.moveTo(0, 256);
  ctx.lineTo(512, 256);
  ctx.moveTo(256, 0);
  ctx.lineTo(256, 512);
  ctx.stroke();

  const holes = [
    [32, 32], [224, 32], [288, 32], [480, 32],
    [32, 224], [224, 224], [288, 224], [480, 224],
    [32, 288], [224, 288], [288, 288], [480, 288],
    [32, 480], [224, 480], [288, 480], [480, 480],
  ];
  for (const [hx, hy] of holes) {
    ctx.fillStyle = '#48453f';
    ctx.beginPath();
    ctx.arc(hx, hy, 4, 0, Math.PI * 2);
    ctx.fill();
    // Subtle drip stain below hole
    const g = ctx.createLinearGradient(hx, hy, hx, hy + 28);
    g.addColorStop(0, 'rgba(72,66,56,0.34)');
    g.addColorStop(1, 'rgba(72,66,56,0)');
    ctx.fillStyle = g;
    ctx.fillRect(hx - 4, hy, 8, 28);
  }

  // Dirt near bottom edge
  const dirt = ctx.createLinearGradient(0, 420, 0, 512);
  dirt.addColorStop(0, 'rgba(110,92,68,0)');
  dirt.addColorStop(1, 'rgba(110,92,68,0.28)');
  ctx.fillStyle = dirt;
  ctx.fillRect(0, 420, 512, 92);

  return {
    map: finalizeTexture(c, true, aniso, 1, 1),
    rough: finalizeTexture(rc, false, aniso, 1, 1),
  };
}

function buildCompoundGround(aniso: number): { map: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const [c, ctx] = makeCanvas(512, 512);
  const [rc, rctx] = makeCanvas(512, 512);
  const rand = seededRand(202);

  ctx.fillStyle = '#5a5b57';
  ctx.fillRect(0, 0, 512, 512);
  rctx.fillStyle = '#dcdcdc';
  rctx.fillRect(0, 0, 512, 512);

  // Subtle sandy dust drift patches
  for (let i = 0; i < 45; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 35 + rand() * 90;
    const g = ctx.createRadialGradient(x, y, 4, x, y, r);
    g.addColorStop(0, rand() > 0.35 ? 'rgba(138,118,90,0.28)' : 'rgba(62,64,62,0.24)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Asphalt grit
  for (let i = 0; i < 9000; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const shade = 55 + Math.floor(rand() * 95);
    ctx.fillStyle = `rgba(${shade + 4},${shade + 2},${shade - 3},0.35)`;
    ctx.fillRect(x, y, 2, 2);

    const rv = 175 + Math.floor(rand() * 75);
    rctx.fillStyle = `rgba(${rv},${rv},${rv},0.25)`;
    rctx.fillRect(x, y, 3, 3);
  }

  // Expansion grid lines
  ctx.strokeStyle = 'rgba(40,40,38,0.45)';
  ctx.lineWidth = 2;
  for (let g = 0; g <= 512; g += 128) {
    ctx.beginPath();
    ctx.moveTo(g, 0);
    ctx.lineTo(g, 512);
    ctx.moveTo(0, g);
    ctx.lineTo(512, g);
    ctx.stroke();
  }

  return {
    map: finalizeTexture(c, true, aniso, 16, 16),
    rough: finalizeTexture(rc, false, aniso, 16, 16),
  };
}

function buildDesert(aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  const rand = seededRand(303);
  ctx.fillStyle = '#b9966e';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 120; i++) {
    const y = rand() * 512;
    const h = 4 + rand() * 22;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(155,118,82,0.22)' : 'rgba(205,176,136,0.22)';
    ctx.fillRect(0, y, 512, h);
  }
  for (let i = 0; i < 6500; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const s = 1 + rand() * 2.5;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(125,92,62,0.26)' : 'rgba(220,192,150,0.24)';
    ctx.fillRect(x, y, s, s);
  }
  return finalizeTexture(c, true, aniso, 20, 20);
}

function buildContainerTexture(baseColor: string, stripeColor: string, code: string, aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 256);
  const rand = seededRand(baseColor.charCodeAt(1) * 13);

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 512, 256);

  // Corrugation ribs
  for (let x = 0; x < 512; x += 24) {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.fillRect(x, 18, 6, 220);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(x + 12, 18, 5, 220);
  }

  // Top & bottom frame beams
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(0, 0, 512, 18);
  ctx.fillRect(0, 238, 512, 18);

  // Accent stripe
  ctx.fillStyle = stripeColor;
  ctx.fillRect(14, 180, 120, 10);

  // Industrial stencil code
  ctx.fillStyle = 'rgba(240,238,230,0.82)';
  ctx.font = '700 28px monospace';
  ctx.fillText(code, 24, 62);
  ctx.font = '600 12px monospace';
  ctx.fillText('SETOR DE PROVAS  •  CLASSE IV', 24, 82);

  // Scratches & rust grime
  for (let i = 0; i < 90; i++) {
    const x = rand() * 512;
    const y = rand() * 256;
    const w = 2 + rand() * 18;
    ctx.fillStyle = rand() > 0.6 ? 'rgba(90,52,28,0.24)' : 'rgba(220,220,220,0.12)';
    ctx.fillRect(x, y, w, 1 + rand() * 3);
  }
  const bottomDirt = ctx.createLinearGradient(0, 200, 0, 256);
  bottomDirt.addColorStop(0, 'rgba(72,56,40,0)');
  bottomDirt.addColorStop(1, 'rgba(72,56,40,0.42)');
  ctx.fillStyle = bottomDirt;
  ctx.fillRect(0, 200, 512, 56);

  return finalizeTexture(c, true, aniso, 1, 1);
}

function buildContainerBump(aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 256);
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 512, 256);
  for (let x = 0; x < 512; x += 24) {
    const grad = ctx.createLinearGradient(x, 0, x + 24, 0);
    grad.addColorStop(0, '#404040');
    grad.addColorStop(0.25, '#d8d8d8');
    grad.addColorStop(0.7, '#d8d8d8');
    grad.addColorStop(1, '#404040');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 16, 24, 224);
  }
  return finalizeTexture(c, false, aniso, 1, 1);
}

function buildBrushedMetal(aniso: number): { map: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const [c, ctx] = makeCanvas(256, 256);
  const [rc, rctx] = makeCanvas(256, 256);
  const rand = seededRand(505);

  ctx.fillStyle = '#8e9399';
  ctx.fillRect(0, 0, 256, 256);
  rctx.fillStyle = '#707070';
  rctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y++) {
    const v = 128 + Math.floor((rand() - 0.5) * 42);
    ctx.fillStyle = `rgba(${v},${v + 2},${v + 5},0.35)`;
    ctx.fillRect(0, y, 256, 1);
    const rv = 70 + Math.floor(rand() * 85);
    rctx.fillStyle = `rgba(${rv},${rv},${rv},0.45)`;
    rctx.fillRect(0, y, 256, 1);
  }
  return {
    map: finalizeTexture(c, true, aniso, 1, 1),
    rough: finalizeTexture(rc, false, aniso, 1, 1),
  };
}

function buildCrate(aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#5c5548';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#332f28';
  ctx.lineWidth = 18;
  ctx.strokeRect(9, 9, 238, 238);

  // Diagonal bracing
  ctx.strokeStyle = '#403b32';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(20, 20);
  ctx.lineTo(236, 236);
  ctx.stroke();

  ctx.fillStyle = 'rgba(217,154,48,0.85)';
  ctx.fillRect(36, 114, 72, 16);
  ctx.fillStyle = '#1b1a18';
  ctx.font = '700 10px monospace';
  ctx.fillText('MUNIÇÃO-07', 40, 126);

  return finalizeTexture(c, true, aniso, 1, 1);
}

function buildHazard(aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 64);
  ctx.fillStyle = '#d1982c';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#202226';
  for (let x = -64; x < 320; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 64);
    ctx.lineTo(x + 24, 64);
    ctx.lineTo(x + 56, 0);
    ctx.lineTo(x + 32, 0);
    ctx.closePath();
    ctx.fill();
  }
  return finalizeTexture(c, true, aniso, 2, 1);
}

function buildContactShadow(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  g.addColorStop(0, 'rgba(0,0,0,0.68)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildSparkSprite(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(64, 64);
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,250,220,1)');
  g.addColorStop(0.3, 'rgba(255,175,64,0.85)');
  g.addColorStop(0.7, 'rgba(255,95,20,0.28)');
  g.addColorStop(1, 'rgba(255,60,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTextureBundle(renderer: THREE.WebGLRenderer): TextureBundle {
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const concrete = buildConcrete(aniso);
  const ground = buildCompoundGround(aniso);
  const metal = buildBrushedMetal(aniso);
  const desertMap = buildDesert(aniso);
  const containerRedMap = buildContainerTexture('#8c3d2d', '#d99a30', 'IRN-42', aniso);
  const containerBlueMap = buildContainerTexture('#354b5e', '#d8d2c5', 'SEC-09', aniso);
  const containerOliveMap = buildContainerTexture('#4e5844', '#c97a2c', 'LOG-17', aniso);
  const containerBump = buildContainerBump(aniso);
  const crateMap = buildCrate(aniso);
  const hazardMap = buildHazard(aniso);
  const contactShadowMap = buildContactShadow();
  const sparkMap = buildSparkSprite();

  const all = [
    concrete.map,
    concrete.rough,
    ground.map,
    ground.rough,
    desertMap,
    containerRedMap,
    containerBlueMap,
    containerOliveMap,
    containerBump,
    metal.map,
    metal.rough,
    crateMap,
    hazardMap,
    contactShadowMap,
    sparkMap,
  ];

  return {
    concreteMap: concrete.map,
    concreteRoughness: concrete.rough,
    groundMap: ground.map,
    groundRoughness: ground.rough,
    desertMap,
    containerRedMap,
    containerBlueMap,
    containerOliveMap,
    containerBump,
    metalBrushedMap: metal.map,
    metalRoughness: metal.rough,
    crateMap,
    hazardMap,
    contactShadowMap,
    sparkMap,
    dispose: () => {
      for (const tex of all) tex.dispose();
    },
  };
}
