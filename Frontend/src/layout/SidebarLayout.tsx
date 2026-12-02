import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Outlet } from "react-router-dom";
import { Bell } from "lucide-react";
import { AppSidebar } from "./components/app-sidebar";
import { NavUser } from "./components/nav-user";
import { OverlayNotificacoes } from "./components/OverlayNotificacoes";
import { useNotificacoes } from "@/features/notificacoes/hooks/useNotificacoes";
import {
  SidebarProvider,
  SidebarInset,
  SidebarTrigger,
} from "@/shared/components/ui/sidebar";
import { ErrorBoundary } from "@/shared/components/ErrorBoundary";
import { useAuthStore } from "@/features/autenticacao/store/authStore";
import { useSessionStore } from "@/features/sessao/store/sessionStore";
import { ModalPreSessao } from "@/features/sessao/components/ModalPreSessao";

export interface SidebarLayoutProps {
  children?: ReactNode;
  terapeutaNome?: string;
}

/**
 * Primary authenticated application shell providing navigation sidebar, header, notifications, and pre-session modal.
 *
 * @param props - Layout properties including optional children and fallback therapist display name.
 * @returns Sidebar layout shell wrapping the main page outlet.
 */
export function SidebarLayout({
  children,
  terapeutaNome,
}: SidebarLayoutProps) {
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const sessaoValidadaServidor = useAuthStore((s) => s.sessaoValidadaServidor);
  const carregarUsuario = useAuthStore((s) => s.carregarUsuario);
  const abrirModalPreSessao = useSessionStore((s) => s.abrirModalPreSessao);
  const [notificacoesAbertas, setNotificacoesAbertas] = useState(false);
  const { notificacoes, naoLidas, permissao, pedirPermissao, alternarLeitura, marcarTodasLidas } =
    useNotificacoes();
  const sinoButtonRef = useRef<HTMLButtonElement | null>(null);

  const fecharNotificacoes = useCallback(() => {
    setNotificacoesAbertas(false);
    sinoButtonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (isAuthenticated && (!sessaoValidadaServidor || !user || !user.nome)) {
      void carregarUsuario();
    }
  }, [isAuthenticated, sessaoValidadaServidor, user, carregarUsuario]);

  const nomeExibicao = user?.nome || terapeutaNome || "Dr. Hermeson Alves";

  return (
    <SidebarProvider>
      <AppSidebar onCreateNewChat={() => abrirModalPreSessao()} />
      <SidebarInset className="min-h-svh max-h-svh overflow-x-hidden flex flex-row">
        <div className="flex flex-1 flex-col min-w-0 overflow-x-hidden">
          <header className="flex flex-row justify-between items-center gap-2 sm:gap-4 px-4 sm:px-6 py-3.5 w-full bg-background border-b border-border transition-colors shrink-0 relative">
            {/* Lado Esquerdo: SidebarTrigger + Divisor + Saudação */}
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <SidebarTrigger className="-ml-1 min-h-11 min-w-11 shrink-0" />
              <div
                className="h-5 w-px bg-border shrink-0"
                aria-hidden="true"
              />
              <h1 className="text-lg sm:text-[20px] md:text-[24px] font-bold text-primary leading-tight tracking-tight truncate">
                Olá, {nomeExibicao}
              </h1>
            </div>

            {/* Lado Direito: Notificações + Perfil do Terapeuta */}
            <div className="flex flex-row items-center gap-2 sm:gap-4 md:gap-6 shrink-0 relative">
              <div className="relative">
                <button
                  ref={sinoButtonRef}
                  type="button"
                  aria-label={
                    naoLidas > 0
                      ? `Notificações (${naoLidas} não lidas)`
                      : "Notificações"
                  }
                  aria-expanded={notificacoesAbertas}
                  onClick={() => setNotificacoesAbertas((prev) => !prev)}
                  className="relative flex items-center justify-center min-h-11 min-w-11 p-2.5 rounded-full hover:bg-surface-alt text-foreground transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Bell className="w-5 h-5" aria-hidden="true" />
                  {naoLidas > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 right-1.5 min-w-4 h-4 px-1 rounded-full bg-destructive text-destructive-foreground text-2xs font-bold flex items-center justify-center tabular-nums"
                    >
                      {naoLidas}
                    </span>
                  )}
                </button>
                <OverlayNotificacoes
                  aberto={notificacoesAbertas}
                  onFechar={fecharNotificacoes}
                  notificacoes={notificacoes}
                  permissao={permissao}
                  onPedirPermissao={pedirPermissao}
                  onAlternarLeitura={alternarLeitura}
                  onMarcarTodasLidas={marcarTodasLidas}
                />
              </div>

              <NavUser
                user={
                  terapeutaNome && !user
                    ? { name: terapeutaNome }
                    : undefined
                }
              />
            </div>
          </header>

          <main className="relative flex flex-1 min-h-0 flex-col overflow-y-auto overflow-x-hidden p-4 sm:p-6">
            <ErrorBoundary>
              {children ?? <Outlet />}
            </ErrorBoundary>
          </main>
        </div>
      </SidebarInset>

      {/* Modal Pré-Sessão global disponível para toda a aplicação */}
      <ModalPreSessao />
    </SidebarProvider>
  );
}

export default SidebarLayout;
