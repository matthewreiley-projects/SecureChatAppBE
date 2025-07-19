const mongoose = require("mongoose");

const messageSchema = new mongoose.Schema({
  room: { type: mongoose.Schema.Types.ObjectId, ref: "Room", required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },

  // Encrypted message content
  content: { type: String, required: true }, // base64

  // AES-GCM IV (nonce)
  iv: { type: String, required: true }, // base64

  // 🚀 Added: which room key version was used
  keyVersion: { type: Number, required: true },

  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model("Message", messageSchema);
