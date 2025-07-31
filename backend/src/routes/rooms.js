const express = require("express");
const auth = require("../middleware/auth");              // Middleware to verify and authenticate user requests
const Room = require("../models/Room");                   // Mongoose model for chat rooms
const Membership = require("../models/Membership");       // Model tracking user's membership status in rooms
const Message = require("../models/Message");             // Model for chat messages inside rooms
const User = require("../models/User");                    // User model for user data, including keys
const crypto = require("crypto");                          // Node's crypto module for generating random bytes
const { subtle } = require("crypto").webcrypto;           // WebCrypto API from Node for RSA encryption/decryption

/**
 * Export a function which initializes this router with access to socket.io instance and in-memory roomUsers map
 * @param {SocketIO.Server} io - The socket.io server instance
 * @param {Map} roomUsers - A Map tracking which users are in which rooms (used for real-time events)
 */
module.exports = (io, roomUsers) => {
  const router = express.Router();

  /**
   * rotateRoomKey
   * Generate a new symmetric AES key for a room,
   * encrypt that key individually with each participant's RSA public key,
   * update the room's key versions and notify all connected clients in the room.
   * 
   * @param {Room} room - Mongoose Room document to rotate keys for
   */
  async function rotateRoomKey(room) {
    // Generate a new 256-bit (32 bytes) symmetric key for AES encryption
    const newSymmetricKey = crypto.randomBytes(32);
    const newSymmetricKeyB64 = newSymmetricKey.toString("base64"); // Base64 string for storage/reference

    const encryptedKeysMap = new Map(); // Map userId -> encrypted symmetric key for that user

    // Loop through each participant user ID in the room
    for (const userId of room.participants) {
      // Fetch user document to access their RSA public key
      const user = await User.findById(userId);
      if (!user?.publicKey) throw new Error(`User ${userId} has no public key`);

      // Parse user's RSA public key stored as JWK JSON (may be string or object)
      const jwk = typeof user.publicKey === "string" ? JSON.parse(user.publicKey) : user.publicKey;
      jwk.key_ops = ["encrypt"]; // Ensure key operation is set to "encrypt"

      // Import RSA public key into WebCrypto API for encryption usage
      const publicKey = await subtle.importKey(
        "jwk",                         // Key format
        jwk,                           // JWK key data
        { name: "RSA-OAEP", hash: "SHA-256" }, // Algorithm details
        false,                         // Not extractable
        ["encrypt"]                   // Allowed operation
      );

      // Encrypt the new symmetric AES key with this user's RSA public key
      const encryptedKeyBuffer = await subtle.encrypt(
        { name: "RSA-OAEP" },         // Encryption algorithm
        publicKey,                    // The RSA public key
        newSymmetricKey               // Data to encrypt (AES key)
      );

      // Store the encrypted symmetric key as base64 string in the map with userId key
      encryptedKeysMap.set(userId.toString(), Buffer.from(encryptedKeyBuffer).toString("base64"));
    }

    // Increment the room's current key version counter
    room.currentKeyVersion += 1;

    // Append the new key version record with raw symmetric key (server only) and encrypted keys map
    room.keys.push({
      version: room.currentKeyVersion,
      key: newSymmetricKeyB64,                     // Raw symmetric key in base64 (not sent to clients)
      encryptedKeys: Object.fromEntries(encryptedKeysMap),  // userId -> encrypted key mapping
    });

    // Save changes to the database
    await room.save();

    // Notify all socket clients in this room about the updated keys, sending encrypted keys and version
    io.to(room._id.toString()).emit("roomKeyUpdated", {
      encryptedKeys: Object.fromEntries(encryptedKeysMap),
      keyVersion: room.currentKeyVersion,
      message: "Room keys rotated.",
    });
  }

  /**
   * POST /
   * Create a new chat room.
   * Generates a new symmetric AES key for the room,
   * encrypts it using the owner's RSA public key,
   * and sets initial membership.
   */
  router.post("/", auth, async (req, res) => {
    const { name, description, visibility } = req.body;
    if (!name) return res.status(400).json({ error: "Room name is required" });

    // Get current user as owner from the auth middleware
    const owner = await User.findById(req.user._id);
    if (!owner?.publicKey) return res.status(400).json({ error: "Your public key is not set." });

    // Generate symmetric AES key for the room
    const symmetricKey = crypto.randomBytes(32);
    const symmetricKeyB64 = symmetricKey.toString("base64");

    // Parse owner's RSA public key (JWK format) for encryption
    const jwk = typeof owner.publicKey === "string" ? JSON.parse(owner.publicKey) : owner.publicKey;
    jwk.key_ops = ["encrypt"]; // Set usage

    // Import RSA public key to WebCrypto
    const publicKey = await subtle.importKey(
      "jwk",
      jwk,
      { name: "RSA-OAEP", hash: "SHA-256" },
      false,
      ["encrypt"]
    );

    // Encrypt symmetric AES key with owner's RSA public key
    const encryptedKeyBuffer = await subtle.encrypt({ name: "RSA-OAEP" }, publicKey, symmetricKey);
    const encryptedKeyB64 = Buffer.from(encryptedKeyBuffer).toString("base64");

    // Create and save new Room document
    const room = await Room.create({
      name: name.trim(),
      description: description?.trim() || "",
      visibility,
      owner: req.user._id,
      participants: [req.user._id],       // Owner is initial participant
      currentKeyVersion: 1,               // Start at key version 1
      keys: [{
        version: 1,
        key: symmetricKeyB64,              // Server stores raw key (not shared)
        encryptedKeys: { [req.user._id]: encryptedKeyB64 }, // Encrypted key only for owner initially
      }],
    });

    // Create membership record marking owner as admin with accepted status
    await Membership.create({ user: req.user._id, room: room._id, role: "admin", status: "accepted" });

    // Return newly created room info
    res.json(room);
  });

  /**
   * GET /
   * Retrieve all rooms where the authenticated user is an accepted member.
   */
  router.get("/", auth, async (req, res) => {
    // Find memberships with status 'accepted' for this user, populate room info
    const memberships = await Membership.find({ user: req.user._id, status: "accepted" }).populate("room");
    res.json(memberships);
  });

  /**
   * GET /invites
   * Get all pending room invitations or join requests for the current user.
   */
  router.get("/invites", auth, async (req, res) => {
    // Find pending memberships for user (invites or requests)
    const invites = await Membership.find({ user: req.user._id, status: "pending" }).populate("room");
    res.json(invites);
  });

  /**
   * GET /public/search
   * Search all public rooms that the user is not a member or invited to.
   */
  router.get("/public/search", auth, async (req, res) => {
    // Find all room IDs the user is already a member of or invited to
    const myRoomIds = await Membership.find({ user: req.user._id }).distinct("room");

    // Query public rooms excluding those IDs
    const rooms = await Room.find({
      visibility: "public",
      _id: { $nin: myRoomIds }
    }).populate("owner", "_id username");

    res.json(rooms);
  });

  /**
   * POST /:id/invite
   * Invite another user to join the room.
   * Only the room owner can send invites.
   */
  router.post("/:id/invite", auth, async (req, res) => {
    const roomId = req.params.id;
    const userId = req.body.userId;

    // Get the room to invite into
    const room = await Room.findById(roomId);
    if (!room) return res.status(404).json({ error: "Room not found" });

    // Only allow owner to invite
    if (!room.owner.equals(req.user._id)) {
      return res.status(403).json({ error: "Only owner can invite" });
    }

    // Check if the user to invite exists
    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ error: "User not found" });

    // Ensure user isn't already a member or invited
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
   * Accept an invite to join a room.
   * Encrypt the current room symmetric key for the new participant.
   */
  router.post("/invites/:id/accept", auth, async (req, res) => {
    const roomId = req.params.id;
    const userId = req.user._id;

    // Find pending invite for the user in the specified room
    const membership = await Membership.findOne({ user: userId, room: roomId, status: "pending" });
    if (!membership) return res.status(404).json({ error: "No pending invite" });

    // Fetch room and user info
    const room = await Room.findById(roomId);
    if (!room) return res.status(404).json({ error: "Room not found" });

    const user = await User.findById(userId);
    if (!user?.publicKey) return res.status(400).json({ error: "User has no public key" });

    // Update membership status to accepted
    membership.status = "accepted";
    await membership.save();

    // Add user to participants array if not present already
    if (!room.participants.includes(userId)) {
      room.participants.push(userId);
    }

    // Prepare user's RSA public key for encryption
    const jwk = typeof user.publicKey === "string" ? JSON.parse(user.publicKey) : user.publicKey;
    jwk.key_ops = ["encrypt"];

    const publicKey = await subtle.importKey(
      "jwk",
      jwk,
      { name: "RSA-OAEP", hash: "SHA-256" },
      false,
      ["encrypt"]
    );

    // Find the current symmetric key object based on room's currentKeyVersion
    const currentKeyObj = room.keys.find(k => k.version === room.currentKeyVersion);
    if (!currentKeyObj) return res.status(500).json({ error: "Current key version not found in room" });

    // Decode symmetric AES key from base64 to buffer
    const symmetricKey = Buffer.from(currentKeyObj.key, "base64");

    try {
      // Encrypt symmetric key with the new user's RSA public key
      const encryptedKeyBuffer = await subtle.encrypt(
        { name: "RSA-OAEP" },
        publicKey,
        symmetricKey
      );

      // Convert encrypted key to base64 string
      const encryptedKeyB64 = Buffer.from(encryptedKeyBuffer).toString("base64");

      // Add this encrypted key to the current key's encryptedKeys object for this user
      currentKeyObj.encryptedKeys[userId.toString()] = encryptedKeyB64;

      // Save room changes to database
      await room.save();

      // Rotate the room key (generates a new symmetric key for all users)
      await rotateRoomKey(room);

      res.json({ message: "You joined the room!" });
    } catch(err) {
      console.log(err);
      res.status(500).json({ error: "Failed to encrypt room key for user" });
    }
  });

  /**
   * GET /:id
   * Retrieve detailed information about a specific room,
   * including keys encrypted specifically for the requesting user.
   */
  router.get("/:id", auth, async (req, res) => {
    try {
      // Fetch room by ID, populate owner and participants info
      const room = await Room.findById(req.params.id)
        .populate("owner", "_id username email")
        .populate("participants", "_id username");

      if (!room) return res.status(404).json({ error: "Room not found" });

      const userId = req.user._id.toString();

      // Check if user is owner or participant
      const isOwner = room.owner?._id?.toString() === userId;
      const isParticipant = room.participants.some(p => p._id.toString() === userId);

      if (!isOwner && !isParticipant) {
        return res.status(403).json({ error: "Access denied: not a room member" });
      }

      // Filter keys to only those encrypted for the requesting user
      const keys = room.keys
        .map(k => {
          const encKey = k.encryptedKeys[userId];
          if (!encKey) return null;
          return {
            version: k.version,
            encryptedKey: encKey
          };
        })
        .filter(k => k !== null); // Remove keys user doesn't have access to

      // Respond with room details and user's encrypted keys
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
   * Update room details such as name and description.
   */
  router.put("/:id", auth, async (req, res) => {
    const { name, description } = req.body;

    if (!name) return res.status(400).json({ error: "Room name is required" });

    // Update room with new details, return updated document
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
   * Retrieve paginated messages from a room.
   * Supports skip and limit query params for pagination.
   */
  router.get("/:id/messages", auth, async (req, res) => {
    const skip = parseInt(req.query.skip) || 0;
    const limit = parseInt(req.query.limit) || 20;

    // Find messages in the room, newest first, apply skip and limit, populate user info
    const messages = await Message.find({ room: req.params.id })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate("user");

    // Reverse to return oldest first (makes chat display chronological)
    res.json(messages.reverse());
  });

  /**
   * POST /:id/join/room
   * Send a request to join a public room.
   * Creates a pending membership request.
   */
  router.post("/:id/join/room", auth, async (req, res) => {
    const roomId = req.params.id;

    // Fetch the room to join
    const room = await Room.findById(roomId);
    if (!room) return res.status(404).json({ error: "Room not found" });

    // Only public rooms can be joined via request
    if (room.visibility !== "public") {
      return res.status(403).json({ error: "This room is not public" });
    }

    // Check if user is already member or invited
    const membership = await Membership.findOne({ room: roomId, user: req.user._id });
    if (membership) {
      return res.status(400).json({ error: "Already a member or invited" });
    }

    // Create a pending membership request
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
   * Get a list of members in the room with minimal info.
   */
  router.get("/:id/members/room", auth, async (req, res) => {
    // Fetch room and populate members
    const room = await Room.findById(req.params.id).populate("members");
    // Return array of members with just _id and username
    res.json(room.members.map(m => ({
      _id: m._id,
      username: m.username
    })));
  });

  /**
   * POST /:id/decline/invites/user
   * Decline a pending invite to a room for the current user.
   */
  router.post("/:id/decline/invites/user", auth, async (req, res) => {
    const roomId = req.params.id;

    // Find and delete pending membership invite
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
   * Kick a user out of a room (only the owner can do this).
   * After removal, rotate encryption keys and notify via sockets.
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
   * List all pending join requests to a room (accessible only by the room owner)
   */
  router.get("/:id/requests", auth, async (req, res) => {
    const roomId = req.params.id;

    // Find the room by ID
    const room = await Room.findById(roomId);
    if (!room) return res.status(404).json({ error: "Room not found" });

    // Only the owner of the room can view join requests
    if (!room.owner.equals(req.user._id)) {
      return res.status(403).json({ error: "Only the owner can view requests" });
    }

    // Find all pending membership requests for this room and populate user info (id, username, email)
    const requests = await Membership.find({ room: roomId, status: "pending" }).populate("user", "_id username email");

    // Return the list of pending requests
    res.json(requests);
  });

  /**
   * POST /:id/requests/:userId/accept
   * Accept a pending request to join a room.
   * Encrypt the room's symmetric key with the new user's public key,
   * add them as a participant, and update membership status.
   */
  router.post("/:id/requests/:userId/accept", auth, async (req, res) => {
    const { id: roomId, userId } = req.params;

    // Find the room by ID
    const room = await Room.findById(roomId);
    if (!room) return res.status(404).json({ error: "Room not found" });

    // Only the room owner can accept join requests
    if (!room.owner.equals(req.user._id)) {
      return res.status(403).json({ error: "Only the owner can accept requests" });
    }

    // Find the pending membership request for this user in the room
    const membership = await Membership.findOne({ room: roomId, user: userId, status: "pending" });
    if (!membership) return res.status(404).json({ error: "Request not found" });

    // Find the user requesting to join
    const user = await User.findById(userId);
    if (!user?.publicKey) {
      // User must have a public RSA key to encrypt the room key for them
      return res.status(400).json({ error: "User does not have a public key" });
    }

    // Update membership status to accepted, record who handled it and when
    membership.status = "accepted";
    membership.handledAt = new Date();
    membership.handledBy = req.user._id;
    await membership.save();

    // Add user to the participants list if not already there
    if (!room.participants.includes(userId)) {
      room.participants.push(userId);
    }

    try {
      // Parse user's RSA public key (stored as JWK JSON string or object)
      const jwk = typeof user.publicKey === "string" ? JSON.parse(user.publicKey) : user.publicKey;

      // Import the public key using WebCrypto API for RSA-OAEP encryption
      const publicKey = await crypto.subtle.importKey(
        "jwk",
        jwk,
        { name: "RSA-OAEP", hash: "SHA-256" },
        false,
        ["encrypt"]
      );

      // IMPORTANT:
      // This assumes your room document has a property `symmetricKeyBase64` containing
      // the current symmetric AES key of the room in base64 format.
      // Adjust this if your data model is different.
      const symmetricKey = Buffer.from(room.symmetricKeyBase64, "base64");

      // Encrypt the symmetric key with the user's RSA public key
      const encryptedKeyBuffer = await crypto.subtle.encrypt(
        { name: "RSA-OAEP" },
        publicKey,
        symmetricKey
      );

      // Convert encrypted key to base64 string for storage
      const encryptedKeyBase64 = Buffer.from(encryptedKeyBuffer).toString("base64");

      // Save the encrypted symmetric key for the user in the room document
      // Assuming room.encryptedKeys is a Map or object storing keys by userId
      room.encryptedKeys.set(userId, encryptedKeyBase64);

      // Save room changes
      await room.save();
    } catch (err) {
      // Log error and return 500 if encryption fails
      console.error("Failed to encrypt symmetric key:", err);
      return res.status(500).json({ error: "Failed to encrypt room key for user" });
    }

    // Fetch updated list of accepted participants for the room with user info
    const participants = await Membership.find({ room: roomId, status: "accepted" })
      .populate("user", "_id username");

    // Respond with confirmation and the updated participant list
    res.json({ message: "Request accepted", participants: participants.map(p => p.user) });
  });

  /**
   * POST /:id/requests/:userId/deny
   * Deny a pending request to join the room (only room owner can deny)
   */
  router.post("/:id/requests/:userId/deny", auth, async (req, res) => {
    const { id: roomId, userId } = req.params;

    // Find the room by ID
    const room = await Room.findById(roomId);
    if (!room) return res.status(404).json({ error: "Room not found" });

    // Only the owner can deny join requests
    if (!room.owner.equals(req.user._id)) {
      return res.status(403).json({ error: "Only the owner can deny requests" });
    }

    // Delete the pending membership request if it exists
    const membership = await Membership.findOneAndDelete({ room: roomId, user: userId, status: "pending" });
    if (!membership) return res.status(404).json({ error: "Request not found" });

    // Confirm denial
    res.json({ message: "Request denied" });
  });

  /**
   * DELETE /:id/leave
   * Allows a user to leave a room.
   * If the owner leaves, reassign ownership or delete the room if no members remain.
   * Rotates the room's encryption keys after the user leaves.
   */
  router.delete("/:id/leave", auth, async (req, res) => {
    const roomId = req.params.id;
    const userId = req.user._id;

    // Find the room by ID
    const room = await Room.findById(roomId);
    if (!room) return res.status(404).json({ error: "Room not found" });

    // If the owner leaves, handle ownership transfer or room deletion
    if (room.owner.equals(userId)) {
      // Find next eligible member to assign as admin (not the current owner, and accepted)
      const nextAdmin = await Membership.findOne({ room: roomId, user: { $ne: userId }, status: "accepted" });
      if (nextAdmin) {
        // Assign new owner to next admin candidate
        room.owner = nextAdmin.user;

        // Update their membership role to admin
        await Membership.findOneAndUpdate({ user: nextAdmin.user, room: roomId }, { role: "admin" });
      } else {
        // No other members left - delete room and all memberships
        await room.deleteOne();
        await Membership.deleteMany({ room: roomId });

        // Inform user that room was deleted
        return res.json({ message: "Room deleted (no members left)" });
      }
    }

    // Remove the user’s membership from the room
    await Membership.findOneAndDelete({ user: userId, room: roomId });

    // Remove the user from the room's participant list
    room.participants = room.participants.filter(pid => pid.toString() !== userId);

    // Save changes to the room document
    await room.save();

    // Rotate the encryption keys to exclude the user who left
    await rotateRoomKey(room);

    // Respond with confirmation message
    res.json({ message: "You left the room." });
  });

  return router;
}