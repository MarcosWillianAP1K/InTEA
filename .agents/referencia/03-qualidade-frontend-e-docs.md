# Qualidade de Front-end e Documentação

> Referência consultada sob demanda. Regras invioláveis e anti-padrões estão no `AGENTS.md` da raiz; este arquivo detalha o contexto.

### 6.3. Front-end (`Front:`): Arquitetura Modular, Re-renders e Ergonomia Clínica

O frontend do InTEA lida com dados em tempo real, cronômetros contínuos e interfaces clínicas que operam sob pressão de atendimento. Ao revisar tasks de Front-end, assegure o cumprimento das seguintes regras:

#### 1. Separação Estrita de Responsabilidades (Páginas Mestre vs. Componentes e Modais)
* **Componentes Especializados e Modais (`Frontend/src/features/*/components/`):**
  * Componentes visuais devem ser **puros, determinísticos e orientados a props**.
  * Sua responsabilidade é renderizar os dados recebidos via props ou orquestrar modais de domínio (`ModalPreSessao`, `ModalFinalizarSessao`, `DialogFormularioPaciente`, `DialogDetalhesPaciente`) e notificar eventos através de callbacks tipados (`onAction`, `onSave`, `onSelect`).
  * Devem ser 100% testáveis de forma isolada com dados mockados.
* **Páginas Mestre (`Frontend/src/features/*/pages/`):**
  * Contêm as páginas de rota de cada feature (`LoginPage`, `PainelPage`, `PacientesPage`, `BibliotecaJogosPage`, `CockpitSessaoPage`, `ResultadoSessaoPage`, `settingsPage`).
  * Responsáveis pela orquestração: ler parâmetros da URL (`useParams`), disparar chamadas de serviços (`services/`), escutar stores globais e gerenciar transições de estados da jornada.
  * Distribuir os dados recebidos para os componentes filhos alocados nos respectivos slots estruturais.

#### 2. Gestão de Estado e Isolamento de Re-renders em Alta Frequência
* **O Perigo do Re-render em Cascata:** Em telas que consomem telemetria ao vivo ou cronômetros (Cockpit), **NUNCA jogue dados de alta frequência (sub-segundo, 20 eventos/s) diretamente na store global Zustand**, a menos que múltiplos módulos independentes precisem deles simultaneamente.
* **Padrão Arquitetural Obrigatório:**
  * Mantenha o streaming de WebSocket isolado em hooks dedicados (`useLiveTelemetry`).
  * Atualize apenas os componentes folha específicos (cartões de telemetria pontuais ou nós de canvas/SVG) através de referências locais (`useRef`) ou seletores estritos de store (`useStore(state => state.metricaEspecifica)`), impedindo que o cabeçalho, formulários ou a página inteira re-renderizem a cada pacote de rede.

#### 3. Cobertura Mandatória dos 4 Estados Visuais de Interface (Zero Layout Shift)
Nenhum card de interface pode ser entregue exibindo apenas o estado de sucesso. Toda tela ou componente de dados DEVE cobrir:
1. **Loading State:** Implementação obrigatória de **Skeleton Loaders estruturais** com as mesmas dimensões geométricas do conteúdo final. É proibido usar apenas spinners soltos no meio da tela que provocam o incômodo *Cumulative Layout Shift* (CLS) quando os dados carregam.
2. **Empty State:** Ilustração amigável e texto orientador quando não houver registros (ex: "Nenhuma sessão clínica registrada para este paciente. Inicie um atendimento na Biblioteca de Jogos.").
3. **Error State:** Feedback visual claro, com cores semânticas de alerta, mensagem amigável e botão de retry (tentar novamente). É terminantemente **proibido exibir mensagens técnicas brutas** (ex: `AxiosError: Request failed with status code 500`).
4. **Success State:** Renderização harmoniosa com transições suaves e feedback de confirmação (toasts).

#### 4. Resiliência do Ciclo de Vida, Memory Leaks e Proteção F5
* **Protocolo de Limpeza (`cleanup`) em `useEffect`:** Todo `useEffect` que instanciar `setInterval`, `setTimeout`, listeners de janela (`window.addEventListener`) ou salas de Socket.IO **DEVE obrigatoriamente retornar uma função de limpeza cancelando timers e desconectando listeners**. O esquecimento dessa função gera *memory leaks* e conexões zumbis que travam o navegador da clínica.
* **Proteção contra Refresh Involuntário (F5):** Em fluxos clínicos em andamento (Cockpit de atendimento), a aplicação DEVE implementar salvaguardas:
  * Hidratação automática de estado via `sessionStorage` e API com hooks como `useSessionPersistence`.
  * Interceptação de saída acidental via evento `beforeunload` para impedir que o terapeuta perca o contexto da sessão ativa por clique involuntário no navegador.

#### 5. Prevenção de Submissões Concorrentes (Clique Duplo)
* Em qualquer ação clínica que altere estado (Finalizar Sessão, Salvar Anotações, Iniciar Atendimento, Vincular Terapeuta), o botão de disparo **DEVE desabilitar visualmente e exibir spinner de progresso (`isSubmitting` / `<Loader2 className="animate-spin" />`)** imediatamente após o primeiro clique.
* Isso impede requisições concorrentes duplicadas que geram conflitos no banco de dados (`409 Conflict`) ou encerramentos duplicados de sessão.

#### 6. Responsividade Clínica e Ergonomia de Toque (RNF07)
* A interface clínica é utilizada tanto em computadores com mouse quanto em **tablets móveis de 10 polegadas**.
* Todo elemento interativo (botões de comando, cartões clicáveis, seletores de DDA) deve possuir área de toque mínima de **44x44 pixels**, implementada obrigatoriamente através das classes canônicas `min-h-11 min-w-11` (em vez de classes arbitrárias `min-h-[44px]` ou `min-w-[44px]`).
* O layout em grid deve se reorganizar graciosamente em telas médias e compactas sem provocar rolagem horizontal indesejada (`overflow-x`).

#### 7. Arquitetura Modular Orientada a Features (Clean Architecture Frontend)
O frontend adota uma arquitetura estrita orientada a features com responsabilidades desacopladas:
* **Estrutura Canônica de cada Feature (`Frontend/src/features/<feature>/`):**
  * `pages/`: Páginas Mestre da feature (orquestram rotas, leitura de estado e injeção de props).
  * `components/`: Componentes visuais atômicos/moleculares e modais especializados da feature.
  * `services/`: Serviços RESTful da feature (`<feature>.service.ts`), com consumo da API e fallback controlado via `withFallback` (`bdmock.ts`).
  * `types/`: Tipagens TypeScript estritas da feature (`<feature>.types.ts`) e o arquivo obrigatório **`bdmock.ts`** contendo os dados mockados da feature para testes e desenvolvimento offline.
  * `hooks/`: Hooks com lógica de negócio ou orquestração exclusivos da feature.
  * `store/`: Stores Zustand de domínio exclusivo da feature (se aplicável).
* **Estrutura da Camada Core (`Frontend/src/core/`):**
  * `core/api/http-client.ts`: Cliente HTTP oficial resiliente (`HttpClient`), com suporte a timeout, interceptores de JWT, renovação de token, retries exponenciais para métodos idempotentes e fallback gracioso.
  * `core/api/endpoints.ts`: Constantes tipadas com as URLs das rotas RESTful da API.
  * `core/web.socket.ts`: Gerenciamento do cliente de WebSocket / Socket.IO em tempo real (`SessionSocketManager`).
* **Estrutura da Camada Compartilhada (`Frontend/src/shared/`):**
  * `shared/components/ui/`: Componentes primitivos genéricos de interface (Radix UI / Tailwind).
  * `shared/hooks/`: Apenas hooks utilitários de browser ou comportamento de UI compartilhados (ex: `use-mobile.ts`, `useDebounce`).
  * `shared/types/`: Tipagens globais da API (`api.types.ts`) e **`bdmock.ts`** com fixtures e entidades mockadas globais (ex: clínicas, perfis de teste).
  * `shared/utils/request.ts`: Infraestrutura base do cliente HTTP resiliente.
  * Proibição: Arquivos 0-byte ou declarações vazias são terminantemente proibidos.

#### 8. Padrão Estrito de Classes Canônicas Tailwind CSS e Higiene de Código
* **Classes Canônicas vs. Arbitrárias:** O Tailwind CSS v4 e as extensões de IntelliSense exigem o uso preferencial da escala padrão. Não utilize valores arbitrários entre colchetes quando a classe canônica existir:
  * Utilizar `min-h-11` e `min-w-11` (11 * 4px = 44px) em vez de `min-h-[44px]` e `min-w-[44px]`.
  * Utilizar `min-w-7` (7 * 4px = 28px) em vez de `min-w-[28px]`.
  * Utilizar `wrap-break-word` em vez de `break-words`.
* **Zero Variáveis e Imports Não Utilizados:** Nenhum componente React ou arquivo TypeScript deve conter imports órfãos ou variáveis não referenciadas. Todo código submetido deve estar estritamente limpo de avisos de linters e TypeScript compiler.

#### 9. Sincronização Obrigatória de Pausa e Cronômetro Clínico no Cockpit (RF12, RF13, RF21)
* **O Problema da Dessincronia:** Ao pausar o jogo remoto via WebSocket, o cronômetro do Cockpit continuava rodando se a prop `isPausado` não fosse repassada ao hook `useClinicalTimer`. Adicionalmente, se o terapeuta recarregasse a página (F5) ou houvesse oscilação de socket, o backend mantinha o status antigo por ausência de requisição REST de pausa.
* **Diretriz Mandatória:**
  1. A invocação do hook `useClinicalTimer` no Cockpit DEVE passar explicitamente a propriedade `isPausado: isPausado` sincronizada com o estado reativo da sessão (`useSessionStore`).
  2. Ao acionar pausa (`handlePausar`) ou retomada (`handleRetomar`), o Cockpit DEVE:
     - Disparar o comando via WebSocket (`SessionSocketManager.getInstance().enviarComando({ tipo: 'pausar' })`).
     - Sincronizar via REST assíncrono com o backend (`sessaoService.pausar(id)` / `sessaoService.retomar(id)`).
     - Atualizar o estado local (`pausarSessao()` / `retomarSessao()`), garantindo coerência imediata na interface, no tablet e no banco de dados.

---

### 6.4. Documentação e Qualidade (`Docs:`): Fidelidade de Contratos e Rigor Metodológico

A documentação do InTEA não é um acessório passivo; ela é a **especificação formal da verdade** que guia o desenvolvimento e a auditoria acadêmica da UFPI. Ao avaliar tasks de Docs:

#### 1. Fidelidade Cirúrgica aos Contratos JSON (Zero Divergência de Nomenclatura)
* A especificação OpenAPI/Swagger em `docs/api-pacientes-jogos.md` e os arquivos em `docs/ModelosDeContratos/` DEVEM espelhar rigorosamente caractere por caractere os DTOs do backend e as interfaces TypeScript do frontend.
* *Anti-padrão a vetar:* A documentação OpenAPI declarar `id_paciente: string`, o backend esperar `paciente_id: string` e o frontend trafegar `pacienteId: string`. Toda a equipe DEVE falar exatamente a mesma língua de chaves e tipos. Qualquer divergência entre a documentação e o código é considerada um defeito bloqueante.

#### 2. Sincronização 100% Viva entre Documentação e Código Real
* Nenhuma rota pode ser documentada sem existir implementada e testada no código.
* Nenhum endpoint novo pode ser aprovado em PR sem que sua especificação completa (parâmetros de rota, query, corpo de requisição, exemplos de payload de sucesso e corpos de erro) esteja registrada em `docs/api-pacientes-jogos.md`.
* O catálogo de status HTTP documentados deve conter exemplos concretos para cada falha de regra de negócio (**RN01 a RN05**).

#### 3. Rigor e Reprodutibilidade nos Casos de Teste Manuais (`docs/roteiro-testes.md`)
Todo caso de teste manual (CT) elaborado pelo responsável de Qualidade deve ser **estritamente determinístico, autossuficiente e executável por qualquer membro da equipe**:
* **Identificador Único e Rastreabilidade:** Código único (ex: `CT-S15`) vinculado formalmente ao requisito (ex: `RF14 — Tela de Resultados`).
* **Tipo:** Declarar explicitamente se o teste é `Positivo` (caminho feliz) ou `Negativo` (rejeição de segurança / regra de negócio).
* **Precondição Clara:** Estado exato inicial exigido no banco e na autenticação (ex: "Terapeuta A logado com JWT válido, paciente B vinculado ativamente na clínica X, sessão finalizada com ID Y").
* **Entrada Explícita:** Rota completa, método HTTP e **payload JSON completo** (proibido usar reticências `...` ou omitir campos).
* **Passos Numerados:** Sequência de ações operacionais sem margem para interpretações subjetivas.
* **Resultado Esperado Mensurável:** Código HTTP exato retornado, propriedades verificáveis no corpo JSON e comportamento esperado na interface visual.

#### 4. Conformidade Editorial e Compilação Limpa do Relatório LaTeX
* O documento acadêmico em LaTeX (`docs/*.tex`) deve compilar integralmente no compilador **sem referências quebradas (`[?]` ou `??`)**.
* Nomes de seções, numeração de tabelas e legendas de figuras devem manter fidelidade absoluta com o documento mestre [Projeto_de_InTEA.pdf](file:///c:/Users/MWSS/OneDrive/Desktop/InTEA/docs/Projeto_de_InTEA.pdf).
* Todo capítulo de sprint deve declarar formalmente sua matriz de rastreabilidade de requisitos, descrevendo quais RFs, RNs e RNFs foram atendidos no período.

#### 5. Governança e Rastreabilidade do GitHub Projects (Kanban)
* **Regra 1:1:** Toda issue aberta no GitHub Projects deve ter correspondência unívoca com um card aprovado em [`docs/DocsSprints/tasks/`](file:///c:/Users/MWSS/OneDrive/Desktop/InTEA/docs/DocsSprints/tasks/) e catalogado no Hub [`visao_geral.md`](file:///c:/Users/MWSS/OneDrive/Desktop/InTEA/docs/DocsSprints/visao_geral.md).
* **Metadados Obrigatórios em Cada Issue:**
  * Responsável único atribuído (sem issues órfãs).
  * Milestone da Sprint correspondente com prazo estipulado.
  * Labels de Área (`area:back`, `area:front`, `area:bd`, `area:docs`).
  * Labels de Tipo (`tipo:feature`, `tipo:validacao`, `tipo:docs`).
* **Sincronização Ativa:** Assim que um Pull Request for mergeado e a suíte do Vitest estiver verde, a issue correspondente deve ser movida para `CLOSED`, garantindo que o quadro Kanban reflita fielmente o estado real do código.

#### 6. Conformidade Regulatória em Saúde, Infância e LGPD (Lei 13.787 e Art. 14 da LGPD)
* **Guarda de Prontuários (20 Anos):** Toda especificação técnica e documentação de arquitetura de dados deve registrar a regra da Lei nº 13.787/2018, Art. 6º (eliminação só após 20 anos do último registro) e as normas dos conselhos profissionais aplicáveis (CFM 1.821/2007, CFP 01/2009).
* **Ressalva Legal de Eliminação (Art. 16, I vs Art. 18, VI da LGPD):** Documentar formalmente que a LGPD não autoriza a destruição física precoce de prontuários de saúde infantil, aplicando-se a exceção de retenção legal por obrigação regulatória.
* **Consentimento Parental Específico (Art. 14, § 1º da LGPD):** Documentar a obrigatoriedade do Termo de Consentimento Livre e Esclarecido (TCLE) com rastreamento da versão do termo, responsável legal assinante, data/hora e escopo explícito para orquestração terapêutica com IA DDA.

---

