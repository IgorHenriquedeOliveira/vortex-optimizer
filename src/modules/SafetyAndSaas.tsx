import React, { useState } from 'react';
import {
  ShieldCheck,
  RotateCcw,
  Plus,
  Download,
  Upload,
  Cloud,
  Crown,
  CheckCircle2,
  Layers,
  RefreshCw,
  Lock,
} from 'lucide-react';
import type {
  BackupSnapshot,
  OptimizationProfile,
  SaasState,
  TweakStatus,
} from '../types/vortex';

interface SafetyAndSaasProps {
  saas: SaasState;
  backups: BackupSnapshot[];
  profiles: OptimizationProfile[];
  tweaks: TweakStatus[];
  restoring: boolean;
  onCreateSnapshot: (label: string) => Promise<void>;
  onRestoreDefaults: (snapshotId?: string) => Promise<void>;
  onOpenProModal: () => void;
  onSaasUpdated: (next: SaasState) => void;
  onProfilesUpdated: (next: OptimizationProfile[]) => void;
  onTweaksReload: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const SafetyAndSaas: React.FC<SafetyAndSaasProps> = ({
  saas,
  backups,
  profiles,
  tweaks,
  restoring,
  onCreateSnapshot,
  onRestoreDefaults,
  onOpenProModal,
  onSaasUpdated,
  onProfilesUpdated,
  onTweaksReload,
  onNotify,
}) => {
  const [newProfileName, setNewProfileName] = useState('');
  const [creatingSnap, setCreatingSnap] = useState(false);
  const [applyingProfileId, setApplyingProfileId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [revalidating, setRevalidating] = useState(false);

  const handleSnapshot = async () => {
    setCreatingSnap(true);
    await onCreateSnapshot(`Snapshot Manual ${new Date().toLocaleTimeString('pt-BR')}`);
    setCreatingSnap(false);
  };

  const handleSaveCurrentProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProfileName.trim()) return;
    const tweakMap: Record<string, boolean> = {};
    for (const t of tweaks) {
      tweakMap[t.id] = t.enabled;
    }
    const updated = await window.vortexAPI.saveProfile({
      name: newProfileName.trim(),
      description: 'Capturado a partir da configuração ativa do Windows.',
      tweaks: tweakMap,
      autoBoostEnabled: true,
    });
    onProfilesUpdated(updated);
    setNewProfileName('');
    onNotify('Perfil salvo a partir das configurações atuais.');
  };

  const handleApplyProfile = async (profile: OptimizationProfile) => {
    setApplyingProfileId(profile.id);
    const res = await window.vortexAPI.applyProfile(profile.id);
    setApplyingProfileId(null);
    if (!res.ok || !res.data) {
      onNotify(res.error || 'Falha ao aplicar perfil.', true);
      return;
    }
    await onTweaksReload();
    onNotify(`Perfil "${profile.name}" aplicado (${res.data.appliedCount} parâmetros atualizados).`);
  };

  const handleExportProfile = async (profileId: string) => {
    const res = await window.vortexAPI.exportProfileJson(profileId);
    if (res.ok && res.data) {
      onNotify(`Perfil JSON exportado para ${res.data}`);
    } else if (res.error && !res.error.includes('cancelada')) {
      onNotify(res.error, true);
    }
  };

  const handleImportProfile = async () => {
    const res = await window.vortexAPI.importProfileJson();
    if (res.ok && res.data) {
      onProfilesUpdated(res.data);
      onNotify('Perfil JSON importado com sucesso.');
    } else if (res.error && !res.error.includes('cancelada')) {
      onNotify(res.error, true);
    }
  };

  const handleCloudSync = async () => {
    if (saas.tier !== 'PRO') {
      onOpenProModal();
      return;
    }
    setSyncing(true);
    const res = await window.vortexAPI.syncCloudProfiles();
    setSyncing(false);
    if (res.ok && res.data) {
      onSaasUpdated(res.data);
      onNotify('Perfis sincronizados com o cofre em nuvem.');
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-base font-semibold text-[#F3F4F6] tracking-[-0.015em]">
          Cofre de Segurança & Licença
        </h1>
        <p className="text-xs text-[#8B92A0]">
          Gerenciamento de plano (Gratuito / Pro), ID do Dispositivo, perfis JSON e restauração .reg
        </p>
      </div>

      {/* Painel de Licença */}
      <section className="bg-[#111317] border border-[#22262F] rounded-md p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <Crown
              className={`w-4 h-4 ${saas.tier === 'PRO' ? 'text-[#F59E0B]' : 'text-[#8B92A0]'}`}
              strokeWidth={1.5}
            />
            <span className="text-[13px] font-semibold text-[#F3F4F6]">
              {saas.tier === 'PRO' ? 'Versão Pro — Suíte Competitiva Ativa' : 'Versão Gratuita — Núcleo Essencial'}
            </span>
            <span className="px-2 py-0.5 rounded text-[10px] font-telemetry bg-[#0A0B0E] border border-[#22262F] text-[#8B92A0]">
              {saas.userEmail || 'Sem e-mail vinculado'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[11px] font-telemetry text-[#8B92A0]">
            <span>ID do Dispositivo: {saas.machineFingerprint}</span>
            <span>Licença: {saas.licenseKeyMasked ?? 'VERSÃO GRATUITA'}</span>
            {saas.tier === 'PRO' && saas.offlineGraceDaysRemaining !== undefined && (
              <span className="text-[#10B981]">
                Tolerância offline: {saas.offlineGraceDaysRemaining}d
              </span>
            )}
            <span>
              Sincronização:{' '}
              {saas.lastCloudSyncAt
                ? new Date(saas.lastCloudSyncAt).toLocaleString('pt-BR')
                : 'Nunca'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {saas.tier === 'PRO' && (
            <button
              onClick={async () => {
                setRevalidating(true);
                const res = await window.vortexAPI.revalidateProLicense();
                setRevalidating(false);
                if (res.data) onSaasUpdated(res.data);
                if (res.ok) {
                  onNotify('Licença verificada junto ao servidor.');
                } else {
                  onNotify(res.error || 'Licença revogada ou expirada.', true);
                }
              }}
              disabled={revalidating}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#181B20] border border-[#22262F] text-xs text-[#8B92A0] hover:text-[#F3F4F6] disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#3B82F6] ${revalidating ? 'animate-spin' : ''}`} strokeWidth={1.5} />
              <span>{revalidating ? 'Verificando...' : 'Revalidar Licença'}</span>
            </button>
          )}

          <button
            onClick={handleCloudSync}
            disabled={syncing}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#181B20] border border-[#22262F] text-xs text-[#F3F4F6] hover:border-[#565D6D] disabled:opacity-50"
          >
            <Cloud className={`w-3.5 h-3.5 text-[#8B92A0] ${syncing ? 'animate-pulse' : ''}`} strokeWidth={1.5} />
            <span>{syncing ? 'Sincronizando...' : 'Sincronizar Nuvem'}</span>
          </button>

          {saas.tier === 'FREE' ? (
            <button
              onClick={onOpenProModal}
              className="px-3.5 py-1.5 rounded-md bg-[#10B981] text-[#0A0B0E] text-xs font-semibold hover:bg-[#34D399]"
            >
              Ativar Chave Pro
            </button>
          ) : (
            <button
              onClick={async () => {
                const next = await window.vortexAPI.deactivateToFree();
                onSaasUpdated(next);
                onNotify('Dispositivo desvinculado — vaga da licença liberada.');
              }}
              className="px-3 py-1.5 rounded-md bg-[#181B20] border border-[#22262F] text-xs text-[#8B92A0] hover:text-[#EF4444]"
            >
              Desvincular Dispositivo
            </button>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Perfis de Otimização */}
        <section className="bg-[#111317] border border-[#22262F] rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-[#22262F] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#8B92A0]" strokeWidth={1.5} />
              <h2 className="text-[13px] font-semibold text-[#F3F4F6]">Perfis de Hardware</h2>
            </div>
            <button
              onClick={handleImportProfile}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#181B20] border border-[#22262F] text-xs text-[#F3F4F6] hover:border-[#565D6D]"
            >
              <Upload className="w-3.5 h-3.5 text-[#8B92A0]" strokeWidth={1.5} />
              <span>Importar JSON</span>
            </button>
          </div>

          <form
            onSubmit={handleSaveCurrentProfile}
            className="p-3 border-b border-[#22262F] bg-[#0A0B0E]/50 flex gap-2"
          >
            <input
              type="text"
              value={newProfileName}
              onChange={(e) => setNewProfileName(e.target.value)}
              placeholder="Salvar estado atual como novo perfil..."
              className="flex-1 px-2.5 py-1.5 rounded bg-[#181B20] border border-[#22262F] text-xs text-[#F3F4F6] placeholder-[#565D6D] focus:outline-none focus:border-[#3B82F6]"
            />
            <button
              type="submit"
              className="flex items-center gap-1 px-3 py-1.5 rounded bg-[#181B20] border border-[#22262F] text-xs font-medium text-[#F3F4F6] hover:border-[#565D6D]"
            >
              <Plus className="w-3.5 h-3.5 text-[#10B981]" strokeWidth={1.5} />
              <span>Salvar</span>
            </button>
          </form>

          <div className="divide-y divide-[#22262F]">
            {profiles.map((p) => (
              <div key={p.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-[#F3F4F6]">{p.name}</div>
                  <div className="text-[11px] text-[#8B92A0] mt-0.5 line-clamp-1">
                    {p.description}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => handleExportProfile(p.id)}
                    title="Exportar perfil em JSON"
                    className="p-1.5 rounded bg-[#181B20] border border-[#22262F] text-[#8B92A0] hover:text-[#F3F4F6]"
                  >
                    <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
                  </button>
                  <button
                    onClick={() => handleApplyProfile(p)}
                    disabled={applyingProfileId === p.id}
                    className="px-3 py-1 rounded bg-[#181B20] border border-[#22262F] text-xs font-medium text-[#10B981] hover:border-[#10B981]/50"
                  >
                    {applyingProfileId === p.id ? 'Aplicando...' : 'Aplicar'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Cofre de Segurança e Snapshots .reg */}
        <section className="bg-[#111317] border border-[#22262F] rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-[#22262F] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#10B981]" strokeWidth={1.5} />
              <h2 className="text-[13px] font-semibold text-[#F3F4F6]">
                Cofre de Snapshots & Restauração
              </h2>
            </div>

            <button
              onClick={() => {
                if (saas.tier !== 'PRO') {
                  onOpenProModal();
                  return;
                }
                void handleSnapshot();
              }}
              disabled={creatingSnap}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#181B20] border border-[#22262F] text-xs font-medium text-[#F3F4F6] hover:border-[#565D6D]"
            >
              {saas.tier !== 'PRO' ? (
                <Lock className="w-3.5 h-3.5 text-[#F59E0B]" strokeWidth={1.5} />
              ) : (
                <Plus className="w-3.5 h-3.5 text-[#10B981]" strokeWidth={1.5} />
              )}
              <span>{creatingSnap ? 'Exportando...' : 'Criar Snapshot + Ponto'}</span>
            </button>
          </div>

          <div className="px-4 py-3 bg-[#0A0B0E]/50 border-b border-[#22262F] flex items-center justify-between gap-3">
            <span className="text-[11px] text-[#8B92A0]">
              Importa os registros originais `.reg`, redefine Energia para Equilibrado e restaura DNS DHCP.
            </span>
            <button
              onClick={() => onRestoreDefaults()}
              disabled={restoring || backups.length === 0}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#181B20] border border-[#F59E0B]/40 text-xs font-medium text-[#F59E0B] hover:bg-[#F59E0B]/10 shrink-0 disabled:opacity-40"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${restoring ? 'animate-spin' : ''}`} strokeWidth={1.5} />
              <span>Restaurar Padrão</span>
            </button>
          </div>

          <div className="divide-y divide-[#22262F] max-h-72 overflow-y-auto">
            {backups.map((snap) => (
              <div key={snap.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981] shrink-0" strokeWidth={1.5} />
                    <span className="text-xs font-medium text-[#F3F4F6] truncate">
                      {snap.label}
                    </span>
                  </div>
                  <div className="text-[10px] font-telemetry text-[#565D6D] mt-0.5">
                    {new Date(snap.createdAt).toLocaleString('pt-BR')} • {snap.regFiles.length}{' '}
                    hives .reg • {Math.round(snap.totalSizeBytes / 1024)} KB
                  </div>
                  <div className="text-[10px] text-[#8B92A0] truncate">
                    {snap.restorePointMessage}
                  </div>
                </div>

                <button
                  onClick={() => onRestoreDefaults(snap.id)}
                  disabled={restoring}
                  className="px-2.5 py-1 rounded text-[11px] font-telemetry bg-[#181B20] border border-[#22262F] text-[#F3F4F6] hover:border-[#F59E0B] shrink-0"
                >
                  Reverter
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
