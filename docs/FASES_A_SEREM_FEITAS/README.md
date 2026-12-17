# 🚧 FASES A SEREM FEITAS — InTEA + Agente de IA + Jogo

> Este é o roteiro de implementação das três camadas do TCC (jogo → InTEA → agente).
> Cada fase tem um arquivo próprio com **o que já foi feito**, **o que falta** e **como saber que terminou**.
> Atualizado em 16/12/2026, conferido no código da `main`.

## Quadro geral

| Fase | Assunto | Situação | Arquivo |
|---|---|---|---|
| 1 | Segurança e correções do InTEA | 🟢 Concluída (rotas `/hard` de prontuário removidas em 01/12/2026; falta conferir se os triggers da migration 022 estão no Supabase) | [Fase-1.md](Fase-1.md) |
| 2 | Protocolo do jogo (credencial do tablet, envio em lote) | 🟢 Concluída (mergeada na `main`) | [Fase-2.md](Fase-2.md) |
| 3 | Jogo Unity "Toque no Alvo" | 🟡 Quase pronta (código, APK e migrations prontos; falta o teste num celular de verdade, que é o critério de término, e as medições em CSV, que ainda não existem no jogo) | [Fase-3.md](Fase-3.md) · [onde paramos](Fase-3-progresso.md) |
| 4 | Agente de IA com o Gemini real | 🟡 Quase pronta (Gemini respondendo: DDA no `gemini-3.5-flash-lite`, relatório no `gemini-4-hydrogen`; DDA genérico pelo manifesto v2, com trava de dificultar e limite de 6 s; falta aplicar a migration 033 no Supabase, a checagem do relatório passar no `/health/llm` e uma rodada de 5 repetições) | [Fase-4.md](Fase-4.md) |
| 5 | Ligar o InTEA ao agente | 🔴 Não começou (só o registro dos ajustes do terapeuta) | [Fase-5.md](Fase-5.md) |
| 6 | Medições e validação para o TCC | 🔴 Não começou | [Fase-6.md](Fase-6.md) |

## Ordem sugerida

```
Fase 1 (resto) ─► Fase 2 ─► Fase 3 (Unity)
                    │
                    └─► Fase 4 (Gemini) ─► Fase 5 (ligar agente) ─► Fase 6 (medir e validar)
```

- A **Fase 4** não depende do jogo: dá para fazer logo após a Fase 1.
- A **Fase 3** pode andar em paralelo com as Fases 4 e 5, porque o simulador faz o papel do jogo enquanto a Unity não fica pronta.

## Onde estão as peças

| Peça | Pasta | Como rodar |
|---|---|---|
| InTEA (backend + painel) | este repositório | `npm --prefix Backend run dev` e `npm --prefix Frontend run dev` |
| Simulador do jogo | `Desktop/ScriptJogoTeste-InTEA` | `npm run simular -- --pin XXXX-XXXX --cenario frustracao` |
| Agente de IA | `Desktop/Agente-InTEA` | `.\.venv\Scripts\python -m uvicorn app.main:app --env-file .env --port 8000` |
| Jogo Unity | `Desktop/Toque no Alvo-InTEA` (GitHub `Toque_no_Alvo-InTEA`) | abrir no Unity Hub (Unity `6000.6.11f1`) e dar Play na `SampleScene` |

## Antes de usar com paciente real (vale para todas as fases)

- [ ] `NODE_ENV=production` no backend. É isso que bloqueia as rotas de exclusão física (`/hard`).
- [ ] Remover as rotas `/hard` e aplicar a migration que recria os triggers de bloqueio de exclusão (RN05). *(01/12/2026: rotas `/hard` de paciente e anotação removidas da API; triggers na migration 022.)*
- [ ] Banco de produção igual ao repositório (no teste de 28/11, faltavam uma coluna e dois jogos).
- [ ] Backend e agente num plano que não "dorme". No Render gratuito, o serviço desliga depois de 15 min sem uso e derruba o WebSocket.
- [ ] Gemini pago ou Ollama local para dados reais (o plano gratuito pode usar os dados enviados).
- [ ] Backup automático do Supabase ativo.

## Documentos de apoio

- Andamento detalhado da Fase 3 e como retomar após reinstalar a máquina: [Fase-3-progresso.md](Fase-3-progresso.md)
- Relatório completo do ecossistema (o que foi feito, produção, distribuição do jogo): `~/.agents/handoff/InTEA/20261129-relatorio-completo-ecossistema.md`
- Plano original com a auditoria detalhada: `~/.agents/handoff/InTEA/20261128-plano-jogo-agente.md`
- Contratos JSON: [`docs/ModelosDeContratos/`](../ModelosDeContratos/)
