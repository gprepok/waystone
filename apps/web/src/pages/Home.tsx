import { useNavigate } from "@tanstack/react-router";
import { Banner, Button, Card, Dialog, TextField, playMoment } from "@waystone/ui";
import { FolderOpen, FolderPlus, Palette, PlugZap } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLibrary } from "../library";
import { type RecentLibrary, StorageError, storage } from "../storage";

export function HomePage() {
  const { t } = useTranslation();
  const { state } = useLibrary();
  const navigate = useNavigate();

  if (state.status === "loading") return null;
  if (state.status === "offline") {
    return <Banner tone="danger" icon={<PlugZap />} title={t("server.offline")} />;
  }
  if (state.status === "open") {
    return (
      <section className="grid gap-4">
        <h1 className="text-4xl text-ink">{state.library.name}</h1>
        <p className="max-w-[65ch] text-lg text-muted">{t("home.openedBody")}</p>
        <div>
          <Button variant="primary" onClick={() => void navigate({ to: "/design" })}>
            <Palette />
            {t("home.viewDesign")}
          </Button>
        </div>
      </section>
    );
  }
  return <NoLibrary />;
}

function NoLibrary() {
  const { t } = useTranslation();
  const [mode, setMode] = useState<"create" | "open" | null>(null);
  const [recent, setRecent] = useState<RecentLibrary[]>([]);
  const { setLibrary } = useLibrary();

  useEffect(() => {
    storage.recentLibraries().then(setRecent, () => setRecent([]));
  }, []);

  const openRecent = async (path: string) => {
    try {
      setLibrary(await storage.openLibrary(path));
    } catch {
      setMode("open");
    }
  };

  return (
    <section className="grid gap-8">
      <div className="grid max-w-[65ch] gap-3">
        <h1 className="text-5xl text-ink [text-shadow:0_0_30px_rgb(165_133_255/0.45)]">
          {t("home.title")}
        </h1>
        <p className="text-lg text-muted">{t("home.noLibraryBody")}</p>
        <div className="mt-2 flex flex-wrap gap-3">
          <Button variant="primary" onClick={() => setMode("create")}>
            <FolderPlus />
            {t("home.create")}
          </Button>
          <Button onClick={() => setMode("open")}>
            <FolderOpen />
            {t("home.open")}
          </Button>
        </div>
      </div>

      {recent.length > 0 && (
        <div className="grid gap-3">
          <h2 className="text-xl text-muted">{t("home.recent")}</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {recent.map((r) => (
              <Card
                key={r.path}
                interactive
                role="button"
                tabIndex={0}
                onClick={() => void openRecent(r.path)}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && void openRecent(r.path)}
                className="grid gap-1"
              >
                <span className="font-display text-xl text-ink">{r.name}</span>
                <span className="truncate font-mono text-xs text-faint" title={r.path}>
                  {r.path}
                </span>
              </Card>
            ))}
          </div>
        </div>
      )}

      {mode && <LibraryDialog mode={mode} onClose={() => setMode(null)} />}
    </section>
  );
}

function LibraryDialog({ mode, onClose }: { mode: "create" | "open"; onClose: () => void }) {
  const { t } = useTranslation();
  const { setLibrary } = useLibrary();
  const [path, setPath] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submitRef = useRef<HTMLButtonElement>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const library =
        mode === "create"
          ? await storage.createLibrary(path.trim(), name.trim())
          : await storage.openLibrary(path.trim());
      if (mode === "create") playMoment("triumph", { origin: submitRef.current ?? undefined });
      setLibrary(library);
      onClose();
    } catch (err) {
      setError(err instanceof StorageError ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t(mode === "create" ? "libraryDialog.createTitle" : "libraryDialog.openTitle")}
      description={t(
        mode === "create" ? "libraryDialog.createDescription" : "libraryDialog.openDescription",
      )}
    >
      <form id="library-form" onSubmit={submit} className="grid gap-4">
        <TextField
          id="library-path"
          label={t("libraryDialog.path")}
          hint={t("libraryDialog.pathHint")}
          error={error ?? undefined}
          value={path}
          onChange={(e) => setPath(e.target.value)}
          required
          autoFocus
          spellCheck={false}
        />
        {mode === "create" && (
          <TextField
            id="library-name"
            label={t("libraryDialog.name")}
            placeholder={t("libraryDialog.namePlaceholder")}
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={200}
          />
        )}
        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            {t("libraryDialog.cancel")}
          </Button>
          <Button ref={submitRef} type="submit" variant="primary" disabled={busy}>
            {t(mode === "create" ? "libraryDialog.submitCreate" : "libraryDialog.submitOpen")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
