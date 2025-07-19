import { Routes, Route, Navigate, Link } from "react-router-dom";
import Dashboard from "./components/Dashboard";
import RoomChat from "./components/RoomChat";
import CreateRoom from "./components/CreateRoom";
import EditRoom from "./components/EditRoom";
import Login from "./components/Login";
import Profile from "./components/Profile";
import InvitePage from "./components/InvitePage";
import ProtectedRoute from "./components/ProtectedRoute";
import UserInvites from "./components/UserInvites";
import { useAuth } from "./auth/AuthContext";
import axios from "axios";
import ManageRoom from "./components/ManageRoom";
import SearchRooms from "./components/SearchRooms";
import './App.css';

function Navbar() {
  const { isAuthenticated } = useAuth();

  const handleLogout = async () => {
    try {
      await axios.post("https://192.168.86.22:3000/api/auth/logout", {}, {
        withCredentials: true,
      });
      window.location.href = "/";  // reload page to reset state
    } catch (err) {
      console.error("Logout failed", err);
    }
  };

  return (
      <nav className="navbar">
        <Link to="/" className="logo">💬 Web3Chat</Link>
        {isAuthenticated && (
          <div className="nav-links">
            <Link to="/">Dashboard</Link>
            <Link to="/rooms/create">Create Room</Link>
            <Link to="/user-invites">Invites</Link>
            <Link to="/search-rooms">Search Rooms</Link>
            <Link to="/profile">Profile</Link>
            <button onClick={handleLogout} style={{ marginLeft: "1rem" }}>🚪 Logout</button>
          </div>
        )}
      </nav>
  );
}


function App() {
  const { isAuthenticated } = useAuth();
  return (
    <div className={isAuthenticated ? "logged-in" : "logged-out"}>
    <Navbar />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<Dashboard />} />

      <Route
        path="/rooms/create"
        element={
          <ProtectedRoute>
            <CreateRoom />
          </ProtectedRoute>
        }
      />

      <Route
        path="/search-rooms"
        element={
          <ProtectedRoute>
            <SearchRooms />
          </ProtectedRoute>
        }
      />

      <Route
        path="/rooms/:id/:roomName"
        element={
          <ProtectedRoute>
            <RoomChat />
          </ProtectedRoute>
        }
      />

      <Route
        path="/rooms/:id/edit"
        element={
          <ProtectedRoute>
            <EditRoom />
          </ProtectedRoute>
        }
      />

      <Route
        path="/profile"
        element={
          <ProtectedRoute>
            <Profile />
          </ProtectedRoute>
        }
      />

      <Route
        path="/invite-users/:roomId"
        element={
          <ProtectedRoute>
            <InvitePage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/user-invites"
        element={
          <ProtectedRoute>
            <UserInvites />
          </ProtectedRoute>
        }
      />
      <Route
        path="/rooms/:id/manage"
        element={
          <ProtectedRoute>
            <ManageRoom />
          </ProtectedRoute>
        } 
      />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>

  );
}

export default App;

