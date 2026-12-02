import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";
import { Timer, FileText, AlertCircle, Loader2, CheckCircle2 } from "lucide-react";

export interface ModalFinalizarSessaoProps {
  aberto: boolean;
  tempoDecorrido: string;
  onConfirmar: (anotacoes: string) => Promise<void> | void;
  onCancelar: () => void;
  isSubmitting?: boolean;
  modoLivre?: boolean;
}

/**
 * Confirmation modal for formal clinical session completion or free-play end.
 * Displays total elapsed duration, captures preliminary notes for clinical sessions, and triggers completion.
 */
export function ModalFinalizarSessao({
  aberto,
  tempoDecorrido,
  onConfirmar,
  onCancelar,
  isSubmitting = false,
  modoLivre = false,
}: ModalFinalizarSessaoProps) {
  const [anotacoes, setAnotacoes] = useState("");

  const handleConfirmar = async () => {
    await onConfirmar(modoLivre ? "" : anotacoes);
  };

  return (
    <Dialog open={aberto} onOpenChange={(open) => !open && !isSubmitting && onCancelar()}>
      <DialogContent
        data-testid="modal-finalizar-sessao"
        className="sm:max-w-125 p-0 gap-0 overflow-hidden rounded-2xl bg-card text-card-foreground border border-border shadow-2xl"
      >
        <div className="p-6 pb-4">
          <DialogHeader className="gap-1.5 text-left">
            <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
              <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
              <DialogTitle className="text-xl font-bold tracking-tight text-foreground">
                {modoLivre ? "Encerrar Partida Livre" : "Finalizar Sessão Clínica"}
              </DialogTitle>
            </div>
            <DialogDescription className="text-xs text-muted-foreground">
              {modoLivre
                ? "Esta ação encerra a partida livre no tablet. Nada desta sessão é salvo no prontuário."
                : "Esta ação encerra a coleta de telemetria ativa no tablet e consolida o prontuário."}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-4 mt-5">
            {/* Card de resumo de tempo */}
            <div className="flex items-center justify-between p-3.5 rounded-xl bg-muted/40 border border-border">
              <span className="text-xs font-medium text-muted-foreground flex items-center gap-2">
                <Timer className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
                {modoLivre ? "Duração total da partida:" : "Duração total da intervenção:"}
              </span>
              <span
                data-testid="tempo-resumo-finalizacao"
                className="text-base font-bold font-mono tabular-nums text-foreground"
              >
                {tempoDecorrido}
              </span>
            </div>

            {/* Campo de Anotações Clínicas Preliminares (somente sessão clínica) */}
            {!modoLivre && (
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="anotacoes-clinicas"
                  className="text-xs font-semibold text-foreground flex items-center gap-1.5"
                >
                  <FileText className="h-3.5 w-3.5 text-muted-foreground shrink-0" aria-hidden="true" />
                  <span>Anotações Clínicas Preliminares (Opcional):</span>
                </label>
                <textarea
                  id="anotacoes-clinicas"
                  data-testid="textarea-anotacoes-clinicas"
                  rows={4}
                  value={anotacoes}
                  onChange={(e) => setAnotacoes(e.target.value)}
                  placeholder="Ex: Paciente demonstrou boa resposta aos estímulos visuais, porém apresentou leve desatenção aos 15 minutos…"
                  className="w-full text-xs rounded-xl border border-border bg-background p-3 text-foreground placeholder:text-muted-foreground/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors resize-none"
                />
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="bg-muted/40 border-t border-border px-6 py-4 flex flex-row items-center justify-between gap-3 w-full">
          <Button
            type="button"
            variant="outline"
            disabled={isSubmitting}
            onClick={onCancelar}
            className="bg-card border-border text-foreground hover:bg-muted text-xs font-semibold px-5 min-h-11 rounded-xl shadow-2xs"
          >
            {modoLivre ? "Continuar Partida" : "Continuar Sessão"}
          </Button>

          <Button
            type="button"
            data-testid="botao-confirmar-finalizacao"
            variant="destructive"
            disabled={isSubmitting}
            onClick={handleConfirmar}
            className="flex items-center gap-2 text-xs font-semibold px-5 min-h-11 rounded-xl shadow-md cursor-pointer"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>{modoLivre ? "Encerrando…" : "Finalizando…"}</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{modoLivre ? "Encerrar Partida" : "Confirmar Encerramento"}</span>
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default ModalFinalizarSessao;
