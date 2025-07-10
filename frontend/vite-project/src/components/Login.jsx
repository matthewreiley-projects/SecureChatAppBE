import { useState } from "react";
import { ethers } from "ethers";
import axios from "axios";
import { useNavigate } from "react-router-dom";

export default function Login() {
  const [address, setAddress] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const navigate = useNavigate();

  const connectWallet = async () => {
    try {
      setLoading(true);
      setError(null);

      // Get account from MetaMask
      const [account] = await window.ethereum.request({ method: "eth_requestAccounts" });
      setAddress(account);

      // Get nonce from backend
      const { data } = await axios.get(`http://localhost:3000/api/auth/nonce?address=${account}`);
      const nonce = data.nonce;

      // Sign nonce
      const provider = new ethers.BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const signature = await signer.signMessage(nonce);

      // Send signed nonce to backend to login
      await axios.post(
        `http://localhost:3000/api/auth/login`,
        { address: account, signature },
        { withCredentials: true } // ✅ send cookies, expect cookies
      );

      // No need to save anything in localStorage — cookies already set
      navigate("/dashboard");
    } catch (err) {
      console.error(err);
      setError("Login failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ textAlign: "center", marginTop: "2rem" }}>
      <h1>Login</h1>
      {address && <p>Connected wallet: {address}</p>}
      {error && <p style={{ color: "red" }}>{error}</p>}
      <button onClick={connectWallet} disabled={loading}>
        {loading ? "Logging in..." : "Connect Wallet"}
      </button>
    </div>
  );
}
