import * as THREE from 'three';
import type { MaterialLibrary } from './materials';
import type { WeaponId, WeaponSpec } from './types';

export const WEAPON_SPECS: Record<WeaponId, WeaponSpec> = {
  rifle: {
    id: 'rifle',
    slot: 1,
    name: 'AR-77 Vanguard',
    category: 'Fuzil Tático',
    damage: 28,
    headshotMult: 2.35,
    pellets: 1,
    fireRate: 9.2,
    reloadTime: 1.65,
    magSize: 30,
    reserveMax: 150,
    spreadHip: 0.019,
    spreadAds: 0.0038,
    recoilPitch: 0.013,
    recoilYaw: 0.005,
    range: 140,
    automatic: true,
    adsFov: 50,
    adsOffset: { x: -0.22, y: 0.068, z: 0.1 },
    tracerColor: 0xffd27a,
  },
  shotgun: {
    id: 'shotgun',
    slot: 2,
    name: 'M-12 Breacher',
    category: 'Escopeta',
    damage: 16,
    headshotMult: 1.8,
    pellets: 8,
    fireRate: 1.35,
    reloadTime: 2.1,
    magSize: 8,
    reserveMax: 40,
    spreadHip: 0.068,
    spreadAds: 0.04,
    recoilPitch: 0.044,
    recoilYaw: 0.014,
    range: 42,
    automatic: false,
    adsFov: 58,
    adsOffset: { x: -0.22, y: 0.056, z: 0.06 },
    tracerColor: 0xffa855,
  },
  smg: {
    id: 'smg',
    slot: 3,
    name: 'VX-9 Raptor',
    category: 'Submetralhadora',
    damage: 18,
    headshotMult: 2.0,
    pellets: 1,
    fireRate: 14.5,
    reloadTime: 1.25,
    magSize: 40,
    reserveMax: 200,
    spreadHip: 0.025,
    spreadAds: 0.0085,
    recoilPitch: 0.0095,
    recoilYaw: 0.0072,
    range: 85,
    automatic: true,
    adsFov: 54,
    adsOffset: { x: -0.215, y: 0.064, z: 0.11 },
    tracerColor: 0xffe4a0,
  },
  sniper: {
    id: 'sniper',
    slot: 4,
    name: 'SR-40 Lance',
    category: 'Rifle de Precisão',
    damage: 105,
    headshotMult: 2.6,
    pellets: 1,
    fireRate: 0.92,
    reloadTime: 2.35,
    magSize: 6,
    reserveMax: 30,
    spreadHip: 0.045,
    spreadAds: 0.0005,
    recoilPitch: 0.055,
    recoilYaw: 0.006,
    range: 200,
    automatic: false,
    adsFov: 28,
    adsOffset: { x: -0.22, y: 0.061, z: 0.14 },
    tracerColor: 0x9be7ff,
  },
};

export const WEAPON_ORDER: WeaponId[] = ['rifle', 'shotgun', 'smg', 'sniper'];

export interface WeaponRig {
  group: THREE.Group;
  muzzlePoint: THREE.Object3D;
  magazine: THREE.Object3D;
  pumpSlide?: THREE.Object3D;
  muzzleFlash: THREE.Mesh;
  basePos: THREE.Vector3;
}

function addPart(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = false;
  m.receiveShadow = false;
  parent.add(m);
  return m;
}

function createMuzzleFlash(color: number): THREE.Mesh {
  const mat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.22, 6), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.visible = false;
  return mesh;
}

function buildRifle(mats: MaterialLibrary): WeaponRig {
  const group = new THREE.Group();
  const basePos = new THREE.Vector3(0.22, -0.21, -0.44);
  group.position.copy(basePos);

  const gun = mats.gunmetal;
  const poly = mats.weaponPolymer;
  const steel = mats.steelMid;
  const accent = mats.weaponAccent;
  const reticleMat = new THREE.MeshBasicMaterial({ color: 0xff4532 });

  // Upper & lower receiver
  addPart(group, new THREE.BoxGeometry(0.068, 0.082, 0.34), gun, 0, 0, 0);
  addPart(group, new THREE.BoxGeometry(0.062, 0.048, 0.26), poly, 0, -0.052, 0.02);
  // Top picatinny rail
  addPart(group, new THREE.BoxGeometry(0.036, 0.014, 0.42), steel, 0, 0.048, -0.04);
  // Handguard shroud
  addPart(group, new THREE.BoxGeometry(0.058, 0.062, 0.28), gun, 0, 0.005, -0.29);
  addPart(group, new THREE.BoxGeometry(0.062, 0.012, 0.2), accent, 0, 0.01, -0.26);
  // Vented barrel & muzzle brake
  addPart(group, new THREE.CylinderGeometry(0.012, 0.012, 0.34, 10), steel, 0, 0.014, -0.47, Math.PI / 2);
  addPart(group, new THREE.CylinderGeometry(0.019, 0.017, 0.08, 8), gun, 0, 0.014, -0.62, Math.PI / 2);
  // Stock
  addPart(group, new THREE.BoxGeometry(0.046, 0.052, 0.22), poly, 0, -0.012, 0.26);
  addPart(group, new THREE.BoxGeometry(0.052, 0.11, 0.032), poly, 0, -0.032, 0.36);
  // Pistol grip & angled foregrip
  addPart(group, new THREE.BoxGeometry(0.038, 0.115, 0.048), poly, 0, -0.105, 0.11, 0.26);
  addPart(group, new THREE.BoxGeometry(0.032, 0.062, 0.04), poly, 0, -0.048, -0.28, -0.42);
  // Holographic sight housing + glass + dot
  addPart(group, new THREE.BoxGeometry(0.052, 0.022, 0.088), gun, 0, 0.066, 0.02);
  addPart(group, new THREE.BoxGeometry(0.052, 0.042, 0.012), gun, 0, 0.095, 0.02);
  addPart(group, new THREE.BoxGeometry(0.008, 0.048, 0.055), gun, -0.022, 0.095, 0.02);
  addPart(group, new THREE.BoxGeometry(0.008, 0.048, 0.055), gun, 0.022, 0.095, 0.02);
  addPart(group, new THREE.PlaneGeometry(0.038, 0.036), mats.opticGlass, 0, 0.095, 0.015);
  addPart(group, new THREE.CircleGeometry(0.0032, 8), reticleMat, 0, 0.095, 0.014);
  // Charging handle & ejection port detail
  addPart(group, new THREE.BoxGeometry(0.012, 0.022, 0.075), steel, 0.036, 0.014, -0.04);

  // Curved magazine
  const magazine = new THREE.Group();
  magazine.position.set(0, -0.11, -0.065);
  addPart(magazine, new THREE.BoxGeometry(0.038, 0.145, 0.064), gun, 0, 0, 0, 0.14);
  addPart(magazine, new THREE.BoxGeometry(0.042, 0.02, 0.068), accent, 0, -0.07, 0.01, 0.14);
  group.add(magazine);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.014, -0.68);
  group.add(muzzlePoint);

  const muzzleFlash = createMuzzleFlash(0xffd27a);
  muzzleFlash.position.copy(muzzlePoint.position);
  muzzleFlash.position.z -= 0.08;
  group.add(muzzleFlash);

  return { group, muzzlePoint, magazine, muzzleFlash, basePos };
}

function buildShotgun(mats: MaterialLibrary): WeaponRig {
  const group = new THREE.Group();
  const basePos = new THREE.Vector3(0.22, -0.22, -0.42);
  group.position.copy(basePos);

  const gun = mats.gunmetal;
  const poly = mats.weaponPolymer;
  const steel = mats.steelMid;
  const shellMat = new THREE.MeshStandardMaterial({ color: 0x9f2f24, roughness: 0.55, metalness: 0.15 });

  // Chunky receiver
  addPart(group, new THREE.BoxGeometry(0.078, 0.092, 0.28), gun, 0, 0, 0.02);
  // Heavy barrel + lower mag tube
  addPart(group, new THREE.CylinderGeometry(0.021, 0.022, 0.56, 12), steel, 0, 0.026, -0.34, Math.PI / 2);
  addPart(group, new THREE.CylinderGeometry(0.018, 0.018, 0.48, 12), gun, 0, -0.024, -0.3, Math.PI / 2);
  // Heat shield strip
  addPart(group, new THREE.BoxGeometry(0.048, 0.016, 0.36), gun, 0, 0.048, -0.26);
  // Front bead sight
  addPart(group, new THREE.BoxGeometry(0.01, 0.024, 0.016), mats.weaponAccent, 0, 0.056, -0.58);
  // Ghost ring rear sight
  addPart(group, new THREE.BoxGeometry(0.048, 0.022, 0.022), gun, 0, 0.058, 0.08);
  // Stock & grip
  addPart(group, new THREE.BoxGeometry(0.054, 0.068, 0.26), poly, 0, -0.026, 0.28, -0.08);
  addPart(group, new THREE.BoxGeometry(0.044, 0.115, 0.056), poly, 0, -0.095, 0.12, 0.3);
  // Side saddle shells
  for (let i = 0; i < 4; i++) {
    addPart(group, new THREE.CylinderGeometry(0.009, 0.009, 0.058, 8), shellMat, -0.044, -0.005, -0.04 + i * 0.026, Math.PI / 2);
  }
  // Pump slide
  const pumpSlide = new THREE.Group();
  pumpSlide.position.set(0, -0.024, -0.29);
  addPart(pumpSlide, new THREE.BoxGeometry(0.072, 0.064, 0.18), poly, 0, 0, 0);
  addPart(pumpSlide, new THREE.BoxGeometry(0.076, 0.012, 0.14), gun, 0, -0.022, 0);
  group.add(pumpSlide);

  const magazine = new THREE.Object3D();
  group.add(magazine);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.026, -0.64);
  group.add(muzzlePoint);

  const muzzleFlash = createMuzzleFlash(0xffaa4d);
  muzzleFlash.scale.set(1.5, 1.4, 1.5);
  muzzleFlash.position.copy(muzzlePoint.position);
  muzzleFlash.position.z -= 0.08;
  group.add(muzzleFlash);

  return { group, muzzlePoint, magazine, pumpSlide, muzzleFlash, basePos };
}

function buildSMG(mats: MaterialLibrary): WeaponRig {
  const group = new THREE.Group();
  const basePos = new THREE.Vector3(0.215, -0.205, -0.4);
  group.position.copy(basePos);

  const gun = mats.gunmetal;
  const poly = mats.weaponPolymer;
  const steel = mats.steelMid;
  const accent = mats.weaponAccent;
  const dotMat = new THREE.MeshBasicMaterial({ color: 0x38e5c4 });

  // Compact tall chassis
  addPart(group, new THREE.BoxGeometry(0.062, 0.086, 0.31), poly, 0, 0, -0.02);
  addPart(group, new THREE.BoxGeometry(0.066, 0.044, 0.25), gun, 0, 0.032, -0.03);
  addPart(group, new THREE.BoxGeometry(0.032, 0.012, 0.28), steel, 0, 0.06, -0.04);
  // Short suppressed barrel
  addPart(group, new THREE.CylinderGeometry(0.02, 0.02, 0.2, 10), gun, 0, 0.024, -0.27, Math.PI / 2);
  addPart(group, new THREE.CylinderGeometry(0.021, 0.021, 0.022, 10), accent, 0, 0.024, -0.19, Math.PI / 2);
  // Compact reflex optic
  addPart(group, new THREE.BoxGeometry(0.042, 0.016, 0.056), gun, 0, 0.072, 0.01);
  addPart(group, new THREE.BoxGeometry(0.042, 0.036, 0.009), gun, 0, 0.095, -0.01);
  addPart(group, new THREE.PlaneGeometry(0.034, 0.028), mats.opticGlass, 0, 0.095, -0.008);
  addPart(group, new THREE.CircleGeometry(0.003, 8), dotMat, 0, 0.095, -0.009);
  // Folding skeleton stock
  addPart(group, new THREE.BoxGeometry(0.018, 0.016, 0.19), steel, 0, 0.018, 0.21);
  addPart(group, new THREE.BoxGeometry(0.018, 0.016, 0.19), steel, 0, -0.03, 0.21);
  addPart(group, new THREE.BoxGeometry(0.038, 0.095, 0.024), poly, 0, -0.01, 0.3);
  // Vertical grip
  addPart(group, new THREE.BoxGeometry(0.034, 0.095, 0.042), poly, 0, -0.088, 0.1, 0.22);
  addPart(group, new THREE.BoxGeometry(0.028, 0.08, 0.032), poly, 0, -0.075, -0.12);

  // Extended SMG magazine
  const magazine = new THREE.Group();
  magazine.position.set(0, -0.125, -0.045);
  addPart(magazine, new THREE.BoxGeometry(0.032, 0.16, 0.046), gun, 0, 0, 0, 0.18);
  group.add(magazine);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.024, -0.39);
  group.add(muzzlePoint);

  const muzzleFlash = createMuzzleFlash(0xffe099);
  muzzleFlash.scale.set(0.75, 0.75, 0.75);
  muzzleFlash.position.copy(muzzlePoint.position);
  muzzleFlash.position.z -= 0.05;
  group.add(muzzleFlash);

  return { group, muzzlePoint, magazine, muzzleFlash, basePos };
}

function buildSniper(mats: MaterialLibrary): WeaponRig {
  const group = new THREE.Group();
  const basePos = new THREE.Vector3(0.22, -0.215, -0.45);
  group.position.copy(basePos);

  const gun = mats.gunmetal;
  const poly = mats.weaponPolymer;
  const steel = mats.steelMid;
  const railGlow = new THREE.MeshBasicMaterial({ color: 0x55d8ff });

  // Long precision chassis
  addPart(group, new THREE.BoxGeometry(0.068, 0.078, 0.44), gun, 0, 0, -0.02);
  addPart(group, new THREE.BoxGeometry(0.052, 0.044, 0.3), poly, 0, -0.04, 0.25);
  addPart(group, new THREE.BoxGeometry(0.054, 0.095, 0.032), poly, 0, -0.045, 0.4);
  // Long fluted barrel + magnetic rail strips
  addPart(group, new THREE.CylinderGeometry(0.015, 0.018, 0.68, 12), steel, 0, 0.016, -0.52, Math.PI / 2);
  addPart(group, new THREE.BoxGeometry(0.01, 0.01, 0.48), railGlow, -0.021, 0.018, -0.46);
  addPart(group, new THREE.BoxGeometry(0.01, 0.01, 0.48), railGlow, 0.021, 0.018, -0.46);
  addPart(group, new THREE.BoxGeometry(0.048, 0.048, 0.12), gun, 0, 0.016, -0.84);
  // High-power scope
  addPart(group, new THREE.BoxGeometry(0.022, 0.032, 0.04), steel, 0, 0.058, -0.05);
  addPart(group, new THREE.BoxGeometry(0.022, 0.032, 0.04), steel, 0, 0.058, 0.09);
  addPart(group, new THREE.CylinderGeometry(0.025, 0.025, 0.31, 14), gun, 0, 0.092, 0.01, Math.PI / 2);
  addPart(group, new THREE.CylinderGeometry(0.034, 0.027, 0.085, 14), gun, 0, 0.092, -0.15, Math.PI / 2);
  addPart(group, new THREE.CylinderGeometry(0.029, 0.029, 0.01, 14), mats.opticGlass, 0, 0.092, -0.19, Math.PI / 2);
  // Pistol grip & folded bipod
  addPart(group, new THREE.BoxGeometry(0.038, 0.11, 0.048), poly, 0, -0.092, 0.12, 0.24);
  addPart(group, new THREE.CylinderGeometry(0.007, 0.007, 0.24, 6), steel, -0.038, -0.03, -0.45, Math.PI / 2);
  addPart(group, new THREE.CylinderGeometry(0.007, 0.007, 0.24, 6), steel, 0.038, -0.03, -0.45, Math.PI / 2);

  const magazine = new THREE.Group();
  magazine.position.set(0, -0.082, -0.07);
  addPart(magazine, new THREE.BoxGeometry(0.04, 0.095, 0.082), gun, 0, 0, 0);
  group.add(magazine);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(0, 0.016, -0.92);
  group.add(muzzlePoint);

  const muzzleFlash = createMuzzleFlash(0x9ceaff);
  muzzleFlash.scale.set(1.25, 1.8, 1.25);
  muzzleFlash.position.copy(muzzlePoint.position);
  muzzleFlash.position.z -= 0.1;
  group.add(muzzleFlash);

  return { group, muzzlePoint, magazine, muzzleFlash, basePos };
}

export function createWeaponRig(id: WeaponId, mats: MaterialLibrary): WeaponRig {
  switch (id) {
    case 'rifle':
      return buildRifle(mats);
    case 'shotgun':
      return buildShotgun(mats);
    case 'smg':
      return buildSMG(mats);
    case 'sniper':
      return buildSniper(mats);
  }
}
