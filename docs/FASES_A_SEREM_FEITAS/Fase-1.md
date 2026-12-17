# Fase 1 — Segurança e correções do InTEA

**Objetivo:** deixar o InTEA seguro e correto antes de ligar um jogo de verdade e o agente.
**Situação:** 🟢 concluída (escopo de desenvolvimento). Todos os itens de Backend e Front foram implementados e validados; as rotas `/hard` de paciente e anotação foram removidas em 01/12/2026 e a migration 022 recria os triggers de bloqueio de exclusão. Sobra `DELETE /api/terapeuta/:id/hard`, permitido porque terapeuta não é prontuário. **Falta conferir** se a 022 está aplicada no Supabase (a 009 tinha removido os triggers).

## Já feito

- **WebSocket com autenticação.** O login (JWT) é conferido na conexão. O **servidor** decide o papel:
  - sem login, só entra como dispositivo;
  - o condutor entra como terapeuta;
  - outro terapeuta entra como observador, só se for ativo, da mesma clínica e com vínculo com o paciente.
- Telemetria só do dispositivo; comandos e `finalizar_sessao` só do terapeuta, e sempre já dentro da sala.
- **Fim de sessão:** finalizar ou cancelar avisa o jogo na hora (`sessao_finalizada`), e uma sessão finalizada não vira mais "interrompida" quando o jogo sai.
- **Front da sessão:**
  - o PIN só aparece depois de a sessão existir no banco;
  - o Cockpit fica na sala e os controles seguem o papel vindo do servidor;
  - a tela trata o fim e a queda da sessão;
  - a telemetria ao vivo mostra só valores reais.
- **Logout** limpa o socket, as stores e o `sessionStorage`. O botão "Simular tablet" só aparece em desenvolvimento.
- **Token expirado** é renovado sozinho, e a requisição é repetida.
- **Resultado com números reais:**
  - acerto/erro classificado do mesmo jeito em todo o sistema (`true/false` e `"sim"/"nao"`);
  - relatório falso removido;
  - intervenções contadas só quando registradas;
  - textos só com fatos medidos.
- **PIN** sem caracteres ambíguos (`O/0/I/1/L`) e sorteado sem viés.
- **Nível de dificuldade:** o painel e o jogo começam no 3, e cada ajuste do terapeuta fica gravado na auditoria.
- Índice renomeado para **"Regularidade de Interação"** (mede o ritmo de interação, não o foco).

## O que falta

### Backend
- [x] **Autenticação e limite de taxa** em `POST /api/telemetria` e `POST /api/telemetria/lote` (`Backend/api/telemetria/routes/telemetria.routes.ts:124` e `:235`). Hoje qualquer um envia telemetria por HTTP.
- [x] Tirar o UUID da sessão da resposta de `GET /api/sessao/:token/status`, que não exige login.
- [x] **RN02 sem exceção:** jogo sem manifesto ainda aceita qualquer telemetria (`Backend/api/telemetria/services/telemetria.service.ts:128`). Deve recusar com 422.
- [x] **Filtro de data quebrado** em `GET /api/sessao`: o middleware já entrega a data em ISO e o model acrescenta `T00:00:00.000Z` de novo (`Backend/api/sessao/models/sessao.model.ts:303-308`). O resultado é sempre lista vazia.
- [x] Higiene:
  - `as any` em `sessao.controller.ts:1073`;
  - rota `contexto-sugerido` duplicada (`sessao.routes.ts:209` e `:396`);
  - `Number(...)` sobre o estresse textual (`'medio'` vira NaN) e chave antiga `gatilhos_a_evitar` em `sessao-resultado.service.ts:603-608`;
  - `tipo_evento` sem limite de tamanho no código (o banco aceita 50 caracteres).
- [x] Auditoria do que não foi lido: políticas RLS das migrations 017–025 e headers/CORS de produção.

### Front
- [x] `useMemo` depois de um `return` condicional em `GraficoBarrasCategorico.tsx:76-133` (fere a regra de hooks do React e pode quebrar a tela).
- [x] Modo Livre:
  - `paciente_id` nulo vira `"modo-livre"` e libera anotação clínica (`dashboard.service.ts:218`, fere RN01);
  - o botão não tem proteção contra clique duplo.
- [x] Gráficos que misturam jogos diferentes ou transformam categoria em número (fere RN02 e a arquitetura dual).
- [x] Telas sem estado de erro ou skeleton; buscas sem cancelamento (`AbortController`).
- [x] Tokens em `localStorage`, duplicados em duas chaves (`auth.service.ts:39-41`); guards de rota que confiam no `localStorage`; CPF em query string.
- [x] Reconferir as rotas que o front chama e que podem não existir no backend (`/jogos/:id/manifesto`, alertas do dashboard, `/settings`).
- [x] `npm audit` com alertas "high" em ferramentas de desenvolvimento: rodar `npm audit fix`.
- [x] Higiene: 1 `any`, 22 `as unknown as`, texto "(RN02)"/"Contrato 4" visível na tela, `min-h-[44px]` em vez de `min-h-11`.

### Antes de produção (decisão sua, adiado de propósito)
- [ ] Remover as rotas `/hard` e aplicar a migration que recria os triggers de bloqueio de exclusão (RN05).

> 16/12/2026: rotas `/hard` de prontuário removidas da API (01/12/2026). Para conferir os triggers no Supabase (SQL Editor):
> `select tgname, tgrelid::regclass from pg_trigger where tgname like '%bloqueio%';`

## Como saber que terminou

- `npm --prefix Backend test` e `npm --prefix Frontend test` verdes. Última conferência: Backend 58 arquivos / 1082 testes, Frontend 61 arquivos / 556 testes.
- `POST /api/telemetria` sem credencial devolve 401.
- Telemetria de jogo sem manifesto devolve 422.
- Filtro de data no histórico de sessões devolve as sessões do período.

## Quem faz

- **Claude:** backend e segurança.
- **Antigravity:** front e higiene (Neon Medium para telas, Hydrogen para leitura).
