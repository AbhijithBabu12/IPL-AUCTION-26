export default function AdminLoading() {
  return (
    <main className="shell" style={{ paddingTop: "2rem" }}>
      <div className="panel" style={{ marginBottom: "1.5rem", minHeight: "80px", background: "#101010" }} />
      <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
        {[1,2,3,4,5,6,7].map((i) => (
          <div key={i} style={{ height: "56px", borderRadius: "4px", background: "#101010", border: "1px solid #262626" }} />
        ))}
      </div>
    </main>
  );
}
