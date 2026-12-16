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
      <div className="w-full max-w-2xl bg-[#111113] border border-[#222226] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#222226] flex items-center justify-between bg-[#161619]">
          <div className="flex items-center gap-2.5">
            <Crown className="w-4 h-4 text-[#FF5500]" strokeWidth={1.5} />
            <div>
              <h2 className="text-sm font-semibold text-[#F4F4F5] tracking-[-0.015em]">
                Estágio Gratuito vs. Estágio Pro (Competitivo)
              </h2>
              <p className="text-[11px] text-[#94949E]">
                Ativação de licença vinculada ao hardware da máquina
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Fechar janela de licença"
            className="text-[#94949E] hover:text-[#F4F4F5] p-1 rounded hover:bg-[#222226]"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="p-5 space-y-5">
          {/* Matriz comparativa por Estágios sem preços */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="p-4 rounded-md bg-[#0B0B0C] border border-[#222226] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#F4F4F5]">Estágio Gratuito (Core)</span>
                <span className="text-[10px] font-telemetry px-1.5 py-0.5 rounded bg-[#161619] border border-[#222226] text-[#94949E]">
                  SEMPRE GRÁTIS
                </span>
              </div>
              <ul className="space-y-1.5 text-[#94949E] text-[11px]">
                <li className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" strokeWidth={1.5} />
                  Painel com telemetria de CPU, GPU, RAM e Disco NVMe
                </li>
                <li className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" strokeWidth={1.5} />
                  Presets Modo Seguro e PC de Entrada (ajustes essenciais)
                </li>
                <li className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" strokeWidth={1.5} />
                  Limpeza de %TEMP%, Boot, Lixeira e Drivers Oficiais
                </li>
                <li className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" strokeWidth={1.5} />
                  Raio-X do Sistema, Polling Rate e Gerador autoexec.cfg
                </li>
              </ul>
            </div>

            <div className="p-4 rounded-md bg-[#0B0B0C] border border-[#FF5500]/45 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#FF5500] flex items-center gap-1.5">
                  <Crown className="w-3.5 h-3.5" strokeWidth={1.5} /> Estágio Pro (Competitivo)
                </span>
                <span className="text-[10px] font-telemetry px-1.5 py-0.5 rounded bg-[#161619] border border-[#FF5500]/40 text-[#FF5500]">
                  CHAVE PRO
                </span>
              </div>
              <ul className="space-y-1.5 text-[#F4F4F5] text-[11px]">
                <li className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" strokeWidth={1.5} />
                  Preset Competitivo completo (Energia, Core Unpark, HAGS, 0x26)
                </li>
                <li className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" strokeWidth={1.5} />
                  Timer 0.50ms, Mouse 1:1, Modo MSI e Nagle TCPNoDelay
                </li>
                <li className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" strokeWidth={1.5} />
                  Limpeza Profunda de Shader Cache (NVIDIA / AMD / DX)
                </li>
                <li className="flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" strokeWidth={1.5} />
                  Detecção Automática (.exe) e Cofre de Restauração
                </li>
              </ul>
            </div>
          </div>

          <form onSubmit={handleActivate} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-[#94949E] mb-1">
                  E-mail do Operador
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full px-3 py-1.5 rounded bg-[#161619] border border-[#222226] text-xs text-[#F4F4F5] focus:outline-none focus:border-[#FF5500]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#94949E] mb-1">
                  Identificador de Hardware (HWID)
                </label>
                <div className="px-3 py-1.5 rounded bg-[#0B0B0C] border border-[#222226] font-telemetry text-xs text-[#94949E] flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-[#5A5A64]" strokeWidth={1.5} />
                  <span>{saas.machineFingerprint}</span>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[#94949E] mb-1">
                Chave de Licença (<span className="font-telemetry text-[#FF5500]">XXXX-XXXX-XXXX-XXXX</span>)
              </label>
              <div className="relative">
                <KeyRound className="w-3.5 h-3.5 text-[#5A5A64] absolute left-3 top-2" strokeWidth={1.5} />
                <input
                  type="text"
                  value={licenseKey}
                  onChange={(e) => setLicenseKey(normalizeLicenseKey(e.target.value))}
                  placeholder="XXXX-XXXX-XXXX-XXXX"
                  required
                  className="w-full pl-8 pr-3 py-1.5 rounded bg-[#161619] border border-[#222226] font-telemetry text-xs text-[#F4F4F5] focus:outline-none focus:border-[#10B981]"
                />
              </div>
            </div>

            {error && (
              <div className="px-3 py-2 rounded bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#EF4444]">
                {error}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#222226]">
              <button
                type="button"
                onClick={handleSimulateToggle}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded text-[11px] font-telemetry bg-[#161619] border border-[#222226] text-[#94949E] hover:text-[#F4F4F5]"
                title="Alternância rápida para testes"
              >
                <Wrench className="w-3.5 h-3.5 text-[#3B82F6]" strokeWidth={1.5} />
                <span>Simular {saas.tier === 'PRO' ? 'GRATUITO' : 'PRO'}</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={openExternalCheckout}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium bg-[#161619] border border-[#222226] text-[#FF5500] hover:border-[#FF5500]/50"
                >
                  <span>Obter Chave Pro</span>
                  <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex items-center gap-1.5 px-4 py-1.5 rounded text-xs font-semibold bg-[#FF5500] text-[#0B0B0C] hover:bg-[#FF661A] disabled:opacity-50"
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
