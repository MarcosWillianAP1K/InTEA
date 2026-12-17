# Arquiteturas por Sprint (Histórico, Anotações, Multi-Terapeuta)

> Referência consultada sob demanda. Regras invioláveis e anti-padrões estão no `AGENTS.md` da raiz; este arquivo detalha o contexto.

### 6.7. Arquitetura Dual do Histórico Clínico e Gráficos Dinâmicos (Sprint 11)

> [!IMPORTANT]
> **O Dilema da Heterogeneidade de Jogos Terapêuticos:**  
> Cada jogo terapêutico do ecossistema InTEA possui um domínio mecânico e clínico único: um jogo de atenção focado em rastreamento ocular mede latência sacádica e tempo de fixação; um jogo motor mede desvio de trajetória e velocidade de toque; um jogo de autorregulação mede variações de tônus e frequência respiratória.  
> Tentar forçar uma "métrica clínica genérica contínua" compartilhada por todos os jogos violaria a validade científica da avaliação clínica e engessaria novos jogos a implementar métricas arbitrárias.

Para solucionar essa assimetria sem comprometer a riqueza dos relatórios, o InTEA estabelece a **Arquitetura em Dois Níveis para o Histórico do Paciente**:

#### 1. Nível 1 — Métricas Universais de Engajamento e Adesão (Transversais a Todos os Jogos)
Métricas genéricas compartilhadas e calculadas a partir do ciclo de vida da sessão (`sessao`), independentes da mecânica do jogo:
* **Taxa de Conclusão / Aderência de Sessões (%):** Razão percentual de sessões concluídas com êxito versus total de sessões iniciadas:
  $$\text{Taxa de Conclusão} = \left(\frac{\text{Sessões Finalizadas}}{\text{Sessões Iniciadas}}\right) \times 100$$
  *Exemplo Clínico:* Se de 10 sessões agendadas/iniciadas o paciente completou 8, a taxa é de 80%. As 2 sessões não concluídas representam recusas ou desistências por desregulação sensorial/comportamental.
* **Tempo Total e Médio de Engajamento Ativo:** Tempo real que o paciente permaneceu interagindo com os jogos terapêuticos.
* **Taxa de Interrupção / Recusa:** Quantidade e motivos de sessões canceladas ou interrompidas antes do término planejado.
* **Assiduidade Clínica:** Frequência de comparecimento e intervalos entre atendimentos terapêuticos.

#### 2. Nível 2 — Histórico Especializado por Jogo (Segmentado via `jogo_id`)
Métricas clínicas específicas da intervenção, derivadas do cruzamento do relatório consolidado (`relatorio_sessao`) com o manifesto oficial do jogo (`manifesto_json`):
* **Filtro Estrito por Jogo:** Para avaliar a evolução em métricas finas (ex: tempo de reação em milissegundos, pontuação de acertos, frustração, modulações DDA), a consulta no backend e a visualização no frontend filtram obrigatoriamente por `jogo_id`.
* **Gráficos Polimórficos Orientados a Manifesto (RNF04):** O componente `GraficoPolimorficoMetrica` inspeciona o `tipo_metrica` registrado no manifesto do jogo selecionado:
  - `numerica`: Renderizado via `GraficoLinhaTemporal` (traçado contínuo em SVG nativo);
  - `categorica` ou `ordinal`: Renderizado via `GraficoBarrasCategorico` (distribuição de frequências e níveis discretos);
  - `booleana`: Renderizado via `IndicadorBooleanoMetrica` (badges e timeline de eventos).
* **Invariante Clínico RN02 (Proibição de Fallback Automático):** É expressamente proibido converter métricas sem tipo em categóricas por fallback padrão. Se uma métrica do jogo consultado não contiver `tipo_metrica` explícito e válido no manifesto, o backend DEVE responder com código **`422 Unprocessable Entity`** e o frontend DEVE renderizar um *Error State* controlado alertando inconsistência técnica de tipagem.
* **Invariante Clínico RN01 (Isolamento de Modo Livre):** Partidas em Modo Livre possuem `paciente_id = NULL` e são expressamente expurgadas de qualquer cômputo de engajamento ou histórico evolutivo.

---

### 6.8. Arquitetura de Anotações Clínicas e Injeção de Contexto DDA Pré-Sessão (Sprint 12)

Para garantir conformidade com a Seção 7.12 do [Projeto_de_InTEA.pdf](file:///c:/Users/MWSS/OneDrive/Desktop/InTEA/docs/Projeto_de_InTEA.pdf) (**RF16**, **RF17**, **RF19**, **RF21**, **RN01**, **RN03**, **RN05**), qualquer implementação no módulo de anotações clínicas e no fluxo pré-sessão deve obedecer às seguintes regras arquiteturais:

#### 1. Contrato 2 (`contextoPreSessao.json`) e Invariante RN03 (Calibração Pré-Sessão)
* **Esquema Canônico do Contrato 2:** O pacote de contexto pré-sessão gerado pelo formulário (`ModalPreSessao` / `FormularioContextoDDA`) e processado pelo backend deve respeitar a estrutura de `docs/ModelosDeContratos/contextoPreSessao.json`:
  - `nivel_estresse_inicial`: suporta a escala numérica de `1` a `5` da interface (Figura 11) mapeada deterministicamente para os níveis semânticos do contrato (`1..2` $\rightarrow$ `"baixo"`, `3` $\rightarrow$ `"medio"`, `4..5` $\rightarrow$ `"alto"`), preservando ambos para calibração fina.
  - `gatilhos_sensoriais_evitar`: lista de gatilhos a evitar na partida, **pré-carregada automaticamente** a partir do cadastro clínico do paciente (`dados_clinicos.gatilhos_sensoriais` / `paciente_gatilho`) quando o paciente é selecionado (**RF12**, **RF17**).
  - `objetivo_clinico`: objetivo terapêutico da intervenção (ex.: `"foco_atencional"`, `"regulacao_emocional"`, `"coordenacao_motora"`, `"interacao_social"`).
* **Fallback Clínico Parametrizado (Figura 5 — Diagrama de Atividade):** Conforme o fluxo decisório da Figura 5 do Documento Mestre (*"Deseja configurar contexto clínico para o DDA? -> não: Sistema assume métricas padrão (Fallback)"*), caso o terapeuta opte pelos parâmetros padrão, o serviço de backend aplica o fallback clínico seguro (estresse inicial `"baixo"`, gatilhos sensoriais já registrados na anamnese do paciente e objetivo padrão do jogo).
  > *Distinção Importante:* O fallback proibido pela **RN02** refere-se exclusivamente a `tipo_metrica` omitido no manifesto de telemetria (que retorna `422`). No contexto pré-sessão (**RF17**), o fallback parametrizado de calibração inicial é um requisito explícito da Figura 5.
* **Garantia da RN03 e RN01:** O pacote de contexto DDA deve ser injetado e entregue ao Agente de IA / sala WebSocket no handshake de início/pareamento **antes do primeiro evento de telemetria** (**RN03**). Em partidas de `modo_livre` (`paciente_id = NULL`), o envio de contexto DDA e a criação de anotações clínicas são **terminantemente proibidos** (**RN01**).

#### 2. Enriquecimento de Autoria e Filtros no Módulo de Anotações Clínicas (`RF16`, `RF19`, `RF21`, `RN05`)
* **Proibição de UUID Bruto de Autor na Interface:** As consultas `GET /api/anotacao/paciente/:pacienteId`, `GET /api/anotacao/sessao/:sessaoId` e `GET /api/anotacao/:id` DEVEM realizar `JOIN` com a tabela `terapeuta` para retornar os dados públicos do profissional autor (`autor: { id, nome, registro_profissional, crefito, especialidade }`). É proibido renderizar `Terapeuta #uuid` na interface por ausência de relacionamento no backend.
* **Filtros Combinados (`RF19`):** O endpoint de listagem de anotações do paciente deve suportar filtragem combinada por `terapeutaId` (autor), `sessaoId`, intervalo temporal (`dataInicio`, `dataFim`), busca textual por palavra-chave (`busca`) e paginação (`page`, `limit`).
* **Imutabilidade e Reativação Lógica (`RN05`):** A exclusão de anotações ocorre unicamente via `soft_delete = true` (`DELETE /api/anotacao/:id`), com suporte a reativação lógica (`PATCH /api/anotacao/:id/reativar`) restrita ao terapeuta autor ou SuperAdmin.

---

### 6.9. Arquitetura Multi-Terapeuta, Visibilidade Compartilhada e Concorrência (Sprint 13)

> [!WARNING]
> **Risco Crítico de Divergência Arquitetural na Equipe (Sprint 13):**  
> Em clínicas multidisciplinares (Terapia Ocupacional, Psicologia ABA, Fonoaudiologia), múltiplos especialistas acompanham o mesmo paciente (**RF18**). Uma falha de entendimento entre **quem pode VER** e **quem pode EDITAR/EXCLUIR** corrompe a segurança clínica (**RN04**) ou bloqueia o trabalho em equipe. Toda a equipe DEVE seguir rigorosamente a matriz abaixo.

#### 1. Regra da Assimetria de Permissões: Leitura Compartilhada (`RN04` + `RF18`) vs. Escrita Estrita por Autoria (`RF21`)
* **Leitura Compartilhada para Toda a Equipe Vinculada (`GET`):**
  - Qualquer terapeuta ativo (`status_ativo = true`) pertencente à mesma clínica (`clinica_id`) que possua vínculo ativo em `terapeuta_paciente` tem **visibilidade integral de leitura** sobre o prontuário completo do paciente: dados cadastrais, gatilhos, laudos, todas as sessões passadas (independentemente de qual terapeuta da equipe conduziu a sessão) e todas as anotações clínicas registradas pelos demais especialistas da equipe (**RF18**).
  - **Regra Crítica em `SessaoListarService` (`GET /api/sessao?pacienteId=:id`):** Quando a listagem de sessões receber o filtro `pacienteId`, o backend deve validar se o terapeuta requisitante possui vínculo ativo com aquele paciente em `terapeuta_paciente`. Se possuir vínculo, **NÃO DEVE filtrar por `terapeuta_id = req.user.id`** — deve retornar todas as sessões clínicas daquele paciente para que toda a equipe multidisciplinar enxergue o histórico completo (**RF18**).
* **Escrita e Mutação Isoladas por Autoria (`PATCH` / `DELETE` — `RF21`):**
  - **Anotações Clínicas (`anotacao_clinica`):** Qualquer especialista vinculado ao paciente pode criar (`POST`) uma nova anotação com sua própria autoria JWT. Contudo, **apenas o terapeuta autor (`anotacao.terapeuta_id === req.user.id`) pode editar (`PATCH`) ou inativar (`DELETE`) sua própria anotação**. Se o Terapeuta B (mesmo vinculado ao paciente) tentar editar ou excluir uma anotação escrita pelo Terapeuta A, o backend DEVE retornar **`403 Forbidden`** e o frontend DEVE ocultar/desabilitar os botões de edição/exclusão para notas de outros autores.
  - **Sessões Terapêuticas (`sessao`):** Apenas o terapeuta condutor que iniciou a sessão (`sessao.terapeuta_id === req.user.id`) ou um SuperAdmin pode finalizar (`PATCH /api/sessao/:id/finalizar`), cancelar (`DELETE /api/sessao/:id/cancelar`) ou emitir comandos clínicos de intervenção em tempo real (`pausar_jogo`, `retomar_jogo`, `ajustar_dificuldade_dda`, `solicitar_encerramento`) no WebSocket. Outros especialistas vinculados ao paciente que acessarem a sessão entram exclusivamente em modo **`observador_equipe` (somente leitura)**, recebendo `403 Forbidden` / erro de permissão caso tentem emitir comandos de mutação.

#### 2. Regras de Integridade de Vínculos (`terapeuta_paciente`), Concorrência e Auditoria (`RF08`)
1. **Prevenção de Prontuário Órfão (`409 Conflict`):**
   - Na rota `DELETE /api/paciente/:id/terapeutas/:terapeutaId`, antes de remover o vínculo, o serviço DEVE contar quantos terapeutas ativos estão vinculados àquele paciente. Se houver **apenas 1 terapeuta ativo vinculado**, a remoção DEVE ser bloqueada com status **`409 Conflict`** (*"Operação bloqueada: não é permitido remover o único especialista vinculado ao paciente. Vincule outro profissional da clínica antes de realizar a transferência."*).
2. **Bloqueio de Vínculo Inter-Clínicas (`403 Forbidden` — `RN04`):**
   - Na rota `POST /api/paciente/:id/terapeutas`, se o `terapeuta_id` alvo pertencer a uma `clinica_id` diferente da do paciente, a operação DEVE ser rejeitada com status **`403 Forbidden`** (e nunca `400 Bad Request`).
3. **Prevenção de Sessões Clínicas Concorrentes para o Mesmo Paciente (`409 Conflict`):**
   - Na rota `POST /api/sessao/iniciar` (quando `modo_sessao = 'sessao_clinica'`), o backend DEVE verificar se já existe uma sessão ativa (`status_sessao IN ('aguardando_pareamento', 'conectado', 'em_andamento')` não expirada) para aquele `paciente_id`. Se já existir sessão ativa conduzida por outro especialista, a requisição DEVE retornar **`409 Conflict`** informando que o paciente já se encontra em atendimento ativo.
4. **Trilha de Auditoria de Vínculos e Acessos Institucionais (`RF08`):**
   - Toda vinculação (`POST /api/paciente/:id/terapeutas`) e desvinculação (`DELETE /api/paciente/:id/terapeutas/:terapeutaId`) em `terapeuta_paciente` DEVE registrar um evento imutável de auditoria contendo o autor da operação (`req.user.id`), o paciente, o especialista vinculado/desvinculado, o IP e o timestamp UTC (**RF08**, **RNF05**).
5. **Nomenclatura Clínica na Interface Visual (Diretriz Clínica da Seção 7.7 do PDF):**
   - Conforme orientação clínica registrada na Sprint 7 do Documento Mestre (página 32: *"Mudança de nome Co-Terapeuta para outro nome que não destaque demais que seja um terapeuta"*), os componentes e páginas do Frontend DEVEM utilizar a nomenclatura **"Equipe Multidisciplinar"** ou **"Especialistas Vinculados"** (sendo proibido usar o rótulo *"Co-Terapeuta"* na interface).





