import { useEffect, useState } from "react";
import axios from "axios";
import "./UserInvites.css";

export default function InvitesPage() {
  const [invites, setInvites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  const fetchInvites = async () => {
    try {
      const res = await axios.get(`https://192.168.86.22:3000/api/rooms/invites`, {
        withCredentials: true,
      });
      setInvites(res.data);
    } catch (err) {
      console.error(err);
      setMessage("Failed to load invites");
    } finally {
      setLoading(false);
    }
  };

  const acceptInvite = async (roomId) => {
    try {
      await axios.post(
        `https://192.168.86.22:3000/api/rooms/invites/${roomId}/accept`,
        {},
        { withCredentials: true }
      );
      setMessage("✅ Invite accepted!");
      setInvites(invites.filter(inv => inv.room._id !== roomId));
    } catch (err) {
      console.error(err);
      setMessage("Failed to accept invite");
    }
  };

  const declineInvite = async (roomId) => {
    try {
      await axios.post(
        `https://192.168.86.22:3000/api/rooms/${roomId}/decline/invites/user`,
        {},
        { withCredentials: true }
      );
      setMessage("❌ Invite declined!");
      setInvites(invites.filter(inv => inv.room._id !== roomId));
    } catch (err) {
      console.error(err);
      setMessage("Failed to decline invite");
    }
  };

  useEffect(() => {
    fetchInvites();
  }, []);

  if (loading) {
    return <div className="invites-page"><div className="invites-card"><p>Loading invites...</p></div></div>;
  }

  return (
    <div className="invites-page">
      <div className="invites-card">
        <h1>My Pending Room Invites</h1>
        {message && <p className="invites-message">{message}</p>}

        {invites.length === 0 ? (
          <p className="no-invites">No pending invites 🎉</p>
        ) : (
          <ul className="invites-list">
            {invites.map((invite) => (
              <li key={invite._id} className="invite-item">
                <strong>{invite.room.name}</strong>
                <div className="invite-actions">
                  <button
                    onClick={() => acceptInvite(invite.room._id)}
                    className="accept-btn"
                  >
                    ✅ Accept
                  </button>
                  <button
                    onClick={() => declineInvite(invite.room._id)}
                    className="decline-btn"
                  >
                    ❌ Decline
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
