const mongoose = require("mongoose");

const keyVersionSchema = new mongoose.Schema({
  version: { type: Number, required: true },              // Key version
  key: { type: String, required: true },                  // Symmetric key (base64-encoded)
  encryptedKeys: {                                        // Map: userId → encrypted symmetric key
    type: Map,
    of: String,
    default: {}
  }
}, { _id: false }); // we don't need a separate _id for each version

const roomSchema = new mongoose.Schema({
  name: { type: String, required: true },
  description: String,
  owner: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  participants: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  visibility: { type: String, enum: ["public", "private"], default: "public" },
  createdAt: { type: Date, default: Date.now },

  // 🔑 encryption info
  currentKeyVersion: { type: Number, default: 1 },

  // History of symmetric keys by version
  keys: [keyVersionSchema]
});

module.exports = mongoose.model("Room", roomSchema);
