// services/authService.js
const User = require("../models/User");
const { verifyMessage } = require("ethers");
const jwt = require("jsonwebtoken");
const Room = require("../models/Room");
const subtle = require("crypto").webcrypto.subtle;


async function reencryptRoomKeysForUser(userId, newPublicKeyJwk) {
  const rooms = await Room.find({ participants: userId });

  const publicKey = await subtle.importKey(
    "jwk",
    newPublicKeyJwk,
    { name: "RSA-OAEP", hash: "SHA-256" },
    false,
    ["encrypt"]
  );

  for (const room of rooms) {
    let updated = false;

    for (const keyEntry of room.keys) {
      const symmetricKeyBuffer = Buffer.from(keyEntry.key, "base64");

      const encryptedKeyBuffer = await subtle.encrypt(
        { name: "RSA-OAEP" },
        publicKey,
        symmetricKeyBuffer
      );

      keyEntry.encryptedKeys.set(
        userId.toString(),
        Buffer.from(encryptedKeyBuffer).toString("base64")
      );

      updated = true;
    }

    if (updated) {
      await room.save();
    }
  }
}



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
    const publicKeyStr = stableStringify(publicKey);
    if (user.publicKey !== publicKeyStr) {
      user.publicKey = publicKeyStr;
      await user.save();

      // Re-encrypt all symmetric keys for this user
      const newJwk = typeof publicKey === "string" ? JSON.parse(publicKey) : publicKey;
      await reencryptRoomKeysForUser(user._id, newJwk);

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
