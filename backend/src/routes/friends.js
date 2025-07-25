const express = require("express");
const router = express.Router();
const User = require("../models/User");
const auth = require("../middleware/auth"); // Assuming you have this


// Get all friends of logged-in user
router.get("/", auth, async (req, res) => {
  try {
    const user = await User.findById(req.user._id)
      .populate({
        path: "friends",
        select: "_id username", // expose only what you want
      })
      .exec();

    if (!user) return res.status(404).json({ message: "User not found" });

    res.json({ friends: user.friends });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server error" });
  }
});

// Send Friend Request
router.post("/request/:targetId", auth, async (req, res) => {
  const { user } = req;
  const { targetId } = req.params;

  if (user._id === targetId) return res.status(400).json({ message: "Can't add yourself." });

  const sender = await User.findById(user._id);
  const receiver = await User.findById(targetId);

  if (!receiver) return res.status(404).json({ message: "User not found." });

  const alreadyRequested = receiver.friendRequestsReceived.includes(sender._id);
  const alreadyFriends = receiver.friends.includes(sender._id);

  if (alreadyRequested) return res.status(400).json({ message: "Request already sent." });
  if (alreadyFriends) return res.status(400).json({ message: "Already friends." });

  sender.friendRequestsSent.push(receiver._id);
  receiver.friendRequestsReceived.push(sender._id);

  await sender.save();
  await receiver.save();

  res.json({ message: "Friend request sent." });
});

// Accept Friend Request
router.post("/accept/:senderId", auth, async (req, res) => {
  const { user } = req;
  const { senderId } = req.params;

  const receiver = await User.findById(user._id);
  const sender = await User.findById(senderId);

  if (!sender || !receiver.friendRequestsReceived.includes(sender._id))
    return res.status(400).json({ message: "No such request." });

  receiver.friends.push(sender._id);
  sender.friends.push(receiver._id);

  receiver.friendRequestsReceived.pull(sender._id);
  sender.friendRequestsSent.pull(receiver._id);

  await receiver.save();
  await sender.save();

  res.json({ message: "Friend request accepted." });
});

// Reject Friend Request
router.post("/reject/:senderId", auth, async (req, res) => {
  const { user } = req;
  const { senderId } = req.params;

  const receiver = await User.findById(user._id);
  const sender = await User.findById(senderId);

  receiver.friendRequestsReceived.pull(sender._id);
  sender.friendRequestsSent.pull(receiver._id);

  await receiver.save();
  await sender.save();

  res.json({ message: "Friend request rejected." });
});

// Remove Friend
router.post("/remove/:friendId", auth, async (req, res) => {
  const { user } = req;
  const { friendId } = req.params;

  const currentUser = await User.findById(user._id);
  const friend = await User.findById(friendId);

  currentUser.friends.pull(friend._id);
  friend.friends.pull(currentUser._id);

  await currentUser.save();
  await friend.save();

  res.json({ message: "Friend removed." });
});

// GET pending friend invites received by the logged-in user
router.get("/friend-invites", auth, async (req, res) => {
  try {
    // Populate friendRequestsReceived with sender user info (username, etc)
    const user = await User.findById(req.user._id)
      .populate({
        path: "friendRequestsReceived",
        select: "_id username", // pick fields you want to expose
      })
      .exec();

    if (!user) return res.status(404).json({ message: "User not found" });

    res.json({ invites: user.friendRequestsReceived });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server error" });
  }
});


module.exports = router;
