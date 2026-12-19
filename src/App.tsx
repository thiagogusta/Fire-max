import { useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Eye,
  EyeOff,
  Gamepad2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Smartphone,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { MobileControls } from './components/MobileControls';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { TacticalMinimap } from './components/TacticalMinimap';
import { AI_STATE_COLORS, AI_STATE_LABELS } from './game/aiCoordinator';
import { IronfallEngine } from './game/engine';
import type { Difficulty, HudSnapshot, MinimapObstacle, WeaponId } from './game/types';
import { WEAPON_ORDER, WEAPON_SPECS } from './game/weapons';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  difficulty: 'normal',
  pointerLocked: false,
  hp: 100,
  maxHp: 100,
  armor: 60,
  maxArmor: 60,
  weaponId: 'rifle',
  weaponName: 'AR-77 Vanguard',
  weaponSlot: 1,
  ammo: 30,
  magSize: 30,
  reserve: 120,
  reloading: false,
  reloadProgress: 0,
  ads: false,
  sprinting: false,
  crouching: false,
  spreadVisual: 0.02,
  hitMarker: 'none',
  damageIndicatorAngle: null,
  damageFlash: 0,
  wave: 1,
  enemiesAlive: 5,
  enemiesTotal: 5,
  score: 0,
  kills: 0,
  headshots: 0,
  shotsFired: 0,
  shotsHit: 0,
  bestScore: 0,
  bestWave: 1,
  waveBannerTimer: 0,
  aiDebug: false,
  muted: false,
  aiAlertLevel: 'calm',
  aiStateCounts: {},
  radioCallouts: [],
  killFeed: [],
  playerX: 0,
  playerZ: 31,
  playerYaw: 0,
  minimapRobots: [],
  minimapSupplies: [],
  isTouchDevice: false,
  touchControlsEnabled: false,
  touchSensitivity: 1.0,
  autoFire: true,
  gyroEnabled: false,
  gyroAvailable: false,
  isFullscreen: false,
  targetUnderCrosshair: false,
};

const DIFFICULTIES: Array<{ id: Difficulty; label: string }> = [
  { id: 'normal', label: 'Normal' },
  { id: 'veterano', label: 'Veterano' },
  { id: 'elite', label: 'Elite' },
];

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<IronfallEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [mapData, setMapData] = useState<{ obs: MinimapObstacle[]; halfSize: number }>({
    obs: [],
    halfSize: 44,
  });
  const [isPortrait, setIsPortrait] = useState(false);
  const [dismissRotate, setDismissRotate] = useState(false);

  useEffect(() => {
    const checkOrientation = () => {
      setIsPortrait(window.innerHeight > window.innerWidth && window.innerWidth < 900);
    };
    checkOrientation();
    window.addEventListener('resize', checkOrientation);
    window.addEventListener('orientationchange', checkOrientation);
    return () => {
      window.removeEventListener('resize', checkOrientation);
      window.removeEventListener('orientationchange', checkOrientation);
    };
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new IronfallEngine(
      container,
      (snap) => setHud(snap),
      (obs, halfSize) => setMapData({ obs, halfSize })
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const accuracy = hud.shotsFired > 0 ? Math.round((hud.shotsHit / hud.shotsFired) * 100) : 0;
  const crosshairGap = Math.round(7 + hud.spreadVisual * 340);
  const touchHud = hud.touchControlsEnabled;

  const alertText =
    hud.aiAlertLevel === 'combat' ? 'Combate' : hud.aiAlertLevel === 'alert' ? 'Alerta' : 'Patrulha';

  const handleSelectWeapon = (id: WeaponId) => {
    engineRef.current?.switchWeapon(id);
  };

  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden bg-[#16181c] text-stone-100">
      <OfflineIndicator />

      {/* Isolated WebGL mount container */}
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />

      {/* Sniper scope overlay when aiming down sights with SR-40 */}
      {hud.phase === 'playing' && hud.weaponId === 'sniper' && hud.ads && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <div
            className="h-full w-full"
            style={{
              background:
                'radial-gradient(circle, transparent 22%, rgba(8,10,12,0.92) 34%, rgba(6,8,10,0.98) 100%)',
            }}
          />
          <div className="absolute h-[1px] w-[42vh] bg-sky-300/75" />
          <div className="absolute h-[42vh] w-[1px] bg-sky-300/75" />
          <div className="absolute h-14 w-14 rounded-full border border-sky-300/45" />
        </div>
      )}

      {/* Damage screen edge flash */}
      {hud.damageFlash > 0.02 && hud.phase === 'playing' && (
        <div
          className="pointer-events-none absolute inset-0 z-10"
          style={{
            background: `radial-gradient(circle, transparent 42%, rgba(190, 38, 28, ${hud.damageFlash * 0.52}) 100%)`,
          }}
        />
      )}

      {/* Portrait Rotate Hint (Android mobile during gameplay) */}
      {touchHud && isPortrait && !dismissRotate && (hud.phase === 'playing' || hud.phase === 'wave_clear') && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-[#0c0e12]/94 p-6 text-center">
          <Smartphone className="mb-3 h-12 w-12 rotate-90 text-amber-400" />
          <h2 className="font-display text-3xl font-bold text-stone-50">Gire o Celular</h2>
          <p className="mt-2 max-w-xs text-xs leading-relaxed text-stone-300">
            Para a melhor experiência com joystick e mira por toque, jogue com o Android na horizontal.
          </p>
          <div className="mt-5 flex gap-2.5">
            <button
              onClick={() => engineRef.current?.toggleFullscreen()}
              className="bg-amber-500 px-5 py-2.5 text-xs font-semibold text-stone-950"
            >
              Tela Cheia Horizontal
            </button>
            <button
              onClick={() => setDismissRotate(true)}
              className="border border-white/20 px-4 py-2.5 text-xs text-stone-200"
            >
              Continuar Assim
            </button>
          </div>
        </div>
      )}

      {/* ================= TITLE SCREEN ================= */}
      {hud.phase === 'title' && (
        <div
          className="safe-area-hud pointer-events-auto absolute inset-0 z-20 flex flex-col justify-between overflow-y-auto p-5 sm:p-7 md:p-12 touch-pan-y"
          style={{
            background:
              'linear-gradient(90deg, rgba(14,16,20,0.86) 0%, rgba(14,16,20,0.46) 52%, rgba(14,16,20,0.16) 100%)',
          }}
        >
          {/* Top quiet line */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="font-display text-xl font-semibold tracking-[0.18em] text-stone-100 whitespace-nowrap">
                IRONFALL
              </div>
              <span className="border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium tracking-wider text-amber-300">
                ANDROID
              </span>
            </div>

            <div className="flex items-center gap-2 sm:gap-3 text-xs text-stone-300 font-mono-tab">
              <span className="hidden sm:inline">Recorde {hud.bestScore}</span>
              <span className="hidden sm:inline" aria-hidden="true">·</span>
              <span className="hidden sm:inline">Onda {hud.bestWave}</span>
              <PWAInstallButton compact />
              <button
                onClick={() => engineRef.current?.toggleFullscreen()}
                className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center border border-white/15 bg-black/45 text-stone-200 transition-colors hover:bg-black/70"
                title="Tela cheia"
                aria-label="Tela cheia"
              >
                {hud.isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </button>
              <button
                onClick={() => engineRef.current?.toggleMute()}
                className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center border border-white/15 bg-black/45 text-stone-200 transition-colors hover:bg-black/70"
                title={hud.muted ? 'Ativar som' : 'Silenciar'}
                aria-label={hud.muted ? 'Ativar som' : 'Silenciar'}
              >
                {hud.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Main Left Focal Block */}
          <div className="my-3 max-w-lg">
            <p className="mb-1.5 sm:mb-3 text-[11px] sm:text-xs font-medium tracking-[0.16em] text-amber-400">
              Combate Tático 3D · Esquadrões de Robôs IA
            </p>
            <h1
              className="font-display text-4xl sm:text-5xl md:text-7xl font-bold leading-[0.94] tracking-tight text-stone-50"
              style={{ textWrap: 'balance' }}
            >
              Aço, Cobertura e Flanqueamento
            </h1>
            <p className="mt-2 sm:mt-4 text-xs sm:text-sm leading-relaxed text-stone-200/90 md:text-[15px]">
              Enfrente unidades autônomas que patrulham o complexo industrial, buscam proteção sob fogo e coordenam supressão e flancos em tempo real.
            </p>

            {/* Difficulty selector */}
            <div className="mt-4 sm:mt-6 flex flex-wrap items-center gap-2">
              <div className="flex w-fit items-center gap-1 border border-white/10 bg-black/45 p-1">
                {DIFFICULTIES.map((d) => (
                  <button
                    key={d.id}
                    onClick={() => engineRef.current?.setDifficulty(d.id)}
                    className={`px-3 sm:px-4 py-1.5 sm:py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                      hud.difficulty === d.id
                        ? 'bg-amber-500 text-stone-950'
                        : 'text-stone-300 hover:text-white'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>

              <button
                onClick={() => engineRef.current?.toggleTouchControls()}
                className={`flex items-center gap-1.5 border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  hud.touchControlsEnabled
                    ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
                    : 'border-white/20 bg-black/45 text-stone-200 hover:bg-black/65'
                }`}
              >
                <Gamepad2 className="h-3.5 w-3.5" />
                Toque: {hud.touchControlsEnabled ? 'Ligado' : 'Desligado'}
              </button>
            </div>

            <div className="mt-3.5 sm:mt-5 flex flex-wrap items-center gap-2.5 sm:gap-3">
              <button
                onClick={() => engineRef.current?.startGame()}
                className="flex items-center gap-2 bg-amber-500 px-6 sm:px-8 py-3 sm:py-3.5 text-sm font-semibold text-stone-950 transition-colors hover:bg-amber-400 whitespace-nowrap"
              >
                <Play className="h-4 w-4 fill-current" />
                Jogar
              </button>
              <button
                onClick={() => engineRef.current?.toggleAiDebug()}
                className={`flex items-center gap-2 border px-4 sm:px-5 py-3 sm:py-3.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  hud.aiDebug
                    ? 'border-amber-400/70 bg-amber-500/20 text-amber-200'
                    : 'border-white/20 bg-black/45 text-stone-200 hover:bg-black/65'
                }`}
              >
                {hud.aiDebug ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                Visor IA: {hud.aiDebug ? 'ON' : 'OFF'}
              </button>
              <PWAInstallButton />
            </div>
          </div>

          {/* Compact bottom controls line */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-white/10 pt-3 text-[11px] sm:text-xs text-stone-300">
            {hud.touchControlsEnabled ? (
              <>
                <span><strong className="text-stone-100">Joystick</strong> Mover / Correr</span>
                <span><strong className="text-stone-100">Tela Direita</strong> Mirar</span>
                <span><strong className="text-stone-100">Botão Atirar</strong> Arrastar p/ ajustar mira</span>
                <span><strong className="text-stone-100">Tiro Auto</strong> {hud.autoFire ? 'Ativo' : 'Off'}</span>
                <span><strong className="text-stone-100">Recorde</strong> {hud.bestScore}</span>
              </>
            ) : (
              <>
                <span><strong className="text-stone-100">WASD</strong> Mover</span>
                <span><strong className="text-stone-100">Mouse</strong> Mirar / Atirar</span>
                <span><strong className="text-stone-100">Botão Direito</strong> Mira Óptica</span>
                <span><strong className="text-stone-100">Shift</strong> Correr</span>
                <span><strong className="text-stone-100">C</strong> Agachar</span>
                <span><strong className="text-stone-100">R</strong> Recarregar</span>
                <span><strong className="text-stone-100">1–4</strong> Armas</span>
                <span><strong className="text-stone-100">T</strong> Visor da IA</span>
              </>
            )}
          </div>
        </div>
      )}

      {/* ================= ACTIVE GAMEPLAY HUD ================= */}
      {(hud.phase === 'playing' || hud.phase === 'wave_clear') && (
        <div className="safe-area-hud pointer-events-none absolute inset-0 z-20">
          {/* Top-Left: Wave, Score & Live Squad AI Radio */}
          <div
            className={`absolute flex flex-col gap-1.5 ${
              touchHud ? 'left-3 top-2.5' : 'left-5 top-5 gap-2'
            }`}
            style={touchHud ? { marginLeft: 'env(safe-area-inset-left, 0px)', marginTop: 'env(safe-area-inset-top, 0px)' } : undefined}
          >
            <div
              className={`flex items-center border border-white/12 bg-[#0f1216]/82 ${
                touchHud ? 'gap-2.5 px-2.5 py-1.5 text-[10px]' : 'gap-4 px-4 py-2.5 text-xs'
              }`}
            >
              <div>
                <div className="text-[10px] text-stone-400">Onda</div>
                <div className={`font-mono-tab font-semibold leading-tight text-stone-50 ${touchHud ? 'text-sm' : 'text-lg'}`}>
                  {hud.wave}
                </div>
              </div>
              <div className="h-6 w-[1px] bg-white/12" />
              <div>
                <div className="text-[10px] text-stone-400">Robôs</div>
                <div className={`font-mono-tab font-semibold leading-tight text-amber-400 ${touchHud ? 'text-sm' : 'text-lg'}`}>
                  {hud.enemiesAlive}/{hud.enemiesTotal}
                </div>
              </div>
              <div className="h-6 w-[1px] bg-white/12" />
              <div>
                <div className="text-[10px] text-stone-400">Pts</div>
                <div className={`font-mono-tab font-semibold leading-tight text-stone-50 ${touchHud ? 'text-sm' : 'text-lg'}`}>
                  {hud.score}
                </div>
              </div>
            </div>

            {/* Live AI Tactical Radio Feed (compact on mobile) */}
            {hud.radioCallouts.length > 0 && !touchHud && (
              <div className="max-w-[320px] border border-white/10 bg-[#0f1216]/76 px-3 py-2 text-[11px] leading-snug text-stone-200">
                <div className="flex items-center gap-1.5 font-medium text-amber-400">
                  <span>{hud.radioCallouts[0].speaker}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-stone-400">{alertText}</span>
                </div>
                <div className="mt-0.5 text-stone-100">{hud.radioCallouts[0].message}</div>
              </div>
            )}

            {/* Killfeed */}
            {hud.killFeed.length > 0 && (
              <div className="flex flex-col gap-1">
                {hud.killFeed.slice(0, touchHud ? 1 : 2).map((k) => (
                  <div
                    key={k.id}
                    className="w-fit bg-[#0f1216]/72 px-2 py-0.5 text-[10px] sm:text-[11px] text-stone-300"
                  >
                    <span className="text-amber-300">{k.target}</span>
                    <span className="mx-1 text-stone-500">·</span>
                    <span>{k.headshot ? 'Cabeça' : k.weapon}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Mobile Top-Center: Compact Vitals, Ammo & Weapon Switcher (keeps bottom corners clear for thumbs!) */}
          {touchHud ? (
            <div
              className="pointer-events-auto absolute left-1/2 top-2.5 flex -translate-x-1/2 flex-col items-center gap-1.5"
              style={{ marginTop: 'env(safe-area-inset-top, 0px)' }}
            >
              <div className="flex items-center gap-2.5 border border-white/12 bg-[#0f1216]/82 px-3 py-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-stone-400">HP</span>
                  <div className="h-1.5 w-14 bg-white/15">
                    <div
                      className={`h-full ${hud.hp <= 30 ? 'bg-red-500' : 'bg-stone-100'}`}
                      style={{ width: `${Math.max(0, (hud.hp / hud.maxHp) * 100)}%` }}
                    />
                  </div>
                  <span className={`font-mono-tab text-xs font-semibold ${hud.hp <= 30 ? 'text-red-400' : 'text-stone-50'}`}>
                    {hud.hp}
                  </span>
                </div>

                <div className="h-3.5 w-[1px] bg-white/15" />

                <div className="flex items-center gap-1">
                  <Shield className="h-3 w-3 text-sky-300" />
                  <span className="font-mono-tab text-xs font-semibold text-sky-200">{hud.armor}</span>
                </div>

                <div className="h-3.5 w-[1px] bg-white/15" />

                <div className="flex items-baseline gap-1 font-mono-tab">
                  <span className={`text-sm font-semibold leading-none ${hud.ammo <= 5 ? 'text-red-400' : 'text-amber-300'}`}>
                    {hud.reloading ? '..' : hud.ammo}
                  </span>
                  <span className="text-[10px] text-stone-400">/{hud.reserve}</span>
                </div>
              </div>

              {/* Quick Weapon Tabs */}
              <div className="flex items-center gap-1">
                {WEAPON_ORDER.map((id) => {
                  const s = WEAPON_SPECS[id];
                  const active = hud.weaponId === id;
                  return (
                    <button
                      key={id}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        handleSelectWeapon(id);
                      }}
                      className={`border px-2 py-1 text-[10px] font-mono-tab whitespace-nowrap active:scale-95 ${
                        active
                          ? 'border-amber-400 bg-amber-500 font-semibold text-stone-950'
                          : 'border-white/15 bg-[#0f1216]/78 text-stone-300'
                      }`}
                    >
                      {s.name.split(' ')[0]}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            /* Desktop Top-Center: AI Tactical State Distribution */
            <div className="absolute left-1/2 top-5 hidden -translate-x-1/2 items-center gap-3 border border-white/10 bg-[#0f1216]/78 px-4 py-1.5 text-[11px] text-stone-200 md:flex">
              <span className="text-stone-400">IA:</span>
              {Object.entries(hud.aiStateCounts).map(([state, count]) => {
                const color =
                  '#' +
                  (AI_STATE_COLORS[state as keyof typeof AI_STATE_COLORS] ?? 0xffffff)
                    .toString(16)
                    .padStart(6, '0');
                return (
                  <span key={state} className="flex items-center gap-1.5 whitespace-nowrap font-mono-tab">
                    <span
                      className="inline-block h-2 w-2"
                      style={{ backgroundColor: color }}
                      aria-hidden="true"
                    />
                    <span>{AI_STATE_LABELS[state as keyof typeof AI_STATE_LABELS] ?? state}</span>
                    <strong className="text-white">{count}</strong>
                  </span>
                );
              })}
            </div>
          )}

          {/* Top-Right: Live Minimap + Quick Actions */}
          <div
            className={`pointer-events-auto absolute flex flex-col items-end ${
              touchHud ? 'right-3 top-2.5 gap-1.5' : 'right-5 top-5 gap-2'
            }`}
            style={touchHud ? { marginRight: 'env(safe-area-inset-right, 0px)', marginTop: 'env(safe-area-inset-top, 0px)' } : undefined}
          >
            <TacticalMinimap
              obstacles={mapData.obs}
              halfSize={mapData.halfSize}
              playerX={hud.playerX}
              playerZ={hud.playerZ}
              playerYaw={hud.playerYaw}
              robots={hud.minimapRobots}
              supplies={hud.minimapSupplies}
              size={touchHud ? 92 : 148}
            />
            <div className="flex items-center gap-1">
              <button
                onClick={() => engineRef.current?.toggleAiDebug()}
                className={`flex h-7 items-center gap-1 border px-2 text-[10px] font-medium transition-colors ${
                  hud.aiDebug
                    ? 'border-amber-400/70 bg-amber-500/25 text-amber-200'
                    : 'border-white/15 bg-[#0f1216]/80 text-stone-300 hover:text-white'
                }`}
                title="Alternar visualização das rotas e coberturas da IA"
              >
                {hud.aiDebug ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                {touchHud ? 'IA' : 'IA (T)'}
              </button>
              <button
                onClick={() => engineRef.current?.toggleFullscreen()}
                className="flex h-7 w-7 items-center justify-center border border-white/15 bg-[#0f1216]/80 text-stone-300 hover:text-white"
                aria-label="Tela cheia"
              >
                {hud.isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              </button>
              <button
                onClick={() => engineRef.current?.toggleMute()}
                className="flex h-7 w-7 items-center justify-center border border-white/15 bg-[#0f1216]/80 text-stone-300 hover:text-white"
                aria-label={hud.muted ? 'Ativar som' : 'Silenciar'}
              >
                {hud.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
              </button>
              <button
                onClick={() => engineRef.current?.pauseGame()}
                className="flex h-7 w-7 items-center justify-center border border-white/15 bg-[#0f1216]/80 text-stone-300 hover:text-white"
                aria-label="Pausar"
              >
                <Pause className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Center Dynamic Crosshair & Hitmarker */}
          {!(hud.weaponId === 'sniper' && hud.ads) && (
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
              {/* Center dot (turns red when target locked on touch devices) */}
              <div
                className={`h-1.5 w-1.5 rounded-full transition-colors ${
                  hud.targetUnderCrosshair ? 'bg-red-500 scale-125' : 'bg-amber-300/90'
                }`}
              />
              {/* 4 responsive crosshair ticks */}
              <div
                className={`absolute left-1/2 h-2.5 w-[2px] -translate-x-1/2 ${hud.targetUnderCrosshair ? 'bg-red-400' : 'bg-white/90'}`}
                style={{ bottom: crosshairGap }}
              />
              <div
                className={`absolute left-1/2 h-2.5 w-[2px] -translate-x-1/2 ${hud.targetUnderCrosshair ? 'bg-red-400' : 'bg-white/90'}`}
                style={{ top: crosshairGap }}
              />
              <div
                className={`absolute top-1/2 h-[2px] w-2.5 -translate-y-1/2 ${hud.targetUnderCrosshair ? 'bg-red-400' : 'bg-white/90'}`}
                style={{ right: crosshairGap }}
              />
              <div
                className={`absolute top-1/2 h-[2px] w-2.5 -translate-y-1/2 ${hud.targetUnderCrosshair ? 'bg-red-400' : 'bg-white/90'}`}
                style={{ left: crosshairGap }}
              />

              {/* Hitmarker X */}
              {hud.hitMarker !== 'none' && (
                <div
                  className={`absolute left-1/2 top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 ${
                    hud.hitMarker === 'kill'
                      ? 'text-red-500'
                      : hud.hitMarker === 'headshot'
                      ? 'text-amber-400'
                      : 'text-white'
                  }`}
                >
                  <Crosshair className="h-6 w-6 rotate-45 stroke-[2.5]" />
                </div>
              )}

              {/* Reload progress bar under crosshair */}
              {hud.reloading && (
                <div className="absolute left-1/2 top-9 h-1 w-16 -translate-x-1/2 bg-black/60">
                  <div
                    className="h-full bg-amber-400"
                    style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }}
                  />
                </div>
              )}
            </div>
          )}

          {/* Directional damage indicator arc */}
          {hud.damageIndicatorAngle !== null && (
            <div
              className="absolute left-1/2 top-1/2 h-32 w-32 sm:h-36 sm:w-36 -translate-x-1/2 -translate-y-1/2"
              style={{
                transform: `translate(-50%, -50%) rotate(${-hud.damageIndicatorAngle}rad)`,
              }}
            >
              <div className="mx-auto h-2 w-12 bg-red-500/85" />
            </div>
          )}

          {/* Wave transition banner */}
          {(hud.phase === 'wave_clear' || hud.waveBannerTimer > 0) && (
            <div className="absolute left-1/2 top-20 sm:top-24 -translate-x-1/2 border border-amber-400/40 bg-[#0f1216]/88 px-5 py-2 text-center whitespace-nowrap">
              <div className="font-display text-xl sm:text-2xl font-bold tracking-wider text-amber-400">
                {hud.phase === 'wave_clear' ? `Onda ${hud.wave} Concluída` : `Onda ${hud.wave}`}
              </div>
              <div className="text-[10px] sm:text-[11px] text-stone-300">
                {hud.phase === 'wave_clear'
                  ? 'Vida e colete restaurados · Próximo esquadrão'
                  : 'Esquadrão inimigo posicionado no perímetro'}
              </div>
            </div>
          )}

          {/* Desktop Only: Click-to-aim reminder */}
          {!touchHud && !hud.pointerLocked && hud.phase === 'playing' && (
            <div className="absolute bottom-28 left-1/2 -translate-x-1/2 border border-white/10 bg-[#0f1216]/78 px-3.5 py-1.5 text-[11px] text-stone-200 whitespace-nowrap">
              Clique na tela para travar a mira (ou arraste o mouse)
            </div>
          )}

          {/* Desktop Bottom-Left: Health & Armor */}
          {!touchHud && (
            <div className="absolute bottom-5 left-5 w-64 border border-white/12 bg-[#0f1216]/84 px-4 py-3">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 text-sky-300">
                  <Shield className="h-3.5 w-3.5" />
                  Colete
                </span>
                <span className="font-mono-tab font-semibold text-sky-200">{hud.armor}</span>
              </div>
              <div className="mt-1 h-1.5 w-full bg-white/10">
                <div
                  className="h-full bg-sky-400 transition-[width] duration-100"
                  style={{ width: `${Math.max(0, (hud.armor / hud.maxArmor) * 100)}%` }}
                />
              </div>

              <div className="mt-2.5 flex items-baseline justify-between">
                <span className="text-xs text-stone-300">Vida</span>
                <span
                  className={`font-mono-tab text-2xl font-semibold leading-none ${
                    hud.hp <= 30 ? 'text-red-400' : 'text-stone-50'
                  }`}
                >
                  {hud.hp}
                </span>
              </div>
              <div className="mt-1.5 h-2 w-full bg-white/10">
                <div
                  className={`h-full transition-[width] duration-100 ${
                    hud.hp <= 30 ? 'bg-red-500' : 'bg-stone-100'
                  }`}
                  style={{ width: `${Math.max(0, (hud.hp / hud.maxHp) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {/* Desktop Bottom-Right: Equipped Weapon & Ammo */}
          {!touchHud && (
            <div className="pointer-events-auto absolute bottom-5 right-5 flex flex-col items-end gap-2">
              <div className="min-w-[220px] border border-white/12 bg-[#0f1216]/84 px-4 py-3 text-right">
                <div className="text-[11px] font-medium text-amber-400">{hud.weaponName}</div>
                <div className="mt-0.5 flex items-baseline justify-end gap-2 font-mono-tab">
                  <span
                    className={`text-3xl font-semibold leading-none ${
                      hud.ammo <= 5 ? 'text-red-400' : 'text-stone-50'
                    }`}
                  >
                    {hud.reloading ? '...' : hud.ammo}
                  </span>
                  <span className="text-sm text-stone-400">/ {hud.reserve}</span>
                </div>
              </div>

              <div className="flex items-center gap-1">
                {WEAPON_ORDER.map((id) => {
                  const s = WEAPON_SPECS[id];
                  const active = hud.weaponId === id;
                  return (
                    <button
                      key={id}
                      onClick={() => handleSelectWeapon(id)}
                      className={`border px-2.5 py-1.5 text-[11px] font-mono-tab transition-colors whitespace-nowrap ${
                        active
                          ? 'border-amber-400 bg-amber-500 font-semibold text-stone-950'
                          : 'border-white/12 bg-[#0f1216]/78 text-stone-300 hover:text-white'
                      }`}
                    >
                      {s.slot}. {s.name.split(' ')[0]}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Android Multi-Touch Overlay Controls */}
          {touchHud && <MobileControls engineRef={engineRef} hud={hud} />}
        </div>
      )}

      {/* ================= PAUSE OVERLAY ================= */}
      {hud.phase === 'paused' && (
        <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center overflow-y-auto bg-[#0c0e12]/82 p-4 sm:p-6 touch-pan-y">
          <div className="w-full max-w-md border border-white/15 bg-[#15181d] p-5 sm:p-7">
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-stone-50">Jogo Pausado</h2>
            <p className="mt-1 text-xs text-stone-400">
              Onda {hud.wave} · {hud.kills} eliminações · {hud.score} pontos
            </p>

            {/* Android / Touch Controls Tuning */}
            <div className="mt-4 space-y-2.5 border-y border-white/10 py-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-stone-300">Controles por Toque</span>
                <button
                  onClick={() => engineRef.current?.toggleTouchControls()}
                  className={`border px-3 py-1 text-[11px] font-medium ${
                    hud.touchControlsEnabled
                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                      : 'border-white/15 text-stone-300'
                  }`}
                >
                  {hud.touchControlsEnabled ? 'Ligado' : 'Desligado'}
                </button>
              </div>

              {hud.touchControlsEnabled && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-stone-300">Tiro Automático na Mira</span>
                    <button
                      onClick={() => engineRef.current?.setAutoFire(!hud.autoFire)}
                      className={`border px-3 py-1 text-[11px] font-medium ${
                        hud.autoFire
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                          : 'border-white/15 text-stone-300'
                      }`}
                    >
                      {hud.autoFire ? 'Ligado' : 'Desligado'}
                    </button>
                  </div>

                  {hud.gyroAvailable && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-stone-300">Mira por Giroscópio</span>
                      <button
                        onClick={() => engineRef.current?.toggleGyro()}
                        className={`border px-3 py-1 text-[11px] font-medium ${
                          hud.gyroEnabled
                            ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                            : 'border-white/15 text-stone-300'
                        }`}
                      >
                        {hud.gyroEnabled ? 'Ligado' : 'Desligado'}
                      </button>
                    </div>
                  )}

                  <div>
                    <div className="mb-1 flex items-center justify-between text-stone-300">
                      <span>Sensibilidade da Mira</span>
                      <span className="font-mono-tab text-amber-300">
                        {Math.round(hud.touchSensitivity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.4}
                      max={2.2}
                      step={0.1}
                      value={hud.touchSensitivity}
                      onChange={(e) => engineRef.current?.setTouchSensitivity(parseFloat(e.target.value))}
                      className="w-full accent-amber-500"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="mt-4 flex flex-col gap-2">
              <button
                onClick={() => engineRef.current?.resumeGame()}
                className="flex w-full items-center justify-center gap-2 bg-amber-500 py-3 text-sm font-semibold text-stone-950 hover:bg-amber-400"
              >
                <Play className="h-4 w-4 fill-current" />
                Continuar
              </button>
              <button
                onClick={() => engineRef.current?.toggleAiDebug()}
                className="flex w-full items-center justify-center gap-2 border border-white/15 bg-black/30 py-2 text-xs font-medium text-stone-200 hover:bg-black/50"
              >
                {hud.aiDebug ? <Eye className="h-4 w-4 text-amber-400" /> : <EyeOff className="h-4 w-4" />}
                Visualização da IA: {hud.aiDebug ? 'Ligada' : 'Desligada'}
              </button>
              <button
                onClick={() => engineRef.current?.startGame()}
                className="flex w-full items-center justify-center gap-2 border border-white/15 py-2 text-xs font-medium text-stone-300 hover:text-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reiniciar Operação
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= GAME OVER OVERLAY ================= */}
      {hud.phase === 'gameover' && (
        <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center overflow-y-auto bg-[#0c0e12]/84 p-4 sm:p-6">
          <div className="w-full max-w-md border border-white/15 bg-[#15181d] p-5 sm:p-7">
            <p className="text-xs font-medium tracking-[0.14em] text-red-400">Fim de Combate</p>
            <h2 className="mt-1 font-display text-4xl sm:text-5xl font-bold text-stone-50">Unidade Abatida</h2>

            <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 border-y border-white/10 py-4 text-xs">
              <div>
                <div className="text-stone-400">Pontuação</div>
                <div className="font-mono-tab text-2xl font-semibold text-amber-400">{hud.score}</div>
              </div>
              <div>
                <div className="text-stone-400">Recorde</div>
                <div className="font-mono-tab text-2xl font-semibold text-stone-100">{hud.bestScore}</div>
              </div>
              <div>
                <div className="text-stone-400">Eliminações</div>
                <div className="font-mono-tab text-lg font-semibold text-stone-100">{hud.kills}</div>
              </div>
              <div>
                <div className="text-stone-400">Tiros na Cabeça</div>
                <div className="font-mono-tab text-lg font-semibold text-stone-100">{hud.headshots}</div>
              </div>
              <div>
                <div className="text-stone-400">Precisão</div>
                <div className="font-mono-tab text-lg font-semibold text-stone-100">{accuracy}%</div>
              </div>
              <div>
                <div className="text-stone-400">Onda Alcançada</div>
                <div className="font-mono-tab text-lg font-semibold text-stone-100">{hud.wave}</div>
              </div>
            </div>

            <button
              onClick={() => engineRef.current?.startGame()}
              className="mt-5 flex w-full items-center justify-center gap-2 bg-amber-500 py-3.5 text-sm font-semibold text-stone-950 hover:bg-amber-400"
            >
              <RotateCcw className="h-4 w-4" />
              Jogar Novamente
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
