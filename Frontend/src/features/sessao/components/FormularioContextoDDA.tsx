import {
  Brain,
  VolumeX,
  Sun,
  TimerOff,
  AlertTriangle,
  EyeOff,
  Smartphone,
  Target,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Skeleton } from "@/shared/components/ui/skeleton";

export interface FormularioContextoDDAProps {
  nivelEstresse: number;
  onNivelEstresseChange: (n: number) => void;
  gatilhosAtivos: string[];
  onToggleGatilho: (g: string) => void;
  objetivoClinico?: string;
  onObjetivoClinicoChange?: (obj: string) => void;
  gatilhosDisponiveis?: string[];
  objetivosDisponiveis?: string[];
  nomeJogo?: string;
  carregandoCapacidades?: boolean;
  usarFallback?: boolean;
  onToggleFallback?: (val: boolean) => void;
  desabilitado?: boolean;
  className?: string;
}

// O backend e o jogo só aceitam o código; o nome é o rótulo da tela.
export const GATILHOS_CATALOGADOS = [
  { codigo: "som_alto", nome: "Som Alto", icone: VolumeX, descricao: "Efeitos sonoros estridentes ou repentinos" },
  { codigo: "luz_piscante", nome: "Luz Intensa", icone: Sun, descricao: "Flashes brilhantes ou saturação visual excessiva" },
  { codigo: "pressao_tempo", nome: "Pressão de Tempo", icone: TimerOff, descricao: "Contadores regressivos acelerados" },
  { codigo: "mudanca_brusca", nome: "Mudança Brusca", icone: AlertTriangle, descricao: "Transições repentinas de cenário ou mecânica" },
  { codigo: "estimulo_visual_excessivo", nome: "Estímulo Visual Excessivo", icone: EyeOff, descricao: "Múltiplos elementos simultâneos na tela" },
  { codigo: "vibracao", nome: "Vibração / Háptica", icone: Smartphone, descricao: "Feedback háptico contínuo ou vigoroso" },
] as const;

export const OBJETIVOS_CLINICOS = [
  { codigo: "foco_atencional", rotulo: "Foco atencional", descricao: "Sustentação e alternância de atenção" },
  { codigo: "regulacao_emocional", rotulo: "Regulação emocional", descricao: "Tolerância à frustração e autorregulação" },
  { codigo: "coordenacao_motora", rotulo: "Coordenação motora", descricao: "Destreza fina, ritmo e tempo de resposta" },
  { codigo: "interacao_social", rotulo: "Interação social", descricao: "Engajamento, trocas de turno e cooperação" },
  { codigo: "desenvolvimento_linguagem", rotulo: "Desenvolvimento de linguagem", descricao: "Reconhecimento léxico e intenção comunicativa" },
  { codigo: "simulacao_rotina", rotulo: "Simulação de rotina", descricao: "Sequenciamento de etapas e previsibilidade cotidiana" },
  { codigo: "atividades_vida_diaria", rotulo: "Atividades de vida diária", descricao: "Autonomia em tarefas funcionais do dia a dia" },
  { codigo: "integracao_sensorial", rotulo: "Integração sensorial", descricao: "Processamento e modulação de estímulos sensoriais" },
] as const;

export const CODIGOS_GATILHOS_CATALOGADOS: readonly string[] = GATILHOS_CATALOGADOS.map(
  (g) => g.codigo,
);

export const CODIGOS_OBJETIVOS_CATALOGADOS: readonly string[] = OBJETIVOS_CLINICOS.map(
  (o) => o.codigo,
);

// ============================================================================
// COMPONENTE: FormularioContextoDDA
// Referência visual: Figura 5 e Figura 11
// TypeScript Estrito: Sem uso de `any`
// ============================================================================
/**
 * Renders Dynamic Difficulty Adjustment (DDA) calibration form for pre-session configuration.
 * Clinical Calibration: Binds initial stress scale (1-5), sensory triggers, and clinical objectives.
 *
 * @param props - Form properties containing current calibration parameters and update callbacks
 * @returns DDA context configuration form component
 */
export function FormularioContextoDDA({
  nivelEstresse,
  onNivelEstresseChange,
  gatilhosAtivos,
  onToggleGatilho,
  objetivoClinico = "foco_atencional",
  onObjetivoClinicoChange,
  gatilhosDisponiveis,
  objetivosDisponiveis,
  nomeJogo,
  carregandoCapacidades = false,
  usarFallback = false,
  onToggleFallback,
  desabilitado = false,
  className = "",
}: FormularioContextoDDAProps) {
  const camposDesabilitados = desabilitado || usarFallback;

  const gatilhosFiltrados =
    gatilhosDisponiveis === undefined
      ? GATILHOS_CATALOGADOS
      : GATILHOS_CATALOGADOS.filter((g) => gatilhosDisponiveis.includes(g.codigo));

  const objetivosFiltrados =
    objetivosDisponiveis === undefined
      ? OBJETIVOS_CLINICOS
      : OBJETIVOS_CLINICOS.filter((o) => objetivosDisponiveis.includes(o.codigo));

  const codigosGatilhosFiltrados = new Set<string>(gatilhosFiltrados.map((g) => g.codigo));
  const totalGatilhosSelecionados = gatilhosAtivos.filter((g) =>
    codigosGatilhosFiltrados.has(g),
  ).length;

  const nomeJogoExibido = nomeJogo?.trim();

  // Classificação semântica do nível de estresse
  function getSemanticaEstresse(nivel: number): {
    rotulo: string;
    cor: string;
    badgeVariant: "default" | "secondary" | "destructive" | "outline";
  } {
    if (nivel <= 2) {
      return { rotulo: "Baixo", cor: "text-emerald-500", badgeVariant: "secondary" };
    }
    if (nivel === 3) {
      return { rotulo: "Médio", cor: "text-amber-500", badgeVariant: "outline" };
    }
    return { rotulo: "Alto", cor: "text-destructive", badgeVariant: "destructive" };
  }

  const semantica = getSemanticaEstresse(nivelEstresse);

  return (
    <div
      data-testid="formulario-contexto-dda"
      className={`flex flex-col gap-5 rounded-2xl border border-border bg-card/60 p-5 shadow-xs ${className}`}
    >
      {/* Cabeçalho do Bloco DDA */}
      <div className="flex flex-col gap-1.5 border-b border-border/60 pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 text-primary">
            <Brain className="h-5 w-5 stroke-[2.2]" aria-hidden="true" />
            <h3 className="text-base font-bold text-foreground tracking-tight">
              Contexto Clínico DDA (Pré-Sessão)
            </h3>
          </div>

          {/* Alternador / Fallback Parametrizado */}
          {onToggleFallback && (
            <label className="flex items-center gap-2 text-xs font-semibold text-foreground cursor-pointer select-none">
              <input
                type="checkbox"
                data-testid="toggle-fallback-dda"
                checked={usarFallback}
                onChange={(e) => onToggleFallback(e.target.checked)}
                disabled={desabilitado}
                className="h-4 w-4 rounded border-border text-primary focus-visible:ring-primary cursor-pointer disabled:cursor-not-allowed"
              />
              <Sparkles className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
              <span>Usar Parâmetros Padrão Homologados</span>
            </label>
          )}
        </div>

        <p
          data-testid="nota-capacidades-jogo"
          className="text-xs text-muted-foreground wrap-break-word"
        >
          Gatilhos e objetivos declarados pelo jogo{" "}
          {nomeJogoExibido ? nomeJogoExibido : "selecionado"}. Mudam conforme o jogo escolhido.
        </p>
      </div>

      {usarFallback && (
        <div
          data-testid="banner-fallback-ativo"
          className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-foreground flex items-center gap-2"
        >
          <Sparkles className="h-4 w-4 text-amber-600 shrink-0" aria-hidden="true" />
          <span>
            <strong>Fallback Homologado Ativo:</strong> O motor DDA assumirá nível de estresse 1 (Baixo), herdará os gatilhos cadastrados no prontuário do paciente e o objetivo padrão do jogo.
          </span>
        </div>
      )}

      {/* 1. SELETOR DE NÍVEL DE ESTRESSE INICIAL (1 A 5) */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between text-xs">
          <div className="flex items-center gap-1.5 font-bold text-foreground">
            <span>Nível de Estresse Inicial</span>
            <span className="text-muted-foreground font-normal">
              (Informa o estado autorregulatório prévio)
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">Classificação:</span>
            <Badge variant={semantica.badgeVariant} className="font-bold">
              {semantica.rotulo}
            </Badge>
            <span
              data-testid="valor-estresse"
              className="font-bold tabular-nums text-primary px-2.5 py-0.5 rounded-full bg-primary/10 border border-primary/20 text-xs min-w-7 text-center"
            >
              {nivelEstresse}
            </span>
          </div>
        </div>

        {/* Botões de 1 a 5 com alvos de toque ergonômicos */}
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
          {[1, 2, 3, 4, 5].map((lvl) => {
            const selecionado = nivelEstresse === lvl;
            return (
              <Button
                key={lvl}
                type="button"
                variant={selecionado ? "default" : "outline"}
                onClick={() => onNivelEstresseChange(lvl)}
                disabled={camposDesabilitados}
                className={`min-h-11 min-w-11 h-auto py-1.5 flex flex-col items-center justify-center gap-0 rounded-xl border text-sm font-bold tabular-nums transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                  selecionado
                    ? "bg-primary text-primary-foreground border-primary shadow-sm"
                    : "bg-background text-muted-foreground border-border hover:bg-accent hover:text-foreground"
                }`}
                aria-pressed={selecionado}
                aria-label={`Definir nível de estresse para ${lvl}`}
              >
                <span>{lvl}</span>
                <span className="text-xs font-normal opacity-80">
                  {lvl <= 2 ? "Baixo" : lvl === 3 ? "Médio" : "Alto"}
                </span>
              </Button>
            );
          })}
        </div>
      </div>

      {/* 2. CHIPS INTERATIVOS DE GATILHOS SENSORIAIS A EVITAR */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between text-xs">
          <div className="flex items-center gap-1.5 font-bold text-foreground">
            <span>Gatilhos a Evitar</span>
            <span className="text-muted-foreground font-normal">
              (Estímulos que o Agente de IA deve suprimir em tempo real)
            </span>
          </div>
          <span
            data-testid="contador-gatilhos-dda"
            className="text-xs text-muted-foreground tabular-nums"
          >
            {totalGatilhosSelecionados} selecionado(s)
          </span>
        </div>

        {carregandoCapacidades ? (
          <div
            data-testid="skeleton-gatilhos-dda"
            className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2"
            aria-busy="true"
            aria-label="Carregando gatilhos suportados pelo jogo"
          >
            {[0, 1, 2].map((idx) => (
              <Skeleton
                key={idx}
                className="min-h-11 rounded-xl border border-border p-3"
              />
            ))}
          </div>
        ) : gatilhosFiltrados.length === 0 ? (
          <p
            data-testid="gatilhos-vazio-dda"
            className="rounded-xl border border-dashed border-border bg-muted/30 px-3.5 py-3 text-xs text-muted-foreground"
          >
            Este jogo não tem estímulos ajustáveis.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
            {gatilhosFiltrados.map(({ codigo, nome, icone: Icone, descricao }) => {
              const ativo = gatilhosAtivos.includes(codigo);
              return (
                <Button
                  key={codigo}
                  type="button"
                  variant="outline"
                  onClick={() => onToggleGatilho(codigo)}
                  disabled={camposDesabilitados}
                  className={`min-h-11 min-w-11 h-auto flex items-center justify-start gap-2.5 p-3 rounded-xl border text-xs text-left transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                    ativo
                      ? "bg-destructive/15 text-destructive border-destructive/30 font-semibold shadow-xs hover:bg-destructive/20 hover:text-destructive"
                      : "bg-background text-muted-foreground border-border hover:bg-accent hover:text-foreground"
                  }`}
                  aria-pressed={ativo}
                  title={descricao}
                >
                  <div
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                      ativo ? "bg-destructive/20 text-destructive" : "bg-muted text-muted-foreground"
                    }`}
                  >
                    <Icone className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="truncate">{nome}</span>
                    <span className="text-xs font-normal text-muted-foreground truncate">{descricao}</span>
                  </div>
                </Button>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. SELETOR DE OBJETIVO CLÍNICO DA SESSÃO */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between text-xs">
          <label
            htmlFor="select-objetivo-clinico"
            className="flex items-center gap-1.5 font-bold text-foreground cursor-pointer"
          >
            <Target className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>Objetivo Clínico da Sessão</span>
          </label>
          <span className="text-xs text-muted-foreground">
            Orienta os relatórios e métricas de DDA
          </span>
        </div>

        <div className="relative">
          {carregandoCapacidades ? (
            <Skeleton
              data-testid="skeleton-objetivo-dda"
              className="w-full min-h-11 rounded-xl border border-border"
              aria-busy="true"
              aria-label="Carregando objetivos suportados pelo jogo"
            />
          ) : (
            <select
              id="select-objetivo-clinico"
              data-testid="select-objetivo-clinico"
              value={objetivoClinico}
              onChange={(e) => onObjetivoClinicoChange?.(e.target.value)}
              disabled={camposDesabilitados}
              className="w-full min-h-11 rounded-xl border border-border bg-background px-3.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
            >
              {objetivosFiltrados.map((obj) => (
                <option key={obj.codigo} value={obj.codigo}>
                  {obj.rotulo} — {obj.descricao}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>
    </div>
  );
}

export default FormularioContextoDDA;
