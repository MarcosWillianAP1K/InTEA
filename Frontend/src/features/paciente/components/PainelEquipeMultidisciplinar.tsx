// ============================================================================
// COMPONENTE: PAINEL DA EQUIPE MULTIDISCIPLINAR DO PACIENTE
// Conformidade: Seção 7.7 do PDF
// Nomenclatura clínica obrigatória: "Equipe Multidisciplinar" / "Especialistas Vinculados"
// ============================================================================

import React, { useState } from "react";
import {
  Users,
  UserPlus,
  UserMinus,
  ShieldCheck,
  Stethoscope,
  AlertCircle,
  RefreshCw,
  Loader2,
  Award,
} from "lucide-react";
import { AvatarClinico } from "@/shared/components/AvatarClinico";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Skeleton } from "@/shared/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { mapearErroApi } from "@/shared/utils/feedback";
import type { EspecialistaVinculado } from "../types/paciente.types";

export type EspecialistaEquipeItem = EspecialistaVinculado;

export interface PainelEquipeMultidisciplinarProps {
  /** List of specialists linked to the patient's multidisciplinary team. */
  especialistas: EspecialistaVinculado[];
  /** Authenticated specialist UUID used to highlight the current user badge. */
  usuarioLogadoId?: string | null;
  /** Whether the authenticated user holds SuperAdmin privileges. */
  isSuperAdmin?: boolean;
  /** Explicit UUID of the lead responsible therapist for the patient. */
  terapeutaResponsavelId?: string | null;
  /** Asynchronous loading indicator rendering skeleton placeholders. */
  loading?: boolean;
  /** Error message shown when fetching team links fails. */
  erro?: string | null;
  /** ID of the specialist currently being unlinked (prevents double clicks). */
  removendoId?: string | null;
  /** Callback invoked to open the clinic specialist linkage modal. */
  onAbrirModalVincular?: () => void;
  /** Callback triggered when confirming removal of a linked specialist. */
  onDesvincularEspecialista?: (terapeutaId: string) => void | Promise<void>;
  /** Optional retry callback on network failure. */
  onRetry?: () => void;
  /** Additional CSS class names. */
  className?: string;
}

/**
 * Panel displaying the patient's multidisciplinary team of linked specialists,
 * highlighting the lead therapist and allowing authorized linkage or unlinking.
 *
 * @param props - Linked specialists list, loading/error states, and team management callbacks.
 * @returns Rendered multidisciplinary team panel.
 */
export const PainelEquipeMultidisciplinar: React.FC<
  PainelEquipeMultidisciplinarProps
> = ({
  especialistas,
  usuarioLogadoId,
  isSuperAdmin = false,
  terapeutaResponsavelId,
  loading = false,
  erro = null,
  removendoId = null,
  onAbrirModalVincular,
  onDesvincularEspecialista,
  onRetry,
  className = "",
}) => {
  const [especialistaAlvo, setEspecialistaAlvo] =
    useState<EspecialistaVinculado | null>(null);
  const [confirmandoDesvinculo, setConfirmandoDesvinculo] = useState(false);
  const [erroDesvincular, setErroDesvincular] = useState<string | null>(null);

  const isUnicoEspecialista = especialistas.length <= 1;

  const liderEncontrado = especialistas.find(
    (esp) =>
      (esp as { eh_responsavel?: boolean }).eh_responsavel === true ||
      esp.papel_equipe === "Especialista Responsável" ||
      esp.papel_equipe === "Terapeuta Responsável",
  );

  const liderId =
    terapeutaResponsavelId ||
    (liderEncontrado
      ? (liderEncontrado as { terapeuta_id?: string }).terapeuta_id ||
        liderEncontrado.id
      : (especialistas[0] as { terapeuta_id?: string } | undefined)
          ?.terapeuta_id ||
        especialistas[0]?.id ||
        null);

  const idEfetivoLogado = usuarioLogadoId ?? null;
  const isLiderLogado =
    Boolean(idEfetivoLogado && liderId && idEfetivoLogado === liderId) ||
    (especialistas.length === 0 && Boolean(idEfetivoLogado));
  const podeGerenciarEquipe = isSuperAdmin || isLiderLogado;

  const estaRemovendoNoDialogo =
    confirmandoDesvinculo ||
    Boolean(especialistaAlvo && removendoId === especialistaAlvo.id);

  const handleConfirmarDesvinculo = async () => {
    if (!especialistaAlvo || estaRemovendoNoDialogo) return;
    setConfirmandoDesvinculo(true);
    setErroDesvincular(null);
    try {
      await onDesvincularEspecialista?.(especialistaAlvo.id);
      setEspecialistaAlvo(null);
    } catch (err) {
      const { mensagem } = mapearErroApi(
        err,
        "Não foi possível desvincular o especialista da equipe.",
      );
      setErroDesvincular(mensagem);
    } finally {
      setConfirmandoDesvinculo(false);
    }
  };

  return (
    <section
      aria-label="Equipe Especialista"
      data-testid="painel-equipe-multidisciplinar"
      className={`bg-card rounded-3xl p-4 sm:p-6 lg:p-8 shadow-sm border border-border ${className}`.trim()}
    >
      {/* Cabeçalho da Seção */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0">
            <Users className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-extrabold text-foreground-heading">
              Equipe Especialista
            </h2>
            <Badge className="bg-primary/10 text-primary border border-primary/20 font-bold text-xs px-2.5 py-0.5 rounded-full tabular-nums">
              {especialistas.length}{" "}
              {especialistas.length === 1 ? "especialista" : "especialistas"}
            </Badge>
          </div>
        </div>

        {podeGerenciarEquipe && (
          <Button
            type="button"
            onClick={() => onAbrirModalVincular?.()}
            data-testid="btn-abrir-modal-vincular"
            className="min-h-11 px-5 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground font-bold shadow-sm flex items-center gap-2 shrink-0 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" aria-hidden="true" />
            <span data-testid="btn-adicionar-especialista">Adicionar Especialista</span>
          </Button>
        )}
      </div>

      {/* 1. Estado de Carregamento (Skeleton Loader) */}
      {loading && (
        <div
          role="status"
          aria-busy="true"
          data-testid="painel-equipe-skeleton"
          className="grid grid-cols-1 md:grid-cols-2 gap-4"
        >
          <span className="sr-only">Carregando membros da equipe…</span>
          {[1, 2].map((item) => (
            <div
              key={item}
              className="flex items-center justify-between gap-4 p-4 rounded-2xl border border-border bg-muted/40 animate-pulse"
            >
              <div className="flex items-center gap-3.5 flex-1">
                <Skeleton className="w-12 h-12 rounded-2xl shrink-0 bg-muted" />
                <div className="space-y-2 flex-1">
                  <Skeleton className="h-4 w-44 rounded-md bg-muted" />
                  <Skeleton className="h-3.5 w-32 rounded-md bg-muted" />
                </div>
              </div>
              <Skeleton className="h-11 w-28 rounded-xl shrink-0 bg-muted" />
            </div>
          ))}
        </div>
      )}

      {/* 2. Estado de Erro */}
      {!loading && erro && (
        <div
          role="alert"
          data-testid="painel-equipe-error"
          className="rounded-2xl border border-destructive/30 bg-destructive/10 p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-destructive shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold text-destructive">
                Não foi possível carregar os Especialistas Vinculados
              </p>
              <p className="text-xs font-medium text-destructive/90 mt-0.5">{erro}</p>
            </div>
          </div>
          {onRetry && (
            <Button
              type="button"
              variant="outline"
              onClick={onRetry}
              data-testid="btn-retentar-equipe"
              className="min-h-11 border-destructive/30 bg-card text-destructive hover:bg-destructive/10 font-bold rounded-xl px-4 shrink-0 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4 mr-2" aria-hidden="true" />
              Tentar Novamente
            </Button>
          )}
        </div>
      )}

      {/* 3. Estado Vazio (Empty State) */}
      {!loading && !erro && especialistas.length === 0 && (
        <div
          data-testid="painel-equipe-empty"
          className="rounded-2xl border border-dashed border-border bg-muted/40 p-8 text-center"
        >
          <Stethoscope className="w-10 h-10 text-muted-foreground/50 mx-auto mb-2.5" aria-hidden="true" />
          <p className="text-sm font-bold text-foreground">
            Nenhum especialista vinculado a este prontuário no momento.
          </p>
          <p className="text-xs text-muted-foreground mt-1 max-w-md mx-auto">
            Adicione profissionais da clínica (Terapia Ocupacional, Psicologia,
            Fonoaudiologia, Psicopedagogia) para compor a Equipe
            Multidisciplinar do paciente.
          </p>
        </div>
      )}

      {/* 4. Estado de Sucesso (Lista de Cards de Especialistas) */}
      {!loading && !erro && especialistas.length > 0 && (
        <div
          data-testid="painel-equipe-lista"
          className="grid grid-cols-1 md:grid-cols-2 gap-4"
        >
          {especialistas.map((esp) => {
            const terapeutaAlvoId =
              (esp as { terapeuta_id?: string }).terapeuta_id || esp.id;
            const isUsuarioLogado =
              Boolean(idEfetivoLogado) && terapeutaAlvoId === idEfetivoLogado;
            const isLiderCard = Boolean(
              liderId && (terapeutaAlvoId === liderId || esp.id === liderId),
            );
            const registroExibicao =
              esp.registro_profissional ||
              esp.crefito ||
              esp.crp ||
              "Registro institucional ativo";
            const especialidadeExibicao =
              esp.especialidade || "Equipe Especialista";
            const isRemovendoEste = removendoId === esp.id;
            const desabilitado = isUnicoEspecialista || Boolean(removendoId);

            return (
              <div
                key={esp.id}
                data-testid={`card-especialista-${esp.id}`}
                className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl border transition-colors ${
                  isUsuarioLogado
                    ? "border-primary/30 bg-primary/5"
                    : "border-border bg-muted/40 hover:border-border-neutral"
                }`}
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <AvatarClinico
                    nome={esp.nome}
                    size="md"
                    shape="rounded"
                    className={`w-12 h-12 rounded-2xl text-sm shrink-0 ${
                      isUsuarioLogado
                        ? "bg-primary text-primary-foreground shadow-sm border-transparent"
                        : "bg-card border border-border text-primary"
                    }`}
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-foreground text-sm truncate">
                        {esp.nome}
                      </span>
                      {isLiderCard && (
                        <Badge
                          data-testid={`badge-lider-equipe-${esp.id}`}
                          className="bg-amber-100 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-800 text-xs font-bold px-2 py-0.5 rounded-full"
                        >
                          Responsável (Líder)
                        </Badge>
                      )}
                      {isUsuarioLogado && (
                        <Badge
                          data-testid={`badge-voce-logado-${esp.id}`}
                          className="bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 text-xs font-bold px-2 py-0.5 rounded-full flex items-center gap-1"
                        >
                          <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                          <span data-testid="badge-voce-logado">Você (Logado)</span>
                        </Badge>
                      )}
                    </div>

                    <p className="text-xs font-semibold text-primary mt-1 flex items-center gap-1.5">
                      <Stethoscope className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{especialidadeExibicao}</span>
                    </p>

                    <div className="flex flex-wrap items-center gap-2 mt-1.5 text-xs text-muted-foreground font-medium">
                      <span className="inline-flex items-center gap-1 bg-card px-2 py-0.5 rounded-md border border-border text-muted-foreground font-mono text-xs">
                        <Award className="w-3 h-3 text-muted-foreground" aria-hidden="true" />
                        {registroExibicao}
                      </span>
                      {esp.email && (
                        <span className="truncate text-muted-foreground">
                          {esp.email}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Botão de Desvincular (exclusivo do Líder da equipe ou SuperAdmin) */}
                {podeGerenciarEquipe && (
                  <div className="flex items-center justify-end shrink-0">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={desabilitado}
                      title={
                        isUnicoEspecialista
                          ? "O paciente deve possuir ao menos 1 especialista vinculado"
                          : `Remover vínculo de ${esp.nome}`
                      }
                      aria-label={`Desvincular ${esp.nome}`}
                      onClick={() => {
                        if (!desabilitado) {
                          setErroDesvincular(null);
                          setEspecialistaAlvo(esp);
                        }
                      }}
                      data-testid={`btn-desvincular-${esp.id}`}
                      className={`min-h-11 px-3.5 rounded-xl font-bold text-xs flex items-center gap-1.5 cursor-pointer ${
                        desabilitado
                          ? "border-border text-muted-foreground bg-muted cursor-not-allowed opacity-70"
                          : "border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive bg-card"
                      }`}
                    >
                      {isRemovendoEste ? (
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <UserMinus className="w-4 h-4" aria-hidden="true" />
                      )}
                      <span>{isRemovendoEste ? "Removendo…" : "Desvincular"}</span>
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Diálogo de confirmação para desvincular especialista */}
      <Dialog
        open={Boolean(especialistaAlvo)}
        onOpenChange={(aberto) => {
          if (!aberto && !estaRemovendoNoDialogo) {
            setEspecialistaAlvo(null);
            setErroDesvincular(null);
          }
        }}
      >
        <DialogContent
          data-testid="dialog-confirmar-desvincular"
          className="sm:max-w-md rounded-2xl bg-card border border-border"
        >
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-foreground">
              Desvincular especialista?
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {especialistaAlvo
                ? `Remover ${especialistaAlvo.nome} da equipe multidisciplinar deste paciente? As sessões e anotações já registradas serão mantidas no prontuário.`
                : ""}
            </DialogDescription>
          </DialogHeader>

          {erroDesvincular && (
            <p
              role="alert"
              data-testid="erro-desvincular-dialog"
              className="text-sm text-destructive rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2"
            >
              {erroDesvincular}
            </p>
          )}

          <DialogFooter className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={estaRemovendoNoDialogo}
              onClick={() => {
                setEspecialistaAlvo(null);
                setErroDesvincular(null);
              }}
              data-testid="btn-cancelar-desvincular"
              className="min-h-11 px-4 rounded-xl text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={estaRemovendoNoDialogo}
              onClick={() => void handleConfirmarDesvinculo()}
              data-testid="btn-confirmar-desvincular"
              className="min-h-11 px-4 rounded-xl text-xs font-semibold flex items-center gap-2 cursor-pointer"
            >
              {estaRemovendoNoDialogo ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Desvinculando…</span>
                </>
              ) : (
                <span>Desvincular especialista</span>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
};

export default PainelEquipeMultidisciplinar;
