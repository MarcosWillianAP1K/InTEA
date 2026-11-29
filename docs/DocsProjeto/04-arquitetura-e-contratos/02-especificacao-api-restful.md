# Especificação dos Contratos RESTful da API — InTEA

> **Projeto:** InTEA — Interface do Terapeuta para Orquestração do Ecossistema de Games Terapêuticos  
> **Instituição:** Sistemas de Informação — Universidade Federal do Piauí (UFPI)  
> **Documento Mestre:** [Projeto_de_InTEA.pdf](file:///c:/Users/MWSS/OneDrive/Desktop/InTEA/docs/Projeto_de_InTEA.pdf)  
> **Especificação OpenAPI/Swagger:** [api-pacientes-jogos.md](file:///c:/Users/MWSS/OneDrive/Desktop/InTEA/docs/api-pacientes-jogos.md)  
> **Hub de Navegação:** [Índice Geral](file:///c:/Users/MWSS/OneDrive/Desktop/InTEA/docs/README.md)

---

## 1. Visão Geral da API e Semântica de Comunicação

A API RESTful do InTEA atua como a autoridade central de governança clínica, segurança e persistência do ecossistema. Opera sob HTTPS estrito com serialização de dados exclusivamente em **JSON**.

* **Base URL de Desenvolvimento:** `http://localhost:3000/api`
* **Documentação Viva Swagger UI:** `http://localhost:3000/api/docs`
* **Autenticação:** Padrão Bearer Token JWT via cabeçalho HTTP:
  ```http
  Authorization: Bearer <access_token>
  ```

---

## 2. Tabela Canônica de Códigos de Status HTTP do InTEA

A API adota semântica restrita de códigos de resposta, vedando qualquer uso ambíguo:

| Código HTTP | Semântica no InTEA | Cenário Obrigatório de Aplicação | Quando é PROIBIDO Usar |
| :---: | :--- | :--- | :--- |
| **`200 OK`** | Sucesso em consulta ou mutação síncrona | Resposta com dados em requisições `GET`, `PATCH` ou `PUT`. | Não usar para criação de novos recursos. |
| **`201 Created`** | Novo recurso instanciado com sucesso | Cadastro de paciente, emissão de sessão e inserção de anotação. | Não usar para consultas idempotentes simples. |
| **`204 No Content`** | Ação executada com sucesso sem payload | Exclusão lógica (*soft delete*) ou comandos de desvinculação. | Não usar quando o cliente precisa consumir o objeto resultante. |
| **`400 Bad Request`** | Erro de sintaxe, formato ou DTO | JSON quebrado, UUID inválido ou campos obrigatórios faltantes. | Não usar para falha de regra clínica de métrica (usar 422). |
| **`401 Unauthorized`** | Falha de autenticação | Token JWT ausente, expirado ou com assinatura inválida. | Não usar quando o usuário está logado mas sem acesso (usar 403). |
| **`403 Forbidden`** | Acesso negado por regra clínica (**RN04**) | Terapeuta sem vínculo com paciente ou pertencente a outra clínica. | Não usar para falha de credenciais de login (usar 401). |
| **`404 Not Found`** | Recurso inexistente ou inativo | Identificador de paciente, sessão ou jogo não localizado no banco. | Não usar para falhas semânticas de regras de negócio. |
| **`409 Conflict`** | Conflito de estado concorrente | Tentativa de parear sessão já ativa ou duplicar chave única. | Não usar para erros de validação sintática de formulário. |
| **`410 Gone`** | Recurso expirado de forma definitiva | Código PIN de pareamento cujo TTL de 15 minutos foi ultrapassado. | Não usar para tokens inexistentes ou malformatados (usar 404/400). |
| **`422 Unprocessable`** | Violação semântica de regra clínica (**RN02**) | Métrica sem `tipo_metrica` declarado ou valor fora do domínio. | Não usar para erros genéricos de sintaxe JSON. |
| **`500 Internal Error`** | Falha catastrófica de infraestrutura | Queda de rede do banco de dados ou erro inesperado de código. | **PROIBIDO** disparar 500 para regras de negócio previsíveis. |

---

## 3. Matriz de Endpoints por Domínio de Negócio

### 3.1. Módulo Terapeuta (`/api/terapeuta`)
Gerencia o ciclo de vida dos profissionais de saúde, perfis cadastrais e credenciais:

| Método | Endpoint | Middlewares de Segurança | Regra de Autorização |
| :---: | :--- | :--- | :--- |
| `POST` | `/api/terapeuta/login` | Nenhum (Público) | Autenticação via Supabase Auth com validação de conta ativa. |
| `POST` | `/api/terapeuta/logout` | `authMiddleware` | Encerramento de sessão e revogação de tokens. |
| `POST` | `/api/terapeuta/refresh` | Nenhum (Público) | Rotação segura de *refresh token* (**RF03**). |
| `GET` | `/api/terapeuta` | `authMiddleware` | Lista profissionais da mesma clínica (comum) ou global (SuperAdmin). |
| `GET` | `/api/terapeuta/:id` | `authMiddleware` | Visualização de dados profissionais com isolamento por clínica (**RN04**). |
| `POST` | `/api/terapeuta` | `authMiddleware, adminMiddleware` | **Exclusivo SuperAdmin:** Instancia novo perfil de terapeuta na clínica. |
| `PUT` | `/api/terapeuta/:id` | `authMiddleware, meMiddleware({ allowAdmin: true })` | Próprio terapeuta (sanitizado anti-IDOR) ou SuperAdmin. |
| `DELETE`| `/api/terapeuta/:id` | `authMiddleware, meMiddleware({ allowAdmin: true })` | Auto-inativação da conta (`status_ativo = false`) ou SuperAdmin. |
| `DELETE`| `/api/terapeuta/:id/hard` | `authMiddleware, adminMiddleware` | **Exclusivo SuperAdmin:** Exclusão física para ambiente de testes e CI/CD. |
| `PATCH` | `/api/terapeuta/:id/reativar` | `authMiddleware, adminMiddleware` | **Exclusivo SuperAdmin:** Reativação de conta profissional inativa. |

---

### 3.2. Módulo Paciente (`/api/paciente`)
Gerencia o prontuário dos indivíduos no espectro autista e a equipe multidisciplinar:

| Método | Endpoint | Middlewares de Segurança | Regra de Autorização |
| :---: | :--- | :--- | :--- |
| `GET` | `/api/paciente` | `authMiddleware` | Lista pacientes com vínculo com o terapeuta autenticado na mesma clínica. |
| `GET` | `/api/paciente/:id` | `authMiddleware, verificarVisibilidadePaciente` | Consulta detalhada do prontuário exigindo vínculo em `terapeuta_paciente`. |
| `POST` | `/api/paciente` | `authMiddleware` | Cadastra paciente, força `clinica_id` do autor e auto-vincula o criador. |
| `PUT` | `/api/paciente/:id` | `authMiddleware, verificarVisibilidadePaciente` | Atualização cadastral dos dados sociodemográficos e clínicos. |
| `DELETE`| `/api/paciente/:id` | `authMiddleware, verificarVisibilidadePaciente` | Soft delete clínico inativando o registro (`status_ativo = false`, **RN05**). |
| `GET` | `/api/paciente/:id/terapeutas` | `authMiddleware, verificarVisibilidadePaciente` | Lista os membros da equipe multidisciplinar vinculados ao paciente. |
| `POST` | `/api/paciente/:id/terapeutas` | `authMiddleware, verificarVisibilidadePaciente` | Associa um coterapeuta da mesma clínica ao caso (**RF18**). |
| `DELETE`| `/api/paciente/:id/terapeutas/:terapeutaId` | `authMiddleware, verificarVisibilidadePaciente` | Revoga o vínculo de acompanhamento de um coterapeuta específico. |

---

### 3.3. Módulo Sessão (`/api/sessao`)
Governa a orquestração do pareamento remoto, máquina de estados e laudos analíticos:

| Método | Endpoint | Middlewares de Segurança | Regra de Autorização |
| :---: | :--- | :--- | :--- |
| `POST` | `/api/sessao/iniciar` | `authMiddleware, verificarVisibilidadePaciente` | Cria sessão, valida paciente, gera PIN de 15 min e injeta contexto DDA Contrato 2 (**RN01**, **RN03**). |
| `GET` | `/api/sessao/contexto-sugerido/:pacienteId` | `authMiddleware, verificarVisibilidadePaciente` | Consulta gatilhos sensoriais da anamnese e histórico para calibração pré-sessão (**RF12**, **RF17**, **RN04**). |
| `GET` | `/api/sessao/:id` | `authMiddleware, sessaoMiddleware` | Consulta dados da sessão com proteção anti-IDOR (**RN01**, **RN04**). |
| `PATCH` | `/api/sessao/:id/finalizar` | `authMiddleware, sessaoMiddleware` | Finaliza formalmente a intervenção, publica no event bus (`sessao_finalizada` para a sala e cancelamento da janela de queda) e sintetiza o relatório da telemetria real (`SessaoIaAnaliseService.sintetizarRelatorio`, provisório até a Fase 5). |
| `DELETE`| `/api/sessao/:id/cancelar` | `authMiddleware, sessaoMiddleware` | Cancela sessão pendente e publica no event bus (`sessao_finalizada` com `status_sessao: "cancelada"`), cancelando a janela de queda. |
| `GET` | `/api/sessao/:token/status` | Nenhum (Público - Consumo pelo Tablet) | Validação do PIN `XXXX-XXXX` (alfabeto sem ambíguos `ABCDEFGHJKMNPQRSTUVWXYZ23456789` via `crypto.randomInt`) com TTL de 15 min. |
| `GET` | `/api/sessao/:id/resultado` | `authMiddleware, sessaoMiddleware` | Retorna o laudo em 3FN com fatos medidos da telemetria real (`intervencoes_dda` pelo máximo entre auditoria e telemetria; `estabilidade_foco` exibido como "Regularidade de Interação") (**RF14**). |
| `GET` | `/api/sessao/:id/exportar` | `authMiddleware, sessaoMiddleware` | Gera e faz streaming do arquivo PDF padronizado para impressão (**RF20**). |

---

### 3.4. Módulo Anotações de Prontuário (`/api/anotacao`)
Prontuário livre e evoluções de acompanhamento clínico com proteção estrita de autoria, busca longitudinal multidimensional e reativação:

| Método | Endpoint | Middlewares de Segurança | Regra de Autorização |
| :---: | :--- | :--- | :--- |
| `GET` | `/api/anotacao/:id` | `authMiddleware, resolverContextoAnotacaoPorId, verificarVisibilidadePaciente` | Consulta unificada com dados sanitizados do autor (`autor: { id, nome, registro, especialidade }` — **RF21**, **RN04**). |
| `POST` | `/api/anotacao` | `authMiddleware, resolverContextoAnotacaoUnificada, verificarVisibilidadePaciente` | Cria anotação para paciente ou sessão (tempo real no Cockpit) vinculando `req.user.id` (**RF13**, **RF16**, **RF21**). |
| `GET` | `/api/anotacao/paciente/:pacienteId` | `authMiddleware, resolverContextoPaciente, verificarVisibilidadePaciente` | Histórico longitudinal paginado com filtros avançados: `terapeutaId`, `sessaoId`, `dataInicio`, `dataFim`, `busca` (**RF16**, **RF19**, **RF21**, **RN04**). |
| `GET` | `/api/anotacao/sessao/:sessaoId` | `authMiddleware, resolverContextoSessao, verificarVisibilidadePaciente` | Lista cronológica de anotações registradas na sessão ativa com dados do autor (**RF16**, **RF21**, **RN04**). |
| `PATCH` | `/api/anotacao/:id` | `authMiddleware, resolverContextoAnotacaoPorId, verificarVisibilidadePaciente` | Edição de conteúdo permitida **exclusivamente ao terapeuta autor** da anotação (**RF21**). |
| `DELETE`| `/api/anotacao/:id` | `authMiddleware, resolverContextoAnotacaoPorId, verificarVisibilidadePaciente` | Soft delete clínico (`soft_delete = true`, **RN05**) restrito ao terapeuta autor (**RF21**). |
| `PATCH` | `/api/anotacao/:id/reativar` | `authMiddleware, resolverContextoAnotacaoParaReativar, verificarVisibilidadePaciente` | Reativação lógica (`soft_delete = false`) restrita ao autor da nota ou SuperAdmin (**RN05**, **RF21**, **RN04**). |
| `DELETE`| `/api/anotacao/:id/hard` | `authMiddleware, adminMiddleware, resolverContextoAnotacaoPorId` | **Exclusivo SuperAdmin:** Remoção física permanente em suítes de testes de CI/CD. |

---

### 3.5. Módulo Biblioteca de Jogos (`/api/jogos`)
Catálogo de jogos terapêuticos e manifestos técnicos homologados:

| Método | Endpoint | Middlewares de Segurança | Regra de Autorização |
| :---: | :--- | :--- | :--- |
| `GET` | `/api/jogos` | `authMiddleware` | Catálogo geral com filtros por objetivo clínico e status de instalação. |
| `GET` | `/api/jogos/:id` | `authMiddleware` | Retorna o manifesto técnico do jogo com declaração de `tipo_metrica` (**Contrato 1**). |

---

### 3.6. Gateway WebSocket (`/sessao` e `/`)

O middleware de handshake valida `handshake.auth.token` (JWT Supabase) via `supabase.auth.getUser`; token inválido ou erro recusa com `connect_error` `NAO_AUTORIZADO`, e ausência de token conecta como cliente anônimo. Em `entrar_sessao`/`entrar_sala`, o papel é decidido exclusivamente pelo servidor (`dispositivo` para anônimo; `terapeuta` ou `observador_equipe` para condutor/SuperAdmin; `observador_equipe` para não condutor somente se `PacienteModel.possuiAcessoClinico`). O ack retorna `{ sucesso, session_token, role }` e recusas saem em `erro_sessao { error, codigo }`.

| Código de Erro | Evento | Condição |
| :--- | :--- | :--- |
| `NAO_AUTORIZADO` | `connect_error` / `erro_sessao` | JWT inválido/erro no handshake; ou cliente anônimo pedindo papel diferente de `dispositivo`. |
| `SESSAO_NAO_ENCONTRADA` | `erro_sessao` | Sessão inexistente na entrada da sala. |
| `SESSAO_ENCERRADA` | `erro_sessao` | Sessão com status `finalizada`, `cancelada` ou `expirada`. |
| `TOKEN_EXPIRADO` | `erro_sessao` | PIN expirado enquanto a sessão está em `aguardando_pareamento`. |
| `JOGO_DIVERGENTE` | `erro_sessao` | `jogo_id` informado diverge do jogo configurado na sessão. |
| `PERMISSAO_NEGADA` | `erro_sessao` / `erro_telemetria` / `erro_comando` | JWT pedindo `dispositivo`; não condutor sem acesso clínico (**RN04**); telemetria de papel diferente de `dispositivo` na sala; comando de papel diferente de `terapeuta` (observador inclui `codigo_detalhado: "PERMISSAO_NEGADA_OBSERVADOR"`). |
| `SESSAO_NAO_INGRESSADA` | `erro_comando` | Comando emitido antes de ingressar na sala. |

* **Comandos e Auditoria:** Comandos entregues ao jogo carregam `emitido_por: "terapeuta"`. O painel inicia no nível `3` e envia `parametros: { nivelDda: 1..5 }`. Cada `ajustar_dificuldade_dda` aceito grava em `auditoria_sessao` `acao: "intervencao_dda"`, `origem: "terapeuta_web"` e `detalhes_json: { session_token, parametros, emitido_por }`.
* **Encerramento e Queda:** `finalizar_sessao` via WebSocket só é aceito de `terapeuta` na sala (token obtido da sala). `PATCH /api/sessao/:id/finalizar` e `DELETE /api/sessao/:id/cancelar` publicam no event bus, cancelando a janela de queda de 60s e emitindo `sessao_finalizada { session_token, status_sessao: "finalizada" | "cancelada", finalizado_em }` para a sala. O timer de queda de 60s só grava `interrompida_por_queda` e só notifica a sala se a sessão ainda estiver `em_andamento` ou `pausada`.
