import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { SessionSocketManager, type EventoTelemetriaPayload } from "@/core/web.socket";
import type { MetricaManifesto } from "@/features/jogos/types/jogos.types";
import type {
  EventoTelemetriaSessao,
  MetricasTelemetria,
  PontoHistoricoTelemetria,
} from "../types";

export interface UseLiveTelemetryOptions {
  habilitado?: boolean;
  maxPontosHistorico?: number;
  maxEventosBrutos?: number;
  initialMetricas?: Partial<MetricasTelemetria>;
  inicioSessaoIso?: string | null;
  metricasManifesto?: MetricaManifesto[];
}

interface ClassificacaoManifesto {
  usarManifesto: boolean;
  metricaAcerto: {
    idMetrica: string;
    valorAlvo: string;
    valores: string[];
  } | null;
  metricaTempo: {
    idMetrica: string;
    unidade: "segundos" | "ms";
  } | null;
}

function resolverClassificacaoManifesto(
  metricasManifesto?: MetricaManifesto[]
): ClassificacaoManifesto {
  if (!metricasManifesto || metricasManifesto.length === 0) {
    return {
      usarManifesto: false,
      metricaAcerto: null,
      metricaTempo: null,
    };
  }

  let metricaAcerto: ClassificacaoManifesto["metricaAcerto"] = null;
  let metricaTempo: ClassificacaoManifesto["metricaTempo"] = null;

  for (const metrica of metricasManifesto) {
    const idNormalizado = metrica.id_metrica?.trim().toLowerCase();
    const tipoNormalizado = metrica.tipo_metrica?.trim().toLowerCase();
    if (!idNormalizado || !tipoNormalizado) continue;

    if (
      !metricaAcerto &&
      tipoNormalizado === "categorica" &&
      metrica.agregacao === "contagem_por_valor" &&
      typeof metrica.valor_alvo === "string" &&
      metrica.valor_alvo.length > 0
    ) {
      metricaAcerto = {
        idMetrica: idNormalizado,
        valorAlvo: metrica.valor_alvo,
        valores: Array.isArray(metrica.valores) ? metrica.valores : [],
      };
    }

    const unidadeNormalizada = metrica.unidade?.trim().toLowerCase();
    if (
      !metricaTempo &&
      tipoNormalizado === "numerica" &&
      metrica.agregacao === "media" &&
      (unidadeNormalizada === "segundos" || unidadeNormalizada === "ms")
    ) {
      metricaTempo = {
        idMetrica: idNormalizado,
        unidade: unidadeNormalizada,
      };
    }

    if (metricaAcerto && metricaTempo) {
      break;
    }
  }

  return {
    usarManifesto: true,
    metricaAcerto,
    metricaTempo,
  };
}

interface EstadoInternoTelemetria {
  metricas: MetricasTelemetria;
  somaTemposMs: number;
  contagemTempos: number;
}

function criarEstadoInicial(initialMetricas?: Partial<MetricasTelemetria>): EstadoInternoTelemetria {
  return {
    metricas: {
      acertos: initialMetricas?.acertos ?? 0,
      erros: initialMetricas?.erros ?? 0,
      tempoMedioRespostaMs: initialMetricas?.tempoMedioRespostaMs ?? 0,
      nivelEngajamento: initialMetricas?.nivelEngajamento ?? null,
      nivelAtencao: initialMetricas?.nivelAtencao ?? null,
      nivelEstresseAtual: initialMetricas?.nivelEstresseAtual ?? null,
      totalEventos: initialMetricas?.totalEventos ?? 0,
    },
    somaTemposMs: 0,
    contagemTempos: 0,
  };
}

function formatarMinSeg(totalSegundos: number): string {
  const seg = Math.max(0, Math.floor(totalSegundos));
  const min = Math.floor(seg / 60);
  const resto = seg % 60;
  return `${min.toString().padStart(2, "0")}:${resto.toString().padStart(2, "0")}`;
}

function resolverTimestampEventoMs(evento: EventoTelemetriaPayload): number {
  const candidato = evento.data_hora || evento.recebido_em;
  if (typeof candidato === "string" && candidato.trim().length > 0) {
    const parsed = Date.parse(candidato);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return Date.now();
}

/**
 * Hook for reactive consumption and real-time telemetry aggregation via WebSocket (Contract 3).
 * Reads exclusively `dados.id_metrica` and `dados.valor`, using real timestamps on the X axis.
 */
export function useLiveTelemetry(options: UseLiveTelemetryOptions = {}) {
  const {
    habilitado = true,
    maxPontosHistorico = 20,
    maxEventosBrutos = 5000,
    initialMetricas,
    inicioSessaoIso,
    metricasManifesto,
  } = options;

  const classificacaoManifesto = useMemo(
    () => resolverClassificacaoManifesto(metricasManifesto),
    [metricasManifesto]
  );

  const [estado, setEstado] = useState<EstadoInternoTelemetria>(() =>
    criarEstadoInicial(initialMetricas)
  );
  const [historico, setHistorico] = useState<PontoHistoricoTelemetria[]>([]);
  const [eventosBrutos, setEventosBrutos] = useState<EventoTelemetriaSessao[]>([]);

  const inicioReferenciaMsRef = useRef<number | null>(
    inicioSessaoIso && Number.isFinite(Date.parse(inicioSessaoIso))
      ? Date.parse(inicioSessaoIso)
      : null
  );

  useEffect(() => {
    if (inicioSessaoIso) {
      const parsed = Date.parse(inicioSessaoIso);
      if (Number.isFinite(parsed)) {
        inicioReferenciaMsRef.current = parsed;
      }
    }
  }, [inicioSessaoIso]);

  /**
   * Processes a single Contract 3 telemetry event (`dados.id_metrica` / `dados.valor`).
   */
  const processarEvento = useCallback(
    (evento: EventoTelemetriaPayload) => {
      const dados = evento?.dados;
      if (!dados || typeof dados.id_metrica !== "string") {
        return;
      }

      const idMetrica = dados.id_metrica.trim().toLowerCase();
      const valor = dados.valor;
      if (!idMetrica || valor === undefined) {
        return;
      }

      const tsEventoMs = resolverTimestampEventoMs(evento);
      if (inicioReferenciaMsRef.current === null) {
        inicioReferenciaMsRef.current = tsEventoMs;
      }

      const segundoAtual = Math.max(
        0,
        Math.floor((tsEventoMs - inicioReferenciaMsRef.current) / 1000)
      );
      const tempoFormatado = formatarMinSeg(segundoAtual);

      let isAcerto = false;
      let isErro = false;
      let tempoRespostaMs: number | undefined;

      if (classificacaoManifesto.usarManifesto) {
        const { metricaAcerto, metricaTempo } = classificacaoManifesto;

        if (metricaAcerto && idMetrica === metricaAcerto.idMetrica) {
          if (valor === metricaAcerto.valorAlvo) {
            isAcerto = true;
          } else if (
            typeof valor === "string" &&
            metricaAcerto.valores.includes(valor)
          ) {
            isErro = true;
          }
        }

        if (
          metricaTempo &&
          idMetrica === metricaTempo.idMetrica &&
          typeof valor === "number" &&
          Number.isFinite(valor) &&
          valor > 0
        ) {
          tempoRespostaMs =
            metricaTempo.unidade === "segundos" ? valor * 1000 : valor;
        }
      } else {
        isAcerto =
          (idMetrica === "acerto" &&
            (valor === true || valor === 1 || valor === "true" || valor === "sim")) ||
          (idMetrica === "acertos" && typeof valor === "number" && valor > 0);

        // "sim"/"nao": acerto declarado como categórica no manifesto (ex.: Toque no Alvo).
        isErro =
          (idMetrica === "acerto" &&
            (valor === false || valor === 0 || valor === "false" || valor === "nao")) ||
          (idMetrica === "erro" &&
            (valor === true || valor === 1 || valor === "true")) ||
          (idMetrica === "erros" && typeof valor === "number" && valor > 0);

        if (
          (idMetrica === "tempo_resposta" ||
            idMetrica === "tempo_resposta_ms" ||
            idMetrica === "tempo_reacao" ||
            idMetrica === "tempo_reacao_ms") &&
          typeof valor === "number" &&
          Number.isFinite(valor) &&
          valor > 0
        ) {
          if (idMetrica.endsWith("_ms")) {
            tempoRespostaMs = valor;
          } else {
            tempoRespostaMs = valor > 100 ? valor : valor * 1000;
          }
        }
      }

      const valorEngajamento =
        idMetrica === "engajamento" &&
        typeof valor === "number" &&
        Number.isFinite(valor)
          ? Math.min(100, Math.max(0, valor))
          : null;

      const valorAtencao =
        idMetrica === "atencao" &&
        typeof valor === "number" &&
        Number.isFinite(valor)
          ? Math.min(100, Math.max(0, valor))
          : null;

      const valorEstresse =
        idMetrica === "estresse" &&
        typeof valor === "number" &&
        Number.isFinite(valor)
          ? Math.min(5, Math.max(1, Math.round(valor)))
          : null;

      setEstado((prev) => {
        const novosAcertos = isAcerto
          ? prev.metricas.acertos +
            (!classificacaoManifesto.usarManifesto &&
            idMetrica === "acertos" &&
            typeof valor === "number"
              ? valor
              : 1)
          : prev.metricas.acertos;
        const novosErros = isErro
          ? prev.metricas.erros +
            (!classificacaoManifesto.usarManifesto &&
            idMetrica === "erros" &&
            typeof valor === "number"
              ? valor
              : 1)
          : prev.metricas.erros;

        const novaSomaTempos =
          tempoRespostaMs !== undefined
            ? prev.somaTemposMs + tempoRespostaMs
            : prev.somaTemposMs;
        const novaContagemTempos =
          tempoRespostaMs !== undefined
            ? prev.contagemTempos + 1
            : prev.contagemTempos;

        const mediaResposta =
          novaContagemTempos > 0
            ? Math.round(novaSomaTempos / novaContagemTempos)
            : prev.metricas.tempoMedioRespostaMs;

        return {
          somaTemposMs: novaSomaTempos,
          contagemTempos: novaContagemTempos,
          metricas: {
            acertos: novosAcertos,
            erros: novosErros,
            tempoMedioRespostaMs: mediaResposta,
            nivelEngajamento:
              valorEngajamento !== null
                ? valorEngajamento
                : prev.metricas.nivelEngajamento,
            nivelAtencao:
              valorAtencao !== null ? valorAtencao : prev.metricas.nivelAtencao,
            nivelEstresseAtual:
              valorEstresse !== null
                ? valorEstresse
                : prev.metricas.nivelEstresseAtual,
            totalEventos: prev.metricas.totalEventos + 1,
          },
        };
      });

      setHistorico((prev) => {
        const ponto: PontoHistoricoTelemetria = {
          tempoFormatado,
          segundo: segundoAtual,
          atencao: valorAtencao,
          engajamento: valorEngajamento,
          estresse: valorEstresse,
          idMetrica,
          valor,
        };
        const novoHistorico = [...prev, ponto];
        if (novoHistorico.length > maxPontosHistorico) {
          return novoHistorico.slice(novoHistorico.length - maxPontosHistorico);
        }
        return novoHistorico;
      });

      if (
        (typeof valor === "number" && Number.isFinite(valor)) ||
        typeof valor === "string"
      ) {
        const dataHoraEvento =
          typeof evento.data_hora === "string" && evento.data_hora.trim().length > 0
            ? evento.data_hora
            : typeof evento.recebido_em === "string" && evento.recebido_em.trim().length > 0
              ? evento.recebido_em
              : new Date(tsEventoMs).toISOString();

        setEventosBrutos((prev) => {
          const item: EventoTelemetriaSessao = {
            data_hora: dataHoraEvento,
            id_metrica: dados.id_metrica.trim(),
            valor,
          };
          const lista = [...prev, item];
          if (lista.length > maxEventosBrutos) {
            return lista.slice(lista.length - maxEventosBrutos);
          }
          return lista;
        });
      }
    },
    [classificacaoManifesto, maxPontosHistorico, maxEventosBrutos]
  );

  useEffect(() => {
    if (!habilitado) return;

    const manager = SessionSocketManager.getInstance();
    const unsubscribe = manager.onTelemetria((evento) => {
      processarEvento(evento);
    });

    return () => {
      unsubscribe();
    };
  }, [habilitado, processarEvento]);

  const limparTelemetria = useCallback(() => {
    setEstado(criarEstadoInicial());
    setHistorico([]);
    setEventosBrutos([]);
    inicioReferenciaMsRef.current =
      inicioSessaoIso && Number.isFinite(Date.parse(inicioSessaoIso))
        ? Date.parse(inicioSessaoIso)
        : null;
  }, [inicioSessaoIso]);

  return {
    metricas: estado.metricas,
    historico,
    eventosBrutos,
    processarEvento,
    limparTelemetria,
    temDados: estado.metricas.totalEventos > 0,
  };
}
