import type { ReactNode } from "react";
import { Outlet, useNavigate } from "react-router-dom";
import { Button } from "@/shared/components/ui/button";
import { ArrowLeft, Shield } from "lucide-react";
import { ErrorBoundary } from "@/shared/components/ErrorBoundary";

export interface FocusLayoutProps {
  children?: ReactNode;
  titulo?: string;
  subtitulo?: string;
  onVoltar?: () => void;
  showTopbar?: boolean;
}

/**
 * Distraction-free layout component for clinical focus mode views such as live session cockpit and reports.
 *
 * @param props - Component properties including optional title, subtitle, back handler, and topbar toggle.
 * @returns Focus layout wrapper containing an error boundary and routed content.
 */
export function FocusLayout({
  children,
  titulo,
  subtitulo,
  onVoltar,
  showTopbar = false,
}: FocusLayoutProps) {
  const navigate = useNavigate();

  const handleVoltar = () => {
    if (onVoltar) {
      onVoltar();
    } else {
      navigate("/jogos");
    }
  };

  return (
    <div
      data-testid="focus-layout"
      className="min-h-screen bg-background text-foreground flex flex-col w-full"
    >
      {showTopbar && (
        <header className="border-b border-border bg-card/60 backdrop-blur-md sticky top-0 z-20 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleVoltar}
              className="min-h-11 rounded-xl text-xs gap-1.5 hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Voltar</span>
            </Button>
            {titulo && (
              <div className="flex flex-col">
                <span className="text-sm font-bold text-foreground">{titulo}</span>
                {subtitulo && (
                  <span className="text-xs text-muted-foreground">{subtitulo}</span>
                )}
              </div>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-2xs font-mono font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800 flex items-center gap-1">
              <Shield className="h-3 w-3" />
              Modo Foco Clínico
            </span>
          </div>
        </header>
      )}
      <div className="flex flex-1 flex-col w-full">
        <ErrorBoundary>
          {children ?? <Outlet />}
        </ErrorBoundary>
      </div>
    </div>
  );
}

export default FocusLayout;
