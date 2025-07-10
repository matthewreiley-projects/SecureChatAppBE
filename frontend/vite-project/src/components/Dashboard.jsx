import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import axios from "axios";
import "./Dashboard.css"; // Make sure you create this file!

export default function Dashboard() {
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    const fetchRooms = async () => {
      try {
        const res = await axios.get("http://localhost:3000/api/rooms", {
          withCredentials: true,
        });
        setRooms(res.data);
      } catch (err) {
        console.error(err);
        navigate("/login");
      } finally {
        setLoading(false);
      }
    };

    fetchRooms();
  }, [navigate]);

  const leaveRoom = async (roomId) => {
    await axios.delete(`http://localhost:3000/api/rooms/${roomId}/leave`, {
      withCredentials: true,
    });
    setRooms(rooms.filter((r) => r.room._id !== roomId));
  };

  if (loading) return <p className="loading">Loading...</p>;

  return (
    <div className="dashboard-container">
      <div className="dashboard-header">
        <h1>My Rooms</h1>
        <button className="create-btn" onClick={() => navigate("/rooms/create")}>
          + Create Room
        </button>
      </div>

      <div className="rooms-list">
        {rooms.length === 0 && <p>No rooms yet. Create one to get started!</p>}
        {rooms.map((room) => (
          <div key={room.room._id} className="room-card">
            <h3>
              <Link to={`/rooms/${room.room._id}`} className="room-link">
                {room.room.name}
              </Link>
            </h3>
            <div className="room-actions">
              {(room.role === "owner" || room.role === "admin") && (
                <button
                  className="edit-btn"
                  onClick={() => navigate(`/rooms/${room.room._id}/edit`)}
                >
                  ✏️ Edit
                </button>
              )}
              <button
                className="leave-btn"
                onClick={() => leaveRoom(room.room._id)}
              >
                ❌ Leave
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
