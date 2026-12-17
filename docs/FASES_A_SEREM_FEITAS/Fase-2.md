# Fase 2 — Protocolo do jogo

**Objetivo:** definir de vez como o jogo conversa com o InTEA, com segurança e sem perder dados.
**Situação:** 🟢 concluída. Implementada na branch `fase-2` (29/11) e já mergeada na `main` (conferido em 16/12/2026). O jogo da Fase 3 usa este protocolo; o teste ao vivo com o simulador não ficou registrado à parte.

## Onde ficou cada item

| Item | Onde |
|---|---|
| Migration | `Database/migrations/027_protocolo_jogo.sql`. A credencial ficou na tabela `sessao_credencial_dispositivo` (não em `sessao.device_token_hash`), porque a API devolve a linha inteira de `sessao` e o hash vazaria. |
| `/parear` com `device_token` e PIN de uso único | `Backend/api/sessao/controllers/sessao.controller.ts` (`parear`) + função SQL `parear_sessao_dispositivo` (atômica) |
| WebSocket e REST pelo `device_token` | `Backend/core/websocket/sessao.gateway.ts` (`lidarEntradaSessao`) e `Backend/api/telemetria/middlewares/telemetria-auth.middleware.ts` |
| Telemetria em lote | `sessao:telemetria_lote` em `sessao.gateway.ts` + `TelemetriaService.persistirLoteIdempotente` |
| Gatilhos como código | Catálogo em `Backend/api/sessao/models/gatilho-sensorial.ts` (`som_alto`, `luz_piscante`, `pressao_tempo`, `mudanca_brusca`, `estimulo_visual_excessivo`, `vibracao`); o front envia o código (`FormularioContextoDDA.tsx`). Texto da anamnese sem código vai em `gatilhos_texto_livre`. |
| Documentação | `docs/api-pacientes-jogos.md` (seções de pareamento, WebSocket e 8.4) e `docs/ModelosDeContratos/*.json` |
| Simulador | `ScriptJogoTeste-InTEA` (`src/fila-telemetria.ts`, `src/simular-jogo.ts`), branch `fase-2` |
| Testes | `Backend/api/sessao/test/protocolo_jogo_fase2.test.ts` e bloco "Protocolo do jogo (Fase 2)" em `Backend/core/test/sessao.gateway.test.ts` |

## Por que esta fase existe

Hoje o **PIN** é a única "chave" do jogo durante a sessão inteira. Quem souber o PIN consegue entrar como dispositivo. E cada evento de telemetria vai sozinho, com uma confirmação que sai **antes** de gravar: se der erro, o jogo não fica sabendo.

## Já feito

- **Simulador do jogo** (`Desktop/ScriptJogoTeste-InTEA`):
  - pareia pelo PIN e envia telemetria nos cenários `normal`, `frustracao` e `ocioso`;
  - aplica os comandos (pausa, retomada, ajuste e fim);
  - converte o nível 1–5 em parâmetros pela tabela `NIVEIS_DDA`;
  - grava a latência em CSV.
- Testado ao vivo contra o InTEA em 28 e 29/11.

## O que falta

- [x] **Migration** com:
  - `sessao.device_token_hash` (credencial do tablet, guardada só como hash);
  - `sessao.dda_travado` (o terapeuta trava o ajuste automático);
  - `jogo.codigo` (identificador único do jogo, igual ao `id_jogo` do manifesto).

  Manter o `Database/database.sql` sincronizado.
- [x] **`/parear` entrega um `device_token`** e invalida o PIN (passa a ser de uso único). Para de devolver `paciente_id` e `terapeuta_id`, que o jogo não precisa.
- [x] **WebSocket do jogo autentica pelo `device_token`**, não só pelo PIN.
- [x] **Telemetria em lote** (`sessao:telemetria_lote`):
  - o jogo junta eventos e manda a cada 1–2 s;
  - a confirmação sai **depois** de gravar e diz quais foram aceitos e quais recusados (ex.: 422 do RN02);
  - cada evento tem um `id_evento`, para não duplicar se o jogo reenviar.
- [x] **Gatilhos sensoriais como código**, não como texto de tela. Hoje chegam `"Som Alto"` e `"Luz Intensa"`, e o jogo e o agente precisam de códigos (`som_alto`, `luz_piscante`...). Decidido: "Som Alto" vira `som_alto`; "som agudo" é mais específico e fica como texto livre.
- [x] **Documentar o protocolo** em `docs/api-pacientes-jogos.md` e atualizar `docs/ModelosDeContratos/*.json` com os mesmos nomes de campo do código.
- [x] Atualizar o simulador para o protocolo novo.

## Como saber que terminou

- Um segundo `/parear` com o mesmo PIN falha.
- Um WebSocket com `device_token` errado é recusado.
- Reenviar o mesmo lote não duplica eventos no banco.
- O simulador roda a sessão inteira no protocolo novo.

## Arquivos principais

`Backend/api/sessao/controllers/sessao.controller.ts` (parear), `Backend/core/websocket/sessao.gateway.ts`, `Backend/api/telemetria/services/telemetria.service.ts`, `Database/migrations/`, `Desktop/ScriptJogoTeste-InTEA/src/`.

## Depende de

Fase 1 (backend). **Bloqueia** a Fase 3: o jogo Unity deve nascer já no protocolo novo.
