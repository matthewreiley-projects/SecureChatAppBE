import { useEffect, useState } from "react";
import axios from "axios";
import { useNavigate } from "react-router-dom";

export default function Profile() {
  const [username, setUsername] = useState("");
  const [editing, setEditing] = useState(false);
  const [newUsername, setNewUsername] = useState("");
  const navigate = useNavigate();
  useEffect(() => {
    axios.get("http://localhost:3000/api/users/me", { withCredentials: true })
      .then(res => {
        setUsername(res.data.username);
        setNewUsername(res.data.username);
      })
      .catch(err => {
        console.error(err);
        if (err.response?.status === 401) {
          // user is not logged in -> redirect to login
          navigate("/login");
        }
      });
  }, [navigate]);

  const saveUsername = () => {
    axios.put("http://localhost:3000/api/users/me", { username: newUsername }, { withCredentials: true })
      .then(() => {
        setUsername(newUsername);
        setEditing(false);
      })
      .catch(err => console.error(err));
  };

  return (
    <div>
      <h1>Profile</h1>

      {editing ? (
        <>
          <input 
            value={newUsername} 
            onChange={e => setNewUsername(e.target.value)} 
          />
          <button onClick={saveUsername}>Save</button>
          <button onClick={() => setEditing(false)}>Cancel</button>
        </>
      ) : (
        <>
          <p>Username: {username}</p>
          <button onClick={() => setEditing(true)}>Edit Username</button>
        </>
      )}
    </div>
  );
}
