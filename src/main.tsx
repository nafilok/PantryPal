import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './index.css';

// Daftarkan Service Worker otomatis agar UI, model .onnx, dan WASM siap dipakai offline
registerSW({
  immediate: true,
  onOfflineReady() {
    console.info('[PWA] DapurIbu siap dipakai saat offline.');
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
