import * as THREE from 'three';
import type { ArenaData } from './arena';
import { ROBOT_ARCHETYPES, type RobotVisualRig } from './robotMesh';
import type {
  AIState,
  CoverNode,
  Difficulty,
  RadioCallout,
  RobotArchetype,
  SquadRole,
} from './types';

export interface RobotEntity {
  id: number;
  callsign: string;
  archetype: RobotArchetype;
  rig: RobotVisualRig;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  targetYaw: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  shieldRegenDelay: number;
  alive: boolean;
  deathTimer: number;
  deathVelY: number;
  deathRotDir: number;
  // Tactical AI Brain
  state: AIState;
  role: SquadRole;
  stateTimer: number;
  coverNode: CoverNode | null;
  peeking: boolean;
  peekSide: -1 | 1;
  peekTimer: number;
  path: THREE.Vector2[];
  pathRepathTimer: number;
  patrolWpIndex: number;
  hasLOS: boolean;
  alerted: boolean;
  lastSeenTime: number;
  lastHitTime: number;
  suppression: number; // 0..1 rises when shots pass close or hit
  // Combat & Animation
  burstRemaining: number;
  fireCooldown: number;
  burstPauseTimer: number;
  muzzleFlashTimer: number;
  hitFlashTimer: number;
  walkPhase: number;
  crouchAmount: number;
  flankSide: -1 | 1;
  ammoInMag: number;
  reloadTimer: number;
}

export interface AISquadCallbacks {
  onRadioCallout: (callout: RadioCallout) => void;
  onRobotShoot: (robot: RobotEntity, origin: THREE.Vector3, target: THREE.Vector3, isSuppressing: boolean) => void;
}

export interface SquadBlackboard {
  alertLevel: 'calm' | 'alert' | 'combat';
  lastKnownPlayerPos: THREE.Vector3;
  lastKnownPlayerVel: THREE.Vector3;
  lastSightingTime: number;
  activeFlankers: number;
  activeSuppressors: number;
  lastCalloutTime: number;
  roleReassignTimer: number;
}

const CALLSIGNS = ['ALFA-1', 'BRAVO-2', 'DELTA-3', 'ECHO-4', 'VULCAN-5', 'OMEGA-6', 'KILO-7', 'SIGMA-8', 'ZETA-9', 'APEX-10'];

export const AI_STATE_COLORS: Record<AIState, number> = {
  patrol: 0x6ea8fe,
  investigate: 0xf4c430,
  engage: 0xff6b35,
  seek_cover: 0x2ec4b6,
  in_cover: 0x1e96fc,
  flank: 0xf72585,
  suppress: 0xff9f1c,
  advance: 0xef476f,
};

export const AI_STATE_LABELS: Record<AIState, string> = {
  patrol: 'Patrulha',
  investigate: 'Investigando',
  engage: 'Combate',
  seek_cover: 'Buscando Cobertura',
  in_cover: 'Em Cobertura',
  flank: 'Flanqueando',
  suppress: 'Supressão',
  advance: 'Avançando',
};

const _muzzleWorld = new THREE.Vector3();
const _targetVec = new THREE.Vector3();

export class TacticalSquadAI {
  public blackboard: SquadBlackboard = {
    alertLevel: 'calm',
    lastKnownPlayerPos: new THREE.Vector3(0, 1.5, 28),
    lastKnownPlayerVel: new THREE.Vector3(),
    lastSightingTime: -99,
    activeFlankers: 0,
    activeSuppressors: 0,
    lastCalloutTime: -99,
    roleReassignTimer: 0,
  };

  private nextCalloutId = 1;
  private callsignIdx = 0;

  public reset(): void {
    this.blackboard.alertLevel = 'calm';
    this.blackboard.lastSightingTime = -99;
    this.blackboard.lastKnownPlayerPos.set(0, 1.5, 28);
    this.blackboard.lastKnownPlayerVel.set(0, 0, 0);
    this.blackboard.activeFlankers = 0;
    this.blackboard.activeSuppressors = 0;
    this.blackboard.roleReassignTimer = 0.2;
    this.blackboard.lastCalloutTime = -99;
    this.callsignIdx = 0;
  }

  public nextCallsign(): string {
    const cs = CALLSIGNS[this.callsignIdx % CALLSIGNS.length];
    this.callsignIdx++;
    return cs;
  }

  private emitCallout(
    robot: RobotEntity,
    message: string,
    simTime: number,
    callbacks: AISquadCallbacks,
    force = false
  ): void {
    if (!force && simTime - this.blackboard.lastCalloutTime < 3.2) return;
    this.blackboard.lastCalloutTime = simTime;
    callbacks.onRadioCallout({
      id: this.nextCalloutId++,
      speaker: robot.callsign,
      role: robot.role,
      message,
      timestamp: simTime,
    });
  }

  public notifyPlayerFired(playerPos: THREE.Vector3, simTime: number, robots: RobotEntity[], callbacks: AISquadCallbacks): void {
    this.blackboard.lastKnownPlayerPos.copy(playerPos);
    this.blackboard.lastSightingTime = simTime;
    let firstHeard: RobotEntity | null = null;
    for (const r of robots) {
      if (!r.alive) continue;
      const d = Math.hypot(r.x - playerPos.x, r.z - playerPos.z);
      if (d < 52) {
        if (!r.alerted) firstHeard = firstHeard ?? r;
        r.alerted = true;
        if (r.state === 'patrol') {
          r.state = 'investigate';
          r.stateTimer = 0;
          r.pathRepathTimer = 0;
        }
      }
    }
    if (this.blackboard.alertLevel === 'calm') {
      this.blackboard.alertLevel = 'alert';
      if (firstHeard) this.emitCallout(firstHeard, 'Disparos detectados — investigando setor', simTime, callbacks);
    }
  }

  public notifyNearMiss(robot: RobotEntity, shotOrigin: THREE.Vector3, simTime: number, callbacks: AISquadCallbacks): void {
    if (!robot.alive) return;
    robot.suppression = Math.min(1, robot.suppression + 0.34);
    robot.alerted = true;
    this.blackboard.lastKnownPlayerPos.copy(shotOrigin);
    this.blackboard.lastSightingTime = simTime;
    if (this.blackboard.alertLevel !== 'combat') {
      this.blackboard.alertLevel = 'combat';
      this.emitCallout(robot, 'Sob fogo! Procurando cobertura', simTime, callbacks);
    }
    if (robot.state === 'patrol' || robot.state === 'investigate' || robot.state === 'engage' || robot.state === 'advance') {
      if (robot.suppression > 0.58) {
        robot.state = 'seek_cover';
        robot.stateTimer = 0;
        robot.pathRepathTimer = 0;
      }
    }
  }

  public notifyRobotHit(
    robot: RobotEntity,
    playerPos: THREE.Vector3,
    simTime: number,
    robots: RobotEntity[],
    callbacks: AISquadCallbacks
  ): void {
    robot.lastHitTime = simTime;
    robot.suppression = Math.min(1, robot.suppression + 0.45);
    robot.alerted = true;
    robot.lastSeenTime = simTime;
    robot.hitFlashTimer = 0.11;
    this.blackboard.lastKnownPlayerPos.copy(playerPos);
    this.blackboard.lastSightingTime = simTime;
    this.blackboard.alertLevel = 'combat';

    // Squad-wide alert broadcast!
    for (const ally of robots) {
      if (!ally.alive || ally.id === robot.id) continue;
      ally.alerted = true;
      if (ally.state === 'patrol') {
        ally.state = 'investigate';
        ally.stateTimer = 0;
        ally.pathRepathTimer = 0;
      }
    }

    // Immediate survival reaction: duck back or sprint to cover
    const hpRatio = (robot.hp + robot.shield) / (robot.maxHp + robot.maxShield);
    if (robot.state === 'in_cover' && robot.peeking) {
      robot.peeking = false;
      robot.peekTimer = 1.15 + Math.random() * 0.7;
    } else if (hpRatio < 0.72 || robot.suppression > 0.52) {
      if (robot.state !== 'seek_cover' && robot.state !== 'in_cover') {
        robot.state = 'seek_cover';
        robot.stateTimer = 0;
        robot.pathRepathTimer = 0;
        this.emitCallout(robot, 'Fui atingido! Buscando cobertura', simTime, callbacks);
      }
    }
  }

  public releaseCover(robot: RobotEntity): void {
    if (robot.coverNode && robot.coverNode.occupiedBy === robot.id) {
      robot.coverNode.occupiedBy = null;
    }
    robot.coverNode = null;
  }

  // Multi-factor Cover Utility Evaluation
  private pickBestCover(
    robot: RobotEntity,
    threatX: number,
    threatZ: number,
    playerYaw: number,
    arena: ArenaData,
    preferFlank: boolean,
    robots: RobotEntity[]
  ): CoverNode | null {
    const pFwdX = -Math.sin(playerYaw);
    const pFwdZ = -Math.cos(playerYaw);
    let best: CoverNode | null = null;
    let bestScore = -Infinity;

    for (const node of arena.coverNodes) {
      if (node.occupiedBy !== null && node.occupiedBy !== robot.id) continue;

      const distToThreat = Math.hypot(node.x - threatX, node.z - threatZ);
      if (distToThreat < 6 || distToThreat > 44) continue;

      const distToSelf = Math.hypot(node.x - robot.x, node.z - robot.z);
      if (distToSelf > 32) continue;

      // Does obstacle block line of sight from threat to the crouched/standing cover point?
      const checkH = node.isHigh ? 1.45 : 0.92;
      const blocked = !arena.hasLineOfSight(threatX, 1.55, threatZ, node.x, checkH, node.z);
      if (!blocked) continue; // Not actual cover against current threat!

      // Check normal alignment: normal points away from obstacle, so dot toward threat should be negative
      const toThreatX = (threatX - node.x) / Math.max(0.01, distToThreat);
      const toThreatZ = (threatZ - node.z) / Math.max(0.01, distToThreat);
      const facingDot = node.normalX * toThreatX + node.normalZ * toThreatZ;
      if (facingDot > 0.25) continue; // Wrong side of the barrier!

      let score = 100 - distToSelf * 1.45;
      if (node.isHigh) score += 16;

      // Ideal range bonus based on archetype
      const idealDist = robot.archetype === 'flanker' ? 14 : robot.archetype === 'heavy' ? 24 : 19;
      score -= Math.abs(distToThreat - idealDist) * 1.1;

      // Prefer flanking angle relative to player's view direction (crossfire bonus!)
      const fromPlayerX = (node.x - threatX) / Math.max(0.01, distToThreat);
      const fromPlayerZ = (node.z - threatZ) / Math.max(0.01, distToThreat);
      const inPlayerCone = fromPlayerX * pFwdX + fromPlayerZ * pFwdZ;
      if (preferFlank) {
        // Side/behind player is much better for flankers
        score += (1 - inPlayerCone) * 28;
        // Prefer assigned side
        const sideCross = pFwdX * fromPlayerZ - pFwdZ * fromPlayerX;
        if (Math.sign(sideCross) === robot.flankSide) score += 18;
      } else {
        score += (1 - Math.max(0, inPlayerCone)) * 8;
      }

      // Penalty for stacking too close to living squadmates (spread formation!)
      for (const ally of robots) {
        if (!ally.alive || ally.id === robot.id) continue;
        const ad = Math.hypot(ally.x - node.x, ally.z - node.z);
        if (ad < 5.5) score -= (5.5 - ad) * 9;
      }

      // Avoid running directly across player's muzzle to reach cover
      const midX = (robot.x + node.x) * 0.5;
      const midZ = (robot.z + node.z) * 0.5;
      if (arena.hasLineOfSight(threatX, 1.55, threatZ, midX, 1.4, midZ)) {
        score -= 10;
      }

      if (score > bestScore) {
        bestScore = score;
        best = node;
      }
    }

    return best;
  }

  private assignSquadRoles(
    robots: RobotEntity[],
    playerPos: THREE.Vector3,
    playerYaw: number,
    simTime: number,
    callbacks: AISquadCallbacks
  ): void {
    const alive = robots.filter((r) => r.alive);
    if (alive.length === 0) return;
    if (this.blackboard.alertLevel !== 'combat') return;

    // Sort by health/archetype preference
    const flankCandidates = [...alive].sort((a, b) => {
      const aScore = (a.archetype === 'flanker' ? 30 : 0) + (a.hp / a.maxHp) * 15 - Math.hypot(a.x - playerPos.x, a.z - playerPos.z) * 0.3;
      const bScore = (b.archetype === 'flanker' ? 30 : 0) + (b.hp / b.maxHp) * 15 - Math.hypot(b.x - playerPos.x, b.z - playerPos.z) * 0.3;
      return bScore - aScore;
    });

    const pFwdX = -Math.sin(playerYaw);
    const pFwdZ = -Math.cos(playerYaw);

    let flankCount = 0;
    let suppressCount = 0;
    const maxFlankers = alive.length >= 4 ? 2 : alive.length >= 2 ? 1 : 0;
    const maxSuppressors = alive.length >= 3 ? 1 : 0;

    // Heavy bots get suppressor priority
    const heavies = alive.filter((r) => r.archetype === 'heavy');
    for (const h of heavies) {
      if (suppressCount < maxSuppressors) {
        h.role = 'suppressor';
        suppressCount++;
        if (h.state === 'engage' || h.state === 'investigate') {
          h.state = 'suppress';
          h.stateTimer = 0;
        }
      }
    }

    for (let i = 0; i < flankCandidates.length; i++) {
      const r = flankCandidates[i];
      if (r.role === 'suppressor' && r.archetype === 'heavy') continue;

      if (flankCount < maxFlankers && r.hp > r.maxHp * 0.42 && r.suppression < 0.65) {
        const prevRole = r.role;
        r.role = 'flanker';
        r.flankSide = flankCount % 2 === 0 ? -1 : 1;
        flankCount++;
        if (prevRole !== 'flanker' && r.state !== 'seek_cover' && r.state !== 'in_cover') {
          r.state = 'flank';
          r.stateTimer = 0;
          r.pathRepathTimer = 0;
          this.emitCallout(
            r,
            r.flankSide < 0 ? 'Flanqueando pela esquerda — cubram!' : 'Flanqueando pela direita — mantenham pressão!',
            simTime,
            callbacks
          );
        }
      } else if (suppressCount < maxSuppressors) {
        const prevRole = r.role;
        r.role = 'suppressor';
        suppressCount++;
        if (prevRole !== 'suppressor' && r.state !== 'seek_cover') {
          r.state = 'suppress';
          r.stateTimer = 0;
          this.emitCallout(r, 'Fogo de supressão no alvo!', simTime, callbacks);
        }
      } else if (i === 0) {
        r.role = 'leader';
      } else {
        r.role = 'assault';
        // Check if squad has clear flank advantage to push forward
        const dx = r.x - playerPos.x;
        const dz = r.z - playerPos.z;
        const dist = Math.max(1, Math.hypot(dx, dz));
        const inFront = (dx * pFwdX + dz * pFwdZ) / dist;
        if (inFront < 0.25 && r.hp > r.maxHp * 0.65 && dist > 16 && r.state === 'engage') {
          r.state = 'advance';
          r.stateTimer = 0;
        }
      }
    }

    this.blackboard.activeFlankers = flankCount;
    this.blackboard.activeSuppressors = suppressCount;
  }

  public update(
    dt: number,
    simTime: number,
    robots: RobotEntity[],
    playerPos: THREE.Vector3,
    playerVel: THREE.Vector3,
    playerYaw: number,
    playerCrouching: boolean,
    arena: ArenaData,
    difficulty: Difficulty,
    combatEnabled: boolean,
    callbacks: AISquadCallbacks
  ): void {
    const diffMult = difficulty === 'elite' ? 1.24 : difficulty === 'veterano' ? 1.08 : 0.88;

    // Periodic coordinated role reassignment
    this.blackboard.roleReassignTimer -= dt;
    if (combatEnabled && this.blackboard.roleReassignTimer <= 0) {
      this.blackboard.roleReassignTimer = 1.05;
      this.assignSquadRoles(robots, playerPos, playerYaw, simTime, callbacks);
    }

    // Decay combat alert if player stays hidden long enough
    if (combatEnabled && this.blackboard.alertLevel === 'combat' && simTime - this.blackboard.lastSightingTime > 16) {
      this.blackboard.alertLevel = 'alert';
    } else if (this.blackboard.alertLevel === 'alert' && simTime - this.blackboard.lastSightingTime > 28) {
      this.blackboard.alertLevel = 'calm';
    }

    const playerEyeY = playerCrouching ? 1.18 : 1.62;

    for (const r of robots) {
      if (!r.alive) {
        this.updateDeadRobot(r, dt);
        continue;
      }

      const spec = ROBOT_ARCHETYPES[r.archetype];
      r.stateTimer += dt;
      r.suppression = Math.max(0, r.suppression - dt * 0.22);
      r.muzzleFlashTimer = Math.max(0, r.muzzleFlashTimer - dt);
      r.rig.muzzleFlash.visible = r.muzzleFlashTimer > 0;
      r.hitFlashTimer = Math.max(0, r.hitFlashTimer - dt);
      r.fireCooldown = Math.max(0, r.fireCooldown - dt);
      r.burstPauseTimer = Math.max(0, r.burstPauseTimer - dt);
      r.pathRepathTimer -= dt;

      // Regenerate shield when safely out of fire
      if (r.shield < r.maxShield && simTime - r.lastHitTime > 4.2) {
        r.shield = Math.min(r.maxShield, r.shield + dt * 7.5);
      }

      // Reload logic
      if (r.reloadTimer > 0) {
        r.reloadTimer -= dt;
        if (r.reloadTimer <= 0) {
          r.ammoInMag = spec.burstSize * 4;
        }
      }

      // Line of sight + FOV vision cone check
      const dx = playerPos.x - r.x;
      const dz = playerPos.z - r.z;
      const distToPlayer = Math.hypot(dx, dz);
      const robotEyeY = r.y + (r.crouchAmount > 0.4 ? 1.08 : 1.68) * spec.scale;

      if (combatEnabled && distToPlayer < 62) {
        const hasClearRay = arena.hasLineOfSight(r.x, robotEyeY, r.z, playerPos.x, playerEyeY, playerPos.z);
        const angleToPlayer = Math.atan2(dx, dz);
        const angleDiff = Math.abs(normalizeAngle(angleToPlayer - r.yaw));
        const canSee = hasClearRay && (r.alerted || angleDiff < 1.32 || distToPlayer < 11);
        r.hasLOS = canSee;
        if (canSee) {
          r.lastSeenTime = simTime;
          r.alerted = true;
          this.blackboard.lastKnownPlayerPos.copy(playerPos);
          this.blackboard.lastKnownPlayerVel.copy(playerVel);
          this.blackboard.lastSightingTime = simTime;
          if (this.blackboard.alertLevel !== 'combat') {
            this.blackboard.alertLevel = 'combat';
            this.emitCallout(r, 'Contato visual! Engajando alvo', simTime, callbacks);
          }
        }
      } else {
        r.hasLOS = false;
      }

      // --- STATE TRANSITIONS & STEERING ---
      let moveTargetX = r.x;
      let moveTargetZ = r.z;
      let wantsSprint = false;
      let wantsCrouch = false;
      let shouldShoot = false;
      let suppressShoot = false;

      if (!combatEnabled) {
        // Live background patrol during title screen!
        r.state = 'patrol';
      }

      switch (r.state) {
        case 'patrol': {
          if (combatEnabled && this.blackboard.alertLevel === 'combat') {
            r.state = r.role === 'flanker' ? 'flank' : 'seek_cover';
            r.stateTimer = 0;
            r.pathRepathTimer = 0;
            break;
          }
          if (combatEnabled && r.alerted) {
            r.state = 'investigate';
            r.stateTimer = 0;
            r.pathRepathTimer = 0;
            break;
          }
          const wp = arena.waypoints[r.patrolWpIndex % arena.waypoints.length];
          if (Math.hypot(wp.x - r.x, wp.z - r.z) < 2.2) {
            // Choose connected neighbor preferring unvisited flow
            if (wp.neighbors.length > 0) {
              r.patrolWpIndex = wp.neighbors[Math.floor(Math.random() * wp.neighbors.length)];
            } else {
              r.patrolWpIndex = (r.patrolWpIndex + 1) % arena.waypoints.length;
            }
            r.pathRepathTimer = 0;
          }
          const nextWp = arena.waypoints[r.patrolWpIndex % arena.waypoints.length];
          moveTargetX = nextWp.x;
          moveTargetZ = nextWp.z;
          break;
        }

        case 'investigate': {
          if (r.hasLOS) {
            if (r.role === 'flanker') {
              r.state = 'flank';
            } else if (r.role === 'suppressor') {
              r.state = 'suppress';
            } else {
              r.state = r.suppression > 0.35 ? 'seek_cover' : 'engage';
            }
            r.stateTimer = 0;
            r.pathRepathTimer = 0;
            break;
          }
          const lkp = this.blackboard.lastKnownPlayerPos;
          moveTargetX = lkp.x;
          moveTargetZ = lkp.z;
          wantsSprint = true;
          if (Math.hypot(lkp.x - r.x, lkp.z - r.z) < 3.5 || r.stateTimer > 9) {
            r.state = 'patrol';
            r.alerted = false;
            r.stateTimer = 0;
          }
          break;
        }

        case 'seek_cover': {
          wantsSprint = true;
          if (!r.coverNode || r.pathRepathTimer <= 0) {
            this.releaseCover(r);
            const cover = this.pickBestCover(
              r,
              this.blackboard.lastKnownPlayerPos.x,
              this.blackboard.lastKnownPlayerPos.z,
              playerYaw,
              arena,
              r.role === 'flanker',
              robots
            );
            if (cover) {
              cover.occupiedBy = r.id;
              r.coverNode = cover;
              r.path = arena.findPath(r.x, r.z, cover.x, cover.z);
              r.pathRepathTimer = 2.6;
            } else {
              // No cover found nearby — strafe-engage instead
              r.state = 'engage';
              r.stateTimer = 0;
              break;
            }
          }
          if (r.coverNode) {
            moveTargetX = r.coverNode.x;
            moveTargetZ = r.coverNode.z;
            if (Math.hypot(r.coverNode.x - r.x, r.coverNode.z - r.z) < 1.05) {
              r.state = 'in_cover';
              r.stateTimer = 0;
              r.peeking = false;
              r.peekTimer = 0.8 + Math.random() * 0.65;
              r.peekSide = Math.random() > 0.5 ? 1 : -1;
            }
          }
          // Return suppressive shot while running to cover if LOS exists
          if (r.hasLOS && r.fireCooldown <= 0 && r.reloadTimer <= 0 && Math.random() < 0.35) {
            shouldShoot = true;
            suppressShoot = true;
          }
          if (r.stateTimer > 6.5) {
            r.state = 'engage';
            r.stateTimer = 0;
          }
          break;
        }

        case 'in_cover': {
          if (!r.coverNode) {
            r.state = 'seek_cover';
            r.stateTimer = 0;
            break;
          }
          const c = r.coverNode;
          // Check if cover is still protecting from current player position!
          const checkH = c.isHigh ? 1.45 : 0.92;
          const stillSafe = !arena.hasLineOfSight(playerPos.x, 1.55, playerPos.z, c.x, checkH, c.z);
          if (!stillSafe || r.stateTimer > 8.5) {
            this.releaseCover(r);
            r.state = r.role === 'flanker' ? 'flank' : 'seek_cover';
            r.stateTimer = 0;
            r.pathRepathTimer = 0;
            break;
          }

          r.peekTimer -= dt;
          if (r.peekTimer <= 0) {
            if (!r.peeking) {
              // Pop out only if reload complete and HP reasonable
              if (r.reloadTimer <= 0 && r.suppression < 0.72) {
                r.peeking = true;
                r.peekTimer = 1.45 + Math.random() * 0.75;
                r.peekSide = r.peekSide === 1 ? -1 : 1;
              } else {
                r.peekTimer = 0.7;
              }
            } else {
              r.peeking = false;
              r.peekTimer = 0.95 + Math.random() * 0.85;
            }
          }

          if (r.peeking) {
            if (c.isHigh) {
              moveTargetX = r.peekSide < 0 ? c.peekLeftX : c.peekRightX;
              moveTargetZ = r.peekSide < 0 ? c.peekLeftZ : c.peekRightZ;
              wantsCrouch = false;
            } else {
              // Stand up over low barricade
              moveTargetX = c.x;
              moveTargetZ = c.z;
              wantsCrouch = false;
            }
            if (r.hasLOS && r.reloadTimer <= 0) {
              shouldShoot = true;
            }
          } else {
            moveTargetX = c.x;
            moveTargetZ = c.z;
            wantsCrouch = !c.isHigh || r.suppression > 0.3;
          }
          break;
        }

        case 'flank': {
          this.releaseCover(r);
          wantsSprint = true;
          const pFwdX = -Math.sin(playerYaw);
          const pFwdZ = -Math.cos(playerYaw);
          // Perpendicular flank point ~16m to player's side/rear
          const sideX = -pFwdZ * r.flankSide;
          const sideZ = pFwdX * r.flankSide;
          const goalX = THREE.MathUtils.clamp(playerPos.x + sideX * 15 - pFwdX * 6, -arena.halfSize + 4, arena.halfSize - 4);
          const goalZ = THREE.MathUtils.clamp(playerPos.z + sideZ * 15 - pFwdZ * 6, -arena.halfSize + 4, arena.halfSize - 4);

          if (r.pathRepathTimer <= 0) {
            r.path = arena.findPath(r.x, r.z, goalX, goalZ);
            r.pathRepathTimer = 1.65;
          }
          moveTargetX = goalX;
          moveTargetZ = goalZ;

          // If flanked cleanly with LOS on the side/back, fire aggressively!
          const toRobotX = (r.x - playerPos.x) / Math.max(1, distToPlayer);
          const toRobotZ = (r.z - playerPos.z) / Math.max(1, distToPlayer);
          const playerFacingDot = toRobotX * pFwdX + toRobotZ * pFwdZ;
          if (r.hasLOS && (playerFacingDot < 0.35 || distToPlayer < 16)) {
            shouldShoot = true;
            wantsSprint = false;
            if (r.stateTimer > 5.0 || r.suppression > 0.5) {
              r.state = 'engage';
              r.stateTimer = 0;
            }
          }
          if (r.stateTimer > 8.5) {
            r.state = 'engage';
            r.stateTimer = 0;
          }
          break;
        }

        case 'suppress': {
          // Hold ground or seek cover, firing sustained bursts toward player LKP to pin them
          if (r.hasLOS) {
            shouldShoot = true;
            suppressShoot = true;
            // Slow lateral strafe
            const strafe = Math.sin(simTime * 1.4 + r.id) * 2.5;
            const perpX = dz / Math.max(1, distToPlayer);
            const perpZ = -dx / Math.max(1, distToPlayer);
            moveTargetX = r.x + perpX * strafe;
            moveTargetZ = r.z + perpZ * strafe;
          } else if (simTime - this.blackboard.lastSightingTime < 4.5) {
            // Suppress last known position to keep player pinned behind cover!
            shouldShoot = true;
            suppressShoot = true;
            moveTargetX = r.x;
            moveTargetZ = r.z;
          } else {
            r.state = 'advance';
            r.stateTimer = 0;
          }
          if (r.suppression > 0.72) {
            r.state = 'seek_cover';
            r.stateTimer = 0;
          }
          break;
        }

        case 'advance': {
          const lkp = this.blackboard.lastKnownPlayerPos;
          moveTargetX = lkp.x;
          moveTargetZ = lkp.z;
          wantsSprint = distToPlayer > 18;
          if (r.hasLOS && distToPlayer < spec.engagementRange * 0.65) {
            r.state = 'engage';
            r.stateTimer = 0;
          }
          if (r.suppression > 0.45) {
            r.state = 'seek_cover';
            r.stateTimer = 0;
          }
          break;
        }

        case 'engage': {
          if (r.hasLOS) {
            shouldShoot = true;
            // Tactical combat strafe
            const dir = r.flankSide * Math.sin(simTime * 1.85 + r.id * 1.7);
            const perpX = dz / Math.max(1, distToPlayer);
            const perpZ = -dx / Math.max(1, distToPlayer);
            moveTargetX = r.x + perpX * dir * 3.0;
            moveTargetZ = r.z + perpZ * dir * 3.0;
            if (distToPlayer < 9) {
              // Back off slightly if too close
              moveTargetX -= (dx / Math.max(1, distToPlayer)) * 3.5;
              moveTargetZ -= (dz / Math.max(1, distToPlayer)) * 3.5;
            }
          } else {
            r.state = 'investigate';
            r.stateTimer = 0;
            r.pathRepathTimer = 0;
          }
          if (r.suppression > 0.42 || (r.hp + r.shield) / (r.maxHp + r.maxShield) < 0.55) {
            r.state = 'seek_cover';
            r.stateTimer = 0;
            r.pathRepathTimer = 0;
          }
          break;
        }
      }

      // --- FOLLOW A* PATH IF ACTIVE ---
      if (
        (r.state === 'patrol' || r.state === 'investigate' || r.state === 'seek_cover' || r.state === 'flank' || r.state === 'advance') &&
        r.path.length > 0
      ) {
        const nextPt = r.path[0];
        if (Math.hypot(nextPt.x - r.x, nextPt.y - r.z) < 1.35) {
          r.path.shift();
        }
        if (r.path.length > 0) {
          moveTargetX = r.path[0].x;
          moveTargetZ = r.path[0].y;
        }
      } else if (
        (r.state === 'patrol' || r.state === 'investigate' || r.state === 'advance') &&
        r.pathRepathTimer <= 0
      ) {
        r.path = arena.findPath(r.x, r.z, moveTargetX, moveTargetZ);
        r.pathRepathTimer = 1.4;
      }

      // --- STEERING + SEPARATION + COLLISION SLIDING ---
      const mdx = moveTargetX - r.x;
      const mdz = moveTargetZ - r.z;
      const mdist = Math.hypot(mdx, mdz);
      const speed = (wantsSprint ? spec.sprintSpeed : spec.moveSpeed) * (wantsCrouch ? 0.55 : 1) * (difficulty === 'elite' ? 1.12 : 1);

      let desiredVx = 0;
      let desiredVz = 0;
      if (mdist > 0.25) {
        desiredVx = (mdx / mdist) * speed;
        desiredVz = (mdz / mdist) * speed;
      }

      // Friendly robot separation force (prevents bunching)
      for (const other of robots) {
        if (!other.alive || other.id === r.id) continue;
        const ox = r.x - other.x;
        const oz = r.z - other.z;
        const od = Math.hypot(ox, oz);
        if (od > 0.01 && od < 2.2) {
          const push = ((2.2 - od) / 2.2) * 3.8;
          desiredVx += (ox / od) * push;
          desiredVz += (oz / od) * push;
        }
      }

      r.vx = THREE.MathUtils.damp(r.vx, desiredVx, 8.5, dt);
      r.vz = THREE.MathUtils.damp(r.vz, desiredVz, 8.5, dt);

      const newPos = resolveCircleCollisions(r.x + r.vx * dt, r.z + r.vz * dt, 0.52 * spec.scale, arena);
      r.x = newPos.x;
      r.z = newPos.z;

      // Facing yaw: aim at player/LKP when in combat with LOS, else look along movement
      if ((shouldShoot || r.hasLOS) && combatEnabled) {
        r.targetYaw = Math.atan2(playerPos.x - r.x, playerPos.z - r.z);
      } else if (Math.hypot(r.vx, r.vz) > 0.45) {
        r.targetYaw = Math.atan2(r.vx, r.vz);
      } else if (r.state === 'in_cover' && r.coverNode) {
        r.targetYaw = Math.atan2(
          this.blackboard.lastKnownPlayerPos.x - r.x,
          this.blackboard.lastKnownPlayerPos.z - r.z
        );
      }
      r.yaw = dampAngle(r.yaw, r.targetYaw, 9.5, dt);

      // --- WEAPON FIRING WITH BURST DISCIPLINE ---
      if (shouldShoot && combatEnabled && r.reloadTimer <= 0 && r.burstPauseTimer <= 0 && r.fireCooldown <= 0) {
        if (r.burstRemaining <= 0) r.burstRemaining = suppressShoot ? spec.burstSize + 2 : spec.burstSize;

        r.rig.muzzlePoint.getWorldPosition(_muzzleWorld);
        // Predictive lead on moving player
        const leadTime = Math.min(0.45, distToPlayer / 45);
        const aimPos = r.hasLOS ? playerPos : this.blackboard.lastKnownPlayerPos;
        _targetVec.set(
          aimPos.x + this.blackboard.lastKnownPlayerVel.x * leadTime * 0.45,
          playerEyeY - 0.28 + (Math.random() - 0.5) * (suppressShoot ? 0.85 : 0.35),
          aimPos.z + this.blackboard.lastKnownPlayerVel.z * leadTime * 0.45
        );
        const spread = (suppressShoot ? spec.accuracy * 1.45 : spec.accuracy) / diffMult;
        _targetVec.x += (Math.random() - 0.5) * spread * distToPlayer;
        _targetVec.z += (Math.random() - 0.5) * spread * distToPlayer;

        callbacks.onRobotShoot(r, _muzzleWorld, _targetVec, suppressShoot);
        r.muzzleFlashTimer = 0.055;
        r.fireCooldown = 1 / (spec.fireRate * diffMult);
        r.burstRemaining--;
        r.ammoInMag--;

        if (r.ammoInMag <= 0) {
          r.reloadTimer = 1.8;
          if (r.state !== 'in_cover' && Math.random() < 0.7) {
            r.state = 'seek_cover';
            r.stateTimer = 0;
            this.emitCallout(r, 'Recarregando — protejam minha posição!', simTime, callbacks);
          }
        } else if (r.burstRemaining <= 0) {
          r.burstPauseTimer = spec.burstPause * (0.8 + Math.random() * 0.45);
        }
      }

      // --- UPDATE 3D RIG KINEMATICS ---
      this.animateRobotRig(r, dt, wantsCrouch, shouldShoot);
    }
  }

  private animateRobotRig(r: RobotEntity, dt: number, wantsCrouch: boolean, aiming: boolean): void {
    const spec = ROBOT_ARCHETYPES[r.archetype];
    const rig = r.rig;
    rig.root.position.set(r.x, r.y, r.z);
    rig.root.rotation.y = r.yaw;

    r.crouchAmount = THREE.MathUtils.damp(r.crouchAmount, wantsCrouch ? 1 : 0, 8, dt);
    const speedMag = Math.hypot(r.vx, r.vz);
    r.walkPhase += speedMag * dt * 2.25;

    const legSwing = Math.min(0.65, speedMag * 0.14) * Math.sin(r.walkPhase);
    rig.leftLeg.rotation.x = legSwing;
    rig.rightLeg.rotation.x = -legSwing;
    rig.bodyPivot.position.y = -r.crouchAmount * 0.42 + Math.abs(Math.sin(r.walkPhase)) * Math.min(0.055, speedMag * 0.01);
    rig.torso.rotation.x = r.crouchAmount * 0.28 + Math.min(0.14, speedMag * 0.02);

    // Weapon aiming arm raise + recoil
    rig.rightArm.rotation.x = THREE.MathUtils.damp(
      rig.rightArm.rotation.x,
      aiming || r.hasLOS ? -0.18 - r.muzzleFlashTimer * 2.2 : 0.12 - legSwing * 0.25,
      12,
      dt
    );
    rig.leftArm.rotation.x = THREE.MathUtils.damp(rig.leftArm.rotation.x, aiming || r.hasLOS ? -0.22 : legSwing * 0.35, 12, dt);

    // Hit flash feedback on armor
    if (r.hitFlashTimer > 0) {
      rig.armorMat.emissive.setHex(0xffffff);
      rig.armorMat.emissiveIntensity = 0.65;
    } else {
      rig.armorMat.emissive.setHex(0x000000);
      rig.armorMat.emissiveIntensity = 0;
    }

    // Visor & tactical debug ring color reflects real AI state!
    const stateColor = AI_STATE_COLORS[r.state];
    rig.visorMat.color.setHex(r.alerted ? stateColor : spec.visorColor);
    rig.coreMat.color.setHex(r.alerted ? stateColor : spec.visorColor);
    rig.stateRingMat.color.setHex(stateColor);

    // Update diegetic world health bar
    const hpRatio = Math.max(0, r.hp / r.maxHp);
    rig.healthBarFill.scale.x = Math.max(0.001, hpRatio);
    rig.healthBarFill.position.x = -(1 - hpRatio) * 0.35;
    rig.healthBarGroup.visible = r.hp < r.maxHp || r.shield < r.maxShield;
  }

  private updateDeadRobot(r: RobotEntity, dt: number): void {
    if (r.deathTimer > 3.5) return;
    r.deathTimer += dt;
    const t = Math.min(1, r.deathTimer / 0.55);
    const eased = 1 - Math.pow(1 - t, 3);
    r.rig.bodyPivot.rotation.x = eased * -1.48 * r.deathRotDir;
    r.rig.bodyPivot.position.y = -eased * 0.35;
    r.rig.visorMat.color.setHex(0x1b1d20);
    r.rig.coreMat.color.setHex(0x1b1d20);
    r.rig.muzzleFlash.visible = false;
    r.rig.healthBarGroup.visible = false;
    r.rig.stateRing.visible = false;
  }
}

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  const diff = normalizeAngle(target - current);
  return current + diff * (1 - Math.exp(-lambda * dt));
}

export function resolveCircleCollisions(x: number, z: number, radius: number, arena: ArenaData): { x: number; z: number } {
  const lim = arena.halfSize - radius - 0.15;
  let rx = THREE.MathUtils.clamp(x, -lim, lim);
  let rz = THREE.MathUtils.clamp(z, -lim, lim);

  for (let i = 0; i < arena.obstacles.length; i++) {
    const o = arena.obstacles[i];
    const closestX = THREE.MathUtils.clamp(rx, o.minX, o.maxX);
    const closestZ = THREE.MathUtils.clamp(rz, o.minZ, o.maxZ);
    const dx = rx - closestX;
    const dz = rz - closestZ;
    const dSq = dx * dx + dz * dz;
    if (dSq < radius * radius) {
      if (dSq > 1e-6) {
        const d = Math.sqrt(dSq);
        const push = radius - d;
        rx += (dx / d) * push;
        rz += (dz / d) * push;
      } else {
        // Inside AABB: push out nearest edge
        const toMinX = Math.abs(rx - o.minX);
        const toMaxX = Math.abs(o.maxX - rx);
        const toMinZ = Math.abs(rz - o.minZ);
        const toMaxZ = Math.abs(o.maxZ - rz);
        const m = Math.min(toMinX, toMaxX, toMinZ, toMaxZ);
        if (m === toMinX) rx = o.minX - radius;
        else if (m === toMaxX) rx = o.maxX + radius;
        else if (m === toMinZ) rz = o.minZ - radius;
        else rz = o.maxZ + radius;
      }
    }
  }

  return { x: rx, z: rz };
}
