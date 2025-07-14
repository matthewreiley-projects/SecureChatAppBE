import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import axios from "axios";

export default function ProtectedRoute({ children }) {
  const [loading, setLoading] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  useEffect(() => {
    const checkAuth = async () => {
      try {
        // hit your backend endpoint to check if the user is logged in
        await axios.get("http://192.168.86.22:3000/api/auth/me/check", {
          withCredentials: true,
        });
        setIsAuthenticated(true);
      // eslint-disable-next-line no-unused-vars
      } catch (err) {
        console.log(err)
        setIsAuthenticated(false);
      } finally {
        setLoading(false);
      }
    };

    checkAuth();
  }, []);

  if (loading) return <p>Loading...</p>;

  if (!isAuthenticated) return <Navigate to="/login" replace />;

  return children;
}
