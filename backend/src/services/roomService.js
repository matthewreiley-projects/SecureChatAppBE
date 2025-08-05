const crypto = require("crypto");
const { subtle } = require("crypto").webcrypto;
const Room = require("../models/Room");
const Membership = require("../models/Membership");
const Message = require("../models/Message");
const User = require("../models/User");

async function rotateRoomKey(room, io, roomUsers) {
  const newSymmetricKey = crypto.randomBytes(32);
  const newSymmetricKeyB64 = newSymmetricKey.toString("base64");

  const encryptedKeysMap = new Map();

  for (const userId of room.participants) {
    const user = await User.findById(userId);
    if (!user?.publicKey) throw new Error(`User ${userId} has no public key`);

    const jwk = typeof user.publicKey === "string" ? JSON.parse(user.publicKey) : user.publicKey;
    jwk.key_ops = ["encrypt"];

    const publicKey = await subtle.importKey(
      "jwk",
      jwk,
      { name: "RSA-OAEP", hash: "SHA-256" },
      false,
      ["encrypt"]
    );

    const encryptedKeyBuffer = await subtle.encrypt(
      { name: "RSA-OAEP" },
      publicKey,
      newSymmetricKey
    );

    encryptedKeysMap.set(userId.toString(), Buffer.from(encryptedKeyBuffer).toString("base64"));
  }

  room.currentKeyVersion += 1;
  room.keys.push({
    version: room.currentKeyVersion,
    key: newSymmetricKeyB64,
    encryptedKeys: Object.fromEntries(encryptedKeysMap),
  });

  await room.save();

  io.to(room._id.toString()).emit("roomKeyUpdated", {
    encryptedKeys: Object.fromEntries(encryptedKeysMap),
    keyVersion: room.currentKeyVersion,
    message: "Room keys rotated.",
  });
}

async function createRoom(data, userId, io, roomUsers) {
  const { name, description, visibility } = data;
  if (!name) throw new Error("Room name is required");

  const owner = await User.findById(userId);
  if (!owner?.publicKey) throw new Error("Your public key is not set.");

  const symmetricKey = crypto.randomBytes(32);
  const symmetricKeyB64 = symmetricKey.toString("base64");

  const jwk = typeof owner.publicKey === "string" ? JSON.parse(owner.publicKey) : owner.publicKey;
  jwk.key_ops = ["encrypt"];

  const publicKey = await subtle.importKey(
    "jwk",
    jwk,
    { name: "RSA-OAEP", hash: "SHA-256" },
    false,
    ["encrypt"]
  );

  const encryptedKeyBuffer = await subtle.encrypt({ name: "RSA-OAEP" }, publicKey, symmetricKey);
  const encryptedKeyB64 = Buffer.from(encryptedKeyBuffer).toString("base64");

  const room = await Room.create({
    name: name.trim(),
    description: description?.trim() || "",
    visibility,
    owner: userId,
    participants: [userId],
    currentKeyVersion: 1,
    keys: [{
      version: 1,
      key: symmetricKeyB64,
      encryptedKeys: { [userId]: encryptedKeyB64 },
    }],
  });

  await Membership.create({ user: userId, room: room._id, role: "admin", status: "accepted" });

  return room;
}

async function getUserRooms(userId) {
  const memberships = await Membership.find({ user: userId, status: "accepted" }).populate("room");
  return memberships;
}

async function getUserInvites(userId) {
  const invites = await Membership.find({ user: userId, status: "pending" }).populate("room");
  return invites;
}

async function searchPublicRooms(userId) {
  const myRoomIds = await Membership.find({ user: userId }).distinct("room");
  const rooms = await Room.find({
    visibility: "public",
    _id: { $nin: myRoomIds }
  }).populate("owner", "_id username");
  return rooms;
}

async function inviteUserToRoom(roomId, userIdToInvite, userId) {
  const room = await Room.findById(roomId);
  if (!room) throw new Error("Room not found");
  if (!room.owner.equals(userId)) throw new Error("Only owner can invite");

  const userToInvite = await User.findById(userIdToInvite);
  if (!userToInvite) throw new Error("User not found");

  const existing = await Membership.findOne({ user: userIdToInvite, room: roomId });
  if (existing) throw new Error("User already in room or invited");

  await Membership.create({
    user: userIdToInvite,
    room: roomId,
    role: "member",
    status: "pending"
  });

  return userToInvite.username;
}

async function acceptInvite(roomId, userId, io, roomUsers) {
  const membership = await Membership.findOne({ user: userId, room: roomId, status: "pending" });
  if (!membership) throw new Error("No pending invite");

  const room = await Room.findById(roomId);
  if (!room) throw new Error("Room not found");

  const user = await User.findById(userId);
  if (!user?.publicKey) throw new Error("User has no public key");

  membership.status = "accepted";
  await membership.save();

  if (!room.participants.includes(userId)) {
    room.participants.push(userId);
  }

  const jwk = typeof user.publicKey === "string" ? JSON.parse(user.publicKey) : user.publicKey;
  jwk.key_ops = ["encrypt"];

  const publicKey = await subtle.importKey(
    "jwk",
    jwk,
    { name: "RSA-OAEP", hash: "SHA-256" },
    false,
    ["encrypt"]
  );

  const currentKeyObj = room.keys.find(k => k.version === room.currentKeyVersion);
  if (!currentKeyObj) throw new Error("Current key version not found in room");

  const symmetricKey = Buffer.from(currentKeyObj.key, "base64");

  const encryptedKeyBuffer = await subtle.encrypt(
    { name: "RSA-OAEP" },
    publicKey,
    symmetricKey
  );

  const encryptedKeyB64 = Buffer.from(encryptedKeyBuffer).toString("base64");

  currentKeyObj.encryptedKeys[userId.toString()] = encryptedKeyB64;

  await room.save();

  await rotateRoomKey(room, io, roomUsers);

  return "You joined the room!";
}

async function getRoomDetails(roomId, userId) {
  const room = await Room.findById(roomId)
    .populate("owner", "_id username email")
    .populate("participants", "_id username");

  if (!room) throw new Error("Room not found");

  const isOwner = room.owner?._id?.toString() === userId.toString();
  const isParticipant = room.participants.some(p => p._id.toString() === userId.toString());

  if (!isOwner && !isParticipant) throw new Error("Access denied: not a room member");

  const keys = room.keys
    .map(k => {
      const encKey = k.encryptedKeys[userId.toString()];
      if (!encKey) return null;
      return {
        version: k.version,
        encryptedKey: encKey
      };
    })
    .filter(k => k !== null);

  return {
    _id: room._id,
    name: room.name,
    owner: room.owner,
    participants: room.participants,
    currentKeyVersion: room.currentKeyVersion,
    keys
  };
}

async function updateRoom(roomId, data) {
  const { name, description } = data;
  if (!name) throw new Error("Room name is required");

  const updatedRoom = await Room.findByIdAndUpdate(
    roomId,
    { name: name.trim(), description: description?.trim() || "" },
    { new: true, runValidators: true }
  );

  if (!updatedRoom) throw new Error("Room not found");

  return updatedRoom;
}

async function getRoomMessages(roomId, skip = 0, limit = 20) {
  const messages = await Message.find({ room: roomId })
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit)
    .populate("user");

  return messages.reverse();
}

async function requestJoinPublicRoom(roomId, userId) {
  const room = await Room.findById(roomId);
  if (!room) throw new Error("Room not found");
  if (room.visibility !== "public") throw new Error("This room is not public");

  const membership = await Membership.findOne({ room: roomId, user: userId });
  if (membership) throw new Error("Already a member or invited");

  await Membership.create({
    user: userId,
    room: roomId,
    role: "member",
    status: "pending"
  });

  return "Request sent to join the room!";
}

async function getRoomMembers(roomId) {
  const room = await Room.findById(roomId).populate("members");
  if (!room) throw new Error("Room not found");

  return room.members.map(m => ({
    _id: m._id,
    username: m.username
  }));
}

async function declineInvite(roomId, userId) {
  const membership = await Membership.findOneAndDelete({
    user: userId,
    room: roomId,
    status: "pending"
  });

  if (!membership) throw new Error("No pending invite");

  return "Invite declined";
}

async function kickUser(roomId, kickedUserId, ownerUserId, io, roomUsers) {
  const room = await Room.findById(roomId);
  if (!room) throw new Error("Room not found");
  if (!room.owner.equals(ownerUserId)) throw new Error("Only the owner can kick.");

  await Membership.findOneAndDelete({ room: roomId, user: kickedUserId });
  room.participants = room.participants.filter(pid => pid.toString() !== kickedUserId.toString());
  await room.save();

  await rotateRoomKey(room, io, roomUsers);

  const sockets = await io.fetchSockets();
  for (const socket of sockets) {
    if (socket.user?._id?.toString() === kickedUserId.toString()) {
      socket.leave(roomId);

      const usersMap = roomUsers.get(roomId);
      if (usersMap) {
        usersMap.delete(kickedUserId);
      }

      socket.emit("youAreKicked", { roomId });
    }
  }

  const users = Array.from(roomUsers.get(roomId)?.values() || []);
  io.to(roomId).emit("userKicked", { userId: kickedUserId });
  io.to(roomId).emit("onlineUsers", users);

  return "User kicked and keys rotated.";
}

async function getRoomRequests(roomId, ownerUserId) {
  const room = await Room.findById(roomId);
  if (!room) throw new Error("Room not found");
  if (!room.owner.equals(ownerUserId)) throw new Error("Only the owner can view requests");

  const requests = await Membership.find({ room: roomId, status: "pending" }).populate("user", "_id username email");
  return requests;
}

async function acceptJoinRequest(roomId, requestedUserId, ownerUserId) {
  const room = await Room.findById(roomId);
  if (!room) throw new Error("Room not found");
  if (!room.owner.equals(ownerUserId)) throw new Error("Only the owner can accept requests");

  const membership = await Membership.findOne({ room: roomId, user: requestedUserId, status: "pending" });
  if (!membership) throw new Error("Request not found");

  const user = await User.findById(requestedUserId);
  if (!user?.publicKey) throw new Error("User does not have a public key");

  membership.status = "accepted";
  membership.handledAt = new Date();
  membership.handledBy = ownerUserId;
  await membership.save();

  if (!room.participants.includes(requestedUserId)) {
    room.participants.push(requestedUserId);
  }

  // Encrypt the symmetric key for this user and store it
  const jwk = typeof user.publicKey === "string" ? JSON.parse(user.publicKey) : user.publicKey;
  const publicKey = await subtle.importKey(
    "jwk",
    jwk,
    { name: "RSA-OAEP", hash: "SHA-256" },
    false,
    ["encrypt"]
  );

  const currentKeyObj = room.keys.find(k => k.version === room.currentKeyVersion);
  if (!currentKeyObj) throw new Error("Current key version not found in room");

  const symmetricKey = Buffer.from(currentKeyObj.key, "base64");

  const encryptedKeyBuffer = await subtle.encrypt(
    { name: "RSA-OAEP" },
    publicKey,
    symmetricKey
  );

  const encryptedKeyBase64 = Buffer.from(encryptedKeyBuffer).toString("base64");

  currentKeyObj.encryptedKeys[requestedUserId.toString()] = encryptedKeyBase64;

  await room.save();

  const participants = await Membership.find({ room: roomId, status: "accepted" }).populate("user", "_id username");

  return participants.map(p => p.user);
}

async function denyJoinRequest(roomId, requestedUserId, ownerUserId) {
  const room = await Room.findById(roomId);
  if (!room) throw new Error("Room not found");
  if (!room.owner.equals(ownerUserId)) throw new Error("Only the owner can deny requests");

  const membership = await Membership.findOneAndDelete({ room: roomId, user: requestedUserId, status: "pending" });
  if (!membership) throw new Error("Request not found");

  return "Request denied";
}

async function leaveRoom(roomId, userId, io, roomUsers) {
  const room = await Room.findById(roomId);
  if (!room) throw new Error("Room not found");

  if (room.owner.equals(userId)) {
    const nextAdmin = await Membership.findOne({ room: roomId, user: { $ne: userId }, status: "accepted" });
    if (nextAdmin) {
      room.owner = nextAdmin.user;
      await Membership.findOneAndUpdate({ user: nextAdmin.user, room: roomId }, { role: "admin" });
    } else {
      await room.deleteOne();
      await Membership.deleteMany({ room: roomId });
      return "Room deleted (no members left)";
    }
  }

  await Membership.findOneAndDelete({ user: userId, room: roomId });

  room.participants = room.participants.filter(pid => pid.toString() !== userId.toString());
  await room.save();

  await rotateRoomKey(room, io, roomUsers);

  return "You left the room.";
}

module.exports = {
  rotateRoomKey,
  createRoom,
  getUserRooms,
  getUserInvites,
  searchPublicRooms,
  inviteUserToRoom,
  acceptInvite,
  getRoomDetails,
  updateRoom,
  getRoomMessages,
  requestJoinPublicRoom,
  getRoomMembers,
  declineInvite,
  kickUser,
  getRoomRequests,
  acceptJoinRequest,
  denyJoinRequest,
  leaveRoom,
};
