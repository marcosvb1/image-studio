import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AppShell } from "@/client/components/AppShell";

const LINKS = [
  { to: "/", label: "Generate" },
  { to: "/upscale", label: "Upscale" },
  { to: "/remove-background", label: "Remove background" },
  { to: "/library", label: "Library" },
  { to: "/projects", label: "Projects" },
] as const;

/** The app's frame: AppShell with the links between its pages. */
export function StudioShell({ children }: { children: ReactNode }) {
  return (
    <AppShell
      nav={
        <nav className="-my-2 flex min-w-0 gap-3 overflow-x-auto py-2 text-sm whitespace-nowrap">
          {LINKS.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              activeOptions={{ exact: link.to === "/" }}
              className="text-muted-foreground transition-colors hover:text-foreground"
              activeProps={{ className: "font-medium text-foreground" }}
            >
              {link.label}
            </Link>
          ))}
        </nav>
      }
    >
      {children}
    </AppShell>
  );
}
