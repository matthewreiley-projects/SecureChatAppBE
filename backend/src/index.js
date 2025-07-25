require("dotenv").config();
const express = require("express");
const cors = require("cors");
const jwt = require('jsonwebtoken');
const { Server } = require("socket.io");
const mongoose = require("mongoose");
const authRoutes = require("./routes/auth");
const userRoutes = require("./routes/users");
const friendRoutes = require("./routes/friends");
const Message = require("./models/Message");
const Room = require("./models/Room");
const cookieParser = require("cookie-parser");
const cookie = require("cookie");
const User = require("./models/User");
const fs = require('fs');
const https = require('https');
const allowedOrigins = [
  'https://localhost:5173',
  'https://192.168.86.22:5173'  // replace with your VM’s actual IP
];

const roomUsers = new Map(); // roomId => Set of userIds

const app = express();
const options = {
  key: fs.readFileSync('certs/localhost+2-key.pem'),
  cert: fs.readFileSync('certs/localhost+2.pem')
};
const server = https.createServer(options, app);

const io = new Server(server, {
  cors: {
    origin: allowedOrigins, // frontend origin - no wildcard
    methods: ["GET", "POST"],
    credentials: true, // <-- allow cookies/auth headers
  },
});

mongoose.connect(process.env.MONGO_URI).then(() => console.log("MongoDB connected"));

app.use(cors({
  origin: function (origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true
}));

app.use(express.json());
app.use(cookieParser());


io.use((socket, next) => {
  try {
    const rawCookies = socket.request.headers.cookie || "";

    const cookies = cookie.parse(rawCookies);

    const token = cookies.token;

    if (!token) {

      return next(new Error("Authentication error: no token"));
    }
    
    // Verify token
    jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
      // if (err) return next(new Error("Authentication error: invalid token"));
      if(err) {
        console.error(err)
      }

      // Attach user to socket object
      socket.user = user.user;
      next();
    });
  } catch (err) {
    console.error(err)
    return next(new Error("Authentication error"));
  }
});

io.on("connection", (socket) => {
  console.log("User connected:", socket.id);

  socket.on("joinRoom", async (roomId) => {
    socket.join(roomId);

    if (!roomUsers.has(roomId)) {
      roomUsers.set(roomId, new Map());
    }

    const userId = socket.user._id;

    // fetch user from db (or cache later if you want)
    const user = await User.findById(userId).select("_id username");

    roomUsers.get(roomId).set(userId.toString(), user);

    emitOnlineUsers(roomId);

    
    // 🔑 Fetch the room and emit current key + version for this user
    const room = await Room.findById(roomId);

    if (room) {
      //console.log("Room keys: " + room.keys)
      const userKeys = [];
      for (const k of room.keys) {
        const encKey = k.encryptedKeys.get(userId.toString());

        if (encKey) {
          userKeys.push({
            version: k.version,
            encryptedKey: encKey
          });
        }
      }

      socket.emit("roomKeys", {
        roomId,
        keys: userKeys  // all versions the user can decrypt
      });
    }

  });

  socket.on("disconnect", () => {
    console.log("User disconnected:", socket.id);

    // Remove user from all rooms they were in
    for (const [roomId, users] of roomUsers.entries()) {
      users.delete(socket.user._id.toString());
      emitOnlineUsers(roomId);
    }
  });

  async function emitOnlineUsers(roomId) {
    const users = Array.from(roomUsers.get(roomId)?.values() || []);
    io.to(roomId).emit("onlineUsers", users);
  }

  socket.on("chatMessage", async ({ roomId, message, iv }) => {
    if (!message || !iv) {
      console.error("Missing encrypted message or IV");
      return;
    }
  const room = await Room.findById(roomId);
    const msg = await Message.create({
      room: roomId,
      content: message,
      iv: iv,
      user: socket.user,
      keyVersion: room.currentKeyVersion  // NEW
    });

    await msg.populate("user");

    io.to(roomId).emit("chatMessage", {
      _id: msg._id,
      room: msg.room,
      content: msg.content,  // still encrypted
      iv: msg.iv,
      user: msg.user,
      createdAt: msg.createdAt,
      keyVersion: msg.keyVersion  // 👈 include this!
    });
  });

});

app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
const roomRoutes = require("./routes/rooms")(io, roomUsers);
app.use("/api/rooms", roomRoutes);
app.use("/api/friends", friendRoutes);

// start the HTTPS server
server.listen(3000, '0.0.0.0', () => {
  console.log("Server running on https://0.0.0.0:3000");
});