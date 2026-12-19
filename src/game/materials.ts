import * as THREE from 'three';
import type { TextureBundle } from './textures';

export interface MaterialLibrary {
  concrete: THREE.MeshStandardMaterial;
  concreteDark: THREE.MeshStandardMaterial;
  ground: THREE.MeshStandardMaterial;
  desert: THREE.MeshStandardMaterial;
  rock: THREE.MeshStandardMaterial;
  containerRed: THREE.MeshStandardMaterial;
  containerBlue: THREE.MeshStandardMaterial;
  containerOlive: THREE.MeshStandardMaterial;
  steelDark: THREE.MeshStandardMaterial;
  steelMid: THREE.MeshStandardMaterial;
  gunmetal: THREE.MeshPhysicalMaterial;
  weaponPolymer: THREE.MeshStandardMaterial;
  weaponAccent: THREE.MeshStandardMaterial;
  crate: THREE.MeshStandardMaterial;
  hazard: THREE.MeshStandardMaterial;
  sandbag: THREE.MeshStandardMaterial;
  opticGlass: THREE.MeshPhysicalMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  dispose: () => void;
}

export function createMaterialLibrary(tex: TextureBundle): MaterialLibrary {
  const concrete = new THREE.MeshStandardMaterial({
    map: tex.concreteMap,
    roughnessMap: tex.concreteRoughness,
    roughness: 0.9,
    metalness: 0.04,
  });

  const concreteDark = new THREE.MeshStandardMaterial({
    map: tex.concreteMap,
    roughnessMap: tex.concreteRoughness,
    color: 0x73706a,
    roughness: 0.88,
    metalness: 0.06,
  });

  const ground = new THREE.MeshStandardMaterial({
    map: tex.groundMap,
    roughnessMap: tex.groundRoughness,
    roughness: 0.92,
    metalness: 0.04,
  });

  const desert = new THREE.MeshStandardMaterial({
    map: tex.desertMap,
    roughness: 0.96,
    metalness: 0.0,
  });

  const rock = new THREE.MeshStandardMaterial({
    color: 0x9b7958,
    roughness: 0.94,
    metalness: 0.02,
    flatShading: true,
  });

  const containerRed = new THREE.MeshStandardMaterial({
    map: tex.containerRedMap,
    bumpMap: tex.containerBump,
    bumpScale: 0.06,
    roughness: 0.56,
    metalness: 0.48,
  });

  const containerBlue = new THREE.MeshStandardMaterial({
    map: tex.containerBlueMap,
    bumpMap: tex.containerBump,
    bumpScale: 0.06,
    roughness: 0.54,
    metalness: 0.5,
  });

  const containerOlive = new THREE.MeshStandardMaterial({
    map: tex.containerOliveMap,
    bumpMap: tex.containerBump,
    bumpScale: 0.06,
    roughness: 0.62,
    metalness: 0.42,
  });

  const steelDark = new THREE.MeshStandardMaterial({
    map: tex.metalBrushedMap,
    roughnessMap: tex.metalRoughness,
    color: 0x3b4047,
    roughness: 0.36,
    metalness: 0.86,
  });

  const steelMid = new THREE.MeshStandardMaterial({
    map: tex.metalBrushedMap,
    roughnessMap: tex.metalRoughness,
    color: 0x7b828b,
    roughness: 0.3,
    metalness: 0.9,
  });

  const gunmetal = new THREE.MeshPhysicalMaterial({
    map: tex.metalBrushedMap,
    roughnessMap: tex.metalRoughness,
    color: 0x2c3036,
    roughness: 0.28,
    metalness: 0.92,
    clearcoat: 0.25,
    clearcoatRoughness: 0.35,
  });

  const weaponPolymer = new THREE.MeshStandardMaterial({
    color: 0x1e2024,
    roughness: 0.78,
    metalness: 0.08,
  });

  const weaponAccent = new THREE.MeshStandardMaterial({
    color: 0xc27a2c,
    roughness: 0.42,
    metalness: 0.55,
  });

  const crate = new THREE.MeshStandardMaterial({
    map: tex.crateMap,
    roughness: 0.82,
    metalness: 0.14,
  });

  const hazard = new THREE.MeshStandardMaterial({
    map: tex.hazardMap,
    roughness: 0.64,
    metalness: 0.22,
  });

  const sandbag = new THREE.MeshStandardMaterial({
    color: 0x9b896a,
    roughness: 0.96,
    metalness: 0.0,
  });

  const opticGlass = new THREE.MeshPhysicalMaterial({
    color: 0x7bc8e8,
    metalness: 0.1,
    roughness: 0.06,
    transparent: true,
    opacity: 0.34,
    clearcoat: 1.0,
    depthWrite: false,
  });

  const contactShadow = new THREE.MeshBasicMaterial({
    map: tex.contactShadowMap,
    transparent: true,
    depthWrite: false,
    opacity: 0.65,
  });

  const all: THREE.Material[] = [
    concrete,
    concreteDark,
    ground,
    desert,
    rock,
    containerRed,
    containerBlue,
    containerOlive,
    steelDark,
    steelMid,
    gunmetal,
    weaponPolymer,
    weaponAccent,
    crate,
    hazard,
    sandbag,
    opticGlass,
    contactShadow,
  ];

  return {
    concrete,
    concreteDark,
    ground,
    desert,
    rock,
    containerRed,
    containerBlue,
    containerOlive,
    steelDark,
    steelMid,
    gunmetal,
    weaponPolymer,
    weaponAccent,
    crate,
    hazard,
    sandbag,
    opticGlass,
    contactShadow,
    dispose: () => {
      for (const m of all) m.dispose();
    },
  };
}
