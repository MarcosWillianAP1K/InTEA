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

  const abrirModalPreSessao = useSessionStore((state) => state.abrirModalPreSessao);
  const { patients, setSelectedPatientId, fetchPatients } = usePacienteStore();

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
      console.error("Erro ao carregar dados do dashboard:", err);
      const mensagem =
        err instanceof Error && err.message
          ? err.message
          : "Não foi possível carregar os indicadores do painel clínico.";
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

  const handleTogglePausa = async (
    sessaoId: string,
    statusAtual: StatusSessaoResumo,
    sessionToken?: string
  ) => {
    const isPausada = statusAtual === "pausada";
    const novoStatus: StatusSessaoResumo = isPausada ? "em_andamento" : "pausada";
    const storeState = useSessionStore.getState();
    const isMesmaSessaoAtiva = storeState.sessaoId === sessaoId;
    const pinSessao =
      sessionToken ||
      (isMesmaSessaoAtiva ? storeState.pareamento?.sessionToken : undefined);

    // 1. Se houver socket conectado e PIN disponível, exige ack do servidor
    const manager = SessionSocketManager.getInstance();
    if (pinSessao && manager.getSocket()?.connected) {
      const ack = await manager.enviarComando({
        tipo: isPausada ? "retomar" : "pausar",
        sessionToken: pinSessao,
      });

      if (!ack.sucesso) {
        toast.error(traduzirErroComando(ack));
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
    } catch {
      setSessoesRecentes((prev) =>
        prev.map((s) => (s.id === sessaoId ? { ...s, status: statusAtual } : s))
      );
      toast.error("Não foi possível atualizar o status da sessão no servidor.");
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
  };

  const handleConcluirSessao = async (sessaoId: string) => {
    if (concluindoSessaoId === sessaoId) return;
    setConcluindoSessaoId(sessaoId);
    try {
      const resposta = await sessaoService.finalizar(sessaoId);
      if (!resposta.sucesso) {
        toast.error(resposta.error || "Não foi possível concluir a sessão.");
        return;
      }
      setSessoesRecentes((prev) =>
        prev.map((item) =>
          item.id === sessaoId ? { ...item, status: "finalizada" } : item,
        ),
      );
      toast.success("Sessão concluída com sucesso.");
      navigate(`/sessao/${sessaoId}/resultado`);
    } catch {
      toast.error("Erro ao concluir sessão. Tente novamente.");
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
            <AlertCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-foreground">
                Falha ao carregar o painel clínico
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">{erro}</p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => void carregarDados()}
            className="min-h-11 px-4 rounded-xl text-xs font-semibold gap-2 cursor-pointer shrink-0"
          >
            <RotateCw className="h-3.5 w-3.5" />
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
              <button
                type="button"
                onClick={() => handleVerPerfil(pacienteDestaque.id)}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-white px-4 py-2.5 text-xs font-semibold text-foreground shadow-xs transition-colors hover:bg-slate-50 dark:bg-muted dark:hover:bg-muted/80 cursor-pointer"
              >
                Ver Perfil
                <ArrowRight className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={handleNovaSessao}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary-hover cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Iniciar Sessão
              </button>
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
              <Calendar className="h-4 w-4" />
            </div>
          </div>
          <div className="text-3xl font-extrabold text-primary">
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
              <Users className="h-4 w-4" />
            </div>
          </div>
          <div className="text-3xl font-extrabold text-foreground">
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
              <Gamepad2 className="h-4 w-4" />
            </div>
          </div>
          <div className="text-3xl font-extrabold text-foreground">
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
              <Activity className="h-4 w-4" />
            </div>
          </div>
          <div className="text-3xl font-extrabold text-foreground">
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

      {/* 3. SEÇÃO SESSÕES RECENTES (Figma Frame: 'Sessões' & 'sessão - InTEA') */}
      <section className="shrink-0 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h3 className="text-lg font-bold tracking-tight text-foreground">
              Sessões Clínicas Recentes
            </h3>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:bg-muted dark:text-muted-foreground">
              {sessoesRecentes.length}
            </span>
          </div>

          <button
            type="button"
            onClick={handleNovaSessao}
            className="text-xs font-semibold text-primary hover:underline flex items-center gap-1 cursor-pointer"
          >
            Nova Intervenção
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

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
              onTogglePausa={() =>
                void handleTogglePausa(sessao.id, sessao.status, sessao.sessionToken)
              }
              onCockpitClick={() => navigate(`/sessao/${sessao.id}/monitoramento`)}
              onConcluirClick={() => void handleConcluirSessao(sessao.id)}
              onVerRelatorioClick={() => navigate(`/sessao/${sessao.id}/resultado`)}
            />
          ))}
        </div>
      </section>

      {/* 4. SEÇÃO MEUS PACIENTES (Tabela resumida fiel ao Figma 'Tabela de pacientes') */}
      <section className="shrink-0 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h3 className="text-lg font-bold tracking-tight text-foreground">
              Meus Pacientes
            </h3>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:bg-muted dark:text-muted-foreground">
              {listaPacientes.length}
            </span>
          </div>

          <Link
            to="/pacientes"
            className="text-xs font-semibold text-primary hover:underline flex items-center gap-1"
          >
            Ver todos os pacientes
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/75 border-b border-border text-muted-foreground font-semibold dark:bg-muted/50">
                <tr>
                  <th className="px-6 py-3.5">Nome do Paciente</th>
                  <th className="px-6 py-3.5">Diagnóstico / Plano</th>
                  <th className="px-6 py-3.5">Última Sessão</th>
                  <th className="px-6 py-3.5">Status Clínico</th>
                  <th className="px-6 py-3.5 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {listaPacientes.slice(0, 5).map((p) => (
                  <tr key={p.id} className="transition-colors hover:bg-slate-50/50 dark:hover:bg-muted/30">
                    <td className="px-6 py-4 font-semibold text-foreground flex items-center gap-3">
                      <AvatarClinico
                        nome={p.name}
                        src={p.photoUrl || null}
                        size="sm"
                      />
                      <span>{p.name}</span>
                    </td>
                    <td className="px-6 py-4 text-muted-foreground">
                      <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                        {p.category}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-muted-foreground">
                      {p.lastSessionDate || "Sem registros recentes"}
                    </td>
                    <td className="px-6 py-4">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-2xs font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        {p.clinicalStatus}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleVerPerfil(p.id)}
                        className="rounded-lg border border-border bg-white px-3 py-1 text-2xs font-semibold text-foreground hover:bg-slate-50 dark:bg-muted dark:hover:bg-muted/80 shadow-2xs cursor-pointer"
                      >
                        Ver Perfil
                      </button>
                    </td>
                  </tr>
                ))}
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

