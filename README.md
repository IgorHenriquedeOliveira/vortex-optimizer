<div align="center">
  <img src="./assets/brand/github-banner.svg" alt="VORTEX — Otimização de Kernel, Rede e Baixa Latência para Windows" width="100%" />

  <br /><br />

  <p>
    <img src="https://img.shields.io/badge/Windows-10%20%2F%2011-0A0B0E?style=for-the-badge&logo=windows&logoColor=10B981" alt="Windows 10 / 11" />
    <img src="https://img.shields.io/badge/Electron%20%2B%20React-TypeScript-0A0B0E?style=for-the-badge&logo=electron&logoColor=F3F4F6" alt="Electron + React" />
    <img src="https://img.shields.io/badge/Anti--Cheat-100%25%20Safe-0A0B0E?style=for-the-badge&logo=shield&logoColor=10B981" alt="Anti-Cheat Safe" />
    <img src="https://img.shields.io/badge/Vers%C3%A3o%20Gratuita-Dispon%C3%ADvel-10B981?style=for-the-badge" alt="Versão Gratuita Disponível" />
  </p>

  <p>
    <strong>Elimine micro-stutters, estabilize seu 1% Low FPS e corte o Input Lag oculto do Windows com telemetria real de bancada.</strong><br />
    Preparação de precisão para Windows 10 e 11 sem injetar arquivos em jogos, com backup automático <code>.reg</code> e reversão em 1 clique.
  </p>

  <p>
    <a href="https://igorhenriquedeoliveira.github.io/vortex-optimizer/"><strong>[Site Oficial]</strong></a>
    &nbsp;&nbsp;•&nbsp;&nbsp;
    <a href="https://github.com/IgorHenriquedeOliveira/vortex-optimizer/releases/latest/download/VORTEX-Setup-1.1.0.exe"><strong>[Baixar Instalador Windows (.exe)]</strong></a>
    &nbsp;&nbsp;•&nbsp;&nbsp;
    <a href="https://github.com/IgorHenriquedeOliveira/vortex-optimizer/releases/latest/download/VORTEX-Portable-1.1.0.exe"><strong>[Baixar Versão Portátil (.exe)]</strong></a>
    &nbsp;&nbsp;•&nbsp;&nbsp;
    <a href="#vers%C3%A3o-gratuita-vs-vers%C3%A3o-pro"><strong>[Free vs. Pro]</strong></a>
  </p>
</div>

---

## Download & Instalação Rápida (Windows 10 / 11)

Para usar o **VORTEX** sem precisar instalar Node.js ou compilar o código-fonte, baixe o executável pronto na página de **[Releases do GitHub](https://github.com/IgorHenriquedeOliveira/vortex-optimizer/releases/latest)**:

| Formato | Arquivo | Indicado para |
| :--- | :--- | :--- |
| **Instalador Completo (Recomendado)** | [`VORTEX-Setup-1.1.0.exe`](https://github.com/IgorHenriquedeOliveira/vortex-optimizer/releases/latest/download/VORTEX-Setup-1.1.0.exe) | Uso diário — cria atalhos no Menu Iniciar e Área de Trabalho, solicita privilégio de Administrador automaticamente e desinstala pelo Painel do Windows. |
| **Executável Portátil (Zero Instalação)** | [`VORTEX-Portable-1.1.0.exe`](https://github.com/IgorHenriquedeOliveira/vortex-optimizer/releases/latest/download/VORTEX-Portable-1.1.0.exe) | Testar rapidamente ou levar em pendrive — basta baixar e abrir com duplo clique. |

### Passo a passo de instalação (1 minuto)
1. Baixe **`VORTEX-Setup-1.1.0.exe`** (ou a versão portátil) e execute com duplo clique.
2. Caso o **Windows Defender SmartScreen** exiba *"O Windows protegeu o computador"* (padrão para softwares independentes sem certificado comercial EV), clique em **`Mais informações`** e depois em **`Executar assim mesmo`**.
3. Confirme o aviso de **Controle de Conta de Usuário (UAC)** clicando em **`Sim`** para permitir que o VORTEX execute `powercfg`, limpeza de cache e ajustes de registro com criação automática de backup `.reg`.

> **Verificação de integridade:** os hashes SHA-256 de cada executável estão publicados em [`SHA256SUMS.txt`](https://github.com/IgorHenriquedeOliveira/vortex-optimizer/releases/latest/download/SHA256SUMS.txt).

---

## Demonstração Visual & Vitrine de Telas

> O vídeo/GIF animado abaixo (`./docs/media/demo-preview.gif`) pode ser regenerado automaticamente via [`scripts/capture-video.mjs`](./scripts/capture-video.mjs) ou gravado manualmente seguindo [`docs/RECORDING_GUIDE.md`](./docs/RECORDING_GUIDE.md). Os screenshots em alta definição (`1440x900 @ 2x`) são gerados por [`scripts/capture-showcase.mjs`](./scripts/capture-showcase.mjs).

<div align="center">
  <img src="./docs/media/demo-preview.gif" alt="Demonstração em vídeo do VORTEX Optimizer" width="100%" />
</div>

<br />

<table>
  <tr>
    <td width="50%">
      <img src="./docs/media/dashboard.png" alt="Painel de Telemetria & Modo Jogo" width="100%" />
      <p align="center"><strong>Painel & Telemetria Ao Vivo</strong><br /><sub>Leitura em 1000ms de CPU, GPU, RAM (DDR/MHz), Disco NVMe, Timer Kernel e Detecção Automática de Jogos.</sub></p>
    </td>
    <td width="50%">
      <img src="./docs/media/input-lag.png" alt="Laboratório de Input Lag & Rede" width="100%" />
      <p align="center"><strong>Input Lag, Nagle & Autoexec Seguro</strong><br /><sub>Timer 0.50ms, Mouse 1:1, Modo MSI PCIe, TCPNoDelay, Ping DNS e gerador VAC-safe de <code>autoexec.cfg</code>.</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="./docs/media/cleaner.png" alt="Limpeza Profunda de Shader Cache e Boot" width="100%" />
      <p align="center"><strong>Inspetor de Limpeza & Inicialização</strong><br /><sub>Barra segmentada de Shader Cache (NVIDIA/AMD/DirectX), Temporários, Lixeira e controle de boot.</sub></p>
    </td>
    <td width="50%">
      <img src="./docs/media/benchmark.png" alt="Raio-X do Sistema & Diagnóstico" width="100%" />
      <p align="center"><strong>Raio-X por Impacto & Diagnóstico</strong><br /><sub>Auditoria de gargalos (VBS, Hz do monitor, RAM), Polling Rate até 8000Hz e comparativo Antes vs. Depois.</sub></p>
    </td>
  </tr>
</table>

<details>
  <summary><strong>Ver também: Matriz de Otimização 2 Colunas & Semáforo de Risco</strong></summary>
  <br />
  <img src="./docs/media/optimizer.png" alt="Matriz de Otimização de Sistema em 2 Colunas" width="100%" />
</details>

---

## Arquitetura Técnica & Impacto Real no Sistema

O **VORTEX** atua exclusivamente através de APIs nativas do sistema operacional (`powercfg.exe`, `reg.exe`, `fsutil.exe`, `sc.exe`, `bcdedit.exe`, `winget.exe` e ponte Win32 em `ntdll.dll` / `psapi.dll`), sem modificações binárias em jogos.

| O que modifica | Como funciona no Windows | Ganho percebido em jogos competitivos |
| :--- | :--- | :--- |
| **Standby Memory List** | Invoca `ntdll!NtSetSystemInformation` (`MemoryPurgeStandbyList`) e `EmptyWorkingSet` quando a RAM livre cai abaixo de 15%. | Elimina engasgos aleatórios (*hitching*) após horas de partida ou troca de mapas. |
| **Timer Resolution (`0.50ms`)** | Mantém solicitação nativa via `NtSetTimerResolution(5000, TRUE)` + `GlobalTimerResolutionRequests = 1` no Windows 11. | Reduz variância de *Frametime* e melhora a consistência de resposta entre quadros. |
| **Algoritmo de Nagle & Rede** | Define `TCPNoDelay = 1`, `TcpAckFrequency = 1` por adaptador ativo e `NetworkThrottlingIndex = 0xffffffff`. | Evita agrupamento artificial de pacotes TCP, mantendo envio imediato de comandos. |
| **GPU Shader Cache & MPO** | Limpa caches antigos (`DXCache`, `GLCache`, `DxcCache`, `D3DSCache`) e permite desativar MPO (`OverlayTestMode = 5`). | Corrige micro-stutters após atualizações de driver/jogo e elimina flickering em RTX/Radeon. |
| **CPU Scheduler & Core Parking** | Aplica Plano Desempenho Máximo, `CPMINCORES = 100`, `Win32PrioritySeparation = 0x26` e `Tasks\Games` (`SystemResponsiveness = 0`). | Evita queda de clock em confrontos rápidos e prioriza threads do jogo em primeiro plano. |
| **VBS / HVCI & Flip Model** | Audita `DeviceGuard` (HVCI) e ativa `SwapEffectUpgradeEnable = 1` para jogos em janela sem bordas. | Recupera de 5% a 15% de *1% Low FPS* no Win11 e reduz fila de exibição no *Borderless*. |

---

## Garantia Anti-Cheat & Segurança de Rollback

- **100% Compatível com Anti-Cheats (Vanguard, EAC, BattlEye, VAC):** O VORTEX não injeta DLLs, não abre handles de memória em processos de jogos e não instala drivers de kernel não assinados. O gerador de `autoexec.cfg` produz apenas comandos nativos seguros para Source 2.
- **Snapshot Automático `.reg` (21 Hives):** Antes de aplicar qualquer ajuste de sistema ou preset, o motor exporta automaticamente as chaves de registro originais e o `StartType` dos serviços (`SysMain`, `DiagTrack`, `WSearch`, `MapsBroker`).
- **Reversão em 1 Clique (`Restaurar Padrão`):** Importa os backups `.reg`, restaura o plano de energia equilibrado, desfaz modificações em `Dwm`/`IFEO` e redefine o DNS apenas nos adaptadores físicos (preservando VPNs, WSL e adaptadores virtuais).
- **Semáforo de Consequência + Proteção de Hardware:** Cada ajuste é sinalizado como *Seguro*, *Moderado* ou *Sensível*, bloqueando automaticamente modificações arriscadas (ex.: `SysMain` em HD mecânico ou `csrss.exe` em CPUs com `<= 4` threads).

---

## Versão Gratuita vs. Versão Pro

| Recurso | Versão Gratuita (Core) | Versão Pro (Competitivo) |
| :--- | :---: | :---: |
| Painel de Telemetria ao Vivo (CPU, GPU, RAM, Disco, Monitor Hz) | Incluso | Incluso |
| Modo Jogo Padrão (Purga de Standby RAM & Pausa de Bloat) | Incluso | Incluso |
| Presets **Modo Seguro** e **PC de Entrada** | Incluso | Incluso |
| Raio-X Completo de Gargalos (Ordenado por Impacto + VBS + bcdedit) | Incluso | Incluso |
| Testador de Polling Rate (até 8000 Hz), Reação (ms) e Ping/Jitter | Incluso | Incluso |
| Limpeza de `%TEMP%`, Launchers, Lixeira, Apps UWP & Runtimes `winget` | Incluso | Incluso |
| Verificador de Drivers Oficiais (NVIDIA, AMD, Intel) & Gerador `autoexec.cfg` | Incluso | Incluso |
| Preset **Modo Competitivo** (Desempenho Máximo, Core Unpark, `0x26`, MMCSS, HAGS, MPO) | — | **Desbloqueado** |
| Kernel Timer `0.50ms` + Win11 Global Timer + Mouse 1:1 + Modo MSI PCIe | — | **Desbloqueado** |
| Remoção do Algoritmo de Nagle (`TCPNoDelay`) & Troca de DNS em 1 Clique | — | **Desbloqueado** |
| Limpeza Profunda de GPU Shader Cache (NVIDIA / AMD / DirectX) | — | **Desbloqueado** |
| Detecção Automática de Jogos (`.exe` / Steam / Epic / Riot) & Cofre Completo | — | **Desbloqueado** |

<div align="center">
  <br />
  <a href="https://github.com/IgorHenriquedeOliveira/vortex-optimizer/releases/latest/download/VORTEX-Setup-1.1.0.exe"><strong>[Baixar Instalador Gratuito (.exe)]</strong></a>
  &nbsp;&nbsp;&nbsp;|&nbsp;&nbsp;&nbsp;
  <a href="https://github.com/IgorHenriquedeOliveira/vortex-optimizer/releases/latest"><strong>[Ver Todas as Releases]</strong></a>
</div>

---

## Quickstart para Desenvolvedores

```bash
# 1. Clonar o repositório
git clone https://github.com/IgorHenriquedeOliveira/vortex-optimizer.git
cd vortex-optimizer

# 2. Instalar dependências
npm install

# 3. Verificar tipos e compilar
npm run typecheck
npm run build

# 4. Rodar em modo desenvolvimento (Terminal 1 + Terminal 2)
npm run dev
# Em outro terminal PowerShell:
$env:VITE_DEV_SERVER_URL="http://localhost:5173"; npm run dev:electron

# 5. Gerar screenshots (docs/media/*.png) e vídeo/GIF animado (docs/media/demo-preview.*)
node scripts/capture-showcase.mjs
node scripts/capture-video.mjs

# 6. Empacotar instalador Windows (.exe NSIS com manifesto Administrador)
npm run dist
```

---

## Estrutura do Repositório

```text
vortex-optimizer/
├── assets/brand/              # Logotipo vetorial (SVG) e ícone da aplicação
├── docs/
│   ├── media/                 # Screenshots 1440x900@2x e demo-preview.gif
│   ├── RECORDING_GUIDE.md     # Storyboard de 20s para OBS + comando FFmpeg
│   └── SAAS_DEPLOY_GUIDE.md   # Guia de implantação Supabase, Webhooks e Chaves
├── electron/
│   ├── main.ts                # Janela Electron, IPC hardened, watchers automáticos
│   ├── preload.ts             # contextBridge tipado (window.vortexAPI)
│   ├── saasConfig.ts          # Endpoints SaaS (license-api & checkout)
│   └── services/              # Telemetria, Optimizer, Cleaner, Network, SafetyVault, LicenseGuard
├── landing-page/              # Landing page estática em PT-BR pronta para Vercel/Netlify
├── native/                    # Código-fonte C++ da ponte Win32 nativa (vortex_native.cpp)
├── scripts/                   # Captura de mídia e gerador administrativo de chaves (generate-keys.mjs)
├── supabase/                  # Schema SQL + Edge Functions (license-api e payment-webhook)
└── src/                       # Interface React + TypeScript + Tailwind CSS
```
