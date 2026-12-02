import { useState, useId } from "react";
import { toast } from "sonner";
import { sessaoService } from "../../services/sessao.service";
import { useAuthStore } from "@/features/autenticacao/store/authStore";
import { Button } from "@/shared/components/ui/button";
import { mapearErroApi } from "@/shared/utils/feedback";
import {
  FileText,
  UserCheck,
  Save,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Clock,
} from "lucide-react";

export interface BlocoAnotacoesClinicasProps {
  sessaoId?: string;
  pacienteId?: string;
  anotacaoId?: string;
  anotacaoInicial?: string;
  anotacoesSessao?: Array<{
    id: string;
    conteudo: string;
    created_at?: string;
    terapeuta_nome?: string;
    registro_profissional?: string;
    autor?: {
      nome?: string;
      registro_profissional?: string | null;
      crefito?: string | null;
    } | null;
  }>;
  terapeutaNome?: string;
  terapeutaRegistro?: string;
  onSalvar?: (conteudo: string) => Promise<boolean | void> | boolean | void;
  readOnly?: boolean;
}

/**
 * ============================================================================
 * COMPONENT: BlocoAnotacoesClinicas (Clinical Notes)
 * ============================================================================
 */
/**
 * Renders clinical notes section in session outcome review page with quick note creation.
 * Post-Session Documentation: Displays notes captured during session and allows final remarks.
 *
 * @param props - Component properties including session ID, patient ID, and note list
 * @returns Post-session clinical notes block component
 */
export function BlocoAnotacoesClinicas({
  sessaoId,
  pacienteId,
  anotacaoId: anotacaoIdProp,
  anotacaoInicial = "",
  anotacoesSessao = [],
  terapeutaNome: terapeutaNomeProp,
  terapeutaRegistro: terapeutaRegistroProp,
  onSalvar,
  readOnly = false,
}: BlocoAnotacoesClinicasProps) {
  const user = useAuthStore((state) => state.user);
  const terapeutaNome =
    terapeutaNomeProp || user?.nome || "Terapeuta Responsável";
  const terapeutaRegistro =
    terapeutaRegistroProp ||
    user?.registro_profissional ||
    user?.crefito ||
    "Registro Profissional";

  const [conteudo, setConteudo] = useState(anotacaoInicial);
  const [anotacaoId, setAnotacaoId] = useState<string | undefined>(anotacaoIdProp);
  const [statusSalvar, setStatusSalvar] = useState<
    "ocioso" | "salvando" | "salvo" | "erro"
  >("ocioso");
  const [mensagemErro, setMensagemErro] = useState<string | null>(null);
  const [ultimaAtualizacao, setUltimaAtualizacao] = useState<string | null>(null);

  const textareaId = useId();
  const limiteCaracteres = 2000;
  const isSubmitting = statusSalvar === "salvando";

  const handleSalvar = async () => {
    if (isSubmitting || readOnly || !conteudo.trim()) return;

    setStatusSalvar("salvando");
    setMensagemErro(null);

    try {
      if (onSalvar) {
        await onSalvar(conteudo.trim());
      } else {
        const resposta = await sessaoService.salvarAnotacao({
          sessaoId,
          pacienteId,
          anotacaoId,
          conteudo: conteudo.trim(),
        });

        if (!resposta.sucesso) {
          const msg =
            resposta.error &&
            !/Failed to fetch|NetworkError|TypeError|status 5\d\d/i.test(resposta.error)
              ? resposta.error
              : mapearErroApi(
                  { message: resposta.error },
                  "Falha ao registrar anotação no prontuário."
                ).mensagem;
          setStatusSalvar("erro");
          setMensagemErro(msg);
          return;
        }

        if (resposta.data?.id) {
          setAnotacaoId(resposta.data.id);
        }
      }

      setStatusSalvar("salvo");
      toast.success("Anotação salva no prontuário.");
      setUltimaAtualizacao(
        new Date().toLocaleTimeString("pt-BR", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
      );
    } catch (err: unknown) {
      const msg = mapearErroApi(
        err,
        "Falha ao registrar anotação no prontuário."
      ).mensagem;
      setStatusSalvar("erro");
      setMensagemErro(msg);
    }
  };

  return (
    <section
      data-testid="bloco-anotacoes-clinicas"
      aria-labelledby="titulo-bloco-anotacoes"
      className="rounded-2xl border border-border bg-card p-6 shadow-xs flex flex-col gap-4 text-card-foreground"
    >
      {/* Cabeçalho do Bloco e Autoria Indelével */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-primary/10 text-primary shrink-0">
            <FileText className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3
              id="titulo-bloco-anotacoes"
              className="text-base font-bold text-foreground tracking-tight"
            >
              Anotações Clínicas & Parecer do Terapeuta
            </h3>
            <p className="text-xs text-muted-foreground">
              Observações qualitativas consolidadas no prontuário do paciente
            </p>
          </div>
        </div>

        {/* Identificação de Autoria do Terapeuta */}
        <div
          data-testid="terapeuta-autor-info"
          className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-muted/50 border border-border/80 text-xs text-foreground shrink-0"
        >
          <UserCheck className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
          <div className="flex flex-col">
            <span className="font-semibold leading-tight">{terapeutaNome}</span>
            <span className="text-xs text-muted-foreground leading-tight">
              {terapeutaRegistro}
            </span>
          </div>
        </div>
      </div>

      {/* Histórico de Notas Tomadas Durante a Sessão */}
      {anotacoesSessao.length > 0 && (
        <div
          data-testid="historico-anotacoes-sessao"
          className="flex flex-col gap-2.5 p-4 rounded-xl bg-muted/30 border border-border/70"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
              <FileText className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
              Observações Registradas Durante a Intervenção ({anotacoesSessao.length})
            </span>
            <span className="text-xs text-muted-foreground font-mono">Cockpit / Tempo Real</span>
          </div>

          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
            {anotacoesSessao.map((anot, idx) => (
              <div
                key={anot.id || idx}
                className="p-3 rounded-lg bg-card border border-border/50 text-xs flex flex-col gap-1 shadow-2xs"
              >
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">
                    {anot.autor?.nome || anot.terapeuta_nome || "Terapeuta"}
                  </span>
                  <span className="tabular-nums">
                    {anot.created_at
                      ? new Date(anot.created_at).toLocaleTimeString("pt-BR", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : ""}
                  </span>
                </div>
                <p className="text-foreground/90 whitespace-pre-wrap wrap-break-word leading-relaxed">
                  {anot.conteudo}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Campo de Texto Principal */}
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor={textareaId}
          className="text-xs font-medium text-foreground flex items-center justify-between gap-2"
        >
          <span>Parecer Técnico e Recomendações Terapêuticas:</span>
          <span
            data-testid="contador-caracteres"
            className="text-xs text-muted-foreground tabular-nums"
          >
            {conteudo.length} / {limiteCaracteres} caracteres
          </span>
        </label>
        <textarea
          id={textareaId}
          data-testid="textarea-anotacoes-clinicas"
          rows={5}
          maxLength={limiteCaracteres}
          disabled={readOnly || isSubmitting}
          value={conteudo}
          onChange={(e) => {
            setConteudo(e.target.value);
            if (statusSalvar !== "ocioso") {
              setStatusSalvar("ocioso");
            }
          }}
          placeholder="Registre aqui a evolução clínica, respostas a intervenções DDA, regulação sensorial, foco de atenção e condutas recomendadas…"
          className="w-full text-xs rounded-xl border border-border bg-background p-3 text-foreground placeholder:text-muted-foreground/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors resize-y disabled:opacity-60"
        />
      </div>

      {/* Rodapé de Ações e Feedback Visual de Persistência */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
        {/* Status de Persistência */}
        <div className="flex items-center gap-2 text-xs min-h-6">
          {statusSalvar === "salvando" && (
            <span
              data-testid="status-salvando"
              role="status"
              className="flex items-center gap-1.5 text-primary font-medium"
            >
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
              <span>Salvando anotações no prontuário…</span>
            </span>
          )}

          {statusSalvar === "salvo" && (
            <span
              data-testid="status-salvo"
              role="status"
              className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-medium"
            >
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                Salvo com sucesso
                {ultimaAtualizacao && ` às ${ultimaAtualizacao}`}
              </span>
            </span>
          )}

          {statusSalvar === "erro" && (
            <span
              data-testid="status-erro"
              role="alert"
              className="flex items-center gap-1.5 text-destructive font-medium"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{mensagemErro || "Falha ao salvar anotação."}</span>
            </span>
          )}

          {statusSalvar === "ocioso" && ultimaAtualizacao && (
            <span className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Última sincronização: {ultimaAtualizacao}</span>
            </span>
          )}
        </div>

        {/* Botão com Proteção contra Duplo Clique */}
        {!readOnly && (
          <Button
            type="button"
            data-testid="botao-salvar-anotacao"
            disabled={isSubmitting || !conteudo.trim()}
            onClick={handleSalvar}
            className="min-h-11 flex items-center gap-2 text-xs font-semibold px-5 rounded-xl shadow-xs cursor-pointer self-end sm:self-auto"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Salvando…</span>
              </>
            ) : (
              <>
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Salvar Anotação</span>
              </>
            )}
          </Button>
        )}
      </div>
    </section>
  );
}
