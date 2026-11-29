// ==============================================================================
// InTEA: Serviço de Geração de Tokens de Pareamento e Relatório Clínico (IA)
// ==============================================================================
//
// Cards:
//   - Gerador de Session Token Seguro e Amigável
//   - Endpoint de Encerramento e Sumarização da Sessão
//
// Critérios de aceite atendidos:
//   [x] Entropia criptográfica via crypto.randomBytes (sem Math.random)
//   [x] Formato XXXX-XXXX (alfanumérico maiúsculo, 8 chars + separador)
//   [x] validarToken() verifica formato correto e prazo de validade (expira_em)
//   (o relatório da sessão vem de SessaoIaAnaliseService, calculado da telemetria real)
//   [x] Modo livre não aciona IA nem gera prontuário
// ==============================================================================

import { randomInt } from 'crypto';

// PIN lido em voz alta e digitado no tablet: sem O/0, I/1/L, que se confundem.
export const ALFABETO_PIN = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

// Regex que define o formato aceito: 4 chars alfanuméricos maiúsculos, hífen, 4 chars
const FORMATO_TOKEN = /^[A-Z0-9]{4}-[A-Z0-9]{4}$/;

export class SessaoTokenService {
  /**
   * Generates a cryptographically secure pairing code in XXXX-XXXX format.
   *
   * Uses crypto.randomInt (uniform, no modulo bias) over an alphabet without ambiguous characters.
   *
   * Output example: "4M5S-8U7B"
   */
  static gerarCodigoPareamento(): string {
    const chars: string[] = [];
    for (let i = 0; i < 8; i++) {
      chars.push(ALFABETO_PIN[randomInt(ALFABETO_PIN.length)]);
    }
    return `${chars.slice(0, 4).join('')}-${chars.slice(4).join('')}`;
  }

  /**
   * Validates whether pairing token matches format (XXXX-XXXX) and is within validity window.
   *
   * Used internally by the pairing controller prior to accepting handshake.
   *
   * @param token - Pairing code supplied by external game client.
   * @param expiraEm - ISO 8601 expiration timestamp stored in database.
   * @returns Object { valido, motivo } describing validation outcome.
   */
  static validarToken(token: string, expiraEm: string): { valido: boolean; motivo?: string } {
    if (!FORMATO_TOKEN.test(token)) {
      return { valido: false, motivo: 'Token fora do formato esperado (XXXX-XXXX)' };
    }

    if (new Date(expiraEm) < new Date()) {
      return { valido: false, motivo: 'Token de pareamento expirado' };
    }

    return { valido: true };
  }
}

// Compatibilidade retroativa com referências legadas
export const SessaoService = SessaoTokenService;


