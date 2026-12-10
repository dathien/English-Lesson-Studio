import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import {AuthProvider} from './contexts/AuthContext';
import {SyncEngine} from './providers/SyncEngine';
import './index.css';

// Register PWA service worker for offline caching & installability
registerSW({immediate: true});

// Register automatic offline-to-cloud sync listener when cloud sync is opted-in
SyncEngine.registerReconnectListener();

createRoot(document.getElementById('root')!).render(
  <AuthProvider>
    <App />
  </AuthProvider>,
);
