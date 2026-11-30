import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  useSessionStore,
  NIVEL_DDA_INICIAL,
} from "@/features/sessao/store/sessionStore";
import { useAuthStore } from "@/features/autenticacao/store/authStore";
import { useSessionPersistence } from "@/features/sessao/hooks/useSessionPersistence";
import { useLiveTelemetry } from "@/features/sessao/hooks/useLiveTelemetry";
import { useClinicalTimer } from "@/features/sessao/hooks/useClinicalTimer";
import {
  SessionSocketManager,
  useSessionSocket,
  traduzirErroSessao,
  traduzirErroComando,
  type DispositivoConectadoPayload,
  type DispositivoReconectadoPayload,
  type AlertaConexaoPayload,
  type ErroSessaoPayload,
} from "@/core/web.socket";
import { ControlesClinicos } from "@/features/sessao/components/ControlesClinicos";
import { ModalFinalizarSessao } from "../components/ModalFinalizarSessao";
import { ModalAnotacaoSessaoAtiva } from "../components/ModalAnotacaoSessaoAtiva";
import { TelemetriaCards } from "@/features/sessao/components/telemetria/TelemetriaCards";
import { TelemetriaChart } from "@/features/sessao/components/telemetria/TelemetriaChart";
import { TabletDiagnosticCard } from "@/features/sessao/components/telemetria/TabletDiagnosticCard";
import { sessaoService } from "@/features/sessao/services/sessao.service";
import { pacienteService } from "@/features/paciente/services/paciente.service";
import { jogosService } from "@/features/jogos/services/jogos.service";
import type { Jogo, MetricaManifesto } from "@/features/jogos/types/jogos.types";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { toast } from "sonner";
import {
  Gamepad2,
  Clock,
  ArrowLeft,
  Eye,
  Users,
} from "lucide-react";

// ============================================================================
// PAGE: CockpitSessaoPage (Clinical Session Monitoring)
// Route: /sessao/:id/monitoramento
// ============================================================================

function extrairMetricasManifesto(jogo: Jogo | null): MetricaManifesto[] | undefined {
  const metricas =
    jogo?.manifesto_json?.metricas_suportadas ??
    jogo?.manifesto?.metricas_suportadas;
  return Array.isArray(metricas) && metricas.length > 0 ? metricas : undefined;
}

/**
 * Live clinical session monitoring cockpit supporting real-time telemetry charts,
 * DDA difficulty adjustments, session notes, pause/finish controls, and observer mode.
 */
export function CockpitSessaoPage() {
  const { id: paramSessaoId } = useParams<{ id: string }>();
  const navigate = useNavigate();

  // 1. Hidratação e persistência tolerante a F5
  useSessionPersistence();

  // 2. Stores e estado da sessão
  const user = useAuthStore((state) => state.user);
  const storeSessaoId = useSessionStore((state) => state.sessaoId);
  const status = useSessionStore((state) => state.status);
  const config = useSessionStore((state) => state.config);
  const pareamento = useSessionStore((state) => state.pareamento);
  const dataHoraInicio = useSessionStore((state) => state.dataHoraInicio);
  const isPausado = useSessionStore((state) => state.isPausado ?? false);
  const nivelDdaAtual = useSessionStore((state) => state.nivelDdaAtual ?? NIVEL_DDA_INICIAL);

  const pausarSessao = useSessionStore((state) => state.pausarSessao);
  const retomarSessao = useSessionStore((state) => state.retomarSessao);
  const ajustarDda = useSessionStore((state) => state.ajustarDda);
  const finalizarSessao = useSessionStore((state) => state.finalizarSessao);
  const cancelarSessao = useSessionStore((state) => state.cancelarSessao);
  const restaurarSessao = useSessionStore((state) => state.restaurarSessao);
  const confirmarConexaoDispositivo = useSessionStore(
    (state) => state.confirmarConexaoDispositivo
  );
  const notificarDesconexaoDispositivo = useSessionStore(
    (state) => state.notificarDesconexaoDispositivo
  );

  // Estado de condução e conectividade
  const [terapeutaCondutorId, setTerapeutaCondutorId] = useState<string | null>(null);
  const [terapeutaCondutorNome, setTerapeutaCondutorNome] = useState<string | null>(null);
  const [reconectandoDispositivo, setReconectandoDispositivo] = useState(false);
  const [metricasManifesto, setMetricasManifesto] = useState<
    MetricaManifesto[] | undefined
  >(undefined);
  const finalizandoLocalmenteRef = useRef(false);
  const jogoManifestoCarregadoRef = useRef<string | null>(null);
  const jogoId = config?.jogoId || null;

  // Separação estrita: PIN para WebSocket, UUID para REST e rotas
  const pinSessao = pareamento?.sessionToken || null;
  const sessaoUuid =
    storeSessaoId ||
    (paramSessaoId && paramSessaoId !== pinSessao ? paramSessaoId : null);

  const isModoLivre = !config?.pacienteId || config.pacienteId === "modo-livre";

  // Callbacks estáveis de eventos WebSocket da sessão
  const handleSocketDispositivoConectado = useCallback(
    (dispositivo: DispositivoConectadoPayload) => {
      setReconectandoDispositivo(false);
      confirmarConexaoDispositivo(dispositivo);
    },
    [confirmarConexaoDispositivo]
  );

  const handleSocketDispositivoDesconectado = useCallback(() => {
    notificarDesconexaoDispositivo();
  }, [notificarDesconexaoDispositivo]);

  const handleSocketDispositivoReconectado = useCallback(
    (payload: DispositivoReconectadoPayload) => {
      setReconectandoDispositivo(false);
      const info = (payload.dispositivo_info || {}) as Record<string, unknown>;
      confirmarConexaoDispositivo({
        deviceId:
          (typeof info.device_id === "string" && info.device_id) ||
          (typeof info.deviceId === "string" && info.deviceId) ||
          payload.session_token,
        tipoDispositivo:
          (typeof info.tipo === "string" && info.tipo) ||
          (typeof info.tipo_dispositivo === "string" && info.tipo_dispositivo) ||
          "tablet",
        modelo: typeof info.modelo === "string" ? info.modelo : undefined,
        bateria: typeof info.bateria === "number" ? info.bateria : undefined,
        latenciaMs:
          typeof info.latencia_ms === "number" ? info.latencia_ms : undefined,
        qualidadeSinal:
          typeof info.qualidade_sinal === "string"
            ? info.qualidade_sinal
            : undefined,
        conectadoEm: payload.reconectado_em || new Date().toISOString(),
      });
      toast.success("Dispositivo reconectado à sessão.");
    },
    [confirmarConexaoDispositivo]
  );

  const handleSocketAlertaConexao = useCallback((alerta: AlertaConexaoPayload) => {
    setReconectandoDispositivo(true);
    toast.warning(
      alerta.advertencia ||
        "Conexão perdida com o tablet. Aguardando reconexão..."
    );
  }, []);

  const handleSocketSessaoInterrompida = useCallback(() => {
    setReconectandoDispositivo(false);
    cancelarSessao("Sessão interrompida por perda de conexão com o dispositivo.");
    toast.warning(
      "A sessão foi interrompida porque o dispositivo ficou desconectado por muito tempo."
    );
    navigate("/painel");
  }, [cancelarSessao, navigate]);

  const handleSocketSessaoFinalizada = useCallback(() => {
    if (finalizandoLocalmenteRef.current) return;
    finalizarSessao();
    toast.info("Esta sessão clínica foi finalizada.");
    if (isModoLivre) {
      navigate("/games");
    } else if (sessaoUuid) {
      navigate(`/sessao/${encodeURIComponent(sessaoUuid)}/resultado`);
    } else {
      navigate("/painel");
    }
  }, [finalizarSessao, isModoLivre, navigate, sessaoUuid]);

  const handleSocketErroSessao = useCallback((erro: ErroSessaoPayload) => {
    toast.error(traduzirErroSessao(erro));
  }, []);

  // Garante entrada na sala (inclusive pós-F5 e após transição Modal -> Cockpit) e saída apenas no unmount real
  const {
    role: socketRole,
    dispositivo: socketDispositivo,
    erroAutenticacao,
  } = useSessionSocket({
    sessionToken: pinSessao,
    autoConnect:
      Boolean(pinSessao) &&
      status !== "finalizada" &&
      status !== "cancelada",
    leaveOnUnmount: true,
    onDispositivoConectado: handleSocketDispositivoConectado,
    onDispositivoDesconectado: handleSocketDispositivoDesconectado,
    onDispositivoReconectado: handleSocketDispositivoReconectado,
    onAlertaConexao: handleSocketAlertaConexao,
    onSessaoInterrompida: handleSocketSessaoInterrompida,
    onSessaoFinalizada: handleSocketSessaoFinalizada,
    onErroSessao: handleSocketErroSessao,
  });

  // Sincronização do Cockpit com a Sessão Clínica (Backend / API / BD)
  useEffect(() => {
    let ativo = true;

    async function sincronizarSessaoCockpit() {
      if (!paramSessaoId) return;

      const storeState = useSessionStore.getState();
      const jaSincronizadoComEsteId =
        (storeState.sessaoId === paramSessaoId ||
          storeState.pareamento?.sessionToken === paramSessaoId) &&
        Boolean(storeState.config?.jogoTitulo && storeState.config?.pacienteNome) &&
        Boolean(storeState.pareamento?.sessionToken);

      if (storeState.status === "em_andamento" && jaSincronizadoComEsteId) {
        return;
      }

      try {
        let sessaoEncontrada = await sessaoService.buscarPorId(paramSessaoId);
        if (!sessaoEncontrada) {
          sessaoEncontrada = await sessaoService.buscarPorToken(paramSessaoId);
        }

        if (!ativo) return;

        if (!sessaoEncontrada) {
          if (storeState.status === "em_andamento" && storeState.config?.jogoTitulo) {
            return;
          }
          toast.error("Sessão clínica não localizada no banco de dados.");
          navigate("/painel");
          return;
        }

        if (sessaoEncontrada.terapeuta_id) {
          setTerapeutaCondutorId(sessaoEncontrada.terapeuta_id);
        }
        if (sessaoEncontrada.terapeuta?.nome) {
          setTerapeutaCondutorNome(sessaoEncontrada.terapeuta.nome);
        }

        if (jaSincronizadoComEsteId) {
          return;
        }

        if (sessaoEncontrada.status_sessao === "finalizada") {
          toast.info("Esta sessão clínica já foi finalizada. Redirecionando para o relatório.");
          navigate(`/sessao/${encodeURIComponent(sessaoEncontrada.id)}/resultado`);
          return;
        }

        if (
          sessaoEncontrada.status_sessao === "cancelada" ||
          sessaoEncontrada.status_sessao === "expirada" ||
          sessaoEncontrada.status_sessao === "interrompida_por_queda"
        ) {
          toast.warning(
            `Sessão com status '${sessaoEncontrada.status_sessao}'. O Cockpit está disponível apenas para sessões em andamento.`
          );
          navigate("/painel");
          return;
        }

        if (
          sessaoEncontrada.status_sessao === "em_andamento" ||
          sessaoEncontrada.status_sessao === "conectado" ||
          sessaoEncontrada.status_sessao === "pausada"
        ) {
          let nomePacienteSessao = sessaoEncontrada.paciente?.nome;
          let tituloJogoSessao = sessaoEncontrada.jogo?.nome || sessaoEncontrada.jogo?.titulo;

          if (!nomePacienteSessao && sessaoEncontrada.paciente_id) {
            try {
              const pac = await pacienteService.buscarPorId(sessaoEncontrada.paciente_id);
              if (pac) nomePacienteSessao = pac.nome;
            } catch {
              // fallback gracioso
            }
          }

          if (!tituloJogoSessao && sessaoEncontrada.jogo_id) {
            try {
              const game = await jogosService.buscarPorId(sessaoEncontrada.jogo_id);
              if (game) {
                tituloJogoSessao = game.nome || game.titulo;
                if (ativo) {
                  jogoManifestoCarregadoRef.current = sessaoEncontrada.jogo_id;
                  setMetricasManifesto(extrairMetricasManifesto(game));
                }
              }
            } catch {
              // fallback gracioso
            }
          }

          if (!ativo) return;

          const configInicial = sessaoEncontrada.configuracao_inicial_json as
            | Record<string, unknown>
            | undefined;
          const dispInfo = sessaoEncontrada.dispositivo_info;

          restaurarSessao({
            sessaoId: sessaoEncontrada.id,
            status: "em_andamento",
            isPausado: sessaoEncontrada.status_sessao === "pausada",
            dataHoraInicio: sessaoEncontrada.data_hora_inicio || null,
            config: {
              pacienteId: sessaoEncontrada.paciente_id || "",
              pacienteNome:
                nomePacienteSessao ||
                (sessaoEncontrada.modo_sessao === "modo_livre"
                  ? "Modo Livre"
                  : "Paciente Clínico"),
              jogoId: sessaoEncontrada.jogo_id || "",
              jogoTitulo: tituloJogoSessao || "Jogo Terapêutico",
              nivelEstresseInicial:
                (configInicial?.estresse_inicial as number) ?? 1,
              gatilhosEvitar:
                (configInicial?.gatilhos_evitar as string[]) ?? [],
            },
            pareamento: {
              sessionToken: sessaoEncontrada.session_token,
              expiraEm:
                sessaoEncontrada.expira_em ||
                new Date(Date.now() + 3600000).toISOString(),
              tempoValidadeSegundos: 3600,
              dispositivo: dispInfo
                ? {
                    deviceId: dispInfo.modelo || sessaoEncontrada.session_token,
                    modelo: dispInfo.modelo,
                    tipoDispositivo: dispInfo.tipo_dispositivo,
                    bateria: dispInfo.bateria,
                    latenciaMs: dispInfo.latencia_ms,
                    conectadoEm:
                      sessaoEncontrada.data_hora_inicio ||
                      new Date().toISOString(),
                  }
                : null,
            },
          });
        }
      } catch (err) {
        console.error("Erro ao sincronizar sessão no Cockpit:", err);
      }
    }

    void sincronizarSessaoCockpit();

    return () => {
      ativo = false;
    };
  }, [paramSessaoId, restaurarSessao, navigate]);

  // Carrega o manifesto do jogo para classificação orientada por agregação
  useEffect(() => {
    let ativo = true;

    if (!jogoId) {
      jogoManifestoCarregadoRef.current = null;
      setMetricasManifesto(undefined);
      return () => {
        ativo = false;
      };
    }

    if (jogoManifestoCarregadoRef.current === jogoId) {
      return () => {
        ativo = false;
      };
    }

    async function carregarManifestoJogo(id: string) {
      try {
        const jogo = await jogosService.buscarPorId(id);
        if (!ativo) return;
        jogoManifestoCarregadoRef.current = id;
        setMetricasManifesto(extrairMetricasManifesto(jogo));
      } catch {
        if (!ativo) return;
        setMetricasManifesto(undefined);
      }
    }

    void carregarManifestoJogo(jogoId);

    return () => {
      ativo = false;
    };
  }, [jogoId]);

  // 3. Telemetria em tempo real
  const { metricas, historico } = useLiveTelemetry({
    habilitado: status === "em_andamento",
    inicioSessaoIso: dataHoraInicio,
    metricasManifesto,
  });

  // 4. Modais (Encerramento e Anotações Clínicas em Tempo Real)
  const [modalFinalizarAberto, setModalFinalizarAberto] = useState(false);
  const [isSubmittingFinalizar, setIsSubmittingFinalizar] = useState(false);
  const [modalAnotacaoAberto, setModalAnotacaoAberto] = useState(false);

  // 5. Cronômetro clínico sincronizado com Dashboard
  const idTimerSessao = sessaoUuid || pinSessao || "sessao-ativa";
  const { tempoFormatado } = useClinicalTimer({
    sessaoId: idTimerSessao,
    ativo: status === "em_andamento",
    isPausado,
  });

  // Papel decidido exclusivamente pelo servidor em `sessao_conectada.role`
  const podeControlar = socketRole === "terapeuta";
  const isModoObservador =
    socketRole === "observador_equipe" ||
    (!socketRole &&
      !isModoLivre &&
      Boolean(user?.id) &&
      Boolean(terapeutaCondutorId) &&
      terapeutaCondutorId !== user?.id);

  // Handlers de intervenção clínica imediata (com ack do servidor)

  const handlePausar = async () => {
    if (!podeControlar || !pinSessao) return;

    const ack = await SessionSocketManager.getInstance().enviarComando({
      tipo: "pausar",
      sessionToken: pinSessao,
    });

    if (!ack.sucesso) {
      toast.error(traduzirErroComando(ack));
      return;
    }

    pausarSessao();
    toast.info("Comando de pausa enviado ao jogo remoto.");

    if (sessaoUuid) {
      try {
        await sessaoService.atualizarStatus(sessaoUuid, "pausada");
      } catch (err) {
        console.error("Erro ao sincronizar status de pausa no backend:", err);
      }
    }
  };

  const handleRetomar = async () => {
    if (!podeControlar || !pinSessao) return;

    const ack = await SessionSocketManager.getInstance().enviarComando({
      tipo: "retomar",
      sessionToken: pinSessao,
    });

    if (!ack.sucesso) {
      toast.error(traduzirErroComando(ack));
      return;
    }

    retomarSessao();
    toast.success("Intervenção retomada no dispositivo.");

    if (sessaoUuid) {
      try {
        await sessaoService.atualizarStatus(sessaoUuid, "em_andamento");
      } catch (err) {
        console.error("Erro ao sincronizar status de retomada no backend:", err);
      }
    }
  };

  const handleAjustarDda = async (nivel: number) => {
    if (!podeControlar || !pinSessao) return;

    const ack = await SessionSocketManager.getInstance().enviarComando({
      tipo: "ajustar_dda",
      sessionToken: pinSessao,
      parametros: { nivelDda: nivel },
    });

    if (!ack.sucesso) {
      toast.error(traduzirErroComando(ack));
      return;
    }

    ajustarDda(nivel);
  };

  const handleConfirmarFinalizacao = async (anotacoes: string) => {
    if (!podeControlar) return;

    if (!sessaoUuid) {
      toast.error("Identificador da sessão indisponível para encerramento.");
      return;
    }

    setIsSubmittingFinalizar(true);

    try {
      const resposta = await sessaoService.finalizar(sessaoUuid, anotacoes);

      if (!resposta.sucesso) {
        toast.error(
          resposta.error || "Não foi possível encerrar a sessão. Tente novamente."
        );
        return;
      }

      finalizandoLocalmenteRef.current = true;
      finalizarSessao(anotacoes);
      setModalFinalizarAberto(false);

      if (isModoLivre) {
        toast.info(
          "Partida em Modo Livre concluída sem persistência em prontuário."
        );
        navigate("/games");
      } else {
        toast.success("Sessão finalizada com sucesso! Prontuário atualizado.");
        navigate(`/sessao/${encodeURIComponent(sessaoUuid)}/resultado`);
      }
    } catch {
      toast.error("Erro ao encerrar a sessão. Tente novamente.");
    } finally {
      setIsSubmittingFinalizar(false);
    }
  };

  const nomePaciente =
    config?.pacienteNome || (isModoLivre ? "Modo Livre" : "Paciente Clínico");
  const tituloJogo = config?.jogoTitulo || "Jogo Terapêutico";
  const dispositivo = socketDispositivo ?? pareamento?.dispositivo ?? null;
  const isDispositivoOnline =
    Boolean(dispositivo) &&
    !reconectandoDispositivo &&
    (status === "em_andamento" || status === "pareado");

  return (
    <div
      data-testid="cockpit-sessao-page"
      className="min-h-screen bg-background flex flex-col"
    >
      {/* Cabeçalho do Cockpit Clínico */}
      <header className="border-b border-border bg-card/60 backdrop-blur-md px-4 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-4 sticky top-0 z-30 shadow-xs">
        <div className="flex items-center gap-3 sm:gap-4">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate("/jogos")}
            className="min-h-11 min-w-11 p-0 rounded-xl text-muted-foreground hover:text-foreground"
            title="Voltar aos Jogos"
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>

          <div className="flex flex-col">
            <div className="flex items-center gap-2">
              <span
                data-testid="cockpit-paciente-nome"
                className="text-base font-bold text-foreground tracking-tight"
              >
                {nomePaciente}
              </span>
              <Badge
                variant="outline"
                className="text-2xs bg-primary/10 text-primary border-primary/20 dark:bg-primary/20 dark:text-primary-foreground dark:border-primary/40"
              >
                {isModoLivre ? "Modo Livre" : "Prontuário Ativo"}
              </Badge>
            </div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Gamepad2 className="h-3.5 w-3.5 text-primary" />
              <span
                data-testid="cockpit-jogo-titulo"
                className="font-medium text-foreground/80"
              >
                {tituloJogo}
              </span>
              <span>•</span>
              <span className="font-mono text-2xs">
                PIN: {pinSessao || "—"}
              </span>
            </div>
          </div>
        </div>

        {/* Direita: Cronômetro e Badges */}
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-muted/60 border border-border">
            <Clock
              className={`h-4 w-4 ${
                isPausado ? "text-amber-500 animate-pulse" : "text-primary"
              }`}
            />
            <span
              data-testid="cronometro-sessao"
              className="font-mono text-sm sm:text-base font-bold tracking-wider text-foreground"
            >
              {tempoFormatado}
            </span>
          </div>

          <Badge
            data-testid="status-sessao-badge"
            variant="outline"
            className={`text-xs font-semibold px-2.5 py-1 ${
              isPausado
                ? "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800"
                : status === "em_andamento"
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800"
                  : "bg-muted text-muted-foreground border-border"
            }`}
          >
            {isPausado
              ? "Em Pausa"
              : status === "em_andamento"
                ? "Em Andamento"
                : status}
          </Badge>
        </div>
      </header>

      {/* Conteúdo Principal do Cockpit */}
      <main className="flex-1 p-4 sm:p-8 flex flex-col gap-6 max-w-7xl mx-auto w-full">
        {/* Banner de erro de autenticação do WebSocket */}
        {erroAutenticacao && (
          <div
            role="alert"
            data-testid="banner-erro-autenticacao-ws"
            className="rounded-2xl border border-destructive/30 bg-destructive/10 px-5 py-3.5 text-sm font-medium text-destructive"
          >
            Sua sessão de autenticação expirou ou foi recusada pelo servidor. Faça login novamente para reconectar o monitoramento ao vivo.
          </div>
        )}

        {/* Banner Informativo do Modo Observador da Equipe Multidisciplinar */}
        {isModoObservador && (
          <div
            role="status"
            data-testid="banner-modo-observador"
            className="rounded-2xl border border-indigo-200 bg-indigo-50/90 dark:bg-indigo-950/40 dark:border-indigo-800 px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-indigo-900 dark:text-indigo-200 shadow-xs"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                <Eye className="w-4 h-4" />
              </div>
              <div>
                <p className="text-sm font-extrabold">
                  Modo Acompanhamento da Equipe — Sessão conduzida por{" "}
                  {terapeutaCondutorNome || "Especialista Responsável"}
                </p>
                <p className="text-xs font-medium text-indigo-700 dark:text-indigo-300 mt-0.5">
                  Você está acompanhando a telemetria ao vivo como integrante da Equipe Multidisciplinar. Os comandos de intervenção remota (Pausar, Ajustar DDA e Finalizar Sessão) são exclusivos do especialista condutor.
                </p>
              </div>
            </div>
            <Badge className="bg-indigo-100 text-indigo-800 border border-indigo-200 font-bold text-xs px-3 py-1 rounded-full flex items-center gap-1.5 shrink-0">
              <Users className="w-3.5 h-3.5" />
              Observador da Equipe
            </Badge>
          </div>
        )}

        {/* Seção 1: Barra de Controles Clínicos do Terapeuta */}
        <section aria-label="Controles Clínicos">
          <ControlesClinicos
            isPausado={isPausado}
            nivelDda={nivelDdaAtual}
            onPausar={() => void handlePausar()}
            onRetomar={() => void handleRetomar()}
            onAjustarDda={(nivel) => void handleAjustarDda(nivel)}
            onAbrirModalFinalizar={() => {
              if (podeControlar) setModalFinalizarAberto(true);
            }}
            onAbrirAnotacoes={() => setModalAnotacaoAberto(true)}
            desabilitado={!podeControlar}
            isModoLivre={isModoLivre}
          />
        </section>

        {/* Seção 2: Cards de Telemetria ao Vivo */}
        <section aria-label="Métricas Clínicas">
          <TelemetriaCards metricas={metricas} />
        </section>

        {/* Seção 3: Grid de Gráfico Temporal e Diagnóstico do Dispositivo */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2">
            <TelemetriaChart historico={historico} />
          </div>

          <div className="lg:col-span-1">
            <TabletDiagnosticCard
              latenciaMs={dispositivo?.latenciaMs}
              bateria={dispositivo?.bateria}
              qualidadeSinal={dispositivo?.qualidadeSinal}
              dispositivoNome={dispositivo?.modelo}
              isConectado={isDispositivoOnline}
              reconnectando={reconectandoDispositivo}
            />
          </div>
        </section>
      </main>

      {/* Modal de Anotações Clínicas em Tempo Real (sempre com UUID da sessão) */}
      <ModalAnotacaoSessaoAtiva
        aberto={modalAnotacaoAberto}
        onFechar={() => setModalAnotacaoAberto(false)}
        sessaoId={sessaoUuid || ""}
        pacienteId={config?.pacienteId}
        pacienteNome={config?.pacienteNome}
        isModoLivre={isModoLivre}
      />

      {/* Modal de Confirmação de Finalização */}
      <ModalFinalizarSessao
        aberto={modalFinalizarAberto}
        tempoDecorrido={tempoFormatado}
        isSubmitting={isSubmittingFinalizar}
        onCancelar={() => setModalFinalizarAberto(false)}
        onConfirmar={handleConfirmarFinalizacao}
      />
    </div>
  );
}

export default CockpitSessaoPage;
