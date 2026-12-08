import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import Landing from './pages/Landing';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import SimplePage from './pages/SimplePage';
import Candidates from './pages/Candidates';
import Profile from './pages/Profile';
import About from './pages/About';
import HelpSupport from './pages/HelpSupport';
import Positions from "./pages/Positions";
import Reports from "./pages/Reports";
export default function App(){return <BrowserRouter><AuthProvider><Routes><Route path="/" element={<Landing/>}/><Route path="/login" element={<Login/>}/><Route element={<ProtectedRoute/>}><Route path="/dashboard" element={<Dashboard/>}/><Route path="/candidates" element={<Candidates/>}/><Route path="/positions" element={<Positions/>}/><Route path="/reports" element={<Reports/>}/><Route path="/about" element={<About/>}/><Route path="/help" element={<HelpSupport/>}/><Route path="/profile" element={<Profile/>}/></Route><Route path="*" element={<Navigate to="/" replace/>}/></Routes></AuthProvider></BrowserRouter>}