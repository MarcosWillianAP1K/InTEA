import { useState, useEffect, useCallback, useId } from "react";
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
import { Skeleton } from "@/shared/components/ui/skeleton";
import { mapearErroApi } from "@/shared/utils/feedback";
import {
  NotebookPen,
  FileText,
  Send,
  Loader2,
  AlertCircle,
  Clock,
  UserCheck,
  RotateCcw,
  ShieldAlert,
  Pencil,
  Trash2,
  Check,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { anotacaoService } from "@/features/anotacao/services/anotacao.service";
import type { AnotacaoClinica } from "@/features/anotacao/types/anotacao.types";
import { useAuthStore } from "@/features/autenticacao/store/authStore";

/**
 * ============================================================================
 * COMPONENTE: ModalAnotacaoSessaoAtiva (Cockpit de Sessão em Tempo Real)
 * TypeScript Estrito: Sem uso de `any`
 * ============================================================================
 */

export interface ModalAnotacaoSessaoAtivaProps {
  aberto: boolean;
  onFechar: () => void;
  sessaoId: string;
  pacienteId?: string | null;
  pacienteNome?: string;
  isModoLivre?: boolean;
  onAnotacaoSalva?: (anotacao: AnotacaoClinica) => void;
}

const LIMITE_CARACTERES = 2000;
const MINIMO_CARACTERES = 3;

/**
 * Renders real-time clinical note capture modal during active session without interrupting gameplay.
 * Real-Time Documentation: Links observations directly to session UUID and author JWT.
 *
 * @param props - Modal properties including visibility state, session UUID, and submission handler
 * @returns Clinical observation modal component
 */
export function ModalAnotacaoSessaoAtiva({
  aberto,
  onFechar,
  sessaoId,
  pacienteId,
  pacienteNome = "Paciente em Atendimento",
  isModoLivre = false,
  onAnotacaoSalva,
}: ModalAnotacaoSessaoAtivaProps) {
  const textareaId = useId();
  const draftKey = `draft_anotacao_sessao_${sessaoId}`;

  // Estados locais
  const [conteudo, setConteudo] = useState("");
  const [anotacoes, setAnotacoes] = useState<AnotacaoClinica[]>([]);
  const [carregandoHistorico, setCarregandoHistorico] = useState(false);
  const [erroCarregamento, setErroCarregamento] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [erroSalvar, setErroSalvar] = useState<string | null>(null);
  const [editandoId, setEditandoId] = useState<string | null>(null);
  const [textoEdicao, setTextoEdicao] = useState("");
  const [salvandoEdicaoId, setSalvandoEdicaoId] = useState<string | null>(null);
  const [erroEdicao, setErroEdicao] = useState<string | null>(null);
  const [inativandoId, setInativandoId] = useState<string | null>(null);
  const [anotacaoParaInativar, setAnotacaoParaInativar] = useState<AnotacaoClinica | null>(null);
  const [erroInativacao, setErroInativacao] = useState<string | null>(null);

  const user = useAuthStore((s) => s.user);

  // 1. Carrega ou restaura rascunho de sessionStorage tolerante a F5 ou fechamento acidental
  useEffect(() => {
    if (!aberto) return;

    try {
      const draftSalvo = typeof window !== "undefined" ? sessionStorage.getItem(draftKey) : null;
      if (draftSalvo) {
        setConteudo(draftSalvo);
      }
    } catch {
      // sessionStorage indisponível em ambientes restritos; segue sem quebrar
    }
  }, [aberto, draftKey]);

  // 2. Busca histórico cronológico de anotações da sessão via anotacaoService
  const carregarHistoricoAnotacoes = useCallback(async () => {
    if (!sessaoId || isModoLivre) {
      setAnotacoes([]);
      return;
    }

    setCarregandoHistorico(true);
    setErroCarregamento(null);

    try {
      const historico = await anotacaoService.listarPorSessao(sessaoId);
      // Garante ordem cronológica
      const ordenado = Array.isArray(historico)
        ? [...historico].sort((a, b) => {
            const dataA = a.created_at ? new Date(a.created_at).getTime() : 0;
            const dataB = b.created_at ? new Date(b.created_at).getTime() : 0;
            return dataA - dataB;
          })
        : [];
      setAnotacoes(ordenado);
    } catch (err: unknown) {
      const msg = mapearErroApi(
        err,
        "Não foi possível carregar as anotações anteriores desta sessão."
      ).mensagem;
      setErroCarregamento(msg);
    } finally {
      setCarregandoHistorico(false);
    }
  }, [sessaoId, isModoLivre]);

  useEffect(() => {
    if (aberto) {
      void carregarHistoricoAnotacoes();
    }
  }, [aberto, carregarHistoricoAnotacoes]);

  // 3. Atualização de texto com sincronização contínua do draft em sessionStorage
  const handleAlterarConteudo = (texto: string) => {
    setConteudo(texto);
    if (erroSalvar) setErroSalvar(null);

    try {
      if (typeof window !== "undefined") {
        if (texto.trim().length > 0) {
          sessionStorage.setItem(draftKey, texto);
        } else {
          sessionStorage.removeItem(draftKey);
        }
      }
    } catch {
      // sessionStorage inacessível
    }
  };

  // 4. Submissão assíncrona da nova anotação clínica
  const handleSalvarAnotacao = async () => {
    const textoLimpo = conteudo.trim();

    // Validações de guarda (tamanho mínimo e concorrência)
    if (isModoLivre || !pacienteId) {
      toast.info("Partidas em Modo Livre não registram anotações no prontuário.");
      return;
    }

    if (textoLimpo.length < MINIMO_CARACTERES) {
      setErroSalvar(`A anotação deve conter no mínimo ${MINIMO_CARACTERES} caracteres.`);
      return;
    }

    if (isSubmitting) return;

    setIsSubmitting(true);
    setErroSalvar(null);

    try {
      const novaAnotacao = await anotacaoService.criar({
        paciente_id: pacienteId,
        sessao_id: sessaoId,
        conteudo: textoLimpo,
      });

      // Atualiza lista cronológica localmente
      setAnotacoes((prev) => [...prev, novaAnotacao]);

      // Limpa formulário e rascunho persistido
      setConteudo("");
      try {
        if (typeof window !== "undefined") {
          sessionStorage.removeItem(draftKey);
        }
      } catch {
        // sessionStorage
      }

      // Feedback sutil e não-intrusivo
      toast.success("Anotação registrada.");

      if (onAnotacaoSalva) {
        onAnotacaoSalva(novaAnotacao);
      }
    } catch (err: unknown) {
      const traduzido = mapearErroApi(
        err,
        "Erro ao registrar anotação no prontuário. Tente novamente."
      );
      const mensagemBruta = err instanceof Error ? err.message.toLowerCase() : "";
      const isForbidden =
        traduzido.status === 403 ||
        mensagemBruta.includes("403") ||
        mensagemBruta.includes("forbidden") ||
        mensagemBruta.includes("vínculo");

      if (isForbidden) {
        setErroSalvar(
          "Acesso negado: terapeuta sem vínculo ativo nesta clínica ou prontuário."
        );
      } else {
        setErroSalvar(traduzido.mensagem);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // 5. Edição inline e inativação (soft delete) pelo autor da anotação
  const handleIniciarEdicao = (item: AnotacaoClinica) => {
    setEditandoId(item.id);
    setTextoEdicao(item.conteudo);
    setErroEdicao(null);
  };

  const handleCancelarEdicao = () => {
    setEditandoId(null);
    setTextoEdicao("");
    setErroEdicao(null);
  };

  const handleSalvarEdicao = async (anotacaoId: string) => {
    const limpo = textoEdicao.trim();
    if (limpo.length < MINIMO_CARACTERES || salvandoEdicaoId) return;

    setSalvandoEdicaoId(anotacaoId);
    setErroEdicao(null);
    try {
      const atualizada = await anotacaoService.atualizar(anotacaoId, {
        conteudo: limpo,
      });
      setAnotacoes((prev) =>
        prev.map((a) =>
          a.id === anotacaoId
            ? atualizada || { ...a, conteudo: limpo, updated_at: new Date().toISOString() }
            : a,
        ),
      );
      setEditandoId(null);
      setTextoEdicao("");
      toast.success("Anotação atualizada.");
    } catch (err: unknown) {
      setErroEdicao(
        mapearErroApi(err, "Não foi possível atualizar a anotação clínica.").mensagem
      );
    } finally {
      setSalvandoEdicaoId(null);
    }
  };

  const handleSolicitarInativacao = (item: AnotacaoClinica) => {
    setErroInativacao(null);
    setAnotacaoParaInativar(item);
  };

  const handleConfirmarInativacao = async () => {
    if (!anotacaoParaInativar || inativandoId) return;
    const anotacaoId = anotacaoParaInativar.id;
    setInativandoId(anotacaoId);
    setErroInativacao(null);
    try {
      await anotacaoService.inativar(anotacaoId);
      setAnotacoes((prev) => prev.filter((a) => a.id !== anotacaoId));
      if (editandoId === anotacaoId) {
        setEditandoId(null);
        setTextoEdicao("");
        setErroEdicao(null);
      }
      setAnotacaoParaInativar(null);
      toast.success("Anotação inativada.");
    } catch (err: unknown) {
      setErroInativacao(
        mapearErroApi(err, "Não foi possível inativar a anotação clínica.").mensagem
      );
    } finally {
      setInativandoId(null);
    }
  };

  const tamanhoTexto = conteudo.trim().length;
  const textoInvalido = tamanhoTexto > 0 && tamanhoTexto < MINIMO_CARACTERES;
  const podeSalvar =
    !isModoLivre &&
    Boolean(pacienteId) &&
    tamanhoTexto >= MINIMO_CARACTERES &&
    !isSubmitting;

  return (
    <>
      <Dialog open={aberto} onOpenChange={(open) => !open && !isSubmitting && !inativandoId && onFechar()}>
        <DialogContent
          data-testid="modal-anotacao-sessao-ativa"
          className="sm:max-w-xl max-h-[90vh] p-0 gap-0 flex flex-col overflow-hidden rounded-2xl bg-card text-card-foreground border border-border shadow-2xl"
        >
          {/* Cabeçalho do Modal */}
          <div className="p-6 pb-4 border-b border-border/60">
            <DialogHeader className="gap-1.5 text-left">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 text-primary min-w-0">
                  <div className="p-2 rounded-xl bg-primary/10 text-primary shrink-0">
                    <NotebookPen className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <DialogTitle className="text-lg font-bold tracking-tight text-foreground">
                      Anotações Clínicas em Tempo Real
                    </DialogTitle>
                    <DialogDescription className="text-xs text-muted-foreground truncate">
                      Sessão Ativa: <span className="font-mono text-foreground">{sessaoId}</span>
                    </DialogDescription>
                  </div>
                </div>

                {isModoLivre ? (
                  <Badge
                    data-testid="badge-modo-livre-modal"
                    variant="outline"
                    className="bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-300 shrink-0"
                  >
                    Modo Livre
                  </Badge>
                ) : (
                  <Badge
                    data-testid="badge-paciente-modal"
                    variant="outline"
                    className="bg-primary/10 text-primary border-primary/20 max-w-44 truncate shrink-0"
                  >
                    {pacienteNome}
                  </Badge>
                )}
              </div>
            </DialogHeader>
          </div>

          {/* Corpo do Modal com Scroll Interno */}
          <div className="flex-1 overflow-y-auto p-6 flex flex-col gap-5">
            {/* Alerta de Modo Livre (RN01) */}
            {isModoLivre && (
              <div
                data-testid="alerta-modo-livre-modal"
                className="flex items-center gap-3 p-3.5 rounded-xl border border-amber-300/80 bg-amber-50/70 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200 text-xs"
              >
                <ShieldAlert className="h-5 w-5 text-amber-600 shrink-0" aria-hidden="true" />
                <span>
                  <strong>Aviso:</strong> Partidas em Modo Livre não
                  registram anotações no prontuário clínico.
                </span>
              </div>
            )}

            {/* Histórico Cronológico de Anotações Anteriores */}
            <section
              aria-label="Histórico de Anotações da Sessão"
              className="flex flex-col gap-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                  <span>Histórico da Sessão Ativa ({anotacoes.length})</span>
                </span>

                {!isModoLivre && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    data-testid="botao-recarregar-anotacoes"
                    onClick={() => void carregarHistoricoAnotacoes()}
                    disabled={carregandoHistorico}
                    className="min-h-11 px-3 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                    title="Atualizar histórico"
                  >
                    <RotateCcw
                      aria-hidden="true"
                      className={`h-3.5 w-3.5 mr-1 ${carregandoHistorico ? "animate-spin" : ""}`}
                    />
                    <span>Atualizar</span>
                  </Button>
                )}
              </div>

              {/* Estado de Carregamento: Skeleton estrutural de lista */}
              {carregandoHistorico && (
                <div
                  data-testid="carregando-anotacoes"
                  aria-busy="true"
                  aria-label="Carregando anotações anteriores da sessão"
                  className="space-y-2.5"
                >
                  {[0, 1, 2].map((idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl bg-muted/30 border border-border/60 flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Skeleton className="h-3.5 w-32 rounded" />
                        <Skeleton className="h-3.5 w-16 rounded" />
                      </div>
                      <Skeleton className="h-3.5 w-full rounded" />
                      <Skeleton className="h-3.5 w-3/4 rounded" />
                    </div>
                  ))}
                </div>
              )}

              {/* Estado de Erro no Carregamento */}
              {!carregandoHistorico && erroCarregamento && (
                <div
                  data-testid="erro-carregamento-anotacoes"
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-800 text-destructive text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{erroCarregamento}</span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void carregarHistoricoAnotacoes()}
                    className="min-h-11 px-3 text-xs bg-card cursor-pointer"
                  >
                    Tentar novamente
                  </Button>
                </div>
              )}

              {/* Estado Vazio */}
              {!carregandoHistorico && !erroCarregamento && anotacoes.length === 0 && (
                <div
                  data-testid="lista-anotacoes-vazia"
                  className="p-5 text-center rounded-xl bg-muted/20 border border-border/50 text-xs text-muted-foreground"
                >
                  <FileText className="h-6 w-6 mx-auto mb-1.5 opacity-40 text-muted-foreground" aria-hidden="true" />
                  <p>Nenhuma anotação registrada ainda nesta sessão.</p>
                  <p className="text-xs text-muted-foreground/80 mt-0.5">
                    As anotações digitadas abaixo aparecerão neste histórico cronológico.
                  </p>
                </div>
              )}

              {/* Lista Cronológica */}
              {!carregandoHistorico && !erroCarregamento && anotacoes.length > 0 && (
                <div
                  data-testid="lista-anotacoes-sessao"
                  className="max-h-56 overflow-y-auto space-y-2 pr-1"
                >
                  {anotacoes.map((item) => {
                    const autorNome =
                      item.terapeuta_nome || item.autor?.nome || "Terapeuta Responsável";
                    const dataFormatada = item.created_at
                      ? new Date(item.created_at).toLocaleTimeString("pt-BR", {
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                        })
                      : "Horário não informado";
                    const isAutor =
                      !user?.id || !item.terapeuta_id || item.terapeuta_id === user.id;
                    const estaEditando = editandoId === item.id;
                    const estaSalvandoEdicao = salvandoEdicaoId === item.id;
                    const estaInativando = inativandoId === item.id;

                    return (
                      <div
                        key={item.id}
                        data-testid={`item-anotacao-${item.id}`}
                        className="p-3 rounded-xl bg-muted/40 border border-border/70 text-xs flex flex-col gap-1.5 transition-colors"
                      >
                        <div className="flex flex-wrap items-center justify-between text-xs text-muted-foreground gap-2">
                          <span className="font-semibold text-foreground flex items-center gap-1">
                            <UserCheck className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                            <span>{autorNome}</span>
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono tabular-nums">{dataFormatada}</span>
                            {isAutor && !isModoLivre && !estaEditando && (
                              <div className="flex items-center gap-1 ml-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  data-testid={`btn-editar-anotacao-${item.id}`}
                                  onClick={() => handleIniciarEdicao(item)}
                                  disabled={Boolean(inativandoId)}
                                  className="min-h-11 px-2.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                                  title="Editar anotação"
                                >
                                  <Pencil className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
                                  <span>Editar</span>
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  data-testid={`btn-inativar-anotacao-${item.id}`}
                                  onClick={() => handleSolicitarInativacao(item)}
                                  disabled={estaInativando}
                                  className="min-h-11 px-2.5 text-xs text-destructive hover:text-destructive hover:bg-destructive/10 cursor-pointer"
                                  title="Inativar anotação"
                                >
                                  {estaInativando ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                  ) : (
                                    <>
                                      <Trash2 className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
                                      <span>Inativar</span>
                                    </>
                                  )}
                                </Button>
                              </div>
                            )}
                          </div>
                        </div>

                        {estaEditando ? (
                          <div className="flex flex-col gap-2 mt-1">
                            <textarea
                              aria-label="Editar texto da anotação clínica"
                              data-testid={`textarea-edicao-anotacao-${item.id}`}
                              rows={2}
                              maxLength={LIMITE_CARACTERES}
                              value={textoEdicao}
                              onChange={(e) => {
                                setTextoEdicao(e.target.value);
                                if (erroEdicao) setErroEdicao(null);
                              }}
                              disabled={estaSalvandoEdicao}
                              className="w-full text-xs rounded-lg border border-border bg-background p-2.5 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary resize-none"
                            />
                            {erroEdicao && (
                              <p
                                role="alert"
                                data-testid="erro-edicao-anotacao"
                                className="text-sm text-destructive flex items-center gap-1.5"
                              >
                                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                                <span>{erroEdicao}</span>
                              </p>
                            )}
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                data-testid={`btn-cancelar-edicao-${item.id}`}
                                onClick={handleCancelarEdicao}
                                disabled={estaSalvandoEdicao}
                                className="min-h-11 px-3 text-xs cursor-pointer"
                              >
                                <X className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
                                <span>Cancelar</span>
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                data-testid={`btn-salvar-edicao-${item.id}`}
                                onClick={() => void handleSalvarEdicao(item.id)}
                                disabled={
                                  estaSalvandoEdicao ||
                                  textoEdicao.trim().length < MINIMO_CARACTERES
                                }
                                className="min-h-11 px-3 text-xs cursor-pointer"
                              >
                                {estaSalvandoEdicao ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" aria-hidden="true" />
                                ) : (
                                  <Check className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
                                )}
                                <span>{estaSalvandoEdicao ? "Salvando…" : "Salvar edição"}</span>
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <p className="text-xs text-foreground/90 whitespace-pre-wrap wrap-break-word leading-relaxed">
                            {item.conteudo}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Seção de Redação de Nova Anotação */}
            <section
              aria-label="Registrar Nova Anotação"
              className="flex flex-col gap-2 pt-2 border-t border-border/60"
            >
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor={textareaId}
                  className="text-xs font-semibold text-foreground flex items-center gap-1.5"
                >
                  <FileText className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                  <span>Nova Observação Clínica:</span>
                </label>
                <span
                  data-testid="contador-caracteres-modal"
                  className={`text-xs tabular-nums ${
                    conteudo.length > LIMITE_CARACTERES * 0.9
                      ? "text-amber-600 font-bold"
                      : "text-muted-foreground"
                  }`}
                >
                  {conteudo.length} / {LIMITE_CARACTERES} caracteres
                </span>
              </div>

              <textarea
                id={textareaId}
                data-testid="textarea-anotacao-sessao"
                rows={3}
                maxLength={LIMITE_CARACTERES}
                disabled={isModoLivre || isSubmitting}
                value={conteudo}
                onChange={(e) => handleAlterarConteudo(e.target.value)}
                placeholder={
                  isModoLivre
                    ? "Modo Livre: anotações no prontuário indisponíveis."
                    : "Registre aqui a reação imediata do paciente, desatenção, regulação sensorial ou condutas em tempo real…"
                }
                className="w-full text-xs rounded-xl border border-border bg-background p-3 text-foreground placeholder:text-muted-foreground/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors resize-none disabled:opacity-50 disabled:bg-muted/30"
              />

              {/* Aviso de validação de tamanho mínimo */}
              {textoInvalido && (
                <p
                  data-testid="aviso-validacao-tamanho"
                  className="text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1"
                >
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>A anotação deve conter no mínimo {MINIMO_CARACTERES} caracteres.</span>
                </p>
              )}

              {/* Mensagem de Erro Inline na Submissão */}
              {erroSalvar && (
                <div
                  data-testid="erro-salvar-anotacao"
                  role="alert"
                  className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-800 text-destructive text-sm flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{erroSalvar}</span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void handleSalvarAnotacao()}
                    className="min-h-11 px-3 text-xs bg-card cursor-pointer"
                  >
                    Tentar novamente
                  </Button>
                </div>
              )}
            </section>
          </div>

          {/* Rodapé do Modal */}
          <DialogFooter className="bg-muted/30 border-t border-border px-6 py-3.5 flex flex-row items-center justify-between gap-3 w-full">
            <Button
              type="button"
              variant="outline"
              disabled={isSubmitting}
              onClick={onFechar}
              className="text-xs font-semibold px-4 min-h-11 rounded-xl"
            >
              Fechar
            </Button>

            <Button
              type="button"
              data-testid="botao-salvar-anotacao-modal"
              variant="default"
              disabled={!podeSalvar}
              onClick={() => void handleSalvarAnotacao()}
              className="flex items-center gap-2 text-xs font-semibold px-5 rounded-xl shadow-xs cursor-pointer min-h-11"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>Salvando…</span>
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Registrar Anotação</span>
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Diálogo de Confirmação para Inativar Anotação Clínica */}
      <Dialog
        open={Boolean(anotacaoParaInativar)}
        onOpenChange={(open) => {
          if (!open && !inativandoId) {
            setAnotacaoParaInativar(null);
            setErroInativacao(null);
          }
        }}
      >
        <DialogContent
          data-testid="dialog-confirmar-inativar-anotacao"
          className="sm:max-w-md rounded-2xl bg-card text-card-foreground border border-border"
        >
          <DialogHeader className="text-left gap-1.5">
            <DialogTitle className="text-base font-bold text-foreground">
              Inativar anotação clínica
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Esta anotação será removida da visualização ativa da sessão, mas o registro permanece preservado no histórico de auditoria clínica.
            </DialogDescription>
          </DialogHeader>

          {erroInativacao && (
            <p
              role="alert"
              data-testid="erro-inativar-anotacao"
              className="text-sm text-destructive flex items-center gap-1.5"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{erroInativacao}</span>
            </p>
          )}

          <DialogFooter className="flex flex-row items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              data-testid="btn-cancelar-inativar-anotacao"
              disabled={Boolean(inativandoId)}
              onClick={() => {
                setAnotacaoParaInativar(null);
                setErroInativacao(null);
              }}
              className="min-h-11 px-4 text-xs rounded-xl cursor-pointer"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              data-testid="btn-confirmar-inativar-anotacao"
              disabled={Boolean(inativandoId)}
              onClick={() => void handleConfirmarInativacao()}
              className="min-h-11 px-4 text-xs rounded-xl flex items-center gap-2 cursor-pointer"
            >
              {inativandoId ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>Inativando…</span>
                </>
              ) : (
                <span>Inativar anotação</span>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export default ModalAnotacaoSessaoAtiva;