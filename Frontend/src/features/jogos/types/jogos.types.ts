/**
 * ============================================================================
 * TIPAGENS CANÔNICAS DO DOMÍNIO JOGOS (InTEA)
 * TypeScript Estrito: Sem uso de `any`
 * ============================================================================
 */

export type TipoMetrica =
  | "tempo"
  | "acertos"
  | "toques"
  | "movimento"
  | "frequencia"
  | "numerica"
  | "categorica"
  | string;

export interface MetricaSuportada {
  nome: string;
  tipo: TipoMetrica;
  descricao: string;
  id_metrica?: string;
  tipo_metrica?: string;
  unidade?: string;
  valores?: string[];
}

/** Como os eventos de uma métrica viram o valor da sessão (igual ao backend). */
export type AgregacaoMetrica = "media" | "soma" | "ultimo" | "contagem_por_valor";

/** Configuração opcional do gráfico intra-sessão (cockpit ao vivo e relatório). */
export type GraficoSessaoManifesto =
  | { tipo: "linha" }
  | { tipo: "barras"; janela_segundos: number };

export interface MetricaManifesto {
  id_metrica: string;
  tipo_metrica: "numerica" | "categorica" | string;
  unidade?: string;
  valores?: string[];
  agregacao?: AgregacaoMetrica;
  /** Só em contagem_por_valor: valor cuja proporção é o indicador da sessão (ex.: "sim"). */
  valor_alvo?: string;
  grafico_sessao?: GraficoSessaoManifesto;
  papel_dda?: PapelDda;
  nome?: string;
  tipo?: TipoMetrica;
  descricao?: string;
}

/** Significado da métrica para o DDA (igual ao backend, PAPEIS_DDA). */
export type PapelDda = "desempenho" | "tempo_reacao" | "ociosidade" | "erro_execucao";

/** O que o DDA pode mudar no jogo (manifesto v2, docs/ModelosDeContratos/manifestoGame.json). */
export interface ParametroAjustavel {
  id: string;
  descricao: string;
  tipo: "numero" | "inteiro" | "booleano";
  unidade?: string;
  min?: number;
  max?: number;
  passo_maximo?: number;
  padrao: number | boolean;
  aumentar_dificulta: boolean;
  gatilhos?: string[];
}

export interface ManifestoJogo {
  id_jogo?: string;
  nome: string;
  versao: string;
  descricaoClinica?: string;
  objetivoTerapeutico?: string;
  objetivo_clinico?: string;
  objetivos_clinicos?: string[];
  gatilhos_suportados?: string[];
  foco_pedagogico?: string;
  faixaEtaria?: string;
  faixa_etaria?: string;
  metricasSuportadas: MetricaSuportada[];
  metricas_suportadas?: MetricaManifesto[];
  suportaVR?: boolean;
  suporta_vr?: boolean;
  /** Descrição do jogo no manifesto v2. */
  descricao?: string;
  parametros_ajustaveis?: ParametroAjustavel[];
}

export interface Jogo {
  id: string;
  titulo: string;
  nome?: string;
  versao: string;
  descricaoClinica: string;
  descricao?: string;
  objetivoTerapeutico: string;
  objetivo_clinico?: string | null;
  status_jogo?: "ativo" | "desativado" | "manutencao" | "em_breve" | string;
  bannerUrl?: string;
  manifesto: ManifestoJogo;
  manifesto_json?: ManifestoJogo;
  created_at?: string;
  updated_at?: string;
}

export interface JogoFiltroDTO {
  busca?: string;
  objetivo?: string;
  status?: string;
  page?: number;
  limit?: number;
}

export type FiltrosJogos = JogoFiltroDTO;

export interface JogoRespostaApi {
  data: {
    jogo: Jogo;
    manifesto?: ManifestoJogo;
  } | Jogo;
  message?: string;
}

export interface JogosListaRespostaApi {
  data: {
    jogos: Jogo[];
    meta?: {
      total: number;
      pagina: number;
      limite: number;
      total_paginas: number;
    };
  } | Jogo[];
  total?: number;
  page?: number;
  totalPages?: number;
  message?: string;
}

export interface ManifestoRespostaApi {
  data: {
    manifesto: ManifestoJogo;
  } | ManifestoJogo;
  message?: string;
}
