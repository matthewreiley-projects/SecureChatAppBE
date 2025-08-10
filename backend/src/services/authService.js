// services/authService.js
const User = require("../models/User");
const { verifyMessage } = require("ethers");
const jwt = require("jsonwebtoken");
const { rotateRoomKey } = require('../utils/f');

const nonces = new Map();

function generateNonce(address) {
  const nonce = `Sign this message to login: ${Math.random().toString(36).substring(2)}`;
  nonces.set(address, nonce);
  return nonce;
}


async function login(address, signature, publicKey) {
  const nonce = nonces.get(address);
  if (!nonce) {
    throw new Error("No nonce found for this address");
  }

  const recovered = verifyMessage(nonce, signature);
  if (recovered.toLowerCase() !== address.toLowerCase()) {
    throw new Error("Invalid signature");
  }

  let user = await User.findOne({ address });
  if (!user) {
    user = await User.create({
      address,
      username: `user_${address.slice(2, 6)}`,
      publicKey: stableStringify(publicKey),
    });
  } else {
    console.log("updating thing")
    console.log("Public Key: " + publicKey);
    
    const publicKeyStr = stableStringify(publicKey);
    console.log("Public Key String: " + publicKeyStr);
    if (user.publicKey !== publicKeyStr) {
      console.log("------KEY NOT VALUED---------")
      user.publicKey = publicKeyStr;
      await user.save();
    }
  }

  const token = jwt.sign({ user }, process.env.JWT_SECRET, { expiresIn: "1h" });
  return token;
}

async function checkMe(userId) {
  const user = await User.findById(userId);
  if (!user) {
    throw new Error("User not found");
  }
  return user;
}

function stableStringify(obj) {
  return JSON.stringify(obj, Object.keys(obj).sort());
}

module.exports = {
  generateNonce,
  login,
  checkMe
};
