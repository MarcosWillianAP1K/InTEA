# Fase 3 — Jogo Unity "Toque no Alvo"

**Objetivo:** construir a prova de conceito real do TCC: um jogo 2D simples na Unity que manda telemetria ao InTEA e obedece aos ajustes de dificuldade.
**Situação:** 🔴 não começou. O jogo já existe no catálogo do InTEA, com o manifesto pronto.

## O jogo

Alvos (círculos coloridos) aparecem na tela e a criança toca neles. É simples, original e gera exatamente as métricas do TCC.

**Métricas (manifesto já cadastrado em `Database/seeds/01_seed_jogos.sql`):**

| Métrica | Tipo | Valores |
|---|---|---|
| `tempo_resposta` | numérica | segundos |
| `acerto` | categórica | `sim` / `nao` |
| `toques_fora_alvo` | numérica | contagem por janela |
| `tempo_ocioso` | numérica | segundos |

**Tabela de níveis** (a mesma do simulador, em `ScriptJogoTeste-InTEA/src/cenarios.ts`):

| Nível | Intervalo entre alvos | Tamanho do alvo | Alvos ao mesmo tempo |
|---|---|---|---|
| 1 (mais fácil) | 3.5 s | 1.5 | 1 |
| 2 | 2.8 s | 1.25 | 1 |
| 3 (início) | 2.0 s | 1.0 | 2 |
| 4 | 1.4 s | 0.85 | 3 |
| 5 (mais difícil) | 0.9 s | 0.7 | 4 |

**Gatilhos do pré-sessão:** "som agudo" desliga o som; "luz piscante" tira os efeitos de flash.

## O que falta

- [ ] **Decidir a plataforma.** Recomendado: **WebGL** (roda no navegador do tablet, sem instalar nada, e atualiza sozinho). Alternativa: APK baixado pelo painel. Ver "Distribuição" abaixo.
- [ ] **Escolher o cliente Socket.IO para C#.** O candidato é `SocketIOUnity`; antes de instalar, verificar a licença, a compatibilidade com Socket.IO v4 e se funciona em WebGL (WebGL tem restrições de rede).
- [ ] Criar o projeto (Unity 6 LTS, 2D) numa pasta própria, com sugestão de nome `JogoToqueAlvo-InTEA`.
- [ ] Loop do jogo sem rede: alvos aparecem, o toque é detectado, o tempo de reação é medido.
- [ ] Tela de pareamento: campo do PIN e status da conexão.
- [ ] Pareamento + telemetria (no protocolo da Fase 2) + fila local, para não perder eventos se a rede cair.
- [ ] Receber os comandos e aplicar os níveis com transição suave (~1 s, sem salto brusco).
- [ ] Medições no próprio jogo, gravadas em CSV para o TCC: latência de ida e volta, tamanho do lote, FPS.

Estrutura sugerida de scripts:

```
Assets/Scripts/
  Rede/InteaApiClient.cs        // POST /parear
  Rede/InteaSocket.cs           // WebSocket: telemetria e comandos
  Telemetria/TelemetriaBuffer.cs // fila e envio em lote
  Jogo/AlvoSpawner.cs           // cria os alvos conforme o nível
  Jogo/Alvo.cs                  // toque e tempo de reação
  Jogo/ParametrosDDA.cs         // tabela de níveis e transição suave
  UI/TelaPareamento.cs          // PIN e status
```

Regra técnica: a rede nunca trava o quadro do jogo. Sem rede, o jogo continua e guarda os eventos na fila.

## Distribuição (como o tablet recebe o jogo)

| Opção | Como | Quando usar |
|---|---|---|
| **A. WebGL** | Publicar a pasta WebGL na Vercel; o tablet abre o link | **TCC** (recomendado) |
| B. APK pelo painel | APK num bucket privado do Supabase Storage (até 50 MB por arquivo no plano gratuito) + botão "Baixar jogo" com link temporário | Tablet sem internet ou exigência de app instalado |
| C. Google Play (teste fechado) | Publicação de teste só para convidados | Clínicas usando de verdade |

Detalhes no relatório completo (`~/.agents/handoff/InTEA/20261129-relatorio-completo-ecossistema.md`, seção 6.3).

## Como saber que terminou

Num tablet, abrir o jogo, digitar o PIN e ver no Cockpit:
- a telemetria ao vivo;
- o ajuste de nível mudando a velocidade no jogo;
- a pausa parando o jogo;
- o fim de sessão encerrando o jogo.

## Quem faz

- **Você:** Unity Editor, cena e build.
- **Antigravity (Neon High):** scripts C#.
- **Claude:** escolha da biblioteca, revisão e integração.

## Depende de

Fase 2 (protocolo). Enquanto a Fase 2 não sai, o jogo pode usar o protocolo atual, igual ao simulador.
