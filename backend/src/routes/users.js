const express = require("express");
const auth = require("../middleware/auth");           // Auth middleware to verify JWT & user session
const User = require("../models/User");               // User model
const jwt = require("jsonwebtoken");                   // JWT library for token signing
const Membership = require("../models/Membership");   // Membership model for user-room links

const router = express.Router();

/**
 * POST /username
 * Update the authenticated user's username.
 * Requires authentication.
 */
router.post("/username", auth, async (req, res) => {
  const { username } = req.body;
  
  // Update username in DB for the authenticated user
  await User.findByIdAndUpdate(req.user._id, { username });
  
  res.json({ message: "Username updated" });
});

/**
 * GET /username/:username
 * Find user(s) by username.
 * Public route, no authentication required.
 */
router.get('/username/:username', async (req, res) => {
  const { username } = req.params;

  // Query DB for users matching the username exactly
  const user = User.find({ username: username }).exec();

  // Return user(s) found
  res.json({ message: "User found", user: user });
});

/**
 * GET /me
 * Get the authenticated user's full profile.
 * Requires authentication.
 */
router.get("/me", auth, async (req, res) => {
  // Find user by ID from auth token
  const user = await User.findById(req.user._id).exec();
  if (!user) return res.status(404).json({ error: "User not found" });

  res.json(user);
});

/**
 * PUT /me
 * Update the authenticated user's username with validation.
 * Checks if username is present and not taken by another user.
 * Issues a new JWT with updated user info.
 */
router.put("/me", auth, async (req, res) => {
  const { username } = req.body;

  // Validate username presence
  if (!username) {
    return res.status(400).json({ error: "Username is required" });
  }

  // Find current user in DB
  const user = await User.findById(req.user._id);
  if (!user) {
    return res.status(404).json({ error: "User not found" });
  }

  // Check if username is taken by another user
  const existingUser = await User.findOne({ username: username.trim() });
  if (existingUser && existingUser._id.toString() !== user._id.toString()) {
    return res.status(409).json({ error: "Username already taken" });
  }

  // Update username and save
  user.username = username.trim();
  await user.save();

  // Generate new JWT token including updated user info
  const token = jwt.sign({ user }, process.env.JWT_SECRET, { expiresIn: "1h" });

  // Set token as HttpOnly cookie
  res.cookie("token", token, {
    httpOnly: true,
    secure: false,    // Set to true in production (HTTPS)
    sameSite: "lax",
    maxAge: 3600000,  // 1 hour expiration
  }).json({ message: "Username updated", username: user.username });
});

/**
 * GET /search
 * Search users by username query string (case-insensitive).
 * Excludes the authenticated user from results.
 * Requires authentication.
 */
router.get("/search", auth, async (req, res) => {
  const query = req.query.query;
  
  if (!query) return res.json([]);  // If no query, return empty array

  // Search users with usernames matching the query regex (case-insensitive)
  const users = await User.find({
    username: { $regex: query, $options: "i" },
    _id: { $ne: req.user._id }       // Exclude current user
  }).limit(10);                      // Limit results to 10

  res.json(users);
});

/**
 * GET /account/memberships
 * Retrieve all Membership documents for the authenticated user.
 * Shows what rooms/groups the user belongs to.
 * Requires authentication.
 */
router.get("/account/memberships", auth, async (req, res) => {
  const memberships = await Membership.find({ user: req.user._id });
  res.json(memberships);
});

module.exports = router;
