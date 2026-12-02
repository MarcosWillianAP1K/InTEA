import { Toaster as Sonner, type ToasterProps } from "sonner";
import { useTheme } from "@/shared/providers/theme-provider";

/**
 * Container global de toasts. Acompanha o tema escolhido pelo usuário e usa as
 * cores do design system (popover, borda e texto).
 */
function Toaster(props: ToasterProps) {
  const { theme } = useTheme();

  return (
    <Sonner
      theme={theme}
      position="top-right"
      closeButton
      richColors
      duration={5000}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
        } as React.CSSProperties
      }
      {...props}
    />
  );
}

export { Toaster };
