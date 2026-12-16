import React, { useEffect, useState } from 'react';
import {
  Search,
  Trash2,
  CheckSquare,
  Square,
  ChevronDown,
  ChevronRight,
  Info,
  CheckCircle2,
  Lock,
  Rocket,
  HardDrive,
} from 'lucide-react';
import type { CleanerCategory, CleanResult, SaasTier, StartupAppEntry } from '../types/vortex';

interface CleanerProps {
  tier: SaasTier;
  onOpenProModal: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, idx);
  return `${val.toFixed(idx >= 2 ? 2 : 0)} ${units[idx]}`;
}

const SEGMENT_COLORS: Record<CleanerCategory['id'], string> = {
  gpu_shaders: '#FF5500',
  os_temp: '#3B82F6',
  launcher_caches: '#10B981',
};

export const Cleaner: React.FC<CleanerProps> = ({ tier, onOpenProModal, onNotify }) => {
  const [subTab, setSubTab] = useState<'clean' | 'startup'>('clean');
  const [categories, setCategories] = useState<CleanerCategory[]>([]);
  const [selected, setSelected] = useState<Record<CleanerCategory['id'], boolean>>({
    gpu_shaders: tier === 'PRO',
    os_temp: true,
    launcher_caches: true,
  });
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [scanning, setScanning] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [lastResult, setLastResult] = useState<CleanResult | null>(null);

  // Inicialização do Windows
  const [startupApps, setStartupApps] = useState<StartupAppEntry[]>([]);
  const [startupQuery, setStartupQuery] = useState('');
  const [busyStartupId, setBusyStartupId] = useState<string | null>(null);

  const runScan = async () => {
    setScanning(true);
    try {
      const [scanned, startups] = await Promise.all([
        window.vortexAPI.scanCleanerCategories(),
        window.vortexAPI.getStartupApps(),
      ]);
      setCategories(scanned);
      setStartupApps(startups);
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => {
    void runScan();
  }, []);

  const totalReclaimable = categories.reduce((sum, c) => sum + c.reclaimableBytes, 0);

  const totalSelectedBytes = categories.reduce((sum, cat) => {
    const locked = Boolean(cat.proOnly && tier !== 'PRO');
    return !locked && selected[cat.id] ? sum + cat.reclaimableBytes : sum;
  }, 0);

  const selectedIds = (Object.keys(selected) as CleanerCategory['id'][]).filter((k) => {
    const cat = categories.find((c) => c.id === k);
    return selected[k] && !(cat?.proOnly && tier !== 'PRO');
  });

  const handleClean = async () => {
    if (selectedIds.length === 0) return;
    setCleaning(true);
    try {
      const res = await window.vortexAPI.runCleaner(selectedIds);
      if (!res.ok || !res.data) {
        onNotify(res.error || 'Erro ao executar a limpeza.', true);
        return;
      }
      setLastResult(res.data);
      onNotify(`${formatBytes(res.data.freedBytes)} liberados em ${res.data.deletedFiles} arquivos.`);
      await runScan();
    } finally {
      setCleaning(false);
    }
  };

  const handleToggleStartup = async (item: StartupAppEntry) => {
    setBusyStartupId(item.id);
    const res = await window.vortexAPI.toggleStartupApp(item, !item.enabled);
    setBusyStartupId(null);
    if (!res.ok || !res.data) {
      onNotify(res.error || 'Falha ao alterar programa da inicialização.', true);
      return;
    }
    setStartupApps(res.data);
    onNotify(`${item.name} ${!item.enabled ? 'ativado' : 'desativado'} na inicialização do Windows.`);
  };

  const filteredStartups = startupApps.filter(
    (s) =>
      s.name.toLowerCase().includes(startupQuery.toLowerCase()) ||
      s.command.toLowerCase().includes(startupQuery.toLowerCase())
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-semibold text-[#F4F4F5] tracking-[-0.015em]">
            Limpeza & Inicialização
          </h1>
          <p className="text-xs text-[#94949E]">
            Inspetor de Shader Cache da GPU, arquivos temporários e controle de programas no boot
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={runScan}
            disabled={scanning || cleaning}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#161619] border border-[#222226] text-xs font-medium text-[#F4F4F5] hover:border-[#5A5A64] disabled:opacity-50"
          >
            <Search className={`w-3.5 h-3.5 text-[#94949E] ${scanning ? 'animate-pulse' : ''}`} strokeWidth={1.5} />
            <span>{scanning ? 'Analisando...' : 'Reescanear'}</span>
          </button>

          {subTab === 'clean' && (
            <button
              onClick={handleClean}
              disabled={cleaning || scanning || selectedIds.length === 0}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded bg-[#FF5500] text-[#0B0B0C] text-xs font-semibold hover:bg-[#FF661A] disabled:opacity-40"
            >
              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>
                {cleaning ? 'Limpando...' : `Limpar Selecionados (${formatBytes(totalSelectedBytes)})`}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Sub-abas estilo Sistema */}
      <div className="flex items-center justify-between gap-3 border-b border-[#222226] pb-2">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setSubTab('clean')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium border transition-colors ${
              subTab === 'clean'
                ? 'bg-[#161619] text-[#F4F4F5] border-[#FF5500]/50'
                : 'text-[#94949E] border-transparent hover:text-[#F4F4F5]'
            }`}
          >
            <HardDrive className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Limpeza Profunda</span>
          </button>
          <button
            onClick={() => setSubTab('startup')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-medium border transition-colors ${
              subTab === 'startup'
                ? 'bg-[#161619] text-[#F4F4F5] border-[#FF5500]/50'
                : 'text-[#94949E] border-transparent hover:text-[#F4F4F5]'
            }`}
          >
            <Rocket className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Inicialização ({startupApps.length})</span>
          </button>
        </div>

        <span className="px-2 py-0.5 rounded text-[10px] font-telemetry bg-[#10B981]/10 text-[#10B981] border border-[#10B981]/25">
          {subTab === 'clean'
            ? `${formatBytes(totalReclaimable)} recuperáveis`
            : `${startupApps.filter((s) => s.enabled).length} ativos no boot`}
        </span>
      </div>

      {subTab === 'clean' ? (
        <>
          {/* Barra Segmentada */}
          <div className="bg-[#111113] border border-[#222226] rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#F4F4F5]">Espaço Recuperável por Categoria</span>
              <span className="font-telemetry text-[#F4F4F5]">{formatBytes(totalReclaimable)}</span>
            </div>

            <div className="w-full h-2.5 rounded bg-[#0B0B0C] border border-[#222226] overflow-hidden flex">
              {categories.map((cat) => {
                const pct = totalReclaimable > 0 ? (cat.reclaimableBytes / totalReclaimable) * 100 : 0;
                if (pct <= 0) return null;
                return (
                  <div
                    key={cat.id}
                    style={{
                      width: `${pct}%`,
                      backgroundColor: SEGMENT_COLORS[cat.id],
                    }}
                    title={`${cat.title}: ${formatBytes(cat.reclaimableBytes)}`}
                  />
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-[11px]">
              {categories.map((cat) => (
                <div key={cat.id} className="flex items-center gap-1.5 text-[#94949E]">
                  <span
                    className="w-2 h-2 rounded-xs"
                    style={{ backgroundColor: SEGMENT_COLORS[cat.id] }}
                  />
                  <span>{cat.title}:</span>
                  <span className="font-telemetry text-[#F4F4F5]">
                    {formatBytes(cat.reclaimableBytes)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {lastResult && (
            <div className="bg-[#111113] border border-[#10B981]/40 rounded-lg p-4 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#10B981]">
                  <CheckCircle2 className="w-4 h-4" strokeWidth={1.5} />
                  <span>Limpeza Concluída — {formatBytes(lastResult.freedBytes)} Liberados</span>
                </div>
                <span className="font-telemetry text-[11px] text-[#5A5A64]">
                  {new Date(lastResult.timestamp).toLocaleTimeString('pt-BR')}
                </span>
              </div>
              <div className="flex flex-wrap gap-4 text-[11px] font-telemetry text-[#94949E]">
                <span>Arquivos removidos: {lastResult.deletedFiles.toLocaleString('pt-BR')}</span>
                <span>Em uso ignorados: {lastResult.skippedLockedFiles.toLocaleString('pt-BR')}</span>
              </div>
              {lastResult.shaderNotice && (
                <div className="flex items-start gap-2 text-[11px] text-[#F59E0B] bg-[#0B0B0C] border border-[#222226] rounded px-3 py-2">
                  <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" strokeWidth={1.5} />
                  <span>
                    Aviso de Shader Cache: os caches DirectX/NVIDIA/AMD foram limpos. Na primeira partida, os jogos recompilarão shaders brevemente.
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="bg-[#111113] border border-[#222226] rounded-lg divide-y divide-[#222226] overflow-hidden">
            {categories.map((cat) => {
              const lockedByTier = Boolean(cat.proOnly && tier !== 'PRO');
              const isChecked = !lockedByTier && selected[cat.id];
              const isExpanded = Boolean(expanded[cat.id]);

              return (
                <div key={cat.id}>
                  <div className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-[#161619]/40 transition-colors">
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        onClick={() => {
                          if (lockedByTier) {
                            onOpenProModal();
                            return;
                          }
                          setSelected((prev) => ({ ...prev, [cat.id]: !prev[cat.id] }));
                        }}
                        aria-label={`Selecionar ${cat.title}`}
                        className="shrink-0"
                      >
                        {lockedByTier ? (
                          <Lock className="w-4 h-4 text-[#FF5500]" strokeWidth={1.5} />
                        ) : isChecked ? (
                          <CheckSquare className="w-4 h-4 text-[#10B981]" strokeWidth={1.5} />
                        ) : (
                          <Square className="w-4 h-4 text-[#5A5A64]" strokeWidth={1.5} />
                        )}
                      </button>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-[13px] font-medium text-[#F4F4F5]">{cat.title}</span>
                          {cat.proOnly && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#FF5500]/10 text-[#FF5500] border border-[#FF5500]/30">
                              <Lock className="w-2.5 h-2.5" strokeWidth={1.5} /> PRO
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#94949E] mt-0.5">{cat.subtitle}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right font-telemetry">
                        <div className="text-xs font-medium text-[#F4F4F5]">
                          {formatBytes(cat.reclaimableBytes)}
                        </div>
                        <div className="text-[10px] text-[#5A5A64]">
                          {cat.fileCount.toLocaleString('pt-BR')} arquivos
                        </div>
                      </div>
                      <button
                        onClick={() => setExpanded((prev) => ({ ...prev, [cat.id]: !prev[cat.id] }))}
                        aria-label={`Inspecionar diretórios de ${cat.title}`}
                        className="p-1 rounded bg-[#161619] border border-[#222226] text-[#94949E] hover:text-[#F4F4F5]"
                      >
                        {isExpanded ? (
                          <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.5} />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                        )}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-[#222226] bg-[#0B0B0C] px-4 py-2.5 divide-y divide-[#222226]/50">
                      {cat.paths.map((p) => (
                        <div key={p.path} className="py-1.5 flex items-center justify-between gap-4 text-xs">
                          <div className="min-w-0">
                            <div className="text-[#F4F4F5]">{p.label}</div>
                            <div className="text-[10px] font-telemetry text-[#5A5A64] truncate">
                              {p.path}
                            </div>
                          </div>
                          <div className="font-telemetry text-right shrink-0 text-[11px]">
                            <span className="text-[#F4F4F5]">{formatBytes(p.bytes)}</span>
                            <span className="text-[#5A5A64] ml-2">({p.files})</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      ) : (
        /* Aba Inicialização do Windows */
        <div className="bg-[#111113] border border-[#222226] rounded-lg overflow-hidden">
          <div className="p-3 border-b border-[#222226] bg-[#0B0B0C]/60">
            <input
              type="text"
              value={startupQuery}
              onChange={(e) => setStartupQuery(e.target.value)}
              placeholder="Buscar programa na inicialização..."
              className="w-full px-3 py-1.5 rounded bg-[#161619] border border-[#222226] text-xs text-[#F4F4F5] placeholder-[#5A5A64] focus:outline-none focus:border-[#FF5500]"
            />
          </div>

          <div className="divide-y divide-[#222226]">
            {filteredStartups.map((item) => (
              <div
                key={item.id}
                className="px-4 py-3 flex items-center justify-between gap-4 hover:bg-[#161619]/40"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-medium text-[#F4F4F5]">{item.name}</span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-telemetry bg-[#0B0B0C] border border-[#222226] text-[#5A5A64]">
                      {item.hive}
                    </span>
                  </div>
                  <div className="text-[11px] font-telemetry text-[#5A5A64] truncate mt-0.5">
                    {item.command}
                  </div>
                </div>

                <button
                  onClick={() => handleToggleStartup(item)}
                  disabled={busyStartupId === item.id}
                  className={`px-3 py-1 rounded text-[11px] font-telemetry border shrink-0 transition-colors ${
                    item.enabled
                      ? 'bg-[#10B981]/10 text-[#10B981] border-[#10B981]/30 hover:border-[#EF4444] hover:text-[#EF4444]'
                      : 'bg-[#161619] text-[#94949E] border-[#222226] hover:border-[#10B981] hover:text-[#10B981]'
                  }`}
                >
                  {busyStartupId === item.id
                    ? 'Alterando...'
                    : item.enabled
                      ? 'Ativado (Desativar)'
                      : 'Desativado (Restaurar)'}
                </button>
              </div>
            ))}
            {filteredStartups.length === 0 && (
              <div className="px-4 py-6 text-center text-xs text-[#5A5A64]">
                Nenhum programa encontrado nas chaves de inicialização.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
