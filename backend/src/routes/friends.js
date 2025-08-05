const express = require("express");
const router = express.Router();
const auth = require("../middleware/auth");
const friendController = require("../controllers/friendController");

router.use(auth);

router.get("/", friendController.getFriends);

router.post("/request/:targetId", friendController.sendFriendRequest);

router.post("/accept/:senderId", friendController.acceptFriendRequest);

router.post("/reject/:senderId", friendController.rejectFriendRequest);

router.post("/remove/:friendId", friendController.removeFriend);

router.get("/friend-invites", friendController.getFriendInvites);

router.get("/suggested/:roomId", friendController.getSuggestedFriends);

module.exports = router;

