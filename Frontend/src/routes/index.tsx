import { useEffect, useState } from "react";
import { Navigate, Outlet, Route, Routes as RouterRoutes } from "react-router-dom";
import { SidebarLayout, FocusLayout } from "@/layout";
import { LoginPage, RedefinirSenhaPage } from "@/features/autenticacao";
import { PainelPage } from "@/features/painel";
import { PacientesPage } from "@/features/paciente";
import { TodosPacientesPage } from "@/features/paciente/pages/TodosPacientesPage";
import { PerfilPacientePage } from "@/features/paciente/pages/PerfilPacientePage";
import { FormularioPacientePage } from "@/features/paciente/pages/FormularioPacientePage";
import { HistoricoPacientePage } from "@/features/paciente";
import { BibliotecaJogosPage } from "@/features/jogos";
import { CockpitSessaoPage, ResultadoSessaoPage } from "@/features/sessao";
import { HistoricoSessoesPage } from "@/features/sessao/pages/HistoricoSessoesPage";
import { SettingsPage } from "@/features/configuracoes/pages/settingsPage";
import { AuditoriaAdminPage, CadastroTerapeutaAdminPage } from "@/features/admin";
import { SuperAdminGuard } from "./admin.routes";
import { RedirecionarRaiz, RedirecionarParaRotaCanonica } from "./redirects";
import { NotFoundPage } from "./NotFoundPage";
import { useAuthStore } from "@/features/autenticacao";
import { useSessionPersistence } from "@/features/sessao/hooks/useSessionPersistence";

/**
 * Authenticated route guard.
 * Revalidates hydrated sessions against `/auth/me` before rendering protected content.
 */
export function ProtectedRoute() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const sessaoValidadaServidor = useAuthStore((s) => s.sessaoValidadaServidor);
  const carregarUsuario = useAuthStore((s) => s.carregarUsuario);
  const [validando, setValidando] = useState(
    () => isAuthenticated && !sessaoValidadaServidor,
  );
  useSessionPersistence();

  useEffect(() => {
    let ativo = true;
    if (isAuthenticated && !sessaoValidadaServidor) {
      setValidando(true);
      void carregarUsuario().finally(() => {
        if (ativo) setValidando(false);
      });
    } else {
      setValidando(false);
    }
    return () => {
      ativo = false;
    };
  }, [isAuthenticated, sessaoValidadaServidor, carregarUsuario]);

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (validando) {
    return (
      <div
        data-testid="validando-sessao-protegida"
        className="min-h-screen flex items-center justify-center bg-background text-xs text-muted-foreground"
      >
        Verificando sessão clínica...
      </div>
    );
  }

  if (!sessaoValidadaServidor) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}

/**
 * Root application router defining public authentication routes,
 * therapist protected routes, SuperAdmin-only routes, and focus-mode session views.
 *
 * @returns Configured React Router tree.
 */
export function Routes() {
  return (
    <RouterRoutes>
      {/* Porta de Entrada Principal: Login e Redirecionamento da Raiz (terapeutas são cadastrados pelo admin) */}
      <Route path="/" element={<RedirecionarRaiz />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/redefinir-senha" element={<RedefinirSenhaPage />} />
      {/* Aliases legados em inglês: redirecionam para a rota canônica em português */}
      <Route path="/reset-password" element={<RedirecionarParaRotaCanonica to="/redefinir-senha" />} />
      <Route path="/patients" element={<RedirecionarParaRotaCanonica to="/pacientes" />} />
      <Route path="/games" element={<RedirecionarParaRotaCanonica to="/jogos" />} />
      <Route path="/settings" element={<RedirecionarParaRotaCanonica to="/configuracoes" />} />

      {/* Rotas Protegidas (Requer Autenticação Ativa) */}
      <Route element={<ProtectedRoute />}>
        {/* Rotas Administrativas e de Gestão (com SidebarLayout) */}
        <Route element={<SidebarLayout />}>
          <Route path="/painel" element={<PainelPage />} />
          <Route path="/pacientes" element={<PacientesPage />} />
          <Route path="/pacientes/:id" element={<PerfilPacientePage />} />
          <Route path="/pacientes/:id/historico" element={<HistoricoPacientePage />} />
          <Route path="/jogos" element={<BibliotecaJogosPage />} />
          <Route path="/historico" element={<HistoricoSessoesPage />} />
          <Route path="/configuracoes" element={<SettingsPage />} />
        </Route>

        {/* Rotas Administrativas Exclusivas de SuperAdmin (RF07, RF08) */}
        <Route element={<SuperAdminGuard />}>
          <Route element={<SidebarLayout />}>
            <Route path="/pacientes/todos" element={<TodosPacientesPage />} />
            <Route path="/pacientes/cadastrar" element={<FormularioPacientePage />} />
            <Route path="/pacientes/:id/editar" element={<FormularioPacientePage />} />
            <Route path="/admin/auditoria" element={<AuditoriaAdminPage />} />
            <Route path="/admin/terapeutas/cadastrar" element={<CadastroTerapeutaAdminPage />} />
          </Route>
        </Route>

        {/* Rotas de Intervenção Clínica e Resultados (com FocusLayout - 100% Foco) */}
        <Route element={<FocusLayout />}>
          <Route
            path="/sessao/:id/monitoramento"
            element={<CockpitSessaoPage />}
          />
          <Route
            path="/sessao/:id/resultado"
            element={<ResultadoSessaoPage />}
          />
        </Route>
      </Route>

      {/* Fallback de rota não encontrada */}
      <Route path="*" element={<NotFoundPage />} />
    </RouterRoutes>
  );
}

export default Routes;
