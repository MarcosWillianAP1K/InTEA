import { useEffect, useState, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Users,
  Gamepad2,
  Calendar,
  Activity,
  Plus,
  ArrowRight,
  ChevronRight,
  AlertCircle,
  RotateCw,
} from "lucide-react";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { Button } from "@/shared/components/ui/button";
import { dashboardService } from "@/features/painel/services/dashboard.service";
import { USE_MOCK_DATA } from "@/core/api/http-client";
import type {
  DashboardMetricas,
  SessaoRecenteResumo,
  StatusSessaoResumo,
  AlertaClinico,
} from "@/features/painel/types/dashboard.types";
import type { Patient } from "@/features/paciente/types/paciente.types";
import {
  useSessionStore,
  CardSessaoTimer,
  CardSessaoAtiva,
  ModalAnotacaoSessaoAtiva,
  sessaoService,
} from "@/features/sessao";
import { AvatarClinico } from "@/shared/components/AvatarClinico";
import { usePacienteStore } from "@/features/paciente/store/paciente.store";
import { SessionSocketManager, traduzirErroComando } from "@/core/web.socket";
import { mapearErroApi, notificarErro } from "@/shared/utils/feedback";
import { toast } from "sonner";

/**
 * Therapist home dashboard displaying active session timers, clinical KPIs, recent sessions, and alerts.
 *
 * @returns Rendered main dashboard page.
 */
export function PainelPage() {
  const navigate = useNavigate();
  const [metricas, setMetricas] = useState<DashboardMetricas | null>(null);
  const [sessoesRecentes, setSessoesRecentes] = useState<SessaoRecenteResumo[]>([]);
  const [alertas, setAlertas] = useState<AlertaClinico[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [modalAnotacaoAtivaAberto, setModalAnotacaoAtivaAberto] = useState(false);
  const [concluindoSessaoId, setConcluindoSessaoId] = useState<string | null>(null);
  const [alternandoPausaId, setAlternandoPausaId] = useState<string | null>(null);

  const abrirModalPreSessao = useSessionStore((state) => state.abrirModalPreSessao);
  const selecionarPaciente = useSessionStore((state) => state.selecionarPaciente);
  const {
    patients,
    loading: loadingPacientes,
    error: erroPacientes,
    setSelectedPatientId,
    fetchPatients,
  } = usePacienteStore();

  const sessaoEmAndamento = sessoesRecentes.find(
    (s) => s.status === "em_andamento" || s.status === "pausada"
  );
  const modoLivreSessaoAtiva = Boolean(
    sessaoEmAndamento &&
      (sessaoEmAndamento.modoSessao === "modo_livre" || !sessaoEmAndamento.pacienteId),
  );

  const listaPacientes: Patient[] = Object.values(patients);
  const sessaoMaisRecente = sessoesRecentes[0];
  const pacienteDestaque =
    (sessaoMaisRecente && sessaoMaisRecente.pacienteId
      ? listaPacientes.find(
          (p) => p.id === sessaoMaisRecente.pacienteId || p.name === sessaoMaisRecente.pacienteNome,
        )
      : undefined) ||
    listaPacientes.find((p) => p.name.includes("Pedro")) ||
    listaPacientes[0];

  const carregarDados = useCallback(async (signal?: AbortSignal) => {
    try {
      setLoading(true);
      setErro(null);
      const reqOpts = signal ? { signal } : undefined;
      const [m, s, a] = await Promise.all([
        dashboardService.obterMetricas(reqOpts),
        dashboardService.listarSessoesRecentes(4, reqOpts),
        dashboardService.listarAlertas(false, reqOpts),
      ]);
      if (signal?.aborted) return;
      setMetricas(m);
      setSessoesRecentes(s);
      setAlertas(a);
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
      const mensagem = mapearErroApi(
        err,
        "Não foi possível carregar os indicadores do painel clínico."
      ).mensagem;
      setErro(mensagem);
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchPatients({ signal: controller.signal });
    void carregarDados(controller.signal);
    return () => {
      controller.abort();
    };
  }, [fetchPatients, carregarDados]);

  function handleVerPerfil(pacienteId?: string | null) {
    if (pacienteId) {
      setSelectedPatientId(pacienteId);
      navigate(`/pacientes/${pacienteId}`);
    }
  }

  function handleNovaSessao() {
    abrirModalPreSessao();
  }

  function handleIniciarSessaoPaciente(paciente: Patient) {
    abrirModalPreSessao();
    selecionarPaciente({ id: paciente.id, nome: paciente.name });
  }

  const handleTogglePausa = async (
    sessaoId: string,
    statusAtual: StatusSessaoResumo,
    sessionToken?: string
  ) => {
    if (alternandoPausaId === sessaoId) return;
    setAlternandoPausaId(sessaoId);

    const isPausada = statusAtual === "pausada";
    const novoStatus: StatusSessaoResumo = isPausada ? "em_andamento" : "pausada";
    const storeState = useSessionStore.getState();
    const isMesmaSessaoAtiva = storeState.sessaoId === sessaoId;
    const pinSessao =
      sessionToken ||
      (isMesmaSessaoAtiva ? storeState.pareamento?.sessionToken : undefined);

    try {
      // 1. Se houver socket conectado e PIN disponível, exige ack do servidor
      const manager = SessionSocketManager.getInstance();
      if (pinSessao && manager.getSocket()?.connected) {
        const ack = await manager.enviarComando({
          tipo: isPausada ? "retomar" : "pausar",
          sessionToken: pinSessao,
        });

        if (!ack.sucesso) {
          notificarErro(
            { status: 400, message: traduzirErroComando(ack) },
            {
              fallback: "Não foi possível enviar o comando para o tablet.",
              onRetry: () => void handleTogglePausa(sessaoId, statusAtual, sessionToken),
            }
          );
          return;
        }
      }

      // 2. Atualização otimista na lista de sessões recentes
      setSessoesRecentes((prev) =>
        prev.map((s) => (s.id === sessaoId ? { ...s, status: novoStatus } : s))
      );

      // 3. Persistência no Banco de Dados (sempre com UUID)
      try {
        await sessaoService.atualizarStatus(sessaoId, novoStatus);
      } catch (err: unknown) {
        setSessoesRecentes((prev) =>
          prev.map((s) => (s.id === sessaoId ? { ...s, status: statusAtual } : s))
        );
        notificarErro(err, {
          fallback: "Não foi possível atualizar o status da sessão no servidor.",
          onRetry: () => void handleTogglePausa(sessaoId, statusAtual, sessionToken),
        });
        return;
      }

      // 4. Sincroniza store Zustand apenas se for a sessão ativa correspondente
      if (isMesmaSessaoAtiva) {
        if (isPausada) {
          storeState.retomarSessao();
        } else {
          storeState.pausarSessao();
        }
      }

      if (isPausada) {
        toast.success("Intervenção retomada.");
      } else {
        toast.info("Intervenção pausada.");
      }
    } catch (err: unknown) {
      notificarErro(err, {
        fallback: "Não foi possível alterar a pausa da sessão.",
        onRetry: () => void handleTogglePausa(sessaoId, statusAtual, sessionToken),
      });
    } finally {
      setAlternandoPausaId(null);
    }
  };

  const handleConcluirSessao = async (sessaoId: string) => {
    if (concluindoSessaoId === sessaoId) return;
    setConcluindoSessaoId(sessaoId);
    try {
      const resposta = await sessaoService.finalizar(sessaoId);
      if (!resposta.sucesso) {
        notificarErro(
          { status: 400, message: resposta.error },
          { fallback: "Não foi possível concluir a sessão." }
        );
        return;
      }
      setSessoesRecentes((prev) =>
        prev.map((item) =>
          item.id === sessaoId ? { ...item, status: "finalizada" } : item,
        ),
      );
      toast.success("Sessão concluída.");
      navigate(`/sessao/${sessaoId}/resultado`);
    } catch (err: unknown) {
      notificarErro(err, {
        fallback: "Erro ao concluir sessão. Tente novamente.",
        onRetry: () => void handleConcluirSessao(sessaoId),
      });
    } finally {
      setConcluindoSessaoId(null);
    }
  };

  return (
    <div className="flex flex-1 flex-col gap-8 w-full max-w-7xl mx-auto pb-12">
      {erro && !loading && (
        <div
          data-testid="painel-error-state"
          role="alert"
          className="rounded-2xl border border-destructive/30 bg-destructive/5 p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-bold text-foreground">
                Falha ao carregar o painel clínico
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">{erro}</p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => void carregarDados()}
            className="min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer shrink-0"
          >
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            Tentar novamente
          </Button>
        </div>
      )}

      {/* SESSÃO ATIVA EM TEMPO REAL COM ACESSO DIRETO AO COCKPIT E ANOTAÇÕES (RF12, RF16) */}
      {sessaoEmAndamento && (
        <section aria-label="Sessão Clínica em Andamento" className="shrink-0">
          <CardSessaoAtiva
            sessaoId={sessaoEmAndamento.id}
            pacienteNome={sessaoEmAndamento.pacienteNome}
            pacienteId={sessaoEmAndamento.pacienteId}
            jogoTitulo={sessaoEmAndamento.jogoNome}
            dataHoraInicio={sessaoEmAndamento.dataHora}
            status={sessaoEmAndamento.status}
            duracaoSegundos={sessaoEmAndamento.duracaoSegundos}
            isModoLivre={modoLivreSessaoAtiva}
            onAcessarCockpit={() =>
              navigate(`/sessao/${encodeURIComponent(sessaoEmAndamento.id)}/monitoramento`)
            }
            onAbrirAnotacoes={
              modoLivreSessaoAtiva ? undefined : () => setModalAnotacaoAtivaAberto(true)
            }
          />
        </section>
      )}

      {/* 1. SESSÃO PACIENTE SUMÁRIO (Figma Frame: 'Sessao paciente sumario') */}
      {pacienteDestaque && (
        <section
          data-testid="sessao-paciente-sumario"
          className="relative shrink-0 rounded-2xl border border-blue-100 bg-linear-to-r from-blue-50/80 via-indigo-50/50 to-white p-6 shadow-xs dark:border-blue-900/40 dark:from-blue-950/20 dark:to-background"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="relative shrink-0">
                <AvatarClinico
                  nome={pacienteDestaque.name}
                  src={pacienteDestaque.photoUrl || null}
                  size="lg"
                  shape="rounded"
                  className="bg-primary text-primary-foreground border-transparent shadow-md"
                />
                <span className="absolute -bottom-1 -right-1 h-4 w-4 rounded-full border-2 border-white bg-emerald-500 dark:border-background" />
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-xl font-bold tracking-tight text-foreground">
                    {pacienteDestaque.name}
                  </h2>
                  <span className="inline-flex items-center rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary dark:bg-primary/20 dark:text-primary-foreground">
                    {pacienteDestaque.category}
                  </span>
                  <span className="text-xs text-muted-foreground">• {pacienteDestaque.age} anos</span>
                </div>
                <p className="text-xs text-muted-foreground flex items-center gap-2 flex-wrap">
                  <span>Status: <strong className="text-foreground font-medium">{pacienteDestaque.clinicalStatus}</strong></span>
                  <span>•</span>
                  <span>Última sessão: <strong className="text-foreground font-medium">{pacienteDestaque.lastSessionDate || "Hoje"}</strong></span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => handleVerPerfil(pacienteDestaque.id)}
                className="min-h-11 inline-flex items-center justify-center gap-2 rounded-xl border-border bg-card px-4 text-xs font-semibold text-foreground shadow-xs hover:bg-muted cursor-pointer"
              >
                Ver Perfil
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>

              <Button
                type="button"
                onClick={() => handleIniciarSessaoPaciente(pacienteDestaque)}
                className="min-h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-xs hover:bg-primary-hover cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Iniciar Sessão
              </Button>
            </div>
          </div>
        </section>
      )}

      {/* 2. CARDS DE MÉTRICAS CONSOLIDADAS DO PAINEL */}
      <section className="shrink-0 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl border border-border bg-card flex flex-col gap-2 shadow-xs transition-shadow hover:shadow-sm">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-semibold uppercase tracking-wider">Sessões Realizadas</span>
            <div className="h-8 w-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center dark:bg-primary/20">
              <Calendar className="h-4 w-4" aria-hidden="true" />
            </div>
          </div>
          <div className="text-3xl font-extrabold tabular-nums text-primary">
            {loading ? (
              <Skeleton className="h-9 w-16 rounded-md" />
            ) : (
              metricas?.sessoesNoMes ?? (USE_MOCK_DATA ? 24 : 0)
            )}
          </div>
          <span className="text-xs text-muted-foreground">
            {metricas?.variacaoSessoesPercentual ? `${metricas.variacaoSessoesPercentual > 0 ? "+" : ""}${metricas.variacaoSessoesPercentual}% em relação ao mês anterior` : (USE_MOCK_DATA ? "+12% em relação à semana anterior" : "Métricas da API em tempo real")}
          </span>
        </div>

        <div className="p-5 rounded-2xl border border-border bg-card flex flex-col gap-2 shadow-xs transition-shadow hover:shadow-sm">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-semibold uppercase tracking-wider">Pacientes Ativos</span>
            <div className="h-8 w-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center dark:bg-emerald-950/40 dark:text-emerald-400">
              <Users className="h-4 w-4" aria-hidden="true" />
            </div>
          </div>
          <div className="text-3xl font-extrabold tabular-nums text-foreground">
            {loading ? (
              <Skeleton className="h-9 w-16 rounded-md" />
            ) : (
              metricas?.pacientesAtivos ?? listaPacientes.length
            )}
          </div>
          <span className="text-xs text-muted-foreground">
            Todos com planos terapêuticos ativos
          </span>
        </div>

        <div className="p-5 rounded-2xl border border-border bg-card flex flex-col gap-2 shadow-xs transition-shadow hover:shadow-sm">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-semibold uppercase tracking-wider">Jogos Integrados</span>
            <div className="h-8 w-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center dark:bg-purple-950/40 dark:text-purple-400">
              <Gamepad2 className="h-4 w-4" aria-hidden="true" />
            </div>
          </div>
          <div className="text-3xl font-extrabold tabular-nums text-foreground">
            {loading ? (
              <Skeleton className="h-9 w-16 rounded-md" />
            ) : (
              metricas?.jogosMaisUtilizados?.length ?? (USE_MOCK_DATA ? 3 : 0)
            )}
          </div>
          <span className="text-xs text-muted-foreground">
            Catálogo DDA e telemetria WebSocket
          </span>
        </div>

        <div className="p-5 rounded-2xl border border-border bg-card flex flex-col gap-2 shadow-xs transition-shadow hover:shadow-sm">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-semibold uppercase tracking-wider">Alertas Clínicos</span>
            <div className="h-8 w-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center dark:bg-amber-950/40 dark:text-amber-400">
              <Activity className="h-4 w-4" aria-hidden="true" />
            </div>
          </div>
          <div className="text-3xl font-extrabold tabular-nums text-foreground">
            {loading ? (
              <Skeleton className="h-9 w-16 rounded-md" />
            ) : (
              alertas.length
            )}
          </div>
          <span className="text-xs text-muted-foreground">
            {alertas.length > 0 ? "Avisos DDA aguardando revisão" : "Nenhum sinal crítico recente"}
          </span>
        </div>
      </section>

      {/* 3. SEÇÃO SESSÕES RECENTES */}
      <section className="shrink-0 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold tracking-tight text-foreground">
              Sessões Clínicas Recentes
            </h2>
            <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold tabular-nums text-muted-foreground">
              {sessoesRecentes.length}
            </span>
          </div>

          <Button
            type="button"
            variant="ghost"
            onClick={handleNovaSessao}
            className="min-h-11 px-3 text-xs font-semibold text-primary hover:text-primary flex items-center gap-1 cursor-pointer"
          >
            Nova Intervenção
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>

        {loading ? (
          <div
            data-testid="sessoes-recentes-skeleton"
            aria-busy="true"
            className="flex flex-col gap-3"
          >
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 px-5 py-4 rounded-xl bg-card border border-border shadow-xs"
              >
                <div className="flex items-center gap-3">
                  <Skeleton className="h-11 w-11 rounded-lg shrink-0" />
                  <div className="space-y-2">
                    <Skeleton className="h-3.5 w-36 rounded" />
                    <Skeleton className="h-4 w-52 rounded" />
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Skeleton className="h-10 w-28 rounded-lg" />
                  <Skeleton className="h-8 w-24 rounded-full" />
                </div>
              </div>
            ))}
          </div>
        ) : erro && sessoesRecentes.length === 0 ? (
          <div
            data-testid="sessoes-recentes-error"
            role="alert"
            className="rounded-2xl border border-destructive/30 bg-destructive/5 p-6 flex flex-col sm:flex-row items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3 text-xs text-foreground">
              <AlertCircle className="h-5 w-5 text-destructive shrink-0" aria-hidden="true" />
              <span>{erro}</span>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => void carregarDados()}
              className="min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer shrink-0"
            >
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
              Tentar novamente
            </Button>
          </div>
        ) : sessoesRecentes.length === 0 ? (
          <div
            data-testid="sessoes-recentes-empty"
            className="rounded-2xl border border-dashed border-border bg-card/50 py-10 px-4 text-center flex flex-col items-center gap-3"
          >
            <div className="h-10 w-10 rounded-full bg-muted text-muted-foreground flex items-center justify-center">
              <Calendar className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="text-sm font-semibold text-foreground">Nenhuma sessão recente</p>
            <p className="text-xs text-muted-foreground max-w-sm">
              Inicie uma nova intervenção terapêutica para acompanhar a telemetria e o progresso clínico aqui.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {sessoesRecentes.map((sessao) => (
              <CardSessaoTimer
                key={sessao.id}
                sessaoId={sessao.id}
                pacienteNome={sessao.pacienteNome}
                jogoTitulo={sessao.jogoNome}
                duracaoSegundos={sessao.duracaoSegundos}
                dataHoraInicio={sessao.dataHora}
                status={sessao.status}
                concluindo={concluindoSessaoId === sessao.id}
                alternandoPausa={alternandoPausaId === sessao.id}
                onTogglePausa={() =>
                  void handleTogglePausa(sessao.id, sessao.status, sessao.sessionToken)
                }
                onCockpitClick={() => navigate(`/sessao/${sessao.id}/monitoramento`)}
                onConcluirClick={() => void handleConcluirSessao(sessao.id)}
                onVerRelatorioClick={() => navigate(`/sessao/${sessao.id}/resultado`)}
              />
            ))}
          </div>
        )}
      </section>

      {/* 4. SEÇÃO MEUS PACIENTES */}
      <section className="shrink-0 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold tracking-tight text-foreground">
              Meus Pacientes
            </h2>
            <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold tabular-nums text-muted-foreground">
              {listaPacientes.length}
            </span>
          </div>

          <Link
            to="/pacientes"
            className="min-h-11 inline-flex items-center gap-1 px-2 text-xs font-semibold text-primary hover:underline"
          >
            Ver todos os pacientes
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-muted/50 border-b border-border text-muted-foreground font-semibold">
                <tr>
                  <th className="px-6 py-3.5">Nome do Paciente</th>
                  <th className="px-6 py-3.5">Diagnóstico / Plano</th>
                  <th className="px-6 py-3.5">Última Sessão</th>
                  <th className="px-6 py-3.5">Status Clínico</th>
                  <th className="px-6 py-3.5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loading || loadingPacientes ? (
                  Array.from({ length: 3 }).map((_, idx) => (
                    <tr key={`skeleton-paciente-${idx}`} data-testid="meus-pacientes-skeleton">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <Skeleton className="h-8 w-8 rounded-full" />
                          <Skeleton className="h-4 w-36 rounded" />
                        </div>
                      </td>
                      <td className="px-6 py-4"><Skeleton className="h-5 w-24 rounded-md" /></td>
                      <td className="px-6 py-4"><Skeleton className="h-4 w-28 rounded" /></td>
                      <td className="px-6 py-4"><Skeleton className="h-5 w-20 rounded-full" /></td>
                      <td className="px-6 py-4 text-right"><Skeleton className="h-9 w-24 rounded-lg ml-auto" /></td>
                    </tr>
                  ))
                ) : erroPacientes && listaPacientes.length === 0 ? (
                  <tr data-testid="meus-pacientes-error">
                    <td colSpan={5} className="px-6 py-8 text-center">
                      <div className="flex flex-col items-center justify-center gap-3">
                        <AlertCircle className="h-5 w-5 text-destructive" aria-hidden="true" />
                        <p className="text-xs font-semibold text-foreground">{erroPacientes}</p>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => void fetchPatients()}
                          className="min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer"
                        >
                          <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                          Tentar novamente
                        </Button>
                      </div>
                    </td>
                  </tr>
                ) : listaPacientes.length === 0 ? (
                  <tr data-testid="meus-pacientes-empty">
                    <td colSpan={5} className="px-6 py-10 text-center">
                      <div className="flex flex-col items-center gap-2 text-muted-foreground">
                        <Users className="h-5 w-5 opacity-60" aria-hidden="true" />
                        <p className="text-sm font-semibold text-foreground">Nenhum paciente ainda</p>
                        <p className="text-xs text-muted-foreground">
                          Os pacientes vinculados à sua agenda aparecerão aqui.
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  listaPacientes.slice(0, 5).map((p) => (
                    <tr key={p.id} className="transition-colors hover:bg-muted/30">
                      <td className="px-6 py-4 font-semibold text-foreground flex items-center gap-3">
                        <AvatarClinico
                          nome={p.name}
                          src={p.photoUrl || null}
                          size="sm"
                        />
                        <span>{p.name}</span>
                      </td>
                      <td className="px-6 py-4 text-muted-foreground">
                        <span className="inline-flex items-center rounded-md bg-muted px-2 py-0.5 font-medium text-foreground">
                          {p.category}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-muted-foreground tabular-nums">
                        {p.lastSessionDate || "Sem registros recentes"}
                      </td>
                      <td className="px-6 py-4">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-2xs font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                          {p.clinicalStatus}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => handleVerPerfil(p.id)}
                          className="min-h-11 rounded-lg border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted shadow-2xs cursor-pointer"
                        >
                          Ver Perfil
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Modal de Anotação Clínica da Sessão Ativa */}
      {sessaoEmAndamento && !modoLivreSessaoAtiva && (
        <ModalAnotacaoSessaoAtiva
          aberto={modalAnotacaoAtivaAberto}
          onFechar={() => setModalAnotacaoAtivaAberto(false)}
          sessaoId={sessaoEmAndamento.id}
          pacienteId={sessaoEmAndamento.pacienteId}
          pacienteNome={sessaoEmAndamento.pacienteNome}
          isModoLivre={false}
        />
      )}
    </div>
  );
}

export default PainelPage;

