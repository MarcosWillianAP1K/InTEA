# Cards e Sprints (GitHub Projects)

> Referência consultada sob demanda. Regras invioláveis e anti-padrões estão no `AGENTS.md` da raiz; este arquivo detalha o contexto.

### 5.1. Nomenclatura e Tipagem Canônica dos Cards

O título de qualquer card DEVE seguir estritamente o formato:  
`Área: [Título Claro e Conciso da Tarefa] (Tipo: [Tipo])`

* **Prefixos de Área Permitidos:**
  * `Back:` — Exclusivo de serviços, controllers, middlewares e rotas REST do backend (`Backend/api/...`, `Backend/core/...`).
  * `BD:` — Exclusivo de migrações DDL/DML, triggers e schemas de banco (`Database/migrations/...`, `Database/seeds/...`).
  * `BD/Back:` — Tarefas integradas onde o mesmo responsável cria a migração de banco e o model/serviço correspondente.
  * `Front:` — Interfaces, páginas, componentes, hooks, stores e estilos (`Frontend/src/...`).
  * `Docs:` — Relatório acadêmico em LaTeX, especificação OpenAPI/Swagger, roteiro de testes manuais e governança do Kanban.

* **Tipos de Card Permitidos:**
  * `Feature` — Entrega de nova funcionalidade de negócio, endpoint, componente visual ou regra operacional.
  * `Validação` — Implementação de testes automatizados (unitários, integração, E2E), verificações estritas de segurança, validação de schemas/DTOs e auditoria.
  * `Docs` — Artefatos formais de documentação acadêmica (LaTeX), especificações técnicas de contratos e roteiros de testes manuais.
  * `Fix` — Correção de vulnerabilidades de segurança, débitos técnicos de sprints anteriores, violações de integridade relacional (3FN) ou não conformidades com invariantes clínicos (RN01 a RN05). Para cards deste tipo, o título DEVE incluir a tag `(Fix)` imediatamente após a área: `Área: (Fix) [Título Claro] (Tipo: Fix)`.

---

### 5.2. Template Obrigatório de Estrutura de Card

Todo card elaborado para o GitHub Projects ou documentação DEVE conter impreterivelmente os 8 campos abaixo:

```markdown
### Área: [Título da Tarefa] (Tipo: [Tipo])
<!-- Para correções, usar: ### Área: (Fix) [Título da Tarefa] (Tipo: Fix) -->

* **Tipo:** [Feature | Validação | Docs | Fix]
* **Responsável:** [Nome do Integrante (@usuario_github)] | [Não atribuído (Backlog Arquitetural)] (para Extras)
* **Fronteira de Arquivos:** `caminho/arquivo1.ts`, `caminho/arquivo2.tsx` (lista exata de arquivos sob domínio)
* **Ordem de Execução / Dependência:** [Independente | DEVE FAZER PRIMEIRO (Dias X-Y) | FAZ DEPOIS DE (Tarefa Z) / INTEGRAÇÃO SEQUENCIAL]
* **Requisitos:** [RFxx, RNxx, RNFxx rastreados formalmente do documento mestre]
* **Referência Documentação:** [Seção, Tabela, Contrato JSON ou Figura do Projeto_de_InTEA.pdf]
* **Descrição:** [Explicação técnica detalhada da mecânica real: o que será construído, em qual camada, por que e como interage com os contratos]
* **Critérios de Aceite:**
  * [ ] [Critério 1 mensurável e testável]
  * [ ] [Critério 2 com códigos HTTP, regras de validação ou comportamentos visuais esperados]
  * [ ] [Critério 3 de conformidade estrita com RNs e qualidade de código]
```

---

### 5.3. Distribuição por Responsabilidades (Os 5 Membros da Equipe)

Cada Sprint formal do projeto possui **20 cards principais** (4 por integrante) distribuídos de forma equilibrada entre os 5 membros estabelecidos:

1. **Back-end 1 — Marcos Willian (`@MarcosWillianAP1K`):**
   * *Escopo:* Modelagem relacional (`Database/migrations/`), Single Source of Truth (`database.sql`), Models, Controllers e Services dos módulos centrais (Paciente, Sessão, Relatório, Anotações, Auditoria), integridade referencial, controle estrito de permissões institucionais (**RN04**), soft delete (**RN05**) e suítes de testes de integração REST no Vitest.
2. **Back-end 2 — João Marcos (`@JM3L0`):**
   * *Escopo:* Comunicação em tempo real via WebSocket/Socket.IO (`Backend/core/websocket/`), gateways de eventos, streaming de telemetria, controles de resiliência e reconexão (janela de tolerância de 60s), rate limiting contra flooding de sockets, motor de agregação estatística de dados, síntese do Agente de IA (Contrato 4) e serviços de exportação estruturada (**RF20**).
3. **Front-end 1 — Hermeson Alves (`@Hermeson69`):**
   * *Escopo:* Páginas Mestre da aplicação (`Frontend/src/features/*/pages/`), layout geral e casca de telas (`SidebarLayout`, `FocusLayout`, Cockpit, Tela de Resultados, Gestão de Pacientes), gerenciamento de rotas e transições de fluxo do usuário, cabeçalhos clínicos, cronômetros, blocos de controles do terapeuta e testes de renderização/interação de páginas completas.
4. **Front-end 2 — Luma Maiara (`@lumamaiara`):**
   * *Escopo:* Componentes atômicos, modais e componentes especializados (`Frontend/src/features/*/components/`), cards de telemetria e métricas consolidadas, gráficos vetoriais temporais e sparklines SVG, cartões de diagnóstico de hardware (bateria/latência), painéis de insights da IA, botões e templates de impressão/PDF, hooks de store/persistência (`useSessionPersistence`) e testes unitários de componentes visuais.
5. **Documentação / Qualidade — Raildom Silva (`@Raildom`):**
   * *Escopo:* Redação acadêmica em LaTeX dos capítulos das sprints no relatório oficial (`docs/*.tex`), especificação e atualização contínua do contrato OpenAPI/Swagger (`docs/api-pacientes-jogos.md`), elaboração dos casos de teste manuais formais (`docs/roteiro-testes.md`), matriz de rastreabilidade de requisitos e governança operacional do GitHub Projects (Kanban, issues, labels e milestones).

---

### 5.4. Cards Extras (Backlog de Reforço Arquitetural)

* **Definição e Uso:** Tarefas técnicas de segurança avançada (LGPD, anonimização, rate-limiting), resiliência de infraestrutura, cache, otimizações de banco (triggers de integridade) ou acessibilidade identificadas durante a auditoria.
* **Regra de Não-Atribuição:** Cards Extras **NUNCA são associados a um membro específico** no planejamento inicial. Eles figuram com `Responsável: Não atribuído (Backlog Arquitetural)` e podem ser assumidos como adiantamento livre por quem terminar suas 4 tarefas antecipadamente, ou mantidos para sprints de polimento.

---

### 5.5. Protocolo Anti-Conflito e Algoritmo de Sequenciamento (Ordem de Execução)

Para extinguir conflitos de merge e bloqueios mútuos (lição aprendida da Sprint 8), todo planejamento de tasks DEVE aplicar as 4 regras de sequenciamento abaixo:

#### Regra 1: Dependência Vertical (Banco $\rightarrow$ Backend REST $\rightarrow$ Consumidor WebSocket / Front)
* **Quem faz primeiro:** Quem cria a tabela, migration SQL ou modelo de dados fundamental **DEVE FAZER PRIMEIRO (Dias 1 a 2/3)**. Exemplo: Marcos cria a migration e o service de persistência de telemetria/relatório.
* **Quem faz depois:** Serviços consumidores (ex: WebSocket persistindo lote ou rota de agregação analítica) trabalham nos Dias 1 a 3 operando **em memória ou com mocks/stubs desacoplados**. No **Dia 4**, realizam a importação da função real entregue pelo primeiro desenvolvedor.
* **Benefício:** Ninguém fica ocioso esperando o banco subir e não há arquivos concorrentes sendo editados.

#### Regra 2: Dependência Horizontal no Front-end (Componentes Atômicos $\rightarrow$ Página Mestre)
* **Quem faz primeiro:** O desenvolvedor de componentes atômicos (Luma) constrói os cards, gráficos e modais isoladamente na pasta de componentes (`components/telemetria/`, `components/resultado/`), testando com fixtures e dados mockados nos **Dias 1 a 3**.
* **Quem faz depois:** O desenvolvedor da página mestre (Hermeson) cria a casca da página (`pages/`), cabeçalhos e navegação deixando **slots visuais (placeholders)** nos **Dias 1 a 3**.
* **Integração no Dia 4/5:** O dono da página mestre importa os componentes prontos e os aloca nos slots. **Somente o dono da página edita o arquivo da página**, eliminando conflitos de merge no Git.

#### Regra 3: Fronteira Exclusiva e Isolamento por Módulos (Zona Proibida)
* Todo card deve declarar explicitamente sua **Fronteira de Arquivos**. Nenhum integrante pode comitar alterações em arquivos pertencentes à fronteira de outro.
* Se dois desenvolvedores precisam criar regras complementares em um mesmo domínio, o código DEVE ser desacoplado em **arquivos novos e módulos irmãos**. Exemplos práticos do InTEA:
  * Em vez de editar `sessao.gateway.ts` simultaneamente: João criou arquivos dedicados `socket.limiter.ts` e `sessao.reconnection.ts`.
  * Em vez de editar `sessao.controller.ts` para auditoria: Marcos criou o módulo isolado `Backend/api/auditoria/`.

#### Regra 4: Linha do Tempo e Cadência Semanal Padronizada
* **Dias 1 e 2 (Fundação & Planejamento):**
  * *Raildom:* Sincroniza o Kanban no GitHub Projects (fecha cards da sprint anterior e cadastra os novos 20 cards com donos e milestones).
  * *Back-end 1:* Sobe migrações de banco, models e contratos base DTO.
  * *Front-end 1:* Constrói casca e layout das páginas mestre com placeholders.
  * *Back-end 2 & Front-end 2:* Iniciam desenvolvimento desacoplado em memória/mocks (WebSocket e componentes atômicos).
* **Dias 3 e 4 (Desenvolvimento Central & Integrações Intermediárias):**
  * Integração dos serviços desacoplados com a persistência de banco.
  * *Raildom:* Atualiza a documentação OpenAPI/Swagger e inicia elaboração dos casos de teste manuais.
  * Integração dos componentes visuais atômicos dentro das páginas mestre.
* **Dia 5 (Hardening, Exportação e Auditoria):**
  * Implementação de rotinas de auditoria clínica, exportação de laudos (RF20) e tratamento de erros de autorização (RN04 / 403).
* **Dia 6 (Garantia de Qualidade & Fechamento):**
  * Execução e escrita das suítes de testes automatizados com Vitest (`npm test` no Backend e Frontend — 100% verde mandatório).
  * *Raildom:* Redação final da seção da Sprint no relatório LaTeX e compilação do PDF.
  * Homologação dos casos de teste manuais e abertura de Pull Requests finais.

---

### 5.6. Checklist de Validação para Criação de Novos Cards

Antes de submeter um novo lote de cards para aprovação da equipe, verifique:
1. [ ] Há exatamente 4 cards para cada um dos 5 membros (total de 20 cards de sprint)?
2. [ ] Todos os cards seguem o padrão de título `Área: [Título] (Tipo: [Tipo])`?
3. [ ] Cada card possui os 8 campos obrigatórios e critérios de aceite mensuráveis?
4. [ ] A fronteira de arquivos está delimitada sem sobreposição entre membros?
5. [ ] A ordem de execução indica claramente se o card é independente, se deve ser feito primeiro ou depois de qual dependência?
6. [ ] Há rastreabilidade explícita com os requisitos funcionais (RF), regras de negócio (RN) e não-funcionais (RNF) do [Projeto_de_InTEA.pdf](file:///c:/Users/MWSS/OneDrive/Desktop/InTEA/docs/Projeto_de_InTEA.pdf)?
7. [ ] Os cards extras estão sem responsável atribuído e devidamente etiquetados como backlog arquitetural?

---

