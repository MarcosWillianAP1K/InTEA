"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Gamepad2,
  Play,
  RotateCcw,
  ShieldAlert,
  Activity,
  AlertCircle,
  Stethoscope,
  Users,
} from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { mapearErroApi } from "@/shared/utils/feedback";
import { useSessionStore } from "@/features/sessao/store/sessionStore";
import { sessaoService } from "@/features/sessao/services/sessao.service";
import type { Sessao } from "@/features/sessao/types/sessao.types";
import { pacienteService } from "../services/paciente.service";
import type { Paciente, EspecialistaVinculado } from "../types/paciente.types";
import type {
  MetricasEngajamentoGeral,
  ResumoJogoPaciente,
  HistoricoJogoDetalhado,
  FiltrosHistorico,
  SessaoHistoricoItem,
} from "../types/historico.types";
import { CardsEngajamentoGeral } from "../components/CardsEngajamentoGeral";
import { SeletorJogoHistorico } from "../components/SeletorJogoHistorico";
import { FiltrosHistoricoAvancado } from "../components/FiltrosHistoricoAvancado";
import { GraficoEvolucaoJogo } from "../components/GraficoEvolucaoJogo";
import { LinhaDoTempoSessoes } from "../components/LinhaDoTempoSessoes";

// ============================================================================
// PÁGINA MESTRE: HistoricoPacientePage (Histórico Longitudinal e Engajamento)
// Rota: /pacientes/:id/historico
// ============================================================================

/**
 * Maps raw backend session models to formatted timeline items with clinical status filters.
 * Free-Mode Exclusion: Strips out ad-hoc free mode sessions from clinical longitudinal timeline.
 *
 * @param listaSessoes - Array of session entities from API
 * @param filtrosAtivos - Currently applied clinical history filters
 * @param jogoIdFiltro - Optional specific game ID filter
 * @returns Array of mapped and sanitized timeline session items
 */
function mapearSessoesParaLinhaDoTempo(
  listaSessoes: Sessao[],
  filtrosAtivos: FiltrosHistorico,
  jogoIdFiltro?: string | null,
): SessaoHistoricoItem[] {
  const filtradas = listaSessoes.filter((s) => {
    // Exclui modo livre
    if (s.modo_sessao === "modo_livre" || s.status_sessao === "aguardando_pareamento") {
      return false;
    }
    const idJogoSessao = s.jogo_id || s.jogo?.id;
    if (jogoIdFiltro && idJogoSessao && String(idJogoSessao) !== String(jogoIdFiltro)) {
      return false;
    }
    if (filtrosAtivos.periodo && filtrosAtivos.periodo !== "todos") {
      const dataRef = s.data_hora_fim || s.data_hora_inicio;
      if (dataRef) {
        const ts = new Date(dataRef).getTime();
        if (filtrosAtivos.dataInicio) {
          const tsIni = new Date(
            filtrosAtivos.dataInicio.includes("T")
              ? filtrosAtivos.dataInicio
              : `${filtrosAtivos.dataInicio}T00:00:00.000Z`,
          ).getTime();
          if (!Number.isNaN(tsIni) && ts < tsIni) return false;
        }
        if (filtrosAtivos.dataFim) {
          const tsFim = new Date(
            filtrosAtivos.dataFim.includes("T")
              ? filtrosAtivos.dataFim
              : `${filtrosAtivos.dataFim}T23:59:59.999Z`,
          ).getTime();
          if (!Number.isNaN(tsFim) && ts > tsFim) return false;
        }
      }
    }
    return true;
  });

  return filtradas
    .map((s) => {
      let duracao: number | undefined =
        typeof s.duracao_segundos === "number" ? s.duracao_segundos : undefined;
      if ((duracao === undefined || duracao <= 0) && s.data_hora_inicio && s.data_hora_fim) {
        const ini = new Date(s.data_hora_inicio).getTime();
        const fim = new Date(s.data_hora_fim).getTime();
        if (!Number.isNaN(ini) && !Number.isNaN(fim) && fim >= ini) {
          duracao = Math.round((fim - ini) / 1000);
        }
      }

      return {
        sessao_id: s.id,
        status_sessao: s.status_sessao,
        data_hora_inicio: s.data_hora_inicio,
        data_hora_fim: s.data_hora_fim || s.data_hora_inicio,
        tempo_total_segundos: duracao,
        duracao_segundos: duracao,
        terapeuta_id: s.terapeuta_id,
        jogo_id: s.jogo_id || s.jogo?.id,
      };
    })
    .sort((a, b) => {
      const ta = new Date(a.data_hora_fim || a.data_hora_inicio || 0).getTime();
      const tb = new Date(b.data_hora_fim || b.data_hora_inicio || 0).getTime();
      return tb - ta;
    });
}

/**
 * Merges multiple session timeline arrays without duplicates, sorted descending by session timestamp.
 *
 * @param listas - One or more arrays of session timeline items.
 * @returns Deduplicated and reverse-chronologically sorted session list.
 */
function mesclarSessoesSemDuplicatas(
  ...listas: SessaoHistoricoItem[][]
): SessaoHistoricoItem[] {
  const mapa = new Map<string, SessaoHistoricoItem>();
  for (const lista of listas) {
    for (const item of lista) {
      if (item && item.sessao_id && !mapa.has(item.sessao_id)) {
        mapa.set(item.sessao_id, item);
      }
    }
  }
  return Array.from(mapa.values()).sort((a, b) => {
    const ta = new Date(a.data_hora_fim || a.data_hora_inicio || 0).getTime();
    const tb = new Date(b.data_hora_fim || b.data_hora_inicio || 0).getTime();
    return tb - ta;
  });
}

/**
 * Longitudinal clinical medical record view presenting patient evolution, metric trends, and notes.
 * Medical Record Evolution: Coordinates timeline, polymorphic charts, and notes tabs.
 *
 * @returns Patient medical record and history page component
 */
export function HistoricoPacientePage() {
  const { id: pacienteId } = useParams<{ id: string }>();
  const navigate = useNavigate();

  // Ações do store global de sessão para disparo de nova intervenção
  const abrirModalPreSessao = useSessionStore((s) => s.abrirModalPreSessao);
  const selecionarPaciente = useSessionStore((s) => s.selecionarPaciente);

  // Estados de dados principais
  const [paciente, setPaciente] = useState<Paciente | null>(null);
  const [especialistasEquipe, setEspecialistasEquipe] = useState<EspecialistaVinculado[]>([]);
  const [engajamento, setEngajamento] = useState<MetricasEngajamentoGeral | null>(null);
  const [jogos, setJogos] = useState<ResumoJogoPaciente[]>([]);
  const [jogoSelecionadoId, setJogoSelecionadoId] = useState<string | null>(null);
  const [historicoDetalhado, setHistoricoDetalhado] = useState<HistoricoJogoDetalhado | null>(null);
  const [sessoesLinhaDoTempo, setSessoesLinhaDoTempo] = useState<SessaoHistoricoItem[]>([]);

  // Estados de filtros temporais (inicia com Todo o Histórico para exibir todas as sessões do paciente)
  const [filtros, setFiltros] = useState<FiltrosHistorico>({
    periodo: "todos",
  });

  // Estados de controle de UI
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [erroHttp, setErroHttp] = useState<{ status?: number; mensagem: string } | null>(null);
  const [dadosParciaisFalharam, setDadosParciaisFalharam] = useState<boolean>(false);

  /**
   * Loads patient registration details and specialists linked to their multidisciplinary team.
   *
   * @param id - UUID of the patient.
   */
  const carregarDadosPaciente = useCallback(async (id: string, signal?: AbortSignal) => {
    try {
      const reqOpts = signal ? { signal } : undefined;
      const dados = await pacienteService.buscarPorId(id, reqOpts);
      if (signal?.aborted) return;
      setPaciente(dados);

      if (typeof pacienteService.listarTerapeutasVinculados === "function") {
        try {
          const vinculados = await pacienteService.listarTerapeutasVinculados(
            id,
            reqOpts,
          );
          if (signal?.aborted) return;
          if (vinculados.length > 0) {
            setEspecialistasEquipe(vinculados);
            return;
          }
        } catch {
          if (!signal?.aborted) {
            setDadosParciaisFalharam(true);
          }
        }
      }

      if (dados?.terapeutas?.length) {
        setEspecialistasEquipe(
          dados.terapeutas.map((v) => ({
            id: v.terapeuta?.id ?? v.terapeuta_id,
            nome: v.terapeuta?.nome ?? "Especialista da Equipe",
            email: v.terapeuta?.email ?? null,
            crefito: v.terapeuta?.crefito ?? null,
            crp: v.terapeuta?.crp ?? null,
            registro_profissional:
              v.terapeuta?.registro_profissional ??
              v.terapeuta?.crefito ??
              v.terapeuta?.crp ??
              null,
            especialidade:
              v.terapeuta?.especialidade ?? "Equipe Multidisciplinar",
            papel_equipe: v.papel_equipe ?? "Equipe Multidisciplinar",
            created_at: v.created_at,
            status_ativo: v.terapeuta?.status_ativo ?? true,
          })),
        );
      }
    } catch {
      if (!signal?.aborted) {
        setDadosParciaisFalharam(true);
      }
    }
  }, []);

  /**
   * Loads longitudinal clinical history according to the selected game and active filters.
   *
   * @param id - UUID of the patient.
   * @param jogoId - Selected therapeutic game UUID, or `null` for general overview.
   * @param filtrosAtivos - Currently applied date and specialist filters.
   */
  const carregarHistorico = useCallback(
    async (
      id: string,
      jogoId: string | null,
      filtrosAtivos: FiltrosHistorico,
      signal?: AbortSignal,
    ) => {
      try {
        setErroHttp(null);
        const reqOpts = signal ? { signal } : undefined;
        let falhaParcial = false;

        // Busca sessões reais do paciente na mesma rota usada em PerfilPacientePage (/api/sessao?pacienteId=:id)
        const promessaSessoesPaciente = sessaoService
          .listar({ pacienteId: id, limit: 100 }, reqOpts)
          .then((res) => res?.data || [])
          .catch(() => {
            falhaParcial = true;
            return [] as Sessao[];
          });

        if (jogoId) {
          const [resGeral, resDetalhe, listaSessoesPaciente] = await Promise.all([
            pacienteService.buscarHistoricoGeral(id, filtrosAtivos, reqOpts),
            pacienteService.buscarHistoricoJogo(id, jogoId, filtrosAtivos, reqOpts),
            promessaSessoesPaciente,
          ]);
          if (signal?.aborted) return;

          setEngajamento(resGeral.engajamento);
          setJogos(resGeral.jogos || []);
          setHistoricoDetalhado(resDetalhe);

          const sessoesDoDetalhe = resDetalhe.sessoes || [];
          const sessoesDaListagem = mapearSessoesParaLinhaDoTempo(
            listaSessoesPaciente,
            filtrosAtivos,
            jogoId,
          );
          setSessoesLinhaDoTempo(
            mesclarSessoesSemDuplicatas(sessoesDoDetalhe, sessoesDaListagem),
          );
        } else {
          // Visão Geral: Consulta engajamento geral, catálogo de jogos e sessões do paciente
          const [resGeral, listaSessoesPaciente] = await Promise.all([
            pacienteService.buscarHistoricoGeral(id, filtrosAtivos, reqOpts),
            promessaSessoesPaciente,
          ]);
          if (signal?.aborted) return;

          setEngajamento(resGeral.engajamento);
          setJogos(resGeral.jogos || []);
          setHistoricoDetalhado(null);

          const sessoesDaListagem = mapearSessoesParaLinhaDoTempo(
            listaSessoesPaciente,
            filtrosAtivos,
            null,
          );

          // Também consulta as sessões dos jogos do catálogo caso haja jogos registrados
          const sessoesDosJogos: SessaoHistoricoItem[] = [];
          if ((resGeral.jogos || []).length > 0) {
            const resultadosDetalhes = await Promise.allSettled(
              (resGeral.jogos || []).map((j) => {
                const idDoJogo = j.jogo_id || String(j.id || "");
                return idDoJogo
                  ? pacienteService.buscarHistoricoJogo(
                      id,
                      idDoJogo,
                      filtrosAtivos,
                      reqOpts,
                    )
                  : Promise.resolve(null);
              }),
            );
            for (const res of resultadosDetalhes) {
              if (res.status === "fulfilled") {
                if (res.value && Array.isArray(res.value.sessoes)) {
                  sessoesDosJogos.push(...res.value.sessoes);
                }
              } else {
                falhaParcial = true;
              }
            }
          }
          if (signal?.aborted) return;

          setSessoesLinhaDoTempo(
            mesclarSessoesSemDuplicatas(sessoesDaListagem, sessoesDosJogos),
          );
        }

        if (falhaParcial) {
          setDadosParciaisFalharam(true);
        }
      } catch (err: unknown) {
        if (
          signal?.aborted ||
          (err &&
            typeof err === "object" &&
            "isCancelledError" in err &&
            (err as { isCancelledError?: boolean }).isCancelledError)
        ) {
          return;
        }
        setIsRefreshing(false);
        setIsLoading(false);
        const errObj = err as {
          status?: number;
          statusCode?: number;
          response?: { status?: number; data?: { error?: string } };
          message?: string;
        };
        const status = errObj.status ?? errObj.statusCode ?? errObj.response?.status;
        const erroNormalizado = status ? { ...errObj, status } : err;
        const { mensagem } = mapearErroApi(
          erroNormalizado,
          "Não foi possível carregar o histórico longitudinal.",
        );

        setErroHttp({ status, mensagem });
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [],
  );

  // Efeito inicial e quando muda pacienteId
  useEffect(() => {
    if (!pacienteId) return;

    const controller = new AbortController();
    setIsLoading(true);
    setDadosParciaisFalharam(false);

    void carregarDadosPaciente(pacienteId, controller.signal);
    void carregarHistorico(
      pacienteId,
      jogoSelecionadoId,
      filtros,
      controller.signal,
    );

    return () => {
      controller.abort();
    };
  }, [pacienteId, carregarDadosPaciente, carregarHistorico, jogoSelecionadoId, filtros]);

  // Handlers reativos de interação
  const handleSelecionarJogo = (novoJogoId: string | null) => {
    setJogoSelecionadoId(novoJogoId);
    setIsRefreshing(true);
  };

  const handleAlterarFiltros = (novosFiltros: FiltrosHistorico) => {
    setFiltros(novosFiltros);
    setIsRefreshing(true);
  };

  const handleTentarNovamente = () => {
    if (!pacienteId) return;
    setDadosParciaisFalharam(false);
    setIsLoading(true);
    void carregarDadosPaciente(pacienteId);
    void carregarHistorico(pacienteId, jogoSelecionadoId, filtros);
  };

  const handleIniciarNovaSessao = () => {
    if (!paciente) return;
    abrirModalPreSessao();
    selecionarPaciente({ id: paciente.id, nome: paciente.nome });
  };

  // Encontra o nome do jogo selecionado para exibição contextual
  const jogoAtual = jogos.find((j) => (j.jogo_id ? j.jogo_id === jogoSelecionadoId : String(j.id) === String(jogoSelecionadoId)));

  // ============================================================================
  // ESTADO 1: ERRO 403 FORBIDDEN (Isolamento Institucional e Vínculo)
  // ============================================================================
  if (erroHttp?.status === 403) {
    return (
      <div
        data-testid="estado-erro-403"
        className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6"
      >
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate(`/pacientes/${pacienteId}`)}
            className="h-9 px-2 gap-1.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer min-h-11"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Voltar ao Prontuário</span>
          </Button>
        </div>

        <div
          role="alert"
          className="rounded-2xl border border-destructive/30 bg-destructive/5 p-8 text-center flex flex-col items-center justify-center gap-4 max-w-xl mx-auto shadow-sm"
        >
          <div className="h-14 w-14 rounded-full bg-destructive/10 text-destructive flex items-center justify-center">
            <ShieldAlert className="h-7 w-7" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h1 className="text-base font-bold text-foreground">
              Acesso Negado ao Histórico Clínico
            </h1>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Você não possui vínculo ativo com este paciente na clínica atual. Por conformidade com as regras de
              segurança institucional e privacidade clínica, o histórico longitudinal não pode ser exibido.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigate("/pacientes")}
            className="min-h-11 px-4 text-xs font-semibold cursor-pointer"
          >
            Retornar à Lista de Pacientes
          </Button>
        </div>
      </div>
    );
  }

  // ============================================================================
  // ESTADO 2: ERRO GENÉRICO COM RETRY
  // ============================================================================
  if (erroHttp && !isLoading && !engajamento) {
    return (
      <div
        data-testid="estado-erro-generico"
        className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6"
      >
        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => navigate(`/pacientes/${pacienteId}`)}
            className="h-9 px-2 gap-1.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer min-h-11"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Voltar ao Prontuário</span>
          </Button>
        </div>

        <div
          role="alert"
          className="rounded-2xl border border-border bg-card p-8 text-center flex flex-col items-center justify-center gap-4 max-w-md mx-auto shadow-2xs"
        >
          <div className="h-12 w-12 rounded-full bg-muted/70 text-muted-foreground flex items-center justify-center">
            <AlertCircle className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h1 className="text-sm font-bold text-foreground">Falha ao Carregar Histórico</h1>
            <p className="text-xs text-muted-foreground">{erroHttp.mensagem}</p>
          </div>
          <Button
            type="button"
            onClick={handleTentarNovamente}
            size="sm"
            className="min-h-11 px-4 text-xs font-bold gap-1.5 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Tentar Novamente</span>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="pagina-historico-paciente"
      className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8 space-y-6 overflow-x-hidden"
    >
      {dadosParciaisFalharam && (
        <div
          role="status"
          data-testid="aviso-dados-parciais-historico"
          className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-900 dark:text-amber-200 text-xs font-medium"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
            <span>Alguns dados não puderam ser carregados.</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="btn-retry-dados-parciais-historico"
            onClick={handleTentarNovamente}
            className="min-h-11 px-3.5 text-xs font-semibold gap-1.5 border-amber-400 dark:border-amber-700 bg-card text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50 cursor-pointer shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Tentar novamente</span>
          </Button>
        </div>
      )}

      {/* ========================================================================
          CABEÇALHO DA PÁGINA MESTRE (Identificação e Navegação)
          ======================================================================== */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-border/80">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => navigate(`/pacientes/${pacienteId}`)}
              data-testid="btn-voltar-perfil"
              className="px-2 gap-1 text-xs text-muted-foreground hover:text-foreground cursor-pointer min-h-11"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>Prontuário</span>
            </Button>
            <span className="text-muted-foreground text-xs" aria-hidden="true">•</span>
            <span className="text-xs font-semibold text-primary">Histórico Longitudinal</span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <h1
              data-testid="titulo-paciente-historico"
              className="text-xl sm:text-2xl font-bold tracking-tight text-foreground"
            >
              {paciente?.nome || "Histórico do Paciente"}
            </h1>

            {paciente?.dados_clinicos?.diagnostico_base && (
              <Badge
                variant="outline"
                className="bg-primary/5 text-primary border-primary/20 text-xs font-semibold py-0.5"
              >
                {paciente.dados_clinicos.diagnostico_base}
              </Badge>
            )}

            <Badge
              variant="secondary"
              className="text-xs font-medium bg-muted text-muted-foreground tabular-nums"
            >
              Prontuário #{pacienteId?.slice(0, 8)}
            </Badge>
          </div>
        </div>

        {/* Ações do Cabeçalho: Iniciar Intervenção Imediata */}
        <div className="flex items-center gap-2.5 self-start md:self-auto">
          <Button
            type="button"
            onClick={handleIniciarNovaSessao}
            data-testid="btn-nova-sessao-historico"
            className="min-h-11 px-4 text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90 gap-1.5 cursor-pointer shadow-xs"
          >
            <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            <span>Iniciar Sessão</span>
          </Button>
        </div>
      </header>

      {/* ========================================================================
          1. CARDS DE ENGAJAMENTO GERAL (Universal para todos os jogos)
          ======================================================================== */}
      <section aria-label="Métricas Consolidadas de Engajamento">
        <CardsEngajamentoGeral
          engajamento={engajamento || undefined}
          isLoading={isLoading}
        />
      </section>

      {/* ========================================================================
          2. BARRA DE SELEÇÃO E FILTROS TEMPORAIS
          ======================================================================== */}
      <section aria-label="Seleção de Jogos e Filtros Temporais" className="space-y-3">
        {/* Seletor de Jogos (Visão Geral vs Jogos Específicos) */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
              <Gamepad2 className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Contexto de Análise</span>
            </span>
            {isRefreshing && (
              <span
                role="status"
                className="text-xs text-muted-foreground animate-pulse"
              >
                Atualizando métricas…
              </span>
            )}
          </div>

          <SeletorJogoHistorico
            jogos={jogos}
            jogoSelecionadoId={jogoSelecionadoId}
            onSelecionarJogo={handleSelecionarJogo}
            isLoading={isLoading}
          />
        </div>

        {/* Barra de Filtros Temporais (7d, 30d, 3m, todos, personalizado) */}
        <FiltrosHistoricoAvancado
          filtros={filtros}
          onAlterarFiltros={handleAlterarFiltros}
          isLoading={isLoading || isRefreshing}
        />
      </section>

      {/* ========================================================================
          3. ÁREA CENTRAL: EVOLUÇÃO DAS MÉTRICAS DO JOGO SELECIONADO
          ======================================================================== */}
      <section
        aria-label="Evolução Longitudinal de Métricas"
        aria-busy={isRefreshing || undefined}
        className={isRefreshing ? "opacity-60 transition-opacity" : "transition-opacity"}
      >
        {jogoSelecionadoId && historicoDetalhado ? (
          <GraficoEvolucaoJogo
            historicoJogo={historicoDetalhado}
            isLoading={isRefreshing}
          />
        ) : (
          /* Estado da Visão Geral: Catálogo Resumido de Jogos Experimentados */
          <div
            data-testid="painel-visao-geral-jogos"
            className="rounded-2xl border border-border bg-card p-5 sm:p-6 shadow-2xs space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-border/80">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-primary/10 text-primary">
                  <Activity className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="text-xs font-bold text-foreground">
                    Jogos Terapêuticos Experimentados
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Selecione um jogo no seletor acima para visualizar as curvas de evolução individualizadas.
                  </p>
                </div>
              </div>
              <Badge variant="outline" className="text-xs font-semibold tabular-nums">
                {jogos.length} {jogos.length === 1 ? "jogo ativo" : "jogos ativos"}
              </Badge>
            </div>

            {jogos.length === 0 && !isLoading ? (
              <div className="py-8 text-center text-xs text-muted-foreground space-y-2">
                <p>O paciente ainda não possui sessões registradas em nenhum game terapêutico.</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleIniciarNovaSessao}
                  className="min-h-11 text-xs cursor-pointer"
                >
                  Criar Primeira Sessão de Jogo
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {jogos.map((j) => {
                  const idJogo = j.jogo_id || String(j.id);
                  const dataUltima = j.ultima_sessao || j.data_ultima_sessao;
                  let dataFormatada = "Recente";
                  if (dataUltima) {
                    try {
                      const d = new Date(dataUltima);
                      if (!isNaN(d.getTime())) {
                        dataFormatada = d.toLocaleDateString("pt-BR");
                      }
                    } catch {
                      dataFormatada = "Recente";
                    }
                  }

                  return (
                    <button
                      type="button"
                      key={idJogo}
                      onClick={() => handleSelecionarJogo(idJogo)}
                      data-testid={`card-catalogo-jogo-${idJogo}`}
                      className="w-full text-left p-4 rounded-xl border border-border/70 bg-card hover:bg-muted/30 hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors cursor-pointer flex flex-col justify-between gap-3 shadow-2xs group"
                    >
                      <div className="space-y-1 w-full">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-foreground group-hover:text-primary transition-colors truncate">
                            {j.nome}
                          </span>
                          {j.versao && (
                            <span className="text-xs text-muted-foreground font-mono shrink-0 tabular-nums">
                              v{j.versao}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          Última intervenção: {dataFormatada}
                        </p>
                      </div>

                      <div className="flex items-center justify-between w-full pt-2 border-t border-border/50 text-xs">
                        <span className="font-semibold text-primary tabular-nums">
                          {j.total_sessoes} {j.total_sessoes === 1 ? "sessão" : "sessões"}
                        </span>
                        <span className="text-xs text-muted-foreground group-hover:underline">
                          Ver Séries →
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* ========================================================================
          4. LINHA DO TEMPO CRONOLÓGICA DE SESSÕES E AUTORIA MULTIDISCIPLINAR
          ======================================================================== */}
      <section aria-label="Linha do Tempo Cronológica" className="space-y-4">
        {especialistasEquipe.length > 0 && (
          <div
            data-testid="painel-autoria-multidisciplinar-historico"
            className="rounded-2xl border border-border bg-card p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5 text-xs">
              <div className="p-2 rounded-xl bg-primary/10 text-primary border border-primary/20">
                <Users className="h-4 w-4" aria-hidden="true" />
              </div>
              <div>
                <p className="font-bold text-foreground">
                  Equipe Multidisciplinar (Especialistas Vinculados)
                </p>
                <p className="text-xs text-muted-foreground">
                  Intervenções conduzidas de forma colaborativa pelos especialistas vinculados ao prontuário.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {especialistasEquipe.map((esp) => (
                <Badge
                  key={esp.id}
                  data-testid={`badge-autoria-historico-${esp.id}`}
                  variant="outline"
                  className="bg-primary/10 text-primary border-primary/20 text-xs font-semibold px-2.5 py-1 rounded-full flex items-center gap-1.5"
                >
                  <Stethoscope className="h-3 w-3 text-primary" aria-hidden="true" />
                  <span>{esp.nome}</span>
                  {esp.especialidade && (
                    <span className="text-primary/80 font-normal">
                      • {esp.especialidade}
                    </span>
                  )}
                </Badge>
              ))}
            </div>
          </div>
        )}

        <LinhaDoTempoSessoes
          sessoes={sessoesLinhaDoTempo}
          isLoading={isLoading || isRefreshing}
          nomeJogoFiltro={jogoAtual?.nome}
          onNavegarResultado={(sessaoId) =>
            navigate(`/sessao/${sessaoId}/resultado`)
          }
          onNavegarCockpit={(sessaoId) =>
            navigate(`/sessao/${sessaoId}/monitoramento`)
          }
        />
      </section>
    </div>
  );
}

export default HistoricoPacientePage;
