import Link from "next/link";

export default function RoomNotFound() {
  return (
    <main className="shell" id="main-content">
      <div className="panel" style={{ textAlign: "center", padding: "3rem 2rem" }}>
        <h1 className="page-title">Room not found</h1>
        <p className="subtle" style={{ marginTop: "0.5rem" }}>
          Check the room code, or ask the room admin to send it again.
        </p>
        <div className="button-row" style={{ justifyContent: "center", marginTop: "1.5rem" }}>
          <Link className="button" href="/lobby">
            Back to lobby
          </Link>
        </div>
      </div>
    </main>
  );
}
