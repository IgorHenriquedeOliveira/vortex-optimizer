import React, { useEffect, useState } from 'react';
import { Cpu, Monitor, RefreshCw, ExternalLink, ShieldCheck } from 'lucide-react';
import type { DriverInventory } from '../types/vortex';

export const Drivers: React.FC = () => {
  const [inventory, setInventory] = useState<DriverInventory | null>(null);
  const [loading, setLoading] = useState(false);

  const loadDrivers = async () => {
    setLoading(true);
    try {
      setInventory(await window.vortexAPI.getDriverInventory());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDrivers();
  }, []);

  const openVendor = (vendor: 'NVIDIA' | 'AMD' | 'INTEL') => {
    void window.vortexAPI.openOfficialDriverPage(vendor);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-semibold text-[#F3F4F6] tracking-[-0.015em]">
            Drivers & Fontes Verificadas
          </h1>
          <p className="text-xs text-[#8B92A0]">
            Inspecione as versões instaladas de placa de vídeo, chipset e BIOS com acesso direto ao fabricante
          </p>
        </div>

        <button
          onClick={loadDrivers}
          disabled={loading}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#181B20] border border-[#22262F] text-xs text-[#F3F4F6] hover:border-[#565D6D]"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 text-[#10B981] ${loading ? 'animate-spin' : ''}`}
            strokeWidth={1.5}
          />
          <span>Atualizar Leitura</span>
        </button>
      </div>

      {/* Cards de GPU e Chipset / CPU */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-[#111317] border border-[#22262F] rounded-md p-4 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-md bg-[#181B20] border border-[#10B981]/30 flex items-center justify-center text-[#10B981] shrink-0">
                <Monitor className="w-4 h-4" strokeWidth={1.5} />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-telemetry uppercase tracking-wider text-[#8B92A0]">
                  GPU • {inventory?.gpuVendor ?? 'VÍDEO'}
                </div>
                <div className="text-sm font-semibold text-[#F3F4F6] truncate">
                  {inventory?.gpuName ?? 'Consultando placa de vídeo...'}
                </div>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded text-[10px] font-telemetry bg-[#181B20] border border-[#22262F] text-[#8B92A0] shrink-0">
              v{inventory?.gpuDriverVersion ?? '--'}
            </span>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[#22262F] text-xs">
            <span className="font-telemetry text-[11px] text-[#565D6D]">
              Data do driver: {inventory?.gpuDriverDate ?? '--'}
            </span>
            <button
              onClick={() =>
                openVendor(
                  inventory?.gpuVendor === 'AMD'
                    ? 'AMD'
                    : inventory?.gpuVendor === 'INTEL'
                      ? 'INTEL'
                      : 'NVIDIA'
                )
              }
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#181B20] border border-[#22262F] text-xs text-[#F3F4F6] hover:border-[#10B981]/60"
            >
              <span>Verificar atualização</span>
              <ExternalLink className="w-3.5 h-3.5 text-[#8B92A0]" strokeWidth={1.5} />
            </button>
          </div>
        </div>

        <div className="bg-[#111317] border border-[#22262F] rounded-md p-4 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-md bg-[#181B20] border border-[#10B981]/30 flex items-center justify-center text-[#10B981] shrink-0">
                <Cpu className="w-4 h-4" strokeWidth={1.5} />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-telemetry uppercase tracking-wider text-[#8B92A0]">
                  CHIPSET • {inventory?.cpuVendor ?? 'CPU'}
                </div>
                <div className="text-sm font-semibold text-[#F3F4F6] truncate">
                  {inventory?.cpuName ?? 'Consultando processador...'}
                </div>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded text-[10px] font-telemetry bg-[#181B20] border border-[#22262F] text-[#8B92A0] shrink-0">
              BIOS {inventory?.biosVersion ?? '--'}
            </span>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[#22262F] text-xs">
            <span className="font-telemetry text-[11px] text-[#565D6D] truncate">
              {inventory?.motherboard ?? 'Placa-mãe'}
            </span>
            <button
              onClick={() => openVendor(inventory?.cpuVendor === 'AMD' ? 'AMD' : 'INTEL')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#181B20] border border-[#22262F] text-xs text-[#F3F4F6] hover:border-[#10B981]/60 shrink-0"
            >
              <span>Verificar chipset</span>
              <ExternalLink className="w-3.5 h-3.5 text-[#8B92A0]" strokeWidth={1.5} />
            </button>
          </div>
        </div>
      </div>

      {/* Card Inferior: Atualizações direto da fonte */}
      <div className="bg-[#111317] border border-[#22262F] rounded-md p-5 space-y-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-[11px] font-telemetry text-[#10B981]">
            <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>FONTES VERIFICADAS</span>
          </div>
          <h2 className="text-base font-semibold text-[#F3F4F6] tracking-[-0.015em]">
            Atualizações direto da fonte
          </h2>
          <p className="text-xs text-[#8B92A0] max-w-2xl">
            A verificação e o download vêm sempre das páginas oficiais do fabricante (NVIDIA, AMD, Intel). Nada é instalado em segundo plano sem sua aprovação.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            onClick={() => openVendor('NVIDIA')}
            className="p-3 rounded-md bg-[#181B20] border border-[#22262F] hover:border-[#10B981]/60 flex items-center justify-between text-xs font-medium text-[#10B981]"
          >
            <span>NVIDIA GeForce Drivers</span>
            <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
          <button
            onClick={() => openVendor('AMD')}
            className="p-3 rounded-md bg-[#181B20] border border-[#22262F] hover:border-[#EF4444]/60 flex items-center justify-between text-xs font-medium text-[#EF4444]"
          >
            <span>AMD Radeon & Chipset</span>
            <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
          <button
            onClick={() => openVendor('INTEL')}
            className="p-3 rounded-md bg-[#181B20] border border-[#22262F] hover:border-[#3B82F6]/60 flex items-center justify-between text-xs font-medium text-[#3B82F6]"
          >
            <span>Intel Driver Assistant</span>
            <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
        </div>
      </div>
    </div>
  );
};
