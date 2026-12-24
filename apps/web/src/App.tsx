import { Navigate, Route, Routes } from "react-router";
import { ErPortalPage } from "./pages/ErPortalPage";
import { HospitalsPage } from "./pages/HospitalsPage";
import { LiveRoutePage } from "./pages/LiveRoutePage";
import { TrackEtaPage } from "./pages/TrackEtaPage";

export function App() {
  return (
    <Routes>
      <Route path="/" element={<LiveRoutePage />} />
      <Route path="/route" element={<LiveRoutePage />} />
      <Route path="/hospitals" element={<HospitalsPage />} />
      <Route path="/er" element={<ErPortalPage />} />
      <Route path="/track/:token" element={<TrackEtaPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
