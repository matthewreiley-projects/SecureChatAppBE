const mongoose = require("mongoose");

/**
 * Membership schema represents the association of a User with a Room.
 * It tracks the user's role within the room and the status of their membership request.
 */
const membershipSchema = new mongoose.Schema({
  // Reference to the User who is a member or requested membership
  user: { 
    type: mongoose.Schema.Types.ObjectId, // MongoDB ObjectId referencing User document
    ref: "User",                         // Enables population with user data
    required: true                       // Must always specify which user this membership is for
  },

  // Reference to the Room that the membership is related to
  room: { 
    type: mongoose.Schema.Types.ObjectId, // MongoDB ObjectId referencing Room document
    ref: "Room",                         // Enables population with room data
    required: true                       // Must always specify the room for this membership
  },

  /**
   * Role assigned to the user within the room after their membership is approved.
   * Allowed values:
   * - "owner": full control of the room (usually the creator)
   * - "admin": elevated privileges (e.g., managing members)
   * - "member": standard participant with no special privileges
   * Default role is "member".
   */
  role: { 
    type: String, 
    enum: ["owner", "admin", "member"], 
    default: "member" 
  },

  /**
   * Status of the membership request.
   * Allowed values:
   * - "pending": request is waiting for approval
   * - "accepted": request approved and user is a member
   * - "rejected": request denied
   * Defaults to "pending" when a new membership is created.
   */
  status: {
    type: String,
    enum: ["pending", "accepted", "rejected"],
    default: "pending"
  },

  /**
   * Reference to the User who processed (accepted or rejected) the membership request.
   * This field is optional and can be null if no one handled it yet.
   */
  handledBy: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: "User" 
  },

  /**
   * Timestamp when the membership was requested.
   * Defaults to the current date/time when the document is created.
   */
  requestedAt: { 
    type: Date, 
    default: Date.now 
  },

  /**
   * Timestamp when the membership request was processed (accepted or rejected).
   * Optional and only set once handled.
   */
  handledAt: { 
    type: Date 
  }
});

// Export the Membership model so it can be used elsewhere in the app
module.exports = mongoose.model("Membership", membershipSchema);
