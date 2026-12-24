import { Navigate, Route, Routes } from "react-router";
import { PortalShell } from "./components/PortalShell";
import { ErPortalPage } from "./pages/ErPortalPage";
import { HospitalsPage } from "./pages/HospitalsPage";
import { LandingPage } from "./pages/LandingPage";
import { LiveRoutePage } from "./pages/LiveRoutePage";
import { TrackEtaPage } from "./pages/TrackEtaPage";

export function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route element={<PortalShell />}>
        <Route path="/route" element={<LiveRoutePage />} />
        <Route path="/hospitals" element={<HospitalsPage />} />
        <Route path="/er" element={<ErPortalPage />} />
      </Route>
      <Route path="/track/:token" element={<TrackEtaPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
