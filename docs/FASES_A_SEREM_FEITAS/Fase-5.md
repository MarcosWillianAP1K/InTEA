# Fase 5 — Ligar o InTEA ao agente

**Objetivo:** fechar as três camadas do TCC. Durante a sessão, o InTEA consulta o agente e repassa o ajuste ao jogo; no fim, o agente escreve o relatório.
**Situação:** 🔴 não começou. Hoje o agente roda sozinho e o InTEA não o chama.

## Como vai funcionar

```
durante a sessão (a cada janela, hoje 30 s, lida em GET /v1/config do agente):
  InTEA junta a telemetria da janela ─► agente /v1/dda/avaliar ─► diretiva (ou nada)
  InTEA confere os limites ─► manda ao jogo (emitido_por: "agente") ─► grava na auditoria

no fim da sessão:
  InTEA agrega os números ─► agente /v1/relatorio ─► texto da análise ─► grava o relatório
```

Regras que não mudam:
- jogo e agente **nunca** se falam direto;
- o InTEA confere toda diretiva antes de chegar ao jogo;
- o terapeuta pode **travar** o ajuste automático;
- se o agente cair ou demorar, a sessão segue no nível atual e o relatório sai pela análise que já existe hoje.

## Já feito

- **Os ajustes de dificuldade do terapeuta são gravados** na auditoria da sessão (`intervencao_dda`, origem `terapeuta_web`), e o relatório conta a partir dela.
- **O relatório já sai de dados reais** (`SessaoIaAnaliseService`), mas sem o agente: frases fixas com os números medidos.

## O que falta

- [ ] **Cliente do agente no backend**, `Backend/core/agente/agente.client.ts`:
  - `fetch` com limite de tempo (7 s no ajuste e 190 s no relatório: o agente corta o LLM em 6 s e 180 s, e o resto é margem de rede);
  - chave lida do `.env` (`AGENTE_URL`, `AGENTE_SERVICE_KEY`);
  - nenhuma biblioteca nova.
- [ ] **Agendador por sessão ativa:**
  - a cada janela, monta a entrada **sem dados pessoais** (nada de nome, CPF ou UUID real do paciente);
  - manda junto o `manifesto_json` do jogo da sessão (o agente exige `manifesto` e `parametros_atuais` com todos os ids de `parametros_ajustaveis`; ver `Agente-InTEA/docs/02-contrato-api.md`);
  - chama o agente e confere a diretiva contra os limites do manifesto;
  - envia ao jogo;
  - respeita "DDA travado";
  - para ao pausar ou finalizar.
  - tamanho e passo da janela vêm do agente, em `GET /v1/config` (`janela_tamanho_s`, `janela_passo_s`, `corta_no_ajuste`): leia ao iniciar a sessão e não fixe valores aqui. Com `corta_no_ajuste`, a janela seguinte a um ajuste começa no momento do ajuste (`Agente-InTEA/docs/02-contrato-api.md`).
- [ ] **Auditoria das diretivas do agente:** origem `sistema_dda`, parâmetros antes e depois e a justificativa.
- [ ] **Relatório pelo agente, depois de finalizar.** O "finalizar" responde na hora e um evento interno gera o relatório em seguida. Se o agente falhar, grava a análise atual marcada como "sem IA". A tabela de relatório é imutável: grava uma vez só.
  - [ ] gravar e mostrar `sugestao_ia` separada de `analises_ia`: é sugestão do modelo, não fato observado.
- [ ] **Painel:**
  - selo "Ajuste automático ativo/travado";
  - botão para travar;
  - linha do tempo das diretivas com a justificativa.

## Como saber que terminou

- O simulador no cenário `frustracao` recebe sozinho uma diretiva de facilitar, com `emitido_por: "agente"`, sem o terapeuta tocar em nada.
- Com o DDA travado, nenhuma diretiva chega.
- Desligando o agente no meio, a sessão continua e o relatório sai marcado como "sem IA".
- O resultado mostra as intervenções do terapeuta e do agente.

## Quem faz

- **Claude:** backend, segurança e contrato.
- **Antigravity (Neon Medium):** telas do painel.

## Depende de

Fase 4 (agente com o Gemini). Funciona com o simulador; não precisa do jogo Unity.
