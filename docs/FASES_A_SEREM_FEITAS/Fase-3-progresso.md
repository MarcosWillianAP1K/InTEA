# Fase 3 — Onde paramos (30/11/2026)

> Registro detalhado do andamento da Fase 3 para retomar o trabalho em outra máquina.
> Decisões e escopo da fase: [Fase-3.md](Fase-3.md). Roteiro geral: [README.md](README.md).

## Resumo em uma tela

| Peça | Situação | Onde está salvo |
|---|---|---|
| Projeto Unity "Toque no Alvo" | Loop do jogo pronto; camada de rede pronta e testada de ponta a ponta | GitHub `Toque_no_Alvo-InTEA`, branch `main`, commit `79e0c6a` |
| InTEA: agregação declarada no manifesto | Pronta e testada (backend + Cockpit + histórico + docs) | GitHub `InTEA`, branch `Fase-3` |
| Migration `028_agregacao_metricas_manifesto.sql` | Escrita, **ainda não aplicada no Supabase** | `Database/migrations/` |
| Simulador (`ScriptJogoTeste-InTEA`) | Manifesto atualizado com `agregacao` | GitHub `ScriptJogoTeste-InTEA`, branch `main` |
| Agente de IA (`Agente-InTEA`) | Sem mudanças nesta fase | GitHub, branch `main` |

Próximo passo do jogo: ligar a rede ao `ControladorJogo` (fila de envio, comandos do Cockpit) e criar as telas. Lista completa em [O que falta](#o-que-falta-em-ordem).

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

## 3. O que falta (em ordem)

1. **Ligar a rede ao jogo** (`Telemetria/TelemetriaBuffer.cs` + um orquestrador da sessão):
   - fila local que recebe `ControladorJogo.AoGerarEvento` e envia em lotes (até 100 eventos; sugestão: a cada 1 s ou 20 eventos);
   - timeout de ack (sugestão: 5 s) e reenvio com o **mesmo** `id_evento` só em falha temporária (`ERRO_PERSISTENCIA`, timeout, `FORA_DA_SALA`); recusas definitivas (`RN02_VIOLACAO`, `PAYLOAD_INVALIDO`) são descartadas e logadas;
   - a rede nunca trava o quadro do jogo; sem rede, os eventos ficam na fila;
   - **decidir:** como o jogo sabe que a sessão está em andamento (o backend recusa lote antes disso). Opções: o jogo só começa a partida depois de um comando do Cockpit, ou o backend passa a emitir um evento de início para a sala.
2. **Aplicar os comandos do Cockpit:** `ajustar_dificuldade_dda` → `AplicarDiretiva(parametros)`; `pausar_jogo` → `Pausar()`; `retomar_jogo` → `Retomar()`; `solicitar_encerramento` e `sessao_finalizada` → `Encerrar()` e esvaziar a fila. Contexto pré-sessão: nível inicial e gatilhos ("som agudo" desliga o som, "luz piscante" tira os flashes).
3. **Tela de pareamento:** campo do PIN da sessão, URL do servidor e status da conexão (substitui o `TesteConexao`).
4. **Menu inicial** com "Sessão com terapeuta" e "Jogar livre".
5. **Jogar livre:** PIN dos pais (só o hash, em `Application.persistentDataPath`), tempo limite, timer circular provisório, bloqueio até o adulto destravar. Sem rede (RN01).
6. **Medições para o TCC** em CSV: latência de ida e volta do ack, tamanho do lote, FPS.
7. **Builds:** `.exe` (Windows) e APK (Android). No Android, liberar HTTP sem TLS (`usesCleartextTraffic`) e usar o IP do PC na rede local, não `localhost`.
8. **InTEA:** aplicar a migration 028 e abrir o PR da branch `Fase-3` para `main`.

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
6. **Unity:** no Hub, *Add → Add project from disk* e escolha a pasta clonada. Espere a Unity baixar os pacotes. Rode o Test Runner (21 testes EditMode).
7. **Teste de conexão:** crie uma sessão do Toque no Alvo no painel e copie o PIN. Na Unity, desative o objeto `Jogo`, crie um objeto vazio com o componente `TesteConexao`, cole o PIN e dê Play. Com a sessão em andamento no Cockpit, clique na aba Game e aperte **T**: o Console mostra `aceitos=2` e os eventos aparecem no Cockpit.

Atenção: a Unity só recompila os scripts quando a janela dela ganha foco. Se o projeto ficar dentro do OneDrive, a sincronização pode travar arquivos durante o build; se der "access denied", pause a sincronização.
