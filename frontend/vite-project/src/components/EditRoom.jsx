import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import axios from "axios";

export default function EditRoom() {
  const { id } = useParams();
  const [room, setRoom] = useState({ name: "", description: "" });
  const navigate = useNavigate();

  useEffect(() => {
    axios.get(`http://localhost:3000/api/rooms/${id}`, {
      withCredentials: true,
    }).then((res) => {
      console.log(res.data) 
      setRoom(res.data)});
  }, [id]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    await axios.put(`http://localhost:3000/api/rooms/${id}`, room, {
      withCredentials: true,
    });
    navigate("/");
  };

  return (
    <form onSubmit={handleSubmit}>
      <h1>Edit Room</h1>
      <input value={room.name} onChange={(e) => setRoom({ ...room, name: e.target.value })} />
      <input value={room.description} onChange={(e) => setRoom({ ...room, description: e.target.value })} />
      <button type="submit">Save</button>
    </form>
  );
}
