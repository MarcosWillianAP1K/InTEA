import { Navigate, useLocation } from "react-router-dom";
import { useAuthStore } from "@/features/autenticacao";

/**
 * Raiz do app: quem já está autenticado vai ao painel; os demais ao login.
 * O ProtectedRoute continua validando a sessão no servidor antes de renderizar o painel.
 */
export function RedirecionarRaiz() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return <Navigate to={isAuthenticated ? "/painel" : "/login"} replace />;
}

/**
 * Redireciona um alias legado (rotas em inglês) para a rota canônica,
 * preservando query string e hash (links de recuperação de senha carregam o token ali).
 */
export function RedirecionarParaRotaCanonica({ to }: { to: string }) {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: to, search, hash }} replace />;
}
