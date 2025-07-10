const mongoose = require("mongoose");

const membershipSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  room: { type: mongoose.Schema.Types.ObjectId, ref: "Room" },
  role: { type: String, enum: ["owner", "admin", "member"], default: "member" },
  pending: { type: Boolean, default: false}
});

module.exports = mongoose.model("Membership", membershipSchema);
