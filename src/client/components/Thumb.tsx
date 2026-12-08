import { cn } from "cn";
import { fileUrl } from "@/client/lib/files";

/** An image from the library, fitted into a box. `checker` shows transparency. */
export function Thumb({
  id,
  alt,
  className,
  checker = false,
  testId,
}: {
  id: string;
  alt: string;
  className?: string;
  checker?: boolean;
  testId?: string;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-lg border border-border",
        checker
          ? "bg-[repeating-conic-gradient(var(--muted)_0_25%,var(--background)_0_50%)] bg-size-[16px_16px]"
          : "bg-muted",
        className,
      )}
    >
      <img
        src={fileUrl(id)}
        alt={alt}
        loading="lazy"
        data-testid={testId}
        className="size-full object-contain"
      />
    </div>
  );
}
