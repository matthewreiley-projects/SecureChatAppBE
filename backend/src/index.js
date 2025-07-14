require("dotenv").config();
const express = require("express");
const cors = require("cors");
const http = require("http");
const jwt = require('jsonwebtoken');
const { Server } = require("socket.io");
const mongoose = require("mongoose");
const authRoutes = require("./routes/auth");
const userRoutes = require("./routes/users");
const Message = require("./models/Message");
const cookieParser = require("cookie-parser");
const cookie = require("cookie");
const allowedOrigins = [
  'http://localhost:5173',
  'http://192.168.86.22:5173'  // replace with your VM’s actual IP
];

const app = express();
const server = http.createServer(app);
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

  socket.on("joinRoom", (roomId) => {
    socket.join(roomId);
  });

  socket.on("chatMessage", async ({ roomId, message, userId }) => {
    const msg = await Message.create({
      room: roomId,
      content: message,
      user: socket.user
    });

  const response = {
    id: msg._id,             // or msg.id depending on your DB
    room: msg.room,
    content: msg.content,
    user: msg.user,
    createdAt: msg.createdAt,
    username: socket.user.username
    // you can also add more fields here
  };

    io.to(roomId).emit("chatMessage", response);
  });

  socket.on("disconnect", () => {
    console.log("User disconnected:", socket.id);
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
const roomRoutes = require("./routes/rooms")(io);
app.use("/api/rooms", roomRoutes);

server.listen(3000, '0.0.0.0', () => {
  console.log("Server running on http://0.0.0.0:3000");
});
