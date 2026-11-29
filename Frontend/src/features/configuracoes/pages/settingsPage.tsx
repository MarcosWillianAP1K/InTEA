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
import { USE_MOCK_DATA, type HttpError } from "@/core/api/http-client";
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
  const [salvando, setSalvando] = useState(false);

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
  const [alterandoSenha, setAlterandoSenha] = useState(false);

  // Modal Deletar Conta (Soft Delete)
  const [modalDeletarAberto, setModalDeletarAberto] = useState(false);
  const [confirmacaoTexto, setConfirmacaoTexto] = useState("");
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
      .catch(() => {
        // Mantém estado atual se o servidor ainda estiver aquecendo ou cancelado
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
      toast.error("Terapeuta não autenticado.");
      return;
    }

    const telefoneLimpo = telefone.trim();
    if (telefoneLimpo && !validarTelefoneBr(telefoneLimpo)) {
      const msgTel =
        "Telefone inválido. Informe DDD + 9 dígitos (ex: (89) 99999-9999) ou 13 dígitos com DDI 55.";
      setErroTelefone(msgTel);
      toast.error(msgTel);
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
      const httpErr = err as HttpError | undefined;
      const isColdStartOuRede = Boolean(httpErr?.isTimeoutError || httpErr?.isNetworkError);
      const mensagem = isColdStartOuRede
        ? "O servidor está iniciando ou demorou para responder. Suas alterações ainda não foram salvas — tente novamente."
        : err instanceof Error
          ? err.message
          : "Erro ao salvar alterações pessoais.";
      setErroPersistencia(mensagem);
      toast.error(mensagem);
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
    if (novaSenha.length < 6) {
      toast.error("A nova senha deve possuir pelo menos 6 caracteres.");
      return;
    }
    if (novaSenha !== confirmarSenha) {
      toast.error("A confirmação de senha não coincide com a nova senha.");
      return;
    }

    setAlterandoSenha(true);
    try {
      await authService.alterarSenha(novaSenha);
      toast.success("Senha de acesso atualizada com sucesso!");
      setModalSenhaAberto(false);
      setNovaSenha("");
      setConfirmarSenha("");
    } catch (err: unknown) {
      const mensagem =
        err instanceof Error ? err.message : "Erro ao alterar senha de acesso.";
      toast.error(mensagem);
    } finally {
      setAlterandoSenha(false);
    }
  };

  const handleDeletarConta = async () => {
    if (confirmacaoTexto.trim().toUpperCase() !== "DELETAR") {
      toast.error("Digite 'DELETAR' para confirmar a desativação da conta.");
      return;
    }
    if (!user?.id) {
      toast.error("Usuário não identificado para exclusão.");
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
      const mensagem =
        err instanceof Error ? err.message : "Erro ao desativar conta clínica.";
      toast.error(mensagem);
    } finally {
      setDeletandoConta(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate("/login", { replace: true });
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
          <div className="p-3 rounded-xl bg-blue-500/10 text-[#00288E] dark:text-blue-400">
            <Users className="h-6 w-6" />
          </div>
          <div>
            <div className="text-2xl font-bold text-foreground">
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
            <Calendar className="h-6 w-6" />
          </div>
          <div>
            <div className="text-2xl font-bold text-foreground">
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
            <Gamepad2 className="h-6 w-6" />
          </div>
          <div>
            <div className="text-2xl font-bold text-foreground">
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
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  <span>{salvando ? "Salvando..." : "Salvar Alterações Pessoais"}</span>
                </Button>
              </div>
            </form>
          </div>

          {/* Card: Preferências & Configurações */}
          <div className="p-6 rounded-2xl border border-border bg-card shadow-xs flex flex-col gap-5">
            <div className="flex items-center gap-2 border-b border-border pb-3">
              <Globe className="h-4 w-4 text-primary" />
              <h2 className="font-bold text-base text-foreground">
                Preferências do Sistema &amp; Interface
              </h2>
            </div>

            <div className="space-y-4 text-xs">
              {/* Toggle de Modo Escuro / Claro */}
              <div className="flex items-center justify-between p-3.5 rounded-xl border border-border bg-muted/20">
                <div className="flex items-center gap-3">
                  {theme === "dark" ? (
                    <Moon className="h-5 w-5 text-indigo-400" />
                  ) : (
                    <Sun className="h-5 w-5 text-amber-500" />
                  )}
                  <div>
                    <span className="font-semibold text-foreground block">
                      Aparência / Modo Escuro
                    </span>
                    <span className="text-muted-foreground text-[11px]">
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
                    className="h-8 text-xs font-semibold"
                  >
                    Claro
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={theme === "dark" ? "default" : "outline"}
                    onClick={() => setTheme("dark")}
                    className="h-8 text-xs font-semibold"
                  >
                    Escuro
                  </Button>
                </div>
              </div>

              {/* Notificações por e-mail (Mantido visualmente mas desativado) */}
              <div className="flex items-center justify-between p-3.5 rounded-xl border border-border bg-muted/20 opacity-80">
                <div className="flex items-center gap-3">
                  <Bell className="h-5 w-5 text-muted-foreground" />
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-foreground block">
                        Notificações por E-mail
                      </span>
                      <Badge variant="outline" className="text-[10px] text-muted-foreground border-border">
                        Em breve
                      </Badge>
                    </div>
                    <span className="text-muted-foreground text-[11px]">
                      Receba resumos semanais de sessões e alertas de intervenção clínica.
                    </span>
                  </div>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled
                  className="h-8 text-xs font-semibold cursor-not-allowed opacity-60"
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
              <Award className="h-4 w-4 text-primary" />
              <h2 className="font-bold text-sm text-foreground">
                Áreas de Foco &amp; Especialidades
              </h2>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <span className="text-muted-foreground block text-[11px]">Experiência Clínica:</span>
                <span className="font-semibold text-foreground">
                  {user?.tempo_experiencia_anos
                    ? `${user.tempo_experiencia_anos} anos de prática clínica`
                    : "Prática dedicada ao TEA infantil"}
                </span>
              </div>

              <div>
                <span className="text-muted-foreground block text-[11px] mb-1.5">Áreas de Atuação:</span>
                <div className="flex flex-wrap gap-1.5">
                  {areasDeFoco.map((area) => (
                    <Badge
                      key={area}
                      className="bg-primary/10 text-primary border-primary/20 text-[11px] font-medium"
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
              <Lock className="h-4 w-4 text-primary" />
              <h2 className="font-bold text-sm text-foreground">
                Segurança &amp; Sessão
              </h2>
            </div>

            <div className="flex flex-col gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setModalSenhaAberto(true)}
                className="w-full justify-start text-xs font-semibold h-9 cursor-pointer"
              >
                <Lock className="h-3.5 w-3.5 mr-2" />
                <span>Alterar Senha de Acesso</span>
              </Button>

              <Button
                onClick={handleLogout}
                className="w-full justify-start text-xs font-bold h-9 bg-[#00288E] hover:bg-[#001f70] text-white shadow-xs cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5 mr-2" />
                <span>Sair da Conta (Logout)</span>
              </Button>

              <Button
                variant="destructive"
                size="sm"
                onClick={() => setModalDeletarAberto(true)}
                className="w-full justify-start text-xs font-bold h-9 bg-[#BA0003] hover:bg-[#8f0002] text-white shadow-xs cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5 mr-2" />
                <span>Deletar Conta Clínica</span>
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Modal: Alterar Senha */}
      <Dialog open={modalSenhaAberto} onOpenChange={setModalSenhaAberto}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Lock className="h-4 w-4 text-primary" />
              Alterar Senha de Acesso
            </DialogTitle>
            <DialogDescription className="text-xs">
              Informe sua nova senha para atualizar as credenciais seguras da sua conta.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleAlterarSenha} className="flex flex-col gap-4 py-2">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-foreground">Nova Senha</label>
              <Input
                type="password"
                placeholder="Mínimo de 6 caracteres"
                value={novaSenha}
                onChange={(e) => setNovaSenha(e.target.value)}
                required
                className="text-xs h-10"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-foreground">Confirmar Nova Senha</label>
              <Input
                type="password"
                placeholder="Repita a nova senha"
                value={confirmarSenha}
                onChange={(e) => setConfirmarSenha(e.target.value)}
                required
                className="text-xs h-10"
              />
            </div>

            <DialogFooter className="gap-2 sm:gap-0 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setModalSenhaAberto(false)}
                disabled={alterandoSenha}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={alterandoSenha}
                className="text-xs bg-primary text-primary-foreground font-semibold"
              >
                {alterandoSenha ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                ) : null}
                <span>{alterandoSenha ? "Atualizando..." : "Atualizar Senha"}</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal: Deletar Conta Clínica (Soft Delete - RN05) */}
      <Dialog open={modalDeletarAberto} onOpenChange={setModalDeletarAberto}>
        <DialogContent className="sm:max-w-md border-red-500/30">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base text-red-600 dark:text-red-400">
              <AlertTriangle className="h-5 w-5 text-red-600" />
              Desativar Conta Clínica
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
              Esta ação desativará permanentemente o acesso da sua conta. O histórico
              clínico de pacientes, telemetria e registros de auditoria serão preservados de
              acordo com as normas de saúde.
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-3 py-2 text-xs">
            <p className="font-semibold text-foreground">
              Para confirmar a inativação da sua conta, digite <span className="text-red-600 font-bold">DELETAR</span> abaixo:
            </p>
            <Input
              value={confirmacaoTexto}
              onChange={(e) => setConfirmacaoTexto(e.target.value)}
              placeholder="Digite DELETAR para confirmar"
              className="text-xs h-10 border-red-500/30 focus-visible:ring-red-500"
            />
          </div>

          <DialogFooter className="gap-2 sm:gap-0 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setModalDeletarAberto(false);
                setConfirmacaoTexto("");
              }}
              disabled={deletandoConta}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={confirmacaoTexto.trim().toUpperCase() !== "DELETAR" || deletandoConta}
              onClick={handleDeletarConta}
              className="text-xs bg-[#BA0003] hover:bg-[#8f0002] font-semibold"
            >
              {deletandoConta ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
              ) : null}
              <span>{deletandoConta ? "Desativando..." : "Confirmar Inativação"}</span>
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
