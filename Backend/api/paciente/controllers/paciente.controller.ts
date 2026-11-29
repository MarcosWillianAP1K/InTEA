// ==============================================================================
// InTEA: Controller de Pacientes (Camada HTTP / Thin Controller)
// ==============================================================================
// Padrão Arquitetural: Envelope Pattern Categorizado e Sanitização Estrita
// ==============================================================================

import { Request, Response } from 'express';
import { CriarPacienteDTO, AtualizarPacienteDTO, FiltrosPacienteDTO } from '../models/paciente.model.js';
import { PacienteService, PacienteServiceError } from '../services/paciente.service.js';
import { PacienteHistoricoService } from '../services/paciente-historico.service.js';
import { PacienteExportarHistoricoService } from '../services/paciente-exportar-historico.service.js';
import { AuthenticatedRequest } from '../../../core/middlewares/auth.middleware.js';
import { obterMensagemErro } from '../../../core/utils/formatters.js';
import { validarUUID } from '../../../core/utils/validators.js';
import { extrairContextoHttp } from '../../../core/utils/http-context.js';

// ==============================================================================
// Tipos de Sanitização de Saída (Zero any)
// ==============================================================================

export interface PacienteSanitizado {
  id: string;
  nome: string;
  data_nascimento: string;
  cpf: string | null;
  telefone: string | null;
  cep: string | null;
  cidade: string | null;
  estado: string | null;
  endereco: string | null;
  bairro: string | null;
  numero: string | null;
  complemento: string | null;
  clinica_id: string | null;
  status_ativo: boolean;
  ultima_sessao_em?: string | null;
  dados_clinicos?: {
    diagnostico_base?: string | null;
    gatilhos_sensoriais?: string[];
    observacoes_gerais?: string | null;
  } | null;
  responsaveis?: ResponsavelSanitizado[];
  created_at?: string;
  updated_at?: string;
}

export interface ResponsavelSanitizado {
  id?: string;
  nome: string;
  cpf: string | null;
  data_nascimento: string | null;
  telefone: string | null;
  email: string | null;
  parentesco: string | null;
  tipo_responsavel?: string | null;
  cep: string | null;
  cidade: string | null;
  estado: string | null;
  endereco: string | null;
  bairro: string | null;
  numero: string | null;
  complemento: string | null;
  principal?: boolean;
}

import { eventBus } from '../../../core/events/event-bus.js';

export interface TerapeutaSanitizado {
  id: string;
  nome: string;
  email: string | null;
  telefone?: string | null;
  crefito?: string | null;
  registro_profissional?: string | null;
  especialidade?: string | null;
  created_at?: string;
  eh_responsavel?: boolean;
  papel_equipe?: 'Especialista Responsável' | 'Especialista Vinculado';
}

/**
 * Sanitizes the patient record by removing nested or sensitive fields.
 */
function sanitizarPaciente(paciente: unknown): PacienteSanitizado | null {
  if (!paciente || typeof paciente !== 'object') return null;
  const p = paciente as Record<string, unknown>;

  const rawDados = Array.isArray(p.dados_clinicos) ? p.dados_clinicos[0] : p.dados_clinicos;
  const dadosClinicos =
    rawDados && typeof rawDados === 'object'
      ? {
          diagnostico_base:
            (rawDados as Record<string, unknown>).diagnostico_base !== undefined &&
            (rawDados as Record<string, unknown>).diagnostico_base !== null
              ? String((rawDados as Record<string, unknown>).diagnostico_base)
              : null,
          gatilhos_sensoriais: Array.isArray((rawDados as Record<string, unknown>).gatilhos_sensoriais)
            ? ((rawDados as Record<string, unknown>).gatilhos_sensoriais as unknown[]).map(String)
            : [],
          observacoes_gerais:
            (rawDados as Record<string, unknown>).observacoes_gerais !== undefined &&
            (rawDados as Record<string, unknown>).observacoes_gerais !== null
              ? String((rawDados as Record<string, unknown>).observacoes_gerais)
              : null,
        }
      : undefined;

  const responsaveisSanitizados = Array.isArray(p.responsaveis)
    ? p.responsaveis
        .map((r) => sanitizarResponsavel(r))
        .filter((r): r is ResponsavelSanitizado => r !== null)
    : undefined;

  return {
    id: String(p.id ?? ''),
    nome: String(p.nome ?? ''),
    data_nascimento: String(p.data_nascimento ?? ''),
    cpf: p.cpf !== undefined && p.cpf !== null ? String(p.cpf) : null,
    telefone: p.telefone !== undefined && p.telefone !== null ? String(p.telefone) : null,
    cep: p.cep !== undefined && p.cep !== null ? String(p.cep) : null,
    cidade: p.cidade !== undefined && p.cidade !== null ? String(p.cidade) : null,
    estado: p.estado !== undefined && p.estado !== null ? String(p.estado) : null,
    endereco: p.endereco !== undefined && p.endereco !== null ? String(p.endereco) : null,
    bairro: p.bairro !== undefined && p.bairro !== null ? String(p.bairro) : null,
    numero: p.numero !== undefined && p.numero !== null ? String(p.numero) : null,
    complemento: p.complemento !== undefined && p.complemento !== null ? String(p.complemento) : null,
    clinica_id: p.clinica_id !== undefined && p.clinica_id !== null ? String(p.clinica_id) : null,
    status_ativo: p.status_ativo !== false,
    ultima_sessao_em:
      p.ultima_sessao_em !== undefined && p.ultima_sessao_em !== null
        ? String(p.ultima_sessao_em)
        : null,
    ...(dadosClinicos ? { dados_clinicos: dadosClinicos } : {}),
    ...(responsaveisSanitizados ? { responsaveis: responsaveisSanitizados } : {}),
    ...(p.created_at ? { created_at: String(p.created_at) } : {}),
    ...(p.updated_at ? { updated_at: String(p.updated_at) } : {}),
  };
}

/**
 * Sanitizes data of the legal guardian linked to the patient, preserving complete registration fields.
 */
function sanitizarResponsavel(r: unknown): ResponsavelSanitizado | null {
  if (!r || typeof r !== 'object') return null;
  const outer = r as Record<string, unknown>;
  const raw = ('responsavel' in outer && outer.responsavel && typeof outer.responsavel === 'object')
    ? (outer.responsavel as Record<string, unknown>)
    : outer;

  const parentescoValue =
    raw.parentesco !== undefined && raw.parentesco !== null
      ? String(raw.parentesco)
      : outer.parentesco !== undefined && outer.parentesco !== null
        ? String(outer.parentesco)
        : null;

  const isPrincipal = Boolean(
    raw.principal ??
      raw.is_principal ??
      outer.principal ??
      (outer.tipo_responsavel === 'principal')
  );

  return {
    id: raw.id !== undefined && raw.id !== null ? String(raw.id) : undefined,
    nome: String(raw.nome ?? ''),
    cpf: raw.cpf !== undefined && raw.cpf !== null ? String(raw.cpf) : null,
    data_nascimento:
      raw.data_nascimento !== undefined && raw.data_nascimento !== null
        ? String(raw.data_nascimento)
        : null,
    telefone: raw.telefone !== undefined && raw.telefone !== null ? String(raw.telefone) : null,
    email: raw.email !== undefined && raw.email !== null ? String(raw.email) : null,
    parentesco: parentescoValue,
    tipo_responsavel:
      typeof raw.tipo_responsavel === 'string'
        ? raw.tipo_responsavel
        : typeof outer.tipo_responsavel === 'string'
          ? outer.tipo_responsavel
          : isPrincipal
            ? 'principal'
            : null,
    cep: raw.cep !== undefined && raw.cep !== null ? String(raw.cep) : null,
    cidade: raw.cidade !== undefined && raw.cidade !== null ? String(raw.cidade) : null,
    estado: raw.estado !== undefined && raw.estado !== null ? String(raw.estado) : null,
    endereco: raw.endereco !== undefined && raw.endereco !== null ? String(raw.endereco) : null,
    bairro: raw.bairro !== undefined && raw.bairro !== null ? String(raw.bairro) : null,
    numero: raw.numero !== undefined && raw.numero !== null ? String(raw.numero) : null,
    complemento:
      raw.complemento !== undefined && raw.complemento !== null ? String(raw.complemento) : null,
    principal: isPrincipal,
  };
}

/**
 * Sanitizes data of the therapist linked to the multidisciplinary team.
 */
function sanitizarTerapeuta(t: unknown): TerapeutaSanitizado | null {
  if (!t || typeof t !== 'object') return null;
  const outer = t as Record<string, unknown>;
  const raw = ('terapeuta' in outer && outer.terapeuta && typeof outer.terapeuta === 'object')
    ? (outer.terapeuta as Record<string, unknown>)
    : outer;

  const createdAt =
    typeof outer.created_at === 'string' && outer.created_at
      ? outer.created_at
      : typeof raw.created_at === 'string' && raw.created_at
        ? raw.created_at
        : undefined;

  const ehResponsavel =
    typeof outer.eh_responsavel === 'boolean'
      ? outer.eh_responsavel
      : typeof raw.eh_responsavel === 'boolean'
        ? raw.eh_responsavel
        : undefined;

  const papelEquipe =
    outer.papel_equipe === 'Especialista Responsável' || outer.papel_equipe === 'Especialista Vinculado'
      ? outer.papel_equipe
      : raw.papel_equipe === 'Especialista Responsável' || raw.papel_equipe === 'Especialista Vinculado'
        ? raw.papel_equipe
        : undefined;

  return {
    id: String(raw.id ?? ''),
    nome: String(raw.nome ?? ''),
    email: raw.email !== undefined && raw.email !== null ? String(raw.email) : null,
    ...(raw.telefone !== undefined ? { telefone: raw.telefone !== null ? String(raw.telefone) : null } : {}),
    ...(raw.crefito !== undefined ? { crefito: raw.crefito !== null ? String(raw.crefito) : null } : {}),
    ...(raw.registro_profissional !== undefined ? { registro_profissional: raw.registro_profissional !== null ? String(raw.registro_profissional) : null } : {}),
    ...(raw.especialidade !== undefined ? { especialidade: raw.especialidade !== null ? String(raw.especialidade) : null } : {}),
    ...(createdAt !== undefined ? { created_at: createdAt } : {}),
    ...(ehResponsavel !== undefined ? { eh_responsavel: ehResponsavel } : {}),
    ...(papelEquipe !== undefined ? { papel_equipe: papelEquipe } : {}),
  };
}

export class PacienteController {
  /**
   * Handles GET /api/paciente to list patients with optional filtering, search, and pagination.
   *
   * Canonical Format:
   * {
   *   "data": {
   *     "pacientes": [ ... ],
   *     "meta": { "total": number, "pagina": number, "limite": number, "total_paginas": number }
   *   },
   *   "message": "Pacientes listados com sucesso."
   * }
   */
  private static async executarListagem(
    origem: Record<string, unknown>,
    usuarioLogado: AuthenticatedRequest['user'],
    res: Response,
    contextoLog: string,
  ): Promise<void> {
    try {
      const verTodosPacientes =
        origem.all === true ||
        origem.all === 'true' ||
        origem.todos === true ||
        origem.todos === 'true';

      const filtros: FiltrosPacienteDTO = {
        incluirInativos:
          origem.incluirInativos === true || origem.incluirInativos === 'true',
        nome: typeof origem.nome === 'string' ? origem.nome : undefined,
        cpf: typeof origem.cpf === 'string' ? origem.cpf : undefined,
        idadeMin:
          origem.idadeMin !== undefined && origem.idadeMin !== ''
            ? Number(origem.idadeMin)
            : undefined,
        idadeMax:
          origem.idadeMax !== undefined && origem.idadeMax !== ''
            ? Number(origem.idadeMax)
            : undefined,
        page:
          origem.page !== undefined && origem.page !== ''
            ? Number(origem.page)
            : undefined,
        limit:
          origem.limit !== undefined && origem.limit !== ''
            ? Number(origem.limit)
            : undefined,
        terapeutaId: undefined,
      };

      const resultado = await PacienteService.listar(
        filtros,
        usuarioLogado,
        verTodosPacientes,
      );

      const pacientesSanitizados = (resultado.data || [])
        .map((p) => sanitizarPaciente(p))
        .filter((p): p is PacienteSanitizado => p !== null);

      res.status(200).json({
        data: {
          pacientes: pacientesSanitizados,
          meta: {
            total: resultado.meta?.total ?? 0,
            pagina: resultado.meta?.page ?? 1,
            limite: resultado.meta?.limit ?? 10,
            total_paginas: resultado.meta?.totalPages ?? 1,
          },
        },
        message: 'Pacientes listados com sucesso.',
      });
    } catch (error: unknown) {
      if (error instanceof PacienteServiceError) {
        res.status(error.statusCode).json({
          error: error.message,
          detalhes: error.detalhes,
        });
        return;
      }
      console.error(`[${contextoLog}]`, error);
      res.status(500).json({
        error: 'Erro interno ao listar pacientes.',
        detalhes: obterMensagemErro(error),
      });
    }
  }

  static async listar(req: Request, res: Response): Promise<void> {
    await PacienteController.executarListagem(
      (req.query || {}) as Record<string, unknown>,
      (req as AuthenticatedRequest).user,
      res,
      'PacienteController.listar',
    );
  }

  static async buscar(req: Request, res: Response): Promise<void> {
    await PacienteController.executarListagem(
      ((req.body || {}) as Record<string, unknown>),
      (req as AuthenticatedRequest).user,
      res,
      'PacienteController.buscar',
    );
  }

  /**
   * Handles GET /api/paciente/:id to retrieve a single patient by UUID with relations.
   *
   * Canonical Format:
   * {
   *   "data": {
   *     "paciente": { ... },
   *     "responsaveis": [ ... ],
   *     "dados_clinicos": { ... },
   *     "gatilhos": [ ... ],
   *     "laudos": [ ... ],
   *     "terapeuta_responsavel_id": string | null,
   *     "meta": { "total_responsaveis": number, "ultima_atualizacao": string }
   *   },
   *   "message": "Paciente recuperado com sucesso."
   * }
   */
  static async buscarPorId(req: Request, res: Response): Promise<void> {
    try {
      const id = String(req.params.id);
      const paciente = await PacienteService.buscarPorId(id);

      if (!paciente) {
        res.status(404).json({ error: 'Paciente não encontrado.' });
        return;
      }

      const pacienteSanitizado = sanitizarPaciente(paciente);
      const responsaveisSanitizados = Array.isArray(paciente.responsaveis)
        ? paciente.responsaveis.map((r) => sanitizarResponsavel(r)).filter((r): r is ResponsavelSanitizado => r !== null)
        : [];
      const dadosClinicos = (paciente as { dados_clinicos?: unknown }).dados_clinicos ?? {};
      const gatilhos = Array.isArray((paciente as { gatilhos?: unknown }).gatilhos)
        ? ((paciente as { gatilhos: unknown[] }).gatilhos)
        : [];
      const laudos = Array.isArray((paciente as { laudos?: unknown }).laudos)
        ? ((paciente as { laudos: unknown[] }).laudos)
        : [];
      const terapeutaResponsavelId =
        typeof (paciente as { terapeuta_responsavel_id?: unknown }).terapeuta_responsavel_id === 'string'
          ? (paciente as { terapeuta_responsavel_id: string }).terapeuta_responsavel_id
          : null;

      res.status(200).json({
        data: {
          paciente: pacienteSanitizado,
          responsaveis: responsaveisSanitizados,
          dados_clinicos: dadosClinicos,
          gatilhos,
          laudos,
          terapeuta_responsavel_id: terapeutaResponsavelId,
          meta: {
            total_responsaveis: responsaveisSanitizados.length,
            ultima_atualizacao: paciente.updated_at || paciente.created_at || new Date().toISOString(),
          },
        },
        message: 'Paciente recuperado com sucesso.',
      });
    } catch (error: unknown) {
      if (error instanceof PacienteServiceError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      console.error('[PacienteController.buscarPorId]', error);
      res.status(500).json({ error: 'Erro interno ao buscar paciente.' });
    }
  }

  /**
   * Handles POST /api/paciente to create a new patient with sanitized demographic data.
   *
   * Canonical Format:
   * {
   *   "data": {
   *     "paciente": { ... },
   *     "responsavel": { ... } | null
   *   },
   *   "message": "Paciente cadastrado com sucesso."
   * }
   */
  static async criar(req: Request, res: Response): Promise<void> {
    try {
      const dto: CriarPacienteDTO = req.body;
      const usuarioLogado = (req as AuthenticatedRequest).user;
      const novoPaciente = await PacienteService.criar(dto, usuarioLogado);
      const { ip, userAgent } = extrairContextoHttp(req);

      eventBus.emitir('auditoria:evento', {
        entidade: 'paciente',
        acao: 'paciente_criado',
        origem: 'sistema_admin',
        terapeutaId: usuarioLogado?.id ?? null,
        pacienteId: novoPaciente.id,
        clinicaId: novoPaciente.clinica_id ?? null,
        recursoId: novoPaciente.id,
        descricao: `Cadastro de paciente '${novoPaciente.nome}' criado.`,
        detalhes: { paciente_id: novoPaciente.id, nome: novoPaciente.nome },
        ip,
        userAgent,
      });

      const pacienteSanitizado = sanitizarPaciente(novoPaciente);
      const responsavelSanitizado = Array.isArray(novoPaciente.responsaveis) && novoPaciente.responsaveis.length > 0
        ? sanitizarResponsavel(novoPaciente.responsaveis[0])
        : (dto.responsavel ? sanitizarResponsavel(dto.responsavel) : null);

      res.status(201).json({
        data: {
          paciente: pacienteSanitizado,
          responsavel: responsavelSanitizado,
        },
        message: 'Paciente cadastrado com sucesso.',
      });
    } catch (error: unknown) {
      if (error instanceof PacienteServiceError) {
        res.status(error.statusCode).json({
          error: error.message,
          erros: error.detalhes,
        });
        return;
      }

      const msg = obterMensagemErro(error);
      const isDuplicate =
        msg.includes('duplicate key') ||
        msg.includes('violates unique constraint') ||
        msg.includes('chave duplicada') ||
        msg.includes('restrição de unicidade') ||
        msg.includes('Já existe um paciente') ||
        msg.includes('23505');

      if (isDuplicate) {
        res.status(409).json({
          error: msg.includes('ativo') ? msg : 'Já existe um paciente cadastrado com este CPF.',
        });
        return;
      }

      console.error('[PacienteController.criar]', error);
      res.status(500).json({ error: 'Erro interno ao cadastrar paciente.', detalhes: msg });
    }
  }

  /**
   * Handles PUT / PATCH /api/paciente/:id to update fields of an existing patient.
   *
   * Canonical Format:
   * {
   *   "data": {
   *     "paciente": { ... }
   *   },
   *   "message": "Paciente atualizado com sucesso."
   * }
   */
  static async atualizar(req: Request, res: Response): Promise<void> {
    try {
      const id = String(req.params.id);
      const dto: AtualizarPacienteDTO = req.body;

      const pacienteAtualizado = await PacienteService.atualizar(id, dto);
      const { ip, userAgent } = extrairContextoHttp(req);

      eventBus.emitir('auditoria:evento', {
        entidade: 'paciente',
        acao: 'paciente_atualizado',
        origem: 'sistema_admin',
        terapeutaId: (req as AuthenticatedRequest).user?.id ?? null,
        pacienteId: pacienteAtualizado.id,
        clinicaId: pacienteAtualizado.clinica_id ?? null,
        recursoId: pacienteAtualizado.id,
        descricao: `Dados cadastrais do paciente '${pacienteAtualizado.nome}' atualizados.`,
        detalhes: { paciente_id: pacienteAtualizado.id },
        ip,
        userAgent,
      });

      res.status(200).json({
        data: {
          paciente: sanitizarPaciente(pacienteAtualizado),
        },
        message: 'Paciente atualizado com sucesso.',
      });
    } catch (error: unknown) {
      if (error instanceof PacienteServiceError) {
        res.status(error.statusCode).json({
          error: error.message,
          erros: error.detalhes,
        });
        return;
      }

      const msg = obterMensagemErro(error);
      const isDuplicate =
        msg.includes('duplicate key') ||
        msg.includes('violates unique constraint') ||
        msg.includes('chave duplicada') ||
        msg.includes('restrição de unicidade') ||
        msg.includes('23505');

      if (isDuplicate) {
        res.status(409).json({ error: 'Já existe outro paciente cadastrado com este CPF.' });
        return;
      }

      console.error('[PacienteController.atualizar]', error);
      res.status(500).json({ error: 'Erro interno ao atualizar paciente.', detalhes: msg });
    }
  }

  /**
   * Handles DELETE /api/paciente/:id applying soft deletion.
   *
   * Canonical Format:
   * {
   *   "data": {
   *     "paciente": { ... }
   *   },
   *   "message": "Paciente desativado com sucesso (soft delete aplicado)."
   * }
   */
  static async desativar(req: Request, res: Response): Promise<void> {
    try {
      const id = String(req.params.id);
      const { paciente, jaInativo } = await PacienteService.desativar(id);
      if (!jaInativo) {
        const { ip, userAgent } = extrairContextoHttp(req);
        eventBus.emitir('auditoria:evento', {
          entidade: 'paciente',
          acao: 'paciente_desativado',
          origem: 'sistema_admin',
          terapeutaId: (req as AuthenticatedRequest).user?.id ?? null,
          pacienteId: paciente.id,
          clinicaId: paciente.clinica_id ?? null,
          recursoId: paciente.id,
          descricao: `Prontuário do paciente '${paciente.nome}' desativado logicamente (RN05).`,
          detalhes: { paciente_id: paciente.id },
          ip,
          userAgent,
        });
      }

      res.status(200).json({
        data: {
          paciente: sanitizarPaciente(paciente),
        },
        message: jaInativo
          ? 'O paciente já se encontra inativo.'
          : 'Paciente desativado com sucesso (soft delete aplicado).',
      });
    } catch (error: unknown) {
      if (error instanceof PacienteServiceError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      console.error('[PacienteController.desativar]', error);
      res.status(500).json({ error: 'Erro interno ao desativar paciente.' });
    }
  }

  /**
   * Handles PATCH /api/paciente/:id/reativar to reactivate an inactive patient record.
   *
   * Canonical Format:
   * {
   *   "data": {
   *     "paciente": { ... }
   *   },
   *   "message": "Paciente reativado com sucesso."
   * }
   */
  static async reativar(req: Request, res: Response): Promise<void> {
    try {
      const id = String(req.params.id);
      const pacienteReativado = await PacienteService.reativar(id);
      const { ip, userAgent } = extrairContextoHttp(req);

      eventBus.emitir('auditoria:evento', {
        entidade: 'paciente',
        acao: 'paciente_reativado',
        origem: 'sistema_admin',
        terapeutaId: (req as AuthenticatedRequest).user?.id ?? null,
        pacienteId: pacienteReativado.id,
        clinicaId: pacienteReativado.clinica_id ?? null,
        recursoId: pacienteReativado.id,
        descricao: `Prontuário do paciente '${pacienteReativado.nome}' reativado.`,
        detalhes: { paciente_id: pacienteReativado.id },
        ip,
        userAgent,
      });

      res.status(200).json({
        data: {
          paciente: sanitizarPaciente(pacienteReativado),
        },
        message: 'Paciente reativado com sucesso.',
      });
    } catch (error: unknown) {
      if (error instanceof PacienteServiceError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      console.error('[PacienteController.reativar]', error);
      res.status(500).json({ error: 'Erro interno ao reativar paciente.' });
    }
  }

  /**
   * Handles DELETE /api/paciente/:id/hard to permanently delete a patient (testing/dev).
   *
   * Canonical Format:
   * {
   *   "data": {
   *     "paciente": { "id": string, "removido": true }
   *   },
   *   "message": "Paciente excluído fisicamente do banco com sucesso (hard delete para testes)."
   * }
   */
  static async deletarHard(req: Request, res: Response): Promise<void> {
    try {
      const id = String(req.params.id);
      await PacienteService.deletarHard(id);

      res.status(200).json({
        data: {
          paciente: {
            id,
            removido: true,
          },
        },
        message: 'Paciente excluído fisicamente do banco com sucesso (hard delete para testes).',
      });
    } catch (error: unknown) {
      if (error instanceof PacienteServiceError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      console.error('[PacienteController.deletarHard]', error);
      res.status(500).json({
        error: obterMensagemErro(error) || 'Erro interno ao realizar exclusão física do paciente.',
      });
    }
  }

  /**
   * Handles POST /api/paciente/:id/terapeutas to associate a therapist with a patient.
   *
   * Canonical Format:
   * {
   *   "data": {
   *     "vinculo": { "paciente_id": string, "terapeuta_id": string }
   *   },
   *   "message": "Terapeuta vinculado ao paciente com sucesso."
   * }
   */
  static async vincularTerapeuta(req: Request, res: Response): Promise<void> {
    try {
      const pacienteId = String(req.params.id);
      const { terapeuta_id } = req.body || {};
      const authReq = req as AuthenticatedRequest;

      if (!terapeuta_id || typeof terapeuta_id !== 'string') {
        res.status(400).json({ error: 'O campo "terapeuta_id" (UUID) é obrigatório.' });
        return;
      }

      await PacienteService.vincularTerapeuta(pacienteId, terapeuta_id, authReq.user);

      try {
        const terapeutaAutorId = authReq.user?.id || terapeuta_id;
        const ip =
          (typeof req.headers?.['x-forwarded-for'] === 'string'
            ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
            : null) ||
          req.ip ||
          null;
        const userAgent =
          typeof req.headers?.['user-agent'] === 'string' ? req.headers['user-agent'] : null;

        eventBus.emitir('vinculo:criado', {
          pacienteId,
          terapeutaAutorId,
          terapeutaAlvoId: terapeuta_id,
          ip,
          userAgent,
        });
      } catch {
        // Silencioso para não afetar resposta HTTP
      }

      res.status(201).json({
        data: {
          vinculo: {
            paciente_id: pacienteId,
            terapeuta_id,
          },
        },
        message: 'Terapeuta vinculado ao paciente com sucesso.',
      });
    } catch (error: unknown) {
      if (error instanceof PacienteServiceError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }

      const msg = obterMensagemErro(error);
      if (msg.includes('não encontrado')) {
        res.status(404).json({ error: msg });
        return;
      }

      if (msg.includes('Bloqueio de segurança') || msg.includes('clínicas diferentes') || msg.includes('Acesso negado')) {
        res.status(403).json({ error: msg });
        return;
      }

      if (
        msg.includes('já está vinculado') ||
        msg.includes('Conflito de vínculo') ||
        msg.includes('Vínculo já existente') ||
        msg.includes('duplicate key') ||
        msg.includes('23505')
      ) {
        res.status(409).json({ error: msg });
        return;
      }

      if (msg.includes('inativo')) {
        res.status(400).json({ error: msg });
        return;
      }

      console.error('[PacienteController.vincularTerapeuta]', error);
      res.status(500).json({
        error: 'Erro ao vincular terapeuta ao paciente.',
        detalhes: msg,
      });
    }
  }

  /**
   * Handles DELETE /api/paciente/:id/terapeutas/:terapeutaId to unlink a therapist.
   *
   * Canonical Format:
   * {
   *   "data": {
   *     "vinculo": { "paciente_id": string, "terapeuta_id": string, "status": "removido" }
   *   },
   *   "message": "Vínculo do terapeuta com o paciente removido com sucesso."
   * }
   */
  static async desvincularTerapeuta(req: Request, res: Response): Promise<void> {
    try {
      const pacienteId = String(req.params.id);
      const terapeutaId = String(req.params.terapeutaId);
      const authReq = req as AuthenticatedRequest;

      await PacienteService.desvincularTerapeuta(pacienteId, terapeutaId, authReq.user);

      try {
        const terapeutaAutorId = authReq.user?.id || terapeutaId;
        const ip =
          (typeof req.headers?.['x-forwarded-for'] === 'string'
            ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
            : null) ||
          req.ip ||
          null;
        const userAgent =
          typeof req.headers?.['user-agent'] === 'string' ? req.headers['user-agent'] : null;

        eventBus.emitir('vinculo:removido', {
          pacienteId,
          terapeutaAutorId,
          terapeutaAlvoId: terapeutaId,
          ip,
          userAgent,
        });
      } catch {
        // Silencioso para não afetar resposta HTTP
      }

      res.status(200).json({
        data: {
          vinculo: {
            paciente_id: pacienteId,
            terapeuta_id: terapeutaId,
            status: 'removido',
          },
        },
        message: 'Vínculo do terapeuta com o paciente removido com sucesso.',
      });
    } catch (error: unknown) {
      if (error instanceof PacienteServiceError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }

      const msg = obterMensagemErro(error);
      if (msg.includes('não encontrado')) {
        res.status(404).json({ error: msg });
        return;
      }

      if (msg.includes('Acesso negado')) {
        res.status(403).json({ error: msg });
        return;
      }

      if (msg.includes('Operação bloqueada') || msg.includes('único especialista')) {
        res.status(409).json({ error: msg });
        return;
      }

      console.error('[PacienteController.desvincularTerapeuta]', error);
      res.status(500).json({
        error: 'Erro ao remover vínculo do terapeuta.',
        detalhes: msg,
      });
    }
  }

  /**
   * Handles GET /api/paciente/:id/terapeutas to retrieve all linked therapists.
   *
   * Canonical Format:
   * {
   *   "data": {
   *     "terapeutas": [ ... ],
   *     "meta": { "total": number }
   *   },
   *   "message": "Terapeutas vinculados listados com sucesso."
   * }
   */
  static async listarTerapeutas(req: Request, res: Response): Promise<void> {
    try {
      const pacienteId = String(req.params.id);
      const terapeutas = await PacienteService.listarTerapeutas(pacienteId);

      const terapeutasSanitizados = (terapeutas || [])
        .map((t) => sanitizarTerapeuta(t))
        .filter((t): t is TerapeutaSanitizado => t !== null);

      res.status(200).json({
        data: {
          terapeutas: terapeutasSanitizados,
          meta: {
            total: terapeutasSanitizados.length,
          },
        },
        message: 'Terapeutas vinculados listados com sucesso.',
      });
    } catch (error: unknown) {
      if (error instanceof PacienteServiceError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }

      const msg = obterMensagemErro(error);
      if (msg.includes('não encontrado')) {
        res.status(404).json({ error: msg });
        return;
      }

      console.error('[PacienteController.listarTerapeutas]', error);
      res.status(500).json({
        error: 'Erro ao listar terapeutas vinculados.',
        detalhes: msg,
      });
    }
  }

  /**
   * Handles GET /api/paciente/:id/historico to retrieve longitudinal patient history
   * with universal engagement metrics and game-specific metric series.
   *
   * Canonical Format:
   * {
   *   "data": {
   *     "engajamento": { ... },
   *     "jogos": [ ... ],
   *     "meta": { ... }
   *   },
   *   "message": "Histórico geral de engajamento do paciente recuperado com sucesso."
   * }
   */
  static async buscarHistoricoGeral(req: Request, res: Response): Promise<void> {
    try {
      const pacienteId = String(req.params.id);

      if (!validarUUID(pacienteId)) {
        res.status(400).json({ error: 'O identificador do paciente deve ser um UUID válido.' });
        return;
      }

      // Proteção contra uso indevido de jogoId nesta rota (T1-P1)
      if (req.query.jogoId) {
        res.status(400).json({
          error: 'Para consultar o histórico de um jogo específico, use GET /api/paciente/:id/historico/jogo/:jogoId',
        });
        return;
      }

      const filtros = {
        dataInicio: typeof req.query.dataInicio === 'string' && req.query.dataInicio.trim() ? req.query.dataInicio.trim() : undefined,
        dataFim: typeof req.query.dataFim === 'string' && req.query.dataFim.trim() ? req.query.dataFim.trim() : undefined,
      };

      const resultado = await PacienteHistoricoService.buscarHistoricoGeral(pacienteId, filtros);

      res.status(200).json({
        data: {
          engajamento: resultado.engajamento,
          jogos: resultado.jogos,
          meta: resultado.meta,
        },
        message: 'Histórico geral de engajamento do paciente recuperado com sucesso.',
      });
    } catch (error: unknown) {
      if (error instanceof PacienteServiceError) {
        res.status(error.statusCode).json({
          error: error.message,
          ...(typeof error.detalhes === 'object' && error.detalhes !== null ? error.detalhes : { detalhes: error.detalhes }),
        });
        return;
      }

      console.error('[PacienteController.buscarHistoricoGeral]', error);
      res.status(500).json({
        error: 'Erro interno ao consultar histórico geral do paciente.',
        detalhes: obterMensagemErro(error),
      });
    }
  }

  /**
   * Handles GET /api/paciente/:id/historico/jogo/:jogoId to retrieve specific game metric series.
   *
   * Canonical Format:
   * {
   *   "data": {
   *     "jogo": { ... },
   *     "metricas_declaradas": [ ... ],
   *     "series_temporais": [ ... ],
   *     "sessoes": [ ... ],
   *     "meta": { ... }
   *   },
   *   "message": "Histórico do jogo para o paciente recuperado com sucesso."
   * }
   */
  static async buscarHistoricoJogo(req: Request, res: Response): Promise<void> {
    try {
      const pacienteId = String(req.params.id);
      const jogoId = String(req.params.jogoId);
      if (!validarUUID(pacienteId)) {
        res.status(400).json({ error: 'O identificador do paciente deve ser um UUID válido.' });
        return;
      }

      if (!validarUUID(jogoId)) {
        res.status(400).json({ error: 'O identificador do jogo deve ser um UUID válido.' });
        return;
      }

      const filtros = {
        sessaoId: typeof req.query.sessaoId === 'string' && req.query.sessaoId.trim() ? req.query.sessaoId.trim() : undefined,
        dataInicio: typeof req.query.dataInicio === 'string' && req.query.dataInicio.trim() ? req.query.dataInicio.trim() : undefined,
        dataFim: typeof req.query.dataFim === 'string' && req.query.dataFim.trim() ? req.query.dataFim.trim() : undefined,
        page: req.query.page !== undefined ? Number(req.query.page) : undefined,
        limit: req.query.limit !== undefined ? Number(req.query.limit) : undefined,
      };

      const resultado = await PacienteHistoricoService.buscarHistoricoJogo(pacienteId, jogoId, filtros);

      res.status(200).json({
        data: {
          jogo: resultado.jogo,
          metricas_declaradas: resultado.metricas_declaradas,
          series_temporais: resultado.series_temporais,
          sessoes: resultado.sessoes,
          meta: resultado.meta,
        },
        message: 'Histórico do jogo para o paciente recuperado com sucesso.',
      });
    } catch (error: unknown) {
      if (error instanceof PacienteServiceError) {
        res.status(error.statusCode).json({
          error: error.message,
          ...(typeof error.detalhes === 'object' && error.detalhes !== null ? error.detalhes : { detalhes: error.detalhes }),
        });
        return;
      }

      console.error('[PacienteController.buscarHistoricoJogo]', error);
      res.status(500).json({
        error: 'Erro interno ao consultar histórico do jogo para o paciente.',
        detalhes: obterMensagemErro(error),
      });
    }
  }

  /**
   * Compatibility alias for unified longitudinal patient history queries.
   * Route Delegation: Delegates request handling directly to `buscarHistoricoGeral`.
   *
   * @param req - Authenticated Express request with patient UUID
   * @param res - Express response returning consolidated history
   * @returns Resolves when HTTP response has been sent
   */
  static async buscarHistorico(req: Request, res: Response): Promise<void> {
    return PacienteController.buscarHistoricoGeral(req, res);
  }

  /**
   * Handles GET /api/paciente/:id/prontuario/exportar to export longitudinal clinical report in PDF.
   */
  static async exportarProntuario(req: Request, res: Response): Promise<void> {
    try {
      const pacienteId = String(req.params.id || '').trim();
      const usuarioLogado = (req as AuthenticatedRequest).user;

      const resultado = await PacienteExportarHistoricoService.exportarProntuario(pacienteId, usuarioLogado);

      if (!resultado.sucesso) {
        res.status(resultado.statusHttp).json({ error: resultado.erro });
        return;
      }

      const { ip, userAgent } = extrairContextoHttp(req);
      eventBus.emitir('auditoria:evento', {
        entidade: 'exportacao',
        acao: 'exportacao_prontuario',
        origem: 'terapeuta_web',
        terapeutaId: usuarioLogado?.id ?? null,
        pacienteId,
        recursoId: pacienteId,
        descricao: 'Exportação longitudinal do prontuário clínico do paciente (PDF).',
        detalhes: { formato: 'PDF', arquivo: resultado.filename },
        ip,
        userAgent,
      });

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${resultado.filename}"`);
      res.status(200).send(resultado.pdfBuffer);
    } catch (error: unknown) {
      console.error('[PacienteController.exportarProntuario]', error);
      res.status(500).json({
        error: 'Erro interno ao exportar prontuário longitudinal do paciente.',
        detalhes: obterMensagemErro(error),
      });
    }
  }

  /**
   * Handles GET /api/paciente/:id/consentimento to retrieve parental consent history and status (LGPD Art. 14 §1º).
   */
  static async obterConsentimento(req: Request, res: Response): Promise<void> {
    try {
      const pacienteId = String(req.params.id || '').trim();
      const resultado = await PacienteService.obterConsentimento(pacienteId);

      res.status(200).json({
        data: resultado,
        message: 'Consentimento parental consultado com sucesso.',
      });
    } catch (error: unknown) {
      if (error instanceof PacienteServiceError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      console.error('[PacienteController.obterConsentimento]', error);
      res.status(500).json({
        error: 'Erro interno ao consultar consentimento parental.',
        detalhes: obterMensagemErro(error),
      });
    }
  }

  /**
   * Handles POST /api/paciente/:id/consentimento to record parental consent or revocation (LGPD Art. 14 §1º).
   */
  static async registrarConsentimento(req: Request, res: Response): Promise<void> {
    try {
      const pacienteId = String(req.params.id || '').trim();
      const authReq = req as AuthenticatedRequest;
      const terapeutaId = authReq.user?.id || null;

      const { ip: ipOrigem, userAgent } = extrairContextoHttp(req);
      const registro = await PacienteService.registrarConsentimento(
        pacienteId,
        req.body || {},
        {
          terapeutaId,
          ipOrigem,
          userAgent,
        }
      );

      eventBus.emitir('auditoria:evento', {
        entidade: 'paciente',
        acao: 'consentimento_lgpd_registrado',
        origem: 'terapeuta_web',
        terapeutaId,
        pacienteId,
        recursoId: pacienteId,
        descricao: 'Registro ou atualização de termo de consentimento parental (LGPD Art. 14 §1º).',
        detalhes: {
          paciente_id: pacienteId,
          consentimento: registro,
        },
        ip: ipOrigem,
        userAgent,
      });

      res.status(201).json({
        data: {
          ...registro,
          consentimento: registro,
        },
        message: 'Consentimento parental registrado com sucesso (LGPD Art. 14 §1º).',
      });
    } catch (error: unknown) {
      if (error instanceof PacienteServiceError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      console.error('[PacienteController.registrarConsentimento]', error);
      res.status(500).json({
        error: 'Erro interno ao registrar consentimento parental.',
        detalhes: obterMensagemErro(error),
      });
    }
  }
}
