// controllers/authController.js
const authService = require("../services/authService");

async function getNonce(req, res, next) {
  try {
    const { address } = req.query;
    const nonce = authService.generateNonce(address);
    res.json({ nonce });
  } catch (err) {
    next(err);
  }
}

async function login(req, res, next) {
  try {
    const { address, signature, publicKey } = req.body;
    const token = await authService.login(address, signature, publicKey);

    res.cookie("token", token, {
      httpOnly: true,
      secure: true, // only over HTTPS
      sameSite: "None",
      maxAge: 3600000,
    }).json({ success: true });
  } catch (err) {
    next(err);
  }
}

async function logout(req, res, next) {
  try {
    res.clearCookie("token").json({ message: "Logged out!" });
  } catch (err) {
    next(err);
  }
}

async function checkMe(req, res, next) {
  try {
    const user = await authService.checkMe(req.user._id);
    res.json(user);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getNonce,
  login,
  logout,
  checkMe
};
