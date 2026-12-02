"use client";

import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  User,
  Briefcase,
  Building2,
  Award,
  Save,
  Moon,
  Sun,
  Bell,
  Globe,
  Lock,
  LogOut,
  Trash2,
  Users,
  Calendar,
  Gamepad2,
  Loader2,
  AlertTriangle,
} from "lucide-react";
import { USE_MOCK_DATA } from "@/core/api/http-client";
import { AvatarClinico } from "@/shared/components/AvatarClinico";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { useAuthStore } from "@/features/autenticacao/store/authStore";
import { authService } from "@/features/autenticacao/services/auth.service";
import { terapeutaService } from "@/features/terapeuta/services/terapeuta.service";
import { pacienteService } from "@/features/paciente/services/paciente.service";
import { sessaoService } from "@/features/sessao/services/sessao.service";
import { jogosService } from "@/features/jogos/services/jogos.service";
import { useTheme } from "@/shared/providers/theme-provider";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Badge } from "@/shared/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/shared/components/ui/dialog";
import { mapearErroApi } from "@/shared/utils/feedback";
import { toast } from "sonner";

/**
 * ============================================================================
 * PAGE: SETTINGS / THERAPIST PROFILE (InTEA)
 * ============================================================================
 */
function formatarTelefoneInput(valor: string): string {
  const digitos = valor.replace(/\D/g, "");
  if (digitos.length === 0) return "";
  if (digitos.length > 11) {
    return digitos;
  }
  if (digitos.length <= 2) {
    return `(${digitos}`;
  }
  if (digitos.length <= 7) {
    return `(${digitos.slice(0, 2)}) ${digitos.slice(2)}`;
  }
  return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7, 11)}`;
}

/**
 * Validates whether a Brazilian mobile phone number contains a valid 2-digit area code (DDD) and leading 9 digit.
 *
 * @param telefone - Raw or formatted phone number string.
 * @returns `true` if valid Brazilian mobile format (11 digits or 13 with country code 55).
 */
function validarTelefoneBr(telefone: string): boolean {
  const digitos = telefone.replace(/\D/g, "");
  if (digitos.length === 11) {
    return /^[1-9]{2}9\d{8}$/.test(digitos);
  }
  if (digitos.length === 13) {
    return /^55[1-9]{2}9\d{8}$/.test(digitos);
  }
  return false;
}

/**
 * Therapist account and application settings page covering personal profile, appearance,
 * security (password change), and account lifecycle actions.
 *
 * @returns Rendered settings page component.
 */
export function SettingsPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const logout = useAuthStore((s) => s.logout);
  const { theme, setTheme } = useTheme();

  // Estados locais do formulário de dados pessoais
  const [nome, setNome] = useState(user?.nome || "");
  const [registro, setRegistro] = useState(
    user?.registro_profissional || user?.crefito || ""
  );
  const [especialidade, setEspecialidade] = useState(
    user?.especialidade || ""
  );
  const [email, setEmail] = useState(user?.email || "");
  const [telefone, setTelefone] = useState(user?.telefone || "");
  const [erroTelefone, setErroTelefone] = useState<string | null>(null);
  const [erroPersistencia, setErroPersistencia] = useState<string | null>(null);
  const [avisoSyncPerfil, setAvisoSyncPerfil] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [saindo, setSaindo] = useState(false);

  // Estados dos Cards com dados reais da clínica / terapeuta
  const [carregandoMetricas, setCarregandoMetricas] = useState(true);
  const [erroMetricas, setErroMetricas] = useState<string | null>(null);
  const [totalPacientes, setTotalPacientes] = useState<number>(0);
  const [totalSessoesMes, setTotalSessoesMes] = useState<number>(0);
  const [totalJogosAtivos, setTotalJogosAtivos] = useState<number>(0);

  // Modal Alterar Senha
  const [modalSenhaAberto, setModalSenhaAberto] = useState(false);
  const [novaSenha, setNovaSenha] = useState("");
  const [confirmarSenha, setConfirmarSenha] = useState("");
  const [erroModalSenha, setErroModalSenha] = useState<string | null>(null);
  const [alterandoSenha, setAlterandoSenha] = useState(false);

  // Modal Deletar Conta (Soft Delete)
  const [modalDeletarAberto, setModalDeletarAberto] = useState(false);
  const [confirmacaoTexto, setConfirmacaoTexto] = useState("");
  const [erroModalDeletar, setErroModalDeletar] = useState<string | null>(null);
  const [deletandoConta, setDeletandoConta] = useState(false);

  // Sincroniza formulário quando dados persistidos da store mudam
  useEffect(() => {
    if (!user) return;
    setNome(user.nome || "");
    setRegistro(user.registro_profissional || user.crefito || "");
    setEspecialidade(user.especialidade || "");
    setEmail(user.email || "");
    setTelefone(user.telefone ? formatarTelefoneInput(user.telefone) : "");
  }, [
    user?.id,
    user?.nome,
    user?.telefone,
    user?.registro_profissional,
    user?.crefito,
    user?.especialidade,
    user?.email,
  ]);

  // Busca dados frescos do terapeuta no backend ao montar a página em execução real
  useEffect(() => {
    if (USE_MOCK_DATA || import.meta.env.MODE === "test" || !user?.id) {
      return;
    }

    const controller = new AbortController();
    void terapeutaService
      .buscarPorId(user.id, { signal: controller.signal })
      .then((perfilAtualizado) => {
        if (controller.signal.aborted || !perfilAtualizado) return;
        setAvisoSyncPerfil(null);
        setUser({
          ...user,
          nome: perfilAtualizado.nome ?? user.nome,
          telefone: perfilAtualizado.telefone ?? user.telefone,
          crefito: perfilAtualizado.crefito ?? user.crefito,
          registro_profissional:
            perfilAtualizado.registro_profissional ?? user.registro_profissional,
          especialidade: perfilAtualizado.especialidade ?? user.especialidade,
          avatar: user.avatar,
        });
      })
      .catch((err: unknown) => {
        if (
          controller.signal.aborted ||
          (err &&
            typeof err === "object" &&
            "isCancelledError" in err &&
            (err as { isCancelledError?: boolean }).isCancelledError)
        ) {
          return;
        }
        setAvisoSyncPerfil(
          "Não foi possível sincronizar os dados mais recentes do perfil. Exibindo as informações em cache.",
        );
      });

    return () => {
      controller.abort();
    };
  }, [user?.id]);

  // Carrega métricas reais do banco de dados (Pacientes, Sessões, Jogos)
  const carregarMetricasReais = useCallback(async (signal?: AbortSignal) => {
    try {
      setCarregandoMetricas(true);
      setErroMetricas(null);
      const reqOpts = signal ? { signal } : undefined;
      const [pacientesRes, sessoesRes, jogosRes] = await Promise.allSettled([
        pacienteService.listar(undefined, reqOpts),
        sessaoService.listar(undefined, reqOpts),
        jogosService.listar(undefined, reqOpts),
      ]);

      if (signal?.aborted) return;

      const todasRejeitadas =
        pacientesRes.status === "rejected" &&
        sessoesRes.status === "rejected" &&
        jogosRes.status === "rejected";

      if (todasRejeitadas) {
        setErroMetricas("Não foi possível carregar os indicadores do terapeuta.");
        return;
      }

      // 1. Pacientes sob seus cuidados
      if (pacientesRes.status === "fulfilled") {
        setTotalPacientes(pacientesRes.value?.length || 0);
      }

      // 2. Sessões realizadas este mês
      if (sessoesRes.status === "fulfilled") {
        const sessoes = sessoesRes.value?.data || [];
        const agora = new Date();
        const mesAtual = agora.getMonth();
        const anoAtual = agora.getFullYear();

        const realizadasMes = sessoes.filter((s) => {
          const dataStr = s.data_hora_inicio || s.created_at;
          if (!dataStr) return false;
          const d = new Date(dataStr);
          return d.getFullYear() === anoAtual && d.getMonth() === mesAtual;
        }).length;

        setTotalSessoesMes(realizadasMes);
      }

      // 3. Jogos terapêuticos ativos no sistema
      if (jogosRes.status === "fulfilled") {
        const jogos = jogosRes.value || [];
        const ativos = jogos.filter((j) => j.status_jogo !== "desativado").length;
        setTotalJogosAtivos(ativos);
      }
    } catch (err: unknown) {
      if (
        signal?.aborted ||
        (err &&
          typeof err === "object" &&
          "isCancelledError" in err &&
          (err as { isCancelledError?: boolean }).isCancelledError)
      ) {
        return;
      }
      setErroMetricas("Não foi possível carregar os indicadores do terapeuta.");
    } finally {
      if (!signal?.aborted) {
        setCarregandoMetricas(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void carregarMetricasReais(controller.signal);

    return () => {
      controller.abort();
    };
  }, [carregarMetricasReais]);

  const persistirDadosPessoais = async () => {
    if (salvando) return;
    if (!user?.id) {
      setErroPersistencia("Terapeuta não autenticado.");
      return;
    }

    const telefoneLimpo = telefone.trim();
    if (telefoneLimpo && !validarTelefoneBr(telefoneLimpo)) {
      const msgTel =
        "Telefone inválido. Informe DDD + 9 dígitos (ex: (89) 99999-9999) ou 13 dígitos com DDI 55.";
      setErroTelefone(msgTel);
      return;
    }

    setErroTelefone(null);
    setErroPersistencia(null);
    setSalvando(true);
    try {
      const terapeutaAtualizado = await terapeutaService.atualizar(user.id, {
        nome: nome.trim(),
        telefone: telefoneLimpo || null,
        crefito: registro.trim() || null,
        registro_profissional: registro.trim() || null,
        especialidade: especialidade.trim() || null,
      });

      if (!terapeutaAtualizado) {
        throw new Error("O servidor não confirmou a atualização do perfil.");
      }

      setUser({
        ...user,
        nome: terapeutaAtualizado.nome ?? nome.trim(),
        telefone: terapeutaAtualizado.telefone ?? (telefoneLimpo || null),
        crefito: terapeutaAtualizado.crefito ?? (registro.trim() || null),
        registro_profissional:
          terapeutaAtualizado.registro_profissional ?? (registro.trim() || null),
        especialidade:
          terapeutaAtualizado.especialidade ?? (especialidade.trim() || null),
      });

      toast.success("Dados cadastrais do terapeuta atualizados com sucesso!");
    } catch (err: unknown) {
      const { mensagem } = mapearErroApi(
        err,
        "Não foi possível salvar as alterações pessoais. Tente novamente.",
      );
      setErroPersistencia(mensagem);
    } finally {
      setSalvando(false);
    }
  };

  const handleSalvarDadosPessoais = async (e: React.FormEvent) => {
    e.preventDefault();
    await persistirDadosPessoais();
  };

  const handleAlterarSenha = async (e: React.FormEvent) => {
    e.preventDefault();
    setErroModalSenha(null);
    if (novaSenha.length < 6) {
      setErroModalSenha("A nova senha deve possuir pelo menos 6 caracteres.");
      return;
    }
    if (novaSenha !== confirmarSenha) {
      setErroModalSenha("A confirmação de senha não coincide com a nova senha.");
      return;
    }

    setAlterandoSenha(true);
    try {
      await authService.alterarSenha(novaSenha);
      toast.success("Senha de acesso atualizada com sucesso!");
      setModalSenhaAberto(false);
      setNovaSenha("");
      setConfirmarSenha("");
      setErroModalSenha(null);
    } catch (err: unknown) {
      const { mensagem } = mapearErroApi(err, "Erro ao alterar senha de acesso.");
      setErroModalSenha(mensagem);
    } finally {
      setAlterandoSenha(false);
    }
  };

  const handleDeletarConta = async () => {
    setErroModalDeletar(null);
    if (confirmacaoTexto.trim().toUpperCase() !== "DELETAR") {
      setErroModalDeletar("Digite 'DELETAR' para confirmar a desativação da conta.");
      return;
    }
    if (!user?.id) {
      setErroModalDeletar("Usuário não identificado para exclusão.");
      return;
    }

    setDeletandoConta(true);
    try {
      // Soft Delete no backend (status_ativo = false)
      await terapeutaService.inativar(user.id);
      toast.success("Conta desativada com sucesso. Sessão encerrada.");
      setModalDeletarAberto(false);
      await logout();
      navigate("/login", { replace: true });
    } catch (err: unknown) {
      const { mensagem } = mapearErroApi(err, "Erro ao desativar conta clínica.");
      setErroModalDeletar(mensagem);
    } finally {
      setDeletandoConta(false);
    }
  };

  const handleLogout = async () => {
    if (saindo) return;
    setSaindo(true);
    try {
      await logout();
      navigate("/login", { replace: true });
    } finally {
      setSaindo(false);
    }
  };

  const areasDeFoco = [
    "Autismo e TEA",
    "Regulação Emocional",
    "Comunicação & Linguagem",
    "Desenvolvimento Motor",
    "Integração Sensorial",
  ];

  const nomePersistido = user?.nome || "Terapeuta Clínico";
  const registroPersistido = user?.registro_profissional || user?.crefito;
  const especialidadePersistida = user?.especialidade || "Terapeuta InTEA";

  return (
    <div className="flex flex-1 flex-col gap-6 w-full max-w-6xl mx-auto py-2 pb-16">
      {/* 1. Profile Banner (reflete exclusivamente dados persistidos na store) */}
      <div
        data-testid="banner-perfil-terapeuta"
        className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 bg-card border border-border p-6 rounded-2xl shadow-xs"
      >
        <div className="flex items-center gap-5">
          <AvatarClinico
            nome={nomePersistido}
            src={user?.avatar}
            size="xl"
            data-testid="avatar-perfil-terapeuta"
          />
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-foreground">
                {nomePersistido}
              </h1>
              {registroPersistido && (
                <Badge className="bg-primary/10 text-primary border-primary/20 text-xs">
                  {registroPersistido}
                </Badge>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <Briefcase className="h-3.5 w-3.5 text-primary" />
                {especialidadePersistida}
              </span>
              <span className="flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5 text-primary" />
                {user?.clinica_nome || "InTEA Saúde & Neurodesenvolvimento"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Aviso não bloqueante caso a sincronização de perfil em segundo plano falhe */}
      {avisoSyncPerfil && (
        <div
          role="status"
          className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs font-medium text-amber-800 dark:text-amber-200"
        >
          {avisoSyncPerfil}
        </div>
      )}

      {/* 2. Stat Cards Row (3 Cards Consumindo Banco de Dados Real) */}
      {erroMetricas && !carregandoMetricas && (
        <div
          data-testid="settings-metricas-error"
          role="alert"
          className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 flex items-center justify-between gap-4"
        >
          <span className="text-xs font-medium text-destructive">{erroMetricas}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void carregarMetricasReais()}
            className="min-h-11 px-3 text-xs font-semibold cursor-pointer"
          >
            Tentar novamente
          </Button>
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl border border-border bg-card shadow-xs flex items-center gap-4">
          <div className="p-3 rounded-xl bg-primary/10 text-primary">
            <Users className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <div className="text-2xl font-bold tabular-nums text-foreground">
              {carregandoMetricas ? (
                <Skeleton className="h-7 w-12 rounded-md" />
              ) : (
                totalPacientes
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Pacientes sob seus cuidados
            </p>
          </div>
        </div>

        <div className="p-5 rounded-2xl border border-border bg-card shadow-xs flex items-center gap-4">
          <div className="p-3 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <Calendar className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <div className="text-2xl font-bold tabular-nums text-foreground">
              {carregandoMetricas ? (
                <Skeleton className="h-7 w-12 rounded-md" />
              ) : (
                totalSessoesMes
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Sessões realizadas este mês
            </p>
          </div>
        </div>

        <div className="p-5 rounded-2xl border border-border bg-card shadow-xs flex items-center gap-4">
          <div className="p-3 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
            <Gamepad2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <div className="text-2xl font-bold tabular-nums text-foreground">
              {carregandoMetricas ? (
                <Skeleton className="h-7 w-12 rounded-md" />
              ) : (
                totalJogosAtivos
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Jogos terapêuticos ativos
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Coluna Esquerda: Formulário de Dados Pessoais (2 colunas de largura) */}
        <div className="lg:col-span-2 flex flex-col gap-6">
          {/* Card: Dados Pessoais e Cadastrais */}
          <div className="p-6 rounded-2xl border border-border bg-card shadow-xs flex flex-col gap-5">
            <div className="flex items-center gap-2 border-b border-border pb-3">
              <User className="h-4 w-4 text-primary" />
              <h2 className="font-bold text-base text-foreground">
                Dados Pessoais &amp; Registro Profissional
              </h2>
            </div>

            <form onSubmit={handleSalvarDadosPessoais} className="flex flex-col gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="settings-nome" className="text-xs font-semibold text-foreground">Nome Completo</label>
                  <Input
                    id="settings-nome"
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    required
                    className="text-xs h-10 bg-background border-border"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="settings-registro" className="text-xs font-semibold text-foreground">Registro Profissional (CREFITO)</label>
                  <Input
                    id="settings-registro"
                    value={registro}
                    onChange={(e) => setRegistro(e.target.value)}
                    className="text-xs h-10 bg-background border-border"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="settings-email" className="text-xs font-semibold text-foreground">E-mail Profissional</label>
                  <Input
                    id="settings-email"
                    value={email}
                    disabled
                    type="email"
                    className="text-xs h-10 bg-muted/40 border-border text-muted-foreground cursor-not-allowed"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="settings-telefone" className="text-xs font-semibold text-foreground">Telefone de Contato</label>
                  <Input
                    id="settings-telefone"
                    value={telefone}
                    onChange={(e) => {
                      const formatado = formatarTelefoneInput(e.target.value);
                      setTelefone(formatado);
                      if (erroTelefone) setErroTelefone(null);
                    }}
                    placeholder="(00) 00000-0000"
                    className="text-xs h-10 bg-background border-border"
                  />
                  {erroTelefone && (
                    <span className="text-xs font-medium text-destructive">
                      {erroTelefone}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="settings-especialidade" className="text-xs font-semibold text-foreground">Especialidade / Título Clínico</label>
                <Input
                  id="settings-especialidade"
                  value={especialidade}
                  onChange={(e) => setEspecialidade(e.target.value)}
                  placeholder="Ex: Terapeuta Ocupacional Especialista em TEA"
                  className="text-xs h-10 bg-background border-border"
                />
              </div>

              {erroPersistencia && (
                <div
                  role="alert"
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
                >
                  <span className="font-medium wrap-break-word">{erroPersistencia}</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={salvando}
                    onClick={() => void persistirDadosPessoais()}
                    className="min-h-11 shrink-0 border-destructive/30 text-destructive hover:bg-destructive/10 text-xs font-semibold cursor-pointer"
                  >
                    Tentar salvar novamente
                  </Button>
                </div>
              )}

              <div className="flex justify-end pt-2">
                <Button
                  type="submit"
                  disabled={salvando}
                  className="min-h-11 gap-2 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold shadow-md shadow-primary/20 cursor-pointer"
                >
                  {salvando ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{salvando ? "Salvando…" : "Salvar Alterações Pessoais"}</span>
                </Button>
              </div>
            </form>
          </div>

          {/* Card: Preferências & Configurações */}
          <div className="p-6 rounded-2xl border border-border bg-card shadow-xs flex flex-col gap-5">
            <div className="flex items-center gap-2 border-b border-border pb-3">
              <Globe className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 className="font-bold text-base text-foreground">
                Preferências do Sistema &amp; Interface
              </h2>
            </div>

            <div className="space-y-4 text-xs">
              {/* Toggle de Modo Escuro / Claro */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border border-border bg-muted/20">
                <div className="flex items-center gap-3 min-w-0">
                  {theme === "dark" ? (
                    <Moon className="h-5 w-5 text-indigo-400 shrink-0" aria-hidden="true" />
                  ) : (
                    <Sun className="h-5 w-5 text-amber-500 shrink-0" aria-hidden="true" />
                  )}
                  <div>
                    <span className="font-semibold text-foreground block">
                      Aparência / Modo Escuro
                    </span>
                    <span className="text-muted-foreground text-xs">
                      Alterne entre temas claro e escuro para conforto visual em atendimentos.
                    </span>
                  </div>
                </div>

                <div className="flex gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant={theme === "light" ? "default" : "outline"}
                    onClick={() => setTheme("light")}
                    className="min-h-11 px-4 text-xs font-semibold cursor-pointer"
                  >
                    Claro
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={theme === "dark" ? "default" : "outline"}
                    onClick={() => setTheme("dark")}
                    className="min-h-11 px-4 text-xs font-semibold cursor-pointer"
                  >
                    Escuro
                  </Button>
                </div>
              </div>

              {/* Notificações por e-mail (Mantido visualmente mas desativado) */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border border-border bg-muted/20 opacity-80">
                <div className="flex items-center gap-3 min-w-0">
                  <Bell className="h-5 w-5 text-muted-foreground shrink-0" aria-hidden="true" />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-foreground block">
                        Notificações por E-mail
                      </span>
                      <Badge variant="outline" className="text-2xs text-muted-foreground border-border">
                        Em breve
                      </Badge>
                    </div>
                    <span className="text-muted-foreground text-xs">
                      Receba resumos semanais de sessões e alertas de intervenção clínica.
                    </span>
                  </div>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled
                  className="min-h-11 px-4 text-xs font-semibold cursor-not-allowed opacity-60"
                >
                  Desativado
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* Coluna Direita: Informações Profissionais & Segurança da Conta */}
        <div className="flex flex-col gap-6">
          {/* Card: Informações Profissionais & Áreas de Foco */}
          <div className="p-6 rounded-2xl border border-border bg-card shadow-xs flex flex-col gap-4">
            <div className="flex items-center gap-2 border-b border-border pb-3">
              <Award className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 className="font-bold text-sm text-foreground">
                Áreas de Foco &amp; Especialidades
              </h2>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <span className="text-muted-foreground block text-xs">Experiência Clínica:</span>
                <span className="font-semibold text-foreground">
                  {user?.tempo_experiencia_anos
                    ? `${user.tempo_experiencia_anos} anos de prática clínica`
                    : "Prática dedicada ao TEA infantil"}
                </span>
              </div>

              <div>
                <span className="text-muted-foreground block text-xs mb-1.5">Áreas de Atuação:</span>
                <div className="flex flex-wrap gap-1.5">
                  {areasDeFoco.map((area) => (
                    <Badge
                      key={area}
                      className="bg-primary/10 text-primary border-primary/20 text-xs font-medium"
                    >
                      {area}
                    </Badge>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Card: Segurança da Conta — Figma 200:1713 */}
          <div className="p-6 rounded-2xl border border-border bg-card shadow-xs flex flex-col gap-4">
            <div className="flex items-center gap-2 border-b border-border pb-3">
              <Lock className="h-4 w-4 text-primary" aria-hidden="true" />
              <h2 className="font-bold text-sm text-foreground">
                Segurança &amp; Sessão
              </h2>
            </div>

            <div className="flex flex-col gap-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setErroModalSenha(null);
                  setModalSenhaAberto(true);
                }}
                className="w-full justify-start text-xs font-semibold min-h-11 cursor-pointer"
              >
                <Lock className="h-3.5 w-3.5 mr-2" aria-hidden="true" />
                <span>Alterar Senha de Acesso</span>
              </Button>

              <Button
                type="button"
                disabled={saindo}
                onClick={() => void handleLogout()}
                className="w-full justify-start text-xs font-bold min-h-11 bg-primary hover:bg-primary-hover text-primary-foreground shadow-xs cursor-pointer"
              >
                {saindo ? (
                  <Loader2 className="h-3.5 w-3.5 mr-2 animate-spin" aria-hidden="true" />
                ) : (
                  <LogOut className="h-3.5 w-3.5 mr-2" aria-hidden="true" />
                )}
                <span>{saindo ? "Saindo…" : "Sair da Conta (Logout)"}</span>
              </Button>

              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => {
                  setErroModalDeletar(null);
                  setModalDeletarAberto(true);
                }}
                className="w-full justify-start text-xs font-bold min-h-11 bg-destructive hover:bg-destructive/90 text-white shadow-xs cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5 mr-2" aria-hidden="true" />
                <span>Deletar Conta Clínica</span>
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Modal: Alterar Senha */}
      <Dialog
        open={modalSenhaAberto}
        onOpenChange={(aberto) => {
          setModalSenhaAberto(aberto);
          if (!aberto) setErroModalSenha(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Lock className="h-4 w-4 text-primary" aria-hidden="true" />
              Alterar Senha de Acesso
            </DialogTitle>
            <DialogDescription className="text-xs">
              Informe sua nova senha para atualizar as credenciais seguras da sua conta.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void handleAlterarSenha(e)} className="flex flex-col gap-4 py-2">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="settings-nova-senha" className="text-xs font-semibold text-foreground">
                Nova Senha
              </label>
              <Input
                id="settings-nova-senha"
                type="password"
                placeholder="Mínimo de 6 caracteres"
                value={novaSenha}
                onChange={(e) => {
                  setNovaSenha(e.target.value);
                  if (erroModalSenha) setErroModalSenha(null);
                }}
                required
                className="text-xs h-10"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="settings-confirmar-senha" className="text-xs font-semibold text-foreground">
                Confirmar Nova Senha
              </label>
              <Input
                id="settings-confirmar-senha"
                type="password"
                placeholder="Repita a nova senha"
                value={confirmarSenha}
                onChange={(e) => {
                  setConfirmarSenha(e.target.value);
                  if (erroModalSenha) setErroModalSenha(null);
                }}
                required
                className="text-xs h-10"
              />
            </div>

            {erroModalSenha && (
              <p role="alert" className="text-sm text-destructive font-medium">
                {erroModalSenha}
              </p>
            )}

            <DialogFooter className="gap-2 sm:gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setModalSenhaAberto(false);
                  setErroModalSenha(null);
                }}
                disabled={alterandoSenha}
                className="min-h-11 px-4 text-xs cursor-pointer"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={alterandoSenha}
                className="min-h-11 px-4 text-xs bg-primary text-primary-foreground font-semibold cursor-pointer"
              >
                {alterandoSenha ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" aria-hidden="true" />
                ) : null}
                <span>{alterandoSenha ? "Atualizando…" : "Atualizar Senha"}</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal: Deletar Conta Clínica (Soft Delete - RN05) */}
      <Dialog
        open={modalDeletarAberto}
        onOpenChange={(aberto) => {
          setModalDeletarAberto(aberto);
          if (!aberto) {
            setConfirmacaoTexto("");
            setErroModalDeletar(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto border-destructive/30">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base text-destructive">
              <AlertTriangle className="h-5 w-5 text-destructive" aria-hidden="true" />
              Desativar Conta Clínica
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
              Esta ação desativará permanentemente o acesso da sua conta. O histórico
              clínico de pacientes, telemetria e registros de auditoria serão preservados de
              acordo com as normas de saúde.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-3 py-2 text-xs">
            <label htmlFor="settings-confirmar-deletar" className="font-semibold text-foreground">
              Para confirmar a inativação da sua conta, digite{" "}
              <span className="text-destructive font-bold">DELETAR</span> abaixo:
            </label>
            <Input
              id="settings-confirmar-deletar"
              aria-label="Digite DELETAR para confirmar a inativação da conta"
              value={confirmacaoTexto}
              onChange={(e) => {
                setConfirmacaoTexto(e.target.value);
                if (erroModalDeletar) setErroModalDeletar(null);
              }}
              placeholder="Digite DELETAR para confirmar"
              className="text-xs min-h-11 border-destructive/30 focus-visible:ring-destructive"
            />
            {erroModalDeletar && (
              <p role="alert" className="text-sm text-destructive font-medium">
                {erroModalDeletar}
              </p>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setModalDeletarAberto(false);
                setConfirmacaoTexto("");
                setErroModalDeletar(null);
              }}
              disabled={deletandoConta}
              className="min-h-11 px-4 text-xs cursor-pointer"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={confirmacaoTexto.trim().toUpperCase() !== "DELETAR" || deletandoConta}
              onClick={() => void handleDeletarConta()}
              className="min-h-11 px-4 text-xs bg-destructive hover:bg-destructive/90 text-white font-semibold cursor-pointer"
            >
              {deletandoConta ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" aria-hidden="true" />
              ) : null}
              <span>{deletandoConta ? "Desativando…" : "Confirmar Inativação"}</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export const ConfiguracoesPage = SettingsPage;
export const ModalConfiguracoes = SettingsPage;
export default SettingsPage;
