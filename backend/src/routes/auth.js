// routes/auth.js
const express = require("express");
const router = express.Router();
const auth = require("../middleware/auth");
const authController = require("../controllers/authController");

router.get("/nonce", authController.getNonce);
router.post("/login", authController.login);
router.post("/logout", authController.logout);
router.get("/me/check", auth, authController.checkMe);

module.exports = router;
