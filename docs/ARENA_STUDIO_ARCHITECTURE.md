# ARQUITETURA DO MÓDULO DE TRANSMISSÕES AO VIVO & ESTÚDIO ARENA (ETAPA 0)

## 1. Visão Geral e Contexto da Etapa 0
Este documento descreve a arquitetura do módulo de Transmissões ao Vivo e do **Estúdio Arena** na **Arena do Competidor (ACBJJ)**, formalizando as decisões da **Etapa 0** de evolução arquitetural.

O objetivo da Etapa 0 é preparar e isolar arquiteturalmente a aplicação para receber futuramente uma integração com um servidor **LiveKit (WebRTC SFU)** self-hosted, **sem alterar ou quebrar nenhuma funcionalidade existente do Google Meet**, e sem afirmar ou simular recursos que ainda não existem nesta fase.

---

## 2. Funcionamento do Google Meet (Provedor Oficial Atual)
O **Google Meet** (`tipoProvedor: 'google_meet'`) é o provedor funcional e oficial de transmissão externa da plataforma:
* **Fluxo de Agendamento / Edição:**
  - O administrador informa título, descrição, público-alvo, turma, categoria e o link da reunião (`customMeetUrl` / `meetUrl`).
  - O sistema oferece o botão de conveniência *"Criar Sala (meet.new) ↗"*, abrindo a criação instantânea de reuniões do Google Meet em nova aba.
  - O link informado é validado estritamente por `isValidMeetUrl`.
* **Fluxo de Acesso dos Participantes:**
  - Ao clicar em *"ENTRAR NA AULA NO GOOGLE MEET ↗"* ou *"ABRIR GOOGLE MEET ↗"*, a URL externa é aberta diretamente em uma nova janela (`window.open(streamUrl, '_blank', 'noopener,noreferrer')`).
* **Gravações e Retenção no Google Drive:**
  - Preserva a integração histórica com Google Drive para transmissões que possuem arquivos reais ou links de gravação registrados.
* **Preservação Integral:** Nenhuma alteração de comportamento, link, filtro ou notificação foi introduzida no Google Meet.

---

## 3. Funcionamento do Estúdio Arena Experimental
O **Estúdio Arena** (`tipoProvedor: 'estudio_arena'`) é o futuro ambiente nativo de transmissão interna da plataforma, atualmente em **modo experimental**:
* **Pré-visualização Local de Mídia:**
  - Utiliza APIs nativas do navegador (`navigator.mediaDevices.getUserMedia` e `getDisplayMedia`) para captura e pré-visualização local de câmera, microfone e compartilhamento de tela.
* **Chat Local:**
  - O chat dentro da sala é estritamente local (`liveChatMessages` em estado React) para demonstração de interface; não transmite dados entre clientes remotos nesta etapa.
* **Participantes Demonstrativos:**
  - A lista de integrantes na sala contém o usuário logado e participantes simulados identificados explicitamente (`Mestre Carlos (Coordenador) — Simulado`, `Prof. Felipe (Instrutor) — Simulado`, etc.).
* **Controles do Administrador / Professor:**
  - Permissões preparadas no código para silenciar microfone, ligar/desligar câmera local, alternar câmera frontal/traseira em dispositivos móveis e alternar resoluções (1080p, 720p, 480p).
* **NÃO POSSUI WebRTC REAL NESTA ETAPA:**
  - **Não existe** comunicação de áudio/vídeo entre diferentes navegadores ou usuários.
  - **Não existe** `RTCPeerConnection` estabelecida.
  - **Não existe** servidor de sinalização ou SFU ativo.

---

## 4. Diferenças Cruciais entre os Provedores

| Característica | Google Meet (`google_meet`) | Estúdio Arena (`estudio_arena`) | Outros Provedores (`zoom`, `teams`, etc.) |
| :--- | :--- | :--- | :--- |
| **Identificação** | URL externa (`meetUrl`) | Sala opaca interna (`arenaRoomId`) | URL externa (`meetUrl`) |
| **Exigência de Link** | Obrigatório (`meet.google.com`) | **Nenhum link exigido** (gera sala interna) | Opcional / Obrigatório |
| **Geração de meet.new** | Disponível no formulário | **Nunca gera nem usa meet.new** | Não aplicável |
| **Abertura da Sala** | Abre link externo em nova aba | Abre modal fullscreen do Estúdio Arena | Abre link externo em nova aba |
| **Gravação** | Google Drive (quando configurado) | **Nenhuma gravação nesta etapa** | Depende do provedor externo |

---

## 5. Conceito, Formato e Persistência do `arenaRoomId`
Para desacoplar definitivamente o Estúdio Arena do campo `meetUrl`, foi introduzido o identificador exclusivo `arenaRoomId`:
* **Formato Seguro e Opaco:**
  ```typescript
  // Exemplo de formato gerado:
  arena-live-<timestamp-base36>-<random-base36>
  // Ex.: arena-live-m8qj2k-x9f2a7b
  ```
* **Privacidade e Segurança:**
  - **Não contém** nomes, e-mails, CPFs ou quaisquer dados pessoais.
  - **Não contém** segredos, senhas ou tokens da futura integração LiveKit.
  - **Não reutiliza** o título ou texto da transmissão (evitando quebras em caso de renomeação).
* **Estabilidade:**
  - O `arenaRoomId` é gerado uma única vez no momento da criação da transmissão (`generateArenaRoomId()`).
  - Durante edições posteriores (alteração de data, professor, descrição ou público-alvo), a função `ensureArenaRoomId(stream)` garante que o `arenaRoomId` original seja mantido inalterado.
* **Persistência no Banco de Dados:**
  - O campo `arenaRoomId?: string` faz parte do tipo `LiveStreamItem` em `src/types.ts`.
  - É persistido de forma transparente no Cloudflare D1 através da coluna `raw_live` na tabela de persistência de transmissões (`api/cloudsql-state.ts`).

---

## 6. Camada de Abstração de Provedores (`liveStreamProviderUtils.ts`)
Toda a lógica de identificação, diferenciação e validação de provedores está centralizada em `src/utils/liveStreamProviderUtils.ts`:
* `getStreamProvider(target)`: normaliza o tipo de provedor (fallback para `'google_meet'`).
* `isGoogleMeet(target)`: verifica se é Google Meet.
* `isArenaStudio(target)`: verifica se é Estúdio Arena.
* `isExternalProvider(target)`: verifica se é provedor externo genérico.
* `getProviderDisplayName(target)`: retorna o nome legível para exibição.
* `generateArenaRoomId()` e `ensureArenaRoomId(stream)`: gestão do identificador de sala da Arena.
* `validateLiveStreamForm(provider, data)`: validação desacoplada (Google Meet exige link; Estúdio Arena não exige link externo).
* `hasStreamAvailableRecording(stream)`: proteção estrita contra gravações fictícias em Estúdio Arena.

---

## 7. Desativação Explícita de Recursos e Feature Flags

### 7.1. LiveKit SFU Desativado
```typescript
export const ARENA_STUDIO_LIVEKIT_ENABLED = false;
```
* O pacote `@livekit/components-react` ou SDKs do LiveKit **NÃO estão instalados**.
* Nenhuma instância de servidor LiveKit, Oracle Cloud, domínio, SSL, TURN ou geração de JWT foi configurada nesta etapa.
* Toda a interface, logs e badges operam com clareza comunicando o modo experimental local.

### 7.2. Gravação do Estúdio Arena Desativada
```typescript
export const ARENA_STUDIO_RECORDING_ENABLED = false;
```
* O Estúdio Arena **não grava vídeo** nesta etapa.
* Ao encerrar uma sessão (`handleChangeStreamStatus(id, 'encerrada')`), o Estúdio Arena **não** atribui `gravacaoStatus = 'disponivel'` e **não** gera `dataExpiracaoGravacao`.
* **Proteção de Registros Legados:** A função `hasStreamAvailableRecording(stream)` garante que, para qualquer transmissão do Estúdio Arena, campos históricos legados (`gravacaoStatus`, `gravacaoUrl`) sejam visualmente ignorados, prevenindo que registros anteriores exibam badges indevidos como *"Gravação Salva no Google Drive"*.

---

## 8. Roteiro e Ponto de Extensão para a Futura Integração (Etapa 1+)
Quando o servidor LiveKit for provisionado e a integração real for autorizada:
1. **Ativação da Flag:** Alternar `ARENA_STUDIO_LIVEKIT_ENABLED = true` em `src/utils/liveStreamProviderUtils.ts` (ou via variável de ambiente de runtime).
2. **Backend de Tokens (LiveKit JWT):**
   - Criar endpoint seguro `/api/livekit/token` que autentica o usuário (verificando `user.tipo`, turma e permissão de acesso à transmissão).
   - Gerar token LiveKit contendo `roomName = stream.arenaRoomId` e permissões de publicação (`canPublish: isAdmin || isProfessor`, `canSubscribe: true`).
3. **Frontend (LiveKit Room Component):**
   - No componente `VideosPane.tsx` (ou extraído em `ArenaStudioRoom.tsx`), substituir a captura manual com `<video ref={videoMediaRef}>` pelo provider `<LiveKitRoom token={token} serverUrl={LIVEKIT_URL}>`.
   - Utilizar tracks reais de áudio e vídeo distribuídos pela SFU para conferência e transmissão multi-usuário de baixa latência.
4. **Gravação Real (Egress):**
   - Habilitar `ARENA_STUDIO_RECORDING_ENABLED = true` somente quando o serviço LiveKit Egress/S3/Drive estiver configurado e operacional.
