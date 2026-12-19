import * as THREE from 'three';
import type { MaterialLibrary } from './materials';
import type { ArenaObstacle, CoverNode, MinimapObstacle, NavWaypoint } from './types';

export interface SupplyCrate {
  id: number;
  x: number;
  z: number;
  kind: 'ammo' | 'health';
  mesh: THREE.Group;
  beacon: THREE.Mesh;
  active: boolean;
  respawnTimer: number;
}

export interface ArenaData {
  group: THREE.Group;
  halfSize: number;
  obstacles: ArenaObstacle[];
  obstacleMeshes: THREE.Mesh[];
  minimapObstacles: MinimapObstacle[];
  coverNodes: CoverNode[];
  waypoints: NavWaypoint[];
  supplyCrates: SupplyCrate[];
  playerSpawn: THREE.Vector3;
  robotSpawns: THREE.Vector3[];
  hasLineOfSight: (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => boolean;
  findPath: (startX: number, startZ: number, goalX: number, goalZ: number) => THREE.Vector2[];
  dispose: () => void;
}

// Fast slab-method ray vs AABB intersection test
function rayIntersectsAABB(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
  box: ArenaObstacle
): boolean {
  let tmin = 0;
  let tmax = maxDist;

  if (Math.abs(dx) < 1e-6) {
    if (ox < box.minX || ox > box.maxX) return false;
  } else {
    const inv = 1 / dx;
    let t1 = (box.minX - ox) * inv;
    let t2 = (box.maxX - ox) * inv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }

  if (Math.abs(dy) < 1e-6) {
    if (oy < box.minY || oy > box.maxY) return false;
  } else {
    const inv = 1 / dy;
    let t1 = (box.minY - oy) * inv;
    let t2 = (box.maxY - oy) * inv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }

  if (Math.abs(dz) < 1e-6) {
    if (oz < box.minZ || oz > box.maxZ) return false;
  } else {
    const inv = 1 / dz;
    let t1 = (box.minZ - oz) * inv;
    let t2 = (box.maxZ - oz) * inv;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }

  return tmax >= 0 && tmin <= maxDist;
}

export function buildArena(mats: MaterialLibrary): ArenaData {
  const group = new THREE.Group();
  const halfSize = 44; // 88m x 88m playable proving-ground compound
  const obstacles: ArenaObstacle[] = [];
  const obstacleMeshes: THREE.Mesh[] = [];
  const minimapObstacles: MinimapObstacle[] = [];
  let nextObstacleId = 1;

  // Extended desert terrain beyond the compound perimeter (no floating void!)
  const desertFloor = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), mats.desert);
  desertFloor.rotation.x = -Math.PI / 2;
  desertFloor.position.y = -0.06;
  desertFloor.receiveShadow = true;
  group.add(desertFloor);

  // Compound asphalt/concrete pad
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(halfSize * 2 + 4, halfSize * 2 + 4), mats.ground);
  pad.rotation.x = -Math.PI / 2;
  pad.position.y = 0;
  pad.receiveShadow = true;
  group.add(pad);

  // Central helipad / command plaza painted markings (raised Y +0.025 with polygonOffset to avoid Z-fighting)
  const plazaRingMat = new THREE.MeshBasicMaterial({
    color: 0xd4a13c,
    transparent: true,
    opacity: 0.62,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const plazaRing = new THREE.Mesh(new THREE.RingGeometry(6.8, 7.25, 48), plazaRingMat);
  plazaRing.rotation.x = -Math.PI / 2;
  plazaRing.position.set(0, 0.025, 0);
  group.add(plazaRing);

  const stripeMat = new THREE.MeshBasicMaterial({
    color: 0xd8d3c8,
    transparent: true,
    opacity: 0.36,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  for (const offset of [-18, 18]) {
    const lane = new THREE.Mesh(new THREE.PlaneGeometry(0.28, halfSize * 1.8), stripeMat);
    lane.rotation.x = -Math.PI / 2;
    lane.position.set(offset, 0.02, 0);
    group.add(lane);
  }

  // Helper to add a solid box structure + register collision & minimap
  const addBox = (
    cx: number,
    cy: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    label: string,
    registerCover = true,
    blocksSight = true
  ): ArenaObstacle => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(cx, cy, cz);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.isArenaWall = true;
    group.add(mesh);
    obstacleMeshes.push(mesh);

    const obs: ArenaObstacle = {
      id: nextObstacleId++,
      minX: cx - w / 2,
      maxX: cx + w / 2,
      minY: cy - h / 2,
      maxY: cy + h / 2,
      minZ: cz - d / 2,
      maxZ: cz + d / 2,
      blocksSight,
      label,
    };
    if (registerCover) {
      obstacles.push(obs);
      minimapObstacles.push({
        minX: obs.minX,
        maxX: obs.maxX,
        minZ: obs.minZ,
        maxZ: obs.maxZ,
        isHigh: obs.maxY >= 1.9,
      });
    }
    return obs;
  };

  // --- PERIMETER WALLS & GUARD TOWERS ---
  const wallH = 5.4;
  const wallT = 1.6;
  addBox(0, wallH / 2, -halfSize - wallT / 2, halfSize * 2 + wallT * 2, wallH, wallT, mats.concreteDark, 'Muro Norte');
  addBox(0, wallH / 2, halfSize + wallT / 2, halfSize * 2 + wallT * 2, wallH, wallT, mats.concreteDark, 'Muro Sul');
  addBox(-halfSize - wallT / 2, wallH / 2, 0, wallT, wallH, halfSize * 2, mats.concreteDark, 'Muro Oeste');
  addBox(halfSize + wallT / 2, wallH / 2, 0, wallT, wallH, halfSize * 2, mats.concreteDark, 'Muro Leste');

  // Hazard trim along north/south walls
  for (const wz of [-halfSize + 0.04, halfSize - 0.04]) {
    const trim = new THREE.Mesh(new THREE.BoxGeometry(halfSize * 1.95, 0.42, 0.14), mats.hazard);
    trim.position.set(0, 1.35, wz);
    group.add(trim);
  }

  // Watchtowers at 4 corners (visual landmarks outside sightline clutter)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const tx = sx * (halfSize - 3.2);
      const tz = sz * (halfSize - 3.2);
      const tower = new THREE.Group();
      tower.position.set(tx, 0, tz);
      for (const lx of [-1.2, 1.2]) {
        for (const lz of [-1.2, 1.2]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.28, 8.6, 0.28), mats.steelDark);
          leg.position.set(lx, 4.3, lz);
          leg.castShadow = true;
          tower.add(leg);
        }
      }
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.3, 3.4), mats.concrete);
      cabin.position.y = 9.2;
      cabin.castShadow = true;
      tower.add(cabin);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.35, 4.0), mats.steelDark);
      roof.position.y = 10.5;
      tower.add(roof);
      const glass = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.9, 3.5), mats.opticGlass);
      glass.position.y = 9.4;
      tower.add(glass);
      group.add(tower);
    }
  }

  // --- CENTRAL COMMAND BUNKER PILLARS & LOW COVER ---
  // Center sculptural radar plinth (low/medium cover)
  addBox(0, 0.7, 0, 5.2, 1.4, 5.2, mats.concrete, 'Núcleo Central');
  const radarMast = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.38, 6.2, 10), mats.steelDark);
  radarMast.position.set(0, 4.5, 0);
  radarMast.castShadow = true;
  group.add(radarMast);
  const dish = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.75, 0.24), mats.steelMid);
  dish.position.set(0, 7.6, 0);
  dish.rotation.y = 0.6;
  group.add(dish);
  const capTrim = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.18, 5.4), mats.hazard);
  capTrim.position.set(0, 1.38, 0);
  group.add(capTrim);

  // Diagonal low concrete Jersey barricades framing central plaza
  addBox(-9.5, 0.65, -7, 4.6, 1.3, 1.1, mats.concrete, 'Barreira NO');
  addBox(9.5, 0.65, -7, 4.6, 1.3, 1.1, mats.concrete, 'Barreira NE');
  addBox(-9.5, 0.65, 7, 4.6, 1.3, 1.1, mats.concrete, 'Barreira SO');
  addBox(9.5, 0.65, 7, 4.6, 1.3, 1.1, mats.concrete, 'Barreira SE');

  // Flanking sandbag walls east/west of center
  addBox(-11.5, 0.6, 0, 1.4, 1.2, 5.2, mats.sandbag, 'Sacos Oeste');
  addBox(11.5, 0.6, 0, 1.4, 1.2, 5.2, mats.sandbag, 'Sacos Leste');

  // --- WEST SHIPPING CONTAINER YARD ---
  addBox(-24, 1.4, -14, 9.2, 2.8, 3.0, mats.containerRed, 'Contêiner Vermelho NO');
  addBox(-24, 4.2, -14, 9.2, 2.8, 3.0, mats.containerOlive, 'Contêiner Topo NO', false, false);
  addBox(-28, 1.4, 2, 3.2, 2.8, 9.5, mats.containerBlue, 'Contêiner Azul O');
  addBox(-22, 1.4, 18, 9.0, 2.8, 3.0, mats.containerOlive, 'Contêiner Verde SO');
  addBox(-34, 0.72, -24, 4.2, 1.44, 1.8, mats.crate, 'Caixote NO');
  addBox(-16, 0.68, 12, 2.8, 1.36, 2.2, mats.crate, 'Caixote Centro-Oeste');

  // --- EAST SHIPPING CONTAINER YARD ---
  addBox(24, 1.4, -14, 9.2, 2.8, 3.0, mats.containerBlue, 'Contêiner Azul NE');
  addBox(28, 1.4, 2, 3.2, 2.8, 9.5, mats.containerRed, 'Contêiner Vermelho L');
  addBox(28, 4.2, 2, 3.2, 2.8, 9.5, mats.containerOlive, 'Contêiner Topo L', false, false);
  addBox(22, 1.4, 18, 9.0, 2.8, 3.0, mats.containerOlive, 'Contêiner Verde SE');
  addBox(34, 0.72, -24, 4.2, 1.44, 1.8, mats.crate, 'Caixote NE');
  addBox(16, 0.68, 12, 2.8, 1.36, 2.2, mats.crate, 'Caixote Centro-Leste');

  // --- NORTH BUNKER / ENEMY FORWARD LINE ---
  addBox(0, 1.8, -28, 14.0, 3.6, 3.2, mats.concreteDark, 'Bunker Norte');
  addBox(-14, 1.4, -29, 4.8, 2.8, 2.4, mats.concrete, 'Pilar Norte O');
  addBox(14, 1.4, -29, 4.8, 2.8, 2.4, mats.concrete, 'Pilar Norte L');
  addBox(0, 0.65, -18, 6.2, 1.3, 1.2, mats.concrete, 'Mureta Norte');

  // --- SOUTH TACTICAL APPROACH (player start zone) ---
  addBox(0, 0.65, 22, 6.6, 1.3, 1.2, mats.concrete, 'Mureta Sul');
  addBox(-14, 1.3, 29, 5.2, 2.6, 2.2, mats.concrete, 'Pilar Sul O');
  addBox(14, 1.3, 29, 5.2, 2.6, 2.2, mats.concrete, 'Pilar Sul L');

  // --- INDUSTRIAL FUEL SILOS (West & East Rear Landmarks) ---
  const siloMat = mats.steelMid;
  for (const sx of [-36, 36]) {
    const silo = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 6.4, 18), siloMat);
    silo.position.set(sx, 3.2, 22);
    silo.castShadow = true;
    silo.receiveShadow = true;
    group.add(silo);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(2.8, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), mats.steelDark);
    dome.position.set(sx, 6.4, 22);
    group.add(dome);
    addBox(sx, 2.2, 22, 5.2, 4.4, 5.2, mats.steelDark, sx < 0 ? 'Silo Oeste' : 'Silo Leste', true, true);
  }

  // --- NATURAL DESERT ROCKS / MESAS BEYOND WALLS (InstancedMesh) ---
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockCount = 54;
  const rockInst = new THREE.InstancedMesh(rockGeo, mats.rock, rockCount);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  for (let i = 0; i < rockCount; i++) {
    const angle = (i / rockCount) * Math.PI * 2 + (i % 3) * 0.08;
    const dist = 76 + (i % 5) * 18 + ((i * 37) % 17);
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    const sx = 8 + ((i * 19) % 14);
    const sy = 6 + ((i * 23) % 18);
    const sz = 8 + ((i * 29) % 12);
    dummy.position.set(x, sy * 0.25, z);
    dummy.rotation.set((i % 7) * 0.1, angle, (i % 5) * 0.06);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    rockInst.setMatrixAt(i, dummy.matrix);
    color.setHSL(0.08 + ((i % 4) - 2) * 0.008, 0.28, 0.44 + (i % 5) * 0.035);
    rockInst.setColorAt(i, color);
  }
  rockInst.instanceMatrix.needsUpdate = true;
  if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
  rockInst.computeBoundingSphere();
  group.add(rockInst);

  // --- GENERATE TACTICAL COVER NODES ON EVERY OBSTACLE FACE ---
  const coverNodes: CoverNode[] = [];
  let nextCoverId = 1;
  const clearance = 1.15;
  const isInsideAnyObstacle = (x: number, z: number, padDist = 0.7): boolean => {
    if (Math.abs(x) > halfSize - 1.5 || Math.abs(z) > halfSize - 1.5) return true;
    for (const o of obstacles) {
      if (x > o.minX - padDist && x < o.maxX + padDist && z > o.minZ - padDist && z < o.maxZ + padDist) {
        return true;
      }
    }
    return false;
  };

  for (const obs of obstacles) {
    if (obs.label.startsWith('Muro')) continue;
    const w = obs.maxX - obs.minX;
    const d = obs.maxZ - obs.minZ;
    const isHigh = obs.maxY >= 2.0;

    // Sample points along each horizontal edge
    const tryAddCover = (x: number, z: number, nx: number, nz: number, tx: number, tz: number) => {
      if (isInsideAnyObstacle(x, z, 0.52)) return;
      coverNodes.push({
        id: nextCoverId++,
        x,
        z,
        normalX: nx,
        normalZ: nz,
        isHigh,
        obstacleId: obs.id,
        peekLeftX: x - tx * 1.15,
        peekLeftZ: z - tz * 1.15,
        peekRightX: x + tx * 1.15,
        peekRightZ: z + tz * 1.15,
        occupiedBy: null,
      });
    };

    const samplesX = w >= 6 ? [-0.32, 0.32] : [0];
    for (const f of samplesX) {
      const cx = (obs.minX + obs.maxX) * 0.5 + f * w;
      tryAddCover(cx, obs.minZ - clearance, 0, -1, 1, 0);
      tryAddCover(cx, obs.maxZ + clearance, 0, 1, 1, 0);
    }

    const samplesZ = d >= 6 ? [-0.32, 0.32] : [0];
    for (const f of samplesZ) {
      const cz = (obs.minZ + obs.maxZ) * 0.5 + f * d;
      tryAddCover(obs.minX - clearance, cz, -1, 0, 0, 1);
      tryAddCover(obs.maxX + clearance, cz, 1, 0, 0, 1);
    }
  }

  // --- NAVIGATION WAYPOINT GRAPH FOR PATROL & FLANKING A* ---
  const rawWps: Array<{ x: number; z: number; sector: string }> = [
    { x: 0, z: -36, sector: 'Norte' },
    { x: -16, z: -36, sector: 'Norte-Oeste' },
    { x: 16, z: -36, sector: 'Norte-Leste' },
    { x: -34, z: -34, sector: 'Flanco NO' },
    { x: 34, z: -34, sector: 'Flanco NE' },
    { x: -18, z: -22, sector: 'Corredor NO' },
    { x: 18, z: -22, sector: 'Corredor NE' },
    { x: -8, z: -13, sector: 'Praça Norte O' },
    { x: 8, z: -13, sector: 'Praça Norte L' },
    { x: -36, z: -14, sector: 'Pátio Oeste N' },
    { x: 36, z: -14, sector: 'Pátio Leste N' },
    { x: -18, z: -2, sector: 'Meio Oeste' },
    { x: 18, z: -2, sector: 'Meio Leste' },
    { x: -36, z: 4, sector: 'Corredor Oeste' },
    { x: 36, z: 4, sector: 'Corredor Leste' },
    { x: -8, z: 12, sector: 'Praça Sul O' },
    { x: 8, z: 12, sector: 'Praça Sul L' },
    { x: -32, z: 18, sector: 'Pátio Oeste S' },
    { x: 32, z: 18, sector: 'Pátio Leste S' },
    { x: -16, z: 22, sector: 'Acesso SO' },
    { x: 16, z: 22, sector: 'Acesso SE' },
    { x: 0, z: 15, sector: 'Centro Sul' },
    { x: 0, z: 34, sector: 'Base Sul' },
    { x: -26, z: 34, sector: 'Base SO' },
    { x: 26, z: 34, sector: 'Base SE' },
    { x: 0, z: -10, sector: 'Centro Norte' },
  ];

  const hasLineOfSight = (ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean => {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.05) return true;
    const inv = 1 / dist;
    const ndx = dx * inv;
    const ndy = dy * inv;
    const ndz = dz * inv;
    for (let i = 0; i < obstacles.length; i++) {
      const o = obstacles[i];
      if (!o.blocksSight) continue;
      if (rayIntersectsAABB(ax, ay, az, ndx, ndy, ndz, dist - 0.15, o)) return false;
    }
    return true;
  };

  const waypoints: NavWaypoint[] = rawWps.map((p, idx) => ({
    id: idx,
    x: p.x,
    z: p.z,
    sector: p.sector,
    neighbors: [],
  }));

  // Connect mutually visible waypoints within 26m
  for (let i = 0; i < waypoints.length; i++) {
    for (let j = i + 1; j < waypoints.length; j++) {
      const a = waypoints[i];
      const b = waypoints[j];
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      if (d <= 27 && hasLineOfSight(a.x, 1.2, a.z, b.x, 1.2, b.z)) {
        a.neighbors.push(j);
        b.neighbors.push(i);
      }
    }
  }

  // A* pathfinder over waypoint graph
  const findNearestWp = (x: number, z: number): number => {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < waypoints.length; i++) {
      const d = Math.hypot(waypoints[i].x - x, waypoints[i].z - z);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  };

  const findPath = (startX: number, startZ: number, goalX: number, goalZ: number): THREE.Vector2[] => {
    if (hasLineOfSight(startX, 1.1, startZ, goalX, 1.1, goalZ)) {
      return [new THREE.Vector2(goalX, goalZ)];
    }
    const startId = findNearestWp(startX, startZ);
    const goalId = findNearestWp(goalX, goalZ);
    if (startId === goalId) return [new THREE.Vector2(goalX, goalZ)];

    const open: number[] = [startId];
    const cameFrom = new Map<number, number>();
    const gScore = new Map<number, number>([[startId, 0]]);
    const fScore = new Map<number, number>([
      [startId, Math.hypot(waypoints[goalId].x - waypoints[startId].x, waypoints[goalId].z - waypoints[startId].z)],
    ]);
    const closed = new Set<number>();

    while (open.length > 0) {
      let currentIdx = 0;
      let currentF = fScore.get(open[0]) ?? Infinity;
      for (let i = 1; i < open.length; i++) {
        const f = fScore.get(open[i]) ?? Infinity;
        if (f < currentF) {
          currentF = f;
          currentIdx = i;
        }
      }
      const current = open[currentIdx];
      if (current === goalId) {
        const pts: THREE.Vector2[] = [new THREE.Vector2(goalX, goalZ)];
        let cur: number | undefined = current;
        while (cur !== undefined && cur !== startId) {
          pts.push(new THREE.Vector2(waypoints[cur].x, waypoints[cur].z));
          cur = cameFrom.get(cur);
        }
        pts.reverse();
        return pts;
      }
      open.splice(currentIdx, 1);
      closed.add(current);

      const cw = waypoints[current];
      for (const nId of cw.neighbors) {
        if (closed.has(nId)) continue;
        const nw = waypoints[nId];
        const tentativeG = (gScore.get(current) ?? Infinity) + Math.hypot(nw.x - cw.x, nw.z - cw.z);
        if (tentativeG < (gScore.get(nId) ?? Infinity)) {
          cameFrom.set(nId, current);
          gScore.set(nId, tentativeG);
          fScore.set(nId, tentativeG + Math.hypot(waypoints[goalId].x - nw.x, waypoints[goalId].z - nw.z));
          if (!open.includes(nId)) open.push(nId);
        }
      }
    }
    return [new THREE.Vector2(goalX, goalZ)];
  };

  // --- DYNAMIC SUPPLY CRATES (Ammo + Armor/Medkit) ---
  const supplyDefs: Array<{ x: number; z: number; kind: 'ammo' | 'health' }> = [
    { x: -18, z: 22, kind: 'ammo' },
    { x: 18, z: 22, kind: 'health' },
    { x: -18, z: -18, kind: 'health' },
    { x: 18, z: -18, kind: 'ammo' },
    { x: 0, z: 6, kind: 'ammo' },
    { x: 0, z: -22, kind: 'health' },
  ];

  const supplyCrates: SupplyCrate[] = supplyDefs.map((def, i) => {
    const cg = new THREE.Group();
    cg.position.set(def.x, 0, def.z);
    const boxColor = def.kind === 'ammo' ? 0xd1982c : 0x38b27c;
    const caseMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.56, 0.64),
      new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.55, metalness: 0.45 })
    );
    caseMesh.position.y = 0.28;
    caseMesh.castShadow = true;
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(0.96, 0.1, 0.68),
      new THREE.MeshBasicMaterial({ color: boxColor })
    );
    strip.position.y = 0.36;
    const beacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.22, 0),
      new THREE.MeshBasicMaterial({ color: boxColor, transparent: true, opacity: 0.86 })
    );
    beacon.position.y = 1.1;
    cg.add(caseMesh, strip, beacon);
    group.add(cg);
    return {
      id: i + 1,
      x: def.x,
      z: def.z,
      kind: def.kind,
      mesh: cg,
      beacon,
      active: true,
      respawnTimer: 0,
    };
  });

  const playerSpawn = new THREE.Vector3(0, 1.72, 31);
  const robotSpawns = [
    new THREE.Vector3(-12, 0, -36),
    new THREE.Vector3(12, 0, -36),
    new THREE.Vector3(-34, 0, -28),
    new THREE.Vector3(34, 0, -28),
    new THREE.Vector3(0, 0, -37),
    new THREE.Vector3(-37, 0, -6),
    new THREE.Vector3(37, 0, -6),
    new THREE.Vector3(-28, 0, -36),
    new THREE.Vector3(28, 0, -36),
  ];

  return {
    group,
    halfSize,
    obstacles,
    obstacleMeshes,
    minimapObstacles,
    coverNodes,
    waypoints,
    supplyCrates,
    playerSpawn,
    robotSpawns,
    hasLineOfSight,
    findPath,
    dispose: () => {
      plazaRingMat.dispose();
      stripeMat.dispose();
    },
  };
}
