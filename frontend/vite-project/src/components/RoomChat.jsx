import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import io from "socket.io-client";
import axios from "axios";

export default function RoomChat() {
  const { id } = useParams();
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [socket, setSocket] = useState(null);

  useEffect(() => {
    const s = io("http://localhost:3000", {
      withCredentials: true, // 
    });
    setSocket(s);

    s.on("connect", () => {
      console.log("Connected");
      s.emit("joinRoom", id);
    });

    // Load initial messages
    axios
      .get(`http://localhost:3000/api/rooms/${id}/messages`, {
        withCredentials: true,
      })
      .then((res) => setMessages(res.data))
      .catch((err) => console.error(err));

    // Listen for new chat messages
    s.on("chatMessage", (msg) => {
      setMessages((prev) => [...prev, msg]);
    });

    return () => s.disconnect();
  }, [id]);

  const sendMessage = () => {
    if (!input.trim()) return;

    socket.emit("chatMessage", {
      roomId: id,
      message: input,
    });
    setInput("");
  };

  return (
    <div>
      <h1>Chat Room</h1>
      <ul>
        {messages.map((m) => (
          <li key={m._id || m.content}>
            <strong>{m.user?.username || m.username }</strong>: {m.content} <em>{m.createdAt}</em>
          </li>
        ))}
      </ul>
      <input
        value={input}
        onChange={(e) => setInput(e.target.value)}
        placeholder="Type your message..."
      />
      <button onClick={sendMessage}>Send</button>
    </div>
  );
}
