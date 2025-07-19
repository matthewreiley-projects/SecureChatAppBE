const express = require("express");
const auth = require("../middleware/auth");
const Room = require("../models/Room");
const Membership = require("../models/Membership");
const Message = require("../models/Message");
const User = require("../models/User");
const crypto = require("crypto");
const { subtle } = require("crypto").webcrypto; 


module.exports = (io, roomUsers) => {
  const router = express.Router();

  async function rotateRoomKey(room) {
    const newSymmetricKey = crypto.randomBytes(32);
    const newSymmetricKeyB64 = newSymmetricKey.toString("base64");

    const encryptedKeysMap = new Map();

    for (const userId of room.participants) {
      const user = await User.findById(userId);
      if (!user?.publicKey) throw new Error(`User ${userId} has no public key`);

      const jwk = typeof user.publicKey === "string" ? JSON.parse(user.publicKey) : user.publicKey;
      jwk.key_ops = ["encrypt"];

      const publicKey = await subtle.importKey("jwk", jwk, { name: "RSA-OAEP", hash: "SHA-256" }, false, ["encrypt"]);
      const encryptedKeyBuffer = await subtle.encrypt({ name: "RSA-OAEP" }, publicKey, newSymmetricKey);

      encryptedKeysMap.set(userId.toString(), Buffer.from(encryptedKeyBuffer).toString("base64"));
    }

    room.currentKeyVersion += 1;
    room.keys.push({
      version: room.currentKeyVersion,
      key: newSymmetricKeyB64,
      encryptedKeys: Object.fromEntries(encryptedKeysMap),
    });

    await room.save();

    io.to(room._id.toString()).emit("roomKeyUpdated", {
      encryptedKeys: Object.fromEntries(encryptedKeysMap),
      keyVersion: room.currentKeyVersion,
      message: "Room keys rotated.",
    });
  }
  // Create Room
  router.post("/", auth, async (req, res) => {
    const { name, description, visibility } = req.body;
    if (!name) return res.status(400).json({ error: "Room name is required" });

    const owner = await User.findById(req.user._id);
    if (!owner?.publicKey) return res.status(400).json({ error: "Your public key is not set." });

    const symmetricKey = crypto.randomBytes(32);
    const symmetricKeyB64 = symmetricKey.toString("base64");

    const jwk = typeof owner.publicKey === "string" ? JSON.parse(owner.publicKey) : owner.publicKey;
    jwk.key_ops = ["encrypt"];

    const publicKey = await subtle.importKey("jwk", jwk, { name: "RSA-OAEP", hash: "SHA-256" }, false, ["encrypt"]);
    const encryptedKeyBuffer = await subtle.encrypt({ name: "RSA-OAEP" }, publicKey, symmetricKey);
    const encryptedKeyB64 = Buffer.from(encryptedKeyBuffer).toString("base64");

    const room = await Room.create({
      name: name.trim(),
      description: description?.trim() || "",
      visibility,
      owner: req.user._id,
      participants: [req.user._id],
      currentKeyVersion: 1,
      keys: [{
        version: 1,
        key: symmetricKeyB64,
        encryptedKeys: { [req.user._id]: encryptedKeyB64 },
      }],
    });

    await Membership.create({ user: req.user._id, room: room._id, role: "admin", status: "accepted" });

    res.json(room);
  });

  // Get my rooms
  router.get("/", auth, async (req, res) => {
    const memberships = await Membership.find({ user: req.user._id, status: "accepted" }).populate("room");
    res.json(memberships);
  });

  // My pending invites/requests
  router.get("/invites", auth, async (req, res) => {
    const invites = await Membership.find({ user: req.user._id, status: "pending" }).populate("room");
    res.json(invites);
  });

  // Search public rooms I’m not in
  router.get("/public/search", auth, async (req, res) => {
    const myRoomIds = await Membership.find({ user: req.user._id }).distinct("room");
    const rooms = await Room.find({
      visibility: "public",
      _id: { $nin: myRoomIds }
    }).populate("owner", "_id username");

    res.json(rooms);
  });

  // Invite user (owner/admin only)
  router.post("/:id/invite", auth, async (req, res) => {
    const roomId = req.params.id;
    const userId = req.body.userId;

    const room = await Room.findById(roomId);
    if (!room) return res.status(404).json({ error: "Room not found" });

    if (!room.owner.equals(req.user._id)) {
      return res.status(403).json({ error: "Only owner can invite" });
    }

    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ error: "User not found" });

    const existing = await Membership.findOne({ user: userId, room: roomId });
    if (existing) return res.status(400).json({ error: "User already in room or invited" });

    await Membership.create({
      user: userId,
      room: roomId,
      role: "member",
      status: "pending"
    });

    res.json({ message: `User ${user.username} invited` });
  });

  router.post("/invites/:id/accept", auth, async (req, res) => {
    console.log("accepting invite");
    const roomId = req.params.id;
    const userId = req.user._id;

    const membership = await Membership.findOne({ user: userId, room: roomId, status: "pending" });
    if (!membership) return res.status(404).json({ error: "No pending invite" });

    const room = await Room.findById(roomId);
    if (!room) return res.status(404).json({ error: "Room not found" });

    const user = await User.findById(userId);
    if (!user?.publicKey) return res.status(400).json({ error: "User has no public key" });

    membership.status = "accepted";
    await membership.save();

    if (!room.participants.includes(userId)) {
      room.participants.push(userId);
    }

    const jwk = typeof user.publicKey === "string" ? JSON.parse(user.publicKey) : user.publicKey;
    jwk.key_ops = ["encrypt"];

    const publicKey = await subtle.importKey(
      "jwk",
      jwk,
      { name: "RSA-OAEP", hash: "SHA-256" },
      false,
      ["encrypt"]
    );

    const currentKeyObj = room.keys.find(k => k.version === room.currentKeyVersion);
    if (!currentKeyObj) return res.status(500).json({ error: "Current key version not found in room" });

    const symmetricKey = Buffer.from(currentKeyObj.key, "base64");

    const encryptedKeyBuffer = await subtle.encrypt(
      { name: "RSA-OAEP" },
      publicKey,
      symmetricKey
    );

    const encryptedKeyB64 = Buffer.from(encryptedKeyBuffer).toString("base64");

    // 📝 Add the new encrypted key to the `encryptedKeys` map
    currentKeyObj.encryptedKeys.set(userId.toString(), encryptedKeyB64);

    // explicitly mark modified if needed
    currentKeyObj.markModified?.("encryptedKeys");

    await room.save();

    console.log(room);

    res.json({ message: "You joined the room!" });
  });

  // Get room by ID
  router.get("/:id", auth, async (req, res) => {
    try {
      const room = await Room.findById(req.params.id)
        .populate("owner", "_id username email")
        .populate("participants", "_id username");

      if (!room) return res.status(404).json({ error: "Room not found" });

      const userId = req.user._id.toString();

      const keys = room.keys
        .map(k => {
          const encKey = k.encryptedKeys.get(userId);
          if (!encKey) return null; // skip if no key for this user
          return {
            version: k.version,
            encryptedKey: encKey // note: singular
          };
        })
        .filter(k => k !== null);

      res.json({
        _id: room._id,
        name: room.name,
        owner: room.owner,
        participants: room.participants,
        currentKeyVersion: room.currentKeyVersion,
        keys // 👈 only contains keys for the current user
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Server error" });
    }
  });


  // Edit room
  router.put("/:id", auth, async (req, res) => {
    const { name, description } = req.body;

    if (!name) return res.status(400).json({ error: "Room name is required" });

    const updatedRoom = await Room.findByIdAndUpdate(
      req.params.id,
      { name: name.trim(), description: description?.trim() || "" },
      { new: true, runValidators: true }
    );

    if (!updatedRoom) return res.status(404).json({ error: "Room not found" });

    res.json({ message: "Room updated", room: updatedRoom });
  });

  router.get("/:id/messages", auth, async (req, res) => {
    const skip = parseInt(req.query.skip) || 0;
    const limit = parseInt(req.query.limit) || 20;

    const messages = await Message.find({ room: req.params.id })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate("user");

    res.json(messages.reverse());
  });

  // Request to join public room
  router.post("/:id/join/room", auth, async (req, res) => {
    const roomId = req.params.id;

    const room = await Room.findById(roomId);
    if (!room) return res.status(404).json({ error: "Room not found" });

    if (room.visibility !== "public") {
      return res.status(403).json({ error: "This room is not public" });
    }

    const membership = await Membership.findOne({ room: roomId, user: req.user._id });
    if (membership) {
      return res.status(400).json({ error: "Already a member or invited" });
    }

    await Membership.create({
      user: req.user._id,
      room: roomId,
      role: "member",
      status: "pending"
    });

    res.json({ message: "Request sent to join the room!" });
  });

  router.get("/:id/members/room", auth, async (req, res) => {
    const room = await Room.findById(req.params.id).populate("members"); 
    res.json(room.members.map(m => ({
      _id: m._id,
      username: m.username
    })));
  });

 // Decline invite
  router.post("/:id/decline/invites/user", auth, async (req, res) => {
    const roomId = req.params.id;

    const membership = await Membership.findOneAndDelete({
      user: req.user.id,
      room: roomId,
      status: "pending"
    });

    if (!membership) return res.status(404).json({ error: "No pending invite" });

    res.json({ message: "Invite declined" });
  });

  router.post("/:roomId/kick/:userId", auth, async (req, res) => {
    const { roomId, userId } = req.params;

    const room = await Room.findById(roomId);
    if (!room) return res.status(404).json({ error: "Room not found" });

    if (!room.owner.equals(req.user._id))
      return res.status(403).json({ error: "Only the owner can kick." });

    await Membership.findOneAndDelete({ room: roomId, user: userId });
    room.participants = room.participants.filter(pid => pid.toString() !== userId);
    await room.save();

    await rotateRoomKey(room);

    // 🧹 Remove from socket room and in-memory `roomUsers`
    const sockets = await io.fetchSockets();
    for (const socket of sockets) {
      if (socket.user?._id === userId) {
        socket.leave(roomId);

        // also remove from our roomUsers map
        const usersMap = roomUsers.get(roomId);
        if (usersMap) {
          usersMap.delete(userId);
        }

        // Optionally notify the user directly
        socket.emit("kicked", { roomId });
      }
    }

    // emit updated online users to everyone in the room
    const users = Array.from(roomUsers.get(roomId)?.values() || []);
    io.to(roomId).emit("onlineUsers", users);

    io.to(roomId).emit("userKicked", { userId });
    res.json({ message: "User kicked and keys rotated." });
  });

  // List all pending requests to join the room (owner/admin only)
  router.get("/:id/requests", auth, async (req, res) => {
    const roomId = req.params.id;

    const room = await Room.findById(roomId);
    if (!room) return res.status(404).json({ error: "Room not found" });

    if (!room.owner.equals(req.user._id)) {
      return res.status(403).json({ error: "Only the owner can view requests" });
    }

    const requests = await Membership.find({ room: roomId, status: "pending" }).populate("user", "_id username email");
    res.json(requests);
  });

  // Accept a pending request
  router.post("/:id/requests/:userId/accept", auth, async (req, res) => {
    const { id: roomId, userId } = req.params;

    const room = await Room.findById(roomId);
    if (!room) return res.status(404).json({ error: "Room not found" });

    if (!room.owner.equals(req.user._id)) {
      return res.status(403).json({ error: "Only the owner can accept requests" });
    }

    const membership = await Membership.findOne({ room: roomId, user: userId, status: "pending" });
    if (!membership) return res.status(404).json({ error: "Request not found" });

    const user = await User.findById(userId);
    if (!user?.publicKey) {
      return res.status(400).json({ error: "User does not have a public key" });
    }

    membership.status = "accepted";
    membership.handledAt = new Date();
    membership.handledBy = req.user._id;
    await membership.save();

    if (!room.participants.includes(userId)) {
      room.participants.push(userId);
    }

    // Encrypt the symmetric key for this user
    try {
      // 1. Import user’s public key
      const jwk =
        typeof user.publicKey === "string" ? JSON.parse(user.publicKey) : user.publicKey;

      const publicKey = await crypto.subtle.importKey(
        "jwk",
        jwk,
        { name: "RSA-OAEP", hash: "SHA-256" },
        false,
        ["encrypt"]
      );

      // 2. Get the room symmetric key (you must have stored it somewhere already!)
      // Assume it’s stored in `room.symmetricKeyBase64`
      const symmetricKey = Buffer.from(room.symmetricKeyBase64, "base64");

      // 3. Encrypt the symmetric key with user’s public key
      const encryptedKeyBuffer = await crypto.subtle.encrypt(
        { name: "RSA-OAEP" },
        publicKey,
        symmetricKey
      );

      const encryptedKeyBase64 = Buffer.from(encryptedKeyBuffer).toString("base64");

      // 4. Store in room.encryptedKeys map
      room.encryptedKeys.set(userId, encryptedKeyBase64);

      await room.save();
    } catch (err) {
      console.error("Failed to encrypt symmetric key:", err);
      return res.status(500).json({ error: "Failed to encrypt room key for user" });
    }

    const participants = await Membership.find({ room: roomId, status: "accepted" })
      .populate("user", "_id username");

    res.json({ message: "Request accepted", participants: participants.map(p => p.user) });
  });

  // Deny a pending request
  router.post("/:id/requests/:userId/deny", auth, async (req, res) => {
    const { id: roomId, userId } = req.params;

    const room = await Room.findById(roomId);
    if (!room) return res.status(404).json({ error: "Room not found" });

    if (!room.owner.equals(req.user._id)) {
      return res.status(403).json({ error: "Only the owner can deny requests" });
    }

    const membership = await Membership.findOneAndDelete({ room: roomId, user: userId, status: "pending" });
    if (!membership) return res.status(404).json({ error: "Request not found" });

    res.json({ message: "Request denied" });
  });

  // Leave room
  router.delete("/:id/leave", auth, async (req, res) => {
    const roomId = req.params.id;
    const userId = req.user._id;

    const room = await Room.findById(roomId);
    if (!room) return res.status(404).json({ error: "Room not found" });

    if (room.owner.equals(userId)) {
      const nextAdmin = await Membership.findOne({ room: roomId, user: { $ne: userId }, status: "accepted" });
      if (nextAdmin) {
        room.owner = nextAdmin.user;
        await Membership.findOneAndUpdate({ user: nextAdmin.user, room: roomId }, { role: "admin" });
      } else {
        await room.deleteOne();
        await Membership.deleteMany({ room: roomId });
        return res.json({ message: "Room deleted (no members left)" });
      }
    }

    await Membership.findOneAndDelete({ user: userId, room: roomId });
    room.participants = room.participants.filter(pid => pid.toString() !== userId);
    await room.save();

    await rotateRoomKey(room);

    res.json({ message: "You left the room." });
  });

  return router;
}
