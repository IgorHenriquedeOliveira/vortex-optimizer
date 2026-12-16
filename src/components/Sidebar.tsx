import React from 'react';
import {
  Home,
  Zap,
  Crosshair,
  Gauge,
  HardDrive,
  Cpu,
  History,
  Lock,
  RotateCcw,
  type LucideIcon,
} from 'lucide-react';
import type { BackupSnapshot, ModuleId, SaasTier } from '../types/vortex';

interface SidebarProps {
  activeModule: ModuleId;
  onSelectModule: (id: ModuleId) => void;
  boostEngaged: boolean;
  tier: SaasTier;
  latestBackup: BackupSnapshot | null;
  onRestoreDefaults: () => void;
  onOpenProModal: () => void;
  restoring: boolean;
}

interface NavGroup {
  heading: string;
  items: { id: ModuleId; label: string; icon: LucideIcon }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    heading: 'GERAL',
    items: [{ id: 'dashboard', label: 'Central de Comando', icon: Home }],
  },
  {
    heading: 'DESEMPENHO',
    items: [
      { id: 'optimizer', label: 'Kernel & FPS', icon: Zap },
      { id: 'inputlag', label: 'Input Lag & Rede', icon: Crosshair },
      { id: 'benchmarks', label: 'Testes & Diagnóstico', icon: Gauge },
    ],
  },
  {
    heading: 'SISTEMA',
    items: [
      { id: 'cleaner', label: 'Limpeza Profunda', icon: HardDrive },
      { id: 'drivers', label: 'Drivers & Runtimes', icon: Cpu },
    ],
  },
  {
    heading: 'SEGURANÇA',
    items: [{ id: 'safety', label: 'Cofre & Perfis', icon: History }],
  },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeModule,
  onSelectModule,
  boostEngaged,
  tier,
  latestBackup,
  onRestoreDefaults,
  onOpenProModal,
  restoring,
}) => {
  return (
    <aside className="w-[224px] shrink-0 bg-[#111317] border-r border-[#22262F] flex flex-col justify-between select-none">
      <div className="p-3 space-y-4 overflow-y-auto">
        {NAV_GROUPS.map((group) => (
          <div key={group.heading} className="space-y-1">
            <div className="px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.09em] text-[#565D6D]">
              {group.heading}
            </div>
            <nav className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    data-module-id={item.id}
                    onClick={() => onSelectModule(item.id)}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-left transition-colors border ${
                      active
                        ? 'bg-[#181B20] text-[#F3F4F6] border-[#22262F] border-l-2 border-l-[#10B981]'
                        : 'text-[#8B92A0] border-transparent hover:bg-[#181B20]/70 hover:text-[#F3F4F6]'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${active ? 'text-[#10B981]' : 'text-[#565D6D]'}`}
                      strokeWidth={1.5}
                    />
                    <span className="text-[13px] font-medium truncate flex-1">{item.label}</span>
                    {item.id === 'dashboard' && boostEngaged && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        ))}

        {/* Conta & Licença */}
        <div className="space-y-1">
          <div className="px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.09em] text-[#565D6D]">
            CONTA
          </div>
          <button
            onClick={onOpenProModal}
            className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-left text-[#8B92A0] border border-transparent hover:bg-[#181B20]/70 hover:text-[#F3F4F6] transition-colors"
          >
            <Lock className="w-4 h-4 shrink-0 text-[#565D6D]" strokeWidth={1.5} />
            <span className="text-[13px] font-medium truncate flex-1">Licença</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[9px] font-telemetry border ${
                tier === 'PRO'
                  ? 'bg-[#10B981]/10 text-[#10B981] border-[#10B981]/35'
                  : 'bg-[#181B20] text-[#8B92A0] border-[#22262F]'
              }`}
            >
              {tier === 'PRO' ? 'PRO' : 'GRÁTIS'}
            </span>
          </button>
        </div>
      </div>

      {/* Rodapé de Segurança */}
      <div className="p-3 border-t border-[#22262F] bg-[#0A0B0E]/80 space-y-2">
        <div className="flex items-center justify-between text-[11px]">
          <div className="flex items-center gap-1.5 text-[#F3F4F6] font-medium">
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                latestBackup ? 'bg-[#10B981]' : 'bg-[#F59E0B]'
              }`}
            />
            <span>{latestBackup ? 'Backup Pronto' : 'Inicializando'}</span>
          </div>
          <span className="text-[10px] font-telemetry text-[#565D6D]">
            {latestBackup ? `${latestBackup.regFiles.length} hives` : '--'}
          </span>
        </div>

        <button
          onClick={onRestoreDefaults}
          disabled={restoring || !latestBackup}
          className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-medium bg-[#181B20] border border-[#22262F] text-[#F3F4F6] hover:border-[#F59E0B]/50 hover:text-[#F59E0B] disabled:opacity-40 transition-colors"
        >
          <RotateCcw
            className={`w-3.5 h-3.5 ${restoring ? 'animate-spin' : ''}`}
            strokeWidth={1.5}
          />
          <span>{restoring ? 'Restaurando...' : 'Restaurar Padrão do Windows'}</span>
        </button>
      </div>
    </aside>
  );
};
