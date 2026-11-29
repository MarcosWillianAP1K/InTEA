# Fase 6 — Medições e validação para o TCC

**Objetivo:** produzir os resultados do objetivo específico 4 do TCC: desempenho técnico da arquitetura e utilidade para os terapeutas.
**Situação:** 🔴 não começou. O simulador já grava a latência de cada confirmação em CSV (nos testes de 28–29/11, a média foi de ~1,5 ms em rede local), o que serve de ponto de partida.

## O que medir

| Métrica | Como medir | De onde vem |
|---|---|---|
| Latência jogo → InTEA | Horário de envio do evento × horário da confirmação | CSV do jogo (Fase 3) ou do simulador |
| Latência do ajuste (InTEA → agente → jogo) | Tempo da chamada ao agente + entrega ao jogo | Log do cliente do agente (Fase 5) |
| Tamanho dos pacotes | Bytes de cada lote de telemetria | Jogo/simulador |
| CPU e memória | Profiler da Unity (jogo) e uso do processo do agente (e do Ollama, se usado) | Fases 3 e 4 |
| Qualidade das diretivas | % de respostas inválidas do LLM; % de diretivas recusadas pelos limites | Logs do agente e do InTEA |
| Fluidez do jogo | FPS durante o envio de telemetria (sem travadas) | Jogo |
| Aceitação clínica | Questionário TAM com terapeutas, mostrando relatórios gerados com dados sintéticos | Entrevistas |

## O que falta

- [ ] Definir os cenários de teste (ex.: 10 sessões de 5 min em cada cenário: normal, frustração e ociosidade).
- [ ] Rodar com o simulador (linha de base) e depois com o jogo Unity num tablet de verdade.
- [ ] Repetir com o Gemini e com o Ollama, se a comparação da Fase 4 for feita.
- [ ] Consolidar tabelas e gráficos para o capítulo de resultados.
- [ ] Aplicar o questionário TAM com os terapeutas parceiros.
- [ ] Validar o índice "Regularidade de Interação" com dados reais (com o simulador ele fica sempre perto de 99%, porque o ritmo é constante).

## Como saber que terminou

As tabelas de desempenho e de aceitação prontas para entrar na monografia, com os dados brutos (CSV) guardados.

## Quem faz

- **Você:** sessões com o tablet e entrevistas.
- **Claude:** scripts de coleta e análise dos dados.

## Depende de

Fases 3, 4 e 5. As medições de linha de base com o simulador podem começar antes.
