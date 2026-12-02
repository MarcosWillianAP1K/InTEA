# Auditoria das Fases 1–3 (01/12/2026)

> Feita antes do PR da `Fase-3` para `main`. Levantamento inicial pelo Antigravity (só leitura); cada achado abaixo foi **conferido no código**. Itens que não se confirmaram estão no fim.
> Estado dos testes no momento: backend `tsc` ok e 1112 testes; frontend `tsc` ok e 575 testes; Unity 49 testes. ESLint do front não roda (sem `eslint.config.*` para o ESLint 10).

## Resumo por fase

| Fase | Situação |
|---|---|
| 1 — Segurança e correções | Feita no essencial. Sobram rotas `/hard` (RN05) e a página pública `/cadastro` falsa. |
| 2 — Protocolo do jogo | Feita (`027_protocolo_jogo.sql`, `/parear` com `device_token`, lote com ack e idempotência). O simulador ficou para trás nos contratos de 01/12. |
| 3 — Jogo Unity | Código completo e builds gerados. **Bloqueador:** o teclado do jogo não digita o PIN real (item 1). Falta: migrations 028/029 no Supabase, deploy da Fase 3 em produção e teste no celular. |

## Correções aplicadas em 01/12/2026 (itens 1 a 5, 7 e 9)

| Item | O que foi feito |
|---|---|
| 1. PIN | Jogo com teclado na tela do alfabeto do backend (31 teclas), hífen automático (`XXXX-XXXX`) e teclado físico no Windows (`UI/PinSessao.cs`, `UI/TecladoPinSessaoUi.cs`). |
| 2. CPF | `database.sql`: `responsavel.cpf` → `VARCHAR(255)`; migration `030_cpf_tamanho_cifrado.sql` amplia `paciente.cpf` e `responsavel.cpf` só se estiverem menores (idempotente). |
| 3. `/hard` | Removidas as 4 rotas de exclusão física de prontuário (paciente e anotação) com controllers, services e models; testes trocados por uma trava que falha se alguma rota `/hard` de prontuário voltar. `DELETE /api/terapeuta/:id/hard` foi mantido (terapeuta não é prontuário). |
| 4. Conexão | Jogo vai para *Erro* após 30 s ou 3 `connect_error` seguidos no pareamento, e em `io server disconnect`. |
| 5. `/cadastro` | Página falsa e rota removidas; o cadastro de terapeuta é pelo admin em `/admin/terapeutas/cadastrar`. |
| 7. `/parear` | Jogo envia `jogo_id: "toque-alvo-01"`, `sistema_operacional`, `versao_jogo` e `tipo_dispositivo`. |
| 9. AGENTS.md | Nota de "estado atual" da RN05 corrigida. |

Verificação: backend 1098 testes, frontend 573 testes, Unity 66 testes (todos dentro do Editor), `tsc` sem erros nos dois.

## Achados confirmados (por gravidade)

### Crítico — bloqueia o teste

1. **O jogo não consegue digitar o PIN real.** O backend gera `XXXX-XXXX` com letras e números (`Backend/api/sessao/services/sessao-token.service.ts:6` — alfabeto `ABCDEFGHJKMNPQRSTUVWXYZ23456789`, ex.: `4M5S-8U7B`), e o painel mostra esse código (`Frontend/src/features/sessao/services/sessao.service.ts:345`). O teclado da tela de pareamento só tem `0–9` (`Assets/Scripts/UI/TecladoNumericoUi.cs`). Só o mock do front gera números (`123-456`). O teste de 30/11 passou porque o PIN foi colado no Inspector.
   *Correção:* o jogo aceitar letras (campo com o teclado do sistema, em maiúsculas, ou teclado na tela com o alfabeto do backend) — ou o backend passar a gerar PIN só numérico.

### Alto

2. **`Database/database.sql` diverge das migrations no CPF.** `responsavel.cpf` está `VARCHAR(14)` em `database.sql:87`, mas a `014_criptografia_prontuario.sql:18` o ampliou para `VARCHAR(255)` (o CPF é gravado cifrado com AES-256-GCM). Um banco novo criado pelo `database.sql` quebraria o cadastro de responsável. No `paciente.cpf` é o inverso: `database.sql:68` tem 255 e nenhuma migration amplia.
   *Correção:* `database.sql:87` → `VARCHAR(255)`; conferir no Supabase (`information_schema.columns`) o tamanho real de `paciente.cpf` e, se for 14, criar a migration 030.
3. **Rotas de exclusão física ainda existem (RN05).** `DELETE /api/paciente/:id/hard` (`paciente.routes.ts:582`, só admin) e três `/hard` de anotação (`anotacao.routes.ts:297, 628, 909`). A de anotação bloqueia em `NODE_ENV=production`; a de paciente não (`paciente.model.ts` / `paciente.service.ts:588`). Na prática o trigger `trg_bloqueio_delete_paciente` barra o `DELETE` no banco, então o efeito hoje é um erro 500, não perda de dado — mas o AGENTS.md proíbe esses endpoints.
   *Correção:* remover as rotas `/hard` (ou, no mínimo, a mesma guarda de produção na de paciente).
4. **Jogo pode travar em "Pareando" ou "Reconectando".** `OrquestradorSessao.cs:340` só sai de *Pareando* com `erro_sessao`; um `connect_error` do socket depois do `/parear` deixa a tela parada. Em `:357` qualquer desconexão vira *Reconectando*, inclusive `io server disconnect`, depois do qual o Socket.IO não reconecta sozinho.
   *Correção:* `connect_error` em *Pareando* → `Erro` com mensagem; `io server disconnect` → `Erro` (ou nova tentativa explícita).
5. **Página pública `/cadastro` é falsa.** `Frontend/src/features/autenticacao/pages/CadastroPage.tsx:66-71` faz `setTimeout` e mostra "Cadastro realizado com sucesso!" sem chamar API; exige um "token de convite" que não existe no backend.
   *Correção:* remover a rota e o link para ela (o cadastro real agora é pelo admin em `/admin/terapeutas/cadastrar`) ou integrar quando houver convite de verdade.

### Médio

6. **Simulador desatualizado.** `ScriptJogoTeste-InTEA/manifesto-toque-alvo.json` não tem `objetivos_clinicos`/`gatilhos_suportados` (o cadastro do jogo por ele dá 400) e `src/simular-jogo.ts` não espera `status_sessao_atualizado` (manda telemetria antes do início e recebe `SESSAO_INATIVA`).
7. **Jogo manda campos fora do contrato no `/parear`.** `InteaApiClient.cs:79-86` envia `dispositivo_info.sistema` (o DTO espera `sistema_operacional`, `sessao.dto.ts:12`) e não envia `jogo_id`, então a checagem `JOGO_DIVERGENTE` não roda (um PIN de sessão de outro jogo seria aceito).
   *Correção:* `sistema_operacional` e `jogo_id: "toque-alvo-01"`.
8. **`/api/auth/recuperar-senha` sem limite de tentativas** (`auth.routes.ts:92`), enquanto o login tem `loginRateLimiter`. Permite disparar muitos e-mails de recuperação.
9. **`AGENTS.md` (RN05) desatualizado:** diz que `paciente`, `anotacao_clinica` e `sessao` não têm trigger contra `DELETE`, mas têm (`022_seguranca_p0_p1_triggers_e_indices.sql:67-82`, `database.sql:516-531`).
10. **`database.sql` sem o índice `idx_anotacao_terapeuta`** da migration 008; migrations com prefixo repetido (`010_*`, `014_*`).

### Baixo

11. `POST /api/jogos/:id/validar-telemetria` sem `authMiddleware` (`jogo.routes.ts:596`). Só valida e não grava, mas expõe o manifesto sem login.
12. ESLint do front sem configuração para a versão instalada; classes arbitrárias em `FiltrosAnotacoesClinicas.tsx:184,214` (`min-w-[170px]`, `min-w-[125px]`); `as unknown as` em alguns services do backend (ex.: `admin.service.ts:414`).
13. Agente de IA (`Agente-InTEA/app/llm.py`) usa provedor `falso` quando `LLM_PROVEDOR` não está definido. Esperado em dev; exigir em produção quando o agente entrar.
14. Já registrado na Fase 3: HTTP sem TLS liberado no jogo (`insecureHttpOption`), PIN dos pais com SHA-256 simples, endereço do servidor salvo em `PlayerPrefs` sem botão de restaurar o padrão.

## Itens do levantamento que não se confirmaram

- "`/recuperar-senha` é simulado": não é. O controller chama `AuthModel.recuperarSenha` → `RecuperacaoService.solicitarRecuperacao`. O `[EXEMPLO]` era só da documentação Swagger.
- "Hard delete de paciente apaga dados em produção": a rota existe, mas o trigger do banco impede a exclusão (ver item 3).

## Produção (verificado em 01/12)

- `https://intea-backend.onrender.com` responde, mas o Swagger publicado não tem nem a `agregacao` (início da Fase 3): **o Render roda código anterior à Fase 3**. O jogo pareia, mas fica em *Aguardando* sem o evento `status_sessao_atualizado`.
- O banco de produção já tem os status da 029 (só o Toque no Alvo `ativo`).
- Primeira requisição com o servidor dormindo: ~18 s.
