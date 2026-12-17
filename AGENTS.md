# Diretrizes e Contexto do Projeto InTEA

> **Projeto:** InTEA — Interface do Terapeuta para Orquestração do Ecossistema de Games Terapêuticos  
> **Curso/Instituição:** Sistemas de Informação — Universidade Federal do Piauí (UFPI)  
> **Documento Mestre do Projeto:** [Projeto_de_InTEA.pdf](file:///c:/Users/MWSS/OneDrive/Desktop/InTEA/docs/Projeto_de_InTEA.pdf)  
> **Regras Arquiteturais:** [architecture.md](file:///c:/Users/MWSS/OneDrive/Desktop/InTEA/docs/architecture.md)  
> **Especificação da API:** [api-pacientes-jogos.md](file:///c:/Users/MWSS/OneDrive/Desktop/InTEA/docs/api-pacientes-jogos.md)  
> **Cartões e Roadmap:** [visao_geral.md](file:///c:/Users/MWSS/OneDrive/Desktop/InTEA/docs/DocsSprints/visao_geral.md)  
> **🚧 Fases a serem feitas (jogo + agente):** [docs/FASES_A_SEREM_FEITAS/README.md](docs/FASES_A_SEREM_FEITAS/README.md)  

---

## 1. Visão Arquitetural Macro (3 Camadas)

1. **Game Terapêutico (Dispositivo Externo):** Executado em tablets/VR do paciente, envia telemetria contínua via WebSocket.
2. **Motor de Inteligência Contextual (Agente de IA):** Modula dificuldade em tempo real (DDA) e processa relatórios analíticos.
3. **InTEA (Painel Web & API - Nosso Escopo):** Orquestra sessões, injeta contexto DDA pré-sessão, gera `session_token` de pareamento remoto, gerencia prontuários e exibe relatórios clínicos.

---

## 2. Invariantes e Regras de Negócio Invioláveis (RN)

- **RN01 (Modo Livre sem Persistência):** Partidas em modo livre não gravam telemetria em prontuário, não acionam DDA e possuem `paciente_id = NULL`.
- **RN02 (Fallback de Métrica Proibido / Tipagem Estrita):** Toda métrica DEVE ter `tipo_metrica` explícito no manifesto do jogo. É estritamente **PROIBIDO** converter métricas sem tipo em categóricas por fallback automático. Telemetria com tipo incompatível ou fora do domínio DEVE ser rejeitada com código **`422 Unprocessable Entity`**.
- **RN03 (Contexto no Início da Sessão):** O contexto DDA (estresse, gatilhos a evitar, objetivo) deve ser entregue ao Agente de IA antes do primeiro evento de telemetria.
- **RN04 (Visibilidade por Vínculo Institucional):** O acesso a prontuários requer vínculo ativo em `terapeuta_paciente` e mesma clínica (`clinica_id`). Acessos indevidos retornam **`403 Forbidden`**.
- **RN05 (Inalterabilidade e Guarda do Histórico Clínico — Lei 13.787/2018):** Proibido qualquer `hard delete` em registros clínicos (`paciente`, `anotacao_clinica`, `relatorio_sessao`, `sessao`). Pelo Art. 6º da Lei 13.787/2018 (§5º inclui prontuários gerados originalmente em meio eletrônico), um prontuário só pode ser eliminado depois de **20 anos** do último registro; o projeto adota esse prazo como piso. Os conselhos profissionais podem fixar regras próprias (Resolução CFM 1.821/2007: Art. 7º, guarda permanente para prontuário eletrônico/digitalizado, e Art. 8º, 20 anos para papel; Resolução CFP 01/2009: mínimo de 5 anos), e a norma de cada categoria atendida (TO, psicologia, fonoaudiologia) deve ser confirmada. Permitido exclusivamente `soft delete` (`status_ativo = false` ou `soft_delete = true`). Pelo Art. 16, I da LGPD, o cumprimento de obrigação legal ou regulatória prevalece sobre pedido de eliminação do titular. Endpoints e métodos de exclusão física (`DELETE .../hard`, `deletarHard`) são PROIBIDOS no ecossistema clínico. **Estado atual:** há triggers de bloqueio de `DELETE` em `paciente`, `anotacao_clinica`, `sessao`, `relatorio_sessao` e nas tabelas de auditoria (migration 022), e a API não tem mais rotas `/hard` de prontuário (removidas em 01/12/2026). `DELETE /api/terapeuta/:id/hard` continua: terapeuta não é prontuário e o banco barra a exclusão de quem tem sessões ou anotações.

---

## 3. Diretrizes de Código, Execução Segura e Protocolos Técnicos

### 3.1. Protocolos Invioláveis de Execução e Prevenção de Bloqueios (Anti-Lock / Anti-Freeze)
- **Verificação Prévia Obrigatória:** Antes de despachar qualquer comando de terminal, analise sua natureza. Comandos interativos que aguardam input do usuário (e.g. `npm init`, confirmações `[y/N]`, shells interativos, `ssh`, `git commit` sem `-m`) ou processos contínuos/watchers (e.g. `npm run dev`, `vite`, `tsx watch`, `mkdocs serve`, `tail -f`) DEVEM utilizar flags de não-interatividade (e.g. `--yes`, `-y`, `--no-interaction`) ou ser executados com parâmetros assíncronos/background (`IsDaemon: true` ou `WaitMsBeforeAsync: 500`).
- **Timeouts Explícitos:** Sempre defina timeouts adequados (`WaitMsBeforeAsync` entre 5.000ms e 10.000ms para builds e testes síncronos). Se o comando exceder o tempo, ele será backgrounded automaticamente. Nunca crie loops de polling manuais ou `Start-Sleep` no PowerShell.
- **Evitar Bloqueio de Thread de Execução:** Comandos de terminal devem produzir saída clara e terminar com exit code definido (0 para sucesso). Evite pipes recursivos não terminados ou comandos que dependam de `Ctrl+C`.

### 3.2. Protocolo de 'Verification Before Completion' e Higiene de Comunicação
- **Evidência Empírica Obrigatória:** O agente NUNCA deve afirmar que um teste passou, que um bug foi corrigido ou que uma funcionalidade opera sem executar o comando real de verificação no terminal e validar a saída com exit code 0. Nenhuma suposição substitui a verificação real.
- **Proibição Estrita de Jargões Artificiais de IA:** É terminantemente PROIBIDO incluir comentários, docstrings, strings de código, toasts, banners ou documentação com jargões autorreferenciais de IA (tais como *"Componente atendendo ao RF03"*, *"Módulo 100% auditado pelo agente"*, *"Código implementado em conformidade com o prompt"*). Mantenha vocabulário e comentários estritamente técnicos e naturais da engenharia de software humana.

### 3.3. Padrões Técnicos e Governança de Código
- **TypeScript Estrito:** Proibido o uso de `any` ou type-casting inseguro (`strict: true` e zero erros em `tsc --noEmit`).
- **Nomenclatura Obrigatória:**
  - Métodos em Controllers, Models e Services: **`camelCase`** obrigatório (`inativarPaciente()`, `buscarPorId()`).
  - Endpoints REST: Recursos no singular (`/api/paciente`, `/api/terapeuta`, `/api/jogos`). Sub-ações no final (`PATCH /api/paciente/:id/reativar`, `PATCH /api/sessao/:id/finalizar`).
  - Payloads REST Estritos e Sanitização (Envelope Pattern): Respostas de sucesso da API DEVEM adotar o formato `{ data: { ... }, message: "..." }`. Toda rota DEVE retornar somente e estritamente o que seu contrato indica (nada mais, nada menos). Dentro de `data`, os dados DEVEM ser categorizados semanticamente por categoria/entidade (ex.: `data.paciente`, `data.responsaveis`, `data.meta`, `data.token`). É terminantemente proibido espalhar propriedades soltas na raiz de `data`, vazar dados desnecessários ou incluir entidades periféricas alheias ao endpoint.
- **Segurança de Autorização e Proibição de Bypass via `user_metadata`:**
  - O campo `user_metadata` do Supabase Auth é modificável pelo cliente via SDK (`supabase.auth.updateUser`). É terminantemente PROIBIDO utilizá-lo para autorização, validação de privilégios (`is_super_admin`), roles ou vínculo institucional.
  - Toda checagem de autorização administrativa ou de vínculo institucional (RN04) DEVE ser validada diretamente via banco de dados (`public.terapeuta.is_super_admin`) ou através de `app_metadata` assinado e gerido exclusivamente pelo backend via Service Role Key.
- **Banco de Dados (Supabase/PostgreSQL):**
  - Todas as PKs e FKs devem ser **UUID** (`gen_random_uuid()`).
  - Migrações em `Database/migrations/` numeradas com 3 dígitos (`001_*.sql`, `002_*.sql`, `003_*.sql`) e idempotentes.
  - O arquivo `Database/database.sql` deve ser mantido sincronizado como Single Source of Truth para novos deploys.
  - Scripts DML de dados iniciais pertencem a `Database/seeds/` (ex: `01_seed_jogos.sql`).
  - Proibição absoluta de scripts DDL ou endpoints de hard delete em entidades de prontuário clínico (Lei 13.787, ver RN05).
- **Segurança de Chaves:**
  - `SUPABASE_SERVICE_ROLE_KEY`: exclusiva do backend em `Backend/.env`.
  - `VITE_SUPABASE_ANON_KEY`: pública no frontend em `Frontend/.env`.
- **Estilização e Tailwind CSS Canônico (Padrão Estrito):**
  - Todo código Front-end DEVE adotar estritamente as classes canônicas do Tailwind CSS v4, evitando valores arbitrários redundantes entre colchetes que disparam alertas no Linter/IntelliSense.
  - Para ergonomia de toque clínica (RNF07 $\ge 44\times 44\text{px}$): utilizar obrigatoriamente `min-h-11` e `min-w-11` (em vez de `min-h-[44px]` ou `min-w-[44px]`).
  - Para badges, ícones e dimensões da escala de 4px: utilizar classes canônicas como `min-w-7` (em vez de `min-w-[28px]`), `h-7`, `w-7`, `p-2.5`, etc.
  - Para quebra de texto longa: utilizar `wrap-break-word` (em vez de `break-words`).
  - Higiene de código: Proibido deixar imports órfãos ou variáveis não utilizadas em arquivos `.tsx` e `.ts`.
- **Testes e Qualidade:**
  - O backend e o frontend utilizam **Vitest** (`npm test` no `Backend/` e `Frontend/`). Nunca submeta código sem garantir que os testes continuem 100% verdes com exit code 0 verificado empíricamente.

---

## 4. Filosofia de Trabalho e Pareamento (Didática & Autonomia do Usuário)

- **Foco em Aprendizado e Domínio do Código:** O usuário não quer depender cegamente de automações de IA; ele prioriza aprender e entender os fundamentos, mecanismos e fluxos reais da arquitetura.
- **Explicações com Mecânica Real:** Sempre que um conceito for abordado (autenticação, headers, client-server, banco de dados, ciclo de vida do request), explicar a mecânica concreta: *quem faz*, *onde faz*, *qual arquivo executa* e *por que essa decisão foi tomada*.
- **Rastreabilidade Prática:** Apontar sempre os arquivos e funções exatas envolvidas no projeto (`Frontend/src/...`, `Backend/...`, `Database/...`), conectando a teoria ao código real.
- **Parceria Ativa:** Escrever códigos limpos e sustentáveis que permitam ao usuário continuar codando com total autonomia e clareza.
- **Autonomia na Homologação de Critérios (Palavra Final do Usuário):** É terminantemente **PROIBIDO** ao agente de IA marcar caixas de critérios de aceite (`[x]`) em arquivos de tasks, sprints ou documentação (`docs/DocsSprints/...`). Todos os critérios de aceite DEVEM permanecer sempre desmarcados (`[ ]`) para que o próprio usuário realize a conferência, validação e marcação manual no Git/GitHub Projects, mantendo a palavra final sobre as entregas.

---

## 5. Padrão de Engenharia de Cards e Tasks (GitHub Projects & Sprints)

Esta seção define o protocolo obrigatório para concepção, estruturação, sequenciamento e resolução de conflitos dos **Cards de Tarefas** de cada Sprint do InTEA, conforme documentado no Hub [visao_geral.md](file:///c:/Users/MWSS/OneDrive/Desktop/InTEA/docs/DocsSprints/visao_geral.md), nas tasks isoladas em [`docs/DocsSprints/tasks/`](file:///c:/Users/MWSS/OneDrive/Desktop/InTEA/docs/DocsSprints/tasks/) e nos relatórios de sprint em [`docs/DocsSprints/sprints/`](file:///c:/Users/MWSS/OneDrive/Desktop/InTEA/docs/DocsSprints/sprints/).

---


Nomenclatura, template de card, distribuição por responsável, sequenciamento e checklist de criação: [.agents/referencia/01-cards-e-sprints.md](.agents/referencia/01-cards-e-sprints.md). Consulte ao criar ou revisar cards.

---
## 6. Verificação e Auditoria Técnica de Tasks por Área (Quality Gate de Pré-Criação)

> [!IMPORTANT]
> **Princípio do Quality Gate Isolado (O Custo Exponencial do Erro de Design):**  
> Em projetos de engenharia de software para a área da saúde clínica, **um erro concebido no planejamento e propagado para o código custa até 100 vezes mais para ser corrigido**.  
> Nenhuma task pode ser aprovada ou cadastrada no GitHub Projects apenas porque "parece funcional" ou "faz sentido superficialmente".  
> **Cada task DEVE ser revisada isoladamente** sob o ponto de vista da sua coerência arquitetural, isolamento modular, integridade relacional no banco, segurança de políticas (RLS) e robustez visual de interface.

---

### Referências de qualidade por área (consultar sob demanda)

| Quando a tarefa envolver | Ler |
| :--- | :--- |
| Rotas, controllers, services, RLS, migrações, normalização | [02-qualidade-backend-e-banco.md](.agents/referencia/02-qualidade-backend-e-banco.md) |
| Componentes React, re-renders, ergonomia clínica, documentação | [03-qualidade-frontend-e-docs.md](.agents/referencia/03-qualidade-frontend-e-docs.md) |
| Histórico clínico, anotações, contexto DDA, multi-terapeuta | [04-arquiteturas-por-sprint.md](.agents/referencia/04-arquiteturas-por-sprint.md) |

---
### 6.5. Tabela de Anti-Padrões Proibidos no InTEA

Para rápida auditoria e revisão de código, consulte a tabela comparativa abaixo:

| Área | ❌ Anti-Padrão VETADO |  Padrão Arquitetural OBRIGATÓRIO |
| :--- | :--- | :--- |
| **BD/Back** | Executar `hard delete` físico em registros clínicos ou expor endpoints como `DELETE /api/paciente/:id/hard`. | Toda exclusão em dados clínicos é estritamente lógica (soft delete) com guarda mínima de 20 anos (Lei 13.787, Art. 6º). |
| **Back** | Checar privilégios de SuperAdmin ou autorização via `user_metadata` do Supabase. | Consultar tabela do banco (`public.terapeuta.is_super_admin`) ou `app_metadata` assinado pelo servidor. |
| **Front** | Omitir `isPausado` em `useClinicalTimer` ou pausar sem sincronizar via REST com o backend. | Passar `isPausado: isPausado` ao hook e disparar tanto WebSocket quanto REST (`sessaoService.pausar`). |
| **Front/Back** | Inserir jargões autorreferenciais de IA em códigos ou UIs ("Componente atendendo ao RF03", "100% auditado"). | Código limpo com comentários puramente técnicos e linguagem humana profissional. |
| **Processo** | Afirmar conclusão de tarefa ou aprovação de testes sem evidência empírica no terminal. | Executar o comando de verificação real e validar exit code 0 antes de qualquer afirmação. |
| **Back** | Rota de anotação clínica finalizar a sessão ativa. | Cada mutação pertence ao seu próprio recurso REST (`POST /api/anotacao` e `PATCH /api/sessao/:id/finalizar`). |
| **Back** | Retornar `500 Internal Server Error` para payload inválido. | Validar entrada com DTO/Zod e retornar `400 Bad Request` ou `422 Unprocessable Entity` (**RN02**). |
| **Back** | Extrair `terapeuta_id` do corpo da requisição (`req.body.terapeuta_id`). | Extrair `terapeuta_id` exclusivamente do token JWT autenticado (`req.user.id`) (**RF21**). |
| **BD** | Adicionar `paciente_id` na tabela `telemetria_evento`. | Consultar o paciente através do relacionamento pai existente `sessao_id -> paciente_id` (3FN). |
| **BD** | Adicionar `soft_delete` na tabela de eventos de telemetria. | Telemetria é stream append-only. Soft delete pertence exclusivamente a prontuários humanos (**RN05**). |
| **BD** | Subir migration alterando tabelas sem revisar políticas RLS existentes. | Auditar todas as políticas RLS do módulo para evitar bloqueios acidentais e testar permissões. |
| **Front** | Componente atômico de card chamar `axios` ou `useNavigate` diretamente. | Componentes atômicos são puros (props e callbacks). Apenas Páginas Mestre orquestram rotas e API. |
| **Front** | Atualizar a store global Zustand 20 vezes por segundo com streaming de telemetria. | Isolar telemetria em `useLiveTelemetry` e atualizar apenas os nós folha específicos de canvas/SVG. |
| **Front** | Exibir apenas spinner solto no centro da tela durante carregamentos. | Implementar Skeleton Loaders estruturais com as mesmas dimensões geométricas do conteúdo (zero CLS). |
| **Front** | Botão de finalização ou salvamento permitir cliques múltiplos repetidos. | Desabilitar botão no primeiro clique e exibir spinner de progresso (`isSubmitting`). |
| **Front/Back** | Misturar métricas heterogêneas de jogos distintos em um único gráfico evolutivo genérico. | Adotar arquitetura dual: **Nível 1 (Engajamento Universal)** para métricas transversais e **Nível 2 (Séries por Jogo)** segmentadas por `jogo_id`. |
| **Front/Back** | Obrigar todos os jogos a reportarem métricas clínicas idênticas no manifesto. | Cada jogo declara exclusivamente suas métricas específicas no manifesto; apenas engajamento e adesão são universais. |
| **Front/Back** | Exibir `Terapeuta #uuid` nas anotações clínicas por falta de JOIN no backend. | Enriquecer anotações com `autor: { id, nome, registro_profissional, especialidade }` via JOIN com `terapeuta` (**RF21**). |
| **Back** | Filtrar `GET /api/sessao?pacienteId=:id` apenas por `terapeuta_id = req.user.id`, escondendo sessões da equipe. | Quando o terapeuta tem vínculo ativo em `terapeuta_paciente`, exibir todo o histórico compartilhado do paciente (**RF18**, **RN04**). |
| **Back** | Permitir que um co-terapeuta edite/exclua anotação de outro colega ou remova o último terapeuta do paciente. | Leitura compartilhada na equipe (**RF18**), mas escrita restrita ao autor (**RF21** / `403`) e bloqueio de paciente órfão (`409`). |
| **Docs** | Documentar `pacienteId` em camelCase enquanto a API trafega `paciente_id` em snake_case. | Paridade exata caractere por caractere entre OpenAPI, DTOs de backend e tipos TypeScript de frontend. |
| **Docs** | Casos de teste manuais com payloads vagos ou reticências `...`. | Payloads JSON completos, precondições reais de banco e resultados esperados verificáveis. |

---

### 6.6. Checklist Operacional do Quality Gate (Executar Antes de Aprovar Qualquer Card)

Antes de aprovar e cadastrar formalmente um lote de cards para uma sprint, submeta cada card à checagem:

```markdown
### Quality Gate de Pré-Aprovação de Task
- [ ] 1. Rastreabilidade: O card está formalmente associado a um RF, RN ou RNF do Projeto_de_InTEA.pdf?
- [ ] 2. Responsabilidade Única: A rota ou componente faz APENAS aquilo para o qual foi desenhado?
- [ ] 3. Normalização de BD: Nenhuma chave estrangeira redundante foi inserida (ex: paciente_id em telemetria)?
- [ ] 4. Sentido Clínico de Colunas: A flag soft_delete está ausente em tabelas de streaming de telemetria?
- [ ] 5. Auditoria de RLS: Todas as políticas RLS novas e existentes foram revisadas contra bloqueios acidentais?
- [ ] 6. Desacoplamento Visual: Componentes atômicos são puros e Páginas Mestre orquestram rotas e serviços?
- [ ] 7. Estados de Interface: O design cobre os 4 estados visuais (Skeleton, Empty, Error amigável e Success)?
- [ ] 8. Resiliência de Ciclo de Vida: Há cleanup em useEffect e proteção contra clique duplo (isSubmitting)?
- [ ] 9. Fidelidade de Contratos: As chaves JSON no OpenAPI batem 100% com o backend e frontend?
- [ ] 10. Autonomia e Anti-Conflito: A fronteira de arquivos está delimitada sem colisão com outros membros?
- [ ] 11. Arquitetura Dual do Histórico: Métricas transversais limitadas a engajamento/adesão e métricas de jogo isoladas por `jogo_id` sem fallbacks (**RN02**)?
- [ ] 12. Contexto Pré-Sessão e Autoria: O contexto DDA segue o Contrato 2 antes do 1º evento (**RN03**) e anotações expõem a autoria real do especialista (**RF21**)?
- [ ] 13. Governança Multi-Terapeuta: A leitura do prontuário é compartilhada pela equipe vinculada (**RF18** / **RN04**), mas mutações são isoladas por autoria (`403`) e protegidas contra órfãos/concorrência (`409`)?
- [ ] 14. Inalterabilidade Clínica (Lei 13.787, Art. 6º): Inexistência de qualquer exclusão física (hard delete), assegurando guarda por no mínimo 20 anos?
- [ ] 15. Segurança de Autorização: Ausência total de bypass via `user_metadata` do Supabase, com validação exclusiva em banco de dados ou `app_metadata`?
- [ ] 16. Sincronização de Pausa: A prop `isPausado` é repassada ao `useClinicalTimer` e a pausa/retomada é sincronizada no backend via REST além do WebSocket?
- [ ] 17. Higiene Textual: O código e a UI estão 100% livres de jargões artificiais de IA ("Componente atendendo ao RF03", "100% auditado")?
- [ ] 18. Verification Before Completion: Houve execução empírica real de testes (`npm test`) com exit code 0 comprovado antes de declarar a conclusão?
```

---

