import { useEffect, useRef, useState } from "react";

/**
 * Conta os segundos restantes até `expiraEm` enquanto `ativo` for verdadeiro e
 * chama `onExpirar` uma única vez quando chegar a zero.
 * Retorna `null` quando não há contagem em andamento.
 */
export function usePinCountdown(
  expiraEm: string | null | undefined,
  ativo: boolean,
  onExpirar: () => void,
): number | null {
  const [restante, setRestante] = useState<number | null>(null);
  const onExpirarRef = useRef(onExpirar);

  useEffect(() => {
    onExpirarRef.current = onExpirar;
  });

  useEffect(() => {
    const alvo = expiraEm ? new Date(expiraEm).getTime() : NaN;
    if (!ativo || Number.isNaN(alvo)) {
      setRestante(null);
      return;
    }

    let disparou = false;
    const atualizar = () => {
      const segundos = Math.max(0, Math.ceil((alvo - Date.now()) / 1000));
      setRestante(segundos);
      if (segundos === 0 && !disparou) {
        disparou = true;
        onExpirarRef.current();
      }
    };

    atualizar();
    const intervalo = setInterval(atualizar, 1000);
    return () => clearInterval(intervalo);
  }, [expiraEm, ativo]);

  return restante;
}

/** Formata segundos como mm:ss (ex.: 899 -> "14:59"). */
export function formatarMinutosSegundos(totalSegundos: number): string {
  const minutos = Math.floor(totalSegundos / 60);
  const segundos = totalSegundos % 60;
  return `${String(minutos).padStart(2, "0")}:${String(segundos).padStart(2, "0")}`;
}
