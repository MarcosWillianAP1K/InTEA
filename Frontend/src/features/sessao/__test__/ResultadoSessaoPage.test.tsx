import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { BrowserRouter } from "react-router-dom";
import { ResultadoSessaoPage } from "../pages/ResultadoSessaoPage";
import {
  sessaoService,
  type DadosResultadoSessao,
  type BuscarResultadoResposta,
} from "../services/sessaoService";
import { useSessionStore } from "../store/sessionStore";

// Mock do useNavigate e useParams
const mockNavigate = vi.fn();
let mockParams = { id: "sessao-teste-123" };

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
    useParams: () => mockParams,
  };
});

describe("Card 3.1 & 3.4 — Testes da Página Mestre de Resultados da Sessão (Hermeson Alves)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockParams = { id: "sessao-teste-123" };
    window.sessionStorage.clear();
    useSessionStore.getState().reset();
  });

  const dadosSessaoMock: DadosResultadoSessao = {
    id: "sessao-teste-123",
    session_token: "token-9988",
    status_sessao: "finalizada",
    duracao_segundos: 1200,
    data_hora_inicio: "2026-10-13T14:00:00Z",
    data_hora_fim: "2026-10-13T14:20:00Z",
    paciente: {
      id: "pac-123",
      nome: "Gabriel Lima",
    },
    jogo: {
      id: "jogo-1",
      titulo: "Mundo das Cores e Sons",
    },
    terapeuta: {
      id: "terap-1",
      nome: "Hermeson Alves",
      registro_profissional: "CRP 11/04589",
    },
    dados_ia: {
      token_sessao: "token-9988",
      duracao_segundos: 1200,
      resumo: {
        taxa_conclusao: 92.4,
        intervencoes_dda: 2,
      },
      analises_ia: [
        "Paciente apresentou alta estabilidade atencional durante a atividade.",
        "Adaptação contextual de dificuldade (DDA) preveniu episódios de sobrecarga sensorial.",
      ],
      metricas_agregadas: [
        {
          id_metrica: "tempo_reacao",
          valor_dominante: "1.2s",
          tendencia: "crescente",
        },
      ],
    },
    anotacoes: [
      {
        id: "anot-1",
        conteudo: "Excelente evolução clínica observada no foco motor.",
        terapeuta_id: "terap-1",
        terapeuta_nome: "Hermeson Alves",
        registro_profissional: "CRP 11/04589",
        created_at: "2026-10-13T14:22:00Z",
      },
    ],
  };

  it("Estado 1 (Loading State): deve renderizar Skeleton Loaders estruturais sem saltos de layout (zero CLS)", async () => {
    let resolverPromise: (val: BuscarResultadoResposta) => void = () => {};
    const promessaPendente = new Promise<BuscarResultadoResposta>((resolve) => {
      resolverPromise = resolve;
    });

    vi.spyOn(sessaoService, "buscarResultado").mockReturnValue(promessaPendente);

    render(
      <BrowserRouter>
        <ResultadoSessaoPage />
      </BrowserRouter>
    );

    // Deve exibir o container com data-testid loading-state
    expect(screen.getByTestId("loading-state")).toBeDefined();

    // Finaliza a promessa com mock
    await act(async () => {
      resolverPromise({ sucesso: true, data: dadosSessaoMock });
    });
  });

  it("Estado 2 (Error State): deve exibir feedback amigável e permitir nova tentativa com botão 'Tentar Novamente'", async () => {
    const spyBuscar = vi.spyOn(sessaoService, "buscarResultado").mockResolvedValueOnce({
      sucesso: false,
      error: "Falha na conexão com o servidor",
    });

    render(
      <BrowserRouter>
        <ResultadoSessaoPage />
      </BrowserRouter>
    );

    // Aguarda resolução da busca falha
    await act(async () => {});

    expect(screen.getByTestId("error-state")).toBeDefined();
    expect(screen.getByText("Falha ao Carregar Resultados")).toBeDefined();

    // Simula clique em Tentar Novamente com sucesso na 2ª tentativa
    spyBuscar.mockResolvedValueOnce({
      sucesso: true,
      data: dadosSessaoMock,
    });

    const btnTentarNovamente = screen.getByTestId("btn-tentar-novamente");
    await act(async () => {
      fireEvent.click(btnTentarNovamente);
    });

    expect(screen.getByTestId("resultado-sessao-page")).toBeDefined();
    expect(screen.getByText("Gabriel Lima")).toBeDefined();
  });

  it("Estado 3 (Empty State): deve exibir mensagem amigável caso a sessão não possua telemetria ou métricas", async () => {
    vi.spyOn(sessaoService, "buscarResultado").mockResolvedValue({
      sucesso: true,
      data: {
        ...dadosSessaoMock,
        dados_ia: null,
        duracao_segundos: 0,
      },
    });

    render(
      <BrowserRouter>
        <ResultadoSessaoPage />
      </BrowserRouter>
    );

    await act(async () => {});

    expect(screen.getByTestId("empty-state")).toBeDefined();
    expect(screen.getByText("Nenhuma Métrica Consolidada")).toBeDefined();
  });

  it("Estado 4 (Success State): deve renderizar cabeçalho clínico completo, dados do paciente e terapeuta autor (RF14, RF21)", async () => {
    vi.spyOn(sessaoService, "buscarResultado").mockResolvedValue({
      sucesso: true,
      data: dadosSessaoMock,
    });

    render(
      <BrowserRouter>
        <ResultadoSessaoPage />
      </BrowserRouter>
    );

    await act(async () => {});

    // Cabeçalho e Paciente
    expect(screen.getByTestId("resultado-sessao-page")).toBeDefined();
    expect(screen.getByTestId("cabecalho-clinico")).toBeDefined();
    expect(screen.getByText("Gabriel Lima")).toBeDefined();
    expect(screen.getByTestId("badge-sessao-finalizada")).toBeDefined();

    // Terapeuta Autor
    const terapeutaInfo = screen.getByTestId("terapeuta-responsavel-header");
    expect(terapeutaInfo.textContent).toContain("Hermeson Alves");
    expect(terapeutaInfo.textContent).toContain("CRP 11/04589");

    // Métricas padrão
    expect(screen.getByText("Mundo das Cores e Sons")).toBeDefined();
    expect(screen.getByText("92.4%")).toBeDefined();
  });

  it("deve renderizar apenas 1 ponto no gráfico quando houver apenas 1 dado consolidado, exibindo a data e o nome da métrica", async () => {
    render(
      <BrowserRouter>
        <ResultadoSessaoPage initialData={dadosSessaoMock} />
      </BrowserRouter>
    );

    const slotGrafico = screen.getByTestId("slot-grafico-default");
    expect(slotGrafico).toBeDefined();

    // Título deve incluir o nome legível da métrica
    expect(screen.getByText("Gráfico por Data — Tempo de Reação")).toBeDefined();

    // Deve haver exatamente 1 ponto (<circle>) pois não há tentativas extras
    const circulos = slotGrafico.querySelectorAll("circle");
    expect(circulos.length).toBe(1);

    // Deve exibir o valor do dado ("1.2s") e a data ("13/10/2026")
    expect(slotGrafico.textContent).toContain("1.2s");
    expect(slotGrafico.textContent).toContain("13/10/2026");
  });

  it("deve renderizar exatamente a quantidade de pontos das tentativas do historico_evolutivo por data e métrica", async () => {
    const dadosComDuasTentativas: DadosResultadoSessao = {
      ...dadosSessaoMock,
      historico_evolutivo: {
        tipo: "serie_temporal_tentativas",
        tempo_medio_referencia: 2.5,
        tentativas: [
          {
            tentativa: 1,
            segundo: 174,
            tempoFormatado: "02:54",
            tempo_resposta_segundos: 2.8,
            acerto: true,
            data_hora: "2026-10-20T17:42:54.333Z",
            id_metrica: "tempo_reacao",
            intervencaoDda: {
              tipoIntervencao: "reducao_estimulos_visuais",
              momentoFormatado: "09:54",
            },
          },
          {
            tentativa: 2,
            segundo: 1674,
            tempoFormatado: "27:54",
            tempo_resposta_segundos: 2.2,
            acerto: true,
            data_hora: "2026-10-20T18:07:54.333Z",
            id_metrica: "tempo_reacao",
            intervencaoDda: null,
          },
        ],
      },
    };

    render(
      <BrowserRouter>
        <ResultadoSessaoPage initialData={dadosComDuasTentativas} />
      </BrowserRouter>
    );

    const slotGrafico = screen.getByTestId("slot-grafico-default");
    expect(slotGrafico.textContent).toContain("2.8s");
    expect(slotGrafico.textContent).toContain("2.2s");
    expect(slotGrafico.textContent).toContain("20/10/2026");
    expect(screen.getByTestId("ponto-grafico-tentativa-1")).toBeDefined();
    expect(screen.getByTestId("ponto-grafico-tentativa-2")).toBeDefined();
  });

  it("deve tratar sessões em Modo Livre suprimindo dados de prontuário e exibindo badge informativo (RN01)", async () => {
    vi.spyOn(sessaoService, "buscarResultado").mockResolvedValue({
      sucesso: true,
      data: {
        ...dadosSessaoMock,
        is_modo_livre: true,
        paciente: null,
      },
    });

    render(
      <BrowserRouter>
        <ResultadoSessaoPage />
      </BrowserRouter>
    );

    await act(async () => {});

    expect(screen.getByTestId("badge-modo-livre")).toBeDefined();
    expect(screen.getByTestId("badge-modo-livre").textContent).toBe("Modo Livre");
    expect(screen.getByText("Modo Livre (Sem Prontuário)")).toBeDefined();
  });

  it("deve permitir customização através de slots modulares estruturais", async () => {
    render(
      <BrowserRouter>
        <ResultadoSessaoPage
          initialData={dadosSessaoMock}
          metricasSlot={<div data-testid="custom-metricas-slot">Cards da Luma</div>}
          graficoSlot={<div data-testid="custom-grafico-slot">Gráfico SVG da Luma</div>}
          insightsIASlot={<div data-testid="custom-insights-slot">Painel IA da Luma</div>}
          anotacoesSlot={<div data-testid="custom-anotacoes-slot">Slot de Anotações</div>}
        />
      </BrowserRouter>
    );

    expect(screen.getByTestId("custom-metricas-slot")).toBeDefined();
    expect(screen.getByTestId("custom-grafico-slot")).toBeDefined();
    expect(screen.getByTestId("custom-insights-slot")).toBeDefined();
    expect(screen.getByTestId("custom-anotacoes-slot")).toBeDefined();
  });

  it("deve exibir estado informativo 'Relatório Ainda Não Disponível' para sessão cancelada ou não finalizada sem usar fallback local", async () => {
    vi.spyOn(sessaoService, "buscarResultado").mockResolvedValueOnce({
      sucesso: false,
      status: 400,
      error: "A consulta consolidada de resultados só está disponível para sessões finalizadas. Status atual: 'cancelada'.",
    });

    render(
      <BrowserRouter>
        <ResultadoSessaoPage sessaoId="sessao-cancelada-999" />
      </BrowserRouter>
    );

    const unavailable = await screen.findByTestId("unavailable-state");
    expect(unavailable).toBeDefined();
    expect(screen.getByText("Relatório Ainda Não Disponível")).toBeDefined();
    expect(screen.queryByTestId("metricas-consolidadas-cards")).toBeNull();
    expect(screen.getByRole("button", { name: /Voltar ao Histórico/i })).toBeDefined();
    expect(screen.getByRole("button", { name: /Ir para Jogos/i })).toBeDefined();
  });

  it("deve exibir estado de erro (e nunca dados inventados) quando a API falhar, mesmo com SessionStore populado", async () => {
    useSessionStore.setState({
      config: {
        jogoId: "jogo-1",
        jogoTitulo: "Mundo das Cores",
        pacienteId: "pac-1",
        pacienteNome: "Paciente Local",
      },
      pareamento: {
        sessionToken: "123-456",
        expiraEm: new Date(Date.now() + 60000).toISOString(),
        tempoValidadeSegundos: 60,
      },
    });

    vi.spyOn(sessaoService, "buscarResultado").mockResolvedValueOnce({
      sucesso: false,
      status: 500,
      error: "Erro interno ao consultar resultado",
    });

    render(
      <BrowserRouter>
        <ResultadoSessaoPage sessaoId="sessao-erro-500" />
      </BrowserRouter>
    );

    expect(await screen.findByTestId("error-state")).toBeDefined();
    expect(
      screen.getByText("O servidor encontrou um problema. Tente novamente em instantes.")
    ).toBeDefined();
    expect(screen.queryByTestId("resultado-sessao-page")).toBeNull();
    expect(screen.queryByText(/88\.5%/)).toBeNull();
    expect(screen.queryByText(/Alta \(84%\)/)).toBeNull();
  });

  it("deve exibir o valor real de estabilidade_foco no card Regularidade de Interação e fallback neutro quando ausente", () => {
    const { unmount } = render(
      <BrowserRouter>
        <ResultadoSessaoPage
          initialData={{
            ...dadosSessaoMock,
            metricas_consolidadas: {
              duracao_segundos: 600,
              taxa_conclusao: 32.5,
              intervencoes_dda: 1,
              estabilidade_foco: 30,
            },
          }}
        />
      </BrowserRouter>
    );

    const cardFoco = screen.getByTestId("card-estabilidade-foco");
    expect(cardFoco.textContent).toContain("Baixa (30%)");
    expect(cardFoco.textContent).not.toContain("84%");

    unmount();

    render(
      <BrowserRouter>
        <ResultadoSessaoPage
          initialData={{
            ...dadosSessaoMock,
            metricas_consolidadas: {
              duracao_segundos: 600,
              taxa_conclusao: 78,
              intervencoes_dda: 0,
              estabilidade_foco: null,
            },
          }}
        />
      </BrowserRouter>
    );

    expect(screen.getByTestId("card-estabilidade-foco").textContent).toContain("—");
    expect(screen.getByTestId("card-estabilidade-foco").textContent).toContain(
      "Sem dados suficientes"
    );
  });

  it("deve renderizar métrica categórica como GraficoBarrasCategorico sem coerção numérica silenciosa", () => {
    render(
      <BrowserRouter>
        <ResultadoSessaoPage
          initialData={{
            ...dadosSessaoMock,
            dados_ia: {
              token_sessao: "token-9988",
              duracao_segundos: 1200,
              resumo: {
                taxa_conclusao: 90,
                intervencoes_dda: 1,
              },
              analises_ia: ["Atenção estável."],
              metricas_agregadas: [
                {
                  id_metrica: "nivel_atencao",
                  valor_dominante: "medio",
                  tendencia: "estavel",
                },
              ],
            },
          }}
        />
      </BrowserRouter>
    );

    expect(screen.getByTestId("grafico-barras-nivel_atencao")).toBeDefined();
    expect(screen.queryByTestId("grafico-metrica-nivel_atencao")).toBeNull();
  });

  it("deve oferecer navegação clínica (/historico e /pacientes/:id/historico) e BotaoExportarRelatorio por padrão", () => {
    render(
      <BrowserRouter>
        <ResultadoSessaoPage initialData={dadosSessaoMock} />
      </BrowserRouter>
    );

    const btnVoltarHistorico = screen.getByRole("button", {
      name: /Voltar ao histórico de sessões/i,
    });
    const btnHistoricoPaciente = screen.getByRole("button", {
      name: /Ver histórico do paciente/i,
    });

    fireEvent.click(btnVoltarHistorico);
    expect(mockNavigate).toHaveBeenCalledWith("/historico");

    fireEvent.click(btnHistoricoPaciente);
    expect(mockNavigate).toHaveBeenCalledWith("/pacientes/pac-123/historico");

    // BotaoExportarRelatorio (PDF + JSON) renderizado por padrão quando exportarSlot não é passado
    expect(screen.getByTestId("botao-exportar-relatorio")).toBeDefined();
    expect(screen.getByTestId("botao-exportar-json")).toBeDefined();
  });

  it("em Modo Livre: deve exibir selo fixo, ocultar BlocoAnotacoesClinicas e voltar para /jogos", () => {
    render(
      <BrowserRouter>
        <ResultadoSessaoPage
          initialData={{
            ...dadosSessaoMock,
            is_modo_livre: true,
            paciente: null,
          }}
        />
      </BrowserRouter>
    );

    expect(screen.getByTestId("aviso-modo-livre").textContent).toContain(
      "Modo livre: nada desta sessão é salvo no prontuário"
    );
    expect(screen.queryByTestId("bloco-anotacoes-clinicas")).toBeNull();

    const btnVoltarJogos = screen.getByRole("button", { name: /Voltar para Jogos/i });
    fireEvent.click(btnVoltarJogos);
    expect(mockNavigate).toHaveBeenCalledWith("/jogos");
  });

  it("deve navegar para /jogos nos botões de retorno de Error State e Empty State", async () => {
    vi.spyOn(sessaoService, "buscarResultado").mockResolvedValueOnce({
      sucesso: false,
      status: 500,
      error: "Erro",
    });

    const { unmount } = render(
      <BrowserRouter>
        <ResultadoSessaoPage sessaoId="sessao-err-nav" />
      </BrowserRouter>
    );

    expect(await screen.findByTestId("error-state")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /Ir para Jogos/i }));
    expect(mockNavigate).toHaveBeenCalledWith("/jogos");

    unmount();
    mockNavigate.mockClear();

    render(
      <BrowserRouter>
        <ResultadoSessaoPage
          initialData={{
            ...dadosSessaoMock,
            dados_ia: null,
            metricas_consolidadas: undefined,
            duracao_segundos: 0,
          }}
        />
      </BrowserRouter>
    );

    expect(screen.getByTestId("empty-state")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /Voltar para Biblioteca/i }));
    expect(mockNavigate).toHaveBeenCalledWith("/jogos");
  });

  it("renderiza seção 'Gráficos desta sessão' guiada pelo manifesto e plota métrica categórica com valor_alvo via GraficoPolimorficoMetrica", () => {
    render(
      <BrowserRouter>
        <ResultadoSessaoPage
          initialData={{
            ...dadosSessaoMock,
            jogo: {
              id: "jogo-toque",
              titulo: "Toque no Alvo",
              manifesto_json: {
                nome: "Toque no Alvo",
                versao: "1.0.0",
                metricasSuportadas: [],
                metricas_suportadas: [
                  {
                    id_metrica: "tempo_resposta",
                    tipo_metrica: "numerica",
                    unidade: "segundos",
                    agregacao: "media",
                    grafico_sessao: { tipo: "linha" },
                  },
                  {
                    id_metrica: "acerto",
                    tipo_metrica: "categorica",
                    valores: ["sim", "nao"],
                    agregacao: "contagem_por_valor",
                    valor_alvo: "sim",
                    grafico_sessao: { tipo: "barras", janela_segundos: 60 },
                  },
                ],
              },
            },
            telemetria_sessao: {
              inicio: "2026-10-13T14:00:00Z",
              eventos: [
                {
                  data_hora: "2026-10-13T14:00:10Z",
                  id_metrica: "tempo_resposta",
                  valor: 1.5,
                },
                {
                  data_hora: "2026-10-13T14:00:12Z",
                  id_metrica: "acerto",
                  valor: "sim",
                },
                {
                  data_hora: "2026-10-13T14:00:20Z",
                  id_metrica: "acerto",
                  valor: "nao",
                },
              ],
            },
            dados_ia: {
              token_sessao: "token-9988",
              duracao_segundos: 1200,
              resumo: { taxa_conclusao: 90, intervencoes_dda: 0 },
              analises_ia: ["Bom ritmo."],
              metricas_agregadas: [
                {
                  id_metrica: "acerto",
                  valor_dominante: 50,
                  tendencia: "estavel",
                },
              ],
            },
          }}
        />
      </BrowserRouter>
    );

    expect(screen.getByTestId("secao-graficos-sessao-atual")).toBeDefined();
    expect(screen.getByText("Gráficos desta sessão")).toBeDefined();
    expect(screen.getByTestId("grafico-sessao-tempo_resposta")).toBeDefined();
    expect(screen.getByTestId("grafico-sessao-acerto")).toBeDefined();

    // Bug 1: acerto com contagem_por_valor + valor_alvo renderiza linha 0-100% em vez de barras zeradas
    expect(screen.getByTestId("grafico-linha-acerto")).toBeDefined();
    expect(screen.queryByTestId("grafico-barras-acerto")).toBeNull();
  });
});
