# Fase 2 — Protocolo do jogo

**Objetivo:** definir de vez como o jogo conversa com o InTEA, com segurança e sem perder dados.
**Situação:** 🟡 só o simulador está pronto.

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

- [ ] **Migration** com:
  - `sessao.device_token_hash` (credencial do tablet, guardada só como hash);
  - `sessao.dda_travado` (o terapeuta trava o ajuste automático);
  - `jogo.codigo` (identificador único do jogo, igual ao `id_jogo` do manifesto).

  Manter o `Database/database.sql` sincronizado.
- [ ] **`/parear` entrega um `device_token`** e invalida o PIN (passa a ser de uso único). Para de devolver `paciente_id` e `terapeuta_id`, que o jogo não precisa.
- [ ] **WebSocket do jogo autentica pelo `device_token`**, não só pelo PIN.
- [ ] **Telemetria em lote** (`sessao:telemetria_lote`):
  - o jogo junta eventos e manda a cada 1–2 s;
  - a confirmação sai **depois** de gravar e diz quais foram aceitos e quais recusados (ex.: 422 do RN02);
  - cada evento tem um `id_evento`, para não duplicar se o jogo reenviar.
- [ ] **Gatilhos sensoriais como código**, não como texto de tela. Hoje chegam `"Som Alto"` e `"Luz Intensa"`, e o jogo e o agente precisam de `som_agudo` e `luz_piscante`.
- [ ] **Documentar o protocolo** em `docs/api-pacientes-jogos.md` e atualizar `docs/ModelosDeContratos/*.json` com os mesmos nomes de campo do código.
- [ ] Atualizar o simulador para o protocolo novo.

## Como saber que terminou

- Um segundo `/parear` com o mesmo PIN falha.
- Um WebSocket com `device_token` errado é recusado.
- Reenviar o mesmo lote não duplica eventos no banco.
- O simulador roda a sessão inteira no protocolo novo.

## Arquivos principais

`Backend/api/sessao/controllers/sessao.controller.ts` (parear), `Backend/core/websocket/sessao.gateway.ts`, `Backend/api/telemetria/services/telemetria.service.ts`, `Database/migrations/`, `Desktop/ScriptJogoTeste-InTEA/src/`.

## Depende de

Fase 1 (backend). **Bloqueia** a Fase 3: o jogo Unity deve nascer já no protocolo novo.
