"use client";

import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  ShieldCheck,
  ShieldAlert,
  FileText,
  Users,
  Activity,
  RotateCw,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  UserPlus,
} from "lucide-react";
import { auditoriaAdminService } from "../services/auditoriaAdmin.service";
import type { EventoAuditoria, EstatisticasAuditoria } from "../types/admin.types";
import { TabelaAuditoria } from "../components/TabelaAuditoria";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { mapearErroApi } from "@/shared/utils/feedback";

/**
 * ============================================================================
 * TELA: AUDITORIA E CONFORMIDADE CLÍNICA (InTEA)
 * Rota: /admin/auditoria
 * Padrão Visual: Alinhado a PainelPage, TodosPacientesPage e HistoricoSessoesPage
 * Atores: SuperAdmin da clínica / instituição
 * ============================================================================
 */
/**
 * Administrative page view providing institutional compliance auditing.
 * SuperAdmin Dashboard: Features metric counters, audit log table, CSV/JSON export, and drawer inspection.
 *
 * @returns Administrative audit dashboard page component
 */
export function AuditoriaAdminPage() {
  const navigate = useNavigate();

  const [eventos, setEventos] = useState<EventoAuditoria[]>([]);
  const [estatisticas, setEstatisticas] = useState<EstatisticasAuditoria>({
    totalEventos: 0,
    acessosProntuario: 0,
    sessoesEIntervencoes: 0,
    alertasSeguranca: 0,
  });
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  const carregarDados = useCallback(async (signal?: AbortSignal) => {
    try {
      setLoading(true);
      setErro(null);
      const reqOpts = signal ? { signal } : undefined;
      const [respostaEventos, dadosStats] = await Promise.all([
        auditoriaAdminService.listar({ limit: 100 }, reqOpts),
        auditoriaAdminService.buscarEstatisticas(reqOpts),
      ]);
      if (signal?.aborted) return;

      setEventos(respostaEventos.data || []);
      setEstatisticas(dadosStats);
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
      console.error("[AuditoriaAdminPage] Erro ao carregar dados de auditoria:", err);
      const { mensagem } = mapearErroApi(
        err,
        "Falha ao carregar registros da trilha de auditoria.",
      );
      setErro(mensagem);
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void carregarDados(controller.signal);
    return () => {
      controller.abort();
    };
  }, [carregarDados]);

  return (
    <div className="flex flex-1 flex-col gap-6 w-full max-w-7xl mx-auto py-2 pb-12 overflow-x-hidden">
      {/* Botão de Navegação Voltar ao Painel */}
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => navigate("/painel")}
          className="min-h-11 gap-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer -ml-2 rounded-lg"
          data-testid="botao-voltar-painel"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Voltar para o Painel Principal</span>
        </Button>
      </div>

      {/* Cabeçalho Principal da Página (Figma standard 2xl card) */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-card border border-border p-6 rounded-2xl shadow-xs">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Auditoria e Conformidade Clínica
            </h1>
            <Badge className="bg-primary/10 text-primary border-primary/20 text-xs font-semibold gap-1">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Painel SuperAdmin
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-1 max-w-2xl leading-relaxed">
            Fiscalização institucional de acessos a prontuários, trilha forense imutável de
            intervenções e governança clínica em conformidade com a LGPD.
          </p>
        </div>

        {/* Ações do cabeçalho administrativo */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            type="button"
            size="sm"
            onClick={() => navigate("/admin/terapeutas/cadastrar")}
            className="min-h-11 text-xs font-semibold gap-2 rounded-xl cursor-pointer"
            data-testid="botao-cadastrar-terapeuta"
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            <span>Cadastrar terapeuta</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void carregarDados()}
            disabled={loading}
            className="min-h-11 text-xs font-semibold gap-2 border-border hover:bg-surface-alt rounded-xl cursor-pointer"
            data-testid="botao-atualizar-auditoria"
          >
            <RotateCw className={`h-3.5 w-3.5 ${loading ? "animate-spin text-primary" : ""}`} aria-hidden="true" />
            <span>Atualizar</span>
          </Button>
        </div>
      </div>

      {erro && !loading && (
        <div
          data-testid="auditoria-error-state"
          role="alert"
          className="rounded-2xl border border-destructive/30 bg-destructive/5 p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-bold text-foreground">
                Falha ao carregar trilha de auditoria
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">{erro}</p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => void carregarDados()}
            className="min-h-11 px-4 rounded-xl text-xs font-semibold cursor-pointer shrink-0"
          >
            Tentar novamente
          </Button>
        </div>
      )}

      {/* Grid de Cards de Métricas e Indicadores de Governança (Padrão PainelPage) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Total de Eventos */}
        <div className="p-5 rounded-2xl border border-border bg-card flex flex-col gap-2 shadow-xs transition-shadow hover:shadow-sm">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Total de Eventos Auditados
            </span>
            <div className="h-8 w-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center dark:bg-blue-950/40 dark:text-blue-400">
              <FileText className="h-4 w-4" aria-hidden="true" />
            </div>
          </div>
          <div className="text-3xl font-extrabold tabular-nums text-foreground">
            {loading ? <Skeleton className="h-9 w-16 rounded-md" /> : estatisticas.totalEventos}
          </div>
          <span className="text-xs text-muted-foreground flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            Trilha append-only imutável
          </span>
        </div>

        {/* Card 2: Acessos a Prontuários */}
        <div className="p-5 rounded-2xl border border-border bg-card flex flex-col gap-2 shadow-xs transition-shadow hover:shadow-sm">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Acessos a Prontuários
            </span>
            <div className="h-8 w-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center dark:bg-emerald-950/40 dark:text-emerald-400">
              <Users className="h-4 w-4" aria-hidden="true" />
            </div>
          </div>
          <div className="text-3xl font-extrabold tabular-nums text-foreground">
            {loading ? <Skeleton className="h-9 w-16 rounded-md" /> : estatisticas.acessosProntuario}
          </div>
          <span className="text-xs text-muted-foreground">
            Consultas e evoluções de pacientes
          </span>
        </div>

        {/* Card 3: Sessões & Intervenções DDA */}
        <div className="p-5 rounded-2xl border border-border bg-card flex flex-col gap-2 shadow-xs transition-shadow hover:shadow-sm">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Sessões & DDA
            </span>
            <div className="h-8 w-8 rounded-lg bg-purple-50 text-purple-600 flex items-center justify-center dark:bg-purple-950/40 dark:text-purple-400">
              <Activity className="h-4 w-4" aria-hidden="true" />
            </div>
          </div>
          <div className="text-3xl font-extrabold tabular-nums text-foreground">
            {loading ? <Skeleton className="h-9 w-16 rounded-md" /> : estatisticas.sessoesEIntervencoes}
          </div>
          <span className="text-xs text-muted-foreground">
            Pareamento, telemetria e IA em tempo real
          </span>
        </div>

        {/* Card 4: Bloqueios Preventivos (RN04) */}
        <div className="p-5 rounded-2xl border border-border bg-card flex flex-col gap-2 shadow-xs transition-shadow hover:shadow-sm">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-semibold uppercase tracking-wider">
              Bloqueios de Acesso
            </span>
            <div className="h-8 w-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center dark:bg-rose-950/40 dark:text-rose-400">
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
            </div>
          </div>
          <div className="text-3xl font-extrabold tabular-nums text-foreground">
            {loading ? <Skeleton className="h-9 w-16 rounded-md" /> : estatisticas.alertasSeguranca}
          </div>
          <span className="text-xs text-rose-600 dark:text-rose-400 font-medium">
            {estatisticas.alertasSeguranca > 0
              ? "Tentativas bloqueadas (403 Forbidden)"
              : "Nenhuma violação institucional"}
          </span>
        </div>
      </section>

      {/* Tabela Interativa de Auditoria com Busca, Filtros e Exportação */}
      <TabelaAuditoria
        eventos={eventos}
        loading={loading}
        onRecarregar={() => void carregarDados()}
      />
    </div>
  );
}

export default AuditoriaAdminPage;
