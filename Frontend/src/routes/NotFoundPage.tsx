import { Link } from "react-router-dom";
import { SearchX } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { useAuthStore } from "@/features/autenticacao";

/**
 * Página exibida para endereços que não existem. Fica fora do ProtectedRoute
 * para que funcione tanto para quem está logado quanto para visitantes.
 */
export function NotFoundPage() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const destino = isAuthenticated ? "/painel" : "/login";

  return (
    <main className="min-h-screen flex items-center justify-center bg-background px-4">
      <div className="flex max-w-md flex-col items-center gap-4 text-center">
        <SearchX className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
        <h1 className="text-2xl font-bold text-foreground-heading">
          Página não encontrada
        </h1>
        <p className="text-sm text-muted-foreground">
          O endereço que você acessou não existe ou foi movido.
        </p>
        <Button asChild className="min-h-11">
          <Link to={destino}>
            {isAuthenticated ? "Ir para o painel" : "Ir para o login"}
          </Link>
        </Button>
      </div>
    </main>
  );
}

export default NotFoundPage;
