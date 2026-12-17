# Fase 3 — Jogo Unity "Toque no Alvo"

**Objetivo:** construir a prova de conceito real do TCC: um jogo 2D simples na Unity que manda telemetria ao InTEA e obedece aos ajustes de dificuldade.
**Andamento detalhado e próximos passos:** [Fase-3-progresso.md](Fase-3-progresso.md)
**Situação:** 🟡 em andamento. Jogo completo no código (telas, pareamento na tela, fila de telemetria, comandos do Cockpit, área dos pais com timer, feedback de acerto e erro) e APK/`.exe` gerados; pré-sessão filtrada pelo manifesto do jogo. Migrations 028/029 aplicadas no Supabase e branch `Fase-3` já na `main` (conferido em 16/12/2026). Falta testar no celular e as medições do TCC.

## Decisões tomadas

| Tema | Decisão | Por quê |
|---|---|---|
| Motor | **Unity 6 LTS** (template Universal 2D) | Tem cliente Socket.IO pronto e C# maduro em Android/Windows. O Godot não tem Socket.IO oficial. |
| Plataformas | **Android (tablet) e Windows (desktop)** | Build nativo grava dados no aparelho sem sistema de contas. iOS fica como trabalho futuro: exige Mac, Xcode e conta Apple Developer. |
| WebGL | **Descartado** | No iPad, o Safari pode apagar os dados salvos; WebGL também não roda o cliente Socket.IO em C#. |
| Cliente Socket.IO | **SocketIOUnity** (MIT), baseado em `socket.io-client-csharp` (MIT) | Manter o arquivo de licença junto do pacote. Último commit do SocketIOUnity em maio/2025: validar a conexão com o backend antes de construir o resto. |
| Telemetria | **Própria**, pelo socket do InTEA | O Unity Analytics é analítica de produto: manda dados para servidores da Unity, sem tempo real, e dado clínico não pode ir para terceiro (LGPD). |
| Repositório | **Separado** do InTEA, nome sugerido `JogoToqueAlvo-InTEA` | Projeto Unity é pesado; precisa de `.gitignore` para `Library/`, `Temp/`, `Logs/` e builds. |
| Licenças | Nenhuma paga | Unity Personal é gratuita abaixo do teto de receita; APK e `.exe` saem de graça (o Windows mostra o aviso SmartScreen por o app não ser assinado). |

## O jogo

Alvos (círculos coloridos) aparecem na tela e a criança toca neles. No Windows o toque vira clique; o Input System trata os dois do mesmo jeito.

**Métricas (manifesto já cadastrado em `Database/seeds/01_seed_jogos.sql`):**

| Métrica | Tipo | Valores | Agregação | O que a sessão mostra |
|---|---|---|---|---|
| `tempo_resposta` | numérica | segundos | `media` | tempo médio por alvo |
| `acerto` | categórica | `sim` / `nao` | `contagem_por_valor`, `valor_alvo: "sim"` | quantos acertos e erros, e a % de acerto |
| `toques_fora_alvo` | numérica | contagem por janela | `soma` | total de toques fora na sessão |
| `tempo_ocioso` | numérica | segundos | `soma` | total de segundos parado |

Cada evento é uma ocorrência nova (`id_evento` próprio e `data_hora`); por isso acertos se somam. Um reenvio do mesmo evento usa o mesmo `id_evento` e o backend descarta a cópia. Quem diz como somar cada métrica é o campo `agregacao` do manifesto (migration `028_agregacao_metricas_manifesto.sql`), não o nome da métrica.

**Tabela de níveis** (a mesma do simulador, em `ScriptJogoTeste-InTEA/src/cenarios.ts`):

| Nível | Intervalo entre alvos | Tamanho do alvo | Alvos ao mesmo tempo |
|---|---|---|---|
| 1 (mais fácil) | 3.5 s | 1.5 | 1 |
| 2 | 2.8 s | 1.25 | 1 |
| 3 (início) | 2.0 s | 1.0 | 2 |
| 4 | 1.4 s | 0.85 | 3 |
| 5 (mais difícil) | 0.9 s | 0.7 | 4 |

**Gatilhos do pré-sessão:** "som agudo" desliga o som; "luz piscante" tira os efeitos de flash.

## Os dois modos do jogo

O menu inicial tem dois caminhos.

**1. Sessão com terapeuta**
- Só começa depois do pareamento por PIN (`POST /api/sessao/parear` → `device_token` → conexão no socket).
- Pausa e fim vêm do Cockpit. Quem encerra é o terapeuta; não há limite de tempo no jogo.
- O modo livre criado pelo terapeuta no painel (`modo_livre`, `paciente_id = NULL`) continua existindo e usa este mesmo caminho.

**2. Jogar livre (pais, sem a plataforma)**
- Não usa rede nenhuma: não grava telemetria nem aciona DDA (RN01).
- **PIN dos pais:** no primeiro uso, um adulto cria um PIN de 4 dígitos. Grava-se só o hash do PIN, nunca o número.
- O PIN libera a configuração do tempo limite e o desbloqueio.
- **Timer:** círculo que esvazia até acabar o tempo. É provisório, só para demonstração: um timer visível pode causar ansiedade na criança e deve ser revisto com a clínica.
- **Fim do tempo:** o jogo fica bloqueado até um adulto destravar com o PIN.

Dados salvos no aparelho (hash do PIN, configuração, CSV de medições) ficam em `Application.persistentDataPath`, que funciona igual em Android e Windows.

## O que falta (em ordem)

> 16/12/2026: tudo abaixo já existe no código e nos builds (ver [Fase-3-progresso.md](Fase-3-progresso.md)), **menos as medições em CSV**: nenhum script C# do jogo grava CSV nem mede FPS. Além disso, falta o teste num celular Android (ver [Como saber que terminou](#como-saber-que-terminou)).

- [ ] **Você:** ativar a licença Unity Personal no Hub e criar o projeto (Unity 6 LTS, Universal 2D) no repositório separado, com `.gitignore` de Unity.
- [ ] Teste de fumaça da rede: instalar o SocketIOUnity, conectar no backend local e trocar um evento.
- [ ] Loop do jogo sem rede: alvos aparecem, o toque é detectado, o tempo de reação é medido, tabela de 5 níveis.
- [ ] Menu inicial com os dois modos.
- [ ] Jogar livre: criação do PIN dos pais, configuração do tempo, timer circular, bloqueio e desbloqueio.
- [ ] Tela de pareamento: campo do PIN da sessão e status da conexão.
- [ ] Pareamento + telemetria (no protocolo da Fase 2) + fila local, para não perder eventos se a rede cair.
- [ ] Receber os comandos e aplicar os níveis com transição suave (~1 s, sem salto brusco); pausa; fim de sessão; gatilhos do pré-sessão.
- [ ] Medições no próprio jogo, gravadas em CSV para o TCC: latência de ida e volta, tamanho do lote, FPS.
- [ ] Builds: APK (Android) e `.exe` (Windows).

Estrutura sugerida de scripts:

```
Assets/Scripts/
  Rede/InteaApiClient.cs         // POST /parear
  Rede/InteaSocket.cs            // Socket.IO: telemetria e comandos
  Telemetria/TelemetriaBuffer.cs // fila e envio em lote
  Jogo/AlvoSpawner.cs            // cria os alvos conforme o nível
  Jogo/Alvo.cs                   // toque e tempo de reação
  Jogo/ParametrosDDA.cs          // tabela de níveis e transição suave
  ModoLivre/PinPais.cs           // criação e checagem do PIN (hash)
  ModoLivre/LimiteTempo.cs       // timer circular e bloqueio
  UI/MenuInicial.cs              // escolha do modo
  UI/TelaPareamento.cs           // PIN da sessão e status
```

Regra técnica: a rede nunca trava o quadro do jogo. Sem rede, o jogo continua e guarda os eventos na fila.

## Distribuição

| Plataforma | Como | Custo |
|---|---|---|
| Android | APK num bucket privado do Supabase Storage (até 50 MB por arquivo no plano gratuito) + botão "Baixar jogo" no painel com link temporário | Nenhum. Google Play (taxa única) só se as clínicas forem usar de verdade. |
| Windows | `.exe` (pasta zipada) pelo mesmo caminho | Nenhum. Sem assinatura, o Windows mostra o aviso SmartScreen. |
| iOS | Trabalho futuro | Exige Mac, Xcode e conta Apple Developer (anual). |

## Como saber que terminou

Num tablet Android (e no Windows), abrir o jogo, digitar o PIN e ver no Cockpit:
- a telemetria ao vivo;
- o ajuste de nível mudando a velocidade no jogo;
- a pausa parando o jogo;
- o fim de sessão encerrando o jogo.

No modo Jogar livre: criar o PIN dos pais, definir o tempo, ver o timer esvaziar, o jogo bloquear e o PIN destravar.

## Quem faz

- **Você:** Unity Editor, cena e builds.
- **Antigravity (Neon High):** scripts C#.
- **Claude:** tarefas, revisão e integração com o backend.

## Depende de

Fase 2 (protocolo). Enquanto a Fase 2 não sai, o jogo pode usar o protocolo atual, igual ao simulador.
