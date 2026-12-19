export type GamePhase = 'title' | 'playing' | 'paused' | 'wave_clear' | 'gameover';

export type Difficulty = 'normal' | 'veterano' | 'elite';

export type WeaponId = 'rifle' | 'shotgun' | 'smg' | 'sniper';

export interface WeaponSpec {
  id: WeaponId;
  slot: number;
  name: string;
  category: string;
  damage: number;
  headshotMult: number;
  pellets: number;
  fireRate: number; // shots per second
  reloadTime: number; // seconds
  magSize: number;
  reserveMax: number;
  spreadHip: number; // radians
  spreadAds: number; // radians
  recoilPitch: number;
  recoilYaw: number;
  range: number;
  automatic: boolean;
  adsFov: number;
  adsOffset: { x: number; y: number; z: number };
  tracerColor: number;
}

export type RobotArchetype = 'flanker' | 'trooper' | 'heavy';

export type AIState =
  | 'patrol'
  | 'investigate'
  | 'engage'
  | 'seek_cover'
  | 'in_cover'
  | 'flank'
  | 'suppress'
  | 'advance';

export type SquadRole = 'leader' | 'flanker' | 'suppressor' | 'assault';

export interface RobotArchetypeSpec {
  id: RobotArchetype;
  label: string;
  maxHp: number;
  maxShield: number;
  moveSpeed: number;
  sprintSpeed: number;
  fireRate: number;
  burstSize: number;
  burstPause: number;
  damage: number;
  accuracy: number;
  engagementRange: number;
  scale: number;
  primaryColor: number;
  accentColor: number;
  visorColor: number;
}

export interface CoverNode {
  id: number;
  x: number;
  z: number;
  normalX: number; // unit vector pointing from obstacle outward toward cover spot
  normalZ: number;
  isHigh: boolean; // true = full standing wall, false = crouch/low barricade
  obstacleId: number;
  peekLeftX: number;
  peekLeftZ: number;
  peekRightX: number;
  peekRightZ: number;
  occupiedBy: number | null;
}

export interface NavWaypoint {
  id: number;
  x: number;
  z: number;
  sector: string;
  neighbors: number[];
}

export interface ArenaObstacle {
  id: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  blocksSight: boolean;
  label: string;
}

export interface RadioCallout {
  id: number;
  speaker: string;
  role: SquadRole;
  message: string;
  timestamp: number;
}

export interface KillFeedItem {
  id: number;
  target: string;
  weapon: string;
  headshot: boolean;
  timestamp: number;
}

export interface MinimapRobot {
  id: number;
  x: number;
  z: number;
  yaw: number;
  state: AIState;
  role: SquadRole;
  archetype: RobotArchetype;
  hpRatio: number;
  alerted: boolean;
}

export interface MinimapSupply {
  x: number;
  z: number;
  kind: 'ammo' | 'health';
  active: boolean;
}

export interface MinimapObstacle {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  isHigh: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  difficulty: Difficulty;
  pointerLocked: boolean;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  weaponId: WeaponId;
  weaponName: string;
  weaponSlot: number;
  ammo: number;
  magSize: number;
  reserve: number;
  reloading: boolean;
  reloadProgress: number;
  ads: boolean;
  sprinting: boolean;
  crouching: boolean;
  spreadVisual: number;
  hitMarker: 'none' | 'hit' | 'headshot' | 'kill';
  damageIndicatorAngle: number | null; // radians relative to player forward
  damageFlash: number;
  wave: number;
  enemiesAlive: number;
  enemiesTotal: number;
  score: number;
  kills: number;
  headshots: number;
  shotsFired: number;
  shotsHit: number;
  bestScore: number;
  bestWave: number;
  waveBannerTimer: number;
  aiDebug: boolean;
  muted: boolean;
  aiAlertLevel: 'calm' | 'alert' | 'combat';
  aiStateCounts: Record<string, number>;
  radioCallouts: RadioCallout[];
  killFeed: KillFeedItem[];
  playerX: number;
  playerZ: number;
  playerYaw: number;
  minimapRobots: MinimapRobot[];
  minimapSupplies: MinimapSupply[];
  isTouchDevice: boolean;
  touchControlsEnabled: boolean;
  touchSensitivity: number;
  autoFire: boolean;
  gyroEnabled: boolean;
  gyroAvailable: boolean;
  isFullscreen: boolean;
  targetUnderCrosshair: boolean;
}

export interface SavedStats {
  bestScore: number;
  bestWave: number;
  touchSensitivity?: number;
  autoFire?: boolean;
  gyroEnabled?: boolean;
}
