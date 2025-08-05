const express = require("express");
const router = express.Router();
const auth = require("../middleware/auth");
const userController = require("../controllers/userController");

// Protect routes that require authentication
router.post("/username", auth, userController.updateUsername);

router.get("/username/:username", userController.findUsersByUsername);

router.get("/me", auth, userController.getUserProfile);

router.put("/me", auth, userController.updateMyUsername);

router.get("/search", auth, userController.searchUsers);

router.get("/account/memberships", auth, userController.getUserMemberships);

module.exports = router;
