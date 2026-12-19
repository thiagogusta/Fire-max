import { useEffect, useRef } from 'react';
import { AI_STATE_COLORS } from '../game/aiCoordinator';
import type { MinimapObstacle, MinimapRobot, MinimapSupply } from '../game/types';

interface TacticalMinimapProps {
  obstacles: MinimapObstacle[];
  halfSize: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  robots: MinimapRobot[];
  supplies: MinimapSupply[];
  size?: number;
}

export function TacticalMinimap({
  obstacles,
  halfSize,
  playerX,
  playerZ,
  playerYaw,
  robots,
  supplies,
  size = 148,
}: TacticalMinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== size * dpr) {
      canvas.width = size * dpr;
      canvas.height = size * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const pad = 8;
    const span = size - pad * 2;
    const toX = (wx: number) => pad + ((wx + halfSize) / (halfSize * 2)) * span;
    const toY = (wz: number) => pad + ((wz + halfSize) / (halfSize * 2)) * span;

    // Background
    ctx.fillStyle = 'rgba(15, 18, 22, 0.86)';
    ctx.fillRect(0, 0, size, size);

    // Subtle radar grid
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const p = pad + (span / 4) * i;
      ctx.beginPath();
      ctx.moveTo(p, pad);
      ctx.lineTo(p, size - pad);
      ctx.moveTo(pad, p);
      ctx.lineTo(size - pad, p);
      ctx.stroke();
    }

    // Perimeter border
    ctx.strokeStyle = 'rgba(217, 154, 48, 0.35)';
    ctx.strokeRect(pad, pad, span, span);

    // Obstacles
    for (const o of obstacles) {
      const x1 = toX(o.minX);
      const y1 = toY(o.minZ);
      const w = Math.max(2, toX(o.maxX) - x1);
      const h = Math.max(2, toY(o.maxZ) - y1);
      ctx.fillStyle = o.isHigh ? 'rgba(122, 130, 140, 0.62)' : 'rgba(122, 130, 140, 0.34)';
      ctx.fillRect(x1, y1, w, h);
    }

    // Supply crates
    for (const s of supplies) {
      if (!s.active) continue;
      ctx.fillStyle = s.kind === 'ammo' ? '#e0a538' : '#38b27c';
      ctx.fillRect(toX(s.x) - 2.5, toY(s.z) - 2.5, 5, 5);
    }

    // Player vision cone
    const px = toX(playerX);
    const py = toY(playerZ);
    const fwdAngle = Math.atan2(-Math.cos(playerYaw), -Math.sin(playerYaw));
    ctx.fillStyle = 'rgba(240, 245, 250, 0.14)';
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.arc(px, py, 28, fwdAngle - 0.55, fwdAngle + 0.55);
    ctx.closePath();
    ctx.fill();

    // Robots color-coded by live AI tactical state
    for (const r of robots) {
      const rx = toX(r.x);
      const ry = toY(r.z);
      const hex = '#' + AI_STATE_COLORS[r.state].toString(16).padStart(6, '0');
      ctx.fillStyle = hex;
      ctx.beginPath();
      ctx.arc(rx, ry, r.archetype === 'heavy' ? 4.2 : 3.2, 0, Math.PI * 2);
      ctx.fill();

      // Tiny heading tick
      ctx.strokeStyle = hex;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx + Math.sin(r.yaw) * 6, ry + Math.cos(r.yaw) * 6);
      ctx.stroke();
    }

    // Player chevron
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-playerYaw);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -5.5);
    ctx.lineTo(4, 4.5);
    ctx.lineTo(0, 2.2);
    ctx.lineTo(-4, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }, [obstacles, halfSize, playerX, playerZ, playerYaw, robots, supplies]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: 148, height: 148 }}
      className="border border-white/15"
      aria-label="Radar tático"
    />
  );
}
