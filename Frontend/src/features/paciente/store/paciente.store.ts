import { create } from "zustand";
import { USE_MOCK_DATA } from "@/core/api/http-client";
import { mapearErroApi } from "@/shared/utils/feedback";
import type { Patient, PatientStatus } from "../types/paciente.types";
import { pacienteToPatient } from "../types/paciente.types";
import { pacienteService } from "../services/paciente.service";
import { PATIENTS_DICTIONARY } from "../types/bdmock";

// Reexportação dos tipos canônicos e dicionário de mocks para compatibilidade
export type { Patient, PatientStatus };
export { PATIENTS_DICTIONARY };

const isMockOrTest = USE_MOCK_DATA || import.meta.env.MODE === "test";

// ==========================================
// STORE DO ZUSTAND PARA PACIENTES
// ==========================================
interface PatientsState {
  patients: Record<string, Patient>;
  selectedPatientId: string | null;
  searchTerm: string;
  categoryFilter: string;
  statusFilter: string;
  sortOrder: string;
  loading: boolean;
  error: string | null;

  // Actions
  addPatient: (patient: Patient) => void;
  upsertPatient: (patient: Patient) => void;
  fetchPatients: (options?: { signal?: AbortSignal }) => Promise<void>;
  setSelectedPatientId: (id: string | null) => void;
  setSearchTerm: (term: string) => void;
  setCategoryFilter: (category: string) => void;
  setStatusFilter: (status: string) => void;
  setSortOrder: (order: string) => void;
  resetFilters: () => void;
  reset: () => void;

  // Helpers
  getSelectedPatient: () => Patient | null;
  getFilteredPatients: () => Patient[];
  getCategories: () => string[];
}

/**
 * Zustand store managing the linked patients dictionary, active selection, and client-side search/filter state.
 */
export const usePatientsStore = create<PatientsState>((set, get) => ({
  patients: isMockOrTest ? PATIENTS_DICTIONARY : {},
  selectedPatientId: isMockOrTest ? "pac-001" : null,
  searchTerm: "",
  categoryFilter: "all",
  statusFilter: "all",
  sortOrder: "recent",
  loading: false,
  error: null,

  fetchPatients: async (options?: { signal?: AbortSignal }) => {
    set({ loading: true, error: null });
    try {
      const lista = await pacienteService.listar(undefined, options);
      if (Array.isArray(lista)) {
        const novosPacientes: Record<string, Patient> = {};
        for (const p of lista) {
          novosPacientes[p.id] = pacienteToPatient(p);
        }

        if (!isMockOrTest) {
          set((state) => ({
            patients: novosPacientes,
            selectedPatientId:
              state.selectedPatientId && novosPacientes[state.selectedPatientId]
                ? state.selectedPatientId
                : lista[0]?.id || null,
            loading: false,
            error: null,
          }));
        } else if (lista.length > 0) {
          set((state) => ({
            patients: {
              ...state.patients,
              ...novosPacientes,
            },
            selectedPatientId: state.selectedPatientId || lista[0]?.id || null,
            loading: false,
            error: null,
          }));
        } else {
          set({ loading: false, error: null });
        }
      } else {
        set({ loading: false, error: null });
      }
    } catch (err: unknown) {
      if (
        err &&
        typeof err === "object" &&
        "isCancelledError" in err &&
        (err as { isCancelledError?: boolean }).isCancelledError
      ) {
        set({ loading: false });
        return;
      }
      const { mensagem } = mapearErroApi(
        err,
        "Não foi possível carregar a lista de pacientes.",
      );
      set({ error: mensagem, loading: false });
    }
  },

  addPatient: (patient: Patient) => {
    set((state) => ({
      patients: {
        [patient.id]: patient,
        ...state.patients,
      },
      selectedPatientId: patient.id,
    }));
  },
  upsertPatient: (patient: Patient) => {
    set((state) => ({
      patients: {
        ...state.patients,
        [patient.id]: patient,
      },
    }));
  },
  setSelectedPatientId: (id: string | null) => set({ selectedPatientId: id }),
  setSearchTerm: (searchTerm: string) => set({ searchTerm }),
  setCategoryFilter: (categoryFilter: string) => set({ categoryFilter }),
  setStatusFilter: (statusFilter: string) => set({ statusFilter }),
  setSortOrder: (sortOrder: string) => set({ sortOrder }),
  resetFilters: () =>
    set({
      searchTerm: "",
      categoryFilter: "all",
      statusFilter: "all",
      sortOrder: "recent",
    }),
  reset: () =>
    set({
      patients: {},
      selectedPatientId: null,
      searchTerm: "",
      categoryFilter: "all",
      statusFilter: "all",
      sortOrder: "recent",
      loading: false,
      error: null,
    }),

  getSelectedPatient: () => {
    const { patients, selectedPatientId } = get();
    return selectedPatientId ? patients[selectedPatientId] || null : null;
  },

  getCategories: () => {
    const { patients } = get();
    const setCategory = new Set<string>();
    Object.values(patients).forEach((p) => setCategory.add(p.category));
    return Array.from(setCategory);
  },

  getFilteredPatients: () => {
    const { patients, searchTerm, categoryFilter, statusFilter, sortOrder } =
      get();
    const all = Object.values(patients);

    const filtered = all.filter((patient) => {
      const matchesSearch =
        patient.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        patient.clinicalStatus
          .toLowerCase()
          .includes(searchTerm.toLowerCase()) ||
        patient.category.toLowerCase().includes(searchTerm.toLowerCase()) ||
        patient.responsibleName
          .toLowerCase()
          .includes(searchTerm.toLowerCase());

      const matchesCategory =
        categoryFilter === "all" || patient.category === categoryFilter;

      const matchesStatus =
        statusFilter === "all" || patient.status === statusFilter;

      return matchesSearch && matchesCategory && matchesStatus;
    });

    if (sortOrder === "name-asc") {
      filtered.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortOrder === "age-asc") {
      filtered.sort((a, b) => a.age - b.age);
    } else if (sortOrder === "age-desc") {
      filtered.sort((a, b) => b.age - a.age);
    }

    return filtered;
  },
}));

export const usePacienteStore = usePatientsStore;
export default usePacienteStore;
