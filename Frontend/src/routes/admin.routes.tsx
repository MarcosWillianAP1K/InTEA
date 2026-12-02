// ============================================================================
// ROTAS ADMINISTRATIVAS E GUARDIÃO SUPERADMIN (admin.routes.tsx)
// Proteção de rota restrita para recursos administrativos.
// Impede o acesso indevido de terapeutas comuns sem privilégio de SuperAdmin.
// ============================================================================

import { useEffect, useState, type ReactNode } from "react";
import { Navigate, Outlet, Route, Routes } from "react-router-dom";
import { useAuthStore } from "@/features/autenticacao/store/authStore";
import { AuditoriaAdminPage } from "@/features/admin/pages/AuditoriaAdminPage";
import { CadastroTerapeutaAdminPage } from "@/features/admin/pages/CadastroTerapeutaAdminPage";

export interface SuperAdminGuardProps {
  children?: ReactNode;
  redirectTo?: string;
}

/**
 * Route guard component that restricts access exclusively to users with SuperAdmin privileges.
 * Role-Based Access Control: Unauthenticated users are redirected to /login, non-admins to /painel.
 *
 * @param props - Guard properties including optional children and fallback redirect path
 * @returns Protected child components, Outlet, or Navigate redirection
 */
export function SuperAdminGuard({
  children,
  redirectTo = "/painel",
}: SuperAdminGuardProps) {
  const user = useAuthStore((s) => s.user);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const sessaoValidadaServidor = useAuthStore((s) => s.sessaoValidadaServidor);
  const carregarUsuario = useAuthStore((s) => s.carregarUsuario);
  const [validando, setValidando] = useState(
    () => isAuthenticated && !sessaoValidadaServidor,
  );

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
        data-testid="validando-permissao-admin"
        className="min-h-screen flex items-center justify-center bg-background text-xs text-muted-foreground"
      >
        Verificando permissões administrativas...
      </div>
    );
  }

  if (!sessaoValidadaServidor) {
    return <Navigate to="/login" replace />;
  }

  const isSuperAdmin = Boolean(
    user?.is_super_admin === true ||
    (user as { role?: string })?.role === "super_admin"
  );

  if (!isSuperAdmin) {
    return <Navigate to={redirectTo} replace />;
  }

  return children ? <>{children}</> : <Outlet />;
}

/**
 * Module sub-routes component for administrative features (/admin/*).
 * Administrative Layout: Wraps all admin pages inside SuperAdminGuard protection.
 *
 * @returns Administrative Routes component tree
 */
export function AdminRoutes() {
  return (
    <Routes>
      <Route element={<SuperAdminGuard />}>
        <Route path="auditoria" element={<AuditoriaAdminPage />} />
        <Route path="terapeutas/cadastrar" element={<CadastroTerapeutaAdminPage />} />
        <Route path="*" element={<Navigate to="auditoria" replace />} />
      </Route>
    </Routes>
  );
}

export default SuperAdminGuard;
