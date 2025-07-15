const express = require("express");
const auth = require("../middleware/auth");
const Room = require("../models/Room");
const Membership = require("../models/Membership");
const Message = require("../models/Message");
const User = require("../models/User");


module.exports = (io) => {
  const router = express.Router();

  // Get my rooms
  router.get("/", auth, async (req, res) => {
    const memberships = await Membership.find({ user: req.user._id, status: "accepted" }).populate("room");
    res.json(memberships);
  });

  // Create room
  router.post("/", auth, async (req, res) => {
    const { name, description, visibility } = req.body;

    if (!name) return res.status(400).json({ error: "Room name is required" });

    try {
      const ownedCount = await Room.countDocuments({ owner: req.user._id });
      if (ownedCount >= 24) {
        return res.status(400).json({ error: "You have reached the maximum limit of 24 rooms." });
      }

      const room = await Room.create({
        name: name.trim(),
        description: description?.trim() || "",
        visibility,
        owner: req.user._id,
      });

      await Membership.create({
        user: req.user._id,
        room: room._id,
        role: "admin",
        status: "accepted"
      });

      res.json(room);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Server error" });
    }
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
    const roomId = req.params.id;

    const membership = await Membership.findOne({ user: req.user._id, room: roomId, status: "pending" });
    if (!membership) return res.status(404).json({ error: "No pending invite" });

    membership.status = "accepted";
    membership.handledAt = new Date();
    membership.handledBy = req.user._id;
    await membership.save();

    res.json({ message: "You joined the room!" });
  });

  // Get room by ID
  router.get("/:id", auth, async (req, res) => {
    try {
      const room = await Room.findById(req.params.id)
        .populate("owner", "_id username email")
        .populate("participants", "_id username");

      if (!room) return res.status(404).json({ error: "Room not found" });

      res.json({
        _id: room._id,
        name: room.name,
        owner: room.owner,
        participants: room.participants,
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
    console.log(room);// or however you store members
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

  // Kick user
  router.post("/:roomId/kick/:userId", auth, async (req, res) => {
    const { roomId, userId } = req.params;

    const room = await Room.findById(roomId);
    if (!room) return res.status(404).json({ error: "Room not found" });

    if (!room.owner.equals(req.user._id)) {
      return res.status(403).json({ error: "Only the owner can kick users" });
    }
    
    // Remove membership
    await Membership.findOneAndDelete({ room: roomId, user: userId });

    // Remove user from participants array
    room.participants = room.participants.filter(
      (participantId) => participantId.toString() !== userId
    );

    await room.save();

    io.to(roomId).emit("userKicked", { userId });

    res.json({ message: "User removed from the room" });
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

    membership.status = "accepted";
    membership.handledAt = new Date();
    membership.handledBy = req.user._id;
    await membership.save();

    // Add user to room.participants if not already there
    if (!room.participants.includes(userId)) {
      room.participants.push(userId);
      await room.save();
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

    if (room.owner.toString() === userId.toString()) {
      // Owner leaves → transfer or delete
      const nextAdmin = await Membership.findOne({ room: roomId, user: { $ne: userId }, status: "accepted" });
      if (nextAdmin) {
        room.owner = nextAdmin.user;
        await room.save();

        await Membership.findOneAndDelete({ user: userId, room: roomId });
        await Membership.findOneAndUpdate({ user: nextAdmin.user, room: roomId }, { role: "admin" });

        return res.json({ message: `Ownership transferred to ${nextAdmin.user}` });
      } else {
        await room.deleteOne();
        await Membership.deleteMany({ room: roomId });
        return res.json({ message: "Room deleted (no members left)" });
      }
    } else {
      await Membership.findOneAndDelete({ user: userId, room: roomId });
      res.json({ message: "You left the room." });
    }
  });

  return router;
}
