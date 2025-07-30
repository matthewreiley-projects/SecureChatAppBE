const mongoose = require("mongoose");

/**
 * Schema to represent each key version used to encrypt messages in the room.
 * This supports key rotation for enhanced security.
 */
const keyVersionSchema = new mongoose.Schema({
  // Version number of the key - increments each time a new key is generated
  version: { 
    type: Number, 
    required: true 
  },

  // The actual symmetric encryption key, stored as a base64-encoded string
  key: { 
    type: String, 
    required: true 
  },

  /**
   * A map from user IDs to the symmetric key encrypted specifically for that user.
   * This allows each participant to have their own encrypted version of the key,
   * ensuring only authorized users can decrypt messages.
   */
  encryptedKeys: { 
    type: Map,
    of: String,  // The encrypted key as a base64 string for each user
    default: {}  // Default to empty map
  }
}, { 
  _id: false // We disable the _id for this subdocument because key versions are embedded directly inside Room
});

/**
 * Main Room schema to represent a chat room.
 * Holds information about the room, participants, and encryption keys.
 */
const roomSchema = new mongoose.Schema({
  // Name of the room (required)
  name: { 
    type: String, 
    required: true 
  },

  // Optional description of the room
  description: String,

  // Reference to the user who owns/created the room
  owner: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: "User" 
  },

  // List of users participating in this room
  participants: [{ 
    type: mongoose.Schema.Types.ObjectId, 
    ref: "User" 
  }],

  // Controls room visibility: "public" rooms can be found/joined freely, "private" rooms require invitation
  visibility: { 
    type: String, 
    enum: ["public", "private"], 
    default: "public" 
  },

  // Timestamp when the room was created
  createdAt: { 
    type: Date, 
    default: Date.now 
  },

  /**
   * The current active key version used for encrypting messages.
   * Clients use this to know which key version to use for encryption.
   */
  currentKeyVersion: { 
    type: Number, 
    default: 1 
  },

  /**
   * History of all encryption keys ever used in this room.
   * Each keyVersion entry holds a symmetric key and encrypted versions per user.
   * Keeping history allows decrypting older messages encrypted with previous keys.
   */
  keys: [keyVersionSchema]
});

// Export the Room model for use throughout the app
module.exports = mongoose.model("Room", roomSchema);
