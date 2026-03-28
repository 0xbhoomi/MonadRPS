import { useState, useEffect, useCallback } from "react";
import { ethers } from "ethers";
import { ABI, CONTRACT_ADDRESS, MONAD_TESTNET } from "./contract.js";
import "./app.css";

const MOVES = ["🪨 Rock", "📄 Paper", "✂️ Scissors"];
const MOVE_LABELS = ["Rock", "Paper", "Scissors"];

function shortAddr(addr) {
  if (!addr || addr === ethers.ZeroAddress) return "—";
  return addr.slice(0, 6) + "..." + addr.slice(-4);
}

export default function App() {
  const [account, setAccount] = useState(null);
  const [provider, setProvider] = useState(null);
  const [contract, setContract] = useState(null);
  const [status, setStatus] = useState("");
  const [loading, setLoading] = useState(false);

  // Game state
  const [openGames, setOpenGames] = useState([]);
  const [myGame, setMyGame] = useState(null);
  const [myGameId, setMyGameId] = useState(null);
  const [betAmount, setBetAmount] = useState("0.01");
  const [joinGameId, setJoinGameId] = useState("");
  const [winCount, setWinCount] = useState(0);
  const [tab, setTab] = useState("lobby"); // lobby | game

  // ─── Wallet ────────────────────────────────────────────────────────────────

  async function connectWallet() {
    if (!window.ethereum) {
      setStatus("❌ MetaMask not found. Please install it.");
      return;
    }
    try {
      setLoading(true);
      // Switch / add Monad testnet
      try {
        await window.ethereum.request({
          method: "wallet_switchEthereumChain",
          params: [{ chainId: MONAD_TESTNET.chainId }],
        });
      } catch (switchErr) {
        if (switchErr.code === 4902) {
          await window.ethereum.request({
            method: "wallet_addEthereumChain",
            params: [MONAD_TESTNET],
          });
        }
      }

      const _provider = new ethers.BrowserProvider(window.ethereum);
      const _signer = await _provider.getSigner();
      const _account = await _signer.getAddress();
      const _contract = new ethers.Contract(CONTRACT_ADDRESS, ABI, _signer);

      setProvider(_provider);
      setAccount(_account);
      setContract(_contract);
      setStatus("✅ Wallet connected!");
    } catch (e) {
      setStatus("❌ " + (e.reason || e.message));
    } finally {
      setLoading(false);
    }
  }

  // ─── Fetch data ─────────────────────────────────────────────────────────────

  const fetchOpenGames = useCallback(async () => {
    if (!contract) return;
    try {
      const ids = await contract.getAllOpenGames();
      const games = [];
      for (const id of ids) {
        if (id === 0n) continue;
        const g = await contract.games(id);
        games.push({
          id: Number(id),
          player1: g.player1,
          betAmount: g.betAmount,
        });
      }
      setOpenGames(games);
    } catch (e) {
      console.error("fetchOpenGames:", e);
    }
  }, [contract]);

  const fetchMyGame = useCallback(async () => {
    if (!contract || !myGameId) return;
    try {
      const g = await contract.games(myGameId);
      setMyGame({
        player1: g.player1,
        player2: g.player2,
        move1: Number(g.move1),
        move2: Number(g.move2),
        betAmount: g.betAmount,
        isResolved: g.isResolved,
        winner: g.winner,
      });
    } catch (e) {
      console.error("fetchMyGame:", e);
    }
  }, [contract, myGameId]);

  const fetchWinCount = useCallback(async () => {
    if (!contract || !account) return;
    try {
      const w = await contract.winCount(account);
      setWinCount(Number(w));
    } catch (e) {}
  }, [contract, account]);

  useEffect(() => {
    if (contract) {
      fetchOpenGames();
      fetchWinCount();
    }
  }, [contract, fetchOpenGames, fetchWinCount]);

  // Poll game state every 3s when in a game
  useEffect(() => {
    if (!myGameId || !contract) return;
    fetchMyGame();
    const interval = setInterval(fetchMyGame, 3000);
    return () => clearInterval(interval);
  }, [myGameId, contract, fetchMyGame]);

  // Listen for contract events
  useEffect(() => {
    if (!contract) return;
    const onCreated = () => fetchOpenGames();
    const onJoined = (gameId) => {
      fetchOpenGames();
      if (myGameId && Number(gameId) === myGameId) fetchMyGame();
    };
    const onResolved = (gameId) => {
      if (myGameId && Number(gameId) === myGameId) {
        fetchMyGame();
        fetchWinCount();
      }
      fetchOpenGames();
    };
    contract.on("GameCreated", onCreated);
    contract.on("PlayerJoined", onJoined);
    contract.on("GameResolved", onResolved);
    return () => {
      contract.off("GameCreated", onCreated);
      contract.off("PlayerJoined", onJoined);
      contract.off("GameResolved", onResolved);
    };
  }, [contract, myGameId, fetchOpenGames, fetchMyGame, fetchWinCount]);

  // ─── Actions ────────────────────────────────────────────────────────────────

  async function createGame() {
    if (!contract) return;
    try {
      setLoading(true);
      setStatus("Creating game...");
      const bet = ethers.parseEther(betAmount || "0");
      const tx = await contract.createGame(bet, { value: bet });
      setStatus("⏳ Waiting for confirmation...");
      const receipt = await tx.wait();
      // Parse GameCreated event to get gameId
      const iface = new ethers.Interface(ABI);
      let gameId = null;
      for (const log of receipt.logs) {
        try {
          const parsed = iface.parseLog(log);
          if (parsed.name === "GameCreated") {
            gameId = Number(parsed.args.gameId);
          }
        } catch {}
      }
      if (gameId) {
        setMyGameId(gameId);
        setTab("game");
        setStatus(`✅ Game #${gameId} created! Share the ID with your opponent.`);
      }
    } catch (e) {
      setStatus("❌ " + (e.reason || e.message));
    } finally {
      setLoading(false);
    }
  }

  async function joinGame(id) {
    if (!contract) return;
    try {
      setLoading(true);
      const targetId = id || Number(joinGameId);
      if (!targetId) { setStatus("❌ Enter a game ID"); return; }
      const g = await contract.games(targetId);
      setStatus("Joining game...");
      const tx = await contract.joinGame(targetId, { value: g.betAmount });
      setStatus("⏳ Waiting for confirmation...");
      await tx.wait();
      setMyGameId(targetId);
      setTab("game");
      setStatus(`✅ Joined game #${targetId}!`);
    } catch (e) {
      setStatus("❌ " + (e.reason || e.message));
    } finally {
      setLoading(false);
    }
  }

  async function submitMove(move) {
    if (!contract || !myGameId) return;
    try {
      setLoading(true);
      setStatus(`Submitting ${MOVE_LABELS[move]}...`);
      const tx = await contract.submitMove(myGameId, move);
      setStatus("⏳ Waiting for confirmation...");
      await tx.wait();
      setStatus(`✅ Move submitted! Waiting for opponent...`);
      fetchMyGame();
    } catch (e) {
      setStatus("❌ " + (e.reason || e.message));
    } finally {
      setLoading(false);
    }
  }

  function leaveGame() {
    setMyGame(null);
    setMyGameId(null);
    setTab("lobby");
    setStatus("");
    fetchOpenGames();
  }

  // ─── Derived UI state ───────────────────────────────────────────────────────

  function getGameResult() {
    if (!myGame || !myGame.isResolved) return null;
    if (myGame.winner === ethers.ZeroAddress) return "draw";
    if (myGame.winner.toLowerCase() === account?.toLowerCase()) return "win";
    return "lose";
  }

  function iAmPlayer1() {
    return myGame?.player1?.toLowerCase() === account?.toLowerCase();
  }

  function myMoveSubmitted() {
    if (!myGame) return false;
    if (iAmPlayer1()) return myGame.move1 !== 0;
    return myGame.move2 !== 0;
  }

  const result = getGameResult();

  // ─── Render ─────────────────────────────────────────────────────────────────

  if (!account) {
    return (
      <div className="center-screen">
        <div className="hero-card">
          <div className="logo">⚔️</div>
          <h1>Monad RPS</h1>
          <p className="subtitle">Real-time on-chain Rock Paper Scissors<br />on Monad Testnet</p>
          <button className="btn-primary big" onClick={connectWallet} disabled={loading}>
            {loading ? "Connecting..." : "Connect Wallet"}
          </button>
          {status && <p className="status-msg">{status}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      {/* Header */}
      <header className="header">
        <div className="header-left">
          <span className="logo-sm">⚔️</span>
          <span className="brand">Monad RPS</span>
        </div>
        <div className="header-right">
          <span className="wins-badge">🏆 {winCount} wins</span>
          <span className="addr-badge">{shortAddr(account)}</span>
        </div>
      </header>

      {/* Status bar */}
      {status && <div className="status-bar">{status}</div>}

      {/* Tabs */}
      <div className="tabs">
        <button className={tab === "lobby" ? "tab active" : "tab"} onClick={() => setTab("lobby")}>Lobby</button>
        {myGameId && (
          <button className={tab === "game" ? "tab active" : "tab"} onClick={() => setTab("game")}>
            Game #{myGameId}
          </button>
        )}
      </div>

      {/* ── LOBBY ── */}
      {tab === "lobby" && (
        <div className="panel">
          {/* Create game */}
          <div className="card">
            <h2>Create Game</h2>
            <div className="row">
              <input
                className="input"
                type="number"
                min="0"
                step="0.001"
                value={betAmount}
                onChange={(e) => setBetAmount(e.target.value)}
                placeholder="Bet (MON)"
              />
              <span className="unit">MON</span>
            </div>
            <button className="btn-primary" onClick={createGame} disabled={loading}>
              {loading ? "..." : "Create Game"}
            </button>
          </div>

          {/* Join by ID */}
          <div className="card">
            <h2>Join by Game ID</h2>
            <div className="row">
              <input
                className="input"
                type="number"
                value={joinGameId}
                onChange={(e) => setJoinGameId(e.target.value)}
                placeholder="Game ID"
              />
              <button className="btn-secondary" onClick={() => joinGame(null)} disabled={loading}>
                Join
              </button>
            </div>
          </div>

          {/* Open games list */}
          <div className="card">
            <div className="card-header">
              <h2>Open Games</h2>
              <button className="btn-ghost" onClick={fetchOpenGames}>↻ Refresh</button>
            </div>
            {openGames.length === 0 ? (
              <p className="empty">No open games. Create one!</p>
            ) : (
              <div className="game-list">
                {openGames.map((g) => (
                  <div className="game-row" key={g.id}>
                    <div>
                      <span className="game-id">#{g.id}</span>
                      <span className="game-creator">{shortAddr(g.player1)}</span>
                    </div>
                    <div className="game-row-right">
                      <span className="bet-tag">{ethers.formatEther(g.betAmount)} MON</span>
                      <button
                        className="btn-join"
                        onClick={() => joinGame(g.id)}
                        disabled={loading || g.player1.toLowerCase() === account.toLowerCase()}
                      >
                        {g.player1.toLowerCase() === account.toLowerCase() ? "Yours" : "Join"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── GAME ── */}
      {tab === "game" && myGameId && (
        <div className="panel">
          <div className="card game-card">
            <div className="game-info">
              <span>Game <strong>#{myGameId}</strong></span>
              <span className="bet-tag">{myGame ? ethers.formatEther(myGame.betAmount) : "?"} MON</span>
            </div>

            {/* Players */}
            <div className="players">
              <div className={`player-box ${iAmPlayer1() ? "me" : ""}`}>
                <div className="player-label">Player 1</div>
                <div className="player-addr">{shortAddr(myGame?.player1)}</div>
                {myGame && myGame.isResolved && (
                  <div className="move-reveal">{MOVES[myGame.move1]}</div>
                )}
              </div>
              <div className="vs">VS</div>
              <div className={`player-box ${!iAmPlayer1() ? "me" : ""}`}>
                <div className="player-label">Player 2</div>
                <div className="player-addr">
                  {myGame?.player2 && myGame.player2 !== ethers.ZeroAddress
                    ? shortAddr(myGame.player2)
                    : "Waiting..."}
                </div>
                {myGame && myGame.isResolved && (
                  <div className="move-reveal">{MOVES[myGame.move2]}</div>
                )}
              </div>
            </div>

            {/* Result */}
            {result && (
              <div className={`result-banner result-${result}`}>
                {result === "win" && "🎉 You Win!"}
                {result === "lose" && "😔 You Lose"}
                {result === "draw" && "🤝 It's a Draw!"}
              </div>
            )}

            {/* Move picker */}
            {myGame && !myGame.isResolved && myGame.player2 !== ethers.ZeroAddress && (
              <div className="move-section">
                {myMoveSubmitted() ? (
                  <p className="waiting-msg">✅ Move submitted — waiting for opponent...</p>
                ) : (
                  <>
                    <p className="pick-label">Pick your move:</p>
                    <div className="move-buttons">
                      {MOVES.map((label, i) => (
                        <button
                          key={i}
                          className="btn-move"
                          onClick={() => submitMove(i)}
                          disabled={loading}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Waiting for player 2 */}
            {myGame && myGame.player2 === ethers.ZeroAddress && (
              <div className="waiting-section">
                <p className="waiting-msg">⏳ Waiting for opponent to join...</p>
                <p className="share-hint">Share Game ID <strong>#{myGameId}</strong> with your opponent</p>
                <div className="share-buttons">
                  <button
                    className="btn-copy"
                    onClick={() => {
                      navigator.clipboard.writeText(String(myGameId));
                      setStatus("✅ Game ID copied! Send it to your opponent.");
                    }}
                  >
                    📋 Copy Game ID
                  </button>
                  <a
                    className="btn-whatsapp"
                    href={`https://wa.me/?text=Join%20my%20Monad%20RPS%20game!%20Game%20ID%3A%20${myGameId}%20%E2%80%94%20open%20http%3A%2F%2Flocalhost%3A5173%20and%20enter%20this%20ID`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    💬 Share on WhatsApp
                  </a>
                </div>
              </div>
            )}

            {/* Leave / New game */}
            {(result || !myGame) && (
              <button className="btn-secondary mt" onClick={leaveGame}>
                Back to Lobby
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
