const mongoose = require("mongoose");

const userSchema = new mongoose.Schema({
  address: { type: String, unique: true, required: true },
  username: { type: String, unique: true, required: true },
  createdAt: { type: Date, default: Date.now },
  publicKey: { type: mongoose.Schema.Types.Mixed },
});

module.exports = mongoose.model("User", userSchema);
