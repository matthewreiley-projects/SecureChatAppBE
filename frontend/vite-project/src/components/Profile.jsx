import { useEffect, useState } from "react";
import axios from "axios";
import { useNavigate } from "react-router-dom";
import "./Profile.css";

export default function Profile() {
  const [username, setUsername] = useState("");
  const [editing, setEditing] = useState(false);
  const [newUsername, setNewUsername] = useState("");
  const navigate = useNavigate();
  useEffect(() => {
    axios.get("https://192.168.86.22:3000/api/users/me", { withCredentials: true })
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
    axios.put("https://192.168.86.22:3000/api/users/me", { username: newUsername }, { withCredentials: true })
      .then(() => {
        setUsername(newUsername);
        setEditing(false);
      })
      .catch(err => console.error(err));
  };

  return (
    <div className="profile-page">
      <div className="profile-card">
        <h1>Profile</h1>

        {editing ? (
          <>
            <input 
              className="profile-input"
              value={newUsername} 
              onChange={e => setNewUsername(e.target.value)} 
            />
            <div className="profile-actions">
              <button onClick={saveUsername} className="save-btn">Save</button>
              <button onClick={() => setEditing(false)} className="cancel-btn">Cancel</button>
            </div>
          </>
        ) : (
          <>
            <p className="username-display">Username: <strong>{username}</strong></p>
            <button onClick={() => setEditing(true)} className="edit-btn">Edit Username</button>
          </>
        )}
      </div>
    </div>
  );

}
