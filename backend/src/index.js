// Load environment variables from .env file into process.env
require("dotenv").config();

// Import core dependencies
const express = require("express"); // Express framework for HTTP server and routing
const cors = require("cors"); // Middleware to enable CORS (Cross-Origin Resource Sharing)
const jwt = require("jsonwebtoken"); // JWT for authentication token verification
const { Server } = require("socket.io"); // Socket.IO for real-time websocket communication
const mongoose = require("mongoose"); // MongoDB ODM for database interactions
const cookieParser = require("cookie-parser"); // Middleware to parse cookies from requests
const cookie = require("cookie"); // Cookie parser utility for parsing raw cookie header
const fs = require('fs'); // File system module for reading SSL cert files
const https = require('https'); // HTTPS server for secure communication (TLS/SSL)

// Import routes (modularized route handlers)
const authRoutes = require("./routes/auth");
const userRoutes = require("./routes/users");
const friendRoutes = require("./routes/friends");

// Import Mongoose models (MongoDB collections)
const Message = require("./models/Message");
const Room = require("./models/Room");
const User = require("./models/User");
const { generalLimiter, strictLimiter } = require('./utils/rateLimiters');

// Define allowed frontend origins for CORS (use actual frontend URLs)
const allowedOrigins = [
  'https://web-chat-frontend-only-production.up.railway.app'  // Replace with your VM's real IP or domain
];

// Data structure to track online users per chat room
// Map key = roomId, value = Map of userId => user object
const roomUsers = new Map();

// Initialize Express app instance
const app = express();

// HTTPS options: load SSL certificate and key for secure server
const options = {
  key: fs.readFileSync('certs/localhost+2-key.pem'),  // Private key for SSL
  cert: fs.readFileSync('certs/localhost+2.pem')      // Public certificate
};

app.set("trust proxy", 1); // trust Railway's reverse proxy for HTTPS detection


// Create HTTPS server with Express app
const server = https.createServer(options, app);
// const http = require("http");
// const server = http.createServer(app);


// Initialize Socket.IO server on the HTTPS server with CORS configuration
const io = new Server(server, {
  cors: {
    origin: allowedOrigins,    // Restrict connections to allowed origins only (no wildcard)
    methods: ["GET", "POST"],  // Allow GET and POST methods
    credentials: true,         // Allow cookies/auth headers to be sent with websocket requests
  },
});

// Connect to MongoDB using the URI from environment variables
mongoose.connect(process.env.MONGO_URI)
  .then(() => console.log("MongoDB connected"))
  .catch((err) => console.error("MongoDB connection error:", err));

// CORS middleware for Express to control cross-origin requests for REST API
app.use(cors({
  origin: function (origin, callback) {

    // Allow requests with no origin (like mobile apps, Postman) or from allowed origins
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true  // Allow cookies/auth credentials
}));

// Middleware to parse incoming JSON payloads (req.body)
app.use(express.json());

// Middleware to parse cookies on incoming HTTP requests (req.cookies)
app.use(cookieParser());

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: err.message });
});


/**
 * Socket.IO middleware to authenticate websocket connections using JWT tokens.
 * This runs on every new socket connection before allowing connection.
 */
io.use((socket, next) => {
  try {
    // Extract raw cookie header from websocket handshake request
    const rawCookies = socket.request.headers.cookie || "";

    // Parse cookies into an object
    const cookies = cookie.parse(rawCookies);

    // Retrieve JWT token from cookies (must be named "token")
    const token = cookies.token;

    if (!token) {
      // Reject connection if no token found
      return next(new Error("Authentication error: no token"));
    }

    // Verify JWT token validity
    jwt.verify(token, process.env.JWT_SECRET, (err, user) => {
      if (err) {
        console.error("JWT verification failed:", err);
        return next(new Error("Authentication error: invalid token"));
      }

      // Attach decoded user payload to socket for downstream handlers
      socket.user = user.user;
      socket.user._id = socket.user._id.toString();
      next();  // Proceed with the connection
    });
  } catch (err) {
    console.error("Socket auth error:", err);
    return next(new Error("Authentication error"));
  }
});

// Main Socket.IO connection handler: runs on every successful client connection
io.on("connection", (socket) => {
  console.log("User connected:", socket.id);

  /**
   * Handler for when a client joins a chat room.
   * Adds user to room, updates list of online users, and sends cryptographic keys.
   */
  socket.on("joinRoom", async (roomId) => {
    socket.join(roomId); // Join socket.io room for targeted broadcasts

    // If this is the first user in the room, initialize the roomUsers map for it
    if (!roomUsers.has(roomId)) {
      roomUsers.set(roomId, new Map());
    }

    const userId = socket.user._id;

    // Fetch user details from database (can optimize with caching)
    const user = await User.findById(userId).select("_id username");

    // Add user to in-memory roomUsers map for tracking online presence
    roomUsers.get(roomId).set(userId.toString(), user);

    // Broadcast updated online users list to everyone in the room
    emitOnlineUsers(roomId);

    // Retrieve room from DB to send encrypted key versions for this user
    const room = await Room.findById(roomId);

    if (room) {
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

      // Send all key versions that this user can decrypt to the client
      socket.emit("roomKeys", {
        roomId,
        keys: userKeys
      });
    }
  });

  /**
   * Handler for when a client disconnects.
   * Removes user from all rooms and updates online users lists.
   */
  socket.on("disconnect", () => {
    console.log("User disconnected:", socket.id);

    // Remove user from all tracked rooms
    for (const [roomId, users] of roomUsers.entries()) {
      users.delete(socket.user._id.toString());
      emitOnlineUsers(roomId);  // Notify remaining users
    }
  });

  /**
   * Emits the current online users list to all clients in the room.
   * @param {string} roomId - ID of the chat room
   */
  async function emitOnlineUsers(roomId) {
    const users = Array.from(roomUsers.get(roomId)?.values() || []);
    io.to(roomId).emit("onlineUsers", users);
  }

  /**
   * Handler for receiving a new chat message.
   * Saves the encrypted message to DB and broadcasts it to room.
   */
  socket.on("chatMessage", async ({ roomId, message, iv }) => {
    if (!message || !iv) {
      console.error("Missing encrypted message or IV");
      return;
    }

    // Fetch room details for current encryption key version
    const room = await Room.findById(roomId);

    // Create and save message to MongoDB with encryption metadata
    const msg = await Message.create({
      room: roomId,
      content: message,
      iv: iv,
      user: socket.user,
      keyVersion: room.currentKeyVersion  // Encryption key version used
    });

    // Populate message with user info for broadcasting
    await msg.populate("user");

    // Emit the new message to all users in the room
    io.to(roomId).emit("chatMessage", {
      _id: msg._id,
      room: msg.room,
      content: msg.content,  // encrypted content
      iv: msg.iv,
      user: msg.user,
      createdAt: msg.createdAt,
      keyVersion: msg.keyVersion
    });
  });
});

// Mount API route handlers under specific base paths
app.use("/api/auth", strictLimiter, authRoutes);      // Authentication routes (login, register)
app.use("/api/users", generalLimiter, userRoutes);     // User profile and user-related routes
const roomRoutes = require("./routes/rooms")(io, roomUsers);  // Inject Socket.IO and roomUsers map into room routes
app.use("/api/rooms", generalLimiter, roomRoutes);     // Room management routes
app.use("/api/friends", generalLimiter, friendRoutes); // Friend system routes (requests, accept, remove, etc.)

// Start HTTPS server listening on all interfaces on port 3000
server.listen(3000, '0.0.0.0', () => {
  console.log("Server running on https://0.0.0.0:3000");
});

// app.get("/api/health", (req, res) => {
//   res.json({ status: "ok" });
// });

// const PORT = process.env.PORT || 3000;
// const axios = require("axios");

// server.listen(PORT, async () => {
//   console.log(`Server running on port ${PORT}`);

//   try {
//     const res = await axios.get("https://ifconfig.me/ip");
//     console.log("🔍 Railway public IP address:", res.data);
//   } catch (err) {
//     console.error("❌ Could not fetch public IP address:", err.message);
//   }
// });


