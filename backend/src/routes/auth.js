const express = require("express");
const jwt = require("jsonwebtoken");
const { verifyMessage } = require("ethers");
const User = require("../models/User");
const auth = require("../middleware/auth")

const router = express.Router();
const nonces = new Map();

// Get nonce
router.get("/nonce", (req, res) => {
  const { address } = req.query;
  const nonce = `Sign this message to login: ${Math.random().toString(36).substring(2)}`;
  nonces.set(address, nonce);
  res.json({ nonce });
});

// Login
router.post("/login", async (req, res) => {
  const { address, signature, publicKey } = req.body;

  const nonce = nonces.get(address);
  const recovered = verifyMessage(nonce, signature);
  if (recovered.toLowerCase() !== address.toLowerCase()) {
    return res.status(401).json({ error: "Invalid signature" });
  }

  let user = await User.findOne({ address });
  if (!user) {
    user = await User.create({ 
      address,
      username: `user_${address.slice(2, 6)}`,
      publicKey: JSON.stringify(req.body.publicKey), // Save public key
    });
  } else {
    // Optional: update if public key changed
    console.log("updating key")
    const publicKeyStr = stableStringify(publicKey);
    if (user.publicKey !== publicKeyStr) {
      user.publicKey = publicKeyStr;
      await user.save();
      console.log("key not the same")
    }
  }

  const token = jwt.sign({ user: user }, process.env.JWT_SECRET, { expiresIn: "1h" });

  res.cookie("token", token, {
    httpOnly: true,
    secure: false,
    sameSite: "lax",
    maxAge: 3600000
  }).json({ message: "Logged in!" });
});

function stableStringify(obj) {
  return JSON.stringify(obj, Object.keys(obj).sort());
}

router.post("/logout", (req, res) => {
  res.clearCookie("token").json({ message: "Logged out!" });
});

router.get("/me/check", auth,  async (req, res) => {
  try {
    const user = await User.findById(req.user._id); // omit sensitive info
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
