"use client";

import { useState } from "react";
import { useInRouterContext, useNavigate } from "react-router-dom";
import {
  Search,
  MoreVertical,
  RotateCcw,
  Eye,
  Check,
  Plus,
  LayoutGrid,
  TableProperties,
  Users,
  AlertCircle,
} from "lucide-react";
import { CardPacienteGrid } from "./CardPacienteGrid";
import { SparklineTendencia } from "./SparklineTendencia";
import { CardAdicionarPaciente } from "./CardAdicionarPaciente";
import { AvatarClinico } from "@/shared/components/AvatarClinico";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { useAuthStore } from "@/features/autenticacao";
import { useSessionStore } from "@/features/sessao/store/sessionStore";

import { Input } from "@/shared/components/ui/input";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";

import { usePacienteStore, PATIENTS_DICTIONARY } from "../store/paciente.store";
import type { Patient, PatientStatus } from "../store/paciente.store";
import { DialogDetalhesPaciente } from "./DialogDetalhesPaciente";

export { PATIENTS_DICTIONARY };
export type { Patient, PatientStatus };

// ==========================================
// CONFIGURAÇÃO DE STATUS (HARMONIZADO COM NAV BLUE)
// ==========================================
const STATUS_CONFIG: Record<
  PatientStatus,
  { label: string; badgeClass: string }
> = {
  IN_PROGRESS: {
    label: "Em andamento",
    badgeClass:
      "border-primary/40 text-primary dark:text-blue-400 bg-primary/10",
  },
  FINISHED: {
    label: "Finalizado",
    badgeClass:
      "border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800/60",
  },
  EVALUATION: {
    label: "Em avaliação",
    badgeClass:
      "border-primary/30 text-primary dark:text-blue-300 bg-primary/5",
  },
  ATTENTION: {
    label: "Atenção",
    badgeClass:
      "border-red-500/30 text-red-600 dark:text-red-400 bg-red-500/10",
  },
};

export interface ListaPacientesProps {
  onSelectPatient?: (patient: Patient) => void;
  onOpenCreate?: () => void;
  onVerPerfil?: (patient: Patient) => void;
  onVerHistorico?: (patient: Patient) => void;
  onContinuar?: (patient: Patient) => void;
  onIniciarSessao?: (patient: Patient) => void;
  selectedPatientId?: string | null;
  initialVisualMode?: "table" | "grid";
  permitirCadastro?: boolean;
  className?: string;
}
export type PatientsListProps = ListaPacientesProps;

interface ListaPacientesInternoProps extends ListaPacientesProps {
  navigate: ReturnType<typeof useNavigate> | null;
}

function ListaPacientesInterno({
  navigate,
  onSelectPatient,
  onOpenCreate,
  onVerPerfil,
  onVerHistorico,
  onContinuar,
  onIniciarSessao,
  selectedPatientId: propSelectedId,
  initialVisualMode = "grid",
  permitirCadastro = true,
  className = "",
}: ListaPacientesInternoProps) {
  const [visualMode, setVisualMode] = useState<"table" | "grid">(initialVisualMode);
  const [detailModalPatient, setDetailModalPatient] = useState<Patient | null>(
    null,
  );
  const user = useAuthStore((s) => s.user);
  const abrirModalPreSessao = useSessionStore((s) => s.abrirModalPreSessao);
  const selecionarPacienteSessao = useSessionStore((s) => s.selecionarPaciente);
  const isSuperAdmin = Boolean(
    user?.is_super_admin === true ||
      (user as { role?: string } | null)?.role === "super_admin",
  );
  const podeCadastrar = permitirCadastro && (!user || isSuperAdmin);

  const handleCadastrarPaciente = () => {
    if (onOpenCreate) {
      onOpenCreate();
    } else if (navigate) {
      navigate("/pacientes/cadastrar");
    }
  };

  const handleAbrirPerfil = (patient: Patient) => {
    if (onVerPerfil) {
      onVerPerfil(patient);
    } else if (navigate) {
      navigate(`/pacientes/${patient.id}`);
    } else {
      setDetailModalPatient(patient);
    }
  };

  const {
    selectedPatientId: storeSelectedId,
    setSelectedPatientId,
    searchTerm,
    setSearchTerm,
    categoryFilter,
    setCategoryFilter,
    statusFilter,
    setStatusFilter,
    sortOrder,
    setSortOrder,
    getFilteredPatients,
    getCategories,
    loading,
    error,
    fetchPatients,
  } = usePacienteStore();

  const activeSelectedId =
    propSelectedId !== undefined ? propSelectedId : storeSelectedId;
  const filteredPatients = getFilteredPatients();
  const categories = getCategories();
  const atualizandoLista = loading && filteredPatients.length > 0;

  const handleSelect = (patient: Patient) => {
    setSelectedPatientId(patient.id);
    if (onSelectPatient) {
      onSelectPatient(patient);
    }
  };

  const handleContinuar = (patient: Patient) => {
    setSelectedPatientId(patient.id);
    if (onContinuar) {
      onContinuar(patient);
      return;
    }
    if (onVerPerfil) {
      onVerPerfil(patient);
      return;
    }
    if (navigate) {
      navigate(`/pacientes/${patient.id}`);
      return;
    }
    if (onSelectPatient) {
      onSelectPatient(patient);
    }
  };

  const handleVerHistorico = (patient: Patient) => {
    if (onVerHistorico) {
      onVerHistorico(patient);
      return;
    }
    if (navigate) {
      navigate(`/pacientes/${patient.id}/historico`);
      return;
    }
    setDetailModalPatient(patient);
  };

  const handleIniciarSessao = (patient: Patient) => {
    setSelectedPatientId(patient.id);
    if (onIniciarSessao) {
      onIniciarSessao(patient);
      return;
    }
    abrirModalPreSessao();
    selecionarPacienteSessao({ id: patient.id, nome: patient.name });
  };

  return (
    <div className={`flex flex-col gap-6 w-full ${className}`}>
      {/* BARRA SUPERIOR DE BUSCA E FILTROS */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        {/* BUSCA À ESQUERDA */}
        <div className="relative w-full md:w-80">
          <Search
            className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            aria-label="Buscar paciente"
            placeholder="Buscar paciente…"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-9 min-h-11 focus-visible:border-primary focus-visible:ring-primary/30"
          />
        </div>

        {/* FILTROS E ORDENAÇÃO À DIREITA */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* SELECT CATEGORIA / NÍVEL */}
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger
              aria-label="Filtrar por categoria"
              className="w-full sm:w-48 min-h-11 focus:border-primary"
            >
              <SelectValue placeholder="Selecione uma categoria" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as categorias</SelectItem>
              {categories.map((cat) => (
                <SelectItem key={cat} value={cat}>
                  {cat}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* SELECT STATUS */}
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger
              aria-label="Filtrar por status"
              className="w-full sm:w-38 min-h-11 focus:border-primary"
            >
              <SelectValue placeholder="Todos os status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os status</SelectItem>
              <SelectItem value="IN_PROGRESS">Em andamento</SelectItem>
              <SelectItem value="FINISHED">Finalizado</SelectItem>
            </SelectContent>
          </Select>

          {/* SELECT ORDENAÇÃO */}
          <Select value={sortOrder} onValueChange={setSortOrder}>
            <SelectTrigger
              aria-label="Ordenar pacientes"
              className="w-full sm:w-36 min-h-11 focus:border-primary"
            >
              <SelectValue placeholder="Mais recentes" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="recent">Mais recentes</SelectItem>
              <SelectItem value="name-asc">Nome (A-Z)</SelectItem>
              <SelectItem value="age-asc">Menor Idade</SelectItem>
              <SelectItem value="age-desc">Maior Idade</SelectItem>
            </SelectContent>
          </Select>

          {/* ALTERNADOR DE MODO VISUAL: TABELA vs GRID */}
          <div className="flex items-center rounded-lg border border-border bg-muted/40 p-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              data-testid="toggle-view-grid"
              aria-label="Exibir em grade de cartões"
              aria-pressed={visualMode === "grid"}
              title="Exibir em Grid de Cards"
              onClick={() => setVisualMode("grid")}
              className={`min-h-11 min-w-11 rounded-md transition-colors cursor-pointer ${
                visualMode === "grid"
                  ? "bg-card text-primary dark:text-blue-400 shadow-2xs font-semibold hover:bg-card"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <LayoutGrid className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              data-testid="toggle-view-table"
              aria-label="Exibir em tabela"
              aria-pressed={visualMode === "table"}
              title="Exibir em Tabela"
              onClick={() => setVisualMode("table")}
              className={`min-h-11 min-w-11 rounded-md transition-colors cursor-pointer ${
                visualMode === "table"
                  ? "bg-card text-primary dark:text-blue-400 shadow-2xs font-semibold hover:bg-card"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <TableProperties className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>

          {/* BOTÃO CADASTRAR PACIENTE */}
          {podeCadastrar && (
            <Button
              type="button"
              onClick={handleCadastrarPaciente}
              className="min-h-11 w-full sm:w-auto px-4 bg-primary text-primary-foreground hover:bg-primary-hover font-semibold rounded-lg flex items-center gap-2 cursor-pointer shadow-xs transition-colors"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Cadastrar Paciente</span>
            </Button>
          )}
        </div>
      </div>

      {/* EXIBIÇÃO: LOADING / ERRO / GRID DE CARDS vs TABELA */}
      {loading && filteredPatients.length === 0 ? (
        <div
          data-testid="lista-pacientes-skeleton"
          role="status"
          aria-busy="true"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6"
        >
          <span className="sr-only">Carregando pacientes…</span>
          {[1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-border bg-card p-5 space-y-4 shadow-xs"
            >
              <div className="flex items-center gap-3">
                <Skeleton className="h-12 w-12 rounded-full" />
                <div className="space-y-2 flex-1">
                  <Skeleton className="h-4 w-3/4 rounded" />
                  <Skeleton className="h-3 w-1/2 rounded" />
                </div>
              </div>
              <Skeleton className="h-8 w-full rounded-lg" />
            </div>
          ))}
        </div>
      ) : error && !loading ? (
        <div
          data-testid="lista-pacientes-error"
          role="alert"
          className="flex flex-col items-center justify-center p-10 text-center rounded-2xl border border-destructive/30 bg-destructive/5 gap-3 my-2"
        >
          <div className="h-12 w-12 rounded-full bg-destructive/10 text-destructive flex items-center justify-center">
            <AlertCircle className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="text-sm font-semibold text-foreground">{error}</p>
          <Button
            type="button"
            variant="outline"
            onClick={() => void fetchPatients()}
            className="min-h-11 px-5 rounded-xl text-xs font-semibold cursor-pointer"
          >
            Tentar novamente
          </Button>
        </div>
      ) : visualMode === "grid" ? (
        filteredPatients.length === 0 && !podeCadastrar ? (
          <div
            data-testid="grid-pacientes-vazio"
            className="flex flex-col items-center justify-center p-12 text-center rounded-2xl border border-dashed border-border bg-card/50 my-2"
          >
            <div className="h-12 w-12 rounded-full bg-muted/60 flex items-center justify-center text-muted-foreground mb-3">
              <Users className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="text-base font-semibold text-foreground">
              Nenhum paciente vinculado
            </p>
            <p className="text-xs text-muted-foreground mt-1 max-w-sm">
              Você não possui nenhum paciente vinculado aos seus cuidados clínicos no momento.
            </p>
          </div>
        ) : (
          <div
            data-testid="grid-pacientes"
            aria-busy={atualizandoLista || undefined}
            className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 transition-opacity ${
              atualizandoLista ? "opacity-60" : ""
            }`}
          >
            {/* PRIMEIRO CARD: ADICIONAR PACIENTE */}
            {podeCadastrar && (
              <CardAdicionarPaciente onClick={handleCadastrarPaciente} />
            )}

            {/* CARDS DOS PACIENTES FILTRADOS */}
            {filteredPatients.map((patient) => (
              <CardPacienteGrid
                key={patient.id}
                patient={patient}
                isSelected={activeSelectedId === patient.id}
                onSelect={() => handleSelect(patient)}
                onVerPerfil={() => handleAbrirPerfil(patient)}
              />
            ))}
          </div>
        )
      ) : (
        /* TABELA DE PACIENTES */
        <div
          aria-busy={atualizandoLista || undefined}
          className={`w-full overflow-x-auto rounded-xl border bg-card shadow-xs transition-opacity ${
            atualizandoLista ? "opacity-60" : ""
          }`}
        >
          <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-80">Paciente</TableHead>
              <TableHead>Categoria</TableHead>
              <TableHead className="w-35">Progresso</TableHead>
              <TableHead>Desempenho</TableHead>
              <TableHead>Data de Criação</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-44 text-center">Ação</TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {filteredPatients.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="text-center py-12 text-muted-foreground text-sm"
                >
                  {!podeCadastrar
                    ? "Nenhum paciente vinculado"
                    : "Nenhum paciente encontrado com os filtros selecionados."}
                </TableCell>
              </TableRow>
            ) : (
              filteredPatients.map((patient) => {
                const statusInfo =
                  STATUS_CONFIG[patient.status] || STATUS_CONFIG.IN_PROGRESS;
                const isSelected = activeSelectedId === patient.id;

                return (
                  <TableRow
                    key={patient.id}
                    onClick={() => handleSelect(patient)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-primary/10 hover:bg-primary/15"
                        : "hover:bg-muted/50"
                    }`}
                  >
                    {/* COLUNA: PACIENTE */}
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <AvatarClinico
                          nome={patient.name}
                          src={patient.photoUrl || null}
                          size="md"
                        />

                        <div className="flex flex-col min-w-0">
                          <span
                            className={`font-semibold text-sm leading-snug truncate ${
                              isSelected
                                ? "text-primary dark:text-blue-400 font-bold"
                                : "text-foreground"
                            }`}
                          >
                            {patient.name}
                          </span>
                          <span className="text-xs text-muted-foreground truncate max-w-55">
                            {patient.age > 0 ? `${patient.age} anos • ` : ""}
                            {patient.clinicalStatus}
                          </span>
                        </div>
                      </div>
                    </TableCell>

                    {/* COLUNA: CATEGORIA */}
                    <TableCell>
                      <Badge
                        variant="outline"
                        className="font-normal bg-primary/5 border-primary/20 text-primary dark:text-blue-300"
                      >
                        {patient.category}
                      </Badge>
                    </TableCell>

                    {/* COLUNA: PROGRESSO */}
                    <TableCell>
                      <div className="flex items-center w-full">
                        <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full bg-primary transition-[width] duration-300 rounded-full"
                            style={{ width: `${patient.progress}%` }}
                          />
                        </div>
                      </div>
                    </TableCell>

                    {/* COLUNA: DESEMPENHO (com SparklineTendencia) */}
                    <TableCell className="text-xs font-semibold text-foreground tabular-nums">
                      <div className="flex items-center gap-2">
                        <span className="min-w-8">
                          {patient.performanceScore !== undefined
                            ? `${patient.performanceScore}%`
                            : "—"}
                        </span>
                        <SparklineTendencia
                          data={patient.performanceHistory || (patient.performanceScore !== undefined ? [Math.max(0, patient.performanceScore - 15), Math.max(0, patient.performanceScore - 6), patient.performanceScore] : null)}
                          width={54}
                          height={18}
                        />
                      </div>
                    </TableCell>

                    {/* COLUNA: DATA DE CRIAÇÃO / ÚLTIMA ATIVIDADE */}
                    <TableCell className="text-xs text-muted-foreground font-mono tabular-nums">
                      {patient.lastSessionDate}
                    </TableCell>

                    {/* COLUNA: STATUS */}
                    <TableCell>
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${statusInfo.badgeClass}`}
                      >
                        {statusInfo.label}
                      </span>
                    </TableCell>

                    {/* COLUNA: AÇÃO */}
                    <TableCell className="text-center">
                      <div className="flex items-center justify-center gap-2">
                        {patient.status === "IN_PROGRESS" ? (
                          <Button
                            type="button"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleContinuar(patient);
                            }}
                            className="min-h-11 px-4 text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary-hover hover:cursor-pointer shadow-xs"
                          >
                            Continuar
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleVerHistorico(patient);
                            }}
                            className="min-h-11 px-4 text-xs hover:bg-primary/10 hover:text-primary hover:border-primary/40 hover:cursor-pointer transition-colors"
                          >
                            Histórico
                          </Button>
                        )}

                        {/* MENU DROPDOWN DE 3 PONTINHOS */}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`Mais ações para ${patient.name}`}
                              className="min-h-11 min-w-11 text-muted-foreground hover:text-primary hover:bg-primary/10 hover:cursor-pointer"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <MoreVertical className="h-4 w-4" aria-hidden="true" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem
                              onClick={(e) => {
                                e.stopPropagation();
                                setDetailModalPatient(patient);
                              }}
                              className="hover:cursor-pointer"
                            >
                              <Eye className="mr-2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                              Ver detalhes clínicos
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSelect(patient);
                              }}
                              className="hover:cursor-pointer"
                            >
                              <Check className="mr-2 h-4 w-4 text-primary" aria-hidden="true" />
                              Definir como paciente ativo
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={(e) => {
                                e.stopPropagation();
                                handleIniciarSessao(patient);
                              }}
                              className="hover:cursor-pointer"
                            >
                              <RotateCcw className="mr-2 h-4 w-4 text-primary" aria-hidden="true" />
                              Iniciar nova sessão
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
      )}

      {/* MODAL DE DETALHES CLÍNICOS DO PACIENTE */}
      <DialogDetalhesPaciente
        patient={detailModalPatient}
        open={!!detailModalPatient}
        onOpenChange={(open) => !open && setDetailModalPatient(null)}
        onSelectPatient={(patient) => {
          handleSelect(patient);
          setDetailModalPatient(null);
        }}
      />
    </div>
  );
}

function ListaPacientesComRouter(props: ListaPacientesProps) {
  const navigate = useNavigate();
  return <ListaPacientesInterno {...props} navigate={navigate} />;
}

/**
 * Interactive patient directory component supporting grid/table toggle, search,
 * detail modal inspection, and SuperAdmin patient registration entry points.
 *
 * @param props - Selection callbacks, initial view mode, registration flag, and optional CSS classes.
 * @returns Rendered patient list container.
 */
export function ListaPacientes(props: ListaPacientesProps) {
  const inRouter = useInRouterContext();
  return inRouter ? (
    <ListaPacientesComRouter {...props} />
  ) : (
    <ListaPacientesInterno {...props} navigate={null} />
  );
}

export const PatientsList = ListaPacientes;
export default ListaPacientes;
