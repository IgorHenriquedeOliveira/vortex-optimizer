import React, { useState } from 'react';
import {
  Zap,
  Cpu,
  Monitor,
  MemoryStick,
  HardDrive,
  Plus,
  Trash2,
  FolderSearch,
  Lock,
  Power,
  ShieldCheck,
  ArrowRight,
  Radar,
  CheckCircle2,
  X,
} from 'lucide-react';
import type {
  AutoDetectGameEntry,
  GameBoostState,
  ModuleId,
  SaasTier,
  TelemetrySnapshot,
  TweakStatus,
} from '../types/vortex';
import { TelemetrySparkline } from '../components/TelemetrySparkline';

interface DashboardProps {
  telemetry: TelemetrySnapshot | null;
  cpuHistory: number[];
  gpuHistory: number[];
  ramHistory: number[];
  diskHistory: number[];
  tweaks: TweakStatus[];
  boostState: GameBoostState;
  autoGames: AutoDetectGameEntry[];
  tier: SaasTier;
  busyBoost: boolean;
  onToggleBoost: () => void;
  onNavigateModule: (id: ModuleId) => void;
  onAddAutoGame: (entry: Omit<AutoDetectGameEntry, 'id' | 'lastTriggeredAt'>) => Promise<void>;
  onRemoveAutoGame: (id: string) => Promise<void>;
  onToggleAutoGame: (id: string, enabled: boolean) => Promise<void>;
  onOpenProModal: () => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  telemetry,
  cpuHistory,
  gpuHistory,
  ramHistory,
  diskHistory,
  tweaks,
  boostState,
  autoGames,
  tier,
  busyBoost,
  onToggleBoost,
  onNavigateModule,
  onAddAutoGame,
  onRemoveAutoGame,
  onToggleAutoGame,
  onOpenProModal,
}) => {
  const [customExeName, setCustomExeName] = useState('');
  const [customGameTitle, setCustomGameTitle] = useState('');
  const [scanningLibrary, setScanningLibrary] = useState(false);
  const [showGuide, setShowGuide] = useState<boolean>(() => {
    try {
      return localStorage.getItem('vortex_hide_guide') !== '1';
    } catch {
      return true;
    }
  });

  const handleToggleGuide = (next: boolean) => {
    setShowGuide(next);
    try {
      localStorage.setItem('vortex_hide_guide', next ? '0' : '1');
    } catch {
      // ignora em modo privado
    }
  };

  const handleScanLibrary = async () => {
    if (tier !== 'PRO') {
      onOpenProModal();
      return;
    }
    setScanningLibrary(true);
    try {
      const found = await window.vortexAPI.discoverInstalledGames();
      for (const g of found) {
        await onAddAutoGame({
          name: g.name,
          exeName: g.exeName,
          exePath: g.exePath,
          enabled: true,
        });
      }
    } finally {
      setScanningLibrary(false);
    }
  };

  const handlePickExe = async () => {
    if (tier !== 'PRO') {
      onOpenProModal();
      return;
    }
    const picked = await window.vortexAPI.pickGameExecutable();
    if (picked) {
      await onAddAutoGame({ ...picked, enabled: true });
    }
  };

  const handleManualAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (tier !== 'PRO') {
      onOpenProModal();
      return;
    }
    if (!customExeName.trim()) return;
    const exe = customExeName.trim().endsWith('.exe')
      ? customExeName.trim()
      : `${customExeName.trim()}.exe`;
    await onAddAutoGame({
      name: customGameTitle.trim() || exe.replace(/\.exe$/i, ''),
      exeName: exe,
      exePath: exe,
      enabled: true,
    });
    setCustomExeName('');
    setCustomGameTitle('');
  };

  const totalTweaks = tweaks.length || 13;
  const activeTweaks = tweaks.filter((t) => t.enabled).length;
  const optimizationPercent = Math.round((activeTweaks / Math.max(1, totalTweaks)) * 100);

  // Anel circular SVG (r=44, circunferência ~276.46)
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference - (optimizationPercent / 100) * circumference;

  const cpuLoad = telemetry?.cpu.loadPercent ?? 0;
  const gpuLoad = telemetry?.gpu.loadPercent ?? 0;
  const ramPct = telemetry?.memory.usagePercent ?? 0;
  const diskPct = telemetry?.disk.usagePercent ?? 0;

  return (
    <div className="space-y-4">
      {/* Banner Superior Estilo Preparação: Turbine seu PC */}
      <div
        className={`rounded-md border px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
          boostState.engaged
            ? 'bg-[#111317] border-[#10B981]/45'
            : 'bg-[#111317] border-[#10B981]/30'
        }`}
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div
            className={`w-9 h-9 rounded-md border flex items-center justify-center shrink-0 ${
              boostState.engaged
                ? 'bg-[#10B981]/10 border-[#10B981]/35 text-[#10B981]'
                : 'bg-[#10B981]/10 border-[#10B981]/35 text-[#10B981]'
            }`}
          >
            <Zap className="w-4 h-4" strokeWidth={1.5} />
          </div>
          <div className="min-w-0">
            <h1 className="text-[15px] font-semibold text-[#F3F4F6] tracking-[-0.015em]">
              {boostState.engaged
                ? tier === 'PRO'
                  ? 'Preparação Competitiva Ativa'
                  : 'Modo Jogo Padrão Ativo'
                : 'Turbine seu PC'}
            </h1>
            <p className="text-xs text-[#8B92A0] truncate">
              {boostState.engaged
                ? `Standby purgada (${boostState.standbyFreedMb} MB) • Timer ${telemetry?.system.timerResolutionMs.toFixed(2) ?? '--'} ms • +${boostState.estimatedLow1PercentGain}% 1% Low est.`
                : 'Aplique os ajustes recomendados de energia, memória e latência em segundos.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => onNavigateModule('optimizer')}
            className="px-3 py-2 rounded-md text-xs font-medium bg-[#181B20] border border-[#22262F] text-[#F3F4F6] hover:border-[#565D6D] flex items-center gap-1.5"
          >
            <span>Abrir Ajustes</span>
            <ArrowRight className="w-3.5 h-3.5 text-[#8B92A0]" strokeWidth={1.5} />
          </button>

          <button
            onClick={onToggleBoost}
            disabled={busyBoost}
            className={`px-4 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors border ${
              boostState.engaged
                ? 'bg-[#181B20] text-[#F3F4F6] border-[#22262F] hover:border-[#EF4444]/60 hover:text-[#EF4444]'
                : 'bg-[#10B981] text-[#0A0B0E] border-[#10B981] hover:bg-[#34D399]'
            } disabled:opacity-50`}
          >
            {boostState.engaged ? (
              <>
                <Power className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>{busyBoost ? 'Revertendo...' : 'Desativar Boost'}</span>
              </>
            ) : (
              <>
                <Zap className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>{busyBoost ? 'Aplicando...' : 'Ativar Modo Jogo'}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 4 Cards de Telemetria por Subsistema com Sparkline na base */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {/* CPU (Azul) */}
        <div className="bg-[#111317] border border-[#22262F] rounded-md p-3.5 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#8B92A0]">
              <Cpu className="w-3.5 h-3.5 text-[#3B82F6]" strokeWidth={1.5} />
              CPU
            </span>
            <span className="font-telemetry text-sm font-semibold text-[#F3F4F6]">
              {telemetry ? `${cpuLoad}%` : '--%'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#F3F4F6] truncate" title={telemetry?.cpu.brand}>
              {telemetry?.cpu.brand ?? 'Consultando CPU...'}
            </span>
            <span className="px-1.5 py-0.5 rounded text-[10px] font-telemetry bg-[#3B82F6]/10 text-[#3B82F6] border border-[#3B82F6]/25 shrink-0">
              {telemetry ? `${telemetry.cpu.physicalCores} NÚCLEOS` : '--'}
            </span>
          </div>
          <TelemetrySparkline values={cpuHistory} max={100} color="#3B82F6" height={24} />
        </div>

        {/* GPU (Verde Esmeralda) */}
        <div className="bg-[#111317] border border-[#22262F] rounded-md p-3.5 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#8B92A0]">
              <Monitor className="w-3.5 h-3.5 text-[#10B981]" strokeWidth={1.5} />
              GPU
            </span>
            <span className="font-telemetry text-sm font-semibold text-[#F3F4F6]">
              {telemetry?.gpu.loadPercent != null ? `${gpuLoad}%` : 'OCIOSA'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-[#F3F4F6] truncate" title={telemetry?.gpu.name}>
              {telemetry?.gpu.name ?? 'Consultando GPU...'}
            </span>
            <span className="px-1.5 py-0.5 rounded text-[10px] font-telemetry bg-[#10B981]/10 text-[#10B981] border border-[#10B981]/25 shrink-0">
              {telemetry ? `${telemetry.gpu.vramTotalGb} GB` : '--'}
            </span>
          </div>
          <TelemetrySparkline values={gpuHistory} max={100} color="#10B981" height={24} />
        </div>

        {/* RAM (Azul Técnico) */}
        <div className="bg-[#111317] border border-[#22262F] rounded-md p-3.5 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#8B92A0]">
              <MemoryStick className="w-3.5 h-3.5 text-[#3B82F6]" strokeWidth={1.5} />
              RAM
            </span>
            <span className="font-telemetry text-sm font-semibold text-[#F3F4F6]">
              {telemetry ? `${ramPct}%` : '--%'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-telemetry text-[#F3F4F6] truncate">
              {telemetry
                ? `${telemetry.memory.ramType} • ${Math.round(telemetry.memory.totalGb)} GB`
                : 'Consultando RAM...'}
            </span>
            <span className="px-1.5 py-0.5 rounded text-[10px] font-telemetry bg-[#3B82F6]/10 text-[#3B82F6] border border-[#3B82F6]/25 shrink-0">
              {telemetry?.memory.ramSpeedMhz ? `${telemetry.memory.ramSpeedMhz} MHz` : telemetry?.memory.ramType ?? 'DDR'}
            </span>
          </div>
          <TelemetrySparkline values={ramHistory} max={100} color="#3B82F6" height={24} />
        </div>

        {/* DISCO (Laranja) */}
        <div className="bg-[#111317] border border-[#22262F] rounded-md p-3.5 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#8B92A0]">
              <HardDrive className="w-3.5 h-3.5 text-[#10B981]" strokeWidth={1.5} />
              DISCO
            </span>
            <span className="font-telemetry text-sm font-semibold text-[#F3F4F6]">
              {telemetry ? `${diskPct}%` : '--%'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-telemetry text-[#F3F4F6] truncate">
              {telemetry ? `${telemetry.disk.totalGb} GB (${telemetry.disk.driveLetter})` : '-- GB'}
            </span>
            <span className="px-1.5 py-0.5 rounded text-[10px] font-telemetry bg-[#10B981]/10 text-[#10B981] border border-[#10B981]/25 shrink-0">
              {telemetry?.disk.interfaceType ?? 'NVME'}
            </span>
          </div>
          <TelemetrySparkline values={diskHistory} max={100} color="#10B981" height={24} />
        </div>
      </div>

      {/* Painel Central 2 Colunas: Anel de Status de Otimização + Integridade & Latência */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        {/* Esquerda: STATUS DE OTIMIZAÇÃO */}
        <div className="bg-[#111317] border border-[#22262F] rounded-md p-4 space-y-3">
          <div className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#8B92A0]">
            STATUS DE OTIMIZAÇÃO
          </div>

          <div className="flex items-center gap-6">
            <div className="relative w-[108px] h-[108px] shrink-0 flex items-center justify-center">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 108 108">
                <circle
                  cx="54"
                  cy="54"
                  r={radius}
                  fill="none"
                  stroke="#181B20"
                  strokeWidth="8"
                />
                <circle
                  cx="54"
                  cy="54"
                  r={radius}
                  fill="none"
                  stroke="#10B981"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeOffset}
                  className="transition-all duration-300"
                />
              </svg>
              <span className="absolute font-telemetry text-lg font-semibold text-[#F3F4F6]">
                {optimizationPercent}%
              </span>
            </div>

            <div className="flex-1 space-y-2.5">
              <div className="px-3 py-2 rounded bg-[#181B20] border border-[#22262F] flex items-center justify-between text-xs">
                <span className="text-[#8B92A0]">Ajustes disponíveis</span>
                <span className="font-telemetry px-2 py-0.5 rounded bg-[#0A0B0E] border border-[#10B981]/30 text-[#10B981]">
                  {totalTweaks}
                </span>
              </div>
              <div className="px-3 py-2 rounded bg-[#181B20] border border-[#22262F] flex items-center justify-between text-xs">
                <span className="text-[#8B92A0]">Ajustes ativos</span>
                <span className="font-telemetry px-2 py-0.5 rounded bg-[#0A0B0E] border border-[#10B981]/30 text-[#10B981]">
                  {activeTweaks}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Direita: INTEGRIDADE & LATÊNCIA DO SISTEMA */}
        <div className="bg-[#111317] border border-[#22262F] rounded-md p-4 flex flex-col justify-between space-y-3">
          <div className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#8B92A0]">
            SEGURANÇA & TELEMETRIA DE LATÊNCIA
          </div>

          <div className="flex items-center gap-3.5 p-3 rounded bg-[#181B20] border border-[#22262F]">
            <div className="w-9 h-9 rounded-md bg-[#10B981]/10 border border-[#10B981]/30 flex items-center justify-center text-[#10B981] shrink-0">
              <ShieldCheck className="w-4 h-4" strokeWidth={1.5} />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#10B981]">
                Proteção Anti-Cheat & Rollback Ativos
              </div>
              <div className="text-[11px] text-[#8B92A0] mt-0.5">
                Apenas APIs oficiais do Windows com backup automático .reg antes de qualquer alteração.
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-[11px] font-telemetry">
            <div className="px-2.5 py-2 rounded bg-[#0A0B0E] border border-[#22262F]">
              <div className="text-[10px] text-[#565D6D]">TIMER KERNEL</div>
              <div
                className={
                  telemetry && telemetry.system.timerResolutionMs <= 0.6
                    ? 'text-[#10B981]'
                    : 'text-[#F3F4F6]'
                }
              >
                {telemetry ? `${telemetry.system.timerResolutionMs.toFixed(2)} ms` : '--'}
              </div>
              <div className="text-[9.5px] font-sans text-[#565D6D] mt-0.5">Meta ideal: 0.50 ms</div>
            </div>
            <div className="px-2.5 py-2 rounded bg-[#0A0B0E] border border-[#22262F]">
              <div className="text-[10px] text-[#565D6D]">STANDBY RAM</div>
              <div className="text-[#F59E0B]">
                {telemetry ? `${telemetry.memory.standbyGb.toFixed(2)} GB` : '--'}
              </div>
              <div className="text-[9.5px] font-sans text-[#565D6D] mt-0.5">Cache preso em RAM</div>
            </div>
            <div className="px-2.5 py-2 rounded bg-[#0A0B0E] border border-[#22262F]">
              <div className="text-[10px] text-[#565D6D]">MONITOR</div>
              <div className="text-[#F3F4F6]">
                {telemetry?.system.monitorHz ? `${telemetry.system.monitorHz} Hz` : '-- Hz'}
              </div>
              <div className="text-[9.5px] font-sans text-[#565D6D] mt-0.5">Taxa atual da tela</div>
            </div>
          </div>
        </div>
      </div>

      {/* Guia Prático de Uso (3 Passos claros para qualquer jogador) */}
      {showGuide ? (
        <div className="bg-[#111317] border border-[#22262F] rounded-md p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981]" strokeWidth={1.5} />
              <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-[#8B92A0]">
                COMO COMEÇAR NO VORTEX (3 PASSOS SIMPLES)
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleToggleGuide(false)}
              className="text-[11px] text-[#565D6D] hover:text-[#F3F4F6] flex items-center gap-1"
            >
              <span>Ocultar guia</span>
              <X className="w-3 h-3" strokeWidth={1.5} />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => onNavigateModule('benchmarks')}
              className="text-left p-2.5 rounded bg-[#181B20]/80 border border-[#22262F] hover:border-[#3B82F6]/50 transition-colors"
            >
              <div className="font-telemetry text-[10px] text-[#3B82F6]">PASSO 01 • GRATUITO</div>
              <div className="text-xs font-semibold text-[#F3F4F6] mt-0.5">Fazer Raio-X de Gargalos</div>
              <div className="text-[11px] text-[#8B92A0] mt-0.5">
                Descubra o que está causando input lag ou engasgos no seu PC.
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigateModule('optimizer')}
              className="text-left p-2.5 rounded bg-[#181B20]/80 border border-[#22262F] hover:border-[#10B981]/50 transition-colors"
            >
              <div className="font-telemetry text-[10px] text-[#10B981]">PASSO 02 • 1 CLIQUE</div>
              <div className="text-xs font-semibold text-[#F3F4F6] mt-0.5">Aplicar Preset Recomendado</div>
              <div className="text-[11px] text-[#8B92A0] mt-0.5">
                Aplique o Modo Seguro ou Competitivo (PRO) sem editar Registro na mão.
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigateModule('cleaner')}
              className="text-left p-2.5 rounded bg-[#181B20]/80 border border-[#22262F] hover:border-[#10B981]/50 transition-colors"
            >
              <div className="font-telemetry text-[10px] text-[#F59E0B]">PASSO 03 • MANUTENÇÃO</div>
              <div className="text-xs font-semibold text-[#F3F4F6] mt-0.5">Limpar Cache &amp; Shaders</div>
              <div className="text-[11px] text-[#8B92A0] mt-0.5">
                Remova arquivos temporários e shaders antigos que geram travamentos.
              </div>
            </button>
          </div>
        </div>
      ) : (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => handleToggleGuide(true)}
            className="text-[11px] text-[#565D6D] hover:text-[#10B981] transition-colors"
          >
            Mostrar guia de 3 passos
          </button>
        </div>
      )}

      {/* Barra de Metadados do Sistema (estilo bancada) */}
      <div className="bg-[#111317] border border-[#22262F] rounded-md px-4 py-3 grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div>
          <div className="text-[10px] uppercase tracking-wider text-[#565D6D]">
            SISTEMA OPERACIONAL
          </div>
          <div className="font-medium text-[#F3F4F6] truncate mt-0.5">
            {telemetry?.system.osName ?? 'Windows'}
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wider text-[#565D6D]">VERSÃO</div>
          <div className="font-telemetry text-[#F3F4F6] truncate mt-0.5">
            {telemetry?.system.osRelease ?? '--'}
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wider text-[#565D6D]">TEMPO LIGADO</div>
          <div className="font-telemetry text-[#F3F4F6] truncate mt-0.5">
            {telemetry?.system.uptimeFormatted ?? '--'}
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wider text-[#565D6D]">
            MODELO DO DISCO
          </div>
          <div className="font-telemetry text-[#F3F4F6] truncate mt-0.5" title={telemetry?.disk.diskModel}>
            {telemetry?.disk.diskModel ?? '--'}
          </div>
        </div>
      </div>

      {/* Detecção Automática de Jogos (.exe) */}
      <div className="bg-[#111317] border border-[#22262F] rounded-md overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[#22262F] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-[13px] font-semibold text-[#F3F4F6]">
              Detecção Automática de Jogos
            </h2>
            {tier !== 'PRO' && (
              <button
                onClick={onOpenProModal}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#F59E0B]/10 text-[#F59E0B] border border-[#F59E0B]/30"
              >
                <Lock className="w-2.5 h-2.5" strokeWidth={1.5} /> PRO
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleScanLibrary}
              disabled={scanningLibrary}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium bg-[#181B20] border border-[#22262F] text-[#F3F4F6] hover:border-[#3B82F6]"
            >
              <Radar className={`w-3.5 h-3.5 text-[#3B82F6] ${scanningLibrary ? 'animate-spin' : ''}`} strokeWidth={1.5} />
              <span>{scanningLibrary ? 'Escaneando...' : 'Escanear Steam/Epic/Riot'}</span>
            </button>
            <button
              onClick={handlePickExe}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium bg-[#181B20] border border-[#22262F] text-[#F3F4F6] hover:border-[#565D6D]"
            >
              <FolderSearch className="w-3.5 h-3.5 text-[#8B92A0]" strokeWidth={1.5} />
              <span>Selecionar .exe</span>
            </button>
          </div>
        </div>

        <form
          onSubmit={handleManualAdd}
          className="px-4 py-2 border-b border-[#22262F] bg-[#0A0B0E]/60 grid grid-cols-1 sm:grid-cols-3 gap-2"
        >
          <input
            type="text"
            value={customGameTitle}
            onChange={(e) => setCustomGameTitle(e.target.value)}
            placeholder="Nome do jogo (ex.: Counter-Strike 2)"
            className="px-2.5 py-1.5 rounded bg-[#181B20] border border-[#22262F] text-xs text-[#F3F4F6] placeholder-[#565D6D] focus:outline-none focus:border-[#10B981]"
          />
          <input
            type="text"
            value={customExeName}
            onChange={(e) => setCustomExeName(e.target.value)}
            placeholder="Executável (ex.: cs2.exe)"
            className="px-2.5 py-1.5 rounded bg-[#181B20] border border-[#22262F] font-telemetry text-xs text-[#F3F4F6] placeholder-[#565D6D] focus:outline-none focus:border-[#10B981]"
          />
          <button
            type="submit"
            className="flex items-center justify-center gap-1.5 px-3 py-1.5 rounded bg-[#181B20] border border-[#22262F] hover:border-[#10B981]/50 text-xs font-medium text-[#F3F4F6]"
          >
            <Plus className="w-3.5 h-3.5 text-[#10B981]" strokeWidth={1.5} />
            <span>Registrar Jogo</span>
          </button>
        </form>

        <table className="w-full text-left text-xs">
          <tbody className="divide-y divide-[#22262F]">
            {autoGames.length === 0 ? (
              <tr>
                <td className="px-4 py-4 text-[#8B92A0] text-center">
                  Nenhum jogo cadastrado ainda — clique em <strong className="text-[#F3F4F6]">Escanear Steam/Epic/Riot</strong> ou adicione o <span className="font-telemetry">.exe</span> manualmente para ativar o Modo Jogo automático.
                </td>
              </tr>
            ) : (
              autoGames.map((game) => (
              <tr key={game.id} className="hover:bg-[#181B20]/40">
                <td className="px-4 py-2 font-medium text-[#F3F4F6]">{game.name}</td>
                <td className="px-4 py-2 font-telemetry text-[#10B981]">{game.exeName}</td>
                <td className="px-4 py-2 font-telemetry text-[11px] text-[#565D6D] max-w-[280px] truncate hidden md:table-cell">
                  {game.exePath}
                </td>
                <td className="px-4 py-2 text-right">
                  <div className="inline-flex items-center gap-2">
                    <button
                      onClick={() => onToggleAutoGame(game.id, !game.enabled)}
                      className={`px-2 py-0.5 rounded text-[10px] font-telemetry border ${
                        game.enabled
                          ? 'bg-[#10B981]/10 text-[#10B981] border-[#10B981]/30'
                          : 'bg-[#181B20] text-[#8B92A0] border-[#22262F]'
                      }`}
                    >
                      {game.enabled ? 'ATIVO' : 'PAUSADO'}
                    </button>
                    <button
                      onClick={() => onRemoveAutoGame(game.id)}
                      aria-label={`Remover ${game.name}`}
                      className="p-1 rounded text-[#565D6D] hover:text-[#EF4444]"
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                    </button>
                  </div>
                </td>
              </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
