import { toast } from "sonner";
import type { HttpError } from "./request";

export interface ErroTraduzido {
  mensagem: string;
  status?: number;
  /** true quando repetir a ação pode funcionar (rede, timeout, 5xx, 429). */
  recuperavel: boolean;
}

function mensagemDoServidor(erro: HttpError): string | undefined {
  const texto = erro.message?.trim();
  return texto ? texto : undefined;
}

/**
 * Converte qualquer erro lançado por uma chamada de API em mensagem
 * amigável em português. Mensagens do backend só são repassadas em 4xx de
 * regra de negócio; falhas de rede, timeout e 5xx nunca expõem texto técnico.
 *
 * @param erro - Valor capturado no `catch`.
 * @param fallback - Texto usado quando o erro não traz informação aproveitável.
 */
export function mapearErroApi(
  erro: unknown,
  fallback = "Não foi possível concluir a ação. Tente novamente.",
): ErroTraduzido {
  if (!erro || typeof erro !== "object") {
    return { mensagem: fallback, recuperavel: true };
  }

  const e = erro as HttpError;

  if (e.isNetworkError) {
    return {
      mensagem:
        "Sem conexão com o servidor. Verifique sua internet e tente novamente.",
      recuperavel: true,
    };
  }
  if (e.isTimeoutError) {
    return {
      mensagem: "O servidor demorou para responder. Tente novamente.",
      recuperavel: true,
    };
  }

  const status = typeof e.status === "number" ? e.status : undefined;
  const doServidor = mensagemDoServidor(e);

  switch (status) {
    case 401:
      return {
        mensagem: "Sua sessão expirou. Entre novamente para continuar.",
        status,
        recuperavel: false,
      };
    case 403:
      return {
        mensagem:
          doServidor ?? "Você não tem permissão para realizar esta ação.",
        status,
        recuperavel: false,
      };
    case 404:
      return {
        mensagem: doServidor ?? "Registro não encontrado.",
        status,
        recuperavel: false,
      };
    case 409:
      return {
        mensagem:
          doServidor ??
          "Esta ação conflita com o estado atual do registro. Atualize a página e tente novamente.",
        status,
        recuperavel: false,
      };
    case 400:
    case 422:
      return {
        mensagem: doServidor ?? "Dados inválidos. Revise os campos e tente novamente.",
        status,
        recuperavel: false,
      };
    case 429:
      return {
        mensagem: "Muitas tentativas seguidas. Aguarde alguns instantes.",
        status,
        recuperavel: true,
      };
    default:
      break;
  }

  if (status !== undefined && status >= 500) {
    return {
      mensagem: "O servidor encontrou um problema. Tente novamente em instantes.",
      status,
      recuperavel: true,
    };
  }

  return { mensagem: fallback, status, recuperavel: true };
}

interface OpcoesNotificarErro {
  fallback?: string;
  /** Quando informado e o erro for recuperável, o toast ganha o botão "Tentar de novo". */
  onRetry?: () => void;
}

const DURACAO_ERRO_MS = 10_000;

/**
 * Exibe um toast de erro com mensagem traduzida. Erros ficam visíveis por mais
 * tempo que os avisos de sucesso e podem oferecer nova tentativa.
 * Falhas de formulário ou modal devem usar erro inline em vez de toast.
 */
export function notificarErro(
  erro: unknown,
  opcoes: OpcoesNotificarErro = {},
): void {
  const { mensagem, recuperavel } = mapearErroApi(erro, opcoes.fallback);
  toast.error(mensagem, {
    duration: DURACAO_ERRO_MS,
    ...(opcoes.onRetry && recuperavel
      ? { action: { label: "Tentar de novo", onClick: opcoes.onRetry } }
      : {}),
  });
}
