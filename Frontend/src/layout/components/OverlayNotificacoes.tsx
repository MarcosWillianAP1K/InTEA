import React, { useEffect, useState } from "react";
import { Bell, CheckCheck, Clock, ShieldAlert, Sparkles, UserCheck } from "lucide-react";
import { cn } from "@/shared/lib/utils";

export interface NotificacaoItem {
  id: string;
  titulo: string;
  mensagem: string;
  data: string;
  lida: boolean;
  tipo: "alerta" | "sistema" | "sessao" | "paciente";
}

const NOTIFICACOES_INICIAIS: NotificacaoItem[] = [
  {
    id: "notif-1",
    titulo: "Sessão Concluída com Sucesso",
    mensagem: "O paciente Lucas Pereira finalizou a sessão no jogo Aventura das Cores com 92% de engajamento.",
    data: "Há 15 minutos",
    lida: false,
    tipo: "sessao",
  },
  {
    id: "notif-2",
    titulo: "Adaptação DDA Recomendada",
    mensagem: "O motor de IA sugere aumentar o tempo de resposta nas atividades de pareamento sensorial.",
    data: "Há 2 horas",
    lida: false,
    tipo: "sistema",
  },
  {
    id: "notif-3",
    titulo: "Atualização de Prontuário",
    mensagem: "Nova anotação clínica registrada para a paciente Sofia Martins.",
    data: "Ontem às 16:40",
    lida: true,
    tipo: "paciente",
  },
  {
    id: "notif-4",
    titulo: "Alerta de Dispositivo",
    mensagem: "O tablet de intervenção apresentou nível de bateria abaixo de 20%.",
    data: "18 Out 11:20",
    lida: true,
    tipo: "alerta",
  },
];

interface OverlayNotificacoesProps {
  aberto: boolean;
  onFechar: () => void;
  onNaoLidasChange?: (naoLidas: number) => void;
}

/**
 * Notification popover panel displaying clinical, session, and device alerts with read-state toggling.
 *
 * @param props - Overlay visibility flag, close callback, and optional unread count listener.
 * @returns Rendered notification popover, or `null` when closed.
 */
export const OverlayNotificacoes: React.FC<OverlayNotificacoesProps> = ({
  aberto,
  onFechar,
  onNaoLidasChange,
}) => {
  const [notificacoes, setNotificacoes] = useState<NotificacaoItem[]>(NOTIFICACOES_INICIAIS);

  const naoLidas = notificacoes.filter((n) => !n.lida).length;

  useEffect(() => {
    onNaoLidasChange?.(naoLidas);
  }, [naoLidas, onNaoLidasChange]);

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

  const marcarTodasComoLidas = () => {
    setNotificacoes((prev) => prev.map((n) => ({ ...n, lida: true })));
  };

  const alternarLeitura = (id: string) => {
    setNotificacoes((prev) =>
      prev.map((n) => (n.id === id ? { ...n, lida: !n.lida } : n))
    );
  };

  const obterIconeTipo = (tipo: NotificacaoItem["tipo"]) => {
    switch (tipo) {
      case "alerta":
        return <ShieldAlert className="h-4 w-4 text-amber-500" aria-hidden="true" />;
      case "sistema":
        return <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />;
      case "paciente":
        return <UserCheck className="h-4 w-4 text-emerald-500" aria-hidden="true" />;
      case "sessao":
      default:
        return <Clock className="h-4 w-4 text-indigo-500" aria-hidden="true" />;
    }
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
              onClick={marcarTodasComoLidas}
              className="min-h-11 px-2 text-xs text-primary hover:text-primary-hover font-medium flex items-center gap-1 transition-colors cursor-pointer rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Marcar lidas
            </button>
          )}
        </div>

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
                onClick={() => alternarLeitura(item.id)}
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
                    {item.data}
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
