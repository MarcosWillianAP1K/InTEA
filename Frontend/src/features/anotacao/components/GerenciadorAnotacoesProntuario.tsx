import { useState, useEffect, useCallback, useMemo, type FormEvent } from "react";
import type {
  AnotacaoClinica,
  CriarAnotacaoDTO,
  FiltroAnotacaoDTO,
} from "../types/anotacao.types";
import { anotacaoService } from "../services/anotacao.service";
import { CardAnotacaoClinica } from "./CardAnotacaoClinica";
import { useAnotacaoDraft } from "../hooks/useAnotacaoDraft";
import { FiltrosAnotacoesClinicas } from "./FiltrosAnotacoesClinicas";
import { useAuthStore } from "@/features/autenticacao/store/authStore";
import { Button } from "@/shared/components/ui/button";
import { mapearErroApi } from "@/shared/utils/feedback";
import { toast } from "sonner";
import {
  PlusCircle,
  AlertCircle,
  RotateCcw,
  Send,
  Loader2,
  FolderOpen,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

const ITENS_POR_PAGINA = 4;

export interface GerenciadorAnotacoesProntuarioProps {
  pacienteId: string;
  usuarioLogadoId?: string;
  sessaoId?: string;
  somenteLeitura?: boolean;
  className?: string;
}

/**
 * ============================================================================
 * COMPONENTE: GerenciadorAnotacoesProntuario
 * TypeScript Estrito: Sem uso de `any`
 * ============================================================================
 */
/**
 * Longitudinal clinical notes manager for patient medical records with chronological timeline.
 * Medical Record Management: Provides search, author filtering, and soft-delete/reactivation.
 *
 * @param props - Component properties with patient UUID and authorization context
 * @returns Medical record notes management dashboard component
 */
export function GerenciadorAnotacoesProntuario({
  pacienteId,
  usuarioLogadoId,
  sessaoId,
  somenteLeitura = false,
  className = "",
}: GerenciadorAnotacoesProntuarioProps) {
  const authUser = useAuthStore((s) => s.user);

  // Identificação do terapeuta logado com fallback seguro
  const idTerapeutaFinal = useMemo(() => {
    if (usuarioLogadoId) return usuarioLogadoId;
    if (authUser?.id) return authUser.id;
    if (typeof window !== "undefined") {
      try {
        const stored =
          window.localStorage?.getItem("usuario_id") ||
          window.sessionStorage?.getItem("usuario_id");
        if (stored) return stored;
      } catch {
        // Ignora erros de acesso a storage em ambientes restritos/testes
      }
    }
    // Fallback padrão homologado (Dr. Marcos Terapeuta)
    return "a9849163-613f-4492-90cf-89985902d16e";
  }, [usuarioLogadoId, authUser?.id]);

  const [anotacoes, setAnotacoes] = useState<AnotacaoClinica[]>([]);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [erro, setErro] = useState<string | null>(null);
  const [erroCriacao, setErroCriacao] = useState<string | null>(null);
  const [paginaAtual, setPaginaAtual] = useState<number>(1);

  const [filtros, setFiltros] = useState<FiltroAnotacaoDTO>({
    paciente_id: pacienteId,
    incluirInativos: false,
  });

  // Auto-Save Local de Rascunho com debounce de 500ms
  const {
    draft: novoTexto,
    setDraft: setNovoTexto,
    hasRestoredDraft,
    isSavingDraft,
    clearDraft,
    discardDraft,
  } = useAnotacaoDraft(pacienteId, sessaoId);

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const limiteCaracteres = 2000;

  // Carrega listagem de anotações do paciente
  const carregarAnotacoes = useCallback(async () => {
    if (!pacienteId) {
      setAnotacoes([]);
      setCarregando(false);
      return;
    }

    setCarregando(true);
    setErro(null);

    try {
      const dados = await anotacaoService.listarPorPaciente(pacienteId, {
        ...filtros,
        paciente_id: pacienteId,
      });
      setAnotacoes(dados);
    } catch (err) {
      const { mensagem } = mapearErroApi(
        err,
        "Não foi possível carregar as anotações clínicas do paciente.",
      );
      setErro(mensagem);
    } finally {
      setCarregando(false);
    }
  }, [pacienteId, filtros]);

  useEffect(() => {
    void carregarAnotacoes();
  }, [carregarAnotacoes]);

  // Lista dinâmica de autores disponíveis para filtro
  const autoresDisponiveis = useMemo(() => {
    const mapa = new Map<string, string>();
    anotacoes.forEach((a) => {
      if (a.terapeuta_id) {
        const nome =
          a.autor?.nome || a.terapeuta_nome || `Terapeuta (${a.terapeuta_id.slice(0, 8)})`;
        mapa.set(a.terapeuta_id, nome);
      }
    });
    return Array.from(mapa.entries()).map(([id, nome]) => ({ id, nome }));
  }, [anotacoes]);

  // Filtragem defensiva no client-side para assegurar precisão em modo mock/offline
  const anotacoesFiltradas = useMemo(() => {
    return anotacoes.filter((a) => {
      // Filtro de inativos
      const isDeletada = a.soft_delete === true || a.status_ativo === false;
      if (!filtros.incluirInativos && isDeletada) return false;

      // Filtro por termo de busca
      if (filtros.busca && filtros.busca.trim()) {
        const termo = filtros.busca.toLowerCase().trim();
        const noConteudo = a.conteudo.toLowerCase().includes(termo);
        const noAutor = (a.autor?.nome || a.terapeuta_nome || "")
          .toLowerCase()
          .includes(termo);
        if (!noConteudo && !noAutor) return false;
      }

      // Filtro por origem (Gerais vs Sessão)
      if (filtros.somenteSemSessao === true && a.sessao_id) {
        return false;
      }
      if (filtros.somenteSemSessao === false && !a.sessao_id) {
        return false;
      }

      // Filtro por autor
      if (filtros.terapeutaId && a.terapeuta_id !== filtros.terapeutaId) {
        return false;
      }

      // Filtro por intervalo de datas
      if (filtros.dataInicio && a.created_at) {
        const tInicio = new Date(filtros.dataInicio).getTime();
        if (new Date(a.created_at).getTime() < tInicio) return false;
      }
      if (filtros.dataFim && a.created_at) {
        const tFim = new Date(filtros.dataFim).getTime() + 86400000; // Final do dia selecionado
        if (new Date(a.created_at).getTime() > tFim) return false;
      }

      return true;
    });
  }, [anotacoes, filtros]);

  const totalItens = anotacoesFiltradas.length;
  const totalPaginas = Math.ceil(totalItens / ITENS_POR_PAGINA) || 1;
  const indiceInicio = (paginaAtual - 1) * ITENS_POR_PAGINA;
  const indiceFim = indiceInicio + ITENS_POR_PAGINA;
  const anotacoesPaginadas = useMemo(
    () => anotacoesFiltradas.slice(indiceInicio, indiceFim),
    [anotacoesFiltradas, indiceInicio, indiceFim],
  );
  const itemInicioExibido = totalItens === 0 ? 0 : indiceInicio + 1;
  const itemFimExibido = Math.min(indiceFim, totalItens);

  useEffect(() => {
    if (paginaAtual > totalPaginas) {
      setPaginaAtual(1);
    }
  }, [paginaAtual, totalPaginas]);

  // Submissão de nova anotação clínica
  async function handleCriarAnotacao(e: FormEvent) {
    e.preventDefault();
    if (isSubmitting || somenteLeitura || !novoTexto.trim() || !pacienteId) return;

    setIsSubmitting(true);
    setErroCriacao(null);

    const dto: CriarAnotacaoDTO = {
      paciente_id: pacienteId,
      sessao_id: sessaoId || null,
      conteudo: novoTexto.trim(),
      terapeuta_id: usuarioLogadoId || authUser?.id || undefined,
    };

    try {
      const novaAnotacao = await anotacaoService.criar(dto);
      clearDraft();
      setAnotacoes((prev) => [novaAnotacao, ...prev]);
      setPaginaAtual(1);
      toast.success("Anotação salva no prontuário.");
    } catch (err) {
      const { mensagem } = mapearErroApi(
        err,
        "Não foi possível salvar a anotação clínica. Tente novamente.",
      );
      setErroCriacao(mensagem);
    } finally {
      setIsSubmitting(false);
    }
  }

  // Atualização inline (PATCH) — erro relançado para exibição inline no Card
  async function handleAtualizarAnotacao(id: string, novoConteudo: string) {
    setIsSubmitting(true);
    try {
      const atualizada = await anotacaoService.atualizar(id, {
        conteudo: novoConteudo,
      });
      if (atualizada) {
        setAnotacoes((prev) =>
          prev.map((item) => (item.id === id ? { ...item, ...atualizada } : item)),
        );
      }
      toast.success("Anotação atualizada.");
    } finally {
      setIsSubmitting(false);
    }
  }

  // Inativação lógica (soft delete) — erro relançado para exibição inline no Card
  async function handleInativarAnotacao(id: string) {
    setIsSubmitting(true);
    try {
      await anotacaoService.inativar(id);
      setAnotacoes((prev) =>
        prev.map((item) =>
          item.id === id
            ? { ...item, soft_delete: true, status_ativo: false }
            : item,
        ),
      );
      toast.success("Anotação inativada.");
    } finally {
      setIsSubmitting(false);
    }
  }

  const atualizandoLista = carregando && anotacoes.length > 0;
  const caracteresRestantes = Math.max(0, limiteCaracteres - novoTexto.length);

  return (
    <section
      data-testid="gerenciador-anotacoes-prontuario"
      className={`flex flex-col gap-5 ${className}`}
    >
      {/* Formulário de Nova Anotação Clínica */}
      {!somenteLeitura && (
        <form
          onSubmit={handleCriarAnotacao}
          data-testid="form-nova-anotacao"
          className="rounded-2xl border border-border bg-card p-5 shadow-xs flex flex-col gap-3"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-primary font-bold text-sm">
              <PlusCircle className="h-4 w-4" aria-hidden="true" />
              <span>Nova Anotação Clínica</span>
            </div>
            {sessaoId ? (
              <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-md">
                Vinculada à sessão atual
              </span>
            ) : (
              <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-md">
                Prontuário geral
              </span>
            )}
          </div>

          {/* Badge Informativo de Rascunho Restaurado */}
          {hasRestoredDraft && (
            <div
              data-testid="badge-rascunho-restaurado"
              className="flex items-center justify-between px-3 py-1 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20 text-xs font-medium"
            >
              <div className="flex items-center gap-1.5">
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Rascunho restaurado</span>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={discardDraft}
                className="min-h-11 px-3 text-xs underline text-amber-800 dark:text-amber-300 hover:text-amber-900 dark:hover:text-amber-200 cursor-pointer"
                data-testid="botao-descartar-rascunho"
              >
                Descartar rascunho
              </Button>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="nova-anotacao-textarea" className="sr-only">
              Conteúdo da anotação clínica
            </label>
            <textarea
              id="nova-anotacao-textarea"
              data-testid="textarea-nova-anotacao"
              placeholder="Descreva a evolução comportamental, respostas a estímulos, foco atencional ou observações clínicas do paciente…"
              value={novoTexto}
              onChange={(e) => {
                setNovoTexto(e.target.value);
                if (erroCriacao) setErroCriacao(null);
              }}
              maxLength={limiteCaracteres}
              rows={3}
              disabled={isSubmitting}
              aria-invalid={Boolean(erroCriacao) || undefined}
              className="w-full rounded-xl border border-input bg-background p-3.5 text-sm text-foreground ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 resize-y"
            />
            <div className="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
              <span data-testid="caracteres-restantes">
                {caracteresRestantes} caracteres restantes
              </span>
              <span data-testid="contador-caracteres">
                {novoTexto.length}/{limiteCaracteres}
              </span>
            </div>
          </div>

          {erroCriacao && (
            <p
              role="alert"
              data-testid="erro-criar-anotacao"
              className="text-sm text-destructive"
            >
              {erroCriacao}
            </p>
          )}

          <div className="flex items-center justify-between pt-1">
            <div className="flex items-center gap-2">
              {isSavingDraft && (
                <span
                  data-testid="indicador-salvando-rascunho"
                  className="text-xs text-muted-foreground italic flex items-center gap-1"
                >
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  Salvando rascunho…
                </span>
              )}
            </div>
            <Button
              type="submit"
              disabled={isSubmitting || !novoTexto.trim()}
              className="min-h-11 min-w-11 px-5 font-semibold cursor-pointer"
              data-testid="botao-salvar-nova-anotacao"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" aria-hidden="true" />
                  Salvando no Prontuário…
                </>
              ) : (
                <>
                  <Send className="h-4 w-4 mr-2" aria-hidden="true" />
                  Salvar Anotação
                </>
              )}
            </Button>
          </div>
        </form>
      )}

      {/* Barra de Filtros Longitudinais */}
      <FiltrosAnotacoesClinicas
        filtros={filtros}
        onFiltrosChange={(novosFiltros) => {
          setFiltros(novosFiltros);
          setPaginaAtual(1);
        }}
        autoresDisponiveis={autoresDisponiveis}
        desabilitado={carregando}
      />

      {/* 1. SKELETON LOADER */}
      {carregando && anotacoes.length === 0 && (
        <div
          data-testid="anotacoes-skeleton"
          role="status"
          aria-busy="true"
          className="flex flex-col gap-3.5"
          aria-label="Carregando anotações clínicas"
        >
          <span className="sr-only">Carregando anotações clínicas…</span>
          {[1, 2, 3].map((item) => (
            <div
              key={item}
              className="rounded-2xl border border-border bg-card p-5 animate-pulse flex flex-col gap-3 shadow-xs"
            >
              <div className="flex items-center justify-between border-b border-border/50 pb-3">
                <div className="flex items-center gap-3">
                  <div className="h-11 w-11 rounded-xl bg-muted" />
                  <div className="flex flex-col gap-1.5">
                    <div className="h-4 w-36 rounded bg-muted" />
                    <div className="h-3 w-24 rounded bg-muted" />
                  </div>
                </div>
                <div className="h-6 w-24 rounded-full bg-muted" />
              </div>
              <div className="flex flex-col gap-2 py-2">
                <div className="h-4 w-full rounded bg-muted" />
                <div className="h-4 w-5/6 rounded bg-muted" />
                <div className="h-4 w-3/4 rounded bg-muted" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 2. ERROR STATE COM RETRY */}
      {erro && !carregando && (
        <div
          role="alert"
          data-testid="anotacoes-error"
          className="rounded-2xl border border-destructive/30 bg-destructive/5 p-6 text-center flex flex-col items-center gap-3 shadow-xs"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-destructive/15 text-destructive">
            <AlertCircle className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="flex flex-col gap-1">
            <h3 className="font-bold text-sm text-destructive">
              Falha ao Carregar Anotações
            </h3>
            <p className="text-xs text-muted-foreground max-w-md">{erro}</p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void carregarAnotacoes()}
            className="min-h-11 min-w-11 px-4 cursor-pointer mt-1"
            data-testid="botao-retry-anotacoes"
          >
            <RotateCcw className="h-4 w-4 mr-2" aria-hidden="true" />
            Tentar Novamente
          </Button>
        </div>
      )}

      {/* 3. EMPTY STATE */}
      {!carregando && !erro && anotacoesFiltradas.length === 0 && (
        <div
          data-testid="anotacoes-empty"
          className="rounded-2xl border border-dashed border-border bg-card/40 p-8 text-center flex flex-col items-center gap-3 shadow-xs"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
            <FolderOpen className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="flex flex-col gap-1">
            <h3 className="font-bold text-sm text-foreground">
              Nenhuma anotação encontrada
            </h3>
            <p className="text-xs text-muted-foreground max-w-sm">
              Não há anotações registradas para este paciente ou correspondentes aos filtros aplicados.
            </p>
          </div>
        </div>
      )}

      {/* 4. SUCCESS STATE (Lista de Anotações Paginada) */}
      {(!carregando || atualizandoLista) && !erro && anotacoesFiltradas.length > 0 && (
        <div
          aria-busy={atualizandoLista || undefined}
          className={`flex flex-col gap-4 transition-opacity ${
            atualizandoLista ? "opacity-60" : ""
          }`}
        >
          <div
            data-testid="anotacoes-lista"
            className="flex flex-col gap-3.5"
          >
            {anotacoesPaginadas.map((anotacao) => (
              <CardAnotacaoClinica
                key={anotacao.id}
                anotacao={anotacao}
                usuarioLogadoId={idTerapeutaFinal}
                onAtualizar={handleAtualizarAnotacao}
                onInativar={handleInativarAnotacao}
                isSubmitting={isSubmitting}
              />
            ))}
          </div>

          <div
            data-testid="controles-paginacao-anotacoes"
            className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-border/60"
          >
            <span
              data-testid="indicador-itens-paginacao"
              className="text-xs font-medium text-muted-foreground tabular-nums"
            >
              Exibindo {itemInicioExibido}–{itemFimExibido} de {totalItens} anotações
            </span>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={paginaAtual <= 1 || isSubmitting}
                onClick={() => setPaginaAtual((p) => Math.max(1, p - 1))}
                data-testid="botao-pagina-anterior"
                className="min-h-11 min-w-11 px-3.5 font-semibold text-xs flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                <span>Anterior</span>
              </Button>

              <span
                data-testid="indicador-pagina-atual"
                className="text-xs font-bold text-foreground px-2 tabular-nums"
              >
                Página {paginaAtual} de {totalPaginas}
              </span>

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={paginaAtual >= totalPaginas || isSubmitting}
                onClick={() =>
                  setPaginaAtual((p) => Math.min(totalPaginas, p + 1))
                }
                data-testid="botao-pagina-proxima"
                className="min-h-11 min-w-11 px-3.5 font-semibold text-xs flex items-center gap-1 cursor-pointer"
              >
                <span>Próximo</span>
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default GerenciadorAnotacoesProntuario;
