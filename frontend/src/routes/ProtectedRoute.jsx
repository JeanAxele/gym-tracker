// Guards protected routes:
// - while auth is hydrating, show the branded loader (avoids redirect flicker)
// - if unauthenticated, redirect to /login and remember where we came from

import { t } from '@/lib/i18n.js';
import { Navigate, useLocation } from 'react-router-dom';
import useAuth from '@/hooks/useAuth.js';
import LoadingScreen from '@/components/ui/LoadingScreen.jsx';

export default function ProtectedRoute({ children }) {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <LoadingScreen label={t('Checking your session…')} />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
}
