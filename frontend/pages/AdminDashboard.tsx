

import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppContext } from '../context/AppContext';

const AdminDashboard: React.FC = () => {
  const { user } = useAppContext();
  const navigate = useNavigate();

  useEffect(() => {
    if (!user || user.role !== 'admin') {
      navigate('/signin');
    }
    // If logged in and is admin, this component is part of a nested route where AdminLayout is the parent and renders the Outlet
  }, [user, navigate]);

  // This component acts as a guard
  return null; 
};

export default AdminDashboard;
