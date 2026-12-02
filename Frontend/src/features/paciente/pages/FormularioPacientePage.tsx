import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, AlertTriangle, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { mapearErroApi } from "@/shared/utils/feedback";
import {
  clinicaAdminService,
  type ClinicaAdminItem,
} from "@/features/admin/services/clinicaAdmin.service";
import { FormularioPaciente } from "../components/FormularioPaciente";
import { pacienteService } from "../services/paciente.service";
import { usePacienteStore } from "../store/paciente.store";
import {
  pacienteToPatient,
  type AtualizarPacienteDTO,
  type CriarPacienteDTO,
  type Paciente,
} from "../types/paciente.types";

/**
 * Route page wrapper for creating or editing a patient record, loading clinics and existing patient data.
 *
 * @returns Rendered patient form page with loading and error states.
 */
export function FormularioPacientePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const upsertPatient = usePacienteStore((s) => s.upsertPatient);

  const modo: "criar" | "editar" = id ? "editar" : "criar";

  const [clinicas, setClinicas] = useState<ClinicaAdminItem[]>([]);
  const [pacienteInicial, setPacienteInicial] = useState<Paciente | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erroCarga, setErroCarga] = useState<string | null>(null);
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formDirty, setFormDirty] = useState(false);
  const [dialogDescartarAberto, setDialogDescartarAberto] = useState(false);

  const carregarDependencias = useCallback(
    async (estaAtivo: () => boolean = () => true) => {
      setCarregando(true);
      setErroCarga(null);

      try {
        const [listaClinicas, pacienteCarregado] = await Promise.all([
          clinicaAdminService.listar({ status_ativo: true, limit: 100 }),
          id ? pacienteService.buscarPorId(id) : Promise.resolve(null),
        ]);

        if (!estaAtivo()) return;

        setClinicas(listaClinicas || []);

        if (id && !pacienteCarregado) {
          setErroCarga("Paciente não encontrado para edição.");
          return;
        }

        setPacienteInicial(pacienteCarregado);
      } catch (err) {
        if (!estaAtivo()) return;
        const { mensagem } = mapearErroApi(
          err,
          "Não foi possível carregar os dados necessários para o formulário.",
        );
        setErroCarga(mensagem);
      } finally {
        if (estaAtivo()) {
          setCarregando(false);
        }
      }
    },
    [id],
  );

  useEffect(() => {
    let ativo = true;
    void carregarDependencias(() => ativo);
    return () => {
      ativo = false;
    };
  }, [carregarDependencias]);

  useEffect(() => {
    if (!formDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [formDirty]);

  const navegarVoltar = useCallback(() => {
    const historyState = window.history.state as { idx?: number } | null;
    if (typeof historyState?.idx === "number" && historyState.idx > 0) {
      navigate(-1);
    } else {
      navigate("/pacientes");
    }
  }, [navigate]);

  const handleSolicitarSaida = useCallback(() => {
    if (formDirty && !submitting) {
      setDialogDescartarAberto(true);
      return;
    }
    navegarVoltar();
  }, [formDirty, submitting, navegarVoltar]);

  const handleSubmit = async (dto: CriarPacienteDTO | AtualizarPacienteDTO) => {
    setSubmitting(true);
    setErroEnvio(null);
    try {
      if (modo === "editar" && id) {
        const atualizado = await pacienteService.atualizar(
          id,
          dto as AtualizarPacienteDTO,
        );
        if (!atualizado) {
          setErroEnvio("Não foi possível confirmar a atualização do paciente.");
          return;
        }
        setFormDirty(false);
        upsertPatient(pacienteToPatient(atualizado));
        toast.success("Cadastro do paciente atualizado com sucesso!");
        navigate(`/pacientes/${atualizado.id}`);
      } else {
        const criado = await pacienteService.criar(dto as CriarPacienteDTO);
        setFormDirty(false);
        upsertPatient(pacienteToPatient(criado));
        toast.success("Paciente cadastrado com sucesso!");
        navigate(`/pacientes/${criado.id}`);
      }
    } catch (err) {
      const { mensagem } = mapearErroApi(
        err,
        "Não foi possível salvar os dados do paciente. Revise os campos e tente novamente.",
      );
      setErroEnvio(mensagem);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col gap-6 w-full max-w-5xl mx-auto py-2">
      <div className="flex items-center justify-between gap-4">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleSolicitarSaida}
          className="min-h-11 gap-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Voltar</span>
        </Button>
      </div>

      <header className="bg-card border border-border p-6 rounded-2xl shadow-xs">
        <h1 className="text-2xl font-bold text-foreground tracking-tight">
          {modo === "editar"
            ? "Editar Cadastro do Paciente"
            : "Cadastrar Novo Paciente"}
        </h1>
        <p className="text-xs text-muted-foreground mt-1">
          {modo === "editar"
            ? "Atualize vínculo institucional, responsáveis, dados clínicos e gatilhos sensoriais do paciente."
            : "Preencha os dados cadastrais, vínculo institucional e perfil clínico inicial do paciente."}
        </p>
      </header>

      {carregando ? (
        <div
          data-testid="formulario-paciente-skeleton"
          role="status"
          aria-busy="true"
          className="space-y-4"
        >
          <span className="sr-only">Carregando formulário do paciente…</span>
          <div className="h-28 w-full animate-pulse rounded-2xl bg-muted/60 border border-border" />
          <div className="h-64 w-full animate-pulse rounded-2xl bg-muted/60 border border-border" />
          <div className="h-48 w-full animate-pulse rounded-2xl bg-muted/60 border border-border" />
        </div>
      ) : erroCarga ? (
        <div
          role="alert"
          data-testid="formulario-paciente-erro"
          className="rounded-2xl border border-destructive/30 bg-card p-8 text-center space-y-3"
        >
          <AlertTriangle className="h-8 w-8 text-destructive mx-auto" aria-hidden="true" />
          <h2 className="text-base font-bold text-foreground">
            Não foi possível abrir o formulário
          </h2>
          <p className="text-sm text-muted-foreground">{erroCarga}</p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <Button
              type="button"
              onClick={() => void carregarDependencias()}
              data-testid="btn-retry-formulario-paciente"
              className="min-h-11 gap-2 cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Tentar novamente</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => navigate("/pacientes/todos")}
              className="min-h-11 cursor-pointer"
            >
              Ir para Todos os Pacientes
            </Button>
          </div>
        </div>
      ) : (
        <FormularioPaciente
          key={pacienteInicial?.id || "novo"}
          modo={modo}
          pacienteInicial={pacienteInicial}
          clinicas={clinicas}
          carregandoClinicas={carregando}
          submitting={submitting}
          erroEnvio={erroEnvio}
          onClearErroEnvio={() => setErroEnvio(null)}
          onDirtyChange={setFormDirty}
          onSubmit={handleSubmit}
          onCancel={handleSolicitarSaida}
        />
      )}

      <Dialog
        open={dialogDescartarAberto}
        onOpenChange={setDialogDescartarAberto}
      >
        <DialogContent
          data-testid="dialog-descartar-alteracoes"
          className="sm:max-w-md rounded-2xl bg-card border border-border"
        >
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-foreground">
              Descartar alterações?
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Você possui alterações não salvas neste formulário. Se sair agora, os dados digitados serão perdidos.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDialogDescartarAberto(false)}
              className="min-h-11 px-4 rounded-xl text-xs font-semibold cursor-pointer"
            >
              Continuar editando
            </Button>
            <Button
              type="button"
              variant="destructive"
              data-testid="btn-confirmar-descartar"
              onClick={() => {
                setDialogDescartarAberto(false);
                setFormDirty(false);
                navegarVoltar();
              }}
              className="min-h-11 px-4 rounded-xl text-xs font-semibold cursor-pointer"
            >
              Descartar alterações
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
