import React, { useEffect, useState } from 'react';
import {
  Crosshair,
  Network,
  Cpu,
  RefreshCw,
  Check,
  RotateCcw,
  Lock,
  FileCode2,
  Copy,
  Save,
} from 'lucide-react';
import type {
  DnsProviderBenchmark,
  MsiDeviceInfo,
  NetworkAdapterSetting,
  SaasTier,
  TweakStatus,
} from '../types/vortex';
import { TweakRow } from '../components/TweakRow';

interface InputLagProps {
  tweaks: TweakStatus[];
  tier: SaasTier;
  busyTweakId: string | null;
  onToggleTweak: (tweak: TweakStatus, nextState: boolean) => void;
  onOpenProModal: () => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export const InputLag: React.FC<InputLagProps> = ({
  tweaks,
  tier,
  busyTweakId,
  onToggleTweak,
  onOpenProModal,
  onNotify,
}) => {
  const [msiDevices, setMsiDevices] = useState<MsiDeviceInfo[]>([]);
  const [dnsList, setDnsList] = useState<DnsProviderBenchmark[]>([]);
  const [adapters, setAdapters] = useState<NetworkAdapterSetting[]>([]);
  const [loadingNet, setLoadingNet] = useState(false);
  const [busyGuid, setBusyGuid] = useState<string | null>(null);
  const [busyMsiId, setBusyMsiId] = useState<string | null>(null);

  // Gerador Seguro de autoexec.cfg (CS2)
  const [csPreset, setCsPreset] = useState<'competitive' | 'balanced'>('competitive');
  const [maxFps, setMaxFps] = useState(400);
  const [hideHudTel, setHideHudTel] = useState(false);
  const [followRecoil, setFollowRecoil] = useState(false);
  const [silencerOff, setSilencerOff] = useState(true);
  const [generatedCfg, setGeneratedCfg] = useState('');
  const [launchOpts, setLaunchOpts] = useState('-novid -nojoy +exec autoexec.cfg');

  const inputTweaks = tweaks.filter((t) => t.category === 'input');

  const loadLabData = async () => {
    setLoadingNet(true);
    try {
      const [msi, dns, net] = await Promise.all([
        window.vortexAPI.getMsiDevices(),
        window.vortexAPI.getDnsBenchmarks(),
        window.vortexAPI.getNetworkAdapters(),
      ]);
      setMsiDevices(msi);
      setDnsList(dns);
      setAdapters(net);
    } finally {
      setLoadingNet(false);
    }
  };

  useEffect(() => {
    void loadLabData();
  }, []);

  useEffect(() => {
    void (async () => {
      const res = await window.vortexAPI.generateCs2Autoexec({
        preset: csPreset,
        maxFps,
        disableTelemetryHud: hideHudTel,
        followRecoil,
        silencerDetachOff: silencerOff,
      });
      setGeneratedCfg(res.cfgContent);
      setLaunchOpts(res.launchOptions);
    })();
  }, [csPreset, maxFps, hideHudTel, followRecoil, silencerOff]);

  const handleToggleMsi = async (dev: MsiDeviceInfo) => {
    if (tier !== 'PRO') {
      onOpenProModal();
      return;
    }
    setBusyMsiId(dev.pnpDeviceId);
    const res = await window.vortexAPI.setMsiMode(dev.pnpDeviceId, !dev.msiSupported);
    setBusyMsiId(null);
    if (!res.ok || !res.data) {
      onNotify(res.error || 'Falha ao atualizar modo MSI.', true);
      return;
    }
    setMsiDevices(res.data);
    onNotify(`Modo MSI ${!dev.msiSupported ? 'ativado' : 'desativado'} para ${dev.name}.`);
  };

  const handleApplyDns = async (provider: DnsProviderBenchmark) => {
    if (tier !== 'PRO') {
      onOpenProModal();
      return;
    }
    setLoadingNet(true);
    const res = await window.vortexAPI.applyDns(provider.primary, provider.secondary);
    setLoadingNet(false);
    if (!res.ok || !res.data) {
      onNotify(res.error || 'Falha ao aplicar servidor DNS.', true);
      return;
    }
    setDnsList(res.data);
    onNotify(`DNS alterado para ${provider.name} (${provider.primary}) e cache limpo.`);
  };

  const handleResetDns = async () => {
    setLoadingNet(true);
    const res = await window.vortexAPI.resetDnsDhcp();
    setLoadingNet(false);
    if (!res.ok || !res.data) {
      onNotify(res.error || 'Falha ao restaurar DNS via DHCP.', true);
      return;
    }
    setDnsList(res.data);
    onNotify('DNS restaurado para Automático (DHCP).');
  };

  const handleToggleNagle = async (adapter: NetworkAdapterSetting) => {
    if (tier !== 'PRO') {
      onOpenProModal();
      return;
    }
    setBusyGuid(adapter.interfaceGuid);
    const res = await window.vortexAPI.setNagleDisabled(
      adapter.interfaceGuid,
      !adapter.nagleDisabled
    );
    setBusyGuid(null);
    if (!res.ok || !res.data) {
      onNotify(res.error || 'Falha ao atualizar parâmetros TCP/IP Nagle.', true);
      return;
    }
    setAdapters(res.data);
    onNotify(
      `TCPNoDelay e NetworkThrottlingIndex ${!adapter.nagleDisabled ? 'otimizados' : 'restaurados'} em ${adapter.description}.`
    );
  };

  const handleSaveCfg = async () => {
    const res = await window.vortexAPI.saveCs2Autoexec(generatedCfg);
    if (res.ok && res.data) {
      onNotify(`Arquivo autoexec.cfg salvo em ${res.data}`);
    } else if (res.error && !res.error.includes('cancelado')) {
      onNotify(res.error, true);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-semibold text-[#F4F4F5] tracking-[-0.015em]">
            Input Lag & Rede
          </h1>
          <p className="text-xs text-[#94949E]">
            Resolução de timer, curva linear do mouse, interrupções MSI, Nagle TCP e autoexec seguro
          </p>
        </div>

        <button
          onClick={loadLabData}
          disabled={loadingNet}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded bg-[#161619] border border-[#222226] text-xs text-[#F4F4F5] hover:border-[#5A5A64]"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 text-[#3B82F6] ${loadingNet ? 'animate-spin' : ''}`}
            strokeWidth={1.5}
          />
          <span>Atualizar Dispositivos & Ping</span>
        </button>
      </div>

      {/* Precisão de Input */}
      <section className="bg-[#111113] border border-[#222226] rounded-lg overflow-hidden">
        <div className="px-4 py-2.5 bg-[#0B0B0C]/60 border-b border-[#222226] flex items-center gap-2 text-xs font-medium text-[#94949E]">
          <Crosshair className="w-3.5 h-3.5 text-[#5A5A64]" strokeWidth={1.5} />
          <span>Periféricos & Timer do Kernel</span>
        </div>
        {inputTweaks.map((tweak) => (
          <TweakRow
            key={tweak.id}
            tweak={tweak}
            tier={tier}
            busy={busyTweakId === tweak.id}
            onToggle={onToggleTweak}
          />
        ))}
      </section>

      {/* Modo MSI */}
      <section className="bg-[#111113] border border-[#222226] rounded-lg overflow-hidden">
        <div className="px-4 py-2.5 bg-[#0B0B0C]/60 border-b border-[#222226] flex items-center gap-2 text-xs font-medium text-[#94949E]">
          <Cpu className="w-3.5 h-3.5 text-[#5A5A64]" strokeWidth={1.5} />
          <span>Modo MSI (GPU / Controladoras USB)</span>
          {tier !== 'PRO' && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#FF5500]/10 text-[#FF5500] border border-[#FF5500]/30">
              <Lock className="w-2.5 h-2.5" strokeWidth={1.5} /> PRO
            </span>
          )}
        </div>

        <div className="divide-y divide-[#222226]">
          {msiDevices.map((dev) => (
            <div key={dev.pnpDeviceId} className="px-4 py-3 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-telemetry bg-[#0B0B0C] border border-[#222226] text-[#3B82F6]">
                    {dev.deviceType}
                  </span>
                  <span className="text-[13px] font-medium text-[#F4F4F5] truncate">{dev.name}</span>
                </div>
                <div className="text-[11px] font-telemetry text-[#5A5A64] truncate mt-0.5">
                  {dev.pnpDeviceId}
                </div>
              </div>

              <button
                onClick={() => handleToggleMsi(dev)}
                disabled={busyMsiId === dev.pnpDeviceId}
                className={`px-3 py-1 rounded text-[11px] font-telemetry border shrink-0 transition-colors ${
                  dev.msiSupported
                    ? 'bg-[#10B981]/10 text-[#10B981] border-[#10B981]/30'
                    : 'bg-[#161619] text-[#FF5500] border-[#222226] hover:border-[#FF5500]'
                }`}
              >
                {busyMsiId === dev.pnpDeviceId
                  ? 'Gravando...'
                  : dev.msiSupported
                    ? 'MSI Ativo'
                    : 'Ativar MSI'}
              </button>
            </div>
          ))}
          {msiDevices.length === 0 && (
            <div className="px-4 py-5 text-xs text-[#5A5A64] text-center">
              {loadingNet ? 'Enumerando dispositivos PCIe...' : 'Nenhum dispositivo PCIe GPU ou USB xHCI detectado.'}
            </div>
          )}
        </div>
      </section>

      {/* Rede: Nagle + DNS */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <section className="bg-[#111113] border border-[#222226] rounded-lg overflow-hidden">
          <div className="px-4 py-2.5 bg-[#0B0B0C]/60 border-b border-[#222226] flex items-center gap-2 text-xs font-medium text-[#94949E]">
            <Network className="w-3.5 h-3.5 text-[#5A5A64]" strokeWidth={1.5} />
            <span>Otimização TCP/IP (Algoritmo de Nagle)</span>
            {tier !== 'PRO' && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-[#FF5500]/10 text-[#FF5500] border border-[#FF5500]/30">
                <Lock className="w-2.5 h-2.5" strokeWidth={1.5} /> PRO
              </span>
            )}
          </div>

          <div className="divide-y divide-[#222226]">
            {adapters.map((adapter) => (
              <div
                key={adapter.interfaceGuid}
                className="px-4 py-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-[#F4F4F5] truncate">
                    {adapter.description}
                  </div>
                  <div className="text-[11px] font-telemetry text-[#5A5A64] mt-0.5">
                    IPv4: {adapter.ipAddress} • TCPNoDelay {adapter.nagleDisabled ? '= 1' : 'Padrão'}
                  </div>
                </div>
                <button
                  onClick={() => handleToggleNagle(adapter)}
                  disabled={busyGuid === adapter.interfaceGuid}
                  className={`px-3 py-1 rounded text-[11px] font-telemetry border shrink-0 transition-colors ${
                    adapter.nagleDisabled
                      ? 'bg-[#10B981]/10 text-[#10B981] border-[#10B981]/30'
                      : 'bg-[#161619] text-[#94949E] border-[#222226] hover:text-[#F4F4F5]'
                  }`}
                >
                  {busyGuid === adapter.interfaceGuid
                    ? 'Aplicando...'
                    : adapter.nagleDisabled
                      ? 'Nagle Desativado'
                      : 'Desativar Nagle'}
                </button>
              </div>
            ))}
            {adapters.length === 0 && (
              <div className="px-4 py-6 text-xs text-[#5A5A64] text-center">
                Nenhum adaptador de rede ativo encontrado.
              </div>
            )}
          </div>
        </section>

        <section className="bg-[#111113] border border-[#222226] rounded-lg overflow-hidden">
          <div className="px-4 py-2.5 bg-[#0B0B0C]/60 border-b border-[#222226] flex items-center justify-between">
            <span className="text-xs font-medium text-[#94949E]">Seletor de DNS Gamer (Ping ao Vivo)</span>
            <button
              onClick={handleResetDns}
              disabled={loadingNet}
              className="flex items-center gap-1 px-2 py-0.5 rounded text-[11px] bg-[#161619] border border-[#222226] text-[#94949E] hover:text-[#F4F4F5]"
            >
              <RotateCcw className="w-3 h-3" strokeWidth={1.5} />
              <span>Restaurar DHCP</span>
            </button>
          </div>

          <table className="w-full text-left text-xs">
            <thead className="bg-[#0B0B0C] text-[#5A5A64] text-[10px] uppercase border-b border-[#222226]">
              <tr>
                <th className="px-4 py-2 font-medium">Provedor</th>
                <th className="px-4 py-2 font-medium">Endereços</th>
                <th className="px-4 py-2 font-medium">Ping</th>
                <th className="px-4 py-2 font-medium text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#222226]">
              {dnsList.map((dns) => (
                <tr key={dns.id} className="hover:bg-[#161619]/40">
                  <td className="px-4 py-2.5 font-medium text-[#F4F4F5]">
                    <div className="flex items-center gap-1.5">
                      <span>{dns.name}</span>
                      {dns.active && (
                        <Check className="w-3.5 h-3.5 text-[#10B981]" strokeWidth={1.5} />
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 font-telemetry text-[#94949E]">
                    {dns.primary} / {dns.secondary}
                  </td>
                  <td
                    className={`px-4 py-2.5 font-telemetry ${
                      dns.pingMs == null
                        ? 'text-[#EF4444]'
                        : dns.pingMs <= 25
                          ? 'text-[#10B981]'
                          : dns.pingMs <= 60
                            ? 'text-[#F59E0B]'
                            : 'text-[#EF4444]'
                    }`}
                  >
                    {dns.pingMs != null ? `${dns.pingMs} ms` : 'Sem resposta'}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <button
                      onClick={() => handleApplyDns(dns)}
                      disabled={loadingNet || dns.active}
                      className="px-2.5 py-1 rounded text-[11px] font-medium bg-[#161619] border border-[#222226] text-[#F4F4F5] hover:border-[#FF5500]/50 disabled:opacity-40"
                    >
                      {dns.active ? 'Ativo' : 'Aplicar'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      {/* Gerador Seguro de autoexec.cfg & Launch Options (CS2 / Source 2) */}
      <section className="bg-[#111113] border border-[#222226] rounded-lg overflow-hidden">
        <div className="px-4 py-2.5 bg-[#0B0B0C]/60 border-b border-[#222226] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileCode2 className="w-3.5 h-3.5 text-[#FF5500]" strokeWidth={1.5} />
            <span className="text-xs font-medium text-[#F4F4F5]">
              Gerador Seguro de autoexec.cfg & Opções de Inicialização (CS2)
            </span>
            <span className="px-1.5 py-0.5 rounded text-[10px] font-telemetry bg-[#10B981]/10 text-[#10B981] border border-[#10B981]/25">
              VAC SAFE
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                void navigator.clipboard.writeText(launchOpts);
                onNotify('Opções de inicialização copiadas.');
              }}
              className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] bg-[#161619] border border-[#222226] text-[#94949E] hover:text-[#F4F4F5]"
            >
              <Copy className="w-3 h-3" strokeWidth={1.5} />
              <span>Copiar Launch Options</span>
            </button>
            <button
              onClick={handleSaveCfg}
              className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium bg-[#FF5500] text-[#0B0B0C] hover:bg-[#FF661A]"
            >
              <Save className="w-3 h-3" strokeWidth={1.5} />
              <span>Salvar autoexec.cfg</span>
            </button>
          </div>
        </div>

        <div className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-[#94949E] mb-1">Perfil CS2</label>
                <select
                  value={csPreset}
                  onChange={(e) => setCsPreset(e.target.value as 'competitive' | 'balanced')}
                  className="w-full px-2.5 py-1.5 rounded bg-[#161619] border border-[#222226] text-[#F4F4F5]"
                >
                  <option value="competitive">Competitivo</option>
                  <option value="balanced">Equilibrado</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-[#94949E] mb-1">Limite fps_max (0 = sem limite)</label>
                <input
                  type="number"
                  min={0}
                  max={999}
                  value={maxFps}
                  onChange={(e) => setMaxFps(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 rounded bg-[#161619] border border-[#222226] font-telemetry text-[#F4F4F5]"
                />
              </div>
            </div>

            <div className="space-y-2 pt-1 text-[#94949E]">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={silencerOff}
                  onChange={(e) => setSilencerOff(e.target.checked)}
                  className="accent-[#FF5500]"
                />
                <span>Impedir remoção acidental do silenciador (cl_silencer_mode 0)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={followRecoil}
                  onChange={(e) => setFollowRecoil(e.target.checked)}
                  className="accent-[#FF5500]"
                />
                <span>Mira segue o recuo (cl_crosshair_recoil)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hideHudTel}
                  onChange={(e) => setHideHudTel(e.target.checked)}
                  className="accent-[#FF5500]"
                />
                <span>Ocultar telemetria de ping/frametime do HUD</span>
              </label>
            </div>

            <div className="p-2.5 rounded bg-[#0B0B0C] border border-[#222226] text-[11px]">
              <div className="text-[#5A5A64] mb-1">Opções de Inicialização Seguras (Steam):</div>
              <div className="font-telemetry text-[#10B981]">{launchOpts}</div>
            </div>
          </div>

          <pre className="p-3 rounded bg-[#0B0B0C] border border-[#222226] font-telemetry text-[11px] text-[#94949E] overflow-x-auto max-h-48">
            {generatedCfg}
          </pre>
        </div>
      </section>
    </div>
  );
};
