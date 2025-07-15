const mongoose = require("mongoose");

const membershipSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  room: { type: mongoose.Schema.Types.ObjectId, ref: "Room", required: true },

  // Role after approval
  role: { 
    type: String, 
    enum: ["owner", "admin", "member"], 
    default: "member" 
  },

  // Request status
  status: {
    type: String,
    enum: ["pending", "accepted", "rejected"],
    default: "pending"
  },

  // Who processed the request (optional)
  handledBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },

  requestedAt: { type: Date, default: Date.now },
  handledAt: { type: Date }
});

module.exports = mongoose.model("Membership", membershipSchema);
