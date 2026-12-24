import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";

function App() {
  return (
    <main>
      <p className="eyebrow">CorridorZero</p>
      <h1>Urban route safety</h1>
      <p className="status">
        <span aria-hidden="true" /> Systems ready
      </p>
    </main>
  );
}

const root = document.getElementById("root");
if (!root) {
  throw new Error("Root element not found");
}
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
