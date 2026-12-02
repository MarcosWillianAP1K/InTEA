import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Eye,
  EyeOff,
  Loader2,
  RotateCw,
  ShieldCheck,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Badge } from "@/shared/components/ui/badge";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { mapearErroApi } from "@/shared/utils/feedback";
import {
  clinicaAdminService,
  type ClinicaAdminItem,
} from "../services/clinicaAdmin.service";
import { terapeutaService } from "@/features/terapeuta/services/terapeuta.service";
import type { CriarTerapeutaDTO } from "@/features/terapeuta/types/terapeuta.types";

interface ErrosFormulario {
  nome?: string;
  email?: string;
  senha?: string;
  confirmarSenha?: string;
  telefone?: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validarTelefoneBr(telefone: string): boolean {
  const digitos = telefone.replace(/\D/g, "");
  if (digitos.length === 13) {
    return /^55[1-9]{2}9\d{8}$/.test(digitos);
  }
  if (digitos.length === 11) {
    return /^[1-9]{2}9\d{8}$/.test(digitos);
  }
  return false;
}

function formatarTelefoneInput(valor: string): string {
  const semDdi = valor.replace(/^\+55\s*/, "");
  const digitos = semDdi.replace(/\D/g, "").slice(0, 11);
  if (digitos.length <= 2) return digitos;
  if (digitos.length <= 6) return `(${digitos.slice(0, 2)}) ${digitos.slice(2)}`;
  if (digitos.length <= 10) {
    return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6)}`;
  }
  return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7, 11)}`;
}

/**
 * Administrative page for SuperAdmin to register a new therapist account.
 */
export function CadastroTerapeutaAdminPage() {
  const navigate = useNavigate();

  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [confirmarSenha, setConfirmarSenha] = useState("");
  const [registroProfissional, setRegistroProfissional] = useState("");
  const [especialidade, setEspecialidade] = useState("");
  const [telefone, setTelefone] = useState("");
  const [clinicaId, setClinicaId] = useState("");

  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [mostrarConfirmarSenha, setMostrarConfirmarSenha] = useState(false);

  const [clinicas, setClinicas] = useState<ClinicaAdminItem[]>([]);
  const [carregandoClinicas, setCarregandoClinicas] = useState(true);
  const [erroClinicas, setErroClinicas] = useState<string | null>(null);

  const [erros, setErros] = useState<ErrosFormulario>({});
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const carregarClinicas = useCallback(async () => {
    setCarregandoClinicas(true);
    setErroClinicas(null);
    try {
      const lista = await clinicaAdminService.listar({
        status_ativo: true,
        limit: 100,
      });
      setClinicas(lista || []);
    } catch (err) {
      const { mensagem } = mapearErroApi(
        err,
        "Não foi possível carregar a lista de clínicas.",
      );
      setErroClinicas(mensagem);
    } finally {
      setCarregandoClinicas(false);
    }
  }, []);

  useEffect(() => {
    let ativo = true;

    async function inicializar() {
      setCarregandoClinicas(true);
      setErroClinicas(null);
      try {
        const lista = await clinicaAdminService.listar({
          status_ativo: true,
          limit: 100,
        });
        if (!ativo) return;
        setClinicas(lista || []);
      } catch (err) {
        if (!ativo) return;
        const { mensagem } = mapearErroApi(
          err,
          "Não foi possível carregar a lista de clínicas.",
        );
        setErroClinicas(mensagem);
      } finally {
        if (ativo) {
          setCarregandoClinicas(false);
        }
      }
    }

    void inicializar();

    return () => {
      ativo = false;
    };
  }, []);

  const limparErroCampo = (campo: keyof ErrosFormulario) => {
    setErros((prev) => {
      if (!prev[campo]) return prev;
      const proximo = { ...prev };
      delete proximo[campo];
      return proximo;
    });
  };

  const validarFormulario = (): ErrosFormulario => {
    const novosErros: ErrosFormulario = {};

    if (!nome.trim()) {
      novosErros.nome = "Informe o nome completo do terapeuta.";
    }

    if (!email.trim()) {
      novosErros.email = "Informe o e-mail do terapeuta.";
    } else if (!EMAIL_REGEX.test(email.trim())) {
      novosErros.email = "Informe um endereço de e-mail válido.";
    }

    if (!senha) {
      novosErros.senha = "Informe a senha provisória.";
    } else if (senha.length < 6) {
      novosErros.senha = "A senha deve ter no mínimo 6 caracteres.";
    }

    if (!confirmarSenha) {
      novosErros.confirmarSenha = "Confirme a senha provisória.";
    } else if (senha !== confirmarSenha) {
      novosErros.confirmarSenha = "As senhas digitadas não coincidem.";
    }

    if (telefone.trim() && !validarTelefoneBr(telefone)) {
      novosErros.telefone =
        "Informe um celular válido com DDD e dígito 9 (ex: (11) 98765-4321).";
    }

    return novosErros;
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;

    setErroEnvio(null);
    const novosErros = validarFormulario();
    if (Object.keys(novosErros).length > 0) {
      setErros(novosErros);
      return;
    }

    setErros({});
    setSubmitting(true);

    const dto: CriarTerapeutaDTO = {
      nome: nome.trim(),
      email: email.trim(),
      password: senha,
    };

    if (registroProfissional.trim()) {
      dto.registro_profissional = registroProfissional.trim();
    }
    if (especialidade.trim()) {
      dto.especialidade = especialidade.trim();
    }
    if (telefone.trim()) {
      dto.telefone = telefone.trim();
    }
    if (clinicaId) {
      dto.clinica_id = clinicaId;
    }

    try {
      await terapeutaService.criar(dto);
      toast.success("Terapeuta cadastrado.");
      navigate("/admin/auditoria");
    } catch (err) {
      const { mensagem } = mapearErroApi(
        err,
        "Não foi possível cadastrar o terapeuta.",
      );
      setErroEnvio(mensagem);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col gap-6 w-full max-w-4xl mx-auto py-2 pb-12 overflow-x-hidden">
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => navigate("/admin/auditoria")}
          className="min-h-11 gap-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer -ml-2 rounded-lg"
          data-testid="botao-voltar-auditoria"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Voltar</span>
        </Button>
      </div>

      <header className="bg-card border border-border p-6 rounded-2xl shadow-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            Cadastrar Terapeuta
          </h1>
          <Badge className="bg-primary/10 text-primary border-primary/20 text-xs font-semibold gap-1">
            <ShieldCheck className="h-3.5 w-3.5" />
            Painel SuperAdmin
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground mt-1 max-w-2xl leading-relaxed">
          Crie uma conta de terapeuta com senha provisória e vínculo institucional.
        </p>
      </header>

      <form
        onSubmit={(e) => void handleSubmit(e)}
        noValidate
        className="bg-card border border-border p-6 rounded-2xl shadow-xs flex flex-col gap-6"
        data-testid="form-cadastro-terapeuta"
      >
        {erroEnvio && (
          <div
            role="alert"
            data-testid="erro-envio-terapeuta"
            className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 flex items-start gap-3"
          >
            <AlertCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
            <p className="text-sm text-destructive font-medium wrap-break-word">
              {erroEnvio}
            </p>
          </div>
        )}

        <section className="space-y-4">
          <h2 className="text-sm font-semibold text-foreground">
            Dados de Acesso
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <label
                htmlFor="terapeuta-nome"
                className="text-xs font-semibold text-foreground"
              >
                Nome completo <span className="text-destructive">*</span>
              </label>
              <Input
                id="terapeuta-nome"
                name="nome"
                type="text"
                value={nome}
                onChange={(e) => {
                  setNome(e.target.value);
                  limparErroCampo("nome");
                }}
                placeholder="Ex.: Dra. Ana Clara Mendes"
                aria-invalid={Boolean(erros.nome)}
                disabled={submitting}
                className="min-h-11 rounded-xl"
              />
              {erros.nome && (
                <p
                  role="alert"
                  className="text-xs text-destructive wrap-break-word"
                >
                  {erros.nome}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <label
                htmlFor="terapeuta-email"
                className="text-xs font-semibold text-foreground"
              >
                E-mail <span className="text-destructive">*</span>
              </label>
              <Input
                id="terapeuta-email"
                name="email"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  limparErroCampo("email");
                }}
                placeholder="terapeuta@clinica.com.br"
                aria-invalid={Boolean(erros.email)}
                disabled={submitting}
                className="min-h-11 rounded-xl"
              />
              {erros.email && (
                <p
                  role="alert"
                  className="text-xs text-destructive wrap-break-word"
                >
                  {erros.email}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="terapeuta-senha"
                className="text-xs font-semibold text-foreground"
              >
                Senha provisória <span className="text-destructive">*</span>
              </label>
              <div className="relative flex items-center">
                <Input
                  id="terapeuta-senha"
                  name="password"
                  type={mostrarSenha ? "text" : "password"}
                  value={senha}
                  onChange={(e) => {
                    setSenha(e.target.value);
                    limparErroCampo("senha");
                    limparErroCampo("confirmarSenha");
                  }}
                  placeholder="Mínimo 6 caracteres"
                  aria-invalid={Boolean(erros.senha)}
                  disabled={submitting}
                  className="min-h-11 rounded-xl pr-12"
                />
                <button
                  type="button"
                  onClick={() => setMostrarSenha((prev) => !prev)}
                  aria-label={mostrarSenha ? "Ocultar senha" : "Mostrar senha"}
                  className="absolute right-0 top-0 min-h-11 min-w-11 flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                  data-testid="toggle-mostrar-senha"
                >
                  {mostrarSenha ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              {erros.senha && (
                <p
                  role="alert"
                  className="text-xs text-destructive wrap-break-word"
                >
                  {erros.senha}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="terapeuta-confirmar-senha"
                className="text-xs font-semibold text-foreground"
              >
                Confirmar senha <span className="text-destructive">*</span>
              </label>
              <div className="relative flex items-center">
                <Input
                  id="terapeuta-confirmar-senha"
                  name="confirmarSenha"
                  type={mostrarConfirmarSenha ? "text" : "password"}
                  value={confirmarSenha}
                  onChange={(e) => {
                    setConfirmarSenha(e.target.value);
                    limparErroCampo("confirmarSenha");
                  }}
                  placeholder="Repita a senha provisória"
                  aria-invalid={Boolean(erros.confirmarSenha)}
                  disabled={submitting}
                  className="min-h-11 rounded-xl pr-12"
                />
                <button
                  type="button"
                  onClick={() => setMostrarConfirmarSenha((prev) => !prev)}
                  aria-label={
                    mostrarConfirmarSenha
                      ? "Ocultar confirmação de senha"
                      : "Mostrar confirmação de senha"
                  }
                  className="absolute right-0 top-0 min-h-11 min-w-11 flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                  data-testid="toggle-mostrar-confirmar-senha"
                >
                  {mostrarConfirmarSenha ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              {erros.confirmarSenha && (
                <p
                  role="alert"
                  className="text-xs text-destructive wrap-break-word"
                >
                  {erros.confirmarSenha}
                </p>
              )}
            </div>
          </div>
        </section>

        <section className="space-y-4 pt-2 border-t border-border">
          <h2 className="text-sm font-semibold text-foreground">
            Dados Profissionais e Vínculo
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="terapeuta-registro"
                className="text-xs font-semibold text-foreground"
              >
                Registro profissional / CREFITO
              </label>
              <Input
                id="terapeuta-registro"
                name="registro_profissional"
                type="text"
                value={registroProfissional}
                onChange={(e) => setRegistroProfissional(e.target.value)}
                placeholder="Ex.: CREFITO-14 12345-TO"
                disabled={submitting}
                className="min-h-11 rounded-xl"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="terapeuta-especialidade"
                className="text-xs font-semibold text-foreground"
              >
                Especialidade
              </label>
              <Input
                id="terapeuta-especialidade"
                name="especialidade"
                type="text"
                value={especialidade}
                onChange={(e) => setEspecialidade(e.target.value)}
                placeholder="Ex.: Terapia Ocupacional"
                disabled={submitting}
                className="min-h-11 rounded-xl"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="terapeuta-telefone"
                className="text-xs font-semibold text-foreground"
              >
                Telefone
              </label>
              <Input
                id="terapeuta-telefone"
                name="telefone"
                type="tel"
                value={telefone}
                onChange={(e) => {
                  setTelefone(formatarTelefoneInput(e.target.value));
                  limparErroCampo("telefone");
                }}
                placeholder="(11) 98765-4321"
                aria-invalid={Boolean(erros.telefone)}
                disabled={submitting}
                className="min-h-11 rounded-xl"
              />
              {erros.telefone && (
                <p
                  role="alert"
                  className="text-xs text-destructive wrap-break-word"
                >
                  {erros.telefone}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="terapeuta-clinica"
                className="text-xs font-semibold text-foreground flex items-center gap-1.5"
              >
                <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
                <span>Clínica</span>
              </label>

              {carregandoClinicas ? (
                <Skeleton
                  className="h-11 w-full rounded-xl"
                  data-testid="skeleton-clinicas"
                />
              ) : erroClinicas ? (
                <div
                  role="alert"
                  data-testid="erro-clinicas"
                  className="flex items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
                >
                  <span className="wrap-break-word">{erroClinicas}</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void carregarClinicas()}
                    className="min-h-11 shrink-0 gap-1.5 rounded-lg text-xs cursor-pointer"
                  >
                    <RotateCw className="h-3.5 w-3.5" />
                    <span>Tentar novamente</span>
                  </Button>
                </div>
              ) : (
                <select
                  id="terapeuta-clinica"
                  name="clinica_id"
                  value={clinicaId}
                  onChange={(e) => setClinicaId(e.target.value)}
                  disabled={submitting}
                  data-testid="select-clinica-terapeuta"
                  className="min-h-11 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <option value="">Sem vínculo de clínica</option>
                  {clinicas.map((clinica) => (
                    <option key={clinica.id} value={clinica.id}>
                      {clinica.nome}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
        </section>

        <div className="flex flex-col-reverse sm:flex-row justify-end gap-3 pt-4 border-t border-border">
          <Button
            type="button"
            variant="outline"
            onClick={() => navigate("/admin/auditoria")}
            disabled={submitting}
            className="min-h-11 rounded-xl px-5 text-xs font-semibold cursor-pointer"
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            disabled={submitting}
            className="min-h-11 rounded-xl px-6 text-xs font-semibold gap-2 cursor-pointer"
            data-testid="botao-submit-terapeuta"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Cadastrando…</span>
              </>
            ) : (
              <>
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                <span>Cadastrar terapeuta</span>
              </>
            )}
          </Button>
        </div>
      </form>
    </div>
  );
}

export default CadastroTerapeutaAdminPage;
