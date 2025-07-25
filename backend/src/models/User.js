const mongoose = require("mongoose");

const userSchema = new mongoose.Schema({
  address: { type: String, unique: true, required: true },
  username: { type: String, unique: true, required: true },
  createdAt: { type: Date, default: Date.now },
  publicKey: { type: mongoose.Schema.Types.Mixed },
  friends: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  friendRequestsSent: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  friendRequestsReceived: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
});

module.exports = mongoose.model("User", userSchema);
