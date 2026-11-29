# Fase 4 — Agente de IA com o Gemini real

**Objetivo:** fazer o agente (`Desktop/Agente-InTEA`) responder com o Gemini de verdade, e não só com o provedor de teste.
**Situação:** 🟡 esqueleto pronto e testado (9 testes `pytest`) com o provedor "falso", que nunca sugere ajuste.

## O que o agente já tem

| Peça | O que faz |
|---|---|
| `app/main.py` | API com `/health`, `/v1/dda/avaliar` (sugere ajuste) e `/v1/relatorio` (escreve a análise). Só aceita quem tiver a `AGENTE_SERVICE_KEY` |
| `app/regras.py` | Regras fixas e rápidas: muitos erros → facilitar; ociosidade → menos estímulos; desempenho alto → subir um passo; gatilho de som → desligar som |
| `app/llm.py` | Provedores `falso`, `gemini` e `ollama`. A resposta do LLM é sempre conferida; se vier errada ou fora dos limites, o agente não muda nada |
| `docs/` | Visão geral, contrato da API, regras e operação |

## O que falta

- [ ] **Você:** gerar a chave no Google AI Studio e colocar no `Agente-InTEA/.env`:
  ```
  LLM_PROVEDOR=gemini
  GEMINI_API_KEY=<sua chave>
  GEMINI_MODELO=<nome do modelo que aparece no AI Studio>
  AGENTE_SERVICE_KEY=<gere com: python -c "import secrets; print(secrets.token_urlsafe(32))">
  ```
  A chave **nunca** vai para o Git (o `.env` já está no `.gitignore`).
- [ ] Testar `/v1/dda/avaliar` com janelas sintéticas (frustração, ociosidade, desempenho alto) e conferir se o Gemini devolve diretivas dentro dos limites.
- [ ] Testar `/v1/relatorio`: os números vêm da entrada e o Gemini escreve só o texto, sem diagnóstico e sem inventar valores.
- [ ] Ajustar os prompts se o Gemini errar o formato ou exagerar nas conclusões.
- [ ] (Opcional, ótimo para o TCC) rodar o mesmo conjunto no **Ollama local** e comparar com o Gemini: latência, % de JSON inválido e qualidade.

## Cuidado com dados (LGPD)

O plano gratuito do Gemini pode usar o que é enviado para melhorar o produto. **Só dados sintéticos** nesta fase. Com paciente real: plano pago ou Ollama local.

## Como saber que terminou

- Com `LLM_PROVEDOR=gemini`, o agente sobe e `/health` mostra `gemini`.
- Uma janela de frustração recebe uma diretiva de facilitar; uma janela normal recebe `null`.
- O relatório traz frases coerentes com os números enviados.

## Quem faz

- **Você:** a chave.
- **Claude:** testes, prompts e comparação.

## Depende de

Nada. Pode começar a qualquer momento.
