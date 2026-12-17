# Fase 4 — Agente de IA com o Gemini real

**Objetivo:** fazer o agente (`Desktop/Agente-InTEA`) responder com o Gemini de verdade, e não só com o provedor de teste.
**Situação (16/12/2026):** 🟡 quase pronta. O agente já responde com o Gemini: DDA com `gemini-3.5-flash-lite` e relatório com `gemini-4-hydrogen`, 23 de 26 cenários dentro do esperado (as 3 falhas foram do Google, não do conteúdo). 18 testes `pytest` passando.

**Falta:**
- `/health/llm` passar nos dois usos. Hoje o DDA responde, mas a checagem do relatório (`gemini-4-hydrogen`) voltou `504 DEADLINE_EXCEEDED` duas vezes seguidas, com 30 s de prazo. Repetir em outro horário; se continuar, trocar o modelo do relatório ou aumentar `LIMITE_CHECAGEM`.
- Uma rodada com `--repeticoes 5` em outro horário, para medir a taxa de timeout e de JSON inválido.
- Decidir se o limite de 4 s do DDA fica (o Gemini gratuito às vezes passa disso).

## O que o agente já tem

| Peça | O que faz |
|---|---|
| `app/main.py` | API com `/health`, `/health/llm` (checa os modelos), `/v1/dda/avaliar` (sugere ajuste) e `/v1/relatorio` (escreve a análise). Só aceita quem mandar `Authorization: Bearer <AGENTE_SERVICE_KEY>` |
| `app/regras.py` | Regras fixas e rápidas: muitos erros → facilitar; ociosidade → menos estímulos; desempenho alto → subir um passo; gatilho de som → desligar som |
| `app/llm.py` | Provedores `falso`, `gemini` e `ollama`, um por uso (`LLM_DDA` e `LLM_RELATORIO`). A resposta do LLM é sempre conferida; se vier errada ou fora dos limites, o agente não muda nada |
| `docs/` | Visão geral, contrato da API, regras e operação |

## Como o DDA decide (importante para os testes)

Em `/v1/dda/avaliar`, as **regras fixas rodam primeiro**. O LLM só é chamado quando nenhuma regra decide **e** a entrada traz `usar_llm: true`. Por isso:

- Uma janela de frustração clara (mais de 60% de erro em 5 ou mais tentativas) é resolvida pela regra, com `origem: "regra"`. Ela testa as regras, não o Gemini.
- Para testar o Gemini, os cenários precisam cair **entre** as regras: poucas tentativas (menos de 5), erro entre 30% e 60%, ociosidade entre 10 e 19 s, tempo de resposta subindo ao longo da janela.

## Plano (em ordem)

### Etapa 1 — Configuração (você)

- [ ] Preencher o `Agente-InTEA/.env` (passo a passo em [Configurar o `.env`](#configurar-o-env-do-agente)).
- [ ] Subir o agente e conferir se `/health/llm` responde nos dois usos (`dda` e `relatorio`).

> 16/12/2026: `.env` completo (`AGENTE_SERVICE_KEY`, modelos e chave do Gemini). A API sobe, `/health` mostra os dois modelos, chave errada recebe `401`. `/health/llm` ainda falha no relatório por `504` do Google.

### Etapa 2 — Script de cenários (Claude)

- [ ] Criar `Agente-InTEA/scripts/avaliar_cenarios.py`: lê os cenários sintéticos de `scripts/cenarios/*.json`, chama o provedor configurado em cada um e grava `resultados/<provedor>-<data>.csv` com: cenário, origem (regra/LLM), latência (ms), JSON válido (sim/não), diretiva dentro dos limites (sim/não) e a justificativa.
- [ ] Cenários: 3 que as regras resolvem (frustração, ociosidade, desempenho alto) e pelo menos 5 ambíguos, que vão para o LLM. Todos sintéticos (LGPD).
- [ ] O script não entra no `pytest` (gasta cota). Os testes atuais continuam só com o provedor falso.

> 16/12/2026: entregue (`scripts/avaliar_cenarios.py` e `scripts/cenarios.json`, 10 cenários de DDA e 3 de relatório). Detalhes em [Etapa 2 entregue](#etapa-2-entregue-16122026).

### Etapa 3 — DDA com o Gemini

- [ ] Rodar o script com o Gemini. Critério: 100% das diretivas dentro dos limites (as inválidas já viram `null` no `llm.py`) e JSON válido em pelo menos 95% das chamadas.
- [ ] Conferir a justificativa de cada diretiva: ela precisa citar um número da janela e não pode diagnosticar.

> 16/12/2026: rodado. Nenhuma diretiva fora dos limites e nenhum JSON inválido; as falhas foram timeout ou `503` do Google.

### Etapa 4 — Relatório com o Gemini

- [ ] Chamar `/v1/relatorio` com 3 sessões sintéticas (boa, média, ruim).
- [ ] Conferir que os números do texto batem com `metricas_agregadas` da entrada, que não há diagnóstico e que `gerado_por_ia` é `true`.

> 16/12/2026: rodado pelo script. Com o `gemini-4-hydrogen` os textos batem com os números e não diagnosticam; a latência foi de 5 a 54 s.

### Etapa 5 — Ajuste dos prompts

- [ ] Se o Gemini errar o formato ou exagerar nas conclusões, ajustar `PROMPT_DDA` e o prompt do relatório em `app/llm.py` e repetir as etapas 3 e 4.
- [ ] Rodar `pytest` de novo (18 testes) depois de mexer nos prompts.

> 16/12/2026: prompts revisados (direção do ajuste, gatilhos, texto para terapeuta) e trava `viola_gatilho` no código. Agora são 18 testes. Detalhes em [Etapa 5](#etapa-5-prompts-revisados-16122026).

### Etapa 6 — Comparação com o Ollama (opcional, bom para o TCC)

- [ ] Instalar o Ollama, baixar um modelo pequeno e rodar o mesmo script com `LLM_DDA=ollama:<modelo>` e/ou `LLM_RELATORIO=ollama:<modelo>`.
- [ ] Comparar os dois CSVs: latência média e p95, % de JSON inválido e qualidade das justificativas. A tabela vai para a Fase 6.

> 16/12/2026: Ollama pronto no código, mas não instalado (a máquina não tem GPU). Comparação adiada.

## Achados da checagem `/health/llm` (16/12/2026)

- Chave e modelo funcionam no nível gratuito: das 5 respostas registradas, 3 vieram `200`, com latência de 2 a 4 s.
- As outras 2 voltaram `503 UNAVAILABLE` ("high demand"), e uma chamada levou **165 s** até responder: o SDK `google-genai` parece repetir sozinho quando recebe 503. O DDA tem limite de 5 s por janela, então a Etapa 2 precisa pôr um **timeout curto** na chamada ao Gemini (e contar quantas estouram, que é dado para o TCC).

## Etapa 2 entregue (16/12/2026)

- `scripts/avaliar_cenarios.py` e `scripts/cenarios.json` no `Agente-InTEA` (uso em `docs/04-operacao.md` de lá). 13 cenários: 4 de regra, 5 ambíguos, 1 controle e 3 relatórios.
- Espera total por uso, cortada no próprio agente: DDA 4 s / 1 tentativa, relatório 90 s / 3, checagem 30 s / 1. O Gemini recusa prazo de servidor menor que 10 s (`400 INVALID_ARGUMENT`), por isso o corte de 4 s é feito por thread.
- Bug corrigido: um `503` ou timeout do Gemini não era capturado pelo `avaliar_dda` e a rota responderia `500`. Agora vira "sem ajuste" com o motivo (`erro_provedor`).
- 15 testes `pytest` passando.

**Rodada real com `gemini-3.8-flash` no nível gratuito** (`resultados/gemini-20261216-182510.csv`): as 4 regras certas; as **9 chamadas ao LLM falharam** (4× `429` cota por minuto, 2× `503` sobrecarga, 2× timeout de 4 s, 1× `504` no relatório). Latência média 7,4 s, p95 42 s. A qualidade das respostas (Etapas 3 e 4) ainda não foi avaliada.

Observações:
- A chamada que o agente para de esperar continua no Google até o prazo de 10 s e **gasta cota mesmo assim**. Com o nível gratuito, isso ajuda a esgotar o limite por minuto.
- Não deu para medir se o *thinking* do modelo explica a demora do relatório (as chamadas de teste voltaram `429`/`503`).
- Decisão tomada: trocar para um modelo mais leve (resultado abaixo).

**Rodada com `gemini-3.5-flash-lite` no nível gratuito** (`resultados/gemini-20261216-192443.csv`, 1 repetição): **13 de 13 dentro do esperado**, nenhuma falha de provedor, latência média 2,1 s e p95 3,5 s (todas abaixo dos 4 s do DDA). JSON válido em 9 de 9; nenhuma diretiva fora dos limites; nenhum número inventado nos relatórios.

Problemas de conteúdo, para a Etapa 5 (prompts):
- **Ociosidade moderada:** o LLM *acelerou* o jogo (`intervalo_spawn_s` 2,0 → 1,7) "para reengajar". Contradiz a regra do próprio agente (ociosidade → menos estímulos). O `PROMPT_DDA` precisa dizer a direção: frustração, erro e ociosidade só facilitam ou reduzem estímulos; dificultar só com desempenho alto.
- **Poucas tentativas:** ajustou com só 4 tentativas, apesar de "na dúvida, não mude". Discutível (75% de erro e resposta lenta); decidir se o prompt deve exigir um mínimo de tentativas.
- **Justificativas** falam em "possível frustração", "fadiga", "dificuldade motora". Não chegam a ser diagnóstico, mas são interpretação clínica; o prompt pode pedir que a justificativa descreva só o dado observado.
- **Relatórios:** números corretos, mas o texto repete os campos da entrada ("valor dominante para acerto foi nao", "intervalo de spawn", "conclusao" sem acento), sem unidade ("média de 1,1"), em segundos em vez de minutos, e não descreve o efeito dos ajustes. O `PROMPT_RELATORIO` precisa pedir linguagem para o terapeuta, unidades, minutos e a relação entre ajuste e resultado.
- Ainda falta rodar com `--repeticoes 5` para medir a taxa de JSON inválido com mais de uma amostra por cenário.

## Etapa 5: prompts revisados (16/12/2026)

O que mudou no `Agente-InTEA` (detalhes em `docs/03-dda-regras-e-llm.md` de lá):
- `PROMPT_DDA`: direção obrigatória do ajuste, critério numérico para dificultar (erro < 10% e resposta < 1,0 s, igual à regra), mínimo de 5 tentativas, passo máximo e justificativa só com dados observados.
- `PROMPT_RELATORIO`: glossário dos campos, unidades, duração em minutos e ajustes relacionados à tendência sem afirmar causa.
- **Trava no código** (`regras.viola_gatilho`): diretiva do LLM que contraria `som_alto` ou `luz_piscante` é descartada (status `viola_gatilho`).
- O script reprova automaticamente quando o LLM dificulta um cenário `llm_facilitar` ou interpreta o estado da criança; ganhou `--cenario` para filtrar.
- 17 testes `pytest` passando.

Resultado (`resultados/gemini-20261216-195833.csv` e `-200223.csv`, 2 repetições cada, `gemini-3.5-flash-lite`):
- **Ociosidade corrigida:** agora facilita (`intervalo_spawn_s` 2,0 → 2,5) em todas as respostas válidas.
- Poucas tentativas: não ajusta e cita o mínimo de 5. Controle: não ajusta.
- Justificativas só com dados ("5 erros em 10 tentativas e tempo de resposta subindo de 1,0 para 2,9 s"); nenhuma palavra de interpretação.
- Relatórios legíveis: minutos, "1,9 s", "a maioria dos toques acertou o alvo", sem nomes de campos e sem número inventado. Ainda escapou uma vez "tendência estavel" (sem acento).
- **Gatilho de luz:** com o prompt da primeira revisão, o LLM diminuiu o alvo nas 2 repetições (motivo da trava). Com o critério numérico, as 5 chamadas seguintes deram **timeout de 4 s** (e 1 `503`), então o efeito do prompt nesse cenário não foi confirmado. A trava garante a segurança de qualquer forma.
- **Disponibilidade:** na última rodada, 6 de 12 chamadas de DDA falharam (5 timeouts de 4 s, 1 `503`). A latência média subiu de 1,7 s para 3,2 s, possivelmente pelo prompt mais longo ou pelo horário. Com o nível gratuito, o LLM no DDA fica como "bônus": quando falha, o jogo segue como está.

## Etapa 6: Ollama e um modelo por uso (16/12/2026)

- **Decisão:** DDA com modelo pequeno e rápido; relatório com modelo maior. A configuração passou a ser só `LLM_DDA` e `LLM_RELATORIO` (`falso`, `gemini:<modelo>` ou `ollama:<modelo>`; vazia = `falso`). `LLM_PROVEDOR`, `GEMINI_MODELO` e `OLLAMA_MODELO` saíram. `/health` mostra os dois usos e `/health/llm` checa os dois. 18 testes.
- **Combinação escolhida por enquanto:** os dois usos no Gemini: `gemini-3.5-flash-lite` no DDA e um modelo maior no relatório. O Ollama fica pronto no código, mas não será instalado agora (hardware sem GPU). Outras combinações serão testadas mais à frente.
- **Máquina de teste:** i5-1235U, 16 GB de RAM, sem GPU dedicada (Intel Iris Xe). O Ollama roda na CPU: o DDA local provavelmente não cabe nos 4 s (a medir); o relatório (90 s) deve caber com um modelo de ~4B. Relatório local tem a vantagem de não mandar dados para fora (LGPD).
- Modelos sugeridos (biblioteca oficial do Ollama): `gemma3:1b` (~0,8 GB) para tentar o DDA local e `gemma3:4b` (~3,4 GB) para o relatório. Modelos de 12B (~8 GB) devem ficar lentos demais na CPU.
- **Rodada com a combinação** (`resultados/gemini-20261216-204720.csv`, 2 repetições; DDA `gemini-3.5-flash-lite`, relatório `gemini-4-hydrogen`): 23 de 26 dentro do esperado; as 3 falhas foram do provedor (2 timeouts de 4 s no DDA, 1 `503` no relatório).
  - DDA: latência de ~0,9 a 1,5 s nas respostas válidas (uma de 3,9 s). **Gatilho de luz resolvido pelo prompt:** nas 2 repetições não ajustou (antes diminuía o alvo). Ociosidade e erro moderado facilitam; controle não mexe.
  - Relatório: texto natural ("A sessão durou 10 minutos", "a maioria dos toques errou o alvo", "ambos aumentaram ao longo da sessão"), acentuação certa, sem número inventado, e cita o motivo do ajuste ("diante de uma taxa de erro de 70%") sem afirmar causa. Melhor que o flash-lite, que deixava "8,0 minutos" e "tendência estavel".
  - Latência do relatório: 5 a 54 s (média ~22 s). Cabe nos 90 s, mas a chamada de 54 s mostra que o limite não é folgado.
- Quando houver hardware: instalar o Ollama, baixar os modelos e rodar os cenários (`LLM_DDA=ollama:gemma3:1b`, `LLM_RELATORIO=ollama:gemma3:4b`).

Pendências da fase:
- Rodar `--repeticoes 5` em outro horário para ter taxa de JSON inválido e de timeout com amostra decente.
- Decidir se o limite de 4 s do DDA continua (o InTEA dá 5 s) ou se o LLM passa a ser chamado com menos frequência.
- Etapa 6 (Ollama) opcional.

## Fora desta fase (anotado para a Fase 5)

- O backend do InTEA ainda não chama o agente e não tem `AGENTE_SERVICE_KEY` no `Backend/.env.example`. Isso entra na Fase 5.
- `app/regras.py` procura as métricas pelo nome (`acerto`, `tempo_resposta`, `tempo_ocioso`), como o InTEA fazia antes da Fase 3. Funciona para o Toque no Alvo; para outros jogos, o InTEA terá de mandar a `agregacao` do manifesto junto com a janela.

## Configurar o `.env` do agente

1. Gere a chave do Gemini em https://aistudio.google.com → *Get API key* → *Create API key*.
2. Anote o ID de cada modelo exatamente como aparece no AI Studio: um rápido para o DDA e um maior para o relatório (podem ser o mesmo).
3. Gere a chave interna do agente:
   ```powershell
   python -c "import secrets; print(secrets.token_urlsafe(32))"
   ```
4. Abra `Desktop/Agente-InTEA/.env` (se não existir, copie o `.env.example`) e preencha:
   ```
   AGENTE_SERVICE_KEY=<saída do passo 3>
   LLM_DDA=gemini:<modelo rápido do passo 2>
   LLM_RELATORIO=gemini:<modelo do relatório do passo 2>
   GEMINI_API_KEY=<chave do passo 1>
   ```
   Para subir sem chave (testes), use `LLM_DDA=falso` e `LLM_RELATORIO=falso`.
   Guarde a `AGENTE_SERVICE_KEY`: na Fase 5 o mesmo valor vai no `InTEA/Backend/.env`. O `.env` está no `.gitignore` e nunca vai para o Git.
5. Suba o agente na pasta `Desktop/Agente-InTEA`:
   ```powershell
   .\.venv\Scripts\python -m uvicorn app.main:app --env-file .env --port 8000
   ```
6. Em outro terminal, confira:
   ```powershell
   curl.exe -s http://localhost:8000/health
   ```
   Esperado: `{"status":"ok","llm":{"dda":"gemini:<modelo>","relatorio":"gemini:<modelo>"}}`. Para conferir se a chave e os modelos respondem de verdade, use `/health/llm` com a `AGENTE_SERVICE_KEY` (gasta uma chamada de cada modelo).

## Cuidado com dados (LGPD)

O plano gratuito do Gemini pode usar o que é enviado para melhorar o produto. **Só dados sintéticos** nesta fase. Com paciente real: plano pago ou Ollama local.

## Como saber que terminou

- Com `LLM_DDA` e `LLM_RELATORIO` no Gemini, o agente sobe e `/health/llm` responde nos dois usos.
- O CSV do Gemini mostra 100% das diretivas dentro dos limites e JSON válido em pelo menos 95% das chamadas.
- Uma janela de frustração recebe uma diretiva de facilitar (pela regra); uma janela normal recebe `null`.
- O relatório traz frases coerentes com os números enviados, sem diagnóstico.

## Quem faz

- **Você:** a chave e o `.env` (Etapa 1).
- **Claude:** script de cenários, testes, prompts e comparação (Etapas 2 a 6).

## Depende de

Nada. Pode começar a qualquer momento.
