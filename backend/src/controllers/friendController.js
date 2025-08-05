const friendService = require("../services/friendService");

module.exports = {
  getFriends: async (req, res) => {
    try {
      const friends = await friendService.getFriends(req.user._id);
      res.json({ friends });
    } catch (err) {
      res.status(404).json({ message: err.message });
    }
  },

  sendFriendRequest: async (req, res) => {
    try {
      const message = await friendService.sendFriendRequest(req.user._id, req.params.targetId);
      res.json({ message });
    } catch (err) {
      res.status(400).json({ message: err.message });
    }
  },

  acceptFriendRequest: async (req, res) => {
    try {
      const message = await friendService.acceptFriendRequest(req.user._id, req.params.senderId);
      res.json({ message });
    } catch (err) {
      res.status(400).json({ message: err.message });
    }
  },

  rejectFriendRequest: async (req, res) => {
    try {
      const message = await friendService.rejectFriendRequest(req.user._id, req.params.senderId);
      res.json({ message });
    } catch (err) {
      res.status(400).json({ message: err.message });
    }
  },

  removeFriend: async (req, res) => {
    try {
      const message = await friendService.removeFriend(req.user._id, req.params.friendId);
      res.json({ message });
    } catch (err) {
      res.status(400).json({ message: err.message });
    }
  },

  getFriendInvites: async (req, res) => {
    try {
      const invites = await friendService.getFriendInvites(req.user._id);
      res.json({ invites });
    } catch (err) {
      res.status(404).json({ message: err.message });
    }
  },

  getSuggestedFriends: async (req, res) => {
    try {
      const suggested = await friendService.getSuggestedFriends(req.user._id, req.params.roomId);
      res.json({ suggested });
    } catch (err) {
      res.status(404).json({ message: err.message });
    }
  },
};
