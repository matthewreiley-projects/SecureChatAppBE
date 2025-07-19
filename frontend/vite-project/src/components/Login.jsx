import { useState } from "react";
import { ethers } from "ethers";
import axios from "axios";
import "./Login.css"

export default function Login() {
  const [address, setAddress] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  async function generateOrGetKeyPair() {
    const stored = localStorage.getItem("privateKey");

    // If private key exists, try to re-import & re-export public key
    if (stored) {
      const privateKeyJwk = JSON.parse(stored);

      try {
        const privateKey = await window.crypto.subtle.importKey(
          "jwk",
          privateKeyJwk,
          { name: "RSA-OAEP", hash: "SHA-256" },
          true,
          ["decrypt"]
        );

        const publicKey = await window.crypto.subtle.exportKey("jwk", privateKey);

        // 🔷 Patch publicKey to ensure it has required fields
        publicKey.alg = "RSA-OAEP-256";
        publicKey.use = "enc";
        publicKey.key_ops = ["encrypt"];

        localStorage.setItem("publicKey", JSON.stringify(publicKey));

        return publicKey;
      } catch (e) {
        console.error("Failed to import existing private key, regenerating.", e);
        localStorage.removeItem("privateKey");
        localStorage.removeItem("publicKey");
      }
    }

    if (!window.crypto?.subtle) {
      console.error("Web Crypto API is not available.");
      return null;
    }

    try {
      const keyPair = await window.crypto.subtle.generateKey(
        {
          name: "RSA-OAEP",
          modulusLength: 2048,
          publicExponent: new Uint8Array([1, 0, 1]),
          hash: "SHA-256"
        },
        true,
        ["encrypt", "decrypt"]
      );

      const publicKeyJwk = await window.crypto.subtle.exportKey("jwk", keyPair.publicKey);
      const privateKeyJwk = await window.crypto.subtle.exportKey("jwk", keyPair.privateKey);

      // 🔷 Patch the publicKey JWK
      publicKeyJwk.alg = "RSA-OAEP-256";
      publicKeyJwk.use = "enc";
      publicKeyJwk.key_ops = ["encrypt"];

      localStorage.setItem("privateKey", JSON.stringify(privateKeyJwk));
      localStorage.setItem("publicKey", JSON.stringify(publicKeyJwk));

      return publicKeyJwk;
    } catch (e) {
      console.error("Key generation failed", e);
      return null;
    }
  }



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

      const { data } = await axios.get(`https://192.168.86.22:3000/api/auth/nonce?address=${account}`);
      const nonce = data.nonce;

      const provider = new ethers.BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      const signature = await signer.signMessage(nonce);
      const publicEncryptionKey = await generateOrGetKeyPair();
      if (!publicEncryptionKey) {
        setError("Failed to generate encryption keys. Please refresh and try again.");
        setLoading(false);
        return;
      }

      await axios.post(
        `https://192.168.86.22:3000/api/auth/login`,
        { address: account, signature, publicKey: publicEncryptionKey },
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

