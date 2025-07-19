import { useState } from "react";
import { useParams } from "react-router-dom";
import axios from "axios";
import "./InvitePage.css";

export default function InvitePage() {
  const { roomId } = useParams();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [message, setMessage] = useState("");

  const searchUsers = async () => {
    if (!query.trim()) return;

    const res = await axios.get(
      `https://192.168.86.22:3000/api/users/search?query=${query}`,
      { withCredentials: true }
    );
    setResults(res.data);
  };

  const inviteUser = async (userId) => {
    try {
      const res = await axios.post(
        `https://192.168.86.22:3000/api/rooms/${roomId}/invite`,
        { userId },
        { withCredentials: true }
      );
      setMessage(res.data.message);
    } catch (err) {
      setMessage(err.response?.data?.error || "Error inviting user");
    }
  };

  return (
    <div className="invite-page">
      <div className="invite-card">
        <h2>Invite Users to Room</h2>

        <div className="search-bar">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by username"
          />
          <button onClick={searchUsers}>Search</button>
        </div>

        <ul className="results-list">
          {results.map((user) => (
            <li key={user._id} className="result-item">
              {user.username} 
              <button
                className="invite-btn"
                onClick={() => inviteUser(user._id)}
              >
                Invite
              </button>
            </li>
          ))}
        </ul>

        {message && <p className="message">{message}</p>}
      </div>
    </div>
  );
}
