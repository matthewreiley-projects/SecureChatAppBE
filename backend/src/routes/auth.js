const express = require("express");
const jwt = require("jsonwebtoken");
const { verifyMessage } = require("ethers"); // Ethereum message signature verification
const User = require("../models/User");
const auth = require("../middleware/auth"); // Middleware to verify JWT and protect routes

const router = express.Router();

// In-memory map to store nonces (one-time messages) per user address for login
const nonces = new Map();

/**
 * GET /nonce
 * Generates a unique nonce (random string) that a user must sign to prove ownership of an address.
 * This nonce is stored temporarily in the server (in 'nonces') keyed by the user's address.
 * The client will sign this nonce with their private key and send back for verification.
 */
router.get("/nonce", (req, res) => {
  const { address } = req.query;
  
  // Generate a random nonce message for signature
  const nonce = `Sign this message to login: ${Math.random().toString(36).substring(2)}`;

  // Store nonce in memory, keyed by the user's address
  nonces.set(address, nonce);

  // Send nonce to client for signing
  res.json({ nonce });
});

/**
 * POST /login
 * Handles user login via Ethereum signature verification.
 * Client sends the address, signature of the nonce, and their publicKey.
 * 
 * 1. The server fetches the stored nonce for the address.
 * 2. Verifies the signature against the nonce using ethers.js.
 * 3. If valid, finds or creates the user in MongoDB.
 * 4. Optionally updates the user's publicKey if changed.
 * 5. Generates a JWT token and sends it as a secure HTTP-only cookie.
 */
router.post("/login", async (req, res) => {
  const { address, signature, publicKey } = req.body;

  // Retrieve stored nonce for this address
  const nonce = nonces.get(address);

  // Recover the signing address from the signature and nonce message
  const recovered = verifyMessage(nonce, signature);

  // If recovered address does not match claimed address, reject login
  if (recovered.toLowerCase() !== address.toLowerCase()) {
    return res.status(401).json({ error: "Invalid signature" });
  }

  // Find existing user by address or create a new one
  let user = await User.findOne({ address });
  if (!user) {
    user = await User.create({ 
      address,
      username: `user_${address.slice(2, 6)}`,  // generate default username from address
      publicKey: JSON.stringify(publicKey),      // Save provided public key as JSON string
    });
  } else {
    // Update public key if changed (optional)
    console.log("updating key");
    const publicKeyStr = stableStringify(publicKey);
    if (user.publicKey !== publicKeyStr) {
      user.publicKey = publicKeyStr;
      await user.save();
      console.log("key updated");
    }
  }

  // Generate JWT token valid for 1 hour, embedding the user info
  const token = jwt.sign({ user: user }, process.env.JWT_SECRET, { expiresIn: "1h" });
  console.log("token")

  // Set token as HTTP-only cookie for secure authentication
  try {
    res.cookie("token", token, {
      httpOnly: true,
      secure: true, // <- MUST be true in production with HTTPS
      sameSite: "None", // <- Lax or None depending on use case
      maxAge: 3600000
    }).json({ success: true }); ;
  } catch(err) {
    console.log(err)
  }

});

/**
 * Utility function to perform stable JSON stringification.
 * Sorts object keys to maintain consistent string output, useful for key comparison.
 */
function stableStringify(obj) {
  return JSON.stringify(obj, Object.keys(obj).sort());
}

/**
 * POST /logout
 * Clears the authentication cookie to log the user out.
 */
router.post("/logout", (req, res) => {
  res.clearCookie("token").json({ message: "Logged out!" });
});

/**
 * GET /me/check
 * Protected route to check if the user is authenticated and fetch their info.
 * Requires valid JWT cookie (checked by 'auth' middleware).
 * Returns user data from database (omitting sensitive info).
 */
router.get("/me/check", auth,  async (req, res) => {
  try {
    // Find user by ID from the token payload attached by auth middleware
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }
    res.json(user);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;
