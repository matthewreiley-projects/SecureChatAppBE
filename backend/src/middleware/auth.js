const jwt = require("jsonwebtoken");  // Import jsonwebtoken library for JWT verification

/**
 * Authentication middleware to verify JWT token sent in HttpOnly cookie.
 * 
 * Checks if the request contains a valid token in the `token` cookie.
 * If valid, extracts user info from token and attaches it to `req.user`.
 * If not, sends appropriate HTTP error status.
 */
module.exports = (req, res, next) => {
  // Extract token from cookies (optional chaining to avoid errors if no cookies)
  const token = req.cookies?.token;

  // If no token present, user is unauthorized (401)
  if (!token) return res.sendStatus(401);

  // Verify JWT token using secret key
  jwt.verify(token, process.env.JWT_SECRET, (err, data) => {
    if (err) {
      // If verification fails, token is invalid or expired - forbidden (403)
      return res.sendStatus(403);
    }

    // Attach decoded user data from token to request object for downstream handlers
    req.user = data.user;

    // Proceed to the next middleware or route handler
    next();
  });
};
