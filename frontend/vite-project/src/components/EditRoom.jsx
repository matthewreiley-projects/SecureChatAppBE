import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import axios from "axios";
import "./EditRoom.css";

export default function EditRoom() {
  const { id } = useParams();
  const [room, setRoom] = useState({ name: "", description: "" });
  const navigate = useNavigate();

  useEffect(() => {
    axios
      .get(`https://192.168.86.22:3000/api/rooms/${id}`, {
        withCredentials: true,
      })
      .then((res) => {
        setRoom(res.data);
      })
      .catch((err) => console.error(err));
  }, [id]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    await axios.put(`https://192.168.86.22:3000/api/rooms/${id}`, room, {
      withCredentials: true,
    });
    navigate("/");
  };

  return (
    <div className="edit-room-page">
      <div className="edit-room-card">
        <h1>Edit Room</h1>
        <form onSubmit={handleSubmit} className="edit-room-form">
          <input
            value={room.name}
            onChange={(e) => setRoom({ ...room, name: e.target.value })}
            placeholder="Room Name"
            required
          />
          <input
            value={room.description}
            onChange={(e) =>
              setRoom({ ...room, description: e.target.value })
            }
            placeholder="Room Description"
          />
          <button type="submit" className="save">
            Save
          </button>
        </form>
      </div>
    </div>
  );
}
