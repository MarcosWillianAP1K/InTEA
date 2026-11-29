// Catálogo de gatilhos sensoriais. O jogo e o agente só leem o código; o rótulo é para a tela.
// Gatilho novo exige atualizar também o jogo, que decide o que desligar para cada código.
export const GATILHOS_SENSORIAIS = {
  som_alto: 'Som Alto',
  luz_piscante: 'Luz Intensa',
  pressao_tempo: 'Pressão de Tempo',
  mudanca_brusca: 'Mudança Brusca',
  estimulo_visual_excessivo: 'Estímulo Visual Excessivo',
  vibracao: 'Vibração / Háptica',
} as const;

export type CodigoGatilho = keyof typeof GATILHOS_SENSORIAIS;

export const CODIGOS_GATILHO = Object.keys(GATILHOS_SENSORIAIS) as CodigoGatilho[];

function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

// Textos antigos (anamnese, seeds, sugestão) com o mesmo sentido de um código.
// "Som agudo" não entra: é mais específico que "som alto" e fica como texto livre.
const SINONIMOS: Record<string, CodigoGatilho> = {
  sons_altos: 'som_alto',
  sons_altos_ou_repentinos: 'som_alto',
  luzes_piscantes: 'luz_piscante',
  luzes_fortes_ou_piscantes: 'luz_piscante',
  luzes_estroboscopicas: 'luz_piscante',
  pressao_de_tempo_contagem_regressiva: 'pressao_tempo',
};

const POR_TEXTO = new Map<string, CodigoGatilho>([
  ...CODIGOS_GATILHO.map((c) => [c, c] as const),
  ...CODIGOS_GATILHO.map((c) => [normalizar(GATILHOS_SENSORIAIS[c]), c] as const),
  ...Object.entries(SINONIMOS),
]);

export function codigoDoGatilho(texto: string): CodigoGatilho | null {
  return POR_TEXTO.get(normalizar(texto)) ?? null;
}

/** Separa o que tem código do que é texto livre, sem perder nenhum dos dois. */
export function classificarGatilhos(textos: readonly string[]): { codigos: CodigoGatilho[]; textoLivre: string[] } {
  const codigos = new Set<CodigoGatilho>();
  const textoLivre = new Set<string>();
  for (const texto of textos) {
    const limpo = texto.trim();
    if (!limpo) continue;
    const codigo = codigoDoGatilho(limpo);
    if (codigo) codigos.add(codigo);
    else textoLivre.add(limpo);
  }
  return { codigos: [...codigos], textoLivre: [...textoLivre] };
}
