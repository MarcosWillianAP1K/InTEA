import { useCallback, useEffect, useState } from "react";
import { SessionSocketManager, type NotificacaoPayload } from "@/core/web.socket";
import { useAuthStore } from "@/features/autenticacao/store/authStore";
import { notificacaoService } from "../services/notificacao.service";

export type PermissaoNavegador = NotificationPermission | "indisponivel";

function lerPermissao(): PermissaoNavegador {
  return typeof Notification === "undefined" ? "indisponivel" : Notification.permission;
}

/**
 * Notificações do terapeuta: carrega o histórico, recebe novas pelo WebSocket e,
 * com a permissão concedida, avisa pelo navegador quando a aba está em segundo plano.
 */
export function useNotificacoes() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [notificacoes, setNotificacoes] = useState<NotificacaoPayload[]>([]);
  const [permissao, setPermissao] = useState<PermissaoNavegador>(lerPermissao);

  useEffect(() => {
    if (!isAuthenticated) return;
    let ativo = true;
    notificacaoService
      .listar()
      .then((lista) => {
        if (!ativo) return;
        // Mantém o que chegou ao vivo durante o carregamento.
        setNotificacoes((atuais) => [
          ...atuais,
          ...lista.filter((n) => !atuais.some((a) => a.id === n.id)),
        ]);
      })
      .catch(() => undefined);

    const manager = SessionSocketManager.getInstance();
    manager.conectar();
    const cancelar = manager.onNotificacao((nova) => {
      setNotificacoes((atuais) => (atuais.some((n) => n.id === nova.id) ? atuais : [nova, ...atuais]));
      if (lerPermissao() === "granted" && document.hidden) {
        new Notification(nova.titulo, { body: nova.mensagem, tag: nova.id });
      }
    });
    return () => {
      ativo = false;
      cancelar();
    };
  }, [isAuthenticated]);

  const alternarLeitura = useCallback((id: string) => {
    setNotificacoes((atuais) => {
      const alvo = atuais.find((n) => n.id === id);
      if (!alvo) return atuais;
      void notificacaoService.marcarLida(id, !alvo.lida).catch(() => undefined);
      return atuais.map((n) => (n.id === id ? { ...n, lida: !n.lida } : n));
    });
  }, []);

  const marcarTodasLidas = useCallback(() => {
    setNotificacoes((atuais) => atuais.map((n) => ({ ...n, lida: true })));
    void notificacaoService.marcarTodasLidas().catch(() => undefined);
  }, []);

  /** Precisa rodar dentro de um clique: navegadores ignoram o pedido fora de gesto do usuário. */
  const pedirPermissao = useCallback(async () => {
    if (typeof Notification === "undefined") return;
    setPermissao(await Notification.requestPermission());
  }, []);

  return {
    notificacoes,
    naoLidas: notificacoes.filter((n) => !n.lida).length,
    permissao,
    pedirPermissao,
    alternarLeitura,
    marcarTodasLidas,
  };
}
