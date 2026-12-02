import { describe, expect, it } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { ThemeProvider } from "@/shared/providers/theme-provider";
import { Toaster } from "@/shared/components/ui/sonner";

describe("Toaster global", () => {
  it("exibe na tela o toast disparado por toast.success e toast.error", async () => {
    render(
      <ThemeProvider defaultTheme="light" storageKey="teste-toaster">
        <Toaster />
      </ThemeProvider>,
    );

    act(() => {
      toast.success("Paciente salvo com sucesso");
      toast.error("Não foi possível salvar");
    });

    expect(await screen.findByText("Paciente salvo com sucesso")).toBeTruthy();
    expect(await screen.findByText("Não foi possível salvar")).toBeTruthy();
  });
});
