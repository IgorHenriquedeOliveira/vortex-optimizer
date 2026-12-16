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
  items: { id: ModuleId; label: string; icon: LucideIcon; openModal?: boolean }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    heading: 'GERAL',
    items: [{ id: 'dashboard', label: 'Painel', icon: Home }],
  },
  {
    heading: 'DESEMPENHO',
    items: [
      { id: 'optimizer', label: 'Otimizações', icon: Zap },
      { id: 'inputlag', label: 'Input Lag & Rede', icon: Crosshair },
      { id: 'benchmarks', label: 'Raio-X & Testes', icon: Gauge },
    ],
  },
  {
    heading: 'SISTEMA',
    items: [
      { id: 'cleaner', label: 'Limpeza & Boot', icon: HardDrive },
      { id: 'drivers', label: 'Drivers', icon: Cpu },
    ],
  },
  {
    heading: 'SEGURANÇA',
    items: [{ id: 'safety', label: 'Backups', icon: History }],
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
    <aside className="w-[224px] shrink-0 bg-[#111113] border-r border-[#222226] flex flex-col justify-between select-none">
      <div className="p-3 space-y-4 overflow-y-auto">
        {NAV_GROUPS.map((group) => (
          <div key={group.heading} className="space-y-1">
            <div className="px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.09em] text-[#5A5A64]">
              {group.heading}
            </div>
            <nav className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => onSelectModule(item.id)}
                    className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-left transition-colors border ${
                      active
                        ? 'bg-[#161619] text-[#F4F4F5] border-[#222226] border-l-2 border-l-[#FF5500]'
                        : 'text-[#94949E] border-transparent hover:bg-[#161619]/60 hover:text-[#F4F4F5]'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${active ? 'text-[#FF5500]' : 'text-[#5A5A64]'}`}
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

        {/* Grupo CONTA */}
        <div className="space-y-1">
          <div className="px-2.5 py-0.5 text-[10px] font-medium uppercase tracking-[0.09em] text-[#5A5A64]">
            CONTA
          </div>
          <button
            onClick={onOpenProModal}
            className="w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-left text-[#94949E] border border-transparent hover:bg-[#161619]/60 hover:text-[#F4F4F5] transition-colors"
          >
            <Lock className="w-4 h-4 shrink-0 text-[#5A5A64]" strokeWidth={1.5} />
            <span className="text-[13px] font-medium truncate flex-1">Licença</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[9px] font-telemetry border ${
                tier === 'PRO'
                  ? 'bg-[#FF5500]/15 text-[#FF5500] border-[#FF5500]/35'
                  : 'bg-[#161619] text-[#94949E] border-[#222226]'
              }`}
            >
              {tier === 'PRO' ? 'PRO' : 'FREE'}
            </span>
          </button>
        </div>
      </div>

      {/* Rodapé de Segurança */}
      <div className="p-3 border-t border-[#222226] bg-[#0B0B0C]/60 space-y-2">
        <div className="flex items-center justify-between text-[11px]">
          <div className="flex items-center gap-1.5 text-[#F4F4F5] font-medium">
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                latestBackup ? 'bg-[#10B981]' : 'bg-[#FF5500]'
              }`}
            />
            <span>{latestBackup ? 'Backup Pronto' : 'Inicializando'}</span>
          </div>
          <span className="text-[10px] font-telemetry text-[#5A5A64]">
            {latestBackup ? `${latestBackup.regFiles.length} hives` : '--'}
          </span>
        </div>

        <button
          onClick={onRestoreDefaults}
          disabled={restoring || !latestBackup}
          className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded text-[11px] font-medium bg-[#161619] border border-[#222226] text-[#F4F4F5] hover:border-[#FF5500]/60 hover:text-[#FF5500] disabled:opacity-40 transition-colors"
        >
          <RotateCcw
            className={`w-3.5 h-3.5 ${restoring ? 'animate-spin' : ''}`}
            strokeWidth={1.5}
          />
          <span>{restoring ? 'Restaurando...' : 'Restaurar Padrão'}</span>
        </button>
      </div>
    </aside>
  );
};
