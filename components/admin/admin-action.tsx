import type { ReactNode } from "react";

/** A button with one sentence that says what it does. */
export function AdminAction({ button, children }: { button: ReactNode; children: ReactNode }) {
  return (
    <div className="pool-action">
      <div>{button}</div>
      <p className="subtle" style={{ margin: 0, fontSize: "0.82rem" }}>{children}</p>
    </div>
  );
}
