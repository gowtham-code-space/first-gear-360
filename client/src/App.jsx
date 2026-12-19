import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { AuthCallbackPage } from './pages/AuthCallbackPage';
import { useAuth } from './hooks/useAuth';
import School from './School';
function Login() {
  const { loginWithGoogle } = useAuth();
  return (
    <main className="login-page">
      <article>
        <h1>FirstGear 360</h1>
        <p>FirstGear Driving School · Pune</p>
        {location.search.includes('error') && (
          <p role="alert">Google sign-in failed. Please retry.</p>
        )}
        <button className="primary" onClick={loginWithGoogle}>
          Continue with Google
        </button>
        <a href="/">Explore demo</a>
      </article>
    </main>
  );
}
export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/auth/callback" element={<AuthCallbackPage />} />
          <Route path="/login" element={<Login />} />
          <Route path="/:module?" element={<School />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
