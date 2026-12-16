import React from 'react';
import { Cpu, Minus, Square, X, ShieldCheck, ShieldAlert } from 'lucide-react';
import type { BackupSnapshot, SaasTier } from '../types/vortex';

interface TitleBarProps {
  hardwareBadge: string;
  tier: SaasTier;
  isAdmin: boolean;
  latestBackup: BackupSnapshot | null;
  onRequestElevation: () => void;
  onOpenProModal: () => void;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  hardwareBadge,
  tier,
  isAdmin,
  latestBackup,
  onRequestElevation,
  onOpenProModal,
}) => {
  return (
    <header className="h-[38px] bg-[#111317] border-b border-[#22262F] flex items-center justify-between px-3 select-none drag-region shrink-0">
      {/* Esquerda: Identidade e Hardware */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-2">
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 512 512"
            fill="none"
            className="w-4 h-4 shrink-0"
            aria-hidden="true"
          >
            <rect x="108" y="108" width="296" height="296" rx="40" stroke="#F3F4F6" strokeWidth="24" />
            <polyline
              points="154,264 198,264 218,220 242,316 274,184 300,284 320,264 358,264"
              stroke="#10B981"
              strokeWidth="26"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span className="text-xs font-bold tracking-[0.14em] text-[#F3F4F6]">VORTEX</span>
        </div>

        <div className="h-3.5 w-px bg-[#22262F]" />

        <div className="flex items-center gap-1.5 text-[11px] text-[#8B92A0] truncate max-w-[340px]">
          <Cpu className="w-3.5 h-3.5 text-[#565D6D] shrink-0" strokeWidth={1.5} />
          <span className="font-telemetry truncate">{hardwareBadge}</span>
        </div>
      </div>

      {/* Direita: Backup, UAC, Plano e Controles da Janela */}
      <div className="flex items-center gap-2 no-drag">
        <div className="hidden md:flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#0A0B0E] border border-[#22262F] text-[10px] text-[#8B92A0]">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              latestBackup ? 'bg-[#10B981]' : 'bg-[#F59E0B]'
            }`}
          />
          <span>{latestBackup ? 'Backup .reg Pronto' : 'Preparando Backup'}</span>
        </div>

        <button
          onClick={onRequestElevation}
          title={
            isAdmin
              ? 'Executando com privilégios de Administrador'
              : 'Clique para reiniciar como Administrador (UAC)'
          }
          className={`flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium border transition-colors ${
            isAdmin
              ? 'bg-[#0A0B0E] text-[#10B981] border-[#22262F]'
              : 'bg-[#0A0B0E] text-[#F59E0B] border-[#F59E0B]/40 hover:bg-[#181B20]'
          }`}
        >
          {isAdmin ? (
            <ShieldCheck className="w-3 h-3" strokeWidth={1.5} />
          ) : (
            <ShieldAlert className="w-3 h-3" strokeWidth={1.5} />
          )}
          <span>{isAdmin ? 'Admin Ativo' : 'Reiniciar como Administrador'}</span>
        </button>

        <button
          onClick={onOpenProModal}
          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold tracking-wide border transition-colors ${
            tier === 'PRO'
              ? 'bg-[#10B981]/10 text-[#10B981] border-[#10B981]/35'
              : 'bg-[#181B20] text-[#8B92A0] border-[#22262F] hover:text-[#F3F4F6]'
          }`}
        >
          {tier === 'PRO' ? 'PRO ATIVO' : 'VERSÃO GRATUITA'}
        </button>

        <div className="h-3.5 w-px bg-[#22262F] mx-0.5" />

        <div className="flex items-center">
          <button
            onClick={() => window.vortexAPI.windowControl('minimize')}
            aria-label="Minimizar janela"
            className="w-8 h-[37px] flex items-center justify-center text-[#8B92A0] hover:text-[#F3F4F6] hover:bg-[#181B20] transition-colors"
          >
            <Minus className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
          <button
            onClick={() => window.vortexAPI.windowControl('maximize')}
            aria-label="Maximizar janela"
            className="w-8 h-[37px] flex items-center justify-center text-[#8B92A0] hover:text-[#F3F4F6] hover:bg-[#181B20] transition-colors"
          >
            <Square className="w-3 h-3" strokeWidth={1.5} />
          </button>
          <button
            onClick={() => window.vortexAPI.windowControl('close')}
            aria-label="Fechar aplicação"
            className="w-8 h-[37px] flex items-center justify-center text-[#8B92A0] hover:text-[#F3F4F6] hover:bg-[#EF4444]/80 transition-colors"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
        </div>
      </div>
    </header>
  );
};
