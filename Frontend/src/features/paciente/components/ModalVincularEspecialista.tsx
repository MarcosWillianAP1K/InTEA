// ============================================================================
// COMPONENTE: MODAL DE VINCULAÇÃO DE ESPECIALISTA DA CLÍNICA AO PACIENTE
// Nomenclatura clínica obrigatória: "Equipe Multidisciplinar" / "Especialistas Vinculados"
// ============================================================================

import React, { useState, useMemo, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import {
  Search,
  UserPlus,
  CheckCircle2,
  Stethoscope,
  AlertCircle,
  Loader2,
  Award,
} from "lucide-react";

export interface EspecialistaClinicaItem {
  id: string;
  nome: string;
  email?: string | null;
  crefito?: string | null;
  crp?: string | null;
  conselho?: string | null;
  registro_profissional?: string | null;
  especialidade?: string | null;
  status_ativo?: boolean;
}

export interface ModalVincularEspecialistaProps {
  /** Controls whether the modal dialog is open. */
  isOpen: boolean;
  /** Callback invoked to close the modal. */
  onClose: () => void;
  /** Active therapists/specialists belonging to the same clinic. */
  terapeutasDisponiveis?: EspecialistaClinicaItem[];
  /** Alternative prop alias for clinic therapists list (unit test compatibility). */
  terapeutasClinica?: EspecialistaClinicaItem[];
  /** IDs of specialists already linked to the patient's multidisciplinary team. */
  idsJaVinculados: string[];
  /** Callback triggered when confirming linkage of the selected specialist. */
  onConfirmarVinculo: (terapeutaId: string) => void | Promise<void>;
  /** Submission in-progress flag preventing double clicks. */
  isSubmitting?: boolean;
  /** Semantic error message (e.g., 403 clinic mismatch or 409 duplicate link). */
  erro?: string | null;
  /** Alternative prop alias for modal error message. */
  erroModal?: string | null;
  /** Optional patient name displayed in the modal header for context. */
  pacienteNome?: string;
}

/**
 * Resolves the professional council registration label for a clinic specialist.
 *
 * @param especialista - Clinic specialist record.
 * @returns Registration identifier or fallback `"Registro ativo"`.
 */
function resolverRegistroProfissional(
  especialista: EspecialistaClinicaItem,
): string {
  return (
    especialista.registro_profissional?.trim() ||
    especialista.conselho?.trim() ||
    especialista.crefito?.trim() ||
    especialista.crp?.trim() ||
    "Registro ativo"
  );
}

/**
 * Modal dialog allowing therapists or admins to search and link clinic specialists
 * to a patient's multidisciplinary team.
 *
 * @param props - Modal visibility, available clinic specialists, linked IDs, and confirmation handler.
 * @returns Rendered specialist linkage dialog.
 */
export const ModalVincularEspecialista: React.FC<
  ModalVincularEspecialistaProps
> = ({
  isOpen,
  onClose,
  terapeutasDisponiveis,
  terapeutasClinica,
  idsJaVinculados,
  onConfirmarVinculo,
  isSubmitting = false,
  erro = null,
  erroModal = null,
  pacienteNome,
}) => {
  const [termoBusca, setTermoBusca] = useState("");
  const [selecionadoId, setSelecionadoId] = useState<string | null>(null);

  const listaProfissionais = useMemo(
    () => terapeutasDisponiveis ?? terapeutasClinica ?? [],
    [terapeutasDisponiveis, terapeutasClinica],
  );
  const mensagemErro = erro ?? erroModal ?? null;

  useEffect(() => {
    if (!isOpen) {
      setTermoBusca("");
      setSelecionadoId(null);
    }
  }, [isOpen]);

  const especialistasFiltrados = useMemo(() => {
    const termo = termoBusca.trim().toLowerCase();
    const ativos = listaProfissionais.filter(
      (t) => t.status_ativo !== false,
    );

    if (!termo) return ativos;

    return ativos.filter((t) => {
      const nome = (t.nome || "").toLowerCase();
      const especialidade = (t.especialidade || "").toLowerCase();
      const crefito = (t.crefito || "").toLowerCase();
      const crp = (t.crp || "").toLowerCase();
      const conselho = (t.conselho || "").toLowerCase();
      const registro = (t.registro_profissional || "").toLowerCase();
      const email = (t.email || "").toLowerCase();

      return (
        nome.includes(termo) ||
        especialidade.includes(termo) ||
        crefito.includes(termo) ||
        crp.includes(termo) ||
        conselho.includes(termo) ||
        registro.includes(termo) ||
        email.includes(termo)
      );
    });
  }, [listaProfissionais, termoBusca]);

  const handleConfirmar = async () => {
    if (!selecionadoId || isSubmitting) return;
    await onConfirmarVinculo(selecionadoId);
  };

  const confirmarDesabilitado =
    !selecionadoId ||
    isSubmitting ||
    idsJaVinculados.includes(selecionadoId);

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(aberto) => {
        if (!aberto && !isSubmitting) {
          onClose();
        }
      }}
    >
      <DialogContent
        data-testid="modal-vincular-especialista"
        className="sm:max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl p-5 sm:p-6 lg:p-8 bg-card border border-border shadow-xl"
      >
        <DialogHeader>
          <div className="flex items-center gap-3 mb-1">
            <div className="w-10 h-10 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0">
              <UserPlus className="w-5 h-5" />
            </div>
            <div>
              <DialogTitle className="text-xl font-extrabold text-foreground-heading">
                Vincular Especialista da Clínica
              </DialogTitle>
              <DialogDescription className="text-xs font-medium text-muted-foreground mt-0.5">
                {pacienteNome
                  ? `Selecione um profissional da clínica para compartilhar o acompanhamento de ${pacienteNome}.`
                  : "Selecione um profissional da clínica para integrar a Equipe Multidisciplinar do paciente."}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Alerta de erro semântico (403 / 409) */}
        {mensagemErro && (
          <div
            role="alert"
            data-testid="alerta-erro-modal-vinculo"
            className="rounded-2xl border border-destructive/30 bg-destructive/10 p-3.5 flex items-start gap-2.5 text-destructive text-xs font-semibold"
          >
            <AlertCircle className="w-4 h-4 text-destructive shrink-0 mt-0.5" />
            <span>{mensagemErro}</span>
          </div>
        )}

        {/* Campo de busca instantânea */}
        <div className="relative mt-2">
          <Search
            className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            role="searchbox"
            value={termoBusca}
            onChange={(e) => setTermoBusca(e.target.value)}
            placeholder="Buscar por nome, especialidade ou registro (CREFITO/CRP)…"
            aria-label="Buscar especialista da clínica"
            data-testid="input-busca-especialista"
            className="w-full min-h-11 pl-10 pr-4 py-2.5 rounded-xl border border-border bg-input text-sm text-foreground font-medium placeholder:text-placeholder focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:bg-card transition-colors"
          />
        </div>

        {/* Lista de Especialistas da Clínica */}
        <div
          data-testid="lista-especialistas-disponiveis"
          className="max-h-72 overflow-y-auto space-y-2.5 pr-1 my-2"
        >
          {especialistasFiltrados.length === 0 ? (
            <div
              data-testid="busca-especialista-vazia"
              className="py-8 text-center rounded-2xl border border-dashed border-border bg-muted/40"
            >
              <Stethoscope className="w-8 h-8 text-muted-foreground/50 mx-auto mb-2" aria-hidden="true" />
              <p className="text-sm font-bold text-foreground">
                Nenhum especialista encontrado na clínica
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Verifique o termo pesquisado no filtro acima.
              </p>
            </div>
          ) : (
            especialistasFiltrados.map((terapeuta) => {
              const jaVinculado = idsJaVinculados.includes(terapeuta.id);
              const isSelecionado = selecionadoId === terapeuta.id;
              const registro = resolverRegistroProfissional(terapeuta);

              return (
                <div
                  key={terapeuta.id}
                  role="button"
                  tabIndex={jaVinculado || isSubmitting ? -1 : 0}
                  aria-disabled={jaVinculado || isSubmitting}
                  data-testid={`opcao-especialista-${terapeuta.id}`}
                  onClick={() => {
                    if (!jaVinculado && !isSubmitting) {
                      setSelecionadoId(terapeuta.id);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    if (
                      (e.key === "Enter" || e.key === " ") &&
                      !jaVinculado &&
                      !isSubmitting
                    ) {
                      e.preventDefault();
                      setSelecionadoId(terapeuta.id);
                    }
                  }}
                  className={`w-full min-h-14 text-left p-3.5 rounded-2xl border transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    jaVinculado
                      ? "border-border bg-muted/50 opacity-65 cursor-not-allowed"
                      : isSelecionado
                        ? "border-primary bg-primary/10 ring-2 ring-primary/20"
                        : "border-border bg-card hover:border-primary/50 hover:bg-muted/40"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-sm text-foreground">
                        {terapeuta.nome}
                      </span>
                      {jaVinculado && (
                        <Badge
                          data-testid={`badge-ja-vinculado-${terapeuta.id}`}
                          className="bg-muted text-muted-foreground border-none text-xs font-bold px-2 py-0.5 rounded-full"
                        >
                          Já faz parte da equipe
                        </Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-muted-foreground font-medium">
                      <span className="text-primary font-semibold flex items-center gap-1">
                        <Stethoscope className="w-3.5 h-3.5" aria-hidden="true" />
                        {terapeuta.especialidade || "Equipe Multidisciplinar"}
                      </span>
                      <span className="text-border-neutral" aria-hidden="true">•</span>
                      <span className="inline-flex items-center gap-1 font-mono text-xs text-muted-foreground">
                        <Award className="w-3 h-3 text-muted-foreground" aria-hidden="true" />
                        {registro}
                      </span>
                    </div>
                  </div>

                  {!jaVinculado && (
                    <div className="flex items-center justify-end gap-2 shrink-0">
                      <Button
                        type="button"
                        variant={isSelecionado ? "default" : "outline"}
                        size="sm"
                        disabled={isSubmitting}
                        aria-pressed={isSelecionado}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelecionadoId(terapeuta.id);
                        }}
                        className={`min-h-11 min-w-11 text-xs font-semibold rounded-xl ${
                          isSelecionado
                            ? "bg-primary text-primary-foreground"
                            : "border-primary/30 text-primary hover:bg-primary/10"
                        }`}
                      >
                        {isSelecionado ? (
                          <span className="flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Selecionado
                          </span>
                        ) : (
                          "Selecionar"
                        )}
                      </Button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <DialogFooter className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 pt-2">
          <Button
            type="button"
            variant="outline"
            disabled={isSubmitting}
            onClick={onClose}
            data-testid="btn-cancelar-vinculo"
            className="min-h-11 px-5 rounded-xl font-bold border-border text-foreground"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            disabled={confirmarDesabilitado}
            onClick={handleConfirmar}
            aria-label="Confirmar Vínculo"
            data-testid="btn-confirmar-vinculo"
            className="min-h-11 px-6 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground font-bold flex items-center gap-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                Vinculando…
              </>
            ) : (
              <>
                <UserPlus className="w-4 h-4" aria-hidden="true" />
                Confirmar Vínculo
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ModalVincularEspecialista;
