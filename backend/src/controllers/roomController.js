const roomService = require("../services/roomService");

module.exports = (io, roomUsers) => {
  return {
    createRoom: async (req, res) => {
      try {
        const room = await roomService.createRoom(req.body, req.user._id, io, roomUsers);
        res.json(room);
      } catch (err) {
        res.status(400).json({ error: err.message });
      }
    },

    getUserRooms: async (req, res) => {
      try {
        const memberships = await roomService.getUserRooms(req.user._id);
        res.json(memberships);
      } catch (err) {
        res.status(500).json({ error: err.message });
      }
    },

    getUserInvites: async (req, res) => {
      try {
        const invites = await roomService.getUserInvites(req.user._id);
        res.json(invites);
      } catch (err) {
        res.status(500).json({ error: err.message });
      }
    },

    searchPublicRooms: async (req, res) => {
      try {
        const rooms = await roomService.searchPublicRooms(req.user._id);
        res.json(rooms);
      } catch (err) {
        res.status(500).json({ error: err.message });
      }
    },

    inviteUserToRoom: async (req, res) => {
      try {
        const username = await roomService.inviteUserToRoom(req.params.id, req.body.userId, req.user._id);
        res.json({ message: `User ${username} invited` });
      } catch (err) {
        res.status(400).json({ error: err.message });
      }
    },

    acceptInvite: async (req, res) => {
      try {
        const message = await roomService.acceptInvite(req.params.id, req.user._id, io, roomUsers);
        res.json({ message });
      } catch (err) {
        res.status(400).json({ error: err.message });
      }
    },

    getRoomDetails: async (req, res) => {
      try {
        const room = await roomService.getRoomDetails(req.params.id, req.user._id);
        res.json(room);
      } catch (err) {
        res.status(403).json({ error: err.message });
      }
    },

    updateRoom: async (req, res) => {
      try {
        const updatedRoom = await roomService.updateRoom(req.params.id, req.body);
        res.json({ message: "Room updated", room: updatedRoom });
      } catch (err) {
        res.status(400).json({ error: err.message });
      }
    },

    getRoomMessages: async (req, res) => {
      try {
        const skip = parseInt(req.query.skip) || 0;
        const limit = parseInt(req.query.limit) || 20;
        const messages = await roomService.getRoomMessages(req.params.id, skip, limit);
        res.json(messages);
      } catch (err) {
        res.status(500).json({ error: err.message });
      }
    },

    requestJoinPublicRoom: async (req, res) => {
      try {
        const message = await roomService.requestJoinPublicRoom(req.params.id, req.user._id);
        res.json({ message });
      } catch (err) {
        res.status(400).json({ error: err.message });
      }
    },

    getRoomMembers: async (req, res) => {
      try {
        const members = await roomService.getRoomMembers(req.params.id);
        res.json(members);
      } catch (err) {
        res.status(500).json({ error: err.message });
      }
    },

    declineInvite: async (req, res) => {
      try {
        const message = await roomService.declineInvite(req.params.id, req.user._id);
        res.json({ message });
      } catch (err) {
        res.status(400).json({ error: err.message });
      }
    },

    kickUser: async (req, res) => {
      try {
        const message = await roomService.kickUser(req.params.id, req.body.kickedUserId, req.user._id, io, roomUsers);
        res.json({ message });
      } catch (err) {
        res.status(400).json({ error: err.message });
      }
    },

    getRoomRequests: async (req, res) => {
      try {
        const requests = await roomService.getRoomRequests(req.params.id, req.user._id);
        res.json(requests);
      } catch (err) {
        res.status(400).json({ error: err.message });
      }
    },

    acceptJoinRequest: async (req, res) => {
      try {
        const participants = await roomService.acceptJoinRequest(req.params.id, req.body.userId, req.user._id);
        res.json(participants);
      } catch (err) {
        res.status(400).json({ error: err.message });
      }
    },

    denyJoinRequest: async (req, res) => {
      try {
        const message = await roomService.denyJoinRequest(req.params.id, req.body.userId, req.user._id);
        res.json({ message });
      } catch (err) {
        res.status(400).json({ error: err.message });
      }
    },

    leaveRoom: async (req, res) => {
      try {
        const message = await roomService.leaveRoom(req.params.id, req.user._id, io, roomUsers);
        res.json({ message });
      } catch (err) {
        res.status(400).json({ error: err.message });
      }
    }
  };
};
