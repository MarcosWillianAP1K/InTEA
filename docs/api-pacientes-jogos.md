# API de Pacientes, Jogos, Sessão e Telemetria

> **Versão da API:** `v1.0.0` | **Base URL:** `http://localhost:3000/api` | **Swagger UI:** `http://localhost:3000/api/docs` | **WebSocket Gateway:** `ws://localhost:3000/sessao`

---

## 1. Visão Geral e Padrões de Comunicação

A API REST do InTEA opera sob o padrão JSON sobre HTTP/HTTPS, seguindo a arquitetura MVC (Model-View-Controller) com Node.js, Express, TypeScript e persistência no PostgreSQL via Supabase.

### 1.1 Autenticação, Segurança e Governança de Dados (RLS e LGPD)

- Os endpoints protegidos exigem o cabeçalho `Authorization: Bearer <TOKEN_JWT>`, validado pelo `authMiddleware` via Supabase Auth.
- O controle de acesso clínico aos prontuários e dados confidenciais do paciente é reforçado pelo middleware `verificarVisibilidadePaciente` (**RN04**), que valida o vínculo ativo terapeuta-paciente e a mesma afiliação institucional clínica.
- **Defesa em Profundidade no Banco de Dados (Migration 021):** Todas as tabelas do schema `public` operam com **Row Level Security (RLS)** habilitado e políticas apoiadas por funções `SECURITY DEFINER` com `SET search_path = public` (`rls_is_super_admin()`, `rls_clinica_usuario()`, `rls_tem_vinculo_paciente(uuid)`, `rls_tem_acesso_sessao(uuid)`), prevenindo recursão infinita (`42P17`) e garantindo isolamento multi-tenant mesmo em acessos diretos ao banco.
- **Retenção Legal de 20 Anos e Bloqueio Físico de Hard Delete (Migration 022 —RN05 / Lei 13.787/2018 Art. 6º):** Prontuários clínicos (`paciente`, `anotacao_clinica`, `sessao`, `relatorio_sessao`) possuem proteção física no PostgreSQL via triggers `BEFORE DELETE` (`impedir_delete_fisico_prontuario()` e `impedir_modificacao_relatorio_sessao()`). Qualquer inativação é exclusivamente lógica (`status_ativo = false` ou `soft_delete = true`), sendo proibido o uso de rotas de exclusão física em ambiente produtivo.
- **Consentimento Parental Imutável (Migration 023 — LGPD Art. 14 §1º):** O tratamento de dados clínicos de crianças e adolescentes exige registro de consentimento específico e em destaque de ao menos um dos pais ou responsável legal na trilha *append-only* `public.consentimento_responsavel` (`GET/POST /api/paciente/:id/consentimento`).

### 1.2 Padrão de Respostas HTTP e Tratamento de Erros

Todas as respostas seguem formatos previsíveis:

- **Sucesso (200 OK / 201 Created):**

  ```json
  {
    "data": { ... } | [ ... ],
    "message": "Mensagem informativa opcional",
    "meta": { "total": 25, "page": 1, "limit": 10, "totalPages": 3 }
  }
  ```

- **Erro ou Rejeição de Validação (400, 401, 403, 404, 409, 422, 500):**

  ```json
  {
    "error": "Descrição resumida da falha",
    "detalhes": "Informação técnica complementar ou mensagem do banco",
    "erros": [ "Lista detalhada de inconsistências de validação DTO" ],
    "regraViolada": "Identificação de norma clínica (ex: RN02 - Fallback de Métrica Proibido)"
  }
  ```

### 1.3 Mapeamento de Códigos de Status HTTP

| Código | Significado HTTP | Cenário de Aplicação no InTEA |
| :--- | :--- | :--- |
| **`200 OK`** | Requisição bem-sucedida | Consultas GET, atualizações PUT/PATCH e validações aprovadas. |
| **`201 Created`** | Recurso criado com sucesso | Cadastro de paciente (`POST /api/paciente`) e novos vínculos (`POST /api/paciente/:id/terapeutas`). |
| **`400 Bad Request`** | Parâmetros ou payload inválidos | UUID malformado, CPF inválido, falha de validação DTO ou conflito institucional de clínicas. |
| **`401 Unauthorized`** | Não autenticado | Cabeçalho `Authorization` ausente, token malformado ou JWT expirado no Supabase Auth. |
| **`403 Forbidden`** | Acesso negado / Sem permissão | Terapeuta inativo, de clínica distinta ou sem vínculo ativo com o paciente (**RN04**). |
| **`404 Not Found`** | Recurso não encontrado | Paciente, terapeuta ou jogo inexistente no banco de dados. |
| **`409 Conflict`** | Conflito de integridade única ou estado de sessão | CPF já cadastrado, sessão já pareada/em andamento ou divergência entre o jogo executado e o selecionado na sessão. |
| **`410 Gone`** | Recurso expirado ou permanentemente indisponível | Token PIN de pareamento remoto expirado (TTL de 15 minutos esgotado) ou tentativa de operar sobre sessão cancelada/finalizada. |
| **`422 Unprocessable Entity`** | Regra de negócio violada | Validação estrita de telemetria rejeitada por violar a **RN02** (métrica sem tipo ou valor fora de domínio). |
| **`500 Internal Server Error`** | Erro interno do servidor | Exceção não tratada ou falha de conectividade com o banco Supabase. |

---

## 2. Módulo de Pacientes (`/api/paciente`)

### 2.1 Resumo dos Endpoints

| Método | Endpoint | Protegido | Requisito / Regra | Finalidade |
| :--- | :--- | :---: | :--- | :--- |
| `GET` | `/api/paciente` | Não | **RF19**, **RN05** | Lista pacientes com busca, filtros de idade e paginação |
| `GET` | `/api/paciente/:id` | Sim (JWT + Vínculo) | **RF06**, **RN04** | Consulta prontuário e dados completos do paciente |
| `POST` | `/api/paciente` | Sim (Recomendado) | **RF06**, **RF18** | Cadastra novo paciente e responsável principal |
| `PUT` | `/api/paciente/:id` | Sim (JWT + Vínculo) | **RF06**, **RN04** | Atualiza dados cadastrais do paciente |
| `DELETE` | `/api/paciente/:id` | Sim | **RN05**, **Lei 13.787/2018** | Soft delete: inativa o paciente preservando o prontuário pelo prazo legal mínimo de 20 anos |
| `PATCH` | `/api/paciente/:id/reativar` | Sim | **RN05** | Reativa paciente inativo (`status_ativo = true`) |
| `GET` | `/api/paciente/:id/consentimento` | Sim (JWT + Vínculo) | **LGPD Art. 14 §1º**, **RN04** | Consulta o estado vigente e o histórico imutável de consentimento parental do paciente |
| `POST` | `/api/paciente/:id/consentimento` | Sim (JWT + Vínculo) | **LGPD Art. 14 §1º**, **RN04**, **RN05** | Registra concessão ou revogação (*append-only*) de consentimento do responsável legal |
| `GET` | `/api/paciente/:id/terapeutas` | Sim (JWT + Vínculo) | **RF18**, **RN04** | Lista terapeutas da equipe multidisciplinar vinculados |
| `POST` | `/api/paciente/:id/terapeutas` | Sim (JWT) | **RF18**, **RF21** | Vincula um novo terapeuta da mesma clínica ao paciente |
| `DELETE` | `/api/paciente/:id/terapeutas/:terapeutaId` | Sim (JWT) | **RF18** | Remove o vínculo do terapeuta com o paciente |
| `GET` | `/api/paciente/:id/historico` | Sim (JWT + Vínculo) | **RF15**, **RF19**, **RN01**, **RN02**, **RN04**, **RN05** | Consulta histórico longitudinal (Engajamento geral e séries por jogo) |

---

### 2.2 Detalhamento de Rotas — Pacientes

#### Rota 1: Listar Pacientes com Busca e Paginação

- **Método:** `GET`

- **URL:** `/api/paciente`
- **Headers Requeridos:** `Content-Type: application/json`
- **Query Parameters:**

| Parâmetro | Tipo | Obrigatório | Padrão | Descrição | Exemplo |
| :--- | :---: | :---: | :---: | :--- | :--- |
| `nome` | `string` | Não | — | Busca textual parcial insensível a caixa alta/baixa (`ilike %termo%`) | `Henrique` |
| `cpf` | `string` | Não | — | Busca exata por CPF (aceita com ou sem máscara) | `529.982.247-25` |
| `idadeMin` | `integer` | Não | — | Idade mínima calculada sem drift de fuso horário | `4` |
| `idadeMax` | `integer` | Não | — | Idade máxima calculada sem drift de fuso horário | `12` |
| `incluirInativos` | `boolean` | Não | `false` | Se `true`, inclui pacientes inativados por soft delete | `false` |
| `all` | `boolean` | Não | `false` | Se `true`, solicita listagem de todos os pacientes cadastrados (requer privilégios de administrador — RN04) | `true` |
| `page` | `integer` | Não | `1` | Índice da página atual (início em 1) | `1` |
| `limit` | `integer` | Não | `10` | Registros por página (teto de segurança: máx 100) | `10` |

- **Exemplo de Chamada:**

  ```http
  GET /api/paciente?nome=Pedro&idadeMin=4&idadeMax=10&page=1&limit=10 HTTP/1.1
  Host: localhost:3000
  ```

- **Respostas:**
  - **Status `200 OK`:**

    ```json
    {
      "data": [
        {
          "id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
          "nome": "Pedro Henrique Silveira",
          "data_nascimento": "2018-06-15",
          "cpf": "529.982.247-25",
          "telefone": "(11) 98765-4321",
          "cep": "01310-100",
          "cidade": "São Paulo",
          "estado": "SP",
          "endereco": "Avenida Paulista",
          "bairro": "Bela Vista",
          "numero": "1000",
          "complemento": "Apto 42",
          "status_ativo": true,
          "clinica_id": "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11",
          "created_at": "2026-09-20T10:15:30.000Z",
          "updated_at": "2026-09-20T10:15:30.000Z",
          "responsaveis": [
            {
              "responsavel": {
                "id": "e2b74052-16a3-4813-9f87-217bc3c02341",
                "nome": "Juliana Silveira",
                "telefone": "(11) 99887-6655",
                "cpf": "364.721.890-50",
                "parentesco": "Mãe"
              }
            }
          ]
        }
      ],
      "meta": {
        "total": 1,
        "page": 1,
        "limit": 10,
        "totalPages": 1
      }
    }
    ```

  - **Status `401 Unauthorized`:**

    ```json
    {
      "error": "Acesso não autorizado. Forneça um token no cabeçalho Authorization: Bearer <token>."
    }
    ```

  - **Status `403 Forbidden` (RN04):**

    ```json
    {
      "error": "Acesso negado: apenas administradores podem visualizar todos os pacientes."
    }
    ```

  - **Status `500 Internal Server Error`:**

    ```json
    {
      "error": "Erro interno ao listar pacientes.",
      "detalhes": "Conexão recusada com o serviço Supabase."
    }
    ```

---

#### Rota 2: Consultar Prontuário e Detalhes de um Paciente

- **Método:** `GET`

- **URL:** `/api/paciente/:id`
- **Headers Requeridos:**
  - `Authorization: Bearer <TOKEN_JWT>`
- **Path Parameters:**
  - `id` (`string`, UUID obrigatório): Identificador único do paciente.
- **Segurança e Regras Clínicas:**
  - Protegido por `authMiddleware` e `verificarVisibilidadePaciente` (**RN04**).
  - O terapeuta só visualiza o prontuário caso possua vínculo ativo na tabela `terapeuta_paciente` e pertença à mesma clínica institucional. SuperAdmins possuem auditoria global.
- **Exemplo de Chamada:**

  ```http
  GET /api/paciente/7c9e6679-7425-40de-944b-e07fc1f90ae7 HTTP/1.1
  Host: localhost:3000
  Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI...
  ```

- **Respostas:**
  - **Status `200 OK`:**

    ```json
    {
      "data": {
        "id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
        "nome": "Pedro Henrique Silveira",
        "data_nascimento": "2018-06-15",
        "cpf": "529.982.247-25",
        "telefone": "(11) 98765-4321",
        "cep": "01310-100",
        "cidade": "São Paulo",
        "estado": "SP",
        "status_ativo": true,
        "responsaveis": [
          {
            "responsavel": {
              "id": "e2b74052-16a3-4813-9f87-217bc3c02341",
              "nome": "Juliana Silveira",
              "telefone": "(11) 99887-6655",
              "cpf": "364.721.890-50",
              "parentesco": "Mãe"
            }
          }
        ],
        "terapeutas": [
          {
            "terapeuta": {
              "id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
              "nome": "Dra. Carolina Mendes",
              "crp": "06/123456",
              "email": "carolina.mendes@intea.com.br"
            }
          }
        ]
      }
    }
    ```

  - **Status `400 Bad Request`:**

    ```json
    {
      "error": "O identificador do paciente deve ser um UUID válido."
    }
    ```

  - **Status `401 Unauthorized`:**

    ```json
    {
      "error": "Acesso não autorizado. Forneça um token no cabeçalho Authorization: Bearer <token>."
    }
    ```

  - **Status `403 Forbidden` (RN04 - Sem Vínculo ou Clínica Conflitante):**

    ```json
    {
      "error": "Acesso negado: o terapeuta não possui vínculo ativo com este paciente."
    }
    ```

  - **Status `404 Not Found`:**

    ```json
    {
      "error": "Paciente não encontrado."
    }
    ```

---

#### Rota 3: Cadastrar Novo Paciente e Responsável

- **Método:** `POST`

- **URL:** `/api/paciente`
- **Headers Requeridos:** `Content-Type: application/json`
- **Request Body (JSON):**
  - Objeto `CriarPacienteDTO`:
    - `nome` (`string`, obrigatório, mín. 3 caracteres)
    - `data_nascimento` (`string`, obrigatório, formato `YYYY-MM-DD`, não pode ser futura)
    - `cpf` (`string`, obrigatório, CPF válido com ou sem pontuação)
    - `clinica_id` (`string`, opcional, UUID da clínica)
    - `telefone` (`string`, opcional, telefone fixo ou celular com DDD)
    - `cep` (`string`, opcional, CEP 8 dígitos)
    - `cidade` (`string`, opcional)
    - `estado` (`string`, opcional, UF 2 letras)
    - `endereco` (`string`, opcional)
    - `bairro` (`string`, opcional)
    - `numero` (`string`, opcional)
    - `complemento` (`string`, opcional)
    - `responsavel` (`object`, opcional):
      - `nome` (`string`, obrigatório se responsavel enviado)
      - `telefone` (`string`, obrigatório)
      - `cpf` (`string`, opcional, CPF válido)
      - `email` (`string`, opcional, formato válido)
      - `parentesco` (`string`, opcional, ex: "Mãe", "Pai", "Tutor Legal")

- **Exemplo de Request Body:**

  ```json
  {
    "nome": "Lucas Gabriel Santos",
    "data_nascimento": "2019-04-10",
    "cpf": "123.456.789-09",
    "telefone": "(11) 97777-6666",
    "cep": "04567-000",
    "cidade": "São Paulo",
    "estado": "SP",
    "endereco": "Rua dos Pinheiros",
    "bairro": "Pinheiros",
    "numero": "320",
    "complemento": "Bloco B, Apto 12",
    "responsavel": {
      "nome": "Mariana Santos",
      "telefone": "(11) 98888-5555",
      "cpf": "987.654.321-12",
      "email": "mariana.santos@email.com",
      "parentesco": "Mãe"
    }
  }
  ```

- **Respostas:**
  - **Status `201 Created`:**

    ```json
    {
      "data": {
        "id": "e4f8d912-32a1-4bb6-9811-6677889900aa",
        "nome": "Lucas Gabriel Santos",
        "data_nascimento": "2019-04-10",
        "cpf": "123.456.789-09",
        "telefone": "(11) 97777-6666",
        "cep": "04567-000",
        "cidade": "São Paulo",
        "estado": "SP",
        "endereco": "Rua dos Pinheiros",
        "bairro": "Pinheiros",
        "numero": "320",
        "complemento": "Bloco B, Apto 12",
        "status_ativo": true,
        "created_at": "2026-09-23T18:00:00.000Z",
        "updated_at": "2026-09-23T18:00:00.000Z",
        "responsaveis": [
          {
            "responsavel": {
              "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
              "nome": "Mariana Santos",
              "telefone": "(11) 98888-5555",
              "cpf": "987.654.321-12",
              "parentesco": "Mãe"
            }
          }
        ]
      },
      "message": "Paciente cadastrado com sucesso."
    }
    ```

  - **Status `400 Bad Request` (Erros de Validação DTO):**

    ```json
    {
      "error": "Erro de validação nos dados do paciente.",
      "erros": [
        "O campo 'cpf' é obrigatório e deve ser um CPF válido.",
        "A data de nascimento informada não pode estar no futuro."
      ]
    }
    ```

  - **Status `409 Conflict` (Unicidade de CPF):**

    ```json
    {
      "error": "Já existe um paciente cadastrado com este CPF."
    }
    ```

  - **Status `500 Internal Server Error`:**

    ```json
    {
      "error": "Erro interno ao cadastrar paciente.",
      "detalhes": "database error: column does not exist"
    }
    ```

---

#### Rota 4: Atualizar Dados de um Paciente

- **Método:** `PUT`

- **URL:** `/api/paciente/:id`
- **Headers Requeridos:**
  - `Authorization: Bearer <TOKEN_JWT>`
  - `Content-Type: application/json`
- **Path Parameters:**
  - `id` (`string`, UUID obrigatório): ID do paciente a ser atualizado.
- **Segurança e Validação:**
  - Executa `authMiddleware` e `verificarVisibilidadePaciente` (**RN04**).
  - Rejeita payloads com CPF inválido, datas futuras ou campos incorretos.
- **Request Body (JSON):**

  ```json
  {
    "telefone": "(11) 99999-1122",
    "cidade": "Campinas",
    "estado": "SP",
    "endereco": "Avenida Barão de Itapura",
    "numero": "1500"
  }
  ```

- **Respostas:**
  - **Status `200 OK`:**

    ```json
    {
      "data": {
        "id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
        "nome": "Pedro Henrique Silveira",
        "telefone": "(11) 99999-1122",
        "cidade": "Campinas",
        "estado": "SP",
        "endereco": "Avenida Barão de Itapura",
        "numero": "1500",
        "status_ativo": true,
        "updated_at": "2026-09-23T18:15:00.000Z"
      },
      "message": "Paciente atualizado com sucesso."
    }
    ```

  - **Status `400 Bad Request`:**

    ```json
    {
      "error": "Erro de validação na atualização do paciente.",
      "erros": [
        "O campo 'telefone' fornecido possui formato inválido."
      ]
    }
    ```

  - **Status `401 Unauthorized`:**

    ```json
    {
      "error": "Token JWT inválido ou expirado."
    }
    ```

  - **Status `403 Forbidden`:**

    ```json
    {
      "error": "Acesso negado: o terapeuta não possui vínculo ativo com este paciente."
    }
    ```

  - **Status `404 Not Found`:**

    ```json
    {
      "error": "Paciente não encontrado para atualização."
    }
    ```

  - **Status `409 Conflict`:**

    ```json
    {
      "error": "Já existe outro paciente cadastrado com este CPF."
    }
    ```

---

#### Rota 5: Desativação de Paciente (Soft Delete - RN05)

- **Método:** `DELETE`

- **URL:** `/api/paciente/:id`
- **Regra Clínica RN05:**
  - Jamais apaga fisicamente registros de prontuários clínicos.
  - Define `status_ativo = false` e atualiza `updated_at`.
- **Path Parameters:**
  - `id` (`string`, UUID obrigatório).
- **Exemplo de Chamada:**

  ```http
  DELETE /api/paciente/7c9e6679-7425-40de-944b-e07fc1f90ae7 HTTP/1.1
  Host: localhost:3000
  ```

- **Respostas:**
  - **Status `200 OK`:**

    ```json
    {
      "data": {
        "id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
        "nome": "Pedro Henrique Silveira",
        "status_ativo": false,
        "updated_at": "2026-09-23T18:20:00.000Z"
      },
      "message": "Paciente desativado com sucesso (soft delete aplicado)."
    }
    ```

  - **Status `400 Bad Request`:**

    ```json
    {
      "error": "O parâmetro ID deve ser um UUID válido."
    }
    ```

  - **Status `404 Not Found`:**

    ```json
    {
      "error": "Paciente não encontrado para desativação."
    }
    ```

---

#### Rota 6: Reativar Paciente Inativo

- **Método:** `PATCH`

- **URL:** `/api/paciente/:id/reativar`
- **Path Parameters:** `id` (`string`, UUID obrigatório).
- **Respostas:**
  - **Status `200 OK`:**

    ```json
    {
      "data": {
        "id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
        "status_ativo": true,
        "updated_at": "2026-09-23T18:25:00.000Z"
      },
      "message": "Paciente reativado com sucesso."
    }
    ```

  - **Status `404 Not Found`:**

    ```json
    {
      "error": "Paciente não encontrado para reativação."
    }
    ```

---

#### Rota 7: Consultar e Registrar Consentimento Parental LGPD (Art. 14 §1º — Migration 023)

> **Política de Retenção Legal e Bloqueio de Hard Delete (Migration 022):** Em cumprimento à **RN05** e ao **Art. 6º da Lei nº 13.787/2018** (guarda obrigatória de prontuários por no mínimo 20 anos a partir do último registro), a exclusão física de pacientes é bloqueada no banco de dados pelo trigger `trg_bloqueio_delete_paciente` (`impedir_delete_fisico_prontuario()`) e pela restrição `ON DELETE RESTRICT` na trilha de auditoria (`auditoria_acesso_prontuario`). Rotas de exclusão física (`/hard`) não são utilizadas em operação clínica.

##### 7.1 Consultar Consentimento Parental (`GET /api/paciente/:id/consentimento`)

- **Método:** `GET`
- **URL:** `/api/paciente/:id/consentimento`
- **Headers Requeridos:** `Authorization: Bearer <TOKEN_JWT>`
- **Segurança:** Protegido por `authMiddleware`, `verificarVisibilidadePaciente` (**RN04**) e política RLS `consentimento_select_equipe` (`public.rls_tem_vinculo_paciente(paciente_id)`).
- **Respostas:**
  - **Status `200 OK`:**

    ```json
    {
      "data": {
        "paciente_id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
        "consentimento_ativo": true,
        "consentimento_vigente": {
          "id": "b71c4a90-2211-4f88-9a10-334455667788",
          "paciente_id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
          "responsavel_id": "e2b74052-16a3-4813-9f87-217bc3c02341",
          "terapeuta_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
          "versao_termo": "v1.0",
          "finalidades": [
            "acompanhamento_clinico",
            "telemetria_terapeutica",
            "relatorios_ia"
          ],
          "consentimento_concedido": true,
          "canal_coleta": "presencial_web",
          "created_at": "2026-11-08T14:00:00.000Z"
        },
        "historico": [
          {
            "id": "b71c4a90-2211-4f88-9a10-334455667788",
            "versao_termo": "v1.0",
            "consentimento_concedido": true,
            "canal_coleta": "presencial_web",
            "created_at": "2026-11-08T14:00:00.000Z"
          }
        ]
      },
      "message": "Consentimento parental consultado com sucesso."
    }
    ```

##### 7.2 Registrar ou Revogar Consentimento Parental (`POST /api/paciente/:id/consentimento`)

- **Método:** `POST`
- **URL:** `/api/paciente/:id/consentimento`
- **Headers Requeridos:** `Authorization: Bearer <TOKEN_JWT>`, `Content-Type: application/json`
- **Regras de Imutabilidade (Migration 023):**
  - A tabela `public.consentimento_responsavel` possui o trigger `trg_bloqueio_mutacao_consentimento` (`BEFORE UPDATE OR DELETE`) e `trg_bloqueio_truncate_consentimento` (`BEFORE TRUNCATE`).
  - Tanto a concessão (`consentimento_concedido: true`) quanto a eventual revogação (`consentimento_concedido: false`) são gravadas como novos registros *append-only* na trilha, preservando IP de origem, `User-Agent`, versão do termo e carimbo temporal UTC.
- **Request Body (JSON):**

  ```json
  {
    "responsavel_id": "e2b74052-16a3-4813-9f87-217bc3c02341",
    "versao_termo": "v1.0",
    "finalidades": [
      "acompanhamento_clinico",
      "telemetria_terapeutica",
      "relatorios_ia"
    ],
    "consentimento_concedido": true,
    "canal_coleta": "presencial_web",
    "observacoes": "Termo assinado presencialmente pela responsável legal na anamnese inicial."
  }
  ```

- **Respostas:**
  - **Status `201 Created`:** Registro imutável de consentimento gravado com sucesso.
  - **Status `400 Bad Request`:** Dados de entrada inválidos.
  - **Status `401 Unauthorized`:** Token JWT ausente ou inválido.
  - **Status `403 Forbidden`:** Terapeuta sem vínculo ativo com o paciente (**RN04**).
  - **Status `404 Not Found`:** Paciente não encontrado.

---

#### Rota 8: Listar Terapeutas Vinculados ao Paciente (Equipe Multidisciplinar)

- **Método:** `GET`

- **URL:** `/api/paciente/:id/terapeutas`
- **Headers Requeridos:** `Authorization: Bearer <TOKEN_JWT>`
- **Segurança:** `authMiddleware` + `verificarVisibilidadePaciente` (**RN04**).
- **Path Parameters:** `id` (`string`, UUID do paciente).
- **Respostas:**
  - **Status `200 OK`:**

    ```json
    {
      "data": [
        {
          "created_at": "2026-09-20T10:30:00.000Z",
          "terapeuta": {
            "id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
            "nome": "Dra. Carolina Mendes",
            "crp": "06/123456",
            "especialidade": "Psicologia Cognitivo-Comportamental",
            "email": "carolina.mendes@intea.com.br",
            "status_ativo": true
          }
        },
        {
          "created_at": "2026-09-22T14:10:00.000Z",
          "terapeuta": {
            "id": "4bb67a12-88ef-4109-b132-7c8899aabbcc",
            "nome": "Dr. Fernando Souza",
            "crp": "06/987654",
            "especialidade": "Fonoaudiologia",
            "email": "fernando.souza@intea.com.br",
            "status_ativo": true
          }
        }
      ]
    }
    ```

  - **Status `403 Forbidden`:**

    ```json
    {
      "error": "Acesso negado: o terapeuta não possui vínculo ativo com este paciente."
    }
    ```

  - **Status `404 Not Found`:**

    ```json
    {
      "error": "Paciente não encontrado ao listar terapeutas vinculados."
    }
    ```

---

#### Rota 9: Vincular Novo Terapeuta ao Paciente (RF18)

- **Método:** `POST`

- **URL:** `/api/paciente/:id/terapeutas`
- **Headers Requeridos:**
  - `Authorization: Bearer <TOKEN_JWT>`
  - `Content-Type: application/json`
- **Path Parameters:**
  - `id` (`string`, UUID do paciente).
- **Request Body (JSON):**

  ```json
  {
    "terapeuta_id": "4bb67a12-88ef-4109-b132-7c8899aabbcc"
  }
  ```

- **Regras de Validação:**
  - Bloqueia vínculo caso o paciente ou o terapeuta esteja inativo.
  - **Isolamento Multitenant Clínico:** Bloqueia a tentativa de associar profissionais pertencentes a clínicas distintas.

- **Respostas:**
  - **Status `201 Created`:**

    ```json
    {
      "message": "Terapeuta vinculado ao paciente com sucesso."
    }
    ```

  - **Status `400 Bad Request` (Bloqueio Institucional / Inativo):**

    ```json
    {
      "error": "Bloqueio de segurança: Não é permitido vincular terapeutas de clínicas diferentes."
    }
    ```

  - **Status `401 Unauthorized`:**

    ```json
    {
      "error": "Acesso não autorizado. Forneça um token no cabeçalho Authorization: Bearer <token>."
    }
    ```

  - **Status `404 Not Found`:**

    ```json
    {
      "error": "Terapeuta não encontrado para vinculação."
    }
    ```

---

#### Rota 10: Desvincular Terapeuta do Paciente (RF18)

- **Método:** `DELETE`

- **URL:** `/api/paciente/:id/terapeutas/:terapeutaId`
- **Headers Requeridos:** `Authorization: Bearer <TOKEN_JWT>`
- **Path Parameters:**
  - `id` (`string`, UUID do paciente).
  - `terapeutaId` (`string`, UUID do terapeuta a ser desvinculado).
- **Respostas:**
  - **Status `200 OK`:**

    ```json
    {
      "message": "Vínculo do terapeuta com o paciente removido com sucesso."
    }
    ```

  - **Status `400 Bad Request`:**

    ```json
    {
      "error": "O parâmetro \"terapeutaId\" deve ser um UUID válido."
    }
    ```

  - **Status `404 Not Found`:**

    ```json
    {
      "error": "Paciente não encontrado para desvincular terapeuta."
    }
    ```

#### Rota 11: Consultar Histórico Longitudinal do Paciente (Engajamento e Séries por Jogo)

- **Método:** `GET`
- **URL:** `/api/paciente/:id/historico`
- **Autenticação:** Obrigatória (`Bearer <TOKEN_JWT>`)
- **Regras Clínicas Aplicadas:** **RF15** (Prontuário Longitudinal), **RF19** (Filtros Avançados), **RN01** (Exclusão de Modo Livre), **RN02** (Tipagem Estrita sem Fallback), **RN04** (Vínculo Institucional e Mesma Clínica), **RN05** (Inalterabilidade / Soft Delete).
- **Headers Requeridos:**
  - `Authorization: Bearer <TOKEN_JWT>`
  - `Content-Type: application/json`

- **Parâmetros de Rota (Path Parameters):**

| Parâmetro | Tipo | Obrigatório | Descrição | Exemplo |
| :--- | :---: | :---: | :--- | :--- |
| `id` | `string (UUID)` | Sim | Identificador único UUID do paciente no Supabase | `a1b2c3d4-e5f6-7890-abcd-ef1234567890` |

- **Parâmetros de Consulta (Query Parameters):**

| Parâmetro | Tipo | Obrigatório | Padrão | Descrição | Exemplo |
| :--- | :---: | :---: | :--- | :--- |
| `jogoId` | `string (UUID)` | Não | — | Filtra séries temporais e laudos exclusivamente para aquele jogo específico | `f47ac10b-58cc-4372-a567-0e02b2c3d479` |
| `dataInicio` | `string (ISO 8601)` | Não | — | Filtro inicial do intervalo cronológico (UTC) | `2026-09-01T00:00:00.000Z` |
| `dataFim` | `string (ISO 8601)` | Não | — | Filtro final do intervalo cronológico (UTC) | `2026-10-20T23:59:59.999Z` |
| `page` | `integer` | Não | `1` | Página atual da listagem cronológica de sessões | `1` |
| `limit` | `integer` | Não | `20` | Quantidade de registros por página (teto de segurança: máx 100) | `20` |

- **Respostas da Rota:**

  - **Status `200 OK` (Sucesso — Sem `jogoId`: catálogo de jogos já jogados pelo paciente):**

    ```json
    {
      "data": {
        "paciente": {
          "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
          "nome": "Henrique Souza",
          "clinica_id": "c1d2e3f4-a5b6-7890-abcd-ef1234567890"
        },
        "engajamento_geral": {
          "total_sessoes_iniciadas": 10,
          "total_sessoes_finalizadas": 8,
          "total_sessoes_interrompidas": 2,
          "taxa_conclusao_percentual": 80.0,
          "taxa_recusa_percentual": 20.0,
          "tempo_total_segundos": 14400,
          "tempo_medio_sessao_segundos": 1800,
          "data_primeira_sessao": "2026-08-15T14:30:00.000Z",
          "data_ultima_sessao": "2026-10-18T16:00:00.000Z"
        },
        "jogos_jogados": [
          {
            "jogo_id": "f47ac10b-58cc-4372-a567-0e02b2c3d479",
            "nome_jogo": "Rastreio Visual e Foco Atenção",
            "total_partidas": 5,
            "data_ultima_partida": "2026-10-18T16:00:00.000Z"
          },
          {
            "jogo_id": "a9b1c2d3-4e5f-6789-0abc-def123456789",
            "nome_jogo": "Formas Calmas",
            "total_partidas": 3,
            "data_ultima_partida": "2026-10-10T14:00:00.000Z"
          }
        ]
      },
      "meta": {
        "page": 1,
        "limit": 20,
        "total": 10,
        "totalPages": 1
      }
    }
    ```

  - **Status `200 OK` (Sucesso — Com `jogoId` específico fornecido):**

    ```json
    {
      "data": {
        "paciente": {
          "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
          "nome": "Henrique Souza",
          "clinica_id": "c1d2e3f4-a5b6-7890-abcd-ef1234567890"
        },
        "engajamento_geral": {
          "total_sessoes_iniciadas": 10,
          "total_sessoes_finalizadas": 8,
          "total_sessoes_interrompidas": 2,
          "taxa_conclusao_percentual": 80.0,
          "taxa_recusa_percentual": 20.0,
          "tempo_total_segundos": 14400,
          "tempo_medio_sessao_segundos": 1800,
          "data_primeira_sessao": "2026-08-15T14:30:00.000Z",
          "data_ultima_sessao": "2026-10-18T16:00:00.000Z"
        },
        "historico_por_jogo": {
          "jogo_id": "f47ac10b-58cc-4372-a567-0e02b2c3d479",
          "nome_jogo": "Rastreio Visual e Foco Atenção",
          "total_partidas": 5,
          "metricas_declaradas": [
            {
              "nome": "tempo_reacao_ms",
              "tipo_metrica": "numerica",
              "agregacao": "media",
              "unidade": "ms",
              "rotulo": "Tempo Médio de Reação"
            },
            {
              "nome": "nivel_frustracao",
              "tipo_metrica": "ordinal",
              "agregacao": "ultimo",
              "unidade": "escala_1_5",
              "rotulo": "Índice de Frustração Estimado"
            },
            {
              "nome": "concluiu_meta_diaria",
              "tipo_metrica": "booleana",
              "agregacao": "ultimo",
              "rotulo": "Meta Terapêutica Cumprida"
            }
          ],
          "series_temporais": [
            {
              "sessao_id": "e1f2a3b4-5678-90ab-cdef-1234567890ab",
              "data_hora_fim": "2026-10-10T15:30:00.000Z",
              "dda_nivel_final": 2,
              "valores_metricas": {
                "tempo_reacao_ms": 420.5,
                "nivel_frustracao": "baixo",
                "concluiu_meta_diaria": true
              }
            },
            {
              "sessao_id": "d1e2f3a4-5678-90ab-cdef-1234567890ac",
              "data_hora_fim": "2026-10-18T16:00:00.000Z",
              "dda_nivel_final": 3,
              "valores_metricas": {
                "tempo_reacao_ms": 385.0,
                "nivel_frustracao": "baixo",
                "concluiu_meta_diaria": true
              }
            }
          ]
        }
      },
      "meta": {
        "page": 1,
        "limit": 20,
        "total": 5,
        "totalPages": 1
      }
    }
    ```

  - **Nota sobre séries de `GET /api/paciente/:id/historico/jogo/:jogoId`:** cada item de `series_temporais` inclui `agregacao` (`media` | `soma` | `ultimo` | `contagem_por_valor`) e, quando declarado no manifesto, `valor_alvo`. Em `contagem_por_valor` com `valor_alvo`, cada ponto da série representa o percentual (`%`) do valor alvo na sessão.

  - **Status `400 Bad Request` (Parâmetros inválidos ou datas invertidas):**

    ```json
    {
      "error": "Intervalo temporal inconsistente: 'dataInicio' não pode ser superior a 'dataFim'."
    }
    ```

  - **Status `401 Unauthorized` (Token ausente ou inválido):**

    ```json
    {
      "error": "Token de autenticação não fornecido ou expirado."
    }
    ```

  - **Status `403 Forbidden` (Sem vínculo ativo na clínica — RN04):**

    ```json
    {
      "error": "Acesso negado: terapeuta não possui vínculo ativo com este paciente ou pertence a outra clínica.",
      "regraViolada": "RN04 - Visibilidade por Vínculo Institucional"
    }
    ```

  - **Status `404 Not Found` (Paciente inexistente ou inativo):**

    ```json
    {
      "error": "Paciente com o ID informado não foi localizado ou está inativo."
    }
    ```

  - **Status `422 Unprocessable Entity` (Violação de Tipagem Estrita — RN02):**

    ```json
    {
      "error": "Inconsistência técnica no manifesto do jogo: a métrica 'acuracia_toque' não possui 'tipo_metrica' explicitado no manifesto cadastrado.",
      "regraViolada": "RN02 - Fallback de Métrica Proibido / Tipagem Estrita"
    }
    ```

---

## 3. Módulo da Biblioteca de Jogos (`/api/jogos`)

### 3.1 Resumo dos Endpoints

| Método | Endpoint | Protegido | Requisito / Regra | Finalidade |
| :--- | :--- | :---: | :--- | :--- |
| `GET` | `/api/jogos` | Não | **RF09**, **RF19** | Catálogo de jogos terapêuticos com filtros por objetivo clínico e status operacional (Acesso Livre) |
| `POST` | `/api/jogos` | Sim (JWT + Admin) | **RF09** | Cadastro de novo jogo com slug técnico automático e validação de manifesto |
| `GET` | `/api/jogos/:id` | Sim (JWT) | **RF09**, **RNF02** | Detalhes consolidados do jogo, manifesto clínico e laudo de conformidade |
| `PATCH` / `PUT` | `/api/jogos/:id` | Sim (JWT + Admin) | **RF09** | Atualização cadastral ou alteração de status operacional (`ativo`, `desativado`, `manutencao`, `em_breve`) |
| `DELETE` | `/api/jogos/:id` | Sim (JWT + Admin) | **RF09** | Hard delete físico (com proteção relacional e bloqueio caso possua sessões) |
| `POST` | `/api/jogos/validar-manifesto` | Sim (JWT) | **RNF02**, **RN02** | Validação sintática e semântica de manifesto de jogo |
| `POST` | `/api/jogos/:id/validar-telemetria` | Não (PIN/Token) | **RN02**, **RNF02** | Validação estrita de evento antes de persistir no prontuário |

---

### 3.2 Detalhamento de Rotas — Jogos

#### Rota 1: Catálogo Geral de Jogos (Biblioteca Terapêutica)

- **Método:** `GET`
- **URL:** `/api/jogos`
- **Query Parameters:**

| Parâmetro | Tipo | Obrigatório | Padrão | Descrição | Exemplo |
| :--- | :---: | :---: | :---: | :--- | :--- |
| `objetivo` | `string` | Não | — | Filtro por objetivo clínico (ex: `foco_atencional`, `regulacao_emocional`, `linguagem`) | `foco_atencional` |
| `status` | `string` | Não | — | Filtro por status operacional (`ativo`, `desativado`, `manutencao`, `em_breve`) | `ativo` |
| `page` | `integer` | Não | `1` | Página atual dos resultados | `1` |
| `limit` | `integer` | Não | `10` | Quantidade de jogos retornados por página | `10` |

- **Exemplo de Chamada:**

  ```http
  GET /api/jogos?objetivo=foco_atencional&status=ativo&page=1&limit=10 HTTP/1.1
  Host: localhost:3000
  ```

- **Respostas:**
  - **Status `200 OK`:**

    ```json
    {
      "data": [
        {
          "id": "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d",
          "id_jogo": "aventura-das-cores",
          "nome": "Aventura das Cores",
          "descricao": "Estimula atenção compartilhada e reconhecimento facial através de estímulos cromáticos.",
          "versao": "1.2.0",
          "status": "ativo",
          "objetivo_clinico": "foco_atencional",
          "metricas_suportadas": [
            {
              "id_metrica": "tempo_resposta",
              "tipo_metrica": "numerica",
              "agregacao": "media",
              "unidade": "segundos"
            },
            {
              "id_metrica": "nivel_frustracao",
              "tipo_metrica": "categorica",
              "agregacao": "contagem_por_valor",
              "valores": ["baixo", "medio", "alto"]
            }
          ]
        }
      ],
      "total": 1,
      "page": 1,
      "limit": 10,
      "totalPages": 1
    }
    ```

  - **Status `500 Internal Server Error`:**

    ```json
    {
      "error": "Erro ao listar catálogo de jogos"
    }
    ```

---

#### Rota 2: Cadastrar Novo Jogo no Catálogo

- **Método:** `POST`
- **URL:** `/api/jogos`
- **Headers Requeridos:** `Content-Type: application/json`
- **Descrição Técnica:**
  - Cria um novo jogo no catálogo clínico.
  - O identificador técnico (`id_jogo`) é gerado automaticamente a partir do `nome` (em minúsculas, substituindo espaços e pontuações por hífens).
  - O campo `status` operacional pode ser informado (`ativo`, `desativado`, `manutencao`, `em_breve`), tendo como padrão `'ativo'`.
  - As métricas passam por validação formal de integridade contra o Contrato 1 (**RN02** e **RNF02**), exigindo `agregacao` obrigatória (`media`, `soma`, `ultimo` ou `contagem_por_valor`) compatível com `tipo_metrica` (`numerica`: `media | soma | ultimo`; `categorica`: `contagem_por_valor | ultimo`). O campo opcional `valor_alvo` (string) é aceito apenas com `contagem_por_valor` e deve constar em `valores`.
  - **Manifesto v2 (opcional):** `descricao` do jogo (até 500 caracteres); em cada métrica, `descricao` (até 300) e `papel_dda` (`desempenho` exige categórica com `contagem_por_valor` e `valor_alvo`; `tempo_reacao`, `ociosidade` e `erro_execucao` exigem numérica; cada papel uma vez só); e `parametros_ajustaveis`, a lista do que o DDA pode mudar (`id`, `descricao`, `tipo` `numero`/`inteiro`/`booleano`, `min`, `max`, `passo_maximo`, `padrao`, `aumentar_dificulta`, `gatilhos` contidos em `gatilhos_suportados`). Exemplo completo em `docs/ModelosDeContratos/manifestoGame.json`.

- **Exemplo de Request Body:**

  ```json
  {
    "nome": "Labirinto das Emoções",
    "descricao": "Jogo para treino de reconhecimento de expressões e regulação afetiva.",
    "versao": "1.0.0",
    "objetivo_clinico": "regulacao_emocional",
    "status": "ativo",
    "metricas_suportadas": [
      {
        "id_metrica": "tempo_decisao",
        "tipo_metrica": "numerica",
        "agregacao": "media",
        "unidade": "segundos"
      },
      {
        "id_metrica": "expressao_identificada",
        "tipo_metrica": "categorica",
        "agregacao": "contagem_por_valor",
        "valores": ["alegria", "tristeza", "raiva", "neutro"]
      }
    ]
  }
  ```

- **Respostas:**
  - **Status `201 Created`:**

    ```json
    {
      "data": {
        "id": "e9876543-21ba-4c5d-6e7f-8a9b0c1d2e3f",
        "id_jogo": "labirinto-das-emocoes",
        "nome": "Labirinto das Emoções",
        "descricao": "Jogo para treino de reconhecimento de expressões e regulação afetiva.",
        "versao": "1.0.0",
        "status": "ativo",
        "objetivo_clinico": "regulacao_emocional",
        "metricas_suportadas": [
          {
            "id_metrica": "tempo_decisao",
            "tipo_metrica": "numerica",
            "agregacao": "media",
            "unidade": "segundos"
          },
          {
            "id_metrica": "expressao_identificada",
            "tipo_metrica": "categorica",
            "agregacao": "contagem_por_valor",
            "valores": ["alegria", "tristeza", "raiva", "neutro"]
          }
        ]
      },
      "message": "Jogo cadastrado com sucesso"
    }
    ```

  - **Status `400 Bad Request` / `422 Unprocessable Entity`:**
    Retornado quando há campos ausentes ou erro de validação do `ManifestoValidator` (ex.: `agregacao` ausente/incompatível com `tipo_metrica`, ou `valor_alvo` usado fora de `contagem_por_valor` ou ausente em `valores`).

    ```json
    {
      "error": "Campos obrigatórios ausentes: nome, versao e metricas_suportadas"
    }
    ```

---

#### Rota 3: Consultar Detalhes Consolidados de um Jogo Específico

- **Método:** `GET`
- **URL:** `/api/jogos/:id`
- **Path Parameters:**
  - `id` (`string`, obrigatório): UUID ou slug (`id_jogo`) do jogo.
- **Descrição Técnica:**
  - Endpoint único canônico consolidado que retorna tanto os metadados do jogo (`id`, `id_jogo`, `nome`, `descricao`, `versao`, `status`, `objetivo_clinico`, `metricas_suportadas`) quanto o laudo de conformidade clínica do manifesto (`validacao: { valido, erros }`).

- **Exemplo de Chamada:**

  ```http
  GET /api/jogos/aventura-das-cores HTTP/1.1
  Host: localhost:3000
  ```

- **Respostas:**
  - **Status `200 OK`:**

    ```json
    {
      "data": {
        "id": "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d",
        "id_jogo": "aventura-das-cores",
        "nome": "Aventura das Cores",
        "descricao": "Estimula atenção compartilhada e reconhecimento facial.",
        "versao": "1.2.0",
        "status": "ativo",
        "objetivo_clinico": "foco_atencional",
        "metricas_suportadas": [
          {
            "id_metrica": "tempo_resposta",
            "tipo_metrica": "numerica",
            "agregacao": "media",
            "unidade": "segundos"
          },
          {
            "id_metrica": "nivel_frustracao",
            "tipo_metrica": "categorica",
            "agregacao": "contagem_por_valor",
            "valores": ["baixo", "medio", "alto"]
          }
        ]
      },
      "validacao": {
        "valido": true,
        "erros": []
      }
    }
    ```

  - **Status `404 Not Found`:**

    ```json
    {
      "error": "Jogo não encontrado"
    }
    ```

---

#### Rota 4: Atualizar Metadados ou Status Operacional do Jogo

- **Método:** `PATCH` ou `PUT`
- **URL:** `/api/jogos/:id`
- **Path Parameters:**
  - `id` (`string`, obrigatório): UUID ou slug (`id_jogo`) do jogo.
- **Request Body (campos opcionais):**
  - `nome` (`string`): Novo nome do jogo.
  - `descricao` (`string`): Nova descrição clínica.
  - `versao` (`string`): Nova versão semântica (ex: `1.3.0`).
  - `objetivo_clinico` (`string`): Novo objetivo clínico.
  - `status` (`string`): Novo status operacional (`ativo`, `desativado`, `manutencao`, `em_breve`).
  - `metricas_suportadas` (`array`): Novo conjunto de métricas suportadas.

- **Exemplo de Chamada (Suspensão para Manutenção):**

  ```http
  PATCH /api/jogos/aventura-das-cores HTTP/1.1
  Host: localhost:3000
  Content-Type: application/json

  {
    "status": "manutencao",
    "descricao": "Temporariamente suspenso para ajuste de latência."
  }
  ```

- **Respostas:**
  - **Status `200 OK`:**

    ```json
    {
      "data": {
        "id": "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d",
        "id_jogo": "aventura-das-cores",
        "nome": "Aventura das Cores",
        "descricao": "Temporariamente suspenso para ajuste de latência.",
        "versao": "1.2.0",
        "status": "manutencao",
        "objetivo_clinico": "foco_atencional",
        "metricas_suportadas": [...]
      },
      "message": "Jogo atualizado com sucesso"
    }
    ```

  - **Status `400 Bad Request`:**

    ```json
    {
      "error": "Status inválido. Valores permitidos: ativo, desativado, manutencao, em_breve"
    }
    ```

  - **Status `404 Not Found`:**

    ```json
    {
      "error": "Jogo não encontrado"
    }
    ```

---

#### Rota 5: Exclusão Permanente do Jogo (Hard Delete / Dev)

- **Método:** `DELETE`
- **URL:** `/api/jogos/:id`
- **Path Parameters:**
  - `id` (`string`, obrigatório): UUID ou slug (`id_jogo`) do jogo.
- **Descrição Técnica:**
  - Exclusão física do registro da tabela `public.jogo`.
  - **Proteção Relacional:** Caso o jogo possua sessões vinculadas na tabela `public.sessao`, o banco de dados rejeita a operação com código `23503` (Foreign Key Restrict). O servidor intercepta essa restrição e responde com **`409 Conflict`**, recomendando a inativação através do status `desativado`.

- **Exemplo de Chamada:**

  ```http
  DELETE /api/jogos/labirinto-das-emocoes HTTP/1.1
  Host: localhost:3000
  ```

- **Respostas:**
  - **Status `200 OK` (Excluído com Sucesso):**

    ```json
    {
      "message": "Jogo excluído permanentemente com sucesso",
      "data": {
        "id": "e9876543-21ba-4c5d-6e7f-8a9b0c1d2e3f",
        "id_jogo": "labirinto-das-emocoes",
        "nome": "Labirinto das Emoções"
      }
    }
    ```

  - **Status `409 Conflict` (Possui Sessões Vinculadas):**

    ```json
    {
      "error": "Não é possível excluir o jogo pois existem sessões clínicas vinculadas a ele. Altere o status do jogo para 'desativado' usando PATCH /api/jogos/:id."
    }
    ```

  - **Status `404 Not Found`:**

    ```json
    {
      "error": "Jogo não encontrado"
    }
    ```

---

#### Rota 6: Validação Externa de Manifesto de Jogos (Contrato 1 - RNF02)

- **Método:** `POST`

- **URL:** `/api/jogos/validar-manifesto`
- **Headers Requeridos:** `Content-Type: application/json`
- **Descrição Técnica:**
  - Submete um arquivo ou payload de manifesto para validação formal prévia à homologação no catálogo.
  - Valida presença de `id_jogo`, `nome`, `versao`, `objetivos_clinicos` (códigos do catálogo; `objetivo_clinico`, se vier, precisa estar na lista), `gatilhos_suportados` (códigos do catálogo de gatilhos, pode ser vazio), `metricas_suportadas`, tipagem estrita de cada métrica (`numerica` ou `categorica`), `agregacao` obrigatória (`media`, `soma`, `ultimo` ou `contagem_por_valor`) compatível com `tipo_metrica` e `valor_alvo` opcional (somente com `contagem_por_valor`, devendo existir em `valores`).
- **Exemplo de Request Body Válido:**

  ```json
  {
    "id_jogo": "som-dos-animais",
    "nome": "O Som dos Animais",
    "versao": "2.0.1",
    "objetivo_clinico": "desenvolvimento_linguagem",
    "objetivos_clinicos": ["desenvolvimento_linguagem"],
    "gatilhos_suportados": ["som_alto"],
    "metricas_suportadas": [
      {
        "id_metrica": "acertos_consecutivos",
        "tipo_metrica": "numerica",
        "agregacao": "media",
        "unidade": "pontos"
      },
      {
        "id_metrica": "resposta_vocal",
        "tipo_metrica": "categorica",
        "agregacao": "contagem_por_valor",
        "valores": ["imitou", "apontou", "nao_respondeu"],
        "valor_alvo": "imitou"
      }
    ]
  }
  ```

- **Respostas:**
  - **Status `200 OK` (Manifesto Homologado):**

    ```json
    {
      "valido": true,
      "data": {
        "id_jogo": "som-dos-animais",
        "nome": "O Som dos Animais",
        "versao": "2.0.1",
        "metricas_suportadas": [
          {
            "id_metrica": "acertos_consecutivos",
            "tipo_metrica": "numerica",
            "agregacao": "media",
            "unidade": "pontos"
          },
          {
            "id_metrica": "resposta_vocal",
            "tipo_metrica": "categorica",
            "agregacao": "contagem_por_valor",
            "valores": ["imitou", "apontou", "nao_respondeu"],
            "valor_alvo": "imitou"
          }
        ]
      }
    }
    ```

  - **Status `400 Bad Request` / `422 Unprocessable Entity` (Manifesto Inválido / Métricas Sem Tipo ou Agregação Inválida):**

    ```json
    {
      "valido": false,
      "error": "Manifesto do jogo inválido",
      "erros": [
        "A métrica 'engajamento' não possui 'tipo_metrica' estritamente definido. [RN02] É proibido fallback automático para métricas sem tipagem explícita."
      ]
    }
    ```

---

#### Rota 7: Validação de Telemetria com Tipagem Estrita (RN02)

- **Método:** `POST`

- **URL:** `/api/jogos/:id/validar-telemetria`
- **Headers Requeridos:** `Content-Type: application/json`
- **Contexto Clínico & Diretriz RN02:**
  - **Regra Inviolável:** Métricas clínicas coletadas dos jogos sem tipo explícito ou com valores incompatíveis **NUNCA** devem ser gravadas no prontuário nem tratadas arbitrariamente como dados categóricos.
  - Se a métrica violar o manifesto ou o domínio definido, o endpoint recusa a gravação retornando **`422 Unprocessable Entity`**, resguardando os relatórios médicos e algoritmos clínicos de dados espúrios.
- **Path Parameters:**
  - `id` (`string`, obrigatório): Identificador do jogo no catálogo.
- **Request Body (JSON):**
  - `token_sessao` (`string`, obrigatório): Token identificador da sessão ativa.
  - `data_hora` (`string`, formato ISO 8601 UTC): Carimbo temporal do evento.
  - `tipo_evento` (`string`, obrigatório): Ex: `coleta_metrica`, `interacao_paciente`.
  - `dados` (`object`, obrigatório):
    - `id_metrica` (`string`, obrigatório): Identificador registrado no manifesto.
    - `valor` (`number` | `string`, obrigatório): Valor apurado no jogo.

- **Exemplo 1 — Telemetria Aprovada (Métrica Numérica):**

  ```json
  {
    "token_sessao": "sessao-clinica-98a1-b2c3",
    "data_hora": "2026-09-23T15:30:00Z",
    "tipo_evento": "coleta_metrica",
    "dados": {
      "id_metrica": "tempo_resposta",
      "valor": 2.45
    }
  }
  ```

  - **Resposta `200 OK`:**

    ```json
    {
      "podeGravar": true,
      "tipoDetectado": "numerica",
      "metricaHomologada": {
        "id_metrica": "tempo_resposta",
        "tipo_metrica": "numerica",
        "unidade": "segundos"
      }
    }
    ```

- **Exemplo 2 — Telemetria Rejeitada por Violação da RN02 (Status 422):**
  - Requisição com valor textual em métrica definida como numérica no manifesto:

  ```json
  {
    "token_sessao": "sessao-clinica-98a1-b2c3",
    "data_hora": "2026-09-23T15:31:00Z",
    "tipo_evento": "coleta_metrica",
    "dados": {
      "id_metrica": "tempo_resposta",
      "valor": "resposta_muito_rapida"
    }
  }
  ```

  - **Resposta `422 Unprocessable Entity`:**

    ```json
    {
      "podeGravar": false,
      "error": "A métrica 'tempo_resposta' é do tipo numérica, mas recebeu valor não numérico: 'resposta_muito_rapida'",
      "regraViolada": "RN02 - Fallback de Métrica Proibido"
    }
    ```

- **Exemplo 3 — Telemetria Rejeitada por Valor Fora do Domínio Categórico (Status 422):**
  - Requisição para a métrica `nivel_frustracao` (domínio: `["baixo", "medio", "alto"]`) com valor `"desesperado"`:

  ```json
  {
    "token_sessao": "sessao-clinica-98a1-b2c3",
    "data_hora": "2026-09-23T15:32:00Z",
    "tipo_evento": "coleta_metrica",
    "dados": {
      "id_metrica": "nivel_frustracao",
      "valor": "desesperado"
    }
  }
  ```

  - **Resposta `422 Unprocessable Entity`:**

    ```json
    {
      "podeGravar": false,
      "error": "O valor 'desesperado' não pertence ao domínio permitido para a métrica 'nivel_frustracao': [baixo, medio, alto]",
      "regraViolada": "RN02 - Fallback de Métrica Proibido"
    }
    ```

- **Status `404 Not Found` (Jogo Inexistente):**

  ```json
  {
    "error": "Jogo não encontrado"
  }
  ```

---

## 4. Módulo de Gestão de Sessão e Pareamento Remoto (`/api/sessao`)

### 4.1 Resumo dos Endpoints

| Método | Endpoint | Protegido | Requisito / Regra | Finalidade |
| :--- | :--- | :---: | :--- | :--- |
| `GET` | `/api/sessao/codigo-pareamento` | Sim (JWT) | **RF10** | Gera código legível único de pareamento remoto (PIN) |
| `POST` | `/api/sessao/iniciar` | Sim (JWT + Vínculo) | **RF12**, **RF13**, **RN01**, **RN03**, **RN04** | Inicia nova sessão clínica ou em modo livre, emite token e vincula contexto DDA |
| `GET` | `/api/sessao/contexto-sugerido/:pacienteId` | Sim (JWT + Vínculo) | **RF12**, **RF17**, **RN04** | Consulta gatilhos sensoriais do paciente e contexto sugerido para o modal pré-sessão |
| `POST` | `/api/sessao/parear` | Não (Launcher Game) | **RF10**, **RNF03** | Handshake de pareamento remoto do tablet/VR confirmando conexão ativa |
| `GET` | `/api/sessao/:id` | Sim (JWT) | **RF12**, **RN04** | Consulta dados completos e estado atual da sessão por UUID interno |
| `GET` | `/api/sessao/token/:token` | Sim (JWT) | **RF10** | Consulta dados da sessão através do código alfanumérico (PIN) |
| `GET` | `/api/sessao/:token/status` | Não | **RF10**, **RNF04** | Polling de status e diagnóstico de presença do dispositivo remoto |
| `PATCH` | `/api/sessao/:id/finalizar` | Sim (JWT) | **RF13**, **RF17**, **RF21**, **RN01**, **RN04**, **RN05**, **RNF06** | Encerra formalmente a sessão, aciona síntese de IA e grava na trilha de auditoria |
| `DELETE` | `/api/sessao/:id/cancelar` | Sim (JWT) | **RF12**, **RF13**, **RN05** | Cancela antecipadamente sessão pendente antes da conclusão clínica |
| `PATCH` | `/api/sessao/:id/status` | Sim (JWT) | **RF12** | Transição manual controlada da máquina de estados (FSM) da sessão |
| `GET` | `/api/sessao/:id/resultado` | Sim (JWT + Vínculo) | **RF14**, **RF17**, **RN01**, **RN04**, **RN05** | Consulta consolidada de resultados, IA (3FN), anotações e paciente pós-sessão |
| `GET` | `/api/sessao/:id/exportar` | Sim (JWT + Vínculo) | **RF20**, **RN04**, **RN05**, **RNF06** | Exportação de laudo clínico estruturado e anonimizado (LGPD) para impressão e PDF |

---

### 4.2 Detalhamento de Rotas — Sessão

#### Rota 1: Gerar Código Legível de Pareamento Remoto (PIN)

- **Método:** `GET`
- **URL:** `/api/sessao/codigo-pareamento`
- **Headers Requeridos:** `Authorization: Bearer <TOKEN_JWT>`
- **Finalidade:** Gera um código PIN legível e único no formato `XXXX-XXXX` (ex.: `4M5S-8U7B`), sorteado com `crypto.randomInt` sobre o alfabeto sem caracteres ambíguos `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (sem `O`, `0`, `I`, `1`, `L`), garantindo unicidade no banco de dados para digitação no jogo externo.
- **Respostas:**
  - **Status `200 OK`:**

    ```json
    {
      "codigo": "4M5S-8U7B"
    }
    ```

  - **Status `401 Unauthorized`:** Token JWT ausente ou expirado.
  - **Status `500 Internal Server Error`:** Erro ao gerar código único após 10 tentativas consecutivas.

---

#### Rota 2: Iniciar Nova Sessão Clínica ou Modo Livre (RF12, RN01, RN03)

- **Método:** `POST`
- **URL:** `/api/sessao/iniciar`
- **Headers Requeridos:**
  - `Authorization: Bearer <TOKEN_JWT>`
  - `Content-Type: application/json`
- **Segurança e Regras Clínicas:**
  - Protegido por `authMiddleware` e `verificarVisibilidadePaciente` (**RN04**).
  - **RN01 (Modo Livre vs. Sessão Clínica):**
    - Se `modo_sessao = "sessao_clinica"`, `paciente_id` é obrigatório.
    - Se `modo_sessao = "modo_livre"`, `paciente_id` deve ser nulo.
  - **RN03 (Injeção Prévia de Contexto DDA — Contrato 2):** Valida e estrutura os parâmetros pré-sessão (`nivel_estresse_inicial`, `gatilhos_sensoriais_evitar`, `objetivo_clinico`) em estrita aderência ao **Contrato 2 (`contextoPreSessao.json`)**. Aplica mapeamento determinístico para escala de estresse (1..2 $\rightarrow$ `"baixo"`, 3 $\rightarrow$ `"medio"`, 4..5 $\rightarrow$ `"alto"`). Caso os parâmetros sejam omitidos ou `usar_fallback_padrao: true`, aplica o **Fallback Clínico Parametrizado (Figura 5)** herdando os gatilhos cadastrados do paciente e definindo estresse baixo (`1`). Garante que o pacote DDA seja entregue ao socket/jogo no handshake antes do primeiro evento de telemetria contínua.
  - **Gatilhos sensoriais por código:** `gatilhos_sensoriais_evitar` só aceita os códigos do catálogo `Backend/api/sessao/models/gatilho-sensorial.ts`: `som_alto`, `luz_piscante`, `pressao_tempo`, `mudanca_brusca`, `estimulo_visual_excessivo`, `vibracao`. O rótulo da tela (ex.: "Som Alto") também é aceito e convertido. Valor fora do catálogo retorna `400` (`Gatilho sensorial desconhecido: ...`). Texto da anamnese sem código correspondente não é descartado: segue em `gatilhos_texto_livre`, que o terapeuta e o agente leem e o jogo ignora.
  - **Limite do jogo escolhido:** quando o manifesto declara `gatilhos_suportados` e `objetivos_clinicos`, gatilho marcado fora de `gatilhos_suportados` ou objetivo fora de `objetivos_clinicos` retorna **`422`**. O objetivo trafega como código (`foco_atencional`); o rótulo antigo ("Foco Atencional") é convertido. No fallback, dos gatilhos da ficha ficam só os que o jogo suporta. Jogo sem esses campos (anterior à migration 029) não é filtrado.
  - **RN01 (Bloqueio em Modo Livre):** Partidas em `modo_livre` não admitem calibração clínica de paciente, rejeitando qualquer tentativa com status **`400 Bad Request`**.
  - Cria a sessão no estado `aguardando_pareamento` com TTL de 15 minutos (**RNF03**).
- **Request Body (JSON):**
  - Objeto `CriarSessaoDTO`:
    - `terapeuta_id` (`string`, UUID obrigatório): Identificador do profissional.
    - `jogo_id` (`string`, UUID obrigatório): Jogo terapêutico selecionado no catálogo.
    - `paciente_id` (`string`, UUID opcional/obrigatório conforme modalidade).
    - `modo_sessao` (`string`, opcional): `"sessao_clinica"` (padrão) ou `"modo_livre"`.
    - `codigo_pareamento` (`string`, obrigatório): PIN gerado previamente.
    - `contexto_dda_json` (`object`, opcional): Parâmetros pré-sessão para o Agente de IA DDA (ex: estresse inicial, gatilhos a evitar).
- **Exemplo de Request Body:**

  ```json
  {
    "terapeuta_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
    "jogo_id": "8b5a034f-9e77-4ad3-9b6e-1d54e5cf4291",
    "paciente_id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
    "modo_sessao": "sessao_clinica",
    "codigo_pareamento": "4M5S-8U7B",
    "contexto_dda_json": {
      "estresse_inicial": 2,
      "gatilhos_a_evitar": ["som_alto", "mudanca_brusca"],
      "objetivo_clinico": "Foco atencional e regulação sensorial"
    }
  }
  ```

- **Respostas:**
  - **Status `201 Created`:**

    ```json
    {
      "data": {
        "session_id": "e4f8d912-32a1-4bb6-9811-6677889900aa",
        "session_token": "4M5S-8U7B",
        "status_sessao": "aguardando_pareamento",
        "modo_sessao": "sessao_clinica",
        "paciente_id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
        "expira_em": "2026-10-07T23:45:00.000Z"
      }
    }
    ```

  - **Status `400 Bad Request` (Violação RN01 ou Campos Ausentes):**

    ```json
    {
      "error": "O paciente_id é obrigatório para sessões clínicas (RN01)"
    }
    ```

  - **Status `401 Unauthorized`:** Token JWT ausente ou inválido.
  - **Status `403 Forbidden` (RN04):** Terapeuta sem vínculo com o paciente indicado.

---

#### Rota 2.1: Contexto Clínico Sugerido Pré-Sessão (RF12, RF17, RN04)

- **Método:** `GET`
- **URL:** `/api/sessao/contexto-sugerido/:pacienteId`
- **Headers Requeridos:** `Authorization: Bearer <TOKEN_JWT>`
- **Segurança e Regras Clínicas:**
  - Protegido por `authMiddleware` e `verificarVisibilidadePaciente` (**RN04**).
  - Consulta os gatilhos sensoriais do prontuário do paciente (`dados_clinicos` e `paciente_gatilho`) e o contexto da última intervenção finalizada.
  - Abastece o pré-preenchimento do modal de configuração pré-sessão no Frontend (**Figura 11** e **Figura 5**).
- **Respostas:**
  - **Status `200 OK`:** Retorna a sugestão clínica categorizada no Envelope Pattern.

    ```json
    {
      "data": {
        "sugestao_contexto": {
          "nivel_estresse_sugerido": "baixo",
          "gatilhos_sensoriais_cadastrados": [
            "Sons Altos ou Repentinos",
            "Luzes Estroboscópicas / Piscantes"
          ],
          "objetivo_clinico_sugerido": "Foco atencional e regulação sensorial",
          "origem": "anamnese_padrao"
        }
      },
      "message": "Contexto clínico sugerido recuperado com sucesso."
    }
    ```

  - **Status `400 Bad Request`:** UUID do paciente inválido.
  - **Status `401 Unauthorized`:** Token JWT ausente ou expirado.
  - **Status `403 Forbidden` (RN04):** Terapeuta sem vínculo ativo ou pertencente a outra clínica.
  - **Status `404 Not Found`:** Paciente não encontrado.

---

#### Rota 3: Handshake de Pareamento Remoto (RF10, RNF03)

- **Método:** `POST`
- **URL:** `/api/sessao/parear`
- **Headers Requeridos:** `Content-Type: application/json`
- **Descrição Técnica:**
  - Endpoint consumido pelo executável do jogo externo (tablet Android, PC ou VR).
  - Valida o `session_token`, checa o TTL efêmero de 15 minutos e executa transição atômica de `aguardando_pareamento` para `em_andamento` via função SQL `parear_sessao_dispositivo` (Migration 027).
  - **PIN de uso único:** uma vez consumido no primeiro pareamento, qualquer segunda chamada a `POST /api/sessao/parear` com o mesmo `session_token` retorna **`409 Conflict`**.
  - **Emissão de `device_token`:** gera uma credencial aleatória para o dispositivo pareado e armazena no banco apenas o hash SHA-256 (`public.sessao_credencial_dispositivo.token_hash`). O `device_token` em texto claro é retornado **apenas nesta resposta** (`data.conexao.device_token`) e deve ser usado pelo jogo no handshake WebSocket e nas chamadas REST de telemetria.
  - **Privacidade no dispositivo:** a resposta entregue ao jogo omite `paciente_id` e `terapeuta_id` de `data.sessao`, bem como `id_paciente` e `id_terapeuta` de `data.contexto_pre_sessao`.
  - Dispara notificação imediata via WebSocket no namespace `/sessao` para o Cockpit do terapeuta e registra auditoria clínica (`dispositivo_pareado`).
- **Request Body (JSON):**
  - Objeto `ParearSessaoDTO`:
    - `session_token` (`string`, obrigatório): Código PIN digitado no dispositivo.
    - `jogo_id` (`string`, opcional): Aceita o **UUID do jogo** ou o **`id_jogo` do manifesto** (coluna `jogo.codigo` em `public.jogo`). Se informado, valida correspondência com o jogo selecionado pelo terapeuta; divergência retorna `409 Conflict`.
    - `dispositivo_info` (`object`, opcional): Metadados do hardware (modelo, resolução, SO, versão do jogo).
- **Exemplo de Request Body:**

  ```json
  {
    "session_token": "4M5S-8U7B",
    "jogo_id": "game-core-01",
    "dispositivo_info": {
      "tipo_dispositivo": "tablet",
      "modelo": "Samsung Galaxy Tab S9",
      "sistema_operacional": "Android 14",
      "resolucao": "2560x1600",
      "versao_jogo": "1.2.0"
    }
  }
  ```

- **Respostas:**
  - **Status `200 OK` (Pareamento Confirmado):**

    ```json
    {
      "data": {
        "sessao": {
          "id": "e4f8d912-32a1-4bb6-9811-6677889900aa",
          "session_token": "4M5S-8U7B",
          "status_sessao": "em_andamento",
          "modo_sessao": "sessao_clinica",
          "jogo_id": "8b5a034f-9e77-4ad3-9b6e-1d54e5cf4291",
          "data_hora_inicio": "2026-10-07T23:30:15.000Z",
          "dispositivo_info": {
            "tipo_dispositivo": "tablet",
            "modelo": "Samsung Galaxy Tab S9",
            "sistema_operacional": "Android 14",
            "resolucao": "2560x1600",
            "versao_jogo": "1.2.0"
          },
          "contexto_dda": {
            "nivel_estresse_inicial": "baixo",
            "gatilhos_sensoriais_evitar": ["som_alto", "mudanca_brusca"],
            "objetivo_clinico": "Foco atencional e regulação sensorial",
            "contexto_paciente": {
              "nivel_estresse_inicial": "baixo",
              "gatilhos_sensoriais_evitar": ["som_alto", "mudanca_brusca"],
              "objetivo_clinico": "Foco atencional e regulação sensorial"
            }
          }
        },
        "contexto_pre_sessao": {
          "token_sessao": "4M5S-8U7B",
          "contexto_paciente": {
            "nivel_estresse_inicial": "baixo",
            "gatilhos_sensoriais_evitar": ["som_alto", "mudanca_brusca"],
            "objetivo_clinico": "Foco atencional e regulação sensorial"
          }
        },
        "conexao": {
          "url": "ws://localhost:3000/sessao",
          "canal": "session_4M5S-8U7B",
          "device_token": "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90",
          "pareado_em": "2026-10-07T23:30:15.000Z"
        }
      },
      "message": "Dispositivo pareado com sucesso."
    }
    ```

    > **Nota:** `data.contexto_pre_sessao` é incluído apenas em sessões clínicas (`modo_sessao = "sessao_clinica"`) e não contém `id_paciente` nem `id_terapeuta`. Em sessões `modo_livre`, o campo é omitido.

  - **Status `400 Bad Request`:** `session_token` ausente/inválido ou estado incompatível com pareamento.
  - **Status `404 Not Found`:** Sessão não encontrada para o PIN fornecido.
  - **Status `409 Conflict`:** Sessão já pareada/em andamento (PIN já consumido em um `/parear` anterior) ou divergência entre `jogo_id` informado (UUID ou `jogo.codigo`) e o jogo selecionado na sessão.
  - **Status `410 Gone` (RNF03):** Token PIN expirado (TTL de 15 minutos ultrapassado) ou sessão já finalizada/cancelada.

---

#### Rota 4: Consultar Detalhes da Sessão por UUID

- **Método:** `GET`
- **URL:** `/api/sessao/:id`
- **Headers Requeridos:** `Authorization: Bearer <TOKEN_JWT>`
- **Path Parameters:** `id` (`string`, UUID obrigatório).
- **Respostas:**
  - **Status `200 OK`:** Retorna dados cadastrais, status da FSM, timestamps, contexto DDA e dispositivo pareado.
  - **Status `401 Unauthorized`:** Token ausente ou inválido.
  - **Status `404 Not Found`:** Sessão não encontrada.

---

#### Rota 5: Consultar Sessão por Código de Pareamento (PIN)

- **Método:** `GET`
- **URL:** `/api/sessao/token/:token`
- **Headers Requeridos:** `Authorization: Bearer <TOKEN_JWT>`
- **Path Parameters:** `token` (`string`, obrigatório, ex: `4M5S-8U7B`).
- **Respostas:**
  - **Status `200 OK`:** Sessão localizada com sucesso.
  - **Status `404 Not Found`:** Código de sessão inválido ou inexistente.

---

#### Rota 6: Polling de Status e Presença do Dispositivo (RF10, RNF04)

- **Método:** `GET`
- **URL:** `/api/sessao/:token/status`
- **Path Parameters:** `token` (`string`, PIN da sessão).
- **Respostas:**
  - **Status `200 OK`:**

    ```json
    {
      "data": {
        "id": "e4f8d912-32a1-4bb6-9811-6677889900aa",
        "session_token": "4M5S-8U7B",
        "status_sessao": "em_andamento",
        "modo_sessao": "sessao_clinica",
        "dispositivo_info": { "modelo": "Samsung Galaxy Tab S9" },
        "presenca_dispositivo": {
          "conectado": true,
          "bateria": 84,
          "latencia_ms": 18,
          "qualidade_sinal": "excelente"
        },
        "expira_em": "2026-10-07T23:45:00.000Z",
        "data_hora_inicio": "2026-10-07T23:30:15.000Z"
      }
    }
    ```

  - **Status `404 Not Found`:** Sessão não encontrada.

---

#### Rota 7: Encerramento Formal e Sumarização Clínica (RF13, RF17, RF21, RN01, RN05, RNF06)

- **Método:** `PATCH`
- **URL:** `/api/sessao/:id/finalizar`
- **Headers Requeridos:**
  - `Authorization: Bearer <TOKEN_JWT>`
  - `Content-Type: application/json`
- **Path Parameters:** `id` (`string`, UUID ou session token).
- **Contexto Clínico e Regras:**
  - O terapeuta encerra formalmente a intervenção terapêutica no Cockpit.
  - Transiciona a FSM para `finalizada` e carimba `data_hora_fim`.
  - Publica no event bus (`sessao:finalizada`), fazendo o gateway WebSocket cancelar qualquer janela de queda de 60s pendente e emitir `sessao_finalizada` (`{ session_token, status_sessao: "finalizada", finalizado_em }`) para a sala.
  - Registra evento imutável na trilha de auditoria clínica (`sessao_finalizada`).
  - **Síntese do Relatório da Sessão (RF17):**
    - Se `modo_sessao = "sessao_clinica"` e paciente vinculado: sintetiza o relatório a partir da **telemetria real** via `SessaoIaAnaliseService.sintetizarRelatorio(sessao, telemetria, intervencoesRegistradas)` e persiste em `relatorio_sessao` (comportamento provisório até a integração com o `Agente-InTEA` na Fase 5). O antigo gerador com valores fixos foi removido.
    - `intervencoes_dda` corresponde ao maior valor entre as ações `intervencao_dda` gravadas em `auditoria_sessao` e os eventos DDA presentes na telemetria (não há estimativa a partir de erros).
    - `analises_ia` traz apenas fatos medidos (precisão, tempo médio de resposta, regularidade de interação, ajustes registrados, gatilhos e objetivo informados), sem julgamento clínico.
    - Na agregação (`classificarAcerto`), `id_metrica: "acerto"` aceita `true`, `1` ou `"sim"` como acerto e `false`, `0` ou `"nao"` como erro; eventos que trazem apenas medida (como `tempo_resposta`) não contam como novo toque.
    - Se `modo_sessao = "modo_livre"` (**RN01**): não gera relatório nem persiste em prontuário.
- **Request Body (JSON - Opcional):**

  ```json
  {
    "anotacoes_clinicas": "Paciente apresentou evolução notável no tempo de reação e excelente autorregulação nas fases com estímulos cromáticos complexos."
  }
  ```

- **Respostas:**
  - **Status `200 OK` (Sessão Clínica Finalizada com Relatório IA — 3FN):**

    ```json
    {
      "data": {
        "id": "e4f8d912-32a1-4bb6-9811-6677889900aa",
        "session_token": "4M5S-8U7B",
        "status_sessao": "finalizada",
        "modo_sessao": "sessao_clinica",
        "terapeuta_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
        "paciente_id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
        "jogo_id": "8b5a034f-9e77-4ad3-9b6e-1d54e5cf4291",
        "data_hora_inicio": "2026-10-07T23:30:15.000Z",
        "data_hora_fim": "2026-10-07T23:55:20.000Z",
        "relatorio": {
          "sessao_id": "e4f8d912-32a1-4bb6-9811-6677889900aa",
          "conteudo": "Paciente apresentou evolução notável no tempo de reação e excelente autorregulação nas fases com estímulos cromáticos complexos.",
          "dados_ia_json": {
            "token_sessao": "4M5S-8U7B",
            "duracao_segundos": 1505,
            "resumo": {
              "taxa_conclusao": 92.4,
              "intervencoes_dda": 2
            },
            "analises_ia": [
              "Precisão de 92.5%: 37 acertos e 3 erros em 40 tentativas avaliadas.",
              "Tempo médio de resposta: 1.42 segundos (40 amostras).",
              "Regularidade de interação: 88% (classificação 'alta').",
              "2 ajuste(s) de dificuldade (Ajuste Dinâmico de Dificuldade) registrado(s) na sessão."
            ],
            "metricas_agregadas": [
              {
                "id_metrica": "tempo_reacao_ms",
                "valor_dominante": "320",
                "tendencia": "decrescente"
              }
            ]
          },
          "created_at": "2026-10-07T23:55:20.000Z"
        }
      }
    }
    ```

  - **Status `200 OK` (Sessão em Modo Livre Finalizada — RN01):**

    Partidas em Modo Livre não geram, não processam e não persistem relatórios clínicos nem telemetria. O objeto `paciente` é `null` e o campo `relatorio` é retornado como `null` (sem persistência na tabela `public.relatorio_sessao`):

    ```json
    {
      "data": {
        "id": "b1c2d3e4-5678-90ab-cdef-1234567890ab",
        "session_token": "9K2L-1A4C",
        "status_sessao": "finalizada",
        "modo_sessao": "modo_livre",
        "terapeuta_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
        "paciente_id": null,
        "paciente": null,
        "jogo_id": "8b5a034f-9e77-4ad3-9b6e-1d54e5cf4291",
        "data_hora_inicio": "2026-10-07T23:00:00.000Z",
        "data_hora_fim": "2026-10-07T23:25:00.000Z",
        "relatorio": null
      },
      "message": "Sessão em Modo Livre encerrada com sucesso. Nenhuma telemetria ou relatório clínico persistido em prontuário (RN01)."
    }
    ```

  - **Status `400 Bad Request`:** Sessão já finalizada, cancelada, expirada ou ainda não pareada.
  - **Status `401 Unauthorized`:** Token JWT ausente ou expirado.
  - **Status `404 Not Found`:** Sessão não encontrada.

---

#### Rota 8: Cancelamento Antecipado de Sessão (RF12, RF13, RN05)

- **Método:** `DELETE`
- **URL:** `/api/sessao/:id/cancelar`
- **Headers Requeridos:** `Authorization: Bearer <TOKEN_JWT>`
- **Path Parameters:** `id` (`string`, UUID da sessão).
- **Regras:** Impede cancelamento de sessões já encerradas (`finalizada`, `expirada` ou `cancelada`), retornando status 400. Registra auditoria com motivo e estado anterior, e publica no event bus (`sessao:cancelada`) para que o gateway WebSocket cancele a janela de queda e emita `sessao_finalizada` (`{ session_token, status_sessao: "cancelada", finalizado_em }`) para a sala.
- **Respostas:**
  - **Status `200 OK`:**

    ```json
    {
      "data": {
        "id": "e4f8d912-32a1-4bb6-9811-6677889900aa",
        "status_sessao": "cancelada"
      }
    }
    ```

  - **Status `400 Bad Request`:** Tentativa de cancelar sessão em status terminal.
  - **Status `404 Not Found`:** Sessão não encontrada.

---

#### Rota 9: Atualização de Status da Máquina de Estados (FSM)

- **Método:** `PATCH`
- **URL:** `/api/sessao/:id/status`
- **Headers Requeridos:** `Authorization: Bearer <TOKEN_JWT>`, `Content-Type: application/json`
- **Request Body (JSON):**

  ```json
  {
    "status": "em_andamento"
  }
  ```

- **Valores Aceitos:** `aguardando_pareamento`, `conectado`, `em_andamento`, `finalizada`, `expirada`, `cancelada`.
- **Respostas:**
  - **Status `200 OK`:** Status atualizado com sucesso.
  - **Status `400 Bad Request`:** Status inválido ou campo ausente.

---

#### Rota 10: Consulta Consolidada dos Resultados da Sessão (RF14, RF17, RN01, RN04, RN05)

- **Método:** `GET`
- **URL:** `/api/sessao/:id/resultado`
- **Headers Requeridos:** `Authorization: Bearer <TOKEN_JWT>`
- **Path Parameters:** `id` (`string`, UUID da sessão).
- **Contexto Clínico e Regras:**
  - Recupera a consolidação clínica completa de uma sessão já finalizada para exibição na Tela de Resultados web (`/sessao/:id/resultado`).
  - **Identificador Âncora 3FN:** O relatório clínico é identificado unicamente por `sessao_id` (PK compartilhada com a sessão pai, relação 1:1, sem colunas redundantes de `paciente_id` ou `terapeuta_id`).
  - **Autorização e Vínculo Institucional (RN04):** Requer que o terapeuta requisitante autenticado possua vínculo ativo com o paciente na mesma clínica (`public.terapeuta_tem_acesso_paciente(s.paciente_id)`). Caso contrário, a API retorna **`403 Forbidden`**. SuperAdmins possuem bypass auditado.
  - **Regra de Ouro do Modo Livre (RN01):** Partidas em Modo Livre (`modo_sessao = "modo_livre"`) retornam metadados operacionais da partida com `paciente: null`, `paciente_id: null` e omitem `relatorio` (`relatorio: null`), pois nenhuma linha é inserida na tabela `public.relatorio_sessao`.
  - **Validação de Ciclo:** Se a sessão ainda estiver em andamento (`em_andamento`) ou pendente (`aguardando_pareamento`), a requisição é rejeitada com **`400 Bad Request`**.
  - **Indicador `estabilidade_foco` (Regularidade de Interação):** O campo de dados mantém o nome `estabilidade_foco`, mas na interface é apresentado como **"Regularidade de Interação"**; mede a constância do número de eventos por janela de tempo, não foco nem acerto.
  - **Contagem de Intervenções e Síntese Provisória:** `intervencoes_dda` reflete o maior valor entre as ações `intervencao_dda` gravadas em `auditoria_sessao` e eventos DDA da telemetria. Até a integração com o `Agente-InTEA` (Fase 5), `analises_ia` traz apenas fatos medidos pela síntese real (`SessaoIaAnaliseService.sintetizarRelatorio`).
- **Respostas:**
  - **Status `200 OK` (Sessão Clínica Finalizada com Sucesso):**

    ```json
    {
      "data": {
        "sessao": {
          "id": "e4f8d912-32a1-4bb6-9811-6677889900aa",
          "session_token": "4M5S-8U7B",
          "status_sessao": "finalizada",
          "modo_sessao": "sessao_clinica",
          "data_hora_inicio": "2026-10-07T23:30:15.000Z",
          "data_hora_fim": "2026-10-07T23:55:20.000Z",
          "duracao_segundos": 1505,
          "duracao_formatada": "25 min 5s"
        },
        "cabecalho": {
          "paciente": {
            "id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
            "nome": "Lucas Gabriel Santos",
            "data_nascimento": "2019-04-10",
            "idade_anos": 7,
            "diagnostico": "TEA Nível 2 de Suporte",
            "gatilhos_evitar": ["som_alto", "luz_forte"],
            "nivel_estresse_inicial": 2
          },
          "terapeuta": {
            "id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
            "nome": "Dra. Juliana Ferreira",
            "registro_profissional": "CRP 06/123456",
            "crefito": "CRP 06/123456",
            "especialidade": "Terapia Ocupacional / Psicologia"
          },
          "jogo": {
            "id": "8b5a034f-9e77-4ad3-9b6e-1d54e5cf4291",
            "nome": "Exploradores da Galáxia Sensorial",
            "titulo": "Exploradores da Galáxia Sensorial",
            "versao": "1.2.0",
            "descricao": "Jogo de estimulação de atenção compartilhada e autorregulação."
          }
        },
        "metricas_cards": {
          "pontuacao_geral": 450,
          "taxa_conclusao": 92.4,
          "total_toques": 40,
          "total_acertos": 37,
          "total_erros": 3,
          "taxa_precisao_percentual": 92.5,
          "tempo_medio_resposta_ms": 1420,
          "estabilidade_foco": 88.0,
          "intervencoes_dda": 2
        },
        "insights_ia": {
          "token_sessao": "4M5S-8U7B",
          "duracao_segundos": 1505,
          "resumo": {
            "taxa_conclusao": 92.4,
            "intervencoes_dda": 2
          },
          "analises_ia": [
            "Precisão de 92.5%: 37 acertos e 3 erros em 40 tentativas avaliadas.",
            "Tempo médio de resposta: 1.42 segundos (40 amostras).",
            "Regularidade de interação: 88% (classificação 'alta').",
            "2 ajuste(s) de dificuldade (Ajuste Dinâmico de Dificuldade) registrado(s) na sessão."
          ],
          "metricas_agregadas": [
            {
              "id_metrica": "tempo_reacao_ms",
              "valor_dominante": "320",
              "tendencia": "decrescente"
            }
          ]
        },
        "grafico_evolutivo": {
          "tipo": "intra_sessao",
          "tempo_medio_referencia": 1.42,
          "tentativas": [
            {
              "tentativa": 1,
              "segundo": 45,
              "tempoFormatado": "00:45",
              "tempo_resposta_segundos": 1.4,
              "acerto": true,
              "intervencaoDda": null
            },
            {
              "tentativa": 2,
              "segundo": 92,
              "tempoFormatado": "01:32",
              "tempo_resposta_segundos": 2.2,
              "acerto": false,
              "intervencaoDda": {
                "tipoIntervencao": "Modulação de Estímulo",
                "momentoFormatado": "01:32"
              }
            }
          ]
        },
        "paciente": {
          "id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
          "nome": "Lucas Gabriel Santos",
          "data_nascimento": "2019-04-10"
        },
        "jogo": {
          "id": "8b5a034f-9e77-4ad3-9b6e-1d54e5cf4291",
          "titulo": "Exploradores da Galáxia Sensorial",
          "versao": "1.2.0"
        },
        "terapeuta": {
          "id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
          "nome": "Dra. Juliana Ferreira",
          "registro_profissional": "CRP 06/123456"
        },
        "relatorio": {
          "sessao_id": "e4f8d912-32a1-4bb6-9811-6677889900aa",
          "conteudo": "Paciente apresentou evolução notável no tempo de reação e excelente autorregulação nas fases com estímulos cromáticos complexos.",
          "dados_ia_json": {
            "token_sessao": "4M5S-8U7B",
            "duracao_segundos": 1505,
            "resumo": {
              "taxa_conclusao": 92.4,
              "intervencoes_dda": 2
            },
            "analises_ia": [
              "Precisão de 92.5%: 37 acertos e 3 erros em 40 tentativas avaliadas.",
              "Tempo médio de resposta: 1.42 segundos (40 amostras).",
              "Regularidade de interação: 88% (classificação 'alta').",
              "2 ajuste(s) de dificuldade (Ajuste Dinâmico de Dificuldade) registrado(s) na sessão."
            ],
            "metricas_agregadas": [
              {
                "id_metrica": "tempo_reacao_ms",
                "valor_dominante": "320",
                "tendencia": "decrescente"
              }
            ]
          },
          "created_at": "2026-10-07T23:55:20.000Z"
        },
        "anotacoes": [
          {
            "id": "a91b2c3d-4e5f-6789-0123-abcdefabcdef",
            "conteudo": "Observada melhora expressiva na tolerância a pistas sonoras.",
            "origem": "pos_sessao",
            "created_at": "2026-10-07T23:58:00.000Z"
          }
        ]
      }
    }
    ```

  - **Status `200 OK` (Modo Livre — RN01):**

    ```json
    {
      "data": {
        "sessao": {
          "id": "b1c2d3e4-5678-90ab-cdef-1234567890ab",
          "session_token": "9K2L-1A4C",
          "status_sessao": "finalizada",
          "modo_sessao": "modo_livre",
          "data_hora_inicio": "2026-10-07T23:00:00.000Z",
          "data_hora_fim": "2026-10-07T23:25:00.000Z",
          "duracao_segundos": 1500
        },
        "paciente": null,
        "jogo": {
          "id": "8b5a034f-9e77-4ad3-9b6e-1d54e5cf4291",
          "titulo": "Exploradores da Galáxia Sensorial"
        },
        "terapeuta": {
          "id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
          "nome": "Dra. Juliana Ferreira"
        },
        "relatorio": null,
        "anotacoes": []
      },
      "message": "Resultados de Modo Livre consolidados sem dados de prontuário (RN01)."
    }
    ```

  - **Status `400 Bad Request`:** Sessão não se encontra em estado finalizado (ex: ainda `em_andamento` ou `aguardando_pareamento`).
  - **Status `401 Unauthorized`:** Token JWT ausente, inválido ou expirado.
  - **Status `403 Forbidden`:** Terapeuta autenticado não possui vínculo institucional ativo com o paciente da sessão (**RN04**).
  - **Status `404 Not Found`:** Sessão não encontrada pelo UUID informado.

---

#### Rota 11: Exportação Estruturada de Laudo Clínico (RF20, RN04, RN05, RNF06)

- **Método:** `GET`
- **URL:** `/api/sessao/:id/exportar`
- **Headers Requeridos:** `Authorization: Bearer <TOKEN_JWT>`
- **Path Parameters:** `id` (`string`, UUID da sessão).
- **Contexto Clínico e Regras:**
  - Gera documento consolidado e padronizado contendo laudo terapêutico completo para impressão ou geração de PDF.
  - **Restrição de Estado:** Permite exportação exclusivamente para sessões com status `finalizada` (retorna `400 Bad Request` se em andamento, cancelada ou expirada).
  - **Barreira Institucional (RN04):** Apenas o terapeuta titular ou profissionais com vínculo ativo na mesma clínica podem exportar o laudo (`403 Forbidden`).
  - **Privacidade e LGPD:** CPF do paciente é automaticamente mascarado (ex: `***.982.***-25`).
- **Respostas:**
  - **Status `200 OK` (Laudo Clínico Estruturado):**

    ```json
    {
      "sucesso": true,
      "dados": {
        "cabecalho": {
          "instituicao": "InTEA — Plataforma de Terapia Assistida",
          "clinica": "Clínica Desenvolver TEA",
          "data_emissao": "14/10/2026 22:30",
          "versao_documento": "1.0.0"
        },
        "paciente": {
          "id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
          "nome": "Lucas Gabriel Santos",
          "idade": "7 anos",
          "cpf_mascarado": "***.982.***-25"
        },
        "terapeuta": {
          "id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
          "nome": "Dra. Juliana Ferreira",
          "registro_profissional": "CRP 06/123456"
        },
        "sessao": {
          "id": "e4f8d912-32a1-4bb6-9811-6677889900aa",
          "token_sessao": "4M5S-8U7B",
          "modo": "Sessão Clínica",
          "jogo": "Exploradores da Galáxia Sensorial",
          "inicio": "14/10/2026 14:00",
          "fim": "14/10/2026 14:25",
          "duracao_formatada": "25 min 5s"
        },
        "desempenho_clinico": {
          "taxa_conclusao": "92.4%",
          "intervencoes_dda": 2,
          "metricas_chave": [
            { "metrica": "Tempo de Reação Médio", "valor": "320 ms", "tendencia": "Decrescente (Evolução Positiva)" }
          ]
        },
        "parecer_ia": {
          "sintese": "Desempenho atencional consistente com rápida adaptação aos estímulos sonoros.",
          "recomendacoes": [
            "Manter progressão de estímulos cromáticos na próxima sessão."
          ]
        },
        "observacoes_clinicas": "Paciente apresentou excelente engajamento durante todo o ciclo.",
        "assinatura_formal": {
          "responsavel": "Dra. Juliana Ferreira - CRP 06/123456",
          "hash_integridade": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
          "linha_assinatura": "____________________________________________"
        }
      }
    }
    ```

  - **Status `400 Bad Request`:** Sessão não finalizada ou com dados clínicos inconsistentes.
  - **Status `401 Unauthorized`:** Token JWT ausente ou expirado.
  - **Status `403 Forbidden`:** Terapeuta sem vínculo com o paciente da sessão (**RN04**).
  - **Status `404 Not Found`:** Sessão não encontrada.

---

## 5. Módulo de Telemetria Clínica (`/api/telemetria`)

### 5.1 Resumo dos Endpoints

| Método | Endpoint | Protegido | Requisito / Regra | Finalidade |
| :--- | :--- | :---: | :--- | :--- |
| `POST` | `/api/telemetria` | Sim (JWT ou `session-token` + `device-token`) | **RF12**, **RN01**, **RN02** | Ingestão de evento individual de telemetria clínica |
| `POST` | `/api/telemetria/lote` | Sim (JWT ou `session-token` + `device-token`) | **RF12**, **RN01**, **RNF03**, **RNF05** | Ingestão em lote de eventos de telemetria (batch insert até 500) |
| `GET` | `/api/telemetria/sessao/:sessaoId` | Sim (JWT + Vínculo) | **RF12**, **RN04**, **RN05** | Consulta histórico cronológico da série temporal de telemetria |

---

### 5.2 Detalhamento de Rotas — Telemetria

#### Rota 1: Ingestão de Evento Individual de Telemetria

- **Método:** `POST`
- **URL:** `/api/telemetria`
- **Headers Requeridos:**
  - `Content-Type: application/json`
  - **Quando chamado pelo jogo pareado:** `session-token` + `device-token` (ou as variantes `x-session-token` + `x-device-token`).
  - **Quando chamado pelo terapeuta/painel:** `Authorization: Bearer <TOKEN_JWT>`.
- **Regras Clínicas e Guardas FSM:**
  - Aceita `sessao_id` (UUID) ou `token_sessao` (PIN).
  - Na autenticação do dispositivo, o `device-token` é comparado contra o hash SHA-256 salvo em `sessao_credencial_dispositivo` no `/parear`, e o `sessao_id`/`token_sessao` do body (se enviado) deve corresponder à sessão do cabeçalho (`403 Forbidden` em caso de divergência).
  - A sessão deve estar com status `em_andamento`; se estiver inativa, retorna **409 Conflict**.
  - **RN01:** Em Modo Livre, processa em memória e retorna HTTP 200 com `persistido = false`, suprimindo a gravação em prontuário.
  - Em Sessão Clínica, persiste o registro na tabela `telemetria_evento` e retorna HTTP 201 Created.
- **Request Body (JSON):**

  ```json
  {
    "sessao_id": "e4f8d912-32a1-4bb6-9811-6677889900aa",
    "tipo_evento": "interacao_paciente",
    "dados": {
      "id_metrica": "tempo_resposta",
      "valor": 2.45
    },
    "data_hora": "2026-10-07T23:35:10.000Z"
  }
  ```

- **Respostas:**
  - **Status `201 Created` (Sessão Clínica Persistida):**

    ```json
    {
      "message": "Evento de telemetria registrado com sucesso",
      "data": {
        "id": "c1f7b8a2-1111-4444-8888-99990000aaaa",
        "sessao_id": "e4f8d912-32a1-4bb6-9811-6677889900aa",
        "tipo_evento": "interacao_paciente",
        "dados": { "id_metrica": "tempo_resposta", "valor": 2.45 },
        "data_hora": "2026-10-07T23:35:10.000Z"
      },
      "persistido": true
    }
    ```

  - **Status `200 OK` (Modo Livre - RN01):**

    ```json
    {
      "message": "Evento processado em memória (Modo Livre não persiste telemetria - RN01)",
      "persistido": false
    }
    ```

  - **Status `400 Bad Request`:** Campos obrigatórios ausentes.
  - **Status `401 Unauthorized`:** Credenciais ausentes, `device_token` ausente/inválido para a sessão ou sessão encerrada.
  - **Status `403 Forbidden`:** `sessao_id` ou `token_sessao` no body diverge da credencial do cabeçalho.
  - **Status `404 Not Found`:** Sessão não encontrada.
  - **Status `409 Conflict`:** Sessão não está em andamento.
  - **Status `422 Unprocessable Entity`:** Violação de tipagem ou métrica não declarada no manifesto (**RN02**).

---

#### Rota 2: Ingestão em Lote de Telemetria (Batch Insert - RNF03, RNF05)

- **Método:** `POST`
- **URL:** `/api/telemetria/lote`
- **Headers Requeridos:**
  - `Content-Type: application/json`
  - **Quando chamado pelo jogo pareado:** `session-token` + `device-token` (ou `x-session-token` + `x-device-token`).
  - **Quando chamado pelo terapeuta/painel:** `Authorization: Bearer <TOKEN_JWT>`.
- **Descrição Técnica:**
  - Projetado para alta vazão e envio em rajadas periódicas pelo jogo remoto.
  - Validação estrita de cada evento do array.
  - Teto de segurança: limite de até 500 eventos por requisição (**RNF03**).
  - Executa persistência em lote atômica com SQL batch insert.
- **Request Body (JSON):**

  ```json
  {
    "sessao_id": "e4f8d912-32a1-4bb6-9811-6677889900aa",
    "eventos": [
      {
        "tipo_evento": "interacao_paciente",
        "dados": { "id_metrica": "toque_alvo", "valor": 1.2 },
        "data_hora": "2026-10-07T23:35:10.000Z"
      },
      {
        "tipo_evento": "coleta_metrica",
        "dados": { "id_metrica": "nivel_frustracao", "valor": "baixo" },
        "data_hora": "2026-10-07T23:35:12.000Z"
      }
    ]
  }
  ```

- **Respostas:**
  - **Status `201 Created` (Lote Persistido):**

    ```json
    {
      "message": "Lote de telemetria registrado com sucesso",
      "total": 2,
      "persistido": true
    }
    ```

  - **Status `200 OK` (Modo Livre - RN01):**

    ```json
    {
      "message": "Lote processado em memória (Modo Livre não persiste telemetria - RN01)",
      "total": 2,
      "persistido": false
    }
    ```

  - **Status `400 Bad Request`:** Lote vazio, elemento malformado ou teto de 500 excedido.
  - **Status `409 Conflict`:** Sessão não está em andamento.

---

#### Rota 3: Consulta do Histórico da Série Temporal de Telemetria (RN04)

- **Método:** `GET`
- **URL:** `/api/telemetria/sessao/:sessaoId`
- **Headers Requeridos:** `Authorization: Bearer <TOKEN_JWT>`
- **Path Parameters:** `sessaoId` (`string`, UUID obrigatório).
- **Query Parameters:**
  - `metrica` (`string`, opcional): Filtra por identificador de métrica específico (ex: `tempo_resposta`).
  - `limite` (`integer`, opcional): Quantidade de registros por página.
  - `pagina` (`integer`, opcional, padrão: `1`): Página consultada.
- **Segurança e Regras Clínicas:**
  - Protegido por `authMiddleware`.
  - **RN04:** Acesso restrito ao terapeuta vinculado à sessão clínica ou SuperAdmin. Terapeutas sem vínculo recebem **403 Forbidden**.
- **Respostas:**
  - **Status `200 OK`:**

    ```json
    {
      "data": [
        {
          "id": "c1f7b8a2-1111-4444-8888-99990000aaaa",
          "sessao_id": "e4f8d912-32a1-4bb6-9811-6677889900aa",
          "tipo_evento": "interacao_paciente",
          "dados": { "id_metrica": "tempo_resposta", "valor": 2.45 },
          "data_hora": "2026-10-07T23:35:10.000Z"
        }
      ],
      "pagina": 1,
      "limite": 10,
      "total_pagina": 1
    }
    ```

  - **Status `401 Unauthorized`:** Token JWT ausente ou expirado.
  - **Status `403 Forbidden` (RN04):** Acesso negado por falta de vínculo institucional com a sessão.
  - **Status `404 Not Found`:** Sessão clínica não encontrada.

---

## 6. Módulo da Trilha de Auditoria Clínica (`/api/auditoria`)

### 6.1 Resumo dos Endpoints

| Método | Endpoint | Protegido | Requisito / Regra | Finalidade |
| :--- | :--- | :---: | :--- | :--- |
| `GET` | `/api/auditoria/sessao/:sessaoId` | Sim (JWT + Vínculo) | **RF13**, **RF21**, **RN04**, **RN05**, **RNF06** | Consulta a linha do tempo cronológica imutável da sessão clínica |

---

### 6.2 Detalhamento de Rotas — Auditoria

#### Rota 1: Consulta da Linha do Tempo Imutável da Sessão (RF13, RNF06, RN05)

- **Método:** `GET`
- **URL:** `/api/auditoria/sessao/:sessaoId`
- **Headers Requeridos:** `Authorization: Bearer <TOKEN_JWT>`
- **Finalidade:** Retorna os registros imutáveis gerados durante o ciclo de vida da intervenção (pareamento, ajustes de dificuldade `intervencao_dda`, comandos do terapeuta, encerramento, cancelamento) para conformidade regulatória e auditoria clínica.
  - A cada comando `ajustar_dificuldade_dda` aceito no WebSocket, o gateway grava em `auditoria_sessao` um evento com `acao: "intervencao_dda"`, `origem: "terapeuta_web"` e `detalhes_json: { session_token, parametros, emitido_por }`. Essa contagem compõe o campo `intervencoes_dda` do relatório da sessão.
- **Path Parameters:** `sessaoId` (`string`, UUID obrigatório).
- **Segurança:** Acesso restrito ao terapeuta da sessão ou SuperAdmin (**RN04**).
- **Respostas:**
  - **Status `200 OK`:**

    ```json
    {
      "data": [
        {
          "id": "aud-1111-2222-3333-4444",
          "sessao_id": "e4f8d912-32a1-4bb6-9811-6677889900aa",
          "terapeuta_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
          "origem": "dispositivo_jogo",
          "acao": "dispositivo_pareado",
          "detalhes_json": {
            "jogo_id": "8b5a034f-9e77-4ad3-9b6e-1d54e5cf4291",
            "dispositivo_info": { "modelo": "Samsung Galaxy Tab S9" }
          },
          "ip": "192.168.1.105",
          "user_agent": "InTEA-Game-Launcher/1.2.0",
          "created_at": "2026-10-07T23:30:15.000Z"
        },
        {
          "id": "aud-5555-6666-7777-8888",
          "sessao_id": "e4f8d912-32a1-4bb6-9811-6677889900aa",
          "terapeuta_id": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
          "origem": "terapeuta_web",
          "acao": "sessao_finalizada",
          "detalhes_json": {
            "gerou_relatorio_ia": true,
            "tem_anotacoes": true
          },
          "ip": "192.168.1.50",
          "user_agent": "Mozilla/5.0 Chrome/129.0",
          "created_at": "2026-10-07T23:55:20.000Z"
        }
      ],
      "total": 2
    }
    ```

  - **Status `401 Unauthorized`:** Token ausente ou inválido.
  - **Status `403 Forbidden`:** Terapeuta sem vínculo com a sessão indicada.
  - **Status `404 Not Found`:** Sessão não encontrada.

---

## 7. Módulo de Anotações Clínicas e Pareceres (`/api/anotacao`)

O módulo de anotações provê o registro médico-terapêutico estruturado pós-sessão, em tempo real durante a intervenção ativa no Cockpit (**RF13**, **RF16**) e no prontuário longitudinal do paciente (**RF16**). Garante autoria compulsória extraída do token JWT com `JOIN` relacional dos dados profissionais do terapeuta autor (`nome`, `registro_profissional`, `crefito`, `especialidade` — **RF21**), busca e filtros combinados multidimensionais (**RF19**), isolamento multitenant por clínica (**RN04**), e ciclo de vida controlado por soft delete e reativação auditada (**RN05**).

### 7.1 Resumo dos Endpoints

| Método | Endpoint | Protegido | Requisito / Regra | Finalidade |
| :--- | :--- | :---: | :--- | :--- |
| `POST` | `/api/anotacao` | Sim (JWT + Vínculo) | **RF13**, **RF16**, **RF21**, **RN04** | Rota unificada: cria anotação para paciente (geral) ou sessão (tempo real no Cockpit) |
| `GET` | `/api/anotacao/:id` | Sim (JWT + Vínculo) | **RF16**, **RF21**, **RN04** | Consulta unificada de anotação por UUID, retornando objeto sanitizado `autor` |
| `PATCH` | `/api/anotacao/:id` | Sim (JWT + Vínculo) | **RF16**, **RF21**, **RN04** | Atualiza conteúdo textual da anotação (restrito ao terapeuta autor) |
| `DELETE` | `/api/anotacao/:id` | Sim (JWT + Vínculo) | **RN05**, **RF21**, **RN04** | Inativação lógica (*soft delete*, `soft_delete: true`) restrita ao autor |
| `PATCH` | `/api/anotacao/:id/reativar` | Sim (JWT + Vínculo) | **RN05**, **RF21**, **RN04** | Reativação lógica (`soft_delete: false`) restrita ao autor ou SuperAdmin institucional |
| `POST` | `/api/anotacao/paciente` | Sim (JWT + Vínculo) | **RF16**, **RF21**, **RN04** | Cria parecer clínico geral vinculado diretamente ao prontuário (`sessao_id = null`) |
| `GET` | `/api/anotacao/paciente/:pacienteId` | Sim (JWT + Vínculo) | **RF16**, **RF19**, **RF21**, **RN04** | Lista o histórico com filtros avançados (autor, período, busca, sessão e paginação) |
| `PATCH` | `/api/anotacao/paciente/:id` | Sim (JWT + Vínculo) | **RF16**, **RF21** | Edita anotação do prontuário (alias para `PATCH /api/anotacao/:id`) |
| `PATCH` | `/api/anotacao/paciente/:id/reativar` | Sim (JWT + Vínculo) | **RN05**, **RF21**, **RN04** | Reativa anotação de prontuário inativada logicamente |
| `DELETE` | `/api/anotacao/paciente/:id` | Sim (JWT + Vínculo) | **RN05**, **RF21** | Soft delete de anotação de paciente (alias para `DELETE /api/anotacao/:id`) |
| `POST` | `/api/anotacao/sessao` | Sim (JWT + Vínculo) | **RF16**, **RF21**, **RN04** | Registra anotação clínica vinculada diretamente a uma sessão clínica ativa |
| `GET` | `/api/anotacao/sessao/:sessaoId` | Sim (JWT + Vínculo) | **RF16**, **RF21**, **RN04** | Lista anotações clínicas de uma sessão ordenadas cronologicamente com `autor` |
| `PATCH` | `/api/anotacao/sessao/:id` | Sim (JWT + Vínculo) | **RF16**, **RF21** | Edita anotação vinculada a uma sessão (restrito ao autor) |
| `DELETE` | `/api/anotacao/sessao/:id` | Sim (JWT + Vínculo) | **RN05**, **RF21** | Soft delete de anotação de sessão mantendo o laudo imutável |

---

### 7.2 Detalhamento de Rotas — Anotações

#### Rota 1: Criar Anotação Clínica Unificada (RF13, RF16, RF21, RN04)

- **Método:** `POST`
- **URL:** `/api/anotacao` (ou `/api/anotacao/paciente` / `/api/anotacao/sessao`)
- **Headers Requeridos:** `Authorization: Bearer <TOKEN_JWT>`, `Content-Type: application/json`
- **Segurança e Regras Clínicas:**
  - Protegido por `authMiddleware`, `resolverContextoAnotacaoUnificada` e `verificarVisibilidadePaciente` (**RN04**).
  - **Autoria Obrigatória e Anti-Spoofing (RF21):** O `terapeuta_id` é extraído incondicionalmente do token JWT autenticado (`req.user.id`). Se o corpo da requisição declarar um `terapeuta_id` divergente do token, a API bloqueia a operação imediatamente com status **`403 Forbidden`**.
  - **Anotações em Tempo Real no Cockpit (RF13, RF16):** Se `sessao_id` for enviado no corpo da requisição, a anotação é indexada à sessão corrente e persiste no banco relacional de forma assíncrona, permitindo consulta imediata no painel pós-sessão (`BlocoAnotacoesClinicas.tsx`).
  - **Invariante de Modo Livre (RN01):** Rejeita com **`400 Bad Request`** tentativas de criar anotações em sessões recreativas sem paciente associado (`paciente_id = NULL`).
- **Request Body (JSON):**

  ```json
  {
    "paciente_id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
    "sessao_id": "e4f8d912-32a1-4bb6-9811-6677889900aa",
    "conteudo": "Paciente demonstrou excelente autorregulação nas fases com estímulos cromáticos complexos e redução de latência."
  }
  ```

- **Respostas:**
  - **Status `201 Created`:** Anotação registrada com sucesso no Envelope Pattern.

    ```json
    {
      "data": {
        "anotacao": {
          "id": "33333333-3333-3333-3333-333333333333",
          "terapeuta_id": "44444444-4444-4444-4444-444444444444",
          "paciente_id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
          "sessao_id": "e4f8d912-32a1-4bb6-9811-6677889900aa",
          "conteudo": "Paciente demonstrou excelente autorregulação nas fases com estímulos cromáticos complexos e redução de latência.",
          "soft_delete": false,
          "created_at": "2026-10-24T14:30:00.000Z",
          "updated_at": "2026-10-24T14:30:00.000Z"
        }
      },
      "message": "Anotação clínica registrada com sucesso."
    }
    ```

  - **Status `400 Bad Request`:** Conteúdo vazio ou sessão em Modo Livre (**RN01**).
  - **Status `401 Unauthorized`:** Token JWT ausente ou inválido.
  - **Status `403 Forbidden`:** Falta de vínculo clínico ativo com o paciente (**RN04**) ou divergência de terapeuta (**RF21**).
  - **Status `404 Not Found`:** Sessão ou paciente não encontrado.

---

#### Rota 2: Consultar Anotação por ID (RF16, RF21, RN04)

- **Método:** `GET`
- **URL:** `/api/anotacao/:id`
- **Headers Requeridos:** `Authorization: Bearer <TOKEN_JWT>`
- **Segurança:** Requer vínculo institucional ativo com o paciente da anotação (**RN04**).
- **Respostas:**
  - **Status `200 OK`:** Retorna a anotação com o objeto enriquecido `autor` (**RF21**).

    ```json
    {
      "data": {
        "anotacao": {
          "id": "33333333-3333-3333-3333-333333333333",
          "terapeuta_id": "44444444-4444-4444-4444-444444444444",
          "paciente_id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
          "sessao_id": "e4f8d912-32a1-4bb6-9811-6677889900aa",
          "conteudo": "Paciente demonstrou excelente autorregulação sensorial durante a atividade.",
          "soft_delete": false,
          "created_at": "2026-10-24T14:30:00.000Z",
          "updated_at": "2026-10-24T14:30:00.000Z",
          "autor": {
            "id": "44444444-4444-4444-4444-444444444444",
            "nome": "Dr. Marcos Terapeuta",
            "registro_profissional": "12345/PI",
            "crefito": "CREFITO-12345",
            "especialidade": "Terapia Ocupacional"
          }
        }
      },
      "message": "Anotação clínica consultada com sucesso."
    }
    ```

  - **Status `400 Bad Request`:** UUID inválido na URL.
  - **Status `401 Unauthorized`:** Não autenticado.
  - **Status `403 Forbidden`:** Terapeuta sem vínculo com o paciente da nota (**RN04**).
  - **Status `404 Not Found`:** Anotação inexistente ou inativa.

---

#### Rota 3: Listar Anotações do Paciente com Filtros Avançados (RF16, RF19, RF21, RN04)

- **Método:** `GET`
- **URL:** `/api/anotacao/paciente/:pacienteId`
- **Headers Requeridos:** `Authorization: Bearer <TOKEN_JWT>`
- **Query Parameters Suportados (Filtros Avançados — RF19):**
  - `terapeutaId` / `terapeuta_id` (`string`, UUID): Filtra notas de um terapeuta autor específico.
  - `sessaoId` / `sessao_id` (`string`, UUID): Filtra notas vinculadas a uma sessão específica.
  - `somenteSemSessao` (`boolean`): Se `true`, retorna apenas notas gerais de prontuário (`sessao_id IS NULL`).
  - `incluirInativos` / `incluirDeletadas` (`boolean`): Se `true`, inclui anotações logicamente inativadas via soft delete (**RN05**).
  - `dataInicio` / `data_inicio` (`string`, ISO 8601): Data mínima de criação (`created_at >= dataInicio`).
  - `dataFim` / `data_fim` (`string`, ISO 8601): Data máxima de criação (`created_at <= dataFim`).
  - `busca` / `q` (`string`): Busca textual case-insensitive no campo `conteudo`.
  - `page` / `pagina` (`number`, default `1`): Página solicitada.
  - `limit` / `limite` (`number`, default todos): Limite de itens por página.
- **Respostas:**
  - **Status `200 OK`:** Lista paginada no Envelope Pattern Categorizado, com dados completos do autor em cada nota.

    ```json
    {
      "data": {
        "anotacoes": [
          {
            "id": "33333333-3333-3333-3333-333333333333",
            "terapeuta_id": "44444444-4444-4444-4444-444444444444",
            "paciente_id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
            "sessao_id": "e4f8d912-32a1-4bb6-9811-6677889900aa",
            "conteudo": "Paciente demonstrou excelente autorregulação nas fases com estímulos cromáticos complexos.",
            "soft_delete": false,
            "created_at": "2026-10-24T14:30:00.000Z",
            "updated_at": "2026-10-24T14:30:00.000Z",
            "autor": {
              "id": "44444444-4444-4444-4444-444444444444",
              "nome": "Dr. Marcos Terapeuta",
              "registro_profissional": "12345/PI",
              "crefito": "CREFITO-12345",
              "especialidade": "Terapia Ocupacional"
            }
          }
        ],
        "meta": {
          "total": 1,
          "pagina": 1,
          "limite": 10
        }
      },
      "message": "Anotações clínicas do paciente listadas com sucesso."
    }
    ```

  - **Status `400 Bad Request`:** Parâmetros de filtro ou UUID de paciente inválidos.
  - **Status `401 Unauthorized`:** Não autenticado.
  - **Status `403 Forbidden`:** Falta de vínculo clínico ativo com o paciente (**RN04**).
  - **Status `404 Not Found`:** Paciente não localizado.

---

#### Rota 4: Listar Anotações da Sessão (RF16, RF21, RN04)

- **Método:** `GET`
- **URL:** `/api/anotacao/sessao/:sessaoId`
- **Headers Requeridos:** `Authorization: Bearer <TOKEN_JWT>`
- **Respostas:**
  - **Status `200 OK`:** Array com anotações da sessão ordenadas cronologicamente (`created_at ASC`), com `autor` enriquecido.
  - **Status `403 Forbidden`:** Falta de vínculo institucional com o paciente da sessão (**RN04**).
  - **Status `404 Not Found`:** Sessão não encontrada.

---

#### Rota 5: Editar Conteúdo de Anotação (RF16, RF21, RN04)

- **Método:** `PATCH`
- **URL:** `/api/anotacao/:id` (ou `/api/anotacao/paciente/:id`, `/api/anotacao/sessao/:id`)
- **Headers Requeridos:** `Authorization: Bearer <TOKEN_JWT>`, `Content-Type: application/json`
- **Regras:**
  - Permissão restrita exclusivamente ao terapeuta autor da nota (**RF21**).
  - Se outro profissional (mesmo da mesma clínica) tentar editar, a API bloqueia com **`403 Forbidden`**.
- **Request Body (JSON):**

  ```json
  {
    "conteudo": "Texto clínico revisado com novas observações e complementação técnica."
  }
  ```

- **Respostas:**
  - **Status `200 OK`:** Anotação atualizada com sucesso.

    ```json
    {
      "data": {
        "anotacao": {
          "id": "33333333-3333-3333-3333-333333333333",
          "conteudo": "Texto clínico revisado com novas observações e complementação técnica.",
          "updated_at": "2026-10-24T14:45:00.000Z"
        }
      },
      "message": "Anotação clínica atualizada com sucesso."
    }
    ```

  - **Status `400 Bad Request`:** Conteúdo vazio ou inválido.
  - **Status `401 Unauthorized`:** Não autenticado.
  - **Status `403 Forbidden`:** Usuário logado não é o autor da anotação (**RF21**).
  - **Status `404 Not Found`:** Anotação não encontrada ou inativada.

---

#### Rota 6: Exclusão Lógica de Anotação (Soft Delete — RN05, RF21)

- **Método:** `DELETE`
- **URL:** `/api/anotacao/:id` (ou `/api/anotacao/paciente/:id`, `/api/anotacao/sessao/:id`)
- **Headers Requeridos:** `Authorization: Bearer <TOKEN_JWT>`
- **Regras:**
  - Aplica exclusão lógica setando `soft_delete = true` e atualizando `updated_at`.
  - Nenhum dado é apagado fisicamente da base relacional, garantindo a imutabilidade do prontuário (**RN05**).
  - Operação permitida **apenas ao terapeuta autor da anotação** (**RF21**).
- **Respostas:**
  - **Status `200 OK`:** Confirmação de inativação lógica.

    ```json
    {
      "data": {
        "anotacao": {
          "id": "33333333-3333-3333-3333-333333333333",
          "soft_delete": true,
          "updated_at": "2026-10-24T14:50:00.000Z"
        }
      },
      "message": "Anotação clínica desativada com sucesso (soft delete aplicado)."
    }
    ```

  - **Status `401 Unauthorized`:** Não autenticado.
  - **Status `403 Forbidden`:** Usuário não é o autor da anotação (**RF21**).
  - **Status `404 Not Found`:** Anotação não encontrada.

---

#### Rota 7: Reativação de Anotação Clínica (RN05, RF21, RN04)

- **Método:** `PATCH`
- **URL:** `/api/anotacao/:id/reativar` (ou `/api/anotacao/paciente/:id/reativar`)
- **Headers Requeridos:** `Authorization: Bearer <TOKEN_JWT>`
- **Regras:**
  - Restaura o registro da anotação clínica no histórico do paciente setando `soft_delete = false` (**RN05**).
  - Acesso restrito ao **terapeuta autor original da nota** (**RF21**) ou **SuperAdmin institucional**, exigindo vínculo ativo com o paciente (**RN04**).
- **Respostas:**
  - **Status `200 OK`:** Anotação reativada retornando o registro íntegro com os dados do autor.

    ```json
    {
      "data": {
        "anotacao": {
          "id": "33333333-3333-3333-3333-333333333333",
          "terapeuta_id": "44444444-4444-4444-4444-444444444444",
          "paciente_id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
          "sessao_id": "e4f8d912-32a1-4bb6-9811-6677889900aa",
          "conteudo": "Paciente demonstrou excelente autorregulação nas fases com estímulos cromáticos complexos.",
          "soft_delete": false,
          "created_at": "2026-10-24T14:30:00.000Z",
          "updated_at": "2026-10-24T15:00:00.000Z",
          "autor": {
            "id": "44444444-4444-4444-4444-444444444444",
            "nome": "Dr. Marcos Terapeuta",
            "registro_profissional": "12345/PI",
            "crefito": "CREFITO-12345",
            "especialidade": "Terapia Ocupacional"
          }
        }
      },
      "message": "Anotação clínica reativada com sucesso."
    }
    ```

  - **Status `400 Bad Request`:** UUID inválido.
  - **Status `401 Unauthorized`:** Não autenticado.
  - **Status `403 Forbidden`:** Tentativa de reativação por outro profissional que não seja o autor ou SuperAdmin (**RF21**, **RN04**).
  - **Status `404 Not Found`:** Anotação não encontrada.

---

#### Nota sobre Bloqueio de Exclusão Física e Retenção Legal (RN05 / Lei 13.787/2018 Art. 6º — Migration 022)

- A exclusão física (`DELETE` no banco) de registros em `public.anotacao_clinica` é bloqueada permanentemente pelo trigger `trg_bloqueio_delete_anotacao` (`public.impedir_delete_fisico_prontuario()`), lançando exceção SQL `23505`.
- Toda remoção de anotação clínica utiliza exclusivamente a inativação lógica (`DELETE /api/anotacao/:id` $\rightarrow$ `soft_delete = true`), assegurando a preservação integral do prontuário pelo prazo legal mínimo de **20 anos** (**Lei nº 13.787/2018, Art. 6º**). Rotas de exclusão física (`/hard`) não possuem uso produtivo.

---

## 8. Gateway WebSocket em Tempo Real (`/sessao`)

O servidor Socket.IO opera integrado ao backend na porta `3000`, expondo o namespace `/sessao` (com compatibilidade no namespace raiz `/`). A comunicação é particionada por salas exclusivas (`session_<session_token>`), garantindo isolamento entre sessões concorrentes.

### 8.1 Autenticação no Handshake e Definição de Papel no Servidor

- **Middleware de Handshake (`/sessao` e `/`):**
  - **Terapeuta / Observador:** envia `handshake.auth.token` (JWT Supabase), validado via `supabase.auth.getUser`. Token inválido ou falha na validação recusam a conexão com `connect_error` contendo `NAO_AUTORIZADO`.
  - **Dispositivo do Jogo:** conecta sem JWT, enviando `auth: { device_token }` no handshake (`handshake.auth.device_token`), utilizando o `device_token` recebido na resposta de `POST /api/sessao/parear`.
- **Papel decidido pelo servidor em `entrar_sessao` / `entrar_sala`:** Os campos `role` e `terapeuta_id` enviados no payload não concedem privilégios. O servidor atribui o papel conforme a identidade autenticada:
  - **Dispositivo do jogo (sem JWT no handshake):** emite `entrar_sessao` com `{ session_token, role: "dispositivo" }` (e opcionalmente `jogo_id` — UUID ou `jogo.codigo` — e `dispositivo_info`). Solicitar papel diferente de `dispositivo` retorna `NAO_AUTORIZADO`. O servidor valida `handshake.auth.device_token` contra o hash SHA-256 em `sessao_credencial_dispositivo`: sem token retorna `erro_sessao` com código `DEVICE_TOKEN_AUSENTE`; token inválido retorna `DEVICE_TOKEN_INVALIDO`; `jogo_id` divergente retorna `JOGO_DIVERGENTE`. Ao entrar na sala, o servidor emite imediatamente `contexto_dda_inicial` (`{ session_token, contexto }`) antes do primeiro evento de telemetria (**RN03**).
  - **JWT + condutor da sessão (ou SuperAdmin):** entra como `terapeuta` (pode optar por `observador_equipe`).
  - **JWT + não condutor:** entra como `observador_equipe` apenas se `PacienteModel.possuiAcessoClinico` confirmar terapeuta ativo, mesma clínica e vínculo em `terapeuta_paciente`; caso contrário retorna `PERMISSAO_NEGADA`.
  - **Conta com JWT pedindo `dispositivo`:** recusada com `PERMISSAO_NEGADA`.
- **Ack e erros de entrada:** Sucesso devolve no callback de ack `{ sucesso: true, session_token, role }` e emite `sessao_conectada`. Recusas emitem `erro_sessao { error, codigo }` e devolvem `{ sucesso: false, session_token, role: undefined }` no ack.
- **Permissões pós-entrada:**
  - `sessao:telemetria_lote` (protocolo recomendado) e `sessao:telemetria` / `telemetria` (legado): aceitos apenas de `dispositivo` já na sala (senão `PERMISSAO_NEGADA`).
  - `sessao:comando` (`comando_jogo`, `enviar_comando`, `comando_clinico`): fora da sala retorna `SESSAO_NAO_INGRESSADA`; observador recebe `PERMISSAO_NEGADA` com `codigo_detalhado: "PERMISSAO_NEGADA_OBSERVADOR"`; qualquer papel diferente de `terapeuta` recebe `PERMISSAO_NEGADA`. O comando entregue ao jogo traz `emitido_por` igual ao papel (`"terapeuta"`), nunca o id do socket.
  - `finalizar_sessao` via WebSocket: aceito apenas de `terapeuta` já na sala, usando o `session_token` associado à sala.

### 8.2 Códigos de Erro do WebSocket

| Código | Evento / Canal | Motivo |
| :--- | :--- | :--- |
| `NAO_AUTORIZADO` | `connect_error` / `erro_sessao` | JWT inválido ou erro do Supabase no handshake; ou cliente sem JWT pedindo papel diferente de `dispositivo`. |
| `DEVICE_TOKEN_AUSENTE` | `erro_sessao` | Dispositivo tentou entrar na sala sem enviar `device_token` em `handshake.auth.device_token`. |
| `DEVICE_TOKEN_INVALIDO` | `erro_sessao` | `device_token` enviado no handshake não confere com a credencial registrada no `/parear` para a sessão. |
| `TOKEN_AUSENTE` | `erro_sessao` / `erro_telemetria` | Payload sem `session_token`. |
| `SESSAO_NAO_ENCONTRADA` | `erro_sessao` | Sessão inexistente para o token informado. |
| `SESSAO_ENCERRADA` | `erro_sessao` | Tentativa de entrar em sessão com status `finalizada`, `cancelada` ou `expirada`. |
| `JOGO_DIVERGENTE` | `erro_sessao` | `jogo_id` informado pelo dispositivo (UUID ou `jogo.codigo`) diverge do jogo da sessão. |
| `PERMISSAO_NEGADA` | `erro_sessao` / `erro_telemetria` / `erro_comando` / ack `sessao:telemetria_lote` | JWT pedindo `dispositivo`; não condutor sem acesso clínico (**RN04**); telemetria enviada por quem não é `dispositivo` na sala; comando enviado por papel diferente de `terapeuta` (observador inclui `codigo_detalhado: "PERMISSAO_NEGADA_OBSERVADOR"`). |
| `SESSAO_NAO_INGRESSADA` | `erro_comando` | Comando enviado antes de ingressar na sala da sessão. |
| `DISPOSITIVO_OFFLINE` | `erro_comando` | Comando emitido quando o dispositivo do jogo está desconectado. |
| `RATE_LIMIT_EXCEDIDO` | `erro_rate_limit` | Taxa de envio de telemetria acima do limite por segundo no socket. |

### 8.3 Matriz de Eventos WebSocket

| Evento | Direção | Emissor | Finalidade Técnica | Requisito / Regra |
| :--- | :---: | :---: | :--- | :--- |
| `entrar_sessao` / `entrar_sala` | C → S | Terapeuta / Observador / Jogo | Ingressa na sala da sessão; servidor valida JWT ou `device_token` e atribui o papel | **RF10**, **RN04** |
| `sessao_conectada` | S → C | Backend | Confirmação de entrada na sala com `role` atribuído pelo servidor e `status_sessao` atual (o jogo que reconecta sabe se já pode mandar telemetria) | **RF10** |
| `contexto_dda_inicial` | S → C | Backend | Entrega o contexto DDA inicial ao dispositivo ao entrar na sala, antes do primeiro evento de telemetria | **RN03** |
| `erro_sessao` | S → C | Backend | Recusa de entrada na sala (`{ error, codigo }`) | **RF10**, **RN04** |
| `dispositivo_conectado` | S → Sala | Backend | Notifica ao Cockpit do terapeuta que o tablet concluiu o handshake | **RF10** |
| `ping_presenca` | C → S | Tablet do Jogo | Heartbeat contínuo com nível de bateria e latência | **RNF04** |
| `pong_presenca` | S → C | Backend | Confirmação de presença e sincronização de relógio | **RNF04** |
| `sessao:telemetria_lote` | C → S | Dispositivo na sala | Ingestão de telemetria em lote (1 a 100 eventos) com idempotência por `id_evento` e ack pós-gravação | **RF12**, **RN01**, **RN02**, **RNF05** |
| `sessao:telemetria` / `telemetria` | C → S | Dispositivo na sala | Ingestão individual de telemetria (legado, mantido para compatibilidade) | **RF12**, **RNF05** |
| `sessao:comando` / `comando_jogo` | C → S | Terapeuta na sala | Envio de ordens clínicas ao jogo (pausar, retomar, ajustar DDA); `emitido_por: "terapeuta"` | **RF13**, **RF21** |
| `dispositivo_desconectado` | S → Sala | Backend | Alerta imediato de queda de sinal com timestamp e causa | **RNF04** |
| `sessao:alerta_conexao` | S → Sala | Backend | Alerta com janela de tolerância de 60s para reconexão | **RNF04** |
| `dispositivo_reconectado` | S → Sala | Backend | Restauração confirmada com cálculo de `tempo_offline_ms` | **RNF04** |
| `sessao_interrompida` / `sessao:interrompida` | S → Sala | Backend | Disparado após 60s de queda apenas se a sessão ainda estiver `em_andamento` ou `pausada` | **RNF04** |
| `finalizar_sessao` | C → S | Terapeuta na sala | Sinaliza término da sessão usando o `session_token` da sala | **RF13** |
| `status_sessao_atualizado` | S → Sala | Backend | Emitido por `PATCH /api/sessao/:id/status` via event bus (`{ session_token, status_sessao, status_anterior, atualizado_em }`). O jogo só manda telemetria com `em_andamento` ou `pausada`; este evento avisa o início, a pausa e a retomada | **RF12**, **RF13** |
| `sessao_finalizada` | S → Sala | Backend | Emitido também por `PATCH /finalizar` e `DELETE /cancelar` via event bus (`{ session_token, status_sessao, finalizado_em }`), cancelando a janela de queda | **RF13** |

---

### 8.4 Protocolo de Telemetria em Lote (`sessao:telemetria_lote`)

O jogo acumula eventos localmente em buffer e envia lotes a cada **1 a 2 segundos** pelo evento `sessao:telemetria_lote`, fornecendo um callback de confirmação (`ack`).

- **Limites do lote:** entre **1 e 100 eventos** por envio. Cada evento deve incluir `id_evento` (string não vazia de até **64 caracteres**, gerada pelo jogo).
- **Ordem de confirmação:** o servidor valida cada evento, grava os válidos no banco (`TelemetriaService.persistirLoteIdempotente`), difunde os aceitos para o painel em tempo real e **só então** envia o `ack`.
- **Idempotência:** a tabela `public.telemetria_evento` possui restrição `UNIQUE (sessao_id, id_evento)` (`uq_telemetria_sessao_id_evento`, Migration 027). Reenviar um evento com o mesmo `id_evento` não duplica a linha no banco. `id_evento` repetido dentro do mesmo lote também é deduplicado.
- **Modo livre (RN01):** em sessões `modo_livre` (ou sem `paciente_id`), todos os `id_evento` válidos retornam em `aceitos` sem gravação no banco.
- **Sessão pausada:** o status `pausada` é aceito no lote para permitir que o jogo descarregue o buffer pendente logo após receber o comando `pausar_jogo`.
- **Compatibilidade (legado):** o evento individual `sessao:telemetria` (e o alias `telemetria`) continua operando para compatibilidade, mas novos clientes de jogo devem usar `sessao:telemetria_lote`.

#### Payload enviado em `sessao:telemetria_lote` (Jogo → Servidor)

```json
{
  "eventos": [
    {
      "id_evento": "evt-01J9X8A2B3C4D5E6F7G8H9J0",
      "tipo_evento": "interacao_paciente",
      "dados": {
        "id_metrica": "tempo_resposta",
        "valor": 1.85
      },
      "data_hora": "2026-10-07T23:36:00.000Z"
    },
    {
      "id_evento": "evt-01J9X8A2B3C4D5E6F7G8H9J1",
      "tipo_evento": "interacao_paciente",
      "dados": {
        "id_metrica": "nivel_frustracao",
        "valor": "baixo"
      },
      "data_hora": "2026-10-07T23:36:01.200Z"
    }
  ]
}
```

#### Ack de sucesso total (Servidor → Jogo, após gravar)

```json
{
  "sucesso": true,
  "aceitos": [
    "evt-01J9X8A2B3C4D5E6F7G8H9J0",
    "evt-01J9X8A2B3C4D5E6F7G8H9J1"
  ],
  "recusados": []
}
```

#### Ack parcial / com recusas individuais

```json
{
  "sucesso": false,
  "aceitos": [
    "evt-01J9X8A2B3C4D5E6F7G8H9J0"
  ],
  "recusados": [
    {
      "id_evento": "evt-01J9X8A2B3C4D5E6F7G8H9J1",
      "codigo": "RN02_VIOLACAO",
      "motivo": "Métrica 'nivel_frustracao' com valor fora do domínio declarado no manifesto (RN02)"
    }
  ]
}
```

#### Ack de rejeição do lote inteiro (`LOTE_INVALIDO` ou `PERMISSAO_NEGADA`)

```json
{
  "sucesso": false,
  "aceitos": [],
  "recusados": [],
  "codigo": "LOTE_INVALIDO",
  "erro": "O campo \"eventos\" deve ser uma lista com 1 a 100 itens."
}
```

#### Tabela de Códigos de Recusa e Regra de Reenvio

| Escopo | Código | Motivo | O jogo deve reenviar? |
| :--- | :--- | :--- | :---: |
| Evento (`recusados[]`) | `ERRO_PERSISTENCIA` | Falha temporária ao gravar no banco ou persistência indisponível. | **Sim** — reenviar mantendo o **mesmo `id_evento`** |
| Evento (`recusados[]`) | `ID_EVENTO_INVALIDO` | `id_evento` ausente, vazio ou com mais de 64 caracteres. | Não |
| Evento (`recusados[]`) | `TIPO_EVENTO_INVALIDO` | `tipo_evento` ausente, vazio ou acima do limite de caracteres. | Não |
| Evento (`recusados[]`) | `DADOS_INVALIDOS` | Campo `dados` ausente ou não é um objeto JSON. | Não |
| Evento (`recusados[]`) | `METRICA_INVALIDA` | `dados.id_metrica` ausente ou vazio. | Não |
| Evento (`recusados[]`) | `VALOR_INVALIDO` | `dados.valor` não é número, string nem booleano. | Não |
| Evento (`recusados[]`) | `FORMATO_INVALIDO` | Item do array `eventos` não é um objeto JSON válido. | Não |
| Evento (`recusados[]`) | `TOKEN_DIVERGENTE` | `session_token`/`token_sessao` no item diverge da sala do socket. | Não |
| Evento (`recusados[]`) | `RN02_VIOLACAO` | Métrica ausente no manifesto do jogo ou valor incompatível com o tipo/domínio (**RN02**). | Não |
| Evento (`recusados[]`) | `SESSAO_NAO_ENCONTRADA` | Sessão não localizada no banco de dados. | Não |
| Evento (`recusados[]`) | `SESSAO_INATIVA` | Sessão não está em `em_andamento` nem `pausada`. | Não |
| Lote inteiro (raiz do ack) | `LOTE_INVALIDO` | Campo `eventos` ausente, vazio ou com mais de 100 itens. | Não (ajustar tamanho do lote) |
| Lote inteiro (raiz do ack) | `PERMISSAO_NEGADA` | Socket não entrou na sala com papel `dispositivo`. | Não (entrar na sala com `device_token`) |

> **Regra de Reenvio:** Apenas eventos recusados com `ERRO_PERSISTENCIA` devem permanecer na fila local para reenvio, sempre preservando o mesmo `id_evento`. Todos os demais códigos indicam erro permanente de payload, contrato ou estado da sessão e devem ser descartados da fila pelo jogo.

---

### 8.5 Exemplos de Outros Payloads WebSocket

#### Conexão e entrada do dispositivo do jogo (`handshake.auth` + `entrar_sessao`)

No handshake Socket.IO para `ws://localhost:3000/sessao`:

```json
{
  "auth": {
    "device_token": "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90"
  }
}
```

Payload do evento `entrar_sessao`:

```json
{
  "session_token": "4M5S-8U7B",
  "role": "dispositivo",
  "jogo_id": "game-core-01",
  "dispositivo_info": {
    "tipo_dispositivo": "tablet",
    "modelo": "Samsung Galaxy Tab S9",
    "sistema_operacional": "Android 14",
    "resolucao": "2560x1600",
    "versao_jogo": "1.2.0"
  }
}
```

#### Evento: `contexto_dda_inicial` (Servidor para Dispositivo ao Entrar na Sala — RN03)

```json
{
  "session_token": "4M5S-8U7B",
  "contexto": {
    "nivel_estresse_inicial": "baixo",
    "gatilhos_sensoriais_evitar": ["som_alto", "mudanca_brusca"],
    "objetivo_clinico": "Foco atencional e regulação sensorial",
    "contexto_paciente": {
      "nivel_estresse_inicial": "baixo",
      "gatilhos_sensoriais_evitar": ["som_alto", "mudanca_brusca"],
      "objetivo_clinico": "Foco atencional e regulação sensorial"
    }
  }
}
```

#### Evento: `sessao:telemetria` (Legado — Ingestão Individual)

```json
{
  "session_token": "4M5S-8U7B",
  "tipo_evento": "coleta_metrica",
  "dados": {
    "id_metrica": "tempo_resposta",
    "valor": 1.85
  },
  "data_hora": "2026-10-07T23:36:00.000Z"
}
```

> **Controle de Taxa (RNF03):** O gateway aplica rate limit de 20 eventos por segundo por conexão socket via janela deslizante (aplicável a `sessao:telemetria`, `telemetria` e `sessao:telemetria_lote`). Se excedido, emite `erro_rate_limit` com código `RATE_LIMIT_EXCEDIDO` e descarta o excesso. Apenas o `dispositivo` já na sala pode enviar telemetria.

#### Evento: `sessao:comando` (Comando do Terapeuta para o Jogo Remoto)

```json
{
  "session_token": "4M5S-8U7B",
  "tipo_comando": "ajustar_dificuldade_dda",
  "parametros": {
    "nivelDda": 2
  }
}
```

> **Comandos Suportados:** `pausar_jogo`, `retomar_jogo`, `ajustar_dificuldade_dda`, `solicitar_encerramento`. O painel inicia no nível `3` e envia `parametros: { nivelDda: 1..5 }` (cada jogo converte o nível em parâmetros próprios; o jogo de teste **Toque no Alvo** usa a tabela `NIVEIS_DDA`, de `1` mais fácil a `5` mais difícil). O comando encaminhado ao jogo leva `emitido_por: "terapeuta"`. Cada `ajustar_dificuldade_dda` aceito grava `acao: "intervencao_dda"` (`origem: "terapeuta_web"`, `detalhes_json: { session_token, parametros, emitido_por }`) em `auditoria_sessao`.

#### Evento: `sessao_finalizada` (Servidor para Todos na Sala)

```json
{
  "session_token": "4M5S-8U7B",
  "status_sessao": "finalizada",
  "finalizado_em": "2026-10-07T23:55:20.000Z"
}
```

> **Disparo via REST:** Tanto `PATCH /api/sessao/:id/finalizar` (`status_sessao: "finalizada"`) quanto `DELETE /api/sessao/:id/cancelar` (`status_sessao: "cancelada"`) publicam no event bus; o gateway cancela a janela de queda de 60s e emite `sessao_finalizada` para toda a sala.

#### Evento: `ping_presenca` e Diagnóstico do Tablet

```json
{
  "timestamp_cliente": 1728345600000,
  "bateria": 78,
  "qualidade_sinal": "excelente"
}
```

---

## 9. Matriz de Rastreabilidade (Requisitos x Rotas x Códigos HTTP)

| Requisito / Regra | Rota / Mecanismo Principal | Códigos HTTP / Eventos WS | Detalhe de Implementação |
| :--- | :--- | :--- | :--- |
| **RF06** (CRUD Paciente) | `POST`, `GET`, `PUT`, `DELETE /api/paciente` | `200`, `201`, `400`, `404`, `409` | Validação de DTOs, vínculos familiares e soft delete. |
| **RF09** (Biblioteca de Jogos) | `GET /api/jogos`, `GET /api/jogos/:id` | `200`, `404`, `500` | Catálogo com objetivos clínicos e status de instalação. |
| **RF10** (Pareamento Remoto) | `POST /api/sessao/parear`, `GET /api/sessao/codigo-pareamento` | `200`, `400`, `404`, `409`, `410` | Handshake PIN de 8 caracteres, TTL de 15 minutos e WebSocket. |
| **RF11** (Modo Livre) | `POST /api/sessao/iniciar` (`modo_sessao: modo_livre`) | `200`, `201` | Partidas recreativas sem vínculo a prontuário clínico. |
| **RF12** (Gestão de Sessão) | `POST /api/sessao/iniciar`, `GET /api/sessao/:id`, `PATCH /status` | `200`, `201`, `400`, `404` | Orquestração da FSM e monitoramento ativo do ciclo. |
| **RF13** (Ciclo e Encerramento) | `PATCH /api/sessao/:id/finalizar`, `DELETE /cancelar` | `200`, `400`, `404` | Encerramento formal, cálculo de duração e trilha de auditoria. |
| **RF14** (Tela de Resultados) | `GET /api/sessao/:id/resultado` | `200`, `400`, `403`, `404` | Consulta consolidada de resultados, IA (3FN), anotações e paciente. |
| **RF16** (Bloco de Anotações) | `POST`, `GET`, `PATCH`, `DELETE /api/anotacao/*`, `PATCH /reativar` | `200`, `201`, `204`, `400`, `403`, `404` | Anotações pós-sessão, prontuário geral e tempo real no Cockpit com autoria compulsória e objeto autor. |
| **RF17** (Contexto DDA e Relatório IA) | `POST /iniciar`, `GET /contexto-sugerido`, `PATCH /finalizar`, `GET /resultado` | `200`, `201`, `400`, `403`, `404`, `500` | Injeção prévia DDA (Contrato 2), normalização 1..5, fallback clínico (Fig. 5) e laudo IA 3FN. |
| **RF18** (Vínculo Multiterapeuta) | `POST`, `DELETE /api/paciente/:id/terapeutas` | `200`, `201`, `400`, `401`, `403`, `404` | Associação de múltiplos terapeutas com barreira clínica multitenant. |
| **RF19** (Filtros e Busca) | `GET /api/paciente`, `GET /api/jogos`, `GET /api/anotacao/paciente/:pacienteId` | `200`, `400`, `403`, `404` | Paginação e busca avançada por idade, objetivo, terapeuta autor, período e busca textual em notas. |
| **RF20** (Exportação de Relatórios) | `GET /api/sessao/:id/exportar` | `200`, `400`, `403`, `404` | Laudo clínico completo formatado com mascaramento LGPD pronto para PDF. |
| **RF21** (Autoria Obrigatória) | `POST /api/anotacao`, `PATCH /api/anotacao/:id`, `DELETE /api/anotacao/:id`, `sessao:comando` | `200`, `201`, `401`, `403` | Autoria indelével via JWT, objeto autor sanitizado e bloqueio anti-spoofing em anotações e comandos. |
| **RN01** (Modo Livre sem Persistência) | `POST /api/telemetria`, `PATCH /api/sessao/:id/finalizar`, `GET /api/sessao/:id/resultado` | `200` (`persistido: false`, `relatorio: null`) | Supressão mandatória de gravação de telemetria e relatório clínico no prontuário. |
| **RN02** (Tipagem Estrita de Métrica) | `POST /api/jogos/:id/validar-telemetria` | `200`, `404`, `422` | Rejeição mandatória com status 422 para tipos divergentes. |
| **RN03** (Contexto DDA Pré-Sessão) | `POST /api/sessao/iniciar`, `POST /api/sessao/parear`, `GET /contexto-sugerido` | `200`, `201`, `400`, `403` | Entrega obrigatória de estresse e gatilhos (Contrato 2) antes do primeiro pacote de telemetria contínua. |
| **RN04** (Visibilidade por Vínculo e RLS) | `GET /api/telemetria/sessao/:id`, `GET /api/auditoria/sessao/:id`, Políticas RLS (Migration 021) | `200`, `401`, `403`, `404` | Middleware `verificarVisibilidadePaciente` (403) e funções `SECURITY DEFINER` anti-recursão no PostgreSQL (`rls_tem_vinculo_paciente`, `rls_tem_acesso_sessao`). |
| **RN05** (Inalterabilidade e Retenção de 20 Anos) | `DELETE /api/anotacao/:id`, `PATCH /api/anotacao/:id/reativar`, `DELETE /api/paciente/:id`, Triggers Migration 022 | `200`, `403`, `404` | Soft delete clínico (`soft_delete = true` / `status_ativo = false`), bloqueio físico de `DELETE` via triggers (`impedir_delete_fisico_prontuario`) e retenção mínima de 20 anos (Lei 13.787/2018 Art. 6º). |
| **LGPD Art. 14 §1º** (Consentimento Parental) | `GET /api/paciente/:id/consentimento`, `POST /api/paciente/:id/consentimento` (Migration 023) | `200`, `201`, `400`, `401`, `403`, `404` | Registro e consulta da trilha imutável (*append-only*) de concessão/revogação de consentimento específico dos pais ou responsável legal. |
| **RNF02** (Contrato e Manifesto) | `POST /api/jogos/validar-manifesto` | `200`, `400` | Conformidade com `manifestoGame.json` e documentação OpenAPI. |
| **RNF03** (Rate Limiting e TTL) | `POST /api/sessao/parear`, `core/websocket/socket.limiter.ts` | `410`, `erro_rate_limit` | Expiração de PIN em 15 min e teto de 20 eventos/s no WebSocket. |
| **RNF04** (Resiliência de Conexão) | `core/websocket/sessao.reconnection.ts` | `sessao:alerta_conexao`, `interrompida_por_queda` | Janela de tolerância de 60s para reconexão de dispositivo. |
| **RNF05** (Tempo Real e Alta Vazão) | `POST /api/telemetria/lote`, `sessao:telemetria` | `201`, `latencia < 100ms` | Lotes de até 500 eventos e despacho instantâneo no Cockpit. |
| **RNF06** (Trilha de Auditoria Clínica) | `GET /api/auditoria/sessao/:sessaoId` | `200`, `403`, `404` | Registros imutáveis de ações clínicas com IP e User-Agent. |

---

## 10. Como Executar e Acessar o Swagger UI

1. **Instalação e Inicialização do Backend:**

   ```bash
   cd Backend
   npm install
   npm run dev
   ```

2. **Acesso à Documentação Interativa:**
   - Navegue até `http://localhost:3000/api/docs`.
   - O Swagger UI renderizará automaticamente os esquemas de Pacientes, Jogos, Sessão, Telemetria e Auditoria.

3. **Conexão ao Gateway WebSocket:**
   - URL do WebSocket: `ws://localhost:3000/sessao`
   - Clientes Socket.IO devem conectar e emitir `entrar_sessao` com `session_token` para ingressar na sala correspondente.
