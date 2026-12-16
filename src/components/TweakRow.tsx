import React, { useState } from 'react';
import { HelpCircle, Lock, Terminal } from 'lucide-react';
import type { SaasTier, TweakImpact, TweakStatus } from '../types/vortex';

interface TweakRowProps {
  tweak: TweakStatus;
  tier: SaasTier;
  busy: boolean;
  onToggle: (tweak: TweakStatus, nextState: boolean) => void;
}

const IMPACT_STYLES: Record<TweakImpact, string> = {
  '+FPS': 'bg-[#10B981]/10 text-[#10B981] border-[#10B981]/25',
  '+Estabilidade': 'bg-[#3B82F6]/10 text-[#3B82F6] border-[#3B82F6]/25',
  '-Latência': 'bg-[#10B981]/10 text-[#10B981] border-[#10B981]/25',
  Reinício: 'bg-[#F59E0B]/10 text-[#F59E0B] border-[#F59E0B]/25',
};

export const TweakRow: React.FC<TweakRowProps> = ({ tweak, tier, busy, onToggle }) => {
  const [showInfo, setShowInfo] = useState(false);
  const lockedByTier = Boolean(tweak.proOnly && tier !== 'PRO');

  return (
    <div className="border-b border-[#22262F] last:border-b-0">
      <div className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-[#181B20]/70 transition-colors">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13px] font-medium text-[#F3F4F6]">{tweak.title}</span>

            {tweak.proOnly && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#F59E0B]/10 text-[#F59E0B] border border-[#F59E0B]/30">
                <Lock className="w-2.5 h-2.5" strokeWidth={1.5} />
                PRO
              </span>
            )}

            {tweak.impacts.map((imp) => (
              <span
                key={imp}
                className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${IMPACT_STYLES[imp]}`}
              >
                {imp}
              </span>
            ))}

            <button
              type="button"
              onClick={() => setShowInfo((v) => !v)}
              title="Exibir detalhes técnicos do sistema"
              className={`p-0.5 rounded transition-colors ${
                showInfo ? 'text-[#10B981]' : 'text-[#565D6D] hover:text-[#8B92A0]'
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5" strokeWidth={1.5} />
            </button>
          </div>
          <p className="text-xs text-[#8B92A0] leading-snug">{tweak.description}</p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span
            className={`font-telemetry text-[11px] px-2 py-0.5 rounded bg-[#0A0B0E] border border-[#22262F] ${
              tweak.enabled ? 'text-[#10B981]' : 'text-[#8B92A0]'
            }`}
          >
            {tweak.currentValueLabel}
          </span>

          <button
            type="button"
            onClick={() => onToggle(tweak, !tweak.enabled)}
            disabled={busy}
            aria-label={`Alternar ${tweak.title}`}
            className={`relative w-[32px] h-[18px] rounded-full border tactile-switch flex items-center ${
              lockedByTier
                ? 'bg-[#181B20] border-[#22262F] cursor-pointer'
                : tweak.enabled
                  ? 'bg-[#10B981]/20 border-[#10B981]'
                  : 'bg-[#0A0B0E] border-[#22262F] hover:border-[#565D6D]'
            } ${busy ? 'opacity-50 cursor-wait' : ''}`}
          >
            <span
              className={`w-[12px] h-[12px] rounded-full tactile-switch ${
                tweak.enabled
                  ? 'translate-x-[16px] bg-[#10B981]'
                  : 'translate-x-[2px] bg-[#8B92A0]'
              }`}
            />
          </button>
        </div>
      </div>

      {showInfo && (
        <div className="px-4 py-2.5 bg-[#0A0B0E] border-t border-[#22262F] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]">
          <span className="text-[#8B92A0]">{tweak.technicalNote}</span>
          <span className="inline-flex items-center gap-1.5 font-telemetry text-[#565D6D] truncate">
            <Terminal className="w-3 h-3 text-[#10B981] shrink-0" strokeWidth={1.5} />
            <span className="truncate">{tweak.registryOrCommand}</span>
          </span>
        </div>
      )}
    </div>
  );
};
