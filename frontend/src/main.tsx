import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AuthProvider } from './context/AuthContext';
import './index.css';
import { initializeAdminEmployerAccess } from './lib/adminEmployerAccess';
import { initializeAdminAssociateAccess } from './lib/adminAssociateAccess';

initializeAdminEmployerAccess();
initializeAdminAssociateAccess();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>
);
