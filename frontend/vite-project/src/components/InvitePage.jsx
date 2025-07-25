import { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import axios from "axios";
import "./InvitePage.css";

export default function InvitePage() {
  const { roomId } = useParams();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [message, setMessage] = useState("");
  const [friendInvites, setFriendInvites] = useState([]);

  // Fetch friend invites on mount
  useEffect(() => {
    const fetchFriendInvites = async () => {
      try {
        const res = await axios.get(
          "https://192.168.86.22:3000/api/users/friend-invites",
          { withCredentials: true }
        );
        setFriendInvites(res.data.invites || []);
      } catch (err) {
        console.error("Error fetching friend invites", err);
      }
    };

    fetchFriendInvites();
  }, []);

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

  const acceptFriendInvite = async (inviteId) => {
    try {
      await axios.post(
        `https://192.168.86.22:3000/api/users/friend-invites/${inviteId}/accept`,
        {},
        { withCredentials: true }
      );
      setFriendInvites((prev) =>
        prev.filter((invite) => invite._id !== inviteId)
      );
    } catch (err) {
      console.error("Error accepting invite", err);
    }
  };

  const denyFriendInvite = async (inviteId) => {
    try {
      await axios.post(
        `https://192.168.86.22:3000/api/users/friend-invites/${inviteId}/deny`,
        {},
        { withCredentials: true }
      );
      setFriendInvites((prev) =>
        prev.filter((invite) => invite._id !== inviteId)
      );
    } catch (err) {
      console.error("Error denying invite", err);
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

        {/* Friend Invite Section */}
        {friendInvites.length > 0 && (
          <>
            <h3>Friend Requests</h3>
            <ul className="results-list">
              {friendInvites.map((invite) => (
                <li key={invite._id} className="result-item">
                  {invite.sender?.username || "Unknown User"}
                  <button
                    className="accept-btn"
                    onClick={() => acceptFriendInvite(invite._id)}
                  >
                    Accept
                  </button>
                  <button
                    className="deny-btn"
                    onClick={() => denyFriendInvite(invite._id)}
                  >
                    Deny
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
