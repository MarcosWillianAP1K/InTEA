import { http, ENDPOINTS } from "@/core/api";
import type { NotificacaoPayload } from "@/core/web.socket";

export type NotificacaoApi = NotificacaoPayload;

export const notificacaoService = {
  async listar(): Promise<NotificacaoApi[]> {
    const resposta = await http.get<{ data?: { notificacoes?: NotificacaoApi[] } }>(
      ENDPOINTS.NOTIFICACAO.BASE,
    );
    return resposta?.data?.notificacoes ?? [];
  },

  async marcarLida(id: string, lida: boolean): Promise<void> {
    await http.patch(ENDPOINTS.NOTIFICACAO.LER(id), { lida });
  },

  async marcarTodasLidas(): Promise<void> {
    await http.patch(ENDPOINTS.NOTIFICACAO.LER_TODAS, {});
  },
};
