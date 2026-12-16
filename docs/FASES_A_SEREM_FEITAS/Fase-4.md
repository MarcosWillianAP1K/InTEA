# Fase 4 — Agente de IA com o Gemini real

**Objetivo:** fazer o agente (`Desktop/Agente-InTEA`) responder com o Gemini de verdade, e não só com o provedor de teste.
**Situação:** 🟡 esqueleto pronto e testado (9 testes `pytest` passando em 16/12/2026) com o provedor "falso", que nunca sugere ajuste. Plano detalhado abaixo.

## O que o agente já tem

| Peça | O que faz |
|---|---|
| `app/main.py` | API com `/health`, `/v1/dda/avaliar` (sugere ajuste) e `/v1/relatorio` (escreve a análise). Só aceita quem mandar `Authorization: Bearer <AGENTE_SERVICE_KEY>` |
| `app/regras.py` | Regras fixas e rápidas: muitos erros → facilitar; ociosidade → menos estímulos; desempenho alto → subir um passo; gatilho de som → desligar som |
| `app/llm.py` | Provedores `falso`, `gemini` e `ollama`. A resposta do LLM é sempre conferida; se vier errada ou fora dos limites, o agente não muda nada |
| `docs/` | Visão geral, contrato da API, regras e operação |

## Como o DDA decide (importante para os testes)

Em `/v1/dda/avaliar`, as **regras fixas rodam primeiro**. O LLM só é chamado quando nenhuma regra decide **e** a entrada traz `usar_llm: true`. Por isso:

- Uma janela de frustração clara (mais de 60% de erro em 5 ou mais tentativas) é resolvida pela regra, com `origem: "regra"`. Ela testa as regras, não o Gemini.
- Para testar o Gemini, os cenários precisam cair **entre** as regras: poucas tentativas (menos de 5), erro entre 30% e 60%, ociosidade entre 10 e 19 s, tempo de resposta subindo ao longo da janela.

## Plano (em ordem)

### Etapa 1 — Configuração (você)

- [ ] Preencher o `Agente-InTEA/.env` (passo a passo em [Configurar o `.env`](#configurar-o-env-do-agente)).
- [ ] Subir o agente e conferir se `/health` responde `"provedor": "gemini"`.

### Etapa 2 — Script de cenários (Claude)

- [ ] Criar `Agente-InTEA/scripts/avaliar_cenarios.py`: lê os cenários sintéticos de `scripts/cenarios/*.json`, chama o provedor configurado em cada um e grava `resultados/<provedor>-<data>.csv` com: cenário, origem (regra/LLM), latência (ms), JSON válido (sim/não), diretiva dentro dos limites (sim/não) e a justificativa.
- [ ] Cenários: 3 que as regras resolvem (frustração, ociosidade, desempenho alto) e pelo menos 5 ambíguos, que vão para o LLM. Todos sintéticos (LGPD).
- [ ] O script não entra no `pytest` (gasta cota). Os testes atuais continuam só com o provedor falso.

### Etapa 3 — DDA com o Gemini

- [ ] Rodar o script com o Gemini. Critério: 100% das diretivas dentro dos limites (as inválidas já viram `null` no `llm.py`) e JSON válido em pelo menos 95% das chamadas.
- [ ] Conferir a justificativa de cada diretiva: ela precisa citar um número da janela e não pode diagnosticar.

### Etapa 4 — Relatório com o Gemini

- [ ] Chamar `/v1/relatorio` com 3 sessões sintéticas (boa, média, ruim).
- [ ] Conferir que os números do texto batem com `metricas_agregadas` da entrada, que não há diagnóstico e que `gerado_por_ia` é `true`.

### Etapa 5 — Ajuste dos prompts

- [ ] Se o Gemini errar o formato ou exagerar nas conclusões, ajustar `PROMPT_DDA` e o prompt do relatório em `app/llm.py` e repetir as etapas 3 e 4.
- [ ] Rodar `pytest` de novo (9 testes) depois de mexer nos prompts.

### Etapa 6 — Comparação com o Ollama (opcional, bom para o TCC)

- [ ] Instalar o Ollama, baixar um modelo pequeno e rodar o mesmo script com `LLM_PROVEDOR=ollama`.
- [ ] Comparar os dois CSVs: latência média e p95, % de JSON inválido e qualidade das justificativas. A tabela vai para a Fase 6.

## Achados da checagem `/health/llm` (16/12/2026)

- Chave e modelo funcionam no nível gratuito: das 5 respostas registradas, 3 vieram `200`, com latência de 2 a 4 s.
- As outras 2 voltaram `503 UNAVAILABLE` ("high demand"), e uma chamada levou **165 s** até responder: o SDK `google-genai` parece repetir sozinho quando recebe 503. O DDA tem limite de 5 s por janela, então a Etapa 2 precisa pôr um **timeout curto** na chamada ao Gemini (e contar quantas estouram, que é dado para o TCC).

## Fora desta fase (anotado para a Fase 5)

- O backend do InTEA ainda não chama o agente e não tem `AGENTE_SERVICE_KEY` no `Backend/.env.example`. Isso entra na Fase 5.
- `app/regras.py` procura as métricas pelo nome (`acerto`, `tempo_resposta`, `tempo_ocioso`), como o InTEA fazia antes da Fase 3. Funciona para o Toque no Alvo; para outros jogos, o InTEA terá de mandar a `agregacao` do manifesto junto com a janela.

## Configurar o `.env` do agente

1. Gere a chave do Gemini em https://aistudio.google.com → *Get API key* → *Create API key*.
2. Anote o nome do modelo exatamente como aparece no AI Studio (seletor de modelo do *Playground*).
3. Gere a chave interna do agente:
   ```powershell
   python -c "import secrets; print(secrets.token_urlsafe(32))"
   ```
4. Abra `Desktop/Agente-InTEA/.env` (se não existir, copie o `.env.example`) e preencha:
   ```
   AGENTE_SERVICE_KEY=<saída do passo 3>
   LLM_PROVEDOR=gemini
   GEMINI_API_KEY=<chave do passo 1>
   GEMINI_MODELO=<nome do passo 2>
   ```
   Guarde a `AGENTE_SERVICE_KEY`: na Fase 5 o mesmo valor vai no `InTEA/Backend/.env`. O `.env` está no `.gitignore` e nunca vai para o Git.
5. Suba o agente na pasta `Desktop/Agente-InTEA`:
   ```powershell
   .\.venv\Scripts\python -m uvicorn app.main:app --env-file .env --port 8000
   ```
6. Em outro terminal, confira:
   ```powershell
   curl.exe -s http://localhost:8000/health
   ```
   Esperado: `{"status":"ok","provedor":"gemini"}`. Se a chave ou o modelo estiverem errados, o erro só aparece na primeira chamada a `/v1/dda/avaliar` ou `/v1/relatorio`, porque o provedor é criado nesse momento.

## Cuidado com dados (LGPD)

O plano gratuito do Gemini pode usar o que é enviado para melhorar o produto. **Só dados sintéticos** nesta fase. Com paciente real: plano pago ou Ollama local.

## Como saber que terminou

- Com `LLM_PROVEDOR=gemini`, o agente sobe e `/health` mostra `gemini`.
- O CSV do Gemini mostra 100% das diretivas dentro dos limites e JSON válido em pelo menos 95% das chamadas.
- Uma janela de frustração recebe uma diretiva de facilitar (pela regra); uma janela normal recebe `null`.
- O relatório traz frases coerentes com os números enviados, sem diagnóstico.

## Quem faz

- **Você:** a chave e o `.env` (Etapa 1).
- **Claude:** script de cenários, testes, prompts e comparação (Etapas 2 a 6).

## Depende de

Nada. Pode começar a qualquer momento.
