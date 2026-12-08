import { useState } from "react";
import { Choice } from "@/client/components/Choice";
import { Button } from "@/client/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/client/components/ui/dialog";
import { Input } from "@/client/components/ui/input";
import { Label } from "@/client/components/ui/label";
import { Textarea } from "@/client/components/ui/textarea";
import { errorMessage } from "@/client/lib/files";

export interface ProjectFields {
  name: string;
  description: string;
  visibility: "private" | "team";
}

/** Creates a project, or edits one. */
export function ProjectDialog({
  open,
  onOpenChange,
  title,
  initial,
  submitLabel,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  initial: ProjectFields;
  submitLabel: string;
  onSubmit: (fields: ProjectFields) => Promise<void>;
}) {
  const [fields, setFields] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setFields(initial);
      setError(null);
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form
          className="grid gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!fields.name.trim()) return setError("Enter a name.");
            setBusy(true);
            setError(null);
            try {
              await onSubmit(fields);
              onOpenChange(false);
            } catch (err) {
              setError(errorMessage(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="project-name">Name</Label>
            <Input
              id="project-name"
              data-testid="project-name"
              maxLength={120}
              value={fields.name}
              onChange={(e) => setFields({ ...fields, name: e.target.value })}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="project-description">Description</Label>
            <Textarea
              id="project-description"
              data-testid="project-description"
              rows={3}
              maxLength={1000}
              value={fields.description}
              onChange={(e) =>
                setFields({ ...fields, description: e.target.value })
              }
            />
          </div>
          <div className="grid gap-2">
            <Label>Who can see it</Label>
            <Choice
              label="Who can see it"
              testPrefix="visibility"
              value={fields.visibility}
              onChange={(visibility) => setFields({ ...fields, visibility })}
              items={[
                { value: "private", label: "Only me" },
                { value: "team", label: "Everyone in the team" },
              ]}
            />
            {fields.visibility === "team" ? (
              <p className="text-xs text-muted-foreground">
                Members can view it and add their own images.
              </p>
            ) : null}
          </div>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" data-testid="project-save" pending={busy}>
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
