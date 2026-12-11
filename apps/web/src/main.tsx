import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, HashRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './auth/AuthContext';
import { ConfirmProvider } from './components/Confirm';
import { ToastProvider } from './components/Toast';
import './index.css';

// En GitHub Pages (base distinta de "/") se usa hash routing para que las
// rutas internas funcionen sin configuración adicional del servidor.
const isStaticHost = import.meta.env.BASE_URL !== '/';
const Router = isStaticHost ? HashRouter : BrowserRouter;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Router basename={isStaticHost ? undefined : import.meta.env.BASE_URL}>
      <ToastProvider>
        <ConfirmProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </ConfirmProvider>
      </ToastProvider>
    </Router>
  </React.StrictMode>,
);
