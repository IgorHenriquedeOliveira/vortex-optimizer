import type {
  CommandResult,
  DnsProviderBenchmark,
  NetworkAdapterSetting,
  PingProbeResult,
} from '../../src/types/vortex';
import { runBinary, runElevatedPowerShell, runPowerShell } from './exec';
import { getSaasState } from './saas';
import { ensureBaselineSnapshot } from './safetyVault';

const IPV4_REGEX = /^(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)$/;
const GUID_REGEX = /^\{?[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\}?$/;
const HOST_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9.-]{0,120}$/;

const DNS_PROVIDERS: Omit<DnsProviderBenchmark, 'pingMs' | 'status' | 'active'>[] = [
  { id: 'cloudflare', name: 'Cloudflare', primary: '1.1.1.1', secondary: '1.0.0.1' },
  { id: 'google', name: 'Google Public DNS', primary: '8.8.8.8', secondary: '8.8.4.4' },
  { id: 'quad9', name: 'Quad9', primary: '9.9.9.9', secondary: '149.112.112.112' },
];

async function pingOnce(host: string): Promise<number | null> {
  const res = await runBinary('ping.exe', ['-n', '1', '-w', '1500', host], 3500);
  if (!res.ok) return null;
  const match = res.stdout.match(/time[=<]\s*(\d+)\s*ms/i) ?? res.stdout.match(/tempo[=<]\s*(\d+)\s*ms/i);
  if (match) {
    return Number(match[1]);
  }
  if (res.stdout.includes('<1ms')) return 1;
  return null;
}

async function getCurrentActiveDns(): Promise<string[]> {
  const res = await runPowerShell(`
$dns = Get-NetAdapter | Where-Object { $_.Status -eq 'Up' } | ForEach-Object {
  (Get-DnsClientServerAddress -InterfaceIndex $_.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue).ServerAddresses
} | Select-Object -Unique
$dns -join ','
`);
  if (!res.ok || !res.stdout) return [];
  return res.stdout.split(',').map((s) => s.trim()).filter(Boolean);
}

export async function benchmarkDnsProviders(): Promise<DnsProviderBenchmark[]> {
  const activeServers = await getCurrentActiveDns();

  const results = await Promise.all(
    DNS_PROVIDERS.map(async (provider) => {
      const rtt = await pingOnce(provider.primary);
      return {
        ...provider,
        pingMs: rtt,
        status: rtt !== null ? ('OK' as const) : ('TIMEOUT' as const),
        active: activeServers.includes(provider.primary),
      };
    })
  );

  return results;
}

export async function applyDnsConfiguration(
  primary: string,
  secondary: string
): Promise<CommandResult<DnsProviderBenchmark[]>> {
  if (getSaasState().tier !== 'PRO') {
    return { ok: false, error: 'A troca automática de DNS requer o plano PRO.' };
  }
  await ensureBaselineSnapshot();
  const cleanPrimary = primary.trim();
  const cleanSecondary = secondary.trim();
  if (!IPV4_REGEX.test(cleanPrimary) || !IPV4_REGEX.test(cleanSecondary)) {
    return { ok: false, error: 'Endereço IPv4 de DNS inválido.' };
  }

  const script = `
Get-NetAdapter | Where-Object { $_.Status -eq 'Up' } | ForEach-Object {
  Set-DnsClientServerAddress -InterfaceIndex $_.ifIndex -ServerAddresses @('${cleanPrimary}','${cleanSecondary}') -ErrorAction Stop
}
ipconfig /flushdns | Out-Null
`;
  const res = await runElevatedPowerShell(script);
  if (!res.ok) {
    return {
      ok: false,
      requiresElevation: true,
      error: res.stderr || 'Elevação de administrador necessária para alterar o DNS do adaptador.',
    };
  }
  return { ok: true, data: await benchmarkDnsProviders() };
}

export async function resetDnsToDhcp(): Promise<CommandResult<DnsProviderBenchmark[]>> {
  const script = `
Get-NetAdapter | Where-Object { $_.Status -eq 'Up' -and -not $_.Virtual -and $_.InterfaceDescription -notmatch 'VPN|TAP|TUN|WSL|Hyper-V|VMware|VirtualBox' } | ForEach-Object {
  Set-DnsClientServerAddress -InterfaceIndex $_.ifIndex -ResetServerAddresses -ErrorAction Stop
}
ipconfig /flushdns | Out-Null
`;
  const res = await runElevatedPowerShell(script);
  if (!res.ok) {
    return {
      ok: false,
      requiresElevation: true,
      error: res.stderr || 'Elevação de administrador necessária para restaurar o DNS via DHCP.',
    };
  }
  return { ok: true, data: await benchmarkDnsProviders() };
}

export async function getNetworkAdapters(): Promise<NetworkAdapterSetting[]> {
  const script = `
$adapters = Get-NetAdapter | Where-Object { $_.Status -eq 'Up' }
$out = @()
foreach ($a in $adapters) {
  $guid = $a.InterfaceGuid
  $ip = (Get-NetIPAddress -InterfaceIndex $a.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue | Select-Object -First 1).IPAddress
  $regPath = "HKLM:\\SYSTEM\\CurrentControlSet\\Services\\Tcpip\\Parameters\\Interfaces\\$guid"
  $nagleOff = $false
  if (Test-Path $regPath) {
    $props = Get-ItemProperty -Path $regPath -ErrorAction SilentlyContinue
    if ($props.TCPNoDelay -eq 1 -and $props.TcpAckFrequency -eq 1) { $nagleOff = $true }
  }
  $out += [PSCustomObject]@{
    interfaceGuid = $guid
    description = $a.InterfaceDescription
    ipAddress = if ($ip) { $ip } else { 'DHCP' }
    nagleDisabled = $nagleOff
  }
}
$out | ConvertTo-Json -Compress
`;
  const res = await runPowerShell(script, 6000);
  if (!res.ok || !res.stdout) return [];
  try {
    const parsed = JSON.parse(res.stdout);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return [];
  }
}

export async function setNagleAlgorithmDisabled(
  interfaceGuid: string,
  disable: boolean
): Promise<CommandResult<NetworkAdapterSetting[]>> {
  if (getSaasState().tier !== 'PRO') {
    return { ok: false, error: 'A remoção do algoritmo de Nagle (TCPNoDelay) requer o plano PRO.' };
  }
  await ensureBaselineSnapshot();
  const cleanGuid = interfaceGuid.trim();
  if (!GUID_REGEX.test(cleanGuid)) {
    return { ok: false, error: 'GUID de adaptador de rede inválido.' };
  }
  const val = disable ? 1 : 0;

  const script = `
$iface = 'HKLM\\SYSTEM\\CurrentControlSet\\Services\\Tcpip\\Parameters\\Interfaces\\${cleanGuid}'
reg.exe add $iface /v TCPNoDelay /t REG_DWORD /d ${val} /f | Out-Null
reg.exe add $iface /v TcpAckFrequency /t REG_DWORD /d ${val} /f | Out-Null
reg.exe add "HKLM\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Multimedia\\SystemProfile" /v NetworkThrottlingIndex /t REG_DWORD /d ${disable ? '0xffffffff' : '10'} /f | Out-Null
`;
  const res = await runElevatedPowerShell(script);
  if (!res.ok) {
    return {
      ok: false,
      requiresElevation: true,
      error: res.stderr || 'Elevação necessária para configurar TCPNoDelay e NetworkThrottlingIndex.',
    };
  }
  return { ok: true, data: await getNetworkAdapters() };
}

export async function probeHostPing(host: string, region: string): Promise<PingProbeResult> {
  const trimmed = host.trim();
  if (!HOST_REGEX.test(trimmed)) {
    return { host: '', region, rttMs: null, lost: true, timestamp: Date.now() };
  }
  const rttMs = await pingOnce(trimmed);
  return {
    host: trimmed,
    region,
    rttMs,
    lost: rttMs === null,
    timestamp: Date.now(),
  };
}
