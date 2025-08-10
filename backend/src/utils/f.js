// const User = require("../models/User");
// const crypto = require("crypto");
// const { subtle } = require("crypto").webcrypto;
// //lets find a way to rotate the room key for all the users rooms upon login 

// export async function rotateRoomKey(room, io) {
//   const newSymmetricKey = crypto.randomBytes(32);
//   const newSymmetricKeyB64 = newSymmetricKey.toString("base64");

//   const encryptedKeysMap = new Map();

//   for (const userId of room.participants) {
//     const user = await User.findById(userId);
//     if (!user?.publicKey) throw new Error(`User ${userId} has no public key`);

//     const jwk = typeof user.publicKey === "string" ? JSON.parse(user.publicKey) : user.publicKey;
//     jwk.key_ops = ["encrypt"];

//     const publicKey = await subtle.importKey(
//       "jwk",
//       jwk,
//       { name: "RSA-OAEP", hash: "SHA-256" },
//       false,
//       ["encrypt"]
//     );

//     const encryptedKeyBuffer = await subtle.encrypt(
//       { name: "RSA-OAEP" },
//       publicKey,
//       newSymmetricKey
//     );

//     encryptedKeysMap.set(userId.toString(), Buffer.from(encryptedKeyBuffer).toString("base64"));
//   }

//   room.currentKeyVersion += 1;
//   room.keys.push({
//     version: room.currentKeyVersion,
//     key: newSymmetricKeyB64,
//     encryptedKeys: Object.fromEntries(encryptedKeysMap),
//   });

//   await room.save();

//   io.to(room._id.toString()).emit("roomKeyUpdated", {
//     encryptedKeys: Object.fromEntries(encryptedKeysMap),
//     keyVersion: room.currentKeyVersion,
//     message: "Room keys rotated.",
//   });
// }