import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/shared/components/ui/button";
import { mapearErroApi } from "@/shared/utils/feedback";
import { useRelatorioExport } from "../../hooks/useRelatorioExport";
import {
  Printer,
  FileDown,
  Loader2,
  FileCheck,
  AlertCircle,
} from "lucide-react";

export interface BotaoExportarRelatorioProps {
  sessaoId?: string;
  pacienteNome?: string;
  jogoTitulo?: string;
  dadosLaudo?: unknown;
  variante?: "completo" | "compacto";
  onExportarSucesso?: (tipo: "impressao" | "json") => void;
  onExportarErro?: (erro: string) => void;
  className?: string;
}

/**
 * Action bar component for printing/exporting a clinical session report to PDF or downloading sanitized JSON.
 *
 * @param props - Session ID, patient/game metadata, variant (`completo` or `compacto`), and export callbacks.
 * @returns Rendered report export controls.
 */
export function BotaoExportarRelatorio({
  sessaoId,
  pacienteNome,
  jogoTitulo,
  dadosLaudo,
  variante = "completo",
  onExportarSucesso,
  onExportarErro,
  className = "",
}: BotaoExportarRelatorioProps) {
  const [feedbackSucesso, setFeedbackSucesso] = React.useState<string | null>(null);
  const [erroTratado, setErroTratado] = React.useState<string | null>(null);
  const [acaoEmAndamento, setAcaoEmAndamento] = React.useState<"impressao" | "json" | null>(null);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  React.useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const { isExporting, erroExportacao, imprimirRelatorio, exportarJson, limparErro } =
    useRelatorioExport({
      sessaoId,
      tituloPadrao: pacienteNome
        ? `Laudo_InTEA_${pacienteNome.replace(/\s+/g, "_")}`
        : "Laudo_Clinico_InTEA",
      onSucesso: (tipo) => {
        const msg =
          tipo === "impressao"
            ? "Preparando impressão…"
            : "Relatório JSON baixado.";
        setErroTratado(null);
        setFeedbackSucesso(msg);
        toast.success(
          tipo === "impressao"
            ? "Impressão do relatório iniciada."
            : "Dados do relatório baixados em JSON."
        );
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => setFeedbackSucesso(null), 3500);
        onExportarSucesso?.(tipo);
      },
      onErro: (erro) => {
        setFeedbackSucesso(null);
        const mensagemSegura = mapearErroApi(
          { message: erro },
          "Não foi possível exportar o relatório. Tente novamente."
        ).mensagem;
        setErroTratado(mensagemSegura);
        onExportarErro?.(mensagemSegura);
      },
    });

  const mensagemErroExibida =
    erroTratado ||
    (erroExportacao
      ? mapearErroApi(
          { message: erroExportacao },
          "Não foi possível exportar o relatório. Tente novamente."
        ).mensagem
      : null);

  const handleImprimir = async () => {
    limparErro();
    setErroTratado(null);
    setAcaoEmAndamento("impressao");
    try {
      await imprimirRelatorio();
    } finally {
      setAcaoEmAndamento(null);
    }
  };

  const handleDownloadJson = async () => {
    limparErro();
    setErroTratado(null);
    setAcaoEmAndamento("json");
    try {
      const payload = dadosLaudo ?? {
        sessaoId,
        paciente: pacienteNome ?? "Não informado",
        jogo: jogoTitulo ?? "Jogo Terapêutico",
        dataEmissao: new Date().toISOString(),
        sistema: "InTEA",
      };
      await exportarJson(
        payload,
        sessaoId ? `laudo_clinico_${sessaoId}.json` : "laudo_clinico_intea.json"
      );
    } finally {
      setAcaoEmAndamento(null);
    }
  };

  const carregandoImpressao = isExporting && acaoEmAndamento !== "json";
  const carregandoJson = isExporting && acaoEmAndamento === "json";

  if (variante === "compacto") {
    return (
      <div className={`inline-flex items-center gap-2 ${className}`}>
        <Button
          type="button"
          data-testid="botao-exportar-relatorio"
          variant="outline"
          disabled={isExporting}
          onClick={handleImprimir}
          className="min-h-11 rounded-xl font-medium flex items-center gap-2 border-border shadow-2xs hover:bg-accent cursor-pointer"
        >
          {carregandoImpressao ? (
            <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
          ) : (
            <Printer className="h-4 w-4 text-primary" aria-hidden="true" />
          )}
          <span>{carregandoImpressao ? "Gerando…" : "Imprimir Laudo"}</span>
        </Button>
      </div>
    );
  }

  return (
    <div className={`flex flex-col sm:flex-row items-stretch sm:items-center gap-2 ${className}`}>
      {/* Botão Principal: Impressão Formatada / PDF */}
      <Button
        type="button"
        data-testid="botao-exportar-relatorio"
        variant="default"
        disabled={isExporting}
        onClick={handleImprimir}
        className="min-h-11 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground font-medium flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
      >
        {carregandoImpressao ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <Printer className="h-4 w-4" aria-hidden="true" />
        )}
        <span>{carregandoImpressao ? "Processando laudo…" : "Imprimir / Exportar PDF"}</span>
      </Button>

      {/* Botão Secundário: Download dos Dados Sanitizados em JSON */}
      <Button
        type="button"
        data-testid="botao-exportar-json"
        variant="outline"
        disabled={isExporting}
        onClick={handleDownloadJson}
        className="min-h-11 rounded-xl font-medium flex items-center justify-center gap-2 border-border hover:bg-accent text-foreground transition-colors cursor-pointer"
      >
        {carregandoJson ? (
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden="true" />
        ) : (
          <FileDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        )}
        <span>{carregandoJson ? "Exportando JSON…" : "Baixar Dados (JSON)"}</span>
      </Button>

      {/* Feedback de Sucesso */}
      {feedbackSucesso && (
        <span
          data-testid="feedback-exportar-sucesso"
          role="status"
          className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1 animate-in fade-in-50 duration-200"
        >
          <FileCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {feedbackSucesso}
        </span>
      )}

      {/* Feedback de Erro */}
      {mensagemErroExibida && (
        <span
          data-testid="feedback-exportar-erro"
          role="alert"
          className="text-xs font-semibold text-destructive flex items-center gap-1 animate-in fade-in-50 duration-200"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {mensagemErroExibida}
        </span>
      )}
    </div>
  );
}
