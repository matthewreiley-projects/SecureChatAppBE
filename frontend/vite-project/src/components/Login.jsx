import { useState } from "react";
import { ethers } from "ethers";
import axios from "axios";
import "./Login.css"

export default function Login() {
  const [address, setAddress] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const connectWallet = async () => {
    try {
      setLoading(true);
      setError(null);

      if (!window.ethereum) {
        setError("MetaMask is not installed. Please install it to continue.");
        setLoading(false);
        return;
      }

      const [account] = await window.ethereum.request({ method: "eth_requestAccounts" });
      setAddress(account);

      const { data } = await axios.get(`http://192.168.86.22:3000/api/auth/nonce?address=${account}`);
      const nonce = data.nonce;

      const provider = new ethers.BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const signature = await signer.signMessage(nonce);

      await axios.post(
        `http://192.168.86.22:3000/api/auth/login`,
        { address: account, signature },
        { withCredentials: true }
      );

      window.location.href = "/";
    } catch (err) {
      console.error(err);
      setError("Login failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <h1>Login</h1>
        {address && <p>Connected wallet: {address}</p>}
        {error && <p className="error">{error}</p>}
        <button onClick={connectWallet} disabled={loading}>
          {loading ? "Logging in..." : "Connect Wallet"}
        </button>
      </div>
    </div>
  );
}

