const express = require("express");
const jwt = require("jsonwebtoken");
const { verifyMessage } = require("ethers");
const User = require("../models/User");

const router = express.Router();
const nonces = new Map();

// Get nonce
router.get("/nonce", (req, res) => {
  const { address } = req.query;
  const nonce = Math.random().toString(36).substring(2);
  nonces.set(address, nonce);
  res.json({ nonce });
});

// Login
router.post("/login", async (req, res) => {
  const { address, signature } = req.body;
  const nonce = nonces.get(address);

  const recovered = verifyMessage(nonce, signature);
  if (recovered.toLowerCase() !== address.toLowerCase()) {
    return res.status(401).json({ error: "Invalid signature" });
  }

  let user = await User.findOne({ address });
  if (!user) {
    user = await User.create({ 
      address,
      username: `user_${address.slice(2, 6)}`
     });
  }

  const token = jwt.sign({ user: user }, process.env.JWT_SECRET, { expiresIn: "1h" });
  
  // 🍪 set the token as HttpOnly cookie
  res.cookie("token", token, {
    httpOnly: true,
    secure: false,   // set to true in production (HTTPS)
    sameSite: "lax",
    maxAge: 3600000  // 1 hour
  }).json({ message: "Logged in!" });
});

router.post("/logout", (req, res) => {
  res.clearCookie("token").json({ message: "Logged out!" });
});


module.exports = router;
