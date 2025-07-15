import { useEffect, useState, useRef } from "react";
import { useParams, Link } from "react-router-dom";
import io from "socket.io-client";
import axios from "axios";
import "./RoomChat.css";

export default function RoomChat() {
  const { id, roomName } = useParams();
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [socket, setSocket] = useState(null);
  const [me, setMe] = useState(null);
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [skip, setSkip] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [room, setRoom] = useState(null);

  const LIMIT = 20;

  const messagesEndRef = useRef();
  const messagesContainerRef = useRef();

  useEffect(() => {
    fetchMessages(0);

    const s = io("http://192.168.86.22:3000", {
      withCredentials: true,
    });
    setSocket(s);

    axios
      .get("http://192.168.86.22:3000/api/users/me", {
        withCredentials: true,
      })
      .then((res) => setMe(res.data._id))
      .catch((err) => console.error(err));

    axios
      .get(`http://192.168.86.22:3000/api/rooms/${id}`, {
        withCredentials: true,
      })
      .then((res) => setRoom(res.data))
      .catch((err) => console.error(err));

    s.on("connect", () => {
      s.emit("joinRoom", id);
    });

    s.on("chatMessage", (msg) => {
      setMessages((prev) => [...prev, msg]);
      scrollToBottom();
    });

    s.on("onlineUsers", (users) => {
      setOnlineUsers(users);
    });

    return () => s.disconnect();
  }, [id]);

  useEffect(() => {
    const container = messagesContainerRef.current;

    const handleScroll = () => {
      if (container.scrollTop === 0 && hasMore && !loadingMore) {
        fetchMessages(skip);
      }
    };

    container.addEventListener("scroll", handleScroll);
    return () => container.removeEventListener("scroll", handleScroll);
  }, [skip, hasMore, loadingMore]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const fetchMessages = async (nextSkip) => {
    if (loadingMore || !hasMore) return;

    setLoadingMore(true);

    const res = await axios.get(
      `http://192.168.86.22:3000/api/rooms/${id}/messages`,
      {
        params: { skip: nextSkip, limit: LIMIT },
        withCredentials: true,
      }
    );

    const newMessages = res.data;

    if (newMessages.length < LIMIT) {
      setHasMore(false);
    }

    setMessages((prev) => {
      const all = [...newMessages, ...prev];
      const seen = new Set();
      return all.filter((m) => {
        if (seen.has(m._id)) return false;
        seen.add(m._id);
        return true;
      });
    });

    setSkip(nextSkip + newMessages.length);
    setLoadingMore(false);

    if (nextSkip === 0) {
      scrollToBottom();
    }
  };

  const sendMessage = () => {
    if (!input.trim()) return;

    socket.emit("chatMessage", {
      roomId: id,
      message: input,
    });
    setInput("");
  };

  const isOwnerOrAdmin =
    me &&
    room &&
    (room.owner?._id === me ||
      room.admins?.some((admin) => admin._id === me));

  return (
    <div className="chat-page">
      <div className="chat-card">
        <h2>{roomName}</h2>

        <div className="chat-body">
          {isOwnerOrAdmin && (
            <div className="manage-room-panel">
              <h3>Manage Room</h3>
              <Link to={`/rooms/${id}/edit`} className="manage-btn">
                ✏️ Edit Room
              </Link>
              <Link to={`/invite-users/${id}`} className="manage-btn">
                📩 Invite Users
              </Link>
              <Link to={`/rooms/${id}/manage`} className="manage-btn">
                ⚙️ Manage
              </Link>
            </div>
          )}

          <div className="chat-messages" ref={messagesContainerRef}>
            {loadingMore && <p className="loading">Loading more...</p>}
            {!hasMore && <p className="end">web3chat</p>}

            {messages.map((m) => {
              const isMe = m.user?._id === me;

              const formattedTime = new Date(m.createdAt).toLocaleString(
                undefined,
                {
                  year: "numeric",
                  month: "short",
                  day: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                  hour12: true,
                }
              );

              return (
                <div
                  key={m._id || m.content}
                  className={`chat-message ${
                    isMe ? "my-message" : "other-message"
                  }`}
                >
                  <div className="chat-header">
                    <span className="chat-user">
                      {m.user?.username || m.username}
                    </span>
                    <span className="chat-time">{formattedTime}</span>
                  </div>
                  <span className="chat-content">{m.content}</span>
                </div>
              );
            })}
            <div ref={messagesEndRef}></div>
          </div>

          <div className="online-users">
            <h3>
              Online Now
              <span className="online-light"></span>
            </h3>
            <ul>
              {onlineUsers.map((u) => (
                <li key={u._id}>{u.username}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="chat-input-container">
          <input
            className="chat-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Type your message..."
            onKeyDown={(e) => e.key === "Enter" && sendMessage()}
          />
          <button onClick={sendMessage} className="chat-send-btn">
            Send
          </button>
        </div>
      </div>
    </div>
  );
}
