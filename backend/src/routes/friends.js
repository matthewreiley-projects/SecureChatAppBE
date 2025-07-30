const express = require("express");
const router = express.Router();
const User = require("../models/User");
const auth = require("../middleware/auth"); // Middleware to protect routes and extract user info
const Room = require("../models/Room");

/**
 * GET /
 * Retrieves the full list of friends for the logged-in user.
 * Uses authentication middleware to identify the user.
 * Returns basic friend info (_id, username).
 */
router.get("/", auth, async (req, res) => {
  try {
    // Fetch user with populated friends (only exposing _id and username)
    const user = await User.findById(req.user._id)
      .populate({
        path: "friends",
        select: "_id username",
      })
      .exec();

    if (!user) return res.status(404).json({ message: "User not found" });

    res.json({ friends: user.friends });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server error" });
  }
});

/**
 * POST /request/:targetId
 * Send a friend request from the authenticated user to the user with targetId.
 * Validates that the user is not sending a request to themselves,
 * and that the request/friendship does not already exist.
 * Updates both users' friendRequestsSent and friendRequestsReceived arrays.
 */
router.post("/request/:targetId", auth, async (req, res) => {
  const { user } = req;
  const { targetId } = req.params;

  // Prevent sending request to self
  if (user._id === targetId) return res.status(400).json({ message: "Can't add yourself." });

  const sender = await User.findById(user._id);
  const receiver = await User.findById(targetId);

  if (!receiver) return res.status(404).json({ message: "User not found." });

  // Check if request already sent or they are already friends
  const alreadyRequested = receiver.friendRequestsReceived.includes(sender._id);
  const alreadyFriends = receiver.friends.includes(sender._id);

  if (alreadyRequested) return res.status(400).json({ message: "Request already sent." });
  if (alreadyFriends) return res.status(400).json({ message: "Already friends." });

  // Add to respective friend request arrays
  sender.friendRequestsSent.push(receiver._id);
  receiver.friendRequestsReceived.push(sender._id);

  await sender.save();
  await receiver.save();

  res.json({ message: "Friend request sent." });
});

/**
 * POST /accept/:senderId
 * Accept a friend request from senderId.
 * Adds both users to each other's friends lists,
 * removes the pending friend request from both sides.
 */
router.post("/accept/:senderId", auth, async (req, res) => {
  const { user } = req;
  const { senderId } = req.params;

  const receiver = await User.findById(user._id);
  const sender = await User.findById(senderId);

  // Verify that the friend request exists
  if (!sender || !receiver.friendRequestsReceived.includes(sender._id))
    return res.status(400).json({ message: "No such request." });

  // Add each other as friends
  receiver.friends.push(sender._id);
  sender.friends.push(receiver._id);

  // Remove the friend request from pending lists
  receiver.friendRequestsReceived.pull(sender._id);
  sender.friendRequestsSent.pull(receiver._id);

  await receiver.save();
  await sender.save();

  res.json({ message: "Friend request accepted." });
});

/**
 * POST /reject/:senderId
 * Reject a friend request from senderId.
 * Removes the pending friend request from both users' request lists without adding to friends.
 */
router.post("/reject/:senderId", auth, async (req, res) => {
  const { user } = req;
  const { senderId } = req.params;

  const receiver = await User.findById(user._id);
  const sender = await User.findById(senderId);

  // Remove the friend request from both users' pending lists
  receiver.friendRequestsReceived.pull(sender._id);
  sender.friendRequestsSent.pull(receiver._id);

  await receiver.save();
  await sender.save();

  res.json({ message: "Friend request rejected." });
});

/**
 * POST /remove/:friendId
 * Remove an existing friend relationship.
 * Deletes each user from the other's friends list.
 */
router.post("/remove/:friendId", auth, async (req, res) => {
  const { user } = req;
  const { friendId } = req.params;

  const currentUser = await User.findById(user._id);
  const friend = await User.findById(friendId);

  // Remove friend references from both sides
  currentUser.friends.pull(friend._id);
  friend.friends.pull(currentUser._id);

  await currentUser.save();
  await friend.save();

  res.json({ message: "Friend removed." });
});

/**
 * GET /friend-invites
 * Retrieve pending friend requests received by the logged-in user.
 * Populates each request with basic sender info (id and username).
 */
router.get("/friend-invites", auth, async (req, res) => {
  try {
    const user = await User.findById(req.user._id)
      .populate({
        path: "friendRequestsReceived",
        select: "_id username",
      })
      .exec();

    if (!user) return res.status(404).json({ message: "User not found" });

    res.json({ invites: user.friendRequestsReceived });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server error" });
  }
});

/**
 * GET /suggested/:roomId
 * Get a list of friends of the logged-in user who are NOT currently participants of the specified room.
 * Useful for suggesting friends to invite to a room.
 */
router.get("/suggested/:roomId", auth, async (req, res) => {
  try {
    // Fetch user with populated friends
    const user = await User.findById(req.user._id)
      .populate("friends", "_id username")
      .exec();

    // Fetch room with participants
    const room = await Room.findById(req.params.roomId).populate("participants", "_id");

    if (!user || !room) return res.status(404).json({ message: "Not found" });

    // Build a set of user IDs currently in the room
    const roomMemberIds = new Set(room.participants.map((m) => m._id.toString()));

    // Filter user's friends who are not yet in the room
    const suggested = user.friends.filter((f) => !roomMemberIds.has(f._id.toString()));

    res.json({ suggested });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server error" });
  }
});

module.exports = router;
