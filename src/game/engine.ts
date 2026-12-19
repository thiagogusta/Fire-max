import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AI_STATE_COLORS, TacticalSquadAI, type RobotEntity } from './aiCoordinator';
import { buildArena, type ArenaData } from './arena';
import { TacticalAudio } from './audio';
import { createMaterialLibrary, type MaterialLibrary } from './materials';
import { createRobotVisualRig, ROBOT_ARCHETYPES } from './robotMesh';
import { createTextureBundle, type TextureBundle } from './textures';
import type {
  Difficulty,
  GamePhase,
  HudSnapshot,
  KillFeedItem,
  MinimapObstacle,
  RadioCallout,
  RobotArchetype,
  SavedStats,
  WeaponId,
} from './types';
import { createWeaponRig, WEAPON_ORDER, WEAPON_SPECS, type WeaponRig } from './weapons';

const STORAGE_KEY = 'ironfall_stats_v1';

interface Tracer {
  line: THREE.Line;
  life: number;
  maxLife: number;
}

interface Particle {
  sprite: THREE.Sprite;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  gravity: number;
  scaleStart: number;
}

interface ShellCasing {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  life: number;
}

// Module-scope reusable math helpers (zero GC in render loop)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _centerNdc = new THREE.Vector2(0, 0);

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function detectTouchDevice(): boolean {
  try {
    return (
      window.matchMedia('(pointer: coarse)').matches ||
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0
    );
  } catch {
    return false;
  }
}

function loadSavedStats(): SavedStats {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SavedStats>;
      return {
        bestScore: Number(parsed.bestScore) || 0,
        bestWave: Number(parsed.bestWave) || 1,
        touchSensitivity: typeof parsed.touchSensitivity === 'number' ? parsed.touchSensitivity : 1.0,
        autoFire: typeof parsed.autoFire === 'boolean' ? parsed.autoFire : true,
        gyroEnabled: typeof parsed.gyroEnabled === 'boolean' ? parsed.gyroEnabled : false,
      };
    }
  } catch {
    // ignore storage errors
  }
  return { bestScore: 0, bestWave: 1, touchSensitivity: 1.0, autoFire: true, gyroEnabled: false };
}

function persistStats(stats: SavedStats): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage errors
  }
}

export class IronfallEngine {
  private container: HTMLElement;
  private onHudUpdate: (snap: HudSnapshot) => void;
  private onReadyObstacles: (obs: MinimapObstacle[], halfSize: number) => void;

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: TextureBundle;
  private materials: MaterialLibrary;
  private arena: ArenaData;
  private audio = new TacticalAudio();
  private ai = new TacticalSquadAI();

  private weaponGroup = new THREE.Group();
  private weaponRigs: Record<WeaponId, WeaponRig>;
  private activeWeapon: WeaponId = 'rifle';
  private weaponAmmo: Record<WeaponId, number> = { rifle: 30, shotgun: 8, smg: 40, sniper: 6 };
  private weaponReserve: Record<WeaponId, number> = { rifle: 120, shotgun: 32, smg: 160, sniper: 24 };
  private muzzleLight = new THREE.PointLight(0xffcb74, 0, 12);

  private robots: RobotEntity[] = [];
  private nextRobotId = 1;
  private tracers: Tracer[] = [];
  private particles: Particle[] = [];
  private shells: ShellCasing[] = [];
  private shellGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.036, 6);
  private shellMat = new THREE.MeshStandardMaterial({ color: 0xd9a84e, metalness: 0.9, roughness: 0.25 });

  // AI Tactical Debug Visualizer
  private aiDebug = false;
  private aiDebugGroup = new THREE.Group();
  private aiDebugLines: THREE.LineSegments;

  // Game & Player State
  private phase: GamePhase = 'title';
  private difficulty: Difficulty = 'normal';
  private pointerLocked = false;
  private savedStats: SavedStats = loadSavedStats();

  private playerPos = new THREE.Vector3(0, 1.72, 31);
  private playerVel = new THREE.Vector3();
  private playerYaw = 0; // 0 looks down -Z
  private playerPitch = 0;
  private onGround = true;
  private hp = 100;
  private maxHp = 100;
  private armor = 60;
  private maxArmor = 60;
  private lastPlayerHitTime = -99;

  private wave = 1;
  private enemiesTotal = 0;
  private waveBannerTimer = 0;
  private waveClearTimer = 0;
  private score = 0;
  private kills = 0;
  private headshots = 0;
  private shotsFired = 0;
  private shotsHit = 0;

  private fireCooldown = 0;
  private reloading = false;
  private reloadTimer = 0;
  private switchDip = 0;
  private weaponRecoilKick = 0;
  private recoilPitchOffset = 0;
  private recoilYawOffset = 0;
  private muzzleFlashTimer = 0;
  private walkBobPhase = 0;
  private footstepTimer = 0;
  private crouchLerp = 0;
  private adsLerp = 0;
  private spreadVisual = 0.02;

  private hitMarker: 'none' | 'hit' | 'headshot' | 'kill' = 'none';
  private hitMarkerTimer = 0;
  private damageFlash = 0;
  private damageIndicatorAngle: number | null = null;
  private damageIndicatorTimer = 0;

  private radioCallouts: RadioCallout[] = [];
  private killFeed: KillFeedItem[] = [];
  private nextKillId = 1;

  // Input
  private keys = new Set<string>();
  private mouseDownLeft = false;
  private mouseDownRight = false;
  private dragLooking = false;
  private lastMouseX = 0;
  private lastMouseY = 0;

  // Android / Touch Input
  private isTouchDevice = detectTouchDevice();
  private touchControlsEnabled = detectTouchDevice();
  private touchMoveX = 0;
  private touchMoveY = 0;
  private touchFire = false;
  private touchAds = false;
  private touchCrouch = false;
  private touchSensitivity = 1.0;
  private autoFire = true;
  private gyroEnabled = false;
  private gyroAvailable = typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;
  private lastGyroBeta: number | null = null;
  private lastGyroGamma: number | null = null;
  private targetUnderCrosshair = false;
  private autoFireCooldown = 0;
  private isFullscreen = false;

  // Loop
  private frameId = 0;
  private disposed = false;
  private lastTime = performance.now();
  private simTime = 0;
  private hudAccum = 0;
  private titleOrbitAngle = 0.45;

  constructor(
    container: HTMLElement,
    onHudUpdate: (snap: HudSnapshot) => void,
    onReadyObstacles: (obs: MinimapObstacle[], halfSize: number) => void
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onReadyObstacles = onReadyObstacles;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.touchSensitivity = this.savedStats.touchSensitivity ?? 1.0;
    this.autoFire = this.savedStats.autoFire ?? true;
    this.gyroEnabled = this.savedStats.gyroEnabled ?? false;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && !this.isTouchDevice,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, this.isTouchDevice ? 1.5 : 2)
    );
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xd2b89a);
    this.scene.fog = new THREE.FogExp2(0xd2b89a, 0.0085);

    this.camera = new THREE.PerspectiveCamera(
      70,
      (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight),
      0.08,
      360
    );
    this.scene.add(this.camera);

    // Studio IBL environment (critical for metallic guns, armor, containers)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Procedural golden-hour sky dome shader
    this.buildSkyDome();

    // Balanced warm/cool outdoor 3-point lighting rig
    const hemi = new THREE.HemisphereLight(0xc2dcf2, 0x7b634a, 0.85);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffe1b8, 2.35);
    sun.position.set(42, 58, 28);
    sun.castShadow = !this.isSoftwareGl;
    const shadowSize = this.isTouchDevice ? 1024 : 2048;
    sun.shadow.mapSize.set(shadowSize, shadowSize);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 165;
    const d = 54;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun);

    const rimLight = new THREE.DirectionalLight(0x9bc0e8, 0.55);
    rimLight.position.set(-40, 26, -34);
    this.scene.add(rimLight);

    // Textures, Materials, Arena
    this.textures = createTextureBundle(this.renderer);
    this.materials = createMaterialLibrary(this.textures);
    this.arena = buildArena(this.materials);
    this.scene.add(this.arena.group);
    this.onReadyObstacles(this.arena.minimapObstacles, this.arena.halfSize);

    // Weapon viewmodels attached to camera
    this.camera.add(this.weaponGroup);
    this.weaponRigs = {
      rifle: createWeaponRig('rifle', this.materials),
      shotgun: createWeaponRig('shotgun', this.materials),
      smg: createWeaponRig('smg', this.materials),
      sniper: createWeaponRig('sniper', this.materials),
    };
    for (const id of WEAPON_ORDER) {
      this.weaponRigs[id].group.visible = id === this.activeWeapon;
      this.weaponGroup.add(this.weaponRigs[id].group);
    }
    this.muzzleLight.position.set(0.22, -0.1, -0.95);
    this.camera.add(this.muzzleLight);
    this.weaponGroup.visible = false;

    // AI Tactical Debug Line Overlay
    const debugGeo = new THREE.BufferGeometry();
    debugGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(256 * 3), 3));
    debugGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(256 * 3), 3));
    this.aiDebugLines = new THREE.LineSegments(
      debugGeo,
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.82 })
    );
    this.aiDebugLines.frustumCulled = false;
    this.aiDebugGroup.add(this.aiDebugLines);
    this.aiDebugGroup.visible = false;
    this.scene.add(this.aiDebugGroup);

    // Spawn patrol demo squad for the live title backdrop!
    this.spawnTitleShowcaseSquad();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.emitHud();
    this.lastTime = performance.now();
    this.tick();
  }

  private buildSkyDome(): void {
    const geo = new THREE.SphereGeometry(280, 24, 16);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x527fae) },
        horizonColor: { value: new THREE.Color(0xdcc3a1) },
        bottomColor: { value: new THREE.Color(0xa68967) },
        sunDir: { value: new THREE.Vector3(42, 58, 28).normalize() },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        varying vec3 vWorldDir;
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 bottomColor;
        uniform vec3 sunDir;
        void main() {
          float h = vWorldDir.y;
          vec3 col = h >= 0.0
            ? mix(horizonColor, topColor, pow(clamp(h, 0.0, 1.0), 0.58))
            : mix(horizonColor, bottomColor, pow(clamp(-h, 0.0, 1.0), 0.7));
          float sunDot = max(dot(normalize(vWorldDir), sunDir), 0.0);
          col += vec3(1.0, 0.9, 0.72) * pow(sunDot, 160.0) * 0.85;
          col += vec3(1.0, 0.78, 0.5) * pow(sunDot, 14.0) * 0.2;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const sky = new THREE.Mesh(geo, mat);
    this.scene.add(sky);
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('wheel', this.handleWheel, { passive: true });
    window.addEventListener('contextmenu', this.handleContextMenu);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    document.addEventListener('fullscreenchange', this.handleFullscreenChange);
    window.addEventListener('orientationchange', this.handleResize);
    window.addEventListener('deviceorientation', this.handleDeviceOrientation);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
  }

  private handleFullscreenChange = (): void => {
    this.isFullscreen = Boolean(document.fullscreenElement);
    this.emitHud();
  };

  private handleDeviceOrientation = (e: DeviceOrientationEvent): void => {
    if (!this.gyroEnabled || this.phase !== 'playing') {
      this.lastGyroBeta = null;
      this.lastGyroGamma = null;
      return;
    }
    if (e.beta === null || e.gamma === null) return;
    if (this.lastGyroBeta === null || this.lastGyroGamma === null) {
      this.lastGyroBeta = e.beta;
      this.lastGyroGamma = e.gamma;
      return;
    }
    let dBeta = e.beta - this.lastGyroBeta;
    let dGamma = e.gamma - this.lastGyroGamma;
    this.lastGyroBeta = e.beta;
    this.lastGyroGamma = e.gamma;

    // Clamp sensor jumps
    if (Math.abs(dBeta) > 15 || Math.abs(dGamma) > 15) return;

    const angle = (screen.orientation?.angle ?? (window as unknown as { orientation?: number }).orientation ?? 0);
    const scale = (this.mouseDownRight || this.touchAds ? 0.011 : 0.017) * this.touchSensitivity;
    let yawDelta = 0;
    let pitchDelta = 0;

    if (angle === 90) {
      yawDelta = dBeta * scale;
      pitchDelta = -dGamma * scale;
    } else if (angle === -90 || angle === 270) {
      yawDelta = -dBeta * scale;
      pitchDelta = dGamma * scale;
    } else {
      yawDelta = -dGamma * scale;
      pitchDelta = -dBeta * scale;
    }

    this.playerYaw += yawDelta;
    this.playerPitch = THREE.MathUtils.clamp(this.playerPitch + pitchDelta, -1.42, 1.42);
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private handleContextMenu = (e: MouseEvent): void => {
    if (this.phase === 'playing') e.preventDefault();
  };

  private handleResize = (): void => {
    window.setTimeout(() => {
      if (this.disposed) return;
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    }, 100);
  };

  private handlePointerLockChange = (): void => {
    const locked = document.pointerLockElement === this.renderer.domElement;
    this.pointerLocked = locked;
    if (!locked && this.phase === 'playing' && !this.dragLooking) {
      // Allow user to pause with Esc, or click canvas again to re-lock seamlessly
    }
    this.emitHud();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
    this.keys.add(e.code);

    if (e.code === 'KeyT' && !e.repeat) {
      this.toggleAiDebug();
      return;
    }

    if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) {
      if (this.phase === 'playing') this.pauseGame();
      else if (this.phase === 'paused') this.resumeGame();
      return;
    }

    if (this.phase !== 'playing') return;

    if (e.code === 'Digit1') this.switchWeapon('rifle');
    else if (e.code === 'Digit2') this.switchWeapon('shotgun');
    else if (e.code === 'Digit3') this.switchWeapon('smg');
    else if (e.code === 'Digit4') this.switchWeapon('sniper');
    else if (e.code === 'KeyR' && !e.repeat) this.startReload();
    else if (e.code === 'Space' && this.onGround) {
      this.playerVel.y = 7.4;
      this.onGround = false;
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    if (this.pointerLocked) {
      const sens = this.mouseDownRight ? 0.0014 : 0.0022;
      this.playerYaw -= e.movementX * sens;
      this.playerPitch = THREE.MathUtils.clamp(this.playerPitch - e.movementY * sens, -1.42, 1.42);
    } else if (this.dragLooking) {
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.playerYaw -= dx * 0.0036;
      this.playerPitch = THREE.MathUtils.clamp(this.playerPitch - dy * 0.0036, -1.42, 1.42);
    }
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (this.phase !== 'playing') return;
    // Ignore UI button clicks
    if (e.target !== this.renderer.domElement) return;
    this.audio.unlock();

    if (this.touchControlsEnabled) return;
    if (!this.pointerLocked) {
      try {
        this.renderer.domElement.requestPointerLock?.();
      } catch {
        // Fallback drag look below
      }
      this.dragLooking = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    }

    if (e.button === 0) {
      this.mouseDownLeft = true;
      this.tryShoot();
    } else if (e.button === 2) {
      this.mouseDownRight = true;
    }
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) this.mouseDownLeft = false;
    if (e.button === 2) this.mouseDownRight = false;
    this.dragLooking = false;
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.phase !== 'playing') return;
    const idx = WEAPON_ORDER.indexOf(this.activeWeapon);
    const next = (idx + (e.deltaY > 0 ? 1 : -1) + WEAPON_ORDER.length) % WEAPON_ORDER.length;
    this.switchWeapon(WEAPON_ORDER[next]);
  };

  public setDifficulty(diff: Difficulty): void {
    this.difficulty = diff;
    this.emitHud();
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.isMuted());
    this.emitHud();
  }

  public toggleAiDebug(): void {
    this.aiDebug = !this.aiDebug;
    this.aiDebugGroup.visible = this.aiDebug;
    for (const r of this.robots) {
      r.rig.stateRing.visible = this.aiDebug && r.alive;
    }
    this.emitHud();
  }

  public toggleTouchControls(): void {
    this.touchControlsEnabled = !this.touchControlsEnabled;
    if (!this.touchControlsEnabled) {
      this.touchMoveX = 0;
      this.touchMoveY = 0;
      this.touchFire = false;
      this.touchAds = false;
      this.touchCrouch = false;
    }
    this.emitHud();
  }

  public setTouchSensitivity(sens: number): void {
    this.touchSensitivity = THREE.MathUtils.clamp(sens, 0.4, 2.2);
    this.savedStats = { ...this.savedStats, touchSensitivity: this.touchSensitivity };
    persistStats(this.savedStats);
    this.emitHud();
  }

  public setAutoFire(enabled: boolean): void {
    this.autoFire = enabled;
    this.savedStats = { ...this.savedStats, autoFire: enabled };
    persistStats(this.savedStats);
    this.emitHud();
  }

  public async toggleGyro(): Promise<void> {
    const next = !this.gyroEnabled;
    if (next) {
      const devOrient = DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<'granted' | 'denied'>;
      };
      if (typeof devOrient.requestPermission === 'function') {
        try {
          const perm = await devOrient.requestPermission();
          if (perm !== 'granted') return;
        } catch {
          return;
        }
      }
    }
    this.gyroEnabled = next;
    this.lastGyroBeta = null;
    this.lastGyroGamma = null;
    this.savedStats = { ...this.savedStats, gyroEnabled: next };
    persistStats(this.savedStats);
    this.emitHud();
  }

  public async toggleFullscreen(): Promise<void> {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
        try {
          const ori = screen.orientation as unknown as { lock?: (mode: string) => Promise<void> };
          await ori.lock?.('landscape');
        } catch {
          // orientation lock not supported on all browsers
        }
      } else {
        await document.exitFullscreen?.();
      }
    } catch {
      // ignore fullscreen errors inside restricted iframes
    }
  }

  public setTouchMove(x: number, y: number): void {
    this.touchMoveX = THREE.MathUtils.clamp(x, -1, 1);
    this.touchMoveY = THREE.MathUtils.clamp(y, -1, 1);
  }

  public addTouchLook(dx: number, dy: number): void {
    if (this.phase !== 'playing' && this.phase !== 'wave_clear') return;
    const isAds = this.mouseDownRight || this.touchAds;
    const assist = this.targetUnderCrosshair ? 0.56 : 1.0;
    const sens = (isAds ? 0.0024 : 0.0044) * this.touchSensitivity * assist;
    this.playerYaw -= dx * sens;
    this.playerPitch = THREE.MathUtils.clamp(this.playerPitch - dy * sens, -1.42, 1.42);
  }

  public setTouchFire(active: boolean): void {
    if (active) {
      this.audio.unlock();
      if (!this.touchFire) {
        this.touchFire = true;
        this.tryShoot();
      }
    } else {
      this.touchFire = false;
    }
  }

  public setTouchAds(active: boolean): void {
    this.touchAds = active;
    this.emitHud();
  }

  public toggleTouchAds(): void {
    this.touchAds = !this.touchAds;
    this.emitHud();
  }

  public toggleTouchCrouch(): void {
    this.touchCrouch = !this.touchCrouch;
    this.emitHud();
  }

  public triggerJump(): void {
    if ((this.phase === 'playing' || this.phase === 'wave_clear') && this.onGround) {
      this.touchCrouch = false;
      this.playerVel.y = 7.4;
      this.onGround = false;
    }
  }

  public triggerReload(): void {
    if (this.phase === 'playing' || this.phase === 'wave_clear') {
      this.startReload();
    }
  }

  private vibrate(ms: number | number[]): void {
    if (!this.isTouchDevice) return;
    try {
      navigator.vibrate?.(ms);
    } catch {
      // ignore
    }
  }

  public startGame(): void {
    this.audio.unlock();
    this.clearRobots();
    this.clearVfx();
    this.ai.reset();
    this.radioCallouts = [];
    this.killFeed = [];

    this.phase = 'playing';
    this.wave = 1;
    this.score = 0;
    this.kills = 0;
    this.headshots = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.hp = this.maxHp;
    this.armor = this.maxArmor;
    this.playerPos.copy(this.arena.playerSpawn);
    this.playerVel.set(0, 0, 0);
    this.playerYaw = 0;
    this.playerPitch = 0;
    this.reloading = false;
    this.reloadTimer = 0;
    this.weaponAmmo = { rifle: 30, shotgun: 8, smg: 40, sniper: 6 };
    this.weaponReserve = { rifle: 120, shotgun: 32, smg: 160, sniper: 24 };
    this.switchWeapon('rifle', true);
    this.weaponGroup.visible = true;

    for (const c of this.arena.supplyCrates) {
      c.active = true;
      c.respawnTimer = 0;
      c.mesh.visible = true;
    }

    this.spawnWave(1);
    if (!this.touchControlsEnabled) {
      try {
        this.renderer.domElement.requestPointerLock?.();
      } catch {
        // fallback works smoothly
      }
    } else if (!document.fullscreenElement) {
      this.toggleFullscreen().catch(() => {});
    }
    this.emitHud();
  }

  public pauseGame(): void {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.mouseDownLeft = false;
    this.mouseDownRight = false;
    this.touchFire = false;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.dragLooking = false;
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    this.emitHud();
  }

  public resumeGame(): void {
    if (this.phase !== 'paused') return;
    this.phase = 'playing';
    this.audio.unlock();
    if (!this.touchControlsEnabled) {
      try {
        this.renderer.domElement.requestPointerLock?.();
      } catch {
        // fallback works smoothly
      }
    }
    this.emitHud();
  }

  public switchWeapon(id: WeaponId, instant = false): void {
    if (!instant && id === this.activeWeapon) return;
    this.activeWeapon = id;
    this.reloading = false;
    this.reloadTimer = 0;
    this.fireCooldown = instant ? 0 : 0.24;
    this.switchDip = instant ? 0 : 1.0;
    for (const wid of WEAPON_ORDER) {
      this.weaponRigs[wid].group.visible = wid === id;
    }
    if (!instant) this.audio.playSwitchWeapon();
    this.emitHud();
  }

  private clearRobots(): void {
    for (const r of this.robots) {
      this.ai.releaseCover(r);
      this.scene.remove(r.rig.root);
      r.rig.dispose();
    }
    this.robots = [];
  }

  private clearVfx(): void {
    for (const t of this.tracers) {
      this.scene.remove(t.line);
      t.line.geometry.dispose();
      (t.line.material as THREE.Material).dispose();
    }
    this.tracers = [];
    for (const p of this.particles) {
      this.scene.remove(p.sprite);
      (p.sprite.material as THREE.Material).dispose();
    }
    this.particles = [];
    for (const s of this.shells) {
      this.scene.remove(s.mesh);
    }
    this.shells = [];
  }

  private spawnTitleShowcaseSquad(): void {
    this.clearRobots();
    const list: RobotArchetype[] = ['trooper', 'flanker', 'heavy', 'trooper', 'flanker'];
    list.forEach((arch, idx) => {
      const wp = this.arena.waypoints[(idx * 4 + 2) % this.arena.waypoints.length];
      this.spawnRobot(arch, wp.x, wp.z, idx * 4 + 2);
    });
  }

  private spawnWave(waveNum: number): void {
    this.clearRobots();
    this.ai.reset();
    const count = Math.min(9, 3 + waveNum);
    const hpMult = 1 + (waveNum - 1) * 0.12 + (this.difficulty === 'elite' ? 0.2 : this.difficulty === 'veterano' ? 0.1 : 0);

    const pool: RobotArchetype[] = [];
    for (let i = 0; i < count; i++) {
      if (i % 4 === 2 && waveNum >= 2) pool.push('heavy');
      else if (i % 3 === 1) pool.push('flanker');
      else pool.push('trooper');
    }

    pool.forEach((arch, idx) => {
      const sp = this.arena.robotSpawns[idx % this.arena.robotSpawns.length];
      const jitterX = (Math.random() - 0.5) * 2.2;
      const jitterZ = (Math.random() - 0.5) * 2.2;
      const r = this.spawnRobot(arch, sp.x + jitterX, sp.z + jitterZ, idx * 3);
      r.maxHp = Math.round(r.maxHp * hpMult);
      r.hp = r.maxHp;
    });

    this.enemiesTotal = count;
    this.waveBannerTimer = 2.8;
    if (this.robots.length > 0) {
      this.audio.playRadioChirp();
      this.radioCallouts.unshift({
        id: Date.now(),
        speaker: this.robots[0].callsign,
        role: 'leader',
        message: `Onda ${waveNum} iniciada — patrulhando setores`,
        timestamp: this.simTime,
      });
      this.radioCallouts = this.radioCallouts.slice(0, 4);
    }
  }

  private spawnRobot(archetype: RobotArchetype, x: number, z: number, wpIndex: number): RobotEntity {
    const id = this.nextRobotId++;
    const spec = ROBOT_ARCHETYPES[archetype];
    const rig = createRobotVisualRig(id, archetype, this.materials);
    rig.root.position.set(x, 0, z);
    rig.stateRing.visible = this.aiDebug;
    this.scene.add(rig.root);

    const entity: RobotEntity = {
      id,
      callsign: this.ai.nextCallsign(),
      archetype,
      rig,
      x,
      y: 0,
      z,
      vx: 0,
      vz: 0,
      yaw: 0,
      targetYaw: 0,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      shield: spec.maxShield,
      maxShield: spec.maxShield,
      shieldRegenDelay: 0,
      alive: true,
      deathTimer: 0,
      deathVelY: 0,
      deathRotDir: Math.random() > 0.5 ? 1 : -1,
      state: 'patrol',
      role: 'assault',
      stateTimer: 0,
      coverNode: null,
      peeking: false,
      peekSide: 1,
      peekTimer: 0,
      path: [],
      pathRepathTimer: 0,
      patrolWpIndex: wpIndex % this.arena.waypoints.length,
      hasLOS: false,
      alerted: false,
      lastSeenTime: -99,
      lastHitTime: -99,
      suppression: 0,
      burstRemaining: 0,
      fireCooldown: 0.6 + Math.random() * 0.5,
      burstPauseTimer: 0,
      muzzleFlashTimer: 0,
      hitFlashTimer: 0,
      walkPhase: Math.random() * Math.PI * 2,
      crouchAmount: 0,
      flankSide: id % 2 === 0 ? 1 : -1,
      ammoInMag: spec.burstSize * 4,
      reloadTimer: 0,
    };
    this.robots.push(entity);
    return entity;
  }

  private startReload(): void {
    const spec = WEAPON_SPECS[this.activeWeapon];
    if (this.reloading) return;
    if (this.weaponAmmo[this.activeWeapon] >= spec.magSize) return;
    if (this.weaponReserve[this.activeWeapon] <= 0) {
      this.audio.playEmptyClick();
      return;
    }
    this.reloading = true;
    this.reloadTimer = spec.reloadTime;
    this.audio.playReloadStart();
    this.emitHud();
  }

  private tryShoot(): void {
    if (this.phase !== 'playing' || this.reloading || this.fireCooldown > 0) return;
    const spec = WEAPON_SPECS[this.activeWeapon];
    if (this.weaponAmmo[this.activeWeapon] <= 0) {
      this.startReload();
      return;
    }

    this.weaponAmmo[this.activeWeapon]--;
    this.fireCooldown = 1 / spec.fireRate;
    this.weaponRecoilKick = 1.0;
    this.muzzleFlashTimer = 0.055;
    this.muzzleLight.intensity = spec.id === 'shotgun' ? 3.8 : 2.6;
    this.shotsFired += spec.pellets;

    // Recoil kick on camera
    const adsFactor = 1 - this.adsLerp * 0.55;
    this.recoilPitchOffset += spec.recoilPitch * adsFactor;
    this.recoilYawOffset += (Math.random() - 0.5) * spec.recoilYaw * adsFactor * 2;
    this.playerPitch = THREE.MathUtils.clamp(this.playerPitch + spec.recoilPitch * adsFactor * 0.45, -1.42, 1.42);
    this.playerYaw += (Math.random() - 0.5) * spec.recoilYaw * adsFactor;

    this.audio.playWeaponShot(spec.id);
    this.spawnShellCasing();

    // Notify squad AI that player fired!
    this.ai.notifyPlayerFired(this.playerPos, this.simTime, this.robots, this.aiCallbacks);

    const rig = this.weaponRigs[this.activeWeapon];
    rig.muzzlePoint.getWorldPosition(_vecA); // tracer start

    const targets: THREE.Object3D[] = [...this.arena.obstacleMeshes];
    for (const r of this.robots) {
      if (r.alive) targets.push(...r.rig.hitboxes);
    }

    let anyHit = false;
    let anyHeadshot = false;
    let anyKill = false;
    const spread = THREE.MathUtils.lerp(spec.spreadHip, spec.spreadAds, this.adsLerp);

    for (let p = 0; p < spec.pellets; p++) {
      _centerNdc.set((Math.random() - 0.5) * spread * 1.9, (Math.random() - 0.5) * spread * 1.9);
      _raycaster.setFromCamera(_centerNdc, this.camera);
      _raycaster.far = spec.range;

      // Suppress nearby robots even if shot misses slightly!
      const rayOrigin = _raycaster.ray.origin;
      const rayDir = _raycaster.ray.direction;
      for (const r of this.robots) {
        if (!r.alive) continue;
        _vecC.set(r.x - rayOrigin.x, r.y + 1.25 - rayOrigin.y, r.z - rayOrigin.z);
        const proj = _vecC.dot(rayDir);
        if (proj > 2 && proj < spec.range) {
          const perpSq = _vecC.lengthSq() - proj * proj;
          if (perpSq < 4.5 && perpSq > 0.4) {
            this.ai.notifyNearMiss(r, this.playerPos, this.simTime, this.aiCallbacks);
          }
        }
      }

      const hits = _raycaster.intersectObjects(targets, false);
      let endPoint: THREE.Vector3;

      if (hits.length > 0) {
        const hit = hits[0];
        endPoint = hit.point;
        const robotId = hit.object.userData.robotId as number | undefined;
        if (robotId !== undefined) {
          const robot = this.robots.find((rb) => rb.id === robotId && rb.alive);
          if (robot) {
            anyHit = true;
            this.shotsHit++;
            const isHead = Boolean(hit.object.userData.isHeadshot);
            if (isHead) anyHeadshot = true;
            const dmg = spec.damage * (isHead ? spec.headshotMult : 1);
            const killed = this.damageRobot(robot, dmg, isHead, spec.name);
            if (killed) anyKill = true;
            this.spawnImpactParticles(hit.point, isHead ? 0xffae2e : 0xffd27a, isHead ? 9 : 6, true);
          }
        } else {
          this.spawnImpactParticles(hit.point, 0xd8c8ae, 4, false);
        }
      } else {
        endPoint = _vecB.copy(rayOrigin).addScaledVector(rayDir, Math.min(80, spec.range));
      }

      this.spawnTracer(_vecA, endPoint, spec.tracerColor, spec.id === 'sniper' ? 0.14 : 0.065);
    }

    if (anyHit) {
      this.hitMarker = anyKill ? 'kill' : anyHeadshot ? 'headshot' : 'hit';
      this.hitMarkerTimer = anyKill ? 0.24 : 0.14;
      this.audio.playHitMarker(anyHeadshot, anyKill);
      this.vibrate(anyKill ? [18, 22, 24] : anyHeadshot ? 16 : 8);
    }

    if (this.weaponAmmo[this.activeWeapon] <= 0 && this.weaponReserve[this.activeWeapon] > 0) {
      this.startReload();
    }
    this.emitHud();
  }

  private damageRobot(robot: RobotEntity, dmg: number, isHead: boolean, weaponName: string): boolean {
    if (!robot.alive) return false;
    let remaining = dmg;
    if (robot.shield > 0) {
      const absorb = Math.min(robot.shield, remaining);
      robot.shield -= absorb;
      remaining -= absorb;
    }
    robot.hp -= remaining;
    this.ai.notifyRobotHit(robot, this.playerPos, this.simTime, this.robots, this.aiCallbacks);

    if (robot.hp <= 0) {
      robot.hp = 0;
      robot.alive = false;
      this.ai.releaseCover(robot);
      this.kills++;
      if (isHead) this.headshots++;
      const bonus = (robot.archetype === 'heavy' ? 250 : robot.archetype === 'flanker' ? 150 : 120) + (isHead ? 75 : 0);
      this.score += bonus;
      this.audio.playRobotDeath(Math.hypot(robot.x - this.playerPos.x, robot.z - this.playerPos.z));

      this.spawnImpactParticles(new THREE.Vector3(robot.x, 1.35, robot.z), 0xff7a22, 16, true);
      this.killFeed.unshift({
        id: this.nextKillId++,
        target: `${robot.callsign} (${ROBOT_ARCHETYPES[robot.archetype].label})`,
        weapon: weaponName,
        headshot: isHead,
        timestamp: this.simTime,
      });
      this.killFeed = this.killFeed.slice(0, 4);

      // Update saved high scores
      if (this.score > this.savedStats.bestScore || this.wave > this.savedStats.bestWave) {
        this.savedStats = {
          bestScore: Math.max(this.savedStats.bestScore, this.score),
          bestWave: Math.max(this.savedStats.bestWave, this.wave),
        };
        persistStats(this.savedStats);
      }

      // Check wave clear
      const aliveLeft = this.robots.filter((r) => r.alive).length;
      if (aliveLeft === 0) {
        this.phase = 'wave_clear';
        this.waveClearTimer = 3.2;
        this.score += 300 * this.wave;
        this.armor = Math.min(this.maxArmor, this.armor + 30);
        this.hp = Math.min(this.maxHp, this.hp + 35);
      }
      return true;
    }
    return false;
  }

  private aiCallbacks = {
    onRadioCallout: (callout: RadioCallout) => {
      this.radioCallouts.unshift(callout);
      this.radioCallouts = this.radioCallouts.slice(0, 4);
      if (this.phase === 'playing') this.audio.playRadioChirp();
    },
    onRobotShoot: (robot: RobotEntity, origin: THREE.Vector3, target: THREE.Vector3, _isSuppressing: boolean) => {
      if (this.phase !== 'playing') return;
      const dist = Math.hypot(origin.x - this.playerPos.x, origin.z - this.playerPos.z);
      this.audio.playEnemyShot(dist);

      _dir.subVectors(target, origin).normalize();
      const maxD = Math.min(68, origin.distanceTo(target) + 6);
      const hitWall = !this.arena.hasLineOfSight(origin.x, origin.y, origin.z, target.x, target.y, target.z);
      const endPt = _vecB.copy(target);

      this.spawnTracer(origin, endPt, 0xff8c42, 0.085);

      if (!hitWall) {
        // Check proximity to player cylinder for authentic dodging feel
        const px = this.playerPos.x;
        const py = this.playerPos.y - 0.55;
        const pz = this.playerPos.z;
        const t = Math.max(0, Math.min(maxD, (px - origin.x) * _dir.x + (py - origin.y) * _dir.y + (pz - origin.z) * _dir.z));
        const cx = origin.x + _dir.x * t;
        const cy = origin.y + _dir.y * t;
        const cz = origin.z + _dir.z * t;
        const dPlayer = Math.hypot(cx - px, cz - pz);
        if (dPlayer < 0.72 && Math.abs(cy - py) < 0.95) {
          const spec = ROBOT_ARCHETYPES[robot.archetype];
          const dmgMult = this.difficulty === 'elite' ? 1.25 : this.difficulty === 'veterano' ? 1.05 : 0.8;
          this.damagePlayer(spec.damage * dmgMult, origin.x, origin.z);
        }
      } else {
        this.spawnImpactParticles(endPt, 0xcabaa2, 3, false);
      }
    },
  };

  private damagePlayer(dmg: number, srcX: number, srcZ: number): void {
    if (this.phase !== 'playing') return;
    this.lastPlayerHitTime = this.simTime;
    const armorHit = this.armor > 0;
    let rem = dmg;
    if (this.armor > 0) {
      const absorb = Math.min(this.armor, rem * 0.72);
      this.armor -= absorb;
      rem -= absorb;
    }
    this.hp = Math.max(0, this.hp - rem);
    this.damageFlash = Math.min(1, this.damageFlash + 0.45);
    this.audio.playPlayerHit(armorHit);
    this.vibrate(25);

    // Directional hit indicator relative to player facing yaw
    const worldAngle = Math.atan2(srcX - this.playerPos.x, srcZ - this.playerPos.z);
    // Player forward at yaw=0 is (0, -1) -> angle Math.PI
    this.damageIndicatorAngle = worldAngle - (this.playerYaw + Math.PI);
    this.damageIndicatorTimer = 0.85;

    if (this.hp <= 0) {
      this.phase = 'gameover';
      this.mouseDownLeft = false;
      this.mouseDownRight = false;
      this.touchFire = false;
      this.touchMoveX = 0;
      this.touchMoveY = 0;
      this.touchAds = false;
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
      if (this.score > this.savedStats.bestScore || this.wave > this.savedStats.bestWave) {
        this.savedStats = {
          ...this.savedStats,
          bestScore: Math.max(this.savedStats.bestScore, this.score),
          bestWave: Math.max(this.savedStats.bestWave, this.wave),
        };
        persistStats(this.savedStats);
      }
      this.emitHud();
    }
  }

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3, color: number, duration: number): void {
    const geo = new THREE.BufferGeometry().setFromPoints([start.clone(), end.clone()]);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.tracers.push({ line, life: duration, maxLife: duration });
  }

  private spawnImpactParticles(pos: THREE.Vector3, color: number, count: number, metallic: boolean): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.textures.sparkMap,
        color,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
        blending: metallic ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.position.copy(pos);
      const scale = metallic ? 0.14 + Math.random() * 0.18 : 0.22 + Math.random() * 0.24;
      sprite.scale.setScalar(scale);
      this.scene.add(sprite);
      const speed = metallic ? 3 + Math.random() * 6 : 1.4 + Math.random() * 2.5;
      this.particles.push({
        sprite,
        vx: (Math.random() - 0.5) * speed * 2,
        vy: Math.random() * speed + 1.2,
        vz: (Math.random() - 0.5) * speed * 2,
        life: metallic ? 0.28 + Math.random() * 0.2 : 0.4 + Math.random() * 0.25,
        maxLife: metallic ? 0.48 : 0.65,
        gravity: metallic ? 12 : 4,
        scaleStart: scale,
      });
    }
  }

  private spawnShellCasing(): void {
    const rig = this.weaponRigs[this.activeWeapon];
    rig.group.getWorldPosition(_vecB);
    const mesh = new THREE.Mesh(this.shellGeo, this.shellMat);
    mesh.position.copy(_vecB);
    const rightX = Math.cos(this.playerYaw);
    const rightZ = -Math.sin(this.playerYaw);
    this.scene.add(mesh);
    this.shells.push({
      mesh,
      vx: rightX * (1.9 + Math.random() * 0.8),
      vy: 1.6 + Math.random() * 0.9,
      vz: rightZ * (1.9 + Math.random() * 0.8),
      rx: Math.random() * 14,
      ry: Math.random() * 14,
      life: 1.2,
    });
    if (this.shells.length > 26) {
      const old = this.shells.shift()!;
      this.scene.remove(old.mesh);
    }
  }

  private updatePlayer(dt: number): void {
    // Keyboard look accessibility fallback (Arrow keys)
    const keyTurn = 2.0 * dt;
    if (this.keys.has('ArrowLeft')) this.playerYaw += keyTurn;
    if (this.keys.has('ArrowRight')) this.playerYaw -= keyTurn;
    if (this.keys.has('ArrowUp')) this.playerPitch = Math.min(1.4, this.playerPitch + keyTurn * 0.7);
    if (this.keys.has('ArrowDown')) this.playerPitch = Math.max(-1.4, this.playerPitch - keyTurn * 0.7);

    const crouching = this.keys.has('KeyC') || this.keys.has('ControlLeft') || this.touchCrouch;
    const keyFwd = (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
    const keyRight = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
    const movingFwd = THREE.MathUtils.clamp(keyFwd + this.touchMoveY, -1, 1);
    const movingRight = THREE.MathUtils.clamp(keyRight + this.touchMoveX, -1, 1);
    const adsActive = this.mouseDownRight || this.touchAds;
    const touchAutoSprint = this.touchMoveY > 0.86 && Math.hypot(this.touchMoveX, this.touchMoveY) > 0.88;
    const sprinting = (this.keys.has('ShiftLeft') || touchAutoSprint) && movingFwd > 0.2 && !adsActive && !crouching;

    const fwdX = -Math.sin(this.playerYaw);
    const fwdZ = -Math.cos(this.playerYaw);
    const rightX = Math.cos(this.playerYaw);
    const rightZ = -Math.sin(this.playerYaw);

    let mx = fwdX * movingFwd + rightX * movingRight;
    let mz = fwdZ * movingFwd + rightZ * movingRight;
    const mlen = Math.hypot(mx, mz);
    if (mlen > 1.0) {
      mx /= mlen;
      mz /= mlen;
    }

    const speed = crouching ? 3.8 : sprinting ? 9.4 : adsActive ? 4.8 : 6.7;
    this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, mx * speed, 14, dt);
    this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, mz * speed, 14, dt);

    // Gravity & Jump
    this.playerVel.y -= 19.5 * dt;
    this.playerPos.y += this.playerVel.y * dt;

    this.crouchLerp = THREE.MathUtils.damp(this.crouchLerp, crouching ? 1 : 0, 12, dt);
    const targetEye = THREE.MathUtils.lerp(1.72, 1.15, this.crouchLerp);
    if (this.playerPos.y <= targetEye) {
      this.playerPos.y = targetEye;
      this.playerVel.y = 0;
      this.onGround = true;
    }

    const resolved = this.resolvePlayerCollision(this.playerPos.x + this.playerVel.x * dt, this.playerPos.z + this.playerVel.z * dt);
    this.playerPos.x = resolved.x;
    this.playerPos.z = resolved.z;

    // Armor regen out of fire
    if (this.armor < this.maxArmor && this.simTime - this.lastPlayerHitTime > 4.8) {
      this.armor = Math.min(this.maxArmor, this.armor + dt * 9.5);
    }

    // Check supply crates
    for (const c of this.arena.supplyCrates) {
      if (!c.active) {
        c.respawnTimer -= dt;
        if (c.respawnTimer <= 0) {
          c.active = true;
          c.mesh.visible = true;
        }
        continue;
      }
      c.beacon.rotation.y += dt * 1.8;
      c.beacon.position.y = 1.05 + Math.sin(this.simTime * 3.2 + c.id) * 0.14;
      if (Math.hypot(this.playerPos.x - c.x, this.playerPos.z - c.z) < 1.85) {
        if (c.kind === 'ammo') {
          for (const id of WEAPON_ORDER) {
            this.weaponReserve[id] = WEAPON_SPECS[id].reserveMax;
          }
          c.active = false;
          c.respawnTimer = 18;
          c.mesh.visible = false;
          this.audio.playPickup();
        } else if (this.hp < this.maxHp || this.armor < this.maxArmor) {
          this.hp = Math.min(this.maxHp, this.hp + 45);
          this.armor = Math.min(this.maxArmor, this.armor + 40);
          c.active = false;
          c.respawnTimer = 22;
          c.mesh.visible = false;
          this.audio.playPickup();
        }
      }
    }

    // Footstep sound & walk bob
    const moveMag = Math.hypot(this.playerVel.x, this.playerVel.z);
    if (this.onGround && moveMag > 0.6) {
      this.walkBobPhase += moveMag * dt * 1.65;
      this.footstepTimer -= dt;
      if (this.footstepTimer <= 0) {
        this.audio.playFootstep(sprinting);
        this.footstepTimer = sprinting ? 0.31 : 0.44;
      }
    } else {
      this.walkBobPhase = THREE.MathUtils.damp(this.walkBobPhase, 0, 6, dt);
    }

    // Apply camera transform
    const bobY = Math.sin(this.walkBobPhase * 2) * (sprinting ? 0.045 : 0.022) * Math.min(1, moveMag / 4);
    this.camera.position.set(this.playerPos.x, this.playerPos.y + bobY, this.playerPos.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.playerYaw;
    this.camera.rotation.x = this.playerPitch;

    // Weapon ADS & FOV damping
    const spec = WEAPON_SPECS[this.activeWeapon];
    this.adsLerp = THREE.MathUtils.damp(this.adsLerp, adsActive && !this.reloading && !sprinting ? 1 : 0, 14, dt);
    const targetFov = THREE.MathUtils.lerp(sprinting ? 76 : 70, spec.adsFov, this.adsLerp);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 14, dt);
      this.camera.updateProjectionMatrix();
    }

    // Center crosshair target check (used for Android aim-assist & auto-fire)
    this.targetUnderCrosshair = false;
    if (this.phase === 'playing' && (this.touchControlsEnabled || this.autoFire)) {
      _centerNdc.set(0, 0);
      _raycaster.setFromCamera(_centerNdc, this.camera);
      _raycaster.far = spec.range;
      const aimTargets: THREE.Object3D[] = [...this.arena.obstacleMeshes];
      for (const r of this.robots) {
        if (r.alive) aimTargets.push(...r.rig.hitboxes);
      }
      const aimHits = _raycaster.intersectObjects(aimTargets, false);
      if (aimHits.length > 0 && aimHits[0].object.userData.robotId !== undefined) {
        this.targetUnderCrosshair = true;
      }
    }

    // Weapon timers & automatic fire
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.autoFireCooldown = Math.max(0, this.autoFireCooldown - dt);
    this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);
    this.muzzleLight.intensity = THREE.MathUtils.damp(this.muzzleLight.intensity, 0, 28, dt);
    this.weaponRecoilKick = THREE.MathUtils.damp(this.weaponRecoilKick, 0, 16, dt);
    this.recoilPitchOffset = THREE.MathUtils.damp(this.recoilPitchOffset, 0, 12, dt);
    this.recoilYawOffset = THREE.MathUtils.damp(this.recoilYawOffset, 0, 12, dt);
    this.switchDip = THREE.MathUtils.damp(this.switchDip, 0, 11, dt);

    const holdingFire = this.mouseDownLeft || this.touchFire;
    if (holdingFire && spec.automatic) {
      this.tryShoot();
    } else if (
      this.touchControlsEnabled &&
      this.autoFire &&
      this.targetUnderCrosshair &&
      this.phase === 'playing' &&
      !this.reloading &&
      this.autoFireCooldown <= 0
    ) {
      this.tryShoot();
      this.autoFireCooldown = spec.automatic ? 0.04 : 0.12;
    }

    if (this.reloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        const needed = spec.magSize - this.weaponAmmo[this.activeWeapon];
        const take = Math.min(needed, this.weaponReserve[this.activeWeapon]);
        this.weaponAmmo[this.activeWeapon] += take;
        this.weaponReserve[this.activeWeapon] -= take;
        this.reloading = false;
        this.audio.playReloadFinish();
      }
    }

    // Animate active weapon rig
    const rig = this.weaponRigs[this.activeWeapon];
    const reloadTilt = this.reloading ? Math.sin((1 - this.reloadTimer / spec.reloadTime) * Math.PI) : 0;
    const swayX = Math.cos(this.walkBobPhase) * 0.014 * Math.min(1, moveMag / 5) * (1 - this.adsLerp * 0.72);
    const swayY = Math.abs(Math.sin(this.walkBobPhase)) * -0.014 * Math.min(1, moveMag / 5) * (1 - this.adsLerp * 0.72);

    rig.group.position.set(
      rig.basePos.x + spec.adsOffset.x * this.adsLerp + swayX,
      rig.basePos.y + spec.adsOffset.y * this.adsLerp + swayY - this.switchDip * 0.16 - reloadTilt * 0.06,
      rig.basePos.z + spec.adsOffset.z * this.adsLerp + this.weaponRecoilKick * 0.065
    );
    rig.group.rotation.set(
      this.weaponRecoilKick * 0.085 - reloadTilt * 0.32 - this.switchDip * 0.35,
      sprinting ? 0.24 : 0,
      reloadTilt * 0.42 + (sprinting ? -0.18 : 0)
    );
    rig.magazine.position.y = -0.11 - reloadTilt * 0.14;
    if (rig.pumpSlide) {
      const pumpT = this.fireCooldown > 0.3 && this.fireCooldown < 0.62 ? Math.sin(((this.fireCooldown - 0.3) / 0.32) * Math.PI) : 0;
      rig.pumpSlide.position.z = -0.29 + pumpT * 0.095;
    }
    rig.muzzleFlash.visible = this.muzzleFlashTimer > 0;
    rig.muzzleFlash.rotation.z += dt * 40;

    // Crosshair visual spread
    this.spreadVisual = THREE.MathUtils.lerp(spec.spreadHip, spec.spreadAds, this.adsLerp) + (moveMag / 10) * 0.014 + this.weaponRecoilKick * 0.018;
  }

  private resolvePlayerCollision(x: number, z: number): { x: number; z: number } {
    const r = 0.56;
    const lim = this.arena.halfSize - r - 0.1;
    let rx = THREE.MathUtils.clamp(x, -lim, lim);
    let rz = THREE.MathUtils.clamp(z, -lim, lim);
    for (const o of this.arena.obstacles) {
      const cx = THREE.MathUtils.clamp(rx, o.minX, o.maxX);
      const cz = THREE.MathUtils.clamp(rz, o.minZ, o.maxZ);
      const dx = rx - cx;
      const dz = rz - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq < r * r) {
        if (dSq > 1e-6) {
          const d = Math.sqrt(dSq);
          rx += (dx / d) * (r - d);
          rz += (dz / d) * (r - d);
        }
      }
    }
    return { x: rx, z: rz };
  }

  private updateVfx(dt: number): void {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.scene.remove(t.line);
        t.line.geometry.dispose();
        (t.line.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      } else {
        (t.line.material as THREE.LineBasicMaterial).opacity = (t.life / t.maxLife) * 0.88;
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.sprite);
        (p.sprite.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
      } else {
        p.vy -= p.gravity * dt;
        p.sprite.position.x += p.vx * dt;
        p.sprite.position.y = Math.max(0.05, p.sprite.position.y + p.vy * dt);
        p.sprite.position.z += p.vz * dt;
        const ratio = p.life / p.maxLife;
        (p.sprite.material as THREE.SpriteMaterial).opacity = ratio;
        p.sprite.scale.setScalar(p.scaleStart * (0.4 + ratio * 0.8));
      }
    }

    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        this.shells.splice(i, 1);
      } else {
        s.vy -= 14 * dt;
        s.mesh.position.x += s.vx * dt;
        s.mesh.position.y += s.vy * dt;
        s.mesh.position.z += s.vz * dt;
        if (s.mesh.position.y < 0.03) {
          s.mesh.position.y = 0.03;
          s.vy = -s.vy * 0.35;
          s.vx *= 0.65;
          s.vz *= 0.65;
        }
        s.mesh.rotation.x += s.rx * dt;
        s.mesh.rotation.y += s.ry * dt;
      }
    }

    // Billboard robot world health bars toward camera
    for (const r of this.robots) {
      if (r.alive && r.rig.healthBarGroup.visible) {
        r.rig.healthBarGroup.lookAt(this.camera.position);
      }
    }
  }

  private updateAiDebugOverlay(): void {
    if (!this.aiDebug) return;
    const posArr = (this.aiDebugLines.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
    const colArr = (this.aiDebugLines.geometry.attributes.color as THREE.BufferAttribute).array as Float32Array;
    const color = new THREE.Color();
    let v = 0;

    const pushLine = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, hex: number) => {
      if (v + 2 > 256) return;
      color.setHex(hex);
      posArr[v * 3] = ax;
      posArr[v * 3 + 1] = ay;
      posArr[v * 3 + 2] = az;
      colArr[v * 3] = color.r;
      colArr[v * 3 + 1] = color.g;
      colArr[v * 3 + 2] = color.b;
      v++;
      posArr[v * 3] = bx;
      posArr[v * 3 + 1] = by;
      posArr[v * 3 + 2] = bz;
      colArr[v * 3] = color.r;
      colArr[v * 3 + 1] = color.g;
      colArr[v * 3 + 2] = color.b;
      v++;
    };

    for (const r of this.robots) {
      if (!r.alive) continue;
      const hex = AI_STATE_COLORS[r.state];
      if (r.path.length > 0) {
        let px = r.x;
        let pz = r.z;
        for (const pt of r.path) {
          pushLine(px, 0.25, pz, pt.x, 0.25, pt.y, hex);
          px = pt.x;
          pz = pt.y;
        }
      }
      if (r.coverNode) {
        pushLine(r.x, 0.4, r.z, r.coverNode.x, 0.4, r.coverNode.z, 0x2ec4b6);
      }
      if (r.hasLOS) {
        pushLine(r.x, 1.5, r.z, this.playerPos.x, this.playerPos.y - 0.25, this.playerPos.z, 0xff4433);
      }
    }

    this.aiDebugLines.geometry.setDrawRange(0, v);
    this.aiDebugLines.geometry.attributes.position.needsUpdate = true;
    this.aiDebugLines.geometry.attributes.color.needsUpdate = true;
  }

  private emitHud(): void {
    const spec = WEAPON_SPECS[this.activeWeapon];
    const counts: Record<string, number> = {};
    const aliveRobots = this.robots.filter((r) => r.alive);
    for (const r of aliveRobots) {
      counts[r.state] = (counts[r.state] || 0) + 1;
    }

    this.onHudUpdate({
      phase: this.phase,
      difficulty: this.difficulty,
      pointerLocked: this.pointerLocked,
      hp: Math.round(this.hp),
      maxHp: this.maxHp,
      armor: Math.round(this.armor),
      maxArmor: this.maxArmor,
      weaponId: this.activeWeapon,
      weaponName: spec.name,
      weaponSlot: spec.slot,
      ammo: this.weaponAmmo[this.activeWeapon],
      magSize: spec.magSize,
      reserve: this.weaponReserve[this.activeWeapon],
      reloading: this.reloading,
      reloadProgress: this.reloading ? 1 - Math.max(0, this.reloadTimer / spec.reloadTime) : 0,
      ads: this.adsLerp > 0.55,
      sprinting: this.keys.has('ShiftLeft') && this.keys.has('KeyW'),
      crouching: this.crouchLerp > 0.4,
      spreadVisual: this.spreadVisual,
      hitMarker: this.hitMarker,
      damageIndicatorAngle: this.damageIndicatorAngle,
      damageFlash: this.damageFlash,
      wave: this.wave,
      enemiesAlive: aliveRobots.length,
      enemiesTotal: this.enemiesTotal,
      score: this.score,
      kills: this.kills,
      headshots: this.headshots,
      shotsFired: this.shotsFired,
      shotsHit: this.shotsHit,
      bestScore: this.savedStats.bestScore,
      bestWave: this.savedStats.bestWave,
      waveBannerTimer: this.waveBannerTimer,
      aiDebug: this.aiDebug,
      muted: this.audio.isMuted(),
      aiAlertLevel: this.ai.blackboard.alertLevel,
      aiStateCounts: counts,
      radioCallouts: [...this.radioCallouts],
      killFeed: [...this.killFeed],
      playerX: this.playerPos.x,
      playerZ: this.playerPos.z,
      playerYaw: this.playerYaw,
      minimapRobots: aliveRobots.map((r) => ({
        id: r.id,
        x: r.x,
        z: r.z,
        yaw: r.yaw,
        state: r.state,
        role: r.role,
        archetype: r.archetype,
        hpRatio: r.hp / r.maxHp,
        alerted: r.alerted,
      })),
      minimapSupplies: this.arena.supplyCrates.map((c) => ({
        x: c.x,
        z: c.z,
        kind: c.kind,
        active: c.active,
      })),
      isTouchDevice: this.isTouchDevice,
      touchControlsEnabled: this.touchControlsEnabled,
      touchSensitivity: this.touchSensitivity,
      autoFire: this.autoFire,
      gyroEnabled: this.gyroEnabled,
      gyroAvailable: this.gyroAvailable,
      isFullscreen: this.isFullscreen,
      targetUnderCrosshair: this.targetUnderCrosshair,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.simTime += dt;

    // Feedback timers
    this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);
    if (this.hitMarkerTimer <= 0) this.hitMarker = 'none';
    this.damageFlash = THREE.MathUtils.damp(this.damageFlash, 0, 5.5, dt);
    this.damageIndicatorTimer = Math.max(0, this.damageIndicatorTimer - dt);
    if (this.damageIndicatorTimer <= 0) this.damageIndicatorAngle = null;
    this.waveBannerTimer = Math.max(0, this.waveBannerTimer - dt);

    if (this.phase === 'title') {
      // Dramatic sunlit arena orbit while robots patrol!
      this.titleOrbitAngle += dt * 0.14;
      this.camera.position.set(
        Math.cos(this.titleOrbitAngle) * 32,
        13.5 + Math.sin(this.titleOrbitAngle * 0.7) * 1.6,
        Math.sin(this.titleOrbitAngle) * 32
      );
      this.camera.lookAt(0, 2.2, -4);
      this.ai.update(dt, this.simTime, this.robots, this.playerPos, this.playerVel, this.playerYaw, false, this.arena, this.difficulty, false, this.aiCallbacks);
      this.updateVfx(dt);
    } else if (this.phase === 'playing') {
      this.updatePlayer(dt);
      this.ai.update(
        dt,
        this.simTime,
        this.robots,
        this.playerPos,
        this.playerVel,
        this.playerYaw,
        this.crouchLerp > 0.4,
        this.arena,
        this.difficulty,
        true,
        this.aiCallbacks
      );
      this.updateVfx(dt);
      this.updateAiDebugOverlay();
    } else if (this.phase === 'wave_clear') {
      this.updatePlayer(dt);
      this.updateVfx(dt);
      this.waveClearTimer -= dt;
      if (this.waveClearTimer <= 0) {
        this.wave++;
        this.phase = 'playing';
        this.spawnWave(this.wave);
      }
    }

    this.renderer.render(this.scene, this.camera);

    this.hudAccum += dt;
    if (this.hudAccum >= 0.065) {
      this.hudAccum = 0;
      this.emitHud();
    }

    if (this.isSoftwareGl) this.afterDraw(this.tick);
    else this.frameId = requestAnimationFrame(this.tick);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('contextmenu', this.handleContextMenu);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    document.removeEventListener('fullscreenchange', this.handleFullscreenChange);
    window.removeEventListener('orientationchange', this.handleResize);
    window.removeEventListener('deviceorientation', this.handleDeviceOrientation);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);

    this.clearRobots();
    this.clearVfx();
    this.shellGeo.dispose();
    this.shellMat.dispose();
    this.arena.dispose();
    this.materials.dispose();
    this.textures.dispose();
    this.audio.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
