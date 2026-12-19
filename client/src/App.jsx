import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ROLES } from './constants/roles.js';
import { ROUTES } from './constants/routes.js';
import { AuthProvider } from './context/AuthContext.jsx';
import { AuthCallbackPage } from './pages/AuthCallbackPage.jsx';
import { HomePage } from './pages/HomePage.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';
import { UnauthorizedPage } from './pages/UnauthorizedPage.jsx';
import { ProtectedRoute } from './routes/ProtectedRoute.jsx';
import { PublicRoute } from './routes/PublicRoute.jsx';
import { RoleRoute } from './routes/RoleRoute.jsx';

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<PublicRoute />}>
            <Route path={ROUTES.LOGIN} element={<LoginPage />} />
          </Route>

          <Route path={ROUTES.AUTH_CALLBACK} element={<AuthCallbackPage />} />
          <Route path={ROUTES.UNAUTHORIZED} element={<UnauthorizedPage />} />

          <Route element={<ProtectedRoute />}>
            <Route path={ROUTES.HOME} element={<HomePage />} />
            <Route element={<RoleRoute allowedRoles={[ROLES.ADMIN]} />}>
              {/* Role-gated routes plug in here as ERP modules are added */}
            </Route>
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
