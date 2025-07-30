const mongoose = require("mongoose");

/**
 * Message schema represents a single chat message within a room.
 * Messages are stored encrypted, and linked to a user and a room.
 */
const messageSchema = new mongoose.Schema({
  // Reference to the Room where this message was sent
  room: { 
    type: mongoose.Schema.Types.ObjectId,  // MongoDB ObjectId referencing Room document
    ref: "Room",                          // Enables population with room data
    required: true                        // Every message must belong to a room
  },

  // Reference to the User who sent the message
  user: { 
    type: mongoose.Schema.Types.ObjectId,  // MongoDB ObjectId referencing User document
    ref: "User",                          // Enables population with user data
    required: true                        // Every message must be associated with a sender
  },

  /**
   * Encrypted message content.
   * Stored as a base64-encoded string representing the ciphertext.
   * Encryption ensures message privacy and security.
   */
  content: { 
    type: String, 
    required: true 
  },

  /**
   * Initialization Vector (IV) used in AES-GCM encryption.
   * Stored as a base64-encoded string.
   * Required for proper decryption of the message content.
   */
  iv: { 
    type: String, 
    required: true 
  },

  /**
   * Version number of the room key used to encrypt this message.
   * This allows clients to know which encryption key version is needed
   * to decrypt the message, supporting key rotation.
   */
  keyVersion: { 
    type: Number, 
    required: true 
  },

  /**
   * Timestamp indicating when the message was created.
   * Defaults to the time of document creation.
   */
  createdAt: { 
    type: Date, 
    default: Date.now 
  }
});

// Export the Message model for use in other parts of the app
module.exports = mongoose.model("Message", messageSchema);
