import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import LoadingBanner from './LoadingBanner';

export default function ProtectedRoute() {
  const { user, sessionLoading } = useAuth();
  const location = useLocation();

  if (sessionLoading) return <div className="session-loading"><LoadingBanner show /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}