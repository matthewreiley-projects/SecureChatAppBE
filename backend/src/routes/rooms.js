const express = require("express");
const auth = require("../middleware/auth");              // Middleware to authenticate requests
const Room = require("../models/Room");                   // Room model (MongoDB)
const Membership = require("../models/Membership");       // Membership model tracks users in rooms
const Message = require("../models/Message");             // Messages in rooms
const User = require("../models/User");                    // User model
const crypto = require("crypto");                          // Node crypto for key generation
const { subtle } = require("crypto").webcrypto;           // WebCrypto API for RSA encryption

// Export a function that takes the socket.io instance and a map of roomUsers
module.exports = (io, roomUsers) => {
  const router = express.Router();

  /**
   * rotateRoomKey:
   * Generate a new symmetric key for the room,
   * encrypt it individually for each participant using their public RSA key,
   * store the new key version in the room,
   * save it, and notify clients via socket.io.
   */
  async function rotateRoomKey(room) {
    // Generate a new random 32-byte symmetric key (AES-256)
    const newSymmetricKey = crypto.randomBytes(32);
    const newSymmetricKeyB64 = newSymmetricKey.toString("base64");

    const encryptedKeysMap = new Map();

    // For each participant, encrypt the symmetric key with their RSA public key
    for (const userId of room.participants) {
      const user = await User.findById(userId);
      if (!user?.publicKey) throw new Error(`User ${userId} has no public key`);

      // Public key stored as JWK JSON string or object; parse if string
      const jwk = typeof user.publicKey === "string" ? JSON.parse(user.publicKey) : user.publicKey;
      jwk.key_ops = ["encrypt"]; // Ensure key usage is set to encrypt

      // Import user's RSA public key for encryption
      const publicKey = await subtle.importKey(
        "jwk",
        jwk,
        { name: "RSA-OAEP", hash: "SHA-256" },
        false,
        ["encrypt"]
      );

      // Encrypt the new symmetric key with the user's RSA public key
      const encryptedKeyBuffer = await subtle.encrypt(
        { name: "RSA-OAEP" },
        publicKey,
        newSymmetricKey
      );

      // Store encrypted key base64 encoded mapped by user ID
      encryptedKeysMap.set(userId.toString(), Buffer.from(encryptedKeyBuffer).toString("base64"));
    }

    // Increment the room's current key version and append the new key data
    room.currentKeyVersion += 1;
    room.keys.push({
      version: room.currentKeyVersion,
      key: newSymmetricKeyB64,                     // Store symmetric key base64 (for server reference only)
      encryptedKeys: Object.fromEntries(encryptedKeysMap),  // Map userId -> encrypted key
    });

    // Save updated room keys
    await room.save();

    // Notify all clients in the room that keys have rotated, sending encrypted keys and version
    io.to(room._id.toString()).emit("roomKeyUpdated", {
      encryptedKeys: Object.fromEntries(encryptedKeysMap),
      keyVersion: room.currentKeyVersion,
      message: "Room keys rotated.",
    });
  }

  /**
   * POST /
   * Create a new room with a generated symmetric key.
   * The owner's public RSA key is used to encrypt the symmetric key for them.
   */
  router.post("/", auth, async (req, res) => {
    const { name, description, visibility } = req.body;
    if (!name) return res.status(400).json({ error: "Room name is required" });

    // Find the user creating the room
    const owner = await User.findById(req.user._id);
    if (!owner?.publicKey) return res.status(400).json({ error: "Your public key is not set." });

    // Generate a symmetric AES key for the room
    const symmetricKey = crypto.randomBytes(32);
    const symmetricKeyB64 = symmetricKey.toString("base64");

    // Parse and prepare the owner's RSA public key for encryption
    const jwk = typeof owner.publicKey === "string" ? JSON.parse(owner.publicKey) : owner.publicKey;
    jwk.key_ops = ["encrypt"];

    const publicKey = await subtle.importKey(
      "jwk",
      jwk,
      { name: "RSA-OAEP", hash: "SHA-256" },
      false,
      ["encrypt"]
    );

    // Encrypt the symmetric key for the owner
    const encryptedKeyBuffer = await subtle.encrypt({ name: "RSA-OAEP" }, publicKey, symmetricKey);
    const encryptedKeyB64 = Buffer.from(encryptedKeyBuffer).toString("base64");

    // Create the room document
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
        encryptedKeys: { [req.user._id]: encryptedKeyB64 }, // encrypted symmetric key for owner only
      }],
    });

    // Create membership linking the owner as admin
    await Membership.create({ user: req.user._id, room: room._id, role: "admin", status: "accepted" });

    res.json(room);
  });

  /**
   * GET /
   * Get all rooms the authenticated user is a member of (accepted memberships).
   */
  router.get("/", auth, async (req, res) => {
    const memberships = await Membership.find({ user: req.user._id, status: "accepted" }).populate("room");
    res.json(memberships);
  });

  /**
   * GET /invites
   * Get all pending invites or requests for the user.
   */
  router.get("/invites", auth, async (req, res) => {
    const invites = await Membership.find({ user: req.user._id, status: "pending" }).populate("room");
    res.json(invites);
  });

  /**
   * GET /public/search
   * Search public rooms where user is not already a member.
   */
  router.get("/public/search", auth, async (req, res) => {
    // Find IDs of rooms user is already in or invited to
    const myRoomIds = await Membership.find({ user: req.user._id }).distinct("room");

    // Find public rooms excluding those user is already part of
    const rooms = await Room.find({
      visibility: "public",
      _id: { $nin: myRoomIds }
    }).populate("owner", "_id username");

    res.json(rooms);
  });

  /**
   * POST /:id/invite
   * Invite a user to a room. Only the room owner can invite.
   */
  router.post("/:id/invite", auth, async (req, res) => {
    const roomId = req.params.id;
    const userId = req.body.userId;

    const room = await Room.findById(roomId);
    if (!room) return res.status(404).json({ error: "Room not found" });

    // Only owner can invite
    if (!room.owner.equals(req.user._id)) {
      return res.status(403).json({ error: "Only owner can invite" });
    }

    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ error: "User not found" });

    const existing = await Membership.findOne({ user: userId, room: roomId });
    if (existing) return res.status(400).json({ error: "User already in room or invited" });

    // Create pending membership invite
    await Membership.create({
      user: userId,
      room: roomId,
      role: "member",
      status: "pending"
    });

    res.json({ message: `User ${user.username} invited` });
  });

  /**
   * POST /invites/:id/accept
   * User accepts an invite to join a room.
   * Encrypt room key for the new user and add them as participant.
   */
  router.post("/invites/:id/accept", auth, async (req, res) => {
    const roomId = req.params.id;
    const userId = req.user._id;


    // Check pending invite exists
    const membership = await Membership.findOne({ user: userId, room: roomId, status: "pending" });
    if (!membership) return res.status(404).json({ error: "No pending invite" });

    const room = await Room.findById(roomId);
    if (!room) return res.status(404).json({ error: "Room not found" });

    const user = await User.findById(userId);
    if (!user?.publicKey) return res.status(400).json({ error: "User has no public key" });

    membership.status = "accepted";
    await membership.save();

    // Add user to participants if not already present
    if (!room.participants.includes(userId)) {
      room.participants.push(userId);
    }

    // Encrypt the current symmetric room key for the new user
    const jwk = typeof user.publicKey === "string" ? JSON.parse(user.publicKey) : user.publicKey;
    jwk.key_ops = ["encrypt"];

    const publicKey = await subtle.importKey(
      "jwk",
      jwk,
      { name: "RSA-OAEP", hash: "SHA-256" },
      false,
      ["encrypt"]
    );

    // Find the current symmetric key object by version
    const currentKeyObj = room.keys.find(k => k.version === room.currentKeyVersion);
    if (!currentKeyObj) return res.status(500).json({ error: "Current key version not found in room" });

    const symmetricKey = Buffer.from(currentKeyObj.key, "base64");
    try {
      const encryptedKeyBuffer = await subtle.encrypt(
        { name: "RSA-OAEP" },
        publicKey,
        symmetricKey
      );
          
      const encryptedKeyB64 = Buffer.from(encryptedKeyBuffer).toString("base64");

      // Add the encrypted key for this user in the current key object
      // Note: keys.encryptedKeys is a plain object, so update directly
      currentKeyObj.encryptedKeys[userId.toString()] = encryptedKeyB64;

      await room.save();

      await rotateRoomKey(room);

      res.json({ message: "You joined the room!" });
    } catch(err) {
      console.log(err)
    }
  });

  router.get("/:id", auth, async (req, res) => {
    try {
      const room = await Room.findById(req.params.id)
        .populate("owner", "_id username email")
        .populate("participants", "_id username");

      if (!room) return res.status(404).json({ error: "Room not found" });

      const userId = req.user._id.toString();

      const isOwner = room.owner?._id?.toString() === userId;
      const isParticipant = room.participants.some(p => p._id.toString() === userId);

      if (!isOwner && !isParticipant) {
        return res.status(403).json({ error: "Access denied: not a room member" });
      }

      const keys = room.keys
        .map(k => {
          const encKey = k.encryptedKeys[userId];
          if (!encKey) return null;
          return {
            version: k.version,
            encryptedKey: encKey
          };
        })
        .filter(k => k !== null);

      res.json({
        _id: room._id,
        name: room.name,
        owner: room.owner,
        participants: room.participants,
        currentKeyVersion: room.currentKeyVersion,
        keys
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Server error" });
    }
  });


  /**
   * PUT /:id
   * Edit room details (name, description)
   */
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

  /**
   * GET /:id/messages
   * Get paginated messages for a room, sorted from newest to oldest
   */
  router.get("/:id/messages", auth, async (req, res) => {
    const skip = parseInt(req.query.skip) || 0;
    const limit = parseInt(req.query.limit) || 20;

    const messages = await Message.find({ room: req.params.id })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate("user");

    // Reverse so oldest messages appear first in the response
    res.json(messages.reverse());
  });

  /**
   * POST /:id/join/room
   * Request to join a public room (creates pending membership)
   */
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

  /**
   * GET /:id/members/room
   * Get list of members in a room (minimal info)
   */
  router.get("/:id/members/room", auth, async (req, res) => {
    const room = await Room.findById(req.params.id).populate("members"); 
    res.json(room.members.map(m => ({
      _id: m._id,
      username: m.username
    })));
  });

  /**
   * POST /:id/decline/invites/user
   * Decline a pending invite for the current user
   */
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

  /**
   * POST /:roomId/kick/:userId
   * Kick a user from the room (owner only), rotate keys, and notify via sockets
   */
  router.post("/:roomId/kick/:userId", auth, async (req, res) => {
    const { roomId, userId } = req.params;

    const room = await Room.findById(roomId);
    if (!room) return res.status(404).json({ error: "Room not found" });

    if (!room.owner.equals(req.user._id))
      return res.status(403).json({ error: "Only the owner can kick." });

    // Remove membership and participant from room
    await Membership.findOneAndDelete({ room: roomId, user: userId });
    room.participants = room.participants.filter(pid => pid.toString() !== userId);
    await room.save();

    // Rotate encryption keys after user removal
    await rotateRoomKey(room);

    // Remove user socket from room and update in-memory roomUsers map
    const sockets = await io.fetchSockets();
    for (const socket of sockets) {
      if (socket.user?._id?.toString() === userId.toString()) {
        socket.leave(roomId);

        const usersMap = roomUsers.get(roomId);
        if (usersMap) {
          usersMap.delete(userId);
        }

        socket.emit("youAreKicked", { roomId });
      }
    }
    console.log("UserID: " + userId)
    // Emit updated online users list and user kicked event
    const users = Array.from(roomUsers.get(roomId)?.values() || []);
    io.to(roomId).emit("userKicked", { userId: "fuck you" });
    io.to(roomId).emit("onlineUsers", users);
    

    res.json({ message: "User kicked and keys rotated." });
  });

  /**
   * GET /:id/requests
   * List all pending join requests to a room (owner/admin only)
   */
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

  /**
   * POST /:id/requests/:userId/accept
   * Accept a pending request to join a room, encrypt keys, add participant
   */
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

    // Encrypt the symmetric room key for the accepted user
    try {
      const jwk = typeof user.publicKey === "string" ? JSON.parse(user.publicKey) : user.publicKey;

      const publicKey = await crypto.subtle.importKey(
        "jwk",
        jwk,
        { name: "RSA-OAEP", hash: "SHA-256" },
        false,
        ["encrypt"]
      );

      // **Note:** The following assumes room.symmetricKeyBase64 exists and contains the room's symmetric key.
      // If your model stores symmetric keys differently, adjust accordingly.
      const symmetricKey = Buffer.from(room.symmetricKeyBase64, "base64");

      const encryptedKeyBuffer = await crypto.subtle.encrypt(
        { name: "RSA-OAEP" },
        publicKey,
        symmetricKey
      );

      const encryptedKeyBase64 = Buffer.from(encryptedKeyBuffer).toString("base64");

      room.encryptedKeys.set(userId, encryptedKeyBase64);

      await room.save();
    } catch (err) {
      console.error("Failed to encrypt symmetric key:", err);
      return res.status(500).json({ error: "Failed to encrypt room key for user" });
    }

    // Return updated participant list
    const participants = await Membership.find({ room: roomId, status: "accepted" })
      .populate("user", "_id username");

    res.json({ message: "Request accepted", participants: participants.map(p => p.user) });
  });

  /**
   * POST /:id/requests/:userId/deny
   * Deny a pending request to join the room (owner only)
   */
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

  /**
   * DELETE /:id/leave
   * Leave the room. If owner leaves, assign new owner or delete room if no members left.
   * Rotate keys after user leaves.
   */
  router.delete("/:id/leave", auth, async (req, res) => {
    const roomId = req.params.id;
    const userId = req.user._id;

    const room = await Room.findById(roomId);
    if (!room) return res.status(404).json({ error: "Room not found" });

    if (room.owner.equals(userId)) {
      // Owner leaving: assign new admin if possible, else delete room and memberships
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

    // Remove user membership and participant list
    await Membership.findOneAndDelete({ user: userId, room: roomId });
    room.participants = room.participants.filter(pid => pid.toString() !== userId);
    await room.save();

    // Rotate room keys to exclude the user who left
    await rotateRoomKey(room);

    res.json({ message: "You left the room." });
  });

  return router;
}
