"use client";

import { useEffect } from "react";
import { useInRouterContext, useNavigate } from "react-router-dom";
import { useAuthStore } from "@/features/autenticacao";
import { useSessionStore } from "@/features/sessao/store/sessionStore";
import { ListaPacientes } from "../components/ListaPacientes";
import { usePacienteStore } from "../store/paciente.store";
import type { Patient } from "../types/paciente.types";

export interface ConteudoPacientesProps {
  onSelectPatient?: (patient: Patient) => void;
  selectedPatientId?: string | null;
  initialMode?: "list" | "create";
  initialVisualMode?: "table" | "grid";
  className?: string;
}
export type PatientsContentProps = ConteudoPacientesProps;

interface ConteudoPacientesInternoProps extends ConteudoPacientesProps {
  navigate: ReturnType<typeof useNavigate> | null;
}

function ConteudoPacientesInterno({
  navigate,
  onSelectPatient,
  selectedPatientId,
  initialVisualMode = "grid",
  className = "",
}: ConteudoPacientesInternoProps) {
  const { fetchPatients } = usePacienteStore();
  const user = useAuthStore((s) => s.user);
  const abrirModalPreSessao = useSessionStore((s) => s.abrirModalPreSessao);
  const selecionarPaciente = useSessionStore((s) => s.selecionarPaciente);

  const isSuperAdmin = Boolean(
    user?.is_super_admin === true ||
      (user as { role?: string } | null)?.role === "super_admin",
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchPatients({ signal: controller.signal });
    return () => {
      controller.abort();
    };
  }, [fetchPatients]);

  const handleIniciarSessao = (patient: Patient) => {
    abrirModalPreSessao();
    selecionarPaciente({ id: patient.id, nome: patient.name });
  };

  // MODO: LISTA / SELEÇÃO DE PACIENTES VINCULADOS
  return (
    <div className={`flex flex-1 flex-col gap-6 w-full mx-auto py-2 ${className}`}>
      {/* Cabeçalho */}
      <div className="flex items-center justify-between px-1">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            Meus Pacientes Vinculados
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Gerencie prontuários e sessões dos pacientes sob seus cuidados clínicos.
          </p>
        </div>
      </div>

      {/* LISTA / TABELA DE PACIENTES */}
      <ListaPacientes
        onSelectPatient={onSelectPatient}
        permitirCadastro={isSuperAdmin}
        onOpenCreate={() => navigate?.("/pacientes/cadastrar")}
        onVerPerfil={(p) => {
          if (navigate) {
            navigate(`/pacientes/${p.id}`);
          }
        }}
        onVerHistorico={(p) => {
          if (navigate) {
            navigate(`/pacientes/${p.id}/historico`);
          }
        }}
        onContinuar={(p) => {
          if (navigate) {
            navigate(`/pacientes/${p.id}`);
          }
        }}
        onIniciarSessao={handleIniciarSessao}
        selectedPatientId={selectedPatientId}
        initialVisualMode={initialVisualMode}
      />
    </div>
  );
}

function ConteudoPacientesComRouter(props: ConteudoPacientesProps) {
  const navigate = useNavigate();
  return <ConteudoPacientesInterno {...props} navigate={navigate} />;
}

/**
 * Main patients listing view displaying patients linked to the authenticated therapist.
 *
 * @param props - Selection callbacks, initial view mode, and optional CSS class names.
 * @returns Rendered linked-patients management view.
 */
export function ConteudoPacientes(props: ConteudoPacientesProps) {
  const inRouter = useInRouterContext();
  return inRouter ? (
    <ConteudoPacientesComRouter {...props} />
  ) : (
    <ConteudoPacientesInterno {...props} navigate={null} />
  );
}

export const PacientesPage = ConteudoPacientes;
export const PatientsContent = ConteudoPacientes;
export default PacientesPage;
