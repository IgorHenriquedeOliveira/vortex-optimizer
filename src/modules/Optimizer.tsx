import React, { useEffect, useState } from 'react';
import {
  RefreshCw,
  Shield,
  Crosshair,
  Gauge,
  RotateCcw,
  Lock,
  HelpCircle,
  Terminal,
  Trash2,
  Download,
  CheckCircle2,
  RotateCw,
} from 'lucide-react';
import type {
  EssentialRuntimeEntry,
  PresetId,
  SaasTier,
  TweakHistoryEntry,
  TweakStatus,
  UwpAppEntry,
} from '../types/vortex';

interface OptimizerProps {
  tweaks: TweakStatus[];
  history: TweakHistoryEntry[];
  tier: SaasTier;
  busyTweakId: string | null;
  busyPreset: PresetId | null;
  onToggleTweak: (tweak: TweakStatus, nextState: boolean) => void;
  onApplyPreset: (presetId: PresetId) => void;
  onRevertHistory: (historyId: string) => void;
  onRefresh: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

type MatrixTab = 'universal' | 'win11' | 'uwp' | 'runtimes';

const RISK_META: Record<
  TweakStatus['riskLevel'],
  { dot: string; label: string }
> = {
  safe: { dot: 'bg-[#3B82F6]', label: 'Seguro' },
  moderate: { dot: 'bg-[#F59E0B]', label: 'Moderado' },
  sensitive: { dot: 'bg-[#EF4444]', label: 'Sensível' },
};

const MatrixSwitchCell: React.FC<{
  tweak: TweakStatus;
  tier: SaasTier;
  busy: boolean;
  onToggle: (tweak: TweakStatus, nextState: boolean) => void;
}> = ({ tweak, tier, busy, onToggle }) => {
  const [expanded, setExpanded] = useState(false);
  const locked = Boolean(tweak.proOnly && tier !== 'PRO');
  const risk = RISK_META[tweak.riskLevel ?? 'safe'];

  return (
    <div className="rounded-md bg-[#161619]/70 border border-[#222226] hover:border-[#33333b] transition-colors">
      <div className="px-3 py-2.5 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          {/* Switch compacto 32x18px à esquerda estilo matriz densa moderna */}
          <button
            type="button"
            onClick={() => onToggle(tweak, !tweak.enabled)}
            disabled={busy}
            aria-label={`Alternar ${tweak.title}`}
            className={`relative w-[32px] h-[18px] rounded-full border tactile-switch shrink-0 flex items-center ${
              locked
                ? 'bg-[#0B0B0C] border-[#222226] cursor-pointer'
                : tweak.enabled
                  ? 'bg-[#FF5500]/25 border-[#FF5500]'
                  : 'bg-[#0B0B0C] border-[#222226] hover:border-[#5A5A64]'
            } ${busy ? 'opacity-50 cursor-wait' : ''}`}
          >
            <span
              className={`w-[12px] h-[12px] rounded-full tactile-switch ${
                tweak.enabled
                  ? 'translate-x-[16px] bg-[#FF5500]'
                  : 'translate-x-[2px] bg-[#94949E]'
              }`}
            />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${risk.dot}`}
                title={`Nível de impacto: ${risk.label}`}
              />
              <span className="text-[12.5px] font-medium text-[#F4F4F5] truncate">
                {tweak.title}
              </span>
              {tweak.proOnly && (
                <span className="inline-flex items-center gap-0.5 px-1 py-0.2 rounded text-[9px] font-telemetry bg-[#FF5500]/10 text-[#FF5500] border border-[#FF5500]/30">
                  <Lock className="w-2.5 h-2.5" strokeWidth={1.5} /> PRO
                </span>
              )}
              {tweak.requiresRestart && (
                <span className="px-1 py-0.2 rounded text-[9px] font-telemetry bg-[#F59E0B]/10 text-[#F59E0B] border border-[#F59E0B]/25">
                  Reinício
                </span>
              )}
            </div>
            <div className="text-[11px] text-[#94949E] truncate">{tweak.description}</div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`hidden sm:inline font-telemetry text-[10px] px-1.5 py-0.5 rounded bg-[#0B0B0C] border border-[#222226] ${
              tweak.enabled ? 'text-[#10B981]' : 'text-[#5A5A64]'
            }`}
          >
            {tweak.currentValueLabel}
          </span>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            title="Ver comando e detalhes técnicos"
            className={`p-1 rounded transition-colors ${
              expanded ? 'text-[#FF5500]' : 'text-[#5A5A64] hover:text-[#94949E]'
            }`}
          >
            <HelpCircle className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {expanded && (
        <div className="px-3 py-2 border-t border-[#222226] bg-[#0B0B0C] space-y-1 text-[11px]">
          <div className="flex items-center justify-between gap-2 text-[#94949E]">
            <span>{tweak.technicalNote}</span>
            <span className="font-telemetry text-[10px] text-[#5A5A64]">Risco: {risk.label}</span>
          </div>
          <div className="flex items-center gap-1.5 font-telemetry text-[10px] text-[#5A5A64] truncate">
            <Terminal className="w-3 h-3 text-[#FF5500] shrink-0" strokeWidth={1.5} />
            <span className="truncate">{tweak.registryOrCommand}</span>
          </div>
        </div>
      )}
    </div>
  );
};

export const Optimizer: React.FC<OptimizerProps> = ({
  tweaks,
  history,
  tier,
  busyTweakId,
  busyPreset,
  onToggleTweak,
  onApplyPreset,
  onRevertHistory,
  onRefresh,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<MatrixTab>('universal');
  const [needsRestartBanner, setNeedsRestartBanner] = useState(false);

  // Apps UWP & Runtimes
  const [uwpApps, setUwpApps] = useState<UwpAppEntry[]>([]);
  const [busyUwp, setBusyUwp] = useState<string | null>(null);
  const [runtimes, setRuntimes] = useState<EssentialRuntimeEntry[]>([]);
  const [busyRuntime, setBusyRuntime] = useState<string | null>(null);
  const [loadingExtras, setLoadingExtras] = useState(false);

  useEffect(() => {
    const hasRestartChange = history.some((h) => {
      const def = tweaks.find((t) => t.id === h.tweakId);
      return Boolean(def?.requiresRestart);
    });
    if (hasRestartChange) setNeedsRestartBanner(true);
  }, [history, tweaks]);

  useEffect(() => {
    if (activeTab === 'uwp' && uwpApps.length === 0) {
      setLoadingExtras(true);
      void window.vortexAPI.getUwpApps().then((list) => {
        setUwpApps(list);
        setLoadingExtras(false);
      });
    } else if (activeTab === 'runtimes' && runtimes.length === 0) {
      setLoadingExtras(true);
      void window.vortexAPI.getEssentialRuntimes().then((list) => {
        setRuntimes(list);
        setLoadingExtras(false);
      });
    }
  }, [activeTab, uwpApps.length, runtimes.length]);

  const universalGroups: { title: string; items: TweakStatus[] }[] = [
    { title: 'Processador & Energia', items: tweaks.filter((t) => t.category === 'cpu') },
    { title: 'GPU & Renderização', items: tweaks.filter((t) => t.category === 'gpu') },
    { title: 'Memória & Armazenamento', items: tweaks.filter((t) => t.category === 'memory') },
    { title: 'Sistema & Interface', items: tweaks.filter((t) => t.category === 'system') },
  ];

  const win11Tweaks = tweaks.filter((t) => t.category === 'win11');
  const activeCount = tweaks.filter((t) => t.enabled).length;

  const presets: {
    id: PresetId;
    title: string;
    desc: string;
    badge: string;
    proOnly?: boolean;
    icon: typeof Shield;
  }[] = [
    {
      id: 'safe',
      title: 'Modo Seguro',
      desc: 'Power Throttling, Flip Model, Standby, NTFS, USB e limpeza de bcdedit.',
      badge: 'RECOMENDADO',
      icon: Shield,
    },
    {
      id: 'competitive',
      title: 'Modo Competitivo',
      desc: 'Preparação completa: Desempenho Máximo, MMCSS, MPO Off, 0.50ms e 0x26.',
      badge: 'ESTÁGIO PRO',
      proOnly: true,
      icon: Crosshair,
    },
    {
      id: 'lowend',
      title: 'PC de Entrada',
      desc: 'Economia máxima de RAM (hibernação off, SysMain off, transparência off).',
      badge: 'LEVE',
      icon: Gauge,
    },
  ];

  const handleRestartNow = async () => {
    const res = await window.vortexAPI.restartComputerNow();
    if (!res.ok) {
      onNotify(res.error || 'Reinicie o Windows manualmente pelo Menu Iniciar.', true);
    }
  };

  return (
    <div className="space-y-4">
      {/* Cabeçalho + Aviso Persistente de Reinicialização */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-semibold text-[#F4F4F5] tracking-[-0.015em]">
            Matriz de Otimização & Sistema
          </h1>
          <p className="text-xs text-[#94949E]">
            Ajustes de alto rendimento em 2 colunas com semáforo de risco e reversão completa
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {needsRestartBanner && (
            <button
              onClick={handleRestartNow}
              className="flex items-center gap-1.5 px-3 py-1 rounded bg-[#FF5500]/15 border border-[#FF5500]/45 text-xs font-medium text-[#FF5500] hover:bg-[#FF5500]/25"
            >
              <RotateCw className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Reinicie para aplicar alterações</span>
            </button>
          )}
          <span className="px-2.5 py-1 rounded bg-[#111113] border border-[#222226] font-telemetry text-xs text-[#94949E]">
            Ativos: <span className="text-[#FF5500]">{activeCount}/{tweaks.length}</span>
          </span>
          <button
            onClick={onRefresh}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#161619] border border-[#222226] text-xs text-[#F4F4F5] hover:border-[#5A5A64]"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#94949E]" strokeWidth={1.5} />
            <span>Reavaliar</span>
          </button>
        </div>
      </div>

      {/* Presets Rápidos */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {presets.map((p) => {
          const Icon = p.icon;
          const locked = Boolean(p.proOnly && tier !== 'PRO');
          const loading = busyPreset === p.id;
          return (
            <div
              key={p.id}
              className="bg-[#111113] border border-[#222226] rounded-lg p-3 flex items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-1.5">
                  <Icon className="w-3.5 h-3.5 text-[#FF5500] shrink-0" strokeWidth={1.5} />
                  <span className="text-xs font-semibold text-[#F4F4F5] truncate">{p.title}</span>
                  {locked && <Lock className="w-3 h-3 text-[#FF5500]" strokeWidth={1.5} />}
                </div>
                <p className="text-[11px] text-[#94949E] truncate" title={p.desc}>
                  {p.desc}
                </p>
              </div>
              <button
                onClick={() => onApplyPreset(p.id)}
                disabled={busyPreset !== null}
                className={`px-3 py-1.5 rounded text-[11px] font-semibold shrink-0 border transition-colors ${
                  p.id === 'competitive'
                    ? 'bg-[#FF5500] text-[#0B0B0C] border-[#FF5500] hover:bg-[#FF661A]'
                    : 'bg-[#161619] text-[#F4F4F5] border-[#222226] hover:border-[#FF5500]/50'
                } disabled:opacity-50`}
              >
                {loading ? 'Aplicando...' : 'Aplicar'}
              </button>
            </div>
          );
        })}
      </div>

      {/* Navegação por Abas estilo Matriz Moderna */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#222226] pb-2">
        <div className="flex flex-wrap items-center gap-1">
          {[
            { id: 'universal' as const, label: 'Desempenho Universal' },
            { id: 'win11' as const, label: 'Windows 11 & USB/BCD' },
            { id: 'uwp' as const, label: 'Apps UWP' },
            { id: 'runtimes' as const, label: 'Runtimes Essenciais' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-1.5 rounded text-xs font-medium border transition-colors ${
                activeTab === tab.id
                  ? 'bg-[#161619] text-[#F4F4F5] border-[#FF5500]/50'
                  : 'text-[#94949E] border-transparent hover:text-[#F4F4F5]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Legenda do Semáforo */}
        <div className="flex items-center gap-3 text-[10px] text-[#94949E]">
          <span className="flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[#3B82F6]" /> Seguro
          </span>
          <span className="flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[#F59E0B]" /> Moderado
          </span>
          <span className="flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[#EF4444]" /> Sensível
          </span>
        </div>
      </div>

      {/* Aba 1: Matriz 2 Colunas — Desempenho Universal */}
      {activeTab === 'universal' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {universalGroups.map((group) => (
            <section
              key={group.title}
              className="bg-[#111113] border border-[#222226] rounded-lg p-3.5 space-y-2.5"
            >
              <div className="flex items-center justify-between px-1">
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#94949E]">
                  {group.title}
                </h2>
                <span className="font-telemetry text-[10px] text-[#5A5A64]">
                  {group.items.filter((i) => i.enabled).length}/{group.items.length}
                </span>
              </div>
              <div className="space-y-2">
                {group.items.map((tweak) => (
                  <MatrixSwitchCell
                    key={tweak.id}
                    tweak={tweak}
                    tier={tier}
                    busy={busyTweakId === tweak.id}
                    onToggle={onToggleTweak}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Aba 2: Windows 11, VBS/HVCI, USB & Limpeza de bcdedit */}
      {activeTab === 'win11' && (
        <section className="bg-[#111113] border border-[#222226] rounded-lg p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-[#94949E]">
              Windows 11, VBS/HVCI, USB Polling & Timer TSC
            </h2>
            <span className="font-telemetry text-[10px] text-[#5A5A64]">
              {win11Tweaks.filter((i) => i.enabled).length}/{win11Tweaks.length} ativos
            </span>
          </div>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5">
            {win11Tweaks.map((tweak) => (
              <MatrixSwitchCell
                key={tweak.id}
                tweak={tweak}
                tier={tier}
                busy={busyTweakId === tweak.id}
                onToggle={onToggleTweak}
              />
            ))}
          </div>
        </section>
      )}

      {/* Aba 3: Apps UWP com Remoção & Restauração */}
      {activeTab === 'uwp' && (
        <div className="space-y-4">
          <div className="bg-[#111113] border border-[#222226] rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[#94949E]">
              Remova aplicativos nativos pré-instalados do Windows sem quebrar a Microsoft Store. Itens removidos ficam disponíveis para restauração abaixo.
            </div>
            <button
              onClick={async () => {
                setBusyUwp('__REC__');
                const res = await window.vortexAPI.removeRecommendedUwpApps();
                setBusyUwp(null);
                if (res.ok && res.data) {
                  setUwpApps(res.data);
                  onNotify('Apps recomendados removidos.');
                }
              }}
              disabled={busyUwp !== null || loadingExtras}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#FF5500] text-[#0B0B0C] text-xs font-semibold hover:bg-[#FF661A] disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>{busyUwp === '__REC__' ? 'Removendo...' : 'Remover Recomendados'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {uwpApps.map((appItem) => (
              <div
                key={appItem.id}
                className="bg-[#111113] border border-[#222226] rounded-lg p-3.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-medium text-[#F4F4F5] truncate">
                      {appItem.displayName}
                    </span>
                    {appItem.recommendedRemove && appItem.installed && (
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-telemetry bg-[#FF5500]/10 text-[#FF5500] border border-[#FF5500]/25">
                        RECOMENDADO
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#94949E] truncate">{appItem.description}</p>
                </div>

                {appItem.installed ? (
                  <button
                    onClick={async () => {
                      setBusyUwp(appItem.packageName);
                      const res = await window.vortexAPI.removeUwpApp(appItem.packageName);
                      setBusyUwp(null);
                      if (res.ok && res.data) {
                        setUwpApps(res.data);
                        onNotify(`${appItem.displayName} removido.`);
                      } else {
                        onNotify(res.error || 'Falha ao remover pacote.', true);
                      }
                    }}
                    disabled={busyUwp === appItem.packageName}
                    className="px-2.5 py-1 rounded text-[11px] font-medium bg-[#161619] border border-[#222226] text-[#EF4444] hover:border-[#EF4444]/60 shrink-0"
                  >
                    {busyUwp === appItem.packageName ? '...' : 'Remover'}
                  </button>
                ) : (
                  <button
                    onClick={async () => {
                      setBusyUwp(appItem.packageName);
                      const res = await window.vortexAPI.restoreUwpApp(appItem.packageName);
                      setBusyUwp(null);
                      if (res.ok && res.data) {
                        setUwpApps(res.data);
                        onNotify(`${appItem.displayName} restaurado.`);
                      } else {
                        onNotify(res.error || 'Falha ao restaurar pacote.', true);
                      }
                    }}
                    disabled={busyUwp === appItem.packageName}
                    className="px-2.5 py-1 rounded text-[11px] font-medium bg-[#161619] border border-[#10B981]/30 text-[#10B981] hover:bg-[#10B981]/10 shrink-0"
                  >
                    {busyUwp === appItem.packageName ? '...' : 'Restaurar'}
                  </button>
                )}
              </div>
            ))}
            {loadingExtras && uwpApps.length === 0 && (
              <div className="col-span-2 p-6 text-center text-xs text-[#94949E]">
                Consultando pacotes Appx instalados no Windows...
              </div>
            )}
          </div>
        </div>
      )}

      {/* Aba 4: Runtimes Essenciais via winget */}
      {activeTab === 'runtimes' && (
        <div className="bg-[#111113] border border-[#222226] rounded-lg divide-y divide-[#222226] overflow-hidden">
          {runtimes.map((rt) => (
            <div key={rt.id} className="px-4 py-3 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-medium text-[#F4F4F5]">{rt.name}</span>
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-telemetry bg-[#0B0B0C] border border-[#222226] text-[#94949E]">
                    {rt.category}
                  </span>
                </div>
                <div className="text-[11px] text-[#94949E]">
                  {rt.description} • <span className="font-telemetry text-[#5A5A64]">{rt.wingetId}</span>
                </div>
              </div>

              {rt.installed ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-telemetry bg-[#10B981]/10 text-[#10B981] border border-[#10B981]/25 shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.5} /> Instalado
                </span>
              ) : (
                <button
                  onClick={async () => {
                    setBusyRuntime(rt.wingetId);
                    const res = await window.vortexAPI.installEssentialRuntime(rt.wingetId);
                    setBusyRuntime(null);
                    if (res.ok && res.data) {
                      setRuntimes(res.data);
                      onNotify(`${rt.name} instalado via winget.`);
                    } else {
                      onNotify(res.error || `Falha ao instalar ${rt.name}.`, true);
                    }
                  }}
                  disabled={busyRuntime === rt.wingetId}
                  className="flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium bg-[#161619] border border-[#222226] text-[#F4F4F5] hover:border-[#FF5500] shrink-0"
                >
                  <Download className="w-3.5 h-3.5 text-[#FF5500]" strokeWidth={1.5} />
                  <span>{busyRuntime === rt.wingetId ? 'Instalando...' : 'Instalar'}</span>
                </button>
              )}
            </div>
          ))}
          {loadingExtras && runtimes.length === 0 && (
            <div className="p-6 text-center text-xs text-[#94949E]">
              Verificando bibliotecas instaladas via winget...
            </div>
          )}
        </div>
      )}

      {/* Histórico Granular de Reversão Individual */}
      {history.length > 0 && (
        <section className="bg-[#111113] border border-[#222226] rounded-lg overflow-hidden">
          <div className="px-4 py-2.5 bg-[#0B0B0C]/60 border-b border-[#222226] text-xs font-medium text-[#94949E]">
            Histórico Persistente (Desfazer Ajuste Individual)
          </div>
          <div className="divide-y divide-[#222226] max-h-44 overflow-y-auto">
            {history.slice(0, 8).map((entry) => (
              <div
                key={entry.id}
                className="px-4 py-2 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-medium text-[#F4F4F5]">{entry.tweakTitle}</span>
                  <span className="font-telemetry text-[11px] text-[#5A5A64] ml-2">
                    {entry.previousEnabled ? 'Ativo' : 'Padrão'} →{' '}
                    {entry.appliedEnabled ? 'Ativo' : 'Padrão'} •{' '}
                    {new Date(entry.timestamp).toLocaleTimeString('pt-BR')}
                  </span>
                </div>
                <button
                  onClick={() => onRevertHistory(entry.id)}
                  className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] bg-[#161619] border border-[#222226] text-[#F4F4F5] hover:border-[#FF5500] shrink-0"
                >
                  <RotateCcw className="w-3 h-3 text-[#FF5500]" strokeWidth={1.5} />
                  <span>Desfazer</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
