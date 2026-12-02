import { UserPlus } from "lucide-react";

// ============================================================================
// COMPONENTE CARD ADICIONAR PACIENTE (InTEA)
// Figma: 'Card add paciente' (Node ID: '67:1617')
// Conformidade: Acessibilidade WCAG 2.1
// TypeScript Estrito: Sem uso de `any`
// ============================================================================

export interface CardAdicionarPacienteProps {
  onClick: () => void;
  className?: string;
}

/**
 * Interactive placeholder card prompting therapists to register a new patient.
 * Supports keyboard activation via Enter and Space for WCAG 2.1 accessibility.
 *
 * @param props - Click callback and optional CSS classes.
 * @returns Rendered add-patient card component.
 */
export function CardAdicionarPaciente({
  onClick,
  className = "",
}: CardAdicionarPacienteProps) {
  return (
    <button
      type="button"
      data-testid="card-adicionar-paciente"
      onClick={onClick}
      className={`group flex w-full flex-col justify-center items-center gap-3 px-6 py-12 rounded-2xl bg-surface-highlight/70 dark:bg-surface-highlight/20 border-2 border-dashed border-border-neutral hover:border-primary hover:bg-border-subtle/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors cursor-pointer min-h-75 select-none shadow-2xs hover:shadow-md ${className}`}
    >
      {/* ÍCONE DE NOVO PACIENTE */}
      <div className="flex items-center justify-center rounded-full bg-card p-4 shadow-sm group-hover:scale-110 group-hover:shadow-md transition-transform">
        <UserPlus className="h-8 w-8 text-primary stroke-[2.2]" aria-hidden="true" />
      </div>

      {/* TEXTOS */}
      <div className="flex flex-col items-center text-center mt-1">
        <span className="text-xl sm:text-2xl font-bold text-primary tracking-tight">
          Novo Paciente
        </span>
        <span className="text-sm sm:text-base font-normal text-foreground mt-0.5">
          Cadastrar no sistema
        </span>
      </div>
    </button>
  );
}

export const AddPatientCard = CardAdicionarPaciente;
export default CardAdicionarPaciente;
