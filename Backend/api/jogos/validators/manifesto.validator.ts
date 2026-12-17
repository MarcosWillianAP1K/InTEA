import {
  AGREGACOES_POR_TIPO,
  JANELA_GRAFICO_SESSAO_MAX_S,
  JANELA_GRAFICO_SESSAO_MIN_S,
  ManifestoJogo,
  MetricaManifesto,
  PAPEIS_DDA,
  TIPOS_PARAMETRO_AJUSTAVEL,
} from '../models/jogo.model.js';
import { CODIGOS_OBJETIVO_CLINICO } from '../models/objetivo-clinico.js';
import { CODIGOS_GATILHO } from '../../sessao/models/gatilho-sensorial.js';

export interface ResultadoValidacaoManifesto {
  valido: boolean;
  erros: string[];
  manifestoValido?: ManifestoJogo;
}

export class ManifestoValidator {
  private static readonly TIPOS_METRICA_PERMITIDOS = ['numerica', 'categorica'];

  /**
   * Terms and mechanics prohibited in the InTEA clinical ecosystem under the Non-Competitiveness Clinical Guideline.
   * Games for autistic children must not include punitive mechanics, interpersonal competition, or leaderboards
   * that may cause sensory overload, aversion, or emotional dysregulation.
   */
  public static readonly TERMOS_COMPETITIVOS_PUNITIVOS_PROIBIDOS: readonly string[] = [
    'competitivo',
    'competicao',
    'versus',
    'pvp',
    'ranking',
    'leaderboard',
    'placar_lideres',
    'eliminatorio',
    'eliminacao',
    'morte_subita',
    'punitivo',
    'derrota_punitiva',
    'perda_vidas',
    'game_over_punitivo',
    'battle_royale'
  ];

  /**
   * Verifies whether a game manifest complies with the Non-Competitiveness Clinical Guideline.
   * Rejects manifests containing punitive mechanics, leaderboards, or elimination competition,
   * ensuring exclusive focus on cooperation, self-regulation, and adaptive positive reinforcement.
   *
   * @param manifesto - Raw game manifest object to inspect.
   * @returns Object indicating boolean clinical compliance (`conforme`) and detailed violation messages (`violacoes`).
   */
  static verificarConformidadeNaoCompetitividade(manifesto: unknown): { conforme: boolean; violacoes: string[] } {
    const violacoes: string[] = [];

    if (!manifesto || typeof manifesto !== 'object' || Array.isArray(manifesto)) {
      return { conforme: true, violacoes: [] };
    }

    const m = manifesto as Record<string, unknown>;

    // 1. Verificação de flags booleanas/truthy diretas na raiz
    const flagsProibidas: Array<{ campo: string; rotulo: string }> = [
      { campo: 'competitivo', rotulo: 'modo competitivo' },
      { campo: 'mecanica_competitiva', rotulo: 'mecânica competitiva' },
      { campo: 'modo_competitivo', rotulo: 'modo competitivo' },
      { campo: 'ranking', rotulo: 'ranking ou tabela de líderes' },
      { campo: 'leaderboard', rotulo: 'leaderboard' },
      { campo: 'placar_lideres', rotulo: 'placar de líderes' },
      { campo: 'eliminatorio', rotulo: 'mecânica eliminatória' },
      { campo: 'mecanica_eliminatoria', rotulo: 'mecânica eliminatória' },
      { campo: 'morte_subita', rotulo: 'morte súbita' },
      { campo: 'punitivo', rotulo: 'punição ou penalidade severa' },
      { campo: 'derrota_punitiva', rotulo: 'derrota punitiva' },
      { campo: 'perda_progresso', rotulo: 'perda punitiva de progresso' }
    ];

    for (const { campo, rotulo } of flagsProibidas) {
      const valor = m[campo];
      if (valor === true || valor === 'true' || valor === 1) {
        violacoes.push(
          `[Diretriz Clínica de Não-Competitividade] O manifesto declara ${rotulo} ('${campo}: true'). Jogos terapêuticos para TEA devem focar exclusivamente em cooperação, autorregulação e estímulos positivos adaptativos.`
        );
      }
    }

    // 2. Verificação de strings em 'modo', 'modo_jogo', 'foco' ou 'foco_pedagogico'
    const camposString = ['modo', 'modo_jogo', 'foco', 'foco_pedagogico', 'foco_clinico'];
    for (const campo of camposString) {
      const valor = m[campo];
      if (typeof valor === 'string') {
        const valorNormalizado = valor.toLowerCase().trim();
        for (const termo of this.TERMOS_COMPETITIVOS_PUNITIVOS_PROIBIDOS) {
          if (valorNormalizado.includes(termo)) {
            violacoes.push(
              `[Diretriz Clínica de Não-Competitividade] O campo '${campo}' declara termo competitivo/punitivo proibido ('${valor}'). O catálogo clínico aceita apenas foco em cooperação e autorregulação.`
            );
            break;
          }
        }
      }
    }

    // 3. Verificação em coleções de mecânicas, tags ou modos suportados
    const colecoes = ['mecanicas', 'tags', 'modos_suportados', 'caracteristicas'];
    for (const colecao of colecoes) {
      const lista = m[colecao];
      if (Array.isArray(lista)) {
        for (const item of lista) {
          if (typeof item === 'string') {
            const itemNormalizado = item.toLowerCase().trim();
            for (const termo of this.TERMOS_COMPETITIVOS_PUNITIVOS_PROIBIDOS) {
              if (itemNormalizado.includes(termo)) {
                violacoes.push(
                  `[Diretriz Clínica de Não-Competitividade] A coleção '${colecao}' contém mecânica competitiva/punitiva proibida ('${item}'). Foco obrigatório em estímulos adaptativos e cooperativos.`
                );
                break;
              }
            }
          }
        }
      }
    }

    // 4. Verificação em sub-objeto de diretrizes ou configurações
    const subObjetos = ['diretrizes_clinicas', 'configuracao_jogo', 'mecanicas_jogo'];
    for (const sub of subObjetos) {
      const subObj = m[sub];
      if (subObj && typeof subObj === 'object' && !Array.isArray(subObj)) {
        const subResultado = this.verificarConformidadeNaoCompetitividade(subObj);
        if (!subResultado.conforme) {
          violacoes.push(...subResultado.violacoes);
        }
      }
    }

    // 5. Verificação nas métricas suportadas (ex: ids voltados a disputa interpessoal ou ranking)
    if (Array.isArray(m.metricas_suportadas)) {
      m.metricas_suportadas.forEach((metricaItem: unknown, idx: number) => {
        if (metricaItem && typeof metricaItem === 'object' && !Array.isArray(metricaItem)) {
          const metrica = metricaItem as Record<string, unknown>;
          const idMetrica = typeof metrica.id_metrica === 'string' ? metrica.id_metrica.toLowerCase().trim() : '';
          for (const termo of this.TERMOS_COMPETITIVOS_PUNITIVOS_PROIBIDOS) {
            if (idMetrica.includes(termo)) {
              violacoes.push(
                `[Diretriz Clínica de Não-Competitividade] A métrica '${metrica.id_metrica}' [índice ${idx}] é voltada a disputa, ranking ou eliminação punitiva, violando a diretriz de não-competitividade.`
              );
              break;
            }
          }
        }
      });
    }

    return {
      conforme: violacoes.length === 0,
      violacoes
    };
  }

  /**
   * Validates the structural and clinical compliance of a game manifest JSON object according to Contract 1 (&).
   * Incorporates strict validation of the Clinical Non-Competitiveness Guideline.
   *
   * @param manifesto - The untyped game manifest payload to validate.
   * @returns Validation outcome including boolean status `valido`, array of error messages, and parsed `manifestoValido`.
   */
  /** Valida `grafico_sessao` de uma métrica; devolve as mensagens de erro (vazio se ok). */
  private static validarGraficoSessao(grafico: unknown, tipoMetrica: string, idLabel: string): string[] {
    if (typeof grafico !== 'object' || grafico === null || Array.isArray(grafico)) {
      return [`Métrica ${idLabel}: 'grafico_sessao' deve ser um objeto { tipo, janela_segundos? }.`];
    }
    const { tipo, janela_segundos: janela } = grafico as Record<string, unknown>;
    if (tipo === 'linha') {
      if (tipoMetrica !== 'numerica') {
        return [`Métrica ${idLabel}: gráfico de 'linha' só é aceito em métrica numérica.`];
      }
      return janela === undefined ? [] : [`Métrica ${idLabel}: 'janela_segundos' só é aceito em gráfico de 'barras'.`];
    }
    if (tipo === 'barras') {
      const valida =
        typeof janela === 'number' &&
        Number.isInteger(janela) &&
        janela >= JANELA_GRAFICO_SESSAO_MIN_S &&
        janela <= JANELA_GRAFICO_SESSAO_MAX_S;
      return valida
        ? []
        : [`Métrica ${idLabel}: gráfico de 'barras' exige 'janela_segundos' inteiro entre ${JANELA_GRAFICO_SESSAO_MIN_S} e ${JANELA_GRAFICO_SESSAO_MAX_S}.`];
    }
    return [`Métrica ${idLabel}: 'grafico_sessao.tipo' deve ser 'linha' ou 'barras'.`];
  }

  /** Valida `papel_dda` de uma métrica contra o tipo e a agregação; devolve as mensagens de erro. */
  private static validarPapelDda(metrica: Record<string, unknown>, tipoMetrica: string, idLabel: string): string[] {
    const papel = metrica.papel_dda;
    if (typeof papel !== 'string' || !(PAPEIS_DDA as readonly string[]).includes(papel)) {
      return [`Métrica ${idLabel}: 'papel_dda' inválido. Aceitos: ${PAPEIS_DDA.join(', ')}.`];
    }
    if (papel === 'desempenho') {
      return tipoMetrica === 'categorica' && metrica.agregacao === 'contagem_por_valor' && typeof metrica.valor_alvo === 'string'
        ? []
        : [`Métrica ${idLabel}: papel 'desempenho' exige métrica categórica com agregação 'contagem_por_valor' e 'valor_alvo'.`];
    }
    return tipoMetrica === 'numerica' ? [] : [`Métrica ${idLabel}: papel '${papel}' exige métrica numérica.`];
  }

  /** Valida `parametros_ajustaveis`: o que o DDA pode mudar no jogo e em que limites. */
  private static validarParametrosAjustaveis(lista: unknown, gatilhosSuportados: unknown): string[] {
    if (!Array.isArray(lista)) {
      return ["O campo 'parametros_ajustaveis', quando informado, deve ser um array."];
    }
    const erros: string[] = [];
    const gatilhos = Array.isArray(gatilhosSuportados) ? gatilhosSuportados : [];
    const ids = new Set<string>();
    const ehNumero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

    lista.forEach((item: unknown, index: number) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        erros.push(`Parâmetro [índice ${index}]: deve ser um objeto JSON.`);
        return;
      }
      const p = item as Record<string, unknown>;
      const id = typeof p.id === 'string' && /^[a-z][a-z0-9_]{0,49}$/.test(p.id) ? p.id : undefined;
      const rotulo = id ? `'${id}'` : `[índice ${index}]`;
      if (!id) {
        erros.push(`Parâmetro ${rotulo}: 'id' é obrigatório, em snake_case minúsculo, até 50 caracteres.`);
      } else if (ids.has(id)) {
        erros.push(`Parâmetro ${rotulo}: 'id' repetido.`);
      } else {
        ids.add(id);
      }
      if (typeof p.descricao !== 'string' || p.descricao.trim() === '' || p.descricao.length > 300) {
        erros.push(`Parâmetro ${rotulo}: 'descricao' é obrigatória (texto de até 300 caracteres).`);
      }
      if (typeof p.aumentar_dificulta !== 'boolean') {
        erros.push(`Parâmetro ${rotulo}: 'aumentar_dificulta' é obrigatório (true ou false).`);
      }
      if (p.unidade !== undefined && typeof p.unidade !== 'string') {
        erros.push(`Parâmetro ${rotulo}: 'unidade' deve ser uma string.`);
      }
      if (p.gatilhos !== undefined) {
        const fora = Array.isArray(p.gatilhos) ? p.gatilhos.filter((g: unknown) => typeof g !== 'string' || !gatilhos.includes(g)) : [p.gatilhos];
        if (!Array.isArray(p.gatilhos) || fora.length > 0) {
          erros.push(`Parâmetro ${rotulo}: 'gatilhos' deve conter só códigos de 'gatilhos_suportados'.`);
        }
      }

      const tipo = p.tipo;
      if (typeof tipo !== 'string' || !(TIPOS_PARAMETRO_AJUSTAVEL as readonly string[]).includes(tipo)) {
        erros.push(`Parâmetro ${rotulo}: 'tipo' deve ser ${TIPOS_PARAMETRO_AJUSTAVEL.map(t => `'${t}'`).join(', ')}.`);
        return;
      }
      if (tipo === 'booleano') {
        if (typeof p.padrao !== 'boolean') {
          erros.push(`Parâmetro booleano ${rotulo}: 'padrao' deve ser true ou false.`);
        }
        if (p.min !== undefined || p.max !== undefined || p.passo_maximo !== undefined) {
          erros.push(`Parâmetro booleano ${rotulo}: não aceita 'min', 'max' nem 'passo_maximo'.`);
        }
        return;
      }

      const { min, max, passo_maximo: passo, padrao } = p;
      if (!ehNumero(min) || !ehNumero(max) || min >= max) {
        erros.push(`Parâmetro ${rotulo}: 'min' e 'max' são obrigatórios, com 'min' menor que 'max'.`);
        return;
      }
      if (!ehNumero(passo) || passo <= 0 || passo > max - min) {
        erros.push(`Parâmetro ${rotulo}: 'passo_maximo' deve ser maior que 0 e no máximo 'max' - 'min'.`);
      }
      if (!ehNumero(padrao) || padrao < min || padrao > max) {
        erros.push(`Parâmetro ${rotulo}: 'padrao' deve estar entre 'min' e 'max'.`);
      }
      if (tipo === 'inteiro' && [min, max, passo, padrao].some(v => ehNumero(v) && !Number.isInteger(v))) {
        erros.push(`Parâmetro inteiro ${rotulo}: 'min', 'max', 'passo_maximo' e 'padrao' devem ser inteiros.`);
      }
    });
    return erros;
  }

  static validar(manifesto: unknown): ResultadoValidacaoManifesto {
    const erros: string[] = [];

    // 1. Verificação básica de objeto
    if (!manifesto || typeof manifesto !== 'object' || Array.isArray(manifesto)) {
      return {
        valido: false,
        erros: ['O manifesto deve ser um objeto JSON válido.']
      };
    }

    const m = manifesto as Record<string, unknown>;

    // 2. Campo obrigatório: id_jogo
    if (!m.id_jogo || typeof m.id_jogo !== 'string' || m.id_jogo.trim() === '') {
      erros.push("O campo 'id_jogo' é obrigatório e deve ser uma string não vazia.");
    }

    // 3. Campo obrigatório: nome
    if (!m.nome || typeof m.nome !== 'string' || m.nome.trim() === '') {
      erros.push("O campo 'nome' é obrigatório e deve ser uma string não vazia.");
    }

    // 4. Campo obrigatório: versao
    if (!m.versao || typeof m.versao !== 'string' || m.versao.trim() === '') {
      erros.push("O campo 'versao' é obrigatório e deve ser uma string não vazia.");
    }

    // 5. Objetivos e gatilhos: o jogo declara o que atende e quais estímulos sabe suprimir.
    const objetivos = m.objetivos_clinicos;
    if (!Array.isArray(objetivos) || objetivos.length === 0) {
      erros.push(`O campo 'objetivos_clinicos' é obrigatório e deve ser um array não vazio. Códigos aceitos: ${CODIGOS_OBJETIVO_CLINICO.join(', ')}.`);
    } else {
      const desconhecidos = objetivos.filter(
        (o: unknown) => typeof o !== 'string' || !(CODIGOS_OBJETIVO_CLINICO as readonly string[]).includes(o)
      );
      if (desconhecidos.length > 0) {
        erros.push(`Objetivo clínico desconhecido em 'objetivos_clinicos': ${desconhecidos.map(String).join(', ')}. Códigos aceitos: ${CODIGOS_OBJETIVO_CLINICO.join(', ')}.`);
      }
    }

    if (m.objetivo_clinico !== undefined) {
      if (typeof m.objetivo_clinico !== 'string') {
        erros.push("O campo 'objetivo_clinico', quando informado, deve ser uma string.");
      } else if (Array.isArray(objetivos) && !objetivos.includes(m.objetivo_clinico)) {
        erros.push("O 'objetivo_clinico' principal deve estar em 'objetivos_clinicos'.");
      }
    }

    const gatilhos = m.gatilhos_suportados;
    if (!Array.isArray(gatilhos)) {
      erros.push(`O campo 'gatilhos_suportados' é obrigatório e deve ser um array (vazio se o jogo não ajusta estímulos). Códigos aceitos: ${CODIGOS_GATILHO.join(', ')}.`);
    } else {
      const desconhecidos = gatilhos.filter(
        (g: unknown) => typeof g !== 'string' || !(CODIGOS_GATILHO as readonly string[]).includes(g)
      );
      if (desconhecidos.length > 0) {
        erros.push(`Gatilho desconhecido em 'gatilhos_suportados': ${desconhecidos.map(String).join(', ')}. Códigos aceitos: ${CODIGOS_GATILHO.join(', ')}.`);
      }
    }

    // 6. Campo obrigatório: metricas_suportadas
    if (!m.metricas_suportadas || !Array.isArray(m.metricas_suportadas)) {
      erros.push("O campo 'metricas_suportadas' é obrigatório e deve ser um array.");
    } else if (m.metricas_suportadas.length === 0) {
      erros.push("O array 'metricas_suportadas' deve conter pelo menos uma métrica suportada.");
    } else {
      // Validação item a item das métricas
      const papeisUsados = new Set<string>();
      m.metricas_suportadas.forEach((metricaItem: unknown, index: number) => {
        const prefixo = `Métrica [índice ${index}]`;

        if (!metricaItem || typeof metricaItem !== 'object' || Array.isArray(metricaItem)) {
          erros.push(`${prefixo}: deve ser um objeto JSON.`);
          return;
        }

        const metrica = metricaItem as Record<string, unknown>;
        const idMetrica = typeof metrica.id_metrica === 'string' ? metrica.id_metrica : undefined;
        const idLabel = idMetrica ? `'${idMetrica}'` : `[índice ${index}]`;

        // 6.1. id_metrica
        if (!idMetrica || idMetrica.trim() === '') {
          erros.push(`${prefixo}: 'id_metrica' é obrigatório e deve ser uma string não vazia.`);
        }

        // 6.2. tipo_metrica (Validação Estrita sem Fallback)
        const tipoMetrica = typeof metrica.tipo_metrica === 'string' ? metrica.tipo_metrica : undefined;
        if (!tipoMetrica || tipoMetrica.trim() === '') {
          erros.push(`Métrica ${idLabel}: 'tipo_metrica' é obrigatório e não pode ser nulo ou ausente (RN02: proibido fallback automático para categórica).`);
        } else if (!this.TIPOS_METRICA_PERMITIDOS.includes(tipoMetrica)) {
          erros.push(
            `Métrica ${idLabel}: tipo '${tipoMetrica}' inválido. Tipos permitidos: ${this.TIPOS_METRICA_PERMITIDOS.map(t => `'${t}'`).join(', ')} (RN02: tipagem estrita).`
          );
        } else {
          // 6.3. Validações específicas por tipo
          if (tipoMetrica === 'numerica') {
            if (metrica.unidade !== undefined && typeof metrica.unidade !== 'string') {
              erros.push(`Métrica numérica ${idLabel}: o campo 'unidade' deve ser uma string.`);
            }
          } else if (tipoMetrica === 'categorica') {
            if (!metrica.valores || !Array.isArray(metrica.valores) || metrica.valores.length === 0) {
              erros.push(`Métrica categórica ${idLabel}: o campo 'valores' é obrigatório e deve ser um array não vazio de opções.`);
            } else {
              const temValorInvalido = metrica.valores.some((v: unknown) => typeof v !== 'string' || v.trim() === '');
              if (temValorInvalido) {
                erros.push(`Métrica categórica ${idLabel}: todos os itens do array 'valores' devem ser strings não vazias.`);
              }
            }
          }

          // 6.4. Agregação obrigatória e compatível com o tipo (RN02: sem regra implícita por nome ou tipo)
          const agregacoesPermitidas: readonly string[] = AGREGACOES_POR_TIPO[tipoMetrica as 'numerica' | 'categorica'];
          const agregacao = typeof metrica.agregacao === 'string' ? metrica.agregacao : undefined;
          if (!agregacao) {
            erros.push(`Métrica ${idLabel}: 'agregacao' é obrigatória. Para '${tipoMetrica}' use: ${agregacoesPermitidas.map(a => `'${a}'`).join(', ')}.`);
          } else if (!agregacoesPermitidas.includes(agregacao)) {
            erros.push(`Métrica ${idLabel}: agregação '${agregacao}' incompatível com o tipo '${tipoMetrica}'. Permitidas: ${agregacoesPermitidas.map(a => `'${a}'`).join(', ')}.`);
          }

          if (metrica.valor_alvo !== undefined) {
            if (agregacao !== 'contagem_por_valor') {
              erros.push(`Métrica ${idLabel}: 'valor_alvo' só é aceito com agregação 'contagem_por_valor'.`);
            } else if (
              typeof metrica.valor_alvo !== 'string' ||
              !Array.isArray(metrica.valores) ||
              !metrica.valores.includes(metrica.valor_alvo)
            ) {
              erros.push(`Métrica ${idLabel}: 'valor_alvo' deve ser um dos itens de 'valores'.`);
            }
          }

          if (metrica.grafico_sessao !== undefined) {
            erros.push(...this.validarGraficoSessao(metrica.grafico_sessao, tipoMetrica, idLabel));
          }

          if (metrica.papel_dda !== undefined) {
            const errosPapel = this.validarPapelDda(metrica, tipoMetrica, idLabel);
            erros.push(...errosPapel);
            if (errosPapel.length === 0) {
              const papel = metrica.papel_dda as string;
              if (papeisUsados.has(papel)) {
                erros.push(`Métrica ${idLabel}: o papel '${papel}' já foi usado por outra métrica.`);
              }
              papeisUsados.add(papel);
            }
          }
        }

        if (metrica.descricao !== undefined && (typeof metrica.descricao !== 'string' || metrica.descricao.length > 300)) {
          erros.push(`Métrica ${idLabel}: 'descricao' deve ser um texto de até 300 caracteres.`);
        }
      });
    }

    if (m.descricao !== undefined && (typeof m.descricao !== 'string' || m.descricao.length > 500)) {
      erros.push("O campo 'descricao', quando informado, deve ser um texto de até 500 caracteres.");
    }

    if (m.parametros_ajustaveis !== undefined) {
      erros.push(...this.validarParametrosAjustaveis(m.parametros_ajustaveis, m.gatilhos_suportados));
    }

    // 7. Validação estrita da Diretriz Clínica de Não-Competitividade
    const conformidadeNaoComp = this.verificarConformidadeNaoCompetitividade(m);
    if (!conformidadeNaoComp.conforme) {
      erros.push(...conformidadeNaoComp.violacoes);
    }

    if (erros.length > 0) {
      return {
        valido: false,
        erros
      };
    }

    return {
      valido: true,
      erros: [],
      manifestoValido: m as unknown as ManifestoJogo
    };
  }
}
