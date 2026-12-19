import * as THREE from 'three';
import type { MaterialLibrary } from './materials';
import type { RobotArchetype, RobotArchetypeSpec } from './types';

export const ROBOT_ARCHETYPES: Record<RobotArchetype, RobotArchetypeSpec> = {
  flanker: {
    id: 'flanker',
    label: 'Batedor-X',
    maxHp: 78,
    maxShield: 25,
    moveSpeed: 5.4,
    sprintSpeed: 7.4,
    fireRate: 7.2,
    burstSize: 5,
    burstPause: 0.72,
    damage: 6.5,
    accuracy: 0.068,
    engagementRange: 30,
    scale: 0.94,
    primaryColor: 0xd0d3d6,
    accentColor: 0xd96b27,
    visorColor: 0xff8a24,
  },
  trooper: {
    id: 'trooper',
    label: 'Unidade MK-IV',
    maxHp: 112,
    maxShield: 40,
    moveSpeed: 4.1,
    sprintSpeed: 5.8,
    fireRate: 4.8,
    burstSize: 4,
    burstPause: 0.95,
    damage: 8.5,
    accuracy: 0.056,
    engagementRange: 42,
    scale: 1.0,
    primaryColor: 0x5c6670,
    accentColor: 0xc9922c,
    visorColor: 0xff3b2f,
  },
  heavy: {
    id: 'heavy',
    label: 'Titã Supressor',
    maxHp: 215,
    maxShield: 70,
    moveSpeed: 2.95,
    sprintSpeed: 3.9,
    fireRate: 6.0,
    burstSize: 8,
    burstPause: 1.15,
    damage: 9.0,
    accuracy: 0.088,
    engagementRange: 46,
    scale: 1.18,
    primaryColor: 0x3b443b,
    accentColor: 0xb8522e,
    visorColor: 0xff2820,
  },
};

export interface RobotVisualRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  muzzlePoint: THREE.Object3D;
  muzzleFlash: THREE.Mesh;
  visorMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshBasicMaterial;
  armorMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  healthBarFill: THREE.Mesh;
  healthBarGroup: THREE.Group;
  stateRing: THREE.Mesh;
  stateRingMat: THREE.MeshBasicMaterial;
  hitboxes: THREE.Mesh[];
  dispose: () => void;
}

export function createRobotVisualRig(
  robotId: number,
  archetype: RobotArchetype,
  mats: MaterialLibrary
): RobotVisualRig {
  const spec = ROBOT_ARCHETYPES[archetype];
  const root = new THREE.Group();
  root.scale.setScalar(spec.scale);

  // Soft contact shadow directly grounded at y = 0.02
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), mats.contactShadow);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  root.add(shadow);

  // Subtle tactical ring (only shown when AI debug overlay is active)
  const stateRingMat = new THREE.MeshBasicMaterial({
    color: 0xffaa22,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const stateRing = new THREE.Mesh(new THREE.RingGeometry(0.56, 0.68, 28), stateRingMat);
  stateRing.rotation.x = -Math.PI / 2;
  stateRing.position.y = 0.035;
  stateRing.visible = false;
  root.add(stateRing);

  // Articulated chassis pivot
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const armorMat = new THREE.MeshStandardMaterial({
    color: spec.primaryColor,
    roughness: 0.42,
    metalness: 0.52,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: spec.accentColor,
    roughness: 0.36,
    metalness: 0.48,
  });
  const jointMat = mats.steelDark;
  const visorMat = new THREE.MeshBasicMaterial({ color: spec.visorColor });
  const coreMat = new THREE.MeshBasicMaterial({ color: spec.visorColor });

  const hitboxes: THREE.Mesh[] = [];
  const tagHitbox = (mesh: THREE.Mesh, isHeadshot: boolean) => {
    mesh.userData.robotId = robotId;
    mesh.userData.isHeadshot = isHeadshot;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    hitboxes.push(mesh);
  };

  // --- LEGS (pivot at hip y = 0.92, feet reach y = 0) ---
  const buildLeg = (side: number): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.21, 0.92, 0);

    // Hip joint
    const hip = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 8), jointMat);
    leg.add(hip);

    // Thigh armor
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.42, 0.22), armorMat);
    thigh.position.set(0, -0.23, 0);
    tagHitbox(thigh, false);
    leg.add(thigh);

    // Knee servo
    const knee = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.21, 10), jointMat);
    knee.rotation.z = Math.PI / 2;
    knee.position.set(0, -0.46, 0.02);
    leg.add(knee);

    // Shin plate + mechanical ankle
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.39, 0.19), armorMat);
    shin.position.set(0, -0.66, -0.02);
    tagHitbox(shin, false);
    leg.add(shin);

    const shinTrim = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.12, 0.05), accentMat);
    shinTrim.position.set(0, -0.6, 0.09);
    leg.add(shinTrim);

    // Heavy robotic foot seated flush at y = -0.92
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.09, 0.34), jointMat);
    foot.position.set(0, -0.875, 0.06);
    foot.castShadow = true;
    leg.add(foot);

    return leg;
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);
  bodyPivot.add(leftLeg, rightLeg);

  // Pelvis / Waist core
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.18, 0.28), jointMat);
  pelvis.position.y = 0.96;
  tagHitbox(pelvis, false);
  bodyPivot.add(pelvis);

  // --- TORSO (pivot at waist y = 1.06) ---
  const torso = new THREE.Group();
  torso.position.y = 1.06;
  bodyPivot.add(torso);

  const abdomen = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.16, 0.2, 8), jointMat);
  abdomen.position.y = 0.1;
  tagHitbox(abdomen, false);
  torso.add(abdomen);

  // Armored chest plate
  const chestW = archetype === 'heavy' ? 0.68 : archetype === 'flanker' ? 0.52 : 0.58;
  const chestD = archetype === 'heavy' ? 0.4 : 0.34;
  const chest = new THREE.Mesh(new THREE.BoxGeometry(chestW, 0.46, chestD), armorMat);
  chest.position.set(0, 0.38, 0);
  tagHitbox(chest, false);
  torso.add(chest);

  // Sloped breastplate accent & glowing energy core
  const breast = new THREE.Mesh(new THREE.BoxGeometry(chestW * 0.72, 0.22, 0.08), accentMat);
  breast.position.set(0, 0.42, chestD * 0.5 + 0.02);
  torso.add(breast);

  const core = new THREE.Mesh(new THREE.CircleGeometry(0.065, 12), coreMat);
  core.position.set(0, 0.42, chestD * 0.5 + 0.065);
  torso.add(core);

  // Dorsal power pack / vents
  const pack = new THREE.Mesh(new THREE.BoxGeometry(chestW * 0.68, 0.38, 0.2), jointMat);
  pack.position.set(0, 0.4, -chestD * 0.5 - 0.09);
  tagHitbox(pack, false);
  torso.add(pack);

  if (archetype === 'flanker') {
    // Twin Recon comms antennae
    const ant1 = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.014, 0.38, 6), jointMat);
    ant1.position.set(-0.22, 0.72, -0.18);
    ant1.rotation.x = -0.16;
    const ant2 = ant1.clone();
    ant2.position.x = 0.22;
    torso.add(ant1, ant2);
  } else if (archetype === 'heavy') {
    // Reinforced collar armor
    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.16, 0.36), accentMat);
    collar.position.set(0, 0.63, -0.02);
    torso.add(collar);
  }

  // --- HEAD (pivot at neck y = 0.64 above torso) ---
  const head = new THREE.Group();
  head.position.set(0, 0.64, 0.01);
  torso.add(head);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.1, 8), jointMat);
  neck.position.y = 0.02;
  head.add(neck);

  const headMesh = new THREE.Mesh(
    new THREE.BoxGeometry(archetype === 'heavy' ? 0.32 : 0.27, 0.26, 0.29),
    armorMat
  );
  headMesh.position.y = 0.16;
  tagHitbox(headMesh, true);
  head.add(headMesh);

  // Crown ridge
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.06, 0.31), accentMat);
  ridge.position.set(0, 0.29, -0.01);
  head.add(ridge);

  // Optical visor slit + lens recess
  const visorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.095, 0.06), jointMat);
  visorFrame.position.set(0, 0.165, 0.135);
  head.add(visorFrame);

  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(archetype === 'flanker' ? 0.2 : 0.19, 0.048, 0.025),
    visorMat
  );
  visor.position.set(0, 0.165, 0.16);
  head.add(visor);

  // --- ARMS & WEAPON ---
  const shoulderX = chestW * 0.5 + 0.1;

  const leftArm = new THREE.Group();
  leftArm.position.set(-shoulderX, 0.52, 0.02);
  const lPauldron = new THREE.Mesh(
    new THREE.BoxGeometry(archetype === 'heavy' ? 0.26 : 0.2, 0.2, 0.26),
    accentMat
  );
  lPauldron.position.y = 0.02;
  tagHitbox(lPauldron, false);
  const lUpper = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.32, 0.15), armorMat);
  lUpper.position.set(0, -0.18, 0);
  tagHitbox(lUpper, false);
  const lFore = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.3, 0.14), jointMat);
  lFore.position.set(0.06, -0.34, 0.18);
  lFore.rotation.x = -1.15;
  leftArm.add(lPauldron, lUpper, lFore);
  torso.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(shoulderX, 0.52, 0.02);
  const rPauldron = new THREE.Mesh(
    new THREE.BoxGeometry(archetype === 'heavy' ? 0.26 : 0.2, 0.2, 0.26),
    accentMat
  );
  rPauldron.position.y = 0.02;
  tagHitbox(rPauldron, false);
  const rUpper = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.32, 0.15), armorMat);
  rUpper.position.set(0, -0.18, 0);
  tagHitbox(rUpper, false);
  const rFore = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.3, 0.14), jointMat);
  rFore.position.set(-0.04, -0.3, 0.19);
  rFore.rotation.x = -1.25;
  rightArm.add(rPauldron, rUpper, rFore);

  // Robot weapon mounted forward in right hand (+Z is forward for robot rig)
  const gunLen = archetype === 'heavy' ? 0.92 : archetype === 'flanker' ? 0.56 : 0.72;
  const gunBody = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.13, gunLen * 0.62), mats.gunmetal);
  gunBody.position.set(-0.06, -0.25, 0.34);
  gunBody.castShadow = true;
  const gunBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, gunLen * 0.55, 8), mats.steelMid);
  gunBarrel.rotation.x = Math.PI / 2;
  gunBarrel.position.set(-0.06, -0.23, 0.34 + gunLen * 0.42);
  const gunMag =
    archetype === 'heavy'
      ? new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 10), jointMat)
      : new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.18, 0.075), jointMat);
  gunMag.position.set(-0.06, -0.34, 0.4);
  if (archetype === 'heavy') gunMag.rotation.z = Math.PI / 2;
  rightArm.add(gunBody, gunBarrel, gunMag);

  const muzzlePoint = new THREE.Object3D();
  muzzlePoint.position.set(-0.06, -0.23, 0.38 + gunLen * 0.72);
  rightArm.add(muzzlePoint);

  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffb855,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const muzzleFlash = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.32, 6), flashMat);
  muzzleFlash.rotation.x = Math.PI / 2;
  muzzleFlash.position.copy(muzzlePoint.position);
  muzzleFlash.position.z += 0.12;
  muzzleFlash.visible = false;
  rightArm.add(muzzleFlash);

  torso.add(rightArm);

  // Floating subtle world-space health bar (billboarded toward camera)
  const healthBarGroup = new THREE.Group();
  healthBarGroup.position.set(0, 2.28, 0);
  const hbBg = new THREE.Mesh(
    new THREE.PlaneGeometry(0.76, 0.08),
    new THREE.MeshBasicMaterial({ color: 0x111316, transparent: true, opacity: 0.78, side: THREE.DoubleSide })
  );
  const healthBarFill = new THREE.Mesh(
    new THREE.PlaneGeometry(0.7, 0.045),
    new THREE.MeshBasicMaterial({ color: spec.visorColor, side: THREE.DoubleSide })
  );
  healthBarFill.position.z = 0.004;
  healthBarGroup.add(hbBg, healthBarFill);
  healthBarGroup.visible = false;
  root.add(healthBarGroup);

  return {
    root,
    bodyPivot,
    torso,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    muzzlePoint,
    muzzleFlash,
    visorMat,
    coreMat,
    armorMat,
    accentMat,
    healthBarFill,
    healthBarGroup,
    stateRing,
    stateRingMat,
    hitboxes,
    dispose: () => {
      armorMat.dispose();
      accentMat.dispose();
      visorMat.dispose();
      coreMat.dispose();
      flashMat.dispose();
      stateRingMat.dispose();
    },
  };
}
