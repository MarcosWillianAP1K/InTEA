# Visão geral do projeto InTEA

> Guia para se localizar no ecossistema: onde fica cada parte, o que ela faz e como as partes conversam.
> Atualizado em 29/11/2026, depois da Fase 2 (protocolo do jogo). O roteiro do que falta está em [`FASES_A_SEREM_FEITAS/README.md`](FASES_A_SEREM_FEITAS/README.md).

## Sumário

1. [Mapa rápido](#1-mapa-rápido)
2. [InTEA — Banco de dados](#2-intea--banco-de-dados)
3. [InTEA — Backend](#3-intea--backend)
4. [InTEA — Frontend](#4-intea--frontend)
5. [Agente de IA](#5-agente-de-ia)
6. [Jogo](#6-jogo)
7. [Integração entre os módulos](#7-integração-entre-os-módulos)
8. [Regras de negócio (RN01–RN05)](#8-regras-de-negócio-rn01rn05)
9. [Onde mexer quando…](#9-onde-mexer-quando)

---

## 1. Mapa rápido

O TCC tem três camadas. Cada uma é um projeto separado, numa pasta própria em `Desktop/`:

| Camada | O que faz | Pasta | Linguagem |
|---|---|---|---|
| **Jogo** | Roda no tablet do paciente. Manda telemetria (acertos, erros, tempo de resposta) e obedece aos comandos (pausar, ajustar dificuldade). | Hoje: `ScriptJogoTeste-InTEA` (simulador). Futuro: jogo Unity "Toque no Alvo" (Fase 3). | TypeScript (simulador) / C# (Unity) |
| **InTEA** | Painel web do terapeuta + API. Cria a sessão, gera o PIN, pareia o tablet, recebe e grava a telemetria, repassa os comandos, guarda o prontuário e mostra o relatório. | `InTEA` (este repositório) | TypeScript (React + Node) + SQL |
| **Agente de IA** | Decide ajustes de dificuldade (DDA) a partir da telemetria e escreve a análise do relatório. | `Agente-InTEA` | Python (FastAPI) |

Regra de ouro da arquitetura: **o jogo e o agente nunca se falam direto**. Tudo passa pelo InTEA, que confere permissões, limites e grava auditoria.

```mermaid
flowchart LR
    subgraph Tablet
        J[Jogo / simulador]
    end
    subgraph InTEA
        F[Frontend React<br/>painel do terapeuta]
        B[Backend Node<br/>Express + Socket.IO]
        DB[(Supabase<br/>PostgreSQL)]
    end
    A[Agente de IA<br/>FastAPI]

    J -- "POST /api/sessao/parear (PIN)<br/>WebSocket /sessao (device_token)" --> B
    F -- "REST com JWT<br/>WebSocket /sessao (JWT)" --> B
    B -- "service role" --> DB
    F -- "login (Supabase Auth)" --> DB
    B -. "Fase 5: /v1/dda/avaliar e /v1/relatorio" .-> A
```

### Como rodar cada parte

| Parte | Comando | Onde |
|---|---|---|
| Backend | `npm run dev` | `InTEA/Backend` (variáveis em `Backend/.env`, modelo em `.env.example`) |
| Frontend | `npm run dev` | `InTEA/Frontend` (variáveis em `Frontend/.env`) |
| Testes do InTEA | `npm test` | em `Backend/` e em `Frontend/` (Vitest) |
| Banco | aplicar `Database/database.sql` (deploy novo) ou as migrations novas, no SQL Editor do Supabase | `InTEA/Database` |
| Simulador | `npm run simular -- --pin XXXX-XXXX --cenario frustracao` | `ScriptJogoTeste-InTEA` |
| Agente | `.\.venv\Scripts\python -m uvicorn app.main:app --env-file .env --port 8000` | `Agente-InTEA` |

### Situação das fases (29/11/2026)

| Fase | Assunto | Situação |
|---|---|---|
| 1 | Segurança e correções do InTEA | Concluída |
| 2 | Protocolo do jogo (credencial do tablet, lote, gatilhos por código) | Implementada; falta o teste ao vivo e o PR |
| 3 | Jogo Unity | Não começou |
| 4 | Agente com Gemini real | Esqueleto pronto, testado com provedor falso |
| 5 | Ligar o InTEA ao agente | Não começou |
| 6 | Medições para o TCC | Não começou |

---

## 2. InTEA — Banco de dados

### 2.1 Onde fica cada coisa

O banco é um PostgreSQL hospedado no Supabase. Tudo que é SQL mora em `Database/`:

| Caminho | Para que serve |
| :--- | :--- |
| `Database/database.sql` | Fonte da verdade. Cria o banco inteiro do zero num deploy novo (tabelas, triggers, funções, índices, RLS, bucket de laudos, seeds básicos de gatilhos e áreas de foco). Tem cerca de 1.470 linhas. |
| `Database/migrations/001_*.sql` a `027_*.sql` | Mudanças incrementais para quem já tem o banco criado. São idempotentes (`IF NOT EXISTS`, `DROP ... IF EXISTS`), então rodar duas vezes não quebra. |
| `Database/seeds/` | Dados de exemplo: `01_seed_jogos.sql` (3 jogos com UUID fixo), `02_seed_demonstracao_clinica.sql` (terapeuta, paciente, sessão finalizada e telemetria), `03_seed_sessao_em_andamento.sql`, `04_seed_auditoria_dev_reset.sql` (reset manual de auditoria em dev). |
| `Backend/scripts/seed-jogos.ts` | Mesmo seed de jogos, mas rodado pelo Node (`npm run seed` no `Backend/`). |

Regra prática: se você muda o schema, cria a migration nova **e** replica a mudança no `database.sql`. Os dois precisam contar a mesma história.

Duas pegadinhas na numeração: existem dois arquivos `010_` (`010_remover_politicas_rls.sql` e `010_sessoes_ativas.sql`) e dois `014_` (`014_adicionar_status_pausada_sessao.sql` e `014_criptografia_prontuario.sql`). A `010_remover_politicas_rls` desligou o RLS; a `021_reativar_politicas_rls` religou. A `009_hard_delete_anotacao_dev.sql` removeu triggers de bloqueio para testes; a `022` os recolocou.

### 2.2 Tabela por tabela

Todas as PKs são UUID (`gen_random_uuid()`), exceto onde a PK é composta ou é a própria FK.

| Tabela | Para que serve | Relações principais |
| :--- | :--- | :--- |
| `clinica` | Instituição. Tem `status_ativo` (migration 015). | Pai de `terapeuta` e `paciente`. |
| `terapeuta` | Perfil do usuário logado. O `id` é o mesmo de `auth.users`. Guarda `is_super_admin` e `clinica_id`. | `id` → `auth.users(id)`; `clinica_id` → `clinica`. |
| `areas_foco` / `terapeuta_area_foco` | Catálogo de especialidades e o N:N com o terapeuta. | `terapeuta_area_foco` → `terapeuta`, `areas_foco`. |
| `paciente` | Prontuário base: dados pessoais e endereço. `cpf` pode ir cifrado (AES-256-GCM). Soft delete por `status_ativo`. | `clinica_id` → `clinica` (RESTRICT). |
| `responsavel` | Responsável legal (pai, mãe, tutor). `telefone` pode ir cifrado. | Ligado ao paciente por `paciente_responsavel`. |
| `paciente_responsavel` | N:N paciente × responsável, com `tipo_responsavel` (`principal` ou `extra`). | PK (`paciente_id`, `responsavel_id`). Um trigger AFTER DELETE apaga o responsável que ficou órfão (`fn_limpar_responsavel_orfaos`, `database.sql:603`). |
| `dados_clinicos` | Diagnóstico, observações, `gatilhos_sensoriais` em JSONB. 1:1 com paciente. | `paciente_id` UNIQUE → `paciente`. |
| `terapeuta_paciente` | O vínculo da equipe. É o que dá acesso ao prontuário (RN04). | PK (`terapeuta_id`, `paciente_id`). |
| `terapeuta_paciente_responsavel` | Quem é o líder da equipe daquele paciente (migration 024). Um por paciente. | FK composta para `terapeuta_paciente`: o líder precisa estar na equipe. |
| `gatilhos` / `paciente_gatilho` | Catálogo de gatilhos (sensorial, rotina, ambiental, emocional) e o N:N com severidade. | `paciente_gatilho` → `paciente`, `gatilhos`. |
| `laudo_clinico` | Metadados de arquivos de laudo. O arquivo em si fica no bucket privado `laudos` do Supabase Storage. | → `paciente`, `terapeuta`. |
| `jogo` | Catálogo de jogos. `manifesto_json` é o Contrato 1 (métricas declaradas). `codigo` é coluna gerada a partir do manifesto. | Pai de `sessao`. |
| `sessao` | Uma partida orquestrada pelo terapeuta. Tem `session_token` (PIN), `modo_sessao`, `contexto_dda_json` (Contrato 2), `status_sessao` (máquina de estados), `expira_em` (TTL de 15 min do PIN) e `dda_travado`. | → `terapeuta`, `paciente` (NULL no modo livre), `jogo`. |
| `sessao_credencial_dispositivo` | Hash SHA-256 do `device_token` do tablet pareado. Uma linha por sessão. | `sessao_id` PK → `sessao`. |
| `telemetria_evento` | Stream append-only dos eventos do jogo (Contrato 3). Sem `paciente_id` e sem `soft_delete`, de propósito. | `sessao_id` → `sessao`. |
| `anotacao_clinica` | Anotações do prontuário. Pode estar ligada a uma sessão ou só ao paciente. Soft delete por `soft_delete`. | → `terapeuta` (autor), `paciente`, `sessao` (opcional). |
| `relatorio_sessao` | Relatório consolidado da sessão: parecer do terapeuta (`conteudo`) e análise da IA (`dados_ia_json`, Contrato 4). 1:1 com sessão. | `sessao_id` PK → `sessao`. |
| `auditoria_sessao` | Trilha do ciclo de vida da sessão (criada, pareada, finalizada...). Imutável. | → `sessao`, `terapeuta`. |
| `auditoria_acesso_prontuario` | Quem viu ou alterou qual prontuário, com IP e user agent (LGPD). Imutável. | → `paciente`, `terapeuta`. |
| `auditoria_vinculo_acesso` | Quem entrou ou saiu da equipe de um paciente. Imutável. | → `paciente`, `terapeuta` (autor e alvo). |
| `auditoria_evento` | Trilha unificada de todo o sistema (migration 025): `entidade`, `acao`, `origem`. Imutável. | → `terapeuta`, `paciente`, `sessao`, `clinica` (todas opcionais). |
| `consentimento_responsavel` | Consentimento parental (LGPD Art. 14). Imutável: para revogar, insere-se uma linha nova. | → `paciente`, `responsavel`, `terapeuta`. |
| `sessao_ativa` | Sessões de login abertas (hash do token, IP, dispositivo, `revogado`). Serve para o "sair de todos os dispositivos". | `usuario_id` → `auth.users`. |
| `vw_resumo_longitudinal_paciente` | View materializada com contagens por paciente (sessões iniciadas, finalizadas, interrompidas). Atualizada pela função `refresh_vw_resumo_longitudinal_paciente()`, chamada em `Backend/core/cache/historico.cache.ts:129`. | Lê de `sessao`. |

Restrições que valem ler no SQL:

- `sessao.chk_modo_sessao_paciente` (`database.sql:227`): `modo_livre` exige `paciente_id IS NULL`, `sessao_clinica` exige paciente. É a RN01 garantida pelo banco.
- `sessao.chk_status_sessao` (`database.sql:233`): os status válidos são `aguardando_pareamento`, `conectado`, `em_andamento`, `pausada`, `finalizada`, `expirada`, `cancelada`, `interrompida_por_queda`.
- `handle_new_user()` (`database.sql:710`): trigger em `auth.users`. Quando o Supabase Auth cria um usuário, a linha em `terapeuta` nasce sozinha. `clinica_id` e `is_super_admin` vêm de `raw_app_meta_data` (assinado pelo servidor), nunca de `user_metadata`.
- `desvincular_terapeuta_seguro()` (`database.sql:955`): remove alguém da equipe com `FOR UPDATE` no paciente. Recusa se for o último terapeuta ativo (`ultimo_ativo`) e passa a liderança adiante se o removido era o líder. Chamada em `Backend/api/paciente/models/paciente.model.ts:1467`.

### 2.3 Diagrama ER (tabelas principais)

```mermaid
erDiagram
    clinica ||--o{ terapeuta : "tem"
    clinica ||--o{ paciente : "tem"
    terapeuta ||--o{ terapeuta_paciente : "participa"
    paciente ||--o{ terapeuta_paciente : "tem equipe"
    terapeuta_paciente ||--o| terapeuta_paciente_responsavel : "lider"
    paciente ||--o{ paciente_responsavel : "tem"
    responsavel ||--o{ paciente_responsavel : "cuida"
    paciente ||--o| dados_clinicos : "tem"
    paciente ||--o{ paciente_gatilho : "tem"
    gatilhos ||--o{ paciente_gatilho : "classifica"
    jogo ||--o{ sessao : "jogado em"
    terapeuta ||--o{ sessao : "conduz"
    paciente |o--o{ sessao : "participa (NULL no modo livre)"
    sessao ||--o| sessao_credencial_dispositivo : "credencial do tablet"
    sessao ||--o{ telemetria_evento : "gera"
    sessao ||--o| relatorio_sessao : "resulta em"
    paciente ||--o{ anotacao_clinica : "tem"
    terapeuta ||--o{ anotacao_clinica : "escreve"
    sessao |o--o{ anotacao_clinica : "opcional"
    sessao ||--o{ auditoria_sessao : "registra"
    paciente ||--o{ auditoria_acesso_prontuario : "registra"
    paciente ||--o{ consentimento_responsavel : "registra"

    sessao {
        uuid id PK
        uuid terapeuta_id FK
        uuid paciente_id FK
        uuid jogo_id FK
        varchar session_token
        varchar modo_sessao
        varchar status_sessao
        jsonb contexto_dda_json
        boolean dda_travado
        timestamptz expira_em
    }
    telemetria_evento {
        uuid id PK
        uuid sessao_id FK
        varchar tipo_evento
        jsonb dados
        varchar id_evento
    }
    jogo {
        uuid id PK
        jsonb manifesto_json
        varchar codigo
        varchar status_jogo
    }
```

### 2.4 RLS (Row Level Security)

O que é: RLS é um filtro que o próprio Postgres aplica em cada `SELECT`, `INSERT`, `UPDATE` e `DELETE`, linha por linha, olhando quem está logado (`auth.uid()`).

Como está montado (`database.sql`, seção 24, a partir da linha 1019):

1. **Quatro funções auxiliares**, todas `SECURITY DEFINER` (rodam com o dono da função, o que evita recursão infinita entre policies, erro `42P17`):
   - `rls_is_super_admin()` (`:1024`): o usuário é super admin ativo?
   - `rls_clinica_usuario()` (`:1040`): qual a clínica do usuário?
   - `rls_tem_vinculo_paciente(p_paciente_id)` (`:1054`): é super admin, ou é terapeuta ativo, da mesma clínica do paciente e com linha em `terapeuta_paciente`? Isso é a RN04 no banco.
   - `rls_tem_acesso_sessao(p_sessao_id)` (`:1075`): é o autor da sessão ou tem vínculo com o paciente dela.
2. **RLS ligado em todas as tabelas** (`:1110` a `:1134`).
3. **Todas as policies antigas são apagadas** (bloco `DO $$` em `:1136`) e recriadas. Padrão geral:
   - Catálogos (`jogo`, `gatilhos`, `areas_foco`): qualquer autenticado lê; só super admin escreve.
   - Prontuário (`paciente`, `dados_clinicos`, `paciente_gatilho`, `responsavel`, `laudo_clinico`): lê e escreve quem tem vínculo (`rls_tem_vinculo_paciente`).
   - Sessão, telemetria, relatório, auditoria de sessão: quem passa em `rls_tem_acesso_sessao`.
   - Anotação: a equipe lê; só o autor (ou super admin) altera.
   - `auditoria_evento`: só super admin lê; autenticados inserem.
   - `sessao_ativa`: cada usuário vê só as próprias.
   - `sessao_credencial_dispositivo`: RLS ligado e **nenhuma** policy. Ninguém lê pela API pública; só o backend.

**O ponto que mais confunde:** o backend não passa pelo RLS. O cliente em `Backend/core/supabase/supabase.client.ts` é criado com `SUPABASE_SERVICE_ROLE_KEY`, e a service role ignora RLS. Por isso toda a checagem de acesso do backend é refeita em código (middlewares `verificarVisibilidadePaciente`, `verificarSessaoMiddleware`, `adminMiddleware`, ver seção 3.4). O RLS é a segunda camada: protege se alguém usar a anon key direto do navegador. O mesmo arquivo força `accessToken` a `null` para que um login feito pelo singleton nunca troque o header `Authorization` da service role.

### 2.5 Bloqueio de DELETE físico (RN05)

A RN05 diz que prontuário não pode ser apagado fisicamente. O banco garante isso com triggers `BEFORE DELETE` que lançam exceção:

| Tabela | Trigger | Bloqueia | Onde |
| :--- | :--- | :--- | :--- |
| `relatorio_sessao` | `trg_bloqueio_relatorio_sessao` | DELETE e UPDATE de `sessao_id` e `dados_ia_json` | `database.sql:351` (migration 018) |
| `paciente` | `trg_bloqueio_delete_paciente` | DELETE | `database.sql:516` (migration 022) |
| `anotacao_clinica` | `trg_bloqueio_delete_anotacao` | DELETE | `database.sql:522` (migration 022) |
| `sessao` | `trg_bloqueio_delete_sessao` | DELETE | `database.sql:528` (migration 022) |
| `auditoria_sessao`, `auditoria_acesso_prontuario`, `auditoria_evento`, `auditoria_vinculo_acesso` | `trg_bloqueio_mutacao_*` + `trg_bloqueio_truncate_*` | UPDATE, DELETE e TRUNCATE | `database.sql:395`, `:435`, `:479`, `:935`, `:542-557`, `:941` |
| `consentimento_responsavel` | `trg_bloqueio_mutacao_consentimento` + truncate | UPDATE, DELETE e TRUNCATE | `database.sql:586`, `:592` |

Atenção: o `AGENTS.md` (seção RN05) diz que `paciente`, `anotacao_clinica` e `sessao` ainda não têm trigger. **O código diz o contrário**: a migration `022_seguranca_p0_p1_triggers_e_indices.sql` e o `database.sql` criam os três. Vale o código; o `AGENTS.md` está desatualizado.

Tabelas clínicas **sem** trigger de bloqueio de DELETE: `dados_clinicos`, `paciente_gatilho`, `responsavel`, `paciente_responsavel`, `laudo_clinico` (tem até policy de DELETE para autor ou admin, `database.sql:1314`), `terapeuta_paciente` (o DELETE é o jeito normal de sair da equipe) e `telemetria_evento` (só está protegida pelo `ON DELETE RESTRICT` da FK para `sessao`).

Outra divergência: ainda existem endpoints de hard delete no backend, como `DELETE /api/paciente/:id/hard` (`Backend/api/paciente/routes/paciente.routes.ts:582`) e `DELETE /api/anotacao/:id/hard` (`Backend/api/anotacao/routes/anotacao.routes.ts:296`). Com os triggers ativos, essas chamadas falham no banco. O `AGENTS.md` proíbe esses endpoints, então eles são candidatos a remoção.

### 2.6 Migration 027 (`027_protocolo_jogo.sql`): protocolo do jogo, Fase 2

Ela prepara o banco para o tablet falar com o backend de forma segura. Cinco mudanças:

1. **`sessao_credencial_dispositivo`**: tabela nova com `sessao_id` (PK) e `token_hash CHAR(64)`. Quando o tablet pareia, o backend gera um `device_token` aleatório de 256 bits, devolve em claro **uma única vez** na resposta do `/parear` e guarda só o SHA-256. Ficou fora de `sessao` para não vazar nos `SELECT *` que a API faz. Código: `Backend/core/auth/device-token.ts` (gerar, hash, comparar com `timingSafeEqual`).
2. **`sessao.dda_travado BOOLEAN NOT NULL DEFAULT false`**: o terapeuta trava o ajuste automático de dificuldade. Hoje a coluna existe só no banco: **não encontrei nenhum uso de `dda_travado` no código TypeScript** (Backend nem Frontend).
3. **`jogo.codigo`**: coluna `GENERATED ALWAYS AS (NULLIF(TRIM(manifesto_json->>'id_jogo'), '')) STORED`, com índice único `uq_jogo_codigo`. Nunca se escreve nela; ela acompanha o manifesto. Usada em `jogoConfereComSessao()` (`Backend/api/sessao/models/sessao.model.ts:70`): no `/parear`, o jogo pode se identificar pelo UUID ou pelo `id_jogo` do manifesto.
4. **`telemetria_evento.id_evento VARCHAR(64)`** com `UNIQUE (sessao_id, id_evento)`: chave de idempotência. Se o tablet reenviar um evento (rede caiu antes do ack), o banco não duplica. O backend grava com `upsert(..., { onConflict: 'sessao_id,id_evento', ignoreDuplicates: true })` em `Backend/api/telemetria/models/telemetria.model.ts:105`. Eventos antigos continuam com `id_evento` NULL (o UNIQUE aceita vários NULLs).
5. **Função `parear_sessao_dispositivo(p_sessao_id, p_token_hash, p_dispositivo_info)`**: num único comando, muda a sessão de `aguardando_pareamento` para `em_andamento` e insere o hash. Se a sessão já saiu de `aguardando_pareamento`, não retorna nada. Isso faz o PIN ser de uso único, mesmo com dois tablets tentando ao mesmo tempo. Só a `service_role` pode executá-la. Chamada em `SessaoModel.parearDispositivo()` (`Backend/api/sessao/models/sessao.model.ts:190`).

---

## 3. InTEA — Backend

### 3.1 Stack e como rodar

| Peça | Biblioteca |
| :--- | :--- |
| Servidor HTTP | Express 4 |
| Tempo real | Socket.IO 4 |
| Banco e Auth | `@supabase/supabase-js` 2 |
| Segurança HTTP | `helmet`, `cors`, `express-rate-limit` |
| Documentação | `swagger-jsdoc` + `swagger-ui-express` (em `/api/docs`) |
| Testes | Vitest 5 (+ `socket.io-client` nos testes de WebSocket) |
| TypeScript | `tsx` em dev, `tsc` no build. Projeto ESM (`"type": "module"`), por isso os imports terminam em `.js`. |

Comandos (`Backend/package.json`), rodando dentro de `Backend/`:

```bash
npm run dev        # tsx watch src/server.ts (processo contínuo, rode em background)
npm test           # vitest run
npm run typecheck  # tsc --noEmit
npm run build      # tsc -> dist/
npm start          # node dist/src/server.js
npm run seed       # tsx scripts/seed-jogos.ts
```

Variáveis de ambiente (modelo em `Backend/.env.example`): `PORT`, `NODE_ENV`, `CORS_ORIGIN`, `FRONTEND_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET`.

### 3.2 Ponto de entrada: `Backend/src/server.ts`

O arquivo monta tudo nesta ordem:

1. `import "dotenv/config"` carrega o `.env` (`:1`).
2. `inicializarAuditoriaListeners()` liga os ouvintes do event bus (`:20`). Ela também é chamada em `Backend/api/index.ts:14`, mas tem trava (`ouvintesRegistrados`) e só registra uma vez.
3. Cria o `express()`, liga `trust proxy` e cria o `http.Server` (`:22-25`).
4. Cria o `SocketIOServer` em cima do mesmo servidor HTTP, com CORS validado por `validarOrigemCORS` (`:28`).
5. `SessaoGateway.inicializar(io)` abre o namespace `/sessao` (`:42`).
6. Registra dois callbacks no gateway: um que grava telemetria avulsa (`TelemetriaService.persistirEvento`, `:45`) e um que grava lote (`TelemetriaService.persistirLoteIdempotente`, `:58`). Assim o gateway não importa o service; quem liga os dois é o `server.ts`.
7. Gera a spec do Swagger a partir dos comentários JSDoc dos arquivos `*.routes.ts` (`:66`).
8. Middlewares globais: `securityHeadersMiddleware` (helmet: CSP, HSTS, `X-Frame-Options: DENY`), `corsMiddleware`, `express.json({ limit: "512kb" })` e um logger de requisições (`:102-120`).
9. `GET /` como health check (`:123`) e `/api/docs` com o Swagger (`:128`).
10. `app.use("/api", apiRouter)` (`:139`). O `apiRouter` está em `Backend/api/index.ts` e pendura cada módulo: `/auth`, `/paciente`, `/terapeuta`, `/sessao`, `/telemetria`, `/auditoria`, `/admin`, `/anotacao`, `/jogos`.
11. `corsErrorHandler` transforma origem recusada em 403 (`:142`).
12. `httpServer.listen(port)` (`:144`).

### 3.3 Estrutura de pastas

Cada módulo de negócio fica em `Backend/api/<modulo>/` com as mesmas camadas:

| Pasta | Responsabilidade |
| :--- | :--- |
| `routes/` | Declara método + caminho e a cadeia de middlewares. Contém os comentários Swagger. Não tem regra de negócio. |
| `controllers/` | Lê `req`, chama o service ou o model, monta a resposta HTTP no envelope `{ data, message }` e emite eventos de auditoria. |
| `services/` | Regra de negócio que envolve mais de uma tabela ou cálculo (ex.: contexto DDA, concorrência, exportação, agregação de telemetria). |
| `models/` | Única camada que fala com o Supabase (`supabase.from(...)`, `supabase.rpc(...)`). Tipos das linhas do banco. |
| `dtos/`, `validators/` | Formato e validação de entrada (ex.: `sessao/dtos/sessao.dto.ts`, `jogos/validators/manifesto.validator.ts`). |
| `middlewares/` | Middlewares específicos do módulo (ex.: `telemetria-auth.middleware.ts`). |
| `test/` | Testes Vitest do módulo. |

Nem todo módulo tem todas as pastas. `auth` e `admin` não têm `services/` próprios; `auditoria` tem um service solto na raiz (`api/auditoria/auditoria-prontuario.service.ts`).

`Backend/core/` guarda o que é compartilhado:

| Pasta | Conteúdo |
| :--- | :--- |
| `core/supabase/supabase.client.ts` | Singleton do Supabase com a service role. |
| `core/middlewares/` | `auth`, `admin` (super admin), `me` (só o próprio perfil), `sessao` (acesso à sessão), `visibilidade` (acesso ao paciente), `rate-limit`, `security-headers`, `query-range` (valida datas e paginação). |
| `core/auth/` | `device-token.ts`, `privilegios.ts` (`hasSuperAdminClaim`, lê só `app_metadata` e a coluna do banco), `sessoes-ativas.service.ts` (logout em todos os dispositivos), `recuperacao.service.ts` (senha). `auth.controller.ts` e `auth.routes.ts` aqui são só re-exports de `api/auth`. |
| `core/websocket/` | Gateway Socket.IO, reconexão e rate limit do socket. |
| `core/events/event-bus.ts` | Barramento de eventos de domínio. |
| `core/security/crypto.service.ts` | AES-256-GCM para CPF e telefone, e `secureLogger` que anonimiza logs. |
| `core/cache/historico.cache.ts` | Cache em memória (TTL de 5 min) do histórico longitudinal. |
| `core/utils/` | `validators.ts` (CPF, CEP, datas), `formatters.ts`, `http-context.ts` (extrai IP e user agent). |
| `core/types/` | Tipos compartilhados (`terapeuta-resumo.ts`). |

### 3.4 Ciclo de vida de um request REST

Exemplo real: `PATCH /api/sessao/:id/finalizar` (`Backend/api/sessao/routes/sessao.routes.ts:836`).

1. **Headers de segurança e CORS.** `securityHeadersMiddleware` e `corsMiddleware` (`Backend/core/middlewares/security-headers.middleware.ts`). Origem fora da lista cai no `corsErrorHandler` com 403.
2. **Corpo JSON.** `express.json` aceita até 512 KB.
3. **Rate limit** (só em rotas sensíveis, `Backend/core/middlewares/rate-limit.middleware.ts`): login 5 tentativas a cada 15 min, `/sessao/parear` 10 a cada 15 min, telemetria 120 por minuto. Estouro devolve 429 com `Retry-After`.
4. **Autenticação.** `authMiddleware` (`Backend/core/middlewares/auth.middleware.ts:43`) lê `Authorization: Bearer <jwt>`, valida com `supabase.auth.getUser(token)`, confere se o token não foi revogado (`SessoesAtivasService.isTokenRevogado`) e põe o usuário em `req.user`. Falha dá 401.
5. **Autorização e contexto.** Depende da rota:
   - `verificarSessaoMiddleware` (`core/middlewares/sessao.middleware.ts:33`): acha a sessão por UUID ou PIN, libera o autor e o super admin, e para os outros exige terapeuta ativo, mesma clínica e vínculo. Injeta `req.contextoSessao` para o controller não buscar de novo.
   - `validarCondutorSessaoMiddleware` (`:155`): só o condutor pode finalizar, cancelar ou mudar status.
   - `verificarVisibilidadePaciente` (`core/middlewares/visibilidade.middleware.ts:26`): mesma regra RN04 para rotas de paciente. 404 se não existe, 403 se não tem vínculo.
   - `adminMiddleware` / `superAdminMiddleware` (`core/middlewares/admin.middleware.ts`, são o mesmo): exige `is_super_admin` lido do banco.
   - `meMiddleware` (`core/middlewares/me.middleware.ts`): o terapeuta só mexe no próprio perfil.
6. **Auditoria de acesso** (rotas de prontuário): `auditoriaProntuarioMiddleware` (`Backend/api/paciente/middlewares/auditoria-prontuario.middleware.ts`) registra em `auditoria_acesso_prontuario` quem viu ou alterou.
7. **Controller.** `SessaoController.finalizar` (`Backend/api/sessao/controllers/sessao.controller.ts`) lê os parâmetros e chama a camada de baixo.
8. **Service.** Regras como concorrência entre terapeutas (`sessao-concorrencia.service.ts`) ou geração do relatório.
9. **Model.** `SessaoModel` (`Backend/api/sessao/models/sessao.model.ts`) executa `supabase.from('sessao')...` ou `supabase.rpc(...)`.
10. **Supabase/Postgres.** Executa com a service role. Triggers ainda podem barrar (ex.: DELETE em `sessao`).
11. **Evento.** O controller emite `sessao:finalizada` no event bus (`sessao.controller.ts:462`). A auditoria grava; o gateway avisa a sala do WebSocket.
12. **Resposta.** Sucesso no envelope `{ data: { sessao: {...} }, message: "..." }` (ex.: `sessao.controller.ts:280`). Erro sai como `{ error: "..." }` com 400, 401, 403, 404, 409, 410, 422 ou 500.

### 3.5 Módulos de `Backend/api/`

**auth** (`api/auth/`). Login, senha e sessões de login. Rotas: `POST /api/auth/login` (com rate limit), `POST /recuperar-senha`, `POST /redefinir-senha`, `PATCH /alterar-senha`, `GET /me`, `POST /refresh`, `POST /logout`, `GET /sessoes`, `POST /logout-all`, `DELETE /sessoes/:id`. Arquivos: `routes/auth.routes.ts`, `controllers/auth.controller.ts`, `models/auth.model.ts`, mais `core/auth/sessoes-ativas.service.ts` e `core/auth/recuperacao.service.ts`.

**terapeuta** (`api/terapeuta/`). Cadastro e perfil. Rotas: `GET /api/terapeuta`, `GET /perfil`, `GET /pacientes`, `GET /:id/pacientes`, `GET /:id`, `POST /` (admin), `PUT|PATCH /:id` (o próprio ou admin), `DELETE /:id` (soft delete), `PATCH /:id/reativar`, `DELETE /:id/hard` (admin). Arquivos: `controllers/terapeuta.controller.ts`, `services/terapeuta.service.ts`, `models/terapeuta.model.ts`.

**paciente** (`api/paciente/`). Prontuário, equipe, histórico e consentimento. Rotas: `GET /api/paciente`, `POST /buscar`, `GET /:id`, `GET /:id/historico`, `GET /:id/historico/jogo/:jogoId`, `POST /`, `PUT|PATCH /:id`, `DELETE /:id` (soft delete), `PATCH /:id/reativar`, `DELETE /:id/hard`, `GET|POST /:id/terapeutas`, `DELETE /:id/terapeutas/:terapeutaId`, `GET /:id/prontuario/exportar`, `GET|POST /:id/consentimento`. Arquivos: `controllers/paciente.controller.ts` (o maior controller), `services/paciente.service.ts`, `services/paciente-historico.service.ts`, `services/paciente-exportar-historico.service.ts`, `models/paciente.model.ts`, `models/historico.model.ts`, `middlewares/auditoria-prontuario.middleware.ts`.

**jogos** (`api/jogos/`). Catálogo e manifesto (Contrato 1). Rotas: `GET /api/jogos` (público), `POST /` (admin), `POST /validar-manifesto`, `GET /:id`, `PATCH|PUT /:id`, `DELETE /:id` (admin), `POST /:id/validar-telemetria`. Arquivos: `controllers/jogo.controller.ts`, `services/jogo.service.ts`, `models/jogo.model.ts`, `validators/manifesto.validator.ts`, `validators/metrica.validator.ts` (RN02: tipo de métrica obrigatório).

**sessao** (`api/sessao/`). O coração do sistema: cria a sessão, gera o PIN, pareia o tablet, controla o estado e monta o resultado. Rotas: `GET /api/sessao`, `GET /codigo-pareamento`, `GET /contexto-sugerido/:pacienteId`, `POST /iniciar`, `POST /parear` (sem JWT, com rate limit), `GET /token/:token`, `GET /:token/status` (sem JWT), `GET /:id`, `GET /:id/exportar`, `PATCH /:id/finalizar`, `DELETE /:id/cancelar`, `PATCH /:id/status`, `GET /:id/resultado`. Arquivos: `controllers/sessao.controller.ts`, `models/sessao.model.ts`, `models/relatorio.model.ts`, `models/gatilho-sensorial.ts` (traduz gatilhos para os códigos que o jogo entende), `dtos/sessao.dto.ts`, e os services `sessao-contexto-dda`, `sessao-token`, `sessao-concorrencia`, `sessao-listar`, `sessao-resultado`, `sessao-exportar`, `sessao-ia-analise`. O `/parear` (`sessao.controller.ts:616`) gera o `device_token`, chama a função `parear_sessao_dispositivo` e devolve o token em claro mais o contexto pré-sessão (Contrato 2) sem IDs de paciente ou terapeuta.

**telemetria** (`api/telemetria/`). Entrada de eventos do jogo pelo REST (alternativa ao WebSocket) e leitura para o painel. Rotas: `POST /api/telemetria` e `POST /lote` (rate limit + `telemetriaAuthMiddleware`), `GET /sessao/:sessaoId`, `GET /sessao/:sessaoId/agregada`. O `telemetriaAuthMiddleware` aceita JWT de terapeuta ou o par `session-token` + `device-token` nos headers (também com prefixo `x-`). Arquivos: `controllers/telemetria.controller.ts`, `services/telemetria.service.ts` (valida RN02 contra o manifesto e devolve `RN02_VIOLACAO`), `services/telemetria-agregacao.service.ts`, `models/telemetria.model.ts`.

**anotacao** (`api/anotacao/`). Anotações clínicas por paciente ou por sessão. Três famílias de rota: genérica (`POST /api/anotacao`, `GET|PATCH|DELETE /:id`, `PATCH /:id/reativar`, `DELETE /:id/hard`), por paciente (`/paciente`, `/paciente/:pacienteId`, `/paciente/:id`, `/paciente/:id/reativar`, `/paciente/:id/hard`) e por sessão (`/sessao`, `/sessao/:sessaoId`, `/sessao/:id`, `/sessao/:id/reativar`, `/sessao/:id/hard`). Os middlewares `resolverContexto*` (`middlewares/anotacao-contexto.middleware.ts`) descobrem o paciente antes de `verificarVisibilidadePaciente`. Arquivos: `controllers/anotacao-paciente.controller.ts`, `controllers/anotacao-sessao.controller.ts`, `services/anotacao.service.ts`, `models/anotacao.model.ts`.

**auditoria** (`api/auditoria/`). Leitura das trilhas e gravação vinda dos eventos. Rotas (super admin): `GET /api/auditoria/prontuario`, `GET /estatisticas`, `GET /sessao/:sessaoId`, `GET /`, `GET /vinculo`. Qualquer autenticado: `POST /` e `POST /evento`. Arquivos: `controllers/auditoria.controller.ts`, `services/auditoria.service.ts`, `models/auditoria.model.ts`, `listeners/auditoria.listener.ts`, `auditoria-prontuario.service.ts`.

**admin** (`api/admin/`). Painel do super admin. Todas as rotas passam por `authMiddleware` + `superAdminMiddleware` (`admin.routes.ts:16`). Rotas, aceitas no singular e no plural: `GET|POST /api/admin/clinicas`, `GET|PATCH /clinicas/:id`, `PATCH /clinicas/:id/ativar|reativar|desativar`, o mesmo para `/terapeutas`, e `GET /auditoria`, `/auditoria/estatisticas`, `/auditoria/sessao/:sessaoId`, `/auditoria/instituicao/:clinicaId`. Arquivos: `controllers/admin.controller.ts`, `services/admin.service.ts`.

### 3.6 Gateway WebSocket

Arquivos: `Backend/core/websocket/sessao.gateway.ts` (cerca de 1.460 linhas), `sessao.reconnection.ts` e `socket.limiter.ts`. Namespace: `/sessao`. Cada sessão vira uma sala `session_<PIN>`.

**Papéis** (`sessao.gateway.ts:17`):

| Papel | Quem é | Como se autentica |
| :--- | :--- | :--- |
| `terapeuta` | Quem conduz a sessão (autor) ou um super admin | JWT em `handshake.auth.token` |
| `observador_equipe` | Outro terapeuta com vínculo ativo com o paciente (RN04) | JWT em `handshake.auth.token` |
| `dispositivo` | O tablet com o jogo | Sem JWT. Envia `handshake.auth.device_token` (o token recebido no `/parear`) |

Como o papel é decidido:

1. Na conexão, `autenticarHandshake` (`:329`) valida o JWT, se houver, com `supabase.auth.getUser`. JWT inválido recusa a conexão (`NAO_AUTORIZADO`). Sem JWT, o socket segue anônimo.
2. No evento `entrar_sessao` (ou `entrar_sala`), o servidor decide o papel (`:504` em diante), **nunca pelo payload**:
   - Sem JWT: só pode ser `dispositivo`, e o `device_token` precisa conferir com o hash em `sessao_credencial_dispositivo` (`SessaoModel.validarDeviceToken`). Erros: `DEVICE_TOKEN_AUSENTE`, `DEVICE_TOKEN_INVALIDO`.
   - Com JWT do autor ou super admin: `terapeuta` (ou `observador_equipe`, se pedir).
   - Com JWT de outro terapeuta: `observador_equipe`, se `PacienteModel.possuiAcessoClinico` confirmar o vínculo. Senão, `PERMISSAO_NEGADA`.
   - Conta de terapeuta pedindo para ser `dispositivo` é recusada.
3. O socket entra na sala e recebe `sessao_conectada`. O dispositivo também recebe `contexto_dda_inicial` antes de qualquer telemetria (RN03).

**Eventos principais que o servidor escuta:**

| Evento | Quem envia | O que faz |
| :--- | :--- | :--- |
| `entrar_sessao` / `entrar_sala` | todos | Autoriza e entra na sala. Responde por ack com `{ sucesso, role }`. |
| `ping_presenca` | dispositivo | Atualiza heartbeat, latência, bateria e sinal. Responde `pong_presenca`. |
| `sessao:telemetria` / `telemetria` | dispositivo | Evento avulso. Ack imediato e gravação assíncrona pelo callback. |
| `sessao:telemetria_lote` | dispositivo | Lote com `id_evento`. Ack **depois** de gravar (ver abaixo). |
| `sessao:comando` (e os aliases `comando_jogo`, `enviar_comando`, `comando_clinico`) | terapeuta | Comandos `pausar_jogo`, `retomar_jogo`, `ajustar_dificuldade_dda`, `solicitar_encerramento`. Observador é barrado. |
| `finalizar_sessao` | terapeuta | Encerra pela sala. |
| `disconnect` | todos | Marca presença offline e abre a janela de reconexão. |

**Eventos que o servidor emite para a sala:** `dispositivo_conectado`, `dispositivo_reconectado`, `dispositivo_desconectado`, `sessao:alerta_conexao`, `equipe_presenca_atualizada`, `sessao:telemetria` / `telemetria_recebida`, `sessao:comando` / `comando_jogo`, `sessao_finalizada`, além de erros (`erro_sessao`, `erro_telemetria`, `erro_comando`, `erro_rate_limit`).

**Comandos e banco.** `pausar_jogo` e `retomar_jogo` também mudam `status_sessao` para `pausada` ou `em_andamento` (`sessao.gateway.ts:1355-1367`). `ajustar_dificuldade_dda` gera um evento de auditoria `intervencao_dda` (`:1322`).

**Presença e heartbeat.** O gateway guarda um `Map` de presença por PIN (`presencas`, `:212`) com `conectado`, `ultimo_heartbeat`, latência, bateria e sinal. O REST consulta essa presença por um callback registrado em `SessaoController.registrarCallbackPresenca` (`:284`).

**Reconexão de 60 segundos** (`sessao.reconnection.ts`). Quando o dispositivo cai, `registrarDesconexao` abre uma janela de 60 s (`janelaToleranciaMs = 60_000`, `:53`) e avisa a sala com `sessao:alerta_conexao`. Se o tablet volta dentro do prazo, `registrarReconexao` cancela o timer e a sala recebe `dispositivo_reconectado` com o tempo offline. Se o prazo vence com a sessão em `em_andamento` ou `pausada`, o status vira `interrompida_por_queda` no banco (`sessao.reconnection.ts:169`) e a sala é avisada.

**Rate limit do socket** (`socket.limiter.ts`). Antes de qualquer handler, `socket.use` chama `verificarLimite(socket.id, evento)`: no máximo 20 eventos por segundo por socket e por tipo de evento. Acima disso o evento é descartado e o cliente recebe `erro_rate_limit`.

**Telemetria em lote: `sessao:telemetria_lote`** (`sessao.gateway.ts:1044`). Payload `{ eventos: [...] }`, de 1 a 100 itens.

1. Só aceita socket com papel `dispositivo` já dentro da sala.
2. Cada evento precisa de `id_evento` (até 64 caracteres). Repetidos no mesmo lote são ignorados.
3. Valida o formato de cada evento. Os inválidos vão para `recusados` com um código.
4. Chama o callback registrado no `server.ts`, que executa `TelemetriaService.persistirLoteIdempotente`. Ali a sessão é conferida (existe, está ativa) e cada métrica é validada contra o manifesto do jogo (RN02). Depois o model faz o `upsert` idempotente.
5. Só então responde o ack: `{ sucesso, aceitos: [id_evento...], recusados: [{ id_evento, codigo, motivo }] }`. Se a gravação falhar, os eventos voltam como `ERRO_PERSISTENCIA` e o jogo pode reenviar com o mesmo `id_evento` sem duplicar.
6. Os aceitos são difundidos para a sala (o painel do terapeuta vê em tempo real).

A diferença para o evento avulso `sessao:telemetria` é essa: no avulso o ack sai antes de gravar; no lote, depois.

### 3.7 Event bus e auditoria

`Backend/core/events/event-bus.ts` define `InTeaEventBus`, uma extensão tipada do `EventEmitter` do Node, e exporta o singleton `eventBus`. Métodos: `emitir` (síncrono), `emitirAsync` (espera os ouvintes, sem propagar erro deles) e `ouvir`.

A ideia: o controller faz o trabalho principal e só avisa "aconteceu X". Quem grava auditoria ou avisa o WebSocket escuta, sem o controller precisar conhecer essas peças.

| Evento | Quem emite | Quem escuta |
| :--- | :--- | :--- |
| `sessao:finalizada` | `SessaoController` (`sessao.controller.ts:462`) | `auditoria.listener.ts` grava em `auditoria_sessao`; `sessao.gateway.ts:289` avisa a sala |
| `sessao:cancelada` | `SessaoController` (`:590`) | listener de auditoria; gateway (`:292`) |
| `sessao:pareada` | `SessaoController` (`:770`) | listener de auditoria |
| `vinculo:criado` / `vinculo:removido` | `PacienteController` (`paciente.controller.ts:724`, `:815`) | listener grava em `auditoria_vinculo_acesso` |
| `auditoria:evento` | Controllers de auth, admin, terapeuta, paciente, jogos, anotação e sessão; `sessao-exportar.service.ts`; `auditoria-prontuario.service.ts` | listener grava em `auditoria_evento` (`registrarEventoUnificadoSilencioso`) |

Os ouvintes ficam em `Backend/api/auditoria/listeners/auditoria.listener.ts` e chamam `AuditoriaService.registrarSilencioso`, `registrarVinculoSilencioso` e `registrarEventoUnificadoSilencioso`. "Silencioso" quer dizer que falha na auditoria só loga; não derruba o request que já respondeu.

A auditoria de acesso ao prontuário é um caminho separado: o `auditoriaProntuarioMiddleware` grava direto em `auditoria_acesso_prontuario` durante o request.

### 3.8 Testes

- Onde: dentro de cada módulo, em `Backend/api/<modulo>/test/`, e no core em `Backend/core/test/`, `Backend/core/middlewares/test/`, `Backend/core/auth/test/` e `Backend/core/security/test/`.
- Quantos: 59 arquivos `*.test.ts`.
- Configuração: `Backend/vitest.config.ts` (exclui `dist/` e `node_modules/`).
- Como rodar: `cd Backend && npm test` (executa `vitest run`, sem modo watch). Typecheck separado: `npm run typecheck`.
- Testes recentes da Fase 2 do protocolo: `Backend/api/sessao/test/protocolo_jogo_fase2.test.ts`, `Backend/core/test/sessao.gateway.test.ts`, `Backend/api/telemetria/test/telemetria_auth_ratelimit.test.ts`.

---

## 4. InTEA — Frontend

Esta seção descreve o código em `Frontend/`. Quando o `docs/architecture.md` diz uma coisa e o código diz outra, vale o código. As divergências encontradas estão marcadas como **Divergência**.

### 4.1 Stack e como rodar

| Peça | Versão (package.json) | Onde aparece |
| :--- | :--- | :--- |
| Vite | `^7.3.1` | `Frontend/vite.config.ts` |
| React / React DOM | `^19.2.4` | `Frontend/src/main.tsx` |
| React Router | `react-router-dom ^7.13.1` | `Frontend/src/routes/index.tsx` |
| Zustand | `^5.0.11` | `src/features/*/store/` |
| Tailwind CSS v4 | `tailwindcss ^4.2.1` + `@tailwindcss/vite` | `vite.config.ts`, `src/styles/index.css` |
| Componentes base | `radix-ui`, `shadcn` (dev), `lucide-react`, `sonner` (toasts) | `src/shared/components/ui/` |
| Socket.IO | `socket.io-client ^4.8.4` | `src/core/web.socket.ts` |
| Testes | `vitest ^5`, `@testing-library/react`, `happy-dom` | `vite.config.ts` (bloco `test`) |

**Cliente Supabase:** não encontrado no código. O pacote `@supabase/supabase-js` não está no `package.json` e nenhum arquivo de `src/` chama `createClient`. O `.env.example` declara `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`, mas o front não usa essas variáveis. Todo acesso a dados passa pela API do backend. A única menção ao Supabase é a leitura do token de recuperação de senha na URL, em `src/features/autenticacao/pages/RedefinirSenhaPage.tsx:39`.

**Também não há axios.** O cliente HTTP é próprio e usa `fetch` (ver 4.4).

Scripts do `Frontend/package.json`:

| Script | Comando | Para que serve |
| :--- | :--- | :--- |
| `npm run dev` | `vite` | Servidor de desenvolvimento na porta 5173. É um watcher: rode em background. |
| `npm run build` | `tsc && vite build` | Checa tipos e gera o bundle. |
| `npm run typecheck` | `tsc -p tsconfig.app.json --noEmit` | Só a checagem de tipos. |
| `npm run preview` | `vite preview` | Serve o build. |
| `npm test` | `vitest run` | Roda os testes uma vez e sai. |
| `npm run doctor` | `npx react-doctor@latest` | Diagnóstico externo do React. |

Variáveis de ambiente (`Frontend/.env.example`):

- `VITE_API_URL` (padrão `http://localhost:3000/api`): base das chamadas REST.
- `VITE_WS_URL` (padrão `http://localhost:3000`): servidor Socket.IO.
- `VITE_USE_MOCK_DATA` (`true` no exemplo): liga os dados falsos de `bdmock.ts` e desliga a API. Para testar contra o backend real, use `false`.

O `vite.config.ts` também tem um proxy de `/api` e `/socket.io` para `VITE_BACKEND_PROXY_TARGET` (padrão `http://localhost:3000`) e o alias `@` → `src/`.

### 4.2 Estrutura de pastas

```
Frontend/src/
├── main.tsx            monta <App /> e importa styles/index.css
├── App.tsx             BrowserRouter + ThemeProvider + ErrorBoundary + <Routes />
├── routes/             index.tsx (todas as rotas e ProtectedRoute), admin.routes.tsx (SuperAdminGuard)
├── layout/             SidebarLayout.tsx, FocusLayout.tsx e components/ (sidebar, nav, OverlayNotificacoes)
├── core/
│   ├── api/            http-client.ts (instância `http`), endpoints.ts (todas as URLs REST)
│   ├── auth/           token-storage.ts (onde os tokens ficam)
│   ├── web.socket.ts   SessionSocketManager + hook useSessionSocket
│   └── websocket/      web.socket.ts (só reexporta ../web.socket)
├── shared/
│   ├── components/ui/  componentes shadcn/Radix (button, dialog, select, sidebar, skeleton...)
│   ├── components/     AvatarClinico.tsx, ErrorBoundary.tsx
│   ├── utils/request.ts  createHttpClient: fetch, timeout, Authorization, CSRF, refresh em 401
│   ├── lib/utils.ts    helper `cn` (clsx + tailwind-merge)
│   ├── providers/      theme-provider.tsx
│   ├── hooks/          use-mobile.ts
│   └── types/          tipos comuns de API e auth
├── features/           um módulo por domínio (ver abaixo)
└── styles/index.css    Tailwind v4 e tokens de tema
```

Cada feature segue, quando precisa, o padrão:

```
src/features/<modulo>/
├── components/   peças visuais da feature (recebem props e callbacks)
├── pages/        páginas ligadas a rotas; orquestram services, stores e navegação
├── services/     chamadas REST (usam `http` e `ENDPOINTS`)
├── store/        store Zustand da feature
├── types/        tipos TS e bdmock.ts (dados falsos usados quando VITE_USE_MOCK_DATA=true)
├── hooks/        hooks específicos
├── __test__/     testes Vitest
└── index.ts      barrel: o que a feature exporta para fora
```

Features existentes: `admin`, `anotacao`, `autenticacao`, `configuracoes`, `jogos`, `paciente`, `painel`, `sessao`, `terapeuta`.

Restos de nomes antigos que só reexportam (não edite neles): `sessao/services/sessaoService.ts`, `configuracoes/store/settingsStore.ts`, `core/websocket/web.socket.ts`. Há ainda arquivos duplicados de tipos (`jogos/types.ts` e `jogos/types/`, `sessao/types.ts` e `sessao/types/`) e de service (`jogos/services/jogosService.ts` e `jogos.service.ts`).

### 4.3 Rotas e páginas

Tudo está em `Frontend/src/routes/index.tsx`. Rotas em inglês (`/patients`, `/games`, `/settings`, `/reset-password`) são apelidos das versões em português.

| Rota | Página | Para que serve |
| :--- | :--- | :--- |
| `/` | (redireciona) | Vai para `/login`. |
| `/login` | `features/autenticacao/pages/LoginPage.tsx` | Login e pedido de recuperação de senha. |
| `/cadastro` | `features/autenticacao/pages/CadastroPage.tsx` | Cadastro de terapeuta. |
| `/redefinir-senha`, `/reset-password` | `features/autenticacao/pages/RedefinirSenhaPage.tsx` | Nova senha a partir do token do e-mail. |
| `/painel` | `features/painel/pages/PainelPage.tsx` | Dashboard: métricas, sessões recentes, alertas, sessão ativa. |
| `/pacientes`, `/patients` | `features/paciente/pages/PacientesPage.tsx` | Pacientes vinculados ao terapeuta. |
| `/pacientes/:id` | `features/paciente/pages/PerfilPacientePage.tsx` | Prontuário: dados, equipe, sessões, anotações. |
| `/pacientes/:id/historico` | `features/paciente/pages/HistoricoPacientePage.tsx` | Histórico evolutivo (geral e por jogo). |
| `/jogos`, `/games` | `features/jogos/pages/BibliotecaJogosPage.tsx` | Biblioteca de jogos; abre a pré-sessão. |
| `/historico` | `features/sessao/pages/HistoricoSessoesPage.tsx` | Lista de sessões do terapeuta. |
| `/configuracoes`, `/settings` | `features/configuracoes/pages/settingsPage.tsx` | Perfil, senha, aparência, inativar conta. |
| `/pacientes/todos` | `features/paciente/pages/TodosPacientesPage.tsx` | (SuperAdmin) todos os pacientes da clínica. |
| `/pacientes/cadastrar` | `features/paciente/pages/FormularioPacientePage.tsx` | (SuperAdmin) cadastro de paciente. |
| `/pacientes/:id/editar` | `features/paciente/pages/FormularioPacientePage.tsx` | (SuperAdmin) edição de paciente. |
| `/admin/auditoria` | `features/admin/pages/AuditoriaAdminPage.tsx` | (SuperAdmin) trilha de auditoria. |
| `/sessao/:id/monitoramento` | `features/sessao/pages/CockpitSessaoPage.tsx` | Cockpit da sessão ao vivo. |
| `/sessao/:id/resultado` | `features/sessao/pages/ResultadoSessaoPage.tsx` | Resultado e relatório da sessão. |
| `*` | (redireciona) | Qualquer rota desconhecida vai para `/login`. |

Os layouts: as rotas de gestão ficam dentro de `layout/SidebarLayout.tsx` (sidebar e o `<ModalPreSessao />` global, `SidebarLayout.tsx:105`). O cockpit e o resultado ficam em `layout/FocusLayout.tsx`, sem sidebar.

`features/painel/pages/dashboardPage.tsx` existe e é exportado como `DashboardPage`, mas nenhuma rota usa. `AdminRoutes` em `routes/admin.routes.tsx:88` também não é usado pelo roteador principal.

**Como a proteção funciona**

1. `ProtectedRoute` (`routes/index.tsx:25`) envolve todas as rotas internas.
2. Ele lê `isAuthenticated` e `sessaoValidadaServidor` da `useAuthStore`.
3. Sem `isAuthenticated`, redireciona para `/login`.
4. Se está autenticado mas a sessão ainda não foi validada (caso típico depois de recarregar a página, porque `sessaoValidadaServidor` não é persistido), chama `carregarUsuario()`, que faz `GET /auth/me`. Enquanto isso mostra "Verificando sessão clínica...".
5. Se a validação falha, volta para `/login`.
6. Também chama `useSessionPersistence()` (`routes/index.tsx:32`) para restaurar uma sessão clínica em andamento.

`SuperAdminGuard` (`routes/admin.routes.tsx:24`) repete a validação e depois exige `user.is_super_admin === true` (ou `role === "super_admin"`). Quem não é admin vai para `/painel`. Isso é só controle de tela: a autorização de verdade é do backend, que lê `public.terapeuta.is_super_admin`.

### 4.4 Autenticação no front

**Login.** `LoginPage.tsx:67` chama `login()` da `useAuthStore`. A store (`features/autenticacao/store/authStore.ts:90`) chama `authService.login`, que faz `POST /auth/login` (`features/autenticacao/services/auth.service.ts:64`). Se a resposta não trouxer o usuário, a store busca em `GET /auth/me`. Depois do sucesso, a página navega para `/painel`.

**Onde o token fica.** Em `sessionStorage`, não em `localStorage`.

- `core/auth/token-storage.ts` guarda `access_token`, `refresh_token`, `token_type` e `expires_in` na chave `intea:auth-tokens` (`token-storage.ts:3`). `setTokens` ainda apaga chaves antigas do `localStorage`.
- A `useAuthStore` usa o middleware `persist` com `sessionStorage` na chave `intea:auth-store`, mas só salva `user` e `isAuthenticated` (`authStore.ts:218-224`). Os tokens não vão nesse JSON.
- Consequência: fechar a aba encerra a sessão.

**Divergência:** `docs/architecture.md` (linhas 444, 464 e 695) fala em `localStorage`. O código usa `sessionStorage`.

**Como o token vai nos requests.** `core/api/http-client.ts:145` cria a instância `http` com `createHttpClient` (`shared/utils/request.ts`). Não há interceptors no estilo axios: o próprio cliente faz o trabalho a cada chamada.

- Lê o token com `tokenStorage.getAccessToken()` e põe `Authorization: Bearer <token>` (`request.ts:578`).
- Envia o cabeçalho `X-CSRF-Token` quando tem um token CSRF em memória (`request.ts:30` e `:582`).
- Timeout de 15 s (`http-client.ts:13`).
- Em `401`, chama `renovarAccessToken()` (`http-client.ts:92`): `POST /auth/refresh` com o `refresh_token`, salva os novos tokens e repete a requisição. Chamadas simultâneas dividem a mesma renovação, porque o refresh token é rotativo.
- Se a renovação falha, `tratarFalhaAutenticacao()` (`http-client.ts:101`) limpa tokens, rascunhos, timer e sessão ativa do `sessionStorage`, limpa a store e manda para `/login`.

**Modo mock.** `withFallback` e `safeRequest` (`http-client.ts:179` e `:252`) decidem entre API e `bdmock.ts`. Com `VITE_USE_MOCK_DATA=true`, nenhum request sai do navegador. Com `false`, erros da API são propagados sem misturar mock.

**No socket.** `SessionSocketManager.conectar()` (`core/web.socket.ts:360`) passa o token no handshake por callback: `auth: (cb) => cb({ token })`. O callback roda a cada (re)conexão, então pega sempre o token mais recente do `tokenStorage`.

**Logout.** `authStore.logout` chama `POST /auth/logout`, desconecta o socket (`authStore.ts:195`) e `limparSessao()` zera as stores de sessão e pacientes e apaga rascunhos de anotação.

### 4.5 Estado global (Zustand)

| Store | Arquivo | O que guarda | Persistência | Quem usa |
| :--- | :--- | :--- | :--- | :--- |
| `useAuthStore` | `features/autenticacao/store/authStore.ts` | `user`, `tokens`, `isAuthenticated`, `sessaoValidadaServidor`, `loading`, `error`; ações `login`, `logout`, `refresh`, `carregarUsuario`, `limparSessao`. | `sessionStorage` (`intea:auth-store`), só `user` e `isAuthenticated`. | Rotas protegidas, `LoginPage`, `useAuth`, `http-client` (sincroniza tokens), socket, `settingsPage`, componentes de equipe e anotação. |
| `useSessionStore` | `features/sessao/store/sessionStore.ts` | Máquina de estado da sessão: `status`, `config` (jogo, paciente, contexto DDA), `pareamento` (PIN, dispositivo), `isModalAberto`, `isPausado`, `nivelDdaAtual` (começa em 3, `NIVEL_DDA_INICIAL`), `sessaoId`, datas, anotações, tempo de pausa. | Nenhuma no Zustand. A restauração usa `sessionStorage` (`intea_active_session`) via `useSessionPersistence`. | `ModalPreSessao`, `CockpitSessaoPage`, `SidebarLayout`, `PainelPage`, `BibliotecaJogosPage`, `PerfilPacientePage`, `HistoricoPacientePage`, `CardSessaoAtiva`, `CardSessaoTimer`. |
| `usePatientsStore` | `features/paciente/store/paciente.store.ts` | Dicionário `patients`, `selectedPatientId`, filtros (`searchTerm`, `categoryFilter`, `statusFilter`, `sortOrder`), `fetchPatients()` e seletores. Em mock/teste já nasce com `PATIENTS_DICTIONARY`. | Nenhuma. | `PacientesPage`, `ListaPacientes`, `DialogDetalhesPaciente`, `FormularioPacientePage`, `PainelPage`, `ModalPreSessao`. |
| `useSettingStore` | `features/configuracoes/store/configuracoesStore.ts` | `settings` (`theme`, `language`, `autoDelete`) e `updateSetting`. | `localStorage` (`app:preferences`). | `ConfiguracaoAparencia.tsx`. |

Ações da `useSessionStore` na ordem do fluxo: `abrirModalPreSessao` → `selecionarJogo` / `selecionarPaciente` → `configurarParametros` → `iniciarPareamento` → `confirmarConexaoDispositivo` → `iniciarIntervencao` → `pausarSessao` / `retomarSessao` / `ajustarDda` → `finalizarSessao` ou `cancelarSessao` → `reset`.

### 4.6 Comunicação com o backend

**REST.** Todas as URLs estão em `core/api/endpoints.ts`. Cada feature tem um service que usa `http` + `ENDPOINTS`:

| Service | Métodos |
| :--- | :--- |
| `autenticacao/services/auth.service.ts` | `login`, `logout`, `refresh`, `obterUsuarioAtual`, `alterarSenha`, `solicitarRecuperacaoSenha`, `redefinirSenha` |
| `paciente/services/paciente.service.ts` | `listar`, `buscarPorId`, `criar`, `atualizar`, `inativar`, `reativar`, `listarTerapeutas`, `listarTerapeutasVinculados`, `vincularTerapeuta`, `desvincularTerapeuta`, `buscarHistorico`, `buscarHistoricoGeral`, `buscarHistoricoJogo` |
| `sessao/services/sessao.service.ts` | `gerarCodigoPareamento`, `iniciarSessao`, `buscarPorId`, `buscarPorToken`, `obterContextoSugerido`, `consultarStatusPorPin`, `atualizarStatus`, `finalizarSessao`/`finalizar`, `cancelarSessao`, `obterResultado`/`buscarResultado`, `exportarRelatorio`, `listar` |
| `jogos/services/jogos.service.ts` | `listar`, `buscarPorId`, `obterManifesto` |
| `anotacao/services/anotacao.service.ts` | `criar`, `atualizar`, `buscarPorId`, `listarPorPaciente`, `listarPorSessao`, `inativar`, `reativar`, `deletarHard` |
| `painel/services/dashboard.service.ts` | `obterMetricas`, `listarSessoesRecentes`, `listarAtividadesRecentes`, `listarAlertas`, `marcarAlertaLido` |
| `terapeuta/services/terapeuta.service.ts` | `listar`, `buscarPorId`, `criar`, `atualizar`, `inativar`, `reativar` |
| `admin/services/auditoriaAdmin.service.ts`, `clinicaAdmin.service.ts` | `listar`, `buscarEstatisticas`; `listar` (clínicas) |
| `configuracoes/services/configuracoes.service.ts` | `obter`, `atualizar`, `resetar` |

Atenção à RN05 (proibido hard delete): `anotacao.service.ts:277` ainda tem `deletarHard`, que chama `DELETE /anotacao/:id/hard`, e `endpoints.ts` declara `HARD_DELETE` para terapeuta, paciente e anotação. Nenhuma tela chama `deletarHard`, mas o código existe.

**Socket da sessão ao vivo** (`core/web.socket.ts`)

- `SessionSocketManager` é um singleton (`getInstance()`). Ele guarda o socket, o status da conexão, o papel (`terapeuta`, `observador_equipe`, `dispositivo`), o dispositivo pareado e o último erro.
- URL: `getSocketUrl()` (`web.socket.ts:214`) usa `VITE_WS_URL`, senão `VITE_API_URL` sem o `/api`, senão `http://localhost:3000`.
- Reconexão: até 10 tentativas, atraso de 1 s a 10 s, transportes `websocket` e `polling`.
- Hook `useSessionSocket({ sessionToken, autoConnect, leaveOnUnmount, on... })` conecta, entra na sala e registra os callbacks com limpeza no desmonte.

Eventos que o front **emite**:

| Evento | Quando | Onde |
| :--- | :--- | :--- |
| `entrar_sala` `{ sessionToken }` | Ao conectar ou ao chamar `entrarSala` | `web.socket.ts:411` |
| `sair_sala` `{ sessionToken }` | Ao sair do cockpit/modal | `sairSala` |
| `sessao:comando` (com ack) | Pausar, retomar, ajustar DDA. Tipos: `"pausar" \| "retomar" \| "ajustar_dda"` (`web.socket.ts:109`). Timeout de 5 s; sem socket devolve `SOCKET_DESCONECTADO`. | `enviarComando` |
| `ping_presenca` | Checagem de presença | `enviarPingPresenca` |
| `finalizar_sessao` `{ session_token }` | Definido em `finalizarSessaoRemota`, mas nenhuma tela chama | — |

Eventos que o front **escuta**: `connect`, `disconnect`, `connect_error`, `sessao_conectada`, `dispositivo_conectado`, `dispositivo_desconectado`, `dispositivo_reconectado`, `sessao:alerta_conexao`, `sessao_interrompida` / `sessao:interrompida`, `sessao_finalizada`, `erro_sessao`, `erro_comando`, `telemetria` / `sessao:telemetria` / `telemetria_recebida` e `pong_presenca` (`web.socket.ts:406-630`). Para traduzir erros em texto para o terapeuta existem `traduzirErroSessao` e `traduzirErroComando`.

**Telemetria ao vivo.** `features/sessao/hooks/useLiveTelemetry.ts` se inscreve em `manager.onTelemetria` (`:230`) e mantém as métricas e um histórico com limite de pontos (`maxPontosHistorico`) em estado local do hook. A telemetria não passa por store global. O cockpit repassa `metricas` e `historico` para `components/telemetria/TelemetriaCards.tsx` e `TelemetriaChart.tsx`.

**Timer clínico.** `features/sessao/hooks/useClinicalTimer.ts` recebe `{ sessaoId, ativo, isPausado, dataHoraInicioInicial, ... }`. Ele grava início e pausas em `sessionStorage` (chaves `intea_clinical_timer_*`), então o tempo sobrevive a recarregar a página e a aba em segundo plano. O cockpit passa `isPausado` da store (`CockpitSessaoPage.tsx:64` e `:352-355`); sem isso o relógio continuaria contando com a sessão pausada.

**Outros hooks da sessão**

- `useSessionSync.ts`: usado pelo modal. Liga `useSessionSocket` à store (dispositivo conectado/desconectado, erros).
- `useSessionPersistence.ts`: salva/restaura a sessão ativa (`intea_active_session`) e volta a entrar na sala do socket depois de recarregar.
- `useRelatorioExport.ts`: exportação do relatório na tela de resultado.

### 4.7 Fluxo do terapeuta passo a passo

1. **Login.** `features/autenticacao/pages/LoginPage.tsx` → `useAuthStore.login` → `POST /auth/login` → tokens no `sessionStorage` → `navigate("/painel")`.
2. **Lista de pacientes.** `features/paciente/pages/PacientesPage.tsx` chama `fetchPatients` da `usePatientsStore` (`PacientesPage.tsx:30`) e mostra `components/ConteudoPacientes.tsx` / `ListaPacientes.tsx`. Clicar num paciente leva a `/pacientes/:id` (`PacientesPage.tsx:68`).
3. **Prontuário.** `features/paciente/pages/PerfilPacientePage.tsx` busca o paciente (`pacienteService.buscarPorId`), as sessões (`sessaoService.listar`) e a equipe (`listarTerapeutasVinculados`). Mostra `PainelEquipeMultidisciplinar`, `LinhaDoTempoSessoes` e `anotacao/components/GerenciadorAnotacoesProntuario.tsx`. O botão de nova sessão chama `abrirModalPreSessao()` (`PerfilPacientePage.tsx:330`). A pré-sessão também abre pelo painel, pela biblioteca de jogos, pelo histórico do paciente e pela sidebar.
4. **Modal de pré-sessão.** `features/sessao/components/ModalPreSessao.tsx`, montado uma vez em `SidebarLayout.tsx:105` e aberto pela store (`isModalAberto`).
   - Escolhe jogo e paciente. Sem paciente, é modo livre (`paciente_id = null`, sem contexto DDA, RN01).
   - Busca uma sugestão de contexto: `sessaoService.obterContextoSugerido(pacienteId)` → `GET /sessao/contexto-sugerido/:pacienteId` (`ModalPreSessao.tsx:180`).
   - O contexto DDA é preenchido em `components/FormularioContextoDDA.tsx`: nível de estresse inicial, gatilhos sensoriais a evitar e objetivo clínico. Os gatilhos são códigos fixos (`FormularioContextoDDA.tsx:29-34`): `som_alto`, `luz_piscante`, `pressao_tempo`, `mudanca_brusca`, `estimulo_visual_excessivo`, `vibracao`. O padrão inicial é `["som_alto", "luz_piscante"]`.
   - PIN de pareamento: `sessaoService.gerarCodigoPareamento()` → `GET /sessao/codigo-pareamento`, seguido de `iniciarSessao` → `POST /sessao/iniciar` com `jogo_id`, `paciente_id`, `modo_sessao`, `codigo_pareamento`, `nivel_estresse_inicial`, `gatilhos_sensoriais_evitar`, `objetivo_clinico` e `contexto_dda_json` (`ModalPreSessao.tsx:267-293`). O PIN vai para a store com `iniciarPareamento`.
   - O modal escuta o socket via `useSessionSync` (`ModalPreSessao.tsx:93`). Quando chega `dispositivo_conectado`, a store passa para pareado.
   - "Iniciar jogo" (`handleIniciarJogo`, `ModalPreSessao.tsx:321`): se a sessão ainda não existe, cria com `status_sessao: "em_andamento"`; se já existe, `PATCH /sessao/:id/status`. Depois `iniciarIntervencao()`, fecha o modal e navega para `/sessao/:id/monitoramento`.
5. **Cockpit ao vivo.** `features/sessao/pages/CockpitSessaoPage.tsx`.
   - Ao abrir, sincroniza com o backend: `buscarPorId(id)` e, se falhar, `buscarPorToken(id)` (`:209-211`). Sessão já finalizada redireciona para o resultado.
   - Conecta o socket com `useSessionSocket({ sessionToken: pinSessao, leaveOnUnmount: true, ... })` (`:174`).
   - Mostra telemetria (`useLiveTelemetry`, `TelemetriaCards`, `TelemetriaChart`), estado do tablet (`TabletDiagnosticCard`) e o timer (`useClinicalTimer` com `isPausado`).
   - `components/ControlesClinicos.tsx` só recebe callbacks (`onPausar`, `onRetomar`, `onAjustarDda`, `onAbrirModalFinalizar`, `onAbrirAnotacoes`). A página faz o trabalho:
     - Pausar: `enviarComando({ tipo: "pausar" })` pelo socket e `sessaoService.atualizarStatus(id, "pausada")` pelo REST (`:374-388`).
     - Retomar: `tipo: "retomar"` e `atualizarStatus(id, "em_andamento")`.
     - Ajustar DDA: `tipo: "ajustar_dda"` e `ajustarDda(nivel)` na store.
   - Anotação durante a sessão: `components/ModalAnotacaoSessaoAtiva.tsx`.
   - Finalizar: `components/ModalFinalizarSessao.tsx` → `sessaoService.finalizar(id, anotacoes)` → `PATCH /sessao/:id/finalizar` → `finalizarSessao` na store → navega para `/sessao/:id/resultado` (ou `/games` no modo livre).
6. **Resultado/relatório.** `features/sessao/pages/ResultadoSessaoPage.tsx` chama `sessaoService.buscarResultado` (`:261`) e monta `components/resultado/`: `MetricasConsolidadasCards`, `GraficoEvolutivoResultado`, `PainelInsightsIA`, `BlocoAnotacoesClinicas` e `BotaoExportarRelatorio` (com `useRelatorioExport`).

### 4.8 Módulos restantes

**admin.** `features/admin/pages/AuditoriaAdminPage.tsx` lista a trilha de auditoria e estatísticas (`auditoriaAdminService.listar`, `buscarEstatisticas` → `/admin/auditoria`). A tabela é `components/TabelaAuditoria.tsx`. `clinicaAdmin.service.ts` lista clínicas para o formulário de paciente. Só SuperAdmin entra.

**anotacao.** Não tem página própria. `components/GerenciadorAnotacoesProntuario.tsx` aparece no prontuário e usa `CardAnotacaoClinica` e `FiltrosAnotacoesClinicas`. O hook `hooks/useAnotacaoDraft.ts` guarda rascunhos no `sessionStorage` (prefixos `intea_anotacao_draft_` e `draft_anotacao_sessao_`), que o logout apaga.

**autenticacao.** Login, cadastro e redefinição de senha, mais a `useAuthStore` e o hook `useAuth` (fachada fina sobre a store).

**configuracoes.** `pages/settingsPage.tsx` edita o perfil (`terapeutaService.atualizar`), troca a senha (`authService.alterarSenha`), inativa a conta (`terapeutaService.inativar`) e a aparência (`sections/ConfiguracaoAparencia.tsx` com `useSettingStore`).

**jogos.** `pages/BibliotecaJogosPage.tsx` lista jogos (`jogosService.listar`), filtra (`JogosFiltros`) e mostra `JogoCard`. Escolher um jogo chama `abrirModalPreSessao({ id, titulo })`. A página também importa `sessaoService.iniciarSessao` (`:147`) para começar sessão direto dali.

**paciente.** Além da lista e do prontuário: `HistoricoPacientePage.tsx` com gráficos por tipo de métrica (`GraficoPolimorficoMetrica`, `GraficoLinhaTemporal`, `GraficoBarrasCategorico`, `IndicadorBooleanoMetrica`), seletor de jogo e comparação de sessões; `TodosPacientesPage.tsx` e `FormularioPacientePage.tsx` para o SuperAdmin; `ModalVincularEspecialista.tsx` para montar a equipe.

**painel.** `pages/PainelPage.tsx` é o dashboard (`dashboardService.obterMetricas`, `listarSessoesRecentes`, `listarAlertas`). Também mostra a sessão em andamento e consegue pausar e finalizar por ali (`enviarComando`, `sessaoService.atualizarStatus`, `sessaoService.finalizar`).

**terapeuta.** Só service e tipos (`terapeutaService`). Usado pelo prontuário, para listar especialistas, e pelas configurações.

**sessao (outras telas).** `pages/HistoricoSessoesPage.tsx` lista as sessões (`sessaoService.listar`) e leva ao cockpit ou ao resultado. `components/CardSessaoAtiva.tsx` e `CardSessaoTimer.tsx` mostram a sessão em curso fora do cockpit.

### 4.9 Testes

- Ficam em pastas `__test__/` ao lado do código: `src/core/__test__/` (`http-client.test.ts`, `web.socket.test.ts`), `src/core/auth/__test__/`, `src/routes/__test__/admin.routes.test.tsx`, `src/shared/__test__/` e `src/features/<modulo>/__test__/`. São 61 arquivos; `sessao` (19) e `paciente` (17) concentram a maior parte.
- Configuração no bloco `test` de `Frontend/vite.config.ts`: ambiente `happy-dom`, `globals: true`, `pool: "vmThreads"`. Não há `setupFiles`.
- Em teste (`MODE === "test"`), `withFallback` devolve o mock, a não ser que o teste tenha criado um spy em `http.get`/`post`/... Assim nenhum teste bate no backend real por acidente.

Como rodar:

```bash
cd Frontend
npm test                                    # todos, uma vez (vitest run)
npx vitest run src/features/sessao          # só uma pasta
npx vitest run ModalPreSessao               # filtra pelo nome do arquivo
npm run typecheck                           # checagem de tipos
```

---

## 5. Agente de IA

Pasta: `C:\Users\MWSS\OneDrive\Desktop\Agente-InTEA` (Python, FastAPI).

### 5.1 Para que serve

O agente é a terceira camada do ecossistema. Ele faz duas coisas:

1. **DDA (ajuste dinâmico de dificuldade) em tempo real.** Recebe uma janela de telemetria e diz se o jogo deve mudar algum parâmetro (mais lento, alvos maiores, sem som etc.).
2. **Relatório analítico.** Depois que a sessão termina, recebe os números já calculados e escreve frases curtas para o terapeuta.

Regra de ouro: **só o backend do InTEA chama o agente.** O jogo e o navegador nunca falam com ele.

```
Jogo (tablet) ──► InTEA (Node) ──► Agente-InTEA (Python) ──► LLM (Gemini ou Ollama)
              ◄── comando DDA ◄── diretiva validada      ◄──
```

Hoje essa ligação ainda não existe: o InTEA não chama o agente (é a Fase 5). O agente roda sozinho.

### 5.2 Como rodar

No PowerShell, dentro de `Agente-InTEA`:

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python -m pytest -q
copy .env.example .env
# preencha o .env, depois:
.\.venv\Scripts\python -m uvicorn app.main:app --env-file .env --port 8000
```

- Porta: **8000**. Documentação interativa (Swagger) em `http://localhost:8000/docs`.
- Dependências (`requirements.txt`): `fastapi`, `uvicorn`, `google-genai`; para testes, `pytest` e `httpx`.

Variáveis do `.env.example` (sem valores):

| Variável | Para que serve |
|---|---|
| `AGENTE_SERVICE_KEY` | Chave compartilhada com o backend do InTEA (mesmo valor em `InTEA/Backend/.env`). Sem ela, as rotas `/v1/*` respondem 503 |
| `LLM_DDA` | Provedor e modelo do DDA: `falso` (padrão, também se vazia), `gemini:<modelo>` ou `ollama:<modelo>` |
| `LLM_RELATORIO` | Provedor e modelo do relatório, no mesmo formato. Pode ser um modelo maior que o do DDA |
| `GEMINI_API_KEY` | Chave do Google AI Studio (se algum uso for `gemini`) |
| `OLLAMA_URL` | Endereço do Ollama local (exemplo traz `http://localhost:11434`) |

### 5.3 Estrutura de `app/`

| Arquivo | O que faz |
|---|---|
| `app/__init__.py` | Marca a pasta como pacote Python |
| `app/main.py` | Cria a aplicação FastAPI, define as 3 rotas e a checagem da chave (`exigir_chave`, `main.py:15`). A chave é comparada com `hmac.compare_digest`, que leva o mesmo tempo para qualquer chave errada. O provedor de LLM é criado uma vez só e guardado em cache (`main.py:24`) |
| `app/esquemas.py` | Contratos de entrada e saída em Pydantic (biblioteca que valida os campos e recusa o que não bate). Também guarda os limites do "Toque no Alvo" (`esquemas.py:9-11`) |
| `app/regras.py` | DDA determinístico: regras fixas, rápidas e testadas. Roda em toda janela |
| `app/llm.py` | Os três provedores (`Falso`, `Gemini`, `Ollama`), os dois prompts e a validação da resposta do LLM |

Fora de `app/`: `tests/test_agente.py` (testes) e `docs/01-visao-geral.md` a `docs/04-operacao.md` (documentação).

### 5.4 Endpoints

| Método e caminho | Autenticação | Entrada | Saída |
|---|---|---|---|
| `GET /health` | nenhuma | nada | `{ "status": "ok", "llm": { "dda": "<provedor:modelo>", "relatorio": "<provedor:modelo>" } }` |
| `GET /health/llm` | `Authorization: Bearer <AGENTE_SERVICE_KEY>` | nada | provedor, modelo, latência e resposta de cada uso (chama os modelos, gasta cota) |
| `POST /v1/dda/avaliar` | `Authorization: Bearer <AGENTE_SERVICE_KEY>` | `EntradaDDA` | `{ "diretiva": Diretiva \| null }` |
| `POST /v1/relatorio` | igual | `EntradaRelatorio` | `Relatorio` |

Erros de autenticação: sem a chave configurada no servidor, **503** (falha fechado). Chave ausente ou errada, **401**. Payload fora do contrato, **422** (feito pelo FastAPI).

**Entrada de `/v1/dda/avaliar` (`EntradaDDA`, `esquemas.py:55`):**

- `sessao_ref`: hash da sessão, nunca o UUID real (1 a 100 caracteres).
- `contexto`: `{ nivel_estresse_inicial, gatilhos_sensoriais_evitar: [str], objetivo_clinico }`.
- `parametros_atuais`: `{ intervalo_spawn_s, tamanho_alvo, max_alvos_simultaneos, som_ativo }`.
- `janela`: lista de eventos `{ tipo_evento, data_hora?, dados: { id_metrica, valor } }`, até 2000.
- `usar_llm`: `bool`, padrão `false`.

**Saída (`Diretiva`, `esquemas.py:48`):**

- `parametros`: só as chaves que mudam. Chave desconhecida ou valor fora do limite torna a diretiva inválida (o agente recusa, não corta).
- `justificativa` (texto, até 500), `confianca` (0 a 1), `origem` (`"regra"` ou `"llm"`).

Limites (`esquemas.py:9-11`): `intervalo_spawn_s` 0.8–4.0, `tamanho_alvo` 0.6–1.6, `max_alvos_simultaneos` 1–4, `som_ativo` bool.

**Como `/v1/dda/avaliar` decide (`main.py:34-39`):** primeiro chama `regras.avaliar`. Só se nenhuma regra decidir **e** `usar_llm=true`, pergunta ao LLM.

As regras (`app/regras.py`), na ordem:

1. Gatilho `som_alto` no contexto e som ligado: desliga o som (`regras.py:19`, confiança 1.0).
2. `tempo_ocioso` de 20 s ou mais na janela: um alvo a menos e alvo 0.2 maior (`regras.py:33`).
3. Menos de 5 tentativas (`acerto`): não decide (`MIN_TENTATIVAS`, `regras.py:7`).
4. Erro acima de 60%: intervalo +0.5 s e alvo +0.2 (`regras.py:44`).
5. Erro abaixo de 10%, pelo menos 8 tentativas e tempo médio abaixo de 1 s: intervalo −0.3 s (`regras.py:51`).
6. Se o parâmetro já está no limite, não gera diretiva repetida (`_se_mudou`, `regras.py:58`).

**Entrada de `/v1/relatorio` (`EntradaRelatorio`, `esquemas.py:76`):** `sessao_ref`, `token_sessao`, `duracao_segundos`, `taxa_conclusao` (0–100, calculada pelo InTEA), `contexto`, `metricas_agregadas` (lista de `{ id_metrica, tipo_metrica, media?, valor_dominante?, tendencia?, amostras }`), `diretivas_aplicadas` (lista de `Diretiva`).

**Saída (`Relatorio`, `esquemas.py:91`):** `token_sessao`, `duracao_segundos`, `resumo: { taxa_conclusao, intervencoes_dda }`, `analises_ia: [str]`, `metricas_agregadas`, `gerado_por_ia`. Os números são copiados da entrada; o LLM só escreve `analises_ia`. Se o LLM falhar, `analises_ia` vem vazio e `gerado_por_ia` é `false` (`main.py:44-52`).

### 5.5 Provedores de LLM

Cada uso escolhe o seu: `LLM_DDA` e `LLM_RELATORIO`, lidas por `configuracao(uso)` e usadas por `criar_provedor(uso)` em `llm.py`. Provedor desconhecido ou modelo vazio geram erro.

| Provedor | Classe | Comportamento |
|---|---|---|
| `falso` | `Falso` (`llm.py:50`) | Nunca propõe ajuste: devolve `{"mudar": false}` no DDA e `{"analises": []}` no relatório. Serve para testes e para subir sem chave |
| `gemini` | `Gemini` (`llm.py:59`) | Usa o pacote `google-genai`. Pede resposta em JSON (`response_mime_type="application/json"`) e `temperature=0.2` |
| `ollama` | `Ollama` (`llm.py:77`) | Chama `POST {OLLAMA_URL}/api/chat` com `format: "json"` e timeout de 60 s. Roda local, nada sai da máquina |

**O que entra no prompt:** o texto fixo seguido da entrada inteira em JSON (`entrada.model_dump_json()`).

- `PROMPT_DDA` (`llm.py:15`): explica o papel (apoiar o ajuste para criança com TEA), pede um ajuste pequeno só com sinal claro de frustração, estresse ou desatenção ("na dúvida, não mude nada"), repete os limites, proíbe ativar estímulos de `gatilhos_sensoriais_evitar` e exige o formato `{"mudar", "parametros", "justificativa", "confianca"}`.
- `PROMPT_RELATORIO` (`llm.py:25`): pede de 2 a 5 frases em português, só com os números da entrada, sem diagnóstico, no formato `{"analises": [...]}`.

**Validação da resposta:** passa por Pydantic. JSON inválido, chave desconhecida ou valor fora do limite viram "sem ajuste" (`llm.py:114`). No relatório, no máximo 5 frases não vazias (`llm.py:122`).

**Privacidade (LGPD):** o InTEA deve mandar só o hash da sessão, o contexto clínico e as métricas. Nada de nome, CPF, data de nascimento ou UUID real do paciente. O agente não grava nada.

### 5.6 Testes

```powershell
.\.venv\Scripts\python -m pytest -q
```

Arquivo único: `tests/test_agente.py`, 9 testes, todos com o provedor falso ou um LLM fixo de mentira (`LLMFixo`, linha 75):

| Teste | O que cobre |
|---|---|
| `test_sem_chave_ou_chave_errada_da_401` | Chave ausente ou errada → 401 |
| `test_sem_chave_configurada_falha_fechado` | Sem `AGENTE_SERVICE_KEY` no servidor → 503 |
| `test_frustracao_facilita_o_jogo` | Muitos erros → diretiva de facilitar |
| `test_gatilho_som_alto_desliga_som_antes_de_tudo` | Gatilho de som vence as outras regras |
| `test_no_limite_nao_repete_diretiva` | Parâmetro no limite não gera diretiva |
| `test_poucas_tentativas_nao_decide` | Menos de 5 tentativas → `null` |
| `test_payload_fora_do_contrato_da_422` | Entrada inválida → 422 |
| `test_llm_valido_vira_diretiva_e_invalido_vira_nada` | Resposta válida do LLM vira diretiva; inválida vira nada |
| `test_relatorio_usa_numeros_da_entrada_e_marca_sem_ia_quando_llm_nao_responde` | Números vêm da entrada; sem LLM, `gerado_por_ia=false` |

Não há teste com Gemini ou Ollama reais.

### 5.7 Situação atual (Fase 4) e o que falta

Plano: `InTEA/docs/FASES_A_SEREM_FEITAS/Fase-4.md`. Situação: esqueleto pronto e testado com o provedor falso.

Pronto: as três rotas, as regras de DDA, o provedor falso, a validação das respostas.

Falta, segundo o plano:

- Gerar a chave no Google AI Studio e preencher `LLM_DDA`, `LLM_RELATORIO`, `GEMINI_API_KEY` e `AGENTE_SERVICE_KEY` no `.env` (tarefa do usuário).
- Testar `/v1/dda/avaliar` com janelas sintéticas (frustração, ociosidade, desempenho alto) e conferir os limites.
- Testar `/v1/relatorio`: o Gemini escreve só o texto, sem diagnóstico e sem inventar números.
- Ajustar os prompts se o Gemini errar o formato.
- Opcional: comparar Gemini e Ollama (latência, % de JSON inválido, qualidade).
- Só dados sintéticos no plano gratuito do Gemini.

Pontos encontrados no código que o plano não cita:

- **Código de gatilho.** A regra de som procura `som_alto` (`regras.py:19`), o mesmo código que o InTEA envia desde a Fase 2 (catálogo em `InTEA/Backend/api/sessao/models/gatilho-sensorial.ts`). O agente ainda não lê `gatilhos_texto_livre` (o esquema `ContextoPaciente` não tem esse campo).
- `ContextoPaciente` (`esquemas.py:25`) não tem o campo `gatilhos_texto_livre`. O Pydantic ignora o campo extra, então ele não chega ao prompt.
- `llm.py:114` captura `ValidationError`, `OSError`, `KeyError` e `ValueError`. Se o pacote `google-genai` levantar outro tipo de erro (limite de cota, chave inválida), não verifiquei se ele cai nesses tipos; se não cair, a rota responde 500 em vez de "sem ajuste".
- Ollama está implementado, mas também não foi testado.
- O lado do InTEA (cliente `Backend/core/agente/agente.client.ts`, agendador por janela, auditoria com origem `sistema_dda`, relatório assíncrono) é a Fase 5 e não existe no código.

---

## 6. Jogo

### 6.1 Hoje não existe jogo Unity

O jogo real "Toque no Alvo" (Unity) ainda não começou (Fase 3). Quem faz o papel dele é o **simulador** em `C:\Users\MWSS\OneDrive\Desktop\ScriptJogoTeste-InTEA` (TypeScript, Node 20+).

Ele serve para testar pareamento, telemetria e DDA sem a engine. Dica do próprio README: se o jogo Unity der erro, rode o simulador primeiro. Se o simulador funciona, o problema está no jogo; se não, está no backend.

### 6.2 Como rodar o simulador

Pré-requisitos: backend do InTEA rodando (padrão `http://localhost:3000`) e o jogo cadastrado com o manifesto `manifesto-toque-alvo.json`.

```powershell
npm install
npm test
npm run simular -- --pin ABCD-1234 --cenario frustracao --duracao 120
```

1. No painel do InTEA, inicie uma sessão com o jogo "Toque no Alvo" e anote o PIN (`XXXX-XXXX`).
2. Rode o simulador com esse PIN.
3. No painel, acompanhe a telemetria e mande um ajuste. O terminal mostra o comando e os novos parâmetros.

| Opção | Padrão | O que faz |
|---|---|---|
| `--pin` | obrigatório | PIN da sessão, formato `XXXX-XXXX` (`simular-jogo.ts:54`) |
| `--cenario` | `normal` | `normal`, `frustracao` ou `ocioso` |
| `--duracao` | `60` | Segundos de sessão |
| `--intervalo` | `1500` | Milissegundos entre tentativas de toque (mínimo 100) |
| `--url` | `http://localhost:3000` | Endereço do backend |

Scripts do `package.json`: `simular` (`tsx src/simular-jogo.ts`), `test` (`node --import tsx --test src/*.test.ts`), `typecheck` (`tsc --noEmit`). Única dependência de produção: `socket.io-client`.

### 6.3 Arquivo por arquivo

| Arquivo | O que faz |
|---|---|
| `src/simular-jogo.ts` | Programa principal. Lê as opções, pareia, conecta no WebSocket, roda o loop do "jogo", aplica os comandos, envia os lotes e grava o CSV no fim |
| `src/cenarios.ts` | Lógica pura (sem rede): gera os eventos de cada cenário, guarda a tabela `NIVEIS_DDA`, os limites e a função `aplicarDiretiva` |
| `src/fila-telemetria.ts` | Lógica pura da fila em lote: enfileira, retira lotes de até 100, trata timeout e o ack do servidor |
| `src/cenarios.test.ts` | 5 testes: domínio das métricas, facilitar reduz erro, `tempo_ocioso` só no cenário ocioso, nível vira parâmetros, corte nos limites |
| `src/fila-telemetria.test.ts` | 5 testes: `id_evento` único e lote de 100, só `ERRO_PERSISTENCIA` volta para a fila, timeout devolve o lote inteiro, reenvio com os mesmos `id_evento` |
| `manifesto-toque-alvo.json` | Manifesto do jogo (ver 6.7) |
| `resultados/` | CSVs de latência gerados a cada execução |

### 6.4 Cenários e tabela de níveis

Cada cenário tem um perfil (`cenarios.ts:32`):

| Cenário | Taxa de erro base | Tempo de resposta base | Toques fora do alvo por janela |
|---|---|---|---|
| `normal` | 15% | 1.2 s | 0 a 2 |
| `frustracao` | 70% | 2.8 s | 3 a 8 |
| `ocioso` | 30% | 4 s | 0 a 1, e ainda `tempo_ocioso` de 15 a 40 s |

- A cada tentativa saem dois eventos `interacao_paciente`: `tempo_resposta` e `acerto` (`gerarTentativa`, `cenarios.ts:44`).
- A cada ~10 s sai um `resumo_janela` com `toques_fora_alvo`, e no ocioso também `tempo_ocioso` (`gerarResumoJanela`, `cenarios.ts:61`).
- No ocioso, a criança só toca em cerca de 40% dos ciclos (`simular-jogo.ts:238`).
- Jogo mais fácil reduz o erro: a "facilidade" é `(intervalo / 2) * tamanho_alvo` (`cenarios.ts:50`). Assim dá para ver o ciclo fechado do DDA.

Parâmetros iniciais (`PARAMETROS_PADRAO`, `cenarios.ts:13`): intervalo 2 s, tamanho 1, 2 alvos, som ligado.

Tabela `NIVEIS_DDA` (`cenarios.ts:73`). O painel manda um nível de 1 a 5; o jogo traduz:

| Nível | `intervalo_spawn_s` | `tamanho_alvo` | `max_alvos_simultaneos` |
|---|---|---|---|
| 1 (mais fácil) | 3.5 | 1.5 | 1 |
| 2 | 2.8 | 1.25 | 1 |
| 3 (início) | 2.0 | 1.0 | 2 |
| 4 | 1.4 | 0.85 | 3 |
| 5 (mais difícil) | 0.9 | 0.7 | 4 |

### 6.5 Como aplica os comandos

O simulador escuta só o evento `sessao:comando` `{ tipo_comando, parametros, emitido_por }` (`simular-jogo.ts:138`). O servidor também emite `comando_jogo` com o mesmo conteúdo, mas o simulador ignora.

| `tipo_comando` | O que o simulador faz |
|---|---|
| `ajustar_dificuldade_dda` | Chama `aplicarDiretiva` (`cenarios.ts:85`) |
| `pausar_jogo` | `pausado = true`: o loop para de gerar eventos |
| `retomar_jogo` | `pausado = false` |
| `solicitar_encerramento` | Chama `encerrar()` |

O evento `sessao_finalizada` também chama `encerrar()` (`simular-jogo.ts:132`).

`aplicarDiretiva` funciona assim:

1. Procura o nível em `nivelDda`, `nivel_dda` ou `novo_nivel`. Se for um nível da tabela, aplica a linha.
2. Parâmetros explícitos (vindos do agente) valem por cima do nível.
3. Valor fora do limite é **cortado** no limite; chave desconhecida ou tipo errado é ignorado.

Diferença importante: o agente **recusa** valor fora do limite; o jogo **corta**. As duas camadas se protegem.

### 6.6 Fila de telemetria em lote

Arquivo: `src/fila-telemetria.ts`. Protocolo da Fase 2.

- Cada evento recebe um `id_evento` único (`crypto.randomUUID()`) e `data_hora` ao entrar na fila (`fila-telemetria.ts:68`).
- O envio usa o evento `sessao:telemetria_lote` com `{ eventos: [...] }`, de 1 a 100 eventos (`TAMANHO_MAX_LOTE`, linha 7).
- Quando envia: a cada 1 s (`INTERVALO_FLUSH_MS`), ao chegar a 100 eventos e antes de encerrar.
- O servidor responde um ack **depois de gravar**: `{ sucesso, aceitos, recusados: [{ id_evento, codigo, motivo }] }`.
- **Reenvio seletivo** (`processarAck`, linha 96): só recusas com `codigo === "ERRO_PERSISTENCIA"` voltam para a frente da fila, com o mesmo `id_evento`. As outras recusas (por exemplo, tipo errado, RN02) vão para o log e são descartadas.
- **Timeout de 5 s** (`TIMEOUT_ACK_MS`, `simular-jogo.ts:37`): sem ack, o lote inteiro volta para a frente da fila com os mesmos `id_evento` (`processarTimeout`, linha 85). O servidor não duplica porque há índice único por sessão e `id_evento` (`InTEA/Database/migrations/027_protocolo_jogo.sql`).
- No encerramento, tenta esvaziar a fila e desiste após 2 falhas seguidas (`simular-jogo.ts:261`).

### 6.7 CSV de latência

Ao encerrar, grava `resultados/latencia-<cenario>-<data>.csv` (`simular-jogo.ts:273`) com as colunas:

```
lote,qtd_eventos,aceitos,recusados,latencia_ms,sucesso
```

A latência vai do envio do lote até o ack. Lote sem ack aparece com `latencia_ms` vazio e `sucesso = timeout`. No fim, o terminal mostra lotes, aceitos, recusados, pendentes e a latência média. Serve para o capítulo de resultados do TCC.

### 6.8 Fluxo do simulador, passo a passo

1. **Pareamento REST.** `POST /api/sessao/parear` com `{ session_token: <PIN>, dispositivo_info: { modelo, sistema, cenario } }` (`simular-jogo.ts:72`). O PIN é de uso único: um segundo pareamento devolve 409.
2. **Recebe o token.** Lê `data.conexao.device_token` (`simular-jogo.ts:87`). Sem ele, encerra com erro. Também mostra `data.contexto_pre_sessao` no terminal.
3. **Conecta no WebSocket.** Socket.IO no namespace `/sessao`, só transporte `websocket`, com `auth: { device_token }` no handshake (`simular-jogo.ts:97`). O token é reaproveitado nas reconexões automáticas.
4. **Entra na sala.** No `connect`, emite `entrar_sessao` com `{ session_token, role: "dispositivo" }` (`simular-jogo.ts:113`). Espera `sessao_conectada`. Erros de credencial chegam em `erro_sessao` (`DEVICE_TOKEN_AUSENTE`, `DEVICE_TOKEN_INVALIDO`).
5. **Recebe o contexto DDA.** O evento `contexto_dda_inicial` chega e é só registrado no log (`simular-jogo.ts:125`). O simulador não reage aos gatilhos.
6. **Envia lotes.** O loop gera eventos e a fila envia em lote, como em 6.6.
7. **Recebe comandos.** Via `sessao:comando`, como em 6.5.
8. **Encerra.** Por duração, comando, `sessao_finalizada` ou Ctrl+C: esvazia a fila, desconecta e grava o CSV.

### 6.9 O manifesto do jogo

Arquivo: `ScriptJogoTeste-InTEA/manifesto-toque-alvo.json`. Modelo geral em `InTEA/docs/ModelosDeContratos/manifestoGame.json`.

| Campo | Valor |
|---|---|
| `id_jogo` | `toque-alvo-01` |
| `nome` | `Toque no Alvo` |
| `versao` | `0.1.0` |
| `objetivo_clinico` | `foco_atencional` |
| `metricas_suportadas` | lista abaixo |

| `id_metrica` | `tipo_metrica` | Domínio |
|---|---|---|
| `tempo_resposta` | `numerica` | segundos |
| `acerto` | `categorica` | `sim` / `nao` |
| `toques_fora_alvo` | `numerica` | contagem por janela |
| `tempo_ocioso` | `numerica` | segundos |

**Regra RN02:** toda métrica precisa de `tipo_metrica` explícito. O InTEA não adivinha o tipo. Telemetria com tipo errado ou valor fora do domínio é recusada (422 na API REST; no lote, aparece em `recusados` e o simulador descarta).

**`id_jogo` vira `jogo.codigo` no banco.** A migration `InTEA/Database/migrations/027_protocolo_jogo.sql:25` cria a coluna `codigo` como coluna gerada a partir de `manifesto_json->>'id_jogo'`, com índice único. Por isso o pareamento aceita `jogo_id` como UUID ou como `id_jogo`.

### 6.10 O jogo Unity "Toque no Alvo" (Fase 3)

Plano: `InTEA/docs/FASES_A_SEREM_FEITAS/Fase-3.md`. Situação: não começou. O jogo já está no catálogo do InTEA com o manifesto (`Database/seeds/01_seed_jogos.sql`).

O jogo: alvos (círculos coloridos) aparecem e a criança toca neles. Gera exatamente as 4 métricas do manifesto.

O que terá que implementar:

- Decidir a plataforma. Recomendado: **WebGL** publicado na Vercel (o tablet só abre um link). Alternativas: APK pelo painel (Supabase Storage) ou Google Play em teste fechado.
- Escolher o cliente Socket.IO para C#. Candidato: `SocketIOUnity`; antes, verificar licença, compatibilidade com Socket.IO v4 e se funciona em WebGL.
- Projeto Unity 6 LTS 2D, numa pasta própria (sugestão: `JogoToqueAlvo-InTEA`).
- Loop do jogo sem rede: alvos aparecem, toque detectado, tempo de reação medido.
- Tela de pareamento: campo do PIN e status da conexão.
- Pareamento, telemetria no protocolo da Fase 2 e fila local (o mesmo fluxo de 6.8).
- Aplicar comandos e níveis com transição suave (~1 s, sem salto brusco), usando a mesma tabela `NIVEIS_DDA`.
- Medições gravadas em CSV: latência de ida e volta, tamanho do lote, FPS.
- Regra técnica: a rede nunca trava o quadro do jogo. Sem rede, o jogo continua e guarda os eventos.

Scripts sugeridos (`Assets/Scripts/`): `Rede/InteaApiClient.cs`, `Rede/InteaSocket.cs`, `Telemetria/TelemetriaBuffer.cs`, `Jogo/AlvoSpawner.cs`, `Jogo/Alvo.cs`, `Jogo/ParametrosDDA.cs`, `UI/TelaPareamento.cs`.

**Gatilhos sensoriais.** O jogo recebe `contexto_paciente.gatilhos_sensoriais_evitar` no pareamento e no `contexto_dda_inicial`. Deve ler só o **código** e ignorar `gatilhos_texto_livre`. O catálogo está em `InTEA/Backend/api/sessao/models/gatilho-sensorial.ts:3`, e o comentário ali diz que gatilho novo exige atualizar o jogo, que decide o que desligar para cada código.

| Código | Rótulo na tela | Reação no jogo |
|---|---|---|
| `som_alto` | Som Alto | Desligar o som (Fase-3.md fala em "som agudo desliga o som") |
| `luz_piscante` | Luz Intensa | Tirar os efeitos de flash (Fase-3.md) |
| `pressao_tempo` | Pressão de Tempo | Não definido no Fase-3.md |
| `mudanca_brusca` | Mudança Brusca | Não definido no Fase-3.md |
| `estimulo_visual_excessivo` | Estímulo Visual Excessivo | Não definido no Fase-3.md |
| `vibracao` | Vibração / Háptica | Não definido no Fase-3.md |

O simulador hoje não reage a nenhum gatilho; só mostra o contexto no log.

Como saber que terminou (Fase-3.md): no tablet, abrir o jogo, digitar o PIN e ver no Cockpit a telemetria ao vivo, o ajuste de nível mudando a velocidade, a pausa parando o jogo e o fim de sessão encerrando o jogo.

Depende da Fase 2 (protocolo). Enquanto ela não sai, o jogo pode usar o protocolo atual, igual ao simulador.

---

## 7. Integração entre os módulos

### 7.1 Quem fala com quem, e por qual canal

| De → Para | Canal | Como se autentica | Arquivo que recebe |
|---|---|---|---|
| Painel → Backend | REST `/api/...` | JWT do Supabase no header `Authorization: Bearer` | `Backend/core/middlewares/auth.middleware.ts` |
| Painel → Backend | WebSocket `/sessao` | JWT em `handshake.auth.token` | `Backend/core/websocket/sessao.gateway.ts` (`autenticarHandshake`) |
| Jogo → Backend | `POST /api/sessao/parear` | o PIN (uso único) | `sessao.controller.ts` (`parear`) |
| Jogo → Backend | WebSocket `/sessao` | `device_token` em `handshake.auth.device_token` | `sessao.gateway.ts` (`lidarEntradaSessao`) |
| Jogo → Backend | REST `POST /api/telemetria` (alternativa ao socket) | headers `session-token` + `device-token` | `Backend/api/telemetria/middlewares/telemetria-auth.middleware.ts` |
| Backend → Banco | Supabase client | `SUPABASE_SERVICE_ROLE_KEY` (só no backend) | `Backend/core/supabase/supabase.client.ts` |
| Backend → Agente | HTTP (Fase 5, ainda não existe) | `AGENTE_SERVICE_KEY` | futuro `Backend/core/agente/agente.client.ts` |

Por que dois tipos de credencial: o terapeuta é uma pessoa com conta (JWT). O tablet não tem conta; ele prova que é o aparelho pareado com o `device_token`, que só ele recebeu no `/parear`. O PIN aparece na tela do terapeuta e por isso só serve uma vez.

### 7.2 Uma sessão clínica do começo ao fim

```mermaid
sequenceDiagram
    autonumber
    actor T as Terapeuta (painel)
    participant B as Backend InTEA
    participant DB as Supabase
    participant J as Jogo (tablet)
    participant A as Agente (Fase 5)

    T->>B: POST /api/sessao (paciente, jogo, contexto DDA)
    B->>DB: grava sessao (aguardando_pareamento) + PIN + contexto
    B-->>T: PIN (ex.: 4M5S-8U7B)
    T->>B: WebSocket /sessao (JWT) + entrar_sessao
    Note over T,J: o terapeuta mostra o PIN; o jogo digita
    J->>B: POST /api/sessao/parear {session_token: PIN}
    B->>DB: parear_sessao_dispositivo() → em_andamento + hash do token
    B-->>J: device_token + contexto_pre_sessao (sem IDs)
    J->>B: WebSocket /sessao (device_token) + entrar_sessao
    B-->>J: contexto_dda_inicial (RN03, antes da telemetria)
    B-->>T: dispositivo_conectado
    loop a cada 1–2 s
        J->>B: sessao:telemetria_lote {eventos com id_evento}
        B->>DB: grava (ignora id_evento repetido)
        B-->>J: ack {aceitos, recusados}
        B-->>T: sessao:telemetria (cada evento aceito)
    end
    T->>B: sessao:comando (pausar / ajustar_dificuldade_dda)
    B-->>J: comando
    B-.->A: (Fase 5) janela de telemetria → diretiva
    T->>B: PATCH /api/sessao/:id/finalizar
    B->>DB: finalizada + relatório (SessaoIaAnaliseService)
    B-->>J: sessao_finalizada
    T->>B: GET resultado da sessão
```

Passo a passo, com os arquivos:

1. **Criar a sessão.** O modal de pré-sessão (`Frontend/src/features/sessao/components/ModalPreSessao.tsx`) manda paciente, jogo e contexto DDA. O backend valida o contexto em `SessaoContextoDdaService.validarEFormatarContexto` (`Backend/api/sessao/services/sessao-contexto-dda.service.ts`): estresse vira `baixo`/`medio`/`alto`, os gatilhos viram códigos do catálogo (`Backend/api/sessao/models/gatilho-sensorial.ts`). Gera o PIN e grava a sessão como `aguardando_pareamento`, com prazo de 15 minutos para parear (`expira_em`).
2. **Parear.** O jogo chama `POST /api/sessao/parear` com o PIN. A função SQL `parear_sessao_dispositivo` (migration 027) muda o status para `em_andamento` e grava o SHA-256 do token na mesma transação, e só funciona se a sessão ainda estiver aguardando. Por isso um segundo `/parear` recebe `409`. A resposta traz `data.conexao.device_token` e o contexto pré-sessão sem `id_paciente`/`id_terapeuta`.
3. **Entrar na sala.** O jogo abre o Socket.IO em `/sessao` com `auth: { device_token }` e emite `entrar_sessao`. O gateway confere o token contra o hash (`SessaoModel.validarDeviceToken`) e põe o socket na sala `session_<PIN>`. Logo em seguida emite `contexto_dda_inicial` (RN03). O painel do terapeuta está na mesma sala, mas entrou com JWT.
4. **Telemetria.** O jogo junta eventos e manda `sessao:telemetria_lote` a cada 1–2 s. O gateway valida cada evento, chama `TelemetriaService.persistirLoteIdempotente` (checa sessão ativa, RN01, RN02 contra o manifesto) e grava com `ON CONFLICT DO NOTHING` em `(sessao_id, id_evento)`. Só depois responde o ack, dizendo quais `id_evento` foram aceitos e quais recusados. O jogo reenvia só os que voltaram com `ERRO_PERSISTENCIA`. Os aceitos são repassados ao painel como `sessao:telemetria`.
5. **Comandos.** O terapeuta emite `sessao:comando` (pausar, retomar, ajustar DDA, encerrar). Só o papel `terapeuta` pode; o gateway repassa ao jogo. A pausa também vai por REST, para o backend gravar o status (`sessaoService.pausar` no front).
6. **Queda de conexão.** Se o tablet cai, o painel recebe `dispositivo_desconectado` e há uma janela de 60 s para reconectar (`Backend/core/websocket/sessao.reconnection.ts`). Na reconexão, o jogo manda o mesmo `device_token` de novo.
7. **Finalizar.** `PATCH /api/sessao/:id/finalizar` fecha a sessão; o event bus avisa a sala (`sessao_finalizada`). O relatório hoje sai de `SessaoIaAnaliseService` com os números reais e frases fixas. Na Fase 5, a análise virá do agente.

### 7.3 Os quatro contratos JSON

Ficam em `docs/ModelosDeContratos/` e são a referência de nomes de campo entre as camadas.

| Contrato | Arquivo | Quem produz → quem consome | Onde é validado |
|---|---|---|---|
| 1. Manifesto do jogo | `manifestoGame.json` | desenvolvedor do jogo → InTEA (cadastro do jogo) | `Backend/api/jogos/validators/` (`ManifestoValidator`); `id_jogo` vira `jogo.codigo` |
| 2. Contexto pré-sessão | `contextoPreSessao.json` | InTEA → jogo e agente | `sessao-contexto-dda.service.ts` |
| 3. Telemetria | `telemetria.json` | jogo → InTEA | `sessao.gateway.ts` (`validarPayloadTelemetria`) e `telemetria.service.ts` (RN02) |
| 4. Relatório | `relatorio.json` | InTEA (e agente, na Fase 5) → painel | `Backend/api/sessao/services/sessao-ia-analise.service.ts` |

### 7.4 O que ainda não está ligado

- **InTEA ↔ agente (Fase 5):** o agente roda sozinho e o InTEA não o chama. Falta o cliente HTTP, o agendador por sessão, a conferência das diretivas e a trava `sessao.dda_travado` (a coluna já existe desde a migration 027).
- **Jogo Unity (Fase 3):** o simulador cobre o protocolo inteiro, mas o jogo real não existe.
- **Gatilhos no agente:** o agente já espera os códigos novos (`som_alto`), mas ainda não lê `gatilhos_texto_livre`.

## 8. Regras de negócio (RN01–RN05)

| Regra | Em uma linha | Onde está no código |
|---|---|---|
| **RN01** Modo livre sem persistência | Partida em modo livre não grava telemetria nem tem paciente. | `CHECK chk_modo_sessao_paciente` em `Database/database.sql`; `TelemetriaService.persistirEvento` e `persistirLoteIdempotente` descartam; `validarEFormatarContexto` recusa contexto clínico em modo livre |
| **RN02** Métrica com tipo explícito | Toda métrica precisa de `tipo_metrica` no manifesto; valor fora do tipo é recusado com 422, sem conversão automática. | `Backend/api/jogos/validators/metrica.validator.ts`, `manifesto.validator.ts`; `TelemetriaService.validarEventoRN02` |
| **RN03** Contexto antes da telemetria | O contexto DDA chega ao jogo antes do primeiro evento. | resposta do `/parear` e evento `contexto_dda_inicial` em `sessao.gateway.ts` (`lidarEntradaSessao`) |
| **RN04** Acesso por vínculo | Só lê o prontuário quem tem vínculo ativo em `terapeuta_paciente` e é da mesma clínica; senão 403. | `PacienteModel.possuiAcessoClinico` (`Backend/api/paciente/models/paciente.model.ts`), middlewares de contexto em `Backend/api/anotacao/middlewares/`, políticas RLS |
| **RN05** Sem exclusão física de prontuário | Registro clínico só sai por soft delete; guarda mínima de 20 anos (Lei 13.787/2018). | triggers `trg_bloqueio_*` em `Database/database.sql` (seção 17) e migrations de bloqueio |

## 9. Onde mexer quando…

| Quero… | Arquivo |
|---|---|
| criar uma rota nova | `Backend/api/<modulo>/routes/*.routes.ts` + controller + service; registrar em `Backend/api/index.ts` |
| mudar o que o `/parear` devolve | `Backend/api/sessao/controllers/sessao.controller.ts` (`parear`) e `docs/api-pacientes-jogos.md` |
| mudar a validação do contexto DDA | `Backend/api/sessao/services/sessao-contexto-dda.service.ts` |
| adicionar um gatilho sensorial | `Backend/api/sessao/models/gatilho-sensorial.ts` + `GATILHOS_CATALOGADOS` em `Frontend/src/features/sessao/components/FormularioContextoDDA.tsx` + o jogo (o que desligar) + `Agente-InTEA/app/regras.py` |
| mudar a gravação da telemetria | `Backend/api/telemetria/services/telemetria.service.ts` e `models/telemetria.model.ts` |
| criar um evento WebSocket | `Backend/core/websocket/sessao.gateway.ts` (`configurarSocket`) e o socket do front em `Frontend/src/features/sessao/` |
| mudar quem pode o quê no socket | `sessao.gateway.ts` (`lidarEntradaSessao`, papéis `terapeuta`/`observador_equipe`/`dispositivo`) |
| mudar o banco | nova migration `Database/migrations/0NN_*.sql` (idempotente) **e** o mesmo trecho em `Database/database.sql`; revisar as políticas RLS da tabela |
| inserir dados de exemplo | `Database/seeds/` |
| mudar o relatório da sessão | `Backend/api/sessao/services/sessao-ia-analise.service.ts` e `sessao-resultado.service.ts` |
| mudar a tela de pré-sessão | `Frontend/src/features/sessao/components/ModalPreSessao.tsx` e `FormularioContextoDDA.tsx` |
| mudar o cockpit ao vivo | `Frontend/src/features/sessao/pages/CockpitSessaoPage.tsx` |
| mudar o estado global da sessão no front | `Frontend/src/features/sessao/store/sessionStore.ts` |
| mudar o protocolo do jogo | `sessao.gateway.ts` + `docs/api-pacientes-jogos.md` + `docs/ModelosDeContratos/` + simulador (`ScriptJogoTeste-InTEA/src/simular-jogo.ts`) |
| mudar as regras do agente | `Agente-InTEA/app/regras.py` (regras fixas) e `app/llm.py` (prompt e provedores) |
| testar o protocolo sem o Unity | `ScriptJogoTeste-InTEA` (`npm run simular`) |
