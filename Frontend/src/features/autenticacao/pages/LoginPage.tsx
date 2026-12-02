// ============================================================================
// TELA DE LOGIN OFICIAL — InTEA (Figma Frame: 'Login - InTEA', Node 23:108)
// Porta de entrada principal da aplicação de Orquestração Clínica.
// Integrada ao useAuth / useAuthStore.
// ============================================================================

import { useState, useEffect, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  Loader2,
  AlertCircle,
  ShieldCheck,
  CheckCircle2,
  X,
  KeyRound,
} from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { useAuthStore } from "../store/authStore";
import { authService } from "../services/auth.service";
import { Button } from "@/shared/components/ui/button";
import { mapearErroApi } from "@/shared/utils/feedback";

const CHAVE_AVISO_LOGIN = "intea:aviso-login";
const CHAVE_ROTA_RETORNO = "intea:rota-retorno";

function obterRotaRetornoSegura(): string {
  try {
    const rota = sessionStorage.getItem(CHAVE_ROTA_RETORNO);
    sessionStorage.removeItem(CHAVE_ROTA_RETORNO);
    if (
      rota &&
      rota.startsWith("/") &&
      !rota.startsWith("//") &&
      rota !== "/login" &&
      !rota.startsWith("/login?") &&
      !rota.startsWith("/login#")
    ) {
      return rota;
    }
  } catch {
    // sessionStorage indisponível no ambiente
  }
  return "/painel";
}

/**
 * Primary therapist authentication page handling login credentials and password-recovery modal flow.
 *
 * @returns Rendered login screen component.
 */
export function LoginPage() {
  const navigate = useNavigate();
  const { login, loading, error } = useAuth();
  const setError = useAuthStore((s) => s.setError);

  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [erroValidacao, setErroValidacao] = useState<string | null>(null);
  const [avisoSessaoExpirada, setAvisoSessaoExpirada] = useState<string | null>(null);
  const [avisoRecuperacao, setAvisoRecuperacao] = useState<string | null>(null);
  const [mostrarModalRecuperar, setMostrarModalRecuperar] = useState(false);
  const [emailRecuperacao, setEmailRecuperacao] = useState("");
  const [enviandoRecuperacao, setEnviandoRecuperacao] = useState(false);
  const [feedbackRecuperacao, setFeedbackRecuperacao] = useState<string | null>(null);
  const [erroRecuperacao, setErroRecuperacao] = useState<string | null>(null);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(CHAVE_AVISO_LOGIN) === "sessao_expirada") {
        setAvisoSessaoExpirada("Sua sessão expirou. Entre novamente para continuar.");
        sessionStorage.removeItem(CHAVE_AVISO_LOGIN);
      }
    } catch {
      // sessionStorage indisponível no ambiente
    }
  }, []);

  const mensagemErroExibida = erroValidacao || error;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErroValidacao(null);
    setAvisoRecuperacao(null);
    setError(null);

    const emailLimpo = email.trim();
    if (!emailLimpo || !emailLimpo.includes("@")) {
      setErroValidacao("Informe um e-mail profissional válido.");
      return;
    }

    if (!senha || senha.length < 6) {
      setErroValidacao("A senha deve conter no mínimo 6 caracteres.");
      return;
    }

    try {
      await login(emailLimpo, senha);
      navigate(obterRotaRetornoSegura(), { replace: true });
    } catch {
      // Erro já registrado no useAuthStore
    }
  }

  function handleEsqueciSenha() {
    setErroValidacao(null);
    setAvisoRecuperacao(null);
    setEmailRecuperacao(email || "");
    setFeedbackRecuperacao(null);
    setErroRecuperacao(null);
    setMostrarModalRecuperar(true);
  }

  async function handleEnviarRecuperacao(e: FormEvent) {
    e.preventDefault();
    const emailLimpo = emailRecuperacao.trim();
    if (!emailLimpo || !emailLimpo.includes("@")) {
      setErroRecuperacao("Informe um e-mail válido.");
      return;
    }

    setErroRecuperacao(null);
    setEnviandoRecuperacao(true);

    try {
      const res = await authService.solicitarRecuperacaoSenha(emailLimpo);
      setFeedbackRecuperacao(
        res.message ||
          "Se o e-mail informado estiver cadastrado, as instruções para redefinição foram enviadas.",
      );
    } catch (erro) {
      const mapeado = mapearErroApi(
        erro,
        "Não foi possível enviar as instruções de recuperação. Tente novamente.",
      );
      if (
        mapeado.status !== undefined &&
        mapeado.status >= 400 &&
        mapeado.status < 500 &&
        mapeado.status !== 429
      ) {
        setFeedbackRecuperacao(
          "Se o e-mail informado estiver cadastrado, as instruções para redefinição foram enviadas.",
        );
      } else {
        setErroRecuperacao(mapeado.mensagem);
      }
    } finally {
      setEnviandoRecuperacao(false);
    }
  }

  return (
    <main
      data-testid="login-page"
      className="min-h-screen w-full flex flex-row justify-center items-center p-6 md:p-10 bg-background-auth"
    >
      {/* Card Central (Figma: Background+Shadow) */}
      <section className="flex flex-col gap-8 md:gap-10 pt-12 md:pt-16 px-8 md:px-16 pb-6 w-full max-w-120 rounded-2xl bg-card shadow-lg border border-border/60">
        {/* Cabeçalho do Card (Figma: Container) */}
        <header className="flex flex-col gap-3 items-center text-center">
          <h1 className="text-[48px] leading-none font-bold text-primary tracking-tight select-none">
            InTEA
          </h1>
          <p className="text-[16px] font-normal text-foreground">
            Clinical Orchestration v1.0
          </p>
        </header>

        {/* Formulário de Autenticação (Figma: Form) */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          noValidate
          className="flex flex-col gap-3.5 w-full"
        >
          {avisoSessaoExpirada && (
            <div
              role="status"
              className="flex items-start gap-2 text-primary text-xs font-medium bg-primary/10 border border-primary/20 rounded-[10px] px-3 py-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{avisoSessaoExpirada}</span>
            </div>
          )}

          {/* Campo 1 — E-mail profissional */}
          <div className="flex flex-row items-center gap-3 w-full px-4 py-3.5 rounded-[12px] bg-input border border-transparent focus-within:border-primary/40 focus-within:ring-2 focus-within:ring-primary/15 transition-[border-color,box-shadow]">
            <Mail
              className="w-5 h-5 text-muted-foreground shrink-0"
              aria-hidden="true"
            />
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="E-mail profissional"
              aria-label="E-mail profissional"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (erroValidacao) setErroValidacao(null);
              }}
              disabled={loading}
              className="w-full bg-transparent text-[16px] text-foreground-heading placeholder:text-muted-foreground focus-visible:outline-none disabled:opacity-60"
            />
          </div>

          {/* Campo 2 — Senha */}
          <div className="flex flex-row justify-between items-center gap-3 w-full px-4 py-1.5 rounded-[12px] bg-input border border-transparent focus-within:border-primary/40 focus-within:ring-2 focus-within:ring-primary/15 transition-[border-color,box-shadow]">
            <div className="flex flex-row items-center gap-3 flex-1 min-w-0 py-2">
              <Lock
                className="w-5 h-5 text-muted-foreground shrink-0"
                aria-hidden="true"
              />
              <input
                id="login-password"
                name="password"
                type={mostrarSenha ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Senha"
                aria-label="Senha"
                value={senha}
                onChange={(e) => {
                  setSenha(e.target.value);
                  if (erroValidacao) setErroValidacao(null);
                }}
                disabled={loading}
                className="w-full bg-transparent text-[16px] text-foreground-heading placeholder:text-muted-foreground focus-visible:outline-none disabled:opacity-60"
              />
            </div>

            <button
              type="button"
              onClick={() => setMostrarSenha((prev) => !prev)}
              aria-label={mostrarSenha ? "Ocultar senha" : "Mostrar senha"}
              className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 cursor-pointer shrink-0 -mr-2"
            >
              {mostrarSenha ? (
                <EyeOff className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Eye className="w-5 h-5" aria-hidden="true" />
              )}
            </button>
          </div>

          {/* Link Esqueci minha senha */}
          <div className="flex flex-row justify-end w-full">
            <button
              type="button"
              onClick={handleEsqueciSenha}
              className="min-h-11 inline-flex items-center text-xs font-medium text-primary hover:underline px-2 rounded-md cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
            >
              Esqueci minha senha
            </button>
          </div>

          {/* Alerta de Erro de Validação ou Autenticação */}
          {mensagemErroExibida && (
            <div
              role="alert"
              className="flex items-center gap-2 text-destructive text-xs font-medium bg-destructive/10 border border-destructive/20 rounded-[10px] px-3 py-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{mensagemErroExibida}</span>
            </div>
          )}

          {/* Feedback de Recuperação de Senha */}
          {avisoRecuperacao && !mensagemErroExibida && (
            <div
              role="status"
              className="flex items-start gap-2 text-primary text-xs font-medium bg-primary/10 border border-primary/20 rounded-[10px] px-3 py-2.5"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{avisoRecuperacao}</span>
            </div>
          )}

          {/* Botão Principal de Submit (Figma: Button) */}
          <Button
            type="submit"
            disabled={loading}
            className="w-full min-h-11 h-auto py-3.5 px-6 gap-3 rounded-[12px] bg-primary hover:bg-primary-hover active:bg-primary-active text-primary-foreground text-sm font-semibold shadow-sm cursor-pointer mt-1"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Autenticando…</span>
              </>
            ) : (
              <>
                <span>Entrar na Plataforma</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </>
            )}
          </Button>
        </form>

        {/* Rodapé do Card */}
        <footer className="flex flex-col items-center w-full pt-2">
          <p className="flex items-center gap-1.5 text-xs font-medium text-foreground">
            <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" aria-hidden="true" />
            <span>Ambiente Clínico Seguro • InTEA v1.0</span>
          </p>
        </footer>
      </section>

      {/* Modal de Recuperação de Senha */}
      {mostrarModalRecuperar && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titulo-recuperar-senha"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-card w-full max-w-md max-h-[90vh] overflow-y-auto overscroll-contain rounded-2xl border border-border/80 shadow-2xl p-6 sm:p-8 flex flex-col gap-6 relative">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setMostrarModalRecuperar(false)}
              aria-label="Fechar"
              className="absolute top-3 right-3 min-h-11 min-w-11 text-muted-foreground hover:text-foreground rounded-lg cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </Button>

            <header className="flex flex-col gap-2">
              <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
                <KeyRound className="w-5 h-5" aria-hidden="true" />
              </div>
              <h2 id="titulo-recuperar-senha" className="text-xl font-bold text-foreground">
                Recuperação de Senha
              </h2>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Digite seu e-mail cadastrado. Enviaremos um link mágico seguro com validade de 30 minutos para você redefinir sua credencial.
              </p>
            </header>

            {feedbackRecuperacao ? (
              <div className="flex flex-col gap-4">
                <div
                  role="status"
                  className="flex items-start gap-2.5 text-primary text-xs font-medium bg-primary/10 border border-primary/20 rounded-[10px] p-3.5"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span className="leading-relaxed">{feedbackRecuperacao}</span>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setMostrarModalRecuperar(false);
                    setFeedbackRecuperacao(null);
                  }}
                  className="w-full min-h-11 rounded-[10px] text-xs font-medium cursor-pointer"
                >
                  Concluir e Voltar ao Login
                </Button>
              </div>
            ) : (
              <form onSubmit={(e) => void handleEnviarRecuperacao(e)} className="flex flex-col gap-4">
                <div>
                  <label htmlFor="emailRecuperacao" className="sr-only">
                    E-mail cadastrado
                  </label>
                  <div className="flex flex-row items-center gap-3 w-full px-4 py-3 rounded-[12px] bg-input border border-transparent focus-within:border-primary/40 focus-within:ring-2 focus-within:ring-primary/15 transition-[border-color,box-shadow]">
                    <Mail className="w-5 h-5 text-muted-foreground shrink-0" aria-hidden="true" />
                    <input
                      id="emailRecuperacao"
                      type="email"
                      placeholder="terapeuta@intea.com.br"
                      aria-label="E-mail cadastrado"
                      value={emailRecuperacao}
                      onChange={(e) => {
                        setEmailRecuperacao(e.target.value);
                        if (erroRecuperacao) setErroRecuperacao(null);
                      }}
                      required
                      className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none"
                    />
                  </div>
                </div>

                {erroRecuperacao && (
                  <div
                    role="alert"
                    className="flex items-center gap-2 text-destructive text-xs font-medium bg-destructive/10 border border-destructive/20 rounded-[10px] px-3 py-2"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{erroRecuperacao}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2.5 mt-2">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => setMostrarModalRecuperar(false)}
                    className="min-h-11 px-4 rounded-[10px] text-muted-foreground hover:text-foreground text-xs font-medium cursor-pointer"
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="submit"
                    disabled={enviandoRecuperacao}
                    className="min-h-11 px-5 gap-2 rounded-[10px] bg-primary hover:bg-primary-hover active:bg-primary-active text-primary-foreground text-xs font-semibold shadow-sm cursor-pointer"
                  >
                    {enviandoRecuperacao ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        <span>Enviando…</span>
                      </>
                    ) : (
                      <>
                        <span>Enviar Link Mágico</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </>
                    )}
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </main>
  );
}

export default LoginPage;
