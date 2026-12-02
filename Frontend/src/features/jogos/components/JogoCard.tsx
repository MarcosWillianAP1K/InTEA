import { Play, FlaskConical, Loader2 } from "lucide-react";
import type { Jogo } from "../types";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { formatarObjetivoClinico } from "../utils/formatarObjetivoClinico";

// Selo de status: texto + cor, para não depender só da cor.
const STATUS_JOGO: Record<string, { rotulo: string; classe: string }> = {
  ativo: {
    rotulo: "Ativo",
    classe: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800",
  },
  em_breve: {
    rotulo: "Em breve",
    classe: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800",
  },
  manutencao: {
    rotulo: "Em manutenção",
    classe: "bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800",
  },
  desativado: {
    rotulo: "Desativado",
    classe: "bg-muted text-muted-foreground border-border",
  },
};

interface JogoCardProps {
  jogo: Jogo;
  onIniciarSessao: (jogo: Jogo) => void;
  onModoLivre: (jogo: Jogo) => void;
  isIniciandoModoLivre?: boolean;
}

/**
 * Card component displaying a therapeutic game's banner, version, clinical objective badge,
 * and actions to launch either a free-play session or a clinical session.
 *
 * @param props - Game record and action callbacks (`onIniciarSessao`, `onModoLivre`).
 * @returns Rendered therapeutic game card.
 */
export function JogoCard({
  jogo,
  onIniciarSessao,
  onModoLivre,
  isIniciandoModoLivre = false,
}: JogoCardProps) {
  const statusJogo = jogo.status_jogo || "ativo";
  const statusVisual = STATUS_JOGO[statusJogo] ?? {
    rotulo: statusJogo.replace(/_/g, " "),
    classe: "bg-muted text-muted-foreground border-border",
  };
  const jogoDisponivel = statusJogo === "ativo";
  const motivoIndisponivel = jogoDisponivel
    ? undefined
    : `Jogo ${statusVisual.rotulo.toLowerCase()}: ainda não pode ser usado em sessões.`;

  return (
    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-2xl border border-border bg-card text-card-foreground p-4.5 shadow-xs transition-[border-color,box-shadow] hover:border-border/80 hover:shadow-md">
      {/* Lado Esquerdo: Imagem + Detalhes do Jogo */}
      <div className="flex items-center gap-4 min-w-0">
        <div className="h-16 w-20 shrink-0 overflow-hidden rounded-xl bg-muted border border-border flex items-center justify-center shadow-2xs">
          {jogo.bannerUrl ? (
            <img
              src={jogo.bannerUrl}
              alt={jogo.titulo || jogo.nome || "Jogo"}
              className="h-full w-full object-cover"
            />
          ) : (
            <span className="text-xs text-muted-foreground font-bold tracking-wider">
              InTEA
            </span>
          )}
        </div>

        <div className="flex flex-col gap-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-foreground tracking-tight wrap-break-word">
              {jogo.titulo || jogo.nome}
            </h2>
            <Badge
              variant="secondary"
              className="rounded-md bg-muted text-muted-foreground border border-border px-2 py-0.5 text-2xs font-semibold"
            >
              v{jogo.versao}
            </Badge>
            <Badge
              data-testid="jogo-badge-status"
              variant="outline"
              className={`rounded-md px-2 py-0.5 text-2xs font-semibold ${statusVisual.classe}`}
            >
              {statusVisual.rotulo}
            </Badge>
            {(() => {
              const objetivoRaw =
                jogo.objetivo_clinico ||
                jogo.manifesto?.objetivo_clinico ||
                jogo.manifesto_json?.objetivo_clinico ||
                jogo.objetivoTerapeutico;
              const objetivoLabel = formatarObjetivoClinico(objetivoRaw);
              if (!objetivoLabel) return null;
              return (
                <Badge
                  data-testid="jogo-badge-objetivo"
                  variant="outline"
                  className="rounded-md bg-primary/5 text-primary border-primary/20 px-2 py-0.5 text-2xs font-medium"
                >
                  {objetivoLabel}
                </Badge>
              );
            })()}
          </div>
          <p className="text-xs text-muted-foreground line-clamp-1">
            {jogo.descricaoClinica || jogo.descricao}
          </p>
        </div>
      </div>

      {/* Lado Direito: Ações */}
      <div className="flex w-full sm:w-auto items-center gap-3 shrink-0">
        <Button
          type="button"
          variant="outline"
          aria-label="Modo Livre"
          title={motivoIndisponivel}
          disabled={isIniciandoModoLivre || !jogoDisponivel}
          onClick={() => onModoLivre(jogo)}
          className="flex flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-xl border-2 border-primary text-primary bg-transparent px-4 min-h-11 text-xs font-semibold shadow-2xs transition-colors hover:bg-primary/10 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {isIniciandoModoLivre ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
          )}
          {isIniciandoModoLivre ? "Iniciando…" : "Modo Livre"}
        </Button>

        <Button
          type="button"
          title={motivoIndisponivel}
          disabled={!jogoDisponivel}
          onClick={() => onIniciarSessao(jogo)}
          className="flex flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-xl bg-primary text-primary-foreground hover:bg-primary-hover px-4 min-h-11 text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
        >
          <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
          Iniciar Sessão
        </Button>
      </div>
    </div>
  );
}
