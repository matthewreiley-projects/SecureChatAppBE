import { Routes, Route, Navigate } from "react-router-dom";
import Dashboard from "./components/Dashboard";
import RoomChat from "./components/RoomChat";
import CreateRoom from "./components/CreateRoom";
import EditRoom from "./components/EditRoom";
import Login from "./components/Login";
import Profile from "./components/Profile";
import './App.css';

function App() {
  return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<Dashboard />} />
        <Route path="/rooms/create" element={<CreateRoom />} />
        <Route path="/rooms/:id" element={<RoomChat />} />
        <Route path="/rooms/:id/edit" element={<EditRoom />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
  );
}

export default App;

