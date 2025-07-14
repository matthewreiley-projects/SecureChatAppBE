import { useEffect, useState, useRef } from "react";
import { useParams } from "react-router-dom";
import io from "socket.io-client";
import axios from "axios";
import "./RoomChat.css";

export default function RoomChat() {
  const { id } = useParams();
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [socket, setSocket] = useState(null);
  const [me, setMe] = useState(null);
  const messagesEndRef = useRef();

  useEffect(() => {
    const s = io("http://192.168.86.22:3000", {
      withCredentials: true,
    });
    setSocket(s);

    s.on("connect", () => {
      s.emit("joinRoom", id);
    });

    axios
      .get(`http://192.168.86.22:3000/api/rooms/${id}/messages`, {
        withCredentials: true,
      })
      .then((res) => setMessages(res.data))
      .catch((err) => console.error(err));

    axios
      .get("http://192.168.86.22:3000/api/users/me", {
        withCredentials: true,
      })
      .then((res) => setMe(res.data._id))
      .catch((err) => console.error(err));

    s.on("chatMessage", (msg) => {
      setMessages((prev) => [...prev, msg]);
    });

    return () => s.disconnect();
  }, [id]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const sendMessage = () => {
    if (!input.trim()) return;

    socket.emit("chatMessage", {
      roomId: id,
      message: input,
    });
    setInput("");
  };

  return (
    <div className="chat-page">
      <div className="chat-card">
        <h2>Chat Room</h2>

        <div className="chat-messages">
          {messages.map((m) => {
            const isMe = m.user?._id === me;

            const formattedTime = new Date(m.createdAt).toLocaleString(undefined, {
              year: 'numeric',
              month: 'short',
              day: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
              hour12: true,
            });

            return (
              <div
                key={m._id || m.content}
                className={`chat-message ${isMe ? "my-message" : "other-message"}`}
              >
                <div className="chat-header">
                  <span className="chat-user">{m.user?.username || m.username}</span>
                  <span className="chat-time">{formattedTime}</span>
                </div>
                <span className="chat-content">{m.content}</span>
              </div>
            );
          })}
          <div ref={messagesEndRef}></div>
        </div>

        <div className="chat-input-container">
          <input
            className="chat-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Type your message..."
            onKeyDown={(e) => e.key === 'Enter' && sendMessage()}
          />
          <button onClick={sendMessage} className="chat-send-btn">Send</button>
        </div>
      </div>
    </div>
  );
}
