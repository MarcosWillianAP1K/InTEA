import { Server as SocketIOServer, Socket, Namespace } from 'socket.io';
import { SessaoController } from '../../api/sessao/controllers/sessao.controller.js';
import {
  SessaoReconnectionManager,
  EventoAdvertenciaDesconexao,
  EventoSessaoInterrompida
} from './sessao.reconnection.js';
import { SocketRateLimiter } from './socket.limiter.js';
import { SessaoModel, STATUS_SESSAO, type Sessao, jogoConfereComSessao } from '../../api/sessao/models/sessao.model.js';
import { MAX_TIPO_EVENTO_LENGTH, type RecusaEventoTelemetria, type ResultadoLoteTelemetria } from '../../api/telemetria/models/telemetria.model.js';
import { PacienteModel } from '../../api/paciente/models/paciente.model.js';
import { eventBus } from '../events/event-bus.js';
import { AuditoriaService } from '../../api/auditoria/services/auditoria.service.js';
import { supabase } from '../supabase/supabase.client.js';
import { hasSuperAdminClaim } from '../auth/privilegios.js';

export type RoleSocket = 'terapeuta' | 'dispositivo' | 'observador_equipe' | string;

/** Sessões nesses estados não aceitam ninguém novo na sala. */
const STATUS_SEM_ENTRADA: readonly string[] = [
  STATUS_SESSAO.FINALIZADA,
  STATUS_SESSAO.CANCELADA,
  STATUS_SESSAO.EXPIRADA,
];

export interface EntrarSessaoPayload {
  session_token: string;
  role?: RoleSocket;
  jogo_id?: string;
  dispositivo_info?: Record<string, unknown>;
  terapeuta_id?: string;
  nome?: string;
  especialidade?: string;
  registro_conselho?: string;
}

export interface EspecialistaConectado {
  socket_id: string;
  role: 'terapeuta' | 'observador_equipe' | string;
  terapeuta_id?: string;
  nome?: string;
  especialidade?: string;
  registro_conselho?: string;
  conectado_em: string;
}

export interface EquipePresencaEvento {
  session_token: string;
  total_especialistas: number;
  total_observadores: number;
  especialistas: EspecialistaConectado[];
  timestamp: string;
}

export interface DispositivoConectadoEvento {
  sessao_id?: string;
  session_token: string;
  status_sessao: string;
  modo_sessao?: string;
  dispositivo_info?: Record<string, unknown> | null;
  conectado_em: string;
  jogo?: Record<string, unknown> | null;
  contexto_dda?: Record<string, unknown> | null;
}

export interface DispositivoDesconectadoEvento {
  session_token: string;
  motivo: string;
  timestamp: string;
  ultimo_heartbeat?: number;
}

export interface DispositivoReconectadoEvento {
  session_token: string;
  tempo_offline_ms: number;
  reconectado_em: string;
  status_sessao: string;
  dispositivo_info?: Record<string, unknown> | null;
}

export interface PingPresencaPayload {
  timestamp_cliente?: number;
  bateria?: number;
  qualidade_sinal?: 'excelente' | 'bom' | 'fraco' | string;
}

export interface PongPresencaResposta {
  status: 'online';
  timestamp_servidor: number;
  timestamp_cliente?: number;
  latencia_estimada_ms?: number;
}

export interface DispositivoPresenca {
  session_token: string;
  socket_id: string;
  conectado: boolean;
  ultimo_heartbeat: number;
  conectado_em: string;
  desconectado_em?: string;
  desconectado_timestamp?: number;
  tempo_offline_ms?: number;
  bateria?: number;
  latencia_ms?: number;
  qualidade_sinal?: string;
}

export interface TelemetriaDadosPayload {
  id_metrica: string;
  valor: number | string | boolean;
  [key: string]: unknown;
}

export interface TelemetriaEventoPayload {
  token_sessao?: string;
  session_token?: string;
  data_hora?: string;
  timestamp?: string | number;
  tipo_evento: string;
  dados: TelemetriaDadosPayload;
  [key: string]: unknown;
}

export interface TelemetriaEventoNormalizado {
  session_token: string;
  data_hora: string;
  tipo_evento: string;
  dados: TelemetriaDadosPayload;
  recebido_em: string;
  origem_socket_id: string;
}

export interface ResultadoValidacaoTelemetria {
  valido: boolean;
  erro?: string;
  codigo?: string;
  eventoNormalizado?: TelemetriaEventoNormalizado;
}

export type TelemetriaPersistenciaCallback = (
  sessionToken: string,
  evento: TelemetriaEventoNormalizado
) => Promise<void> | void;

export type EventoLoteNormalizado = TelemetriaEventoNormalizado & { id_evento: string };

export type TelemetriaLotePersistenciaCallback = (
  sessionToken: string,
  eventos: EventoLoteNormalizado[]
) => Promise<ResultadoLoteTelemetria>;

export interface RespostaTelemetriaLote extends ResultadoLoteTelemetria {
  sucesso: boolean;
  erro?: string;
  codigo?: string;
}

const MAX_EVENTOS_POR_LOTE = 100;
const MAX_ID_EVENTO_LENGTH = 64;

export type TipoComandoClinico =
  | 'pausar_jogo'
  | 'retomar_jogo'
  | 'ajustar_dificuldade_dda'
  | 'solicitar_encerramento';

export interface ComandoClinicoPayload {
  session_token?: string;
  token_sessao?: string;
  sessionToken?: string;
  tipo_comando?: TipoComandoClinico | string;
  comando?: TipoComandoClinico | string;
  acao?: TipoComandoClinico | string;
  tipo?: TipoComandoClinico | string;
  parametros?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface ComandoClinicoEventoNormalizado {
  session_token: string;
  tipo_comando: TipoComandoClinico;
  parametros?: Record<string, unknown>;
  timestamp: string;
  emitido_por: string;
}

export interface RespostaComandoAck {
  sucesso: boolean;
  comando?: TipoComandoClinico;
  timestamp?: string;
  erro?: string;
  codigo?: string;
  codigo_detalhado?: string;
}

export interface ResultadoValidacaoComando {
  valido: boolean;
  erro?: string;
  codigo?: string;
  codigoDetalhado?: string;
  comandoNormalizado?: ComandoClinicoEventoNormalizado;
}

export class SessaoGateway {
  private static instance?: SessaoGateway;
  // O event bus é global; registra uma vez e sempre usa a instância atual (os testes recriam o gateway).
  private static ouvindoEncerramento = false;
  private static telemetriaCallback?: TelemetriaPersistenciaCallback;
  private static telemetriaLoteCallback?: TelemetriaLotePersistenciaCallback;
  private io: SocketIOServer;
  private sessaoNamespace: Namespace;
  private presencas: Map<string, DispositivoPresenca> = new Map();
  private especialistasPorSala: Map<string, Map<string, EspecialistaConectado>> = new Map();
  private reconnectionManager: SessaoReconnectionManager = SessaoReconnectionManager.obterInstancia();
  private rateLimiter: SocketRateLimiter = SocketRateLimiter.obterInstancia();

  constructor(io: SocketIOServer) {
    this.io = io;
    this.sessaoNamespace = this.io.of('/sessao');
    this.configurarNamespace();
    this.integrarComSessaoController();
  }

  /**
   * Initializes the singleton WebSocket gateway for the `/sessao` namespace.
   * Real-Time Telemetry: Configures connection handlers, pairing rooms, and telemetry channels.
   *
   * @param io - Root Socket.IO server instance
   * @returns Initialized SessaoGateway singleton instance
   */
  static inicializar(io: SocketIOServer): SessaoGateway {
    SessaoGateway.instance = new SessaoGateway(io);
    return SessaoGateway.instance;
  }

  /**
   * Returns active gateway instance or throws error if not yet initialized.
   */
  static obterInstancia(): SessaoGateway {
    if (!SessaoGateway.instance) {
      throw new Error('SessaoGateway ainda não foi inicializado com uma instância do Socket.IO');
    }
    return SessaoGateway.instance;
  }

  /**
   * Clears in-memory presence map (useful for test suites).
   */
  resetarPresencas(): void {
    this.presencas.clear();
    this.especialistasPorSala.clear();
    this.reconnectionManager.limparTodos();
    this.rateLimiter.limparTodos();
  }

  /**
   * Binds HTTP-emitted events from SessaoController to session Socket.IO room.
   */
  private integrarComSessaoController(): void {
    SessaoController.registrarListenerPareamento((token, dados) => {
      const tokenNormalizado = this.normalizarToken(token);

      // Registra presença inicial no gateway
      this.presencas.set(tokenNormalizado, {
        session_token: tokenNormalizado,
        socket_id: 'http_handshake',
        conectado: true,
        ultimo_heartbeat: Date.now(),
        conectado_em: dados.pareado_em
      });

      this.notificarDispositivoConectado(token, {
        sessao_id: dados.sessao_id,
        session_token: dados.session_token,
        status_sessao: dados.status_sessao,
        modo_sessao: dados.modo_sessao,
        dispositivo_info: dados.dispositivo_info ? (dados.dispositivo_info as unknown as Record<string, unknown>) : null,
        conectado_em: dados.pareado_em,
        jogo: dados.jogo,
        contexto_dda: dados.contexto_dda
      });
    });

    SessaoController.registrarCallbackPresenca((token) => this.obterPresencaDispositivo(token));

    // Finalizar/cancelar pelo REST também avisa o jogo e o painel na sala.
    if (!SessaoGateway.ouvindoEncerramento) {
      SessaoGateway.ouvindoEncerramento = true;
      eventBus.ouvir('sessao:finalizada', async ({ sessao }) => {
        SessaoGateway.instance?.encerrarSessaoNaSala(sessao.session_token, 'finalizada');
      });
      eventBus.ouvir('sessao:cancelada', async ({ sessao }) => {
        SessaoGateway.instance?.encerrarSessaoNaSala(sessao.session_token, 'cancelada');
      });
      eventBus.ouvir('sessao:status_atualizado', async ({ sessao, statusAnterior }) => {
        SessaoGateway.instance?.notificarStatusSessao(sessao.session_token, sessao.status_sessao, statusAnterior);
      });
      // Notificação gravada: entrega ao vivo para as abas abertas do terapeuta.
      eventBus.ouvir('notificacao:criada', async ({ notificacao }) => {
        SessaoGateway.instance?.emitirGlobal(`usuario_${notificacao.terapeuta_id}`, 'notificacao:nova', notificacao);
      });
    }
  }

  /**
   * Avisa a sala da mudança de status feita pelo REST (início, pausa, retomada).
   */
  notificarStatusSessao(sessionToken: string, statusSessao: string, statusAnterior: string): void {
    if (!sessionToken) return;
    const tokenNormalizado = this.normalizarToken(sessionToken);
    const sala = `session_${tokenNormalizado}`;
    const evento = {
      session_token: tokenNormalizado,
      status_sessao: statusSessao,
      status_anterior: statusAnterior,
      atualizado_em: new Date().toISOString(),
    };
    this.sessaoNamespace.to(sala).emit('status_sessao_atualizado', evento);
    this.emitirGlobal(sala, 'status_sessao_atualizado', evento);
  }

  /**
   * Avisa a sala que a sessão terminou e cancela a janela de queda pendente.
   */
  encerrarSessaoNaSala(sessionToken: string, status: 'finalizada' | 'cancelada'): void {
    if (!sessionToken) return;
    this.reconnectionManager.cancelarTemporizador(sessionToken);
    this.notificarSessaoFinalizada(sessionToken, status);
  }

  /**
   * Configures listeners for connection, room joining, heartbeat, and disconnection.
   */
  private configurarNamespace(): void {
    this.sessaoNamespace.use((socket, next) => void this.autenticarHandshake(socket, next));
    if (this.io && typeof (this.io as { use?: unknown }).use === 'function') {
      this.io.use((socket, next) => void this.autenticarHandshake(socket, next));
    }
    this.sessaoNamespace.on('connection', (socket: Socket) => {
      this.configurarSocket(socket);
    });
    if (this.io && typeof (this.io as { on?: unknown }).on === 'function') {
      this.io.on('connection', (socket: Socket) => {
        this.configurarSocket(socket);
      });
    }
  }

  /**
   * Valida o JWT enviado em `handshake.auth.token`. Sem token, o cliente é anônimo e só pode
   * entrar como dispositivo do jogo. Token inválido ou falha do Supabase recusam a conexão.
   */
  private async autenticarHandshake(socket: Socket, next: (err?: Error) => void): Promise<void> {
    const token = (socket.handshake?.auth as { token?: unknown } | undefined)?.token;
    if (typeof token !== 'string' || token.trim() === '') {
      return next();
    }
    try {
      const { data, error } = await supabase.auth.getUser(token.trim());
      if (error || !data?.user) {
        return next(new Error('NAO_AUTORIZADO'));
      }
      socket.data.usuarioId = data.user.id;
      socket.data.isSuperAdmin = hasSuperAdminClaim(data.user);
      next();
    } catch (err) {
      console.error('[SessaoGateway] Falha ao validar JWT no handshake:', err);
      next(new Error('NAO_AUTORIZADO'));
    }
  }

  /**
   * Safely emits event on root namespace '/' with defensive verification of .to() support.
   */
  emitirGlobal(sala: string, event: string, ...args: unknown[]): void {
    if (this.io && typeof (this.io as { to?: unknown }).to === 'function') {
      this.io.to(sala).emit(event, ...args);
    }
  }

  /**
   * Configures event listeners, rate limiting middleware, and telemetry routing for a newly connected socket.
   *
   * @param socket - Connected client Socket.io instance.
   */
  private configurarSocket(socket: Socket): void {
    // 0. Middleware de contenção de flood e rate limiting (Card 2.4)
    socket.use(([event, ...args], next) => {
      if (event === 'sessao:telemetria' || event === 'telemetria' || event === 'sessao:telemetria_lote') {
        const limite = this.rateLimiter.verificarLimite(socket.id, event);
        if (!limite.permitido) {
          socket.emit('erro_rate_limit', {
            sucesso: false,
            error: limite.mensagem,
            codigo: limite.codigo,
            limite_por_segundo: limite.limiteMaximo,
            tempo_restante_ms: limite.tempoRestanteMs
          });

          const ultimoArg = args[args.length - 1];
          if (typeof ultimoArg === 'function') {
            ultimoArg({
              sucesso: false,
              erro: limite.mensagem,
              codigo: limite.codigo
            });
          }
          return;
        }
      }
      next();
    });

    // 1. Evento para vincular o socket à sala da sessão (suporta entrar_sessao e entrar_sala)
    type EntradaPayload = {
      session_token?: string;
      sessionToken?: string;
      role?: RoleSocket;
      jogo_id?: string;
      jogoId?: string;
      dispositivo_info?: Record<string, unknown>;
      dispositivoInfo?: Record<string, unknown>;
      terapeuta_id?: string;
      terapeutaId?: string;
      nome?: string;
      especialidade?: string;
      registro_conselho?: string;
      registroConselho?: string;
    };

    const handlerEntrada = async (payload: EntradaPayload, ack?: (res: unknown) => void) => {
      const token = payload?.session_token || payload?.sessionToken || '';
      const entrou = await this.lidarEntradaSessao(socket, {
        session_token: token,
        role: payload?.role,
        jogo_id: payload?.jogo_id || payload?.jogoId,
        dispositivo_info: payload?.dispositivo_info || payload?.dispositivoInfo,
        nome: payload?.nome,
        especialidade: payload?.especialidade,
        registro_conselho: payload?.registro_conselho || payload?.registroConselho,
      });
      if (typeof ack === 'function') {
        ack({ sucesso: entrou, session_token: token, role: entrou ? socket.data.role : undefined });
      }
    };

    socket.on('entrar_sessao', handlerEntrada);
    socket.on('entrar_sala', handlerEntrada);

    // Terapeuta autenticado recebe suas notificações em uma sala própria, independente da sessão.
    const usuarioNotificacao = socket.data.usuarioId as string | undefined;
    if (usuarioNotificacao) {
      socket.join(`usuario_${usuarioNotificacao}`);
    }

    // Alerta personalizado do jogo ou do agente: vira notificação para o terapeuta da sessão.
    socket.on('alerta:personalizado', async (payload: { titulo?: unknown; mensagem?: unknown }) => {
      const token = socket.data.sessionToken as string | undefined;
      if (socket.data.role !== 'dispositivo' || !token) return;
      const titulo = typeof payload?.titulo === 'string' ? payload.titulo.trim().slice(0, 120) : '';
      const mensagem = typeof payload?.mensagem === 'string' ? payload.mensagem.trim().slice(0, 500) : '';
      if (!titulo || !mensagem) return;
      const sessao = await SessaoModel.buscarPorToken(token);
      if (!sessao) return;
      eventBus.emitir('notificacao:criar', {
        terapeutaId: sessao.terapeuta_id,
        tipo: 'alerta',
        titulo,
        mensagem,
        sessaoId: sessao.id,
        pacienteId: sessao.paciente_id,
      });
    });

    // 2. Heartbeat e monitoramento de presença ativo (Card 2.3 - ping/pong)
    socket.on('ping_presenca', (payload?: PingPresencaPayload) => {
      this.lidarPingPresenca(socket, payload);
    });

    // 3. Finalização de sessão solicitada pela interface web do terapeuta
    // Só o terapeuta já dentro da sala avisa o fim; o token vem da sala, não do payload.
    socket.on('finalizar_sessao', () => {
      const token = socket.data.sessionToken as string | undefined;
      if (token && socket.data.role === 'terapeuta') {
        this.notificarSessaoFinalizada(token);
      }
    });

    // 4. Ingestão e Roteamento de Telemetria Contínua (Card 2.1 - sessao:telemetria)
    socket.on('sessao:telemetria', (payload: unknown, ack?: (resposta: unknown) => void) => {
      this.lidarTelemetria(socket, payload, ack);
    });
    socket.on('telemetria', (payload: unknown, ack?: (resposta: unknown) => void) => {
      this.lidarTelemetria(socket, payload, ack);
    });
    // Protocolo da Fase 2: lote com confirmação depois de gravar
    socket.on('sessao:telemetria_lote', (payload: unknown, ack?: (resposta: RespostaTelemetriaLote) => void) => {
      void this.lidarTelemetriaLote(socket, payload, ack);
    });

    // 5. Canal de Comandos do Terapeuta para o Jogo Remoto (Card 2.2 - sessao:comando)
    socket.on('sessao:comando', (payload: unknown, ack?: (res: RespostaComandoAck) => void) => {
      this.lidarComandoClinico(socket, payload, ack);
    });
    socket.on('comando_jogo', (payload: unknown, ack?: (res: RespostaComandoAck) => void) => {
      this.lidarComandoClinico(socket, payload, ack);
    });
    socket.on('enviar_comando', (payload: unknown, ack?: (res: RespostaComandoAck) => void) => {
      this.lidarComandoClinico(socket, payload, ack);
    });
    socket.on('comando_clinico', (payload: unknown, ack?: (res: RespostaComandoAck) => void) => {
      this.lidarComandoClinico(socket, payload, ack);
    });

    // 6. Detecção de perda de conexão / fechamento de janela
    socket.on('disconnect', (motivo: string) => {
      this.lidarDesconexao(socket, motivo);
    });
  }

  /**
   * Processes client joining (therapist web panel or remote game) in the session room.
   */
  private async lidarEntradaSessao(socket: Socket, payload: EntrarSessaoPayload): Promise<boolean> {
    const recusar = (error: string, codigo: string): false => {
      socket.emit('erro_sessao', { error, codigo });
      return false;
    };

    if (!payload || !payload.session_token) {
      return recusar('Parâmetro obrigatório ausente: session_token', 'TOKEN_AUSENTE');
    }

    const tokenNormalizado = this.normalizarToken(payload.session_token);
    const sala = `session_${tokenNormalizado}`;
    const usuarioId = socket.data.usuarioId as string | undefined;
    const isSuperAdmin = socket.data.isSuperAdmin === true;

    let sessaoBanco: Sessao | null;
    try {
      sessaoBanco = await SessaoModel.buscarPorToken(tokenNormalizado);
    } catch (err) {
      console.error('[SessaoGateway] Erro ao buscar sessão na entrada da sala:', err);
      return recusar('Erro interno ao validar a sessão.', 'ERRO_INTERNO');
    }
    if (!sessaoBanco) {
      return recusar('Sessão não encontrada para o token informado.', 'SESSAO_NAO_ENCONTRADA');
    }
    if (STATUS_SEM_ENTRADA.includes(sessaoBanco.status_sessao)) {
      return recusar('Esta sessão já foi encerrada.', 'SESSAO_ENCERRADA');
    }

    // O papel é decidido aqui, nunca pelo payload. Sem JWT no handshake só existe "dispositivo".
    let role: RoleSocket;
    if (!usuarioId) {
      if (payload.role && payload.role !== 'dispositivo') {
        return recusar('Não autorizado: entrar como terapeuta ou observador exige JWT no handshake.', 'NAO_AUTORIZADO');
      }
      // O PIN só localiza a sala; quem prova ser o tablet pareado é o device_token do /parear.
      const deviceToken = (socket.handshake?.auth as { device_token?: unknown } | undefined)?.device_token;
      if (typeof deviceToken !== 'string' || deviceToken.trim() === '') {
        return recusar('Credencial ausente: envie o device_token recebido no /parear em handshake.auth.device_token.', 'DEVICE_TOKEN_AUSENTE');
      }
      let credencialValida: boolean;
      try {
        credencialValida = await SessaoModel.validarDeviceToken(sessaoBanco.id, deviceToken.trim());
      } catch (err) {
        console.error('[SessaoGateway] Erro ao validar device_token:', err);
        return recusar('Erro interno ao validar a credencial do dispositivo.', 'ERRO_INTERNO');
      }
      if (!credencialValida) {
        return recusar('device_token inválido para esta sessão.', 'DEVICE_TOKEN_INVALIDO');
      }
      if (payload.jogo_id && !jogoConfereComSessao(sessaoBanco, payload.jogo_id)) {
        return recusar('O jogo conectado não corresponde ao jogo selecionado pelo terapeuta para esta sessão.', 'JOGO_DIVERGENTE');
      }
      role = 'dispositivo';
    } else if (payload.role === 'dispositivo') {
      return recusar('Contas de terapeuta não podem entrar como dispositivo do jogo.', 'PERMISSAO_NEGADA');
    } else if (sessaoBanco.terapeuta_id === usuarioId || isSuperAdmin) {
      role = payload.role === 'observador_equipe' ? 'observador_equipe' : 'terapeuta';
    } else {
      // RN04: quem não conduz a sessão só observa, com as mesmas regras do REST (ativo, mesma clínica, vínculo).
      let temAcesso = false;
      try {
        temAcesso = sessaoBanco.paciente_id
          ? await PacienteModel.possuiAcessoClinico(sessaoBanco.paciente_id, usuarioId)
          : false;
      } catch (err) {
        console.error('[SessaoGateway] Erro ao verificar acesso clínico do observador:', err);
        return recusar('Erro interno ao validar o acesso à sessão.', 'ERRO_INTERNO');
      }
      if (!temAcesso) {
        return recusar('Acesso negado: sem vínculo ativo com o paciente desta sessão.', 'PERMISSAO_NEGADA');
      }
      role = 'observador_equipe';
    }

    socket.data.sessionToken = tokenNormalizado;
    socket.data.role = role;
    socket.data.terapeutaId = usuarioId;
    socket.data.sessaoId = sessaoBanco.id;
    socket.data.pacienteId = sessaoBanco.paciente_id ?? null;
    socket.join(sala);

    // Confirmação de entrada na sala
    socket.emit('sessao_conectada', {
      status: 'ok',
      sala,
      session_token: tokenNormalizado,
      role,
      status_sessao: sessaoBanco.status_sessao
    });

    // Rastreia especialistas da equipe multidisciplinar (terapeuta condutor ou observador_equipe)
    if (role === 'terapeuta' || role === 'observador_equipe') {
      let mapa = this.especialistasPorSala.get(tokenNormalizado);
      if (!mapa) {
        mapa = new Map();
        this.especialistasPorSala.set(tokenNormalizado, mapa);
      }

      mapa.set(socket.id, {
        socket_id: socket.id,
        role,
        terapeuta_id: usuarioId,
        nome: payload.nome,
        especialidade: payload.especialidade,
        registro_conselho: payload.registro_conselho,
        conectado_em: new Date().toISOString(),
      });

      this.emitirPresencaEquipe(tokenNormalizado);
    }

    // Se o cliente conectando for o dispositivo do jogo:
    if (role === 'dispositivo') {
      // RN03: o contexto pré-sessão chega ao jogo antes do primeiro evento de telemetria.
      socket.emit('contexto_dda_inicial', {
        session_token: tokenNormalizado,
        contexto: sessaoBanco.contexto_dda_json || {},
      });

      this.reconnectionManager.registrarReconexao(tokenNormalizado);
      const presencaExistente = this.presencas.get(tokenNormalizado);
      const agora = Date.now();

      // Checa se é uma RECONEXÃO após perda de sinal prévia (Card 2.3)
      if (presencaExistente && !presencaExistente.conectado && presencaExistente.desconectado_timestamp) {
        const tempoOfflineMs = agora - presencaExistente.desconectado_timestamp;

        presencaExistente.conectado = true;
        presencaExistente.socket_id = socket.id;
        presencaExistente.ultimo_heartbeat = agora;
        presencaExistente.tempo_offline_ms = tempoOfflineMs;
        presencaExistente.desconectado_em = undefined;
        presencaExistente.desconectado_timestamp = undefined;

        const eventoReconexao: DispositivoReconectadoEvento = {
          session_token: tokenNormalizado,
          tempo_offline_ms: tempoOfflineMs,
          reconectado_em: new Date(agora).toISOString(),
          status_sessao: 'em_andamento',
          dispositivo_info: payload.dispositivo_info || null
        };

        this.sessaoNamespace.to(sala).emit('dispositivo_reconectado', eventoReconexao);
        this.emitirGlobal(sala, 'dispositivo_reconectado', eventoReconexao);
      } else {
        // Primeira conexão do dispositivo
        this.presencas.set(tokenNormalizado, {
          session_token: tokenNormalizado,
          socket_id: socket.id,
          conectado: true,
          ultimo_heartbeat: agora,
          conectado_em: new Date(agora).toISOString(),
          qualidade_sinal: 'bom'
        });

        const evento: DispositivoConectadoEvento = {
          session_token: tokenNormalizado,
          status_sessao: 'em_andamento',
          dispositivo_info: payload.dispositivo_info || null,
          conectado_em: new Date(agora).toISOString(),
        };

        this.sessaoNamespace.to(sala).emit('dispositivo_conectado', evento);
        this.emitirGlobal(sala, 'dispositivo_conectado', evento);
      }
    }
    return true;
  }

  /**
   * Processes presence ping with latency calculation and clock synchronization (Card 2.3).
   */
  private lidarPingPresenca(socket: Socket, payload?: PingPresencaPayload): void {
    const token = socket.data.sessionToken as string | undefined;
    const agora = Date.now();
    let latenciaMs: number | undefined;

    if (payload?.timestamp_cliente) {
      latenciaMs = Math.max(0, agora - payload.timestamp_cliente);
    }

    if (token) {
      const presenca = this.presencas.get(token);
      if (presenca) {
        presenca.ultimo_heartbeat = agora;
        if (latenciaMs !== undefined) presenca.latencia_ms = latenciaMs;
        if (payload?.bateria !== undefined) presenca.bateria = payload.bateria;
        if (payload?.qualidade_sinal) presenca.qualidade_sinal = payload.qualidade_sinal;
      }
    }

    const resposta: PongPresencaResposta = {
      status: 'online',
      timestamp_servidor: agora,
      timestamp_cliente: payload?.timestamp_cliente,
      latencia_estimada_ms: latenciaMs
    };

    socket.emit('pong_presenca', resposta);
  }

  /**
   * Monitors disconnection and emits signal loss alert if socket was remote device (Card 2.3).
   */
  private lidarDesconexao(socket: Socket, motivo: string): void {
    const token = socket.data.sessionToken as string | undefined;
    const role = socket.data.role as string | undefined;

    if (token && role === 'dispositivo') {
      const sala = `session_${token}`;
      const agora = Date.now();
      const presenca = this.presencas.get(token);

      if (presenca) {
        presenca.conectado = false;
        presenca.desconectado_em = new Date(agora).toISOString();
        presenca.desconectado_timestamp = agora;
      }

      const evento: DispositivoDesconectadoEvento = {
        session_token: token,
        motivo,
        timestamp: new Date(agora).toISOString(),
        ultimo_heartbeat: presenca?.ultimo_heartbeat
      };

      const alerta = this.reconnectionManager.registrarDesconexao(token, motivo, (eventoInterrupcao) => {
        this.notificarSessaoInterrompidaPorQueda(token, eventoInterrupcao);
      });

      this.sessaoNamespace.to(sala).emit('dispositivo_desconectado', evento);
      this.sessaoNamespace.to(sala).emit('sessao:alerta_conexao', alerta);
      this.emitirGlobal(sala, 'dispositivo_desconectado', evento);
      this.emitirGlobal(sala, 'sessao:alerta_conexao', alerta);
    }

    // Se o socket desconectado era um especialista (terapeuta condutor ou observador_equipe)
    if (token) {
      const mapa = this.especialistasPorSala.get(token);
      if (mapa && mapa.has(socket.id)) {
        mapa.delete(socket.id);
        if (mapa.size === 0) {
          this.especialistasPorSala.delete(token);
        }
        this.emitirPresencaEquipe(token);
      }
    }

    // Limpa rastreio de taxa do socket desconectado (Card 2.4)
    this.rateLimiter.removerIdentificador(socket.id);
  }

  /**
   * Queries presence state and metrics of remote device paired to session (Card 2.3).
   *
   * @param sessionToken - Session PIN code.
   */
  obterPresencaDispositivo(sessionToken: string): DispositivoPresenca | null {
    const tokenNormalizado = this.normalizarToken(sessionToken);
    const presenca = this.presencas.get(tokenNormalizado);
    return presenca ? { ...presenca } : null;
  }

  /**
   * Broadcasts the `equipe_presenca_atualizada` event to the session room with
   * the count and list of connected specialists (conductor therapist and observers).
   *
   * @param sessionToken - Session PIN code.
   */
  emitirPresencaEquipe(sessionToken: string): void {
    const tokenNormalizado = this.normalizarToken(sessionToken);
    const sala = `session_${tokenNormalizado}`;
    const mapa = this.especialistasPorSala.get(tokenNormalizado);
    const especialistas = mapa ? Array.from(mapa.values()) : [];

    const totalEspecialistas = especialistas.length;
    const totalObservadores = especialistas.filter((e) => e.role === 'observador_equipe').length;

    const evento: EquipePresencaEvento = {
      session_token: tokenNormalizado,
      total_especialistas: totalEspecialistas,
      total_observadores: totalObservadores,
      especialistas,
      timestamp: new Date().toISOString(),
    };

    this.sessaoNamespace.to(sala).emit('equipe_presenca_atualizada', evento);
    this.emitirGlobal(sala, 'equipe_presenca_atualizada', evento);
  }

  /**
   * Returns the list of specialists currently connected to a session room.
   *
   * @param sessionToken - Session PIN code.
   * @returns Array of connected specialist metadata objects.
   */
  obterEspecialistasConectados(sessionToken: string): EspecialistaConectado[] {
    const tokenNormalizado = this.normalizarToken(sessionToken);
    const mapa = this.especialistasPorSala.get(tokenNormalizado);
    return mapa ? Array.from(mapa.values()) : [];
  }

  /**
   * Emits to session room that remote device completed pairing.
   *
   * @param sessionToken - Session PIN code.
   * @param dados - Pairing metadata and DDA parameters.
   */
  notificarDispositivoConectado(sessionToken: string, dados: DispositivoConectadoEvento): void {
    const tokenNormalizado = this.normalizarToken(sessionToken);
    const sala = `session_${tokenNormalizado}`;
    this.sessaoNamespace.to(sala).emit('dispositivo_conectado', dados);
    this.emitirGlobal(sala, 'dispositivo_conectado', dados);
  }

  /**
   * Emits to session room that device disconnected or lost connectivity.
   *
   * @param sessionToken - Session PIN code.
   * @param motivo - Technical cause of disconnection.
   */
  notificarDispositivoDesconectado(sessionToken: string, motivo: string = 'cliente_desconectado'): void {
    const tokenNormalizado = this.normalizarToken(sessionToken);
    const sala = `session_${tokenNormalizado}`;
    const agora = Date.now();
    const presenca = this.presencas.get(tokenNormalizado);

    if (presenca) {
      presenca.conectado = false;
      presenca.desconectado_em = new Date(agora).toISOString();
      presenca.desconectado_timestamp = agora;
    }

    const evento: DispositivoDesconectadoEvento = {
      session_token: tokenNormalizado,
      motivo,
      timestamp: new Date(agora).toISOString(),
      ultimo_heartbeat: presenca?.ultimo_heartbeat
    };
    this.sessaoNamespace.to(sala).emit('dispositivo_desconectado', evento);
    this.emitirGlobal(sala, 'dispositivo_desconectado', evento);
  }

  /**
   * Emits session termination signal to all connected clients in room.
   *
   * @param sessionToken - Session PIN code.
   */
  notificarSessaoFinalizada(sessionToken: string, status: 'finalizada' | 'cancelada' = 'finalizada'): void {
    const tokenNormalizado = this.normalizarToken(sessionToken);
    const sala = `session_${tokenNormalizado}`;
    const evento = {
      session_token: tokenNormalizado,
      status_sessao: status,
      finalizado_em: new Date().toISOString()
    };
    this.sessaoNamespace.to(sala).emit('sessao_finalizada', evento);
    this.emitirGlobal(sala, 'sessao_finalizada', evento);
  }

  /**
   * Registers callback for asynchronous telemetry ingestion / persistence.
   */
  static registrarCallbackTelemetria(callback: TelemetriaPersistenciaCallback): void {
    SessaoGateway.telemetriaCallback = callback;
  }

  /**
   * Removes registered telemetry persistence callback.
   */
  static removerCallbackTelemetria(): void {
    SessaoGateway.telemetriaCallback = undefined;
  }

  /**
   * Validates lightweight telemetry payload schema according to Contract 3.
   *
   * @param socket - Client socket sending the event.
   * @param payloadRaw - Raw data received via WebSocket.
   */
  validarPayloadTelemetria(socket: Socket, payloadRaw: unknown): ResultadoValidacaoTelemetria {
    if (!payloadRaw || typeof payloadRaw !== 'object' || Array.isArray(payloadRaw)) {
      return {
        valido: false,
        erro: 'O payload de telemetria deve ser um objeto JSON válido',
        codigo: 'FORMATO_INVALIDO'
      };
    }

    const payload = payloadRaw as Record<string, unknown>;

    // Extração e consistência do session_token
    const tokenInformado = (payload.session_token || payload.token_sessao) as string | undefined;
    const tokenSocket = socket.data.sessionToken as string | undefined;

    let tokenFinal: string;

    if (tokenInformado && typeof tokenInformado === 'string' && tokenInformado.trim()) {
      tokenFinal = this.normalizarToken(tokenInformado);
      if (tokenSocket && tokenSocket !== tokenFinal) {
        return {
          valido: false,
          erro: 'O token informado no payload diverge do token da conexão socket ativa',
          codigo: 'TOKEN_DIVERGENTE'
        };
      }
    } else if (tokenSocket) {
      tokenFinal = tokenSocket;
    } else {
      return {
        valido: false,
        erro: 'Token de sessão não identificado para este evento de telemetria',
        codigo: 'TOKEN_AUSENTE'
      };
    }

    // Validação de tipo_evento
    if (typeof payload.tipo_evento !== 'string' || !payload.tipo_evento.trim()) {
      return {
        valido: false,
        erro: 'Campo obrigatório "tipo_evento" deve ser uma string não vazia',
        codigo: 'TIPO_EVENTO_INVALIDO'
      };
    }

    if (payload.tipo_evento.trim().length > MAX_TIPO_EVENTO_LENGTH) {
      return {
        valido: false,
        erro: `Campo "tipo_evento" excede o limite de ${MAX_TIPO_EVENTO_LENGTH} caracteres`,
        codigo: 'TIPO_EVENTO_INVALIDO'
      };
    }

    // Validação de dados (id_metrica e valor)
    if (!payload.dados || typeof payload.dados !== 'object' || Array.isArray(payload.dados)) {
      return {
        valido: false,
        erro: 'Campo obrigatório "dados" deve ser um objeto contendo id_metrica e valor',
        codigo: 'DADOS_INVALIDOS'
      };
    }

    const dados = payload.dados as Record<string, unknown>;
    if (typeof dados.id_metrica !== 'string' || !dados.id_metrica.trim()) {
      return {
        valido: false,
        erro: 'Campo obrigatório "dados.id_metrica" deve ser uma string não vazia',
        codigo: 'METRICA_INVALIDA'
      };
    }

    const tipoValor = typeof dados.valor;
    if (tipoValor !== 'number' && tipoValor !== 'string' && tipoValor !== 'boolean') {
      return {
        valido: false,
        erro: 'Campo obrigatório "dados.valor" deve ser um tipo primitivo válido (número, texto ou booleano)',
        codigo: 'VALOR_INVALIDO'
      };
    }

    const agora = new Date().toISOString();
    const dataHora = typeof payload.data_hora === 'string' && payload.data_hora.trim()
      ? payload.data_hora.trim()
      : typeof payload.timestamp === 'string' && payload.timestamp.trim()
        ? payload.timestamp.trim()
        : agora;

    const eventoNormalizado: TelemetriaEventoNormalizado = {
      session_token: tokenFinal,
      data_hora: dataHora,
      tipo_evento: payload.tipo_evento.trim(),
      dados: {
        ...(dados as TelemetriaDadosPayload),
        id_metrica: dados.id_metrica.trim(),
        valor: dados.valor as number | string | boolean
      },
      recebido_em: agora,
      origem_socket_id: socket.id
    };

    return {
      valido: true,
      eventoNormalizado
    };
  }

  /**
   * Processes telemetry event received from remote game (Card 2.1).
   * Validates against lightweight schema and broadcasts to session room in real time.
   */
  public lidarTelemetria(
    socket: Socket,
    payloadRaw: unknown,
    ack?: (resposta: { sucesso: boolean; erro?: string; codigo?: string; timestamp?: string }) => void
  ): void {
    if (socket.data.role !== 'dispositivo' || !socket.data.sessionToken) {
      const erro = 'Somente o dispositivo do jogo, já dentro da sala da sessão, pode enviar telemetria.';
      socket.emit('erro_telemetria', { sucesso: false, error: erro, codigo: 'PERMISSAO_NEGADA' });
      if (typeof ack === 'function') {
        ack({ sucesso: false, erro, codigo: 'PERMISSAO_NEGADA' });
      }
      return;
    }

    const validacao = this.validarPayloadTelemetria(socket, payloadRaw);

    if (!validacao.valido || !validacao.eventoNormalizado) {
      const erroResposta = {
        sucesso: false,
        error: validacao.erro || 'Payload de telemetria inválido',
        codigo: validacao.codigo || 'PAYLOAD_INVALIDO'
      };

      socket.emit('erro_telemetria', erroResposta);
      if (typeof ack === 'function') {
        ack({ sucesso: false, erro: erroResposta.error, codigo: erroResposta.codigo });
      }
      return;
    }

    const evento = validacao.eventoNormalizado;
    this.difundirTelemetria(socket, evento);

    // Retorna confirmação (ack) imediata ao transmissor se solicitada
    if (typeof ack === 'function') {
      ack({ sucesso: true, timestamp: evento.recebido_em });
    }

    // Invocação assíncrona desacoplada do callback de persistência (Card 1.2 no Dia 4)
    if (SessaoGateway.telemetriaCallback) {
      try {
        const resultado = SessaoGateway.telemetriaCallback(evento.session_token, evento);
        if (resultado instanceof Promise) {
          resultado.catch((err: unknown) => {
            console.error('[SessaoGateway] Erro assíncrono ao persistir telemetria:', err);
          });
        }
      } catch (err: unknown) {
        console.error('[SessaoGateway] Erro no callback de persistência de telemetria:', err);
      }
    }
  }

  /** Repassa o evento ao painel (sala da sessão) nos dois namespaces. */
  private difundirTelemetria(socket: Socket, evento: TelemetriaEventoNormalizado): void {
    const sala = `session_${evento.session_token}`;
    socket.to(sala).emit('sessao:telemetria', evento);
    socket.to(sala).emit('telemetria_recebida', evento);
    if (socket.nsp?.name === '/sessao') {
      this.emitirGlobal(sala, 'sessao:telemetria', evento);
      this.emitirGlobal(sala, 'telemetria_recebida', evento);
    } else {
      this.sessaoNamespace.to(sala).emit('sessao:telemetria', evento);
      this.sessaoNamespace.to(sala).emit('telemetria_recebida', evento);
    }
  }

  static registrarCallbackTelemetriaLote(callback: TelemetriaLotePersistenciaCallback): void {
    SessaoGateway.telemetriaLoteCallback = callback;
  }

  static removerCallbackTelemetriaLote(): void {
    SessaoGateway.telemetriaLoteCallback = undefined;
  }

  /**
   * `sessao:telemetria_lote`: valida cada evento, grava e só então confirma,
   * dizendo quais id_evento foram aceitos e quais recusados (com o código do motivo).
   */
  public async lidarTelemetriaLote(
    socket: Socket,
    payloadRaw: unknown,
    ack?: (resposta: RespostaTelemetriaLote) => void
  ): Promise<void> {
    const responder = (resposta: RespostaTelemetriaLote): void => {
      if (typeof ack === 'function') ack(resposta);
    };
    const sessionToken = socket.data.sessionToken as string | undefined;
    if (socket.data.role !== 'dispositivo' || !sessionToken) {
      responder({
        sucesso: false, aceitos: [], recusados: [], codigo: 'PERMISSAO_NEGADA',
        erro: 'Somente o dispositivo do jogo, já dentro da sala da sessão, pode enviar telemetria.',
      });
      return;
    }

    const eventosRaw = (payloadRaw && typeof payloadRaw === 'object' ? (payloadRaw as { eventos?: unknown }).eventos : undefined);
    if (!Array.isArray(eventosRaw) || eventosRaw.length === 0 || eventosRaw.length > MAX_EVENTOS_POR_LOTE) {
      responder({
        sucesso: false, aceitos: [], recusados: [], codigo: 'LOTE_INVALIDO',
        erro: `O campo "eventos" deve ser uma lista com 1 a ${MAX_EVENTOS_POR_LOTE} itens.`,
      });
      return;
    }

    const recusados: RecusaEventoTelemetria[] = [];
    const validos: EventoLoteNormalizado[] = [];
    const vistos = new Set<string>();
    for (const raw of eventosRaw) {
      const idBruto = raw && typeof raw === 'object' ? (raw as { id_evento?: unknown }).id_evento : undefined;
      const idEvento = typeof idBruto === 'string' ? idBruto.trim() : '';
      if (!idEvento || idEvento.length > MAX_ID_EVENTO_LENGTH) {
        recusados.push({
          id_evento: idEvento, codigo: 'ID_EVENTO_INVALIDO',
          motivo: `"id_evento" é obrigatório e deve ter até ${MAX_ID_EVENTO_LENGTH} caracteres.`,
        });
        continue;
      }
      if (vistos.has(idEvento)) continue; // repetido no mesmo lote: o primeiro já representa o evento
      vistos.add(idEvento);
      const validacao = this.validarPayloadTelemetria(socket, raw);
      if (!validacao.valido || !validacao.eventoNormalizado) {
        recusados.push({
          id_evento: idEvento, codigo: validacao.codigo || 'PAYLOAD_INVALIDO',
          motivo: validacao.erro || 'Evento de telemetria inválido.',
        });
        continue;
      }
      validos.push({ ...validacao.eventoNormalizado, id_evento: idEvento });
    }

    let resultado: ResultadoLoteTelemetria = { aceitos: [], recusados: [] };
    if (validos.length > 0) {
      const recusarValidos = (codigo: string, motivo: string): ResultadoLoteTelemetria => ({
        aceitos: [], recusados: validos.map((e) => ({ id_evento: e.id_evento, codigo, motivo })),
      });
      if (!SessaoGateway.telemetriaLoteCallback) {
        resultado = recusarValidos('ERRO_PERSISTENCIA', 'Persistência de telemetria indisponível; reenvie.');
      } else {
        try {
          resultado = await SessaoGateway.telemetriaLoteCallback(sessionToken, validos);
        } catch (err) {
          console.error('[SessaoGateway] Erro ao persistir lote de telemetria:', err);
          resultado = recusarValidos('ERRO_PERSISTENCIA', 'Falha ao gravar; reenvie com o mesmo id_evento.');
        }
      }
    }

    const aceitos = new Set(resultado.aceitos);
    for (const evento of validos) {
      if (aceitos.has(evento.id_evento)) this.difundirTelemetria(socket, evento);
    }

    const todosRecusados = [...recusados, ...resultado.recusados];
    responder({ sucesso: todosRecusados.length === 0, aceitos: resultado.aceitos, recusados: todosRecusados });
  }

  /**
   * Directly dispatches telemetry event to session room (useful for testing and injection).
   */
  notificarTelemetria(sessionToken: string, evento: TelemetriaEventoNormalizado): void {
    const tokenNormalizado = this.normalizarToken(sessionToken);
    const sala = `session_${tokenNormalizado}`;
    this.sessaoNamespace.to(sala).emit('sessao:telemetria', evento);
    this.sessaoNamespace.to(sala).emit('telemetria_recebida', evento);
    this.io.to(sala).emit('sessao:telemetria', evento);
    this.io.to(sala).emit('telemetria_recebida', evento);
  }

  /**
   * Validates clinical command sent by therapist (Card 2.2).
   *
   * @param socket - Emitting client socket.
   * @param payloadRaw - Raw command data.
   */
  validarComandoClinico(socket: Socket, payloadRaw: unknown): ResultadoValidacaoComando {
    if (!payloadRaw || typeof payloadRaw !== 'object' || Array.isArray(payloadRaw)) {
      return {
        valido: false,
        erro: 'Payload de comando deve ser um objeto JSON válido',
        codigo: 'FORMATO_INVALIDO'
      };
    }

    const payload = payloadRaw as Record<string, unknown>;

    if (!socket.data.sessionToken) {
      return {
        valido: false,
        erro: 'Entre na sala da sessão antes de enviar comandos clínicos',
        codigo: 'SESSAO_NAO_INGRESSADA'
      };
    }

    // Extração e validação do session_token (suporta session_token, token_sessao e sessionToken)
    const tokenInformado = (payload.session_token || payload.token_sessao || payload.sessionToken) as string | undefined;
    const tokenSocket = socket.data.sessionToken as string | undefined;

    let tokenFinal: string;

    if (tokenInformado && typeof tokenInformado === 'string' && tokenInformado.trim()) {
      tokenFinal = this.normalizarToken(tokenInformado);
      if (tokenSocket && tokenSocket !== tokenFinal) {
        return {
          valido: false,
          erro: 'O token informado no comando diverge do token da sessão ativa',
          codigo: 'TOKEN_DIVERGENTE'
        };
      }
    } else if (tokenSocket) {
      tokenFinal = tokenSocket;
    } else {
      return {
        valido: false,
        erro: 'Token de sessão não identificado para envio do comando',
        codigo: 'TOKEN_AUSENTE'
      };
    }

    // Permissão: observadores da equipe multidisciplinar possuem acesso exclusivamente de leitura
    if (socket.data.role === 'observador_equipe') {
      return {
        valido: false,
        erro: 'Observadores da equipe possuem acesso exclusivamente de leitura e não possuem autorização para emitir comandos clínicos',
        codigo: 'PERMISSAO_NEGADA',
        codigoDetalhado: 'PERMISSAO_NEGADA_OBSERVADOR'
      };
    }

    // Permissão: só o terapeuta condutor (ou SuperAdmin) emite comandos; o dispositivo nunca
    if (socket.data.role !== 'terapeuta') {
      return {
        valido: false,
        erro: 'Somente o terapeuta condutor da sessão pode emitir comandos clínicos',
        codigo: 'PERMISSAO_NEGADA'
      };
    }

    // Validação e normalização do tipo de comando (suporta nomes canônicos e aliases do frontend)
    const comandoBruto = (payload.tipo_comando || payload.comando || payload.acao || payload.tipo) as string | undefined;

    const MAPA_ALIAS_COMANDOS: Record<string, TipoComandoClinico> = {
      pausar_jogo: 'pausar_jogo',
      pausar: 'pausar_jogo',
      retomar_jogo: 'retomar_jogo',
      retomar: 'retomar_jogo',
      ajustar_dificuldade_dda: 'ajustar_dificuldade_dda',
      ajustar_dda: 'ajustar_dificuldade_dda',
      solicitar_encerramento: 'solicitar_encerramento',
      finalizar: 'solicitar_encerramento',
    };

    const COMANDOS_VALIDOS: readonly TipoComandoClinico[] = [
      'pausar_jogo',
      'retomar_jogo',
      'ajustar_dificuldade_dda',
      'solicitar_encerramento'
    ];

    const comandoIdentificado = comandoBruto ? MAPA_ALIAS_COMANDOS[comandoBruto] : undefined;

    if (!comandoIdentificado) {
      return {
        valido: false,
        erro: `Tipo de comando inválido. Comandos suportados: ${COMANDOS_VALIDOS.join(', ')}`,
        codigo: 'COMANDO_INVALIDO'
      };
    }

    // Validação do status da sessão / conectividade do dispositivo (Critério de Aceite Card 2.2)
    const presenca = this.presencas.get(tokenFinal);
    if (!presenca || !presenca.conectado) {
      return {
        valido: false,
        erro: 'Dispositivo remoto desconectado ou não pareado para receber comandos clínicos',
        codigo: 'DISPOSITIVO_OFFLINE'
      };
    }

    // Validação opcional de parâmetros
    let parametros: Record<string, unknown> | undefined;
    if (payload.parametros !== undefined) {
      if (typeof payload.parametros !== 'object' || payload.parametros === null || Array.isArray(payload.parametros)) {
        return {
          valido: false,
          erro: 'O campo "parametros" deve ser um objeto JSON válido quando informado',
          codigo: 'PARAMETROS_INVALIDOS'
        };
      }
      const rawParametros = payload.parametros as Record<string, unknown>;
      parametros = { ...rawParametros };
      // Mapeamento de conveniência: nivelDda -> novo_nivel
      if (parametros.nivelDda !== undefined && parametros.novo_nivel === undefined) {
        parametros.novo_nivel = parametros.nivelDda;
      }
    }

    const comandoNormalizado: ComandoClinicoEventoNormalizado = {
      session_token: tokenFinal,
      tipo_comando: comandoIdentificado,
      parametros,
      timestamp: new Date().toISOString(),
      emitido_por: String(socket.data.role ?? 'desconhecido')
    };

    return {
      valido: true,
      comandoNormalizado
    };
  }

  /**
   * Processes bidirectional command channel from therapist to game (Card 2.2).
   *
   * @param socket - Client socket.
   * @param payloadRaw - Sent command data.
   * @param ack - Optional confirmation callback for therapist.
   */
  public lidarComandoClinico(
    socket: Socket,
    payloadRaw: unknown,
    ack?: (resposta: RespostaComandoAck) => void
  ): void {
    const validacao = this.validarComandoClinico(socket, payloadRaw);

    if (!validacao.valido || !validacao.comandoNormalizado) {
      const erroResposta: RespostaComandoAck = {
        sucesso: false,
        erro: validacao.erro || 'Falha ao processar comando clínico',
        codigo: validacao.codigo || 'COMANDO_REJEITADO',
        codigo_detalhado: validacao.codigoDetalhado
      };

      socket.emit('erro_comando', erroResposta);
      if (typeof ack === 'function') {
        ack(erroResposta);
      }
      return;
    }

    const comando = validacao.comandoNormalizado;
    const sala = `session_${comando.session_token}`;

    // Despacha o comando imediatamente ao jogo remoto conectado na sala
    socket.to(sala).emit('sessao:comando', comando);
    socket.to(sala).emit('comando_jogo', comando);

    if (socket.nsp?.name === '/sessao') {
      this.emitirGlobal(sala, 'sessao:comando', comando);
      this.emitirGlobal(sala, 'comando_jogo', comando);
    } else {
      this.sessaoNamespace.to(sala).emit('sessao:comando', comando);
      this.sessaoNamespace.to(sala).emit('comando_jogo', comando);
    }

    // Todo ajuste de dificuldade fica na trilha da sessão; o relatório conta as intervenções a partir dela.
    const sessaoId = socket.data.sessaoId as string | undefined;
    if (comando.tipo_comando === 'ajustar_dificuldade_dda' && sessaoId) {
      void AuditoriaService.registrarSilencioso({
        entidade: 'sessao',
        sessao_id: sessaoId,
        paciente_id: (socket.data.pacienteId as string | null | undefined) ?? null,
        recurso_id: sessaoId,
        terapeuta_id: (socket.data.terapeutaId as string | undefined) ?? null,
        origem: 'terapeuta_web',
        acao: 'intervencao_dda',
        detalhes_json: {
          session_token: comando.session_token,
          parametros: comando.parametros ?? {},
          emitido_por: comando.emitido_por,
        },
      });
    }

    // Retorna ack de confirmação imediata à interface web do terapeuta
    if (typeof ack === 'function') {
      ack({
        sucesso: true,
        comando: comando.tipo_comando,
        timestamp: comando.timestamp
      });
    }

    // Se o comando for de pausa ou retomada, sincroniza a máquina de estados no banco
    const buscarSessao = async (tokenOuId: string) => {
      const sessaoPorToken = await SessaoModel.buscarPorToken(tokenOuId);
      if (sessaoPorToken) return sessaoPorToken;
      return await SessaoModel.buscarPorId(tokenOuId);
    };

    if (comando.tipo_comando === 'pausar_jogo') {
      void buscarSessao(comando.session_token).then((sessao) => {
        if (sessao && (sessao.status_sessao === STATUS_SESSAO.EM_ANDAMENTO || sessao.status_sessao === STATUS_SESSAO.CONECTADO)) {
          void SessaoModel.atualizarStatus(sessao.id, STATUS_SESSAO.PAUSADA);
        }
      });
    } else if (comando.tipo_comando === 'retomar_jogo') {
      void buscarSessao(comando.session_token).then((sessao) => {
        if (sessao && sessao.status_sessao === STATUS_SESSAO.PAUSADA) {
          void SessaoModel.atualizarStatus(sessao.id, STATUS_SESSAO.EM_ANDAMENTO);
        }
      });
    }
  }

  /**
   * Programmatically emits a command to the session room.
   */
  notificarComando(sessionToken: string, comando: ComandoClinicoEventoNormalizado): void {
    const tokenNormalizado = this.normalizarToken(sessionToken);
    const sala = `session_${tokenNormalizado}`;
    this.sessaoNamespace.to(sala).emit('sessao:comando', comando);
    this.sessaoNamespace.to(sala).emit('comando_jogo', comando);
    this.emitirGlobal(sala, 'sessao:comando', comando);
    this.emitirGlobal(sala, 'comando_jogo', comando);
  }

  /**
   * Returns session reconnection manager.
   */
  obterReconnectionManager(): SessaoReconnectionManager {
    return this.reconnectionManager;
  }

  /**
   * Returns event rate limiter instance (Card 2.4).
   */
  obterRateLimiter(): SocketRateLimiter {
    return this.rateLimiter;
  }

  /**
   * Notifies session room that tolerance window expired and session was interrupted (Card 2.3).
   * Persists 'interrompida_por_queda' status in database and records audit trail.
   */
  async notificarSessaoInterrompidaPorQueda(sessionToken: string, evento: EventoSessaoInterrompida): Promise<void> {
    const tokenNormalizado = this.normalizarToken(sessionToken);
    const sala = `session_${tokenNormalizado}`;
    const presenca = this.presencas.get(tokenNormalizado);
    if (presenca) {
      presenca.conectado = false;
      presenca.desconectado_em = evento.interrompida_em;
    }
    this.sessaoNamespace.to(sala).emit('sessao_interrompida', evento);
    this.sessaoNamespace.to(sala).emit('sessao:interrompida', evento);
    this.emitirGlobal(sala, 'sessao_interrompida', evento);
    this.emitirGlobal(sala, 'sessao:interrompida', evento);

    try {
      const sessao = await SessaoModel.buscarPorToken(tokenNormalizado);
      if (sessao) {
        await SessaoModel.atualizarStatus(sessao.id, STATUS_SESSAO.INTERROMPIDA_POR_QUEDA);
        await AuditoriaService.registrarSilencioso({
          entidade: 'sessao',
          sessao_id: sessao.id,
          paciente_id: sessao.paciente_id || null,
          recurso_id: sessao.id,
          terapeuta_id: sessao.terapeuta_id,
          origem: 'dispositivo_jogo',
          acao: 'interrompida_por_queda',
          detalhes_json: {
            session_token: tokenNormalizado,
            tempo_offline_total_ms: evento.tempo_offline_total_ms,
            motivo: evento.motivo,
            interrompida_em: evento.interrompida_em,
          },
        });
      }
    } catch (err) {
      console.error('[SessaoGateway] Falha ao persistir status de interrupção por queda:', err);
    }
  }

  /**
   * Returns socket IDs currently present in a session room.
   *
   * @param sessionToken - Session PIN code.
   */
  async obterSocketsNaSala(sessionToken: string): Promise<string[]> {
    const tokenNormalizado = this.normalizarToken(sessionToken);
    const sala = `session_${tokenNormalizado}`;
    const socketsSessao = await this.sessaoNamespace.in(sala).fetchSockets();
    const socketsIo = (this.io && typeof (this.io as { in?: unknown }).in === 'function')
      ? await this.io.in(sala).fetchSockets()
      : [];
    const allSockets = [...socketsSessao, ...socketsIo];
    return Array.from(new Set(allSockets.map((s) => s.id)));
  }

  /**
   * Normalizes alphanumeric token removing formatting to maintain room consistency.
   */
  private normalizarToken(token: string): string {
    return token.trim().toUpperCase();
  }
}
