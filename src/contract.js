// ⚠️ After deploying, replace this with your deployed contract address
export const CONTRACT_ADDRESS = "0x10B76206DcF8FBD3704e27118f7256aECF405c81";

export const ABI = [
  "function createGame(uint256 _bet) external payable",
  "function joinGame(uint _gameId) external payable",
  "function submitMove(uint _gameId, uint8 _move) external",
  "function getAllOpenGames() external view returns (uint[])",
  "function games(uint) external view returns (address player1, address player2, uint8 move1, uint8 move2, uint256 betAmount, bool isResolved, address winner)",
  "function winCount(address) external view returns (uint)",
  "function gameCounter() external view returns (uint)",
  "event GameCreated(uint gameId, address creator, uint256 bet)",
  "event PlayerJoined(uint gameId, address player)",
  "event MoveSubmitted(uint gameId, address player, uint8 move)",
  "event GameResolved(uint gameId, address winner)"
];

export const MONAD_TESTNET = {
  chainId: "0x279F",        // 10143 decimal
  chainName: "Monad Testnet",
  nativeCurrency: { name: "MON", symbol: "MON", decimals: 18 },
  rpcUrls: ["https://testnet-rpc.monad.xyz"],
  blockExplorerUrls: ["https://testnet.monadexplorer.com"]
};
