import { Gamepad2, Clock, CheckCircle2, Activity, Eye, XCircle, Play, Pause, Loader2 } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { useClinicalTimer } from "../hooks/useClinicalTimer";
import { useSessionStore } from "../store/sessionStore";

export interface CardSessaoTimerProps {
  sessaoId?: string;
  pacienteNome?: string;
  jogoTitulo?: string;
  tempoFormatado?: string;
  duracaoSegundos?: number;
  dataHoraInicio?: string;
  status?: "conectado" | "em_andamento" | "pausada" | "finalizada" | "cancelada" | "expirada" | string;
  isPausado?: boolean;
  concluindo?: boolean;
  alternandoPausa?: boolean;
  onTogglePausa?: () => void;
  onCockpitClick?: () => void;
  onConcluirClick?: () => void;
  onVerRelatorioClick?: () => void;
  className?: string;
  "data-testid"?: string;
}

function formatarSegundos(segundos?: number): string {
  if (segundos === undefined || segundos === null) return "—";
  const mins = Math.floor(segundos / 60);
  const secs = segundos % 60;
  return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
}

/**
 * Renders high-precision clinical intervention countdown/elapsed timer with pause and resume controls.
 * Temporal Synchronization: Uses high-precision `useClinicalTimer` persisting across refreshes.
 *
 * @param props - Component properties including duration limit, active state, and tick callback
 * @returns Synchronized clinical timer card component
 */
export function CardSessaoTimer({
  sessaoId,
  pacienteNome = "—",
  jogoTitulo = "—",
  tempoFormatado,
  duracaoSegundos,
  dataHoraInicio,
  status = "conectado",
  isPausado: isPausadoProp,
  concluindo = false,
  alternandoPausa = false,
  onTogglePausa,
  onCockpitClick,
  onConcluirClick,
  onVerRelatorioClick,
  className = "",
  "data-testid": testId,
}: CardSessaoTimerProps) {
  const storeIsPausado = useSessionStore((state) => state.isPausado);
  const storeSessaoId = useSessionStore((state) => state.sessaoId);

  const isEmAndamento =
    status === "em_andamento" ||
    status === "conectado" ||
    status === "pausada";

  const isFinalizada = status === "finalizada" || status === "concluida";

  // Identifica se esta sessão específica está em pausa
  const isMesmaSessao = !sessaoId || !storeSessaoId || sessaoId === storeSessaoId;
  const isSessaoPausada = Boolean(
    isPausadoProp ?? (status === "pausada" || (isEmAndamento && isMesmaSessao && storeIsPausado))
  );

  // Utiliza o hook clínico unificado compartilhado com o Cockpit
  const timer = useClinicalTimer({
    sessaoId: sessaoId || "sessao-ativa",
    ativo: isEmAndamento,
    isPausado: isSessaoPausada,
    dataHoraInicioInicial: dataHoraInicio,
    duracaoInicialSegundos: duracaoSegundos,
  });

  const tempoExibido =
    tempoFormatado ??
    (duracaoSegundos !== undefined && !dataHoraInicio
      ? formatarSegundos(duracaoSegundos)
      : isEmAndamento
        ? timer.tempoFormatado
        : formatarSegundos(duracaoSegundos));

  const handleAcessarCockpit = () => {
    onCockpitClick?.();
  };

  const handleConcluir = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (concluindo) return;
    onConcluirClick?.();
  };

  const handleVerRelatorio = (e: React.MouseEvent) => {
    e.stopPropagation();
    onVerRelatorioClick?.();
  };

  const handleTogglePausa = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (alternandoPausa) return;
    onTogglePausa?.();
  };

  return (
    <div
      data-testid={testId || (sessaoId ? `sessao-card-${sessaoId}` : "card-sessao-timer")}
      className={`flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 md:gap-8 px-5 py-4 rounded-xl bg-surface border border-border-subtle shadow-xs hover:shadow-sm transition-shadow ${className}`}
    >
      {/* 1. SEÇÃO ATIVIDADE */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center justify-center rounded-lg bg-surface-highlight p-2.5 text-primary shrink-0">
          <Gamepad2 className="h-6 w-6 stroke-2" aria-hidden="true" />
        </div>

        <div className="flex flex-col min-w-0">
          <span className="text-xs font-medium text-foreground truncate">
            {pacienteNome}
          </span>
          <span className="text-base sm:text-lg font-semibold text-primary truncate">
            Atividade atual: {jogoTitulo}
          </span>
        </div>
      </div>

      {/* 2. SEÇÃO COUNTDOWN TIMER & AÇÃO */}
      <div className="flex flex-wrap items-center justify-between md:justify-center gap-3">
        <div className="flex items-center gap-3 px-3.5 py-2 rounded-lg bg-surface-highlight">
          <div className="flex items-center gap-2">
            <Clock
              aria-hidden="true"
              className={`h-5 w-5 ${
                isSessaoPausada
                  ? "text-amber-500"
                  : isEmAndamento
                    ? "text-amber-500 animate-pulse"
                    : "text-primary"
              } shrink-0`}
            />
            <span
              data-testid="countdown-display"
              className={`font-mono tabular-nums text-xl sm:text-2xl font-bold tracking-tight ${
                isSessaoPausada || isEmAndamento
                  ? "text-amber-600 dark:text-amber-400"
                  : "text-primary"
              }`}
            >
              {tempoExibido}
            </span>
          </div>

          {/* Botão de Concluir sessão SOMENTE para sessões ativas */}
          {isEmAndamento && (
            <Button
              type="button"
              disabled={concluindo}
              onClick={handleConcluir}
              className="min-h-11 flex items-center justify-center px-4 rounded-full bg-primary-dark hover:bg-primary-hover text-primary-foreground text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {concluindo ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" aria-hidden="true" />
                  <span>Concluindo…</span>
                </>
              ) : (
                "Concluir sessão"
              )}
            </Button>
          )}

          {/* Botão compacto de Pausar / Continuar */}
          {isEmAndamento && (
            <Button
              type="button"
              variant="outline"
              size="icon"
              disabled={alternandoPausa}
              onClick={handleTogglePausa}
              title={isSessaoPausada ? "Continuar sessão" : "Pausar sessão"}
              aria-label={isSessaoPausada ? "Continuar sessão" : "Pausar sessão"}
              data-testid="btn-toggle-pausa"
              className={`flex items-center justify-center min-h-11 min-w-11 h-11 w-11 rounded-full border transition-colors cursor-pointer shrink-0 disabled:opacity-60 disabled:cursor-not-allowed ${
                isSessaoPausada
                  ? "bg-amber-100 hover:bg-amber-200 border-amber-300 text-amber-800 dark:bg-amber-950/60 dark:border-amber-700 dark:text-amber-300 shadow-2xs"
                  : "bg-surface hover:bg-muted border-border text-muted-foreground hover:text-foreground shadow-2xs"
              }`}
            >
              {alternandoPausa ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : isSessaoPausada ? (
                <Play className="h-4 w-4 fill-current ml-0.5" aria-hidden="true" />
              ) : (
                <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
              )}
            </Button>
          )}
        </div>

        {/* ATALHO PARA COCKPIT SOMENTE para sessões ativas */}
        {isEmAndamento && (
          <Button
            type="button"
            variant="outline"
            onClick={handleAcessarCockpit}
            className="min-h-11 flex items-center gap-1.5 px-3.5 rounded-lg border-border bg-card text-foreground hover:bg-muted text-xs font-semibold transition-colors cursor-pointer"
          >
            <Activity className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>Cockpit</span>
          </Button>
        )}

        {/* ATALHO PARA RELATÓRIO para sessões finalizadas */}
        {isFinalizada && (
          <Button
            type="button"
            variant="outline"
            onClick={handleVerRelatorio}
            className="min-h-11 flex items-center gap-1.5 px-3.5 rounded-lg border-primary/30 bg-primary/5 hover:bg-primary/10 text-primary text-xs font-semibold transition-colors cursor-pointer"
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ver Relatório</span>
          </Button>
        )}
      </div>

      {/* 3. SEÇÃO STATUS */}
      <div className="flex items-center justify-end">
        {isSessaoPausada ? (
          <div
            data-testid="badge-sessao-pausada"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-300 dark:border-amber-700 text-xs font-semibold"
          >
            <span>Em Pausa</span>
          </div>
        ) : isEmAndamento ? (
          <div
            data-testid="badge-sessao-andamento"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-300 dark:border-amber-700 text-xs font-semibold"
          >
            <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse" aria-hidden="true" />
            <span>Em Andamento</span>
          </div>
        ) : isFinalizada ? (
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-muted text-foreground text-xs font-semibold">
            <CheckCircle2 className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            <span>Finalizado</span>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-destructive/10 text-destructive border border-destructive/20 text-xs font-semibold">
            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="capitalize">{status}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export const SessionTimerCard = CardSessaoTimer;
export default CardSessaoTimer;
