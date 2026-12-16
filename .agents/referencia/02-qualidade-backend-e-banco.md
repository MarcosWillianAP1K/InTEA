# Qualidade de Back-end e Banco de Dados (inclui RLS)

> Referência consultada sob demanda. Regras invioláveis e anti-padrões estão no `AGENTS.md` da raiz; este arquivo detalha o contexto.

### 6.1. Back-end (`Back:` e `BD/Back:`): Modularidade, Responsabilidade Única e Semântica de Rotas

O backend do InTEA opera sob o padrão de **Camadas Limpas (Controller $\rightarrow$ Service $\rightarrow$ Model/Gateway)**. Ao conceber ou auditar uma task de backend, submeta o design às seguintes diretrizes estritas:

#### 1. Princípio da Responsabilidade Única da Rota (Thin Controller, Fat Service)
* **O que compete ao Controller (`controllers/`):**
  * Extrair e validar parâmetros de rota (`req.params`), parâmetros de busca (`req.query`) e corpo da requisição (`req.body`).
  * Extrair a identidade do terapeuta autenticado a partir do token JWT (`req.user.id`). **Nunca** confiar em IDs de usuário passados no corpo da requisição (**RF21**).
  * Chamar o Service correspondente e mapear a resposta para o código de status HTTP apropriado.
  * *Proibição Estrita:* É **terminantemente proibido** colocar regras de negócio complexas, cálculos estatísticos ou queries diretas de banco de dados dentro do Controller.
* **O que compete ao Service (`services/`):**
  * Conter a lógica de negócio pura, validações de domínio (ex: verificar se o paciente pertence à mesma clínica do terapeuta antes de mutações).
  * Orquestrar transações atômicas e disparar eventos colaterais autorizados (como registro imutável de auditoria).
* **Anti-padrões Reais a Vetar no Quality Gate:**
  * *Anti-padrão 1 (Acúmulo Indevido de Efeitos Colaterais):* Uma task propondo que a rota de salvar anotação clínica (`POST /api/anotacao`) também atualize o status da sessão para `finalizada`. **VETADO.** Cada mutação de estado pertence ao seu próprio recurso e controller. Se a sessão precisa ser finalizada, isso pertence exclusivamente a `PATCH /api/sessao/:id/finalizar`.
  * *Anti-padrão 2 (Cálculo Pesado em Rota de Alta Frequência):* Uma task propondo que a rota de ingestão de telemetria calcule métricas consolidadas ou gere laudos de IA a cada pacote recebido. **VETADO.** A ingestão de telemetria é uma operação de baixa latência (stream append-only). Consolidações analíticas ocorrem exclusivamente no encerramento da sessão ou sob demanda em serviços analíticos desacoplados.

#### 2. Granularidade REST e Nomenclatura Padronizada
* **Recursos no Singular:** Todas as rotas base devem utilizar recursos no singular (`/api/paciente`, `/api/terapeuta`, `/api/sessao`, `/api/anotacao`, `/api/jogos`).
* **Sub-ações Semânticas no Final:** Operações de transição de estado ou comandos especializados devem ser expressos como sub-ações explícitas no final da URI:
  * Iniciar sessão: `POST /api/sessao/iniciar`
  * Finalizar sessão: `PATCH /api/sessao/:id/finalizar`
  * Cancelar sessão: `DELETE /api/sessao/:id/cancelar`
  * Reativar paciente: `PATCH /api/paciente/:id/reativar`
  * Consulta de resultados consolidados: `GET /api/sessao/:id/resultado`
* **Uso Rigoroso dos Verbos HTTP:**
  * `GET`: Consultas idempotentes sem efeitos colaterais. Proibido usar GET para mutar estados.
  * `POST`: Criação de novos recursos ou operações que iniciam fluxos com geração de novos IDs.
  * `PUT`: Substituição integral de um recurso existente.
  * `PATCH`: Modificação parcial ou transição controlada de campos específicos (ex: status).
  * `DELETE`: Exclusão lógica (soft delete) ou revogação de vínculos.

#### 3. Tabela Canônica de Códigos de Status HTTP do InTEA
A API do InTEA segue semântica estrita de status HTTP. O uso inadequado de status é motivo de reprovação da task:

| Código HTTP | Semântica no InTEA | Quando DEVE ser usado | Quando é PROIBIDO usar |
| :---: | :--- | :--- | :--- |
| **`200 OK`** | Sucesso em consulta ou mutação síncrona | Retorno de dados em `GET`, `PATCH` ou `PUT`. | Não usar para criação de novos recursos. |
| **`201 Created`** | Novo recurso instanciado com sucesso | Cadastro de paciente, início de sessão, inserção de lote de telemetria. | Não usar para consultas simples (`GET`). |
| **`204 No Content`** | Ação executada sem payload de retorno | Exclusão lógica ou comandos simples de confirmação. | Não usar quando a interface aguarda dados retornados. |
| **`400 Bad Request`** | Erro de sintaxe, parâmetros ausentes ou FSM | Payload JSON quebrado, campos obrigatórios ausentes, transição inválida de máquina de estados. | Não usar para falhas de tipagem estrita de métricas (usar 422). |
| **`401 Unauthorized`** | Falha de autenticação | Token JWT ausente, expirado ou com assinatura inválida. | Não usar se o usuário está logado mas não tem permissão para o recurso (usar 403). |
| **`403 Forbidden`** | Acesso negado por regra clínica/vínculo | Terapeuta tentando acessar paciente de outra clínica ou sem vínculo ativo (**RN04**). | Não usar para falha de login (usar 401). |
| **`404 Not Found`** | Recurso inexistente ou inativo | ID de paciente, sessão ou jogo não localizado no banco. | Não usar para rotas de negócio que falharam em validações de regras. |
| **`409 Conflict`** | Conflito de integridade ou estado concorrente | Tentativa de parear sessão já conectada, ou duplicidade de registro único. | Não usar para parâmetros malformatados (usar 400). |
| **`410 Gone`** | Recurso expirado de forma definitiva | `session_token` cujo TTL de 15 minutos foi ultrapassado. | Não usar para tokens apenas com digitação incorreta (usar 404). |
| **`422 Unprocessable`** | Violação semântica de regra clínica (**RN02**) | Métrica sem `tipo_metrica` declarado no manifesto ou valor incompatível com o domínio clínico. | Não usar para erros genéricos de sintaxe JSON. |
| **`500 Internal Error`** | Falha inesperada de infraestrutura | Queda catastrófica de conexão de banco ou bug de código não tratado. | **É ESTRITAMENTE PROIBIDO** disparar 500 para regras de negócio previsíveis ou validações de entrada. |

#### 4. Higiene e Proteção de Dados Sensíveis (LGPD / RNF06)
* O DTO de entrada aceita apenas os dados clínicos necessários para a operação.
* A resposta JSON retorna apenas o que a interface precisa consumir. É expressamente **proibido vazar**:
  * Chaves privadas de infraestrutura (`SUPABASE_SERVICE_ROLE_KEY`).
  * Hashes de senhas de terapeutas ou tokens de atualização (refresh tokens) em endpoints de perfil.
  * Colunas internas de auditoria técnica que pertencem exclusivamente ao SuperAdmin.

#### 5. Padronização de Payloads REST: Sanitização, Categorização Semântica e Responsabilidade Única (Envelope Pattern)
* **Regra de Ouro da Responsabilidade Única e Sanitização ("Nada mais, nada menos"):** Toda rota DEVE retornar **somente e estritamente o que o seu contrato indica — nada mais, nada menos**.
  * **Sanitização e Expurgo de Dados:** Proibido vazar dados não solicitados, credenciais, segredos de infraestrutura ou dados periféricos de outras entidades. Devolver apenas os campos úteis e necessários.
  * A rota de login (`POST /api/auth/login`) retorna **apenas os tokens** (`data.token.access_token`), sendo expressamente proibido anexar dados do usuário nela (dados do usuário pertencem com exclusividade a `GET /api/auth/me`).
  * A rota de registrar anotação (`POST /api/anotacao`) retorna apenas a anotação instanciada e seus metadados.
* **Organização Semântica dos Dados por Categoria/Entidade:** É terminantemente **proibido retornar payloads planos ("flat") com propriedades soltas na raiz de `data`** ou chaves redundantes espalhadas. Os objetos e coleções retornados devem vir explicitamente agrupados pelo nome claro de sua entidade/categoria.
  * **Exemplo Canônico — Prontuário / Paciente (`GET /api/paciente/:id`):**
    ```json
    {
      "data": {
        "paciente": {
          "id": "a9849163-613f-4492-90cf-89985902d16e",
          "nome": "Enzo Gabriel da Silva",
          "data_nascimento": "2018-05-14",
          "clinica_id": "f28b49b7-7f91-4e78-8384-25010629ec0b",
          "status_ativo": true
        },
        "responsaveis": [
          {
            "id": "0e16bed1-a27a-41d3-bf0d-4e43ac5139ff",
            "nome": "Mariana da Silva",
            "parentesco": "Mãe",
            "telefone": "+55 (11) 98765-4321",
            "is_principal": true
          }
        ],
        "dados_clinicos": {
          "perfil_sensorial": "Hipersensibilidade auditiva",
          "reforcadores": "Músicas calmas",
          "gatilhos": ["sons_altos"]
        },
        "meta": {
          "total_responsaveis": 1,
          "ultima_atualizacao": "2026-10-21T14:30:00Z"
        }
      },
      "message": "Paciente recuperado com sucesso."
    }
    ```
* **Anti-padrões Vetados no Quality Gate:**
  * *Anti-padrão 1 (Payload Flat Desestruturado):* Misturar atributos de tabelas e domínios distintos soltos no nível raiz de `data`.
  * *Anti-padrão 2 (Duplicidade Redundante):* Devolver o mesmo dado sob duas chaves ou locais simultâneos (ex.: `access_token` solto na raiz e aninhado em `token`).
  * *Anti-padrão 3 (Vazamento de Contexto / Over-fetching):* Inserir dados de entidades periféricas ou de outros usuários não requisitados no payload de resposta.

#### 6. Segurança de Autorização e Proibição de Bypass via user_metadata (OWASP API5:2023)
* **Vulnerabilidade Auditada:** O campo `user_metadata` do Supabase Auth é preenchido e editável pelo cliente (`supabase.auth.updateUser`), permitindo que um usuário comum forje atributos arbitrários (e.g. `is_super_admin: true`). Confiar em `user_metadata` no backend cria uma brecha crítica de escalonamento de privilégios.
* **Diretriz Mandatória:**
  * É **estritamente proibido** validar privilégios ou autorização acessando `user_metadata` (e.g., `usuarioLogado.user_metadata?.is_super_admin`).
  * Toda autorização de SuperAdmin ou checagem de vínculo DEVE ser resolvida via consulta direta ao banco de dados (`public.terapeuta.is_super_admin`) ou `app_metadata` criptograficamente seguro e restrito à `SUPABASE_SERVICE_ROLE_KEY`.

---

### 6.2. Banco de Dados (`BD:` e `BD/Back:`): Normalização Relacional, Colunas Úteis e RLS

Erros de modelagem em banco relacional afetam irreversivelmente a consistência clínica. O InTEA opera sobre PostgreSQL/Supabase com tipagem forte e Row Level Security. Ao revisar tasks de BD:

#### 1. Normalização Relacional e Proibição de FKs Redundantes/Cíclicas (Regra 3FN)
* **Regra de Ouro:** NUNCA adicione uma Foreign Key (FK) em uma tabela dependente se aquele relacionamento já é garantido de forma unívoca pela tabela pai associada (violação direta da 3ª Forma Normal - 3FN).
* **Caso Real Auditado e Vetado no InTEA:**
  * *O Erro Concebido:* Criar uma task adicionando a coluna `paciente_id UUID REFERENCES paciente(id)` na tabela `telemetria_evento`.
  * *Por que é uma falha grave:* A tabela `telemetria_evento` já possui a FK `sessao_id REFERENCES sessao(id)`. Como a tabela `sessao` **já possui obrigatoriamente** a coluna `paciente_id`, a relação entre o evento de telemetria e o paciente já é 100% resolvida via `telemetria_evento -> sessao -> paciente`.
  * *Consequências Catastróficas:*
    1. **Risco de Inconsistência Clínica:** Se a sessão apontar para o Paciente A e um bug na inserção gravar o Paciente B no evento, o prontuário médico é corrompido de forma irreparável.
    2. **Desperdício Massivo de Recursos:** A tabela `telemetria_evento` recebe entre 10 e 20 eventos por segundo por partida. Em uma clínica com 10 pacientes simultâneos, são dezenas de milhares de registros por hora. Gravar 16 bytes de UUID redundante por linha multiplica exponencialmente o espaço em disco e os índices B-Tree, degradando a performance do banco.
  * *Decisão Arquitetural Mandatória:* **PROIBIDO adicionar `paciente_id` em `telemetria_evento`**. Consultas a dados do paciente vinculados à telemetria devem realizar o `JOIN` natural com a tabela `sessao`.

#### 2. Proibição de Colunas Desnecessárias e Sem Sentido Clínico
Toda coluna criada DEVE ter um consumidor claro e um propósito funcional justificado.
* **Caso Real Auditado e Vetado no InTEA:**
  * *O Erro Concebido:* Adicionar a coluna `soft_delete BOOLEAN DEFAULT FALSE` na tabela `telemetria_evento`.
  * *Por que é sem sentido:* Telemetria em tempo real é uma série temporal (*append-only time-series stream*). Ela é consumida pelo motor de inteligência artificial para modulação de dificuldade (DDA) e agregada em relatórios analíticos pós-sessão. Nenhum terapeuta ou administrador acessa um painel para "desativar logicamente um pacote de telemetria de 2 segundos". Telemetria antiga é arquivada ou expurgada em lote (*batch purge*), nunca linha a linha via soft delete.
  * *Regra de Uso do Soft Delete:* A flag `soft_delete` ou `status_ativo = false` pertence **exclusivamente a entidades de prontuário e histórico humano** (`paciente`, `anotacao_clinica`, `relatorio_sessao`, `laudo_clinico`), cumprindo o requisito de inalterabilidade clínica da **RN05**.

#### 3. Auditoria Rigorosa de Políticas RLS (Row Level Security) e Prevenção de Bloqueios Ocultos
As políticas RLS do Supabase operam no nível de linha do PostgreSQL. Uma política mal planejada não lança erro explícito de sintaxe: ela simplesmente retorna arrays vazios `[]` para rotas válidas ou bloqueia endpoints legítimos com `42501 permission denied`.

* **Protocolo de Auditoria Obrigatório a Cada Nova Migration:**
  1. **Auditoria de Impacto Cruzado:** Se a migration altera, renomeia colunas ou cria tabelas associativas, o desenvolvedor DEVE auditar **todas as políticas RLS existentes daquele módulo e de tabelas vizinhas**. É comum que uma política herdada de migrations antigas assuma uma estrutura que mudou, quebrando endpoints em produção.
  2. **Bypass e Tratamento da `service_role`:**
     * Operações internas confiáveis do backend executadas via `SUPABASE_SERVICE_ROLE_KEY` devem manter `persistSession: false`, `storage: noopStorage` e `accessToken = async () => null` em `Backend/core/supabase/supabase.client.ts` para impedir que chamadas a `signInWithPassword` sobrescrevam o cabeçalho `Authorization` pelo JWT do terapeuta logado. Políticas RLS em tabelas relacionais devem usar as funções `SECURITY DEFINER` (`public.rls_is_super_admin()`, `public.rls_clinica_usuario()`, `public.rls_tem_vinculo_paciente(uuid)`, `public.rls_tem_acesso_sessao(uuid)`) da Migration 021 para evitar recursão infinita (`42P17`).
  3. **Segurança de Acesso para Usuários Finais (`authenticated`):**
     * Todas as operações de leitura e escrita autenticadas por terapeutas DEVEM validar o vínculo ativo institucional:
       ```sql
       -- Exemplo de validação de vínculo institucional mandatório (RN04)
       CREATE POLICY "Terapeutas apenas acessam pacientes vinculados de sua clinica"
       ON public.paciente
       FOR SELECT
       TO authenticated
       USING (
           EXISTS (
               SELECT 1 FROM public.terapeuta_paciente tp
               JOIN public.terapeuta t ON t.id = tp.terapeuta_id
               WHERE tp.paciente_id = public.paciente.id
                 AND tp.terapeuta_id = auth.uid()
                 AND t.clinica_id = public.paciente.clinica_id
                 AND t.status_ativo = true
           )
           OR
           EXISTS (
               SELECT 1 FROM public.terapeuta t
               WHERE t.id = auth.uid()
                 AND t.is_super_admin = true
                 AND t.clinica_id = public.paciente.clinica_id
           )
       );
       ```
  4. **Proibição de Subqueries Cíclicas e Ineficientes:** Evitar políticas RLS que realizem subqueries circulares entre tabelas com triggers ativos, o que gera *deadlocks* ou lentidão inaceitável em inserts em lote.
  5. **Critério de Aceite de Migração de BD:** Nenhum Pull Request de banco é aprovado sem testes executando `DROP/CREATE` idempotente e validação dos 4 cenários de acesso: SuperAdmin (permitido), Terapeuta com vínculo (permitido), Terapeuta sem vínculo (negado), e Não autenticado (negado).

#### 4. Proibição Estrita de Hard Delete em Registros Clínicos (Lei 13.787/2018)
* **Base Regulatória:** A Lei 13.787/2018 (Art. 6º e §5º) só permite eliminar prontuário, inclusive o gerado em meio eletrônico, após **20 anos** do último registro. A Resolução CFM 1.821/2007 (Art. 7º e 8º) vale para prontuário médico, e a Resolução CFP 01/2009 fixa mínimo de 5 anos para o registro psicológico. Confirmar a norma de cada conselho antes de alterar prazos.
* **Incompatibilidade do Hard Delete:** Qualquer exclusão física (`DELETE`) em `paciente`, `anotacao_clinica`, `relatorio_sessao` ou `sessao` constitui infração ética e legal de destruição de prontuário de saúde mental.
* **Diretriz Mandatória:**
  * Toda remoção clínica é exclusivamente lógica (**Soft Delete**): `status_ativo = false` ou `soft_delete = true`.
  * Triggers PostgreSQL `BEFORE DELETE` devem abortar instruções `DELETE` em `paciente`, `anotacao_clinica` e `sessao` (hoje só `relatorio_sessao` e as tabelas de auditoria têm essa proteção).
  * O endpoint `DELETE /api/paciente/:id/hard` e o método `PacienteModel.deletarHard` são proibidos em produção e no escopo de entrega clínica.
  * O direito de eliminação de dados da LGPD (Art. 18, VI) é juridicamente limitado pelo Art. 16, I da própria LGPD (cumprimento de obrigação legal de guarda médica). Em caso de revogação de consentimento parental, os dados são inativados e mantidos sob guarda protegida, sem exclusão física antes de 20 anos.

---

