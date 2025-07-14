import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import axios from "axios";
import "./ManageRoom.css";

export default function ManageRoom() {
  const { id } = useParams();
  const [participants, setParticipants] = useState([]);
  const [ownerId, setOwnerId] = useState(null);
  const [me, setMe] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    const fetchData = async () => {
      try {
        const roomRes = await axios.get(`http://192.168.86.22:3000/api/rooms/${id}`, {
          withCredentials: true,
        });
        setParticipants(roomRes.data.participants || []);
        setOwnerId(roomRes.data.owner._id);

        const meRes = await axios.get(`http://192.168.86.22:3000/api/users/me`, {
          withCredentials: true,
        });
        setMe(meRes.data._id);
      } catch (err) {
        console.error(err);
        navigate("/");
      }
    };

    fetchData();
  }, [id, navigate]);

  const kickUser = async (userId) => {
    try {
      await axios.post(
        `http://192.168.86.22:3000/api/rooms/${id}/kick/${userId}`,
        {},
        { withCredentials: true }
      );
      setParticipants(participants.filter((u) => u._id !== userId));
    } catch (err) {
      console.error(err);
      alert("Failed to kick user");
    }
  };

  if (!me) return <p>Loading...</p>;

  const isOwner = me === ownerId;

  return (
    <div className="manage-room-page">
      <div className="manage-room-card">
        <h2>Manage Room</h2>

        {!isOwner && (
          <p className="not-owner-msg">
            You are not the owner of this room. You cannot kick users.
          </p>
        )}

        <ul className="participant-list">
          {participants.map((user) => (
            <li key={user._id} className="participant-item">
              <span>
                {user.username}{" "}
                {user._id === ownerId && <strong>(Owner)</strong>}
              </span>
              {isOwner && user._id !== ownerId && (
                <button className="kick-btn" onClick={() => kickUser(user._id)}>
                  Kick
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
