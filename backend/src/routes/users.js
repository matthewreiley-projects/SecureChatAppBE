const express = require("express");
const auth = require("../middleware/auth");
const User = require("../models/User");
const jwt = require("jsonwebtoken");
const Membership = require("../models/Membership");

const router = express.Router();

// Update username
router.post("/username", auth, async (req, res) => {
  const { username } = req.body;
  await User.findByIdAndUpdate(req.user._id, { username });
  res.json({ message: "Username updated" });
});

router.get('/username/:username', async (req, res) => {
  const { username } = req.params;
  const user = User.find({ username: username }).exec();
  res.json({ message: "User found", user : user });
})

// GET /api/users/me
router.get("/me", auth, async (req, res) => {
  const user = await User.findById(req.user._id).exec();
  if (!user) return res.status(404).json({ error: "User not found" });
  res.json(user);
});

// PUT /api/users/me
router.put("/me", auth, async (req, res) => {
  const { username } = req.body;
  if (!username) {
    return res.status(400).json({ error: "Username is required" });
  }

  // find the current user
  const user = await User.findById(req.user._id);
  if (!user) {
    return res.status(404).json({ error: "User not found" });
  }

  // check if username is already taken by another user
  const existingUser = await User.findOne({ username: username.trim() });
  if (existingUser && existingUser._id.toString() !== user._id.toString()) {
    return res.status(409).json({ error: "Username already taken" });
  }

  user.username = username.trim();
  await user.save();

  // generate new JWT with updated user info
  const token = jwt.sign({ user }, process.env.JWT_SECRET, { expiresIn: "1h" });

  // set updated token in HttpOnly cookie
  res.cookie("token", token, {
    httpOnly: true,
    secure: false, // true in production
    sameSite: "lax",
    maxAge: 3600000
  }).json({ message: "Username updated", username: user.username });
});

router.get("/search", auth, async (req, res) => {
  const query = req.query.query;
  if (!query) return res.json([]);

  const users = await User.find({
    username: { $regex: query, $options: "i" },
    _id: { $ne: req.user._id } 
  }).limit(10);

  res.json(users);
});

router.get("/account/memberships", auth, async (req, res) => {
  const memberships = await Membership.find({ user: req.user._id });
  res.json(memberships);
});



module.exports = router;
