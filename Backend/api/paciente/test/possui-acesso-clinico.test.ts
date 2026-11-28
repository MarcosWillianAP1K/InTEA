import { describe, it, expect, vi, afterEach } from 'vitest';
import { supabase } from '../../../core/supabase/supabase.client.js';
import { PacienteModel } from '../models/paciente.model.js';

const PACIENTE = '22222222-2222-4222-8222-222222222222';
const TERAPEUTA = '99999999-9999-4999-8999-999999999999';

type Resposta = { data: unknown; error: unknown };

// Responde por tabela; a query encadeada (.select().eq().eq().maybeSingle()) é a mesma nas três.
function mockTabelas(respostas: Record<string, Resposta>): void {
  vi.spyOn(supabase, 'from').mockImplementation(((tabela: string) => {
    const cadeia = {
      select: () => cadeia,
      eq: () => cadeia,
      maybeSingle: async () => respostas[tabela] ?? { data: null, error: null },
    };
    return cadeia;
  }) as unknown as typeof supabase.from);
}

const pacienteClinicaA = { data: { id: PACIENTE, clinica_id: 'clinica-a' }, error: null };
const terapeutaAtivoA = {
  data: { id: TERAPEUTA, clinica_id: 'clinica-a', is_super_admin: false, status_ativo: true },
  error: null,
};
const comVinculo = { data: { paciente_id: PACIENTE }, error: null };

describe('PacienteModel.possuiAcessoClinico (RN04 fora do Express)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('libera terapeuta ativo, da mesma clínica e com vínculo', async () => {
    mockTabelas({ paciente: pacienteClinicaA, terapeuta: terapeutaAtivoA, terapeuta_paciente: comVinculo });
    expect(await PacienteModel.possuiAcessoClinico(PACIENTE, TERAPEUTA)).toBe(true);
  });

  it('nega sem vínculo', async () => {
    mockTabelas({ paciente: pacienteClinicaA, terapeuta: terapeutaAtivoA });
    expect(await PacienteModel.possuiAcessoClinico(PACIENTE, TERAPEUTA)).toBe(false);
  });

  it('nega terapeuta inativo mesmo com vínculo', async () => {
    mockTabelas({
      paciente: pacienteClinicaA,
      terapeuta: { data: { ...terapeutaAtivoA.data, status_ativo: false }, error: null },
      terapeuta_paciente: comVinculo,
    });
    expect(await PacienteModel.possuiAcessoClinico(PACIENTE, TERAPEUTA)).toBe(false);
  });

  it('nega terapeuta de outra clínica mesmo com vínculo', async () => {
    mockTabelas({
      paciente: pacienteClinicaA,
      terapeuta: { data: { ...terapeutaAtivoA.data, clinica_id: 'clinica-b' }, error: null },
      terapeuta_paciente: comVinculo,
    });
    expect(await PacienteModel.possuiAcessoClinico(PACIENTE, TERAPEUTA)).toBe(false);
  });

  it('libera SuperAdmin do banco sem vínculo', async () => {
    mockTabelas({
      paciente: pacienteClinicaA,
      terapeuta: { data: { ...terapeutaAtivoA.data, clinica_id: 'clinica-b', is_super_admin: true }, error: null },
    });
    expect(await PacienteModel.possuiAcessoClinico(PACIENTE, TERAPEUTA)).toBe(true);
  });

  it('lança erro (para o chamador recusar) quando o banco falha', async () => {
    mockTabelas({ paciente: { data: null, error: { message: 'timeout' } }, terapeuta: terapeutaAtivoA });
    await expect(PacienteModel.possuiAcessoClinico(PACIENTE, TERAPEUTA)).rejects.toThrow();
  });
});
