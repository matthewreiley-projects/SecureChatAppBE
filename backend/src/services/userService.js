const User = require("../models/User");
const jwt = require("jsonwebtoken");
const Membership = require("../models/Membership");

async function updateUsername(userId, username) {
  await User.findByIdAndUpdate(userId, { username });
  return "Username updated";
}

async function findUsersByUsername(username) {
  return User.find({ username }).exec();
}

async function getUserProfile(userId) {
  const user = await User.findById(userId).exec();
  if (!user) throw new Error("User not found");
  return user;
}

async function updateMyUsername(userId, newUsername) {
  if (!newUsername) throw new Error("Username is required");

  const user = await User.findById(userId);
  if (!user) throw new Error("User not found");

  const existingUser = await User.findOne({ username: newUsername.trim() });
  if (existingUser && existingUser._id.toString() !== user._id.toString()) {
    const err = new Error("Username already taken");
    err.status = 409;
    throw err;
  }

  user.username = newUsername.trim();
  await user.save();

  const token = jwt.sign({ user }, process.env.JWT_SECRET, { expiresIn: "1h" });

  return { message: "Username updated", username: user.username, token };
}

async function searchUsers(query, excludeUserId) {
  if (!query) return [];

  return User.find({
    username: { $regex: query, $options: "i" },
    _id: { $ne: excludeUserId },
  }).limit(10);
}

async function getUserMemberships(userId) {
  return Membership.find({ user: userId });
}

module.exports = {
  updateUsername,
  findUsersByUsername,
  getUserProfile,
  updateMyUsername,
  searchUsers,
  getUserMemberships,
};
