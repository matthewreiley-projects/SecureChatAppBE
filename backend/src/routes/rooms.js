const express = require("express");
const router = express.Router();
const authMiddleware = require("../middleware/auth"); // your auth middleware

module.exports = (io, roomUsers) => {
  const roomController = require("../controllers/roomController")(io, roomUsers);

  router.use(authMiddleware);

  router.post("/", roomController.createRoom);

  router.get("/", roomController.getUserRooms);

  router.get("/invites", roomController.getUserInvites);

  router.get("/search", roomController.searchPublicRooms);

  router.post("/:id/invite", roomController.inviteUserToRoom);

  router.post("/invites/:id/accept", roomController.acceptInvite);

  router.get("/:id", roomController.getRoomDetails);

  router.put("/:id", roomController.updateRoom);

  router.get("/:id/messages", roomController.getRoomMessages);

  router.post("/:id/request-join", roomController.requestJoinPublicRoom);

  router.get("/:id/members", roomController.getRoomMembers);

  router.delete("/:id/decline", roomController.declineInvite);

  router.post("/:id/kick", roomController.kickUser);

  router.get("/:id/requests", roomController.getRoomRequests);

  router.post("/:id/requests/accept", roomController.acceptJoinRequest);

  router.post("/:id/requests/deny", roomController.denyJoinRequest);

  router.delete("/:id/user/leave", roomController.leaveRoom);

  return router;
};
