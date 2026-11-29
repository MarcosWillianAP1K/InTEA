import { useEffect, useState, useCallback } from "react";
import { toast } from "sonner";
import type { Jogo, FiltrosJogos } from "../types";
import { jogosService } from "../services/jogos.service";
import { JogoCard } from "../components/JogoCard";
import { JogosFiltros } from "../components/JogosFiltros";
import { useSessionStore } from "@/features/sessao";
import { sessaoService } from "@/features/sessao/services/sessao.service";
import { USE_MOCK_DATA } from "@/core/api/http-client";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Cast, Copy, Check, X, AlertCircle } from "lucide-react";

const ALFABETO_PIN_MODO_LIVRE = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function gerarCodigoPareamentoSeguro(): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = (Date.now() + i * 37) % ALFABETO_PIN_MODO_LIVRE.length;
    }
  }
  const chars = Array.from(
    bytes,
    (b) => ALFABETO_PIN_MODO_LIVRE[b % ALFABETO_PIN_MODO_LIVRE.length],
  ).join("");
  return `${chars.slice(0, 3)}-${chars.slice(3, 6)}`;
}

interface SessaoModoLivreAtiva {
  jogo: Jogo;
  codigoPareamento: string;
  sessaoId?: string;
}

/**
 * Therapeutic games library page enabling therapists to browse games, filter by clinical objective,
 * launch free-play pairing sessions, or open the pre-session clinical modal.
 *
 * @returns Rendered games catalog page.
 */
export function BibliotecaJogosPage() {
  const [jogos, setJogos] = useState<Jogo[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [filtros, setFiltros] = useState<FiltrosJogos>({
    busca: "",
    objetivo: "todos",
  });
  const [sessaoLivre, setSessaoLivre] = useState<SessaoModoLivreAtiva | null>(null);
  const [iniciandoModoLivreId, setIniciandoModoLivreId] = useState<string | null>(null);
  const [copiadoLivre, setCopiadoLivre] = useState(false);

  const [objetivosCatalogo, setObjetivosCatalogo] = useState<string[]>([]);

  const abrirModalPreSessao = useSessionStore((state) => state.abrirModalPreSessao);

  const carregarJogos = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setErro(null);
      try {
        const dados = await jogosService.listar(
          filtros,
          signal ? { signal } : undefined,
        );
        if (signal?.aborted) return;
        setJogos(dados);

        const semFiltros =
          !(filtros.busca ?? "").trim() &&
          (!filtros.objetivo || filtros.objetivo === "todos");

        const extraidos = dados
          .map(
            (j) =>
              j.objetivo_clinico ||
              j.manifesto?.objetivo_clinico ||
              j.manifesto_json?.objetivo_clinico ||
              j.objetivoTerapeutico
          )
          .filter((obj): obj is string => Boolean(obj));

        if (semFiltros) {
          setObjetivosCatalogo(Array.from(new Set(extraidos)));
        } else {
          setObjetivosCatalogo((prev) =>
            prev.length === 0 && extraidos.length > 0
              ? Array.from(new Set(extraidos))
              : prev
          );
        }
      } catch (err: unknown) {
        if (
          signal?.aborted ||
          (err &&
            typeof err === "object" &&
            "isCancelledError" in err &&
            (err as { isCancelledError?: boolean }).isCancelledError)
        ) {
          return;
        }
        const msg =
          err instanceof Error && err.message
            ? err.message
            : "Erro ao carregar a biblioteca de jogos.";
        setErro(msg);
        toast.error("Erro ao carregar a biblioteca de jogos");
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [filtros],
  );

  useEffect(() => {
    const controller = new AbortController();
    void carregarJogos(controller.signal);
    return () => {
      controller.abort();
    };
  }, [carregarJogos]);

  function handleIniciarSessao(jogo: Jogo) {
    abrirModalPreSessao({
      id: jogo.id,
      titulo: jogo.titulo,
    });
    toast.info(`Configurando sessão clínica para "${jogo.titulo}"`);
  }

  async function handleModoLivre(jogo: Jogo) {
    if (iniciandoModoLivreId) return;

    setIniciandoModoLivreId(jogo.id);
    const pinInicial = gerarCodigoPareamentoSeguro();

    toast.info(
      `"${jogo.titulo}" aberto em Modo Livre (sem gravação de prontuário)`,
    );

    try {
      const sessaoCriada = await sessaoService.iniciarSessao({
        jogo_id: jogo.id,
        paciente_id: null,
        modo_sessao: "modo_livre",
        codigo_pareamento: pinInicial,
      });

      if (sessaoCriada) {
        setSessaoLivre({
          jogo,
          sessaoId: sessaoCriada.id,
          codigoPareamento: sessaoCriada.session_token || pinInicial,
        });
      } else if (USE_MOCK_DATA || import.meta.env.MODE === "test") {
        setSessaoLivre({
          jogo,
          codigoPareamento: pinInicial,
        });
      } else {
        toast.error("Não foi possível iniciar o Modo Livre no servidor.");
      }
    } catch {
      if (USE_MOCK_DATA || import.meta.env.MODE === "test") {
        setSessaoLivre({
          jogo,
          codigoPareamento: pinInicial,
        });
      } else {
        toast.error("Não foi possível iniciar o Modo Livre no servidor.");
      }
    } finally {
      setIniciandoModoLivreId(null);
    }
  }

  async function handleCopiarPinLivre() {
    if (!sessaoLivre?.codigoPareamento) return;
    try {
      await navigator.clipboard.writeText(sessaoLivre.codigoPareamento);
      setCopiadoLivre(true);
      toast.success("Código de Modo Livre copiado!");
      setTimeout(() => setCopiadoLivre(false), 2000);
    } catch {
      toast.error("Não foi possível copiar o código.");
    }
  }

  return (
    <div className="flex flex-1 flex-col gap-6 w-full mx-auto">
      {/* PAINEL DE SESSÃO EM MODO LIVRE (SEM PRONTUÁRIO) */}
      {sessaoLivre && (
        <div
          data-testid="painel-modo-livre-ativo"
          className="rounded-2xl border border-amber-300/80 bg-amber-50/70 dark:bg-amber-950/20 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs"
        >
          <div className="flex items-start gap-3.5">
            <div className="p-2.5 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 shrink-0">
              <Cast className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold text-foreground">
                  Modo Livre Ativo: {sessaoLivre.jogo.titulo}
                </h2>
                <Badge
                  variant="outline"
                  className="bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-300 text-[11px] font-semibold"
                >
                  Sem vínculo de prontuário
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Utilize o código de pareamento ao lado no tablet para explorar o jogo sem registrar métricas clínicas.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span
              data-testid="pin-modo-livre"
              className="font-mono text-base font-extrabold tracking-widest text-primary bg-card px-3.5 py-2 rounded-xl border border-border"
            >
              {sessaoLivre.codigoPareamento}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleCopiarPinLivre()}
              className="min-h-11 px-3 rounded-xl gap-1.5 text-xs font-semibold cursor-pointer"
              title="Copiar código de Modo Livre"
            >
              {copiadoLivre ? (
                <Check className="h-4 w-4 text-emerald-600" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
              <span>Copiar PIN</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="btn-fechar-modo-livre"
              onClick={() => setSessaoLivre(null)}
              className="min-h-11 px-3 rounded-xl text-xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
              title="Encerrar Modo Livre"
            >
              <X className="h-4 w-4 mr-1" />
              <span>Fechar</span>
            </Button>
          </div>
        </div>
      )}

      {/* BARRA DE FILTROS E BUSCA */}
      <JogosFiltros
        filtros={filtros}
        onFiltroBusca={(busca) => setFiltros((prev) => ({ ...prev, busca }))}
        onFiltroObjetivo={(objetivo) =>
          setFiltros((prev) => ({ ...prev, objetivo }))
        }
        objetivosDisponiveis={objetivosCatalogo}
      />

      {/* LISTA DE JOGOS */}
      {loading ? (
        <div className="flex flex-col gap-3.5">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-24 w-full animate-pulse rounded-2xl bg-muted/60 border border-border"
            />
          ))}
        </div>
      ) : erro ? (
        <div
          data-testid="biblioteca-jogos-error"
          role="alert"
          className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 py-12 px-4 text-center"
        >
          <div className="h-11 w-11 rounded-full bg-destructive/10 text-destructive flex items-center justify-center">
            <AlertCircle className="h-5 w-5" />
          </div>
          <p className="text-sm font-semibold text-foreground">{erro}</p>
          <Button
            type="button"
            variant="outline"
            onClick={() => void carregarJogos()}
            className="min-h-11 px-5 rounded-xl text-xs font-semibold cursor-pointer"
          >
            Tentar novamente
          </Button>
        </div>
      ) : jogos.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-card/50 py-16 px-4 text-center text-sm text-muted-foreground">
          <p>Nenhum jogo encontrado para os filtros selecionados.</p>
          {((filtros.busca ?? "").trim() || (filtros.objetivo && filtros.objetivo !== "todos")) && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="btn-limpar-filtros-jogos"
              onClick={() => setFiltros({ busca: "", objetivo: "todos" })}
              className="min-h-11 px-4 rounded-xl text-xs font-semibold cursor-pointer"
            >
              Limpar filtros
            </Button>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3.5">
          {jogos.map((jogo) => (
            <JogoCard
              key={jogo.id}
              jogo={jogo}
              onIniciarSessao={handleIniciarSessao}
              onModoLivre={handleModoLivre}
              isIniciandoModoLivre={iniciandoModoLivreId === jogo.id}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default BibliotecaJogosPage;
