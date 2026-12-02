import React, { useEffect } from "react";
import { Bell, BellRing, CheckCheck, Clock, FileText, ShieldAlert, Sparkles, UserCheck } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import type { NotificacaoPayload } from "@/core/web.socket";
import type { PermissaoNavegador } from "@/features/notificacoes/hooks/useNotificacoes";

interface OverlayNotificacoesProps {
  aberto: boolean;
  onFechar: () => void;
  notificacoes: NotificacaoPayload[];
  permissao: PermissaoNavegador;
  onPedirPermissao: () => void;
  onAlternarLeitura: (id: string) => void;
  onMarcarTodasLidas: () => void;
}

const formatadorRelativo = new Intl.RelativeTimeFormat("pt-BR", { numeric: "auto" });

function formatarData(iso: string): string {
  const minutos = Math.round((new Date(iso).getTime() - Date.now()) / 60_000);
  if (Math.abs(minutos) < 60) return formatadorRelativo.format(minutos, "minute");
  const horas = Math.round(minutos / 60);
  if (Math.abs(horas) < 24) return formatadorRelativo.format(horas, "hour");
  return new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

/**
 * Notification popover panel listing the therapist's alerts with read-state toggling
 * and an opt-in button for browser notifications.
 */
export const OverlayNotificacoes: React.FC<OverlayNotificacoesProps> = ({
  aberto,
  onFechar,
  notificacoes,
  permissao,
  onPedirPermissao,
  onAlternarLeitura,
  onMarcarTodasLidas,
}) => {
  const naoLidas = notificacoes.filter((n) => !n.lida).length;

  useEffect(() => {
    if (!aberto) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onFechar();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [aberto, onFechar]);

  if (!aberto) return null;

  const obterIconeTipo = (tipo: string) => {
    if (tipo === "alerta") return <ShieldAlert className="h-4 w-4 text-amber-500" aria-hidden="true" />;
    if (tipo === "perfil_atualizado") return <UserCheck className="h-4 w-4 text-emerald-500" aria-hidden="true" />;
    if (tipo.startsWith("relatorio")) return <FileText className="h-4 w-4 text-primary" aria-hidden="true" />;
    if (tipo.startsWith("sessao")) return <Clock className="h-4 w-4 text-indigo-500" aria-hidden="true" />;
    return <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />;
  };

  return (
    <>
      {/* Backdrop transparente para clique fora */}
      <button
        type="button"
        aria-label="Fechar notificações"
        className="fixed inset-0 z-40 cursor-default"
        onClick={onFechar}
      />

      {/* Caixa de Notificações */}
      <div
        role="dialog"
        aria-label="Notificações"
        className={cn(
          "absolute right-0 top-12 z-50 w-96 max-w-[calc(100vw-2rem)]",
          "rounded-2xl border border-primary/30 bg-popover text-popover-foreground",
          "shadow-2xl shadow-primary/10 overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        )}
      >
        {/* Cabeçalho */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-muted/50">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="font-semibold text-sm text-foreground">
              Notificações
            </h2>
            {naoLidas > 0 && (
              <span className="px-1.5 py-0.5 text-xs font-semibold tabular-nums rounded-full bg-primary text-primary-foreground">
                {naoLidas}
              </span>
            )}
          </div>
          {naoLidas > 0 && (
            <button
              type="button"
              onClick={onMarcarTodasLidas}
              className="min-h-11 px-2 text-xs text-primary hover:text-primary-hover font-medium flex items-center gap-1 transition-colors cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Marcar lidas
            </button>
          )}
        </div>

        {permissao === "default" && (
          <button
            type="button"
            onClick={onPedirPermissao}
            className="w-full min-h-11 px-4 py-2 text-left text-xs text-primary font-medium flex items-center gap-2 border-b border-border bg-primary/5 hover:bg-primary/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
            Ativar avisos do navegador
          </button>
        )}

        {/* Lista de Notificações */}
        <div className="max-h-95 overflow-y-auto overscroll-contain divide-y divide-border">
          {notificacoes.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              Nenhuma notificação no momento.
            </div>
          ) : (
            notificacoes.map((item) => (
              <button
                type="button"
                key={item.id}
                onClick={() => onAlternarLeitura(item.id)}
                className={cn(
                  "w-full p-3.5 text-left transition-colors cursor-pointer flex gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                  item.lida
                    ? "bg-transparent opacity-75 hover:bg-muted/50"
                    : "bg-primary/5 hover:bg-primary/10"
                )}
              >
                <div className="mt-0.5 p-1.5 rounded-lg bg-card shadow-sm border border-border h-fit">
                  {obterIconeTipo(item.tipo)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <p className="text-xs font-semibold text-foreground truncate">
                      {item.titulo}
                    </p>
                    {!item.lida && (
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 rounded-full bg-primary shrink-0"
                      />
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                    {item.mensagem}
                  </p>
                  <span className="text-xs text-muted-foreground mt-1 block">
                    {formatarData(item.created_at)}
                  </span>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </>
  );
};
