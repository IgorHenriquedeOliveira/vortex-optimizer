# Guia de Gravação & Exportação do Vídeo Demo (`demo-preview.gif`)

Este roteiro foi desenhado para produzir um **showcase de 20 segundos** em `60fps` (`1080p`), pronto para converter em um `demo-preview.gif` leve para o `README.md` e para cortes verticais no Instagram/TikTok.

---

## 1. Configuração Recomendada no OBS Studio

- **Resolução da Base / Saída:** `1920x1080` (ou captura direta da janela do VORTEX em `1440x900`)
- **Taxa de Quadros (FPS):** `60 fps`
- **Fonte:** *Captura de Janela* (selecionando a janela `VORTEX` com cursor visível)
- **Formato de Gravação:** `.mp4` (`CQP 16` ou `CBR 15000 Kbps`)

---

## 2. Storyboard Segundo a Segundo (20 Segundos)

| Tempo | Cena no App | Ação na Tela | Foco Visual (O que o espectador vê) |
| :--- | :--- | :--- | :--- |
| **0s – 3s** | **Painel (Central)** | Abrir no *Painel* com telemetria ativa (CPU/GPU/RAM/Disco) e o anel de status. | Números monoespaçados vivos sem tremer e barras de hardware por cor. |
| **3s – 6s** | **Painel (Turbo)** | Clicar no botão laranja **Ativar Modo Jogo** e mostrar o banner mudar para verde (`Preparação Competitiva Ativa`). | Standby RAM purgada e ganho imediato de status. |
| **6s – 10s** | **Raio-X & Testes** | Clicar em *Raio-X & Testes*, executar **Executar Raio-X** e destacar os gargalos `ALTO` / `MÉDIO`. | Auditoria real listando Timer, VBS e Hz do monitor. |
| **10s – 13s** | **Polling Rate** | Movimentar o mouse rapidamente dentro da grade do **Teste de Polling Rate (Hz)**. | Leitura subindo em tempo real (`1000 Hz` / `4000 Hz`) com jitter em `ms`. |
| **13s – 17s** | **Limpeza & Boot** | Abrir *Limpeza & Boot*, mostrar a barra segmentada de MB/GB recuperáveis e expandir **Shader Cache da GPU**. | Transparência dos diretórios reais NVIDIA/AMD/DirectX. |
| **17s – 20s** | **Comparativo** | Voltar em *Raio-X & Testes* e enquadrar a tabela **Antes vs. Depois** (*Baseline* vs. *Pós-Boost*). | Delta positivo de **1% Low FPS** encerrando o loop. |

---

## 3. Converter `.mp4` para `docs/media/demo-preview.gif` com FFmpeg

O comando abaixo usa geração de paleta em duas passadas (`palettegen` + `paletteuse`) para manter textos nítidos e arquivo leve para o GitHub:

```powershell
# Passo 1: Gerar paleta de cores otimizada (1280px de largura, 20 fps para arquivo leve)
ffmpeg -y -i demo-gravacao.mp4 -vf "fps=20,scale=1280:-1:flags=lanczos,palettegen=stats_mode=diff" palette.png

# Passo 2: Renderizar o GIF final direto em docs/media/demo-preview.gif
ffmpeg -y -i demo-gravacao.mp4 -i palette.png -lavfi "fps=20,scale=1280:-1:flags=lanczos[x];[x][1:v]paletteuse=dither=bayer:bayer_scale=3" docs/media/demo-preview.gif

# Limpar paleta temporária
Remove-Item palette.png
```

> **Meta de tamanho:** mantendo `1280px` de largura a `20 fps` e `20 segundos`, o `demo-preview.gif` fica tipicamente entre **4 MB e 7 MB** e carrega instantaneamente no `README.md` do GitHub.
