import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        onClick={install}
        className={`flex items-center gap-2 border border-amber-400/70 bg-amber-500/15 font-medium text-amber-200 transition-colors hover:bg-amber-500/25 whitespace-nowrap ${
          compact ? 'px-3 py-1.5 text-[11px]' : 'px-4 py-3 text-xs'
        }`}
      >
        <Download className="h-3.5 w-3.5" />
        Instalar no Android
      </button>
    );
  }

  if (isAndroid || isIOS) {
    return (
      <>
        <button
          onClick={() => setShowGuide(true)}
          className={`flex items-center gap-2 border border-white/20 bg-black/45 font-medium text-stone-200 transition-colors hover:bg-black/70 whitespace-nowrap ${
            compact ? 'px-3 py-1.5 text-[11px]' : 'px-4 py-3 text-xs'
          }`}
        >
          <Smartphone className="h-3.5 w-3.5 text-amber-400" />
          Instalar App
        </button>

        {showGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
            <div className="relative w-full max-w-sm border border-white/15 bg-[#15181d] p-6 text-stone-100">
              <button
                onClick={() => setShowGuide(false)}
                className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center text-stone-400 hover:text-white"
                aria-label="Fechar"
              >
                <X className="h-4 w-4" />
              </button>
              <div className="flex items-center gap-2 text-amber-400">
                <Smartphone className="h-4 w-4" />
                <span className="text-xs font-medium tracking-[0.12em]">INSTALAÇÃO</span>
              </div>
              <h3 className="mt-1 font-display text-2xl font-bold">
                {isIOS ? 'Instalar no iPhone / iPad' : 'Instalar no Android'}
              </h3>
              {isIOS ? (
                <ol className="mt-3 space-y-2 text-xs leading-relaxed text-stone-300">
                  <li>1. Toque no botão <strong className="text-white">Compartilhar</strong> do Safari.</li>
                  <li>2. Role para baixo e toque em <strong className="text-white">Adicionar à Tela de Início</strong>.</li>
                  <li>3. Abra o <strong className="text-white">IRONFALL</strong> direto pela tela inicial em tela cheia.</li>
                </ol>
              ) : (
                <ol className="mt-3 space-y-2 text-xs leading-relaxed text-stone-300">
                  <li>1. No Chrome, toque no menu <strong className="text-white">⋮</strong> no canto superior direito.</li>
                  <li>2. Selecione <strong className="text-white">Instalar aplicativo</strong> ou <strong className="text-white">Adicionar à tela inicial</strong>.</li>
                  <li>3. O jogo abrirá em <strong className="text-white">tela cheia na horizontal</strong>, como um app nativo.</li>
                </ol>
              )}
              <button
                onClick={() => setShowGuide(false)}
                className="mt-5 w-full bg-amber-500 py-2.5 text-xs font-semibold text-stone-950 hover:bg-amber-400"
              >
                Entendi
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
