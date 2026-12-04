import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { SessionProvider } from './state/SessionProvider';
import { Guard, PublicOnly } from './routing/RouteGuards';
import { Login } from './pages/auth/Login';
import { Register } from './pages/auth/Register';
import { Vault } from './pages/vault/Vault';
import { Generator } from './pages/Generator';
import { Settings } from './pages/settings/Settings';
import { CryptoFlow } from './pages/explore/CryptoFlow';
import './styles/index.css';
import { ClipboardNotice } from './components/ClipboardNotice';

export default function App() {
  return (
    <BrowserRouter>
      <SessionProvider>
        <ClipboardNotice />
        <Routes>
          <Route
            path="/login"
            element={
              <PublicOnly>
                <Login />
              </PublicOnly>
            }
          />
          <Route
            path="/register"
            element={
              <PublicOnly>
                <Register />
              </PublicOnly>
            }
          />
          <Route
            path="/vault"
            element={
              <Guard>
                <Vault />
              </Guard>
            }
          />
          <Route
            path="/generator"
            element={
              <Guard>
                <Generator />
              </Guard>
            }
          />
          <Route
            path="/settings"
            element={
              <Guard>
                <Settings />
              </Guard>
            }
          />
          {/* Pública: não exige sessão e não lê nem grava dados do cofre. */}
          <Route path="/como-funciona" element={<CryptoFlow />} />
          <Route path="*" element={<Navigate to="/vault" replace />} />
        </Routes>
      </SessionProvider>
    </BrowserRouter>
  );
}
