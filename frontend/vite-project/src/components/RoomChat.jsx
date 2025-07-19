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
  const [keysByVersion, setKeysByVersion] = useState(new Map());
  const [room, setRoom] = useState(null);
  const keysByVersionRef = useRef(new Map());

  const messagesEndRef = useRef();

  useEffect(() => {
    let s;

    const initRoom = async () => {
      try {
        const userRes = await axios.get("https://192.168.86.22:3000/api/users/me", { withCredentials: true });
        setMe(userRes.data._id);

        const roomRes = await axios.get(`https://192.168.86.22:3000/api/rooms/${id}`, { withCredentials: true });
        setRoom(roomRes.data);

        await fetchMessages(new Map()); // for now — will replace keys when socket sends

        s = io("https://192.168.86.22:3000", {
          withCredentials: true,
          autoConnect: false,
        });

        s.on("connect", () => {
          console.log("[socket] connected:", s.id);
          s.emit("joinRoom", id);
        });

        s.on("connect_error", err => {
          console.error("[socket] connection error:", err);
        });

        s.on("roomKeys", async ({ keys }) => {
          const map = new Map();

          for (const k of keys) {
            const decryptedKey = await decryptRoomKey(k.encryptedKey);
            map.set(k.version, decryptedKey);
          }

          setKeysByVersion(map);
          keysByVersionRef.current = map;
          console.log("[socket] all room keys loaded:", Array.from(map.keys()));

          // Once we have keys, re-fetch messages with correct keys
          await fetchMessages(map);
        });

        s.on("chatMessage", async msg => {
          console.log("Received chatMessage:", msg);

          const keyForThisMsg = keysByVersionRef.current.get(msg.keyVersion);
          console.log(keysByVersion)
          if (!keyForThisMsg) {
            msg.content = `[Unknown key version: ${msg.keyVersion}]`;
          } else {
            try {
              msg.content = await decryptMessage(msg.content, msg.iv, keyForThisMsg);
            } catch {
              msg.content = "[Failed to decrypt message]";
            }
          }

          setMessages(prev => {
            if (prev.some(m => m._id === msg._id)) return prev;
            return [...prev, msg];
          });

          scrollToBottom();
        });


        s.on("onlineUsers", users => setOnlineUsers(users));

        s.on("roomKeyUpdated", async ({ encryptedKeys, message }) => {
          console.log("[socket] roomKeyUpdated:", message);

          const encryptedKeyB64 = encryptedKeys[me];
          if (!encryptedKeyB64) {
            console.warn("No encrypted room key for current user in roomKeyUpdated");
            return;
          }

          try {
            const newKey = await decryptRoomKey(encryptedKeyB64);

            setKeysByVersion(prev => {
              const map = new Map(prev);
              map.set(message.newKeyVersion, newKey);
              return map;
            });

            alert("🔑 Room keys have been rotated. New key is active.");
          } catch (err) {
            console.error("Failed to decrypt new room key", err);
            alert("❌ Failed to decrypt new room key. Please reload the page.");
          }
        });

        s.connect();
        setSocket(s);
      } catch (err) {
        console.error("Initialization error:", err);
      }
    };

    initRoom();

    return () => {
      if (s) s.disconnect();
    };
  }, [id]);


  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const fetchMessages = async (keysMap) => {
    try {
      const res = await axios.get(`https://192.168.86.22:3000/api/rooms/${id}/messages`, { withCredentials: true });
      const decrypted = await Promise.all(
        res.data.map(async m => {
          const keyForMsg = keysMap.get(m.keyVersion);
          if (!keyForMsg) {
            return { ...m, content: `[Unknown key version: ${m.keyVersion}]` };
          }
          try {
            const plaintext = await decryptMessage(m.content, m.iv, keyForMsg);
            return { ...m, content: plaintext };
          } catch {
            return { ...m, content: "[Unable to decrypt]" };
          }
        })
      );
      setMessages(decrypted);
      scrollToBottom();
    } catch (e) {
      console.error("Failed to fetch/decrypt messages", e);
    }
  };

  const sendMessage = async () => {
    if (!input.trim() || !keysByVersion.size || !socket) return;

    const currentKey = keysByVersion.get(room.currentKeyVersion);
    if (!currentKey) {
      console.error("No current symmetric key available for sending message");
      return;
    }

    try {
      const iv = window.crypto.getRandomValues(new Uint8Array(12));
      const encoder = new TextEncoder();
      const ciphertextBuffer = await window.crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        currentKey,
        encoder.encode(input)
      );

      const ciphertextB64 = btoa(String.fromCharCode(...new Uint8Array(ciphertextBuffer)));
      const ivB64 = btoa(String.fromCharCode(...iv));

      socket.emit("chatMessage", {
        roomId: id,
        message: ciphertextB64,
        iv: ivB64,
        keyVersion: room.currentKeyVersion
      });

      setInput("");
    } catch (e) {
      console.error("Failed to encrypt/send message", e);
    }
  };

  const decryptRoomKey = async (encryptedKeyB64) => {
    const privateKeyJwk = JSON.parse(localStorage.getItem("privateKey"));
    if (!privateKeyJwk) throw new Error("No private key in localStorage");

    const privateKey = await window.crypto.subtle.importKey(
      "jwk",
      privateKeyJwk,
      { name: "RSA-OAEP", hash: "SHA-256" },
      false,
      ["decrypt"]
    );

    const encryptedKey = Uint8Array.from(atob(encryptedKeyB64), c => c.charCodeAt(0));

    const decryptedKeyBuffer = await window.crypto.subtle.decrypt(
      { name: "RSA-OAEP" },
      privateKey,
      encryptedKey
    );

    return await window.crypto.subtle.importKey(
      "raw",
      decryptedKeyBuffer,
      { name: "AES-GCM" },
      false,
      ["encrypt", "decrypt"]
    );
  };

  const decryptMessage = async (contentB64, ivB64, key) => {
    if (!key) throw new Error("No symmetric key available");

    const ciphertext = Uint8Array.from(atob(contentB64), c => c.charCodeAt(0));
    const iv = Uint8Array.from(atob(ivB64), c => c.charCodeAt(0));

    const decryptedBuffer = await window.crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      key,
      ciphertext
    );

    return new TextDecoder().decode(decryptedBuffer);
  };

  const isOwnerOrAdmin =
    me && room && (room.owner?._id === me || room.admins?.some(a => a._id === me));

  return (
    <div className="chat-page">
      <div className="chat-card">
        <h2>{roomName}</h2>

        <div className="chat-body">
          {isOwnerOrAdmin && (
            <div className="manage-room-panel">
              <h3>Manage Room</h3>
              <Link to={`/rooms/${id}/edit`} className="manage-btn">✏️ Edit Room</Link>
              <Link to={`/invite-users/${id}`} className="manage-btn">📩 Invite Users</Link>
              <Link to={`/rooms/${id}/manage`} className="manage-btn">⚙️ Manage</Link>
            </div>
          )}

          <div className="chat-messages">
            {messages.map(m => {
              const isMe = m.user?._id === me;

              const formattedTime = new Date(m.createdAt).toLocaleString(undefined, {
                year: "numeric", month: "short", day: "numeric",
                hour: "numeric", minute: "2-digit", hour12: true
              });

              return (
                <div key={m._id} className={`chat-message ${isMe ? "my-message" : "other-message"}`}>
                  <div className="chat-header">
                    <span className="chat-user">{m.user?.username}</span>
                    <span className="chat-time">{formattedTime}</span>
                  </div>
                  <span className="chat-content">{m.content}</span>
                </div>
              );
            })}
            <div ref={messagesEndRef}></div>
          </div>

          <div className="online-users">
            <h3>Online Now <span className="online-light"></span></h3>
            <ul>{onlineUsers.map(u => <li key={u._id}>{u.username}</li>)}</ul>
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
          <button onClick={sendMessage} className="chat-send-btn">Send</button>
        </div>
      </div>
    </div>
  );
}
