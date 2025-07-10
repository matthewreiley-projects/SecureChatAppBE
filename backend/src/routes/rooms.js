const express = require("express");
const auth = require("../middleware/auth");
const Room = require("../models/Room");
const Membership = require("../models/Membership");
const Message = require("../models/Message");
const User = require("../models/User");

const router = express.Router();

// Get my rooms
router.get("/", auth, async (req, res) => {
  const memberships = await Membership.find({ user: req.user.id, pending: false }).populate("room");
  res.json(memberships);
});

// Create room
router.post("/", auth, async (req, res) => {
  const { name, description, visibility } = req.body;

  if (!name || !visibility) {
    return res.status(400).json({ error: "Name and visibility are required" });
  }

  const room = await Room.create({
    name: name.trim(),
    description: description?.trim() || "",
    visibility,
    owner: req.user.id
  });

  await Membership.create({ user: req.user.id, room: room._id, role: "admin" });

  res.json(room);
});

// Get Room by ID
router.get("/:id", auth, async (req, res) => {
  try {
    const room = await Room.findById(req.params.id);

    if (!room) {
      return res.status(404).json({ error: "Room not found" });
    }

    res.json(room);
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

// Invite
router.post("/:id/invite", auth, async (req, res) => {
  const { username } = req.body;
  const roomId = req.params.id;
  const user = await User.findOne({ username });
  if (!user) return res.status(404).json({ error: "User not found" });

  await Membership.create({ user: user._id, room: roomId, role: "member" });
  res.json({ message: "User invited" });
});

router.get("/invites", auth, async (req, res) => {
  const invites = await Membership.find({ user: req.user.id, pending: true }).populate("room");
  res.json(invites);
});

// Get messages
router.get("/:id/messages", auth, async (req, res) => {
  const messages = await Message.find({ room: req.params.id }).populate("user");
  res.json(messages);
});

router.post("/invites/:id/accept", auth, async (req, res) => {
  const roomId = req.params.id;

  const membership = await Membership.findOne({
    user: req.user.id,
    room: roomId,
    pending: true
  });

  if (!membership) return res.status(404).json({ error: "No pending invite" });

  membership.pending = false;
  await membership.save();

  res.json({ message: "You joined the room!" });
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



module.exports = router;
