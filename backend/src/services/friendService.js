const User = require("../models/User");
const Room = require("../models/Room");

async function getFriends(userId) {
  const user = await User.findById(userId)
    .populate({ path: "friends", select: "_id username" })
    .exec();

  if (!user) throw new Error("User not found");

  return user.friends;
}

async function sendFriendRequest(userId, targetId) {
  if (userId.toString() === targetId.toString()) {
    throw new Error("Can't add yourself.");
  }

  const sender = await User.findById(userId);
  const receiver = await User.findById(targetId);

  if (!receiver) throw new Error("User not found.");

  const alreadyRequested = receiver.friendRequestsReceived.includes(sender._id);
  const alreadyFriends = receiver.friends.includes(sender._id);

  if (alreadyRequested) throw new Error("Request already sent.");
  if (alreadyFriends) throw new Error("Already friends.");

  sender.friendRequestsSent.push(receiver._id);
  receiver.friendRequestsReceived.push(sender._id);

  await sender.save();
  await receiver.save();

  return "Friend request sent.";
}

async function acceptFriendRequest(userId, senderId) {
  const receiver = await User.findById(userId);
  const sender = await User.findById(senderId);

  if (!sender || !receiver.friendRequestsReceived.includes(sender._id)) {
    throw new Error("No such request.");
  }

  receiver.friends.push(sender._id);
  sender.friends.push(receiver._id);

  receiver.friendRequestsReceived.pull(sender._id);
  sender.friendRequestsSent.pull(receiver._id);

  await receiver.save();
  await sender.save();

  return "Friend request accepted.";
}

async function rejectFriendRequest(userId, senderId) {
  const receiver = await User.findById(userId);
  const sender = await User.findById(senderId);

  receiver.friendRequestsReceived.pull(sender._id);
  sender.friendRequestsSent.pull(receiver._id);

  await receiver.save();
  await sender.save();

  return "Friend request rejected.";
}

async function removeFriend(userId, friendId) {
  const currentUser = await User.findById(userId);
  const friend = await User.findById(friendId);

  currentUser.friends.pull(friend._id);
  friend.friends.pull(currentUser._id);

  await currentUser.save();
  await friend.save();

  return "Friend removed.";
}

async function getFriendInvites(userId) {
  const user = await User.findById(userId)
    .populate({ path: "friendRequestsReceived", select: "_id username" })
    .exec();

  if (!user) throw new Error("User not found");

  return user.friendRequestsReceived;
}

async function getSuggestedFriends(userId, roomId) {
  const user = await User.findById(userId).populate("friends", "_id username").exec();
  const room = await Room.findById(roomId).populate("participants", "_id").exec();

  if (!user || !room) throw new Error("Not found");

  const roomMemberIds = new Set(room.participants.map((m) => m._id.toString()));
  const suggested = user.friends.filter((f) => !roomMemberIds.has(f._id.toString()));

  return suggested;
}

module.exports = {
  getFriends,
  sendFriendRequest,
  acceptFriendRequest,
  rejectFriendRequest,
  removeFriend,
  getFriendInvites,
  getSuggestedFriends,
};
