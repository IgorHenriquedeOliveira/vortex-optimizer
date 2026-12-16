import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import type {
  AutoDetectGameEntry,
  BackupSnapshot,
  BenchmarkRun,
  GameBoostState,
  ModuleId,
  OptimizationProfile,
  PresetId,
  SaasState,
  TelemetrySnapshot,
  TweakHistoryEntry,
  TweakStatus,
} from './types/vortex';
import { TitleBar } from './components/TitleBar';
import { Sidebar } from './components/Sidebar';
import { ProGateModal } from './components/ProGateModal';
import { Dashboard } from './modules/Dashboard';
import { Optimizer } from './modules/Optimizer';
import { InputLag } from './modules/InputLag';
import { Cleaner } from './modules/Cleaner';
import { Drivers } from './modules/Drivers';
import { Benchmarks } from './modules/Benchmarks';
import { SafetyAndSaas } from './modules/SafetyAndSaas';

export const App: React.FC = () => {
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot | null>(null);
  const [cpuHistory, setCpuHistory] = useState<number[]>([]);
  const [gpuHistory, setGpuHistory] = useState<number[]>([]);
  const [ramHistory, setRamHistory] = useState<number[]>([]);
  const [diskHistory, setDiskHistory] = useState<number[]>([]);

  const [boostState, setBoostState] = useState<GameBoostState>({
    engaged: false,
    engagedAt: null,
    suspendedServices: [],
    standbyFreedMb: 0,
    previousPowerPlanGuid: null,
    activeAutoDetectedGame: null,
    estimatedFpsGainPercent: 0,
    estimatedLow1PercentGain: 0,
  });
  const [autoGames, setAutoGames] = useState<AutoDetectGameEntry[]>([]);
  const [tweaks, setTweaks] = useState<TweakStatus[]>([]);
  const [tweakHistory, setTweakHistory] = useState<TweakHistoryEntry[]>([]);
  const [backups, setBackups] = useState<BackupSnapshot[]>([]);
  const [profiles, setProfiles] = useState<OptimizationProfile[]>([]);
  const [benchHistory, setBenchHistory] = useState<BenchmarkRun[]>([]);
  const [saas, setSaas] = useState<SaasState>({
    tier: 'FREE',
    userEmail: '',
    licenseKeyMasked: null,
    machineFingerprint: 'LENDO-HWID',
    hardwareProfileBadge: 'Detectando hardware...',
    lastCloudSyncAt: null,
    cloudSyncEnabled: false,
    autoStandbyPurgeEnabled: true,
    autoStandbyThresholdPercent: 15,
  });

  const [busyBoost, setBusyBoost] = useState(false);
  const [busyTweakId, setBusyTweakId] = useState<string | null>(null);
  const [busyPreset, setBusyPreset] = useState<PresetId | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [proModalOpen, setProModalOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; isError: boolean } | null>(null);

  const notify = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  }, []);

  const loadInitialData = useCallback(async () => {
    const [boost, games, histList, snapList, saasInfo, profList, benches] =
      await Promise.all([
        window.vortexAPI.getGameBoostState(),
        window.vortexAPI.getAutoGames(),
        window.vortexAPI.getTweakHistory(),
        window.vortexAPI.getBackups(),
        window.vortexAPI.getSaasState(),
        window.vortexAPI.getProfiles(),
        window.vortexAPI.getBenchmarkHistory(),
      ]);

    setBoostState(boost);
    setAutoGames(games);
    setTweakHistory(histList);
    setBackups(snapList);
    setSaas(saasInfo);
    setProfiles(profList);
    setBenchHistory(benches);

    // Consulta estado dos parâmetros do sistema logo após o primeiro render para abertura instantânea
    window.setTimeout(async () => {
      try {
        setTweaks(await window.vortexAPI.getTweaks());
      } catch {
        // ignora falha transitória
      }
    }, 200);
  }, []);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  // Telemetria não-sobreposta (agenda próximo ciclo somente após concluir o atual)
  useEffect(() => {
    let mounted = true;
    let timerId: number | null = null;

    const poll = async () => {
      try {
        const [snap, boost] = await Promise.all([
          window.vortexAPI.getTelemetry(),
          window.vortexAPI.getGameBoostState(),
        ]);
        if (!mounted) return;
        setTelemetry(snap);
        setBoostState(boost);
        setCpuHistory((prev) => [...prev, snap.cpu.loadPercent].slice(-28));
        setGpuHistory((prev) => [...prev, snap.gpu.loadPercent ?? 0].slice(-28));
        setRamHistory((prev) => [...prev, snap.memory.usagePercent].slice(-28));
        setDiskHistory((prev) => [...prev, snap.disk.usagePercent].slice(-28));
      } catch {
        // ignora falha transitória
      } finally {
        if (mounted) {
          const delayMs = document.hidden ? 4500 : 1500;
          timerId = window.setTimeout(poll, delayMs);
        }
      }
    };

    void poll();
    return () => {
      mounted = false;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, []);

  const handleToggleBoost = async () => {
    setBusyBoost(true);
    try {
      const res = await window.vortexAPI.toggleGameBoost(!boostState.engaged);
      if (!res.ok || !res.data) {
        notify(res.error || 'Falha ao alternar o Modo Jogo.', true);
        return;
      }
      setBoostState(res.data);
      const [bks, twks] = await Promise.all([
        window.vortexAPI.getBackups(),
        window.vortexAPI.getTweaks(),
      ]);
      setBackups(bks);
      setTweaks(twks);
      notify(
        res.data.engaged
          ? `Modo Jogo ativado — ${res.data.standbyFreedMb} MB de memória Standby liberados.`
          : 'Modo Jogo desativado — plano de energia e serviços restaurados.'
      );
    } finally {
      setBusyBoost(false);
    }
  };

  const handleToggleTweak = async (tweak: TweakStatus, nextState: boolean) => {
    if (tweak.proOnly && saas.tier !== 'PRO') {
      setProModalOpen(true);
      return;
    }
    setBusyTweakId(tweak.id);
    try {
      const res = await window.vortexAPI.applyTweak(tweak.id, nextState);
      if (!res.ok || !res.data) {
        notify(res.error || `Falha ao atualizar ${tweak.title}.`, true);
        return;
      }
      setTweaks(res.data);
      setTweakHistory(await window.vortexAPI.getTweakHistory());
      setBackups(await window.vortexAPI.getBackups());
      notify(`${tweak.title} ${nextState ? 'ativado' : 'revertido'}.`);
    } finally {
      setBusyTweakId(null);
    }
  };

  const handleApplyPreset = async (presetId: PresetId) => {
    if (presetId === 'competitive' && saas.tier !== 'PRO') {
      setProModalOpen(true);
      return;
    }
    setBusyPreset(presetId);
    try {
      const res = await window.vortexAPI.applyPreset(presetId);
      if (!res.ok || !res.data) {
        notify(res.error || 'Falha ao aplicar perfil predefinido.', true);
        return;
      }
      setTweaks(res.data.tweaks);
      setTweakHistory(await window.vortexAPI.getTweakHistory());
      setBackups(await window.vortexAPI.getBackups());
      notify(`Perfil aplicado (${res.data.appliedCount} ajustes atualizados).`);
    } finally {
      setBusyPreset(null);
    }
  };

  const handleRevertHistory = async (historyId: string) => {
    const res = await window.vortexAPI.revertTweakHistoryEntry(historyId);
    if (!res.ok || !res.data) {
      notify(res.error || 'Falha ao desfazer ajuste.', true);
      return;
    }
    setTweaks(res.data);
    setTweakHistory(await window.vortexAPI.getTweakHistory());
    notify('Ajuste revertido ao valor anterior.');
  };

  const handleRestoreDefaults = async (snapshotId?: string) => {
    setRestoring(true);
    try {
      const res = await window.vortexAPI.restoreWindowsDefaults(snapshotId);
      if (!res.ok || !res.data) {
        notify(res.error || 'Falha ao restaurar os padrões do Windows.', true);
        return;
      }
      setTweaks(await window.vortexAPI.getTweaks());
      notify(res.data.message);
    } finally {
      setRestoring(false);
    }
  };

  const handleRequestElevation = async () => {
    const res = await window.vortexAPI.requestElevation();
    if (res.ok) {
      notify('Privilégios de Administrador verificados via UAC.');
    } else {
      notify(
        res.error || 'Modo usuário padrão ativo; alterações avançadas solicitarão UAC.',
        true
      );
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0A0B0E] text-[#F3F4F6] overflow-hidden border border-[#22262F]">
      <TitleBar
        hardwareBadge={saas.hardwareProfileBadge}
        tier={saas.tier}
        isAdmin={telemetry?.system.isAdmin ?? false}
        latestBackup={backups[0] ?? null}
        onRequestElevation={handleRequestElevation}
        onOpenProModal={() => setProModalOpen(true)}
      />

      <div className="flex-1 flex min-h-0">
        <Sidebar
          activeModule={activeModule}
          onSelectModule={setActiveModule}
          boostEngaged={boostState.engaged}
          tier={saas.tier}
          latestBackup={backups[0] ?? null}
          onRestoreDefaults={() => handleRestoreDefaults()}
          onOpenProModal={() => setProModalOpen(true)}
          restoring={restoring}
        />

        <main className="flex-1 overflow-y-auto p-5 bg-[#0A0B0E]">
          <div className="max-w-[1220px] mx-auto pb-8">
            {activeModule === 'dashboard' && (
              <Dashboard
                telemetry={telemetry}
                cpuHistory={cpuHistory}
                gpuHistory={gpuHistory}
                ramHistory={ramHistory}
                diskHistory={diskHistory}
                tweaks={tweaks}
                boostState={boostState}
                autoGames={autoGames}
                tier={saas.tier}
                busyBoost={busyBoost}
                onToggleBoost={handleToggleBoost}
                onNavigateModule={setActiveModule}
                onAddAutoGame={async (entry) => {
                  setAutoGames(await window.vortexAPI.addAutoGame(entry));
                  notify(`${entry.exeName} registrado para detecção automática.`);
                }}
                onRemoveAutoGame={async (id) => {
                  setAutoGames(await window.vortexAPI.removeAutoGame(id));
                }}
                onToggleAutoGame={async (id, enabled) => {
                  setAutoGames(await window.vortexAPI.toggleAutoGameEnabled(id, enabled));
                }}
                onOpenProModal={() => setProModalOpen(true)}
              />
            )}

            {activeModule === 'optimizer' && (
              <Optimizer
                tweaks={tweaks}
                history={tweakHistory}
                tier={saas.tier}
                busyTweakId={busyTweakId}
                busyPreset={busyPreset}
                onToggleTweak={handleToggleTweak}
                onApplyPreset={handleApplyPreset}
                onRevertHistory={handleRevertHistory}
                onRefresh={async () => {
                  setTweaks(await window.vortexAPI.getTweaks());
                  notify('Leitura do Registro e plano de energia atualizada.');
                }}
                onNotify={notify}
              />
            )}

            {activeModule === 'inputlag' && (
              <InputLag
                tweaks={tweaks}
                tier={saas.tier}
                busyTweakId={busyTweakId}
                onToggleTweak={handleToggleTweak}
                onOpenProModal={() => setProModalOpen(true)}
                onNotify={notify}
              />
            )}

            {activeModule === 'cleaner' && (
              <Cleaner
                tier={saas.tier}
                onOpenProModal={() => setProModalOpen(true)}
                onNotify={notify}
              />
            )}

            {activeModule === 'drivers' && <Drivers />}

            {activeModule === 'benchmarks' && (
              <Benchmarks
                boostState={boostState}
                tier={saas.tier}
                history={benchHistory}
                onSaveBenchmark={async (run) => {
                  setBenchHistory(await window.vortexAPI.saveBenchmarkRun(run));
                  notify(
                    `Benchmark ${run.label} salvo: ${run.avgFps} FPS médios / ${run.low1PercentFps} 1% Low.`
                  );
                }}
                onNavigateModule={setActiveModule}
                onOpenProModal={() => setProModalOpen(true)}
              />
            )}

            {activeModule === 'safety' && (
              <SafetyAndSaas
                saas={saas}
                backups={backups}
                profiles={profiles}
                tweaks={tweaks}
                restoring={restoring}
                onCreateSnapshot={async (label) => {
                  const res = await window.vortexAPI.createSafetySnapshot(label, true);
                  if (res.ok && res.data) {
                    setBackups(await window.vortexAPI.getBackups());
                    notify(res.data.restorePointMessage);
                  }
                }}
                onRestoreDefaults={handleRestoreDefaults}
                onOpenProModal={() => setProModalOpen(true)}
                onSaasUpdated={setSaas}
                onProfilesUpdated={setProfiles}
                onTweaksReload={async () => setTweaks(await window.vortexAPI.getTweaks())}
                onNotify={notify}
              />
            )}
          </div>
        </main>
      </div>

      {/* Notificação discreta */}
      {toast && (
        <div
          className={`fixed bottom-4 right-4 z-50 flex items-center gap-2 px-3.5 py-2 rounded-md border text-xs bg-[#111317] ${
            toast.isError
              ? 'border-[#EF4444]/50 text-[#EF4444]'
              : 'border-[#10B981]/50 text-[#F3F4F6]'
          }`}
        >
          {toast.isError ? (
            <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[#EF4444]" strokeWidth={1.5} />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#10B981]" strokeWidth={1.5} />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      <ProGateModal
        open={proModalOpen}
        saas={saas}
        onClose={() => setProModalOpen(false)}
        onActivated={(nextState) => {
          setSaas(nextState);
          notify(
            nextState.tier === 'PRO'
              ? 'Estágio Pro Competitivo ativo.'
              : 'Alterado para Estágio Gratuito.'
          );
        }}
      />
    </div>
  );
};

export default App;
