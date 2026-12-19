import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="pointer-events-none fixed left-1/2 top-2 z-50 flex -translate-x-1/2 items-center gap-1.5 border border-amber-400/50 bg-[#15181d]/92 px-3 py-1 text-[11px] font-medium text-amber-200">
      <WifiOff className="h-3 w-3" />
      <span>Modo offline — rodando localmente</span>
    </div>
  );
}
