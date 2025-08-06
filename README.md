# SecureChat Backend

This repository contains the backend for **SecureChat**, a real-time chat application with end-to-end encryption. The backend is built on Node.js, Express, Socket.IO, and MongoDB (Mongoose), providing secure authentication, encrypted message routing, and room management.

---

## Table of Contents

* [Features](#features)
* [Prerequisites](#prerequisites)
* [Installation](#installation)
* [Environment Variables](#environment-variables)
* [Running the Server](#running-the-server)
* [Project Structure](#project-structure)
* [API Routes](#api-routes)
* [Socket.IO Events](#socketio-events)
* [Encryption Flow](#encryption-flow)
* [License](#license)

---

## Features

* **Wallet-based Authentication**: Sign-in via Ethereum wallet signature (nonce + `ethers.verifyMessage`).
* **JWT Tokens**: Secure HttpOnly cookies for session management.
* **End-to-End Encryption**: AES-GCM per-room symmetric keys, wrapped with RSA-OAEP public keys.
* **Key Rotation**: Automatic key versioning and rotation on membership changes.
* **Real-Time Chat**: Powered by Socket.IO for message broadcasting and presence tracking.
* **Room & Membership Management**: Create, invite, join, kick, and manage public/private chat rooms.
* **Friend System**: Send, accept, reject friend requests; suggestions and invites.
* **MongoDB**: Mongoose schemas for Users, Rooms, Messages, Memberships.

---

## Prerequisites

* Node.js (v18+ recommended)
* npm or yarn
* MongoDB instance (local or hosted)

---

## Installation

1. Clone the repository:

   ```bash
   git clone https://github.com/your-username/securechat-backend.git
   cd securechat-backend
   ```

2. Install dependencies:

   ```bash
   npm install
   # or
   yarn install
   ```

---

## Environment Variables

Create a `.env` file in the project root with the following variables:

```ini
PORT=3000
MONGO_URI=mongodb+srv://<username>:<password>@cluster0.mongodb.net/securechat
JWT_SECRET=your_jwt_secret_here
```

* `PORT`: Port for the HTTP server (default: 3000)
* `MONGO_URI`: MongoDB connection string
* `JWT_SECRET`: Secret key for signing JWTs

---

## Running the Server

Start the development server:

```bash
npm run dev
# or
yarn dev
```

Server will run at `http://localhost:3000` by default.

For production:

```bash
npm start
# or
yarn start
```

---

## Project Structure

```
backend/
├─ src/
│  ├─ index.js               # App & Socket.IO bootstrap
│  ├─ controllers/           # Route handlers
│  ├─ middleware/
│  │   └─ auth.js            # JWT verification middleware
│  ├─ models/                # Mongoose schemas
│  │   ├─ User.js
│  │   ├─ Room.js
│  │   ├─ Message.js
│  │   └─ Membership.js
│  ├─ routes/                # Express routers
│  │   ├─ auth.js
│  │   ├─ users.js
│  │   ├─ friends.js
│  │   └─ rooms.js
│  └─ services/              # Business logic & encryption
│      ├─ authService.js
│      ├─ userService.js
│      ├─ friendService.js
│      └─ roomService.js
└─ .env                      # Environment variables
```

---

## API Routes

### Auth

* `GET /api/auth/nonce?address=<walletAddress>`: Generate login nonce.
* `POST /api/auth/login`: Verify signature & issue JWT cookie.
* `POST /api/auth/logout`: Clear JWT cookie.
* `GET /api/auth/me/check`: Verify token & return user data.

### Users (protected)

* `GET /api/users/me`: Get current user profile.
* `PUT /api/users/me`: Update username + refresh JWT.
* `POST /api/users/username`: Update username (alternate).
* `GET /api/users/search?query=<q>`: Search for users.
* `GET /api/users/account/memberships`: Fetch user memberships.

### Friends (protected)

* `GET /api/friends`: List friends.
* `GET /api/friends/friend-invites`: List incoming invites.
* `POST /api/friends/request/:targetId`: Send friend request.
* `POST /api/friends/accept/:senderId`: Accept friend request.
* `POST /api/friends/reject/:senderId`: Reject request.
* `POST /api/friends/remove/:friendId`: Remove friend.
* `GET /api/friends/suggested/:roomId`: Suggest friends for room.

### Rooms (protected)

* `POST /api/rooms`: Create a new room.
* `GET /api/rooms`: List user’s rooms.
* `GET /api/rooms/invites`: List pending invites.
* `GET /api/rooms/search`: Search public rooms.
* `POST /api/rooms/:id/invite`: Invite user.
* `POST /api/rooms/:id/invites/accept`: Accept invite.
* `GET /api/rooms/:id`: Room details + keys for user.
* `PUT /api/rooms/:id`: Update room metadata.
* `GET /api/rooms/:id/messages`: Fetch room messages (encrypted).
* `POST /api/rooms/:id/request-join`: Request join public room.
* `GET /api/rooms/:id/members`: List room members.
* `DELETE /api/rooms/:id/decline`: Decline invite.
* `POST /api/rooms/:id/kick`: Kick a user and rotate keys.
* `GET /api/rooms/:id/requests`: List pending join requests.
* `POST /api/rooms/:id/requests/accept`: Accept join request.
* `POST /api/rooms/:id/requests/deny`: Deny join request.
* `POST /api/rooms/:id/leave`: Leave room (owner transfers or deletes).

---

## Socket.IO Events

* **Connection Auth**: Verifies JWT from cookies.
* **joinRoom**: Client requests to join a room; server emits `onlineUsers` & `roomKeys`.
* **chatMessage**: Client sends encrypted message + IV; server saves & broadcasts.
* **roomKeyUpdated**: Emitted when keys rotate (join/kick/leave).
* **onlineUsers**: Updated list of active users per room.
* **youAreKicked**: Notifies client of removal.

---

## Encryption Flow

1. **Room Creation**: Generate AES-GCM key, RSA-OAEP encrypt it for owner.
2. **Key Distribution**: Store encrypted keys per user; rotate on membership changes.
3. **Message Encryption**: Clients encrypt with AES-GCM before sending.
4. **Server Storage**: Only ciphertext & IV stored in DB.
5. **Decryption**: Clients decrypt using stored keys from `roomKeys` events.

---

