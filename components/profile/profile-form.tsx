"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { AuthSubmitButton } from "@/components/auth/auth-submit-button";

interface ProfileFormProps {
  defaultDisplayName: string;
  initialAvatarUrl: string | null;
  initials: string;
  avatarBg: string;
  action: (formData: FormData) => Promise<void>;
}

const MAX_DATA_URL_CHARS = 140_000;
const AVATAR_PX = 192;

async function compressAvatarToDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not read image file."));
      el.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      throw new Error("Invalid image dimensions.");
    }

    const side = Math.min(srcW, srcH);
    const sx = Math.floor((srcW - side) / 2);
    const sy = Math.floor((srcH - side) / 2);

    const canvas = document.createElement("canvas");
    canvas.width = AVATAR_PX;
    canvas.height = AVATAR_PX;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas image processing is unavailable.");
    }

    ctx.drawImage(img, sx, sy, side, side, 0, 0, AVATAR_PX, AVATAR_PX);

    let dataUrl = canvas.toDataURL("image/webp", 0.84);
    if (!dataUrl.startsWith("data:image/webp") || dataUrl.length > MAX_DATA_URL_CHARS) {
      dataUrl = canvas.toDataURL("image/jpeg", 0.82);
    }
    if (dataUrl.length > MAX_DATA_URL_CHARS) {
      dataUrl = canvas.toDataURL("image/jpeg", 0.68);
    }
    if (dataUrl.length > MAX_DATA_URL_CHARS) {
      throw new Error("Image is too large even after compression. Try a smaller photo.");
    }

    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function ProfileForm({
  defaultDisplayName,
  initialAvatarUrl,
  initials,
  avatarBg,
  action,
}: ProfileFormProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(initialAvatarUrl);
  const [avatarAction, setAvatarAction] = useState<"keep" | "set" | "clear">("keep");
  const [avatarValue, setAvatarValue] = useState<string>(initialAvatarUrl ?? "");
  const [processing, setProcessing] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setLocalError("Please choose an image file (PNG, JPG, WebP, or GIF).");
      event.target.value = "";
      return;
    }

    setProcessing(true);
    setLocalError(null);
    try {
      const compressed = await compressAvatarToDataUrl(file);
      setPreviewUrl(compressed);
      setAvatarValue(compressed);
      setAvatarAction("set");
    } catch (error) {
      setLocalError(
        error instanceof Error ? error.message : "Could not process selected photo.",
      );
    } finally {
      setProcessing(false);
      event.target.value = "";
    }
  };

  const handleRemovePhoto = () => {
    setLocalError(null);
    setPreviewUrl(null);
    setAvatarValue("");
    setAvatarAction("clear");
  };

  return (
    <form action={action} className="form-grid">
      <input name="avatarAction" type="hidden" value={avatarAction} />
      <input name="avatarUrl" type="hidden" value={avatarValue} />

      {localError ? (
        <div className="notice warning" role="alert">
          {localError}
        </div>
      ) : null}

      <div className="field">
        <label htmlFor="profile-avatar-upload">Profile picture</label>
        <div className="profile-avatar-picker">
          <div className="profile-avatar-preview" style={{ background: avatarBg }}>
            {previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                alt={defaultDisplayName || "Profile picture preview"}
                className="profile-avatar-img"
                src={previewUrl}
              />
            ) : (
              <span className="profile-avatar-initials" style={{ fontSize: "1.25rem" }}>
                {initials}
              </span>
            )}
          </div>

          <div className="profile-avatar-controls">
            <input
              ref={fileInputRef}
              accept="image/png,image/jpeg,image/webp,image/gif"
              aria-label="Upload profile picture"
              className="sr-only"
              id="profile-avatar-upload"
              style={{ display: "none" }}
              type="file"
              onChange={(e) => void handleFileChange(e)}
            />
            <div className="button-row" style={{ gap: "0.5rem" }}>
              <button
                className="button ghost"
                disabled={processing}
                style={{ minHeight: "38px", padding: "0.42rem 0.95rem", fontSize: "0.85rem" }}
                type="button"
                onClick={() => fileInputRef.current?.click()}
              >
                {processing ? (
                  <>
                    <span aria-hidden="true" className="btn-spinner" />
                    <span>Processing…</span>
                  </>
                ) : previewUrl ? (
                  "Change photo"
                ) : (
                  "Upload photo"
                )}
              </button>
              {previewUrl ? (
                <button
                  className="button danger"
                  disabled={processing}
                  style={{ minHeight: "38px", padding: "0.42rem 0.95rem", fontSize: "0.85rem" }}
                  type="button"
                  onClick={handleRemovePhoto}
                >
                  Remove
                </button>
              ) : null}
            </div>
            <span className="subtle" style={{ fontSize: "0.76rem" }}>
              PNG, JPG, WebP, or GIF. Resized automatically when you click Save changes.
            </span>
          </div>
        </div>
      </div>

      <div className="field">
        <label htmlFor="displayName">Display name</label>
        <input
          required
          autoComplete="nickname"
          className="input"
          defaultValue={defaultDisplayName}
          id="displayName"
          maxLength={40}
          minLength={2}
          name="displayName"
          placeholder="How others will see you"
          type="text"
        />
        <span className="subtle" style={{ fontSize: "0.78rem" }}>
          2–40 characters. Shown in rooms and during auctions.
        </span>
      </div>

      <AuthSubmitButton
        label="Save changes"
        pendingLabel="Saving changes…"
      />
    </form>
  );
}
