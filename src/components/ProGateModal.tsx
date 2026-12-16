import React, { useState } from 'react';
import { Crown, X, Check, ShieldCheck, KeyRound, ExternalLink, Cpu, Wrench } from 'lucide-react';
import type { SaasState } from '../types/vortex';
import {
  activateLicenseKey,
  normalizeLicenseKey,
  openExternalCheckout,
  simulateLicenseTier,
} from '../services/licensing';

interface ProGateModalProps {
  open: boolean;
  saas: SaasState;
  onClose: () => void;
  onActivated: (nextState: SaasState) => void;
}

export const ProGateModal: React.FC<ProGateModalProps> = ({
  open,
  saas,
  onClose,
  onActivated,
}) => {
  const [licenseKey, setLicenseKey] = useState('VRTX-9400-COMP-2026');
  const [email, setEmail] = useState(saas.userEmail);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    const res = await activateLicenseKey(licenseKey, email);
    setSubmitting(false);
    if (!res.ok || !res.data) {
      setError(res.error || 'Falha ao validar a chave de licença.');
      return;
    }
    onActivated(res.data);
    onClose();
  };

  const handleSimulateToggle = async () => {
    const nextTier = saas.tier === 'PRO' ? 'FREE' : 'PRO';
    const nextState = await simulateLicenseTier(nextTier);
    onActivated(nextState);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-[#111317] border border-[#22262F] rounded-md overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#22262F] flex items-center justify-between bg-[#181B20]">
          <div className="flex items-center gap-2.5">
            <Crown className="w-4 h-4 text-[#F59E0B]" strokeWidth={1.5} />
            <div>
              <h2 className="text-sm font-semibold text-[#F3F4F6] tracking-[-0.015em]">
                Comparativo: Versão Gratuita vs. Versão Pro
              </h2>
              <p className="text-[11px] text-[#8B92A0]">
                Licença vinculada ao hardware com suporte a tolerância offline de 14 dias
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Fechar janela de licença"
            className="text-[#8B92A0] hover:text-[#F3F4F6] p-1 rounded-md hover:bg-[#22262F]"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Matriz comparativa sem preços */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="p-4 rounded-md bg-[#0A0B0E] border border-[#22262F] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#F3F4F6]">Versão Gratuita — Núcleo Essencial</span>
                <span className="text-[10px] font-telemetry px-1.5 py-0.5 rounded bg-[#181B20] border border-[#22262F] text-[#8B92A0]">
                  GRÁTIS
                </span>
              </div>
              <ul className="space-y-1.5 text-[#8B92A0] text-[11px]">
                <li className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" strokeWidth={1.5} />
                  Telemetria ao vivo de CPU, GPU, RAM e Disco NVMe
                </li>
                <li className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" strokeWidth={1.5} />
                  Modo Jogo Padrão (Purga de Standby RAM e pausa de bloat)
                </li>
                <li className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" strokeWidth={1.5} />
                  Limpeza de %TEMP%, Boot, Lixeira e Drivers Oficiais
                </li>
                <li className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" strokeWidth={1.5} />
                  Scanner de Gargalos, Polling Rate e Gerador autoexec.cfg
                </li>
              </ul>
            </div>

            <div className="p-4 rounded-md bg-[#0A0B0E] border border-[#10B981]/40 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#10B981] flex items-center gap-1.5">
                  <Crown className="w-3.5 h-3.5 text-[#F59E0B]" strokeWidth={1.5} /> Versão Pro — Suíte Competitiva
                </span>
                <span className="text-[10px] font-telemetry px-1.5 py-0.5 rounded bg-[#181B20] border border-[#F59E0B]/40 text-[#F59E0B]">
                  CHAVE PRO
                </span>
              </div>
              <ul className="space-y-1.5 text-[#F3F4F6] text-[11px]">
                <li className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" strokeWidth={1.5} />
                  Kernel & CPU: Desempenho Máximo, Core Unpark, MPO e 0x26
                </li>
                <li className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" strokeWidth={1.5} />
                  Timer 0.50ms, Mouse 1:1 Raw, Modo MSI e Nagle TCPNoDelay
                </li>
                <li className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" strokeWidth={1.5} />
                  Limpeza Profunda de GPU Shader Cache (NVIDIA / AMD / DX)
                </li>
                <li className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" strokeWidth={1.5} />
                  Detecção Automática (.exe) e Cofre Completo de Snapshots .reg
                </li>
              </ul>
            </div>
          </div>

          <form onSubmit={handleActivate} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#8B92A0] mb-1">
                  E-mail de Ativação
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full px-3 py-1.5 rounded-md bg-[#181B20] border border-[#22262F] text-xs text-[#F3F4F6] focus:outline-none focus:border-[#10B981]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#8B92A0] mb-1">
                  ID do Dispositivo
                </label>
                <div className="px-3 py-1.5 rounded-md bg-[#0A0B0E] border border-[#22262F] font-telemetry text-xs text-[#8B92A0] flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-[#565D6D]" strokeWidth={1.5} />
                  <span>{saas.machineFingerprint}</span>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#8B92A0] mb-1">
                Chave de Licença (<span className="font-telemetry text-[#F59E0B]">XXXX-XXXX-XXXX-XXXX</span>)
              </label>
              <div className="relative">
                <KeyRound className="w-3.5 h-3.5 text-[#565D6D] absolute left-3 top-2" strokeWidth={1.5} />
                <input
                  type="text"
                  value={licenseKey}
                  onChange={(e) => setLicenseKey(normalizeLicenseKey(e.target.value))}
                  placeholder="XXXX-XXXX-XXXX-XXXX"
                  required
                  className="w-full pl-8 pr-3 py-1.5 rounded-md bg-[#181B20] border border-[#22262F] font-telemetry text-xs text-[#F3F4F6] focus:outline-none focus:border-[#10B981]"
                />
              </div>
            </div>

            {error && (
              <div className="px-3 py-2 rounded-md bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#EF4444]">
                {error}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#22262F]">
              <button
                type="button"
                onClick={handleSimulateToggle}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-telemetry bg-[#181B20] border border-[#22262F] text-[#8B92A0] hover:text-[#F3F4F6]"
                title="Alternância rápida para testes"
              >
                <Wrench className="w-3.5 h-3.5 text-[#3B82F6]" strokeWidth={1.5} />
                <span>Simular {saas.tier === 'PRO' ? 'GRATUITO' : 'PRO'}</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={openExternalCheckout}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#181B20] border border-[#22262F] text-[#F59E0B] hover:border-[#F59E0B]/50"
                >
                  <span>Obter Chave Pro</span>
                  <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded-md text-xs font-semibold bg-[#10B981] text-[#0A0B0E] hover:bg-[#34D399] disabled:opacity-50"
                >
                  <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>{submitting ? 'Ativando...' : 'Ativar Licença'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
