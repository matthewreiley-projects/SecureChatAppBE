const userService = require("../services/userService");

module.exports = {
  updateUsername: async (req, res) => {
    try {
      const message = await userService.updateUsername(req.user._id, req.body.username);
      res.json({ message });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  },

  findUsersByUsername: async (req, res) => {
    try {
      const users = await userService.findUsersByUsername(req.params.username);
      res.json({ message: "User found", user: users });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  },

  getUserProfile: async (req, res) => {
    try {
      const user = await userService.getUserProfile(req.user._id);
      res.json(user);
    } catch (err) {
      res.status(404).json({ error: err.message });
    }
  },

  updateMyUsername: async (req, res) => {
    try {
      const { message, username, token } = await userService.updateMyUsername(req.user._id, req.body.username);

      res.cookie("token", token, {
        httpOnly: true,
        secure: false, // Change to true in production with HTTPS
        sameSite: "lax",
        maxAge: 3600000,
      }).json({ message, username });
    } catch (err) {
      res.status(err.status || 400).json({ error: err.message });
    }
  },

  searchUsers: async (req, res) => {
    try {
      const users = await userService.searchUsers(req.query.query, req.user._id);
      res.json(users);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  },

  getUserMemberships: async (req, res) => {
    try {
      const memberships = await userService.getUserMemberships(req.user._id);
      res.json(memberships);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  },
};
