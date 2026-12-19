import { useRef, useState } from 'react';
import { ArrowDownToLine, ArrowUp, Crosshair, Flame, RotateCw } from 'lucide-react';
import type { IronfallEngine } from '../game/engine';
import type { HudSnapshot } from '../game/types';

interface MobileControlsProps {
  engineRef: React.MutableRefObject<IronfallEngine | null>;
  hud: HudSnapshot;
}

const JOY_RADIUS = 52;
const KNOB_MAX = 40;

export function MobileControls({ engineRef, hud }: MobileControlsProps) {
  const [knob, setKnob] = useState<{ x: number; y: number; active: boolean; sprint: boolean }>({
    x: 0,
    y: 0,
    active: false,
    sprint: false,
  });
  const [firingPrimary, setFiringPrimary] = useState(false);
  const [firingSecondary, setFiringSecondary] = useState(false);
  const firingPrimaryRef = useRef(false);
  const firingSecondaryRef = useRef(false);

  const joyPointerId = useRef<number | null>(null);
  const joyOrigin = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const lookPointerId = useRef<number | null>(null);
  const lookLast = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const firePointerId = useRef<number | null>(null);
  const fireLast = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  // ----- Left Virtual Joystick Handlers -----
  const onJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (joyPointerId.current !== null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    joyPointerId.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    joyOrigin.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    updateJoystick(e.clientX, e.clientY);
  };

  const onJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== joyPointerId.current) return;
    e.stopPropagation();
    updateJoystick(e.clientX, e.clientY);
  };

  const onJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== joyPointerId.current) return;
    e.stopPropagation();
    joyPointerId.current = null;
    setKnob({ x: 0, y: 0, active: false, sprint: false });
    engineRef.current?.setTouchMove(0, 0);
  };

  const updateJoystick = (clientX: number, clientY: number) => {
    const rawDx = clientX - joyOrigin.current.x;
    const rawDy = clientY - joyOrigin.current.y;
    const dist = Math.hypot(rawDx, rawDy);
    const clamped = Math.min(dist, KNOB_MAX);
    const angle = Math.atan2(rawDy, rawDx);
    const x = Math.cos(angle) * clamped;
    const y = Math.sin(angle) * clamped;
    const normX = x / KNOB_MAX;
    const normY = -y / KNOB_MAX; // up on screen = +forward
    const sprint = normY > 0.86 && Math.hypot(normX, normY) > 0.88;
    setKnob({ x, y, active: true, sprint });
    engineRef.current?.setTouchMove(normX, normY);
  };

  // ----- Right Aim / Look Surface Handlers -----
  const onLookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointerId.current !== null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    lookPointerId.current = e.pointerId;
    lookLast.current = { x: e.clientX, y: e.clientY };
  };

  const onLookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== lookPointerId.current) return;
    const dx = e.clientX - lookLast.current.x;
    const dy = e.clientY - lookLast.current.y;
    lookLast.current = { x: e.clientX, y: e.clientY };
    engineRef.current?.addTouchLook(dx, dy);
  };

  const onLookUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== lookPointerId.current) return;
    lookPointerId.current = null;
  };

  // ----- Primary Right Fire Button (supports drag-aiming while firing!) -----
  const onFirePrimaryDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    firePointerId.current = e.pointerId;
    fireLast.current = { x: e.clientX, y: e.clientY };
    firingPrimaryRef.current = true;
    setFiringPrimary(true);
    engineRef.current?.setTouchFire(true);
  };

  const onFirePrimaryMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerId !== firePointerId.current) return;
    e.stopPropagation();
    const dx = e.clientX - fireLast.current.x;
    const dy = e.clientY - fireLast.current.y;
    fireLast.current = { x: e.clientX, y: e.clientY };
    engineRef.current?.addTouchLook(dx, dy);
  };

  const onFirePrimaryUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerId !== firePointerId.current) return;
    e.stopPropagation();
    firePointerId.current = null;
    firingPrimaryRef.current = false;
    setFiringPrimary(false);
    if (!firingSecondaryRef.current) {
      engineRef.current?.setTouchFire(false);
    }
  };

  // ----- Secondary Left Fire Button -----
  const onFireSecondaryDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    firingSecondaryRef.current = true;
    setFiringSecondary(true);
    engineRef.current?.setTouchFire(true);
  };

  const onFireSecondaryUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    firingSecondaryRef.current = false;
    setFiringSecondary(false);
    if (!firingPrimaryRef.current) {
      engineRef.current?.setTouchFire(false);
    }
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-20 select-none" style={{ touchAction: 'none' }}>
      {/* Full Right-Half Invisible Look/Aim Drag Zone */}
      <div
        onPointerDown={onLookDown}
        onPointerMove={onLookMove}
        onPointerUp={onLookUp}
        onPointerCancel={onLookUp}
        className="pointer-events-auto absolute inset-y-0 right-0 w-[58%]"
        style={{ touchAction: 'none' }}
        aria-label="Área de mira por toque"
      />

      {/* Left Virtual Movement Joystick */}
      <div
        onPointerDown={onJoyDown}
        onPointerMove={onJoyMove}
        onPointerUp={onJoyUp}
        onPointerCancel={onJoyUp}
        className="pointer-events-auto absolute bottom-5 left-5 flex items-center justify-center rounded-full"
        style={{
          width: JOY_RADIUS * 2 + 24,
          height: JOY_RADIUS * 2 + 24,
          marginLeft: 'env(safe-area-inset-left, 0px)',
          marginBottom: 'env(safe-area-inset-bottom, 0px)',
          touchAction: 'none',
        }}
        aria-label="Joystick de movimento"
      >
        <div
          className={`relative flex items-center justify-center rounded-full border transition-colors ${
            knob.sprint
              ? 'border-amber-400 bg-amber-500/15'
              : knob.active
              ? 'border-white/45 bg-black/35'
              : 'border-white/25 bg-black/28'
          }`}
          style={{ width: JOY_RADIUS * 2, height: JOY_RADIUS * 2 }}
        >
          {/* Directional ticks */}
          <span className="absolute top-1.5 h-1.5 w-1.5 rounded-full bg-white/35" />
          <span className="absolute bottom-1.5 h-1.5 w-1.5 rounded-full bg-white/25" />
          <span className="absolute left-1.5 h-1.5 w-1.5 rounded-full bg-white/25" />
          <span className="absolute right-1.5 h-1.5 w-1.5 rounded-full bg-white/25" />

          {/* Auto-sprint label */}
          {knob.sprint && (
            <span className="absolute -top-5 text-[10px] font-semibold tracking-wider text-amber-300">
              CORRENDO
            </span>
          )}

          {/* Thumb Knob */}
          <div
            className={`h-11 w-11 rounded-full border shadow-lg transition-colors ${
              knob.sprint
                ? 'border-amber-300 bg-amber-400/80'
                : knob.active
                ? 'border-white/80 bg-white/45'
                : 'border-white/50 bg-white/25'
            }`}
            style={{
              transform: `translate(${knob.x}px, ${knob.y}px)`,
            }}
          />
        </div>
      </div>

      {/* Left-Side Secondary Fire Button (great for moving + aiming + shooting) */}
      <button
        onPointerDown={onFireSecondaryDown}
        onPointerUp={onFireSecondaryUp}
        onPointerCancel={onFireSecondaryUp}
        className={`pointer-events-auto absolute bottom-36 left-7 flex h-13 w-13 items-center justify-center rounded-full border active:scale-95 ${
          firingSecondary
            ? 'border-amber-300 bg-amber-500/85 text-stone-950'
            : 'border-white/30 bg-black/40 text-amber-300'
        }`}
        style={{
          marginLeft: 'env(safe-area-inset-left, 0px)',
          marginBottom: 'env(safe-area-inset-bottom, 0px)',
          touchAction: 'none',
        }}
        aria-label="Atirar (esquerda)"
      >
        <Flame className="h-5 w-5" />
      </button>

      {/* Right-Side Tactical Action Buttons */}
      <div
        className="pointer-events-none absolute bottom-5 right-5 flex items-end gap-2.5"
        style={{
          marginRight: 'env(safe-area-inset-right, 0px)',
          marginBottom: 'env(safe-area-inset-bottom, 0px)',
        }}
      >
        {/* Crouch + Jump stack */}
        <div className="flex flex-col gap-2.5 pb-1">
          <button
            onPointerDown={(e) => {
              e.stopPropagation();
              engineRef.current?.toggleTouchCrouch();
            }}
            className={`pointer-events-auto flex h-12 w-12 flex-col items-center justify-center rounded-full border text-[9px] font-semibold active:scale-95 ${
              hud.crouching
                ? 'border-amber-400 bg-amber-500/75 text-stone-950'
                : 'border-white/25 bg-black/45 text-stone-200'
            }`}
            aria-label="Agachar"
          >
            <ArrowDownToLine className="h-4 w-4" />
          </button>

          <button
            onPointerDown={(e) => {
              e.stopPropagation();
              engineRef.current?.triggerReload();
            }}
            className={`pointer-events-auto relative flex h-12 w-12 flex-col items-center justify-center overflow-hidden rounded-full border text-[9px] font-semibold active:scale-95 ${
              hud.reloading
                ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                : hud.ammo <= 5
                ? 'border-red-400/70 bg-red-950/55 text-red-200'
                : 'border-white/25 bg-black/45 text-stone-200'
            }`}
            aria-label="Recarregar"
          >
            <RotateCw className={`h-4 w-4 ${hud.reloading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Jump + ADS + Primary Fire */}
        <div className="flex flex-col items-center gap-2.5">
          <div className="flex items-center gap-2.5">
            <button
              onPointerDown={(e) => {
                e.stopPropagation();
                engineRef.current?.toggleTouchAds();
              }}
              className={`pointer-events-auto flex h-13 w-13 flex-col items-center justify-center rounded-full border active:scale-95 ${
                hud.ads
                  ? 'border-sky-300 bg-sky-500/80 text-stone-950'
                  : 'border-white/30 bg-black/45 text-stone-100'
              }`}
              aria-label="Mira óptica"
            >
              <Crosshair className="h-5 w-5" />
            </button>

            <button
              onPointerDown={(e) => {
                e.stopPropagation();
                engineRef.current?.triggerJump();
              }}
              className="pointer-events-auto flex h-13 w-13 items-center justify-center rounded-full border border-white/30 bg-black/45 text-stone-100 active:scale-95 active:bg-white/25"
              aria-label="Pular"
            >
              <ArrowUp className="h-5 w-5" />
            </button>
          </div>

          {/* Primary Fire Button (also allows drag aiming!) */}
          <button
            onPointerDown={onFirePrimaryDown}
            onPointerMove={onFirePrimaryMove}
            onPointerUp={onFirePrimaryUp}
            onPointerCancel={onFirePrimaryUp}
            className={`pointer-events-auto flex h-20 w-20 flex-col items-center justify-center rounded-full border-2 font-display tracking-wider shadow-lg transition-transform active:scale-95 ${
              firingPrimary
                ? 'border-amber-200 bg-amber-500 text-stone-950'
                : hud.targetUnderCrosshair
                ? 'border-red-400 bg-red-600/80 text-white'
                : 'border-amber-400/80 bg-amber-500/35 text-amber-100'
            }`}
            style={{ touchAction: 'none' }}
            aria-label="Atirar"
          >
            <Flame className="h-7 w-7 fill-current" />
            <span className="text-[10px] font-bold">ATIRAR</span>
          </button>
        </div>
      </div>
    </div>
  );
}
