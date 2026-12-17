# Fase 3 — Onde paramos (01/12/2026)

> Registro detalhado do andamento da Fase 3 para retomar o trabalho em outra máquina.
> Decisões e escopo da fase: [Fase-3.md](Fase-3.md). Roteiro geral: [README.md](README.md).

## Resumo em uma tela

| Peça | Situação | Onde está salvo |
|---|---|---|
| Projeto Unity "Toque no Alvo" | Jogo completo: telas, pareamento na tela, fila de telemetria, comandos do Cockpit, área dos pais, feedback; APK e `.exe` gerados. **Falta testar no celular** | GitHub `Toque_no_Alvo-InTEA`, branch `fase-3-telas` |
| InTEA: agregação declarada no manifesto | Pronta e testada (backend + Cockpit + histórico + docs) | GitHub `InTEA`, branch `Fase-3` |
| InTEA: status da sessão para o jogo | `status_sessao_atualizado` na sala e `status_sessao` no `sessao_conectada` | branch `Fase-3` |
| InTEA: gatilhos e objetivos pelo manifesto | Backend valida (422), pré-sessão filtra pelo jogo, só jogos `ativo` no seletor | branch `Fase-3` |
| Migrations `028` a `032` | Aplicadas no Supabase (028, 029 e 032 conferidas no banco em 16/12/2026) | `Database/migrations/` |
| Simulador (`ScriptJogoTeste-InTEA`) | Manifesto atualizado com `agregacao` | GitHub `ScriptJogoTeste-InTEA`, branch `main` |
| Agente de IA (`Agente-InTEA`) | Sem mudanças nesta fase | GitHub, branch `main` |

Atualização de 16/12/2026: as migrations estão aplicadas e a branch `Fase-3` já foi integrada à `main`.

Próximo passo: subir o InTEA e testar o APK no celular (roteiro na [seção 3](#3-o-que-falta-em-ordem)).

---

## 1. Projeto Unity

- **Repositório:** https://github.com/MarcosWillianAP1K/Toque_no_Alvo-InTEA (pasta local antiga: `Desktop/Toque no Alvo-InTEA`).
- **Versão do editor:** Unity `6000.6.11f1` (está em `ProjectSettings/ProjectVersion.txt`). Template URP em branco.
- **Pacotes principais** (`Packages/manifest.json`): Input System 1.20.1, uGUI 2.6.0, URP 17.6.0, Test Framework 1.8.0 e `com.itisnajim.socketiounity` fixado na tag `v1.1.5` (commit `00e176cdc31b1cd06bdc556ac919f9bcd166d7ee`). O SocketIOUnity traz o Newtonsoft.Json como dependência.
- **Histórico de commits:** `4b0052d` check-in inicial → `a2f6e0f` loop do jogo sem rede → `998c9b1` ícone do URP → `79e0c6a` camada de rede e `TesteConexao`.

### 1.1 Loop do jogo (sem rede)

Scripts em `Assets/Scripts/` (assembly `ToqueNoAlvo.asmdef`):

| Arquivo | O que faz |
|---|---|
| `Jogo/ControladorJogo.cs` | Monta a tela por código no `Start` (Canvas 1920×1080, fundo `#F4F1EA`, EventSystem com Input System), controla nível, pausa e encerramento. API: `AoGerarEvento`, `AplicarDiretiva(parametros)`, `Pausar()`, `Retomar()`, `Encerrar()`, `Iniciar()`, `Pausado`, `ParametrosAtuais`. |
| `Jogo/AlvoSpawner.cs` | Cria e remove alvos conforme o nível. |
| `Jogo/Alvo.cs` | Alvo circular de UI: toque com teste de círculo (`ICanvasRaycastFilter`) e tempo de vida. |
| `Jogo/ParametrosDDA.cs` / `ParametrosJogo.cs` | Tabela dos 5 níveis, limites e interpolação da transição (1 s). |
| `Jogo/ColetorMetricas.cs` | C# puro. Gera os eventos das 4 métricas: `tempo_resposta` e `acerto` por toque; `toques_fora_alvo` e `tempo_ocioso` por janela de 10 s (ociosidade conta depois de 3 s sem toque). |
| `Jogo/SpriteCirculo.cs` | Gera o sprite do círculo em tempo de execução. |
| `Telemetria/EventoTelemetria.cs` | Evento com `TipoEvento`, `IdMetrica`, valor numérico ou texto e horário UTC. |

Tabela de níveis (intervalo entre alvos, tamanho, alvos simultâneos): 1 = 3.5 s / 1.5 / 1 · 2 = 2.8 s / 1.25 / 1 · **3 (início)** = 2.0 s / 1.0 / 2 · 4 = 1.4 s / 0.85 / 3 · 5 = 0.9 s / 0.7 / 4. Limites aceitos de fora: intervalo 0.8–4 s, tamanho 0.6–1.6, alvos 1–4. A diretiva aceita `nivelDda`, `nivel_dda` ou `novo_nivel`.

Na cena `SampleScene` existe o GameObject `Jogo` com o `ControladorJogo`. A cena fica vazia no editor porque a UI é criada no Play. Em build de desenvolvimento aparece um painel de depuração (nível, acertos, erros) e as teclas **1–5** trocam o nível e **P** pausa.

### 1.2 Camada de rede

| Arquivo | O que faz |
|---|---|
| `Rede/InteaApiClient.cs` | `Parear(urlBase, pin, aoConcluir)`: `POST /api/sessao/parear` com `UnityWebRequest` (timeout 10 s). Devolve `DeviceToken` e o contexto pré-sessão. |
| `Rede/InteaSocket.cs` | Socket.IO no namespace `/sessao`, só WebSocket, `auth: { device_token }`, reconexão automática. No `connect` emite `entrar_sessao`. Eventos C#: `AoEntrarNaSala`, `AoReceberContextoDda`, `AoReceberComando(tipo, parametrosJson)`, `AoFinalizarSessao`, `AoErro`, `AoDesconectar`. `EnviarLote(eventos, aoConfirmar)` espera o ack. |
| `Rede/LoteTelemetria.cs` | C# puro. Monta o JSON do lote (até 100 eventos, `id_evento` UUID, `data_hora` ISO UTC com `Z`) e interpreta o ack. |
| `Depuracao/TesteConexao.cs` | Componente de teste: pareia, entra na sala e envia um lote de 2 eventos a cada tecla **T**. |

Detalhes técnicos que importam:
- JSON com **Newtonsoft** (`NewtonsoftJsonSerializer`): o System.Text.Json falha em build IL2CPP (Android).
- Tudo que chega pelo socket roda em outra thread; o código devolve para a thread da Unity (`OnUnityThread` / `UnityThread.executeInUpdate`) antes de mexer no jogo.
- O namespace vai no caminho da URI (`http://host:3000/sessao`); o `auth` vai no pacote de conexão do Engine.IO v4.
- O `device_token` nunca é logado inteiro (só os 6 primeiros caracteres).

### 1.3 Testes do jogo

21 testes EditMode em `Assets/Tests/EditMode/`: `ParametrosDDATests` (7), `ColetorMetricasTests` (6), `LoteTelemetriaTests` (8). Foram compilados e executados fora da Unity (compilador do editor contra o código do SocketIOUnity v1.1.5): 21 passaram. Depois de reinstalar, rode também pelo **Window → General → Test Runner → EditMode → Run All**.

### 1.4 Teste de ponta a ponta (feito em 30/11/2026)

Com o backend no Docker e uma sessão criada no painel: o jogo pareou, entrou na sala, recebeu o contexto DDA e os lotes enviados pela tecla T apareceram no Cockpit (acertos e tempo médio de 1,23 s). Os comandos do Cockpit (nível, pausa) chegaram ao jogo e aparecem no Console.

O que aprendemos no teste:
- O backend **só grava telemetria com a sessão em andamento ou pausada**. Lote enviado antes disso volta recusado com `SESSAO_INATIVA` e não aparece no Cockpit.
- Um PIN só pareia uma vez: um segundo `parear` com o mesmo PIN responde `409`.
- Cada evento é uma ocorrência nova (`id_evento` próprio), por isso os acertos se somam. Um reenvio com o mesmo `id_evento` é descartado pelo backend.

Build Windows gerado (sem tela inicial ainda, abre direto na partida).

### 1.5 Jogo completo (feito em 01/12/2026)

Scripts novos ou mudados em `Assets/Scripts/` (assembly `ToqueNoAlvo`, um `MonoBehaviour` por arquivo):

| Área | Arquivos | O que faz |
|---|---|---|
| Fila | `Telemetria/TelemetriaBuffer.cs` | C# puro. Lotes de até 20 eventos ou a cada 1 s, um lote em voo, timeout de ack de 5 s (ack atrasado é ignorado), reenvio com o **mesmo** `id_evento` em falha temporária (`ERRO_PERSISTENCIA`, `SESSAO_INATIVA`, `FORA_DA_SALA`, `TIMEOUT`…), descarte de recusa definitiva, espera de 1 s antes de reenviar depois de falha, limite de 10.000 eventos. Usa `Time.unscaledDeltaTime` (a pausa zera o `timeScale`). |
| Evento | `Telemetria/EventoTelemetria.cs` | Ganhou `IdEvento` fixo, criado junto com o evento (antes cada montagem do lote gerava ids novos e o reenvio duplicaria). |
| Sessão | `Sessao/OrquestradorSessao.cs`, `Sessao/EstadoSessao.cs`, `Sessao/GatilhosSessao.cs` | `Conectar(url, pin)` e `Cancelar()`, estados (`Pareando`, `AguardandoInicio`, `EmAndamento`, `Pausada`, `Reconectando`, `Finalizada`, `Erro`), mensagens para 404/409/410/sem resposta, comandos do Cockpit, gatilhos do `contexto_dda_inicial`. A partida só começa com `em_andamento`. |
| Telas | `UI/GerenciadorTelas.cs` e `UI/Tela*.cs` | Início, pareamento (servidor salvo em `PlayerPrefs`, teclado numérico na tela), aguardando o terapeuta, avisos na partida (iniciada, pausada, reconectando), sessão finalizada, área dos pais. UI montada por código (uGUI, `LegacyRuntime.ttf`). |
| Pais | `ModoLivre/PinPais.cs`, `ModoLivre/LimiteTempo.cs` | PIN de 4 dígitos guardado como SHA-256 de `sal + pin` (sal aleatório de 16 bytes) em `PlayerPrefs`; 5 erros = espera de 30 s; tempo de 5/10/15/20 min; timer circular; bloqueio até o PIN. Sem rede (RN01). |
| Feedback | `Jogo/FeedbackToque.cs`, `Jogo/GeradorSons.cs` | Acerto: alvo cresce e some, com som curto. Toque fora: marca suave e som grave. Sons gerados por código. Gatilho `som_alto` → sons suaves; `luz_piscante` → sem brilho. |
| Build | `Assets/Editor/LiberarHttpAndroid.cs` | Põe `android:usesCleartextTraffic="true"` no manifesto **só** enquanto *Allow downloads over HTTP* estiver em *Always allowed*. |

Cena `SampleScene`: objetos `Jogo`, `Sessao` (orquestrador) e `Telas` (`GerenciadorTelas`); o `TesteConexao` saiu.

Player Settings: produto "Toque no Alvo", empresa "InTEA", pacote `com.intea.toquenoalvo`, Android IL2CPP ARM64, mínimo API 26, só paisagem, *Allow downloads over HTTP* = *Always allowed* (rede local de teste).

Testes: 49 EditMode passando dentro do Editor (`TelemetriaBufferTests`, `PinPaisTests`, `LimiteTempoTests`, `GatilhosSessaoTests` e os anteriores).

Builds (pasta `Builds/`, fora do Git): `Builds/Android/ToqueNoAlvo.apk` (43 MB) e `Builds/Windows/ToqueNoAlvo.exe`. O manifesto do APK foi conferido com `aapt2`: pacote, `INTERNET`, `arm64-v8a`, paisagem e `usesCleartextTraffic=true`.

Limitações conhecidas (aceitas para teste): o PIN de 4 dígitos com SHA-256 cai por força bruta se alguém ler o `PlayerPrefs` do aparelho, e o bloqueio de 30 s zera ao reabrir o app. Para produção: derivação lenta (PBKDF2) e bloqueio persistido.

---

## 2. InTEA: agregação declarada no manifesto

**Problema:** o manifesto dizia só o tipo da métrica. Como somar cada uma era decidido no código pelo nome (`acerto`, `tempo_resposta`...). Um jogo com outros nomes não aparecia no Cockpit, e havia dois erros:
- o backend tirava a média de toda métrica numérica, inclusive das que chegam por janela (toques fora do alvo, tempo ocioso), que devem ser somadas;
- no histórico, métricas categóricas mostravam o último valor (no acerto, só "sim" ou "nao").

**Contrato novo:** cada item de `metricas_suportadas` declara `agregacao` (obrigatória).

| agregacao | Tipos aceitos | Valor da sessão |
|---|---|---|
| `media` | numérica | média (também mediana, mínimo, máximo, desvio) |
| `soma` | numérica | total da sessão |
| `ultimo` | numérica ou categórica | último valor recebido |
| `contagem_por_valor` | categórica | contagem de cada valor e %; com `valor_alvo`, o % desse valor |

`valor_alvo` é opcional, só com `contagem_por_valor`, e precisa estar em `valores`. Manifesto sem `agregacao` ou com agregação incompatível é recusado no cadastro (RN02).

Toque no Alvo: `tempo_resposta` = `media`; `acerto` = `contagem_por_valor` com `valor_alvo: "sim"`; `toques_fora_alvo` e `tempo_ocioso` = `soma`.

**O que mudou no código:**

| Área | Arquivos |
|---|---|
| Contrato e validação | `Backend/api/jogos/models/jogo.model.ts` (`AgregacaoMetrica`, `AGREGACOES_POR_TIPO`, catálogo mock), `Backend/api/jogos/validators/manifesto.validator.ts` |
| Cálculo | `Backend/api/telemetria/services/telemetria-agregacao.service.ts`: `resolverAgregacao`, `agregarMetricaNumerica`, `agregarMetricaCategorica`. Cada métrica agregada ganhou `agregacao` e `valor_principal` (o número que vale para a sessão), além de `soma`/`ultimo_valor` ou `percentual_por_valor`/`percentual_alvo`. |
| Quem usa o cálculo | `sessao-ia-analise.service.ts` (o `valor_dominante` do Contrato 4 passa a carregar o `valor_principal`), `sessao-exportar.service.ts`, `paciente-historico.service.ts` (série ganhou `agregacao` e `valor_alvo`) |
| Cockpit ao vivo | `Frontend/src/features/sessao/hooks/useLiveTelemetry.ts` recebe `metricasManifesto`; `CockpitSessaoPage.tsx` busca o manifesto do jogo da sessão. Acerto pelo `valor_alvo`, tempo pela métrica `media` em segundos/ms. Sem manifesto, continua a regra antiga por nome. |
| Histórico | `GraficoPolimorficoMetrica.tsx` e `GraficoLinhaTemporal.tsx`: acerto vira linha de % por sessão; numéricas mostram se é média, total ou último. |
| Dados | `Database/seeds/01_seed_jogos.sql`, `Backend/scripts/seed-jogos.ts`, migration `028_agregacao_metricas_manifesto.sql` |
| Docs | Swagger em `jogo.routes.ts`, `docs/api-pacientes-jogos.md`, `docs/architecture.md`, `docs/DocsProjeto/04-arquitetura-e-contratos/03-contratos-json-ecossistema.md`, `docs/ModelosDeContratos/manifestoGame.json`, `docs/ANOTACAO.MD`, `docs/roteiro-testes.md`, `Fase-3.md` |
| Testes novos | `Backend/api/telemetria/test/agregacao_manifesto.test.ts` (9), casos novos em `telemetriaComponents.test.tsx` e `GraficoPolimorficoMetrica.test.tsx` |

**Verificação (30/11/2026):** backend `tsc --noEmit` sem erros e 1105 testes passando (60 arquivos); frontend `tsc --noEmit -p tsconfig.app.json` sem erros e 560 testes passando (61 arquivos); simulador 10 testes passando.

**Pontos em aberto desta parte:**
- **Aplicar a migration 028** no SQL Editor do Supabase. Sem ela, os jogos já gravados seguem a regra antiga (numérica = média) e o Toque no Alvo tira média dos toques fora do alvo. Ela só completa o que falta e pode rodar mais de uma vez.
- `itens_coletados` e `conclusao_etapas` ficaram com `ultimo`, supondo que o jogo manda o total acumulado. Se mandar 1 por item, trocar para `soma` no seed e na migration.
- Relatórios de sessões antigas continuam com a média nas métricas de janela; o histórico só fica certo nas sessões finalizadas depois da mudança.
- Os atalhos por nome no backend (`classificarAcerto`, tempo de resposta por nome) seguem servindo jogos antigos. Dá para removê-los depois.
- O ESLint do frontend não roda: a configuração está no formato antigo e a versão instalada pede o novo (problema anterior a esta fase).
- No log do backend aparecem erros de YAML do Swagger em `anotacao.routes.ts` (anteriores a esta fase, não afetam a API).

---

## 2b. InTEA: status da sessão, gatilhos e objetivos pelo manifesto (01/12/2026)

- **Status para o jogo:** `PATCH /api/sessao/:id/status` publica `sessao:status_atualizado` no `eventBus`; o gateway emite `status_sessao_atualizado` na sala. `sessao_conectada` passou a trazer `status_sessao`.
- **Manifesto:** ganhou `objetivos_clinicos` (códigos do catálogo novo `Backend/api/jogos/models/objetivo-clinico.ts`) e `gatilhos_suportados` (códigos de `gatilho-sensorial.ts`). O validador exige os dois no cadastro; `objetivo_clinico` é o principal e precisa estar na lista. Toque no Alvo: `foco_atencional` e `coordenacao_motora`; `som_alto` e `luz_piscante`.
- **Contexto DDA:** gatilho ou objetivo fora do manifesto → `422` (`ContextoDdaIncompativelError`). O objetivo trafega como código (o rótulo antigo é convertido). No fallback, da ficha do paciente ficam só os gatilhos que o jogo suporta. Jogo sem os campos (antes da 029) não é filtrado.
- **Pré-sessão (front):** o seletor só lista jogos `ativo`; ao trocar de jogo, busca o manifesto e mostra só os gatilhos e objetivos dele, com a nota "Mudam conforme o jogo escolhido."
- **Migration `029_manifesto_gatilhos_objetivos.sql`:** preenche os campos nos jogos gravados e põe `em_breve` em todos menos o Toque no Alvo. Seeds atualizados igual. O mock de fallback do backend continua com os 5 jogos antigos ativos (não tem o Toque no Alvo).
- **Limpeza das sessões de teste:** script fora do repositório (RN05) em `~/.agents/handoff/InTEA/limpar-sessoes-teste.sql`. Apaga todas as sessões e dependentes numa transação, desligando e religando os triggers de bloqueio.
- **Verificação:** backend `tsc` sem erros e 1112 testes; frontend `tsc` sem erros e 568 testes.
- **Achado:** o `AGENTS.md` (RN05) diz que `sessao` e `anotacao_clinica` ainda não têm trigger contra `DELETE`, mas já têm (`trg_bloqueio_delete_sessao`, `trg_bloqueio_delete_anotacao`). Corrigir a frase.

---

## 3. O que falta (em ordem)

1. ~~**Banco:** aplicar as migrations `028` e `029`~~ (feito, conferido em 16/12/2026). Opcional: rodar o script de limpeza das sessões de teste.
2. **Teste no celular:** `docker compose up --build -d`; liberar a porta 3000 no Firewall do Windows (rede privada); instalar o APK; no app, servidor `http://IP_DO_PC:3000` (via `ipconfig`) e o PIN da sessão. Conferir: aguardando → iniciar no painel → telemetria no Cockpit → nível, pausa, retomar, finalizar. Com `som_alto` marcado, sons suaves. Área dos pais: criar PIN, errar e acertar, timer, bloqueio.
3. **Medições para o TCC** em CSV: latência de ida e volta do ack, tamanho do lote, FPS (o `TelemetriaBuffer` já expõe `Pendentes`, `Descartados`, `EmVoo`).
4. **Produção:** HTTPS/WSS no backend e *Allow downloads over HTTP* = *Not allowed* (o `LiberarHttpAndroid` deixa de liberar sozinho); PIN dos pais com PBKDF2.
5. **Distribuição:** APK e `.exe` zipado no Supabase Storage com botão "Baixar jogo" no painel (ver `Fase-3.md`).
6. **Agente de IA** (deixado por último, decisão de 01/12/2026): o InTEA ainda não manda nada ao agente; o ajuste de nível hoje é manual pelo Cockpit.
7. ~~**InTEA:** abrir o PR da branch `Fase-3` para `main`~~ (feito: a `main` já contém toda a `Fase-3`).

---

## 4. Como retomar depois de formatar

1. **Instalar:** Git (precisa estar no PATH, a Unity usa para baixar o SocketIOUnity), Node.js (estava na v26.4.0), Docker Desktop, Unity Hub + Unity `6000.6.11f1` com os módulos *Windows Build Support (IL2CPP)* e *Android Build Support* (com OpenJDK e Android SDK/NDK). Python só se for mexer no agente.
2. **Clonar:**
   ```powershell
   git clone https://github.com/MarcosWillianAP1K/InTEA.git
   git -C InTEA switch Fase-3
   git clone https://github.com/MarcosWillianAP1K/Toque_no_Alvo-InTEA.git
   git clone https://github.com/MarcosWillianAP1K/ScriptJogoTeste-InTEA.git
   git clone https://github.com/MarcosWillianAP1K/Agente-InTEA.git
   ```
3. **Recriar os `.env`** (não ficam no Git). Modelos: `Backend/.env.example` e `Frontend/.env.example`. Valores do Supabase em *Project Settings → API*.
   - `Backend/.env`: `PORT`, `NODE_ENV`, `CORS_ORIGIN`, `FRONTEND_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET`.
   - `Frontend/.env`: `VITE_API_URL`, `VITE_WS_URL`, `VITE_USE_MOCK_DATA`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
   - O agente também tem `.env` próprio (chave do Gemini).
4. **Subir o InTEA** na raiz do repositório:
   ```powershell
   docker compose up --build -d
   ```
   Backend em `http://localhost:3000`, painel em `http://localhost:5173`. Para parar: `docker compose down`.
5. **Banco:** se ainda não aplicou, rode `Database/migrations/028_agregacao_metricas_manifesto.sql` no SQL Editor do Supabase.
6. **Unity:** no Hub, *Add → Add project from disk* e escolha a pasta clonada. Espere a Unity baixar os pacotes. Rode o Test Runner (49 testes EditMode). Para gerar o APK, instale também o módulo Android (com OpenJDK e SDK/NDK) e reabra a Unity uma vez.
7. **Teste de conexão:** crie uma sessão do Toque no Alvo no painel e copie o PIN. Dê Play na `SampleScene`, escolha "Sessão com terapeuta", use o servidor `http://localhost:3000` e o PIN. A tela fica em *Aguardando o terapeuta* até a sessão ser iniciada no painel; depois os toques aparecem no Cockpit.

Atenção: a Unity só recompila os scripts quando a janela dela ganha foco. Se o projeto ficar dentro do OneDrive, a sincronização pode travar arquivos durante o build; se der "access denied", pause a sincronização.
