// Catálogo de objetivos clínicos. O manifesto e o contexto DDA só trafegam o código; o rótulo é para a tela.
// Espelha Frontend/src/features/jogos/utils/formatarObjetivoClinico.ts.
export const OBJETIVOS_CLINICOS = {
  foco_atencional: 'Foco atencional',
  regulacao_emocional: 'Regulação emocional',
  coordenacao_motora: 'Coordenação motora',
  interacao_social: 'Interação social',
  desenvolvimento_linguagem: 'Desenvolvimento de linguagem',
  simulacao_rotina: 'Simulação de rotina',
  atividades_vida_diaria: 'Atividades de vida diária',
  integracao_sensorial: 'Integração sensorial',
} as const;

export type CodigoObjetivoClinico = keyof typeof OBJETIVOS_CLINICOS;

export const CODIGOS_OBJETIVO_CLINICO = Object.keys(OBJETIVOS_CLINICOS) as CodigoObjetivoClinico[];

function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

// Rótulos que a tela de pré-sessão mandava antes de trafegar o código.
const SINONIMOS: Record<string, CodigoObjetivoClinico> = {
  comunicacao_e_linguagem: 'desenvolvimento_linguagem',
  comunicacao_linguagem: 'desenvolvimento_linguagem',
};

const POR_TEXTO = new Map<string, CodigoObjetivoClinico>([
  ...CODIGOS_OBJETIVO_CLINICO.map((c) => [c, c] as const),
  ...CODIGOS_OBJETIVO_CLINICO.map((c) => [normalizar(OBJETIVOS_CLINICOS[c]), c] as const),
  ...Object.entries(SINONIMOS),
]);

/** Aceita o código ou o rótulo ("Foco Atencional") e devolve o código, ou null se não for do catálogo. */
export function codigoDoObjetivo(texto: string): CodigoObjetivoClinico | null {
  return POR_TEXTO.get(normalizar(texto)) ?? null;
}
