import type { Picture } from "@waystone/schema";
import { Button, TextField, cn } from "@waystone/ui";
import { ImagePlus, Trash2 } from "lucide-react";
import { type ChangeEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StorageError, storage } from "../storage";

/**
 * Pictures in the library (PLANNING.md Phase 3b, M1): a location's view, an NPC's portrait, and
 * later maps and handouts. A picture is uploaded into its world and documents refer to it by path.
 */

/** The smaller copies the server makes (storage/assets.py), for the browser to choose from. */
const WIDTHS = [256, 1024, 2048];

/** The world folder a document lives in: `worlds/<world>`. */
export const worldFolder = (documentPath: string) => documentPath.split("/").slice(0, 2).join("/");

export function PictureView({ picture, alt, className, sizes = "(min-width: 768px) 24rem, 100vw" }: { picture: Picture; alt: string; className?: string; sizes?: string }) {
  const srcSet = [...WIDTHS.filter((w) => w < picture.width).map((w) => `${storage.assetUrl(picture.asset, w)} ${w}w`), `${storage.assetUrl(picture.asset)} ${picture.width}w`].join(", ");
  return (
    <img
      src={storage.assetUrl(picture.asset, Math.min(1024, picture.width))}
      srcSet={srcSet}
      sizes={sizes}
      width={picture.width}
      height={picture.height}
      alt={picture.alt || alt}
      loading="lazy"
      decoding="async"
      className={cn("h-auto max-w-full rounded-lg border border-line bg-night object-cover", className)}
    />
  );
}

/**
 * A picture being edited with its document. Uploads happen at once, but what the document keeps is
 * only known when it is saved: then a replaced or removed picture goes to the trash, and if the
 * edit is cancelled instead, the pictures uploaded during it do.
 */
export function usePictureDraft(original: Picture | undefined) {
  const [picture, setPicture] = useState<Picture | undefined>(original);
  // While an upload is on its way the document can't be saved: it would miss the new picture.
  const [busy, setBusy] = useState(false);
  const uploaded = useRef(new Set<string>());
  const trash = (asset: string) => void storage.trashAsset(asset).catch(() => {});
  return {
    picture,
    setPicture,
    busy,
    setBusy,
    uploaded: (asset: string) => uploaded.current.add(asset),
    /** The edit ended: saved (keep `picture`) or not (keep `original`). */
    settle(saved: boolean) {
      const kept = saved ? picture?.asset : original?.asset;
      const candidates = new Set([...uploaded.current, ...(saved && original ? [original.asset] : [])]);
      for (const asset of candidates) if (asset !== kept) trash(asset);
      uploaded.current.clear();
    },
  };
}

export type PictureDraft = ReturnType<typeof usePictureDraft>;

export function PictureField({ draft, world, label, alt }: { draft: PictureDraft; world: string; label: string; alt: string }) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const { picture, busy, setBusy } = draft;

  const choose = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const info = await storage.uploadAsset(world, file);
      draft.uploaded(info.path);
      draft.setPicture({ asset: info.path, width: info.width, height: info.height, ...(picture?.alt ? { alt: picture.alt } : {}) });
    } catch (err) {
      setError(err instanceof StorageError ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <fieldset className="grid gap-3">
      <legend className="mb-1 text-sm font-medium text-ink">{label}</legend>
      {picture && <PictureView picture={picture} alt={alt} className="max-h-64 w-auto" />}
      <div className="flex flex-wrap items-center gap-2">
        <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void choose(e)} />
        <Button size="sm" disabled={busy} onClick={() => input.current?.click()}>
          <ImagePlus />
          {busy ? t("pictures.uploading") : picture ? t("pictures.replace") : t("pictures.add")}
        </Button>
        {picture && (
          <Button size="sm" variant="ghost" onClick={() => draft.setPicture(undefined)}>
            <Trash2 />
            {t("pictures.remove")}
          </Button>
        )}
        <span className="text-xs text-faint">{t("pictures.hint")}</span>
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {picture && (
        <TextField
          label={t("pictures.alt")}
          hint={t("pictures.altHint")}
          value={picture.alt ?? ""}
          maxLength={300}
          onChange={(e) => {
            const { alt: _, ...rest } = picture;
            draft.setPicture(e.target.value ? { ...rest, alt: e.target.value } : rest);
          }}
        />
      )}
    </fieldset>
  );
}
