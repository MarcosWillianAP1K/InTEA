import { describe, it, expect } from "vitest";
import { parseErrorBody } from "../utils/request";

describe("shared/utils/request — parseErrorBody", () => {
  it("deve extrair message, codigo, regraViolada, erros e detalhes retornados pelo backend", () => {
    const parsedPtBr = parseErrorBody(
      JSON.stringify({
        error: "Métrica sem tipo explícito no manifesto",
        codigo: "RN02_INVALID_METRIC",
        erros: [{ campo: "tipo_metrica", motivo: "ausente" }],
      }),
    );

    expect(parsedPtBr.message).toBe("Métrica sem tipo explícito no manifesto");
    expect(parsedPtBr.code).toBe("RN02_INVALID_METRIC");
    expect(parsedPtBr.details).toEqual([
      { campo: "tipo_metrica", motivo: "ausente" },
    ]);

    const parsedRegra = parseErrorBody(
      JSON.stringify({
        mensagem: "Acesso restrito ao vínculo institucional",
        regraViolada: "RN04",
        detalhes: { clinicaId: "clinica-b" },
      }),
    );

    expect(parsedRegra.message).toBe("Acesso restrito ao vínculo institucional");
    expect(parsedRegra.code).toBe("RN04");
    expect(parsedRegra.details).toEqual({ clinicaId: "clinica-b" });
  });
});
