# PLANO DE PRIMEIRAS VENDAS & GO-TO-MARKET — VORTEX

Manual prático para conectar checkout, gerar os primeiros 50 clientes pagantes com investimento mínimo em tráfego e distribuir atualizações do VORTEX com confiabilidade no Windows.

---

## 1. Pipeline de Checkout & Entrega Automática de Chaves

O aplicativo já conta com o adaptador de validação em [`electron/services/licenseGuard.ts`](./electron/services/licenseGuard.ts) pronto para receber respostas de validação HTTP (`VORTEX_LICENSE_API_URL`) e emitir tokens locais assinados com vínculo ao **ID do Dispositivo** e tolerância offline de 14 dias.

### Opções de Plataforma (Brasil e Global)
1. **Kiwify ou Hotmart (Foco 100% Brasil / PIX e Cartão):**
   - Configure um produto digital com entrega via **Webhook pós-aprovação**.
   - Ao receber o evento `order.paid` / `PURCHASE_APPROVED`, uma função serverless simples (Cloudflare Workers, Vercel Edge ou Supabase Edge Function):
     1. Gera uma chave única no padrão `XXXX-XXXX-XXXX-XXXX` (ex.: `VRTX-8F2K-91LM-4Q7P`).
     2. Salva na tabela `licenses` (`license_key`, `customer_email`, `status = active`, `max_devices = 2`, `device_ids = []`).
     3. Envia e-mail automático ao comprador com o link de download do `VORTEX-Setup.exe` e instruções de ativação.
2. **LemonSqueezy ou Gumroad (Checkout Global + Gerador Nativo de Chaves):**
   - Ambas as plataformas geram chaves de licença nativamente a cada compra, sem precisar programar gerador.
   - O webhook/API de ativação apenas verifica a chave na API oficial (`api.lemonsqueezy.com/v1/licenses/activate` ou `api.gumroad.com/v2/licenses/verify`), vincula o `instance_name` ao `ID do Dispositivo` enviado pelo VORTEX e retorna `{ "valid": true }`.

### Fluxo Ponta a Ponta no Electron
1. Usuário baixa a **Versão Gratuita** e roda o **Scanner de Gargalos**.
2. Usuário clica em **`Obter Chave Pro`**, finaliza o checkout e recebe sua chave `XXXX-XXXX-XXXX-XXXX` por e-mail.
3. No VORTEX, cola a chave e informa o e-mail; o `licenseGuard.ts` valida via HTTPS contra o endpoint configurado, grava o token HMAC-SHA256 vinculado ao hardware e libera imediatamente a **Versão Pro**.

---

## 2. Playbook dos Primeiros 50 Clientes (Baixo ou Zero Investimento em Anúncios)

A alavanca principal é o **produto liderado pela Versão Gratuita**: o usuário baixa sem atrito para testar o mouse e escanear gargalos, enxerga problemas reais no próprio PC (VBS ativo, Timer 1.00 ms, Shader Cache acumulado, Nagle ativo) e decide liberar a correção em 1 clique.

### A. Motor de Vídeos Curtos (5 Roteiros de 30 Segundos — Reels / TikTok / Shorts)

#### Roteiro 1 — Teste ao Vivo de Polling Rate do Mouse
- **0s–4s (Gancho visual gravando a tela):** *"Seu mouse de 1000 Hz pode estar entregando menos do que você comprou."*
- **4s–16s (Demo na aba Testes & Diagnóstico):** Abra a arena de **Teste de Polling Rate**, movimente o cursor mostrando picos, jitter e o resultado do Timer do Kernel (`1.00 ms` vs `0.50 ms`).
- **16s–25s (Ação):** Mostre que o diagnóstico é gratuito dentro do app.
- **25s–30s (CTA):** *"Comente `MOUSE` que eu te envio o link da versão gratuita no Direct."*

#### Roteiro 2 — O Motivo dos Travamentos Depois da Atualização do Jogo
- **0s–4s (Gancho):** *"Atualizou o CS2 ou Valorant e o jogo começou a engasgar do nada?"*
- **4s–18s (Demo na aba Limpeza Profunda):** Mostre a barra segmentada detectando centenas de MB em `NVIDIA DXCache`, `AMD DxCache` e `D3DSCache`.
- **18s–25s (Explicação rápida):** *"Shaders antigos geram travamento na troca de mapa. O VORTEX limpa só os caches seguros sem apagar nada do jogo."*
- **25s–30s (CTA):** *"Link gratuito na bio ou comente `SHADER` para receber agora."*

#### Roteiro 3 — Comparativo Antes vs. Depois no Mesmo PC
- **0s–5s (Gancho):** *"Não olhe só para FPS máximo. O que trava sua mira é o 1% Low."*
- **5s–20s (Demo dividida):** Execute o **Teste de Estabilidade** antes do Boost (mostrando FPS padrão), ative o **Modo Jogo** na **Central de Comando** e rode o pós-boost comparando lado a lado.
- **20s–30s (CTA):** *"Teste na sua própria máquina de graça — comente `FPS`."*

#### Roteiro 4 — Nagle's Algorithm e Latência de Rede no Windows
- **0s–4s (Gancho):** *"O Windows segura seus pacotes de rede antes de enviar para o servidor."*
- **4s–18s (Demo na aba Input Lag & Rede):** Mostre o adaptador ativo, o status de `TCPNoDelay` e o teste de ping ao vivo em `1.1.1.1` vs DNS atual.
- **18s–30s (CTA):** *"Auditoria de rede gratuita no VORTEX. Link direto no perfil."*

#### Roteiro 5 — Segurança Anti-Cheat e Backup Automático
- **0s–5s (Gancho):** *"Otimizador dá ban no Vanguard ou EAC? Vou mostrar o código aberto por dentro."*
- **5s–20s (Demo na aba Cofre & Perfis):** Mostre os 21 arquivos `.reg` exportados automaticamente e o botão **Restaurar Padrão do Windows** na barra lateral.
- **20s–30s (CTA):** *"Zero injeção em arquivo de jogo. Baixe a versão gratuita com rollback em 1 clique."*

---

### B. Funil Comentário -> Direct (DM Automation)
Configure no ManyChat (ou resposta manual inicial nos primeiros 100 comentários):
1. **Gatilho:** Usuário comenta `FPS`, `MOUSE`, `SHADER` ou `VORTEX`.
2. **DM Automática 1 (Imediata):**
   > "Aqui está o link oficial da **Versão Gratuita do VORTEX** para Windows 10/11: [LINK_GITHUB_RELEASES].
   > Ao abrir, vá direto em **Testes & Diagnóstico -> Executar Raio-X** para ver quais gargalos estão ativos no seu PC hoje. Se quiser ajuda para ler o resultado, me manda um print aqui."
3. **DM de Acompanhamento (24h depois):**
   > "Conseguiu rodar o Raio-X no seu PC? Se o scanner acusou Timer em 1.00 ms, VBS ou Shader Cache alto e você quiser ativar a **Versão Pro** para corrigir tudo em 1 clique + detecção automática de jogos, o acesso direto está aqui: [LINK_CHECKOUT]."

---

### C. Abordagem para Micro-Influenciadores & Streamers (CS2, Valorant, Fortnite, Warzone)
Alvo ideal: criadores entre **3 mil e 50 mil seguidores** (alta taxa de resposta e audiência 100% gamer).

> **Template de Mensagem Direta / E-mail:**
> "Fala [NOME], acompanho suas lives de [JOGO]. Desenvolvi um otimizador para Windows chamado **VORTEX** focado em estabilidade de 1% Low, limpeza de Shader Cache e Timer 0.50 ms — 100% via APIs nativas do Windows, zero alteração em arquivos de jogo (seguro para Vanguard/EAC) e com backup `.reg` automático.
> Quero te enviar uma chave da **Versão Pro** vitalícia sem custo nenhum para você testar ao vivo no seu PC usando o medidor de Polling Rate e o comparativo Antes/Depois. Se fizer sentido para o seu setup e você curtir o resultado, posso gerar uma chave extra para sortear ou indicar para a sua comunidade. Posso te mandar o link oficial do GitHub Release + sua chave?"

---

## 3. Checklist de Distribuição & Confiança no Windows

1. **Empacotamento com `electron-builder`:**
   - Gere o instalador completo (`VORTEX-Setup-X.Y.Z.exe`) e o executável portátil (`VORTEX-Portable-X.Y.Z.exe`) com `npm run dist`.
   - Sempre publique o arquivo `SHA256SUMS.txt` junto na página de Releases para transparência técnica.
2. **Atualizações Automáticas (`electron-updater`):**
   - Ao publicar novas versões no GitHub Releases com `latest.yml` anexado, o `electron-updater` permite que usuários já instalados recebam correções e novos presets de jogos automaticamente dentro do app.
3. **Reputação no Windows Defender SmartScreen:**
   - Nos primeiros downloads de um binário novo sem certificado pago EV, o Windows exibe o aviso padrão de aplicativo desconhecido.
   - Mitigação imediata no lançamento:
     - Mantenha instruções claras com captura de tela na página de download (*"Mais informações -> Executar assim mesmo"*).
     - Envie o `.exe` oficial para análise da Microsoft Security Intelligence (submissão para desenvolvedores de software) após cada release estável.
     - Assim que atingir receita recorrente com as primeiras vendas, adquira assinatura digital de código (**Trusted Signing** da Microsoft ou certificado Code Signing OV/EV) integrada às variáveis `CSC_LINK` / `azureSignOptions` do `electron-builder` para eliminar o aviso por completo.
