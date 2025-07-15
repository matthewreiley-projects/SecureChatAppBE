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
    const memberships = await Membership.find({ user: req.user._id, pending: false }).populate("room");
    res.json(memberships);
  });

  // Create room
  router.post("/", auth, async (req, res) => {
    const { name, description, visibility } = req.body;

    if (!name) {
      return res.status(400).json({ error: "Room name is required" });
    }

    try {
      // count rooms owned by this user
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
      });

      res.json(room);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Server error" });
    }
  });



  router.get("/invites", auth, async (req, res) => {
    const invites = await Membership.find({ user: req.user._id, pending: true }).populate("room");
    res.json(invites);
  });

  // Get all public rooms the user is NOT a member of
  router.get("/public/search", auth, async (req, res) => {
    const myRoomIds = await Membership.find({ user: req.user._id }).distinct("room");
    const rooms = await Room.find({
      visibility: "public",
      _id: { $nin: myRoomIds }
    }).populate("owner", "_id username");

    res.json(rooms);
  });


  // Invite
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

    const membership = await Membership.findOne({ user: user._id, room: roomId });
    if (membership) return res.status(400).json({ error: "User already in room or invited" });

    await Membership.create({
      user: user._id,
      room: roomId,
      role: "member",
      pending: true
    });

    res.json({ message: `User ${user.username} invited` });
  });

  router.post("/invites/:id/accept", auth, async (req, res) => {
    const roomId = req.params.id;

    const membership = await Membership.findOne({
      user: req.user._id,
      room: roomId,
      pending: true
    });

    if (!membership) return res.status(404).json({ error: "No pending invite" });

    membership.pending = false;
    await membership.save();

      // 🔷 Add the user to room participants if not already there
    const room = await Room.findById(roomId);
    if (!room) {
      return res.status(404).json({ error: "Room not found" });
    }

    // only push if they’re not already in the list
    if (!room.participants.some(p => p.equals(req.user._id))) {
      room.participants.push(req.user._id);
      await room.save();
    }

    res.json({ message: "You joined the room!" });
  });

  // Get Room by ID
  router.get("/:id", auth, async (req, res) => {
    try {
      const room = await Room.findById(req.params.id)
        .populate("owner", "_id username email") // pick desired fields
        .populate("participants", "_id username email");

      if (!room) {
        return res.status(404).json({ error: "Room not found" });
      }

      res.json({
        _id: room._id,
        name: room.name,
        owner: room.owner,             // now populated
        participants: room.participants, // now populated
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Server error" });
    }
  });

  // Edit Room
  router.put("/:id", auth, async (req, res) => {
    const { name, description } = req.body;

    if (!name) {
      return res.status(400).json({ error: "Room name is required" });
    }

    try {
      const updatedRoom = await Room.findByIdAndUpdate(
        req.params.id,
        { name: name.trim(), description: description?.trim() || "" },
        { new: true, runValidators: true }
      );

      if (!updatedRoom) {
        return res.status(404).json({ error: "Room not found" });
      }

      res.json({ message: "Room updated", room: updatedRoom });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Server error" });
    }
  });

  // GET /api/rooms/:id/messages?skip=0&limit=20
  router.get("/:id/messages", auth, async (req, res) => {
    const skip = parseInt(req.query.skip) || 0;
    const limit = parseInt(req.query.limit) || 20;

    const messages = await Message.find({ room: req.params.id })
      .sort({ createdAt: -1 })      // newest first
      .skip(skip)
      .limit(limit)
      .populate("user");

    res.json(messages.reverse()); // oldest first so chat flows downward
  });

  router.post("/:id/join/room", auth, async (req, res) => {
    const roomId = req.params.id;

    const room = await Room.findById(roomId);
    if (!room) return res.status(404).json({ error: "Room not found" });

    if (room.visibility !== "public") {
      return res.status(403).json({ error: "This room is not public" });
    }

    // Check if already a member
    const membership = await Membership.findOne({ room: roomId, user: req.user._id });
    if (membership) {
      return res.status(400).json({ error: "Already a member or invited" });
    }

    await Membership.create({ user: req.user._id, room: roomId, role: "member", pending: true });
    room.participants.push(req.user._id);
    await room.save();

    res.json({ message: "Joined the room!" });
  });

  router.get("/:id/members/room", auth, async (req, res) => {
    const room = await Room.findById(req.params.id).populate("members"); 
    console.log(room);// or however you store members
    res.json(room.members.map(m => ({
      _id: m._id,
      username: m.username
    })));
  });


  router.post("/:id/decline/invites/user", auth, async (req, res) => {
    const roomId = req.params.id;

    const membership = await Membership.findOneAndDelete({
      user: req.user.id,
      room: roomId,
      pending: true
    });

    if (!membership) return res.status(404).json({ error: "No pending invite" });

    res.json({ message: "Invite declined" });
  });

  router.post("/:roomId/kick/:userId", auth, async (req, res) => {
    const { roomId, userId } = req.params;

    const room = await Room.findById(roomId);
    if (!room) return res.status(404).json({ error: "Room not found" });

    if (!room.owner.equals(req.user._id)) {
      return res.status(403).json({ error: "Only the owner can kick users" });
    }

    // remove from Room participants
    room.participants = room.participants.filter(p => p.toString() !== userId);
    await room.save();

    // delete membership as well
    //ERROR IS HERE
    console.log(userId)
    await Membership.findOneAndDelete({ room: roomId, user: userId });

    // if you want: emit socket event here too, if `io` is accessible
    io.to(roomId).emit("userKicked", { userId });

    res.json({ message: "User removed from the room" });
  });

  router.delete("/:id/leave", auth, async (req, res) => {
    const roomId = req.params.id;
    const userId = req.user._id;

    try {
      const room = await Room.findById(roomId);
      if (!room) {
        return res.status(404).json({ error: "Room not found" });
      }

      // If user is not owner & not a participant, deny
      if (
        room.owner.toString() !== userId &&
        !room.participants.some(p => p.toString() === userId)
      ) {
        return res.status(400).json({ error: "You are not a member of this room" });
      }

      if (room.owner.toString() === userId) {
        // Owner is leaving
        if (room.participants.length > 0) {
          // Transfer ownership to first participant
          const newOwnerId = room.participants[0];
          room.owner = newOwnerId;
          // Remove new owner from participants (since they are now owner)
          room.participants = room.participants.filter(
            p => p.toString() !== newOwnerId.toString()
          );
          await room.save();

          // 🔷 Update the new owner's membership role to "admin"
          await Membership.findOneAndUpdate(
            { user: newOwnerId, room: roomId },
            { role: "admin" }
          );

          // also delete old owner's membership
          await Membership.findOneAndDelete({ user: userId, room: roomId });

          return res.json({
            message: `You left the room. Ownership transferred to user ${newOwnerId}`
          });
        } else {
          // No participants left → delete room
          await room.deleteOne();

          // delete owner's membership
          await Membership.findOneAndDelete({ user: userId, room: roomId });

          return res.json({ message: "You left the room and it was deleted (no members left)." });
        }
      } else {
        // Not owner → just leave
        room.participants = room.participants.filter(
          p => p.toString() !== userId
        );
        await room.save();

        // delete member's membership
        await Membership.findOneAndDelete({ user: userId, room: roomId });

        return res.json({ message: "You left the room." });
      }

    } catch (err) {
      console.error(err);
      res.status(500).json({ error: "Server error" });
    }
  });

  return router;
}
