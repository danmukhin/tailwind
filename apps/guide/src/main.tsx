import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AirportPage } from './pages/AirportPage.tsx';
import 'maplibre-gl/dist/maplibre-gl.css';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/airport/:iata" element={<AirportPage />} />
        {/* The connection form arrives in a later step; until then, open DFW. */}
        <Route path="*" element={<Navigate to="/airport/DFW" replace />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
