import { useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";

export default function CreateRoom() {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    await axios.post("http://localhost:3000/api/rooms", {
      name, description
    }, { withCredentials: true });
    navigate("/");
  };

  return (
    <form onSubmit={handleSubmit}>
      <h1>Create Room</h1>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" />
      <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description" />
      <button type="submit">Create</button>
    </form>
  );
}
