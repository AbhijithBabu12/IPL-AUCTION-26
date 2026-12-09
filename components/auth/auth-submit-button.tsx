"use client";

import type { CSSProperties } from "react";
import { useFormStatus } from "react-dom";

interface AuthSubmitButtonProps {
  label: string;
  pendingLabel: string;
  className?: string;
  style?: CSSProperties;
}

/**
 * Form submit button bound to React `useFormStatus` so Next.js Server Action
 * auth forms immediately disable and display a loading indicator on click.
 */
export function AuthSubmitButton({
  label,
  pendingLabel,
  className = "button",
  style,
}: AuthSubmitButtonProps) {
  const { pending } = useFormStatus();

  return (
    <button
      aria-busy={pending}
      className={className}
      disabled={pending}
      style={style}
      type="submit"
    >
      {pending ? (
        <>
          <span aria-hidden="true" className="btn-spinner" />
          <span>{pendingLabel}</span>
        </>
      ) : (
        label
      )}
    </button>
  );
}
