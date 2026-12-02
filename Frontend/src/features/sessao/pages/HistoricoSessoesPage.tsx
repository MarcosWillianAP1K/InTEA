"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  Search,
  Gamepad2,
  Eye,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  Activity,
  AlertCircle,
} from "lucide-react";
import { sessaoService } from "../services/sessao.service";
import type { Sessao, FiltroSessaoDTO } from "../types/sessao.types";
import { useAuthStore } from "@/features/autenticacao/store/authStore";
import { AvatarClinico } from "@/shared/components/AvatarClinico";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Badge } from "@/shared/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { mapearErroApi, notificarErro } from "@/shared/utils/feedback";

/**
 * ============================================================================
 * PAGE: SESSION HISTORY (InTEA)
 * Displays historical sessions list with clinical filtering and pagination.
 * ============================================================================
 */
export function HistoricoSessoesPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);

  const isSuperAdmin = Boolean(
    user?.is_super_admin ||
    (user as { role?: string })?.role === "super_admin"
  );

  const [sessoes, setSessoes] = useState<Sessao[]>([]);
  const [jaCarregou, setJaCarregou] = useState(false);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [statusFiltro, setStatusFiltro] = useState<string>("todas");
  const [dataFiltro, setDataFiltro] = useState<string>("");
  const [verTodasAdmin, setVerTodasAdmin] = useState(false);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [meta, setMeta] = useState({
    total: 0,
    page: 1,
    limit: 10,
    totalPages: 0,
  });

  const carregarSessoes = useCallback(
    async (signal?: AbortSignal) => {
      try {
        setLoading(true);
        setErro(null);
        const filtros: FiltroSessaoDTO = {
          all: isSuperAdmin && verTodasAdmin ? true : undefined,
          status: statusFiltro !== "todas" ? statusFiltro : undefined,
          data: dataFiltro || undefined,
          page,
          limit,
        };

        const resposta = await sessaoService.listar(
          filtros,
          signal ? { signal } : undefined,
        );
        if (signal?.aborted) return;
        const lista = resposta.data || [];
        setSessoes(
          statusFiltro === "todas"
            ? lista.filter((s) => s.status_sessao !== "aguardando_pareamento")
            : lista,
        );
        if (resposta.meta) {
          setMeta(resposta.meta);
        }
        setJaCarregou(true);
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
        const msg = mapearErroApi(
          err,
          "Erro ao carregar histórico de sessões."
        ).mensagem;
        setErro(msg);
        notificarErro(err, {
          fallback: "Erro ao carregar histórico de sessões.",
          onRetry: () => void carregarSessoes(),
        });
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [isSuperAdmin, verTodasAdmin, statusFiltro, dataFiltro, page, limit],
  );

  // Resetar para página 1 ao alterar filtros
  useEffect(() => {
    setPage(1);
  }, [busca, statusFiltro, dataFiltro, verTodasAdmin]);

  useEffect(() => {
    const controller = new AbortController();
    void carregarSessoes(controller.signal);
    return () => {
      controller.abort();
    };
  }, [carregarSessoes]);

  // Filtragem local complementar por nome do paciente ou jogo
  const sessoesFiltradas = useMemo(() => {
    if (!busca.trim()) return sessoes;
    const termo = busca.toLowerCase();
    return sessoes.filter((s) => {
      const nomePaciente = s.paciente?.nome?.toLowerCase() || "modo livre";
      const nomeJogo = s.jogo?.nome?.toLowerCase() || "";
      const pin = s.session_token?.toLowerCase() || "";
      return (
        nomePaciente.includes(termo) ||
        nomeJogo.includes(termo) ||
        pin.includes(termo)
      );
    });
  }, [sessoes, busca]);

  /**
   * Renders color-coded status badge pill according to Figma design system tokens (Figma 79:662).
   * Status Visualization: Maps 'finalizada'/'concluida' to green, 'cancelada' to red, and pending to neutral grey.
   *
   * @param status - Raw session status string
   * @returns Formatted status badge element
   */
  function renderBadgeStatus(status: string) {
    switch (status) {
      case "finalizada":
      case "concluida":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-status-success-bg text-status-success-text shadow-xs">
            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            <span>Completo</span>
          </span>
        );
      case "cancelada":
      case "expirada":
      case "interrompida_por_queda":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-status-danger-bg text-status-danger-text shadow-xs">
            <XCircle className="h-3 w-3" aria-hidden="true" />
            <span>Falha</span>
          </span>
        );
      case "pausada":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-700 shadow-xs">
            <span>Em Pausa</span>
          </span>
        );
      case "em_andamento":
      case "conectado":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-700 shadow-xs">
            <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse" aria-hidden="true" />
            <span>Em Andamento</span>
          </span>
        );
      case "aguardando_pareamento":
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-800 border border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 shadow-xs">
            <Clock className="h-3 w-3" aria-hidden="true" />
            <span>Aguardando</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-status-neutral-bg text-status-neutral-text shadow-xs">
            <Clock className="h-3 w-3" aria-hidden="true" />
            <span>{status}</span>
          </span>
        );
    }
  }

  const carregandoInicial = loading && !jaCarregou;
  const atualizandoLista = loading && jaCarregou;

  return (
    <div className="flex flex-1 flex-col gap-6 w-full max-w-7xl mx-auto py-2 pb-12">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-card border border-border p-6 rounded-2xl shadow-xs">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Histórico de Sessões
            </h1>
            <Badge className="bg-primary/10 text-primary border-primary/20 text-xs">
              {isSuperAdmin && verTodasAdmin ? "Todas as Sessões (Admin)" : "Minhas Sessões"}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Consulte o histórico geral de intervenções clínicas, telemetrias e relatórios de sessões da instituição.
          </p>
        </div>

        {/* Toggle para Super Admin */}
        {isSuperAdmin && (
          <Button
            type="button"
            variant={verTodasAdmin ? "default" : "outline"}
            size="sm"
            onClick={() => setVerTodasAdmin(!verTodasAdmin)}
            className="min-h-11 px-4 text-xs font-semibold gap-2 cursor-pointer"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>{verTodasAdmin ? "Exibindo Todas (Global)" : "Ver Todas as Sessões (Admin)"}</span>
          </Button>
        )}
      </div>

      {/* Barra de Filtros e Busca */}
      <div className="flex flex-col md:flex-row gap-4 items-center justify-between bg-card border border-border p-4 rounded-xl shadow-xs">
        <div className="relative w-full md:w-80">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <Input
            aria-label="Buscar sessões por paciente, jogo ou PIN"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar na lista (paciente, jogo)…"
            className="pl-9 min-h-11 text-xs rounded-lg bg-background border-border"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          {/* Filtro de Status */}
          <Select value={statusFiltro} onValueChange={setStatusFiltro}>
            <SelectTrigger
              aria-label="Filtrar sessões por status"
              className="w-full sm:w-40 min-h-11 text-xs rounded-lg bg-background border-border"
            >
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todas">Todos os status</SelectItem>
              <SelectItem value="concluidas">Concluídas</SelectItem>
              <SelectItem value="pendentes">Pendentes</SelectItem>
              <SelectItem value="canceladas">Canceladas / Falha</SelectItem>
            </SelectContent>
          </Select>

          {/* Filtro por Data */}
          <div className="relative w-full sm:w-44">
            <Input
              type="date"
              aria-label="Filtrar sessões por data"
              value={dataFiltro}
              onChange={(e) => setDataFiltro(e.target.value)}
              className="min-h-11 text-xs rounded-lg bg-background border-border"
            />
          </div>

          {dataFiltro && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setDataFiltro("")}
              className="text-xs text-muted-foreground hover:text-foreground min-h-11"
            >
              Limpar data
            </Button>
          )}
        </div>
      </div>

      {/* Tabela histórico */}
      <div
        data-testid="tabela-historico-sessoes"
        aria-busy={loading}
        className={`rounded-xl border border-border bg-card shadow-xs overflow-x-auto transition-opacity ${
          atualizandoLista ? "opacity-60 pointer-events-none" : ""
        }`}
      >
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40 border-b border-border">
              <TableHead className="w-72 text-xs font-bold text-foreground">Paciente</TableHead>
              <TableHead className="text-xs font-bold text-foreground">Game</TableHead>
              <TableHead className="text-xs font-bold text-foreground">Data</TableHead>
              <TableHead className="text-xs font-bold text-foreground">Status</TableHead>
              <TableHead className="text-right text-xs font-bold text-foreground pr-6">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {carregandoInicial ? (
              Array.from({ length: 4 }).map((_, idx) => (
                <TableRow key={`skeleton-sessao-${idx}`}>
                  <TableCell className="py-4">
                    <div className="flex items-center gap-3">
                      <Skeleton className="h-8 w-8 rounded-full" />
                      <div className="space-y-1.5">
                        <Skeleton className="h-3.5 w-32 rounded" />
                        <Skeleton className="h-3 w-20 rounded" />
                      </div>
                    </div>
                  </TableCell>
                  <TableCell><Skeleton className="h-4 w-28 rounded" /></TableCell>
                  <TableCell><Skeleton className="h-4 w-24 rounded" /></TableCell>
                  <TableCell><Skeleton className="h-6 w-20 rounded-full" /></TableCell>
                  <TableCell className="text-right pr-6"><Skeleton className="h-8 w-24 rounded-lg ml-auto" /></TableCell>
                </TableRow>
              ))
            ) : erro && sessoes.length === 0 ? (
              <TableRow data-testid="historico-sessoes-error">
                <TableCell colSpan={5} className="py-10 text-center">
                  <div className="flex flex-col items-center justify-center gap-3">
                    <div className="h-10 w-10 rounded-full bg-destructive/10 text-destructive flex items-center justify-center">
                      <AlertCircle className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <p className="text-sm font-semibold text-foreground">{erro}</p>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => void carregarSessoes()}
                      className="min-h-11 px-4 text-xs font-semibold rounded-xl cursor-pointer"
                    >
                      Tentar novamente
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ) : sessoesFiltradas.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-12 text-center text-xs text-muted-foreground">
                  Nenhuma sessão localizada com os filtros selecionados.
                </TableCell>
              </TableRow>
            ) : (
              sessoesFiltradas.map((sessao) => {
                // Fallback defensivo para evitar TypeError em Modo Livre
                const nomePaciente = sessao.paciente?.nome || "Modo Livre";
                const nomeJogo = sessao.jogo?.nome || "Jogo Terapêutico";
                const dataFormatada = sessao.data_hora_inicio
                  ? new Date(sessao.data_hora_inicio).toLocaleString("pt-BR", {
                      day: "2-digit",
                      month: "2-digit",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : "Data não registrada";

                return (
                  <TableRow
                    key={sessao.id}
                    className="hover:bg-muted/30 transition-colors border-b border-border/60"
                  >
                    {/* COLUNA 1: PACIENTE */}
                    <TableCell className="py-4">
                      <div className="flex items-center gap-3">
                        <AvatarClinico nome={nomePaciente} size="sm" />
                        <div className="flex flex-col min-w-0">
                          <span className="font-semibold text-xs text-foreground truncate max-w-56">
                            {nomePaciente}
                          </span>
                          <span className="text-xs text-muted-foreground font-mono">
                            PIN: {sessao.session_token || "N/I"}
                          </span>
                        </div>
                      </div>
                    </TableCell>

                    {/* COLUNA 2: GAME */}
                    <TableCell className="py-4">
                      <div className="flex items-center gap-2">
                        <Gamepad2 className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
                        <span className="text-xs font-medium text-foreground">
                          {nomeJogo}
                        </span>
                      </div>
                    </TableCell>

                    {/* COLUNA 3: DATA */}
                    <TableCell className="text-xs text-muted-foreground font-medium tabular-nums py-4">
                      {dataFormatada}
                    </TableCell>

                    {/* COLUNA 4: STATUS */}
                    <TableCell className="py-4">
                      {renderBadgeStatus(sessao.status_sessao)}
                    </TableCell>

                    {/* COLUNA 5: AÇÕES */}
                    <TableCell className="text-right py-4 pr-6">
                      {sessao.status_sessao === "em_andamento" ||
                      sessao.status_sessao === "conectado" ||
                      sessao.status_sessao === "pausada" ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => navigate(`/sessao/${sessao.id}/monitoramento`)}
                          className="min-h-11 px-3 text-xs font-semibold gap-1.5 border-amber-400 text-amber-800 bg-amber-50 dark:bg-amber-950/30 dark:text-amber-300 dark:border-amber-700 hover:bg-amber-100 cursor-pointer"
                        >
                          <Activity className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                          <span>Cockpit</span>
                        </Button>
                      ) : sessao.status_sessao === "finalizada" ||
                        sessao.status_sessao === "concluida" ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => navigate(`/sessao/${sessao.id}/resultado`)}
                          className="min-h-11 px-3 text-xs font-semibold gap-1.5 border-primary/30 text-primary hover:bg-primary/10 hover:border-primary cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Ver Relatório</span>
                        </Button>
                      ) : (
                        <span
                          className="text-xs text-muted-foreground"
                          aria-label="Relatório indisponível"
                        >
                          —
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* Barra de Paginação */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 bg-card border border-border px-6 py-4 rounded-xl shadow-xs">
        <div className="text-xs text-muted-foreground tabular-nums">
          {meta.total === 0 ? (
            <span>Nenhuma sessão para exibir</span>
          ) : (
            <span>
              Mostrando{" "}
              <strong className="text-foreground">
                {(meta.page - 1) * meta.limit + 1}
              </strong>{" "}
              a{" "}
              <strong className="text-foreground">
                {Math.min(meta.page * meta.limit, meta.total)}
              </strong>{" "}
              de <strong className="text-foreground">{meta.total}</strong> sessões
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-4">
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">Itens por página:</span>
            <Select
              value={String(limit)}
              onValueChange={(val) => {
                setLimit(Number(val));
                setPage(1);
              }}
            >
              <SelectTrigger
                aria-label="Itens por página"
                className="w-20 min-h-11 text-xs rounded-lg bg-background border-border"
              >
                <SelectValue placeholder="10" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="10">10</SelectItem>
                <SelectItem value="25">25</SelectItem>
                <SelectItem value="50">50</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || loading}
              className="min-h-11 min-w-11 px-2.5 text-xs gap-1 border-border cursor-pointer disabled:opacity-50"
              aria-label="Página anterior"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Anterior</span>
            </Button>

            <span className="text-xs text-muted-foreground tabular-nums px-2">
              Página <strong className="text-foreground">{meta.page}</strong> de{" "}
              <strong className="text-foreground">{meta.totalPages || 1}</strong>
            </span>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => p + 1)}
              disabled={page >= meta.totalPages || meta.totalPages === 0 || loading}
              className="min-h-11 min-w-11 px-2.5 text-xs gap-1 border-border cursor-pointer disabled:opacity-50"
              aria-label="Próxima página"
            >
              <span className="hidden sm:inline">Próxima</span>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default HistoricoSessoesPage;
