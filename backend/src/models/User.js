const mongoose = require("mongoose");

/**
 * User schema defines the structure of a user document in MongoDB.
 * It stores essential user information and manages social connections.
 */
const userSchema = new mongoose.Schema({
  /**
   * Unique address identifier for the user.
   * This might be an email, wallet address, or any unique user identifier.
   */
  address: { 
    type: String, 
    unique: true, 
    required: true 
  },

  /**
   * Unique username chosen by the user.
   * Used for display and identification in the app.
   */
  username: { 
    type: String, 
    unique: true, 
    required: true 
  },

  /**
   * Timestamp of when the user account was created.
   * Defaults to the current time at document creation.
   */
  createdAt: { 
    type: Date, 
    default: Date.now 
  },

  /**
   * The user’s public key for encryption or cryptographic purposes.
   * Stored as a mixed type since key formats may vary.
   */
  publicKey: { 
    type: mongoose.Schema.Types.Mixed 
  },

  /**
   * Array of ObjectIds referencing other users who are friends.
   * Represents accepted social connections.
   */
  friends: [{ 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'User' 
  }],

  /**
   * Array of ObjectIds referencing users to whom this user has sent friend requests.
   * Keeps track of outgoing pending friend requests.
   */
  friendRequestsSent: [{ 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'User' 
  }],

  /**
   * Array of ObjectIds referencing users from whom this user has received friend requests.
   * Keeps track of incoming pending friend requests.
   */
  friendRequestsReceived: [{ 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'User' 
  }],
});

// Export the User model for use across the application
module.exports = mongoose.model("User", userSchema);
