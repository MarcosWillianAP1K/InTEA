"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { Search, Plus, ArrowLeft, Eye, Pencil, AlertCircle } from "lucide-react";
import { AvatarClinico } from "@/shared/components/AvatarClinico";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { ESTADO_CLINICO_NAO_INFORMADO } from "../constants/condicoesClinicas";
import { pacienteService } from "../services/paciente.service";
import type { Paciente } from "../types/paciente.types";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { mapearErroApi } from "@/shared/utils/feedback";

// ============================================================================
// PAGE: ALL PATIENTS (InTEA)
// Permission: Unrestricted access for administrators (GET /api/paciente?all=true)
// ============================================================================
/**
 * SuperAdmin patient directory page listing all active and inactive patients across clinics.
 *
 * @returns Rendered full patient directory page.
 */
export function TodosPacientesPage() {
  const navigate = useNavigate();
  const [pacientes, setPacientes] = useState<Paciente[]>([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [filtroStatus, setFiltroStatus] = useState<string>("todos");

  const carregarPacientes = useCallback(async (signal?: AbortSignal) => {
    try {
      setLoading(true);
      setErro(null);
      const dados = await pacienteService.listar(
        {
          all: true,
          incluirInativos: true,
        },
        signal ? { signal } : undefined,
      );
      if (signal?.aborted) return;
      setPacientes(dados || []);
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
      const { mensagem } = mapearErroApi(
        err,
        "Não foi possível carregar a lista completa de pacientes.",
      );
      setErro(mensagem);
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void carregarPacientes(controller.signal);
    return () => {
      controller.abort();
    };
  }, [carregarPacientes]);

  function calcularIdade(dataNasc?: string | null): string {
    if (!dataNasc) return "N/I";
    try {
      const nasc = new Date(dataNasc);
      const hoje = new Date();
      let anos = hoje.getFullYear() - nasc.getFullYear();
      const m = hoje.getMonth() - nasc.getMonth();
      if (m < 0 || (m === 0 && hoje.getDate() < nasc.getDate())) {
        anos--;
      }
      return `${Math.max(0, anos)} anos`;
    } catch {
      return "N/I";
    }
  }

  const pacientesFiltrados = useMemo(() => {
    return pacientes.filter((p) => {
      const matchBusca =
        !busca ||
        p.nome.toLowerCase().includes(busca.toLowerCase()) ||
        (p.cpf && p.cpf.includes(busca));

      const matchStatus =
        filtroStatus === "todos" ||
        (filtroStatus === "ativo" && p.status_ativo !== false) ||
        (filtroStatus === "inativo" && p.status_ativo === false);

      return matchBusca && matchStatus;
    });
  }, [pacientes, busca, filtroStatus]);

  const atualizandoLista = loading && pacientes.length > 0;

  return (
    <div className="flex flex-1 flex-col gap-6 w-full max-w-7xl mx-auto py-2">
      {/* Botão Voltar */}
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => navigate("/pacientes")}
          className="min-h-11 gap-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Voltar para Meus Pacientes</span>
        </Button>
      </div>

      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-card border border-border p-4 sm:p-6 rounded-2xl shadow-xs">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Lista de pacientes cadastrados
            </h1>
            <Badge className="bg-primary/10 text-primary border-primary/20 text-xs">
              Todos os Pacientes
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Visualização administrativa consolidada de todos os pacientes da clínica.
          </p>
        </div>

        <Button
          type="button"
          onClick={() => navigate("/pacientes/cadastrar")}
          className="min-h-11 w-full sm:w-auto gap-2 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-bold shadow-md shadow-primary/20 cursor-pointer"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Cadastrar um novo paciente</span>
        </Button>
      </div>

      {/* Barra de Filtros e Busca */}
      <div className="flex flex-col sm:flex-row gap-4 items-center justify-between bg-card border border-border p-4 rounded-xl shadow-xs">
        <div className="relative w-full sm:w-96">
          <Search
            className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            aria-label="Buscar paciente por nome ou CPF"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar paciente por nome ou CPF…"
            className="pl-9 min-h-11 text-xs rounded-lg bg-background border-border"
          />
        </div>

        <div className="flex items-center gap-3 w-full sm:w-auto">
          <Select value={filtroStatus} onValueChange={setFiltroStatus}>
            <SelectTrigger
              aria-label="Filtrar por status clínico"
              className="w-full sm:w-44 min-h-11 text-xs rounded-lg bg-background border-border"
            >
              <SelectValue placeholder="Status clínico" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os status</SelectItem>
              <SelectItem value="ativo">Ativos</SelectItem>
              <SelectItem value="inativo">Inativos</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Tabela de Pacientes */}
      <div
        aria-busy={atualizandoLista || undefined}
        className={`rounded-xl border border-border bg-card shadow-xs overflow-x-auto transition-opacity ${
          atualizandoLista ? "opacity-60" : ""
        }`}
      >
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40 border-b border-border">
              <TableHead className="w-80 text-xs font-bold text-foreground">Paciente</TableHead>
              <TableHead className="text-xs font-bold text-foreground">Idade</TableHead>
              <TableHead className="text-xs font-bold text-foreground">ID / Prontuário</TableHead>
              <TableHead className="text-xs font-bold text-foreground">Estado clínico</TableHead>
              <TableHead className="text-right text-xs font-bold text-foreground pr-6">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && pacientes.length === 0 ? (
              Array.from({ length: 4 }).map((_, idx) => (
                <TableRow key={`skeleton-pac-${idx}`}>
                  <TableCell className="py-3.5">
                    <div className="flex items-center gap-3">
                      <Skeleton className="h-8 w-8 rounded-full" />
                      <div className="space-y-1.5">
                        <Skeleton className="h-3.5 w-36 rounded" />
                        <Skeleton className="h-3 w-24 rounded" />
                      </div>
                    </div>
                  </TableCell>
                  <TableCell><Skeleton className="h-4 w-16 rounded" /></TableCell>
                  <TableCell><Skeleton className="h-4 w-20 rounded" /></TableCell>
                  <TableCell><Skeleton className="h-5 w-28 rounded" /></TableCell>
                  <TableCell className="text-right pr-6"><Skeleton className="h-8 w-20 rounded ml-auto" /></TableCell>
                </TableRow>
              ))
            ) : erro && pacientes.length === 0 ? (
              <TableRow data-testid="todos-pacientes-error">
                <TableCell colSpan={5} className="py-10 text-center">
                  <div role="alert" className="flex flex-col items-center justify-center gap-3">
                    <div className="h-10 w-10 rounded-full bg-destructive/10 text-destructive flex items-center justify-center">
                      <AlertCircle className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <p className="text-sm font-semibold text-foreground">{erro}</p>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => void carregarPacientes()}
                      className="min-h-11 px-4 text-xs font-semibold rounded-xl cursor-pointer"
                    >
                      Tentar novamente
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ) : pacientesFiltrados.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-12 text-center text-xs text-muted-foreground">
                  Nenhum paciente localizado com os filtros selecionados.
                </TableCell>
              </TableRow>
            ) : (
              pacientesFiltrados.map((p) => {
                const ativo = p.status_ativo !== false;
                const idade = calcularIdade(p.data_nascimento);

                return (
                  <TableRow
                    key={p.id}
                    className="hover:bg-muted/30 transition-colors border-b border-border/60"
                  >
                    {/* COLUNA 1: PACIENTE */}
                    <TableCell className="py-3.5">
                      <div className="flex items-center gap-3">
                        <AvatarClinico
                          nome={p.nome}
                          src={p.foto_url || p.photoUrl}
                          size="sm"
                        />
                        <div className="flex flex-col min-w-0">
                          <span className="font-semibold text-xs text-foreground truncate max-w-64">
                            {p.nome}
                          </span>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {p.cpf ? `CPF: ${p.cpf}` : "CPF não informado"}
                          </span>
                        </div>
                      </div>
                    </TableCell>

                    {/* COLUNA 2: IDADE */}
                    <TableCell className="text-xs text-foreground font-medium py-3.5 tabular-nums">
                      {idade}
                    </TableCell>

                    {/* COLUNA 3: ID */}
                    <TableCell className="text-xs font-mono text-muted-foreground py-3.5 tabular-nums">
                      {p.id.slice(0, 8)}…
                    </TableCell>

                    {/* COLUNA 4: ESTADO CLÍNICO */}
                    <TableCell className="py-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium text-foreground">
                          {p.dados_clinicos?.diagnostico_base?.trim() ||
                            p.estado_clinico?.trim() ||
                            ESTADO_CLINICO_NAO_INFORMADO}
                        </span>
                        {!ativo && (
                          <Badge
                            variant="outline"
                            className="bg-muted text-muted-foreground border-border text-xs font-medium"
                          >
                            Inativo
                          </Badge>
                        )}
                      </div>
                    </TableCell>

                    {/* COLUNA 5: AÇÕES */}
                    <TableCell className="text-right py-3.5 pr-6">
                      <div className="inline-flex items-center justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => navigate(`/pacientes/${p.id}/editar`)}
                          className="min-h-11 px-3 text-xs font-semibold gap-1.5 cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Editar</span>
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => navigate(`/pacientes/${p.id}`)}
                          className="min-h-11 px-3 text-xs font-semibold gap-1.5 border-primary/30 text-primary hover:bg-primary/10 hover:border-primary cursor-pointer"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Ver Perfil</span>
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

export default TodosPacientesPage;
